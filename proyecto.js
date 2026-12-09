// Arma el informe de un proyecto con lo que devuelve la API.
// Todo el texto se inserta con textContent: nada de HTML que venga de afuera.
(function () {
  var API = window.PORTFOLIO_API;
  var main = document.getElementById("informe");
  var slug = new URLSearchParams(location.search).get("p") || "";

  function el(tag, props, hijos) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "texto") e.textContent = props[k];
      else if (k === "clase") e.className = props[k];
      else e.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(h); });
    return e;
  }

  function parrafos(texto) {
    return String(texto || "").split(/\n\s*\n/).map(function (t) { return t.trim(); })
      .filter(Boolean).map(function (t) { return el("p", { texto: t }); });
  }

  var galeria = [];
  var indiceActual = 0;
  var ultimoDisparador = null;
  var visor = null;
  var cerrandoTimer = null;
  var sinAnimacion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

  function crearVisor() {
    if (visor) return visor;
    var contador = el("span", { clase: "visor__contador" });
    var original = el("a", { clase: "visor__enlace", target: "_blank", rel: "noopener", texto: "Original ↗" });
    var cerrar = el("button", { clase: "visor__btn", type: "button", texto: "Cerrar" });
    var prev = el("button", { clase: "visor__nav visor__nav--prev", type: "button", "aria-label": "Imagen anterior", texto: "←" });
    var sig = el("button", { clase: "visor__nav visor__nav--sig", type: "button", "aria-label": "Imagen siguiente", texto: "→" });
    var img = el("img", { clase: "visor__img", alt: "" });
    var pie = el("p", { clase: "visor__pie" });

    var barra = el("div", { clase: "visor__barra" }, [
      contador,
      el("div", { clase: "visor__acciones" }, [original, cerrar])
    ]);
    var escena = el("div", { clase: "visor__escena" }, [prev, img, sig]);
    var caja = el("div", { clase: "visor__caja" }, [barra, escena, pie]);
    var dlg = el("dialog", { clase: "visor", "aria-label": "Imagen ampliada" }, [caja]);

    cerrar.addEventListener("click", function () { cerrarVisor(); });
    prev.addEventListener("click", function () { moverVisor(-1); });
    sig.addEventListener("click", function () { moverVisor(1); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) cerrarVisor(); });
    dlg.addEventListener("cancel", function (e) {
      if (sinAnimacion && sinAnimacion.matches) return;
      e.preventDefault();
      cerrarVisor();
    });
    dlg.addEventListener("keydown", function (e) {
      if (galeria.length < 2) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); moverVisor(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); moverVisor(1); }
    });
    dlg.addEventListener("close", function () {
      dlg.classList.remove("visor--abierto");
      if (ultimoDisparador && document.contains(ultimoDisparador)) ultimoDisparador.focus();
    });

    // Swipe táctil izquierda/derecha para pasar capturas en celular
    var toqueX = 0, toqueY = 0;
    escena.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      toqueX = e.touches[0].clientX;
      toqueY = e.touches[0].clientY;
    }, { passive: true });
    escena.addEventListener("touchend", function (e) {
      if (galeria.length < 2 || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - toqueX;
      var dy = e.changedTouches[0].clientY - toqueY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        moverVisor(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    document.body.appendChild(dlg);
    visor = { dlg: dlg, img: img, pie: pie, contador: contador, original: original, prev: prev, sig: sig };
    return visor;
  }

  function pintarVisor(animar) {
    var v = crearVisor();
    var item = galeria[indiceActual];
    if (!item) return;
    var aplicar = function () {
      v.img.src = item.url;
      v.img.alt = item.descripcion || "Captura ampliada";
      v.pie.textContent = item.descripcion || "";
      v.pie.hidden = !item.descripcion;
      v.original.href = item.url;
      v.contador.textContent = (indiceActual + 1) + " / " + galeria.length;
      var varias = galeria.length > 1;
      v.prev.hidden = !varias;
      v.sig.hidden = !varias;
      requestAnimationFrame(function () { v.img.classList.remove("visor__img--cambiando"); });
    };
    if (animar && !(sinAnimacion && sinAnimacion.matches)) {
      v.img.classList.add("visor__img--cambiando");
      setTimeout(aplicar, 110);
    } else {
      v.img.classList.remove("visor__img--cambiando");
      aplicar();
    }
  }

  function moverVisor(delta) {
    if (!galeria.length) return;
    indiceActual = (indiceActual + delta + galeria.length) % galeria.length;
    pintarVisor(true);
  }

  function abrirVisor(idx, disparador) {
    if (cerrandoTimer) { clearTimeout(cerrandoTimer); cerrandoTimer = null; }
    indiceActual = idx;
    ultimoDisparador = disparador || null;
    pintarVisor(false);
    var v = crearVisor();
    if (!v.dlg.open) v.dlg.showModal();
    requestAnimationFrame(function () { v.dlg.classList.add("visor--abierto"); });
  }

  function cerrarVisor() {
    var v = crearVisor();
    if (!v.dlg.open) return;
    if (sinAnimacion && sinAnimacion.matches) { v.dlg.close(); return; }
    v.dlg.classList.remove("visor--abierto");
    if (cerrandoTimer) clearTimeout(cerrandoTimer);
    cerrandoTimer = setTimeout(function () {
      cerrandoTimer = null;
      if (v.dlg.open) v.dlg.close();
    }, 220);
  }

  function fotos(lista) {
    if (!lista.length) return null;
    return el("div", { clase: "informe__fotos" }, lista.map(function (f) {
      var idx = galeria.push(f) - 1;
      var img = el("img", { src: f.url, alt: f.descripcion || "", loading: "lazy", width: f.ancho, height: f.alto });
      var btn = el("button", {
        clase: "informe__foto-btn",
        type: "button",
        "aria-label": f.descripcion ? "Ampliar: " + f.descripcion : "Ampliar imagen"
      }, [img]);
      btn.addEventListener("click", function () { abrirVisor(idx, btn); });
      return el("figure", {}, [btn, f.descripcion ? el("figcaption", { texto: f.descripcion }) : null]);
    }));
  }

  function tamano(b) {
    return b > 1048576 ? (b / 1048576).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " MB"
      : Math.max(1, Math.round(b / 1024)) + " KB";
  }

  function mostrar(d) {
    galeria = [];
    document.title = d.titulo + " — Informe · Matías Rodríguez";
    var volver = main.querySelector(".informe__volver");
    main.textContent = "";
    main.appendChild(volver);
    main.appendChild(el("p", { clase: "etiqueta", texto: "Informe del proyecto" }));
    main.appendChild(el("h1", { texto: d.titulo }));
    main.appendChild(el("p", { clase: "aviso-demo" }, [
      el("strong", { texto: "Demo." }),
      document.createTextNode(" Versión de demostración con fines de portfolio y académicos.")
    ]));
    parrafos(d.resumen).forEach(function (p) { p.className = "informe__resumen"; main.appendChild(p); });

    var acciones = el("div", { clase: "informe__acciones" });
    var pdf = el("button", { clase: "boton boton--lleno", type: "button", texto: "Descargar en PDF" });
    pdf.addEventListener("click", function () { window.print(); });
    acciones.appendChild(pdf);
    main.appendChild(acciones);

    var usadas = {};
    d.secciones.forEach(function (s) {
      var sec = el("section", { clase: "informe__seccion" });
      if (s.titulo) sec.appendChild(el("h2", { texto: s.titulo }));
      parrafos(s.texto).forEach(function (p) { sec.appendChild(p); });
      s.imagenes.forEach(function (i) { usadas[i.id] = true; });
      var f = fotos(s.imagenes);
      if (f) sec.appendChild(f);
      main.appendChild(sec);
    });

    var resto = d.imagenes.filter(function (i) { return !usadas[i.id]; });
    if (resto.length) {
      main.appendChild(el("section", { clase: "informe__seccion" }, [el("h2", { texto: "Capturas" }), fotos(resto)]));
    }
    if (d.documentos.length) {
      main.appendChild(el("section", { clase: "informe__seccion" }, [
        el("h2", { texto: "Documentación" }),
        el("ul", { clase: "documentos" }, d.documentos.map(function (doc) {
          return el("li", {}, [
            el("a", { href: doc.url, texto: doc.descripcion || doc.nombre, rel: "noopener" }),
            el("span", { texto: doc.nombre.split(".").pop().toUpperCase() + " · " + tamano(doc.tamano) })
          ]);
        }))
      ]));
    }
    var fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Mendoza" })
      .format(new Date(d.actualizado * 1000));
    main.appendChild(el("p", { clase: "aviso-legal", texto:
      "Actualizado el " + fecha + ". Este proyecto es una demostración con fines de portfolio y académicos: " +
      "no es un servicio comercial y se ofrece tal cual, sin garantía. Las marcas de terceros pertenecen a sus dueños." }));
    main.appendChild(el("p", { clase: "solo-impresion", texto: "www.matidevs.site/proyecto?p=" + d.slug }));
  }

  function error(texto) {
    var volver = main.querySelector(".informe__volver");
    main.textContent = "";
    main.appendChild(volver);
    main.appendChild(el("h1", { texto: "Informe no disponible" }));
    main.appendChild(el("p", { clase: "estado", texto: texto }));
  }

  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return error("No se indicó un proyecto válido.");
  fetch(API + "/api/proyectos/" + slug)
    .then(function (r) {
      if (r.status === 404) throw new Error("Este proyecto todavía no tiene informe publicado.");
      if (!r.ok) throw new Error("No se pudo cargar el informe. Probá de nuevo en unos minutos.");
      return r.json();
    })
    .then(function (d) {
      mostrar(d);
      if (window.portfolioEvento) window.portfolioEvento(d.slug, "informe");
    })
    .catch(function (e) {
      error(e instanceof TypeError ? "No hay conexión con el servidor. Probá de nuevo en unos minutos." : e.message);
    });
})();
