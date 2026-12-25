import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
export default defineConfig({
  vite: { build: { assetsInlineLimit: 0 } }, // nada de scripts dentro de la página: la CSP no los deja
  site: 'https://www.matidevs.site',
  build: { format: 'file', assets: 'est' },
  trailingSlash: 'never',
  integrations: [sitemap()],
  devToolbar: { enabled: false },
});
