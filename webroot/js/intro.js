/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   intro.js — Entrada 3D "COPG / NEXT" al abrir el módulo.
   Corre al principio de <body>: aplica el tema y el acento guardados antes del
   primer pintado, monta la escena y la retira sola o al tocar.

   Letras sólidas de verdad (CSS 3D, sin sombras de texto ni filtros):
   cada glifo es una pila de capas finas desplazadas en Z dentro de un grupo
   preserve-3d. Capa 0 = cara frontal (degradado del acento), capa 1 = bisel
   claro, capas intermedias = paredes de la extrusión cada vez más oscuras,
   última = trasera. Al girar la letra o la cámara se ven los costados.

   Coreografía (Web Animations, solo transform/opacity, ~1.9 s + fundido):
   las letras llegan volando desde arriba y al fondo girando sobre sí mismas,
   con escalonado; la cámara barre de derecha a izquierda para que se vea el
   grosor; al asentarse pasa un brillo por las caras y se cede el paso a la app.
   localStorage 'copg-intro' = '0' la quita; "reducir movimiento" deja las
   letras 3D quietas con un fundido. Tocar la pantalla la salta.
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

  const font = get('copg-font');
  if (font && font !== 'figtree') root.setAttribute('data-font', font);

  if (get('copg-intro') === '0' || !Element.prototype.animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Un glifo = pila de capas en Z. depth en px, layers = número de capas.
  const glyph = (c, layers, depth) => {
    const step = depth / (layers - 1);
    let h = `<span class="intro__glyph" style="--depth:${depth}px">`;
    h += `<span class="intro__l intro__l--sheen" style="transform:translateZ(.6px)">${c}</span>`;
    for (let i = 0; i < layers; i++) {
      const cls = i === 0 ? 'face' : i === 1 ? 'rim' : i === layers - 1 ? 'back' : 'wall';
      const k = Math.max(0, (i - 2) / Math.max(1, layers - 3)).toFixed(3);
      h += `<span class="intro__l intro__l--${cls}" style="--k:${k};transform:translateZ(${(-i * step).toFixed(2)}px)">${c}</span>`;
    }
    return h + '</span>';
  };
  // La C de COPG es el camaleón: misma pila de capas, recortada con la silueta del logo.
  const CHAM = '<i class="intro__cham"></i>';
  const row = (cls, text, layers, depth) => `<div class="intro__row ${cls}">` +
    [...text].map(c => `<span class="intro__slot">${glyph(c === '@' ? CHAM : c, layers, depth)}</span>`).join('') + '</div>';

  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'COPG Next');
  el.innerHTML = '<div class="intro__camera" aria-hidden="true"><div class="intro__scene">' +
    '<i class="intro__floor"></i>' +
    row('intro__row--a', '@OPG', 16, 26) + row('intro__row--b', 'NEXT', 10, 14) + '</div></div>';
  document.body.appendChild(el);
  const camera = el.querySelector('.intro__camera');
  const floor = el.querySelector('.intro__floor');
  const glyphs = [...el.querySelectorAll('.intro__glyph')];

  const anims = [];
  const play = (node, frames, opts) => { const a = node.animate(frames, Object.assign({ fill: 'both' }, opts)); anims.push(a); return a; };
  let done = false;
  function end() {
    if (done) return;
    done = true;
    el.classList.add('is-out');
    root.classList.add('intro-enter');
    setTimeout(() => { anims.forEach(a => a.cancel()); el.remove(); }, 400);
    setTimeout(() => root.classList.remove('intro-enter'), 1100);
  }
  el.addEventListener('pointerdown', end);

  // Pose de reposo de la cámara: ligeramente girada para que el grosor se siga leyendo.
  const REST = 'rotateX(14deg) rotateY(-19deg) translateZ(0px)';

  if (reduced) {
    // Sin movimiento: las letras 3D ya colocadas, solo aparece la escena.
    camera.style.transform = REST;
    play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease', fill: 'backwards' });
    setTimeout(end, 1100);
    return;
  }

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const FLY = 760, GAP = 70, START = 60;
  const settle = START + (glyphs.length - 1) * GAP + FLY;   // ~1310 ms
  const TOTAL = settle + 560;                                // ~1870 ms

  // Cámara: barre de derecha a izquierda mientras llegan las letras y se queda en reposo.
  play(camera, [
    { transform: 'rotateX(28deg) rotateY(38deg) translateZ(-140px)' },
    { transform: 'rotateX(16deg) rotateY(-24deg) translateZ(-30px)', offset: .62, easing: 'cubic-bezier(.45,0,.25,1)' },
    { transform: REST },
  ], { duration: TOTAL, easing: 'cubic-bezier(.3,0,.25,1)' });

  play(floor, [
    { opacity: 0, transform: 'rotateX(90deg) scale(.4)' },
    { opacity: 1, transform: 'rotateX(90deg) scale(1)' },
  ], { duration: 900, delay: START + 300, easing: 'cubic-bezier(.16,1,.3,1)' });

  glyphs.forEach((g, i) => {
    const t0 = START + i * GAP;
    const side = i % 2 ? -1 : 1;
    const rx = 150 + rnd() * 80, ry = side * (50 + rnd() * 40), rz = (rnd() - .5) * 40;
    const dx = (rnd() - .5) * 160;
    // Llega desde arriba y al fondo dando vueltas; frena con un pequeño rebote de giro.
    play(g, [
      { transform: `translate3d(${dx}px,-115vh,-700px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)` },
      { transform: `translate3d(0,8px,0) rotateX(-12deg) rotateY(${-ry * .1}deg) rotateZ(0deg)`, offset: .68, easing: 'cubic-bezier(.3,0,.3,1)' },
      { transform: 'translate3d(0,-3px,0) rotateX(5deg) rotateY(0deg) rotateZ(0deg)', offset: .85, easing: 'ease-in-out' },
      { transform: 'translate3d(0,0,0) rotateX(0deg) rotateY(0deg) rotateZ(0deg)' },
    ], { duration: FLY, delay: t0, easing: 'cubic-bezier(.12,.6,.3,1)' });

    // Brillo que cruza la cara al asentarse (solo opacidad en una capa hoja).
    play(g.querySelector('.intro__l--sheen'), [
      { opacity: 0 }, { opacity: .85, offset: .4 }, { opacity: 0 },
    ], { duration: 520, delay: settle - 120 + i * 45, easing: 'ease-in-out' });
  });

  setTimeout(end, TOTAL);
})();
