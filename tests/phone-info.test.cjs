// Home shows the real hardware of the phone; Settings lets the user pick the font.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const LANGS=fs.readdirSync('webroot/js/lang');
function load(extra={}){const ctx={document:{getElementById:()=>null},...extra};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('webroot/js/phone-info.js','utf8'),ctx);return ctx.PhoneInfo;}
// Read on a real Redmi Note 13 (Android 16).
const redmi=['Redmi Note 13','','','Redmi','Xiaomi','23129RAA4G','SM6225','QTI','bengal','16','36','@@FREQ','1900800','2803200','@@CORES','8','@@GPU','GLES: Qualcomm, Adreno (TM) 610, OpenGL ES 3.2 V@0615.91 (GIT@a63fb93269)','Adreno610v2','@@MEM','MemTotal:        7787792 kB','@@SIZE','Physical size: 1080x2400','@@HZ','120.00001','90.0','60.000004'].join('\n');
const plain=o=>JSON.parse(JSON.stringify(o));
test('a real phone reads as a short summary',()=>{
 assert.deepEqual(plain(load().parse(redmi)),{name:'Redmi Note 13',model:'23129RAA4G',cpu:'Qualcomm SM6225',cores:8,ghz:'2.80',gpu:'Adreno 610',gles:'OpenGL ES 3.2',ram:8,usable:'7.4',screen:'1080 × 2400',hz:120,android:'16',sdk:36});
});
test('Home > System shows the hardware in one line each',async()=>{
 const els={};const ctx={I18N:{t:k=>({hw_cores:'{n} cores',hw_usable:'{n} GB usable'})[k]},COPG:{hasBridge:()=>true,execCommand:async()=>redmi},document:{getElementById:id=>els[id]??={}}};
 await load(ctx).start();
 assert.equal(els.hwPhone.textContent,'Redmi Note 13 · 23129RAA4G');assert.equal(els.hwCpu.textContent,'Qualcomm SM6225 · 8 cores · 2.80 GHz');
 assert.equal(els.hwGpu.textContent,'Adreno 610 · OpenGL ES 3.2');assert.equal(els.hwRam.textContent,'8 GB · 7.4 GB usable');assert.equal(els.hwScreen.textContent,'1080 × 2400 · 120 Hz');
 const html=fs.readFileSync('webroot/index.html','utf8');for(const id of Object.keys(els))assert.ok(html.includes(`id="${id}"`),id);
});
test('chips COPG knows by name show that name',()=>{
 const p=load({COPG:{cpuNameOfSoc:s=>s==='SM8750'?'Snapdragon 8 Elite':''}});
 assert.equal(p.parse(redmi.replace('SM6225','SM8750')).cpu,'Snapdragon 8 Elite');
});
test('what the phone does not report stays empty, never a guess',()=>{
 const r=load().parse(['','','','samsung','samsung','SM-A155F','','','mt6789','@@FREQ','@@CORES','0','@@GPU','','@@MEM','@@SIZE','@@HZ'].join('\n'));
 assert.equal(r.name,'Samsung SM-A155F');assert.equal(r.cpu,'mt6789');
 for(const k of ['gpu','ghz','ram','screen','hz'])assert.ok(!r[k],k);
 assert.equal(load().parse('').name,'');
});
test('Mali and PowerVR names, and an overridden resolution, are read too',()=>{
 const p=load();
 assert.equal(p.parse('@@GPU\nGLES: ARM, Mali-G57 MC2, OpenGL ES 3.2 v1.r32').gpu,'Mali-G57 MC2');
 assert.equal(p.parse('@@GPU\n\nAdreno740v2').gpu,'Adreno 740');
 assert.equal(p.parse('@@SIZE\nPhysical size: 1440x3120\nOverride size: 1080x2340').screen,'1440 × 3120');
});
test('every language has the hardware and font texts',()=>{
 for(const f of LANGS){let d;vm.runInNewContext(fs.readFileSync('webroot/js/lang/'+f,'utf8'),{I18N:{register:(_,x)=>{d=x;}}});
  for(const k of ['hw_phone','hw_cpu','hw_gpu','hw_ram','hw_screen','hw_cores','hw_usable','set_font','font_figtree','font_phone','font_iphone','font_pixel','font_phone_hint'])assert.ok(d[k],f+' '+k);
  assert.match(d.hw_cores,/\{n\}/);assert.match(d.hw_usable,/\{n\}/);}
});
test('each font choice has a style and ships its licence',()=>{
 const css=fs.readFileSync('webroot/css/tokens.css','utf8');
 for(const k of ['phone','iphone','pixel'])assert.match(css,new RegExp(`\\[data-font="${k}"\\]`));
 for(const f of ['OFL.txt','OFL-Inter.txt','OFL-GoogleSansFlex.txt'])assert.match(fs.readFileSync('webroot/fonts/'+f,'utf8'),/SIL Open Font License/);
 assert.match(fs.readFileSync('webroot/js/intro.js','utf8'),/copg-font/);   // applied before the first paint
});
test('catalog games keep an icon even when the store no longer lists them',()=>{
 const al=JSON.parse(fs.readFileSync('webroot/images/apps/aliases.json','utf8'));
 for(const p of ['com.tencent.tmgp.gnyx','com.pubg.newstate','com.mobilelegends.mi'])assert.ok(fs.existsSync(`webroot/images/apps/${al[p]||p}.webp`),p);
});
