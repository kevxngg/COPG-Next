/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   announcements.js — Avisos del autor (Navidad, Año Nuevo…).
   module/announcements.json en la rama JSON lista avisos con fechas. Al abrir
   el módulo, si hoy cae dentro de las fechas de uno que este teléfono no ha
   visto, sale una ventanita una sola vez. Cambiar los avisos no necesita una
   versión nueva. Sigue el ajuste "Buscar contenido nuevo": con él apagado no
   se consulta la red. El texto se pinta como texto, nunca como HTML.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const KEY_SEEN = 'copg-ann-seen';
  const START_DELAY = 2600;          // tras la entrada animada
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  const seen = () => { try { const a = JSON.parse(store.get(KEY_SEEN) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
  const markSeen = id => store.set(KEY_SEEN, JSON.stringify([...seen().filter(x => x !== id), id].slice(-50)));

  // "YYYY-MM-DD" → fecha local; until cuenta el día entero.
  const dayStart = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  function textOf(v, lang) {
    if (typeof v === 'string') return v;
    if (!v || typeof v !== 'object') return '';
    const base = String(lang || '').split('-')[0];
    return [v[lang], v[base], v.en, ...Object.values(v)].find(x => typeof x === 'string' && x.trim()) || '';
  }
  /* El primer aviso vigente y no visto, ya en el idioma del usuario. Puro: se prueba sin DOM. */
  function pick(data, now, seenIds, lang) {
    const list = data && Array.isArray(data.announcements) ? data.announcements : [];
    const done = new Set(seenIds || []);
    for (const a of list) {
      if (!a || typeof a.id !== 'string' || !/^[\w.-]{1,64}$/.test(a.id) || done.has(a.id)) continue;
      if (!DAY.test(a.from || '') || !DAY.test(a.until || '')) continue;
      const from = dayStart(a.from), until = dayStart(a.until) + 86400000;
      if (!(from < until) || now < from || now >= until) continue;
      const title = textOf(a.title, lang).trim().slice(0, 80), message = textOf(a.message, lang).trim().slice(0, 700);
      if (!title && !message) continue;
      return { id: a.id, title, message, icon: ['tree', 'spark', 'heart'].includes(a.icon) ? a.icon : 'spark' };
    }
    return null;
  }

  const ICONS = {
    tree: '<path d="M12 2l3.2 4.6h-1.7L17 11h-2l3.5 5h-13L9 11H7l3.5-4.4H8.8z"/><path d="M12 16v5"/>',
    spark: '<path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.2 3.2M15.8 15.8 19 19M19 5l-3.2 3.2M8.2 15.8 5 19"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  };
  function show(a) {
    const box = document.createElement('div');
    box.className = 'ann';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'annTitle');
    box.innerHTML = `<div class="ann__card"><div class="ann__icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[a.icon]}</svg></div>` +
      '<h2 class="ann__title" id="annTitle"></h2><p class="ann__msg"></p><button type="button" class="btn btn--primary ann__ok"></button></div>';
    box.querySelector('.ann__title').textContent = a.title;
    box.querySelector('.ann__msg').textContent = a.message;
    const ok = box.querySelector('.ann__ok');
    ok.textContent = I18N.t('ann_ok');
    const close = () => { box.classList.remove('is-open'); setTimeout(() => box.remove(), 260); };
    ok.addEventListener('click', close);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    document.body.appendChild(box);
    requestAnimationFrame(() => requestAnimationFrame(() => { box.classList.add('is-open'); ok.focus({ preventScroll: true }); }));
    markSeen(a.id);   // una sola vez, aunque se cierre sin pulsar el botón
  }

  async function run() {
    if (store.get('copg-content-auto') === '0' || !w.COPG || !COPG.fetchAnnouncements) return;
    let data = null;
    try { data = await COPG.fetchAnnouncements(); } catch (_) { return; }
    const a = pick(data, Date.now(), seen(), w.I18N ? I18N.current : 'en');
    if (a) show(a);
  }
  w.Announcements = { pick };
  if (document.body) setTimeout(run, START_DELAY);
})(window);
