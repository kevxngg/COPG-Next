/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   icons.js — App icon loader (lazy, local-file based, single-batch download)
   The lag was ONE ksu.exec (ksud fork) per icon. So we do ZERO per-icon bridge
   calls: instead every missing, non-installed icon is collected and ONE detached
   background shell (COPG.batchFetchIcons) downloads them all to
   webroot/icons/<pkg>.png. The UI only ever shows:
     • installed apps  → <img src="ksu://icon/<pkg>">  (bridge scheme, instant)
     • non-installed    → <img src="icons/<pkg>.png">    (local file the batch fills)
     • anything missing → inline <svg> fallback (data: URIs are CSP-blocked, so a
       data:image/svg fallback would render broken — inline DOM is immune)
   As the background batch fills files, a few timed retries upgrade SVG→real icon.
   Fully offline once files exist; covers user-added packages; no UI jank.
   window.Icons.load(el, pkg, label)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  /* ── deterministic colour + initial fallback ── */
  const PALETTE = [
    ['#818CF8', '#A78BFA'], ['#34D399', '#10B981'], ['#67E8F9', '#22D3EE'],
    ['#F472B6', '#EC4899'], ['#FBBF24', '#F59E0B'], ['#F87171', '#EF4444'],
    ['#A3E635', '#84CC16'], ['#60A5FA', '#3B82F6'],
  ];
  function hash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
    return Math.abs(h);
  }
  function initialOf(label, pkg) {
    const s = (label || '').trim() || (pkg || '').split('.').filter(Boolean).pop() || '?';
    const ch = s.replace(/[^\p{L}\p{N}]/u, '').charAt(0) || s.charAt(0) || '?';
    return ch.toUpperCase();
  }
  function escapeXml(s) {
    return String(s).replace(/[<>&]/g, c => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;'));
  }
  /* Raw <svg> markup for INLINE DOM injection (NOT a data: URI — CSP-safe). */
  function genSVGMarkup(pkg, label) {
    const [color] = PALETTE[hash(pkg || label || '?') % PALETTE.length];
    const ch = escapeXml(initialOf(label, pkg));
    return `<svg class="app-icon-img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="${color}"/><text x="20" y="21" font-family="system-ui,sans-serif" font-size="18" font-weight="600" fill="#162a2b" text-anchor="middle" dominant-baseline="central">${ch}</text></svg>`;
  }

  function safeName(pkg) { return String(pkg).replace(/[^A-Za-z0-9._-]/g, '_'); }
  // Set on refresh() so subsequent local-file <img> bypass the WebView image
  // cache (a deleted file may otherwise serve a stale cached hit).
  let BUST = 0;
  let revision = 0;
  function localUrl(pkg, bust) {
    const v = bust || BUST;
    return 'icons/' + safeName(pkg) + '.png' + (v ? ('?v=' + v) : '');
  }

  /* Inline <svg> fallback — CSP-safe, always renders. */
  function paintSVG(el, pkg, label) { el.innerHTML = genSVGMarkup(pkg, label); }

  /* <img src> for an icon URL/path; broken load → inline SVG (never a broken img). */
  function paintImg(el, uri, pkg, label) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.className = 'app-icon-img';
    img.style.opacity = '0';
    img.onload = () => { img.style.opacity = '1'; };
    img.onerror = () => { paintSVG(el, pkg, label); };
    img.src = uri;
    el.innerHTML = '';
    el.appendChild(img);
  }

  /* ── Batch download coordination ──
     Non-installed rows whose local file isn't there yet register as "watchers"
     and enqueue their pkg. A debounce fires ONE COPG.batchFetchIcons for the
     whole set; timed retries then re-attempt the local file as the worker fills
     them (no extra bridge polling). ── */
  const WATCH = new Map();        // pkg -> { el, label } rows on SVG awaiting a file
  const ATTEMPTED = new Set();
  const RETRY_TIMERS = new Set();
  const PENDING = new Set();      // pkgs queued for the next batch
  let batchTimer = null;
  const RETRY_AT = [5000, 13000, 25000, 42000, 65000];  // ms after a batch fires

  function bridgeReady() {
    return !!(w.COPG && COPG.batchFetchIcons && COPG.hasBridge && COPG.hasBridge());
  }
  function enqueueBatch(pkg) {
    if (!bridgeReady() || ATTEMPTED.has(pkg)) return;
    PENDING.add(pkg);
    clearTimeout(batchTimer);
    batchTimer = setTimeout(flushBatch, 1200);
  }
  function flushBatch() {
    const pkgs = [...PENDING]; PENDING.clear();
    if (!pkgs.length || !bridgeReady()) return;
    pkgs.forEach(pkg => ATTEMPTED.add(pkg));
    Promise.resolve(COPG.batchFetchIcons(pkgs)).catch(() => {});                  // fire-and-forget, returns fast
    RETRY_AT.forEach(t => {
      const timer = setTimeout(() => { RETRY_TIMERS.delete(timer); retryWatchers(); }, t);
      RETRY_TIMERS.add(timer);
    });
  }
  function retryWatchers() {
    if (!WATCH.size) return;
    const bust = Date.now();
    WATCH.forEach((row, pkg) => {
      if (!row.el.isConnected) { WATCH.delete(pkg); return; }
      tryLocal(row.el, pkg, row.label, bust);
    });
  }

  /* Attempt the local file; success paints it (+clears watcher), failure shows
     the SVG fallback, registers a watcher, and enqueues the pkg for the batch. */
  function tryLocal(el, pkg, label, bust) {
    if (!el.isConnected) return;
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.className = 'app-icon-img';
    img.style.opacity = '0';
    img.onload = () => {
      if (!el.isConnected) return;
      img.style.opacity = '1';
      el.innerHTML = ''; el.appendChild(img);
      WATCH.delete(pkg);
    };
    img.onerror = () => {
      if (!el.isConnected) return;
      if (!el.firstChild) paintSVG(el, pkg, label);
      else if (!el.querySelector('svg')) paintSVG(el, pkg, label);
      WATCH.set(pkg, { el, label });
      enqueueBatch(pkg);
    };
    img.src = localUrl(pkg, bust);
  }

  async function resolve(el, pkg, label) {
    if (!bridgeReady() || !el.isConnected) return;
    // installed apps → bridge icon scheme (instant, always current)
    let installed = false;
    try {
      const set = (w.COPG && COPG.getInstalledPackages) ? await COPG.getInstalledPackages() : null;
      installed = !!(set && set.has(pkg));
    } catch (_) {}
    if (!el.isConnected) return;
    if (installed) { paintImg(el, `ksu://icon/${pkg}`, pkg, label); return; }
    // non-installed → icon bundled with the module (presets), else the downloaded
    // file (the batch fills it); onerror → SVG + queue batch
    tryBundled(el, pkg, label);
  }

  /* Icons shipped in images/apps/ for preset packages: instant and offline.
     Regional builds of one game reuse that game's icon (aliases.json). */
  let aliasesPromise = null;
  function aliases() {
    if (!aliasesPromise) aliasesPromise = typeof fetch !== 'function' ? Promise.resolve({}) : fetch('images/apps/aliases.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    return aliasesPromise;
  }
  async function tryBundled(el, pkg, label) {
    const name = (await aliases())[pkg] || pkg;
    if (!el.isConnected) return;
    const img = new Image();
    img.alt = ''; img.decoding = 'async'; img.className = 'app-icon-img'; img.style.opacity = '0';
    img.onload = () => { if (!el.isConnected) return; img.style.opacity = '1'; el.innerHTML = ''; el.appendChild(img); };
    img.onerror = () => tryLocal(el, pkg, label);
    img.src = 'images/apps/' + safeName(name) + '.webp';
  }

  /* Shared lazy observer */
  let observer = null;
  function ensureObserver() {
    if (observer) return observer;
    observer = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target;
        observer.unobserve(el);
        if (!el.firstChild) paintSVG(el, el.dataset.pkg, el.dataset.label || '');   // placeholder until the real icon
        resolve(el, el.dataset.pkg, el.dataset.label || '');
      });
    }, { rootMargin: '200px', threshold: 0.01 });
    return observer;
  }

  function load(el, pkg, label) {
    if (!el) return;
    el.dataset.pkg = pkg;
    el.dataset.label = label || '';
    ensureObserver().observe(el);
  }

  /* Wipe cached files + in-memory state so every icon re-downloads fresh.
     Caller repaints the library afterwards (re-runs Icons.load on new rows). */
  async function refresh() {
    revision++;
    WATCH.clear(); PENDING.clear(); ATTEMPTED.clear(); clearTimeout(batchTimer);
    RETRY_TIMERS.forEach(clearTimeout); RETRY_TIMERS.clear();
    BUST = Date.now();   // cache-bust all subsequent local-file loads
    if (w.COPG && COPG.clearIconCache) { try { await COPG.clearIconCache(); } catch (_) {} }
  }

  function release(container) {
    if (!container) return;
    container.querySelectorAll('[data-icon]').forEach(el => {
      if (observer) observer.unobserve(el);
      const row = WATCH.get(el.dataset.pkg);
      if (row && row.el === el) WATCH.delete(el.dataset.pkg);
    });
  }
  w.Icons = { load, genSVGMarkup, refresh, release, get revision() { return revision; } };
})(window);
