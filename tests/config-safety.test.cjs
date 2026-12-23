// Settings safety: unreadable COPG.json is never overwritten, failed saves roll the
// model back, undo, single-call atomic writes, base64 backups and automatic backups.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const CFG='/data/adb/modules/COPG/COPG.json',LST='/data/adb/modules/COPG/list.json';
const ORIGINAL={PACKAGES_MINE:['com.test.mine:blocked'],PACKAGES_MINE_DEVICE:{NAME:'Mine',MODEL:'Mine'}};
/* files: path -> text | {error, exists}. failCommit: the atomic commit script fails. */
function setup({files={},failCommit=false}={}){
  const commands=[];const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s,'binary').toString('base64')};c.window=c;
  const state={files:{[CFG]:JSON.stringify(ORIGINAL),[LST]:'{"com.test.mine":"My name"}',...files},failCommit};
  c.ksu={exec(cmd,opts,cb){commands.push(cmd);let out='',errno=0,err='';
    const cat=/^cat '?([^'\s]+)'?$/.exec(cmd),probe=/^if \[ -e (\S+) \]; then echo yes; else echo no; fi$/.exec(cmd);
    if(cat){const f=state.files[cat[1]];if(f===undefined){errno=1;err='cat: '+cat[1]+': No such file or directory';}else if(typeof f==='object'){errno=1;err=f.error;}else out=f;}
    else if(probe){const f=state.files[probe[1]];out=f===undefined?'no\n':'yes\n';}
    else if(cmd.includes('# COPG_ATOMIC_COMMIT')&&state.failCommit){errno=1;err='injected commit failure';}
    else if(/^(curl|wget|busybox wget) /.test(cmd))out=JSON.stringify(cmd.includes('package-presets.json')?{packages:[]}:cmd.includes('list.json')?{}:{PACKAGES_NEW_DEVICE:{MODEL:'New'}});
    else if(cmd.startsWith('ls -1 /sdcard/Download/COPG'))out=(state.ls||'')+(cmd.includes('@@AUTO')?'@@AUTO\n'+(state.autoLs||''):'');
    setImmediate(()=>c[cb](errno,out,err));}};
  vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);
  return {c,COPG:c.COPG,commands,state};
}
/* Files staged by base64 in a command: [{path, text}] */
function staged(cmd){return [...cmd.matchAll(/printf %s '([A-Za-z0-9+/=]+)' \| base64 -d >>? '([^']+)'/g)].map(m=>({path:m[2],text:Buffer.from(m[1],'base64').toString('utf8')}));}
const commitsOf=commands=>commands.filter(x=>x.includes('# COPG_ATOMIC_COMMIT'));
const plain=v=>JSON.parse(JSON.stringify(v));

test('unreadable COPG.json is reported and never overwritten by save, commit or sync',async()=>{
  const {COPG,commands}=setup({files:{[CFG]:'{"PACKAGES_MINE": [broken'}});
  const res=await COPG.loadAll();
  assert.equal(res.ok,false);
  assert.deepEqual(plain(COPG.unreadable).map(u=>u.file),['COPG.json']);
  await assert.rejects(COPG.save(),e=>e.code==='config_unreadable');
  await assert.rejects(COPG.commit(()=>COPG.upsertPackage({pkg:'com.test.new',type:'blocked'},null)),e=>e.code==='config_unreadable');
  assert.ok(!COPG.listPackages().some(p=>p.clean==='com.test.new'),'the refused edit is rolled back');
  await assert.rejects(COPG.syncFromGitHub(),e=>e.code==='config_unreadable');
  assert.equal(commitsOf(commands).length,0,'nothing may be written while the config is unreadable');
});

test('a cat failure that is not "missing" is unreadable; a missing or empty file starts empty',async()=>{
  let s=setup({files:{[CFG]:{error:'cat: COPG.json: Permission denied'}}});
  await s.COPG.loadAll();
  assert.deepEqual(plain(s.COPG.unreadable).map(u=>u.file),['COPG.json']);
  await assert.rejects(s.COPG.save());
  s=setup({files:{[CFG]:undefined}});delete s.state.files[CFG];
  assert.equal((await s.COPG.loadAll()).ok,true);
  assert.deepEqual(plain(s.COPG.unreadable),[]);
  await s.COPG.save();
  assert.equal(commitsOf(s.commands).length,1);
  s=setup({files:{[CFG]:'  \n'}});
  assert.equal((await s.COPG.loadAll()).ok,true);
  assert.deepEqual(plain(s.COPG.config),{});
  s=setup({files:{[CFG]:'[1,2]'}});
  assert.equal((await s.COPG.loadAll()).ok,false,'a JSON array is not a COPG.json');
});

test('retry after the file is fixed loads it and saving works again',async()=>{
  const {COPG,state,commands}=setup({files:{[CFG]:'{oops'}});
  await COPG.loadAll();
  state.files[CFG]=JSON.stringify(ORIGINAL);
  assert.equal((await COPG.loadAll()).ok,true);
  assert.equal(COPG.config.PACKAGES_MINE[0],'com.test.mine:blocked');
  await COPG.save();
  assert.equal(commitsOf(commands).length,1);
});

test('restore may replace an unreadable config, but a list-only restore may not rewrite it',async()=>{
  const {COPG,commands}=setup({files:{[CFG]:'{oops'}});
  await COPG.loadAll();
  await assert.rejects(COPG.restoreFromText('{"com.a":"A"}','list'),e=>e.code==='config_unreadable');
  assert.equal(commitsOf(commands).length,0);
  await COPG.restoreFromText(JSON.stringify(ORIGINAL),'config');
  assert.deepEqual(plain(COPG.unreadable),[]);
  assert.equal(commitsOf(commands).length,1);
});

test('a failed save rolls the model back so a later save cannot write the failed change',async()=>{
  const {COPG,commands,state}=setup({failCommit:true});
  await COPG.loadAll();
  const before=JSON.stringify(COPG.config),names=JSON.stringify(COPG.names);
  await assert.rejects(COPG.commit(()=>COPG.deleteDevice('PACKAGES_MINE_DEVICE')));
  assert.equal(JSON.stringify(COPG.config),before);
  assert.equal(JSON.stringify(COPG.names),names);
  await assert.rejects(COPG.commit(()=>COPG.upsertPackage({pkg:'com.test.added',name:'Added',type:'device',deviceKey:'PACKAGES_MINE_DEVICE'},null)));
  assert.equal(JSON.stringify(COPG.config),before);
  // a thrown mutation is rolled back too (nothing half-applied)
  await assert.rejects(COPG.commit(()=>{COPG.deleteDevice('PACKAGES_MINE_DEVICE');throw Error('boom');}));
  assert.equal(JSON.stringify(COPG.config),before);
  state.failCommit=false;
  await COPG.save();
  const written=staged(commitsOf(commands).pop()).find(f=>f.path.endsWith('/0.new'));
  assert.deepEqual(JSON.parse(written.text),ORIGINAL,'the next save writes the real settings, not the failed edit');
});

test('undo restores the previous settings and refuses once something else changed',async()=>{
  const {COPG}=setup();
  await COPG.loadAll();
  const before=JSON.stringify(COPG.config);
  const out=await COPG.commit(()=>COPG.deleteDevice('PACKAGES_MINE_DEVICE'));
  assert.equal(COPG.config.PACKAGES_MINE_DEVICE,undefined);
  await COPG.undo(out.before,out.revision);
  assert.equal(JSON.stringify(COPG.config),before);
  assert.equal(COPG.nameFor('com.test.mine'),'My name');
  const del=await COPG.commit(()=>COPG.deletePackage('com.test.mine','device','PACKAGES_MINE'));
  await COPG.commit(()=>COPG.upsertPackage({pkg:'com.test.other',type:'blocked'},null));
  await assert.rejects(COPG.undo(del.before,del.revision),e=>e.code==='undo_stale');
});

test('a save is one bridge call: staging, checks and the atomic move in one script',async()=>{
  const {COPG,commands}=setup();
  await COPG.loadAll();
  COPG.upsertPackage({pkg:'com.test.x',type:'blocked'},null);
  const n=commands.length;
  await COPG.save();
  const calls=commands.slice(n);
  assert.equal(calls.length,1);
  const script=calls[0];
  assert.match(script,/# COPG_ATOMIC_COMMIT/);
  assert.match(script,/\[ \$\(wc -c < '[^']+0\.new'\) -eq \d+ \]/,'staged copy is size-checked before the move');
  assert.ok(script.indexOf('began=1')<script.search(/mv -f '[^']*0\.new'/),'nothing is replaced before all files are staged');
  const files=staged(script);
  assert.deepEqual(JSON.parse(files[0].text).cpu_spoof.blacklist,['com.test.x']);
  assert.equal(JSON.parse(files[1].text)['com.test.mine'],'My name');
  assert.ok(!commands.slice(n).some(x=>/^chmod 644 \/data|^chcon .*COPG\.json$/.test(x)),'no redundant chmod/chcon after the commit');
});

test('edits during a normal save get the saving message, not the catalog-update one',async()=>{
  const {c,COPG}=setup();
  await COPG.loadAll();
  const toasts=[];c.showToast=m=>toasts.push(m);
  const bridge=c.ksu.exec;let release;const reached=new Promise(r=>{c.ksu.exec=(cmd,o,cb)=>{if(cmd.includes('# COPG_ATOMIC_COMMIT')){release=()=>bridge(cmd,o,cb);r();}else bridge(cmd,o,cb);};});
  const saving=COPG.save();await reached;
  assert.throws(()=>COPG.upsertPackage({pkg:'com.test.during',type:'blocked'},null),/Saving your last change/);
  assert.equal(COPG.busy,true);
  release();await saving;
  assert.equal(COPG.busy,false);
  assert.ok(!toasts.some(t=>/catalog/i.test(t)));
});

test('backups and logs travel as base64: backslashes and quotes are written byte for byte',async()=>{
  const {COPG,commands}=setup();
  await COPG.loadAll();
  COPG.upsertPackage({pkg:'com.test.q',name:'Back\\slash "quote" \'single\' \\n',type:'blocked'},null);
  await COPG.backupConfig();
  await COPG.saveLog('line with \\n backslash and \'quote\'\n');
  const writes=commands.filter(x=>x.includes('/sdcard/Download/COPG'));
  assert.ok(!writes.some(x=>/^echo /.test(x)),'no echo of raw text');
  const all=writes.flatMap(staged);
  const list=all.find(f=>/list-\d{8}-\d{6}\.json\.part$/.test(f.path));
  assert.equal(JSON.parse(list.text)['com.test.q'],'Back\\slash "quote" \'single\' \\n');
  const log=all.find(f=>/COPG-LOG-.*\.txt\.part$/.test(f.path));
  assert.equal(log.text,'line with \\n backslash and \'quote\'\n');
  assert.ok(writes.some(x=>/mv -f '[^']+\.part' '[^']+\.json'/.test(x)),'staged then renamed');
});

test('sync, restore and content updates take an automatic backup first; only 10 are kept',async()=>{
  const {COPG,commands}=setup();
  await COPG.loadAll();
  await COPG.syncFromGitHub();
  const auto=commands.findIndex(x=>x.includes('COPG-auto-'));
  const commit=commands.findIndex(x=>x.includes('# COPG_ATOMIC_COMMIT'));
  assert.ok(auto>=0&&auto<commit,'auto-backup runs before the files are replaced');
  assert.match(commands[auto],/tail -n \+11/);
  assert.match(commands[auto],/cp '\/data\/adb\/modules\/COPG\/COPG\.json'/);
  // root-only: never on shared storage; private dir and files
  const script=commands[auto];
  assert.ok(script.includes("'/data/adb/copg-next/backups/COPG-auto-"),'auto copy goes to the root-only dir');
  assert.ok(!/cp [^\n]*'\/sdcard\//.test(script),'nothing is copied to /sdcard');
  assert.match(script,/umask 077/);
  assert.match(script,/chmod 0700 '\/data\/adb\/copg-next\/backups'/);
  assert.match(script,/chmod 0600 '[^']+COPG-auto-[^']+\.part'/);
  assert.match(script,/chown root:root/);
  assert.match(script,/ls -1 '\/data\/adb\/copg-next\/backups' [^\n]*tail -n \+11/,'pruning runs in the root-only dir');
  assert.match(script,/rm -f '\/sdcard\/Download\/COPG'\/COPG-auto-\*\.json/,'old shared-storage auto copies are removed');
  const n=commands.length;
  await COPG.restoreFromText(JSON.stringify(ORIGINAL),'config');
  assert.ok(commands.slice(n).some(x=>x.includes('COPG-auto-')));
});

test('backups are listed from both places: manual from Download/COPG, automatic from the root-only dir',async()=>{
  const {COPG,state,commands}=setup();
  // a stale auto copy on shared storage is not offered; the root-only one is
  state.ls='COPG-20261201-101010.json\nlist-20261201-101010.json\nCOPG-auto-20261130-080000.json\n';
  state.autoLs='COPG-auto-20261202-090000.json\nlist-auto-20261202-090000.json\n';
  const sets=plain(await COPG.listBackups());
  assert.equal(sets.length,2);
  assert.deepEqual(sets[0],{ts:'20261202-090000',auto:true,configFile:'COPG-auto-20261202-090000.json',listFile:'list-auto-20261202-090000.json',file:null});
  assert.equal(sets[1].auto,false);
  // reading (and so restoring) resolves each name to its own directory
  const AUTO='/data/adb/copg-next/backups';
  assert.equal(COPG.AUTO_BACKUP_DIR,AUTO);
  state.files[AUTO+'/COPG-auto-20261202-090000.json']=JSON.stringify(ORIGINAL);
  state.files['/sdcard/Download/COPG/COPG-20261201-101010.json']=JSON.stringify(ORIGINAL);
  await COPG.loadAll();
  assert.equal((await COPG.restoreBackup({configFile:'COPG-auto-20261202-090000.json'})).saved,true);
  assert.equal((await COPG.restoreBackup({configFile:'COPG-20261201-101010.json'})).saved,true);
  assert.ok(commands.includes(`cat '${AUTO}/COPG-auto-20261202-090000.json'`));
  assert.ok(commands.includes("cat '/sdcard/Download/COPG/COPG-20261201-101010.json'"));
  await assert.rejects(COPG.restoreBackup({file:'../COPG.json'}),/Invalid backup filename/);
});

test('CPU import is one atomic transaction (cpuinfo 0444 + manifest + custom list)',async()=>{
  const {COPG,commands}=setup();
  await COPG.loadAll();
  await COPG.importCpuModel('My Chip','processor\t: 0\nHardware\t: Test\n');
  assert.ok(!commands.some(x=>/> \/data\/adb\/modules\/COPG\/CPU\//.test(x)),'no direct redirect onto the final files');
  const commit=commitsOf(commands).pop();
  const files=staged(commit);
  assert.equal(files.length,3);
  assert.match(commit,/chmod 0444 '[^']+0\.new'/);
  assert.match(commit,/mv -f '[^']+0\.new' '\/data\/adb\/modules\/COPG\/CPU\/cpuinfo_my_chip'/);
  assert.ok(JSON.parse(files[1].text).models.some(m=>m.key==='my_chip'));
});

test('icon batches use their own script and keep only verified images',async()=>{
  const {COPG,commands}=setup();
  const s=COPG.iconBatchScript(['com.example.a']);
  assert.match(s,/\.part\./);
  assert.match(s,/89504e47\*\|ffd8ff\*/);
  assert.match(s,/mv -f "\$t" "\$f"/);
  assert.match(s,/rm -f "\$0"/);
  // shell escapes survive: literal & in the APKPure sed, BRE groups in the F-Droid grep
  assert.ok(s.includes('s/&amp;/\\&/g'));
  assert.ok(s.includes('[^\\"]*\\.\\(png\\|webp\\)'));
  await COPG.batchFetchIcons(['com.example.a']);
  await COPG.batchFetchIcons(['com.example.b']);
  const scripts=commands.map(x=>/> '([^']+icons_fetch_[^']+\.sh)'/.exec(x)).filter(Boolean).map(m=>m[1]);
  assert.equal(scripts.length,2);
  assert.notEqual(scripts[0],scripts[1]);
});

test('duplicate device names use a translatable error',async()=>{
  const {c,COPG}=setup();
  c.I18N={t:k=>k==='err_profile_exists'?'TRANSLATED':k};
  await COPG.loadAll();
  assert.throws(()=>COPG.upsertDevice({name:'Mine',model:'Other'},null),e=>e.message==='TRANSLATED'&&e.code==='profile_exists');
  for(const f of fs.readdirSync('webroot/js/lang')){
    const s=fs.readFileSync('webroot/js/lang/'+f,'utf8');
    for(const k of ['err_profile_exists','save_busy','cfg_unreadable','cfg_unreadable_save','cfg_retry','undo','toast_undone','undo_stale','relaunch_prompt','relaunch_now','backup_auto','lang_load_failed'])
      assert.match(s,new RegExp('\\n  '+k+': "[^"]+"'),f+' '+k);
  }
  assert.doesNotMatch(fs.readFileSync('webroot/js/copg-data.js','utf8'),/Ya existe un perfil/);
});
