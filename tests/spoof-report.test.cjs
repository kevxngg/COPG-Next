const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{execFileSync}=require('node:child_process');

function load(){
  const window={};
  vm.runInNewContext(fs.readFileSync('webroot/js/spoof-report.js','utf8'),{window});
  // Plain copies: objects from the sandbox have its own Array/Object prototypes.
  const plain=f=>(...a)=>JSON.parse(JSON.stringify(f(...a)));
  const r=window.SpoofReport;
  return {script:r.script,parse:plain(r.parse),evaluate:plain(r.evaluate),expectationOf:plain(r.expectationOf)};
}
const R=load();
const PKG='com.example.game';
const expect={pkg:PKG,device:true,cpu:'sd8elite_g5',gpu:'adreno840',java:true};
const LOG=[
  `I/COPGModule(  901): Module loaded`,
  `I/COPGModule(  901): [PKG] Processing: ${PKG}`,
  `I/COPGModule(  901): [SPOOF] Device spoofed: M098FE (Redmi)`,
  `I/COPGModule(  901): [PROP] ro.product.model -> 'M098FE' (read-back 'M098FE')`,
  `I/COPGModule(  901): [PROP] ro.soc.model -> 'SM8850' (read-back 'SM8850')`,
  `I/COPGModule(  901): [PROP] COW spoof done (2 props)`,
  `I/COPGModule(  901): [CPU] private namespace result=0 phase=mount(3)`,
  `I/COPGModule(  901): [GPU] Adreno (TM) 840 hooked=10`,
  `I/COPGEnvironment(  901): tweaks installed`,
];
const out=(log,{mounts=1,seen='Qualcomm SM8850',lspd=[],copg='on',pid='901'}={})=>[
  `@@PID ${pid}`,'@@LOG',...log,
  '@@SEEN_CPU',`mounts ${mounts}`,`Hardware\t: ${seen}`,'      6 CPU part\t: 0x002','      2 CPU part\t: 0x003',
  '@@REAL_CPU','Hardware\t: Qualcomm Technologies, Inc SM7435','      4 CPU part\t: 0xd05','      4 CPU part\t: 0xd41',
  '@@MODULES',`COPG ${copg}`,'zygisk_vector on','@@LSPD',...lspd,'@@END'].join('\n');
const byKey=r=>Object.fromEntries(r.rows.map(x=>[x.key,x]));

test('spoof report script only accepts a package name and parses as shell',()=>{
  assert.throws(()=>R.script("x'; rm -rf /"),/Invalid package/);
  const s=R.script(PKG);
  assert.match(s,/^P='com\.example\.game'$/m);
  assert.doesNotMatch(s,/\brm\b|pm clear|setprop|settings put/);
  // Linux CI has bash; on Windows use Git's bash (the PATH one may be WSL's).
  const win=[process.env.ProgramFiles,process.env.LOCALAPPDATA&&process.env.LOCALAPPDATA+'/Programs'].filter(Boolean).map(d=>d+'/Git/bin/bash.exe').find(f=>fs.existsSync(f));
  if(process.platform==='win32'&&!win)return;
  execFileSync(win||'bash',['-n'],{input:s});
});

test('spoof report: everything applied reads as ok',()=>{
  const p=R.parse(out(LOG));
  assert.equal(p.pid,901);assert.ok(p.complete);assert.equal(p.log.length,LOG.length);
  const r=R.evaluate(p,expect),k=byKey(r);
  assert.deepEqual(r.rows.map(x=>x.key),['loaded','device','cpu','gpu','java']);
  for(const row of r.rows)assert.equal(row.status,'ok',row.key);
  assert.deepEqual(r.conflicts,[]);
  assert.ok(k.device.detail.some(d=>d.k==='rep_prop'&&d.v.name==='ro.soc.model'&&d.v.value==='SM8850'));
  assert.deepEqual(k.device.detail[0],{k:'rep_device_spoofed',v:{model:'M098FE',brand:'Redmi'}});
  assert.deepEqual(k.gpu.detail[0],{k:'rep_gpu_hooked',v:{model:'Adreno (TM) 840',n:10}});
  assert.ok(k.cpu.detail.some(d=>d.k==='rep_cpu_seen'&&/0x002/.test(d.v.parts)));
});

