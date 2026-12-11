/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   intro.js — Entrada "COPG / NEXT" al abrir el módulo.
   Corre al principio de <body>: aplica el tema y el acento guardados antes del
   primer pintado, monta la escena y la retira sola o al tocar.
   Coreografía (Web Animations, solo transform/opacity + trazos SVG pequeños):
   caen T, X, E, N y después G, P, O, C; cada golpe sacude la escena, suelta una
   onda y polvo, y agrieta el suelo bajo la letra. Al final, zoom de presentación.
   localStorage 'copg-intro' = '0' la quita; "reducir movimiento" deja un fundido.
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

  if (get('copg-intro') === '0' || !Element.prototype.animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  const row = (cls, text) => `<div class="intro__row ${cls}">${[...text].map(c => `<span class="intro__ch">${c}</span>`).join('')}</div>`;
  el.innerHTML = '<div class="intro__stage"><svg class="intro__cracks"></svg>' + row('intro__row--a', 'COPG') + row('intro__row--b', 'NEXT') + '</div>';
  document.body.appendChild(el);
  const stage = el.querySelector('.intro__stage');
  const svg = el.querySelector('.intro__cracks');
  const [copg, next] = [...el.querySelectorAll('.intro__row')].map(r => [...r.children]);
  // Orden de caída: NEXT de derecha a izquierda, luego COPG de derecha a izquierda.
  const order = [...next.slice().reverse(), ...copg.slice().reverse()];

  const anims = [];
  const play = (node, frames, opts) => { const a = node.animate(frames, Object.assign({ fill: 'both' }, opts)); anims.push(a); return a; };
  let done = false;
  function end() {
    if (done) return;
    done = true;
    el.classList.add('is-out');
    root.classList.add('intro-enter');
    setTimeout(() => { anims.forEach(a => a.cancel()); el.remove(); }, 380);
    setTimeout(() => root.classList.remove('intro-enter'), 1100);
  }
  el.addEventListener('pointerdown', end);

  if (reduced) {
    order.forEach((ch, i) => play(ch, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: i * 30, easing: 'ease' }));
    setTimeout(end, 1100);
    return;
  }

  // Aleatorio con semilla: la misma escena cada vez, sin parecer hecha a mano.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const NS = 'http://www.w3.org/2000/svg';
  // Una grieta: zigzag que sale del punto de impacto y se ramifica una vez.
  function crack(x, y, angle, len, fine) {
    let px = x, py = y, d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const steps = 4 + Math.floor(rnd() * 3);
    let branch = null;
    for (let s = 1; s <= steps; s++) {
      const a = angle + (rnd() - .5) * .7, step = len / steps * (.7 + rnd() * .6);
      px += Math.cos(a) * step; py += Math.sin(a) * step;
      d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
      if (!fine && s === 2 && rnd() > .45) branch = [px, py, angle + (rnd() > .5 ? .6 : -.6)];
    }
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); p.setAttribute('pathLength', '100');
    p.setAttribute('class', 'intro__crack' + (fine ? ' intro__crack--fine' : ''));
    p.style.strokeDasharray = '100'; p.style.strokeDashoffset = '100';
    svg.appendChild(p);
    const out = [p];
    if (branch) out.push(...crack(branch[0], branch[1], branch[2], len * .45, true));
    return out;
  }

  const FALL = 420, GAP = 135, START = 140;
  const box = stage.getBoundingClientRect();
  order.forEach((ch, i) => {
    const t0 = START + i * GAP, land = t0 + FALL;
    const tilt = (rnd() - .5) * 14, big = ch.parentElement.classList.contains('intro__row--a');
    // Caída con gravedad y aplastamiento al golpear.
    play(ch, [
      { opacity: 1, transform: `translateY(-${window.innerHeight * .75}px) rotate(${tilt}deg) scale(1.08)` },
      { opacity: 1, transform: 'translateY(0) rotate(0deg) scale(1,1)', offset: .62, easing: 'cubic-bezier(.2,.9,.3,1)' },
      { opacity: 1, transform: 'translateY(0) scale(1.16,.8)', offset: .74 },
      { opacity: 1, transform: 'translateY(-6px) scale(.95,1.06)', offset: .87 },
      { opacity: 1, transform: 'translateY(0) scale(1,1)' },
    ], { duration: FALL / .62, delay: t0, easing: 'cubic-bezier(.55,0,1,.45)' });

    // Punto de impacto: base de la letra, en coordenadas de la escena (sin transformaciones).
    const x = ch.offsetLeft + ch.offsetWidth / 2 + ch.parentElement.offsetLeft;
    const y = ch.parentElement.offsetTop + ch.offsetTop + ch.offsetHeight * .9;

    // Sacudida de la escena: más fuerte con las letras grandes.
    const k = big ? 7 : 4.5;
    play(stage, [
      { transform: 'translate(0,0)' }, { transform: `translate(${(rnd() - .5) * k}px, ${k}px)` },
      { transform: `translate(${(rnd() - .5) * k * .6}px, ${-k * .45}px)` }, { transform: 'translate(0,0)' },
    ], { duration: 190, delay: land, easing: 'ease-out', fill: 'none', composite: 'add' });

    // Onda del acento y polvo.
    const wave = document.createElement('i'); wave.className = 'intro__wave';
    wave.style.left = x + 'px'; wave.style.top = y + 'px'; stage.appendChild(wave);
    play(wave, [{ opacity: .55, transform: 'scale(.2)' }, { opacity: 0, transform: `scale(${big ? 1.7 : 1.3})` }],
      { duration: 520, delay: land, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
    for (let d = 0; d < 4; d++) {
      const dust = document.createElement('i'); dust.className = 'intro__dust';
      dust.style.left = x + 'px'; dust.style.top = y + 'px'; stage.appendChild(dust);
      const dx = (d < 2 ? -1 : 1) * (14 + rnd() * 26), dy = -(6 + rnd() * 18);
      play(dust, [{ opacity: .9, transform: 'translate(0,0) scale(1)' }, { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(.4)` }],
        { duration: 420 + rnd() * 160, delay: land, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
    }

    // Grietas: NEXT agrieta el suelo hacia abajo y a los lados; COPG se abre
    // hacia los lados y hacia arriba, para no cruzar por encima de NEXT.
    const P = Math.PI;
    const dirs = big
      ? [-.04 * P, -1.04 * P, (rnd() > .5 ? -.28 : -.72) * P]
      : [.1 * P, .9 * P, (.35 + rnd() * .3) * P];
    for (let c = 0; c < dirs.length; c++) {
      const angle = dirs[c] + (rnd() - .5) * .25;
      const len = (c < 2 ? (big ? 58 : 50) : 34) * (.75 + rnd() * .5);
      for (const p of crack(x, y - 2, angle, len, false))
        play(p, [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 260, delay: land + c * 18, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
  });
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);

  // Zoom de presentación al final.
  const lastLand = START + (order.length - 1) * GAP + FALL;
  play(stage, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }],
    { duration: 900, delay: lastLand + 260, easing: 'cubic-bezier(.16,1,.3,1)', composite: 'add' });
  setTimeout(end, lastLand + 900);
})();
