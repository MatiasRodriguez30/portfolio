// Tablero de visitas del admin. Todo lo que viene de afuera se escribe como texto, nunca como HTML.
(function () {
  const $ = (id) => document.getElementById(id), n = new Intl.NumberFormat('es-AR');
  const paises = new Intl.DisplayNames(['es'], { type: 'region' }), idiomas = new Intl.DisplayNames(['es'], { type: 'language' });
  const corta = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const cuando = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Mendoza' });
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const PASOS = { pagina: 'Vio', cv: 'Bajó el CV', demo: 'Entró a la demo de', codigo: 'Fue al código de', video: 'Miró el video de', 'video-fin': 'Terminó el video de', captura: 'Amplió pantallas de', contacto: 'Tocó el contacto:', copiar: 'Copió código de' };
  const SECCIONES = { portada: 'Portada', proyectos: 'Proyectos', numeros: 'Lo que hay detrás', infra: 'Dónde corre todo', 'sobre-mi': 'Sobre mí', contacto: 'Contacto', recorrido: 'Todo lo que hace', pantallas: 'Las pantallas', 'por-dentro': 'Por dentro' };
  const TIPOS = { directo: 'directo', buscador: 'buscador', red: 'red social', asistente: 'asistente de IA', otro: 'otro sitio' };
  let pedido = 0, titulos = {};

  // e('li', {class: 'x'}, 'texto', otroNodo)
  function e(etiqueta, atributos, ...hijos) {
    const x = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) { if (v === undefined || v === null || v === false) continue; k === 'estilo' ? Object.entries(v).forEach(([p, w]) => x.style.setProperty(p, w)) : x.setAttribute(k, v === true ? '' : v); }
    x.append(...hijos.filter((h) => h !== null && h !== undefined && h !== false).map((h) => (typeof h === 'number' ? n.format(h) : h)));
    return x;
  }
  const tiempo = (s) => (s === null || s === undefined ? '—' : s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim() : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
  const corto = (s) => (s === null || s === undefined ? '—' : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`);
  const lugar = (t) => { if (!t) return 'Sin dato'; if (!/^[A-Z]{2}$/.test(t)) return t; try { return paises.of(t); } catch { return t; } };
  const fecha = (d) => corta.format(new Date(`${d}T12:00:00Z`));
  const plural = (x, uno, varios) => `${n.format(x)} ${x === 1 ? uno : varios}`;
  const bloque = (titulo, ...hijos) => e('section', {}, e('h2', {}, titulo), ...hijos);
  const vacio = (t) => e('p', { class: 'seccion__nota' }, t);

  function cambio(c, formato = n.format) {
    if (!c.antes && !c.ahora) return 'igual que antes';
    if (!c.antes) return 'antes, nada';
    const d = Math.round(((c.ahora || 0) / c.antes - 1) * 100);
    return `${d > 0 ? '▲ +' : d < 0 ? '▼ −' : '= '}${Math.abs(d)} % (antes ${formato(c.antes)})`;
  }
  function kpis(r) {
    const uno = (t, c, f) => e('div', {}, e('dt', {}, t), e('dd', {}, f ? f(c.ahora) : n.format(c.ahora), e('small', {}, cambio(c, f))));
    const llegaron = { ahora: r.contactos.ahora + r.cv.ahora, antes: r.contactos.antes + r.cv.antes };
    const abrieron = { ahora: r.demos.ahora + r.codigo.ahora, antes: r.demos.antes + r.codigo.antes };
    return e('dl', { class: 'kpis' }, uno('Personas', r.personas), uno('Páginas vistas', r.visitas), uno('Tiempo por página', r.segundos, corto), uno('Abrieron un proyecto', r.proyectos), uno('Demos y código', abrieron), uno('Contacto y CV', llegaron));
  }

  function juntar(serie, de) { // en períodos largos, una columna por semana
    const s = []; for (let i = 0; i < serie.length; i += de) { const g = serie.slice(i, i + de); s.push({ dia: g[0].dia, fin: g[g.length - 1].dia, personas: g.reduce((a, d) => a + d.personas, 0), visitas: g.reduce((a, d) => a + d.visitas, 0) }); } return s;
  }
  function porDia(d) {
    const de = d.serie.length > 100 ? 7 : 1, ahora = juntar(d.serie, de), antes = juntar(d.serie_antes, de);
    const max = Math.max(4, ...ahora.map((x) => x.personas), ...antes.map((x) => x.personas)), paso = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((p) => max / p <= 4) || Math.ceil(max / 4), tope = Math.ceil(max / paso) * paso;
    const lienzo = e('div', { class: 'dias', role: 'img', 'aria-label': `Personas por ${de === 7 ? 'semana' : 'día'}, máximo ${Math.max(...ahora.map((x) => x.personas))}` });
    for (let v = paso; v <= tope; v += paso) lienzo.append(e('span', { class: 'dias__guia', estilo: { bottom: `calc(${(v / tope) * 100}% - 1.05rem)` } }, String(v)));
    ahora.forEach((x, i) => {
      const a = antes[i], cual = de === 7 ? `${fecha(x.dia)} al ${fecha(x.fin)}` : fecha(x.dia);
      lienzo.append(e('div', { class: 'dia', 'data-dato': `${cual}\n${plural(x.personas, 'persona', 'personas')}, ${plural(x.visitas, 'página', 'páginas')}${a ? `\nAntes: ${n.format(a.personas)}` : ''}` },
        e('i', { estilo: { height: `${(x.personas / tope) * 100}%`, 'animation-delay': `${Math.min(i * 14, 500)}ms` } }), a && a.personas ? e('u', { estilo: { bottom: `calc(${(a.personas / tope) * 100}% - 1px)` } }) : null));
    });
    const medio = ahora[Math.floor(ahora.length / 2)];
    const tabla = e('details', { class: 'tabla-datos' }, e('summary', {}, 'Ver los números'), e('div', { class: 'desliza' }, e('table', { class: 't-visitas' }, e('thead', {}, e('tr', {}, ...['Día', 'Personas', 'Páginas', 'Personas antes'].map((t) => e('th', { scope: 'col' }, t)))), e('tbody', {}, ...ahora.map((x, i) => e('tr', {}, e('td', {}, fecha(x.dia)), e('td', {}, x.personas), e('td', {}, x.visitas), e('td', {}, antes[i] ? antes[i].personas : '—'))).reverse()))));
    return e('section', {}, e('div', { class: 'dias__cabeza' }, e('h2', {}, `Personas por ${de === 7 ? 'semana' : 'día'}`), e('p', {}, e('span', { class: 'muestra' }), 'Este período', e('span', { class: 'muestra muestra--antes' }), `Del ${fecha(d.rango.antes_desde)} al ${fecha(d.rango.antes_hasta)}`)),
      lienzo, e('div', { class: 'dias__eje' }, e('span', {}, fecha(ahora[0].dia)), ahora.length > 6 ? e('span', {}, fecha(medio.dia)) : null, ahora.length > 1 ? e('span', {}, fecha(ahora[ahora.length - 1].fin)) : null), tabla);
  }

  function embudo(pasos) {
    const total = pasos[0].personas;
    return bloque('Hasta dónde llegan', e('ol', { class: 'embudo' }, ...pasos.map((p, i) => e('li', {}, e('span', {}, p.paso), e('b', {}, p.personas, i && total ? e('small', {}, ` ${Math.round((p.personas / total) * 100)} %`) : null), e('div', { class: 'barrita' }, e('i', { estilo: { width: total ? `${(p.personas / total) * 100}%` : '0' } }))))));
  }
  function horas(m) {
    const max = Math.max(1, ...m.flat()), g = e('div', { class: 'horas', role: 'img', 'aria-label': 'Páginas vistas por día de la semana y hora' }, e('span'));
    for (let h = 0; h < 24; h++) g.append(e('span', { class: 'hora' }, h % 6 === 0 ? `${h}h` : ''));
    m.forEach((fila, d) => { g.append(e('span', {}, DIAS[d])); fila.forEach((v, h) => g.append(e('i', { estilo: { '--v': v ? .18 + .82 * (v / max) : 0 }, 'data-dato': `${DIAS[d]}, ${h} a ${h + 1} h\n${plural(v, 'página', 'páginas')}` }))); });
    return bloque('A qué hora entran', g, vacio('Hora de Argentina. Más intenso es más páginas vistas.'));
  }
  function barras(titulo, filas, nombre = (f) => f.nombre, extra = () => null, nada = 'Sin datos en este período.') {
    if (!filas.length) return bloque(titulo, vacio(nada));
    const max = Math.max(...filas.map((f) => f.personas));
    return bloque(titulo, e('ul', { class: 'lista-barras' }, ...filas.map((f) => e('li', { 'data-dato': f.visitas === undefined ? undefined : `${plural(f.personas, 'persona', 'personas')}, ${plural(f.visitas, 'vez', 'veces')}` }, e('span', {}, nombre(f), extra(f) ? e('small', {}, ` ${extra(f)}`) : null), e('b', {}, f.personas), e('div', { class: 'barrita' }, e('i', { estilo: { width: `${(f.personas / max) * 100}%` } }))))));
  }
  function tabla(titulo, cabezas, filas) {
    return bloque(titulo, filas.length ? e('div', { class: 'desliza' }, e('table', { class: 't-visitas' }, e('thead', {}, e('tr', {}, ...cabezas.map((c) => e('th', { scope: 'col' }, c)))), e('tbody', {}, ...filas.map((f) => e('tr', {}, ...f.map((c, i) => e(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c))))))) : vacio('Sin datos en este período.'));
  }
  const conAntes = (a, b) => { const f = document.createDocumentFragment(); f.append(n.format(a), e('small', {}, ` (${n.format(b)})`)); return f; };

  function recorridos(lista) {
    if (!lista.length) return bloque('Recorridos', vacio('Todavía no entró nadie en este período.'));
    return bloque('Recorridos', e('ul', { class: 'recorridos' }, ...lista.map((r) => e('li', {}, e('details', {},
      e('summary', {}, e('time', { datetime: new Date(r.creado * 1000).toISOString() }, cuando.format(new Date(r.creado * 1000))), e('b', {}, lugar(r.lugar)), e('small', {}, [r.origen ? `desde ${r.origen}` : 'directo', r.dispositivo, r.navegador, r.sistema].filter(Boolean).join(', ')), e('small', {}, `${plural(r.pasos.length, 'paso', 'pasos')}${r.segundos ? `, ${tiempo(r.segundos)}` : ''}`)),
      e('ol', {}, ...r.pasos.map((p) => e('li', {}, p.tipo === 'cv' ? PASOS.cv : `${PASOS[p.tipo] || p.tipo} ${p.texto || ''}`, p.segundos !== undefined && p.segundos !== null ? e('small', {}, ` ${tiempo(p.segundos)}, bajó hasta el ${p.avance || 0} %`) : null))))))));
  }

  function pintar(d) {
    const c = $('v-cuerpo'), nombreIdioma = (f) => { try { return idiomas.of(f.nombre); } catch { return f.nombre; } };
    const nombreSeccion = (f) => SECCIONES[f.nombre] || titulos[f.nombre] || (f.nombre.startsWith('mcp-') ? `MCP: ${f.nombre.slice(4)}` : f.nombre);
    c.replaceChildren(
      kpis(d.resumen), porDia(d),
      e('div', { class: 'dos' }, embudo(d.embudo), horas(d.horas)),
      tabla('Por proyecto', ['Proyecto', 'Lo abrieron', 'Video', 'Video entero', 'Pantallas', 'Demo', 'Código'], d.proyectos.map((p) => [p.titulo, ...['informe', 'video', 'video_fin', 'captura', 'demo', 'codigo'].map((k) => conAntes(p.ahora[k], p.antes[k]))])),
      e('div', { class: 'tres' }, barras('De dónde llegan', d.origenes, undefined, (f) => TIPOS[f.tipo]), barras('Países', d.paises, (f) => lugar(f.nombre)), barras('Ciudades', d.ciudades, (f) => f.nombre.replace(/^Argentina · /, ''))),
      tabla('Páginas', ['Página', 'Personas', 'Vistas', 'Tiempo', 'Hasta dónde bajan'], d.paginas.map((p) => [p.ruta, p.personas, p.visitas, tiempo(p.segundos), p.avance === null ? '—' : `${p.avance} %`])),
      e('div', { class: 'tres' }, barras('Qué partes ven', d.secciones, nombreSeccion), barras('Campañas', d.campanas, undefined, undefined, 'Agregá ?de=nombre al enlace que compartas (por ejemplo matidevs.site/?de=linkedin) y acá vas a ver cuánta gente trajo.'), barras('Qué contacto tocan', d.contactos)),
      e('div', { class: 'tres' }, barras('Dispositivo', d.dispositivo), barras('Navegador', d.navegador), barras('Sistema', d.sistema), barras('Pantalla', d.pantalla), barras('Idioma', d.idioma, nombreIdioma)),
      recorridos(d.recorridos),
    );
    ahora(d.en_vivo);
  }
  function ahora(v) { const p = $('v-ahora'); p.classList.toggle('hay', v.personas > 0); p.textContent = v.personas ? `${plural(v.personas, 'persona', 'personas')} ahora en ${[...new Set(v.paginas)].slice(0, 3).join(', ')}` : 'Nadie en este momento'; }

  function consulta() {
    const f = $('v-controles').elements, q = new URLSearchParams();
    if (f.dias.value) q.set('dias', f.dias.value); else { if (f.desde.value) q.set('desde', f.desde.value); if (f.hasta.value) q.set('hasta', f.hasta.value); }
    if (f.dispositivo.value) q.set('dispositivo', f.dispositivo.value);
    if (f.proyecto.value) q.set('proyecto', f.proyecto.value);
    return q;
  }
  function cargar() {
    const este = ++pedido, c = $('v-cuerpo'); c.setAttribute('aria-busy', 'true');
    return window.adminApi('GET', `/api/admin/analitica?${consulta()}`).then((d) => {
      if (este !== pedido) return; // ya se pidió otra cosa
      titulos = Object.fromEntries(d.proyectos.map((p) => [p.slug, p.titulo]));
      const s = $('v-proyecto'); if (s.options.length === 1) d.proyectos.forEach((p) => s.append(new Option(p.titulo, p.slug)));
      pintar(d);
    }).catch((er) => { if (este === pedido) c.replaceChildren(e('p', { class: 'aviso' }, `No pude traer las visitas: ${er.message} Probá con Actualizar.`)); }).then(() => { if (este === pedido) c.removeAttribute('aria-busy'); });
  }

  const form = $('v-controles');
  form.addEventListener('change', (ev) => { $('v-fechas').hidden = form.elements.dias.value !== ''; if (ev.target.name === 'dias' && !ev.target.value) { form.elements.desde.focus(); return; } cargar(); });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); cargar(); });
  $('v-bajar').addEventListener('click', () => { const q = consulta(); q.delete('dispositivo'); q.delete('proyecto'); location.href = `${window.PORTFOLIO_API}/api/admin/visitas.csv?${q}`; });
  setInterval(() => { if (!document.hidden && !$('vista-visitas').hidden) window.adminApi('GET', '/api/admin/en-vivo').then(ahora, () => {}); }, 30000);

  const globo = document.body.appendChild(e('div', { class: 'globo' }));
  document.addEventListener('pointermove', (ev) => {
    const m = ev.target.closest && ev.target.closest('[data-dato]'); globo.classList.toggle('ver', !!m); if (!m) return;
    globo.textContent = m.dataset.dato; const r = globo.getBoundingClientRect(), y = ev.clientY - r.height - 14;
    globo.style.transform = `translate(${Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2))}px, ${y < 8 ? ev.clientY + 18 : y}px)`;
  }, { passive: true });

  window.tableroVisitas = { cargar };
})();
