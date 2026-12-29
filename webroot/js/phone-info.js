/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   phone-info.js — Hardware rows of Home > System: the real model, chip, GPU, memory and screen
   One root command reads it all; what the phone does not report shows "—".
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const PROPS = ['ro.product.marketname', 'ro.vendor.oplus.market.name', 'ro.config.marketing_name', 'ro.product.brand', 'ro.product.manufacturer',
    'ro.product.model', 'ro.soc.model', 'ro.soc.manufacturer', 'ro.board.platform', 'ro.build.version.release', 'ro.build.version.sdk'];
  const CPU = '/sys/devices/system/cpu';
  const COMMAND = PROPS.map(p => `getprop ${p}`).join('; ') +
    `; echo @@FREQ; cat ${CPU}/cpu[0-9]*/cpufreq/cpuinfo_max_freq 2>/dev/null` +
    `; echo @@CORES; ls -d ${CPU}/cpu[0-9]* 2>/dev/null | wc -l` +
    `; echo @@GPU; dumpsys SurfaceFlinger 2>/dev/null | grep -m1 GLES:; cat /sys/class/kgsl/kgsl-3d0/gpu_model 2>/dev/null; echo` +
    `; echo @@MEM; grep MemTotal /proc/meminfo; echo @@SIZE; wm size` +
    `; echo @@HZ; dumpsys display 2>/dev/null | grep -o "fps=[0-9.]*" | cut -c5- | sort -u; true`;
  const MAKERS = { qti: 'Qualcomm', qualcomm: 'Qualcomm', mediatek: 'MediaTek', samsung: 'Samsung', google: 'Google' };
  const SIZES = [1, 2, 3, 4, 6, 8, 10, 12, 16, 18, 24, 32];   // memory sizes phones are sold with

  function parse(text) {
    const parts = { P: [] }; let key = 'P';
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (line.startsWith('@@')) parts[key = line.slice(2)] = []; else parts[key].push(line);
    }
    const lines = k => (parts[k] || []).filter(Boolean);
    const [m1, m2, m3, brand, , model, soc, maker, platform, android, sdk] = parts.P.concat(Array(11).fill(''));
    const brandName = brand ? brand[0].toUpperCase() + brand.slice(1) : '';
    const known = soc && w.COPG && COPG.cpuNameOfSoc ? COPG.cpuNameOfSoc(soc) : '';
    const makerName = MAKERS[maker.toLowerCase()] || maker;
    const khz = Math.max(0, ...lines('FREQ').map(Number).filter(Number.isFinite));
    // "GLES: Qualcomm, Adreno (TM) 610, OpenGL ES 3.2 V@…"
    const gles = lines('GPU').map(l => l.match(/^GLES:\s*[^,]*,\s*([^,]+),\s*(OpenGL ES [\d.]+)?/)).find(Boolean);
    const kgsl = lines('GPU').map(l => l.match(/^Adreno(\d+)/)).find(Boolean);
    const kb = Number((lines('MEM')[0] || '').replace(/\D/g, '')), gb = kb / 1048576;
    const size = lines('SIZE').map(l => l.match(/Physical size:\s*(\d+)x(\d+)/)).find(Boolean);
    return {
      name: m1 || m2 || m3 || [brandName, model].filter(Boolean).join(' '),
      model,
      cpu: known || (soc ? (makerName && !soc.toLowerCase().startsWith(makerName.toLowerCase()) ? makerName + ' ' : '') + soc : platform),
      cores: Number(lines('CORES')[0]) || 0,
      ghz: khz ? (khz / 1e6).toFixed(2) : '',
      gpu: gles ? gles[1].replace(/\s*\(TM\)/i, '').trim() : kgsl ? 'Adreno ' + kgsl[1] : '',
      gles: (gles && gles[2]) || '',
      ram: kb ? SIZES.find(n => n >= gb) || Math.ceil(gb) : 0,
      usable: kb ? gb.toFixed(1) : '',
      screen: size ? `${size[1]} × ${size[2]}` : '',
      hz: Math.round(Math.max(0, ...lines('HZ').map(Number).filter(Number.isFinite))) || 0,
      android,
      sdk: Number(sdk) || 0,
    };
  }

  let info = null;
  function render() {
    const set = (id, text) => { const el = document.getElementById(id); if (el) { el.textContent = text; el.title = text; } };
    const i = info || {}, t = (k, n) => I18N.t(k).replace('{n}', n);
    const join = (...x) => x.filter(Boolean).join(' · ') || '—';
    set('hwPhone', join(i.name, i.name && !i.name.includes(i.model) && i.model));
    set('hwCpu', join(i.cpu, i.cores && t('hw_cores', i.cores), i.ghz && i.ghz + ' GHz'));
    set('hwGpu', join(i.gpu, i.gles));
    set('hwRam', join(i.ram && i.ram + ' GB', i.usable && t('hw_usable', i.usable)));
    set('hwScreen', join(i.screen, i.hz && i.hz + ' Hz'));
  }
  async function start() {
    render();
    if (!w.COPG || !COPG.hasBridge()) return;
    try { info = parse(await COPG.execCommand(COMMAND)); render(); } catch (_) { /* the rows keep "—" */ }
  }
  w.PhoneInfo = { parse, render, start, get data() { return info || {}; } };
})(window);
