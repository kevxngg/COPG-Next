const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);return c.COPG;}
const photo=(src,extra={})=>({name:'Phone',models:['M1'],src,width:240,height:240,...extra});

test('only content the phone lacks is offered',()=>{
  const COPG=setup();
  const local={config:{PACKAGES_OLD_DEVICE:{MODEL:'Old'}},games:['com.old.game'],photos:[{src:'images/phones/old.webp'}],cpus:['sd8elite'],gpus:['adreno830']};
  const remote={
    config:{PACKAGES_OLD_DEVICE:{MODEL:'Old'},PACKAGES_NEW_DEVICE:{NAME:'New phone',MODEL:'New'},PACKAGES_NEW:['x']},
    catalog:{packages:[{package:'com.old.game'},{package:'com.new.game',name:'New game'}]},
    photos:[photo('images/phones/old.webp'),photo('images/phones/new-phone.webp')],
    cpu:{models:[{key:'sd8elite',name:'SD 8 Elite'},{key:'sd8gen3',name:'SD 8 Gen 3'}]},
    gpu:[{key:'adreno830',name:'A830',renderer:'Adreno (TM) 830'},{key:'adreno750',name:'A750',renderer:'Adreno (TM) 750'}],
  };
  const d=JSON.parse(JSON.stringify(COPG.contentDiff(local,remote)));
  assert.deepEqual(d.devices.map(x=>x.key),['PACKAGES_NEW_DEVICE']);
  assert.equal(d.devices[0].name,'New phone');
  assert.deepEqual(d.games.map(x=>x.package),['com.new.game']);
  assert.deepEqual(d.photos.map(x=>x.src),['images/phones/new-phone.webp']);
  assert.deepEqual(d.cpus.map(x=>x.key),['sd8gen3']);
  assert.deepEqual(d.gpus.map(x=>x.key),['adreno750']);
  assert.equal(d.total,5);
  assert.ok(d.signature.includes('d:PACKAGES_NEW_DEVICE'));
});

test('nothing new gives an empty diff with a stable signature',()=>{
  const COPG=setup();
  const d=JSON.parse(JSON.stringify(COPG.contentDiff({config:{},games:[],photos:[],cpus:[],gpus:[]},{config:null,catalog:null,photos:null,cpu:null,gpu:null})));
  assert.equal(d.total,0);assert.equal(d.signature,'');
});

test('remote values that could reach a path or a file are rejected',()=>{
  const COPG=setup();
  const remote={
    config:{PACKAGES_BAD_DEVICE:{MODEL:42}},
    catalog:{packages:[{package:'bad;rm -rf'},{package:'../etc'},{package:'com.ok.game'}]},
    photos:[photo('images/phones/../../evil.webp'),photo('images/phones/x.png'),photo('/data/x.webp'),photo('images/phones/huge.webp',{width:5000}),photo('images/phones/ok.webp')],
    cpu:{models:[{key:'../x',name:'bad'},{key:'Bad Key',name:'bad'},{key:'ok_cpu',name:'OK'}]},
    gpu:{models:[{key:'evil;',name:'x',renderer:'x'},{key:'nogl',name:'x'},{key:'ok_gpu',name:'OK',renderer:'R',vendor:'V\n'},{key:'good',name:'G',renderer:'R',extra:'dropped'}]},
  };
  const d=JSON.parse(JSON.stringify(COPG.contentDiff({config:{},games:[],photos:[],cpus:[],gpus:[]},remote)));
  assert.equal(d.devices.length,0);
  assert.deepEqual(d.games.map(x=>x.package),['com.ok.game']);
  assert.deepEqual(d.photos.map(x=>x.src),['images/phones/ok.webp']);
  assert.deepEqual(d.cpus.map(x=>x.key),['ok_cpu']);
  assert.deepEqual(d.gpus.map(x=>x.key),['good']);
  assert.equal(d.gpus[0].extra,undefined);
});

test('the repo photo index and manifests are all accepted as published',()=>{
  const COPG=setup();
  const remote={
    config:JSON.parse(fs.readFileSync('module/COPG.json','utf8')),
    catalog:JSON.parse(fs.readFileSync('webroot/data/package-presets.json','utf8')),
    photos:JSON.parse(fs.readFileSync('webroot/data/phone-photos.json','utf8')),
    cpu:JSON.parse(fs.readFileSync('module/CPU/manifest.json','utf8')),
    gpu:JSON.parse(fs.readFileSync('module/GPU/manifest.json','utf8')),
  };
  const d=JSON.parse(JSON.stringify(COPG.contentDiff({config:{},games:[],photos:[],cpus:[],gpus:[]},remote)));
  const devices=Object.keys(remote.config).filter(k=>k.startsWith('PACKAGES_')&&k.endsWith('_DEVICE'));
  assert.equal(d.devices.length,devices.length);
  assert.equal(d.games.length,remote.catalog.packages.length);
  assert.equal(d.photos.length,Math.min(remote.photos.length,60));
  assert.equal(d.cpus.length,remote.cpu.models.length);
  assert.equal(d.gpus.length,remote.gpu.length);
  for(const p of remote.photos)assert.ok(fs.existsSync('webroot/'+p.src),p.src);
});

