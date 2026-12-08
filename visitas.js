// Cuenta la visita de forma anónima (sin cookies ni almacenamiento local).
// Las estadísticas se ven sólo desde el bot de Telegram del dueño.
(function () {
  var host = location.hostname;
  if (host !== "matidevs.site" && host !== "www.matidevs.site") return; // ni local ni previews
  if (navigator.doNotTrack === "1" || navigator.globalPrivacyControl) return;
  if (!navigator.sendBeacon) return;
  var datos = JSON.stringify({ ruta: location.pathname, ref: document.referrer || "" });
  [
    "https://quepuedocursar.matidevs.site/api/portfolio/visita",
    "https://portfolioapi.matidevs.site/api/visita",
  ].forEach(function (url) {
    try {
      navigator.sendBeacon(url, new Blob([datos], { type: "text/plain" }));
    } catch (e) {
      // Si no se puede contar, no pasa nada.
    }
  });
})();
