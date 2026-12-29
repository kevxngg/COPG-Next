// Game resolution: scale=<percent> in the entry, applied by module/scale.sh through Android's app compat.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const read=f=>fs.readFileSync(f,'utf8'),plain=v=>JSON.parse(JSON.stringify(v));
const DOWNSCALED='168419799',ID={90:'182811243',85:'189969734',80:'176926753',75:'189969779',70:'176926829',65:'189969744',60:'176926771',55:'189970036',50:'176926741',45:'189969782',40:'189970038',35:'189969749',30:'189970040'};

/* ── The entry ── */
async function data(cfg){const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;c.fetch=async u=>({ok:true,text:async()=>JSON.stringify(u.includes('list.json')?{}:cfg)});vm.createContext(c);vm.runInContext(read('webroot/js/copg-data.js'),c);await c.COPG.loadAll();return c.COPG;}
const cfg=(...p)=>({PACKAGES_A:p,PACKAGES_A_DEVICE:{MODEL:'A'}}),edit={clean:'com.a',type:'device',deviceKey:'PACKAGES_A'};
const save=(C,tweaks)=>C.upsertPackage({pkg:'com.a',type:'device',deviceKey:'PACKAGES_A',tweaks},edit);
test('the resolution is saved with the app, read back and removed',async()=>{const C=await data(cfg('com.a:cow'));
 save(C,{scale:'70'});assert.equal(C.config.PACKAGES_A[0],'com.a:scale=70');assert.equal(C.listPackages()[0].tweaks.scale,'70');
 save(C,{scale:''});assert.equal(C.config.PACKAGES_A[0],'com.a');});
test('only the steps Android has are accepted',async()=>{const C=await data(cfg('com.a:scale=72'));assert.equal(C.listPackages()[0].tweaks.scale,'');
 for(const bad of ['100','25','72','0.7','95'])assert.throws(()=>save(C,{scale:bad}),/invalid_tweak:scale/,bad);
 for(const ok of Object.keys(ID))save(C,{scale:ok});});
test('the app card says the resolution',async()=>{const C=await data(cfg('com.a:refresh=120:scale=70'));assert.deepEqual(plain(C.gameOptions(C.listPackages()[0])),[{text:'120 Hz'},{key:'gs_short',n:'70'}]);});

/* ── The script ── */
function phone({sdk='36',reject='',hang=false}={}){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'copg-scale-')),bin=path.join(dir,'bin');fs.mkdirSync(bin);
 const put=(n,s)=>fs.writeFileSync(path.join(bin,n),'#!/bin/sh\n'+s+'\n',{mode:0o755});
 put('getprop',`case $1 in ro.build.version.sdk) echo ${sdk};; sys.boot_completed) echo 1;; esac`);
 put('am',`echo "$*" >> "$FAKE/am.log"; [ -n "${reject}" ] && [ "$5" = "${reject}" ] && { echo "java.lang.SecurityException: no" >&2; exit 255; }; case $2 in enable) echo "Enabled change $4 for $5.";; reset) echo "Reset change $4 for $5 to default value.";; esac`);
 put('sleep','exit 0');
 for(const f of ['scale.sh','uninstall.sh'])if(fs.existsSync('module/'+f))fs.writeFileSync(path.join(dir,f),read('module/'+f).replace(/\r/g,''));
 const state=()=>{try{return read(path.join(dir,'scale.list')).trim().split('\n').filter(Boolean);}catch(_){return [];}};
 return {dir,state,run(entries,arg=''){if(entries)fs.writeFileSync(path.join(dir,'COPG.json'),JSON.stringify({PACKAGES_A:entries,PACKAGES_A_DEVICE:{MODEL:'A'}},null,2));
  return this.sh('scale.sh',arg);},
  sh(file,arg=''){const log=path.join(dir,'am.log');fs.rmSync(log,{force:true});
  const r=spawnSync('sh',['-c','PATH="$(cd "$FAKE/bin" && pwd):$PATH"; sh "$FAKE/$0" $1; wait',file,arg],{encoding:'utf8',env:{...process.env,FAKE:dir.replace(/\\/g,'/')}});
  return {code:r.status,out:r.stdout.trim(),calls:fs.existsSync(log)?read(log).trim().split('\n'):[]};}};}
const on=(p,n)=>[`compat enable --no-kill ${ID[n]} ${p}`,`compat enable --no-kill ${DOWNSCALED} ${p}`],off=(p,n)=>[`compat reset --no-kill ${DOWNSCALED} ${p}`,`compat reset --no-kill ${ID[n]} ${p}`];
test('each step uses the change id Android gives it',()=>{const p=phone(),all=Object.keys(ID);const r=p.run(all.map(n=>`com.a${n}:cow:scale=${n}:dnd`));assert.equal(r.code,0);
 assert.deepEqual(r.calls.slice().sort(),all.flatMap(n=>on('com.a'+n,n)).sort());});
