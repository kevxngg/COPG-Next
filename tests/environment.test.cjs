const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
async function setup(config={}) {
  const c={console,setTimeout,clearTimeout,TextEncoder,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;
  c.fetch=async u=>({ok:true,text:async()=>u.includes('list.json')?'{}':JSON.stringify(config)});
  vm.createContext(c);
  if(fs.existsSync('webroot/js/environment-config.js'))vm.runInContext(fs.readFileSync('webroot/js/environment-config.js','utf8'),c);
  vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);await c.COPG.loadAll();
  assert.equal(typeof c.EnvironmentConfig?.normalize,'function','Environment validation must exist');return c;
}
const profile={sim:{enabled:true,operator:'21407',carrier:'COPG Test',country:'ES'},location:{enabled:true,latitude:40.4168,longitude:-3.7038,altitude:667,accuracy:5,interval_ms:1000},region:{enabled:true,locale:'es-ES',timezone:'Europe/Madrid'}};
test('disabled groups stay inert and enabling one does not enable the others',async()=>{
 const c=await setup(),off=c.EnvironmentConfig.normalize({});
 assert.ok(['sim','location','region'].every(k=>off[k].enabled===false));
 c.COPG.setEnvironment('com.example.probe',{sim:profile.sim});
 const e=c.COPG.getEnvironment('com.example.probe');
 assert.equal(e.sim.country,'es');assert.equal(e.location.enabled,false);assert.equal(e.region.enabled,false);
 assert.equal(c.COPG.listPackages()[0].type,'environment');
 assert.equal(c.COPG.config.PACKAGES_TEST,undefined);
 assert.equal(c.COPG.getEnvironment('com.example.probe.control').sim.enabled,false);
});
test('malformed enabled profiles and wildcard targets are rejected before any mutation',async()=>{
 const c=await setup();const before=JSON.stringify(c.COPG.config);
 for(const e of [
  {...profile,location:{...profile.location,latitude:91}},
  {...profile,location:{...profile.location,longitude:NaN}},
  {...profile,location:{...profile.location,accuracy:-1}},
  {...profile,sim:{...profile.sim,operator:'abc'}},
  {...profile,sim:{...profile.sim,carrier:'Comma,escape'}},
  {...profile,region:{...profile.region,timezone:'Unknown/Zone'}},
  {...profile,sim:{...profile.sim,enabled:'true'}},
 ]) assert.throws(()=>c.COPG.setEnvironment('com.example.probe',e),/SIM|Ubicación|Región|Activación/);
 assert.throws(()=>c.COPG.setEnvironment('com.example.*',profile));
 assert.equal(JSON.stringify(c.COPG.config),before);
});
test('environment updates preserve Build/CPU/AID selections and unrelated tags',async()=>{
 const base={PACKAGES_TEST:['com.example.probe:cpu=sd8elite:aid:future'],PACKAGES_TEST_DEVICE:{MODEL:'Test',ANDROID_ID:'0123456789abcdef'}};
 const c=await setup(base);c.COPG.setEnvironment('com.example.probe',profile);
 assert.equal(c.COPG.config.PACKAGES_TEST[0],base.PACKAGES_TEST[0]);
 assert.equal(c.COPG.listPackages().length,1);assert.equal(c.COPG.listPackages()[0].environment.region.enabled,true);
 c.COPG.removeEnvironment('com.example.probe');
 assert.equal(c.COPG.config.PACKAGES_TEST[0],base.PACKAGES_TEST[0]);assert.equal(c.COPG.listPackages().length,1);
});
test('disabled environment-only records remain visible and can be deleted',async()=>{
 const c=await setup();c.COPG.setEnvironment('com.example.probe',profile);
 c.COPG.setEnvironment('com.example.probe',{});
 assert.equal(c.COPG.listPackages().length,1);assert.equal(c.COPG.listPackages()[0].environment.sim.enabled,false);
 c.COPG.deletePackage('com.example.probe','environment',null);
 assert.equal(c.COPG.listPackages().length,0);
});
test('renaming a package moves its environment without affecting a similar package',async()=>{
 const c=await setup({cpu_spoof:{blacklist:['com.example.probe'],cpu_only_packages:[]}});
 c.COPG.setEnvironment('com.example.probe',profile);
 c.COPG.setEnvironment('com.example.probe.control',{});
 c.COPG.upsertPackage({pkg:'com.example.renamed',type:'blocked'}, {clean:'com.example.probe',type:'blocked',deviceKey:null});
 assert.equal(c.COPG.getEnvironment('com.example.renamed').region.enabled,true);
 assert.equal(c.COPG.getEnvironment('com.example.probe').region.enabled,false);
 assert.equal(c.COPG.getEnvironment('com.example.probe.control').region.enabled,false);
 assert.equal(JSON.stringify(c.COPG.config.cpu_spoof.blacklist),JSON.stringify(['com.example.renamed']));
});
test('renaming cannot overwrite another environment-only destination',async()=>{
 const c=await setup({cpu_spoof:{blacklist:['com.example.a'],cpu_only_packages:[]}});
 c.COPG.setEnvironment('com.example.a',profile);c.COPG.setEnvironment('com.example.b',{sim:{...profile.sim,carrier:'Destination'}});
 const before=JSON.stringify(c.COPG.config);
 assert.ok(c.COPG.locate('com.example.b','com.example.a'));
 assert.throws(()=>c.COPG.upsertPackage({pkg:'com.example.b',type:'blocked'},{clean:'com.example.a',type:'blocked'}));
 assert.equal(JSON.stringify(c.COPG.config),before);
 // Adding another capability to the very same app must retain its environment.
 c.COPG.upsertPackage({pkg:'com.example.b',type:'blocked'},null);
 assert.equal(c.COPG.getEnvironment('com.example.b').sim.carrier,'Destination');
});
test('cached package reads do not repeatedly construct timezone formatters',async()=>{
 const c=await setup();let calls=0;
 c.Intl={getCanonicalLocales:Intl.getCanonicalLocales,DateTimeFormat:function(...args){calls++;return new Intl.DateTimeFormat(...args);}};
 c.COPG.setEnvironment('com.example.probe',profile);
 for(let i=0;i<40;i++)c.COPG.listPackages();
 assert.equal(calls,1,'Warm tab switches must reuse validated environment data');
});
