/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   intro.js — Entrada "COPG / NEXT" al abrir el módulo.
   Corre al principio de <body>: aplica antes del primer pintado el tema y el
   acento guardados (para que la entrada salga ya con tus colores), monta la
   escena y la retira sola o al tocar. localStorage 'copg-intro' = '0' la quita.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function () {
  const root = document.documentElement;
  const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };

  // Tema y acento antes de pintar (theme.js / settings-extra.js los vuelven a aplicar luego).
  const theme = get('copg-theme') || 'light';
  root.setAttribute('data-theme', theme === 'auto'
    ? (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light') : theme);
  const accent = get('copg-accent');
  if (accent && accent !== 'green') root.setAttribute('data-accent', accent);
  const hue = parseInt(get('copg-accent-hue'), 10);
  if (accent === 'custom' && hue >= 0 && hue <= 360) root.style.setProperty('--accent-hue', hue);

  if (get('copg-intro') === '0') return;

  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  // Retrasos no uniformes: las primeras letras se separan más que las últimas.
  const copg = [...'COPG'].map((c, i) => `<span style="animation-delay:${90 + Math.round(64 * Math.pow(i, .8))}ms">${c}</span>`).join('');
  const next = [...'NEXT'].map((c, i) => `<span style="--ix-x:${Math.round((1.5 - i) * 15)}px;animation-delay:${640 + i * 28}ms">${c}</span>`).join('');
  el.innerHTML =
    '<div class="intro__stage">' +
      '<svg class="intro__rings" viewBox="0 0 280 280"><circle class="intro__ring intro__ring--outer" cx="140" cy="140" r="128" pathLength="100"/>' +
      '<g class="intro__spin"><circle class="intro__ring intro__ring--arc" cx="140" cy="140" r="112" pathLength="100" transform="rotate(-90 140 140)"/>' +
      '<circle class="intro__tip" cx="140" cy="28" r="3.5"/></g></svg>' +
      `<div class="intro__word"><div class="intro__a">${copg}</div><div class="intro__line"></div><div class="intro__b">${next}</div></div>` +
    '</div>';
  document.body.appendChild(el);

  let done = false;
  function end() {
    if (done) return;
    done = true;
    el.classList.add('is-out');
    root.classList.add('intro-enter');
    setTimeout(() => el.remove(), 420);
    setTimeout(() => root.classList.remove('intro-enter'), 1100);
  }
  el.addEventListener('pointerdown', end);
  setTimeout(end, 1850);
})();