test('every language has the content update strings',()=>{
  const keys=['upd_title','upd_view','upd_sheet_intro','upd_done_title','upd_done_intro','upd_ok','upd_group_devices','upd_group_games','upd_group_photos','upd_group_cpus','upd_group_gpus','upd_btn','upd_later','upd_busy','upd_done','upd_none','upd_fail','upd_preview','set_content_auto','set_content_auto_hint'];
  for(const k of ['devices','games','photos','cpus','gpus'])keys.push(`upd_${k}_one`,`upd_${k}_other`);
  for(const f of fs.readdirSync('webroot/js/lang')){
    let dict=null;const I18N={register:(_,d)=>{dict=d;}};vm.runInNewContext(fs.readFileSync('webroot/js/lang/'+f,'utf8'),{I18N});
    for(const k of keys)assert.ok(typeof dict[k]==='string'&&dict[k].length,`${f} ${k}`);
  }
});
test('remote downloads only use TLS-verifying tools (fetch, curl over HTTPS), never wget',()=>{
  const src=fs.readFileSync('webroot/js/copg-data.js','utf8');
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  assert.ok(!/\bwget\b/.test(code),'wget is used to download');
  assert.match(src,/CURL_HTTPS="curl -fsSL --proto '=https' --proto-redir '=https'"/);
  assert.match(src,/async function fetchRemoteJson\(url\) \{\n\s*const obj = JSON\.parse\(String\(await fetchRemoteText\(url\)\)/);
});

test('every content check asks GitHub for fresh files, not its 5-minute CDN cache',async()=>{
  const urls=[];const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64'),
    fetch:async u=>{urls.push(u);return {ok:true,status:200,text:async()=>'{}',json:async()=>({}),arrayBuffer:async()=>new ArrayBuffer(0)};}};
  c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);
  await c.COPG.checkRemoteContent().catch(()=>{});
  const remote=urls.filter(u=>String(u).startsWith('https://raw.githubusercontent.com/'));
  assert.ok(remote.length>=5,'checked the repo files');
  for(const u of remote)assert.match(u,/[?&]t=\d{10,}$/,u);
  const a=remote[0];await new Promise(r=>setTimeout(r,5));urls.length=0;await c.COPG.checkRemoteContent().catch(()=>{});
  assert.notEqual(urls.find(u=>u.split('?')[0]===a.split('?')[0]),a,'each check uses a new cache key');
});

function settingsHarness(remote,opts={}){
  const nodes={},toasts=[],opened=[],store={'copg-content-last':String(Date.now()),'copg-content-auto':'0'};
  const node=id=>nodes[id]||(nodes[id]={id,textContent:'',hidden:false,attrs:{},handlers:{},checked:false,disabled:false,innerHTML:'',dataset:{},
    setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return Object.hasOwn(this.attrs,k)?this.attrs[k]:null;},removeAttribute(k){delete this.attrs[k];},
    addEventListener(e,f){this.handlers[e]=f;},appendChild(){},append(){},prepend(){},replaceChildren(){},insertAdjacentHTML(){},querySelector(){return null;},classList:{toggle(){},add(){},remove(){}}});
  const c={console,setTimeout:()=>0,clearTimeout(){},
    localStorage:{getItem:k=>Object.hasOwn(store,k)?store[k]:null,setItem:(k,v)=>{store[k]=String(v);}},
    document:{getElementById:node,createElement:()=>node('x'+Math.random()),body:{insertAdjacentHTML(){}},querySelectorAll:sel=>(opts.checks||[]).filter(cb=>sel.includes('"'+cb.dataset.kind+'"'))},
    I18N:{t:k=>k},showToast:m=>toasts.push(m),openSheet:id=>opened.push(id),closeSheet(){},
    COPG:{checkRemoteContent:remote,applyRemoteContent:opts.apply}};
  c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/content-updates.js','utf8'),c);
  return {c,node,toasts,opened,store};
}
test('Settings → Check now looks right away, even in the pause and with auto checks off',async()=>{
  const empty={devices:[],games:[],photos:[],cpus:[],gpus:[],total:0,signature:''};
  let h=settingsHarness(async()=>({remote:{},diff:{...empty,devices:[{key:'PACKAGES_X_DEVICE',name:'X'}],total:1,signature:'d:X'}}));
  await h.node('contentCheckNowRow').handlers.click();
  assert.deepEqual(h.opened,['updatesSheet'],'news opens the list');
  assert.equal(h.node('contentCheckNowRow').getAttribute('aria-busy'),null);
  assert.equal(h.node('contentCheckNowHint').textContent,'set_content_now_hint');
  h=settingsHarness(async()=>({remote:{},diff:empty}));
  await h.node('contentCheckNowRow').handlers.click();
  assert.deepEqual(h.toasts,['upd_uptodate']);assert.deepEqual(h.opened,[]);
  h=settingsHarness(async()=>{throw Error('offline');});
  await h.node('contentCheckNowRow').handlers.click();
  assert.deepEqual(h.toasts,['upd_fail']);
});
test('every language has the Check now texts',()=>{for(const f of fs.readdirSync('webroot/js/lang')){const s=fs.readFileSync('webroot/js/lang/'+f,'utf8');for(const k of ['set_content_now','set_content_now_hint','upd_checking','upd_uptodate'])assert.match(s,new RegExp('\\b'+k+': "[^"]+"'),f+' '+k);}});

