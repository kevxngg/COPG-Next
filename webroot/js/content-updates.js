/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   content-updates.js — "New content available" card on Home
   A few seconds after the WebUI opens (if allowed in Settings), compare the
   published repo with this phone: new device profiles, catalog games, phone
   photos, CPU and GPU models, plus profiles the repo corrected or retired.
   Tapping the card opens a sheet that lists every item by name; corrected and
   retired profiles have a checkbox so the user picks which ones change. After
   Update the same sheet lists what was actually done.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function () {
  const KEY_AUTO = 'copg-content-auto';           // '0' = off (default on)
  const KEY_LAST = 'copg-content-last';           // last check that found nothing new (ms)
  const KEY_DISMISSED = 'copg-content-dismissed'; // signature the user said "Not now" to
  const KEY_DECLINED = 'copg-content-declined';   // corrections/retirements the user unticked
  const MIN_INTERVAL = 10 * 60 * 1000;
  const START_DELAY = 2500;
  const KINDS = ['updates', 'removals', 'devices', 'games', 'photos', 'cpus', 'gpus'];
  const OPTIONAL = new Set(['updates', 'removals']);   // each item needs the user's tick
  let pending = null, busy = false;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  const autoOn = () => store.get(KEY_AUTO) !== '0';
  // A correction is identified with its version, so a newer fix is offered again.
  const itemId = (kind, x) => kind === 'updates' ? 'v:' + x.key + ':' + x.version : 'r:' + x.key;
  const declined = () => { try { const a = JSON.parse(store.get(KEY_DECLINED) || '[]'); return new Set(Array.isArray(a) ? a : []); } catch (_) { return new Set(); } };
  function dropDeclined(d) {
    const no = declined();
    for (const kind of OPTIONAL) {
      const before = (d[kind] || []).length;
      d[kind] = (d[kind] || []).filter(x => !no.has(itemId(kind, x)));
      d.total -= before - d[kind].length;
    }
  }
  const el = id => document.getElementById(id);
  const t = k => I18N.t(k);

  const SVG = {
    devices: '<rect x="7" y="2" width="10" height="20" rx="2.5"/><line x1="11" y1="18" x2="13" y2="18"/>',
    games: '<rect x="2" y="7" width="20" height="11" rx="5"/><line x1="7" y1="11" x2="7" y2="14"/><line x1="5.5" y1="12.5" x2="8.5" y2="12.5"/><circle cx="16" cy="11.5" r=".9" fill="currentColor"/><circle cx="18" cy="13.5" r=".9" fill="currentColor"/>',
    photos: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
    cpus: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
    gpus: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="17" cy="12" r="1.6"/><path d="M5 18v3M9 18v3"/>',
    updates: '<path d="M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2"/><polyline points="21 3 21 8 16 8"/><polyline points="3 21 3 16 8 16"/>',
    removals: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  };
  const icon = (name, size = 18, w = 1.8) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[name]}</svg>`;

  document.body.insertAdjacentHTML('beforeend', `
    <div class="bottom-sheet sheet--updates" id="updatesSheet" role="dialog" aria-modal="true" aria-labelledby="updatesTitle">
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <span class="sheet-header__title" id="updatesTitle"></span>
        <button type="button" class="sheet-header__close" id="updatesClose" aria-label="Close">${icon('close', 14, 2.5)}</button>
      </div>
      <div class="sheet-body">
        <p class="cu-intro" id="updatesIntro"></p>
        <div id="updatesList"></div>
        <button type="button" class="btn btn--primary cu-action" id="updatesAction"></button>
      </div>
    </div>`);

  function count(kind, n) {
    return t(`upd_${kind}_${n === 1 ? 'one' : 'other'}`).replace('{n}', n);
  }
  function summary(d) {
    return KINDS.map(k => [k, (d[k] || []).length]).filter(([, n]) => n > 0)
      .map(([k, n]) => count(k, n)).join(' · ');
  }
  /* Names for each kind, from a diff (objects) or an apply result (strings). */
  function namesOf(d, kind) {
    return (d[kind] || []).map(x => typeof x === 'string' ? x : (x.name || x.package || x.key || '')).filter(Boolean);
  }

  /* Build the grouped list with DOM nodes: names come from the repo, never as HTML. */
  function fillList(d, done) {
    const list = el('updatesList');
    list.replaceChildren();
    if (!done && [...OPTIONAL].some(k => (d[k] || []).length)) {
      const hint = document.createElement('p');
      hint.className = 'cu-hint';
      hint.textContent = t('upd_optional_hint');
      list.append(hint);
    }
    for (const kind of KINDS) {
      const names = namesOf(d, kind);
      if (!names.length) continue;
      const pick = !done && OPTIONAL.has(kind);
      const group = document.createElement('section');
      group.className = 'cu-group';
      const head = document.createElement('div');
      head.className = 'cu-group__head';
      head.innerHTML = `<span class="cu-group__icon">${icon(kind)}</span>`;
      const label = document.createElement('span');
      label.className = 'cu-group__label';
      label.textContent = t('upd_group_' + kind + (done && OPTIONAL.has(kind) ? '_done' : ''));
      const n = document.createElement('span');
      n.className = 'cu-group__count';
      n.textContent = names.length;
      head.append(label, n);
      const ul = document.createElement('ul');
      ul.className = 'cu-items';
      names.forEach((name, i) => {
        const li = document.createElement('li');
        li.className = 'cu-item' + (done ? ' cu-item--done' : '');
        if (done) li.insertAdjacentHTML('afterbegin', `<span class="cu-item__check">${icon('check', 14, 2.6)}</span>`);
        const s = document.createElement('span');
        s.className = 'cu-item__name';
        s.textContent = name;
        s.title = name;
        if (pick) {
          const item = d[kind][i];
          const box = document.createElement('label');
          box.className = 'cu-pick';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = true;
          cb.dataset.kind = kind;
          cb.dataset.key = item.key;
          const text = document.createElement('span');
          text.className = 'cu-pick__text';
          text.append(s);
          if (Array.isArray(item.fields) && item.fields.length) {
            const f = document.createElement('span');
            f.className = 'cu-item__fields';
            f.textContent = item.fields.join(' · ');
            text.append(f);
          }
          box.append(cb, text);
          li.append(box);
        } else li.append(s);
        ul.append(li);
      });
      group.append(head, ul);
      list.append(group);
    }
  }

  function showPending() {
    if (!pending) return;
    el('updatesTitle').textContent = t('upd_title');
    el('updatesIntro').textContent = t('upd_sheet_intro');
    fillList(pending.diff, false);
    const btn = el('updatesAction');
    btn.textContent = t('upd_btn');
    btn.onclick = apply;
    openSheet('updatesSheet');
  }

  function showDone(res) {
    el('updatesTitle').textContent = t('upd_done_title');
    el('updatesIntro').textContent = res.total ? t('upd_done_intro') : t('upd_none');
    fillList(res, true);
    const btn = el('updatesAction');
    btn.textContent = t('upd_ok');
    btn.onclick = () => closeSheet('updatesSheet');
  }

  function render() {
    const box = el('contentUpdate');
    if (!box) return;
    const d = pending && pending.diff;
    const show = !!(d && d.total > 0 && store.get(KEY_DISMISSED) !== d.signature);
    box.hidden = !show;
    if (show) el('contentUpdateList').textContent = summary(d);
  }

  /* Returns 'found', 'none', 'fail' or 'skip' (so Settings → Check now can say what happened). */
  async function check(force) {
    if (busy || !window.COPG || !COPG.checkRemoteContent) return 'skip';
    if (!force && !autoOn()) return 'skip';
    // A check that found nothing isn't repeated for a few minutes; news keeps showing each open.
    const last = +store.get(KEY_LAST) || 0;
    if (!force && Date.now() - last < MIN_INTERVAL) return 'skip';
    busy = true;
    let result = 'fail';
    try {
      pending = await COPG.checkRemoteContent();
      dropDeclined(pending.diff);
      store.set(KEY_LAST, pending.diff.total ? '0' : String(Date.now()));
      result = pending.diff.total ? 'found' : 'none';
      if (window.logEvent) logEvent('Content check: ' + (pending.diff.total ? summary(pending.diff) : 'nothing new'), 'info');
    } catch (e) {
      pending = null;                               // offline or GitHub unreachable: stay quiet
    } finally { busy = false; }
    render();
    return result;
  }

  // Settings → Check now: look right away, even inside the 10-minute pause or with
  // automatic checks off, and open the list when something is new.
  async function checkNow() {
    const row = el('contentCheckNowRow'), hint = el('contentCheckNowHint');
    if (!row || row.getAttribute('aria-busy') === 'true') return;
    row.setAttribute('aria-busy', 'true');
    if (hint) hint.textContent = t('upd_checking');
    let result = 'fail';
    try { result = await check(true); }
    finally {
      row.removeAttribute('aria-busy');
      if (hint) hint.textContent = t('set_content_now_hint');
    }
    if (result === 'found') showPending();
    else if (result === 'none') showToast(t('upd_uptodate'));
    else if (result === 'fail') showToast(t('upd_fail'));
  }

  function repaint() {
    if (typeof renderDevices === 'function') renderDevices();
    if (typeof renderPackages === 'function') renderPackages();
    if (typeof updateStats === 'function') updateStats();
    if (window.COPG && COPG.getGpuModels) COPG.getGpuModels();
    if (window.COPG && COPG.getCpuModels) COPG.getCpuModels();
  }

  async function apply() {
    if (!pending || busy) return;
    const btn = el('updatesAction');
    busy = true; btn.disabled = true;
    btn.textContent = t('upd_busy');
    let res = null;
    try {
      // Corrected / retired profiles: only the ones still ticked in the sheet.
      const ticked = kind => new Set([...document.querySelectorAll(`#updatesList input[data-kind="${kind}"]`)]
        .filter(cb => cb.checked).map(cb => cb.dataset.key));
      const diff = { ...pending.diff }, no = declined();
      for (const kind of OPTIONAL) {
        const keep = ticked(kind);
        for (const x of diff[kind] || []) if (!keep.has(x.key)) no.add(itemId(kind, x));
        diff[kind] = (diff[kind] || []).filter(x => keep.has(x.key));
      }
      store.set(KEY_DECLINED, JSON.stringify([...no].slice(-200)));
      if (!KINDS.some(k => (diff[k] || []).length)) {   // everything unticked: nothing to do
        pending = null; closeSheet('updatesSheet'); return;
      }
      res = await COPG.applyRemoteContent({ ...pending, diff });
      if (res.preview) showToast(t('upd_preview'));
      else { pending = null; repaint(); }
    } catch (e) {
      console.warn('content update failed:', e);
      showToast(e && e.code === 'config_unreadable' ? e.message : t('upd_fail'));
    } finally {
      busy = false; btn.disabled = false;
      if (res && !res.preview) showDone(res); else btn.textContent = t('upd_btn');
      render();
    }
  }

  function dismiss(ev) {
    ev.stopPropagation();
    if (pending && pending.diff) store.set(KEY_DISMISSED, pending.diff.signature);
    render();
  }

  el('contentUpdate')?.addEventListener('click', showPending);
  el('contentUpdateLater')?.addEventListener('click', dismiss);
  el('updatesClose').addEventListener('click', () => closeSheet('updatesSheet'));

  const toggle = el('contentAutoToggle');
  if (toggle) {
    toggle.checked = autoOn();
    toggle.addEventListener('change', () => {
      store.set(KEY_AUTO, toggle.checked ? '1' : '0');
      if (toggle.checked) check(true); else { pending = null; render(); }
    });
  }

  const nowRow = el('contentCheckNowRow');
  if (nowRow) {
    nowRow.addEventListener('click', checkNow);
    nowRow.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); checkNow(); } });
  }

  window.ContentUpdates = { check, checkNow, render, show: showPending };
  setTimeout(() => check(false), START_DELAY);
})();
