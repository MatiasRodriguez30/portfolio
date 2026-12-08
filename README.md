# matidevs.site

Portfolio personal de Matías Rodríguez: página estática (HTML y CSS, sin build) publicada en Vercel en https://matidevs.site.

Para verla local, abrí `index.html` o serví la carpeta con `python -m http.server`.

## Informes y admin

- `proyecto?p=<slug>`: informe público de cada proyecto (resumen, secciones con fotos,
  capturas y documentación). El botón "Descargar en PDF" usa la impresión del navegador,
  con estilos propios para papel.
- `admin`: se entra con un código de 6 dígitos que manda el bot de Telegram. Desde ahí se
  escriben los informes, se suben imágenes y documentos y se elige la portada.
- `servidor/`: la API (FastAPI + SQLite) que guarda todo. Corre en el homelab en
  `/srv/datos/portfolio` (disco USB) y se publica como `portfolioapi.matidevs.site`.
  Vercel la ignora (`.vercelignore`). Tests: `pip install -r servidor/requirements-dev.txt && pytest servidor/tests`.
