/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   library.js — Library page: devices & packages from COPG.json
   Real data via COPG.* (js/copg-data.js); CRUD modals in js/modals.js;
   icons in js/icons.js; app picker in js/apppicker.js.
   Adds: icons, installed badges, sort + filter, swipe between tabs.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

/* current search / sort / filter per panel */
const LibQuery = {
  devices: '', packages: '',
  devSort: 'default',  // default | name | apps | brand
  pkgSort: 'default',  // default | name | type | installed
  pkgFilter: 'all',    // all | installed | blocked | cpu_only
};

const installedSet = () => (window.COPG && COPG.installedSet) ? COPG.installedSet : new Set();
function openPackageEditor(pkg) {
  if(pkg.type==='catalog')pkg={...pkg,type:'device',catalog:true};
  if(pkg.type==='environment'&&window.AppEnvironment)AppEnvironment.open(pkg.clean,pkg.name);
  else Modals.openPackage(pkg);
}

/* ─── Inner tab switch ─── */
const LibraryPaint = { devices: '', packages: '', generation: 0 };
const libraryVisible = tab => State.activePage === 'library' && State.activeLibTab === tab;
function renderLibrary() {
  if (State.activeLibTab === 'packages') renderPackages(); else renderDevices();
}

function switchLibTab(tabKey) {
  if (tabKey === State.activeLibTab) return;
  State.activeLibTab = tabKey;
  LibraryPanels.activate(tabKey);
  renderLibrary();
}

$$('.inner-tab').forEach(tab => {
  tab.addEventListener('click', e => { spawnRipple(e, tab); switchLibTab(tab.dataset.libTab); });
});

/* ─── Empty-state helper ─── */
function libEmpty(key) {
  const div = document.createElement('div');
  div.className = 'lib-empty';
  div.textContent = I18N.t(key);
  return div;
}

/* ─── small inline SVG helpers ─── */
const SVG_EDIT  = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`;
const SVG_TRASH = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
const SVG_PHONE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="17" r="1" fill="currentColor"/></svg>`;
const SVG_SORT  = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12M3 12h9M3 18h6"/><path d="M17 8V5m0 0 2.5 2.5M17 5l-2.5 2.5"/><path d="M17 16v3m0 0 2.5-2.5M17 19l-2.5-2.5"/></svg>`;

