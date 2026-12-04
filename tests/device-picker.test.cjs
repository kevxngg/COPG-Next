const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('device profile picker reuses full phone artwork and releases it when closed',()=>{
 const nodes=new Map(),attached=[],released=[];
 function node(){const children=new Map();return {style:{},dataset:{},classList:{add(){},remove(){},toggle(){}},addEventListener(event,fn){this[event]=fn},querySelector(s){if(!children.has(s))children.set(s,node());return children.get(s)},appendChild(){},replaceChildren(){this.cleared=true},setAttribute(){},value:''};}
 const get=s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)};
 const device={key:'PACKAGES_PIXEL_9_DEVICE',pkgKey:'PACKAGES_PIXEL_9',name:'Google Pixel 9',brand:'Google',model:'Pixel 9'};
 const ctx={window:{COPG:{listDevices:()=>[device]},DeviceArt:{present:d=>d,attach:(host,d,options)=>attached.push({host,d,options}),release:list=>released.push(list)}},document:{body:{insertAdjacentHTML(){}},querySelector:get,getElementById:id=>get('#'+id),querySelectorAll:()=>[],createElement:node,createDocumentFragment:node},I18N:{t:k=>k},requestAnimationFrame:fn=>fn()};ctx.COPG=ctx.window.COPG;vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/devicepicker.js','utf8'),ctx);ctx.window.DevicePicker.open('PACKAGES_PIXEL_9',()=>{});assert.equal(attached.length,1);assert.equal(attached[0].d.key,device.key);assert.equal(attached[0].options.interactiveCredits,false);get('#dpClose').click();assert.ok(released.includes(get('#dpList')));assert.equal(get('#dpList').cleared,true);
});
