/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   intro.js — Entrada 3D "COPG / NEXT" al abrir el módulo.
   Corre al principio de <body>: aplica el tema y el acento guardados antes del
   primer pintado, monta la escena y la retira sola o al tocar.
   Coreografía (Web Animations, solo transform/opacity):
   caen T, X, E, N y después G, P, O, C. Cada letra baja desde la cámara tumbada
   hacia atrás, se endereza en el aire, golpea con aplastamiento; la escena da un
   respingo en 3D, una onda se abre sobre el suelo y salta polvo. Al final la
   cámara se endereza con un zoom de presentación.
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
  const row = (cls, text) => `<div class="intro__row ${cls}">` +
    [...text].map(c => `<span class="intro__slot"><i class="intro__shadow"></i><i class="intro__ring"></i><span class="intro__ch">${c}</span></span>`).join('') + '</div>';
  el.innerHTML = '<div class="intro__camera"><div class="intro__scene">' + row('intro__row--a', 'COPG') + row('intro__row--b', 'NEXT') + '</div></div>';
  document.body.appendChild(el);
  const camera = el.querySelector('.intro__camera');
  const scene = el.querySelector('.intro__scene');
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
    setTimeout(() => { anims.forEach(a => a.cancel()); el.remove(); }, 400);
    setTimeout(() => root.classList.remove('intro-enter'), 1100);
  }
  el.addEventListener('pointerdown', end);

  if (reduced) {
    order.forEach((slot, i) => play(slot.querySelector('.intro__ch'), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: i * 30, easing: 'ease' }));
    setTimeout(end, 1100);
    return;
  }

  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Cámara: empieza mirando el suelo desde arriba; al final se endereza y se acerca.
  const FALL = 520, GAP = 130, START = 120;
  const lastLand = START + (order.length - 1) * GAP + FALL;
  play(camera, [
    { transform: 'rotateX(24deg) translateZ(-40px)' },
    { transform: 'rotateX(24deg) translateZ(-40px)', offset: lastLand / (lastLand + 900) },
    { transform: 'rotateX(0deg) translateZ(70px)' },
  ], { duration: lastLand + 900, easing: 'cubic-bezier(.16,1,.3,1)' });

  order.forEach((slot, i) => {
    const ch = slot.querySelector('.intro__ch');
    const big = slot.parentElement.classList.contains('intro__row--a');
    const t0 = START + i * GAP, land = t0 + FALL;
    const spinZ = (rnd() - .5) * 26, spinY = (rnd() - .5) * 50;
    // Cae desde la cámara, tumbada hacia atrás, y se endereza; golpe con aplastamiento.
    play(ch, [
      { opacity: 0, transform: `translate3d(0,-420px,260px) rotateX(-110deg) rotateY(${spinY}deg) rotateZ(${spinZ}deg) scale(1.1)` },
      { opacity: 1, offset: .12 },
      { opacity: 1, transform: 'translate3d(0,0,0) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1,1)', offset: .6, easing: 'cubic-bezier(.23,1,.32,1)' },
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1.14,.82)', offset: .72 },
      { opacity: 1, transform: 'translate3d(0,-8px,0) scale(.96,1.05)', offset: .86 },
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1,1)' },
    ], { duration: FALL / .6, delay: t0, easing: 'cubic-bezier(.5,0,.9,.5)' });

    // Sombra de contacto: crece y se oscurece a medida que la letra se acerca al suelo.
    play(slot.querySelector('.intro__shadow'), [
      { opacity: 0, transform: 'rotateX(70deg) scale(.25)' },
      { opacity: 1, transform: 'rotateX(70deg) scale(1)' },
    ], { duration: FALL, delay: t0, easing: 'cubic-bezier(.5,0,.9,.5)' });

    // Onda sobre el suelo (plano tumbado: la perspectiva la convierte en elipse).
    play(slot.querySelector('.intro__ring'), [
      { opacity: .7, transform: 'rotateX(72deg) scale(.15)' },
      { opacity: 0, transform: `rotateX(72deg) scale(${big ? 1.5 : 1.15})` },
    ], { duration: 620, delay: land, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });

    // Polvo: saltos cortos hacia los lados y hacia la cámara.
    for (let d = 0; d < 5; d++) {
      const dust = document.createElement('i'); dust.className = 'intro__dust'; slot.appendChild(dust);
      const dx = (d % 2 ? -1 : 1) * (12 + rnd() * 34), dy = -(8 + rnd() * 26), dz = 20 + rnd() * 60;
      play(dust, [
        { opacity: .9, transform: 'translate3d(0,0,0) scale(1)' },
        { opacity: .6, transform: `translate3d(${dx * .6}px,${dy}px,${dz * .6}px) scale(.9)`, offset: .45 },
        { opacity: 0, transform: `translate3d(${dx}px,${dy * .2}px,${dz}px) scale(.4)` },
      ], { duration: 520 + rnd() * 200, delay: land, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
    }

    // Respingo de la escena en 3D: más fuerte con las letras grandes.
    const k = big ? 1 : .65;
    play(scene, [
      { transform: 'translate3d(0,0,0) rotateX(0deg)' },
      { transform: `translate3d(${(rnd() - .5) * 6 * k}px,${7 * k}px,0) rotateX(${-4 * k}deg)` },
      { transform: `translate3d(0,${-3 * k}px,0) rotateX(${1.5 * k}deg)` },
      { transform: 'translate3d(0,0,0) rotateX(0deg)' },
    ], { duration: 260, delay: land, easing: 'ease-out', fill: 'none', composite: 'add' });
  });

  setTimeout(end, lastLand + 1000);
})();
