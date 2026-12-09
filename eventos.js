// Cuenta, de forma anónima, qué proyectos miran: informe abierto, clic a la demo
// o al código. Sin cookies ni almacenamiento local. Solo en matidevs.site y
// respetando "No rastrear" / GPC. Las cifras se ven en el admin del portfolio.
(function () {
  var host = location.hostname;
  var activo = (host === "matidevs.site" || host === "www.matidevs.site") &&
    navigator.doNotTrack !== "1" && !navigator.globalPrivacyControl && !!navigator.sendBeacon;

  window.portfolioEvento = function (proyecto, tipo) {
    if (!activo) return;
    try {
      navigator.sendBeacon("https://portfolioapi.matidevs.site/api/evento",
        new Blob([JSON.stringify({ p: proyecto, t: tipo })], { type: "text/plain" }));
    } catch (e) { /* si no se puede contar, no pasa nada */ }
  };

  // Descargas del CV: se cuentan como visita a la ruta /cv.pdf.
  document.addEventListener("click", function (e) {
    if (!activo || !(e.target.closest && e.target.closest("a[data-cv]"))) return;
    try {
      navigator.sendBeacon("https://portfolioapi.matidevs.site/api/visita",
        new Blob([JSON.stringify({ ruta: "/cv.pdf", ref: document.referrer || "" })], { type: "text/plain" }));
    } catch (err) { /* si no se puede contar, no pasa nada */ }
  });

  // Clics en los enlaces de cada proyecto de la portada.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".proyecto[data-slug] .enlaces a");
    if (!a || a.classList.contains("enlace-informe")) return;
    var slug = a.closest(".proyecto").getAttribute("data-slug");
    var codigo = /(^|\.)github\.com$/.test(a.hostname);
    window.portfolioEvento(slug, codigo ? "codigo" : "demo");
  });
})();
