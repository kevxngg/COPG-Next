const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const extras=()=>read('tools/extra-packages.json').packages;
const catalog=read('webroot/data/package-presets.json').packages,names=read('module/list.json'),aliases=read('webroot/images/apps/aliases.json');
// System apps: the phone always has its own icon for them.
const system=new Set(['com.android.camera','com.sec.android.app.camera','com.oplus.camera','com.android.settings']);

test('popular games added by COPG Next are in the catalog',()=>{
  const wanted=['com.miHoYo.GenshinImpact','com.HoYoverse.hkrpgoversea','com.HoYoverse.Nap','com.roblox.client','jp.konami.pesam','com.axlebolt.standoff2','com.carxtech.sr','com.h73.jhqyna'];
  const list=extras();
  assert.equal(list.length,17);
  for(const pkg of wanted)assert.ok(list.some(g=>g.package===pkg),pkg);
  for(const game of list){
    assert.equal(names[game.package],game.name);
    assert.deepEqual(catalog.filter(r=>r.package===game.package),[game]);
  }
});
test('each added game with a higher FPS or graphics option gets a device whose chip, GPU and screen agree',()=>{
  const config=read('module/COPG.json'),keys=f=>new Set((read(f).models||read(f)).map(m=>m.key));
  const cpus=keys('module/CPU/manifest.json'),gpus=keys('module/GPU/manifest.json');
  const chip={SM8650:['sd8gen3','adreno750'],SM8750:['sd8elite','adreno830'],SM8850:['sd8elite_g5','adreno840']};
  // These games offer nothing above 60 FPS on Android (or are not out yet): no device can make an option appear.
  const none=['com.HoYoverse.Nap','com.sega.persona5.the.phantomx.en','com.gryphline.endfield.gp','com.netease.anantana'];
  for(const g of extras()){
    if(none.includes(g.package)){assert.deepEqual([g.deviceKey,g.suggestedTags],[null,[]],g.package);continue;}
    const device=config[g.deviceKey+'_DEVICE'];assert.ok(device,g.package);
    const [cpu,gpu]=chip[device.SOC_MODEL];assert.ok(cpus.has(cpu)&&gpus.has(gpu));
    assert.ok(g.suggestedTags.includes('cpu='+cpu)&&g.suggestedTags.includes('gpu='+gpu)&&g.suggestedTags.includes('refresh=120'),g.package);
    assert.equal(g.untested,true,g.package);
  }
});
test('untested suggestions are labelled, activate one by one with all their options, and stay out of Activate all',async()=>{
  const vm=require('node:vm');const c={console,setTimeout,clearTimeout};c.window=c;c.fetch=async u=>({ok:true,text:async()=>JSON.stringify(u.includes('list.json')?names:read('module/COPG.json'))});
  vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);
  await c.COPG.loadAll();c.COPG.setPackageCatalog(read('webroot/data/package-presets.json'));
  const row=c.COPG.listPackages().find(p=>p.clean==='com.netease.dfjsna');
  assert.equal(row.untested,true);
  assert.equal(c.COPG.listPackages().find(p=>p.clean==='com.epicgames.fortnite').untested,false);
  assert.ok(!c.COPG.catalogPackages().includes('com.netease.dfjsna'));
  assert.equal(c.COPG.activateCatalog(['com.netease.dfjsna']),1);
  const on=c.COPG.listPackages().find(p=>p.clean==='com.netease.dfjsna');
  assert.deepEqual([on.type,on.deviceKey,on.cpuModel,on.gpuModel,on.tweaks.refresh],['device','PACKAGES_REDMAGIC_9_PRO','sd8gen3','adreno750','120']);
});
test('every game that COPG Next names ships a picture',()=>{
  const all=new Set([...catalog.map(r=>r.package),...Object.keys(names)]);
  const missing=[...all].filter(p=>!system.has(p)&&!fs.existsSync(`webroot/images/apps/${aliases[p]||p}.webp`));
  assert.deepEqual(missing,[]);
});
