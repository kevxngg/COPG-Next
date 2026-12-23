const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(config={},names={},bridge){const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;c.ksu=bridge;c.fetch=async url=>({ok:true,text:async()=>JSON.stringify(url.includes('list.json')?names:config)});vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);return c;}
const remote={PACKAGES_NEW:['com.test.preset:cpu=sd8elite'],PACKAGES_NEW_DEVICE:{NAME:'New model',MODEL:'New'},PACKAGES_CUSTOM:['com.test.user:aid'],PACKAGES_CUSTOM_DEVICE:{NAME:'Remote overwrite',MODEL:'Remote'}};
test('fresh install has no enabled apps and all official presets remain in a separate catalog',()=>{const config=JSON.parse(fs.readFileSync('module/COPG.json','utf8'));assert.equal(Object.entries(config).filter(([k,v])=>k.startsWith('PACKAGES_')&&Array.isArray(v)).reduce((sum,[k,v])=>sum+v.length,0),0);const catalog=JSON.parse(fs.readFileSync('webroot/data/package-presets.json','utf8'));assert.ok(catalog.packages.length>=74);assert.ok(catalog.packages.some(p=>p.package==='com.garena.game.ffi'));});
test('catalog browsing is inert, dedupes active entries and preserves user profile state',async()=>{const initial={PACKAGES_CUSTOM:['com.test.user:aid'],PACKAGES_CUSTOM_DEVICE:{NAME:'Mine',MODEL:'Local'}};const c=setup(initial,{'com.test.user':'My app'});await c.COPG.loadAll();const before=JSON.stringify(c.COPG.config);c.COPG.setPackageCatalog({packages:[{package:'com.test.preset',name:'Preset',deviceKey:'PACKAGES_NEW',tags:['cpu=sd8elite']},{package:'com.test.user',name:'Catalog overwrite'},{package:'bad:aid',name:'Invalid'}]});const rows=c.COPG.listPackages();assert.equal(rows.length,2);const preset=rows.find(p=>p.clean==='com.test.preset');assert.equal(preset.type,'catalog');assert.equal(preset.with_cpu,false);assert.equal(preset.aid,false);assert.equal(preset.raw,'com.test.preset');assert.equal(rows.find(p=>p.clean==='com.test.user').name,'My app');assert.equal(JSON.stringify(c.COPG.config),before);});
test('sync merge adds missing device definitions without enabling presets or replacing local choices',async()=>{const initial={PACKAGES_CUSTOM:['com.test.user:aid'],PACKAGES_CUSTOM_DEVICE:{NAME:'Mine',MODEL:'Local'},app_environment:{'com.test.user':{region:{enabled:false,locale:'es-CO'}}}};const c=setup(initial);await c.COPG.loadAll();const merged=c.COPG.mergeCatalogConfig(initial,remote);assert.equal(merged.PACKAGES_CUSTOM_DEVICE.NAME,'Mine');assert.equal(merged.PACKAGES_CUSTOM[0],'com.test.user:aid');assert.deepEqual(Array.from(merged.PACKAGES_NEW),[]);assert.equal(merged.PACKAGES_NEW_DEVICE.MODEL,'New');assert.equal(merged.app_environment['com.test.user'].region.locale,'es-CO');assert.equal(JSON.stringify(c.COPG.config),JSON.stringify(initial));});
test('malformed catalog profiles cannot poison native reload',()=>{const c=setup();const next=c.COPG.mergeCatalogConfig({}, {PACKAGES_BAD_DEVICE:{MODEL:42},PACKAGES_OTHER_DEVICE:{PROPS:{'bad key':'value'}},PACKAGES_VALID_DEVICE:{MODEL:'Valid'}});assert.equal(next.PACKAGES_BAD_DEVICE,undefined);assert.equal(next.PACKAGES_OTHER_DEVICE,undefined);assert.equal(next.PACKAGES_VALID_DEVICE.MODEL,'Valid');});
test('CPU picker merges preserved custom manifests and shares one concurrent read',async()=>{let c,calls=0;const bridge={exec(cmd,opts,cb){calls++;const obj=cmd.endsWith('/manifest.json')?{models:[{key:'sd8elite',name:'New built-in'}]}:cmd.endsWith('/previous-models.json')?{models:[{key:'custom_old',name:'Imported old CPU'}]}:{models:[{key:'custom_new',name:'Imported new CPU'}]};setImmediate(()=>c[cb](0,JSON.stringify(obj),''));}};c=setup({}, {},bridge);const all=await Promise.all([c.COPG.getCpuModels(),c.COPG.getCpuModels()]);assert.ok(all[0].some(m=>m.key==='custom_old'));assert.ok(all[0].some(m=>m.key==='custom_new'));assert.equal(calls,3);});
test('editing a catalog game starts from the tags Activate would write',async()=>{const c=setup({PACKAGES_THISDEVICE:[],PACKAGES_THISDEVICE_DEVICE:{}});await c.COPG.loadAll();c.COPG.setPackageCatalog({packages:[{package:'com.test.fps',name:'FPS',deviceKey:'PACKAGES_THISDEVICE',suggestedTags:['cpu=sd8elite']},{package:'com.test.block',name:'Block',deviceKey:'PACKAGES_THISDEVICE',suggestedTags:['blocked']}]});const rows=c.COPG.listPackages();const fps=c.COPG.catalogEditorDefaults(rows.find(p=>p.clean==='com.test.fps'));assert.equal(fps.with_cpu,true);assert.equal(fps.cpuModel,'sd8elite');assert.equal(fps.type,'catalog');const block=c.COPG.catalogEditorDefaults(rows.find(p=>p.clean==='com.test.block'));assert.equal(block.blocked,true);assert.equal(block.with_cpu,false);const mine={clean:'x',type:'device',with_cpu:false};assert.equal(c.COPG.catalogEditorDefaults(mine),mine);});
test('device profiles with a shipped chip suggest the matching CPU',async()=>{const c=setup({PACKAGES_RM:[],PACKAGES_RM_DEVICE:{MODEL:'NX809J'},PACKAGES_OP:[],PACKAGES_OP_DEVICE:{MODEL:'PJZ110'},PACKAGES_PX:[],PACKAGES_PX_DEVICE:{MODEL:'Pixel 10'}});await c.COPG.loadAll();assert.equal(c.COPG.deviceCpuOf('PACKAGES_RM'),'sd8elite_g5');assert.equal(c.COPG.deviceCpuOf('PACKAGES_OP'),'sd8elite');assert.equal(c.COPG.deviceCpuOf('PACKAGES_PX'),'');assert.equal(c.COPG.deviceCpuOf(null),'');assert.equal(c.COPG.deviceCpuOf('PACKAGES_MISSING'),'');});
const shippedMap=name=>{const src=fs.readFileSync('webroot/js/copg-data.js','utf8');return JSON.parse(src.match(new RegExp(name+'=(\{[^}]*\})'))[1].replace(/'/g,'"'));};
test('every suggested device CPU exists in the CPU manifest',()=>{const keys=new Set(JSON.parse(fs.readFileSync('module/CPU/manifest.json','utf8')).models.map(m=>m.key));for(const v of Object.values(shippedMap('DEVICE_CPU')))assert.ok(keys.has(v),v);});
test('every suggested device GPU exists in the GPU manifest and matches a shipped profile',()=>{const keys=new Set(JSON.parse(fs.readFileSync('module/GPU/manifest.json','utf8')).map(m=>m.key));const models=new Set(Object.values(JSON.parse(fs.readFileSync('module/COPG.json','utf8'))).filter(v=>v&&v.MODEL).map(v=>v.MODEL));const gpu=shippedMap('DEVICE_GPU'),cpu=shippedMap('DEVICE_CPU');for(const [m,v] of Object.entries(gpu)){assert.ok(keys.has(v),v);assert.ok(models.has(m),m);}for(const m of Object.keys(cpu))assert.ok(models.has(m),m);});
test('picking a device suggests its GPU, and none for chips without a GPU profile',async()=>{const c=setup({PACKAGES_RM:[],PACKAGES_RM_DEVICE:{MODEL:'NX809J'},PACKAGES_X:[],PACKAGES_X_DEVICE:{MODEL:'2211133G'},PACKAGES_PX:[],PACKAGES_PX_DEVICE:{MODEL:'Pixel 9'}});await c.COPG.loadAll();assert.equal(c.COPG.deviceGpuOf('PACKAGES_RM'),'adreno840');assert.equal(c.COPG.deviceGpuOf('PACKAGES_X'),'adreno740');assert.equal(c.COPG.deviceCpuOf('PACKAGES_X'),'');assert.equal(c.COPG.deviceGpuOf('PACKAGES_PX'),'');});
test('the built-in CPU list (browser preview fallback) matches the CPU manifest',async()=>{const c=setup();const names=JSON.parse(JSON.stringify(await c.COPG.getCpuModels()));const man=JSON.parse(fs.readFileSync('module/CPU/manifest.json','utf8')).models;assert.deepEqual(names.map(m=>[m.key,m.name]),man.map(m=>[m.key,m.name]));});
test('a profile that carries its chip gets that chip\'s CPU and GPU without a model entry',async()=>{const c=setup({PACKAGES_A:[],PACKAGES_A_DEVICE:{MODEL:'NEW-1',SOC_MODEL:'SM8850'},PACKAGES_B:[],PACKAGES_B_DEVICE:{MODEL:'NEW-2',SOC_MODEL:'sm8750-ac'},PACKAGES_C:[],PACKAGES_C_DEVICE:{MODEL:'NEW-3',SOC_MODEL:'SM8650'},PACKAGES_D:[],PACKAGES_D_DEVICE:{MODEL:'NEW-4',SOC_MODEL:'MT6989'},PACKAGES_E:[],PACKAGES_E_DEVICE:{MODEL:'NX809J',SOC_MODEL:'SM8650'}});await c.COPG.loadAll();
  assert.deepEqual([c.COPG.deviceCpuOf('PACKAGES_A'),c.COPG.deviceGpuOf('PACKAGES_A')],['sd8elite_g5','adreno840']);
  assert.deepEqual([c.COPG.deviceCpuOf('PACKAGES_B'),c.COPG.deviceGpuOf('PACKAGES_B')],['sd8elite','adreno830']);
  assert.deepEqual([c.COPG.deviceCpuOf('PACKAGES_C'),c.COPG.deviceGpuOf('PACKAGES_C')],['sd8gen3','adreno750']);
  assert.deepEqual([c.COPG.deviceCpuOf('PACKAGES_D'),c.COPG.deviceGpuOf('PACKAGES_D')],['','']);
  assert.deepEqual([c.COPG.deviceCpuOf('PACKAGES_E'),c.COPG.deviceGpuOf('PACKAGES_E')],['sd8elite_g5','adreno840'],'the model table wins over the chip');
});
test('every chip-based CPU and GPU suggestion ships with the module',()=>{const cpus=new Set(JSON.parse(fs.readFileSync('module/CPU/manifest.json','utf8')).models.map(m=>m.key)),gpus=new Set(JSON.parse(fs.readFileSync('module/GPU/manifest.json','utf8')).map(m=>m.key));for(const v of Object.values(shippedMap('SOC_CPU')))assert.ok(cpus.has(v),v);for(const v of Object.values(shippedMap('SOC_GPU')))assert.ok(gpus.has(v),v);});
test('the new flagship profiles bring their real chip',async()=>{const cfg=JSON.parse(fs.readFileSync('module/COPG.json','utf8'));const c=setup(cfg);await c.COPG.loadAll();
  for(const [k,cpu,gpu] of [['PACKAGES_GALAXY_S25_ULTRA','sd8elite','adreno830'],['PACKAGES_GALAXY_S24_ULTRA','sd8gen3','adreno750'],['PACKAGES_ONEPLUS_15','sd8elite_g5','adreno840'],['PACKAGES_ROG_PHONE_9_PRO','sd8elite','adreno830']])
    assert.deepEqual([c.COPG.deviceCpuOf(k),c.COPG.deviceGpuOf(k)],[cpu,gpu],k);
  for(const [k,v] of Object.entries(cfg))if(k.endsWith('_DEVICE')&&v.FINGERPRINT&&v.ID){const f=v.FINGERPRINT;assert.ok(f.startsWith(v.BRAND+'/'+v.PRODUCT+'/'+v.DEVICE+':'),k+' fingerprint brand/product/device');if(k!=='PACKAGES_LEGION_Y700_(2023)_DEVICE')/* a real TB320FC differs here too */assert.ok(f.includes('/'+v.ID+'/'+v.INCREMENTAL+':'),k+' fingerprint id/incremental');}
});
test('the Snapdragon 8 Gen 3 cpuinfo is a valid 8-core SM8650 table',()=>{const s=fs.readFileSync('module/CPU/cpuinfo_sd8gen3','utf8');assert.equal((s.match(/^processor\t: \d+$/gm)||[]).length,8);assert.deepEqual((s.match(/^CPU part\t: (0x\w+)$/gm)||[]).map(x=>x.split(': ')[1]),['0xd80','0xd80','0xd81','0xd81','0xd81','0xd81','0xd81','0xd82']);assert.match(s,/\nHardware : Qualcomm Technologies, Inc SM8650\n$/);});

test('device profiles carry their chip as Android reports it (ro.soc.*)',()=>{
  const cfg=JSON.parse(require('node:fs').readFileSync('module/COPG.json','utf8'));
  const devices=Object.entries(cfg).filter(([k,v])=>k.endsWith('_DEVICE')&&v&&v.MODEL);
  let withChip=0;
  for(const [k,d] of devices){
    if(!d.SOC_MODEL&&!d.SOC_MANUFACTURER)continue;
    withChip++;
    if(d.SOC_MANUFACTURER==='QTI')assert.match(d.SOC_MODEL,/^SM\d{4}$/,k);
    else if(d.SOC_MANUFACTURER==='Google')assert.match(d.SOC_MODEL,/^Tensor G\d$/,k);
    else if(d.SOC_MANUFACTURER==='Mediatek')assert.match(d.SOC_MODEL,/^MT\d{4}$/,k);
    else assert.fail(k+': unexpected SOC_MANUFACTURER '+d.SOC_MANUFACTURER);
  }
  assert.ok(withChip>=28,'most profiles must carry their chip, got '+withChip);
});

test('picking a device always sets its chip\'s CPU and GPU, or turns them off when not shipped',async()=>{
  const c=setup({PACKAGES_A:[],PACKAGES_A_DEVICE:{MODEL:'A',SOC_MODEL:'SM8850'},PACKAGES_B:[],PACKAGES_B_DEVICE:{MODEL:'B',SOC_MODEL:'SM8650'},PACKAGES_C:[],PACKAGES_C_DEVICE:{MODEL:'C',SOC_MODEL:'SM8550'},PACKAGES_D:[],PACKAGES_D_DEVICE:{MODEL:'D',SOC_MODEL:'SM7750'},PACKAGES_P:[],PACKAGES_P_DEVICE:{MODEL:'P'}});
  await c.COPG.loadAll();
  const sw=(p,n,cur)=>JSON.parse(JSON.stringify(c.COPG.deviceHardwareSwitch(p,n,{cpuOn:false,cpuKey:'',blocked:false,gpuOn:false,gpuKey:'',...cur})));
  // First pick: both turned on with the chip's models.
  assert.deepEqual(sw(null,'PACKAGES_A',{}),{cpu:'sd8elite_g5',gpu:'adreno840'});
  // A → B: what A set follows to B.
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_B',{cpuOn:true,cpuKey:'sd8elite_g5',gpuOn:true,gpuKey:'adreno840'}),{cpu:'sd8gen3',gpu:'adreno750'});
  // A → D (no files for that chip): A's CPU and GPU are turned off instead of left mismatched.
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_C',{cpuOn:true,cpuKey:'sd8elite_g5',gpuOn:true,gpuKey:'adreno840'}),{cpu:'sd8gen2',gpu:'adreno740'});
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_D',{cpuOn:true,cpuKey:'sd8elite_g5',gpuOn:true,gpuKey:'adreno840'}),{cpu:'',gpu:''});
  // Hand-picked CPU/GPU are replaced by the new device's chip; Block CPU is kept.
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_B',{cpuOn:true,cpuKey:'9000',gpuOn:true,gpuKey:'immortalis_g720'}),{cpu:'sd8gen3',gpu:'adreno750'});
  assert.deepEqual(sw(null,'PACKAGES_B',{cpuOn:true,cpuKey:'sd8elite',gpuOn:true,gpuKey:'adreno830'}),{cpu:'sd8gen3',gpu:'adreno750'});
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_B',{blocked:true}),{cpu:null,gpu:'adreno750'});
  // A device without a shipped chip: CPU/GPU that were on are turned off, off ones stay off.
  assert.deepEqual(sw(null,'PACKAGES_P',{}),{cpu:null,gpu:null});
  assert.deepEqual(sw('PACKAGES_A','PACKAGES_P',{cpuOn:true,cpuKey:'sd8elite',gpuOn:true,gpuKey:'adreno830'}),{cpu:'',gpu:''});
});

test('every fingerprint agrees with its own profile fields',()=>{
  const cfg=JSON.parse(require('node:fs').readFileSync('module/COPG.json','utf8'));
  // No real firmware found for these yet, so their old values stay as they were.
  const unverified=new Set(['PACKAGES_HUAWEI_MATE_80_PRO_MAX_DEVICE']);
  for(const [k,d] of Object.entries(cfg)){
    if(!k.endsWith('_DEVICE')||!d.FINGERPRINT||unverified.has(k))continue;
    const m=/^([^/]+)\/([^/]+)\/([^:]+):([^/]+)\/([^/]+)\/([^:]+):user\/release-keys$/.exec(d.FINGERPRINT);
    assert.ok(m,k+' '+d.FINGERPRINT);
    for(const [f,i] of [['PRODUCT',2],['DEVICE',3],['ID',5]])if(d[f])assert.equal(d[f],m[i],k+' '+f);
  }
});
