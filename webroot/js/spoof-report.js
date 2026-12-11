/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   spoof-report.js — "Spoof report" for one app (⋮ menu on a package card)
   Opens the app for a few seconds, then reads, as root and without changing
   anything: what COPG Next logged inside that process (properties with their
   read-back, CPU mount, GPU hooks, Java runtime), what the process itself
   sees in /proc/cpuinfo, and other modules that can get in the way (an
   LSPosed/Vector module scoping the same app, COPG disabled, no Zygisk).
   parse() and evaluate() are pure so tests can feed them captured output.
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
      'c=$(cmd package resolve-activity --brief "$P" 2>/dev/null | tail -n 1)',
      'case "$c" in "$P"/*) am start -n "$c" >/dev/null 2>&1 ;; *) am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$P" >/dev/null 2>&1 ;; esac',
      'PID=""; i=0',
      'while [ $i -lt 30 ]; do PID=$(pidof "$P" 2>/dev/null | cut -d" " -f1); [ -n "$PID" ] && break; sleep 0.5; i=$((i+1)); done',
      `[ -n "$PID" ] && sleep ${WAIT_AFTER_START}`,
      'echo "@@PID ${PID:-none}"',
      'if [ -n "$PID" ]; then',
      '  echo "@@LOG"',
      '  logcat -d -v brief --pid="$PID" -s COPGModule:V COPGEngine:V COPGEnvironment:V 2>/dev/null | tail -n 400',
      '  echo "@@SEEN_CPU"',
      '  echo "mounts $(awk \'$5=="/proc/cpuinfo"\' /proc/$PID/mountinfo 2>/dev/null | wc -l)"',
      '  grep -m 1 -i "^Hardware" /proc/$PID/root/proc/cpuinfo 2>/dev/null',
      '  grep -i "^CPU part" /proc/$PID/root/proc/cpuinfo 2>/dev/null | sort | uniq -c',
      '  echo "@@REAL_CPU"',
      '  grep -m 1 -i "^Hardware" /proc/cpuinfo',
      '  grep -i "^CPU part" /proc/cpuinfo | sort | uniq -c',
      '  echo "soc $(getprop ro.soc.manufacturer) $(getprop ro.soc.model)"',
      'fi',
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
        const m = /^[VDIWEF]\/(COPG\w+)\(\s*\d+\):\s?(.*)$/.exec(line);
        if (m) out.log.push({ tag: m[1], msg: m[2] });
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

  const KEY_PROPS = ['ro.product.model', 'ro.product.brand', 'ro.product.manufacturer', 'ro.soc.model', 'ro.soc.manufacturer'];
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

    const installed = p.log.filter(l => l.tag === 'COPGEnvironment' && / installed$/.test(l.msg)).map(l => l.msg.replace(/ installed$/, ''));
    const javaErrors = p.log.filter(l => l.tag === 'COPGEnvironment' && !/ installed$/.test(l.msg)).length;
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
    return { rows, conflicts };
  }

  /* What the saved entry asks for: Java runtime = environment, tweaks or a Java-side tag. */
  function expectationOf(pkg) {
    const tw = pkg.tweaks || {};
    const tweaks = Object.keys(tw).some(k => tw[k] === true || (typeof tw[k] === 'string' && tw[k] !== ''));
    const java = !!(tweaks || pkg.environment || pkg.mock || pkg.gsf || pkg.gaid || pkg.playsrc || pkg.cell || pkg.drm || pkg.hidedev);
    return { pkg: pkg.clean, device: pkg.type === 'device' && !!pkg.deviceKey, cpu: pkg.with_cpu ? (pkg.cpuModel || 'default') : '', gpu: pkg.gpuModel || '', java };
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
  function historyOf(pkg) {
    const list = loadHistory()[pkg];
    return Array.isArray(list) ? list.filter(e => e && typeof e.at === 'number' && e.result && Array.isArray(e.result.rows)) : [];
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
    document.getElementById('spoofReportRaw').textContent = entry.raw || '—';
    document.getElementById('spoofReportRawBox').hidden = false;
    document.getElementById('spoofReportCopy').hidden = false;
    renderHistory(index);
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

  w.SpoofReport = { script, parse, evaluate, expectationOf, open, historyOf, saveReport };
})(window);
