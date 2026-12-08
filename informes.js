// Suma "Ver informe" (y la portada) a los proyectos que tienen informe publicado.
// Si la API no responde, la página queda igual que siempre.
(function () {
  var API = "https://portfolioapi.matidevs.site";
  if (!window.fetch) return;
  fetch(API + "/api/proyectos")
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (lista) {
      lista.forEach(function (p) {
        if (!p.informe) return;
        var li = document.querySelector('.proyecto[data-slug="' + p.slug + '"]');
        if (!li) return;
        var enlaces = li.querySelector(".enlaces");
        if (enlaces) {
          var item = document.createElement("li");
          var a = document.createElement("a");
          a.href = "/proyecto?p=" + encodeURIComponent(p.slug);
          a.className = "enlace-informe";
          a.textContent = "Ver informe";
          item.appendChild(a);
          enlaces.insertBefore(item, enlaces.firstChild);
        }
        if (p.portada) {
          var img = document.createElement("img");
          img.className = "proyecto__portada";
          img.src = p.portada.url;
          img.alt = p.portada.descripcion || "Captura de " + p.titulo;
          img.loading = "lazy";
          img.width = p.portada.ancho; img.height = p.portada.alto;
          var titulo = li.querySelector(".proyecto__sub") || li.querySelector("h3");
          titulo.insertAdjacentElement("afterend", img);
        }
      });
    })
    .catch(function () {});
})();
