// Device page (its games first) and the grouped device editor.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const plain=o=>JSON.parse(JSON.stringify(o));
const SD8G3={NAME:'Phone A',MODEL:'NEW-A',SOC_MODEL:'SM8650',SOC_MANUFACTURER:'QTI',BOARD:'pineapple',FINGERPRINT:'brand/prod/dev:15/AP3A.240617.008/20250910:user/release-keys'};
async function data(config,catalog){
 const c={console,setTimeout,clearTimeout,btoa:s=>Buffer.from(s).toString('base64')};c.window=c;
 c.fetch=async url=>({ok:true,text:async()=>JSON.stringify(url.includes('list.json')?{}:config)});
 vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/copg-data.js','utf8'),c);await c.COPG.loadAll();if(catalog)c.COPG.setPackageCatalog({packages:catalog});return c.COPG;}
const two=()=>({cpu_spoof:{blacklist:['com.blocked.app'],cpu_only_packages:['com.cpu.only:cpu=sd888']},
 PACKAGES_A:['com.a.one:cow:cpu=sd8gen3:gpu=adreno750:refresh=120'],PACKAGES_A_DEVICE:{...SD8G3},
 PACKAGES_B:['com.b.one:cow:cpu=sd8elite:gpu=adreno830:refresh=144','com.b.two:cow:blocked'],PACKAGES_B_DEVICE:{NAME:'Phone B',MODEL:'NEW-B',SOC_MODEL:'SM8750'}});

test('a new game gets the options and the chip of its device',async()=>{const C=await data(two());
 assert.deepEqual(plain(C.addGames('PACKAGES_A',[{pkg:'com.new.game',name:'New game'}])),{added:1,moved:0});
 assert.equal(C.config.PACKAGES_A[1],'com.new.game:cow:cpu=sd8gen3:gpu=adreno750');assert.equal(C.listPackages().find(p=>p.clean==='com.new.game').name,'New game');});
test('a catalog game keeps its suggested options, with the chip of the device it joins',async()=>{
 const C=await data(two(),[{package:'com.cat.game',name:'Cat',deviceKey:'PACKAGES_B',suggestedTags:['cow','cpu=sd8elite','gpu=adreno830','refresh=120']}]);
 C.addGames('PACKAGES_A',[{pkg:'com.cat.game',name:'Cat'}]);assert.deepEqual(plain(C.listPackages().find(p=>p.clean==='com.cat.game').tags).sort(),['cow','cpu=sd8gen3','gpu=adreno750','refresh=120']);});
test('a game that used another device moves with its own options and never stays in both',async()=>{const C=await data(two());
 assert.deepEqual(plain(C.addGames('PACKAGES_A',[{pkg:'com.b.one'},{pkg:'com.b.two'},{pkg:'com.cpu.only'},{pkg:'com.blocked.app'},{pkg:'com.a.one'}])),{added:0,moved:4});
 assert.deepEqual(plain(C.config.PACKAGES_B),[]);assert.deepEqual(plain(C.config.cpu_spoof.blacklist),[]);assert.deepEqual(plain(C.config.cpu_spoof.cpu_only_packages),[]);
 const tags=k=>plain(C.listPackages().find(p=>p.clean===k).tags).sort();
 assert.deepEqual(tags('com.b.one'),['cow','cpu=sd8gen3','gpu=adreno750','refresh=144']);
 assert.deepEqual(tags('com.b.two'),['blocked','cow','gpu=adreno750'],'Block CPU is the user\'s choice');
 assert.deepEqual(tags('com.blocked.app'),['cow','cpu=sd8gen3','gpu=adreno750']);
 assert.equal(C.config.PACKAGES_A.filter(p=>p.startsWith('com.a.one')).length,1);});
test('adding to a device that no longer exists changes nothing',async()=>{const C=await data(two());const before=JSON.stringify(C.config);
 assert.throws(()=>C.addGames('PACKAGES_GONE',[{pkg:'com.b.one'}]));assert.equal(JSON.stringify(C.config),before);});

test('the fingerprint says its Android version',async()=>{const C=await data({});
 assert.equal(C.fingerprintAndroid(SD8G3.FINGERPRINT),'15');assert.equal(C.fingerprintAndroid('not a fingerprint'),'');assert.equal(C.fingerprintAndroid(''),'');
 assert.equal(C.androidMismatch('14',SD8G3.FINGERPRINT),'15');assert.equal(C.androidMismatch('15.0',SD8G3.FINGERPRINT),'');
 assert.equal(C.androidMismatch('',SD8G3.FINGERPRINT),'','empty keeps the real version: nothing to compare');assert.equal(C.androidMismatch('14','weird'),'');});
test('choosing a chip fills every chip field, and keeps a board the maker named itself',async()=>{const C=await data({});
 assert.deepEqual(plain(C.chipFields('sd8elite','pineapple')),{SOC_MODEL:'SM8750',SOC_MANUFACTURER:'QTI',BOARD:'sun'});
 assert.deepEqual(plain(C.chipFields('sd8elite','houji')),{SOC_MODEL:'SM8750',SOC_MANUFACTURER:'QTI'});
 assert.deepEqual(plain(C.chipFields('tensor_g5','')),{SOC_MODEL:'Tensor G5',SOC_MANUFACTURER:'Google'});assert.equal(C.chipFields('9020',''),null);
 for(const k of C.chipKeys())assert.ok(C.chipFields(k,'')?.SOC_MODEL,k);});
test('chip values offered match the ones in the shipped profiles',async()=>{const shipped=JSON.parse(fs.readFileSync('module/COPG.json','utf8')),C=await data({});
 for(const d of Object.values(shipped)){if(!d?.SOC_MODEL)continue;const h=C.hardwareOf(d);if(!h.chosen)continue;
  const f=C.chipFields(h.chosen,'');assert.equal(f.SOC_MODEL.toUpperCase(),d.SOC_MODEL.toUpperCase(),d.NAME);assert.equal(f.SOC_MANUFACTURER,d.SOC_MANUFACTURER,d.NAME);
  assert.ok(!h.factory||h.factory===h.chosen,d.NAME+' would show a false chip warning');}});
test('the editor knows when the chosen chip is not the one of that model',async()=>{const C=await data({});
 assert.deepEqual(plain(C.hardwareOf({MODEL:'NX809J',SOC_MODEL:'SM8650'})),{cpu:'sd8elite_g5',gpu:'adreno840',chosen:'sd8gen3',factory:'sd8elite_g5'});
 assert.deepEqual(plain(C.hardwareOf({MODEL:'NEW',SOC_MODEL:'MT6989'})),{cpu:'',gpu:'',chosen:'',factory:''});});
test('games follow a chip change, except the ones with a chip of their own',async()=>{const cfg=two();cfg.PACKAGES_A.push('com.a.own:cow:cpu=sd888:gpu=adreno660');const C=await data(cfg);
 const before=C.hardwareOf(C.config.PACKAGES_A_DEVICE);C.config.PACKAGES_A_DEVICE.SOC_MODEL='SM8850';
 assert.equal(C.followChip('PACKAGES_A',before),1);
 assert.equal(C.config.PACKAGES_A[0],'com.a.one:cow:cpu=sd8elite_g5:gpu=adreno840:refresh=120');assert.equal(C.config.PACKAGES_A[1],'com.a.own:cow:cpu=sd888:gpu=adreno660');});

function page(){const c={document:{getElementById:()=>null,querySelector:()=>null}};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('webroot/js/device-page.js','utf8'),c);return c.DevicePage;}
const now=new Date(2026,11,29,18).getTime();
const entry=(at,rows,conflicts=[])=>({at,result:{rows,conflicts}});
test('each game says in one line how it is, from its last report',()=>{const s=(...a)=>plain(page().gameState(...a));
 assert.deepEqual(s(null,false,now),{kind:'off',key:'dp_not_installed'});
 assert.deepEqual(s(null,true,now),{kind:'none',key:'dp_unchecked'});
 assert.deepEqual(s(entry(now-36e5,[{key:'cpu',status:'ok'}]),true,now),{kind:'ok',key:'dp_checked_today'});
 assert.deepEqual(s(entry(now-3*864e5,[{key:'cpu',status:'ok'}]),true,now),{kind:'ok',key:'dp_checked_on',at:now-3*864e5});
 assert.deepEqual(s(entry(now,[{key:'cpu',status:'fail'},{key:'gpu',status:'warn'}]),true,now),{kind:'warn',key:'dp_saw_cpu'});
 assert.deepEqual(s(entry(now,[{key:'gpu',status:'fail'}],[{}]),true,now),{kind:'warn',key:'rep_hist_issues',n:2});});
