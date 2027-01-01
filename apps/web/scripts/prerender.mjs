// Prerender per-route SEO meta into static HTML for indexable routes, so
// crawlers see the right title/description/canonical before any JS runs.
// dist/index.html is the prerendered home page (filesystem wins for "/");
// the plain SPA shell (no canonical) is kept as dist/app.html for the known
// dynamic routes rewritten in vercel.json, so they never canonicalise to
// home. Unknown paths get dist/404.html (same shell, so the app renders its
// not-found view) served with a real 404 status instead of a soft 200.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME_SEO, SITE_ORIGIN, STATIC_SEO } from '../src/seo.js';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const shell = await readFile(join(dist, 'index.html'), 'utf8');
const esc = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function render({ title, description, path }) {
  const url = `${SITE_ORIGIN}${path}`;
  return shell
    .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace('</head>', `<meta property="og:url" content="${url}"><link rel="canonical" href="${url}"></head>`);
}

await writeFile(join(dist, 'app.html'), shell);
const notFound = shell
  .replace(/<title>.*?<\/title>/, '<title>Page not found — Part-Timers</title>')
  .replace('</head>', '<meta name="robots" content="noindex"></head>');
await writeFile(join(dist, '404.html'), notFound);
// Share scrapers and iOS do not render an SVG og:image / touch icon, so
// emit real PNGs at build time from the PNG embedded in public/logo.svg
// (384x384, the full-size logo; pages use the lighter logo-small.svg).
const logoSvg = await readFile(join(dist, 'logo.svg'), 'utf8');
const embedded = logoSvg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
if (!embedded) throw new Error('prerender: no embedded PNG found in dist/logo.svg');
const logoPng = Buffer.from(embedded[1], 'base64');
await writeFile(join(dist, 'og-image.png'), logoPng);
await writeFile(join(dist, 'apple-touch-icon.png'), logoPng);
console.log(`wrote 404.html, og-image.png and apple-touch-icon.png (${logoPng.length} bytes)`);
await writeFile(join(dist, 'index.html'), render(HOME_SEO));
console.log(`prerendered / canonical ${SITE_ORIGIN}${HOME_SEO.path}`);
for (const [route, meta] of Object.entries(STATIC_SEO)) {
  await mkdir(join(dist, route), { recursive: true });
  await writeFile(join(dist, route, 'index.html'), render(meta));
  console.log(`prerendered /${route} canonical ${SITE_ORIGIN}${meta.path}`);
}
