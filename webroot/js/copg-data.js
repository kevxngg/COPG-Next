/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   copg-data.js — COPG.json / list.json data layer
   (bridge + parse + model + persistence; no DOM)

   COPG.json shape (shared with zygisk/binaries):
     "cpu_spoof": { blacklist:[pkg…], cpu_only_packages:[pkg…] }   // global, optional
     "PACKAGES_<KEY>":        [ "com.x:blocked", "com.y:with_cpu" ] // a device's game list
     "PACKAGES_<KEY>_DEVICE": { BRAND, DEVICE, MANUFACTURER, MODEL,
                                FINGERPRINT, PRODUCT, SERIAL?, ANDROID_ID?, ANDROID_VERSION?, SDK_INT?,
                                // ANDROID_ID = a per-app SEED: zygisk derives a distinct id per package (seed+pkg hash)
                                // optional extra Build fields (JNI + COW), all strings:
                                BOARD?, HARDWARE?, DISPLAY?, ID?, BOOTLOADER?, TAGS?, TYPE?,
                                SECURITY_PATCH?, INCREMENTAL?, CODENAME?, SOC_MANUFACTURER?, SOC_MODEL? }
   Insertion order of keys is meaningful and preserved on save (keyOrder).
   Package tags are colon suffixes: pkg:blocked, pkg:with_cpu, pkg:cow, pkg:aid (per-app ANDROID_ID opt-in).
   Logic ported from the previous WebUI (old.js) for full parity.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {

  const MODULE_DIR = '/data/adb/modules/COPG';
  // syncInFlight: Sync / Restore / content update rewriting the files.
  // saveInFlight: an ordinary save of the user's own edit. Both block edits, with their own message.
  let syncInFlight=false,saveInFlight=false,syncRevision=0;
  /* Translated message with an English fallback (the data layer also runs without I18N in tests). */
  const tr=(key,fallback)=>{const s=w.I18N?I18N.t(key):key;return s&&s!==key?s:fallback;};
  function ensureMutable(){
    if(syncInFlight||saveInFlight){
      const message=syncInFlight?tr('sync_busy','Wait for the catalog update to finish.'):tr('save_busy','Saving your last change, try again in a moment.');
      if(w.showToast)w.showToast(message);throw Error(message);
    }
  }
  /* Bumped on every change to the in-memory model, so views can skip repaints cheaply. */
  let dataRevision=0;
  const touch=()=>{dataRevision++;};
  const CONFIG_PATH = `${MODULE_DIR}/COPG.json`;
  const LIST_PATH   = `${MODULE_DIR}/list.json`;
  const BACKUP_DIR  = '/sdcard/Download/COPG';
  const AUTO_BACKUP_DIR = '/data/adb/copg-next/backups';   // root-only: automatic copies hold device IDs
  const LOG_DIR     = '/sdcard/Download/COPG/LOGS';
  // GitHub "Sync" — same source the module's update_config.sh pulls from
  // (AlirezaParsi/COPG, JSON branch). Downloaded straight to stdout, parsed +
  // applied + saved through the normal path; downloads go through the WebView's
  // fetch, falling back to curl over HTTPS only (both verify TLS certificates).
  // COPG.json / list.json live under module/ in the repo; branch stays JSON (this
  // repo is PR'd into JSON), so only the path carries the module/ prefix.
  const SYNC_CONFIG_URL = 'https://raw.githubusercontent.com/kevxngg/COPG-Next/refs/heads/JSON/module/COPG.json';
  const SYNC_LIST_URL   = 'https://raw.githubusercontent.com/kevxngg/COPG-Next/refs/heads/JSON/module/list.json';

  /* ─── KernelSU exec bridge (Promise wrapper, from old.js) ─── */
  function execCommand(command) {
    return new Promise((resolve, reject) => {
      const cb = `exec_cb_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      w[cb] = (errno, stdout, stderr) => {
        delete w[cb];
        if (errno === 0) resolve(stdout || '');
        else reject(stderr || `Command failed (code ${errno})`);
      };
      try {
        if (typeof ksu !== 'undefined' && ksu.exec) ksu.exec(command, '{}', cb);
        else { delete w[cb]; reject('KSU API not available'); }
      } catch (e) { delete w[cb]; reject(String(e)); }
    });
  }

  const hasBridge = () => (typeof ksu !== 'undefined' && !!ksu.exec);

  /* shell-single-quote escape: ' → '\'' */
  const shq = s => String(s).replace(/'/g, "'\\''");

  /* ─── Tag helpers (verbatim parity with old.js) ─── */
  const clean   = pkg => pkg.split(':')[0];
  const tagsOf  = pkg => pkg.split(':').slice(1);
  const join    = (name, tags) => tags.length ? `${name}:${tags.join(':')}` : name;
  function addTag(pkg, tag) {
    const t = tagsOf(pkg); if (!t.includes(tag)) t.push(tag);
    return join(clean(pkg), t);
  }
  function removeTag(pkg, tag) {
    return join(clean(pkg), tagsOf(pkg).filter(x => x !== tag));
  }
  const hasTag = (pkg, tag) => tagsOf(pkg).includes(tag);
  const exactAndroidIdOf=raw=>(tagsOf(raw).find(t=>t.startsWith('aid='))||'').slice(4);
  // Boot ID uses the original COPG tag format: bare 'bootid' = stable per-package UUID,
  // 'bootid=rnd' = a new UUID per cold start, 'bootid=<uuid>' = pinned literal.
  const BOOT_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const validBootId=v=>BOOT_ID.test(String(v||'').trim().toLowerCase());
  function bootidOf(raw){
    const t=tagsOf(raw),val=t.find(x=>x.startsWith('bootid='));
    if(val){const v=val.slice(7);return v==='rnd'?{on:true,churn:true,literal:''}:{on:validBootId(v),churn:false,literal:v};}
    return {on:t.includes('bootid'),churn:false,literal:''};
  }
  // Google identifiers use the original tag shapes: bare 'gsf'/'gaid' derive a per-app value,
  // 'gsf=<decimal>' and 'gaid=<uuid>' pin one. Next derives from the real value + package.
  const GSF_ID=/^[1-9][0-9]{0,18}$/;
  const validGsfId=v=>{v=String(v||'').trim();return GSF_ID.test(v)&&(v.length<19||v<='9223372036854775807');};
  const validGaid=v=>BOOT_ID.test(String(v||'').trim().toLowerCase());
  function valueTagOf(raw,name){
    const t=tagsOf(raw),val=t.find(x=>x.startsWith(name+'='));
    return val?{on:true,literal:val.slice(name.length+1)}:{on:t.includes(name),literal:''};
  }
  function valueTag(name,v,valid,message){
    if(!v||!v.on)return '';
    const lit=String(v.literal||'').trim().toLowerCase();
    if(lit&&!valid(lit))throw Error(message);
    return lit?name+'='+lit:name;
  }
  // Serving cell in the original format: cell=<lac>,<ci>[,<mcc>[,<mnc>]] (plain decimals).
  function cellOf(raw){
    const t=tagsOf(raw).find(x=>x.startsWith('cell='));
    if(!t)return {on:false,lac:'',ci:'',mcc:'',mnc:''};
    const [lac='',ci='',mcc='',mnc='']=t.slice(5).split(',');
    return {on:true,lac,ci,mcc,mnc};
  }
  function validCell(c){
    const lac=String(c.lac||'').trim(),ci=String(c.ci||'').trim(),mcc=String(c.mcc||'').trim(),mnc=String(c.mnc||'').trim();
    if(!/^\d{1,8}$/.test(lac)||Number(lac)>16777215)return false;
    if(!/^\d{1,11}$/.test(ci)||Number(ci)>68719476735)return false;
    if(mcc&&!/^\d{3}$/.test(mcc))return false;
    if(mnc&&(!mcc||!/^\d{2,3}$/.test(mnc)))return false;
    return true;
  }
  function cellTag(c){
    if(!c||!c.on)return '';
    if(!validCell(c))throw Error('Cell tower needs a LAC/TAC (0-16777215) and a cell ID (0-68719476735); MCC 3 digits, MNC 2-3 digits after MCC');
    return 'cell='+[c.lac,c.ci,c.mcc,c.mnc].map(v=>String(v||'').trim()).filter(Boolean).join(',');
  }
  // Widevine in the original format: drm (= L1) or drm=L1|L2|L3, drmid=<even-length hex>, drmsys=<decimal>.
  // Blank ID / system ID are derived per device and app by the runtime.
  const validDrmId=v=>/^([0-9a-f]{2}){1,64}$/.test(String(v||'').trim().toLowerCase());
  const validDrmSys=v=>/^[0-9]{1,10}$/.test(String(v||'').trim());
  function drmOf(raw){
    const t=tagsOf(raw),lv=t.find(x=>x.startsWith('drm=')),id=t.find(x=>x.startsWith('drmid=')),sys=t.find(x=>x.startsWith('drmsys='));
    return {on:t.includes('drm')||!!lv||!!id||!!sys,level:lv?lv.slice(4).toUpperCase():'L1',id:id?id.slice(6):'',sys:sys?sys.slice(7):''};
  }
  function drmTags(d){
    if(!d||!d.on)return [];
    const level=String(d.level||'L1').trim().toUpperCase(),id=String(d.id||'').trim().toLowerCase(),sys=String(d.sys||'').trim();
    if(!/^L[123]$/.test(level))throw Error('Widevine level must be L1, L2 or L3');
    if(id&&!validDrmId(id))throw Error('Widevine device ID must be hex with an even length (up to 128 digits)');
    if(sys&&!validDrmSys(sys))throw Error('Widevine system ID must be a number of up to 10 digits');
    const out=[level==='L1'?'drm':'drm='+level];
    if(id)out.push('drmid='+id);
    if(sys)out.push('drmsys='+sys);
    return out;
  }
  function bootidTag(b){
    if(!b||!b.on)return '';
    const lit=String(b.literal||'').trim().toLowerCase();
    if(lit){if(!validBootId(lit))throw Error('Boot ID must be a UUID like 0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9');return 'bootid='+lit;}
    return b.churn?'bootid=rnd':'bootid';
  }
  const validExactAndroidId=id=>/^[0-9a-fA-F]{16}$/.test(id);
  function normalizeProps(input){if(!isPlainObject(input)||Object.keys(input).length>64)throw Error('Invalid property map');const out=Object.create(null);for(const [key,value] of Object.entries(input)){let bytes;try{bytes=encodeURIComponent(value).replace(/%[a-f0-9]{2}/gi,'x').length;}catch(e){throw Error('Invalid property text');}if(!/^[A-Za-z0-9_.-]{1,128}$/.test(key)||typeof value!=='string'||bytes>91||/[\u0000-\u001f\u007f]/.test(value))throw Error('Invalid property: '+key);out[key]=value;}return out;}
  function parseProps(text){const out=Object.create(null);for(const line of String(text||'').split(/\r?\n/)){if(!line.trim())continue;const i=line.indexOf('=');if(i<=0)throw Error('Expected key=value');const key=line.slice(0,i).trim();if(Object.hasOwn(out,key))throw Error('Duplicate property: '+key);out[key]=line.slice(i+1);}return normalizeProps(out);}

  /* ─── CPU model value-tag (cpu=<key>) ───
     For a with_cpu app, this picks WHICH cpuinfo profile the native companion mounts
     (CPU/cpuinfo_<key>). It's a colon value-tag carrying a value after '=' (unlike the
     boolean tags); empty/absent → the legacy default file (Snapdragon 8 Elite). */
  /* GPU identity value-tag (gpu=<key>) → GPU/manifest.json; the hook engine applies it. */
  const gpuModelOf = pkg => { const t = tagsOf(pkg).find(x => x.indexOf('gpu=') === 0); const k = t ? t.slice(4) : ''; return /^[a-z0-9_]{1,32}$/.test(k) ? k : ''; };
  const BUILTIN_GPU_MODELS = [{ key: 'adreno830', name: 'Adreno 830 (Snapdragon 8 Elite)', renderer: 'Adreno (TM) 830' }, { key: 'adreno840', name: 'Adreno 840 (Snapdragon 8 Elite Gen 5)', renderer: 'Adreno (TM) 840' }];
  /* Per-app device tweaks (engine runtime, AppTweaks.java). Tags use '-' where the value
     needs ':' (the tag separator): wifimac=AA-BB-.., proxy=<host>-<port>. Same limits as the runtime. */
  const TWEAK_VALUE = ['refresh=', 'dpi=', 'imei=', 'imsi=', 'iccid=', 'wifimac=', 'btmac=', 'proxy=', 'ram=', 'scale='];
  const TWEAK_FLAG = ['hidevpn', 'allowss', 'nothermal', 'gamemode', 'hdr', 'sysfs'];
  const TWEAK_RULES = {
    refresh: v => /^\d{2,3}$/.test(v) && +v >= 24 && +v <= 240,
    dpi: v => /^\d{3}$/.test(v) && +v >= 120 && +v <= 800,
    imei: v => /^\d{14,17}$/.test(v), imsi: v => /^\d{6,15}$/.test(v), iccid: v => /^\d{18,22}$/.test(v),
    wifimac: v => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(v), btmac: v => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(v),
    proxy: v => { const m = /^([A-Za-z0-9.-]{1,253}):(\d{1,5})$/.exec(v); return !!m && +m[2] >= 1 && +m[2] <= 65535; },
    ram: v => /^[1-9]\d?$/.test(v) && +v <= 32,   // reported RAM size in GB
    scale: v => /^[3-9][05]$/.test(v) && +v <= 90,   // real resolution, % of the screen (module/scale.sh)
  };
  function tweaksOf(pkg) {
    const out = { refresh: '', dpi: '', imei: '', imsi: '', iccid: '', wifimac: '', btmac: '', proxy: '', ram: '', scale: '', hidevpn: false, allowss: false, nothermal: false, gamemode: false, hdr: false, sysfs: false };
    for (const t of tagsOf(pkg)) {
      const i = t.indexOf('='); const k = i > 0 ? t.slice(0, i) : t; let v = i > 0 ? t.slice(i + 1) : '';
      if (TWEAK_FLAG.includes(k)) { out[k] = true; continue; }
      if (!(k in TWEAK_RULES) || !v) continue;
      if (k === 'wifimac' || k === 'btmac') v = v.replace(/-/g, ':').toUpperCase();
      if (k === 'proxy') { const d = v.lastIndexOf('-'); if (d > 0) v = v.slice(0, d) + ':' + v.slice(d + 1); }
      if (TWEAK_RULES[k](v)) out[k] = v;
    }
    return out;
  }
  /* Validated tags for a tweaks form; throws 'invalid_tweak:<field>' so the editor can point at it. */
  function tweakTags(tw) {
    const tags = [];
    for (const k of Object.keys(TWEAK_RULES)) {
      let v = String(tw?.[k] ?? '').trim();
      if (!v) continue;
      if (k === 'wifimac' || k === 'btmac') v = v.toUpperCase().replace(/-/g, ':');
      if (!TWEAK_RULES[k](v)) throw Error('invalid_tweak:' + k);
      if (k === 'wifimac' || k === 'btmac') v = v.replace(/:/g, '-');
      if (k === 'proxy') { const c = v.lastIndexOf(':'); v = v.slice(0, c) + '-' + v.slice(c + 1); }
      tags.push(k + '=' + v);
    }
    for (const f of TWEAK_FLAG) if (tw?.[f]) tags.push(f);
    return tags;
  }
  let gpuModelsCache = null;
  async function getGpuModels() {
    if (gpuModelsCache) return gpuModelsCache;
    let rows = null;
    try { const raw = hasBridge() ? await execCommand(`cat ${MODULE_DIR}/GPU/manifest.json`) : await readFilePreview('data/gpu-models.json'); const obj = JSON.parse(raw); rows = Array.isArray(obj) ? obj : obj && obj.models; } catch (e) {}
    const out = [];
    for (const r of Array.isArray(rows) ? rows : []) if (r && /^[a-z0-9_]{1,32}$/.test(r.key) && typeof r.name === 'string' && !out.some(x => x.key === r.key)) out.push({ key: r.key, name: r.name.slice(0, 120), renderer: typeof r.renderer === 'string' ? r.renderer.slice(0, 127) : '' });
    gpuModelsCache = out.length ? out : BUILTIN_GPU_MODELS.slice();
    touch();   // chip labels change once the real names are known
    return gpuModelsCache;
  }
  const gpuModelName = key => { if (!key) return ''; const m = (gpuModelsCache || BUILTIN_GPU_MODELS).find(x => x.key === key); return m ? m.name : key; };
  const cpuModelOf = pkg => {
    const t = tagsOf(pkg).find(x => x.indexOf('cpu=') === 0);
    return t ? t.slice(4) : '';
  };
  function setCpuModel(pkg, key) {
    const t = tagsOf(pkg).filter(x => x.indexOf('cpu=') !== 0);   // drop any existing cpu=*
    if (key) t.push('cpu=' + key);
    return join(clean(pkg), t);
  }

  /* ─── Per-app ANDROID_ID derive (BYTE-FOR-BYTE parity with deriveAndroidId() in
     spoof_module.cpp) ───
     The device profile's ANDROID_ID is a SEED; the native side mixes seed+":"+package
     (FNV-1a 64 → splitmix64 → 16 hex) so each app gets a distinct, stable id. We mirror
     it here ONLY to PREVIEW the value the app will read in the package modal's ⓘ — so
     this MUST match the C++ exactly (verified). Package names + hex seeds are ASCII, so
     charCodeAt & 0xff == the C++ byte. Empty seed → '' (caller shows the no-seed hint). */
  function deriveAndroidId(seed, pkg) {
    if (!seed) return '';
    const MASK = (1n << 64n) - 1n;
    let h = 14695981039346656037n;                 // FNV-1a 64 offset basis
    const s = String(seed) + ':' + clean(String(pkg || ''));
    for (let i = 0; i < s.length; i++) { h ^= BigInt(s.charCodeAt(i) & 0xff); h = (h * 1099511628211n) & MASK; }
    h = (h + 0x9E3779B97F4A7C15n) & MASK;           // splitmix64 finalizer
    h = ((h ^ (h >> 30n)) * 0xBF58476D1CE4E5B9n) & MASK;
    h = ((h ^ (h >> 27n)) * 0x94D049BB133111EBn) & MASK;
    h = (h ^ (h >> 31n)) & MASK;
    return h.toString(16).padStart(16, '0');
  }

  /* ─── CPU model library (CPU/cpuinfo_<key> + CPU/manifest.json) ───
     The picker's display names come from the shipped manifest; on device we cat the
     real file (so user-added custom profiles appear), and fall back to this built-in
     list (also the preview list, since the browser can't read the module dir). Keep
     BUILTIN in sync with module/CPU/manifest.json. */
  const CPU_DIR = MODULE_DIR + '/CPU';
  const BUILTIN_CPU_MODELS = [
    { key: 'sd8elite',   name: 'Qualcomm Snapdragon 8 Elite' },
    { key: 'sd8elite_g5',name: 'Qualcomm Snapdragon 8 Elite Gen 5' },
    { key: 'sd8gen3',    name: 'Qualcomm Snapdragon 8 Gen 3' },
    { key: 'sd8gen2', name: 'Qualcomm Snapdragon 8 Gen 2' },
    { key: 'sd8plusgen1', name: 'Qualcomm Snapdragon 8+ Gen 1' },
    { key: 'sd8gen1', name: 'Qualcomm Snapdragon 8 Gen 1' },
    { key: 'sd888', name: 'Qualcomm Snapdragon 888' },
    { key: 'sd865', name: 'Qualcomm Snapdragon 865' },
    { key: 'tensor_g5', name: 'Google Tensor G5' },
    { key: '9000',       name: 'HiSilicon Kirin 9000' },
    { key: '9000s',      name: 'HiSilicon Kirin 9000S' },
    { key: '9020',       name: 'HiSilicon Kirin 9020' },
    { key: '9020a',      name: 'HiSilicon Kirin 9020A' },
    { key: '9030pro',    name: 'HiSilicon Kirin 9030 Pro' },
    { key: 'xuanjie_o1', name: 'Xiaomi Xring O1' },
    { key: 'xuanjie_o3', name: 'Xiaomi Xring O3' },
    { key: '9030s', name: 'HiSilicon Kirin 9030S' },
    { key: 'dimensity8350', name: 'MediaTek Dimensity 8350' },
    { key: 'dimensity9400plus', name: 'MediaTek Dimensity 9400+' },
  ];
  let cpuModelsCache = null,cpuModelsPending=null;
  async function getCpuModels() {
    if (cpuModelsCache) return cpuModelsCache;
    if (!hasBridge()) { cpuModelsCache = BUILTIN_CPU_MODELS.slice(); return cpuModelsCache; }
    if(cpuModelsPending)return cpuModelsPending;
    cpuModelsPending=(async()=>{const byKey=new Map();for(const file of ['manifest.json','previous-models.json','custom-models.json'])try{const obj=JSON.parse(await execCommand(`cat ${CPU_DIR}/${file}`));for(const row of Array.isArray(obj.models)?obj.models:[])if(row&&/^[a-z0-9_]{1,40}$/.test(row.key)&&typeof row.name==='string'&&!byKey.has(row.key))byKey.set(row.key,{key:row.key,name:row.name.slice(0,120)});}catch(e){}cpuModelsCache=byKey.size?[...byKey.values()]:BUILTIN_CPU_MODELS.slice();touch();return cpuModelsCache;})();
    try{return await cpuModelsPending;}finally{cpuModelsPending=null;}
  }
  /* sync display-name lookup off the loaded cache (BUILTIN fallback before load) */
  function cpuModelName(key) {
    if (!key) return '';
    const m = (cpuModelsCache || BUILTIN_CPU_MODELS).find(x => x.key === key);
    return m ? m.name : key;
  }

  /* key from a user-given name, sanitized to [a-z0-9_] — matches the companion's
     path-traversal guard (CPU/cpuinfo_<key>). */
  function cpuKeyFromName(name) {
    return String(name || '').trim().toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  }
  /* Import a user-supplied cpuinfo file as a reusable CPU profile: writes it to
     CPU/cpuinfo_<key> (0444 + system_file context so the bind-mount reads like a
     real system file) and appends {key,name} to CPU/manifest.json. Throws a short
     code on validation failure (mapped to a message in the picker UI). */
  async function importCpuModel(name, text) {
    name = String(name || '').trim();
    const body = String(text || '');
    if (!name)                 throw new Error('name_required');
    if (!body.trim())          throw new Error('empty');
    if (body.length > 262144)  throw new Error('too_large');
    if (!/(^|\n)\s*processor\s*:/i.test(body) && !/Hardware\s*:/i.test(body))
      throw new Error('not_cpuinfo');
    const key = cpuKeyFromName(name);
    if (!key)                  throw new Error('bad_name');
    const models = (await getCpuModels()).slice();
    if (models.some(m => m.key === key)) throw new Error('exists');
    const entry = { key, name };
    if (!hasBridge()) {                       // preview: can't persist; this session only
      models.push(entry); cpuModelsCache = models; previewUnsaved = true;
      return { ...entry, preview: true };
    }
    // cpuinfo, manifest and the custom list go in one transaction: each is staged in a
    // temp file, size-checked, then moved over the old one (all or nothing).
    const next = { models: models.concat([entry]) };
    const custom={models:next.models.filter(row=>!BUILTIN_CPU_MODELS.some(b=>b.key===row.key))};
    await persistFiles([
      [`${CPU_DIR}/cpuinfo_${key}`, body, '0444'],
      [`${CPU_DIR}/manifest.json`, JSON.stringify(next, null, 2) + '\n'],
      [CPU_DIR+'/custom-models.json',JSON.stringify(custom,null,2)+'\n'],
    ]);
    cpuModelsCache = next.models; touch();
    return entry;
  }

  /* ─── Android ↔ SDK mapping (from old.js) ─── */
  const androidToSdk = {
    '10': 29, '10.0': 29, '11': 30, '11.0': 30, '12': 31, '12.0': 31,
    '12L': 32, '12.1': 32, '13': 33, '13.0': 33, '14': 34, '14.0': 34,
    '15': 35, '15.0': 35, '16': 36, '16.0': 36, '17': 37, '17.0': 37,
  };
  const sdkToAndroid = (() => {
    const m = {};
    for (const [a, s] of Object.entries(androidToSdk)) m[s] = a.split('.')[0];
    return m;
  })();
  function sdkFromAndroid(v) {
    const c = String(v).replace(/[^0-9.L]/g, '');
    if (androidToSdk[c] != null) return androidToSdk[c];
    const main = c.split('.')[0];
    if (androidToSdk[main] != null) return androidToSdk[main];
    if (c.endsWith('L')) { const w2 = c.slice(0, -1); if (androidToSdk[w2] != null) return androidToSdk[w2]; }
    return null;
  }
  function androidFromSdk(v) {
    const c = String(v).replace(/[^0-9]/g, '');
    if (sdkToAndroid[c] != null) return sdkToAndroid[c];
    for (const [a, s] of Object.entries(androidToSdk)) if (String(s) === c) return a.split('.')[0];
    return null;
  }

  /* ─── Internal state ─── */
  let config   = {};   // parsed COPG.json
  let keyOrder = [];   // key insertion order
  let names    = {};   // list.json: cleanPkg -> display name
  let previewUnsaved = false;   // browser-preview edits not persisted
  const environmentCache = new WeakMap();
  /* Files that exist but could not be read or parsed. While a file is listed here
     nothing writes it from memory (that would replace the real settings with an
     empty model); the UI shows a warning with a retry. Missing / empty files are
     fine and start empty. */
  let unreadable = [];   // [{ file: 'COPG.json'|'list.json', error }]
  const isUnreadable = file => unreadable.some(u => u.file === file);
  function assertWritable(files) {
    const blocked = unreadable.filter(u => files.includes(u.file));
    if (!blocked.length) return;
    const e = Error(tr('cfg_unreadable_save', '{file} could not be read, so nothing was saved (the file was left untouched). Retry loading it first.').replace('{file}', blocked.map(u => u.file).join(', ')));
    e.code = 'config_unreadable';
    throw e;
  }

  /* ─── Device key derivation ─── */
  const deviceKeyFromName = name => `PACKAGES_${name.trim().toUpperCase().replace(/ /g, '_')}_DEVICE`;
  const pkgKeyOf = deviceKey => deviceKey.replace(/_DEVICE$/, '');

  /* ─── Load ─── */
  async function readFilePreview(rel) {
    // Browser preview: fetch the JSON shipped alongside the WebUI.
    try {
      const res = await fetch(rel, { cache: 'no-store' });
      if (res.ok) return await res.text();
    } catch (_) { /* fall through */ }
    // file:// fallback via XHR
    try {
      return await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('GET', rel, true);
        x.onreadystatechange = () => {
          if (x.readyState === 4) {
            if (x.status === 200 || x.status === 0) resolve(x.responseText || '');
            else reject(`HTTP ${x.status}`);
          }
        };
        x.send();
      });
    } catch (_) { return ''; }
  }

  /* Read one settings file through the bridge. A missing file is not an error
     (fresh install); any other failure is reported so the caller can refuse to
     overwrite a file it could not read. */
  async function readSettingsFile(path) {
    try { return { text: String(await execCommand(`cat ${path}`)) }; }
    catch (e) {
      let exists = 'unknown';
      try { exists = String(await execCommand(`if [ -e ${path} ]; then echo yes; else echo no; fi`)).trim(); } catch (_) {}
      if (exists === 'no') return { text: '', missing: true };
      return { text: '', error: String(e && e.message || e || 'read failed') };
    }
  }
  /* Parse a settings file: '' / whitespace = empty file (starts empty);
     malformed JSON or a non-object = unreadable. Pure; exported for tests. */
  function parseSettingsText(text) {
    const s = String(text || '');
    if (!s.trim()) return { value: {} };
    try {
      const v = JSON.parse(s);
      if (!isPlainObject(v)) return { error: 'not a JSON object' };
      return { value: v };
    } catch (e) { return { error: String(e && e.message || e) }; }
  }

  async function loadAll() {
    ensureMutable();
    const revision=syncRevision;
    let cfg, lst;
    if (hasBridge()) {
      cfg = await readSettingsFile(CONFIG_PATH);
      lst = await readSettingsFile(LIST_PATH);
    } else {
      // webroot/ is module/webroot/; the JSON lives one level up at module/COPG.json
      cfg = { text: await readFilePreview('../COPG.json') };
      lst = { text: await readFilePreview('../list.json') };
    }
    ensureMutable();if(revision!==syncRevision)throw Error('Settings changed while reading; retry.');
    const next = [];
    const cfgParsed = cfg.error ? { error: cfg.error } : parseSettingsText(cfg.text);
    const lstParsed = lst.error ? { error: lst.error } : parseSettingsText(lst.text);
    if (cfgParsed.error) next.push({ file: 'COPG.json', error: cfgParsed.error });
    if (lstParsed.error) next.push({ file: 'list.json', error: lstParsed.error });
    unreadable = next;
    config = cfgParsed.value || {};
    scaleUsed = String(cfg.text || '').includes(':scale=');
    names = lstParsed.value || {};
    keyOrder = Object.keys(config);
    touch();
    if (next.length) dlog('Settings unreadable: ' + next.map(u => u.file + ' (' + u.error + ')').join(', '), 'warn');
    return { ok: !next.length, unreadable: next.map(u => ({ ...u })) };
  }

  /* ─── Selectors ─── */
  let packageCatalog=new Map(),catalogRequest=null;
  const validCatalogPackage=s=>typeof s==='string'&&s.length<=255&&/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/.test(s);
  function setPackageCatalog(data){touch();const next=new Map();for(const row of Array.isArray(data?.packages)?data.packages:[]){if(next.size>=2000)break;if(!row||!validCatalogPackage(row.package)||next.has(row.package))continue;next.set(row.package,{package:row.package,name:String(row.name||row.package).slice(0,160),deviceKey:typeof row.deviceKey==='string'&&row.deviceKey.startsWith('PACKAGES_')?row.deviceKey:null,tags:(Array.isArray(row.suggestedTags)?row.suggestedTags:[]).filter(t=>typeof t==='string'&&/^[a-z_]{2,16}(?:=[A-Za-z0-9_.-]{1,64})?$/.test(t)).slice(0,16),untested:row.untested===true});}packageCatalog=next;}
  function loadPackageCatalog(){return catalogRequest||(catalogRequest=readFilePreview('data/package-presets.json').then(raw=>{setPackageCatalog(JSON.parse(raw));return packageCatalog.size;}).catch(()=>{catalogRequest=null;return 0;}));}
  const nameFor = c => names[c] || packageCatalog.get(c)?.name || c;

  function listDevices() {
    const out = [];
    for (const key of keyOrder) {
      if (key.endsWith('_DEVICE') && config[key]) {
        const props   = config[key];
        const pkgKey  = pkgKeyOf(key);
        const games   = Array.isArray(config[pkgKey]) ? config[pkgKey] : [];
        out.push({
          key, pkgKey,
          name:  props.NAME || props.DEVICE || key.replace('PACKAGES_', '').replace('_DEVICE', ''),
          model: props.MODEL || (pkgKey === 'PACKAGES_THISDEVICE' ? sysCache?.deviceModel : '') || '—',
          brand: props.BRAND || '',
          props,
          gameCount: games.length,
        });
      }
    }
    return w.DeviceArt ? out.map(d => w.DeviceArt.present(d)) : out;
  }

  /* Catalog rows point at a device group (PACKAGES_X). Only usable when that
     device profile still exists in this config. */
  const catalogTarget=row=>row&&row.deviceKey&&Array.isArray(config[row.deviceKey])&&config[row.deviceKey+'_DEVICE']?row.deviceKey:null;
  function catalogDeviceName(row){const key=catalogTarget(row);if(!key)return null;const dk=key+'_DEVICE';const raw=config[dk]?.NAME||config[dk]?.DEVICE||key.replace('PACKAGES_','');return w.DeviceArt?w.DeviceArt.present({key:dk,props:config[dk]||{},name:raw}).name:raw;}
  /* Assign catalog games to their recommended device with the upstream tags,
     like the original's default list. Skips apps that already have a profile
     and devices that no longer exist. Returns how many were activated. */
  function activateCatalog(pkgs){
    ensureMutable();touch();
    const configured=new Set(listPackages().filter(p=>p.type!=='catalog').map(p=>p.clean));
    let count=0;
    for(const pkg of pkgs||[]){
      const row=packageCatalog.get(pkg);const key=catalogTarget(row);
      if(!row||!key||configured.has(pkg))continue;
      config[key].push(join(pkg,row.tags||[]));
      if(!names[pkg])names[pkg]=row.name;
      configured.add(pkg);count++;
    }
    return count;
  }
  // "Activate all" leaves out suggestions nobody has confirmed yet: those are switched on one by one.
  const catalogPackages=()=>listPackages().filter(p=>p.type==='catalog'&&p.deviceKey&&!p.untested).map(p=>p.clean);
  /* Editor fields that one config entry's tags turn on. */
  function tagFieldsOf(raw){
    return {
      tags: tagsOf(raw),
      with_cpu: hasTag(raw, 'with_cpu') || !!cpuModelOf(raw),   // cpu=<key> alone = CPU spoof on
      blocked: hasTag(raw, 'blocked'),
      cow: hasTag(raw, 'cow'),
      bootid: bootidOf(raw),
      hidedev: hasTag(raw, 'hidedev'),
      mock: hasTag(raw, 'mock'),
      gsf: valueTagOf(raw, 'gsf'),
      gaid: valueTagOf(raw, 'gaid'),
      playsrc: hasTag(raw, 'playsrc'),
      cell: cellOf(raw),
      drm: drmOf(raw),
      aid: hasTag(raw, 'aid') || validExactAndroidId(exactAndroidIdOf(raw)),
      androidId:exactAndroidIdOf(raw),
      cpuModel: cpuModelOf(raw),
      gpuModel: gpuModelOf(raw),
      tweaks: tweaksOf(raw),
      dnd: hasTag(raw, 'dnd'),
      dab: hasTag(raw, 'dab'),
      kso: hasTag(raw, 'kso'),
      nolog: hasTag(raw, 'nolog'),
    };
  }
  /* Opening a catalog game in the editor starts from the same tags that
     Activate writes, so "Edit profile" doesn't silently drop the recommended CPU. */
  function catalogEditorDefaults(pkg){
    if(!pkg||pkg.type!=='catalog'||!Array.isArray(pkg.suggestedTags)||!pkg.suggestedTags.length)return pkg;
    return {...pkg,...tagFieldsOf(join(pkg.clean,pkg.suggestedTags))};
  }
  /* Profiles whose real chip ships as a fake cpuinfo / GPU identity, keyed by
     Build.MODEL. Picking the device turns on the matching CPU and GPU, so games
     that pick FPS tiers from /proc/cpuinfo or the GL renderer see one phone. */
  const DEVICE_CPU={'NX809J':'sd8elite_g5','PJZ110':'sd8elite','SGT-AL10':'9030pro',
    'CPH2747':'sd8elite_g5','M098FE':'sd8elite_g5','SM-S938B':'sd8elite','ASUSAI2501C':'sd8elite','SM-S928B':'sd8gen3'};
  const DEVICE_GPU={'NX809J':'adreno840','PJZ110':'adreno830','CPH2747':'adreno840','M098FE':'adreno840','SM-S938B':'adreno830','ASUSAI2501C':'adreno830','SM-S928B':'adreno750',
    'NX769J':'adreno750','23127PN0CC':'adreno750','ASUS_AI2401':'adreno750',
    '2210132G':'adreno740','2211133G':'adreno740','SM-F946B':'adreno740','SM-X916B':'adreno740',
    'SHARK KTUS-A0':'adreno730','TB320FC':'adreno730',
    '2107113SG':'adreno660','A101SO':'adreno660',
    'SHARK PRS-A0':'adreno650','IN2023':'adreno650'};
  /* Profiles that carry their real chip (SOC_MODEL, e.g. "SM8750") get its CPU and
     GPU even when the model isn't listed above: profiles that arrive online need no
     module update. Only chips whose CPU/GPU ship with COPG Next are listed. */
  const SOC_CPU={'SM8850':'sd8elite_g5','SM8750':'sd8elite','SM8650':'sd8gen3','SM8550':'sd8gen2','SM8475':'sd8plusgen1','SM8450':'sd8gen1','SM8350':'sd888','SM8250':'sd865','TENSOR G5':'tensor_g5'};
  const SOC_GPU={'TENSOR G5':'powervr_dxt48','TENSOR G4':'mali_g715','SM8850':'adreno840','SM8750':'adreno830','SM8650':'adreno750','SM8550':'adreno740',
    'SM8475':'adreno730','SM8450':'adreno730','SM8350':'adreno660','SM8250':'adreno650'};
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const cpuNameOfSoc=soc=>{const k=String(soc||'').trim().toUpperCase().split('-')[0];return has(SOC_CPU,k)?cpuModelName(SOC_CPU[k]):'';};
  const profileOf=pkgKey=>(pkgKey&&isPlainObject(config[pkgKey+'_DEVICE']))?config[pkgKey+'_DEVICE']:{};
  /* What a profile's model and chip give its games. chosen = the CPU of its SOC_MODEL,
     factory = the one that model really ships with; the model wins when they differ. */
  function hardwareOf(props){
    const p=props||{},model=typeof p.MODEL==='string'?p.MODEL.trim():'',soc=typeof p.SOC_MODEL==='string'?p.SOC_MODEL.trim().toUpperCase().split('-')[0]:'';
    const chosen=has(SOC_CPU,soc)?SOC_CPU[soc]:'',factory=has(DEVICE_CPU,model)?DEVICE_CPU[model]:'';
    return {cpu:factory||chosen,gpu:has(DEVICE_GPU,model)?DEVICE_GPU[model]:has(SOC_GPU,soc)?SOC_GPU[soc]:'',chosen,factory};
  }
  const deviceCpuOf=pkgKey=>hardwareOf(profileOf(pkgKey)).cpu;
  const deviceGpuOf=pkgKey=>hardwareOf(profileOf(pkgKey)).gpu;
  /* Editor: picking a chip fills its Build fields. Boards are the platform names real phones
     report; one the maker named itself (Xiaomi's "houji") is left alone. */
  const SOC_BOARD={SM8850:'canoe',SM8750:'sun',SM8650:'pineapple',SM8550:'kalama',SM8475:'taro',SM8450:'taro',SM8350:'lahaina',SM8250:'kona'};
  /* Short names for one-line summaries: "Snapdragon 8 Gen 3", "Adreno 750". */
  const cpuShort=key=>key?cpuModelName(key).replace(/^(Qualcomm|Google|HiSilicon) /,''):'';
  const gpuShort=key=>gpuModelName(key).replace(/\s*\(.*\)$/,'');
  const chipName=props=>cpuShort(hardwareOf(props).cpu)||String((props&&props.SOC_MODEL)||'').trim();
  const chipKeys=()=>Object.values(SOC_CPU);
  function chipFields(cpuKey,board){
    const soc=Object.keys(SOC_CPU).find(k=>SOC_CPU[k]===cpuKey);if(!soc)return null;
    const out=soc.startsWith('TENSOR ')?{SOC_MODEL:'Tensor '+soc.slice(7),SOC_MANUFACTURER:'Google'}:{SOC_MODEL:soc,SOC_MANUFACTURER:'QTI'};
    if(SOC_BOARD[soc]&&Object.values(SOC_BOARD).includes(String(board||'').trim()))out.BOARD=SOC_BOARD[soc];
    return out;
  }
  /* The profile's chip changed: its games that had the old one get the new one. Returns how many. */
  function followChip(pkgKey,before){
    const now=hardwareOf(profileOf(pkgKey)),list=config[pkgKey];if(!Array.isArray(list))return 0;
    const swap={};for(const k of ['cpu','gpu'])if(before[k]&&now[k]&&before[k]!==now[k])swap[k+'='+before[k]]=k+'='+now[k];
    let n=0;
    list.forEach((raw,i)=>{const next=join(clean(raw),tagsOf(raw).map(t=>has(swap,t)?swap[t]:t));if(next!==raw){list[i]=next;n++;}});
    if(n){ensureMutable();touch();}
    return n;
  }
  /* "brand/product/device:15/ID/…" → "15" */
  const fingerprintAndroid=fp=>{const m=/^[^/]+\/[^/]+\/[^:/]+:([^/]+)\//.exec(String(fp||'').trim());return m?m[1]:'';};
  /* The fingerprint's version when the profile says another one; '' when they agree or nothing is set. */
  function androidMismatch(version,fp){
    const v=String(version||'').trim(),f=fingerprintAndroid(fp),main=x=>x.split('.')[0].toUpperCase();
    return v&&f&&main(v)!==main(f)?f:'';
  }
  /* Editor: the user picks nextKey as the app's device. Its chip's CPU and GPU are always
     set, replacing whatever was there (the user can change them afterwards); when COPG Next
     doesn't ship that chip's CPU or GPU, that one is turned off so the app never sees a chip
     the phone doesn't have. Block CPU is kept: it is the opposite of a CPU spoof, not a model.
     Returns the keys to set ('' = turn off), or null to leave as is. prevKey is unused and
     kept for callers. */
  function deviceHardwareSwitch(_prevKey,nextKey,cur){
    const cpu=deviceCpuOf(nextKey),gpu=deviceGpuOf(nextKey);
    return {cpu:cur.blocked?null:(cpu||(cur.cpuOn?'':null)),gpu:gpu||(cur.gpuOn?'':null)};
  }

  /* Flat package list across devices + cpu_spoof, deduped by clean name.
     Order mirrors old.js render: blocklist, then cpu_only, then device lists. */
  function listPackages() {
    const out = [];
    const seen = new Set();
    const push = (raw, type, deviceKey, deviceName) => {
      const c = clean(raw);
      if (seen.has(c)) return;
      seen.add(c);
      out.push({
        clean: c, raw, type, deviceKey: deviceKey || null,
        deviceName: deviceName || null,
        ...tagFieldsOf(raw),
        name: nameFor(c),
        environment: getEnvironment(c),
      });
    };
    const cpu = config.cpu_spoof || {};
    (cpu.blacklist || []).forEach(p => push(p, 'blocked'));
    (cpu.cpu_only_packages || []).forEach(p => push(p, 'cpu_only'));
    for (const key of keyOrder) {
      if (key.startsWith('PACKAGES_') && !key.endsWith('_DEVICE') && Array.isArray(config[key])) {
        const dk = `${key}_DEVICE`;
        const rawName = config[dk]?.NAME || config[dk]?.DEVICE || key.replace('PACKAGES_', '');
        const dn = w.DeviceArt ? w.DeviceArt.present({key:dk,props:config[dk]||{},name:rawName}).name : rawName;
        config[key].forEach(p => push(p, 'device', key, dn));
      }
    }
    for (const pkg of Object.keys(config.app_environment || {})) {
      if (w.EnvironmentConfig && EnvironmentConfig.validPackage(pkg)) push(pkg, 'environment');
    }
    // Presets are discoverable recommendations, never native configuration or enabled tags.
    for(const row of packageCatalog.values())if(!seen.has(row.package)){push(row.package,'catalog',catalogTarget(row),catalogDeviceName(row));const last=out[out.length-1];last.suggestedTags=row.tags;last.untested=row.untested;}
    return out;
  }

  /* Library counts, recomputed only when the model changed (home stats, tab badges). */
  let countsMemo = null;
  function counts() {
    if (!countsMemo || countsMemo.rev !== dataRevision) countsMemo = { rev: dataRevision, devices: listDevices().length, packages: listPackages().length };
    return { devices: countsMemo.devices, packages: countsMemo.packages };
  }

  function getEnvironment(pkg) {
    const saved = config.app_environment?.[pkg];
    if (w.EnvironmentConfig) {
      try {
        if (saved && typeof saved === 'object') {
          if (!environmentCache.has(saved)) environmentCache.set(saved, EnvironmentConfig.normalize(saved));
          return JSON.parse(JSON.stringify(environmentCache.get(saved)));
        }
        return EnvironmentConfig.normalize({});
      } catch (_) { return EnvironmentConfig.normalize({}); }
    }
    return {sim:{enabled:false},location:{enabled:false},region:{enabled:false}};
  }
  function setEnvironment(pkg, input, displayName) {
    ensureMutable();touch();
    if (!w.EnvironmentConfig || !EnvironmentConfig.validPackage(pkg)) throw Error(tr('err_exact_package','Enter an exact Android package name, without wildcards.'));
    const normalized = EnvironmentConfig.normalize(input);
    if (!config.app_environment || typeof config.app_environment !== 'object' || Array.isArray(config.app_environment)) config.app_environment = {};
    config.app_environment[pkg] = normalized;
    environmentCache.set(normalized, normalized);
    if (displayName) names[pkg] = String(displayName).trim();
    return normalized;
  }
  function removeEnvironment(pkg) {
    ensureMutable();touch();
    if (config.app_environment) delete config.app_environment[pkg];
  }

  /* Find which list a clean package currently lives in (for duplicate detection). */
  function locate(cleanName, ignoreClean) {
    if (ignoreClean === cleanName) return '';
    if (ignoreClean && config.app_environment?.[cleanName]) return w.I18N ? I18N.t('env_profile') : 'App environment';
    const cpu = config.cpu_spoof || {};
    if ((cpu.blacklist || []).some(p => clean(p) === cleanName)) return 'blocklist';
    if ((cpu.cpu_only_packages || []).some(p => clean(p) === cleanName)) return 'CPU only list';
    for (const key of keyOrder) {
      if (key.startsWith('PACKAGES_') && !key.endsWith('_DEVICE') && Array.isArray(config[key])) {
        if (config[key].some(p => clean(p) === cleanName))
          return `device "${config[`${key}_DEVICE`]?.DEVICE || key}"`;
      }
    }
    return '';
  }

  function deviceNameExists(name, model, ignoreKey) {
    for (const [key, val] of Object.entries(config)) {
      if (key.endsWith('_DEVICE') && key !== ignoreKey) {
        if (String(val.NAME || val.DEVICE || '').trim().toLowerCase() === name.trim().toLowerCase()) return { field: 'name' };
        if (model && val.MODEL === model) return { field: 'model' };
      }
    }
    return null;
  }

  /* ─── Device mutations (ported from old.js saveDevice / deleteDevice) ─── */
  function ensureCpuSpoof() {
    if (!config.cpu_spoof) {
      config.cpu_spoof = { blacklist: [], cpu_only_packages: [] };
      if (!keyOrder.includes('cpu_spoof')) keyOrder.unshift('cpu_spoof');
    }
    if (!Array.isArray(config.cpu_spoof.blacklist)) config.cpu_spoof.blacklist = [];
    if (!Array.isArray(config.cpu_spoof.cpu_only_packages)) config.cpu_spoof.cpu_only_packages = [];
  }

  /* form: {name, brand, model, manufacturer, fingerprint, android, sdk}
     editingKey: existing _DEVICE key when editing, else null. */
  function upsertDevice(form, editingKey) {
    ensureMutable();touch();
    const name  = form.name.trim();
    const model = (form.model || '').trim() || 'Unknown';
    const brand = (form.brand || '').trim() || 'Unknown';
    const deviceKey = deviceKeyFromName(name);
    const packageKey = pkgKeyOf(deviceKey);
    const exists = () => { const e = Error(tr('err_profile_exists', 'A profile with this name already exists.')); e.code = 'profile_exists'; return e; };
    if (editingKey !== deviceKey && (config[deviceKey] !== undefined || config[packageKey] !== undefined)) throw exists();
    if (deviceNameExists(name, '', editingKey)) throw exists();

    // Merge over the existing object on edit (not a full rebuild) so keys the
    // form doesn't manage — e.g. a hand-added PROPS:{} object — survive. Spread
    // keeps original key order; managed keys are overwritten in place, blanked
    // optional keys are deleted.
    const prev = (editingKey && config[editingKey] && typeof config[editingKey] === 'object')
      ? config[editingKey] : {};
    const data = { ...prev };
    data.BRAND = brand;
    data.NAME = name;
    data.DEVICE = form.device===undefined ? (prev.DEVICE||name) : (form.device.trim()||name);
    data.MANUFACTURER = (form.manufacturer || '').trim() || 'Unknown';
    data.MODEL = model;
    data.FINGERPRINT = (form.fingerprint || '').trim()
      || `${brand}/${model}/${model}:14/UP1A.231005.007/20230101:user/release-keys`;
    data.PRODUCT = form.product===undefined ? (prev.PRODUCT||model) : (form.product.trim()||model);
    if(form.props!==undefined){const props=normalizeProps(form.props);if(Object.keys(props).length)data.PROPS=props;else delete data.PROPS;}
    // Optional fields: set when present, delete when blank (so clearing a field
    // in the form actually removes it from the profile rather than going stale).
    const setOpt = (key, val) => { const v = (val || '').trim(); if (v) data[key] = v; else delete data[key]; };
    setOpt('SERIAL', form.serial);
    if ((form.androidId || '').trim()) data.ANDROID_ID = form.androidId.trim().toLowerCase();
    else delete data.ANDROID_ID;
    setOpt('ANDROID_VERSION', form.android);
    setOpt('SDK_INT', form.sdk);
    // Optional extra Build.* / Build$VERSION.* fields (BOARD, HARDWARE, DISPLAY, ID,
    // BOOTLOADER, TAGS, TYPE, SECURITY_PATCH, INCREMENTAL, CODENAME, SOC_MANUFACTURER,
    // SOC_MODEL). spoof_module sets each via JNI and mirrors it into props for COW.
    // See EXTRA_BUILD_FIELDS in spoof_module.cpp.
    if (form.adv) Object.keys(form.adv).forEach(k => setOpt(k, form.adv[k]));

    if (editingKey && editingKey !== deviceKey) {
      // renamed: migrate key positions + package array
      const oldPkgKey = pkgKeyOf(editingKey);
      const di = keyOrder.indexOf(editingKey);
      const pi = keyOrder.indexOf(oldPkgKey);
      if (di !== -1) keyOrder[di] = deviceKey;
      if (pi !== -1) keyOrder[pi] = packageKey;
      if (config[oldPkgKey]) { config[packageKey] = config[oldPkgKey]; delete config[oldPkgKey]; }
      delete config[editingKey];
    } else if (!editingKey) {
      keyOrder.push(packageKey, deviceKey);
    }
    if (!Array.isArray(config[packageKey])) config[packageKey] = [];
    config[deviceKey] = data;
    return { deviceKey, packageKey };
  }

  /* ─── Share / import a device profile ───
     A shared profile carries only the Build identity (brand, model, fingerprint,
     extra Build fields, PROPS). Per-user fixed IDs (SERIAL, ANDROID_ID) and the
     app list never leave the phone. Import validates every field and never
     overwrites: a clashing name gets " (2)", " (3)"… */
  const SHARE_FIELDS=['NAME','BRAND','DEVICE','PRODUCT','MODEL','MANUFACTURER','FINGERPRINT','ANDROID_VERSION','SDK_INT','BOARD','HARDWARE','ID','DISPLAY','BOOTLOADER','TAGS','TYPE','INCREMENTAL','SECURITY_PATCH','CODENAME','SOC_MANUFACTURER','SOC_MODEL','BASE_OS','RADIO','SKU','ODM_SKU'];
  function exportDevice(deviceKey){const src=config[deviceKey];if(!isPlainObject(src))throw Error('Unknown device');const device={};for(const k of SHARE_FIELDS)if(typeof src[k]==='string'&&src[k])device[k]=src[k];if(isPlainObject(src.PROPS)&&Object.keys(src.PROPS).length)device.PROPS={...src.PROPS};return JSON.stringify({copg_device:1,device},null,2)+'\n';}
  function parseSharedDevice(text){let data;try{data=JSON.parse(String(text||'').trim());}catch(e){throw Error('invalid_json');}const src=isPlainObject(data?.device)?data.device:data;if(!isPlainObject(src))throw Error('invalid_device');const out={};for(const k of SHARE_FIELDS){if(!Object.hasOwn(src,k))continue;const v=src[k];if(typeof v!=='string'||v.length>256||/[\u0000-\u001f\u007f]/.test(v))throw Error('invalid_field:'+k);if(v.trim())out[k]=v.trim();}if(k_sdkBad(out.SDK_INT))throw Error('invalid_field:SDK_INT');if(Object.hasOwn(src,'PROPS')){const props=normalizeProps(src.PROPS);if(Object.keys(props).length)out.PROPS={...props};}if(!out.MODEL&&!out.NAME)throw Error('invalid_device');if(!out.NAME)out.NAME=out.MODEL;if(out.NAME.length>64)out.NAME=out.NAME.slice(0,64).trim();return out;}
  const k_sdkBad=v=>v!==undefined&&!/^\d{1,3}$/.test(v);
  function importDevice(text){ensureMutable();touch();const data=parseSharedDevice(text);let name=data.NAME,n=1;const taken=nm=>{const dk=deviceKeyFromName(nm);return config[dk]!==undefined||config[pkgKeyOf(dk)]!==undefined||!!deviceNameExists(nm,'',null);};while(taken(name)){n++;name=`${data.NAME} (${n})`;if(n>99)throw Error('name_taken');}data.NAME=name;if(!data.DEVICE)data.DEVICE=name;const deviceKey=deviceKeyFromName(name),packageKey=pkgKeyOf(deviceKey);config[packageKey]=[];config[deviceKey]=data;keyOrder.push(packageKey,deviceKey);return{deviceKey,name};}

  function deleteDevice(deviceKey) {
    ensureMutable();touch();
    const packageKey = pkgKeyOf(deviceKey);
    const removed = Array.isArray(config[packageKey]) ? [...config[packageKey]] : [];
    // drop the device's games from list.json
    removed.forEach(p => { const c = clean(p); if (names[c]) delete names[c]; });
    delete config[packageKey];
    delete config[deviceKey];
    keyOrder = keyOrder.filter(k => k !== packageKey && k !== deviceKey);
    return { removedCount: removed.length };
  }

  /* ─── Package mutations (ported from old.js saveGame / deleteGame) ─── */
  /* form: { pkg (may include tags as typed), name, type:'device'|'cpu_only'|'blocked',
            deviceKey (PACKAGES_…_DEVICE when type=device), with_cpu, cow,
            dnd, dab, kso, nolog }
     editing: { clean, type, deviceKey } | null  */
  function upsertPackage(form, editing) {
    ensureMutable();touch();
    const exactId=String(form.androidId||'').trim().toLowerCase();
    if(form.aid&&exactId&&!validExactAndroidId(exactId))throw Error('Android ID must contain 16 hexadecimal characters');
    const bootTag=form.type==='device'?bootidTag(form.bootid):'';
    const gsfTag=form.type==='device'?valueTag('gsf',form.gsf,validGsfId,'GSF ID must be a positive decimal number'):'';
    const gaidTag=form.type==='device'?valueTag('gaid',form.gaid,validGaid,'Advertising ID must be a UUID'):'';
    const cellTagValue=form.type==='device'?cellTag(form.cell):'';
    const drmTagValues=form.type==='device'?drmTags(form.drm):[];
    const destination=clean(form.pkg.trim());
    if(editing && editing.clean!==destination && config.app_environment?.[destination])throw Error(tr('err_env_destination','The destination package already has an app environment profile.'));
    ensureCpuSpoof();
    const cpu = config.cpu_spoof;
    const cleanName = clean(form.pkg.trim());
    const displayName = (form.name || '').trim() || cleanName;
    const type = form.type;
    const newDeviceKey = form.deviceKey || null;       // _DEVICE key
    const newPkgKey = newDeviceKey ? pkgKeyOf(newDeviceKey) : null;

    // list.json: rename-aware update
    if (editing && editing.clean && editing.clean !== cleanName) delete names[editing.clean];
    names[cleanName] = displayName;

    // Build the tagged package string. Spoof tags (with_cpu/blocked/cow) are device-only;
    // tweak tags (dnd/dab/kso/nolog) apply to device AND cpu_only (controller comfort toggles).
    // with_cpu (mount) and blocked (unmount) are mutually exclusive — with_cpu wins if both.
    // Editing a supported toggle must not erase imported/future settings.
    let original = form.pkg.trim();
    if (editing) {
      const group = editing.type === 'cpu_only' ? cpu.cpu_only_packages
        : editing.type === 'blocked' ? cpu.blacklist : config[editing.deviceKey];
      original = (Array.isArray(group) && group.find(p => clean(p) === editing.clean)) || original;
    }
    const managed = new Set(['with_cpu', 'blocked', 'cow', 'aid', 'bootid', 'hidedev', 'mock', 'gsf', 'gaid', 'playsrc', 'drm', 'dnd', 'dab', 'kso', 'nolog']);
    const managedValue = ['cpu=', 'gpu=', 'aid=', 'bootid=', 'gsf=', 'gaid=', 'cell=', 'drm=', 'drmid=', 'drmsys='];
    // gpu=<key> is managed only when the caller passes gpuModel (older callers keep the tag as it was).
    const ownsGpu = form.gpuModel !== undefined;
    // Tweak tags likewise belong to the editor only when it passes form.tweaks.
    const ownsTweaks = form.tweaks !== undefined;
    const tweakTagList = ownsTweaks && type === 'device' ? tweakTags(form.tweaks) : [];
    const isTweak = t => TWEAK_FLAG.includes(t) || TWEAK_VALUE.some(p => t.startsWith(p));
    let finalPkg = join(cleanName, tagsOf(original).filter(t => !managed.has(t) && !(ownsTweaks && isTweak(t)) && !managedValue.some(p => t.startsWith(p) && (ownsGpu || p !== 'gpu='))));
    if (type === 'device') {
      // CPU spoof writes a single cpu=<key> tag (no redundant 'with_cpu'); the key
      // both enables the mount and picks the profile. Default pick = sd8elite
      // (byte-identical to the legacy cpuinfo_spoof). Bare 'with_cpu' is never
      // written anymore — only still PARSED for back-compat with old configs.
      if (form.with_cpu)       finalPkg = setCpuModel(finalPkg, form.cpuModel || 'sd8elite');
      else if (form.blocked)   finalPkg = addTag(finalPkg, 'blocked');
      if (form.cow)            finalPkg = addTag(finalPkg, 'cow');
      if (form.aid)            finalPkg = addTag(finalPkg, exactId?'aid='+exactId:'aid');
      if (bootTag)             finalPkg = addTag(finalPkg, bootTag);
      if (form.hidedev)        finalPkg = addTag(finalPkg, 'hidedev');
      if (form.mock)           finalPkg = addTag(finalPkg, 'mock');
      if (gsfTag)              finalPkg = addTag(finalPkg, gsfTag);
      if (gaidTag)             finalPkg = addTag(finalPkg, gaidTag);
      if (cellTagValue)        finalPkg = addTag(finalPkg, cellTagValue);
      for (const t of drmTagValues) finalPkg = addTag(finalPkg, t);
      if (form.playsrc)        finalPkg = addTag(finalPkg, 'playsrc');
      if (/^[a-z0-9_]{1,32}$/.test(form.gpuModel || '')) finalPkg = addTag(finalPkg, 'gpu=' + form.gpuModel);
      for (const t of tweakTagList) finalPkg = addTag(finalPkg, t);
    }
    // cpu_only entries always mount (they're the global cpu-only list), so they
    // carry a cpu=<key> too — the picker chooses which profile, default sd8elite.
    if (type === 'cpu_only') finalPkg = setCpuModel(finalPkg, form.cpuModel || 'sd8elite');
    if (type === 'device' || type === 'cpu_only') {
      if (form.dnd)       finalPkg = addTag(finalPkg, 'dnd');
      if (form.dab)       finalPkg = addTag(finalPkg, 'dab');
      if (form.kso)       finalPkg = addTag(finalPkg, 'kso');
      if (form.nolog)     finalPkg = addTag(finalPkg, 'nolog');
    }

    const oldClean   = editing ? editing.clean : null;
    const oldType    = editing ? editing.type : null;
    const oldDevKey  = editing ? editing.deviceKey : null;

    // Remember original position to preserve order on in-place edit
    let origPos = -1, origList = null;
    if (editing) {
      if (oldType === 'blocked')  { origPos = cpu.blacklist.findIndex(p => clean(p) === oldClean); origList = 'blocked'; }
      else if (oldType === 'cpu_only') { origPos = cpu.cpu_only_packages.findIndex(p => clean(p) === oldClean); origList = 'cpu_only'; }
      else if (oldType === 'device' && oldDevKey && Array.isArray(config[oldDevKey])) {
        origPos = config[oldDevKey].findIndex(p => clean(p) === oldClean); origList = oldDevKey;
      }
    }

    // Remove from previous home if type/device changed
    if (oldClean) {
      if (oldClean !== cleanName && config.app_environment?.[oldClean]) {
        config.app_environment[cleanName] = config.app_environment[oldClean];
        delete config.app_environment[oldClean];
      }
      const bi = cpu.blacklist.findIndex(p => clean(p) === oldClean);
      const ci = cpu.cpu_only_packages.findIndex(p => clean(p) === oldClean);
      if (bi !== -1 && (type !== 'blocked' || oldClean !== cleanName)) cpu.blacklist.splice(bi, 1);
      if (ci !== -1 && (type !== 'cpu_only' || oldClean !== cleanName)) cpu.cpu_only_packages.splice(ci, 1);
      if (oldDevKey && (type !== 'device' || oldDevKey !== newPkgKey || oldClean !== cleanName) && Array.isArray(config[oldDevKey])) {
        const oi = config[oldDevKey].findIndex(p => clean(p) === oldClean);
        if (oi !== -1) config[oldDevKey].splice(oi, 1);
      }
    }

    // Insert into new home
    if (type === 'device') {
      if (!Array.isArray(config[newPkgKey])) {
        config[newPkgKey] = [];
        if (!keyOrder.includes(newPkgKey)) {
          const di = keyOrder.indexOf(newDeviceKey);
          if (di !== -1) keyOrder.splice(di, 0, newPkgKey); else keyOrder.push(newPkgKey);
        }
      }
      const arr = config[newPkgKey];
      const ex = arr.findIndex(p => clean(p) === clean(finalPkg));
      if (ex !== -1) arr.splice(ex, 1);
      if (origList === newPkgKey && origPos !== -1) arr.splice(origPos, 0, finalPkg);
      else arr.push(finalPkg);
    } else if (type === 'cpu_only') {
      const arr = cpu.cpu_only_packages;
      const ex = arr.findIndex(p => clean(p) === cleanName);
      if (ex !== -1) arr.splice(ex, 1);
      if (origList === 'cpu_only' && origPos !== -1) arr.splice(origPos, 0, finalPkg);
      else arr.push(finalPkg);
    } else if (type === 'blocked') {
      const arr = cpu.blacklist;
      const ex = arr.findIndex(p => clean(p) === cleanName);
      if (ex !== -1) arr.splice(ex, 1);
      if (origList === 'blocked' && origPos !== -1) arr.splice(origPos, 0, cleanName);
      else arr.push(cleanName);
    }
    return { clean: cleanName };
  }

  function deletePackage(cleanName, type, deviceKey) {
    ensureMutable();touch();
    removeEnvironment(cleanName);
    ensureCpuSpoof();
    const cpu = config.cpu_spoof;
    if (type === 'blocked') {
      const i = cpu.blacklist.findIndex(p => clean(p) === cleanName);
      if (i !== -1) cpu.blacklist.splice(i, 1);
    } else if (type === 'cpu_only') {
      const i = cpu.cpu_only_packages.findIndex(p => clean(p) === cleanName);
      if (i !== -1) cpu.cpu_only_packages.splice(i, 1);
    } else if (type === 'device' && deviceKey && Array.isArray(config[deviceKey])) {
      const i = config[deviceKey].findIndex(p => clean(p) === cleanName);
      if (i !== -1) config[deviceKey].splice(i, 1);
    }
    if (names[cleanName]) delete names[cleanName];
  }

  /* What one entry changes, as short words for its card: { text } is ready, { key } is a
     translation key, with n for its {n}. What decides the game's options goes first. */
  function gameOptions(row) {
    const out = [], tw = row.tweaks || {}, add = (on, item) => { if (on) out.push(item); };
    add(row.with_cpu, row.cpuModel ? { text: cpuShort(row.cpuModel) } : { key: 'tag_withcpu' });
    add(row.gpuModel, gpuModelName(row.gpuModel) !== row.gpuModel ? { text: gpuShort(row.gpuModel) } : { key: 'tag_gpu' });
    add(row.blocked, { key: 'tag_block' });
    add(tw.refresh, { text: tw.refresh + ' Hz' });
    add(tw.scale, { key: 'gs_short', n: tw.scale });
    add(tw.ram, { text: tw.ram + ' GB RAM' });
    for (const k of ['cow', 'dnd', 'dab', 'kso', 'nolog']) add(row[k], { key: 'tag_' + k });
    for (const k of ['sim', 'location', 'region']) add(row.environment?.[k]?.enabled, { key: 'env_' + k });
    return out;
  }

  /* Device page > Add games: puts apps on a device with its CPU and GPU. An app that was
     on another device moves and keeps its other options; a new one starts from its catalog
     options, or COW. Returns { added, moved }. */
  function addGames(pkgKey, apps) {
    if (!Array.isArray(config[pkgKey]) || !config[pkgKey + '_DEVICE']) throw Error('Unknown device');
    ensureMutable(); touch(); ensureCpuSpoof();
    const cpu = config.cpu_spoof, out = { added: 0, moved: 0 };
    const lists = [cpu.blacklist, cpu.cpu_only_packages, ...Object.keys(config).filter(k => k.startsWith('PACKAGES') && Array.isArray(config[k])).map(k => config[k])];
    for (const app of apps || []) {
      const pkg = clean(String(app.pkg || '').trim());
      if (!pkg || config[pkgKey].some(p => clean(p) === pkg)) continue;
      const from = lists.find(l => l.some(p => clean(p) === pkg));
      const kept = from && from !== cpu.blacklist ? tagsOf(from.find(p => clean(p) === pkg)) : null;
      let tags = kept || (packageCatalog.get(pkg)?.tags || ['cow']).slice();
      if (from === cpu.cpu_only_packages && !tags.includes('cow')) tags = ['cow', ...tags];
      const is = k => t => t.startsWith(k + '=') || (k === 'cpu' && t === 'with_cpu');
      const next = deviceHardwareSwitch(null, pkgKey, { blocked: tags.includes('blocked'), cpuOn: tags.some(is('cpu')), gpuOn: tags.some(is('gpu')) });
      for (const k of ['cpu', 'gpu']) if (next[k] !== null) { tags = tags.filter(t => !is(k)(t)); if (next[k]) tags.push(`${k}=${next[k]}`); }
      for (const list of lists) for (let i = list.length - 1; i >= 0; i--) if (clean(list[i]) === pkg) list.splice(i, 1);
      config[pkgKey].push(join(pkg, tags));
      if (!names[pkg]) names[pkg] = String(app.name || '').trim() || packageCatalog.get(pkg)?.name || pkg;
      out[from ? 'moved' : 'added']++;
    }
    return out;
  }

  /* Copies an entry's device, options and environment to another app. Values that identify one
     app or phone (IMEI, MACs, exact IDs…) stay behind: options that can derive their own value
     per app stay on, the rest are left out. Replaces whatever the other app had. */
  const PINNED = ['imei=', 'imsi=', 'iccid=', 'wifimac=', 'btmac=', 'drmid='];
  function copySettings(from, to) {
    const target = clean(String(to.pkg || '').trim());
    if (!target || target === from.clean) throw Error('invalid_copy_target');
    ensureMutable(); touch(); ensureCpuSpoof();
    const cpu = config.cpu_spoof;
    const source = from.type === 'blocked' ? cpu.blacklist : from.type === 'cpu_only' ? cpu.cpu_only_packages : config[from.deviceKey];
    const raw = Array.isArray(source) && source.find(p => clean(p) === from.clean);
    if (!raw) throw Error('copy_source_missing');
    const tags = tagsOf(raw).filter(t => !PINNED.some(p => t.startsWith(p)))
      .map(t => /^(aid|gsf|gaid)=/.test(t) ? t.slice(0, t.indexOf('=')) : /^bootid=(?!rnd$)/.test(t) ? 'bootid' : t);
    const entry = join(target, tags.filter((t, i) => tags.indexOf(t) === i));
    const lists = [cpu.blacklist, cpu.cpu_only_packages, ...Object.keys(config).filter(k => k.startsWith('PACKAGES') && Array.isArray(config[k])).map(k => config[k])];
    for (const list of lists) for (let i = list.length - 1; i >= 0; i--) if (clean(list[i]) === target) list.splice(i, 1);
    source.push(entry);
    names[target] = String(to.name || '').trim() || names[target] || target;
    const env = config.app_environment && config.app_environment[from.clean];
    removeEnvironment(target);
    if (env) config.app_environment[target] = JSON.parse(JSON.stringify(env));
    return { clean: target };
  }

  /* ─── Serialize + persist ─── */
  function serializeConfig() {
    const ordered = {};
    for (const k of keyOrder) if (config[k] !== undefined) ordered[k] = config[k];
    for (const k of Object.keys(config)) if (!keyOrder.includes(k)) { keyOrder.push(k); ordered[k] = config[k]; }
    return JSON.stringify(ordered, null, 2);
  }

  /* Bytes a base64 string decodes to (what `wc -c` must report for the staged file). */
  const decodedSize = enc => enc.length / 4 * 3 - (enc.endsWith('==') ? 2 : enc.endsWith('=') ? 1 : 0);
  // One ksu.exec argument stays well under Linux's 128 KiB per-argument limit.
  const INLINE_BUDGET = 98304, CHUNK = 65536;

  /* Atomic multi-file write. Every file is staged in a private temp dir next to the
     module, size-checked, chmod/chcon'd, the current file is copied aside, and only
     then all files are moved into place; if anything fails after the first move the
     old copies are put back. When the payload fits it is ONE ksu.exec call (staging +
     commit in the same script); bigger payloads are staged in 64 KiB chunks first.
     files: [[path, text, mode?]] (mode defaults to 644). */
  let writeQueue=Promise.resolve();
  function persistFiles(files){const run=writeQueue.then(async()=>{
    const dir=MODULE_DIR+'/.txn-'+Date.now()+'-'+Math.floor(Math.random()*1e9),quote=s=>"'"+shq(s)+"'";
    const items=files.map(([path,body,mode],i)=>{
      const encoded=b64(body);
      if(encoded.length>1048576)throw Error('Configuration too large');
      return {path,encoded,size:decodedSize(encoded),mode:/^0?[0-7]{3}$/.test(mode||'')?mode:'644',temp:dir+'/'+i+'.new',old:dir+'/'+i+'.old'};
    });
    const inline=items.reduce((n,it)=>n+it.encoded.length,0)<=INLINE_BUDGET;
    const artifacts=items.flatMap(it=>[it.temp,it.old]);
    const cleanup=`rm -f ${artifacts.map(quote).join(' ')}; rmdir ${quote(dir)} 2>/dev/null`;
    const parents=[...new Set(items.map(it=>it.path.slice(0,it.path.lastIndexOf('/'))).filter(Boolean))];
    let committing=false;
    try{
      if(!inline){
        await execCommand(`umask 077; mkdir ${quote(dir)}`);
        for(const it of items){
          await execCommand(`: > ${quote(it.temp)}`);
          for(let at=0;at<it.encoded.length;at+=CHUNK)await execCommand(`printf %s '${it.encoded.slice(at,at+CHUNK)}' | base64 -d >> ${quote(it.temp)}`);
        }
      }
      const restore=items.map(it=>`if [ -e ${quote(it.old)} ]; then mv -f ${quote(it.old)} ${quote(it.path)} || recovery_ok=0; else rm -f ${quote(it.path)} || recovery_ok=0; fi`).join('\n');
      const commit=['# COPG_ATOMIC_COMMIT','set -e','umask 077','began=0','ok=0',
        'finish(){','rc=$?; set +e; trap - EXIT HUP INT TERM; recovery_ok=1',
        'if [ "$began" = 1 ] && [ "$ok" != 1 ]; then',restore,'fi',
        'if [ "$recovery_ok" = 1 ]; then',cleanup,'else',
        `printf '%s\\n' ${quote('COPG_RECOVERY: '+dir)} >&2`,'fi','exit "$rc";','}',
        'trap finish EXIT HUP INT TERM',
        ...(inline?[`mkdir ${quote(dir)}`,...items.map(it=>`printf %s '${it.encoded}' | base64 -d > ${quote(it.temp)}`)]:[]),
        ...parents.map(p=>`[ -d ${quote(p)} ] || (umask 022; mkdir -p ${quote(p)})`),
        // staged copies must be complete before anything is replaced
        ...items.map(it=>`[ $(wc -c < ${quote(it.temp)}) -eq ${it.size} ]`),
        ...items.map(it=>`chmod ${it.mode} ${quote(it.temp)}; chcon u:object_r:system_file:s0 ${quote(it.temp)} 2>/dev/null || true`),
        ...items.map(it=>`if [ -e ${quote(it.path)} ]; then cp -p ${quote(it.path)} ${quote(it.old)}; fi`),
        'began=1',
        ...items.map(it=>`mv -f ${quote(it.temp)} ${quote(it.path)}`),
        'ok=1'].join('\n');
      committing=true;await execCommand(commit);
      const cfg=files.find(f=>f[0]===CONFIG_PATH);if(cfg)await applyScale(cfg[1]);
    }catch(e){if(!committing)try{await execCommand(cleanup);}catch(_){}throw e;}
  });writeQueue=run.catch(()=>{});return run;}

  /* Game resolution: the scale= tags are applied by the module's scale.sh, only when the saved
     file has one or had one before. The save stands even if Android refuses it. */
  let scaleUsed=false,scaleFailed=[];
  async function applyScale(text){
    const uses=text.includes(':scale=');scaleFailed=[];
    if(!uses&&!scaleUsed)return;
    scaleUsed=uses;
    try{scaleFailed=[...String(await execCommand(`sh ${MODULE_DIR}/scale.sh`)).matchAll(/^failed (\S+)$/gm)].map(m=>m[1]);}
    catch(e){dlog('Game resolution not applied: '+e,'warn');}
  }
  const scaleProblems=()=>scaleFailed.slice();
  /* '1080 × 2400' at 70 → '756 × 1680' */
  const scaledSize=(screen,pct)=>{const m=/(\d+)\D+(\d+)/.exec(screen||'');return m&&TWEAK_RULES.scale(String(pct))?[m[1],m[2]].map(n=>Math.round(n*pct/100)).join(' × '):'';};

  /* Write one plain file (backups, logs) through base64 so no shell ever interprets
     its text: staged as <path>.part, size-checked, then renamed. */
  async function writeTextFile(path, body, mode = '644') {
    const q = s => "'" + shq(s) + "'", enc = b64(body), size = decodedSize(enc);
    const tmp = path + '.part', parent = path.slice(0, path.lastIndexOf('/'));
    const finish = `[ $(wc -c < ${q(tmp)}) -eq ${size} ] && chmod ${mode} ${q(tmp)} && mv -f ${q(tmp)} ${q(path)} || { rm -f ${q(tmp)}; exit 1; }`;
    if (enc.length <= INLINE_BUDGET) {
      await execCommand(`mkdir -p ${q(parent)} && printf %s '${enc}' | base64 -d > ${q(tmp)} && ${finish}`);
      return;
    }
    try {
      await execCommand(`mkdir -p ${q(parent)} && : > ${q(tmp)}`);
      for (let at = 0; at < enc.length; at += CHUNK) await execCommand(`printf %s '${enc.slice(at, at + CHUNK)}' | base64 -d >> ${q(tmp)}`);
      await execCommand(finish);
    } catch (e) { try { await execCommand(`rm -f ${q(tmp)}`); } catch (_) {} throw e; }
  }

  async function save() {
    ensureMutable();
    const cfgStr  = serializeConfig();
    const listStr = JSON.stringify(names, null, 2);
    if (!hasBridge()) { previewUnsaved = true; return { saved: false, preview: true }; }
    assertWritable(['COPG.json', 'list.json']);
    // A normal save has its own busy state: edits made meanwhile get "saving…", not "catalog update".
    saveInFlight=true;syncRevision++;
    // The staged files are chmod 644 + system_file before the move, so nothing to fix up afterwards.
    try { await persistFiles([[CONFIG_PATH,cfgStr],[LIST_PATH,listStr]]); return { saved: true }; }
    finally { saveInFlight=false; }
  }

  /* ─── Snapshots: every edit is all-or-nothing ───
     commit(mutate) snapshots the model, applies the change and saves; if the change
     throws or the save fails, the model is put back so the failed edit can never be
     written later by an unrelated save. The returned `before` snapshot feeds Undo. */
  const cloneJson = v => JSON.parse(JSON.stringify(v));
  function snapshot() { return { config: cloneJson(config), keyOrder: keyOrder.slice(), names: cloneJson(names) }; }
  function restoreSnapshot(s) { config = cloneJson(s.config); keyOrder = s.keyOrder.slice(); names = cloneJson(s.names); touch(); }
  async function commit(mutate) {
    ensureMutable();
    const before = snapshot();
    let result;
    try { result = mutate(); }
    catch (e) { restoreSnapshot(before); throw e; }
    let res;
    try { res = await save(); }
    catch (e) { restoreSnapshot(before); throw e; }
    return { result, res, before, revision: dataRevision };
  }
  /* Undo a committed change: only while nothing else changed since (revision match). */
  async function undo(before, revision) {
    if (revision !== undefined && revision !== dataRevision) {
      const e = Error(tr('undo_stale', 'Something else changed meanwhile, so this can no longer be undone.')); e.code = 'undo_stale'; throw e;
    }
    return commit(() => restoreSnapshot(before));
  }

  function exportText() { return { config: serializeConfig(), list: JSON.stringify(names, null, 2) }; }

  /* ─── Backup / Restore ─────────────────────────────────────────────────
     Export the live config to BACKUP_DIR as a timestamped pair
     (COPG-<ts>.json + list-<ts>.json); import reads a chosen backup back in,
     validates the JSON, then re-saves through save() so the same chmod/chcon
     path runs and the in-memory model stays the single source of truth.
     In browser preview there's no filesystem: backupConfig() returns the data
     so the UI can offer a blob download, listBackups() is empty, and restore
     is driven by a file <input> via restoreFromText(). Designed so new export
     targets (e.g. extra files) only need a new entry in currentSnapshot(). ─── */

  function stamp() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
           `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  function isPlainObject(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  // Decide whether a parsed JSON object is a COPG.json (config) or a list.json
  // (display names) WITHOUT trusting the filename. Signals, strongest first:
  //   • any PACKAGES_* key or a cpu_spoof key → config (unambiguous shape)
  //   • every value is a string               → list   (flat pkg→name map)
  //   • any non-string (array/object) value   → config (config-shaped)
  //   • empty {}                              → list, but ambiguous (let the
  //     user confirm — an empty file could legitimately be either one).
  function detectKind(obj) {
    if (!isPlainObject(obj)) return { kind: 'config', ambiguous: false };
    const keys = Object.keys(obj);
    if (keys.some(k => /^PACKAGES_/i.test(k) || k === 'cpu_spoof'))
      return { kind: 'config', ambiguous: false };
    if (keys.length === 0) return { kind: 'list', ambiguous: true };
    if (Object.values(obj).every(v => typeof v === 'string'))
      return { kind: 'list', ambiguous: false };
    return { kind: 'config', ambiguous: false };
  }

  // Parse + classify a backup file's text. Throws on bad JSON / non-object so
  // the caller can surface an "invalid file" message. The import-from-file flow
  // uses this to show the detected type AND offer the user an override.
  function inspectBackup(text) {
    const obj = JSON.parse(text);                  // throws on malformed JSON
    if (!isPlainObject(obj)) throw new Error('Not a JSON object');
    const d = detectKind(obj);
    return { obj, kind: d.kind, ambiguous: d.ambiguous };
  }

  // A file replaced as a whole (restore / sync) is readable again.
  function applyConfigObject(obj) {
    config = isPlainObject(obj) ? obj : {};
    keyOrder = Object.keys(config);
    unreadable = unreadable.filter(u => u.file !== 'COPG.json');
    touch();
  }
  function applyNamesObject(obj) { names = isPlainObject(obj) ? obj : {}; unreadable = unreadable.filter(u => u.file !== 'list.json'); touch(); }

  // Snapshot of what export would write — the one place that lists backup files.
  function currentSnapshot() {
    const ts = stamp();
    return {
      ts,
      files: [
        { name: `COPG-${ts}.json`, kind: 'config', data: serializeConfig() },
        { name: `list-${ts}.json`, kind: 'list',   data: JSON.stringify(names, null, 2) },
      ],
    };
  }

  async function backupConfig() {
    const snap = currentSnapshot();
    if (!hasBridge()) return { preview: true, ts: snap.ts, files: snap.files };  // UI → blob download
    const written = [];
    for (const f of snap.files) {
      const path = `${BACKUP_DIR}/${f.name}`;
      // base64 transport: a JSON value with backslashes or quotes is written byte for byte
      await writeTextFile(path, f.data + '\n');
      written.push({ name: f.name, path, kind: f.kind });
    }
    return { preview: false, ts: snap.ts, dir: BACKUP_DIR, files: written };
  }

  /* ─── Automatic backups ───
     Before Sync, Restore and online content updates the files on disk are copied to
     AUTO_BACKUP_DIR as COPG-auto-<ts>.json / list-auto-<ts>.json. The config can carry
     exact Android IDs, IMEI/IMSI/ICCID and MACs, so these copies live in a root-only
     directory (0700, files 0600, owned by root), never on shared storage where any app
     with storage access could read them. They are listed and restorable next to the manual
     exports in BACKUP_DIR. Only the newest AUTO_KEEP sets are kept; manual backups are never
     touched. Auto copies an older build left in BACKUP_DIR are removed. Best effort: a
     failure is logged, not fatal. */
  const AUTO_KEEP = 10;
  const AUTO_NAME = /^(COPG|list)-auto-(\d{8}-\d{6})\.json$/i;
  function autoBackupScript(ts) {
    const q = s => "'" + shq(s) + "'", D = q(AUTO_BACKUP_DIR), cfg = `${AUTO_BACKUP_DIR}/COPG-auto-${ts}.json`, lst = `${AUTO_BACKUP_DIR}/list-auto-${ts}.json`;
    const copy = (src, dst) => `if [ -s ${q(src)} ]; then cp ${q(src)} ${q(dst + '.part')} && chmod 0600 ${q(dst + '.part')} && chown root:root ${q(dst + '.part')} 2>/dev/null; mv -f ${q(dst + '.part')} ${q(dst)} && n=$((n+1)); fi`;
    return [
      'umask 077',
      `mkdir -p ${D} || exit 1`,
      `chown root:root ${D} 2>/dev/null; chmod 0700 ${D} || exit 1`,
      'n=0',
      copy(CONFIG_PATH, cfg),
      copy(LIST_PATH, lst),
      `ls -1 ${D} 2>/dev/null | sed -n -E 's/^(COPG|list)-auto-([0-9]{8}-[0-9]{6})\\.json$/\\2/p' | sort -u -r | tail -n +${AUTO_KEEP + 1} | while read t; do rm -f ${D}/COPG-auto-$t.json ${D}/list-auto-$t.json; done`,
      `rm -f ${q(BACKUP_DIR)}/COPG-auto-*.json ${q(BACKUP_DIR)}/list-auto-*.json 2>/dev/null`,
      'echo "auto $n"',
    ].join('\n');
  }
  async function autoBackup(reason) {
    if (!hasBridge()) return null;
    const ts = stamp();
    try {
      const out = String(await execCommand(autoBackupScript(ts)));
      dlog('Auto-backup before ' + (reason || 'change') + ': ' + ts + ' (' + out.trim() + ')', 'info');
      return ts;
    } catch (e) { dlog('Auto-backup before ' + (reason || 'change') + ' failed: ' + e, 'warn'); return null; }
  }
  // Where a backup file lives: automatic copies in the root-only dir, everything else in BACKUP_DIR.
  const backupPathOf = name => (AUTO_NAME.test(name) ? AUTO_BACKUP_DIR : BACKUP_DIR) + '/' + name;

  // Device-only: list *.json in BACKUP_DIR (manual exports) and the automatic sets in
  // AUTO_BACKUP_DIR, grouped into restorable sets. Timestamped COPG-/list- files pair up
  // by their <ts>; any other *.json file is its own single-file entry (kind auto-detected).
  async function listBackups() {
    if (!hasBridge()) return [];
    let out = '';
    try { out = await execCommand(`ls -1 ${BACKUP_DIR} 2>/dev/null; echo @@AUTO; ls -1 ${AUTO_BACKUP_DIR} 2>/dev/null; true`); } catch (_) { return []; }
    const [shared, root = ''] = String(out).split('@@AUTO');
    const names = s => s.split('\n').map(x => x.trim()).filter(x => /\.json$/i.test(x));
    // auto-named files only count from the root-only dir (an old copy on shared storage is not offered)
    const files = [...names(shared).filter(n => !AUTO_NAME.test(n)), ...names(root).filter(n => AUTO_NAME.test(n))];
    const sets = new Map();
    files.forEach(name => {
      // COPG-<ts>.json (manual) and COPG-auto-<ts>.json (automatic) pair with their list file
      const m = name.match(/^(COPG|list)-(auto-)?(\d{8}-\d{6})\.json$/i);
      const auto = !!(m && m[2]);
      const key = m ? (auto ? 'auto-' : '') + m[3] : name;
      if (!sets.has(key)) sets.set(key, { ts: m ? m[3] : null, auto, configFile: null, listFile: null, file: null });
      const set = sets.get(key);
      if (m && /^COPG$/i.test(m[1]))      set.configFile = name;
      else if (m && /^list$/i.test(m[1])) set.listFile = name;
      else                                set.file = name;
    });
    return [...sets.values()].sort((a, b) => {
      if (a.ts && b.ts) return b.ts.localeCompare(a.ts) || (a.auto - b.auto);   // newest first, manual before auto
      if (a.ts) return -1;
      if (b.ts) return 1;
      return (b.file || '').localeCompare(a.file || '');
    });
  }

  async function readBackupFile(name, forcedKind) {
    ensureMutable();
    if(typeof name!=='string'||!name.endsWith('.json')||/[\\/\u0000-\u001f]/.test(name))throw Error('Invalid backup filename');
    const text = await execCommand(`cat '${shq(backupPathOf(name))}'`);
    const obj  = JSON.parse(text);                       // throws on malformed → caller catches
    if(!isPlainObject(obj))throw Error('Not a JSON object');
    const kind = forcedKind || detectKind(obj).kind;
    return {kind,obj};
  }

  async function commitRestore(records,revision){
    ensureMutable();if(revision!==syncRevision)throw Error('Settings changed while reading; retry.');
    let nextConfig=config,nextNames=names;
    for(const {kind,obj} of records){if(kind==='config')nextConfig=obj;else nextNames=obj;}
    // A file that is not being restored is rewritten from memory: refuse if it was unreadable.
    assertWritable([records.some(r=>r.kind==='config')?'':'COPG.json',records.some(r=>r.kind!=='config')?'':'list.json']);
    syncInFlight=true;syncRevision++;
    try{
      await autoBackup('restore');
      await persistFiles([[CONFIG_PATH,JSON.stringify(nextConfig,null,2)],[LIST_PATH,JSON.stringify(nextNames,null,2)]]);
      applyConfigObject(nextConfig);applyNamesObject(nextNames);
      return {saved:true,preview:false,restored:records.map(r=>r.kind)};
    }finally{syncInFlight=false;}
  }

  // Restore an entry from listBackups(); re-saves through save().
  async function restoreBackup(entry) {
    ensureMutable();
    if (!hasBridge()) return { saved: false, preview: true, restored: [] };
    const revision=syncRevision,records = [];
    if (entry.configFile || entry.listFile) {
      if (entry.configFile) records.push(await readBackupFile(entry.configFile, 'config'));
      if (entry.listFile)   records.push(await readBackupFile(entry.listFile, 'list'));
    } else if (entry.file) {
      records.push(await readBackupFile(entry.file, null));
    }
    return commitRestore(records,revision);
  }

  // Restore from raw text (file <input> / pasted JSON). Auto-detects the kind
  // unless the caller forces it ('config' | 'list') — the import UI passes the
  // user's chosen type so a wrong guess can never silently overwrite the other
  // file.
  async function restoreFromText(text, forcedKind) {
    ensureMutable();
    const obj = JSON.parse(text);                        // throws on malformed
    if (!isPlainObject(obj)) throw new Error('Not a JSON object');
    const kind = forcedKind || detectKind(obj).kind;
    if(!hasBridge()){
      if(kind==='config')applyConfigObject(obj);else applyNamesObject(obj);
      previewUnsaved=true;return {saved:false,preview:true,restored:[kind]};
    }
    return commitRestore([{kind,obj}],syncRevision);
  }

  // Download one URL and parse it as JSON. Uses the same TLS-verified path as
  // content updates (WebView fetch, then curl over HTTPS); wget is never used
  // because busybox wget does not check certificates.
  async function fetchRemoteJson(url) {
    const obj = JSON.parse(String(await fetchRemoteText(url)).trim());   // throws on empty/non-JSON
    if (!isPlainObject(obj)) throw new Error('remote payload is not a JSON object');
    return obj;
  }

  // Save the in-app console buffer to a timestamped .txt under LOG_DIR
  // (mirrors old.js's saveLogToFile, minus its existence-probing — the seconds
  // in stamp() make collisions effectively impossible, so no compound `ls`).
  // Browser preview has no FS → return the text for a blob download.
  async function saveLog(text) {
    const name = `COPG-LOG-${stamp()}.txt`;
    if (!hasBridge()) return { preview: true, name, data: text };
    const path = `${LOG_DIR}/${name}`;
    await writeTextFile(path, String(text));   // base64: backslashes / quotes in log lines survive
    return { preview: false, name, path };
  }

  function validCatalogDevice(value){if(!isPlainObject(value))return false;const strings=['NAME','BRAND','DEVICE','PRODUCT','MODEL','MANUFACTURER','FINGERPRINT','SERIAL','ANDROID_ID','BOARD','HARDWARE','ID','DISPLAY','BOOTLOADER','TAGS','TYPE','INCREMENTAL','SECURITY_PATCH','CODENAME','SOC_MANUFACTURER','SOC_MODEL','BASE_OS','RADIO','SKU','ODM_SKU'];if(strings.some(k=>Object.hasOwn(value,k)&&typeof value[k]!=='string'))return false;try{if(value.PROPS!==undefined)normalizeProps(value.PROPS);}catch(e){return false;}return true;}
  function mergeCatalogConfig(current,remote){const next=JSON.parse(JSON.stringify(current));for(const [key,value] of Object.entries(remote)){if(!key.startsWith('PACKAGES_')||!key.endsWith('_DEVICE')||!validCatalogDevice(value)||Object.hasOwn(next,key))continue;next[key]=value;const group=key.slice(0,-7);if(!Object.hasOwn(next,group))next[group]=[];}return next;}
  // Refresh definitions and names, keeping all local scopes, tags and custom profiles.
  // Fetch the complete set before changing any in-memory or persisted settings.
  async function syncFromGitHub(prefetched, opts) {
    ensureMutable();
    if (hasBridge()) assertWritable(['COPG.json','list.json']);   // merges into memory: needs a readable model
    syncInFlight=true;syncRevision++;
    try{
    if (!hasBridge()) return { saved: false, preview: true, synced: [] };
    if (!(opts && opts.skipBackup)) await autoBackup('sync');
    const cfg = prefetched?.config || await fetchRemoteJson(SYNC_CONFIG_URL);   // throws → caller shows fail toast
    const lst = prefetched?.list || await fetchRemoteJson(SYNC_LIST_URL);
    const cat=prefetched?.catalog || await fetchRemoteJson(REMOTE_BASE+REMOTE_FILES.catalog);
    if(!Array.isArray(cat.packages))throw Error('Invalid package catalog');
    const merged=mergeCatalogConfig(config,cfg);
    const mergedNames={...lst,...names};
    await persistFiles([[CONFIG_PATH,JSON.stringify(merged,null,2)],[LIST_PATH,JSON.stringify(mergedNames,null,2)],[MODULE_DIR+'/webroot/data/package-presets.json',JSON.stringify(cat,null,2)+'\n']]);
    applyConfigObject(merged);applyNamesObject(mergedNames);setPackageCatalog(cat);
    const res={saved:true,preview:false};
    return { ...res, synced: ['config', 'list'] };
    }finally{syncInFlight=false;}
  }

  /* ─── Online content updates ───
     When the WebUI opens, compare the published repo with this phone and offer
     what's new: device profiles, catalog games, phone photos, CPU and GPU models.
     Additions are applied as they are; a corrected or retired profile only with the
     user's tick (see profileUpdates/profileRemovals). Tags and custom models are kept.
     Every remote value is validated before it reaches a path or a file. */
  const REMOTE_BASE='https://raw.githubusercontent.com/kevxngg/COPG-Next/refs/heads/JSON/';
  const REMOTE_FILES={config:'module/COPG.json',list:'module/list.json',catalog:'webroot/data/package-presets.json',photos:'webroot/data/phone-photos.json',cpu:'module/CPU/manifest.json',gpu:'module/GPU/manifest.json',history:'module/profile-history.json'};
  const CONTENT_LIMITS={photoBytes:307200,cpuBytes:262144,photos:60,cpus:20,gpus:20};
  const PHOTO_SRC=/^images\/phones\/[a-z0-9][a-z0-9-]{0,80}\.webp$/;
  const MODEL_KEY=/^[a-z0-9_]{1,32}$/;
  const PKG_NAME=/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
  const GPU_FIELDS=['name','renderer','vendor','vendor_id','device_id','gl_version','glsl_version','egl_version','vk_api_version','vk_driver_version'];
  function validRemotePhoto(p){
    if(!isPlainObject(p)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||!PHOTO_SRC.test(p.src||''))return false;
    if(!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width>512||p.height>512)return false;
    for(const list of [p.models,p.aliases])if(list!==undefined&&(!Array.isArray(list)||list.length>12||list.some(x=>typeof x!=='string'||x.length>60)))return false;
    return true;
  }
  function cleanRemoteGpu(r){
    if(!isPlainObject(r)||!MODEL_KEY.test(r.key||'')||typeof r.name!=='string'||!r.name.trim()||typeof r.renderer!=='string'||!r.renderer.trim())return null;
    const out={key:r.key};
    for(const f of GPU_FIELDS)if(r[f]!==undefined){if(typeof r[f]!=='string'||r[f].length>127||/[\u0000-\u001f\u007f]/.test(r[f]))return null;out[f]=r[f];}
    return out;
  }
  function validCpuinfo(text){const s=String(text||'');return s.length>0&&s.length<=CONTENT_LIMITS.cpuBytes&&!/\u0000/.test(s)&&/(^|\n)\s*processor\s*:/i.test(s)&&/(^|\n)Hardware\s*:/i.test(s);}
  /* Corrected and retired profiles (module/profile-history.json). The repo keeps every
     earlier published version of a profile it corrects or retires. A phone's profile
     is only touched when it is exactly one of those versions, so a profile the user
     edited is never overwritten, and a retired one is only offered for removal when
     no app is assigned to it. */
  const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':isPlainObject(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
  const sameProfile=(a,b)=>isPlainObject(a)&&isPlainObject(b)&&canon(a)===canon(b);
  const isDeviceKey=k=>typeof k==='string'&&/^PACKAGES_[A-Z0-9_().-]{1,60}_DEVICE$/.test(k)&&k!=='PACKAGES_THISDEVICE_DEVICE';
  const hashText=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36);};
  function profileUpdates(local,remote){
    const out=[],hist=isPlainObject(remote.history)?remote.history:{},cfg=isPlainObject(remote.config)?remote.config:{},mine=isPlainObject(local.config)?local.config:{};
    for(const [key,prev] of Object.entries(isPlainObject(hist.updates)?hist.updates:{})){
      if(!isDeviceKey(key)||!Array.isArray(prev)||!validCatalogDevice(cfg[key])||!isPlainObject(mine[key]))continue;
      if(sameProfile(mine[key],cfg[key])||!prev.some(p=>sameProfile(mine[key],p)))continue;
      const fields=[...new Set([...Object.keys(mine[key]),...Object.keys(cfg[key])])].filter(f=>canon(mine[key][f])!==canon(cfg[key][f])).sort();
      out.push({key,name:String(cfg[key].NAME||cfg[key].MODEL||key.slice(9,-7)).slice(0,80),fields,version:hashText(canon(cfg[key]))});
    }
    return out;
  }
  function profileRemovals(local,remote){
    const out=[],hist=isPlainObject(remote.history)?remote.history:{},cfg=isPlainObject(remote.config)?remote.config:{},mine=isPlainObject(local.config)?local.config:{};
    if(!isPlainObject(remote.config))return out;                     // can't tell it's really gone
    for(const [key,entry] of Object.entries(isPlainObject(hist.retired)?hist.retired:{})){
      if(!isDeviceKey(key)||!isPlainObject(entry)||!Array.isArray(entry.versions)||Object.hasOwn(cfg,key)||!isPlainObject(mine[key]))continue;
      const group=mine[key.slice(0,-7)];
      if(Array.isArray(group)&&group.length)continue;                 // apps assigned: keep it
      if(!entry.versions.some(p=>sameProfile(mine[key],p)))continue;   // edited by the user: keep it
      out.push({key,name:String(mine[key].NAME||mine[key].MODEL||key.slice(9,-7)).slice(0,80)});
    }
    return out;
  }
  /* What the remote repo has that this phone doesn't (pure; tested). */
  function contentDiff(local,remote){
    const out={devices:[],games:[],photos:[],cpus:[],gpus:[],updates:profileUpdates(local,remote),removals:profileRemovals(local,remote)};
    for(const [key,value] of Object.entries(isPlainObject(remote.config)?remote.config:{}))
      if(key.startsWith('PACKAGES_')&&key.endsWith('_DEVICE')&&validCatalogDevice(value)&&!Object.hasOwn(local.config||{},key))out.devices.push({key,name:String(value.NAME||value.MODEL||key.slice(9,-7)).slice(0,80)});
    const games=new Set(local.games||[]);
    for(const row of Array.isArray(remote.catalog?.packages)?remote.catalog.packages:[])
      if(isPlainObject(row)&&PKG_NAME.test(row.package||'')&&!games.has(row.package)){games.add(row.package);out.games.push({package:row.package,name:String(row.name||row.package).slice(0,80)});}
    const srcs=new Set((local.photos||[]).map(p=>p&&p.src));
    for(const p of Array.isArray(remote.photos)?remote.photos:[])
      if(validRemotePhoto(p)&&!srcs.has(p.src)&&out.photos.length<CONTENT_LIMITS.photos){srcs.add(p.src);out.photos.push(p);}
    const cpus=new Set(local.cpus||[]);
    for(const r of Array.isArray(remote.cpu?.models)?remote.cpu.models:[])
      if(isPlainObject(r)&&MODEL_KEY.test(r.key||'')&&typeof r.name==='string'&&r.name.trim()&&r.name.length<=120&&!cpus.has(r.key)&&out.cpus.length<CONTENT_LIMITS.cpus){cpus.add(r.key);out.cpus.push({key:r.key,name:r.name});}
    const gpus=new Set(local.gpus||[]),gpuRows=Array.isArray(remote.gpu)?remote.gpu:Array.isArray(remote.gpu?.models)?remote.gpu.models:[];
    for(const r of gpuRows){const g=cleanRemoteGpu(r);if(g&&!gpus.has(g.key)&&out.gpus.length<CONTENT_LIMITS.gpus){gpus.add(g.key);out.gpus.push(g);}}
    out.total=out.devices.length+out.games.length+out.photos.length+out.cpus.length+out.gpus.length+out.updates.length+out.removals.length;
    out.signature=[...out.updates.map(x=>'v:'+x.key+':'+x.version),...out.removals.map(x=>'r:'+x.key),...out.devices.map(x=>'d:'+x.key),...out.games.map(x=>'g:'+x.package),...out.photos.map(x=>'p:'+x.src),...out.cpus.map(x=>'c:'+x.key),...out.gpus.map(x=>'u:'+x.key)].sort().join('|');
    return out;
  }
  /* Only downloaders that verify TLS certificates: the WebView's fetch, then curl
     restricted to HTTPS. busybox wget (common on rooted phones) skips certificate
     checks, so a network attacker could serve fake profiles: it is never used. */
  const CURL_HTTPS="curl -fsSL --proto '=https' --proto-redir '=https'";
  /* raw.githubusercontent.com keeps every file in its CDN for 5 minutes. A check right
     after a push would get the old files and then wait 10 minutes to look again, so
     each request gets its own cache key (GitHub ignores the query for the content). */
  const fresh=url=>url.startsWith('https://raw.githubusercontent.com/')?url+(url.includes('?')?'&':'?')+'t='+Date.now():url;
  /* Phones without curl (or whose curl has no CA bundle) still get the content:
     the module's own runtime/fetch.dex runs through app_process and downloads with
     Android's HttpsURLConnection, which checks certificates against the system CAs
     like any app. https only, size-capped, written to a temp file first. */
  const FETCH_DEX=MODULE_DIR+'/runtime/fetch.dex';
  const TEXT_LIMIT=4194304;
  const qa=s=>"'"+shq(s)+"'";
  async function javaFetch(url,dest,max){
    await execCommand(`[ -s ${qa(FETCH_DEX)} ] && CLASSPATH=${qa(FETCH_DEX)} /system/bin/app_process /system/bin com.kevxngg.copg.fetch.Fetch ${qa(url)} ${qa(dest)} ${max}`);
  }
  // Text comes back on stdout ("-"): no temp file, so nothing in a shell-writable dir.
  const javaFetchText=url=>execCommand(`[ -s ${qa(FETCH_DEX)} ] && CLASSPATH=${qa(FETCH_DEX)} /system/bin/app_process /system/bin com.kevxngg.copg.fetch.Fetch ${qa(url)} - ${TEXT_LIMIT}`).then(String);
  async function fetchRemoteText(remote){const url=fresh(remote);
    try{const res=await fetch(url,{cache:'no-store'});if(res.ok)return await res.text();if(!hasBridge())throw Error('HTTP '+res.status);}catch(e){if(!hasBridge())throw e;}
    let out='';
    try{out=String(await execCommand(`${CURL_HTTPS} --max-time 20 '${shq(url)}'`));}catch(e){}
    if(!out.trim())out=await javaFetchText(url);
    if(!out.trim())throw Error('empty response');
    return out;
  }
  const fetchRemoteAny=async rel=>JSON.parse(await fetchRemoteText(REMOTE_BASE+rel));
  /* Author's dated messages (announcements.js); the browser preview reads the repo copy. */
  async function fetchAnnouncements(){return hasBridge()?fetchRemoteAny('module/announcements.json'):JSON.parse(await readFilePreview('../announcements.json'));}
  async function localPhotoIndex(){try{const raw=hasBridge()?await execCommand(`cat ${MODULE_DIR}/webroot/data/phone-photos.json`):await readFilePreview('data/phone-photos.json');const rows=JSON.parse(raw);return Array.isArray(rows)?rows:[];}catch(e){return [];}}
  async function localGpuRows(){try{const raw=hasBridge()?await execCommand(`cat ${MODULE_DIR}/GPU/manifest.json`):await readFilePreview('data/gpu-models.json');const obj=JSON.parse(raw);return Array.isArray(obj)?obj:Array.isArray(obj?.models)?obj.models:[];}catch(e){return [];}}
  /* Fetch everything once; a file that fails just contributes nothing. */
  async function checkRemoteContent(){
    const remote={};
    await Promise.all(Object.entries(REMOTE_FILES).map(async([k,rel])=>{try{remote[k]=await fetchRemoteAny(rel);}catch(e){remote[k]=null;}}));
    if(!remote.config&&!remote.catalog&&!remote.photos&&!remote.cpu&&!remote.gpu&&!remote.history)throw Error('offline');
    await loadPackageCatalog();
    const local={config,games:[...packageCatalog.keys()],photos:await localPhotoIndex(),cpus:(await getCpuModels()).map(m=>m.key),gpus:(await localGpuRows()).map(r=>r&&r.key)};
    return {remote,diff:contentDiff(local,remote)};
  }
  const isWebp=b=>b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
  async function downloadPhoto(src,temp){
    const url=fresh(REMOTE_BASE+'webroot/'+src),q=s=>"'"+shq(s)+"'";
    try{
      const res=await fetch(url,{cache:'no-store'});
      if(res.ok){
        const bytes=new Uint8Array(await res.arrayBuffer());
        if(!bytes.length||bytes.length>CONTENT_LIMITS.photoBytes||!isWebp(bytes))return false;
        let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const data=btoa(bin);
        await execCommand(`: > ${q(temp)}`);
        for(let at=0;at<data.length;at+=16384)await execCommand(`printf %s '${data.slice(at,at+16384)}' | base64 -d >> ${q(temp)}`);
        const size=parseInt(String(await execCommand(`stat -c %s ${q(temp)}`)).trim(),10);
        return size===bytes.length;
      }
    }catch(e){}
    try{await execCommand(`${CURL_HTTPS} --max-time 30 -o ${q(temp)} ${q(url)}`);}
    catch(e){try{await javaFetch(url,temp,CONTENT_LIMITS.photoBytes);}catch(_){return false;}}
    const size=parseInt(String(await execCommand(`stat -c %s ${q(temp)}`)).trim(),10);
    const head=atob(String(await execCommand(`head -c 12 ${q(temp)} | base64`)).replace(/\s+/g,''));
    return size>0&&size<=CONTENT_LIMITS.photoBytes&&head.slice(0,4)==='RIFF'&&head.slice(8,12)==='WEBP';
  }
  /* Apply a diff from checkRemoteContent(). Returns what was actually added. */
  async function applyRemoteContent(check){
    if(!hasBridge())return {preview:true};
    const {remote,diff}=check,done={devices:[],games:[],photos:[],cpus:[],gpus:[],updates:[],removals:[]},q=s=>"'"+shq(s)+"'";
    const touchesConfig=((diff.devices.length||diff.games.length)&&remote.config&&remote.catalog)||((diff.updates.length||diff.removals.length)&&remote.config&&remote.history);
    if(touchesConfig){ensureMutable();assertWritable(['COPG.json','list.json']);await autoBackup('content update');}
    if((diff.devices.length||diff.games.length)&&remote.config&&remote.catalog){
      await syncFromGitHub({config:remote.config,list:isPlainObject(remote.list)?remote.list:{},catalog:remote.catalog},{skipBackup:true});
      done.devices=diff.devices.map(x=>x.name);done.games=diff.games.map(x=>x.name);
    }
    if((diff.updates.length||diff.removals.length)&&remote.config&&remote.history){
      // Re-check against the config as it is now: the user may have edited or assigned meanwhile.
      ensureMutable();
      const now={config};
      const ups=profileUpdates(now,remote).filter(u=>diff.updates.some(d=>d.key===u.key));
      const rms=profileRemovals(now,remote).filter(r=>diff.removals.some(d=>d.key===r.key));
      if(ups.length||rms.length){
        // all-or-nothing: a failed save puts the old profiles back in memory
        await commit(()=>{
          for(const u of ups)config[u.key]=JSON.parse(JSON.stringify(remote.config[u.key]));
          for(const r of rms)deleteDevice(r.key);   // only reached with no apps assigned
        });
        done.updates=ups.map(x=>x.name);done.removals=rms.map(x=>x.name);
      }
    }
    if(diff.cpus.length){
      const files=[],added=[];
      for(const c of diff.cpus){try{const body=await fetchRemoteText(REMOTE_BASE+'module/CPU/cpuinfo_'+c.key);if(validCpuinfo(body)){files.push([CPU_DIR+'/cpuinfo_'+c.key,body,'0444']);added.push(c);}}catch(e){}}
      if(added.length){
        let current=[];try{const obj=JSON.parse(await execCommand(`cat ${CPU_DIR}/manifest.json`));current=Array.isArray(obj.models)?obj.models:[];}catch(e){}
        files.push([CPU_DIR+'/manifest.json',JSON.stringify({models:current.concat(added.filter(a=>!current.some(r=>r.key===a.key)))},null,2)+'\n']);
        await persistFiles(files);   // cpuinfo files staged with mode 0444
        cpuModelsCache=null;touch();done.cpus=added.map(x=>x.name);
      }
    }
    if(diff.gpus.length){
      const current=(await localGpuRows()).filter(r=>r&&MODEL_KEY.test(r.key||''));
      const add=diff.gpus.filter(g=>!current.some(r=>r.key===g.key));
      if(add.length){await persistFiles([[MODULE_DIR+'/GPU/manifest.json',JSON.stringify(current.concat(add),null,2)+'\n']]);gpuModelsCache=null;touch();done.gpus=add.map(x=>x.name);}
    }
    if(diff.photos.length){
      const dir=MODULE_DIR+'/webroot/images/phones',added=[];
      await execCommand(`mkdir -p ${q(dir)}`);
      for(const p of diff.photos){
        const final=MODULE_DIR+'/webroot/'+p.src,temp=final+'.part';
        try{if(await downloadPhoto(p.src,temp)){await execCommand(`chmod 644 ${q(temp)}; chcon u:object_r:system_file:s0 ${q(temp)} 2>/dev/null; mv -f ${q(temp)} ${q(final)}`);added.push(p);}else await execCommand(`rm -f ${q(temp)}`);}catch(e){try{await execCommand(`rm -f ${q(temp)}`);}catch(_){}}
      }
      if(added.length){
        const current=await localPhotoIndex();
        await persistFiles([[MODULE_DIR+'/webroot/data/phone-photos.json',JSON.stringify(current.concat(added.filter(a=>!current.some(r=>r&&r.src===a.src))),null,1)+'\n']]);
        if(w.DeviceArt&&DeviceArt.reload)DeviceArt.reload();
        done.photos=added.map(x=>x.name);
      }
    }
    done.total=done.devices.length+done.games.length+done.photos.length+done.cpus.length+done.gpus.length+done.updates.length+done.removals.length;
    return done;
  }

  /* ─── System info (real device data) ───────────────────────────────────
     Built from SIMPLE single-purpose bridge calls only — the same kind of
     plain command (`cat`, `getprop`, `uname`) that loadAll() proves works on
     this device. NO compound `;`/`$(...)`/`exit 0` scripts: some ksu.exec
     bridges choke on those (that's why the System tab stayed on "—" while the
     plain `cat` config load succeeded). Each value is read independently, so
     one failing call never blanks the rest.
       • getprop                  → Android/SDK + ABI list (ro.product.cpu.abilist)
       • uname -r                 → kernel
       • cat module.prop          → COPG version/code/author/description
       • cat <zygisk>/module.prop → Zygisk variant name (+ disable file)
       • ROOT BINARIES ARE NOT ON $PATH under ksu.exec — call them by absolute
         path: /data/adb/ksud, /data/adb/apd, /data/adb/magisk/magisk.        */
  let sysCache = null;

  // Absolute paths — root binaries are NOT on $PATH inside the ksu.exec shell.
  // `args` is a list: the binary is run once per arg and the outputs are joined
  // before parsing, because the version NAME and version CODE often come from
  // DIFFERENT subcommands:
  //   • KernelSU: `ksud -V` → name (e.g. 3.2.4); `ksud debug version` → code (32473)
  //   • Magisk:   `magisk -c` → name (e.g. 27.0); `magisk -V` → code (27000)
  const ROOT_BINS = {
    APatch:   { bin: '/data/adb/apd',            args: ['-V'] },
    KernelSU: { bin: '/data/adb/ksud',           args: ['-V', 'debug version'] },
    Magisk:   { bin: '/data/adb/magisk/magisk',  args: ['-c', '-V'] },
  };

  function cleanVer(s) { return (s || '').replace(/^(ksud?|kernelsu|apd?|magisk|version)[:\s]*/i, '').trim(); }

  /* Normalise a root-tool version string to "x.y.z(code)" when both are present.
     Input is the joined output of the tool's version subcommands (see ROOT_BINS),
     so it may contain the name and code in any order/separator; we extract the
     semver and the first standalone 4+ digit code and surface whatever we read. */
  function normRootVer(raw) {
    const s = (raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    // 1) the semantic version, e.g. 3.2.4 (or v1.0.5)
    const sm = s.match(/v?(\d+\.\d+(?:\.\d+)?)/);
    const ver = sm ? sm[1] : '';
    // 2) the version CODE = any standalone run of 4+ digits that ISN'T part of
    //    the semver. Remove the semver first, then grab the first long number —
    //    this catches every separator (paren/colon/dot/dash/space): 3.2.4(32473),
    //    32473:3.2.4, v3.2.4-32473, 3.2.4.32473 …
    const rest = sm ? s.replace(sm[0], ' ') : s;
    const cm = rest.match(/(\d{4,})/);
    const code = cm ? cm[1] : '';
    if (ver && code) return `${ver}(${code})`;
    if (ver)  return ver;
    if (code) return code;
    return cleanVer(s);
  }

  // one prop out of a `getprop` dump: lines look like `[key]: [value]`
  function propOf(dump, key) {
    const m = (dump || '').match(new RegExp('\\[' + key.replace(/\./g, '\\.') + '\\]:\\s*\\[([^\\]]*)\\]'));
    return m ? m[1].trim() : '';
  }
  // one field out of a module.prop / build.prop style `key=value` dump
  function fieldOf(dump, key) {
    const m = (dump || '').match(new RegExp('^' + key + '=(.*)$', 'm'));
    return m ? m[1].trim() : '';
  }

  // best-effort single command → text ('' on any failure), never throws.
  // A non-zero exit here is EXPECTED, not an error: `code 127` just means that
  // root binary isn't installed (e.g. apd/magisk on a KSU device), `code 1`
  // means an optional file is absent (a `disable` flag, or a not-installed
  // zygisk variant). So these are logged at info level (gated behind Debug
  // Logs), never as warnings/errors — they're normal probing, not failures.
  async function tryCmd(cmd) {
    try { return (await execCommand(cmd)) || ''; }
    catch (e) { try { console.log(`sysinfo: "${cmd}" → ${e}`); } catch (_) {} return ''; }
  }

  /* Detect a root solution by its absolute binary; returns its version
     (name+code, normalised) or null when the binary isn't present. Runs each
     configured subcommand and joins the outputs so normRootVer sees both the
     version name and the version code. A missing binary yields no output. */
  async function detectRoot(name) {
    const { bin, args } = ROOT_BINS[name];
    let combined = '';
    for (const a of args) {
      const out = (await tryCmd(`${bin} ${a} 2>/dev/null`)).trim();
      if (out) combined += ' ' + out;
    }
    combined = combined.trim();
    if (!combined) return null;               // binary absent / no output
    return { name, version: normRootVer(combined) };
  }

  async function readZygisk(dir, label) {
    const prop = await tryCmd(`cat ${dir}/module.prop 2>/dev/null`);
    if (!prop.trim()) return null;                       // dir/module.prop absent
    const off = (await tryCmd(`ls ${dir}/disable 2>/dev/null`)).trim() !== '';
    return { variant: label, version: cleanVer(fieldOf(prop, 'version')), on: !off };
  }

  async function getSystemInfo() {
    if (sysCache) return sysCache;
    if (!hasBridge()) return null;                       // preview: keep placeholders

    // Fire the independent reads together; each is a plain, single command.
    const [props, kernel, modProp, apd, ksud, magisk, zNext, reZy] = await Promise.all([
      tryCmd('getprop'),
      tryCmd('uname -r'),
      tryCmd('cat /data/adb/modules/COPG/module.prop 2>/dev/null'),
      detectRoot('APatch'),
      detectRoot('KernelSU'),
      detectRoot('Magisk'),
      readZygisk('/data/adb/modules/zygisksu', 'Zygisk Next'),
      readZygisk('/data/adb/modules/rezygisk', 'ReZygisk'),
    ]);

    const android = propOf(props, 'ro.build.version.release');
    const sdk     = propOf(props, 'ro.build.version.sdk');
    // ABI: prefer the full abilist (what the user asked for), first entry shown.
    const abilist = propOf(props, 'ro.product.cpu.abilist');
    const abi     = abilist || propOf(props, 'ro.product.cpu.abi');

    // Root: priority APatch → KernelSU → Magisk (mirrors customize.sh).
    const roots = [apd, ksud, magisk].filter(Boolean);
    const primary = roots[0] || null;
    const secondary = roots.filter(r => primary && r.name !== primary.name);

    // Zygisk: prefer an active (enabled) variant over a disabled one. Name only.
    const zygCandidates = [zNext, reZy].filter(Boolean);
    let zygisk = { variant: 'Not installed', version: '', on: false };
    if (zygCandidates.length) zygisk = zygCandidates.find(z => z.on) || zygCandidates[0];
    else if (primary && primary.name === 'Magisk') zygisk = { variant: 'Magisk Zygisk', version: '', on: true };

    const moduleOff = (await tryCmd('ls /data/adb/modules/COPG/disable 2>/dev/null')).trim() !== '';

    touch();   // "This device" shows the real model once it is known
    sysCache = {
      androidVer: android ? `${android}${sdk ? ` (API ${sdk})` : ''}` : '—',
      sdk,
      deviceModel: propOf(props, 'ro.product.model'),
      deviceBrand: propOf(props, 'ro.product.brand'),
      deviceManufacturer: propOf(props, 'ro.product.manufacturer'),
      deviceCode: propOf(props, 'ro.product.device'),
      abi: abi || '—',
      fingerprint: propOf(props, 'ro.build.fingerprint'),
      kernel: kernel.trim() || '—',
      roots, primary, secondary,
      rootEnv: primary ? primary.name : 'Unknown',
      rootVersion: primary ? primary.version : '',
      // e.g. "KernelSU 3.2.4(32473)" — the root solution + its version
      rootVersionLabel: primary ? `${primary.name}${primary.version ? ' ' + primary.version : ''}` : '—',
      zygisk,
      // "Zygisk Next (v1.2.2)" — variant name + version when known
      zygiskLabel: zygisk.version
        ? `${zygisk.variant} (${/^v/i.test(zygisk.version) ? zygisk.version : 'v' + zygisk.version})`
        : zygisk.variant,
      version: cleanVer(fieldOf(modProp, 'version')),
      versionCode: fieldOf(modProp, 'versionCode'),
      author: fieldOf(modProp, 'author'),
      description: fieldOf(modProp, 'description'),
      moduleActive: !moduleOff,
    };
    return sysCache;
  }

  /* ─── Installed packages (Set of package names) ─────────────────────────
     The host's package API differs by environment, so every call below is
     async-tolerant (await Promise.resolve — MMRL WebUI-X interfaces are
     Promise-based) and we try, in order: the KernelSU `ksu` API, the WebUI-X
     `$packageManager`, then a `pm` shell fallback. A diagnostic line is logged
     so the in-app Console shows exactly which interface answered. */
  let installedCache = null;

  /* Module interface via the SANITIZED module id (MMRL WebUI-X).
     https://mmrl.dev/guide/webuix/sanitized-ids — the host injects the module's
     interface under `$<sanitized id>`, where every char outside [a-zA-Z0-9_] in
     the module id is replaced with `_`. For module "COPG" that is `$COPG`. */
  const MODULE_ID = 'COPG';
  const SANITIZED_ID = MODULE_ID.replace(/[^a-zA-Z0-9_]/g, '_');
  function moduleInterface() { return w['$' + SANITIZED_ID] || w.$COPG || w.$copg || null; }

  /* Android ApplicationInfo flags (https://mmrl.dev/guide/webuix/application-info-flags) */
  const APP_FLAG_SYSTEM = 0x00000001;
  const APP_FLAG_UPDATED_SYSTEM_APP = 0x00000080;
  function flagsAreSystem(flags) {
    const f = Number(flags) || 0;
    return (f & APP_FLAG_SYSTEM) !== 0 || (f & APP_FLAG_UPDATED_SYSTEM_APP) !== 0;
  }

  const dlog = (m, t) => { try { if (w.logEvent) w.logEvent(m, t || 'info'); } catch (_) {} };

  /* Normalise whatever a package source returns into a clean string[] of
     package names. Handles: a JS array (already parsed), a `{packages:[…]}`
     object, a JSON-string array (ksu.listPackages returns a JSON STRING — see
     kernelsu-alt: it does `JSON.parse(ksu.listPackages(type))`), and a newline
     list from `pm list packages` whose lines look like `package:com.foo`. */
  function normalizePkgList(raw) {
    let arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (raw && typeof raw === 'object' && Array.isArray(raw.packages)) arr = raw.packages;
    else if (typeof raw === 'string') {
      const s = raw.trim();
      if (s.startsWith('[')) { try { arr = JSON.parse(s); } catch (_) { arr = s.split('\n'); } }
      else arr = s.split('\n');               // `pm list packages` lines
    }
    return arr
      .map(p => (typeof p === 'string' ? p : (p && (p.packageName || p.package)) || ''))
      .map(s => s.replace(/^package:/, '').trim())   // strip `pm` prefix
      .filter(Boolean);
  }

  /* Diagnostic: which package interfaces are present? Logged once. */
  let apisLogged = false;
  function logApis() {
    if (apisLogged) return; apisLogged = true;
    dlog('APIs: ksu=' + (typeof ksu) +
         ' $packageManager=' + (typeof (w.$packageManager)) +
         ' $' + SANITIZED_ID + '=' + (typeof moduleInterface()) +
         ' bridge=' + hasBridge());
  }

  let installedPending = null;
  function getInstalledPackages() {
    if (installedCache) return Promise.resolve(installedCache);
    if (!installedPending) {
      installedPending = enumerateInstalledPackages().finally(() => { installedPending = null; });
    }
    return installedPending;
  }
  async function enumerateInstalledPackages() {
    logApis();
    let arr = [], via = '';
    // 1) KernelSU API. Per kernelsu-alt, ksu.listPackages(type) is SYNCHRONOUS
    //    and returns a JSON STRING (the lib does JSON.parse(ksu.listPackages(type))).
    //    We await Promise.resolve so a host that returns a Promise still works,
    //    and normalizePkgList parses the JSON-string / array either way.
    try {
      if (typeof ksu !== 'undefined' && typeof ksu.listPackages === 'function') {
        arr = normalizePkgList(await Promise.resolve(ksu.listPackages('all')));
        if (arr.length) via = 'ksu.listPackages';
      }
    } catch (e) { dlog('ksu.listPackages failed: ' + e, 'warn'); }
    // 2) WebUI-X $packageManager (Promise-based on MMRL → must await)
    if (!arr.length && typeof w.$packageManager !== 'undefined' && typeof w.$packageManager.getInstalledPackages === 'function') {
      try {
        arr = normalizePkgList(await Promise.resolve(w.$packageManager.getInstalledPackages(0, 0)));
        if (arr.length) via = '$packageManager.getInstalledPackages';
      } catch (e) { dlog('$packageManager.getInstalledPackages failed: ' + e, 'warn'); }
    }
    // 3) shell pm — NO pipe. Some ksu.exec bridges choke on `|`/`$(...)` (the same
    //    bug that blanked System info), so run plain `pm list packages` and strip
    //    the `package:` prefix in JS (normalizePkgList), like kernelsu-alt's spawn().
    if (!arr.length && hasBridge()) {
      try {
        arr = normalizePkgList(await execCommand('pm list packages'));
        if (arr.length) via = 'pm list packages';
      } catch (e) { dlog('pm list packages failed: ' + e, 'warn'); }
    }
    dlog('Installed packages: ' + arr.length + (via ? ' via ' + via : ' (none)'), arr.length ? 'success' : 'warn');
    installedCache = new Set(arr);
    return installedCache;
  }

  async function isInstalled(cleanName) { return (await getInstalledPackages()).has(cleanName); }

  /* Set of SYSTEM package names — fallback via `pm -s` when app flags aren't
     available from getPackagesInfo / getApplicationInfo. Cached. */
  let systemCache = null;
  async function getSystemPackages() {
    if (systemCache) return systemCache;
    let arr = [];
    if (hasBridge()) {
      // plain command (no pipe) — normalizePkgList strips the `package:` prefix
      try { arr = normalizePkgList(await execCommand('pm list packages -s')); } catch (_) {}
    }
    systemCache = new Set(arr);
    return systemCache;
  }

  /* Best-effort single app label (async-tolerant; KSU then $packageManager). */
  async function getAppLabel(pkg) {
    try {
      if (typeof ksu !== 'undefined' && typeof ksu.getPackageInfo === 'function') {
        const i = await Promise.resolve(ksu.getPackageInfo(pkg));
        if (i && (i.appLabel || i.label)) return i.appLabel || i.label;
      }
      if (typeof w.$packageManager !== 'undefined' && typeof w.$packageManager.getApplicationInfo === 'function') {
        const i = await Promise.resolve(w.$packageManager.getApplicationInfo(pkg, 0, 0));
        if (i) { if (typeof i.getLabel === 'function') return i.getLabel(); if (i.label || i.appLabel) return i.label || i.appLabel; }
      }
    } catch (_) { /* fall through */ }
    return null;
  }

  /* FAST installed-app list for the picker: [{pkg, label, system}] sorted A→Z.
     Only package names are awaited here (cheap), with list.json / package-name
     labels, so the picker shows immediately. Real labels + system flags are
     filled afterwards via enrichApps() (background). */
  async function listInstalledApps() {
    const set = await getInstalledPackages();
    return [...set]
      .map(pkg => ({ pkg, label: names[clean(pkg)] || pkg, system: false }))
      .sort((a, b) => a.label.toLowerCase().localeCompare(b.label.toLowerCase()));
  }

  /* Background enrichment for the picker: real app label + isSystem flag.
     Tries, in order: ksu.getPackagesInfo (batch), $packageManager.getApplicationInfo
     (per-app, reads ApplicationInfo.flags), pm -s for the system set. Returns
     { labels:{pkg->label}, system:Set }. Runs AFTER the list is on screen. */
  async function enrichApps(pkgs) {
    const labels = {};
    const system = new Set();
    let sawSystemFlag = false;

    // (a) KSU batch. Per kernelsu-alt the contract is
    //     ksu.getPackagesInfo(JSON.stringify(pkgs)) → JSON STRING of
    //     [{packageName, appLabel, isSystem, versionName, versionCode, uid}].
    try {
      if (typeof ksu !== 'undefined' && typeof ksu.getPackagesInfo === 'function') {
        // The call is synchronous and reads every app: hundreds at once would freeze the page.
        for (let at = 0; at < pkgs.length; at += 24) {
        if (at) await new Promise(r => setTimeout(r, 0));
        const group = pkgs.slice(at, at + 24);
        let raw = await Promise.resolve(ksu.getPackagesInfo(JSON.stringify(group)));
        if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (_) { raw = []; } }
        if (Array.isArray(raw)) raw.forEach((info, i) => {
          if (!info) return;
          const pkg = info.packageName || info.package || group[i];
          const label = info.appLabel || info.label;
          if (pkg && label) labels[pkg] = label;
          let sys = null;
          if (typeof info.isSystem === 'boolean') sys = info.isSystem;
          else if (info.applicationInfo && info.applicationInfo.flags != null) sys = flagsAreSystem(info.applicationInfo.flags);
          else if (info.flags != null) sys = flagsAreSystem(info.flags);
          if (sys !== null) { sawSystemFlag = true; if (sys && pkg) system.add(pkg); }
        });
        }
        dlog('enrich: ksu.getPackagesInfo → ' + Object.keys(labels).length + ' labels', 'info');
      }
    } catch (e) { dlog('enrich ksu.getPackagesInfo failed: ' + e, 'warn'); }

    // (b) WebUI-X per-app fallback for any still-missing labels (bounded)
    if (Object.keys(labels).length === 0 && typeof w.$packageManager !== 'undefined' && typeof w.$packageManager.getApplicationInfo === 'function') {
      let n = 0;
      for (const pkg of pkgs) {
        try {
          const i = await Promise.resolve(w.$packageManager.getApplicationInfo(pkg, 0, 0));
          if (i) {
            const label = (typeof i.getLabel === 'function') ? i.getLabel() : (i.label || i.appLabel);
            if (label) labels[pkg] = label;
            if (i.flags != null) { sawSystemFlag = true; if (flagsAreSystem(i.flags)) system.add(pkg); }
            n++;
          }
          if ((n % 16) === 0) await new Promise(requestAnimationFrame);
        } catch (_) { /* skip this app */ }
      }
      dlog('enrich: $packageManager.getApplicationInfo → ' + n + ' apps', 'info');
    }

    // (c) system-set fallback
    if (!sawSystemFlag) {
      try { (await getSystemPackages()).forEach(p => system.add(p)); } catch (_) {}
    }
    return { labels, system };
  }

  /* ─── Icon URLs (NOT base64) ───
     KsuWebUI's CSP blocks `data:` <img> but ALLOWS remote https <img>, so we let
     the WebView download the icon itself (off the bridge = no UI jank). We only
     use a bridge curl to SCRAPE the Play/F-Droid page for the icon URL (small
     stdout) — then hand the raw URL to an <img src>. The big base64 transfer +
     34KB localStorage write that lagged the UI are gone. */

  /* Scrape the Play page → direct play-lh icon URL (=s128). null on miss. */
  async function fetchPlayIconUrl(pkg) {
    if (!hasBridge()) return null;
    const p = shq(pkg);
    try {
      const found = await execCommand(
        `curl -sL --compressed --max-time 10 'https://play.google.com/store/apps/details?id=${p}&hl=en' 2>/dev/null | grep -o 'https://play-lh.googleusercontent.com/[^"\\\\=]*' | head -1`
      );
      const url = (found || '').trim().split('\n')[0];
      if (!url || !url.startsWith('https://play-lh')) return null;
      return `${url}=s128`;
    } catch (_) { return null; }
  }

  /* F-Droid icon URL fallback (open repo, no Play presence needed). */
  async function fetchFdroidIconUrl(pkg) {
    if (!hasBridge()) return null;
    const p = shq(pkg);
    try {
      const found = await execCommand(
        `curl -sL --compressed --max-time 10 'https://f-droid.org/en/packages/${p}/' 2>/dev/null | grep -o 'https://f-droid.org/repo/[^"]*\\.\\(png\\|webp\\)' | head -1`
      );
      const url = (found || '').trim().split('\n')[0];
      if (!url || !url.startsWith('https://f-droid.org/repo/')) return null;
      return url;
    } catch (_) { return null; }
  }

  /* Unified best-effort icon URL: Play first, then F-Droid. */
  async function fetchAppIconUrl(pkg) {
    return (await fetchPlayIconUrl(pkg)) || (await fetchFdroidIconUrl(pkg)) || null;
  }

  /* ─── Batch icon fetch to local files (device only) ───
     The lag comes from ONE `ksu.exec` (ksud fork) per icon. Instead fire a SINGLE
     detached background shell that downloads ALL missing icons to
     webroot/icons/<pkg>.png, then exits — JS just renders local <img src> (off
     the bridge). Returns fast (the worker is nohup-detached); the UI never waits.
     Files inherit the icons dir's system_file context (+ explicit chmod/chcon),
     so the WebView can read them and they survive offline. */
  const ICON_DIR_ABS = '/data/adb/modules/COPG/webroot/icons';
  // Each batch gets its own script (icons_fetch_<time>_<rand>.sh, deleted when it ends),
  // so a new batch never rewrites the file a still-running worker is reading.
  const ICON_SCRIPT_DIR = '/data/adb/modules/COPG';
  // utf8-safe base64 of an ASCII script (avoids all shell-quoting of the body)
  function b64(s) { try { return btoa(unescape(encodeURIComponent(s))); } catch (_) { return btoa(s); } }

  /* Shell for one icon batch (pure; tested). Downloads go to <pkg>.png.part, are kept
     only when non-empty and the first bytes are a PNG / JPEG / WebP / GIF header, and
     then renamed over the final file, so the WebView never sees a half-written or an
     HTML error page as an icon. */
  function iconBatchScript(list) {
    return [
      '#!/system/bin/sh',
      'ICONS="' + ICON_DIR_ABS + '"',
      'UA="Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile"',
      'mkdir -p "$ICONS"',
      'chcon u:object_r:system_file:s0 "$ICONS" 2>/dev/null',
      // keep a downloaded file only if it really is an image
      'is_image() {',
      '  [ -s "$1" ] || return 1',
      '  h=$(od -An -tx1 -N12 "$1" 2>/dev/null | tr -d " \\n")',
      '  case "$h" in 89504e47*|ffd8ff*|47494638*|52494646????????57454250*) return 0 ;; esac',
      '  return 1',
      '}',
      // download $1 to the temp file; true when it is a usable image
      'grab() { rm -f "$t"; curl -sL --compressed --max-time 12 -A "$UA" "$1" -o "$t" 2>/dev/null; is_image "$t"; }',
      // up to 4 downloads at a time (was strictly one after another)
      'fetch_one() {',
      '  p="$1"; f="$ICONS/$p.png"; t="$f.part.$$"',
      '  [ -s "$f" ] && return 0',
      '  ok=0',
      // 1) Google Play — square play-lh icon (best quality when present)
      '  u=$(curl -sL --compressed --max-time 10 "https://play.google.com/store/apps/details?id=$p&hl=en" 2>/dev/null | grep -o "https://play-lh.googleusercontent.com/[^\\"=]*" | head -1)',
      '  [ -n "$u" ] && grab "${u}=s128" && ok=1',
      // 2) APKPure — package-keyed (-/<pkg> resolves the slug); the page's first
      //    app-icon-img is the real square icon. Needs a browser UA (else 403).
      '  if [ "$ok" != 1 ]; then',
      '    a=$(curl -sL --compressed --max-time 12 -A "$UA" "https://apkpure.net/-/$p" 2>/dev/null | grep -o "app-icon-img\\"[^>]*src=\\"https://image.winudf.com/[^\\"]*\\"" | head -1 | sed "s/.*src=\\"//; s/\\"$//; s/&amp;/\\&/g")',
      '    [ -n "$a" ] && grab "$a" && ok=1',
      '  fi',
      // 3) F-Droid — open-source apps not on Play
      '  if [ "$ok" != 1 ]; then',
      '    v=$(curl -sL --compressed --max-time 10 "https://f-droid.org/en/packages/$p/" 2>/dev/null | grep -o "https://f-droid.org/repo/[^\\"]*\\.\\(png\\|webp\\)" | head -1)',
      '    [ -n "$v" ] && grab "$v" && ok=1',
      '  fi',
      '  if [ "$ok" = 1 ]; then chmod 644 "$t"; chcon u:object_r:system_file:s0 "$t" 2>/dev/null; mv -f "$t" "$f"; fi',
      '  rm -f "$t"',
      '}',
      'n=0',
      'for p in ' + list.join(' ') + '; do',
      '  fetch_one "$p" &',
      '  n=$((n+1)); [ $((n % 4)) -eq 0 ] && wait',
      'done',
      'wait',
      'touch "$ICONS/.done"',
      'rm -f "$0"',
      '',
    ].join('\n');
  }

  async function batchFetchIcons(pkgs) {
    if (!hasBridge() || !pkgs || !pkgs.length) return false;
    // package names are [A-Za-z0-9._]; filter keeps the shell for-loop injection-safe
    const list = [...new Set(pkgs)].filter(p => /^[A-Za-z0-9._]+$/.test(p));
    if (!list.length) return false;
    const script = `${ICON_SCRIPT_DIR}/icons_fetch_${Date.now()}_${Math.floor(Math.random() * 1e6)}.sh`;
    try {
      // write + launch detached in one call: the worker runs in the background, this returns at once
      await execCommand(`printf %s '${b64(iconBatchScript(list))}' | base64 -d > '${script}' && sh -c 'nohup sh ${script} >/dev/null 2>&1 &'`);
      return true;
    } catch (_) { return false; }
  }

  /* Wipe every cached icon file so they re-download fresh (e.g. a game changed
     its icon). The UI then re-renders + re-batches the missing ones. Device only. */
  async function clearIconCache() {
    if (!hasBridge()) return false;
    try { await execCommand(`rm -f ${ICON_DIR_ABS}/*.png ${ICON_DIR_ABS}/.done`); return true; }
    catch (_) { return false; }
  }

  /* ─── Per-app actions (root shell, device only) ───
     Each takes a validated package name and runs plain single-purpose commands.
     Destructive ones (clear data, uninstall) are confirmed by the caller first. */
  const appPkg = pkg => { const p = clean(String(pkg || '')); if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(p)) throw Error('Invalid package'); return p; };
  async function forceStopApp(pkg) {
    const p = appPkg(pkg);
    await execCommand(`am force-stop '${p}'`);
    dlog('force-stopped ' + p, 'info'); return true;
  }
  /* Stop, then start the launcher activity so the next process goes through
     Zygisk specialization with the current profile. */
  async function relaunchApp(pkg) {
    const p = appPkg(pkg);
    await execCommand(`am force-stop '${p}'`);
    const out = await execCommand(`cmd package resolve-activity --brief '${p}'`).catch(() => '');
    const comp = String(out).trim().split(/\r?\n/).map(x => x.trim()).filter(Boolean).pop() || '';
    if (/^[A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+$/.test(comp) && comp.startsWith(p + '/')) await execCommand(`am start -n '${comp}'`);
    else await execCommand(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p '${p}'`);
    dlog('relaunched ' + p, 'info'); return true;
  }
  async function clearAppData(pkg) {
    const p = appPkg(pkg);
    const out = await execCommand(`pm clear '${p}'`);
    if (!/success/i.test(out)) throw Error(String(out).trim() || 'pm clear failed');
    dlog('cleared data for ' + p, 'info'); return true;
  }
  async function uninstallApp(pkg) {
    const p = appPkg(pkg);
    const out = await execCommand(`pm uninstall '${p}'`);
    if (!/success/i.test(out)) throw Error(String(out).trim() || 'pm uninstall failed');
    if (installedCache) installedCache.delete(p);
    dlog('uninstalled ' + p, 'info'); return true;
  }
  async function openAppInfo(pkg) {
    const p = appPkg(pkg);
    await execCommand(`am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d 'package:${p}'`);
    return true;
  }

  /* ─── Public API ─── */
  /* Immersive fullscreen toggle — KernelSU / ReZygisk WebUI bridge (`ksu.fullScreen`).
     true = fullscreen (status bar hidden), false = status bar shown. No-op when the
     bridge is absent (browser preview) or the host doesn't expose `fullScreen`. The
     page already pads `env(safe-area-inset-top)` (base.css) so content stays clear of
     the notch/clock while immersive. */
  function setFullscreen(on) {
    try {
      if (typeof ksu !== 'undefined' && typeof ksu.fullScreen === 'function') ksu.fullScreen(!!on);
    } catch (e) { dlog('fullScreen bridge failed: ' + e, 'warn'); }
  }

  w.COPG = {
    MODULE_DIR, CONFIG_PATH, LIST_PATH, BACKUP_DIR, AUTO_BACKUP_DIR,
    execCommand, hasBridge,
    loadAll,
    // selectors
    listDevices, listPackages, counts, nameFor, locate, deviceNameExists,
    setPackageCatalog,loadPackageCatalog,mergeCatalogConfig,activateCatalog,catalogPackages,catalogEditorDefaults,deviceCpuOf,deviceGpuOf,deviceHardwareSwitch,
    hardwareOf, chipName, cpuShort, gpuShort, chipKeys, chipFields, followChip, fingerprintAndroid, androidMismatch, addGames, gameOptions, scaleProblems, scaledSize,
    parseProps,normalizeProps,validExactAndroidId,
    // mutations
    upsertDevice, deleteDevice, upsertPackage, deletePackage, exportDevice, parseSharedDevice, importDevice,
    getEnvironment, setEnvironment, removeEnvironment, validBootId, validGsfId, validGaid, validCell, validDrmId, validDrmSys,
    // persistence
    save, exportText, commit, undo, snapshot, parseSettingsText, autoBackup, autoBackupScript, iconBatchScript,
    // backup / restore
    backupConfig, listBackups, restoreBackup, restoreFromText, inspectBackup, syncFromGitHub, saveLog,
    contentDiff, checkRemoteContent, applyRemoteContent, fetchRemoteText, fetchAnnouncements,
    // system / device-environment info
    getSystemInfo, setFullscreen,
    // installed apps + icons (KSU API with pm fallback)
    cpuNameOfSoc, getInstalledPackages, getSystemPackages, isInstalled, getAppLabel, listInstalledApps, enrichApps,
    fetchPlayIconUrl, fetchFdroidIconUrl, fetchAppIconUrl, batchFetchIcons, clearIconCache,
    // per-app actions
    forceStopApp, relaunchApp, clearAppData, uninstallApp, openAppInfo,
    // helpers exposed for modals/UI
    clean, tagsOf, hasTag, deviceKeyFromName, pkgKeyOf,
    sdkFromAndroid, androidFromSdk, deriveAndroidId,
    cpuModelOf, setCpuModel, getCpuModels, cpuModelName, importCpuModel, gpuModelOf, getGpuModels, gpuModelName, tweaksOf, tweakTags, copySettings,
    // flags / raw access
    get config()    { return config; },
    get keyOrder()  { return keyOrder; },
    get names()     { return names; },
    get previewUnsaved() { return previewUnsaved; },
    get revision()  { return dataRevision; },
    get unreadable() { return unreadable.map(u => ({ ...u })); },
    get busy() { return syncInFlight || saveInFlight; },
    set previewUnsaved(v) { previewUnsaved = v; },
    get installedSet()   { return installedCache || new Set(); },
  };

})(window);