test('real and simulated shows what really changes: no Android version set means the real one stays',()=>{
 const rows=plain(page().compareRows({model:'23129RAA4G',cpu:'Qualcomm SM6225',gpu:'Adreno 610',android:'16'},{model:'NEW-A',chip:'Snapdragon 8 Gen 3',gpu:'Adreno 750',android:''}));
 assert.deepEqual(rows.map(r=>[r.key,r.real,r.fake,!!r.same]),[['dev_model','23129RAA4G','NEW-A',false],['hw_cpu','SM6225','Snapdragon 8 Gen 3',false],['hw_gpu','Adreno 610','Adreno 750',false],['dp_android','16','16',true]]);
 const none=plain(page().compareRows({},{model:'NEW-A',chip:'',gpu:'',android:'15'}));
 assert.deepEqual(none.map(r=>[r.real,r.fake]),[['—','NEW-A'],['—','—'],['—','—'],['—','15']]);});

test('the editor keeps every field it had, inside the five groups',()=>{const src=fs.readFileSync('webroot/js/modals.js','utf8');const form=src.slice(src.indexOf('id="deviceForm"'),src.indexOf('<!-- PACKAGE MODAL -->'));
 for(const id of ['dfName','dfBrand','dfModel','dfDevice','dfProduct','dfManufacturer','dfFingerprint','dfAndroid','dfSdk','dfAndroidId','dfSerial','dfBoard','dfHardware','dfId','dfDisplay','dfBootloader','dfTags','dfType','dfCodename','dfSecPatch','dfIncremental','dfSocMan','dfSocModel','dfBaseOs','dfRadio','dfSku','dfOdmSku','dfProps'])
  assert.equal(form.split(`id="${id}"`).length,2,id);
 assert.match(form,/novalidate/,'a required field inside a closed group would block Save without a word');});
test('every text of the new screens exists in the 8 languages',()=>{
 const used=new Set();for(const f of ['device-page.js','modals.js','library.js','apppicker.js','spoof-groups.js'])for(const m of fs.readFileSync('webroot/js/'+f,'utf8').matchAll(/['"`:]((?:dp|de|pk)_[a-z_]+)/g))used.add(m[1]);
 assert.ok(used.size>25,String(used.size));
 for(const lang of fs.readdirSync('webroot/js/lang')){const t={};vm.runInNewContext(fs.readFileSync('webroot/js/lang/'+lang,'utf8'),{I18N:{register:(_,o)=>Object.assign(t,o)},window:{}});
  for(const k of used)assert.ok(typeof t[k]==='string'&&t[k].trim(),lang+' '+k);}});