const SVG_MORE  = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>`;

/* ─── Package actions sheet (the ⋮ button on each package card) ───
   Edit, then — for installed apps — launch with the current profile, force stop,
   app info, clear data and uninstall, then remove the entry from the list.
   Every destructive action goes through a red confirm sheet first. */
const AppActions = (() => {
  const ICON = {
    edit:     '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    relaunch: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/>',
    stop:     '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    info:     '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5v.01"/>',
    clear:    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11l4 4M14 11l-4 4"/>',
    uninstall:'<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    remove:   '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  };
  let current = null, handlers = {};
  function build() {
    let sheet = document.getElementById('appActionsModal');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'bottom-sheet sheet--confirm app-actions';
    sheet.id = 'appActionsModal';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'appActionsName');
    sheet.innerHTML = `<div class="sheet-handle"></div>
      <div class="app-actions__head"><div class="app-actions__icon" data-icon></div><div class="app-actions__id"><div class="app-actions__name" id="appActionsName"></div><div class="app-actions__pkg"></div></div></div>
      <div class="app-actions__list"></div>`;
    document.body.appendChild(sheet);
    return sheet;
  }
  function button(key, label, sub, danger) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'app-action' + (danger ? ' app-action--danger' : ''); b.dataset.action = key;
    b.innerHTML = `<span class="app-action__icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[key]}</svg></span><span class="app-action__text"><span data-i18n="${label}"></span>${sub ? `<small data-i18n="${sub}"></small>` : ''}</span>`;
    b.addEventListener('click', () => run(key));
    return b;
  }
  /* opts: { installed, onEdit, onRemove } — onRemove is null for catalog presets. */
  function open(pkg, opts = {}) {
    const sheet = build();
    current = pkg; handlers = opts;
    sheet.querySelector('.app-actions__name').textContent = pkg.name;
    sheet.querySelector('.app-actions__pkg').textContent = pkg.clean;
    const icon = sheet.querySelector('[data-icon]'); icon.innerHTML = '';
    if (window.Icons) Icons.load(icon, pkg.clean, pkg.name);
    const list = sheet.querySelector('.app-actions__list'); list.replaceChildren();
    const group = () => { const g = document.createElement('div'); g.className = 'app-actions__group'; list.appendChild(g); return g; };
    group().appendChild(button('edit', 'act_edit_profile', 'act_edit_profile_sub'));
    if (opts.installed) {
      group().append(button('relaunch', 'act_relaunch', 'act_relaunch_sub'), button('stop', 'act_force_stop', 'act_force_stop_sub'), button('info', 'act_app_info', 'act_app_info_sub'));
      group().append(button('clear', 'act_clear_data', 'act_clear_data_sub', true), button('uninstall', 'act_uninstall', 'act_uninstall_sub', true));
    }
    if (opts.onRemove) group().appendChild(button('remove', 'act_remove_entry', 'act_remove_entry_sub', true));
    I18N.apply(sheet);
    openSheet('appActionsModal');
  }
  async function exec(pkg, fn, okKey, refresh) {
    try {
      await COPG[fn](pkg.clean);
      showToast(I18N.t(okKey).replace('{app}', pkg.name));
      if (refresh) { LibraryPaint.packages = ''; renderLibrary(); }
    } catch (e) {
      if (window.logEvent) logEvent(fn + ' failed: ' + e, 'warn');
      showToast(I18N.t('act_failed').replace('{app}', pkg.name));
    }
  }
  function ask(pkg, kind, fn, refresh) {
    Modals.confirm({
      title: I18N.t(`act_${kind}_title`),
      message: `${pkg.name}\n${pkg.clean}\n\n${I18N.t(`act_${kind}_warn`)}`,
      okLabel: I18N.t(`act_${kind}`), danger: true,
      onOk: () => exec(pkg, fn, `act_${kind}_done`, refresh),
    });
  }
  function run(key) {
    const pkg = current, h = handlers; if (!pkg) return;
    closeSheet('appActionsModal');
    if (key === 'edit') return h.onEdit && h.onEdit();
    if (key === 'remove') return h.onRemove && h.onRemove();
    if (!COPG.hasBridge()) { showToast(I18N.t('act_preview')); return; }
    if (key === 'relaunch') return exec(pkg, 'relaunchApp', 'act_relaunch_done');
    if (key === 'stop') return exec(pkg, 'forceStopApp', 'act_force_stop_done');
    if (key === 'info') return exec(pkg, 'openAppInfo', 'act_app_info_done');
    if (key === 'clear') return ask(pkg, 'clear_data', 'clearAppData');
    if (key === 'uninstall') return ask(pkg, 'uninstall', 'uninstallApp', true);
  }
  return { open };
})();

const chip = (cls, text) => { const s = document.createElement('span'); s.className = 'chip ' + cls; s.textContent = text; return s; };

/* ─── Sort / filter definitions ─── */
const SORT_OPTS = {
  devices:  [['default', 'sort_default'], ['name', 'sort_name'], ['name_desc', 'sort_name_za'], ['apps', 'sort_apps'], ['brand', 'sort_brand']],
  packages: [['default', 'sort_default'], ['name', 'sort_name'], ['name_desc', 'sort_name_za'], ['type', 'sort_type'], ['installed', 'sort_installed']],
};

function sortDevices(arr) {
  const a = [...arr];
  if (LibQuery.devSort === 'default') return a;
  if (LibQuery.devSort === 'name')       a.sort((x, y) => x.name.toLowerCase().localeCompare(y.name.toLowerCase()));
  else if (LibQuery.devSort === 'name_desc') a.sort((x, y) => y.name.toLowerCase().localeCompare(x.name.toLowerCase()));
  else if (LibQuery.devSort === 'apps')  a.sort((x, y) => y.gameCount - x.gameCount);
  else if (LibQuery.devSort === 'brand') a.sort((x, y) => (x.brand || '~').localeCompare(y.brand || '~'));
  return a;
}
function sortPackages(arr) {
  const set = installedSet();
  const a = [...arr];
  if (LibQuery.pkgSort === 'default') return a;
  // 'name'/'name_desc' sort by DISPLAY name (x.name), not the package id.
  if (LibQuery.pkgSort === 'name')   a.sort((x, y) => x.name.toLowerCase().localeCompare(y.name.toLowerCase()));
  else if (LibQuery.pkgSort === 'name_desc') a.sort((x, y) => y.name.toLowerCase().localeCompare(x.name.toLowerCase()));
  else if (LibQuery.pkgSort === 'type')   a.sort((x, y) => x.type.localeCompare(y.type));
  else if (LibQuery.pkgSort === 'installed') a.sort((x, y) => (set.has(y.clean) ? 1 : 0) - (set.has(x.clean) ? 1 : 0));
  return a;
}
function pkgMatchesFilter(p) {
  const set = installedSet();
  switch (LibQuery.pkgFilter) {
    case 'installed': return set.has(p.clean);
    case 'blocked':   return p.type === 'blocked' || p.blocked;
    case 'cpu_only':  return p.type === 'cpu_only';
    default:          return true;
  }
}

