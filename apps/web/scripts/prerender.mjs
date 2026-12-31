// Prerender per-route SEO meta into static HTML for indexable routes, so
// crawlers see the right title/description/canonical before any JS runs.
// Home goes into dist/index.html itself: the filesystem serves it for "/"
// ahead of any rewrite, so a separate home page would never be reached.
// The plain SPA shell (no canonical) moves to dist/app.html, which the
// catch-all rewrite serves for dynamic routes; setSeo injects their meta.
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
await writeFile(join(dist, 'index.html'), render(HOME_SEO));
console.log(`prerendered / canonical ${SITE_ORIGIN}${HOME_SEO.path}`);

for (const [route, meta] of Object.entries(STATIC_SEO)) {
  await mkdir(join(dist, route), { recursive: true });
  await writeFile(join(dist, route, 'index.html'), render(meta));
  console.log(`prerendered /${route} canonical ${SITE_ORIGIN}${meta.path}`);
}
