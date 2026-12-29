/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   device-page.js — One device: its games first, then real vs simulated
   Opened by tapping a device card. Every game says how its last spoof report went
   and can be played with the profile; tapping it opens its options (AppActions).
   Also holds the device's ⋮ menu (edit, share, delete), used by the cards too.
   gameState() and compareRows() are pure so tests can feed them data.
   window.DevicePage = { open, close, refresh, follow, menu, play, stateNode }
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const t = (k, vars) => Object.entries(vars || {}).reduce((s, [n, v]) => s.replace(`{${n}}`, () => v), I18N.t(k));
  const svg = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    back: '<path d="M15 5l-7 7 7 7"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    more: '<path d="M12 5v.01M12 12v.01M12 19v.01"/>', add: '<path d="M12 5v14M5 12h14"/>', next: '<path d="m9 6 6 6-6 6"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>',
    remove: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    compare: '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/>',
    ok: '<path d="M20 6 9 17l-5-5"/>', warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4M12 17v.01"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  };
  // Profiles without an identity of their own: nothing to share or compare.
  const OWN = ['PACKAGES_THISDEVICE_DEVICE', 'PACKAGES_RANDOM_DEVICE'];

  /* ─── What a row says ─── */
  function gameState(last, installed, now = Date.now()) {
    if (!installed) return { kind: 'off', key: 'dp_not_installed' };
    if (!last) return { kind: 'none', key: 'dp_unchecked' };
    const bad = last.result.rows.filter(r => r.status !== 'ok');
    const n = bad.length + (last.result.conflicts || []).length;
    if (bad.some(r => r.key === 'cpu' && r.status === 'fail')) return { kind: 'warn', key: 'dp_saw_cpu' };
    if (n) return { kind: 'warn', key: 'rep_hist_issues', n };
    if (new Date(last.at).toDateString() === new Date(now).toDateString()) return { kind: 'ok', key: 'dp_checked_today' };
    return { kind: 'ok', key: 'dp_checked_on', at: last.at };
  }
  /* A value the profile leaves empty is not simulated: apps see the phone's own. */
  function compareRows(phone, dev) {
    const row = (key, real, fake) => ({ key, real: real || '—', fake: fake || real || '—', same: !fake && !!real });
    return [
      row('dev_model', phone.model, dev.model),
      row('hw_cpu', String(phone.cpu || '').replace(/^Qualcomm /, ''), dev.chip),
      row('hw_gpu', phone.gpu, dev.gpu),
      row('dp_android', phone.android, dev.android),
    ];
  }

  /* ─── Page ─── */
  let key = null, page = null;
  const device = () => COPG.listDevices().find(d => d.key === key);
  const isOpen = () => !!page && page.classList.contains('open');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function build() {
    page = el('div', 'bottom-sheet sheet--full device-page');
    page.id = 'devicePage';
    page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-labelledby', 'dpName');
    page.innerHTML = `<div class="sheet-handle"></div>
      <div class="sheet-header device-page__bar">
        <button type="button" class="sheet-header__close device-page__back" data-act="back" data-i18n-attr="aria-label:dp_back">${svg(ICON.back)}</button>
        <button type="button" class="sheet-header__close" data-act="edit" data-i18n-attr="aria-label:act_edit">${svg(ICON.edit, 18)}</button>
        <button type="button" class="sheet-header__close" data-act="menu" data-i18n-attr="aria-label:dp_more">${svg(ICON.more)}</button>
      </div>
      <div class="device-page__body">
        <div class="device-page__head"><div class="device-page__photo" id="dpPhoto"></div><div class="device-page__id"><h2 class="device-page__name" id="dpName"></h2><p class="device-page__chip" id="dpChip"></p></div></div>
        <h3 class="device-page__label"><span data-i18n="dp_games"></span> <span class="device-page__count" id="dpCount"></span></h3>
        <div class="device-page__panel" id="dpGames"></div>
        <div class="device-page__panel" id="dpMore"></div>
      </div>`;
    // First of the sheets, so the editor and the pickers it opens are painted over it.
    const first = document.querySelector('.bottom-sheet');
    first.parentNode.insertBefore(page, first);
    // With a menu or picker on top, a tap on the page only closes it: it must not reach the game behind.
    page.addEventListener('click', e => {
      const over = [...document.querySelectorAll('.bottom-sheet.open')].filter(s => s !== page);
      if (!over.length) return;
      e.preventDefault(); e.stopPropagation();
      over.forEach(s => closeSheet(s.id));
    }, true);
    page.querySelector('[data-act="back"]').addEventListener('click', close);
    page.querySelector('[data-act="edit"]').addEventListener('click', () => Modals.openDevice(key));
    page.querySelector('[data-act="menu"]').addEventListener('click', () => { const d = device(); if (d) menu(d); });
    if (w.Gestures) Gestures.init();
  }

  function stateNode(s) {
    const n = el('span', `game-state game-state--${s.kind}`);
    if (s.kind === 'ok' || s.kind === 'warn') n.innerHTML = svg(ICON[s.kind], 14);
    const date = s.at ? new Date(s.at).toLocaleDateString(I18N.current || undefined, { day: 'numeric', month: 'short' }) : '';
    n.append(el('span', '', t(s.key, { n: s.n, date })));
    return n;
  }
  async function play(pkg, btn) {
    if (!COPG.hasBridge()) { showToast(t('act_preview')); return; }
    btn.disabled = true;
    try { await COPG.relaunchApp(pkg.clean); showToast(t('act_relaunch_done', { app: pkg.name })); }
    catch (e) { if (w.logEvent) logEvent('relaunchApp failed: ' + e, 'warn'); showToast(t('act_failed', { app: pkg.name })); }
    finally { btn.disabled = false; }
  }
  function gameRow(pkg, installed, last) {
    const row = el('div', 'game-row');
    const main = el('button', 'game-row__main'); main.type = 'button';
    const icon = el('span', 'game-row__icon');
    const text = el('span', 'game-row__text');
    text.append(el('span', 'game-row__name', pkg.name), stateNode(gameState(last, installed)));
    main.append(icon, text);
    main.addEventListener('click', () => AppActions.open(pkg, { installed, onEdit: () => openPackageEditor(pkg), onRemove: () => askRemovePackage(pkg) }));
    row.append(main);
    if (installed) {
      const b = el('button', 'game-row__play', t('dp_play')); b.type = 'button';
      b.setAttribute('aria-label', `${t('dp_play')}: ${pkg.name}`);
      b.addEventListener('click', () => play(pkg, b));
      row.append(b);
    }
    if (w.Icons) Icons.load(icon, pkg.clean, pkg.name);
    return row;
  }
  function linkRow(icon, title, sub, onClick, chevron) {
    const b = el('button', 'game-row__main device-page__link'); b.type = 'button';
    const i = el('span', 'game-row__icon game-row__icon--sign'); i.innerHTML = svg(icon);
    const text = el('span', 'game-row__text'); text.append(el('span', 'game-row__name', title));
    if (sub) text.append(el('span', 'game-state', sub));
    b.append(i, text);
    if (chevron) { const c = el('span', 'device-page__chev'); c.innerHTML = svg(ICON.next, 18); b.append(c); }
    b.addEventListener('click', onClick);
    return b;
  }

  let run = 0;
  function render() {
    const dev = device();
    if (!dev) return;
    const mine = ++run, body = page.querySelector('.device-page__body'), top = body.scrollTop;
    I18N.apply(page);
    const photo = document.getElementById('dpPhoto');
    if (photo.dataset.key !== dev.key + '|' + dev.model) {
      photo.dataset.key = dev.key + '|' + dev.model;
      photo.className = 'device-page__photo'; photo.innerHTML = svg(ICON.phone, 36);
      if (w.DeviceArt) DeviceArt.attach(photo, dev, { width: 92, height: 104 });
    }
    document.getElementById('dpName').textContent = dev.name;
    const chip = document.getElementById('dpChip');
    chip.textContent = [COPG.chipName(dev.props), dev.props.ANDROID_VERSION && 'Android ' + dev.props.ANDROID_VERSION].filter(Boolean).join(' · ') || (dev.model !== '—' ? dev.model : '');

    const games = COPG.listPackages().filter(p => p.type === 'device' && p.deviceKey === dev.pkgKey);
    const set = COPG.installedSet, reports = w.SpoofReport ? SpoofReport.latest() : {};
    // Games on this phone first: they are the ones that can be played
    games.sort((a, b) => set.has(b.clean) - set.has(a.clean));
    document.getElementById('dpCount').textContent = games.length || '';
    const panel = document.getElementById('dpGames');
    if (w.Icons && Icons.release) Icons.release(panel);
    panel.replaceChildren();
    if (!games.length) panel.append(el('p', 'device-page__empty', t('dp_no_games')));
    panel.append(linkRow(ICON.add, t('dp_add_games'), '', () => addGames(dev)));
    const list = el('div'); panel.prepend(list);
    paintInFrames(list, games, p => gameRow(p, set.has(p.clean), reports[p.clean]), {
      current: () => mine === run, onDone: () => { body.scrollTop = top; },
    });
    const more = document.getElementById('dpMore');
    more.hidden = OWN.includes(dev.key);
    more.replaceChildren(linkRow(ICON.compare, t('dp_compare'), t('dp_compare_sub'), () => compare(dev), true));
  }

  function open(deviceKey) {
    if (!page) build();
    key = deviceKey;
    page.querySelector('.device-page__body').scrollTop = 0;
    render();
    openSheet('devicePage');
    // the installed list may still be loading right after the WebUI starts
    if (COPG.hasBridge() && !COPG.installedSet.size) COPG.getInstalledPackages().then(refresh).catch(() => {});
  }
  const close = () => closeSheet('devicePage');
  function refresh() { if (isOpen()) render(); }
  /* The device was renamed: its key changed with the name. */
  function follow(from, to) { if (key === from) { key = to; refresh(); } }

  function addGames(dev) {
    const used = new Map(COPG.listPackages().filter(p => p.type === 'device').map(p => [p.clean, p]));
    AppPicker.open(async apps => {
      try {
        const { result } = await applyChange(() => COPG.addGames(dev.pkgKey, apps.map(a => ({ pkg: a.pkg, name: a.label }))), t('dp_added', { n: apps.length }), { undo: true });
        if (w.logEvent) logEvent(`Added to ${dev.name}: ${result.added} new, ${result.moved} moved.`, 'info');
      } catch (e) { showToast(saveErrorText(e)); }
    }, {
      multi: true, title: t('dp_add_games'), okText: n => t('dp_add_n', { n }),
      hide: pkg => used.get(pkg)?.deviceKey === dev.pkgKey,
      note: pkg => used.has(pkg) ? t('dp_uses', { device: used.get(pkg).deviceName || '' }) : '',
    });
  }

  /* ─── Small sheets: ⋮ menu and comparison ─── */
  function sheet(id, cls) {
    let s = document.getElementById(id);
    if (!s) {
      s = el('div', 'bottom-sheet sheet--confirm ' + cls); s.id = id;
      s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true');
      document.body.append(s);
      if (w.Gestures) Gestures.init();
    }
    return s;
  }
  function menu(dev) {
    const s = sheet('deviceMenu', 'app-actions');
    s.innerHTML = `<div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title"></span></div><div class="app-actions__list"></div>`;
    s.querySelector('.sheet-header__title').textContent = dev.name;
    s.setAttribute('aria-label', dev.name);
    const list = s.querySelector('.app-actions__list');
    const item = (icon, text, fn, danger) => {
      const b = el('button', 'app-action' + (danger ? ' app-action--danger' : '')); b.type = 'button';
      b.innerHTML = `<span class="app-action__icon">${svg(icon)}</span><span class="app-action__text"><span></span></span>`;
      b.querySelector('.app-action__text span').textContent = text;
      b.addEventListener('click', () => { closeSheet('deviceMenu'); fn(); });
      list.append(b);
    };
    item(ICON.edit, t('act_edit'), () => Modals.openDevice(dev.key));
    if (dev.pkgKey !== 'PACKAGES_THISDEVICE') item(ICON.share, t('dev_share'), () => shareDevice(dev, dev.name));
    item(ICON.remove, t('act_delete'), () => askDeleteDevice(dev, close), true);
    openSheet('deviceMenu');
  }
  async function compare(dev) {
    const s = sheet('deviceCompare', 'device-compare');
    s.innerHTML = `<div class="sheet-handle"></div><div class="sheet-header"><span class="sheet-header__title"></span></div><div class="sheet-body"><table class="compare"><thead><tr><td></td><th scope="col" data-i18n="dp_real"></th><th scope="col" data-i18n="dp_sim"></th></tr></thead><tbody></tbody></table><p class="device-compare__note" data-i18n="dp_chip_note"></p></div>`;
    s.querySelector('.sheet-header__title').textContent = t('dp_compare');
    s.setAttribute('aria-label', t('dp_compare'));
    I18N.apply(s);
    const paint = () => {
      const p = dev.props;
      s.querySelector('tbody').replaceChildren(...compareRows(w.PhoneInfo ? PhoneInfo.data : {}, {
        model: p.MODEL, chip: COPG.chipName(p), gpu: COPG.gpuShort(COPG.hardwareOf(p).gpu), android: p.ANDROID_VERSION,
      }).map(r => {
        const tr = el('tr'), th = el('th', '', t(r.key)); th.scope = 'row';
        const fake = el('td', r.same ? 'is-same' : '', r.fake);
        if (r.same) fake.append(el('small', '', t('dp_same')));
        tr.append(th, el('td', '', r.real), fake);
        return tr;
      }));
    };
    paint();
    openSheet('deviceCompare');
    if (w.PhoneInfo && !PhoneInfo.data.model) PhoneInfo.start().then(paint);
    try { await COPG.getGpuModels(); paint(); } catch (_) { /* the short key stays */ }
  }

  w.DevicePage = { open, close, refresh, follow, menu, play, stateNode, gameState, compareRows };
})(window);