/* ─── Render Devices ─── */
function renderDevices() {
  const list = $('#deviceList');
  if (!list) return;
  const devices = COPG.listDevices();
  const cnt = $('#devTabCount');
  if (cnt && cnt.textContent !== String(devices.length)) cnt.textContent = devices.length;
  if (!libraryVisible('devices')) return;
  const signature = JSON.stringify([devices, LibQuery.devices, LibQuery.devSort, State.language]);
  if (signature === LibraryPaint.devices) return;
  LibraryPaint.devices = signature;

  const q = LibQuery.devices.trim().toLowerCase();
  let rows = q
    ? devices.filter(d => (d.name + ' ' + d.model + ' ' + d.brand).toLowerCase().includes(q))
    : devices;
  rows = sortDevices(rows);

  if (window.DeviceArt) DeviceArt.release(list);
  list.innerHTML = '';
  if (!rows.length) { list.appendChild(libEmpty('empty_devices')); return; }

  const fragment = document.createDocumentFragment();
  rows.forEach((dev, i) => {
    const card = document.createElement('div');
    card.className = 'device-card';
    card.innerHTML = `
      <div class="device-card__avatar">${SVG_PHONE}</div>
      <div class="device-card__info">
        <div class="device-card__name"></div>
        <div class="device-card__meta"></div>
      </div>
      <div class="card-actions">
        <button class="card-btn card-btn--edit" aria-label="${I18N.t('act_edit')}">${SVG_EDIT}</button>
        <button class="card-btn card-btn--delete" aria-label="${I18N.t('act_delete')}">${SVG_TRASH}</button>
      </div>`;
    const shown = window.DeviceArt ? DeviceArt.present(dev) : dev;
    card.querySelector('.device-card__name').textContent = shown.name;
    if (window.DeviceArt) DeviceArt.attach(card.querySelector('.device-card__avatar'), shown);
    card.querySelector('.device-card__meta').textContent =
      `${I18N.t('dev_model')}: ${dev.model} · ${dev.gameCount} ${I18N.t('dev_apps')}`;

    card.querySelector('.card-btn--edit').addEventListener('click', e => {
      e.stopPropagation(); spawnRipple(e, card); Modals.openDevice(dev.key);
    });
    card.querySelector('.card-btn--delete').addEventListener('click', e => {
      e.stopPropagation();
      Modals.confirmDelete(
        I18N.t('confirm_del_device_title'),
        `${dev.name} — ${dev.gameCount} ${I18N.t('dev_apps')}`,
        async () => { COPG.deleteDevice(dev.key); await persistAndRefresh(I18N.t('toast_device_deleted')); }
      );
    });
    card.addEventListener('click', e => { spawnRipple(e, card); Modals.openDevice(dev.key); });
    fragment.appendChild(card);
  });
  list.appendChild(fragment);
}

