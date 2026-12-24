// El nombre: las dos líneas miden siempre lo mismo. Cada letra se ensancha cerca del puntero y las demás le hacen lugar.
const caja = document.querySelector('[data-letras]');
if (caja && 'fontStretch' in document.body.style) {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const lineas = [...caja.querySelectorAll('[data-linea]')].map((e) => ({ e, l: [...e.children] }));
  const ancho = (l, w) => { l.forEach((x) => (x.style.fontStretch = `${w}%`)); return l.map((x) => x.getBoundingClientRect().width); };
  let W = 0, S = 0, puntero = null, visible = true, inicio = 0, corriendo = false;

  function medir() {
    caja.style.fontSize = '100px'; W = caja.clientWidth;
    lineas.forEach((n) => { n.a = ancho(n.l, 62); n.b = ancho(n.l, 125); n.k ??= n.l.map(() => 0); });
    const suma = (x) => x.reduce((p, c) => p + c, 0);
    const em = Math.max(...lineas.map((n) => suma(n.a))) * 0.42 + Math.min(...lineas.map((n) => suma(n.b))) * 0.58;
    S = Math.min(W / em, (innerHeight - 230) / 168); caja.style.fontSize = `${S * 100}px`; caja.dataset.lista = '';
    pintar(performance.now(), true);
  }

  function ajustar(n, k, meta) { // reparte lo que sobra o falta entre las letras que todavía pueden moverse
    for (let v = 0; v < 6; v++) {
      const falta = meta - n.a.reduce((p, a, i) => p + a + k[i] * (n.b[i] - a), 0);
      if (Math.abs(falta) < 0.05) break;
      const libres = k.map((x, i) => ((falta > 0 ? x < 1 : x > 0) ? n.b[i] - n.a[i] : 0)), total = libres.reduce((p, c) => p + c, 0);
      if (!total) break;
      k.forEach((x, i) => { if (libres[i]) k[i] = Math.max(0, Math.min(1, x + falta / total)); });
    }
    return k;
  }

  function pintar(t, ya) {
    const s = (t - inicio) / 1000, r = caja.getBoundingClientRect(), meta = Math.min(W / S, 1e6);
    lineas.forEach((n, f) => {
      let x = 0;
      const medio = n.l.map((_, i) => { const w = (n.a[i] + n.k[i] * (n.b[i] - n.a[i])) * S; x += w; return x - w / 2; });
      const y = (f + 0.5) * (r.height / lineas.length);
      const pide = n.l.map((_, i) => {
        if (quieto.matches) return 0.5;
        const onda = 0.5 + 0.5 * Math.sin(s * 0.9 - i * 0.75 + f * 2.1);
        if (!puntero) return onda;
        const d = Math.hypot((puntero.x - r.x - medio[i]) / (W * 0.13), (puntero.y - r.y - y) / (r.height * 0.55));
        return Math.exp(-d * d) * 1.5 + onda * 0.12;
      });
      const llega = ajustar(n, pide, meta), paso = ya || quieto.matches ? 1 : 0.11;
      n.k = ajustar(n, n.k.map((k, i) => k + (llega[i] - k) * paso), meta);
      n.l.forEach((e, i) => { e.style.fontStretch = `${(62 + n.k[i] * 63).toFixed(2)}%`; e.style.fontWeight = Math.round(700 + 200 * n.k[i]); });
    });
  }
  const cuadro = (t) => { if (!visible || quieto.matches) { corriendo = false; return; } pintar(t); requestAnimationFrame(cuadro); };
  const andar = () => { if (!corriendo && !quieto.matches) { corriendo = true; requestAnimationFrame(cuadro); } };

  document.fonts.load('800 100px "Archivo Variable"').then(() => {
    inicio = performance.now(); medir(); andar();
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) andar(); }).observe(caja);
    new ResizeObserver(() => { if (Math.abs(caja.clientWidth - W) > 1) medir(); }).observe(caja);
  });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') puntero = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.addEventListener('pointerleave', () => (puntero = null));
}
