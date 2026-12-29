/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   settings-extra.js — Accent colour, Integrations and bug-report export
   (Settings rows #accentSettingRow, #integrationsRow, #bugReportRow).
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const ACCENTS = ['green', 'teal', 'cyan', 'blue', 'indigo', 'purple', 'pink', 'rose', 'red', 'orange', 'amber', 'lime', 'graphite', 'custom'];
  const CLOSE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  const CHECK_SVG = '<svg class="sheet-option__check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const byId = id => document.getElementById(id);
  const t = k => (w.I18N ? I18N.t(k) : k);

  /* ── Accent ── */
  function savedAccent() { try { const a = localStorage.getItem('copg-accent'); return ACCENTS.includes(a) ? a : 'green'; } catch (_) { return 'green'; } }
  // "Personalizado": un tono (0–360) que el CSS convierte en un color legible en claro y en oscuro.
  function savedHue() { try { const h = parseInt(localStorage.getItem('copg-accent-hue'), 10); return h >= 0 && h <= 360 ? h : 200; } catch (_) { return 200; } }
  function applyHue(h) {
    document.documentElement.style.setProperty('--accent-hue', h);
    try { localStorage.setItem('copg-accent-hue', String(h)); } catch (_) {}
  }
  applyHue(savedHue());
  function applyAccent(a) {
    if (!ACCENTS.includes(a)) a = 'green';
    if (a === 'green') document.documentElement.removeAttribute('data-accent');
    else document.documentElement.setAttribute('data-accent', a);
    try { localStorage.setItem('copg-accent', a); } catch (_) {}
    const hint = byId('accentRowHint'); if (hint) { hint.dataset.i18n = 'accent_' + a; hint.textContent = t('accent_' + a); }
    document.querySelectorAll('#accentSheet [data-accent]').forEach(o => {
      o.classList.toggle('selected', o.dataset.accent === a);
      o.setAttribute('aria-pressed', String(o.dataset.accent === a));
    });
  }
  applyAccent(savedAccent());   // before first paint of the settings page

  /* Shared bottom sheet shell: handle, header with ×, body. */
  function sheet(id, titleKey) {
    let el = byId(id);
    if (el) return el;
    el = document.createElement('div');
    el.className = 'bottom-sheet'; el.id = id;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title" data-i18n="${titleKey}"></span><button type="button" class="sheet-header__close" data-i18n-attr="aria-label:btn_close">${CLOSE_SVG}</button></div><div class="sheet-body"></div>`;
    el.querySelector('.sheet-header__close').addEventListener('click', () => closeSheet(id));
    document.body.appendChild(el);
    return el;
  }

  /* ── Font ── Samsung's and Apple's own fonts may not be redistributed: "phone" uses the one installed. */
  const FONTS = ['figtree', 'phone', 'iphone', 'pixel'];
  function savedFont() { try { const f = localStorage.getItem('copg-font'); return FONTS.includes(f) ? f : 'figtree'; } catch (_) { return 'figtree'; } }
  function applyFont(f) {
    if (f === 'figtree') document.documentElement.removeAttribute('data-font');
    else document.documentElement.setAttribute('data-font', f);
    try { localStorage.setItem('copg-font', f); } catch (_) {}
    const hint = byId('fontRowHint'); if (hint) { hint.dataset.i18n = 'font_' + f; hint.textContent = t('font_' + f); }
    document.querySelectorAll('#fontSheet .sheet-option').forEach(o => {
      o.classList.toggle('selected', o.dataset.font === f);
      o.setAttribute('aria-pressed', String(o.dataset.font === f));
    });
  }
  applyFont(savedFont());
  function openFont() {
    const el = sheet('fontSheet', 'set_font');
    const body = el.querySelector('.sheet-body');
    if (!body.children.length) for (const f of FONTS) {
      // Each row is written in its own font; the sheet stays open to compare.
      const o = document.createElement('button');
      o.type = 'button'; o.className = 'sheet-option font-option'; o.dataset.font = f;
      o.innerHTML = `<span class="sheet-option__icon" aria-hidden="true">Aa</span><span class="font-option__text"><span class="sheet-option__label" data-i18n="font_${f}"></span>` +
        (f === 'phone' ? '<span class="font-option__hint" data-i18n="font_phone_hint"></span>' : '') + `</span>${CHECK_SVG}`;
      o.addEventListener('click', () => applyFont(f));
      body.appendChild(o);
    }
    I18N.apply(el);
    applyFont(savedFont());
    openSheet('fontSheet');
  }

  function openAccent() {
    const el = sheet('accentSheet', 'set_accent');
    const body = el.querySelector('.sheet-body');
    if (!body.children.length) {
      // Muestrario: tocar un color lo aplica al momento y deja la hoja abierta para comparar.
      const grid = document.createElement('div');
      grid.className = 'accent-grid';
      for (const a of ACCENTS.filter(x => x !== 'custom')) {
        const o = document.createElement('button');
        o.type = 'button'; o.className = 'accent-swatch'; o.dataset.accent = a;
        o.innerHTML = `<span class="accent-swatch__dot accent-dot--${a}">${CHECK_SVG}</span><span class="accent-swatch__label" data-i18n="accent_${a}"></span>`;
        o.addEventListener('click', () => applyAccent(a));
        grid.appendChild(o);
      }
      body.appendChild(grid);
      // Personalizado: una barra de tono; moverla elige "Personalizado".
      const custom = document.createElement('div');
      custom.className = 'accent-custom'; custom.dataset.accent = 'custom';
      custom.innerHTML = `<div class="accent-custom__head"><span class="accent-swatch__dot accent-dot--custom">${CHECK_SVG}</span>` +
        `<span class="accent-custom__text"><span class="accent-swatch__label" data-i18n="accent_custom"></span><span class="accent-custom__hint" data-i18n="accent_custom_hint"></span></span></div>` +
        `<input class="accent-custom__hue" type="range" min="0" max="360" step="1" data-i18n-attr="aria-label:accent_custom">`;
      const range = custom.querySelector('input');
      range.value = savedHue();
      range.addEventListener('input', () => { applyHue(+range.value); applyAccent('custom'); });
      custom.querySelector('.accent-custom__head').addEventListener('click', () => applyAccent('custom'));
      body.appendChild(custom);
    }
    I18N.apply(el);
    applyAccent(savedAccent());
    openSheet('accentSheet');
  }

  /* ── Integrations: live status of the pieces COPG Next runs on ── */
  async function openIntegrations() {
    const el = sheet('integrationsSheet', 'set_integrations');
    const body = el.querySelector('.sheet-body');
    body.innerHTML = '';
    const intro = document.createElement('p'); intro.className = 'integr__intro'; intro.textContent = t('integr_intro');
    const list = document.createElement('div'); list.className = 'integr';
    body.append(intro, list);
    I18N.apply(el);
    openSheet('integrationsSheet');
    if (!COPG.hasBridge()) { list.appendChild(item(t('integr_preview'), '', '', null)); return; }
    const info = await COPG.getSystemInfo().catch(() => null);
    const sh = cmd => COPG.execCommand(cmd).then(String, () => '');
    const [ctl, engine, vd] = await Promise.all([
      sh('pidof controller || true'),
      sh('ls /data/adb/modules/COPG/engine 2>/dev/null | head -1'),
      sh('cat /data/adb/modules/COPG-VD/module.prop 2>/dev/null | grep ^version='),
    ]);
    list.replaceChildren();
    if (info) {
      list.appendChild(item(info.zygisk?.variant || 'Zygisk', info.zygisk?.version || '', t('integr_zygisk'), !!info.zygisk?.on));
      list.appendChild(item(info.rootEnv || t('integr_root'), info.rootVersion || '', t('integr_root_sub'), !!info.primary));
    }
    list.appendChild(item(t('integr_controller'), '', t('integr_controller_sub'), !!ctl.trim()));
    list.appendChild(item(t('integr_engine'), 'LSPlant · ShadowHook', t('integr_engine_sub'), engine.trim() ? true : null, 'integr_installed'));
    if (vd.trim()) list.appendChild(item('COPG-VD', vd.replace('version=', '').trim(), t('integr_vd_sub'), true));
  }
  /* state: true = active, false = off/not running, null = not installed */
  function item(name, ver, sub, state, onKey = 'integr_active') {
    const row = document.createElement('div'); row.className = 'integr__row';
    const main = document.createElement('div'); main.className = 'integr__main';
    const title = document.createElement('div'); title.className = 'integr__name';
    title.textContent = name;
    if (ver) { const v = document.createElement('span'); v.className = 'integr__ver'; v.textContent = ver; title.appendChild(v); }
    main.appendChild(title);
    if (sub) { const s = document.createElement('div'); s.className = 'integr__sub'; s.textContent = sub; main.appendChild(s); }
    row.appendChild(main);
    if (state !== undefined && sub !== '') {
      const st = document.createElement('span');
      st.className = 'integr__state' + (state ? ' is-on' : '');
      st.textContent = t(state ? onKey : state === false ? 'integr_off' : 'integr_missing');
      row.appendChild(st);
    }
    return row;
  }

  /* ── Bug report: module info, config, recent COPG log lines → .tar.gz in Download ── */
  function askBugReport() {
    Modals.confirm({
      title: t('bug_title'), message: t('bug_msg'), okLabel: t('bug_ok'),
      onOk: exportBugReport,
    });
  }
  async function exportBugReport() {
    if (!COPG.hasBridge()) { showToast(t('act_preview')); return; }
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
    const dir = `/data/local/tmp/copg-report-${stamp}`;
    const out = `/sdcard/Download/COPG-Next-report-${stamp}.tar.gz`;
    const M = '/data/adb/modules/COPG';
    const script = [
      `mkdir -p ${dir}`,
      `cp ${M}/module.prop ${M}/list.json ${dir}/ 2>/dev/null`,
      // The report lands in shared storage: blank fixed IDs (aid/gsf/gaid/cell tags, SERIAL, ANDROID_ID…) first.
      `sed -E 's/:(aid|gsf|gaid|cell)=[^:"]*/:\\1=REDACTED/g; s/("(SERIAL|ANDROID_ID|IMEI|MEID|BOOT_ID|GSF_ID|GAID)"[[:space:]]*:[[:space:]]*")[^"]*/\\1REDACTED/g' ${M}/COPG.json > ${dir}/COPG.json 2>/dev/null`,
      `getprop ro.build.fingerprint > ${dir}/build.txt; getprop ro.build.version.sdk >> ${dir}/build.txt; uname -a >> ${dir}/build.txt`,
      `ls -la ${M} ${M}/zygisk > ${dir}/files.txt 2>&1`,
      `ls /data/adb/modules > ${dir}/modules.txt 2>&1`,
      `logcat -d -v time 2>/dev/null | grep -iE 'copg|zygisk' | tail -n 3000 > ${dir}/logcat.txt`,
      `mkdir -p /sdcard/Download && tar -czf ${out} -C ${dir} . && rm -rf ${dir} && echo ${out}`,
    ].join(' ; ');
    try {
      const res = String(await COPG.execCommand(script)).trim();
      if (!res.endsWith('.tar.gz')) throw Error(res || 'no output');
      showToast(t('bug_done').replace('{path}', 'Download/' + res.split('/').pop()));
    } catch (e) {
      if (w.logEvent) logEvent('bug report failed: ' + e, 'warn');
      showToast(t('bug_failed'));
    }
  }

  function wire() {
    const on = (id, fn) => { const el = byId(id); if (!el) return; el.addEventListener('click', fn); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }); };
    on('accentSettingRow', openAccent);
    on('fontSettingRow', openFont);
    const intro = byId('introToggle');
    if (intro) {
      try { intro.checked = localStorage.getItem('copg-intro') !== '0'; } catch (_) { intro.checked = true; }
      intro.addEventListener('change', () => { try { localStorage.setItem('copg-intro', intro.checked ? '1' : '0'); } catch (_) {} });
    }
    on('integrationsRow', openIntegrations);
    on('bugReportRow', askBugReport);
    applyAccent(savedAccent());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  w.SettingsExtra = { applyAccent };
})(window);