/* ─── Render Packages ─── */
function renderPackages() {
  const list = $('#packageList');
  if (!list) return;
  const pkgs = COPG.listPackages();
  const cnt = $('#pkgTabCount');
  if (cnt && cnt.textContent !== String(pkgs.length)) cnt.textContent = pkgs.length;
  if (!libraryVisible('packages')) return;
  const signature = JSON.stringify([pkgs, LibQuery.packages, LibQuery.pkgSort, LibQuery.pkgFilter, State.language, [...installedSet()], window.Icons ? Icons.revision : 0]);
  if (signature === LibraryPaint.packages) return;
  LibraryPaint.packages = signature;

  const set = installedSet();
  const q = LibQuery.packages.trim().toLowerCase();
  let rows = pkgs.filter(pkgMatchesFilter);
  if (q) rows = rows.filter(p => (p.name + ' ' + p.clean).toLowerCase().includes(q));
  rows = sortPackages(rows);

  const generation = ++LibraryPaint.generation;
  if (window.Icons && Icons.release) Icons.release(list);
  list.innerHTML = '';
  list.setAttribute('aria-busy', 'false');
  if (!rows.length) { list.appendChild(libEmpty('empty_packages')); return; }
  list.setAttribute('aria-busy', 'true');
  let cursor = 0;
  function appendBatch() {
    if (generation !== LibraryPaint.generation) return;
    const fragment = document.createDocumentFragment();
    const end = Math.min(cursor + 20, rows.length);
    for (; cursor < end; cursor++) {
    const pkg = rows[cursor];
    const card = document.createElement('div');
    card.className = 'package-card';
    card.innerHTML = `
      <div class="package-card__icon" data-icon></div>
      <div class="package-card__info">
        <div class="package-card__device"></div>
        <div class="package-card__name"></div>
        <div class="package-card__pkg"></div>
        <div class="package-card__chips"></div>
      </div>
      <div class="card-actions">
        <button class="card-btn card-btn--more" aria-label="${I18N.t('act_more')}">${SVG_MORE}</button>
      </div>`;
    card.querySelector('.package-card__name').textContent = pkg.name;
    card.querySelector('.package-card__pkg').textContent = pkg.clean;

    // Dim text ABOVE the name (same slot/style as the device model): the device
    // name for device packages, or the spoof type for cpu_only / blocked.
    const devEl = card.querySelector('.package-card__device');
    let aboveText = '';
    if (pkg.type === 'device')        aboveText = pkg.deviceName || '';
    else if (pkg.type === 'cpu_only') aboveText = I18N.t('pkgtype_cpu_only');   // "CPU Spoof"
    else if (pkg.type === 'blocked')  aboveText = I18N.t('pkgtype_blocked');    // "Block CPU Spoof"
    else if (pkg.type === 'environment') aboveText = I18N.t('env_profile');
    else if (pkg.type === 'catalog') aboveText = I18N.t('catalog_available');
    if (aboveText) devEl.textContent = aboveText;
    else devEl.remove();

    // chips: tags + installed (type now shown above the name, not as a chip)
    const chips = card.querySelector('.package-card__chips');
    if(pkg.type==='catalog')chips.appendChild(chip('chip--tweak',I18N.t('catalog_inactive')));
    if (pkg.with_cpu)    chips.appendChild(chip('chip--withcpu', pkg.cpuModel ? COPG.cpuModelName(pkg.cpuModel) : I18N.t('tag_withcpu')));
    if (pkg.blocked)     chips.appendChild(chip('chip--blocked', I18N.t('tag_block')));
    if (pkg.cow)         chips.appendChild(chip('chip--cow', I18N.t('tag_cow')));
    // tweak tags — muted shared style so they read as a group, not as loud as spoof chips
    if (pkg.dnd)         chips.appendChild(chip('chip--tweak', I18N.t('tag_dnd')));
    if (pkg.dab)         chips.appendChild(chip('chip--tweak', I18N.t('tag_dab')));
    if (pkg.kso)         chips.appendChild(chip('chip--tweak', I18N.t('tag_kso')));
    if (pkg.nolog)       chips.appendChild(chip('chip--tweak', I18N.t('tag_nolog')));
    if (set.has(pkg.clean)) chips.appendChild(chip('chip--installed', I18N.t('badge_installed')));
    for(const [key,label] of [['sim','env_sim'],['location','env_location'],['region','env_region']]) {
      if(pkg.environment?.[key]?.enabled)chips.appendChild(chip('chip--tweak',I18N.t(label)));
    }
    if(pkg.type==='environment'&&!['sim','location','region'].some(k=>pkg.environment?.[k]?.enabled))chips.appendChild(chip('chip--tweak',I18N.t('env_off')));

    // lazy icon
    if (window.Icons) Icons.load(card.querySelector('[data-icon]'), pkg.clean, pkg.name);

    const removeEntry = () => Modals.confirmDelete(
      I18N.t('confirm_del_package_title'),
      `${pkg.name}\n${pkg.clean}`,
      async () => { COPG.deletePackage(pkg.clean, pkg.type, pkg.deviceKey); await persistAndRefresh(I18N.t('toast_package_deleted')); }
    );
    card.querySelector('.card-btn--more').addEventListener('click', e => {
      e.stopPropagation(); spawnRipple(e, card);
      AppActions.open(pkg, { installed: set.has(pkg.clean), onEdit: () => openPackageEditor(pkg), onRemove: pkg.type === 'catalog' ? null : removeEntry });
    });
    card.addEventListener('click', e => { spawnRipple(e, card); openPackageEditor(pkg); });
    fragment.appendChild(card);
    }
    list.appendChild(fragment);
    // A fast tab change can happen while the remaining batches are queued.
    if (!libraryVisible('packages')) LibraryPanels.syncFocus();
    if (cursor < rows.length) requestAnimationFrame(appendBatch);
    else list.setAttribute('aria-busy', 'false');
  }
  requestAnimationFrame(appendBatch);
}

