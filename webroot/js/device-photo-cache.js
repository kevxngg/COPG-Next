/* One small persistent photo for the detected phone; never blocks list rendering. */
(function(w){
  const clean=s=>String(s||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120);
  const norm=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  function identity(info){return [info.manufacturer,info.brand,info.model,info.device].map(clean).join('|');}
  function validImageUrl(raw){try{const u=new URL(raw);return u.protocol==='https:'&&['upload.wikimedia.org','thumb.wikimedia.org'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith('/wikipedia/commons/');}catch(e){return false;}}
  function matchesTitle(name,title){
    const n=norm(name),t=norm(title);
    if(!n||!t||/\b(case|cover|logo|diagram|screenshot|teardown|sample)\b/i.test(title))return false;
    for(const v of ['ultra','plus','pro','xl','fold','flip','lite','mini','max'])if(new RegExp('\\b'+v+'\\b','i').test(title)&&!new RegExp('\\b'+v+'\\b','i').test(name))return false;
    const strip=s=>s.replace(/^(google|xiaomi|samsung|motorola|asus|lenovo|sony)/,'');
    return n===t||strip(n)===strip(t);
  }
  function validPhoto(name,p){return p&&matchesTitle(name,p.title)&&validImageUrl(p.url)&&p.width>0&&p.height>0&&p.width<=512&&p.height<=512&&p.author&&p.license&&/^https:\/\//.test(p.licenseUrl||'');}
  function create({backend,search,modelName,now=()=>Date.now()}){
    const pending=new Map();let queue=Promise.resolve();
    function get(info){const key=identity(info);if(!clean(info.model))return Promise.resolve(null);const cached=pending.get(key);if(cached&&cached.until>now())return cached.promise;
      // One disk image: invalidate other successful identities before queuing its replacement.
      for(const [other,value] of pending)if(other!==key&&value.ready)pending.delete(other);
      const job={until:Infinity,promise:null,ready:false};job.promise=queue.then(async()=>{
        for(const [other,value] of pending)if(other!==key&&value.ready)pending.delete(other);
        let previous;try{previous=await backend.read();}catch(e){}
        if(previous?.entry?.key===key){const e=previous.entry;if(e.status==='ready'&&previous.exists&&validPhoto(e.name,e.photo)){job.ready=true;return {...e.photo,src:backend.src(key),name:e.name};}if(e.retryAt>now()){job.until=e.retryAt;return null;}}
        let retryAt=now()+3600000;
        try{const name=clean(await modelName(info))||clean(info.model);const photo=await search(name);if(!photo){retryAt=now()+7*86400000;await backend.write({key,status:'missing',retryAt});job.until=retryAt;return null;}
          if(!validPhoto(name,photo))throw Error('Unverified phone image');
          await backend.download(photo.url);await backend.write({key,name,status:'ready',photo,updated:now()});job.ready=true;return {...photo,name,src:backend.src(key)};
        }catch(e){try{await backend.write({key,status:'retry',retryAt});}catch(_){}job.until=retryAt;return null;}
      });queue=job.promise.catch(()=>{});pending.set(key,job);return job.promise;
    }
    return {get};
  }
  const q=s=>"'"+String(s).replace(/'/g,"'\\''")+"'",DIR='/data/adb/modules/COPG/webroot/device-cache';
  const b64=s=>btoa(unescape(encodeURIComponent(s)));
  const exec=s=>w.COPG.execCommand(s);
  const backend={
    async read(){const raw=await exec(`D=${q(DIR)}; if [ -s "$D/current.json" ]; then printf '{"exists":'; if [ -s "$D/current.jpg" ]; then printf true; else printf false; fi; printf ',"entry":'; head -c 8192 "$D/current.json"; printf '}'; fi`);return raw.trim()?JSON.parse(raw):null;},
    async write(entry){const text=JSON.stringify(entry);if(text.length>7000)throw Error('Photo metadata too large');await exec(`mkdir -p ${q(DIR)} && printf %s ${q(b64(text))} | base64 -d > ${q(DIR+'/current.json.tmp')} && chmod 644 ${q(DIR+'/current.json.tmp')} && mv -f ${q(DIR+'/current.json.tmp')} ${q(DIR+'/current.json')}`);},
    async download(url){if(!validImageUrl(url))throw Error('Invalid image URL');
      if(await hasCurl())await exec(`mkdir -p ${q(DIR)} && curl -fLsS --proto '=https' --proto-redir '=https' --connect-timeout 5 --max-time 15 --max-filesize 262144 -A ${q('COPGNext/0.2 (+https://github.com/kevxngg/COPG-Next)')} ${q(url)} -o ${q(DIR+'/current.part')}`);
      else{const bytes=await fetchBytes(url,262144);await exec(`mkdir -p ${q(DIR)} && : > ${q(DIR+'/current.part')}`);for(let i=0;i<bytes.length;i+=16384){const chunk=btoa(String.fromCharCode(...bytes.subarray(i,i+16384)));await exec(`printf %s ${q(chunk)} | base64 -d >> ${q(DIR+'/current.part')}`);}}
      await exec(`n=$(wc -c < ${q(DIR+'/current.part')}) && [ "$n" -le 262144 ] && [ "$n" -gt 20 ] && h=$(od -An -tx1 -N12 ${q(DIR+'/current.part')} | tr -d ' \\n') && case "$h" in ffd8ff*|89504e470d0a1a0a*|52494646????????57454250*) chmod 644 ${q(DIR+'/current.part')} && mv -f ${q(DIR+'/current.part')} ${q(DIR+'/current.jpg')};; *) rm -f ${q(DIR+'/current.part')}; exit 1;; esac`);
      // Decode off the render path before marking the persistent entry ready.
      await new Promise((resolve,reject)=>{const img=new Image(),timer=setTimeout(()=>reject(Error('Image decode timed out')),5000);img.decoding='async';img.onload=()=>{clearTimeout(timer);img.naturalWidth>0&&img.naturalWidth<=1024&&img.naturalHeight<=1024&&img.naturalWidth*img.naturalHeight<=1048576?resolve():reject(Error('Image dimensions too large'));};img.onerror=()=>{clearTimeout(timer);reject(Error('Invalid raster image'));};img.src='device-cache/current.jpg?download='+Date.now();});
    },
    src:key=>'device-cache/current.jpg?device='+encodeURIComponent(key),
  };
  let names=new Map();
  async function modelName(info){let h=2166136261;for(const c of norm(info.model))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;const bucket=h%64;
    if(!names.has(bucket))names.set(bucket,fetch('data/device-models/'+bucket+'.json').then(r=>{if(!r.ok)throw Error('Device names unavailable');return r.json();}).catch(e=>{names.delete(bucket);throw e;}));
    try{const rows=(await names.get(bucket)).filter(r=>norm(r[3])===norm(info.model));const brands=[info.brand,info.manufacturer].map(norm);const row=rows.find(r=>brands.includes(norm(r[0])))||(new Set(rows.map(r=>r[1])).size===1?rows[0]:null);if(row)return norm(row[1]).startsWith(norm(row[0]))?row[1]:[row[0],row[1]].filter(Boolean).join(' ');
    }catch(e){}
    return [clean(info.brand||info.manufacturer),clean(info.model)].filter(Boolean).join(' ');
  }
  const strip=s=>clean(String(s||'').replace(/<[^>]*>/g,'')).slice(0,120);
  let curlAvailable;
  function hasCurl(){return curlAvailable||(curlAvailable=exec('command -v curl >/dev/null 2>&1 && printf yes').then(s=>s.trim()==='yes').catch(()=>false));}
  async function fetchBytes(url,limit){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);try{const r=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok||Number(r.headers.get('content-length'))>limit)throw Error('HTTP image request rejected');const reader=r.body.getReader(),parts=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('HTTP response too large');}parts.push(value);}const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}return bytes;}finally{clearTimeout(timer);}}
  async function api(host,params){const url='https://'+host+'/w/api.php?'+Object.entries({...params,format:'json',formatversion:2,origin:'*'}).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');const raw=await hasCurl()?await exec(`curl -fLsS --proto '=https' --proto-redir '=https' --connect-timeout 5 --max-time 12 --max-filesize 131072 -A ${q('COPGNext/0.2 (+https://github.com/kevxngg/COPG-Next)')} ${q(url)}`):new TextDecoder().decode(await fetchBytes(url,131072));if(raw.length>131072)throw Error('API response too large');return JSON.parse(raw);}
  function fileMatches(name,title){
    const file=title.replace(/^File:/i,'').replace(/\.[a-z0-9]+$/i,'').replace(/_/g,' ');
    const words=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const core=words(name).replace(/^(google|xiaomi|samsung|motorola|asus|lenovo|sony) /,'');
    if(!core||!(' '+words(file)+' ').includes(' '+core+' ')||/\b(case|cover|logo|diagram|screenshot|teardown|sample|store|shop)\b/i.test(file))return false;
    if(!(name.match(/\d+/g)||[]).every(n=>(file.match(/\d+/g)||[]).includes(n)))return false;
    for(const v of ['ultra','plus','pro','xl','fold','flip','lite','mini','max','4g','5g','fe','se','a'])if(new RegExp('\\b'+v+'\\b','i').test(file)&&!new RegExp('\\b'+v+'\\b','i').test(name))return false;
    return true;
  }
  async function search(name){
    const result=await api('en.wikipedia.org',{action:'query',generator:'search',gsrsearch:name,gsrlimit:5,prop:'pageimages',piprop:'name',pilicense:'free'});
    const page=result.query?.pages?.find(p=>matchesTitle(name,p.title)&&p.pageimage&&fileMatches(name,p.pageimage));
    const args=page?{titles:'File:'+page.pageimage}:{generator:'search',gsrsearch:'"'+name+'"',gsrnamespace:6,gsrlimit:8};
    const data=await api('commons.wikimedia.org',{action:'query',...args,prop:'imageinfo',iiprop:'url|extmetadata|mime',iiextmetadatafilter:'Artist|LicenseShortName|LicenseUrl',iiurlwidth:240,iiurlheight:240});
    for(const file of data.query?.pages||[]){
      const i=file.imageinfo?.[0],m=i?.extmetadata;if(!i||!m||!fileMatches(name,file.title)||!['image/jpeg','image/png','image/webp'].includes(i.mime))continue;
      const p={title:name,url:i.thumburl||i.url,width:i.thumbwidth||i.width,height:i.thumbheight||i.height,author:strip(m.Artist?.value),license:strip(m.LicenseShortName?.value),licenseUrl:m.LicenseUrl?.value,filePage:i.descriptionurl};
      if(validPhoto(name,p))return p;
    }
    return null;
  }
  let service=null;
  function lookup(info){service=service||create({backend,modelName,search});return service.get(info);}
  async function current(){if(!w.COPG?.hasBridge())return null;const i=await w.COPG.getSystemInfo();if(!i)return null;const bundled=w.DeviceArt?.forModel(i.deviceModel)||await w.DeviceArt?.lookupBundled(i.deviceModel,await modelName({brand:i.deviceBrand,manufacturer:i.deviceManufacturer,model:i.deviceModel,device:i.deviceCode}).catch(()=>''));if(bundled)return bundled;return lookup({brand:i.deviceBrand,manufacturer:i.deviceManufacturer,model:i.deviceModel,device:i.deviceCode});}
  w.DevicePhotos={create,identity,matchesTitle,fileMatches,validImageUrl,current,lookup,modelName};
})(window);
