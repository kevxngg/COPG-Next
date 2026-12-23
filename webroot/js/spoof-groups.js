/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   spoof-groups.js — Collapsible groups + filter for the package editor
   Moves the existing toggle rows of #pfToggles into titled groups
   (Identifiers, Hardware, SIM & network, System, App, Tweaks). Each group
   shows how many of its options are on and opens by itself when it has any.
   A filter field narrows rows by label. Rows keep their ids and listeners,
   so modals.js logic (setType, sub-row reveals, save) is unchanged.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  /* Each entry: [toggle row id, ...ids of the sub-rows that belong to it] */
  const GROUPS = [
    { key: 'ids', label: 'grp_ids', rows: [['pfAidRow', 'pfAidExactField'], ['pfBootidRow', 'pfBootidSub'], ['pfGsfRow', 'pfGsfSub'], ['pfGaidRow', 'pfGaidSub'], ['pfDrmRow', 'pfDrmSub'], ['pfTelRow', 'pfTelSub'], ['pfMacRow', 'pfMacSub']] },
    { key: 'hw', label: 'grp_hw', rows: [['pfWithCpuRow', 'pfCpuRow'], ['pfGpuRow', 'pfGpuSub'], ['pfSysfsRow'], ['pfScreenRow', 'pfScreenSub'], ['pfHdrRow'], ['pfRamRow', 'pfRamSub'], ['pfNothermalRow'], ['pfGamemodeRow'], ['pfBlockRow']] },
    { key: 'net', label: 'grp_net', rows: [['pfCellRow', 'pfCellSub'], ['pfProxyRow', 'pfProxySub'], ['pfHidevpnRow']] },
    { key: 'sys', label: 'grp_sys', rows: [['pfCowRow'], ['pfHidedevRow'], ['pfMockRow']] },
    { key: 'app', label: 'grp_app', rows: [['pfPlaysrcRow'], ['pfAllowssRow']] },
    { key: 'tweaks', label: 'pkg_sec_tweaks', rows: [['pfDndRow'], ['pfDabRow'], ['pfKsoRow'], ['pfNologRow']] },
  ];
  const CHEVRON = '<svg class="tgroup__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
  const fold = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const byId = id => document.getElementById(id);
  let built = false, query = '';
  const groups = [];   // { key, el, body, count, rows:[{row, subs:[]}] }

  function build() {
    const box = byId('pfToggles'), head = byId('pfSpoofHead');
    if (built || !box || !head) return;
    built = true;
    box.classList.add('toggles--grouped');
    const filter = document.createElement('label');
    filter.className = 'tfilter';
    filter.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="pfFilter" autocomplete="off" spellcheck="false" data-i18n-attr="placeholder:grp_filter, aria-label:grp_filter">';
    head.after(filter);
    let anchor = filter;
    for (const g of GROUPS) {
      const el = document.createElement('div');
      el.className = 'tgroup'; el.dataset.group = g.key;
      el.innerHTML = `<button type="button" class="tgroup__head" aria-expanded="false"><span class="tgroup__title" data-i18n="${g.label}"></span><span class="tgroup__count" hidden></span>${CHEVRON}</button><div class="tgroup__body" hidden></div>`;
      const body = el.querySelector('.tgroup__body');
      const rows = [];
      for (const [rowId, ...subIds] of g.rows) {
        const row = byId(rowId); if (!row) continue;
        body.appendChild(row);
        const subs = subIds.map(byId).filter(Boolean);
        subs.forEach(s => body.appendChild(s));
        rows.push({ row, subs });
      }
      anchor.after(el); anchor = el;
      const entry = { key: g.key, el, body, count: el.querySelector('.tgroup__count'), rows, open: false };
      el.querySelector('.tgroup__head').addEventListener('click', () => setOpen(entry, !entry.open, true));
      groups.push(entry);
    }
    filter.querySelector('input').addEventListener('input', e => { query = fold(e.target.value.trim()); refresh(); });
    box.addEventListener('change', () => refresh(false));
    // type switch (device / cpu only / blocked) shows or hides rows → recount after modals.js runs
    byId('pfType')?.addEventListener('click', () => setTimeout(() => refresh(false)));
    if (w.I18N) I18N.apply(box);
    const modal = byId('packageModal');
    if (modal) new MutationObserver(() => { if (modal.classList.contains('open')) reset(); })
      .observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  function setOpen(g, open, user) {
    g.open = open;
    g.body.hidden = !open;
    g.el.classList.toggle('is-open', open);
    g.el.querySelector('.tgroup__head').setAttribute('aria-expanded', String(open));
    if (user) g.userSet = true;
  }
  const visible = el => el.style.display !== 'none';
  const labelOf = row => fold(row.querySelector('.trow__label')?.textContent || row.textContent);

  /* Recount and re-filter. `auto` re-applies "open groups that have active options". */
  function refresh(auto) {
    for (const g of groups) {
      let on = 0, shown = 0;
      for (const { row, subs } of g.rows) {
        const cb = row.querySelector('input[type="checkbox"]');
        if (visible(row) && cb && cb.checked) on++;
        const match = !query || labelOf(row).includes(query);
        row.classList.toggle('is-filtered', !match);
        subs.forEach(s => s.classList.toggle('is-filtered', !match));
        if (match && visible(row)) shown++;
      }
      g.count.hidden = !on; g.count.textContent = on;
      g.el.hidden = !shown;
      if (query) setOpen(g, shown > 0, false);
      else if (auto) setOpen(g, on > 0, false);
    }
  }
  /* Editor opened: clear the filter, then open only the groups in use. */
  function reset() {
    const input = byId('pfFilter'); if (input) input.value = '';
    query = '';
    refresh(true);
  }

  w.SpoofGroups = { build, refresh, reset };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})(window);
