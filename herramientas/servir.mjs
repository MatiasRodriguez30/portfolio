// Sirve dist/ como lo hace Vercel (direcciones sin .html y videos por partes). node herramientas/servir.mjs [puerto]. Con API=http://… el admin usa esa API.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = fileURLToPath(new URL('../dist', import.meta.url)), puerto = +(process.argv[2] ?? 4321);
const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.xml': 'text/xml', '.txt': 'text/plain', '.json': 'application/json' };
const reglas = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers.map((h) => [new RegExp(`^${h.source}$`), h.headers]);
createServer((q, r) => {
  for (const [cual, hs] of reglas) if (cual.test(q.url.split('?')[0])) for (const h of hs) if (h.key !== 'Cache-Control') r.setHeader(h.key, process.env.API ? h.value.replaceAll('https://portfolioapi.matidevs.site', `$& ${process.env.API}`) : h.value);
  const ruta = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  if (ruta === 'config.js' && process.env.API) { r.writeHead(200, { 'content-type': tipos['.js'] }); return r.end(`window.PORTFOLIO_API = ${JSON.stringify(process.env.API)};`); }
  const f = [ruta || 'index.html', `${ruta}.html`].map((x) => join(base, x)).find((x) => x.startsWith(base) && existsSync(x) && statSync(x).isFile());
  if (!f) { r.writeHead(404, { 'content-type': tipos['.html'] }); return existsSync(join(base, '404.html')) ? createReadStream(join(base, '404.html')).pipe(r) : r.end('No está'); }
  const { size } = statSync(f), tipo = tipos[extname(f)] ?? 'application/octet-stream', m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '');
  if (!m) { r.writeHead(200, { 'content-type': tipo, 'content-length': size, 'accept-ranges': 'bytes' }); return createReadStream(f).pipe(r); }
  const a = +m[1], b = m[2] ? +m[2] : size - 1;
  r.writeHead(206, { 'content-type': tipo, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${size}`, 'accept-ranges': 'bytes' }); createReadStream(f, { start: a, end: b }).pipe(r);
}).listen(puerto, '127.0.0.1', () => console.log(`http://localhost:${puerto}`));
