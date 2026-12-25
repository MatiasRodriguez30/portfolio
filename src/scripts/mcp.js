// Página del MCP: fichas de programas, copiar código, filtro de herramientas e índice que acompaña.
const $$ = (s, d = document) => [...d.querySelectorAll(s)];

for (const f of $$('[data-fichas]')) {
  f.classList.add('lista');
  const t = $$('[role=tab]', f), p = $$('[role=tabpanel]', f);
  const ver = (i, foco) => { t.forEach((x, n) => { x.setAttribute('aria-selected', n === i); x.tabIndex = n === i ? 0 : -1; p[n].classList.toggle('visible', n === i); }); if (foco) t[i].focus(); };
  t.forEach((x, i) => { x.onclick = () => ver(i); x.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) ver((i + d + t.length) % t.length, true); }; });
}

for (const pre of $$('pre')) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'copiar'; b.textContent = 'Copiar';
  b.onclick = async () => { try { await navigator.clipboard.writeText(pre.querySelector('code').textContent); b.textContent = 'Copiado'; } catch { b.textContent = 'No se pudo'; } setTimeout(() => (b.textContent = 'Copiar'), 1600); };
  pre.append(b);
}

const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filtros = document.querySelector('.filtros'), niveles = { lectura: 0, operar: 1, total: 2 };
const fichas = $$('[data-h]').map((e) => ({ e, t: plano(e.dataset.h) }));
filtros.addEventListener('submit', (e) => e.preventDefault());
filtros.addEventListener('input', () => {
  const { texto, modo, esencial } = filtros.elements, palabras = plano(texto.value).split(/\s+/).filter(Boolean);
  let n = 0;
  for (const { e, t } of fichas) { e.hidden = !(niveles[e.dataset.nivel] <= niveles[modo.value] && (!esencial.checked || 'esencial' in e.dataset) && palabras.every((p) => t.includes(p))); n += !e.hidden; }
  $$('[data-grupo]').forEach((g) => (g.hidden = !g.querySelector('[data-h]:not([hidden])')));
  filtros.querySelector('output').textContent = `${n} ${n === 1 ? 'herramienta' : 'herramientas'}`; document.querySelector('.nada').hidden = n > 0;
});

const enlaces = new Map($$('.indice a').map((a) => [a.hash.slice(1), a]));
const mira = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { enlaces.forEach((a) => a.removeAttribute('aria-current')); enlaces.get(e.target.id)?.setAttribute('aria-current', 'true'); } }), { rootMargin: '-20% 0px -70% 0px' });
enlaces.forEach((_, id) => mira.observe(document.getElementById(id)));
