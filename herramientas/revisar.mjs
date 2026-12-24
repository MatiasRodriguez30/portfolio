// Revisa dist/: enlaces e imágenes que existan, textos alternativos, un solo h1, títulos distintos y nada ejecutable escrito en la página (la CSP lo bloquearía).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = fileURLToPath(new URL('../dist', import.meta.url)), fallas = [], titulos = new Map(), ids = new Map(), anclas = [];
const todos = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? todos(join(d, e.name)) : join(d, e.name)));
const archivos = todos(base), paginas = archivos.filter((f) => f.endsWith('.html'));
const donde = (u) => { const r = decodeURIComponent(u.split(/[?#]/)[0]); return [r === '/' ? '/index.html' : r, `${r}.html`].map((x) => join(base, x)).find((x) => existsSync(x) && statSync(x).isFile()); };
let enlaces = 0;
for (const f of paginas) {
  const h = readFileSync(f, 'utf8'), n = relative(base, f).replaceAll('\\', '/'), mal = (t) => fallas.push(`${n}: ${t}`);
  ids.set(f, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  if (n !== 'admin.html') {
    const h1 = (h.match(/<h1[\s>]/g) ?? []).length; if (h1 !== 1) mal(`${h1} títulos h1`);
    const t = h.match(/<title>([^<]*)/)?.[1]; if (!t) mal('sin title'); else if (titulos.has(t)) mal(`mismo title que ${titulos.get(t)}`); titulos.set(t, n);
    if (!/<meta name="description" content="[^"]{20,}/.test(h)) mal('sin descripción');
  }
  for (const [, a] of h.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>/g)) if (!a.includes('ld+json')) mal('hay un script escrito en la página');
  if (/\son[a-z]+="/.test(h)) mal('hay un manejador on…="" en el HTML');
  for (const [i] of h.matchAll(/<img\b[^>]*>/g)) if (!/\salt(=|\s|>)/.test(i)) mal(`imagen sin alt: ${i.slice(0, 80)}`);
  for (const [, u] of h.matchAll(/\s(?:href|src|poster|data-src|data-grande)="([^"]*)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(u)) continue;
    enlaces++;
    const x = u.startsWith('#') ? f : donde(u.startsWith('/') ? u : `/${u}`);
    if (!x) mal(`no existe ${u}`); else if (u.includes('#') && x.endsWith('.html')) anclas.push([n, x, u.split('#')[1]]);
  }
}
for (const [n, x, a] of anclas) if (a && n !== 'admin.html' && !ids.get(x)?.has(a)) fallas.push(`${n}: no existe el ancla #${a}`);
const mb = (fs) => (fs.reduce((a, f) => a + statSync(f).size, 0) / 1048576).toFixed(1);
console.log(`${paginas.length} páginas, ${enlaces} enlaces y archivos revisados. ${mb(archivos)} MB (videos ${mb(archivos.filter((f) => f.endsWith('.mp4')))}, imágenes ${mb(archivos.filter((f) => f.endsWith('.webp')))})`);
if (fallas.length) { console.error(fallas.join('\n')); process.exit(1); }
console.log('Todo bien.');