test('spoof report flags a Vector/LSPosed scope and the Java engine stepping aside',()=>{
  const log=[...LOG.slice(0,-1),`W/COPGEngine(  901): ART already hooked by another framework (LSPosed/Vector?); Java hooks skipped for this app`];
  const r=R.evaluate(R.parse(out(log,{lspd:['io.github.nkr00711.xviphook']})),expect);
  assert.equal(byKey(r).java.status,'fail');
  assert.deepEqual(r.conflicts,[{k:'rep_c_lspd',v:{module:'io.github.nkr00711.xviphook'}}]);
});

test('spoof report: real CPU visible, wrong property and missing GPU hooks fail',()=>{
  const log=LOG.map(l=>l.replace("read-back 'SM8850'","read-back 'SM7435'").replace('result=0','result=-13')).filter(l=>!/\[GPU\]/.test(l));
  const r=R.evaluate(R.parse(out(log,{mounts:0,seen:'Qualcomm Technologies, Inc SM7435'})),expect),k=byKey(r);
  assert.equal(k.device.status,'fail');
  assert.ok(k.device.detail.some(d=>d.k==='rep_prop_wrong'&&d.v.back==='SM7435'));
  assert.equal(k.cpu.status,'fail');assert.equal(k.cpu.detail[0].k,'rep_cpu_error');assert.equal(k.cpu.detail[0].v.code,'-13');
  assert.equal(k.gpu.status,'fail');
});

test('spoof report: no COPG log points at Zygisk; a disabled module is a conflict',()=>{
  const r=R.evaluate(R.parse(out([],{copg:'off'})),expect);
  assert.deepEqual(r.rows.map(x=>[x.key,x.status]),[['loaded','fail']]);
  assert.deepEqual(r.conflicts.map(c=>c.k).sort(),['rep_c_disabled','rep_c_zygisk']);
  const none=R.evaluate(R.parse(out([],{pid:'none'})),expect);
  assert.equal(none.rows[0].detail[0].k,'rep_not_started');
});

test('spoof report only checks what the entry asks for',()=>{
  const r=R.evaluate(R.parse(out(LOG.slice(0,2))),{pkg:PKG,device:false,cpu:'',gpu:'',java:false});
  assert.deepEqual(r.rows.map(x=>x.key),['loaded']);
  assert.deepEqual(R.expectationOf({clean:PKG,type:'device',deviceKey:'PACKAGES_X',with_cpu:true,cpuModel:'',gpuModel:'adreno840',tweaks:{refresh:'185'}}),{pkg:PKG,device:true,cpu:'default',gpu:'adreno840',java:true,groups:['tweak.refresh'],files:false});
});

test('every spoof report string exists in all languages',()=>{
  const src=fs.readFileSync('webroot/js/spoof-report.js','utf8');
  const keys=new Set([...src.matchAll(/'(rep_[a-z_]+)'/g)].map(m=>m[1]).filter(k=>!k.endsWith('_')));
  for(const row of ['loaded','device','cpu','gpu','java','conflicts'])keys.add('rep_row_'+row);
  for(const st of ['ok','warn','fail','check'])keys.add('rep_state_'+st);
  for(const file of fs.readdirSync('webroot/js/lang')){
    const s=fs.readFileSync('webroot/js/lang/'+file,'utf8');
    for(const k of [...keys,'act_report','act_report_sub'])assert.match(s,new RegExp('\\n  '+k+': '),file+' '+k);
  }
});

test('spoof report reads a captured phone run (Vector scoping the app)',()=>{
  const P='com.kevxngg.copgprobe',L=m=>`I/COPGModule(17810): ${m}`,E=m=>`W/COPGEngine(17810): ${m}`,V=m=>`I/COPGEnvironment(17810): ${m}`;
  const text=['@@PID 17810','@@LOG',L('Module loaded'),L(`[PKG] Processing: ${P}`),L('[SPOOF] Device spoofed: M098FE (Redmi)'),
    L('[CPU] private mount requested options=1'),L('[CPU] private namespace queued=1 result=0'),L('[CPU] private namespace result=0 phase=done(6)'),
    E('ART already hooked by another framework (LSPosed/Vector?); Java hooks skipped for this app'),E('hook engine unavailable: stage -7'),
    V('bootstrap installed'),L('[GPU] Adreno (TM) 840 hooked=9'),'W/COPGEnvironment(17810): tweaks install: IllegalStateException: hook engine unavailable',
    '@@SEEN_CPU','mounts 1','Hardware\t: Qualcomm Technologies, Inc SM8850-AC','      8 CPU part\t: 0x00f',
    '@@REAL_CPU','      6 CPU part\t: 0xd05','      2 CPU part\t: 0xd0b','soc QTI SM7435','@@MODULES','COPG on','@@LSPD','io.github.nkr00711.xviphook','@@END'].join('\n');
  const r=R.evaluate(R.parse(text),{pkg:P,device:true,cpu:'sd8elite_g5',gpu:'adreno840',java:true});
  assert.deepEqual(r.rows.map(x=>[x.key,x.status]),[['loaded','ok'],['device','ok'],['cpu','ok'],['gpu','ok'],['java','fail']]);
  assert.deepEqual(r.conflicts,[{k:'rep_c_lspd',v:{module:'io.github.nkr00711.xviphook'}}]);
  assert.equal(r.rows[2].detail[1].v.hw,'QTI SM7435');
});