test('phones without curl still download, through the module\'s own HTTPS fetcher',async()=>{
  const cmds=[];const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64'),
    fetch:async()=>{throw Error('blocked');},
    ksu:{exec(cmd,_o,cb){cmds.push(cmd);const r=(e,o,er)=>setImmediate(()=>c[cb](e,o,er));
      if(/^curl /.test(cmd))return r(127,'','/system/bin/sh: curl: inaccessible or not found');
      if(/app_process/.test(cmd))return r(0,'{"models":[{"key":"sd8gen3","name":"SD"}]}','');
      return r(0,'','');}}};
  c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);
  const out=await c.COPG.fetchRemoteText('https://raw.githubusercontent.com/kevxngg/COPG-Next/refs/heads/JSON/module/CPU/manifest.json');
  assert.match(out,/sd8gen3/);
  const java=cmds.find(x=>/app_process/.test(x));
  assert.ok(java,'used the Java fetcher');
  assert.match(java,/^\[ -s '\/data\/adb\/modules\/COPG\/runtime\/fetch\.dex' \] && CLASSPATH='\/data\/adb\/modules\/COPG\/runtime\/fetch\.dex' \/system\/bin\/app_process \/system\/bin com\.kevxngg\.copg\.fetch\.Fetch 'https:\/\/raw\.githubusercontent\.com\/[^']+\?t=\d+' - \d+$/);
  assert.ok(!cmds.some(x=>/\/data\/local\/tmp/.test(x)),'no temp files in shell-writable /data/local/tmp');
  assert.ok(!cmds.some(x=>/\bwget\b/.test(x)));
});
test('the Java fetcher only accepts https and checks the final URL',()=>{
  const src=fs.readFileSync('runtime/fetch/com/kevxngg/copg/fetch/Fetch.java','utf8');
  assert.match(src,/startsWith\("https:\/\/"\)/);assert.match(src,/getURL\(\)\.getProtocol\(\)/);
  assert.ok(!/TrustManager|HostnameVerifier|setSSLSocketFactory/.test(src),'never relaxes certificate checks');
  assert.match(src,/CREATE_NEW/);assert.match(src,/deleteIfExists\(part\)/);
  assert.match(fs.readFileSync('.github/workflows/json.yml','utf8'),/cp build\/runtime\/fetch\.dex module\/runtime\/fetch\.dex/);
});

