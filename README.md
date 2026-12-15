# Junkimag
Junkimsg test site

## Pages and SEO

`index.html` is the app. `tools/build-pages.mjs` copies it into one page per address so search
engines and link previews see the right title, description, image and text:

- `/` → `index.html`, `/zines` → `zines.html`, `/about` → `about.html`
- `/<slug>` → `<slug>.html`, one per zine in `zines.js` (e.g. `/issue-05`)
- plus `sitemap.xml` and `robots.txt`

**After changing `index.html`, `zines.js` or `tools/site.config.json`, run:**

    node tools/build-pages.mjs

Link-preview images live in `img/og/` (`python3 tools/make-og.py` remakes them from the covers).
When the site moves to its own domain, change `url` in `tools/site.config.json` and run the build again.

## Domain and DNS

The site is **https://junkimagazine.com**, served by GitHub Pages (the `CNAME` file in this repo).

- **Domain** (registrar, yearly renewal, nameservers): Yayhosting, https://yayhosting.dk/client/clientarea.php?action=domaindetails#tabNameservers
  - Nameservers are set to `ns1.desec.io` and `ns2.desec.org`.
- **DNS records**: deSEC (free, non-profit), https://desec.io/domains/junkimagazine.com
  - `A @`: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 (GitHub Pages)
  - `AAAA @`: 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153
  - `CNAME www`: asieruxui.github.io.
  - Add any future records here, e.g. the TXT for Google Search Console or email (MX).

If the domain changes, update `CNAME` and `url` in `tools/site.config.json`, then run `node tools/build-pages.mjs`.

## Credits

- 3D furniture in the About tower: [KayKit Furniture Bits](https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0) by Kay Lousberg (CC0). The pieces used are merged into `models/furniture.glb`; layouts per flat are in `crew.js` (`LAYOUTS`).
