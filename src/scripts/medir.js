// Cuenta el uso de la página de forma anónima: sin cookies, sin guardar nada en el navegador y respetando «No rastrear» y GPC.
// El número de cada página es al azar, vive en la memoria de esta pestaña y se olvida al cerrarla. Qué se guarda: servidor/analitica.py.
const API = 'https://portfolioapi.matidevs.site', BOT = 'https://quepuedocursar.matidevs.site/api/portfolio/visita';
const activo = /^(www\.)?matidevs\.site$/.test(location.hostname) && navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl && !!navigator.sendBeacon;

const mandar = (url, datos) => { try { navigator.sendBeacon(url, new Blob([JSON.stringify(datos)], { type: 'text/plain' })); } catch { /* si no se puede contar, no pasa nada */ } };
const ruta = location.pathname, proyecto = document.querySelector('[data-proyecto]:not(.capitulo)')?.dataset.proyecto;
const deProyecto = (e) => e.closest('[data-proyecto]')?.dataset.proyecto;
const evento = (p, t) => p && mandar(`${API}/api/evento`, { p, t });
const accion = (t, mas = {}) => mandar(`${API}/api/uso/accion`, { t, r: ruta, ...mas });

function medir() {
  const v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
  const q = new URLSearchParams(location.search), campana = [q.get('utm_source') || q.get('de'), q.get('utm_medium'), q.get('utm_campaign')].filter(Boolean).join(' / ');
  const basico = { ruta, ref: document.referrer || '' };
  mandar(BOT, basico);
  mandar(`${API}/api/visita`, { ...basico, v, w: innerWidth, l: navigator.language, ...(campana && { c: campana.slice(0, 60) }) });
  if (proyecto && /^\/proyectos\/[\w-]+$/.test(ruta)) evento(proyecto, 'informe');

  // Tiempo con la página a la vista, hasta dónde bajó y qué secciones vio
  let visto = 0, desde = document.hidden ? 0 : performance.now(), avance = 0, nuevas = new Set(), pulsos = 0;
  const segundos = () => Math.round((visto + (desde ? performance.now() - desde : 0)) / 1000);
  const medirAvance = () => { const alto = document.documentElement.scrollHeight - innerHeight; avance = Math.max(avance, alto > 0 ? Math.min(100, Math.round((scrollY / alto) * 100)) : 100); };
  const pulso = () => { medirAvance(); mandar(`${API}/api/uso/pulso`, { v, s: segundos(), a: avance, q: [...nuevas].slice(0, 12) }); nuevas = new Set(); };
  addEventListener('scroll', medirAvance, { passive: true });
  const mira = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { nuevas.add(e.target.dataset.seccion || e.target.dataset.proyecto); mira.unobserve(e.target); } }), { rootMargin: '-35% 0px -35% 0px' });
  document.querySelectorAll('[data-seccion], .capitulo').forEach((s) => mira.observe(s));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { desde = performance.now(); return; }
    if (desde) visto += performance.now() - desde;
    desde = 0; pulso();
  });
  addEventListener('pagehide', () => desde && pulso());
  setTimeout(() => !document.hidden && pulso(), 8000);
  const reloj = setInterval(() => { if (!document.hidden) pulso(); if (++pulsos >= 40) clearInterval(reloj); }, 45000);

  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a, button'); if (!a) return;
    if ('cv' in a.dataset) mandar(`${API}/api/visita`, { ruta: '/cv.pdf', ref: document.referrer || '' });
    if (a.dataset.evento) evento(deProyecto(a), a.dataset.evento);
    if (a.dataset.contacto) accion('contacto', { d: a.dataset.contacto });
    if ('abre' in a.dataset) accion('captura', { p: proyecto, d: proyecto });
    if (a.classList.contains('copiar')) accion('copiar', { p: proyecto, d: proyecto });
  });
  const video = document.querySelector('[data-aviso]');
  video?.addEventListener('play', () => accion('video', { p: proyecto, d: proyecto }), { once: true });
  video?.addEventListener('ended', () => accion('video-fin', { p: proyecto, d: proyecto }), { once: true });
}
if (activo) medir();
