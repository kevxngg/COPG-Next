const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function dataContext(bridge) {
 const ctx = { console, setTimeout, clearTimeout, btoa: s => Buffer.from(s).toString('base64') };
 ctx.window = ctx; ctx.ksu = bridge; vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('webroot/js/copg-data.js', 'utf8'), ctx);
 return ctx;
}
test('concurrent installed-app requests share one Android enumeration', async () => {
 let calls = 0, ctx;
 ctx = dataContext({ exec(command, opts, cb) {
   assert.equal(command, 'pm list packages'); calls++;
   setImmediate(() => ctx[cb](0, 'package:com.example.app\n', ''));
 }});
 const sets = await Promise.all(Array.from({length: 30}, () => ctx.COPG.getInstalledPackages()));
 assert.equal(calls, 1);
 assert.ok(sets.every(set => set === sets[0] && set.has('com.example.app')));
 await ctx.COPG.getInstalledPackages(); assert.equal(calls, 1);
});
test('Android ID preview is stable, distinct per package and empty without seed', () => {
 const ctx = dataContext();
 assert.equal(ctx.COPG.deriveAndroidId('', 'com.example.app'), '');
 assert.equal(ctx.COPG.deriveAndroidId('0123456789abcdef', 'com.example.app'), '5d0f73aab8753b79');
 assert.notEqual(ctx.COPG.deriveAndroidId('0123456789abcdef','com.example.other'),ctx.COPG.deriveAndroidId('0123456789abcdef','com.example.app'));
});