test('nothing to do makes no calls; other tags and apps are left alone',()=>{const p=phone();assert.deepEqual(p.run(['com.a:cow:refresh=120','com.b']).calls,[]);p.run(['com.a:scale=70','com.b']);assert.deepEqual(p.run(null).calls,[]);assert.deepEqual(p.state(),[`com.a 70 ${ID[70]}`]);});
test('changing and removing it undo the previous value first',()=>{const p=phone();p.run(['com.a:scale=70']);assert.deepEqual(p.run(['com.a:scale=50']).calls,[...off('com.a',70),...on('com.a',50)]);
 assert.deepEqual(p.run(['com.a:cow']).calls,off('com.a',50));assert.deepEqual(p.state(),[]);});
test('an app whose name starts like another is not mixed up',()=>{const p=phone();p.run(['com.a:scale=70','com.a.b:scale=70']);assert.deepEqual(p.run(['com.a.b:scale=70']).calls,off('com.a',70));});
test('at boot every value is set again, because Android 13 can drop it',()=>{const p=phone();p.run(['com.a:scale=70']);assert.deepEqual(p.run(null,'boot').calls,on('com.a',70));});
test('a refusal is reported and tried again next time',()=>{const p=phone({reject:'com.a'});const r=p.run(['com.a:scale=70','com.b:scale=70']);assert.match(r.out,/^failed com\.a$/m);assert.deepEqual(p.state(),[`com.b 70 ${ID[70]}`]);assert.ok(p.run(null).calls.length);});
test('before Android 12 it does nothing and says so',()=>{const p=phone({sdk:'30'});const r=p.run(['com.a:scale=70']);assert.deepEqual(r.calls,[]);assert.match(r.out,/unsupported/);});
test('values Android does not have are ignored',()=>assert.deepEqual(phone().run(['com.a:scale=72','com.b:scale=']).calls,[]));
test('an unreadable configuration never undoes anything',()=>{const p=phone();p.run(['com.a:scale=70']);fs.rmSync(path.join(p.dir,'COPG.json'));assert.deepEqual(p.sh('scale.sh').calls,[]);assert.equal(p.state().length,1);});
test('uninstalling gives every game its resolution back',()=>{const p=phone();p.run(['com.a:scale=70','com.b:scale=50']);p.sh('uninstall.sh');
 // It works in the background, after the boot: give it time to finish.
 const want=[...off('com.a',70),...off('com.b',50)],log=path.join(p.dir,'am.log'),calls=()=>fs.existsSync(log)?read(log).trim().split('\n'):[];
 for(const end=Date.now()+10000;calls().length<want.length&&Date.now()<end;)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);
 assert.deepEqual(calls(),want);});
test('the list root reads back is written for root only, also at boot',()=>assert.ok(/^umask 077$/m.test(read('module/scale.sh').replace(/\r/g,''))));
test('the module runs it at boot and an update keeps what is applied',()=>{assert.match(read('module/service.sh'),/scale\.sh" boot/);assert.match(read('module/customize.sh'),/scale\.list/);});

/* ── Saving from the WebUI ── */
async function bridge(entry,{out=''}={}){const cmds=[],c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;c.ksu={exec(cmd,o,cb){cmds.push(cmd);const r=cmd==='cat /data/adb/modules/COPG/COPG.json'?JSON.stringify(cfg(entry)):cmd.includes('scale.sh')?out:'{}';setImmediate(()=>c[cb](0,r,''));}};
 vm.createContext(c);vm.runInContext(read('webroot/js/copg-data.js'),c);await c.COPG.loadAll();return {C:c.COPG,cmds,scaled:()=>cmds.filter(x=>x.includes('scale.sh')).length};}
test('saving applies it after the file is written, also when it is removed',async()=>{const b=await bridge('com.a:scale=70');await b.C.commit(()=>save(b.C,{scale:'50'}));
 assert.equal(b.scaled(),1);assert.ok(b.cmds.findIndex(x=>x.includes('scale.sh'))>b.cmds.findIndex(x=>x.includes('# COPG_ATOMIC_COMMIT')));
 await b.C.commit(()=>save(b.C,{scale:''}));assert.equal(b.scaled(),2);await b.C.save();assert.equal(b.scaled(),2);});
test('configurations that never used it cost nothing',async()=>{const b=await bridge('com.a:cow');await b.C.save();assert.equal(b.scaled(),0);});
test('a refusal does not undo the save, and can be told to the person',async()=>{const b=await bridge('com.a',{out:'failed com.a\n'});await b.C.commit(()=>save(b.C,{scale:'70'}));assert.equal(b.C.config.PACKAGES_A[0],'com.a:scale=70');assert.deepEqual(plain(b.C.scaleProblems()),['com.a']);});

/* ── The phone's own size ── */
test('the editor can say the resulting size on this phone',async()=>{const C=await data(cfg('com.a'));assert.equal(C.scaledSize('1080 × 2400','70'),'756 × 1680');assert.equal(C.scaledSize('1080 × 2400','85'),'918 × 2040');assert.equal(C.scaledSize('','70'),'');});
test('every language has the new texts',()=>{for(const l of fs.readdirSync('webroot/js/lang')){const s=read('webroot/js/lang/'+l);for(const k of ['gs_title','gs_high','gs_mid','gs_low','gs_short','gs_here','gs_needs12','gs_failed','info_gs_msg'])assert.match(s,new RegExp(`\\b${k}\\s*:`),l+' '+k);assert.match(s,/gs_short\s*:\s*["'][^"']*\{n\}/,l);}});
