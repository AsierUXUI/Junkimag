// Builds the site's pages for search engines and link previews.
// Run from the repo root after changing index.html, zines.js or tools/site.config.json:
//
//     node tools/build-pages.mjs
//
// index.html is the one real page (the app). This fills its SEO block (title, description,
// link-preview tags, Google data) and writes a copy per address, so each has its own
// title, preview image and text that search engines can read:
//   index.html        → /
//   zines.html        → /zines
//   about.html        → /about
//   <slug>.html       → /issue-05 …  (one per zine in zines.js)
// plus sitemap.xml and robots.txt. The copies load the same app, which opens the right view.
// When the site moves to its own domain, change "url" in tools/site.config.json and run this again.
import fs from 'node:fs';
import vm from 'node:vm';

const cfg = JSON.parse(fs.readFileSync('tools/site.config.json', 'utf8'));
const SITE = cfg.url.endsWith('/') ? cfg.url : cfg.url + '/';
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync('zines.js', 'utf8'), ctx);
const ZINES = ctx.window.JUNKI_ZINES;
const template = fs.readFileSync('index.html', 'utf8');

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = p => new URL(p, SITE).href;
const isPlaceholder = s => !s || /placeholder/i.test(s);
const priceNum = z => { const m = String(z.price || '').match(/[\d.,]+/); return m ? m[0].replace(',', '.') : null; };
const zineDesc = z => {
  const d = !isPlaceholder(z.description) ? z.description : !isPlaceholder(z.intro) ? z.intro : null;
  if (d) return d;
  if (z.kind === 'set') return `The Junki Magazine box set: ${z.soon || 'coming soon'}.`;
  return `${z.title} of Junki Magazine, a risograph-printed comics and art zine` +
    (z.pages ? `, ${z.pages} pages` : '') + (z.year ? `, ${z.year}` : '') + '. Flip through it, read it online and order a copy.';
};
const ogImage = z => (fs.existsSync(`img/og/${z.slug}.jpg`) ? `img/og/${z.slug}.jpg` : 'img/og/home.jpg');

const org = { '@type': 'Organization', '@id': SITE + '#org', name: cfg.name, url: SITE, logo: abs('img/icon-512.png'), sameAs: [cfg.instagram], email: cfg.email,
  ...(cfg.company ? { legalName: cfg.company } : {}), ...(cfg.cvr ? { vatID: cfg.cvr.replace(/-/g, '') } : {}) };

