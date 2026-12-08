/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   gpupicker.js — "Choose a GPU" bottom-sheet
   Same look as cpupicker.js: search + tappable rows (GPU avatar, GPU name,
   the chip it ships in below), current selection marked. Models come from
   COPG.getGpuModels() (GPU/manifest.json, or the built-in list in preview).
   window.GpuPicker.open(currentKey, cb) → cb({key, name})
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const GPU_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="2.5"/><circle cx="16" cy="12" r="2.5"/><path d="M6 18v2M18 18v2"/></svg>';
  const CHECK_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  document.body.insertAdjacentHTML('beforeend', `
    <div class="bottom-sheet sheet--picker" id="gpuPickerSheet" role="dialog" aria-modal="true" aria-label="GPU models">
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <span class="sheet-header__title" data-i18n="gpupicker_title">GPU models</span>
        <button class="sheet-header__close" id="gpClose" data-i18n-attr="aria-label:btn_close" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="picker-searchrow">
        <div class="picker-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="search" id="gpSearch" autocomplete="off" data-i18n-attr="placeholder:gpupicker_search" placeholder="Search GPUs…" />
        </div>
      </div>
      <div class="picker-body">
        <div class="picker-list" id="gpList"></div>
        <div class="picker-empty" id="gpEmpty" hidden><span id="gpEmptyMsg"></span></div>
      </div>
    </div>`);

  const $g = s => document.querySelector(s);
  const overlay = () => document.getElementById('sheetOverlay');
  const sheet = () => document.getElementById('gpuPickerSheet');
  /* "Adreno 840 (Snapdragon 8 Elite Gen 5)" → ["Adreno 840", "Snapdragon 8 Elite Gen 5"] */
  const parts = name => { const m = /^(.*?)\s*\((.+)\)\s*$/.exec(name || ''); return m ? [m[1], m[2]] : [name || '', '']; };

  let cb = null, rows = [], query = '', selectedKey = '';

  function close() {
    const s = sheet();
    if (s) { s.classList.remove('open'); s.style.transition = ''; s.style.transform = ''; }
    if (![...document.querySelectorAll('.bottom-sheet.open')].length) overlay()?.classList.remove('visible');
  }
  $g('#gpClose').addEventListener('click', close);

  function empty(msg) { $g('#gpEmptyMsg').textContent = msg || ''; $g('#gpEmpty').hidden = !msg; }

  async function render() {
    const list = $g('#gpList');
    list.replaceChildren(); rows = [];
    const models = (w.COPG && COPG.getGpuModels) ? await COPG.getGpuModels() : [];
    if (!models.length) { empty(I18N.t('gpupicker_empty')); return; }
    empty('');
    const frag = document.createDocumentFragment();
    for (const m of models) {
      const [gpu, soc] = parts(m.name);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'app-row dev-row';
      row.dataset.key = m.key;
      row.classList.toggle('is-selected', m.key === selectedKey);
      row.setAttribute('aria-pressed', String(m.key === selectedKey));
      row.innerHTML =
        `<span class="app-row__icon dev-row__avatar">${GPU_SVG}</span>` +
        `<span class="app-row__text"><span class="app-row__label"></span><span class="app-row__pkg"></span></span>` +
        `<span class="dev-row__check">${CHECK_SVG}</span>`;
      row.querySelector('.app-row__label').textContent = gpu;
      row.querySelector('.app-row__pkg').textContent = soc || m.key;
      row.addEventListener('click', () => { const fn = cb; cb = null; close(); if (fn) fn({ key: m.key, name: m.name }); });
      frag.appendChild(row);
      rows.push({ el: row, search: (m.name + ' ' + m.key).toLowerCase() });
    }
    list.appendChild(frag);
    applyView();
    list.querySelector('.is-selected')?.scrollIntoView({ block: 'center' });
  }

  function applyView() {
    let visible = 0;
    for (const r of rows) { const show = !query || r.search.includes(query); r.el.style.display = show ? '' : 'none'; if (show) visible++; }
    empty(rows.length && !visible ? I18N.t('gpupicker_none') : '');
  }
  $g('#gpSearch').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); applyView(); });

  function open(currentKey, callback) {
    cb = callback || null;
    selectedKey = currentKey || '';
    query = ''; $g('#gpSearch').value = '';
    if (w.I18N) I18N.apply(sheet());
    overlay()?.classList.add('visible');
    const s = sheet();
    if (s) { s.style.transition = ''; s.style.transform = ''; s.classList.remove('open'); }
    render();
    requestAnimationFrame(() => s && s.classList.add('open'));
  }

  w.GpuPicker = { open, parts };
})(window);
