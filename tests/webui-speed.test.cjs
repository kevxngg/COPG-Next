// Long lists must not freeze the WebUI: they are painted, named and drawn in small steps.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function painter(cost=0){let now=0;const frames=[];
 const list={children:[],style:{},offsetHeight:900,appendChild(f){this.children.push(...f.items);}};
 const ctx={document:{createDocumentFragment:()=>({items:[],appendChild(x){this.items.push(x);}})},performance:{now:()=>now},requestAnimationFrame:f=>frames.push(f)};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/paint.js','utf8'),ctx);
 return {list,frames,run:(n,opts)=>ctx.paintInFrames(list,Array.from({length:n},(_,i)=>i),i=>{now+=cost;return i;},opts),step(){const f=frames.shift();f&&f();}};}
test('a long list shows its first rows at once and the rest over several frames, in order',()=>{
 const p=painter();let done=0;p.run(50,{onDone:()=>done++});
 assert.ok(p.list.children.length>=6&&p.list.children.length<=12);assert.equal(done,0);
 while(p.frames.length)p.step();
 assert.deepEqual(p.list.children,Array.from({length:50},(_,i)=>i));assert.equal(done,1);
});
test('slow rows give the frame back early but always advance',()=>{
 const p=painter(5);p.run(40);const first=p.list.children.length;p.step();const added=p.list.children.length-first;
 assert.ok(added>=1&&added<=4,String(added));
});
test('a newer paint stops the older one',()=>{
 const p=painter();let live=true,done=0;p.run(50,{current:()=>live,onDone:()=>done++});const n=p.list.children.length;
 live=false;while(p.frames.length)p.step();assert.equal(p.list.children.length,n);assert.equal(done,0);
});
test('app names are asked for in small groups, so the picker keeps responding',async()=>{
 const sizes=[],ctx={console,setTimeout,clearTimeout,btoa};ctx.window=ctx;
 ctx.ksu={exec(){},getPackagesInfo(s){const a=JSON.parse(s);sizes.push(a.length);return JSON.stringify(a.map(p=>({packageName:p,appLabel:'L '+p,isSystem:p==='com.a30'})));}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),ctx);
 const pkgs=Array.from({length:100},(_,i)=>'com.a'+i),out=await ctx.COPG.enrichApps(pkgs);
 assert.ok(Math.max(...sizes)<=24,String(sizes));assert.equal(sizes.reduce((a,b)=>a+b),100);
 assert.equal(Object.keys(out.labels).length,100);assert.equal(out.labels['com.a77'],'L com.a77');assert.deepEqual([...out.system],['com.a30']);
});
test('a placeholder icon is drawn only when its row comes into view',()=>{
 let seen;const ctx={IntersectionObserver:class{constructor(f){seen=f;}observe(){}unobserve(){}},COPG:{hasBridge:()=>false}};ctx.window=ctx;
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/icons.js','utf8'),ctx);
 const el={dataset:{},isConnected:true,innerHTML:'',get firstChild(){return this.innerHTML||null;}};
 ctx.Icons.load(el,'com.example.app','Example');assert.equal(el.innerHTML,'');
 seen([{target:el,isIntersecting:true}]);assert.match(el.innerHTML,/<svg/);
});
test('the interface font ships with the module and keeps the phone font for other scripts',()=>{
 const css=fs.readFileSync('webroot/css/tokens.css','utf8');
 const files=[...css.matchAll(/url\(['"]?\.\.\/(fonts\/[^'")]+)/g)].map(m=>m[1]);
 assert.ok(files.length>=2);for(const f of files)assert.equal(fs.readFileSync('webroot/'+f).subarray(0,4).toString(),'wOF2');
 assert.match(css,/--font-sans: 'Figtree', system-ui/);assert.ok(fs.existsSync('webroot/fonts/OFL.txt'));
});