test('announcements: shown inside their dates, once, in the user language', () => {
  const ctx = { window: {}, document: {}, localStorage: { getItem: () => null, setItem() {} }, setTimeout() {} };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../webroot/js/announcements.js'), 'utf8'), ctx);
  const pick = (...a) => JSON.parse(JSON.stringify(ctx.Announcements.pick(...a)));
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../module/announcements.json'), 'utf8'));
  const at = s => new Date(s).getTime();
  assert.equal(pick(data, at('2026-12-23T23:59:00'), [], 'es'), null);
  assert.equal(pick(data, at('2026-12-24T00:01:00'), [], 'es').title, '¡Feliz Navidad!');
  assert.equal(pick(data, at('2026-12-26T23:30:00'), [], 'pt').title, 'Merry Christmas!');   // English fallback
  assert.equal(pick(data, at('2026-12-25T12:00:00'), ['christmas-2026'], 'es'), null);       // only once
  assert.equal(pick(data, at('2026-12-31T23:59:00'), [], 'de'), null);
  assert.equal(pick(data, at('2027-01-01T00:00:00'), ['christmas-2026'], 'de').id, 'new-year-2027');
  assert.equal(pick(data, at('2027-01-03T00:00:00'), [], 'es'), null);
  for (const a of data.announcements) for (const f of ['title', 'message'])
    for (const l of ['en', 'es', 'de', 'id', 'zh', 'th', 'ar', 'fa']) assert.ok(a[f][l], `${a.id} ${f} ${l}`);
  // Bad entries are skipped, not shown.
  assert.equal(pick({ announcements: [{ id: '<x>', from: '2026-01-01', until: '2026-12-31', title: 'x' }, { id: 'ok', from: 'bad', until: '2026-12-31', title: 'x' }] }, at('2026-06-01T12:00:00'), [], 'en'), null);
});

test('spoof report history: kept per app, newest first, capped, survives a reload', () => {
  const store = {};
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const fresh = () => { const window = {}; vm.runInNewContext(fs.readFileSync('webroot/js/spoof-report.js', 'utf8'), { window, localStorage }); return window.SpoofReport; };
  let r = fresh();
  const res = n => ({ rows: [{ key: 'loaded', status: n ? 'warn' : 'ok', detail: [] }], conflicts: [] });
  for (let i = 0; i < 7; i++) r.saveReport('com.a', res(i % 2), 'log ' + i);
  r.saveReport('com.b', res(0), '');
  r = fresh(); // WebUI closed and opened again
  const a = r.historyOf('com.a');
  assert.equal(a.length, 5);
  assert.equal(a[0].raw, 'log 6');
  assert.equal(r.historyOf('com.b').length, 1);
  assert.deepEqual(r.historyOf('com.none').length, 0);
  store['copg-rep-history'] = '{broken';
  assert.equal(fresh().historyOf('com.a').length, 0);
});

const R2=(()=>{const window={};vm.runInNewContext(fs.readFileSync('webroot/js/spoof-report.js','utf8'),{window});const r=window.SpoofReport;const plain=f=>(...a)=>JSON.parse(JSON.stringify(f(...a)));return {...R,compare:plain(r.compare),groupsOf:plain(r.groupsOf)};})();

