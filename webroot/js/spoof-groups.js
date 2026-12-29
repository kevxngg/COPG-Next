/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   spoof-groups.js — Option groups + filter of the package editor
   Moves the toggle rows of #pfToggles into titled groups (processor and GPU, screen
   and performance, identifiers…). A closed group says in one line what it has on, so
   nothing needs to be opened to know it. A filter narrows the rows by label. Rows keep
   their ids and listeners, so modals.js logic (setType, sub-rows, save) is unchanged.
   Also paints the two rows on top: the app and the device it is seen as.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const val = id => byId(id).value.trim();
  /* Each entry: [toggle row id, ...ids of the sub-rows that belong to it] */
  const GROUPS = [
    { key: 'chip', label: 'de_chip', icon: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>', rows: [['pfWithCpuRow', 'pfCpuRow'], ['pfGpuRow', 'pfGpuSub'], ['pfSysfsRow'], ['pfBlockRow']] },
    { key: 'screen', label: 'pk_screen', icon: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="m12 13 4-5"/>', rows: [['pfScaleRow', 'pfScaleSub'], ['pfScreenRow', 'pfScreenSub'], ['pfGamemodeRow'], ['pfNothermalRow'], ['pfRamRow', 'pfRamSub'], ['pfHdrRow']] },
    { key: 'ids', label: 'de_ids', icon: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3.5 15h16"/>', rows: [['pfAidRow', 'pfAidExactField'], ['pfBootidRow', 'pfBootidSub'], ['pfGsfRow', 'pfGsfSub'], ['pfGaidRow', 'pfGaidSub'], ['pfDrmRow', 'pfDrmSub'], ['pfTelRow', 'pfTelSub'], ['pfMacRow', 'pfMacSub']] },
    { key: 'net', label: 'grp_net', icon: '<path d="M5 20v-4M10 20v-8M15 20V8M20 20V4"/>', rows: [['pfCellRow', 'pfCellSub'], ['pfProxyRow', 'pfProxySub'], ['pfHidevpnRow']] },
    { key: 'sys', label: 'grp_sys', icon: '<path d="M5 17a7 7 0 0 1 14 0z"/><path d="m8 10-2-3M16 10l2-3M9.5 14v.01M14.5 14v.01"/>', rows: [['pfCowRow'], ['pfHidedevRow'], ['pfMockRow'], ['pfPlaysrcRow'], ['pfAllowssRow']] },
    { key: 'tweaks', label: 'pkg_sec_tweaks', icon: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', rows: [['pfDndRow'], ['pfDabRow'], ['pfKsoRow'], ['pfNologRow']] },
  ];
  /* Rows whose value says more than their name. */
  const VALUE = {
    pfWithCpuRow: () => COPG.cpuShort(byId('pfCpuModel').dataset.cpuKey || 'sd8elite'),
    pfGpuRow: () => byId('pfGpuModelText').textContent,
    pfScreenRow: () => [val('pfTwRefresh') && val('pfTwRefresh') + ' Hz', val('pfTwDpi') && val('pfTwDpi') + ' DPI'].filter(Boolean).join(' · '),
    pfScaleRow: () => val('pfTwScale') && I18N.t('gs_short').replace('{n}', val('pfTwScale')),
    pfRamRow: () => val('pfTwRam') && val('pfTwRam') + ' GB RAM',
  };
  const svg = (d, cls = '', size = 20) => `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const fold = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const byId = id => document.getElementById(id);
  let query = '';
  const groups = [];   // { el, sum, rows:[{row, subs:[]}] }

  function build() {
    const head = byId('pfSpoofHead');
    if (groups.length || !head) return;
    const filter = document.createElement('label');
    filter.className = 'tfilter';
    filter.innerHTML = `${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', '', 16)}<input type="search" id="pfFilter" autocomplete="off" data-i18n-attr="placeholder:grp_filter,aria-label:grp_filter">`;
    const panel = document.createElement('div');
    panel.className = 'egroups';
    head.after(filter, panel);
    for (const g of GROUPS) {
      const el = document.createElement('section');
      el.className = 'egroup'; el.dataset.group = g.key;
      el.innerHTML = `<button type="button" class="egroup__head" aria-expanded="false" aria-controls="pkBody_${g.key}"><span class="egroup__icon">${svg(g.icon)}</span><span class="egroup__text"><span class="egroup__title" data-i18n="${g.label}"></span><span class="egroup__sum"></span></span>${svg('<polyline points="6 9 12 15 18 9"/>', 'egroup__chev', 18)}</button><div class="egroup__body egroup__body--rows" id="pkBody_${g.key}" hidden></div>`;
      const body = el.querySelector('.egroup__body'), rows = [];
      for (const [rowId, ...subIds] of g.rows) {
        const row = byId(rowId); if (!row) continue;
        const subs = subIds.map(byId).filter(Boolean);
        body.append(row, ...subs);
        rows.push({ row, subs });
      }
      panel.append(el);
      groups.push({ el, sum: el.querySelector('.egroup__sum'), rows });
    }
    const form = byId('packageForm');
    form.querySelectorAll('.egroup').forEach(el => el.querySelector('.egroup__head').addEventListener('click', () => {
      if (el.dataset.group === 'app' && !val('pfPackage')) byId('pfPickBtn').click();   // nothing chosen yet: straight to the list of apps
      else DeviceEditor.setOpen(el, !el.classList.contains('is-open'));
    }));
    byId('pfFilter').addEventListener('input', e => {
      query = fold(e.target.value.trim());
      refresh();
      groups.forEach(g => DeviceEditor.setOpen(g.el, !!query && !g.el.hidden));
    });
    for (const type of ['change', 'input']) form.addEventListener(type, () => refresh());
    // type switch and generated values: after modals.js has applied them
    form.addEventListener('click', e => { if (e.target.closest('.seg, .field__gen')) setTimeout(refresh); });
    byId('pfPackage').addEventListener('change', paintApp);
    if (w.I18N) I18N.apply(byId('pfToggles'));
  }

  const visible = el => el.style.display !== 'none';
  const labelOf = row => row.querySelector('.trow__label > span')?.textContent.trim() || '';

  /* Which rows match the filter, and what each group has on. */
  function refresh() {
    for (const g of groups) {
      const on = [];
      let shown = 0;
      for (const { row, subs } of g.rows) {
        const match = !query || fold(labelOf(row)).includes(query);
        row.classList.toggle('is-filtered', !match);
        subs.forEach(s => s.classList.toggle('is-filtered', !match));
        const cpuOnly = !visible(row) && row.id === 'pfWithCpuRow' && visible(byId('pfCpuRow'));   // the "CPU" type has no switch, only the model
        if (match && (visible(row) || cpuOnly)) shown++;
        if (cpuOnly || (visible(row) && row.querySelector('input[type="checkbox"]').checked)) on.push((VALUE[row.id] && VALUE[row.id]()) || labelOf(row));
      }
      g.sum.textContent = on.join(' · ') || I18N.t('dp_same');
      g.sum.classList.toggle('is-on', on.length > 0);
      if (query && shown && g.el.hidden) DeviceEditor.setOpen(g.el, true);
      g.el.hidden = !shown;
    }
    paintHead();
  }

  /* ─── The app and its device ─── */
  function paintHead() {
    const pkg = val('pfPackage');
    byId('pkAppName').textContent = val('pfName') || pkg || I18N.t('pk_pick_app');
    byId('pkAppId').textContent = [pkg, byId('packageForm').dataset.kind].filter(Boolean).join(' · ');
    const key = byId('pfDevice').dataset.deviceKey || '', photo = byId('pkDevicePhoto');
    if (photo.dataset.key === key) return;
    photo.dataset.key = key;
    const dev = key && COPG.listDevices().find(d => d.pkgKey === key);
    byId('pkDeviceChip').textContent = dev ? COPG.chipName(dev.props) || (dev.model === '—' ? '' : dev.model) : '';
    photo.className = 'pk-photo'; photo.innerHTML = svg('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>');
    if (dev && w.DeviceArt) DeviceArt.attach(photo, dev, { width: 40, height: 48 });
  }
  function paintApp() {
    const old = byId('pkAppIcon'), icon = old.cloneNode(false), pkg = val('pfPackage');
    if (w.Icons && Icons.release) Icons.release(old.parentNode);
    delete icon.dataset.pkg;
    old.replaceWith(icon);
    if (pkg && w.Icons) Icons.load(icon, pkg, val('pfName') || pkg);
    else icon.innerHTML = svg('<path d="M12 5v14M5 12h14"/>');
  }

  /* Editor opened: no filter, everything closed; a new entry starts by choosing its app. */
  function reset(isNew) {
    byId('pfFilter').value = ''; query = '';
    byId('packageForm').querySelectorAll('.egroup').forEach(el => DeviceEditor.setOpen(el, !!isNew && el.dataset.group === 'app'));
    byId('packageForm').querySelector('.edit-scroll').scrollTop = 0;
    refresh(); paintApp();
  }

  w.SpoofGroups = { refresh, reset, paintApp };
  build();
})(window);
