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