test('spoof report: each requested Java group reads as installed, failed, missing or not reported',()=>{
  const V=m=>`I/COPGEnvironment(  901): ${m}`,W=m=>`W/COPGEnvironment(  901): ${m}`;
  const log=[...LOG.slice(0,-1),V('bootstrap installed'),V('SIM installed'),V('tweak.refresh installed'),
    W('tweak.dpi install: IllegalStateException: hook failed'),V('status mask=9 groups=bootstrap,SIM,tweak.refresh')];
  const groups=['SIM','location','tweak.refresh','tweak.dpi'];
  const r=R.evaluate(R.parse(out(log)),{...expect,groups}),f=byKey(r).features;
  assert.equal(f.status,'fail');
  assert.deepEqual(f.detail.slice(0,4).map(d=>[d.k,d.v.name]),[['rep_feat_ok','SIM'],['rep_feat_missing','location'],['rep_feat_ok','tweak.refresh'],['rep_feat_fail','tweak.dpi']]);
  assert.equal(f.detail[3].v.error,'IllegalStateException: hook failed');
  assert.deepEqual(f.detail[4],{k:'rep_feat_status',v:{mask:9,groups:'bootstrap, SIM, tweak.refresh'}});
  // No summary line yet (runtime still starting): unknown groups are a warning, not a failure.
  const early=R.evaluate(R.parse(out([...LOG.slice(0,-1),V('SIM installed')])),{...expect,groups:['SIM','region']});
  assert.equal(byKey(early).features.status,'warn');
  assert.equal(byKey(early).features.detail[1].k,'rep_feat_unknown');
  // all installed → ok; no groups requested → no row (older expectations still work)
  const ok=R.evaluate(R.parse(out([...LOG.slice(0,-1),V('SIM installed'),V('status mask=1 groups=SIM')])),{...expect,groups:['SIM']});
  assert.equal(byKey(ok).features.status,'ok');
  assert.equal(byKey(R.evaluate(R.parse(out(LOG)),expect)).features,undefined);
});

test('spoof report: GPU hook points and the game reading the fake identity',()=>{
  const E=m=>`I/COPGEngine(  901): ${m}`;
  const points=E('gpu: hook points: libGLESv2 glGetString=hooked, libEGL eglQueryString=absent, /vendor/lib64/egl/libGLESv2_adreno.so=hooked, libvulkan vkGetPhysicalDeviceProperties=failed');
  let g=byKey(R.evaluate(R.parse(out([...LOG,points,E('gpu: identity read via libGLESv2 glGetString'),E('gpu: identity read via libGLESv2 glGetString')])),expect)).gpu;
  assert.equal(g.status,'warn','a failed hook point is a warning');
  assert.deepEqual(g.detail.map(d=>d.k),['rep_gpu_hooked','rep_gpu_points','rep_gpu_points_failed','rep_gpu_read']);
  assert.deepEqual(g.detail[1].v,{n:2,total:4,names:'libGLESv2 glGetString, /vendor/lib64/egl/libGLESv2_adreno.so'});
  assert.equal(g.detail[2].v.names,'libvulkan vkGetPhysicalDeviceProperties');
  assert.equal(g.detail[3].v.via,'libGLESv2 glGetString');
  // Without the legacy "[GPU] … hooked=N" line, hooked points plus a read still mean applied.
  const noLegacy=LOG.filter(l=>!/\[GPU\]/.test(l));
  g=byKey(R.evaluate(R.parse(out([...noLegacy,E('gpu: hook points: libGLESv2 glGetString=hooked'),E('gpu: identity read via libGLESv2 glGetString')])),expect)).gpu;
  assert.equal(g.status,'ok');
  // Hooked but never read during the check: still ok, with a hint.
  g=byKey(R.evaluate(R.parse(out(LOG)),expect)).gpu;
  assert.equal(g.status,'ok');assert.equal(g.detail[g.detail.length-1].k,'rep_gpu_not_read');
});

test('spoof report compare: what changed since the previous run',()=>{
  const row=(key,status,detail=[])=>({key,status,detail});
  const prev={rows:[row('loaded','ok'),row('gpu','fail'),row('cpu','ok'),row('features','fail',[{k:'rep_feat_fail',v:{name:'SIM',error:'x'}},{k:'rep_feat_ok',v:{name:'tweak.dpi'}}])],conflicts:[{k:'rep_c_lspd',v:{module:'m'}}]};
  const next={rows:[row('loaded','ok'),row('gpu','ok'),row('java','ok'),row('features','ok',[{k:'rep_feat_ok',v:{name:'SIM'}},{k:'rep_feat_ok',v:{name:'tweak.dpi'}}])],conflicts:[]};
  assert.deepEqual(R2.compare(prev,next),[
    {k:'rep_cmp_changed',v:{row:'gpu',from:'fail',to:'ok'}},
    {k:'rep_cmp_added',v:{row:'java',to:'ok'}},
    {k:'rep_cmp_changed',v:{row:'features',from:'fail',to:'ok'}},
    {k:'rep_cmp_removed',v:{row:'cpu'}},
    {k:'rep_cmp_feature',v:{name:'SIM',from:'fail',to:'ok'}},
    {k:'rep_cmp_conflicts_gone',v:{n:1}},
  ]);
  assert.deepEqual(R2.compare(next,next),[]);
  assert.deepEqual(R2.compare(null,next),[]);
});

