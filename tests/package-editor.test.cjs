// Package editor (app, device, options in groups) and the package cards.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
const modals=read('webroot/js/modals.js'),form=modals.slice(modals.indexOf('id="packageForm"'),modals.indexOf('<!-- CONFIRM DELETE -->'));
test('every option row of the editor belongs to exactly one group',()=>{
 const rows=new Set([...form.matchAll(/id="(pf\w+Row)"/g)].map(m=>m[1]));for(const m of modals.matchAll(/TW_ROW\('(\w+)'/g))rows.add('pf'+m[1]+'Row');rows.delete('pfCpuRow');   // model picker, shown under pfWithCpuRow
 const src=read('webroot/js/spoof-groups.js'),g=src.slice(src.indexOf('const GROUPS'),src.indexOf('];',src.indexOf('const GROUPS')));
 const grouped=[...g.matchAll(/\['(pf\w+Row)'/g)].map(m=>m[1]);
 assert.equal(new Set(grouped).size,grouped.length);assert.deepEqual(grouped.sort(),[...rows].sort());
});
test('a required field in a closed group cannot block Save silently',()=>assert.match(form,/novalidate/));
async function data(cfg){const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;c.fetch=async u=>({ok:true,text:async()=>u.includes('GPU/manifest')?read('module/GPU/manifest.json'):JSON.stringify(u.includes('list.json')?{}:cfg)});vm.createContext(c);vm.runInContext(read('webroot/js/copg-data.js'),c);await c.COPG.loadAll();await c.COPG.getGpuModels();return c.COPG;}
test('a card says in words what the game sees, the most useful first',async()=>{
 const C=await data({PACKAGES_A:['com.a:cow:dnd:cpu=sd8elite:gpu=adreno830:refresh=120:ram=16','com.b:blocked','com.c'],PACKAGES_A_DEVICE:{MODEL:'A'}});
 const of=p=>JSON.parse(JSON.stringify(C.gameOptions(C.listPackages().find(x=>x.clean===p))));
 assert.deepEqual(of('com.a'),[{text:'Snapdragon 8 Elite'},{text:'Adreno 830'},{text:'120 Hz'},{text:'16 GB RAM'},{key:'tag_cow'},{key:'tag_dnd'}]);
 assert.deepEqual(of('com.b'),[{key:'tag_block'}]);assert.deepEqual(of('com.c'),[]);
});
