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

  function fotos(lista) {
    if (!lista.length) return null;
    return el("div", { clase: "informe__fotos" }, lista.map(function (f) {
      var img = el("img", { src: f.url, alt: f.descripcion || "", loading: "lazy", width: f.ancho, height: f.alto });
      return el("figure", {}, [img, f.descripcion ? el("figcaption", { texto: f.descripcion }) : null]);
    }));
  }

  function tamano(b) {
    return b > 1048576 ? (b / 1048576).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " MB"
      : Math.max(1, Math.round(b / 1024)) + " KB";
  }

  function mostrar(d) {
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
