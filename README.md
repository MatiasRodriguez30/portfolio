# matidevs.site

Portfolio de Matías Rodríguez: https://www.matidevs.site

Sitio estático con [Astro](https://astro.build). Vercel lo publica desde `main` y arma una vista previa por cada pull request.

```bash
npm ci
npm run dev        # http://localhost:4321
npm run build      # deja el sitio en dist/
npm run revisar    # enlaces, imágenes, títulos y textos alternativos de dist/
node herramientas/servir.mjs 4321   # sirve dist/ con las direcciones y cabeceras de Vercel
```

## Dónde está cada cosa

| Carpeta | Qué tiene |
|---|---|
| `src/pages/` | Inicio, una página por proyecto y la documentación del MCP de POS Takana |
| `src/datos/` | Textos, funciones, pantallas y números de cada proyecto. **Se edita acá**, no en las páginas |
| `src/scripts/` | Animaciones (`escena`, `letras`), visor de capturas (`proyecto`), filtros del MCP (`mcp`) y visitas (`medir`) |
| `public/capturas/`, `public/videos/` | Pantallas y videos. Salen de copias locales con datos inventados |
| `public/admin*` | Panel privado: visitas e informes. Se entra con un código del bot de Telegram |
| `servidor/` | API de visitas e informes (FastAPI + SQLite). Corre en `portfolioapi.matidevs.site`; Vercel la ignora |

## Visitas

Se cuentan de forma anónima, sin cookies, y se respeta «No rastrear». Para saber de dónde viene alguien, compartí el enlace con `?de=nombre` (por ejemplo `https://www.matidevs.site/?de=linkedin`): aparece en **Campañas**.

El panel muestra personas, páginas, tiempo, hasta dónde bajan, qué proyecto abren, qué video miran, de dónde llegan y el recorrido de cada visita, comparado con el período anterior. Se puede bajar como planilla.

## API

```bash
pip install -r servidor/requirements-dev.txt && pytest servidor/tests
python herramientas/admin_local.py   # API local con visitas inventadas; imprime un enlace para entrar al panel
API=http://localhost:8096 node herramientas/servir.mjs 4321
```

La base se actualiza sola al arrancar: sólo agrega columnas y tablas. Al publicar cambios de los dos lados, primero la API y después el sitio.