test('spoof report: requested Java groups come from the saved entry',()=>{
  const entry={clean:PKG,type:'device',deviceKey:'PACKAGES_X',aid:false,hidedev:false,mock:true,
    gsf:{on:false,literal:''},gaid:{on:false,literal:''},cell:{on:true,lac:'1',ci:'2'},playsrc:false,drm:{on:true,level:'L1'},
    environment:{sim:{enabled:true},location:{enabled:false},region:{enabled:true}},
    tweaks:{refresh:'',dpi:'480',imei:'',imsi:'',iccid:'',wifimac:'02:1A:7D:3C:9E:41',btmac:'',proxy:'',hidevpn:true,allowss:false}};
  assert.deepEqual(R2.groupsOf(entry),['SIM','region','identifier','google','signals','widevine','tweak.dpi','tweak.wifi_mac','tweak.hide_vpn']);
  // Value-tag objects that are off (gsf:{on:false}) and disabled environment groups ask for nothing.
  const quiet={clean:PKG,type:'device',deviceKey:'PACKAGES_X',gsf:{on:false},gaid:{on:false},cell:{on:false},drm:{on:false},
    environment:{sim:{enabled:false},location:{enabled:false},region:{enabled:false}},tweaks:{refresh:''}};
  assert.deepEqual(R2.groupsOf(quiet),[]);
  assert.equal(R.expectationOf(quiet).java,false);
  // environment-only entries (no device profile) still ask for their environment groups
  assert.deepEqual(R2.groupsOf({clean:PKG,type:'environment',environment:{location:{enabled:true}}}),['location']);
});

test('spoof report: ram, thermal, game mode and HDR tweaks are Java runtime groups', () => {
 const entry = { clean: PKG, type: 'device', deviceKey: 'PACKAGES_X', tweaks: { refresh: '', ram: '12', nothermal: true, gamemode: true, hdr: true, hidevpn: false } };
 assert.deepEqual(R2.groupsOf(entry), ['tweak.ram', 'tweak.thermal', 'tweak.game_mode', 'tweak.hdr']);
 assert.equal(R.expectationOf({ ...entry, tweaks: { gamemode: true } }).java, true);
 const V = m => `I/COPGEnvironment(  901): ${m}`;
 const log = [...LOG.slice(0, -1), V('tweak.ram installed'), V('tweak.hdr installed'), V('status mask=3 groups=tweak.ram,tweak.hdr')];
 const f = byKey(R.evaluate(R.parse(out(log)), { ...expect, groups: ['tweak.ram', 'tweak.hdr'] })).features;
 assert.equal(f.status, 'ok');
 // The final "status mask=…" summary and other info lines are not runtime errors.
 const java = byKey(R.evaluate(R.parse(out([...log, V('deoptimized 2/2 a.B.c')])), { ...expect, groups: ['tweak.ram', 'tweak.hdr'] })).java;
 assert.ok(!java.detail.some(d => d.k === 'rep_java_errors'), JSON.stringify(java));
});

test('spoof report: private system files (sysfs, ram) get their own row',()=>{
  const e={...expect,files:true},sys=(a,b)=>`I/COPGModule(  901): [SYS] ${a} of ${b} system files match the profile`;
  assert.equal(byKey(R.evaluate(R.parse(out([...LOG,sys(15,15)])),e)).files.status,'ok');
  const some=byKey(R.evaluate(R.parse(out([...LOG,sys(3,15)])),e)).files;
  assert.equal(some.status,'warn');assert.deepEqual(some.detail,[{k:'rep_files',v:{n:3,total:15}}]);
  assert.equal(byKey(R.evaluate(R.parse(out(LOG)),e)).files.detail[0].k,'rep_files_none');
  assert.equal(byKey(R.evaluate(R.parse(out(LOG)),expect)).files,undefined);
  const base={clean:PKG,type:'device',deviceKey:'PACKAGES_X'};
  assert.equal(R.expectationOf({...base,tweaks:{ram:'12'}}).files,true);
  assert.equal(R.expectationOf({...base,with_cpu:true,tweaks:{sysfs:true}}).files,true);
  assert.equal(R.expectationOf({...base,tweaks:{sysfs:true}}).files,false);   // nothing chosen to show
});