/* ─── Persist + refresh both lists + banner ─── */
async function persistAndRefresh(successMsg) {
  try {
    if (window.logEvent) logEvent('Saving COPG.json / list.json…', 'info');
    const res = await COPG.save();
    renderDevices();
    renderPackages();
    if (typeof updateStats === 'function') updateStats();
    updatePreviewBanner();
    if (res && res.preview) {
      showToast(I18N.t('toast_preview_only'));
      if (window.logEvent) logEvent('Preview mode — not written to device.', 'warn');
    } else {
      if (successMsg) showToast(successMsg);
      if (window.logEvent) logEvent('Saved to /data/adb/modules/COPG (' + COPG.listDevices().length + ' devices, ' + COPG.listPackages().length + ' packages).', 'success');
    }
  } catch (err) {
    showToast(I18N.t('toast_save_failed'));
    console.error('save failed:', err);
  }
}

/* ─── Preview banner (no bridge) ─── */
function updatePreviewBanner() {
  const banner = $('#previewBanner');
  if (!banner) return;
  const show = !COPG.hasBridge() && COPG.previewUnsaved;
  banner.classList.toggle('visible', show);
}

/* ─── Sort sheet (built dynamically, reused for devices & packages) ─── */
document.body.insertAdjacentHTML('beforeend', `
  <div class="bottom-sheet" id="sortSheet" role="dialog" aria-modal="true" aria-label="Sort">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <span class="sheet-header__title" data-i18n="sort_title">Sort by</span>
      <button class="sheet-header__close" id="sortClose" aria-label="Close">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="sheet-body" id="sortSheetBody"></div>
  </div>`);
$('#sortClose')?.addEventListener('click', () => closeAllSheets());

