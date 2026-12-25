// La rueda de sistemas. Avanza sola, despacio y sin parar; `p` es la posición (0 = el primero al frente) y crece sin límite: cada carta se ubica por el camino más corto, así no hay final.
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const RITMO = 1 / 6200, DESCANSO = 2600; // una carta cada 6 segundos; después de moverla a mano espera un poco y sigue
document.querySelectorAll('[data-rueda]').forEach((rueda) => {
  const lista = rueda.querySelector('ul'), cartas = [...lista.children], n = cartas.length;
  const cual = rueda.querySelector('[data-cual]'), dice = rueda.querySelector('[data-dice]'), freno = rueda.querySelector('[data-pausa]');
  let p = 0, meta = null, vel = 0, cuadro = 0, antes = 0, espera = 0, agarre = null, calla = 0, visible = false, encima = false, foco = false, pausada = quieto.matches;
  const vuelta = (x) => ((x % n) + n) % n;
  const lejos = (i, desde = p) => vuelta(i - desde + n / 2) - n / 2;
  const aqui = () => meta ?? p;

  function pintar() {
    cartas.forEach((c, i) => {
      const d = lejos(i), l = Math.hypot(d, 0.22) - 0.22; // hondo suave: sin quiebre cuando una carta cruza el frente
      c.style.setProperty('--d', d.toFixed(4)); c.style.setProperty('--l', l.toFixed(4));
      c.classList.toggle('centro', Math.abs(d) < 0.5);
    });
    cual.textContent = vuelta(Math.round(p)) + 1;
  }
  const sola = (t) => !pausada && !encima && !foco && !agarre && t > espera;
  function andar(t) {
    cuadro = 0;
    if (!visible || document.hidden || agarre?.movio) return;
    const dt = Math.min(48, t - antes || 16); antes = t;
    if (meta !== null) {
      p += (meta - p) * (1 - Math.exp(-dt / 125)); vel = 0;
      if (Math.abs(meta - p) < 0.0008) { p = meta; meta = null; espera = t + DESCANSO; }
    } else {
      vel += ((sola(t) ? RITMO : 0) - vel) * (1 - Math.exp(-dt / 260)); p += vel * dt;
      if (vel < RITMO / 500 && !sola(t)) { vel = 0; if (pausada || encima || foco) { pintar(); return; } }
    }
    pintar(); cuadro = requestAnimationFrame(andar);
  }
  const mover = () => { if (!cuadro && visible) { antes = performance.now(); cuadro = requestAnimationFrame(andar); } };
  function ir(x, avisa) {
    if (avisa) dice.textContent = cartas[vuelta(Math.round(x))].querySelector('span').textContent;
    if (quieto.matches) { p = x; meta = null; pintar(); return; }
    meta = x; mover();
  }

  rueda.querySelectorAll('[data-gira]').forEach((b) => b.addEventListener('click', () => ir(Math.round(aqui()) + +b.dataset.gira, true)));
  const pausar = (si) => { pausada = si; freno.setAttribute('aria-label', si ? 'Seguir girando' : 'Frenar la rueda'); freno.classList.toggle('frenada', si); mover(); };
  freno.addEventListener('click', () => pausar(!pausada)); pausar(pausada);
  rueda.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return;
    e.preventDefault(); const x = Math.round(aqui()) + s; ir(x, true);
    if (e.target.closest('li')) cartas[vuelta(x)].querySelector('a').focus({ preventScroll: true });
  });
  lista.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { encima = true; mover(); } });
  lista.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { encima = false; mover(); } });
  // Con Tab, la carta que recibe el foco pasa al frente y la rueda la espera.
  rueda.addEventListener('focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    foco = true; const i = cartas.indexOf(e.target.closest('li'));
    if (i >= 0) ir(Math.round(aqui()) + Math.round(lejos(i, Math.round(aqui())))); else mover();
  });
  rueda.addEventListener('focusout', (e) => { if (!rueda.contains(e.relatedTarget)) { foco = false; mover(); } });

  // Arrastrar con el mouse o el dedo. El movimiento vertical sigue siendo de la página (touch-action: pan-y).
  const paso = () => cartas[0].offsetWidth * 0.9;
  lista.addEventListener('pointerdown', (e) => {
    if (e.button || agarre) return;
    agarre = { id: e.pointerId, x: e.clientX, p, v: 0, t: e.timeStamp, ux: e.clientX, movio: false };
  });
  addEventListener('pointermove', (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    const dx = e.clientX - agarre.x;
    if (!agarre.movio) {
      if (Math.abs(dx) < 7) return;
      agarre.movio = true; meta = null; vel = 0; agarre.p = p; agarre.x += Math.sign(dx) * 7; rueda.classList.add('girando'); lista.setPointerCapture?.(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - agarre.t);
    agarre.v = agarre.v * 0.6 + ((agarre.ux - e.clientX) / paso() / dt) * 0.4; agarre.t = e.timeStamp; agarre.ux = e.clientX;
    p = agarre.p - (e.clientX - agarre.x) / paso(); pintar();
  }, { passive: true });
  const soltar = (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    const { movio, v, t } = agarre; agarre = null; if (!movio) { mover(); return; }
    rueda.classList.remove('girando'); calla = performance.now();
    const impulso = e.timeStamp - t > 90 ? 0 : Math.max(-2, Math.min(2, v * 260));
    ir(Math.round(p + impulso), true);
  };
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  lista.addEventListener('dragstart', (e) => e.preventDefault());

  // Tocar una carta de costado la trae al frente; tocar la del medio la abre.
  lista.addEventListener('click', (e) => {
    if (performance.now() - calla < 350) { e.preventDefault(); return; }
    const i = cartas.indexOf(e.target.closest('li')), base = Math.round(aqui()), d = i < 0 ? 0 : Math.round(lejos(i, base));
    if (d && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.detail) { e.preventDefault(); ir(base + d, true); }
  });

  // Panel táctil o rueda de costado
  let reposo = 0;
  lista.addEventListener('wheel', (e) => {
    const x = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (!x || (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey)) return;
    e.preventDefault(); meta = null; vel = 0; espera = performance.now() + DESCANSO; p += (e.deltaMode ? x * 30 : x) / paso(); pintar();
    clearTimeout(reposo); reposo = setTimeout(() => ir(Math.round(p), true), 130);
  }, { passive: false });

  pintar();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; mover(); }, { threshold: 0.1 }).observe(lista);
  document.addEventListener('visibilitychange', mover);
});
