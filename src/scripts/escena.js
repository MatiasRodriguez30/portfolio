// Lo que comparten todas las páginas: videos que andan sólo cuando se ven, contadores, gráficos que se dibujan al llegar y el globo con el dato.
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const ahorra = navigator.connection?.saveData;

const videos = new IntersectionObserver((es) => es.forEach(({ target: v, isIntersecting }) => {
  if (!isIntersecting) return v.pause();
  if (quieto.matches || ahorra) return;
  if (!v.src) v.src = v.dataset.src;
  v.play().catch(() => {});
}), { threshold: 0.3 });
document.querySelectorAll('video[data-src]').forEach((v) => videos.observe(v));

const numero = new Intl.NumberFormat('es-AR');
function contar(e) {
  const fin = +e.dataset.contar, inicio = performance.now(), dura = 1300;
  const paso = (t) => { const k = Math.min(1, (t - inicio) / dura); e.textContent = numero.format(Math.round(fin * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(paso); };
  requestAnimationFrame(paso);
}
const llegan = new IntersectionObserver((es) => es.forEach(({ target: e, isIntersecting }) => {
  if (!isIntersecting) return;
  llegan.unobserve(e); e.classList.add('dibujado');
  if (!quieto.matches) e.querySelectorAll('[data-contar]').forEach(contar);
}), { threshold: 0.25 });
document.querySelectorAll('[data-grafico]').forEach((e) => { e.classList.add('espera'); llegan.observe(e); });

const globo = document.querySelector('.globo');
function mostrar(texto, x, y) {
  globo.textContent = texto; globo.dataset.ver = '';
  const { width: w, height: h } = globo.getBoundingClientRect();
  globo.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px, ${y - h - 14 < 8 ? y + 18 : y - h - 14}px)`;
}
const tapar = () => delete globo.dataset.ver;
document.addEventListener('pointermove', (e) => { const m = e.target.closest?.('[data-dato]'); m ? mostrar(m.dataset.dato, e.clientX, e.clientY) : tapar(); }, { passive: true });
document.addEventListener('focusin', (e) => { const m = e.target.closest?.('[data-dato]'); if (m && m.matches(':focus-visible')) { const r = m.getBoundingClientRect(); mostrar(m.dataset.dato, r.x + r.width / 2, r.y); } });
document.addEventListener('focusout', tapar);
addEventListener('scroll', tapar, { passive: true });
