// ── Junki zines ──────────────────────────────────────────────────────
// One list, used by the home page hero and by the catalog.
// Add, remove or edit entries here.
//
//   slug          the zine's address: /<slug> (e.g. /issue-05); keep it lowercase, no spaces
//   title         shown in the hero meta block and on the catalog card
//   issue         printed on the cover ("Nº 01")
//   year          leave null until known (shows "—")
//   contributors  names, shown stacked in the hero
//   price         euro price, e.g. '€10'
//   priceDkk      Danish kroner price, e.g. '75 kr'; shown next to the euro price
//   description   catalog card text
//   front / back  optional image paths for real cover scans. When empty,
//                 a riso-style placeholder cover is generated.
//   inks          two riso ink colours for the generated cover
//   paper         'uncoated' (matte) or 'glossy'
//   kind          'set' for the box set (a slipcase with all the zines, poster and
//                 stickers); it is shown last in the carousel
//   contents      for the box set: what's inside, shown instead of contributors
//   format        shown in the home page table; defaults to 'A5, stapled'
//
// Optional, used on the zine's own page (/<slug>):
//   intro         paragraph under the hero (falls back to description)
//   pages         number of pages, shown in the details table, e.g. 24
//   size          page size, e.g. '148 × 210 mm' (that's the default)
//   printing      how it was printed (default: cover in Risograph with its inks, insides in laser toner)
//   hidden        true: left off the site for now (no carousel, page, order option or sitemap); remove to show it again
//   soon          not out yet: shows this text instead of the price and can't be ordered, e.g. 'Coming soon 😈'
//   edition       how many editions were printed, e.g. '3 editions' (shows "—" until set)
//   formats       little round chips in the details table, e.g. ['A5', '24 pp']
//   read          scanned pages for "Read the zine" (flipbook), e.g. { pages: 48, dir: 'img/zines/issue-01' }
//                 pages go in <dir>/pages/01.jpg … (1000 × 1414 px) and thumbnails in <dir>/thumbs/01.jpg (120 px wide)
//   spreads       photos for the ribbon gallery (click to enlarge), e.g. ['img/issue-01/spread-1.jpg', ...]
//                 any shape works: wide spreads, single pages, photos. Until then it shows
//                 placeholder images built from the covers
//
// Everything below is placeholder copy. Replace it with the real issues.
// Newest first: the carousel shows them in this order.
// close-up shots of drawings from inside the pages: <dir>/details/01.jpg … (1200 × 900 px)
const detailShots = (slug, n = 8) => Array.from({ length: n }, (_, i) => `img/zines/${slug}/details/${String(i + 1).padStart(2, '0')}.jpg`);
window.JUNKI_ZINES = [
  { slug: 'issue-06', title: 'Issue 06', issue: 'Nº 06', contributors: ['Contributor C', 'Contributor G'], pages: 56, read: { pages: 56, dir: 'img/zines/issue-06' }, spreads: detailShots('issue-06'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 06.', intro: 'Placeholder intro for issue 06. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2026, front: 'img/zines/issue-06/pages/01.jpg', back: 'img/zines/issue-06/pages/56.jpg', inks: ['#765BA7', '#00A95C'], edition: '3 editions', paper: 'glossy' },
  { slug: 'issue-05', title: 'Issue 05', issue: 'Nº 05', contributors: ['Contributor A'], pages: 56, read: { pages: 56, dir: 'img/zines/issue-05' }, spreads: detailShots('issue-05'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 05.', intro: 'Placeholder intro for issue 05. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2025, front: 'img/zines/issue-05/pages/01.jpg', back: 'img/zines/issue-05/pages/56.jpg', inks: ['#FF6C2F', '#765BA7'], edition: '1 edition', paper: 'uncoated' },
  { slug: 'issue-04', title: 'Issue 04', issue: 'Nº 04', contributors: ['Contributor D', 'Contributor E', 'Contributor F'], pages: 56, read: { pages: 56, dir: 'img/zines/issue-04' }, spreads: detailShots('issue-04'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 04.', intro: 'Placeholder intro for issue 04. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2025, front: 'img/zines/issue-04/pages/01.jpg', back: 'img/zines/issue-04/pages/56.jpg', inks: ['#0078BF', '#FFE800'], edition: '4 editions', paper: 'uncoated' },
  { slug: 'issue-03', title: 'Issue 03', issue: 'Nº 03', contributors: ['Contributor B'], pages: 56, read: { pages: 56, dir: 'img/zines/issue-03' }, spreads: detailShots('issue-03'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 03.', intro: 'Placeholder intro for issue 03. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2024, front: 'img/zines/issue-03/pages/01.jpg', back: 'img/zines/issue-03/pages/56.jpg', inks: ['#00A95C', '#FF6C2F'], edition: '3 editions', paper: 'glossy' },
  { slug: 'issue-02', title: 'Issue 02', issue: 'Nº 02', contributors: ['Contributor A', 'Contributor C'], pages: 56, read: { pages: 56, dir: 'img/zines/issue-02' }, spreads: detailShots('issue-02'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 02.', intro: 'Placeholder intro for issue 02. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2023, front: 'img/zines/issue-02/pages/01.jpg', back: 'img/zines/issue-02/pages/56.jpg', inks: ['#FFE800', '#FF48B0'], edition: '3 editions', paper: 'uncoated' },
  { slug: 'issue-01', title: 'Issue 01', issue: 'Nº 01', contributors: ['Contributor A', 'Contributor B'], pages: 48, read: { pages: 48, dir: 'img/zines/issue-01' }, spreads: detailShots('issue-01'), price: '€10', priceDkk: '75 kr', description: 'Placeholder description for issue 01.', intro: 'Placeholder intro for issue 01. A few lines about what is inside: the stories, the drawings, who made it and where it was printed. Replace this with the real text in zines.js.', year: 2023, front: 'img/zines/issue-01/pages/01.jpg', back: 'img/zines/issue-01/pages/48.jpg', inks: ['#FF48B0', '#0078BF'], edition: '3 editions', paper: 'uncoated' },
  // The box set: always keep it last.
  { slug: 'box-set', kind: 'set', hidden: true, title: 'Box Set', issue: 'Nº 07', year: null, contributors: [], contents: ['Issues Nº 01–06', 'Poster', 'Stickers'], format: 'Slipcase, poster & stickers', formats: ['Slipcase', 'Poster', 'Stickers'], price: '', priceDkk: '', soon: 'Coming soon 😈', printing: '—', description: 'Coming soon 😈', intro: 'Coming soon 😈', front: '', back: '', inks: ['#FF48B0', '#0078BF'], paper: 'uncoated' },
];
// entries marked hidden stay in the list above but don't appear anywhere on the site
window.JUNKI_ZINES = window.JUNKI_ZINES.filter(z => !z.hidden);

// "€10 / 75 kr": how a price is shown everywhere on the site
window.junkiPrice = z => (z && z.soon) || [z && z.price, z && z.priceDkk].filter(Boolean).join(' / ');
