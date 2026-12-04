const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup(bridge) {
 let observer, calls = 0, images = 0, id = 0;
 const timers = new Map();
 const ctx = { console, Date, setTimeout(fn, ms) { timers.set(++id,{fn,ms}); return id; },clearTimeout(id){timers.delete(id);},
  Image: class { constructor(){this.style={};images++;} set src(value){this.onerror?.();} },
  IntersectionObserver: class { constructor(fn){observer=fn;} observe(){} unobserve(){} disconnect(){} },
  COPG: {hasBridge:()=>bridge, getInstalledPackages: async()=>new Set(), batchFetchIcons:()=>{calls++;}} };
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/icons.js','utf8'),ctx);
 const el={dataset:{},isConnected:true,innerHTML:'',get firstChild(){return this.innerHTML?'svg':null;},querySelector(){return this.innerHTML.includes('<svg')?{}:null;},appendChild(){}};
 return {ctx,el,timers,get calls(){return calls;},get images(){return images;},observe(){observer([{target:el,isIntersecting:true}]);}};
}
test('browser preview keeps local placeholders without requesting missing icon files',async()=>{
 const s=setup(false);s.ctx.Icons.load(s.el,'com.example.app','Example');s.observe();await new Promise(setImmediate);
 assert.equal(s.images,0);
});
test('a missing icon schedules at most one download batch per session',async()=>{
 const s=setup(true);s.ctx.Icons.load(s.el,'com.example.app','Example');s.observe();await new Promise(setImmediate);
 for(let round=0;round<3;round++) {const timers=[...s.timers.values()];s.timers.clear();timers.forEach(t=>t.fn());await new Promise(setImmediate);}
 assert.equal(s.calls,1);
});

test('refresh invalidates consumers that cache icon-bearing rows', async()=>{
 const s=setup(true);
 const revision=s.ctx.Icons.revision;
 await s.ctx.Icons.refresh();
 assert.ok(s.ctx.Icons.revision > revision);
});

test('a row removed while Android enumeration is pending cannot start icon work', async()=>{
 const s=setup(true);let complete;
 s.ctx.COPG.getInstalledPackages=()=>new Promise(resolve=>{complete=resolve;});
 s.ctx.Icons.load(s.el,'com.example.app','Example');s.observe();
 s.el.isConnected=false;complete(new Set());await new Promise(setImmediate);
 assert.equal(s.images,0);assert.equal(s.timers.size,0);
});
