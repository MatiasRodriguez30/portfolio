// La rueda de sistemas. `p` es la posición (0 = el primero al frente) y crece sin límite: cada carta se ubica por el camino más corto, así no hay final.
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
document.querySelectorAll('[data-rueda]').forEach((rueda) => {
  const lista = rueda.querySelector('ul'), cartas = [...lista.children], n = cartas.length;
  const cual = rueda.querySelector('[data-cual]'), dice = rueda.querySelector('[data-dice]');
  let p = 0, meta = 0, cuadro = 0, antes = 0, agarre = null, calla = 0;
  const vuelta = (x) => ((x % n) + n) % n;
  const lejos = (i, desde = p) => vuelta(i - desde + n / 2) - n / 2;

  function pintar() {
    cartas.forEach((c, i) => {
      const d = lejos(i), l = Math.abs(d);
      c.style.setProperty('--d', d.toFixed(4)); c.style.setProperty('--l', l.toFixed(4));
      c.classList.toggle('centro', l < 0.5);
    });
    cual.textContent = vuelta(Math.round(p)) + 1;
  }
  function andar(t) {
    const dt = Math.min(48, t - antes || 16); antes = t;
    p += (meta - p) * (1 - Math.exp(-dt / 115));
    if (Math.abs(meta - p) < 0.0008) { p = meta; cuadro = 0; } else cuadro = requestAnimationFrame(andar);
    pintar();
  }
  function ir(x, avisa) {
    meta = x;
    if (avisa) dice.textContent = cartas[vuelta(Math.round(x))].querySelector('span').textContent;
    if (quieto.matches) { p = x; pintar(); return; }
    if (!cuadro) { antes = performance.now(); cuadro = requestAnimationFrame(andar); }
  }
  const frenar = () => { cancelAnimationFrame(cuadro); cuadro = 0; };
  const paso = () => cartas[0].offsetWidth * 0.9;

  rueda.querySelectorAll('[data-gira]').forEach((b) => b.addEventListener('click', () => ir(Math.round(meta) + +b.dataset.gira, true)));
  rueda.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return;
    e.preventDefault(); ir(Math.round(meta) + s, true);
    if (e.target.closest('li')) cartas[vuelta(Math.round(meta))].querySelector('a').focus({ preventScroll: true });
  });
  // Con Tab, la carta que recibe el foco pasa al frente.
  lista.addEventListener('focusin', (e) => { const i = cartas.indexOf(e.target.closest('li')); if (i >= 0 && e.target.matches(':focus-visible')) ir(meta + Math.round(lejos(i, meta))); });

  // Arrastrar con el mouse o el dedo. El movimiento vertical sigue siendo de la página (touch-action: pan-y).
  lista.addEventListener('pointerdown', (e) => {
    if (e.button || agarre) return;
    agarre = { id: e.pointerId, x: e.clientX, p, v: 0, t: e.timeStamp, ux: e.clientX, movio: false };
  });
  addEventListener('pointermove', (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    const dx = e.clientX - agarre.x;
    if (!agarre.movio) {
      if (Math.abs(dx) < 7) return;
      agarre.movio = true; frenar(); agarre.p = p; agarre.x += Math.sign(dx) * 7; rueda.classList.add('girando'); lista.setPointerCapture?.(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - agarre.t);
    agarre.v = agarre.v * 0.6 + ((agarre.ux - e.clientX) / paso() / dt) * 0.4; agarre.t = e.timeStamp; agarre.ux = e.clientX;
    p = agarre.p - (e.clientX - agarre.x) / paso(); pintar();
  }, { passive: true });
  const soltar = (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    const { movio, v, t } = agarre; agarre = null; if (!movio) return;
    rueda.classList.remove('girando'); calla = performance.now();
    const impulso = e.timeStamp - t > 90 ? 0 : Math.max(-2, Math.min(2, v * 260));
    ir(Math.round(p + impulso), true);
  };
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  lista.addEventListener('dragstart', (e) => e.preventDefault());

  // Tocar una carta de costado la trae al frente; tocar la del medio la abre.
  lista.addEventListener('click', (e) => {
    if (performance.now() - calla < 350) { e.preventDefault(); return; }
    const i = cartas.indexOf(e.target.closest('li')), d = i < 0 ? 0 : Math.round(lejos(i, meta));
    if (d && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.detail) { e.preventDefault(); ir(meta + d, true); }
  });

  // Panel táctil o rueda de costado
  let reposo = 0;
  lista.addEventListener('wheel', (e) => {
    const x = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (!x || (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey)) return;
    e.preventDefault(); frenar(); p += (e.deltaMode ? x * 30 : x) / paso(); meta = p; pintar();
    clearTimeout(reposo); reposo = setTimeout(() => ir(Math.round(p), true), 130);
  }, { passive: false });

  pintar();
  if (!quieto.matches) { p = -1; pintar(); new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); if (!agarre) ir(Math.round(meta)); } }, { threshold: 0.2 }).observe(rueda); }
});