const OLD={NAME:'Phone',MODEL:'M1',DEVICE:'old'},NEW={NAME:'Phone',MODEL:'M1',DEVICE:'new'};
test('a corrected profile is offered only when the phone still has a published version',()=>{
  const COPG=setup();
  const remote={config:{PACKAGES_P_DEVICE:NEW,PACKAGES_Q_DEVICE:NEW,PACKAGES_R_DEVICE:NEW},history:{updates:{PACKAGES_P_DEVICE:[OLD],PACKAGES_Q_DEVICE:[OLD],PACKAGES_R_DEVICE:[OLD],PACKAGES_GONE_DEVICE:[OLD]}}};
  const local={config:{PACKAGES_P_DEVICE:{DEVICE:'old',MODEL:'M1',NAME:'Phone'},PACKAGES_P:['com.game'],   // same version, other key order
    PACKAGES_Q_DEVICE:{...OLD,DEVICE:'mine'},                                                             // edited by the user
    PACKAGES_R_DEVICE:{...NEW}},games:[],photos:[],cpus:[],gpus:[]};                                      // already current
  const d=JSON.parse(JSON.stringify(COPG.contentDiff(local,remote)));
  assert.deepEqual(d.updates.map(x=>[x.key,x.fields]),[['PACKAGES_P_DEVICE',['DEVICE']]]);
  assert.equal(d.total,1);assert.match(d.signature,/v:PACKAGES_P_DEVICE:/);
});
test('a retired profile is offered for removal only unedited and with no apps assigned',()=>{
  const COPG=setup();
  const history={retired:{PACKAGES_A_DEVICE:{versions:[OLD]},PACKAGES_B_DEVICE:{versions:[OLD]},PACKAGES_C_DEVICE:{versions:[OLD]},PACKAGES_D_DEVICE:{versions:[OLD]},PACKAGES_THISDEVICE_DEVICE:{versions:[OLD]}}};
  const local={config:{PACKAGES_A_DEVICE:{...OLD},PACKAGES_A:[],
    PACKAGES_B_DEVICE:{...OLD},PACKAGES_B:['com.game'],      // apps assigned
    PACKAGES_C_DEVICE:{...OLD,NAME:'Renamed'},               // edited
    PACKAGES_D_DEVICE:{...OLD},PACKAGES_THISDEVICE_DEVICE:{...OLD}},games:[],photos:[],cpus:[],gpus:[]};
  const d=JSON.parse(JSON.stringify(COPG.contentDiff(local,{config:{PACKAGES_D_DEVICE:OLD},history})));   // D is still published
  assert.deepEqual(d.removals.map(x=>x.key),['PACKAGES_A_DEVICE']);
  const none=JSON.parse(JSON.stringify(COPG.contentDiff(local,{config:null,history})));                 // repo config unreadable
  assert.deepEqual(none.removals,[]);
});
test('only ticked corrections and removals are applied; unticked ones are not offered again',async()=>{
  const diff=()=>({devices:[],games:[],photos:[],cpus:[],gpus:[],updates:[{key:'PACKAGES_A_DEVICE',name:'A',version:'1'},{key:'PACKAGES_B_DEVICE',name:'B',version:'2'}],removals:[{key:'PACKAGES_C_DEVICE',name:'C'}],total:3,signature:'s'});
  const checks=[{checked:true,dataset:{kind:'updates',key:'PACKAGES_A_DEVICE'}},{checked:false,dataset:{kind:'updates',key:'PACKAGES_B_DEVICE'}},{checked:false,dataset:{kind:'removals',key:'PACKAGES_C_DEVICE'}}];
  const applied=[];
  const h=settingsHarness(async()=>({remote:{},diff:diff()}),{checks,apply:async p=>{applied.push(p.diff);return {updates:p.diff.updates.map(x=>x.name),removals:[],total:1};}});
  await h.c.ContentUpdates.check(true);h.c.ContentUpdates.show();
  await h.node('updatesAction').onclick();
  assert.deepEqual(applied[0].updates.map(x=>x.key),['PACKAGES_A_DEVICE']);
  assert.deepEqual(applied[0].removals,[]);
  assert.deepEqual(JSON.parse(h.store['copg-content-declined']).sort(),['r:PACKAGES_C_DEVICE','v:PACKAGES_B_DEVICE:2']);
  checks[0].checked=false;   // the next check no longer lists B or C
  await h.c.ContentUpdates.check(true);h.c.ContentUpdates.show();
  await h.node('updatesAction').onclick();
  assert.equal(applied.length,1,'nothing left ticked: nothing applied');
});
test('the published profile history matches COPG.json',()=>{
  const cfg=JSON.parse(fs.readFileSync('module/COPG.json','utf8')),hist=JSON.parse(fs.readFileSync('module/profile-history.json','utf8'));
  const canon=v=>JSON.stringify(v,Object.keys(v).sort());
  for(const [k,prev] of Object.entries(hist.updates)){assert.ok(cfg[k],k+' must still be published');for(const p of prev)assert.notEqual(canon(p),canon(cfg[k]),k+' lists its current version');}
  for(const [k,e] of Object.entries(hist.retired)){assert.ok(!cfg[k],k+' is retired but still published');assert.ok(e.versions.length,k);}
});
test('every language has the corrected / retired profile texts',()=>{for(const f of fs.readdirSync('webroot/js/lang')){const s=fs.readFileSync('webroot/js/lang/'+f,'utf8');for(const k of ['upd_updates_one','upd_updates_other','upd_removals_one','upd_removals_other','upd_group_updates','upd_group_removals','upd_group_updates_done','upd_group_removals_done','upd_optional_hint'])assert.match(s,new RegExp('\\b'+k+': "[^"]+"'),f+' '+k);}});