function openSortSheet(ctx) {
  if (!SORT_OPTS[ctx]) return;          // ignore stray callers (e.g. other sheets' sort buttons)
  const body = $('#sortSheetBody');
  const cur = ctx === 'devices' ? LibQuery.devSort : LibQuery.pkgSort;
  body.innerHTML = '';
  SORT_OPTS[ctx].forEach(([val, key]) => {
    const row = document.createElement('div');
    row.className = 'sheet-option' + (val === cur ? ' selected' : '');
    row.innerHTML =
      `<div class="sheet-option__icon">${SVG_SORT}</div>` +
      `<span class="sheet-option__label">${I18N.t(key)}</span>` +
      `<svg class="sheet-option__check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    row.addEventListener('click', () => {
      if (ctx === 'devices') LibQuery.devSort = val; else LibQuery.pkgSort = val;
      updateSortLabels();
      ctx === 'devices' ? renderDevices() : renderPackages();
      closeAllSheets();
    });
    body.appendChild(row);
  });
  openSheet('sortSheet');
}

function updateSortLabels() {
  const dl = document.querySelector('#libDevices .lib-sort__label');
  const pl = document.querySelector('#libPackages .lib-sort__label');
  const find = (ctx, val) => (SORT_OPTS[ctx].find(o => o[0] === val) || [])[1];
  if (dl) dl.textContent = I18N.t(find('devices', LibQuery.devSort));
  if (pl) pl.textContent = I18N.t(find('packages', LibQuery.pkgSort));
}

/* ─── Controls (sort pill + package filter chips), injected per panel ─── */
function buildControls() {
  const sortPill = ctx => `
    <button class="lib-sort" data-sort-ctx="${ctx}" type="button">
      ${SVG_SORT}<span class="lib-sort__label"></span>
    </button>`;

  // Wrap the search row + sort/filter controls in one sticky header so BOTH stay
  // pinned while the list scrolls (the wrapper carries the solid background).
  const wrapHead = (panelSel, ctx, filtersHTML = '') => {
    const search = document.querySelector(`${panelSel} .lib-searchrow`);
    if (!search || document.querySelector(`${panelSel} .lib-controls`)) return;
    search.insertAdjacentHTML('afterend', `<div class="lib-controls">${sortPill(ctx)}${filtersHTML}</div>`);
    const controls = search.nextElementSibling;
    const head = document.createElement('div');
    head.className = 'lib-stickyhead';
    search.parentNode.insertBefore(head, search);
    head.appendChild(search);
    head.appendChild(controls);
  };
  wrapHead('#libDevices', 'devices');
  wrapHead('#libPackages', 'packages', `
        <div class="lib-filters">
          <button class="fchip active" data-filter="all" data-i18n="filter_all">All</button>
          <button class="fchip" data-filter="installed" data-i18n="filter_installed">Installed</button>
          <button class="fchip" data-filter="blocked" data-i18n="filter_blocked">Blocked</button>
          <button class="fchip" data-filter="cpu_only" data-i18n="filter_cpu_only">CPU</button>
        </div>`);

  // scope to the Library panels only — the App Picker has its own .lib-sort (#apSort)
  $$('#pageLibrary .lib-sort').forEach(btn => btn.addEventListener('click', e => {
    spawnRipple(e, btn); openSortSheet(btn.dataset.sortCtx);
  }));
  $$('#libPackages .fchip').forEach(btn => btn.addEventListener('click', e => {
    spawnRipple(e, btn);
    LibQuery.pkgFilter = btn.dataset.filter;
    $$('#libPackages .fchip').forEach(b => b.classList.toggle('active', b === btn));
    renderPackages();
  }));
  updateSortLabels();
}

/* ─── Swipe between Devices / Packages ─── */
function wireSwipe() {
  const area = document.querySelector('#pageLibrary .scroll-area');
  if (!area) return;
  let x0 = 0, y0 = 0, t0 = 0, tracking = false;
  area.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { tracking = false; return; }
    // don't hijack horizontal scrolls of the filter/sort row or the search row
    if (e.target.closest('.lib-controls') || e.target.closest('.lib-searchrow')) { tracking = false; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); tracking = true;
  }, { passive: true });
  area.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0, dt = Date.now() - t0;
    if (dt > 600) return;
    // require a deliberate, dominantly-horizontal swipe (bigger threshold so
    // it won't fire by accident while scrolling the filter chips)
    if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2) return;
    if (dx < 0 && State.activeLibTab === 'devices') switchLibTab('packages');
    else if (dx > 0 && State.activeLibTab === 'packages') switchLibTab('devices');
  }, { passive: true });
}

/* ─── Add buttons ─── */
$('#addDeviceBtn')?.addEventListener('click', e => { spawnRipple(e, e.currentTarget); Modals.openDevice(null); });
$('#addPackageBtn')?.addEventListener('click', e => { spawnRipple(e, e.currentTarget); Modals.openPackage(null); });

/* ─── Search inputs ─── */
let deviceSearchTimer;
$('#deviceSearch')?.addEventListener('input', e => { LibQuery.devices = e.target.value; clearTimeout(deviceSearchTimer); deviceSearchTimer = setTimeout(renderDevices, 100); });
let packageSearchTimer;
$('#packageSearch')?.addEventListener('input', e => { LibQuery.packages = e.target.value; clearTimeout(packageSearchTimer); packageSearchTimer = setTimeout(renderPackages, 100); });

/* expose refresh so modals can call after saving */
window.LibRefresh = persistAndRefresh;

/* initial setup + paint */
buildControls();
LibraryPanels.activate(State.activeLibTab);
wireSwipe();
renderDevices();
renderPackages();
updatePreviewBanner();
