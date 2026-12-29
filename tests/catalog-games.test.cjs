const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const extras=()=>read('tools/extra-packages.json').packages;
const catalog=read('webroot/data/package-presets.json').packages,names=read('module/list.json'),aliases=read('webroot/images/apps/aliases.json');
// System apps: the phone always has its own icon for them.
const system=new Set(['com.android.camera','com.sec.android.app.camera','com.oplus.camera','com.android.settings']);

test('popular games added by COPG Next are in the catalog, with their name and no suggested device or options',()=>{
  const wanted=['com.miHoYo.GenshinImpact','com.HoYoverse.hkrpgoversea','com.HoYoverse.Nap','com.roblox.client','jp.konami.pesam','com.axlebolt.standoff2','com.carxtech.sr','com.h73.jhqyna'];
  const list=extras();
  assert.equal(list.length,17);
  for(const pkg of wanted)assert.ok(list.some(g=>g.package===pkg),pkg);
  for(const game of list){
    assert.equal(names[game.package],game.name);
    const rows=catalog.filter(r=>r.package===game.package);
    // No device nor tag has been tested for these: the user picks it.
    assert.deepEqual(rows,[{package:game.package,name:game.name,deviceKey:null,suggestedTags:[]}]);
  }
});
test('every game that COPG Next names ships a picture',()=>{
  const all=new Set([...catalog.map(r=>r.package),...Object.keys(names)]);
  const missing=[...all].filter(p=>!system.has(p)&&!fs.existsSync(`webroot/images/apps/${aliases[p]||p}.webp`));
  assert.deepEqual(missing,[]);
});
