/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   spoof-report.js — "Spoof report" for one app (⋮ menu on a package card)
   Opens the app for a few seconds, then reads, as root and without changing
   anything: what COPG Next logged inside that process (properties with their
   read-back, CPU mount, GPU hooks, Java runtime), what the process itself
   sees in /proc/cpuinfo, and other modules that can get in the way (an
   LSPosed/Vector module scoping the same app, COPG disabled, no Zygisk).
   Per-feature rows: every Java group the entry asks for (SIM, location, region,
   identifier, google, signals, widevine, tweak.<name>) is checked against the
   runtime's "<group> installed" / "<group> install: <Error>" lines and its final
   "status mask=… groups=…" summary. GPU: which hook points were hooked and
   whether the game actually read the spoofed identity ("gpu: identity read via").
   parse(), evaluate() and compare() are pure so tests can feed them captured output.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const PKG_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
  const WAIT_AFTER_START = 6;   // seconds: Java runtime and GPU hooks log after startup

  /* Shell run as root through the KernelSU bridge. Sections start with "@@". */
  function script(pkg) {
    if (!PKG_RE.test(pkg)) throw Error('Invalid package');
    return [
      `P='${pkg}'`,
      'am force-stop "$P"',
      // Follow COPG's tags from before the launch: games that log heavily at startup push
      // COPG's first lines out of the log buffer before a later "logcat -d" could read them.
      'D=/data/adb/copg-next; mkdir -p "$D"; chmod 700 "$D"; L="$D/report.log"',
      'logcat -v brief -s COPGModule:V COPGEngine:V COPGEnvironment:V > "$L" 2>/dev/null & LP=$!',
      // Bound it even if this shell dies (manager killed while a heavy game starts). The pid
      // is checked first, so a recycled pid is never hit; the normal path kills it below.
      // Its own session and no inherited descriptors, or the root bridge waits the 90 s for it.
      `setsid sh -c 'sleep 90; [ "$(cat /proc/$1/comm 2>/dev/null)" = logcat ] && kill $1' _ "$LP" </dev/null >/dev/null 2>&1 &`,
      'c=$(cmd package resolve-activity --brief "$P" 2>/dev/null | tail -n 1)',
      'case "$c" in "$P"/*) am start -n "$c" >/dev/null 2>&1 ;; *) am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$P" >/dev/null 2>&1 ;; esac',
      'PID=""; i=0',
      'while [ $i -lt 30 ]; do PID=$(pidof "$P" 2>/dev/null | cut -d" " -f1); [ -n "$PID" ] && break; sleep 0.5; i=$((i+1)); done',
      `[ -n "$PID" ] && sleep ${WAIT_AFTER_START}`,
      'kill $LP 2>/dev/null; wait $LP 2>/dev/null',
      'echo "@@PID ${PID:-none}"',
      'if [ -n "$PID" ]; then',
      '  echo "@@LOG"',
      '  if grep -qE "\\( *$PID\\):" "$L" 2>/dev/null; then grep -E "\\( *$PID\\):" "$L" | tail -n 400',
      '  else logcat -d -v brief --pid="$PID" -s COPGModule:V COPGEngine:V COPGEnvironment:V 2>/dev/null | tail -n 400; fi',
      '  echo "@@SEEN_CPU"',
      '  echo "mounts $(awk \'$5=="/proc/cpuinfo"\' /proc/$PID/mountinfo 2>/dev/null | wc -l)"',
      '  grep -m 1 -i "^Hardware" /proc/$PID/root/proc/cpuinfo 2>/dev/null',
      '  grep -i "^CPU part" /proc/$PID/root/proc/cpuinfo 2>/dev/null | sort | uniq -c',
      '  echo "@@REAL_CPU"',
      '  grep -m 1 -i "^Hardware" /proc/cpuinfo',
      '  grep -i "^CPU part" /proc/cpuinfo | sort | uniq -c',
      '  echo "soc $(getprop ro.soc.manufacturer) $(getprop ro.soc.model)"',
      'fi',
      ': > "$L"',
      'echo "@@MODULES"',
      'for d in /data/adb/modules/*/; do n=${d%/}; n=${n##*/}; s=on; [ -f "$d/disable" ] && s=off; [ -f "$d/remove" ] && s=remove; echo "$n $s"; done',
      'echo "@@LSPD"',
      'if [ -x /data/adb/lspd/cli ]; then',
      '  /data/adb/lspd/cli modules ls 2>/dev/null | awk \'NR>2 && $3=="enabled" {print $1}\' | while read m; do',
      '    /data/adb/lspd/cli scope ls "$m" 2>/dev/null | awk -v p="$P" \'$1==p {f=1} END {exit !f}\' && echo "$m"',
      '  done',
      'fi',
      'echo "@@END"',
    ].join('\n');
  }

  /* Raw output → sections. Log lines keep only "tag: message". */
  function parse(text) {
    const out = { pid: null, log: [], seen: { mounts: 0, hardware: '', parts: [] }, real: { hardware: '', parts: [] }, modules: [], lspd: [], complete: false };
    let section = '';
    const cpuLine = (dst, line) => {
      const hw = /^Hardware\s*:\s*(.*)$/i.exec(line);
      if (hw) { dst.hardware = hw[1].trim(); return; }
      const part = /^(\d+)\s+CPU part\s*:\s*(0x[0-9a-f]+)/i.exec(line);
      if (part) dst.parts.push({ n: +part[1], part: part[2].toLowerCase() });
    };
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const head = /^@@(\w+)(?:\s+(.*))?$/.exec(line);
      if (head) {
        section = head[1];
        if (section === 'PID') out.pid = /^\d+$/.test(head[2] || '') ? +head[2] : null;
        if (section === 'END') out.complete = true;
        continue;
      }
      if (section === 'LOG') {
        const m = /^([VDIWEF])\/(COPG\w+)\(\s*\d+\):\s?(.*)$/.exec(line);
        if (m) out.log.push({ level: m[1], tag: m[2], msg: m[3] });
      } else if (section === 'SEEN_CPU') {
        const m = /^mounts\s+(\d+)$/.exec(line);
        if (m) out.seen.mounts = +m[1]; else cpuLine(out.seen, line);
      } else if (section === 'REAL_CPU') {
        // Root's shell is not spoofed: the real chip, for phones whose cpuinfo has no Hardware line.
        const soc = /^soc\s+(.*)$/.exec(line);
        if (soc) { if (!out.real.hardware && soc[1].trim()) out.real.hardware = soc[1].trim(); }
        else cpuLine(out.real, line);
      }
      else if (section === 'MODULES') {
        const m = /^(\S+)\s+(on|off|remove)$/.exec(line);
        if (m) out.modules.push({ id: m[1], state: m[2] });
      } else if (section === 'LSPD' && /^[A-Za-z0-9_.]+$/.test(line)) out.lspd.push(line);
    }
    return out;
  }

  const KEY_PROPS = ['ro.product.model', 'ro.product.brand', 'ro.product.manufacturer', 'ro.soc.model', 'ro.soc.manufacturer', 'ro.board.platform'];
  const partsText = parts => parts.map(p => `${p.n}× ${p.part}`).join(', ');
  const sameParts = (a, b) => partsText(a) === partsText(b);

  /* parsed + what the app is configured for → rows and conflicts.
     expect: { pkg, device: bool, cpu: key|'', gpu: key|'', java: bool }
     Row: { key, status: ok|warn|fail|off, detail: [{ k: i18n key, v: { … } }] } */
  function evaluate(p, expect) {
    const rows = [], conflicts = [];
    const msgs = p.log.map(l => l.msg);
    const find = re => msgs.map(m => re.exec(m)).filter(Boolean);
    const copg = p.modules.find(m => m.id === 'COPG');
    if (copg && copg.state !== 'on') conflicts.push({ k: 'rep_c_disabled', v: {} });
    for (const m of p.lspd) conflicts.push({ k: 'rep_c_lspd', v: { module: m } });
    const artTaken = msgs.some(m => /ART already hooked by another framework/.test(m));
    if (artTaken && !p.lspd.length) conflicts.push({ k: 'rep_c_art', v: {} });

    if (p.pid === null) { rows.push({ key: 'loaded', status: 'fail', detail: [{ k: 'rep_not_started', v: {} }] }); return { rows, conflicts }; }
    const processing = msgs.some(m => m === `[PKG] Processing: ${expect.pkg}`);
    const notInConfig = msgs.some(m => m === `[PKG] ${expect.pkg}: Not in config, closing module`);
    if (!p.log.length || !processing) {
      rows.push({ key: 'loaded', status: 'fail', detail: [{ k: 'rep_not_loaded', v: {} }] });
      if (!p.log.length) conflicts.push({ k: 'rep_c_zygisk', v: {} });
      return { rows, conflicts };
    }
    if (notInConfig) { rows.push({ key: 'loaded', status: 'warn', detail: [{ k: 'rep_not_in_config', v: {} }] }); return { rows, conflicts }; }
    rows.push({ key: 'loaded', status: 'ok', detail: [{ k: 'rep_loaded', v: { pid: p.pid } }] });

    if (expect.device) {
      const props = find(/^\[PROP\] (\S+) -> '([^']*)' \(read-back '([^']*)'\)$/).map(m => ({ name: m[1], value: m[2], back: m[3] }));
      const skipped = find(/^\[PROP\] (\S+): (not found, skip|COW remap failed|value len .* skip)$/).map(m => m[1]);
      const wrong = props.filter(x => x.value !== x.back);
      // "[SPOOF] Device spoofed: <model> (<brand>)" always; per-property read-back lines only in verbose builds.
      const spoofed = find(/^\[SPOOF\] Device spoofed: (.*) \((.*)\)$/);
      const detail = [];
      if (spoofed.length) detail.push({ k: 'rep_device_spoofed', v: { model: spoofed[0][1], brand: spoofed[0][2] } });
      if (props.length) detail.push({ k: 'rep_props_count', v: { n: props.length - wrong.length, total: props.length } });
      props.filter(x => KEY_PROPS.includes(x.name)).forEach(x => detail.push({ k: 'rep_prop', v: { name: x.name, value: x.back } }));
      wrong.forEach(x => detail.push({ k: 'rep_prop_wrong', v: { name: x.name, value: x.value, back: x.back } }));
      if (skipped.length) detail.push({ k: 'rep_props_skipped', v: { names: skipped.join(', ') } });
      if (!detail.length) detail.push({ k: 'rep_device_none', v: {} });
      rows.push({ key: 'device', status: (!spoofed.length && !props.length) || wrong.length ? 'fail' : 'ok', detail });
    }

    if (expect.cpu) {
      const res = find(/^\[CPU\] private namespace result=(-?\d+)/);
      const noCompanion = msgs.some(m => /^\[CPU\] companion connection unavailable/.test(m));
      const changed = p.seen.mounts > 0 && (p.seen.hardware !== p.real.hardware || !sameParts(p.seen.parts, p.real.parts));
      const detail = [];
      if (p.seen.hardware || p.seen.parts.length) detail.push({ k: 'rep_cpu_seen', v: { hw: p.seen.hardware || '—', parts: partsText(p.seen.parts) || '—' } });
      if (p.real.hardware || p.real.parts.length) detail.push({ k: 'rep_cpu_real', v: { hw: p.real.hardware || '—', parts: partsText(p.real.parts) || '—' } });
      let status = changed ? 'ok' : 'fail';
      if (!changed) {
        if (noCompanion) detail.unshift({ k: 'rep_cpu_no_companion', v: {} });
        else if (res.length && +res[res.length - 1][1] !== 0) detail.unshift({ k: 'rep_cpu_error', v: { code: res[res.length - 1][1] } });
        else detail.unshift({ k: 'rep_cpu_not_mounted', v: {} });
      }
      rows.push({ key: 'cpu', status, detail });
    }

    if (expect.gpu) {
      const hooked = find(/^\[GPU\] (.+) hooked=(\d+)$/);
      const missing = msgs.some(m => /^\[GPU\] model .* not in GPU\/manifest\.json$/.test(m) || /^\[GPU\] (hook engine files unavailable|invalid gpu= value ignored)$/.test(m));
      const n = hooked.length ? +hooked[hooked.length - 1][2] : 0;
      const failed = find(/^gpu: (\S+) not hooked: (-?\d+)$/).length;
      const status = n > 0 ? (failed ? 'warn' : 'ok') : 'fail';
      const detail = [n > 0 ? { k: 'rep_gpu_hooked', v: { model: hooked[hooked.length - 1][1], n } } : { k: missing ? 'rep_gpu_missing' : 'rep_gpu_none', v: {} }];
      if (failed) detail.push({ k: 'rep_gpu_partial', v: { n: failed } });
      rows.push({ key: 'gpu', status, detail });
    }

    if (expect.gpu) {
      // Hook points ("gpu: hook points: a=hooked, b=absent, …") and first reads of the fake identity.
      const gpuRow = rows[rows.length - 1];
      const points = gpuPoints(msgs);
      const read = [...new Set(find(/^gpu: identity read via (.+)$/).map(m => m[1].trim()))];
      if (points) {
        const hooked = points.filter(x => x.state === 'hooked').map(x => x.name), bad = points.filter(x => x.state === 'failed').map(x => x.name);
        gpuRow.detail.push({ k: 'rep_gpu_points', v: { n: hooked.length, total: points.length, names: hooked.join(', ') || '—' } });
        if (bad.length) gpuRow.detail.push({ k: 'rep_gpu_points_failed', v: { names: bad.join(', ') } });
        if (gpuRow.status === 'fail' && hooked.length) gpuRow.status = bad.length ? 'warn' : 'ok';
        if (gpuRow.status === 'ok' && bad.length) gpuRow.status = 'warn';
      }
      // The game read the spoofed GPU through a hooked point: the strongest "applied" signal.
      if (read.length) { gpuRow.detail.push({ k: 'rep_gpu_read', v: { via: read.join(', ') } }); if (gpuRow.status === 'fail') gpuRow.status = 'ok'; }
      else if (gpuRow.status !== 'fail') gpuRow.detail.push({ k: 'rep_gpu_not_read', v: {} });
    }

    // Private /sys and /proc/meminfo files (sysfs tag, ram=<GB>). A phone may not have some of them: only those that exist are counted.
    if (expect.files) {
      const files = find(/^\[SYS\] (\d+) of (\d+) system files match the profile$/).map(m => ({ n: +m[1], total: +m[2] })).pop();
      rows.push(files && files.n
        ? { key: 'files', status: files.n === files.total ? 'ok' : 'warn', detail: [{ k: 'rep_files', v: files }] }
        : { key: 'files', status: 'warn', detail: [{ k: 'rep_files_none', v: {} }] });
    }

    const installed = p.log.filter(l => l.tag === 'COPGEnvironment' && / installed$/.test(l.msg)).map(l => l.msg.replace(/ installed$/, ''));
    // Failures are logged as warnings; info lines ("… installed", "status mask=…", "deoptimized …") are not errors.
    const javaErrors = p.log.filter(l => l.tag === 'COPGEnvironment' && /^[WEF]$/.test(l.level)).length;
    const engineDown = find(/^hook engine unavailable: stage (-?\d+)$/);
    if (expect.java || installed.length || javaErrors || artTaken || engineDown.length) {
      const detail = [];
      if (installed.length) detail.push({ k: 'rep_java_installed', v: { names: [...new Set(installed)].join(', ') } });
      if (artTaken) detail.push({ k: 'rep_java_art', v: {} });
      else if (engineDown.length) detail.push({ k: 'rep_java_engine', v: { stage: engineDown[0][1] } });
      if (javaErrors) detail.push({ k: 'rep_java_errors', v: { n: javaErrors } });
      if (!detail.length) detail.push({ k: 'rep_java_none', v: {} });
      const status = artTaken || engineDown.length ? 'fail' : javaErrors ? 'warn' : installed.length ? 'ok' : 'fail';
      rows.push({ key: 'java', status, detail });
    }

    const wanted = Array.isArray(expect.groups) ? expect.groups : [];
    if (wanted.length) rows.push(featureRow(p.log.filter(l => l.tag === 'COPGEnvironment').map(l => l.msg), wanted));
    return { rows, conflicts };
  }

  /* "gpu: hook points: libGLESv2 glGetString=hooked, libEGL eglQueryString=absent, …"
     → [{ name, state }] from the last such line (null when the engine did not log one). */
  function gpuPoints(msgs) {
    let line = null;
    for (const m of msgs) { const x = /^gpu: hook points: (.*)$/.exec(m); if (x) line = x[1]; }
    if (line === null) return null;
    return line.split(/,\s*/).map(part => {
      const i = part.lastIndexOf('=');
      return i > 0 ? { name: part.slice(0, i).trim(), state: part.slice(i + 1).trim() } : null;
    }).filter(x => x && x.name && /^(hooked|absent|failed)$/.test(x.state));
  }

  /* One row with a line per requested Java group: installed (ok), failed with the
     runtime's error, missing from the final status summary, or not reported at all. */
  function featureRow(envMsgs, wanted) {
    const ok = new Set(), errors = new Map();
    let status = null;
    for (const m of envMsgs) {
      let x;
      if ((x = /^(\S+) installed$/.exec(m))) ok.add(x[1]);
      else if ((x = /^status mask=(-?\d+) groups=(.*)$/.exec(m))) status = { mask: +x[1], groups: x[2].split(',').map(g => g.trim()).filter(Boolean) };
      else if ((x = /^(\S+?)(?: (?:install|preflight))?: ([A-Za-z0-9_$.]+): ?(.*)$/.exec(m))) errors.set(x[1], x[2] + (x[3] ? ': ' + x[3] : ''));
    }
    if (status) status.groups.forEach(g => ok.add(g));
    const detail = [];
    let bad = 0, unknown = 0;
    for (const g of wanted) {
      if (ok.has(g)) detail.push({ k: 'rep_feat_ok', v: { name: g } });
      else if (errors.has(g)) { bad++; detail.push({ k: 'rep_feat_fail', v: { name: g, error: errors.get(g) } }); }
      else if (status) { bad++; detail.push({ k: 'rep_feat_missing', v: { name: g } }); }
      else { unknown++; detail.push({ k: 'rep_feat_unknown', v: { name: g } }); }
    }
    if (status) detail.push({ k: 'rep_feat_status', v: { mask: status.mask, groups: status.groups.join(', ') || '—' } });
    return { key: 'features', status: bad ? 'fail' : unknown ? 'warn' : 'ok', detail };
  }

  /* What changed between two saved runs (older → newer): rows whose state moved,
     rows that appeared/disappeared, per-feature lines and conflicts. Pure. */
  function compare(prev, next) {
    if (!prev || !next) return [];
    const out = [];
    const byKey = r => new Map((r.rows || []).map(x => [x.key, x]));
    const a = byKey(prev), b = byKey(next);
    for (const [key, row] of b) {
      const old = a.get(key);
      if (!old) out.push({ k: 'rep_cmp_added', v: { row: key, to: row.status } });
      else if (old.status !== row.status) out.push({ k: 'rep_cmp_changed', v: { row: key, from: old.status, to: row.status } });
    }
    for (const key of a.keys()) if (!b.has(key)) out.push({ k: 'rep_cmp_removed', v: { row: key } });
    // feature groups: compare each group's own line
    const feats = r => { const row = (r.rows || []).find(x => x.key === 'features'); const m = new Map(); for (const d of row ? row.detail : []) if (d.v && d.v.name) m.set(d.v.name, d.k); return m; };
    const fa = feats(prev), fb = feats(next);
    for (const [name, k] of fb) if (fa.has(name) && fa.get(name) !== k) out.push({ k: 'rep_cmp_feature', v: { name, from: STATE_OF[fa.get(name)] || 'warn', to: STATE_OF[k] || 'warn' } });
    const ca = new Set((prev.conflicts || []).map(c => c.k + JSON.stringify(c.v || {}))), cb = new Set((next.conflicts || []).map(c => c.k + JSON.stringify(c.v || {})));
    const gone = [...ca].filter(c => !cb.has(c)).length, added = [...cb].filter(c => !ca.has(c)).length;
    if (added) out.push({ k: 'rep_cmp_conflicts_new', v: { n: added } });
    if (gone) out.push({ k: 'rep_cmp_conflicts_gone', v: { n: gone } });
    return out;
  }
  const STATE_OF = { rep_feat_ok: 'ok', rep_feat_fail: 'fail', rep_feat_missing: 'fail', rep_feat_unknown: 'warn' };

  /* Runtime group names (RuntimeInit.java / AppTweaks.installers()) per editor tweak field. */
  const TWEAK_GROUP = { refresh: 'refresh', dpi: 'dpi', imei: 'imei', imsi: 'imsi', iccid: 'iccid', wifimac: 'wifi_mac', btmac: 'bt_mac', proxy: 'proxy', hidevpn: 'hide_vpn', allowss: 'allow_screenshots', ram: 'ram', nothermal: 'thermal', gamemode: 'game_mode', hdr: 'hdr' };
  /* Java groups the saved entry asks for, in the order the runtime installs them. */
  function groupsOf(pkg) {
    const on = v => v === true || !!(v && typeof v === 'object' && v.on);
    const env = pkg.environment || {}, out = [];
    if (env.sim && env.sim.enabled) out.push('SIM');
    if (env.location && env.location.enabled) out.push('location');
    if (env.region && env.region.enabled) out.push('region');
    if (pkg.type === 'device') {
      if (on(pkg.aid) || pkg.hidedev || pkg.mock) out.push('identifier');
      if (on(pkg.gsf) || on(pkg.gaid) || pkg.mock) out.push('google');
      if (on(pkg.cell) || pkg.playsrc) out.push('signals');
      if (on(pkg.drm)) out.push('widevine');
      const tw = pkg.tweaks || {};
      for (const [field, group] of Object.entries(TWEAK_GROUP)) if (tw[field] === true || (typeof tw[field] === 'string' && tw[field] !== '')) out.push('tweak.' + group);
    }
    return out;
  }
  /* What the saved entry asks for: Java runtime = any Java group (environment, IDs, tweaks…). */
  function expectationOf(pkg) {
    const groups = groupsOf(pkg);
    return { pkg: pkg.clean, device: pkg.type === 'device' && !!pkg.deviceKey, cpu: pkg.with_cpu ? (pkg.cpuModel || 'default') : '', gpu: pkg.gpuModel || '', java: groups.length > 0, groups, files: pkg.type === 'device' && !!((pkg.tweaks || {}).ram || ((pkg.tweaks || {}).sysfs && (pkg.with_cpu || pkg.gpuModel))) };
  }

  /* ─── Sheet ─── */
  const t = (k, v) => { let s = w.I18N ? I18N.t(k) : k; for (const [a, b] of Object.entries(v || {})) s = s.split('{' + a + '}').join(String(b)); return s; };
  const ICON = {
    ok: '<polyline points="20 6 9 17 4 12"/>',
    warn: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    fail: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  };
  const svg = (name, size = 16, sw = 2.4) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
  let current = null, lastText = '', running = false;

  // Saved reports: the last few runs per app survive closing the sheet, the game and the WebUI.
  // Stored as translation keys + values (not text), so they re-render in the current language.
  const HIST_KEY = 'copg-rep-history', HIST_PER_APP = 5, HIST_APPS = 40;
  function loadHistory() {
    try { const h = JSON.parse(localStorage.getItem(HIST_KEY) || '{}'); return h && typeof h === 'object' && !Array.isArray(h) ? h : {}; }
    catch (_) { return {}; }
  }
  const valid = e => e && typeof e.at === 'number' && e.result && Array.isArray(e.result.rows);
  /* Newest report of every app, reading the storage once. */
  function latest() {
    const out = {};
    for (const [pkg, list] of Object.entries(loadHistory())) { const e = Array.isArray(list) && list.find(valid); if (e) out[pkg] = e; }
    return out;
  }
  function historyOf(pkg) {
    const list = loadHistory()[pkg];
    return Array.isArray(list) ? list.filter(valid) : [];
  }
  function saveReport(pkg, result, raw) {
    const h = loadHistory();
    const list = [{ at: Date.now(), result, raw: String(raw || '').slice(-12000) }, ...historyOf(pkg)].slice(0, HIST_PER_APP);
    h[pkg] = list;
    // Keep the most recently checked apps only.
    const apps = Object.keys(h).sort((a, b) => ((h[b][0] || {}).at || 0) - ((h[a][0] || {}).at || 0));
    for (const old of apps.slice(HIST_APPS)) delete h[old];
    for (let tries = 0; tries < 4; tries++) {
      try { localStorage.setItem(HIST_KEY, JSON.stringify(h)); return; }
      catch (_) { for (const k of Object.keys(h)) h[k] = h[k].slice(0, Math.max(1, h[k].length - 1)).map(e => ({ ...e, raw: '' })); }
    }
  }
  function issuesOf(result) { return result.rows.filter(r => r.status !== 'ok').length + result.conflicts.length; }
  function when(ms) {
    try { return new Date(ms).toLocaleString(w.I18N && I18N.current ? I18N.current : undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
    catch (_) { return new Date(ms).toLocaleString(); }
  }
  function showSaved(entry, index = 0) {
    renderResult(entry.result, entry.at);
    renderCompare(index);
    document.getElementById('spoofReportRaw').textContent = entry.raw || '—';
    document.getElementById('spoofReportRawBox').hidden = false;
    document.getElementById('spoofReportCopy').hidden = false;
    renderHistory(index);
  }
  /* "Compared with the previous run": what changed between this run and the one before it. */
  const stateText = st => t('rep_state_' + (st === 'off' ? 'warn' : st));
  function renderCompare(index) {
    const box = document.getElementById('spoofReportCompare');
    const list = current ? historyOf(current.clean) : [];
    const now = list[index], before = list[index + 1];
    box.replaceChildren();
    box.hidden = !now || !before;
    if (box.hidden) return;
    const head = document.createElement('p');
    head.className = 'rep-hist__title';
    head.textContent = t('rep_cmp_title', { date: when(before.at) });
    const ul = document.createElement('ul');
    ul.className = 'rep-lines';
    const changes = compare(before.result, now.result);
    for (const c of changes.length ? changes : [{ k: 'rep_cmp_same', v: {} }]) {
      const v = { ...c.v };
      if (v.row) v.row = t('rep_row_' + v.row);
      for (const f of ['from', 'to']) if (v[f]) v[f] = stateText(v[f]);
      const li = document.createElement('li');
      li.textContent = t(c.k, v);
      ul.append(li);
    }
    box.append(head, ul);
  }
  function renderHistory(active) {
    const box = document.getElementById('spoofReportHistory');
    const list = current ? historyOf(current.clean) : [];
    box.replaceChildren();
    box.hidden = list.length < 2;
    if (box.hidden) return;
    const head = document.createElement('p');
    head.className = 'rep-hist__title';
    head.textContent = t('rep_history');
    box.append(head);
    list.forEach((e, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rep-hist__item' + (i === active ? ' is-active' : '');
      const n = issuesOf(e.result);
      const dot = document.createElement('span');
      dot.className = 'rep-hist__dot rep-hist__dot--' + (n ? 'warn' : 'ok');
      const d = document.createElement('span');
      d.className = 'rep-hist__date';
      d.textContent = when(e.at);
      const st = document.createElement('span');
      st.className = 'rep-hist__state';
      st.textContent = n ? t('rep_hist_issues', { n }) : t('rep_hist_ok');
      b.append(dot, d, st);
      b.addEventListener('click', () => showSaved(e, i));
      box.append(b);
    });
  }

  function build() {
    let sheet = document.getElementById('spoofReportSheet');
    if (sheet) return sheet;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="bottom-sheet sheet--report" id="spoofReportSheet" role="dialog" aria-modal="true" aria-labelledby="spoofReportTitle">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <span class="sheet-header__title" id="spoofReportTitle" data-i18n="rep_title"></span>
          <button type="button" class="sheet-header__close" id="spoofReportClose" aria-label="Close">${svg('close', 14, 2.5)}</button>
        </div>
        <div class="sheet-body">
          <p class="rep-app" id="spoofReportApp"></p>
          <p class="cu-intro" id="spoofReportIntro"></p>
          <div id="spoofReportBody"></div>
          <div class="rep-cmp" id="spoofReportCompare" hidden></div>
          <div class="rep-hist" id="spoofReportHistory" hidden></div>
          <details class="rep-raw" id="spoofReportRawBox" hidden><summary data-i18n="rep_raw"></summary><pre id="spoofReportRaw"></pre></details>
          <div class="rep-actions">
            <button type="button" class="btn btn--secondary rep-copy" id="spoofReportCopy" data-i18n="rep_copy" hidden></button>
            <button type="button" class="btn btn--primary cu-action" id="spoofReportRun"></button>
          </div>
        </div>
      </div>`);
    sheet = document.getElementById('spoofReportSheet');
    document.getElementById('spoofReportClose').addEventListener('click', () => closeSheet('spoofReportSheet'));
    document.getElementById('spoofReportRun').addEventListener('click', run);
    document.getElementById('spoofReportCopy').addEventListener('click', copy);
    return sheet;
  }

  function renderIdle() {
    document.getElementById('spoofReportIntro').textContent = t('rep_intro');
    document.getElementById('spoofReportBody').replaceChildren();
    document.getElementById('spoofReportRawBox').hidden = true;
    document.getElementById('spoofReportCopy').hidden = true;
    document.getElementById('spoofReportHistory').hidden = true;
    document.getElementById('spoofReportCompare').hidden = true;
    const btn = document.getElementById('spoofReportRun');
    btn.disabled = false; btn.textContent = t('rep_run');
    const saved = current ? historyOf(current.clean) : [];
    if (saved.length) { showSaved(saved[0], 0); btn.textContent = t('rep_again'); }
  }

  function rowNode(status, label, lines, stateText) {
    const sec = document.createElement('section');
    sec.className = 'cu-group rep-row rep-row--' + status;
    const head = document.createElement('div');
    head.className = 'cu-group__head';
    head.innerHTML = `<span class="rep-row__mark">${svg(status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : 'fail')}</span>`;
    const name = document.createElement('span');
    name.className = 'cu-group__label';
    name.textContent = label;
    const st = document.createElement('span');
    st.className = 'rep-row__state';
    st.textContent = stateText || t('rep_state_' + status);
    head.append(name, st);
    const ul = document.createElement('ul');
    ul.className = 'rep-lines';
    for (const text of lines) { const li = document.createElement('li'); li.textContent = text; ul.append(li); }
    sec.append(head, ul);
    return sec;
  }

  function renderResult(result, at) {
    const body = document.getElementById('spoofReportBody');
    body.replaceChildren();
    const bad = issuesOf(result);
    document.getElementById('spoofReportIntro').textContent =
      t('rep_saved_at', { date: when(at || Date.now()) }) + ' ' + t(bad ? 'rep_summary_issues' : 'rep_summary_ok');
    // Conflicts first: they are what the user has to fix.
    if (result.conflicts.length) body.append(rowNode('warn', t('rep_row_conflicts'), result.conflicts.map(c => t(c.k, c.v)), t('rep_state_check')));
    for (const r of result.rows) body.append(rowNode(r.status, t('rep_row_' + r.key), r.detail.map(d => t(d.k, d.v))));
  }

  async function run() {
    if (running || !current) return;
    if (!COPG.hasBridge()) { showToast(t('act_preview')); return; }
    running = true;
    const btn = document.getElementById('spoofReportRun');
    btn.disabled = true; btn.textContent = t('rep_running');
    document.getElementById('spoofReportIntro').textContent = t('rep_running_hint');
    try {
      const b64 = btoa(unescape(encodeURIComponent(script(current.clean))));
      lastText = await COPG.execCommand(`echo '${b64}' | base64 -d | sh`);
      const parsed = parse(lastText);
      const result = evaluate(parsed, expectationOf(current));
      const raw = parsed.log.map(l => `${l.tag}: ${l.msg}`).join('\n');
      saveReport(current.clean, result, raw);
      if (w.DevicePage) DevicePage.refresh();
      if (typeof LibraryPaint !== 'undefined') { LibraryPaint.packages = ''; scheduleLibraryRepaint(); }   // its card shows problems
      showSaved(historyOf(current.clean)[0], 0);
      btn.textContent = t('rep_again');
    } catch (e) {
      if (w.logEvent) logEvent('spoof report failed: ' + e, 'warn');
      document.getElementById('spoofReportIntro').textContent = t('rep_failed');
      btn.textContent = t('rep_run');
    } finally { running = false; btn.disabled = false; }
  }

  async function copy() {
    const rows = [...document.querySelectorAll('#spoofReportBody .rep-row')].map(s =>
      s.querySelector('.cu-group__label').textContent + ' — ' + s.querySelector('.rep-row__state').textContent + '\n' +
      [...s.querySelectorAll('li')].map(li => '  · ' + li.textContent).join('\n'));
    const text = `${current.name} (${current.clean})\n${document.getElementById('spoofReportIntro').textContent}\n\n${rows.join('\n\n')}\n\n${document.getElementById('spoofReportRaw').textContent}`;
    let ok = false;
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; } } catch (_) {}
    showToast(t(ok ? 'rep_copied' : 'console_copy_fail'));
  }

  function open(pkg) {
    build();
    current = pkg;
    if (w.I18N) I18N.apply(document.getElementById('spoofReportSheet'));
    document.getElementById('spoofReportApp').textContent = `${pkg.name} · ${pkg.clean}`;
    renderIdle();
    if (!historyOf(pkg.clean).length) document.getElementById('spoofReportIntro').textContent = t('rep_intro');
    openSheet('spoofReportSheet');
  }

  w.SpoofReport = { script, parse, evaluate, compare, expectationOf, groupsOf, open, historyOf, latest, saveReport };
})(window);
