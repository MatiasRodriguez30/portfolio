// Admin del portfolio. Sesión con cookie HttpOnly de la API; nada se guarda en el navegador.
(function () {
  var API = window.PORTFOLIO_API;
  var $ = function (id) { return document.getElementById(id); };
  var datos = null;      // proyecto cargado
  var sucio = false;

  function aviso(texto, ok) {
    var m = $("mensaje");
    m.textContent = "";
    if (!texto) return;
    var d = document.createElement("p");
    d.className = "aviso" + (ok ? " aviso--ok" : "");
    d.textContent = texto;
    m.appendChild(d);
  }

  function api(metodo, ruta, cuerpo) {
    var op = { method: metodo, credentials: "include", headers: {} };
    if (cuerpo instanceof FormData) op.body = cuerpo;
    else if (cuerpo !== undefined) { op.body = JSON.stringify(cuerpo); op.headers["Content-Type"] = "application/json"; }
    return fetch(API + ruta, op).then(function (r) {
      if (r.status === 401 && ruta.indexOf("/api/admin/entrar") !== 0) { mostrarLogin(); throw new Error("La sesión venció. Entrá de nuevo."); }
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || "Error " + r.status);
        return j;
      });
    }, function () { throw new Error("No hay conexión con la API. ¿Está prendido el servidor?"); });
  }

  function ocupado(boton, si) { boton.disabled = si; }

  var proyectos = [];    // [{slug, titulo, publicado, archivos}]
  var vista = "visitas";

  function mostrarLogin() {
    $("login").hidden = false; $("nav-admin").hidden = true;
    $("vista-visitas").hidden = true; $("vista-proyectos").hidden = true;
  }

  function mostrarPanel(lista) {
    proyectos = lista;
    $("login").hidden = true; $("nav-admin").hidden = false;
    pintarListaProyectos();
    var pedido = new URLSearchParams(location.search).get("p");
    var inicial = proyectos.some(function (p) { return p.slug === pedido; }) ? pedido : proyectos[0].slug;
    cargar(inicial);
    cargarVisitas();
    irA(pedido || location.hash === "#proyectos" ? "proyectos" : "visitas", true);
  }

  // ── Navegación entre Visitas y Proyectos ─────────────────
  function irA(nombre, sinHistorial) {
    vista = nombre === "proyectos" ? "proyectos" : "visitas";
    $("vista-visitas").hidden = vista !== "visitas";
    $("vista-proyectos").hidden = vista !== "proyectos";
    document.querySelectorAll("#nav-admin [data-vista]").forEach(function (a) {
      if (a.getAttribute("data-vista") === vista) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (!sinHistorial) history.replaceState(null, "", location.pathname + location.search + "#" + vista);
    document.title = (vista === "visitas" ? "Visitas" : "Proyectos") + " · Admin del portfolio";
  }

  document.querySelectorAll("#nav-admin [data-vista]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault(); aviso("");
      var cambia = a.getAttribute("data-vista") !== vista;
      irA(a.getAttribute("data-vista"));
      if (cambia) window.scrollTo(0, 0);
    });
  });

  // ── Lista de proyectos (columna del editor) ──────────────
  function pintarListaProyectos() {
    var ul = $("lista-proyectos"); ul.textContent = "";
    proyectos.forEach(function (p) {
      var li = document.createElement("li");
      var b = document.createElement("button"); b.type = "button"; b.className = "item-proyecto";
      if (datos && datos.slug === p.slug) b.setAttribute("aria-current", "true");
      var n = document.createElement("span"); n.className = "item-proyecto__nombre"; n.textContent = p.titulo;
      var e = document.createElement("span");
      e.className = "marca-estado " + (p.publicado ? "marca-estado--publicado" : "marca-estado--borrador");
      e.textContent = (p.publicado ? "Publicado" : "Borrador") + " · " + p.archivos + (p.archivos === 1 ? " archivo" : " archivos");
      b.appendChild(n); b.appendChild(e);
      b.addEventListener("click", function () {
        if (datos && datos.slug === p.slug) return;
        if (sucio && !confirm("Hay cambios sin guardar en " + datos.titulo + ". ¿Cambiar de proyecto igual?")) return;
        cargar(p.slug);
      });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  function actualizarEnLista(cambios) {
    proyectos.forEach(function (p) { if (datos && p.slug === datos.slug) Object.keys(cambios).forEach(function (k) { p[k] = cambios[k]; }); });
    pintarListaProyectos();
  }

  // ── Tablero de visitas ───────────────────────────────────
  var visitas = null;
  var filtro = null;     // slug o null = todos
  var NOMBRES_TIPO = { informe: "abrió el informe", demo: "entró a la demo", codigo: "fue al código" };
  var TIPOS = ["informe", "demo", "codigo"];
  var numero = new Intl.NumberFormat("es-AR");
  var nombrePais = (window.Intl && Intl.DisplayNames) ? new Intl.DisplayNames(["es"], { type: "region" }) : null;
  var fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
  var fechaHora = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Mendoza" });

  function pais(cc) {
    if (!cc || cc === "?") return "País desconocido";
    try { return nombrePais ? nombrePais.of(cc) : cc; } catch (e) { return cc; }
  }

  function cargarVisitas() {
    var b = $("actualizar-visitas"); ocupado(b, true);
    $("visitas-cuerpo").setAttribute("aria-busy", "true");
    api("GET", "/api/admin/estadisticas").then(function (e) {
      visitas = e;
      $("visitas-hora").textContent = "Actualizado " + fechaHora.format(new Date());
      pintarVisitas();
    }).catch(function (er) {
      var c = $("visitas-cuerpo"); c.textContent = "";
      var p = document.createElement("p"); p.className = "aviso";
      p.textContent = "No pude traer las visitas: " + er.message + " Probá con Actualizar.";
      c.appendChild(p);
    }).then(function () { ocupado(b, false); $("visitas-cuerpo").removeAttribute("aria-busy"); });
  }

  function pintarVisitas() {
    var c = $("visitas-cuerpo"); c.textContent = "";
    c.appendChild($("tpl-visitas").content.cloneNode(true));
    var q = function (sel) { return c.querySelector(sel); };
    var fuente = filtro ? visitas.proyectos[filtro] : visitas;
    var personas = filtro ? fuente.personas_30 : visitas.personas_30;

    TIPOS.forEach(function (t) { q('[data-cifra="' + t + '"]').textContent = numero.format(fuente.ultimos_30[t]); });
    q('[data-cifra="personas"]').textContent = numero.format(personas);
    q("[data-filtro-titulo]").textContent = filtro ? fuente.titulo : "Todos los proyectos";
    var limpiar = q("[data-limpiar]"); limpiar.hidden = !filtro;
    limpiar.addEventListener("click", function () { filtro = null; pintarVisitas(); $("actualizar-visitas").focus(); });

    q("[data-grafico]").appendChild(grafico(fuente.por_dia));
    pintarTabla(q("[data-tabla]"));
    pintarPaises(q("[data-paises]"), fuente.paises);
    pintarActividad(q("[data-actividad]"), filtro ? fuente.recientes.map(function (r) {
      return Object.assign({ proyecto: filtro }, r);
    }) : visitas.recientes);
    pintarSitio(q("[data-sitio]"), visitas.sitio);
  }

  function grafico(serie) {
    var NS = "http://www.w3.org/2000/svg";
    var ancho = 600, alto = 130, hueco = 3;
    var max = Math.max(1, Math.max.apply(null, serie.map(function (d) { return d.informe + d.demo + d.codigo; })));
    var barra = ancho / serie.length;
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + ancho + " " + alto);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("class", "grafico__svg");
    svg.setAttribute("role", "img");
    var total = serie.reduce(function (s, d) { return s + d.informe + d.demo + d.codigo; }, 0);
    svg.setAttribute("aria-label", total ? "Visitas por día en los últimos 30 días, máximo " + max + " en un día." : "Sin visitas en los últimos 30 días.");
    var base = document.createElementNS(NS, "line");
    base.setAttribute("x1", 0); base.setAttribute("x2", ancho); base.setAttribute("y1", alto); base.setAttribute("y2", alto);
    base.setAttribute("class", "grafico__base"); svg.appendChild(base);
    serie.forEach(function (d, i) {
      var g = document.createElementNS(NS, "g");
      var y = alto;
      TIPOS.forEach(function (t) {
        if (!d[t]) return;
        var h = Math.max(2, d[t] / max * (alto - 4));
        var r = document.createElementNS(NS, "rect");
        r.setAttribute("x", i * barra + hueco / 2); r.setAttribute("width", barra - hueco);
        r.setAttribute("y", y - h); r.setAttribute("height", h);
        r.setAttribute("class", "barra-" + t);
        g.appendChild(r); y -= h;
      });
      var fecha = fechaCorta.format(new Date(d.dia + "T12:00:00Z"));
      var tt = document.createElementNS(NS, "title");
      tt.textContent = fecha + ": " + d.informe + " informe, " + d.demo + " demo, " + d.codigo + " código";
      var zona = document.createElementNS(NS, "rect");
      zona.setAttribute("x", i * barra); zona.setAttribute("width", barra); zona.setAttribute("y", 0); zona.setAttribute("height", alto);
      zona.setAttribute("class", "grafico__zona");
      g.insertBefore(zona, g.firstChild); g.appendChild(tt);
      svg.appendChild(g);
    });
    var cont = document.createElement("div");
    var tope = document.createElement("p"); tope.className = "grafico__eje";
    tope.textContent = total ? "Máximo: " + max + " en un día" : "Sin visitas en estos 30 días";
    var eje = document.createElement("div"); eje.className = "grafico__eje grafico__fechas";
    [0, 14, serie.length - 1].forEach(function (i) {
      var s = document.createElement("span");
      s.textContent = i === serie.length - 1 ? "hoy" : fechaCorta.format(new Date(serie[i].dia + "T12:00:00Z"));
      eje.appendChild(s);
    });
    cont.appendChild(tope); cont.appendChild(svg); cont.appendChild(eje);
    return cont;
  }

  function celda(fila, texto, clase, th) {
    var c = document.createElement(th ? "th" : "td");
    if (th) c.scope = "row";
    if (clase) c.className = clase;
    if (texto instanceof Node) c.appendChild(texto); else c.textContent = texto;
    fila.appendChild(c);
    return c;
  }

  function pintarTabla(tb) {
    Object.keys(visitas.proyectos).forEach(function (slug) {
      var p = visitas.proyectos[slug], tr = document.createElement("tr");
      if (filtro === slug) tr.className = "elegida";
      var b = document.createElement("button"); b.type = "button"; b.className = "enlace-tabla"; b.textContent = p.titulo;
      b.setAttribute("aria-pressed", filtro === slug ? "true" : "false");
      b.addEventListener("click", function () {
        filtro = filtro === slug ? null : slug; pintarVisitas();
        var nuevo = $("visitas-cuerpo").querySelector('[data-slug="' + slug + '"]');
        if (nuevo) nuevo.focus();
      });
      b.setAttribute("data-slug", slug);
      celda(tr, b, null, true);
      TIPOS.forEach(function (t) {
        var s = document.createElement("span");
        s.textContent = numero.format(p.ultimos_30[t]);
        var tot = document.createElement("small"); tot.textContent = " (" + numero.format(p.totales[t]) + ")";
        var f = document.createDocumentFragment(); f.appendChild(s); f.appendChild(tot);
        celda(tr, f, "num" + (p.ultimos_30[t] ? "" : " cero"));
      });
      celda(tr, numero.format(p.personas_30), "num" + (p.personas_30 ? "" : " cero"));
      tb.appendChild(tr);
    });
  }

  function pintarBarras(ul, filas, etiquetar, textoVacio) {
    if (!filas || !filas.length) {
      var v = document.createElement("li"); v.className = "vacio"; v.textContent = textoVacio || "Sin visitas todavía."; ul.appendChild(v); return;
    }
    var max = filas[0][1];
    filas.forEach(function (x) {
      var li = document.createElement("li");
      var n = document.createElement("span"); n.className = "barras-paises__nombre";
      var etiqueta = etiquetar ? etiquetar(x[0]) : x[0];
      n.textContent = etiqueta; n.title = etiqueta;
      var b = document.createElement("span"); b.className = "barras-paises__barra";
      var r = document.createElement("span"); r.style.width = Math.max(4, x[1] / max * 100) + "%"; b.appendChild(r);
      var c = document.createElement("span"); c.className = "barras-paises__n"; c.textContent = numero.format(x[1]);
      li.appendChild(n); li.appendChild(b); li.appendChild(c); ul.appendChild(li);
    });
  }

  function pintarPaises(ul, paises) {
    pintarBarras(ul, paises, pais, "Sin visitas todavía.");
  }

  function pintarSitio(sec, sitio) {
    if (!sec || !sitio) return;
    sec.hidden = false;
    var q = function (sel) { return sec.querySelector(sel); };
    q('[data-sitio-cifra="visitas"]').textContent = numero.format(sitio.ultimos_30.visitas);
    q('[data-sitio-cifra="personas"]').textContent = numero.format(sitio.ultimos_30.personas);
    q('[data-sitio-cifra="computadora"]').textContent = numero.format((sitio.dispositivos && sitio.dispositivos.computadora) || 0);
    q('[data-sitio-cifra="celular"]').textContent = numero.format((sitio.dispositivos && sitio.dispositivos.celular) || 0);
    q('[data-sitio-cifra="cv"]').textContent = numero.format((sitio.cv && sitio.cv.ultimos_30) || 0);
    pintarPaises(q("[data-sitio-paises]"), sitio.paises);
    pintarBarras(q("[data-sitio-referentes]"), sitio.referentes, null, "Sin visitas todavía.");
    pintarBarras(q("[data-sitio-paginas]"), sitio.paginas, null, "Sin visitas todavía.");
    var ol = q("[data-sitio-recientes]");
    var recientes = sitio.recientes || [];
    if (!recientes.length) {
      var v = document.createElement("li"); v.className = "vacio";
      v.textContent = "Todavía no se registró ninguna carga de página."; ol.appendChild(v); return;
    }
    recientes.slice(0, 25).forEach(function (r) {
      var li = document.createElement("li");
      var cuando = document.createElement("time");
      cuando.dateTime = new Date(r.creado * 1000).toISOString();
      cuando.textContent = fechaHora.format(new Date(r.creado * 1000));
      var que = document.createElement("span");
      var partes = [pais(r.pais), r.dispositivo || "—", r.ruta || "/"];
      if (r.referente) partes.push("desde " + r.referente);
      que.textContent = partes.join(" · ");
      li.appendChild(cuando); li.appendChild(que); ol.appendChild(li);
    });
  }

  function pintarActividad(ol, recientes) {
    if (!recientes.length) {
      var v = document.createElement("li"); v.className = "vacio";
      v.textContent = "Nadie abrió un informe ni entró a una demo todavía."; ol.appendChild(v); return;
    }
    recientes.slice(0, 15).forEach(function (r) {
      var li = document.createElement("li");
      var cuando = document.createElement("time");
      cuando.dateTime = new Date(r.creado * 1000).toISOString();
      cuando.textContent = fechaHora.format(new Date(r.creado * 1000));
      var que = document.createElement("span");
      var titulo = visitas.proyectos[r.proyecto] ? visitas.proyectos[r.proyecto].titulo : r.proyecto;
      que.textContent = pais(r.pais) + " · " + r.dispositivo + " · " + (NOMBRES_TIPO[r.tipo] || r.tipo) + " de " + titulo;
      li.appendChild(cuando); li.appendChild(que); ol.appendChild(li);
    });
  }

  function cargar(slug) {
    $("editor").setAttribute("aria-busy", "true");
    api("GET", "/api/admin/proyectos/" + slug).then(function (d) {
      datos = d; sucio = false;
      pintarListaProyectos();
      $("titulo-proyecto").textContent = d.titulo;
      if (vista === "proyectos" || new URLSearchParams(location.search).get("p"))
        history.replaceState(null, "", location.pathname + "?p=" + slug + "#proyectos");
      $("resumen").value = d.resumen;
      $("publicado").checked = d.publicado;
      $("ver").href = "/proyecto?p=" + slug;
      $("estado-guardado").textContent = d.actualizado ? "Guardado." : "Todavía sin informe.";
      d.secciones = d.secciones.map(function (s) {
        return { titulo: s.titulo, texto: s.texto, imagenes: s.imagenes.map(function (i) { return i.id; }) };
      });
      pintarSecciones(); pintarArchivos();
    }).catch(function (e) { aviso(e.message); }).then(function () { $("editor").removeAttribute("aria-busy"); });
  }

  function marcar() { sucio = true; $("estado-guardado").textContent = "Hay cambios sin guardar."; }

  function campo(etiqueta, el) {
    var id = "c" + Math.random().toString(36).slice(2);
    var l = document.createElement("label"); l.htmlFor = id; l.textContent = etiqueta;
    el.id = id;
    var f = document.createDocumentFragment(); f.appendChild(l); f.appendChild(el); return f;
  }

  function boton(texto, fn, clase) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = texto;
    if (clase) b.className = clase;
    b.addEventListener("click", fn); return b;
  }

  function pintarSecciones() {
    var cont = $("secciones"); cont.textContent = "";
    var imagenes = datos.imagenes;
    if (!datos.secciones.length) {
      var v = document.createElement("p"); v.className = "vacio";
      v.textContent = "Este informe todavía no tiene secciones. Agregá una para contar el problema, la solución o el resultado.";
      cont.appendChild(v);
    }
    datos.secciones.forEach(function (s, i) {
      var fs = document.createElement("fieldset");
      var lg = document.createElement("legend"); lg.textContent = "Sección " + (i + 1); fs.appendChild(lg);
      var t = document.createElement("input"); t.type = "text"; t.maxLength = 200; t.value = s.titulo;
      t.addEventListener("input", function () { s.titulo = t.value; marcar(); });
      fs.appendChild(campo("Título", t));
      var tx = document.createElement("textarea"); tx.maxLength = 20000; tx.value = s.texto;
      tx.addEventListener("input", function () { s.texto = tx.value; marcar(); });
      fs.appendChild(campo("Texto", tx));
      if (imagenes.length) {
        var p = document.createElement("p"); p.className = "seccion__nota"; p.textContent = "Fotos de esta sección:";
        fs.appendChild(p);
        var g = document.createElement("div"); g.className = "elegir-fotos";
        imagenes.forEach(function (img) {
          var l = document.createElement("label");
          var c = document.createElement("input"); c.type = "checkbox"; c.checked = s.imagenes.indexOf(img.id) >= 0;
          c.addEventListener("change", function () {
            s.imagenes = s.imagenes.filter(function (x) { return x !== img.id; });
            if (c.checked) s.imagenes.push(img.id);
            marcar();
          });
          var m = document.createElement("img"); m.src = img.url; m.alt = img.descripcion || img.nombre;
          l.appendChild(c); l.appendChild(m); g.appendChild(l);
        });
        fs.appendChild(g);
      }
      var fila = document.createElement("div"); fila.className = "fila";
      if (i > 0) fila.appendChild(boton("Subir", function () { mover(i, -1); }));
      if (i < datos.secciones.length - 1) fila.appendChild(boton("Bajar", function () { mover(i, 1); }));
      fila.appendChild(boton("Quitar sección", function () {
        if (!confirm("¿Quitar la sección \"" + (s.titulo || "sin título") + "\"?")) return;
        datos.secciones.splice(i, 1); marcar(); pintarSecciones();
      }, "peligro"));
      fs.appendChild(fila);
      cont.appendChild(fs);
    });
  }

  function mover(i, d) {
    var s = datos.secciones.splice(i, 1)[0];
    datos.secciones.splice(i + d, 0, s); marcar(); pintarSecciones();
  }

  function pintarArchivos() {
    var ul = $("archivos"); ul.textContent = "";
    var todos = datos.imagenes.concat(datos.documentos);
    if (!todos.length) {
      var v = document.createElement("li"); v.className = "vacio";
      v.textContent = "Todavía no subiste nada para este proyecto."; ul.appendChild(v); return;
    }
    todos.forEach(function (a) {
      var li = document.createElement("li");
      var vista;
      if (a.tipo === "imagen") { vista = document.createElement("img"); vista.src = a.url; vista.alt = ""; }
      else { vista = document.createElement("a"); vista.className = "icono-doc"; vista.href = a.url; vista.target = "_blank"; vista.rel = "noopener"; vista.textContent = a.nombre.split(".").pop().toUpperCase(); }
      li.appendChild(vista);
      var cuerpo = document.createElement("div");
      var n = document.createElement("strong"); n.textContent = a.nombre + (a.portada ? " · portada" : ""); cuerpo.appendChild(n);
      var d = document.createElement("input"); d.type = "text"; d.maxLength = 300; d.value = a.descripcion;
      d.placeholder = a.tipo === "imagen" ? "Descripción (texto alternativo)" : "Título del documento";
      d.addEventListener("change", function () {
        api("PATCH", "/api/admin/archivos/" + a.id, { descripcion: d.value })
          .then(function (r) { a.descripcion = r.descripcion; aviso("Descripción guardada.", true); })
          .catch(function (e) { aviso(e.message); });
      });
      cuerpo.appendChild(campo("Descripción", d));
      var fila = document.createElement("div"); fila.className = "fila";
      if (a.tipo === "imagen" && !a.portada) fila.appendChild(boton("Usar de portada", function () {
        api("PATCH", "/api/admin/archivos/" + a.id, { portada: true }).then(function () { cargarSinPerder(); })
          .catch(function (e) { aviso(e.message); });
      }));
      fila.appendChild(boton("Borrar", function () {
        if (!confirm("¿Borrar \"" + a.nombre + "\"? No se puede deshacer.")) return;
        api("DELETE", "/api/admin/archivos/" + a.id).then(function () { cargarSinPerder(); aviso("Archivo borrado.", true); })
          .catch(function (e) { aviso(e.message); });
      }, "peligro"));
      cuerpo.appendChild(fila);
      li.appendChild(cuerpo);
      ul.appendChild(li);
    });
  }

  // Recarga archivos sin pisar lo que se está editando en las secciones.
  function cargarSinPerder() {
    api("GET", "/api/admin/proyectos/" + datos.slug).then(function (d) {
      var ids = {}; d.imagenes.forEach(function (i) { ids[i.id] = true; });
      datos.imagenes = d.imagenes; datos.documentos = d.documentos;
      actualizarEnLista({ archivos: d.imagenes.length + d.documentos.length });
      datos.secciones.forEach(function (s) { s.imagenes = s.imagenes.filter(function (x) { return ids[x]; }); });
      pintarSecciones(); pintarArchivos();
    }).catch(function (e) { aviso(e.message); });
  }

  // Eventos
  $("pedir").addEventListener("click", function (e) {
    ocupado(e.target, true);
    api("POST", "/api/admin/codigo").then(function () {
      aviso("Listo, revisá Telegram.", true); $("codigo").focus();
    }).catch(function (er) { aviso(er.message); }).then(function () { ocupado(e.target, false); });
  });

  $("form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = e.target.querySelector("button"); ocupado(b, true);
    api("POST", "/api/admin/entrar", { codigo: $("codigo").value })
      .then(function () { $("codigo").value = ""; aviso(""); return api("GET", "/api/admin/sesion"); })
      .then(function (s) { mostrarPanel(s.proyectos); })
      .catch(function (er) { aviso(er.message); }).then(function () { ocupado(b, false); });
  });

  $("salir").addEventListener("click", function () {
    api("POST", "/api/admin/salir").then(mostrarLogin, mostrarLogin);
  });

  $("actualizar-visitas").addEventListener("click", cargarVisitas);
  $("resumen").addEventListener("input", marcar);
  $("publicado").addEventListener("change", marcar);
  $("agregar").addEventListener("click", function () {
    datos.secciones.push({ titulo: "", texto: "", imagenes: [] }); marcar(); pintarSecciones();
    var ts = $("secciones").querySelectorAll("fieldset input[type=text]"); ts[ts.length - 1].focus();
  });

  $("guardar").addEventListener("click", function (e) {
    ocupado(e.target, true); $("estado-guardado").textContent = "Guardando…";
    api("PUT", "/api/admin/proyectos/" + datos.slug, {
      resumen: $("resumen").value, publicado: $("publicado").checked, secciones: datos.secciones
    }).then(function () {
      sucio = false; $("estado-guardado").textContent = "Guardado.";
      actualizarEnLista({ publicado: $("publicado").checked });
      aviso($("publicado").checked ? "Informe guardado y publicado." : "Informe guardado (sin publicar).", true);
    }).catch(function (er) { $("estado-guardado").textContent = "No se guardó."; aviso(er.message); })
      .then(function () { ocupado(e.target, false); });
  });

  $("subir").addEventListener("click", function (e) {
    var archivos = Array.prototype.slice.call($("archivo").files);
    if (!archivos.length) { aviso("Elegí uno o más archivos."); return; }
    ocupado(e.target, true);
    var errores = [], hechos = 0;
    var cadena = Promise.resolve();
    archivos.forEach(function (f) {
      cadena = cadena.then(function () {
        e.target.textContent = "Subiendo " + (hechos + 1) + " de " + archivos.length + "…";
        var fd = new FormData(); fd.append("archivo", f); fd.append("descripcion", $("desc-nueva").value);
        return api("POST", "/api/admin/proyectos/" + datos.slug + "/archivos", fd)
          .then(function () { hechos++; }, function (er) { hechos++; errores.push(f.name + ": " + er.message); });
      });
    });
    cadena.then(function () {
      e.target.textContent = "Subir"; ocupado(e.target, false);
      $("archivo").value = ""; $("desc-nueva").value = "";
      aviso(errores.length ? "Algunos no se subieron. " + errores.join(" · ") : "Archivos subidos.", !errores.length);
      cargarSinPerder();
    });
  });

  window.addEventListener("beforeunload", function (e) { if (sucio) { e.preventDefault(); e.returnValue = ""; } });

  // Enlace de entrada del bot de Telegram: /admin#enlace=<token> (un solo uso).
  // Se borra de la barra de direcciones antes de usarlo, para que no quede en el historial.
  var enlace = (location.hash.match(/^#enlace=([A-Za-z0-9_-]{20,100})$/) || [])[1];
  if (enlace) history.replaceState(null, "", location.pathname + location.search);

  function arrancar() {
    api("GET", "/api/admin/sesion").then(function (s) { mostrarPanel(s.proyectos); }, function () { mostrarLogin(); aviso(""); });
  }

  if (enlace) {
    api("POST", "/api/admin/entrar", { enlace: enlace })
      .then(function () { return api("GET", "/api/admin/sesion"); })
      .then(function (s) { mostrarPanel(s.proyectos); aviso("Entraste con el enlace de Telegram.", true); })
      .catch(function (e) { mostrarLogin(); aviso(e.message); });
  } else {
    arrancar();
  }
})();
