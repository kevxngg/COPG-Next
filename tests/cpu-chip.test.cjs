// The native CPU → chip table and the WebUI's chip → CPU table describe the same phones.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('native CPU chips match the WebUI table and the shipped cpuinfo files',()=>{
  const native=read('src/include/profile_compat.hpp').match(/cpuChips\[\]\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(native,'cpuChips table exists');
  const rows=[...native[1].matchAll(/\{"([^"]+)",\s*"([^"]+)",\s*"([^"]+)"\}/g)].map(m=>[m[1],m[2]]);
  const web=read('webroot/js/copg-data.js').match(/const SOC_CPU=\{([^}]*)\}/)[1];
  const pairs=[...web.matchAll(/'([^']+)':'([^']+)'/g)].map(m=>[m[2],m[1]]);
  assert.deepEqual(new Map(rows.map(([k,s])=>[k,s.toUpperCase()])),new Map(pairs));
  for(const [key,soc] of rows)assert.match(read('module/CPU/cpuinfo_'+key),new RegExp('Hardware\\s*:.*'+soc),key);
});
