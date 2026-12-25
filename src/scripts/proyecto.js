// Página de un proyecto: el recorrido que cambia de pantalla al bajar, el visor, el video y el informe al día.
const $ = (s, d = document) => d.querySelector(s), $$ = (s, d = document) => [...d.querySelectorAll(s)];

const fotos = $$('[data-foto]'), pasos = $$('[data-paso]'), cuenta = $('[data-cuenta]');
const cargar = (i) => { const f = fotos[i]; if (f && !f.getAttribute('src')) f.src = f.dataset.src; };
function ir(i) {
  cargar(i); cargar(i + 1); cargar(i - 1);
  fotos.forEach((f, n) => { f.classList.toggle('activa', n === i); f.classList.toggle('pasada', n < i); });
  pasos.forEach((p, n) => p.classList.toggle('actual', n === i)); cuenta.textContent = i + 1;
}
if (matchMedia('(min-width: 941px)').matches) {
  $('.recorrido__cuerpo').classList.add('viva'); ir(0);
  const mira = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && ir(+e.target.dataset.paso)), { rootMargin: '-48% 0px -48% 0px' });
  pasos.forEach((p) => mira.observe(p));
}

const visor = $('.visor'), v = Object.fromEntries($$('[data-v]', visor).map((e) => [e.dataset.v, e])), todas = $$('.mosaico [data-abre]');
let actual = 0, origen = null;
function mostrar(i) {
  actual = (i + todas.length) % todas.length; const b = todas[actual];
  v.foto.src = b.dataset.grande; v.foto.width = b.dataset.w; v.foto.height = b.dataset.h; v.foto.alt = b.firstElementChild.alt;
  v.titulo.textContent = b.dataset.titulo; v.cuenta.textContent = `${actual + 1} / ${todas.length}`;
  new Image().src = todas[(actual + 1) % todas.length].dataset.grande;
}
$$('[data-abre]').forEach((b) => b.addEventListener('click', () => { origen = b; mostrar(+b.dataset.abre); visor.showModal(); }));
v.cerrar.addEventListener('click', () => visor.close()); v.antes.addEventListener('click', () => mostrar(actual - 1)); v.despues.addEventListener('click', () => mostrar(actual + 1));
visor.addEventListener('close', () => origen?.focus());
visor.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') mostrar(actual - 1); if (e.key === 'ArrowRight') mostrar(actual + 1); });
let x0 = 0; visor.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
visor.addEventListener('touchend', (e) => { const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 50) mostrar(actual + (d < 0 ? 1 : -1)); }, { passive: true });

const video = $('[data-aviso]'), ver = $('.aviso__ver');
// Hasta que arranca se ve sólo la portada: los controles del navegador aparecen al reproducir. Sin JavaScript quedan los controles de siempre.
const portada = (si) => { ver.hidden = !si; video.controls = !si; };
portada(true);
ver.addEventListener('click', () => { portada(false); video.focus(); video.play(); });
video.addEventListener('play', () => portada(false)); video.addEventListener('ended', () => { const foco = document.activeElement === video; portada(true); video.load(); if (foco) ver.focus({ preventScroll: true }); });

$('.imprimir').addEventListener('click', () => print());

// El informe se escribe desde el admin: si cambió después de publicar esta página, se muestra el nuevo. Siempre como texto, nunca como HTML.
const caja = $('[data-informe]');
fetch(`https://portfolioapi.matidevs.site/api/proyectos/${caja.dataset.informe}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d?.secciones?.length || d.actualizado === caja.dataset.actualizado) return;
  const plantilla = caja.querySelector('section'); if (!plantilla) return;
  caja.replaceChildren(...d.secciones.map((s) => {
    const n = plantilla.cloneNode(true); $('h3', n).textContent = s.titulo;
    const c = $('div', n), modelo = $('p', c); c.replaceChildren(...String(s.texto ?? s.cuerpo ?? '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((t) => { const p = modelo ? modelo.cloneNode() : document.createElement('p'); p.textContent = t; return p; }));
    return n;
  }));
}).catch(() => {});

// El diagrama: al pasar por una pieza se ve sólo con quién habla.
const plano = $('[data-arq] .plano');
if (plano && matchMedia('(hover: hover)').matches) {
  const cables = $$('[data-de]', plano), piezas = $$('[data-pieza]', plano);
  piezas.forEach((p) => p.addEventListener('pointerenter', () => {
    const yo = p.dataset.pieza, junto = new Set([yo]);
    cables.forEach((c) => { const toca = c.dataset.de === yo || c.dataset.a === yo; c.classList.toggle('junto', toca); if (toca) junto.add(c.dataset.de).add(c.dataset.a); });
    piezas.forEach((x) => x.classList.toggle('junto', junto.has(x.dataset.pieza))); plano.classList.add('mira');
  }));
  piezas.forEach((p) => p.addEventListener('pointerleave', () => plano.classList.remove('mira')));
}