function head({ title, description, path, image, type = 'website', ld, preload = [] }) {
  const url = abs(path);
  return [
    // the covers the page opens on start downloading with the page itself, not after the 3D code
    ...preload.filter(Boolean).map((src, i) => `<link rel="preload" as="image" href="${esc(src)}"${i ? '' : ' fetchpriority="high"'}>`),
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="${esc(cfg.name)}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(abs(image))}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(abs(image))}">`,
    `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>`,
  ].map(l => '  ' + l).join('\n');
}

// readable text + links to every issue, for search engines (and screen readers)
function body(main) {
  const list = ZINES.map(z => `<li><a href="${esc(z.slug)}">${esc(z.title)}</a>${z.year ? ` (${esc(z.year)})` : ''}</li>`).join('');
  return `  <div class="sr-only" id="seo-copy">\n    ${main}\n    <nav aria-label="All issues"><h2>All issues</h2><ul>${list}</ul></nav>\n  </div>`;
}

function zineText(z) {
  const bits = [];
  if (z.contributors?.length) bits.push(`<li>By ${esc(z.contributors.join(', '))}</li>`);
  if (z.contents?.length) bits.push(`<li>Contents: ${esc(z.contents.join(', '))}</li>`);
  if (z.pages) bits.push(`<li>${esc(z.pages)} pages, ${esc(z.format || 'A5, stapled')}</li>`);
  bits.push(`<li>${z.printing ? esc(z.printing) : 'Cover printed in Risograph, insides in laser toner'}</li>`);
  if (z.year) bits.push(`<li>Published ${esc(z.year)}</li>`);
  const price = z.soon || [z.price, z.priceDkk].filter(Boolean).join(' / ');
  if (price) bits.push(`<li>${esc(price)}</li>`);
  const intro = !isPlaceholder(z.intro) && z.intro !== z.description ? `<p>${esc(z.intro)}</p>` : '';
  return `<article><h2>${esc(z.title)}</h2><p>${esc(zineDesc(z))}</p>${intro}<ul>${bits.join('')}</ul></article>`;
}

function render(t, { head: h, body: b, h1 }) {
  const out = t
    .replace(/(<!-- SEO:START[^\n]*-->)[\s\S]*?(<!-- SEO:END -->)/, (_, a, c) => a + '\n' + h + '\n  ' + c)
    .replace(/(<!-- SEO-BODY:START -->)[\s\S]*?(<!-- SEO-BODY:END -->)/, (_, a, c) => a + '\n' + b + '\n  ' + c)
    .replace(/(<!-- SEO-H1 -->)[\s\S]*?(<!-- \/SEO-H1 -->)/, (_, a, c) => a + esc(h1) + c);
  if (!out.includes('id="seo-copy"')) throw new Error('index.html is missing the SEO markers');
  return out;
}

const pages = [];
const itemList = { '@type': 'ItemList', name: 'Junki Magazine issues', itemListElement: ZINES.map((z, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(z.slug), name: z.title })) };

pages.push({ file: 'index.html', path: '', h1: cfg.name, head: head({ title: cfg.name, description: cfg.description, path: '', image: 'img/og/home.jpg',
  ld: [org, { '@type': 'WebSite', name: cfg.name, url: SITE, publisher: { '@id': org['@id'] } }] }),
  body: body(`<p>${esc(cfg.description)}</p>`) });
pages.push({ file: 'zines.html', path: 'zines', h1: `Zines — ${cfg.name}`, head: head({ title: `Zines — ${cfg.name}`, description: cfg.zinesDescription, path: 'zines', image: 'img/og/home.jpg', preload: [ZINES[0]?.front?.replace('/pages/', '/preview/'), ZINES[0]?.front],
  ld: [org, { ...itemList, url: abs('zines') }] }),
  body: body(`<p>${esc(cfg.zinesDescription)}</p>${ZINES.map(zineText).join('')}`) });
pages.push({ file: 'about.html', path: 'about', h1: `About — ${cfg.name}`, head: head({ title: `About — ${cfg.name}`, description: cfg.aboutDescription, path: 'about', image: 'img/og/home.jpg',
  ld: [org, { '@type': 'AboutPage', name: `About ${cfg.name}`, url: abs('about'), about: { '@id': org['@id'] } }] }),
  body: body(`<p>${esc(cfg.aboutDescription)}</p>`) });

for (const z of ZINES) {
  const title = `${z.title} — ${cfg.name}`, desc = zineDesc(z);
  const images = [z.front, z.back].filter(Boolean).map(abs);
  const product = { '@type': 'Product', name: `${cfg.name} ${z.title}`, url: abs(z.slug), description: desc, brand: { '@id': org['@id'] },
    ...(images.length ? { image: images } : {}), category: 'Books > Comics & Graphic Novels' };
  const n = priceNum(z);
  if (n && !z.soon) product.offers = { '@type': 'Offer', price: n, priceCurrency: cfg.currency, availability: 'https://schema.org/InStock', url: abs(z.slug), seller: { '@id': org['@id'] } };
  pages.push({ file: `${z.slug}.html`, path: z.slug, h1: title, head: head({ title, description: desc, path: z.slug, image: ogImage(z), type: 'product', preload: [z.front?.replace('/pages/', '/preview/'), z.front], ld: [org, product,
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Zines', item: abs('zines') }, { '@type': 'ListItem', position: 2, name: z.title, item: abs(z.slug) }] }] }),
    body: body(zineText(z)) });
}

const reserved = new Set(['index', 'zines', 'about', 'catalog', 'zine', 'icons', '404']);
for (const z of ZINES) if (reserved.has(z.slug)) throw new Error(`zines.js: the slug "${z.slug}" is taken by another page`);

for (const p of pages) {
  let html = render(template, p);
  if (p.file !== 'index.html') html = html.replace('<html lang="en"', '<html lang="en" data-page="' + esc(p.path) + '"');
  // the landing's loading picture only matters on the home page
  if (p.file !== 'index.html') html = html.replace(/\n\s*<link rel="preload" as="image" href="img\/falling-guy\.webp">/, '');
  fs.writeFileSync(p.file, html);
}
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  pages.map(p => `  <url><loc>${esc(abs(p.path))}</loc><lastmod>${today}</lastmod></url>`).join('\n') + '\n</urlset>\n');
fs.writeFileSync('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('sitemap.xml')}\n`);
console.log(`built ${pages.length} pages + sitemap.xml + robots.txt for ${SITE}`);
