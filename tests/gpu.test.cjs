const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const manifest=JSON.parse(fs.readFileSync('module/GPU/manifest.json','utf8'));
test('GPU manifest keeps the original format and passes the native validation rules',()=>{
  assert.ok(Array.isArray(manifest)&&manifest.length>=2);
  const keys=new Set();
  for(const m of manifest){
    assert.match(m.key,/^[a-z0-9_]{1,32}$/);assert.ok(!keys.has(m.key));keys.add(m.key);
    assert.equal(typeof m.name,'string');
    for(const [f,max] of [['renderer',127],['vendor',63]])assert.match(m[f],new RegExp(`^[\x20-\x7e]{1,${max}}$`));
    for(const f of ['vendor_id','device_id'])if(m[f]!==undefined){assert.match(m[f],/^0x[0-9A-Fa-f]{1,8}$/);assert.notEqual(parseInt(m[f],16),0);}
  }
  // The original's two presets stay (catalog games use gpu=adreno830 / gpu=adreno840).
  assert.ok(keys.has('adreno830')&&keys.has('adreno840'));
});
test('preview copy matches the module manifest and catalog gpu= tags point at known models',()=>{
  assert.equal(fs.readFileSync('webroot/data/gpu-models.json','utf8'),fs.readFileSync('module/GPU/manifest.json','utf8'));
  const keys=new Set(manifest.map(m=>m.key));
  const catalog=JSON.parse(fs.readFileSync('webroot/data/package-presets.json','utf8'));
  for(const p of catalog.packages)for(const t of p.suggestedTags||[])if(t.startsWith('gpu='))assert.ok(keys.has(t.slice(4)),t);
});