test('editing a known setting preserves unrelated tags from imported profiles',async()=>{
 const ctx=dataContext();
 ctx.fetch=async url=>({ok:true,text:async()=>url.includes('list.json')?'{}':JSON.stringify({PACKAGES_TEST:['com.example.app:gpu=adreno:cpu=sd8elite:aid'],PACKAGES_TEST_DEVICE:{MODEL:'Test',ANDROID_ID:'0123456789abcdef'}})});
 await ctx.COPG.loadAll();
 ctx.COPG.upsertPackage({pkg:'com.example.app',name:'Example',type:'device',deviceKey:'PACKAGES_TEST',with_cpu:true,cpuModel:'dimensity8350',aid:false},{clean:'com.example.app',type:'device',deviceKey:'PACKAGES_TEST'});
 const raw=ctx.COPG.config.PACKAGES_TEST[0];
 assert.ok(raw.includes(':gpu=adreno'));
 assert.ok(raw.includes(':cpu=dimensity8350'));
 assert.ok(!raw.includes(':aid'));
});
test('editing a display name preserves the native device codename and application tags',async()=>{const c=dataContext();const initial={PACKAGES_X:['com.example.game:cpu=sd8elite:aid'],PACKAGES_X_DEVICE:{NAME:'Xiaomi 13 Pro',DEVICE:'nuwa',MODEL:'2210132G',BRAND:'Xiaomi'}};c.fetch=async url=>({ok:true,text:async()=>url.includes('list.json')?'{}':JSON.stringify(initial)});await c.COPG.loadAll();const next=c.COPG.upsertDevice({name:'Mi Xiaomi',brand:'Xiaomi',model:'2210132G'},'PACKAGES_X_DEVICE');assert.equal(c.COPG.config[next.deviceKey].DEVICE,'nuwa');assert.equal(c.COPG.config[next.deviceKey].NAME,'Mi Xiaomi');assert.equal(c.COPG.config[next.packageKey][0],'com.example.game:cpu=sd8elite:aid');});
test('a renamed device cannot be overwritten by a new name or derived-key collision',async()=>{const c=dataContext();const initial={PACKAGES_MI_XIAOMI:['com.example.game:aid'],PACKAGES_MI_XIAOMI_DEVICE:{NAME:'Mi Xiaomi',DEVICE:'nuwa',MODEL:'2210132G',BRAND:'Xiaomi'}};c.fetch=async url=>({ok:true,text:async()=>url.includes('list.json')?'{}':JSON.stringify(initial)});await c.COPG.loadAll();const snapshot=JSON.stringify(c.COPG.config);assert.ok(c.COPG.deviceNameExists('Mi Xiaomi','other'));assert.throws(()=>c.COPG.upsertDevice({name:'mi xiaomi',model:'other',brand:'Test'}));assert.equal(JSON.stringify(c.COPG.config),snapshot);});
test('editing device metadata preserves PRODUCT and supports independent DEVICE, PRODUCT and props',async()=>{const c=dataContext();c.fetch=async()=>({ok:true,text:async()=>JSON.stringify({PACKAGES_X:[],PACKAGES_X_DEVICE:{NAME:'Profile',DEVICE:'codename',PRODUCT:'product_global',MODEL:'Model',BASE_OS:'Old'}})});await c.COPG.loadAll();let r=c.COPG.upsertDevice({name:'Profile',model:'Model'},'PACKAGES_X_DEVICE');assert.equal(c.COPG.config[r.deviceKey].PRODUCT,'product_global');r=c.COPG.upsertDevice({name:'Profile',model:'Model',device:'custom_device',product:'custom_product',props:{'ro.product.board':'test'},adv:{BASE_OS:'NextBase'}},r.deviceKey);const d=c.COPG.config[r.deviceKey];assert.equal(d.DEVICE,'custom_device');assert.equal(d.PRODUCT,'custom_product');assert.equal(d.BASE_OS,'NextBase');assert.equal(d.PROPS['ro.product.board'],'test');});
test('property editor validates bytes, keys and duplicate lines before changing a profile',async()=>{const c=dataContext();assert.equal(c.COPG.parseProps('ro.foo=one=two\nro.bar=')["ro.foo"],'one=two');for(const input of ['ro.foo=a\nro.foo=b','bad key=x','ro.foo='+('é'.repeat(46)),'ro.foo=x\u0000y'])assert.throws(()=>c.COPG.parseProps(input));const before=JSON.stringify(c.COPG.config);assert.throws(()=>c.COPG.upsertDevice({name:'Bad',model:'M',props:{'ro.foo':'x'.repeat(92)}}));assert.equal(JSON.stringify(c.COPG.config),before);});
test('exact per-app Android ID is validated, parsed and removed when disabled',async()=>{const c=dataContext();c.fetch=async url=>({ok:true,text:async()=>url.includes('list.json')?'{}':JSON.stringify({PACKAGES_THISDEVICE:[],PACKAGES_THISDEVICE_DEVICE:{}})});await c.COPG.loadAll();c.COPG.upsertPackage({pkg:'com.example.app',name:'App',type:'device',deviceKey:'PACKAGES_THISDEVICE',aid:true,androidId:'0123456789ABCDEF'},null);assert.equal(c.COPG.listPackages()[0].androidId,'0123456789abcdef');assert.ok(c.COPG.config.PACKAGES_THISDEVICE[0].includes(':aid=0123456789abcdef'));const before=JSON.stringify(c.COPG.config);assert.throws(()=>c.COPG.upsertPackage({pkg:'com.example.other',type:'device',deviceKey:'PACKAGES_THISDEVICE',aid:true,androidId:'oops'},null));assert.equal(JSON.stringify(c.COPG.config),before);c.COPG.upsertPackage({pkg:'com.example.app',type:'device',deviceKey:'PACKAGES_THISDEVICE',aid:false},{clean:'com.example.app',type:'device',deviceKey:'PACKAGES_THISDEVICE'});assert.ok(!c.COPG.config.PACKAGES_THISDEVICE[0].includes(':aid'));});
test('GPU spoof writes one gpu=<key> tag, replaces it and removes it when switched off',async()=>{const ctx=dataContext();ctx.fetch=async url=>({ok:true,text:async()=>url.includes('list.json')?'{}':JSON.stringify({PACKAGES_TEST:['com.example.app:gpu=adreno830:hidedev'],PACKAGES_TEST_DEVICE:{MODEL:'Test'}})});await ctx.COPG.loadAll();const ed={clean:'com.example.app',type:'device',deviceKey:'PACKAGES_TEST'};const base={pkg:'com.example.app',name:'Example',type:'device',deviceKey:'PACKAGES_TEST',hidedev:true};assert.equal(ctx.COPG.listPackages().find(p=>p.clean==='com.example.app').gpuModel,'adreno830');ctx.COPG.upsertPackage({...base,gpuModel:'adreno840'},ed);assert.equal(ctx.COPG.config.PACKAGES_TEST[0],'com.example.app:hidedev:gpu=adreno840');ctx.COPG.upsertPackage({...base,gpuModel:'../bad'},ed);assert.equal(ctx.COPG.config.PACKAGES_TEST[0],'com.example.app:hidedev');ctx.COPG.upsertPackage({...base,gpuModel:'adreno830'},ed);ctx.COPG.upsertPackage({...base,gpuModel:''},ed);assert.equal(ctx.COPG.config.PACKAGES_TEST[0],'com.example.app:hidedev');});
