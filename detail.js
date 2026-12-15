// Zine detail view: the content below and around the 3D zine when a zine is
// open (/<slug>). The 3D zine itself is drawn by hero.js.

import { makeCover, COVER_W, COVER_H } from './covers.js';
import { createGallery, createLightbox } from './gallery.js';
import { createReader } from './reader.js';

const CONFIG = {
  titleCounter: 1.05,       // the title counter-scrolls so it looks pinned
  scrollRange: 0.45,        // × viewport height (must match the zine choreography in hero.js)
  slideGap: 41, slideParallax: 0.12, snapDuration: 0.8,
  charStagger: 22, lineStagger: 80,   // ms
};

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const CART = '<i class="px btn__icon" style="--px:url(img/icons/pixel/shopping-shipping-cart.svg)" aria-hidden="true"></i>';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createDetailView({ zines, onOpenZine, onHome, showPill }) {
  const root = $('detail');
  const logo = document.querySelector('.nav__logo');
  const titleEl = $('zine-title');
  let current = null, visible = false;

  if (reduce) document.documentElement.classList.add('reduced');

  // ── Smooth scroll (only while a zine is open) ──────────────────────
  const lenis = (window.Lenis && !reduce) ? new window.Lenis({ lerp: 0.1, smoothWheel: true }) : null;
  lenis?.stop();
  const scroll = () => (visible ? (lenis ? lenis.scroll : window.scrollY) : 0);

  // ── Text reveal (chars / lines in masks) ───────────────────────────
  function splitChars(el) {
    const delay = Number(el.dataset.delay || 0);
    const text = el.dataset.text ?? el.textContent;
    el.dataset.text = text;
    el.setAttribute('aria-label', text);
    let n = 0;
    el.innerHTML = text.split(/(\s+)/).map(part => {
      if (/^\s+$/.test(part)) return ' ';
      const chars = [...part].map(ch => `<span class="rvl-mask" aria-hidden="true"><span class="rvl-unit" style="--d:${delay + n++ * CONFIG.charStagger}">${esc(ch)}</span></span>`).join('');
      return `<span class="rvl-word">${chars}</span>`;
    }).join('');
    el.classList.add('is-split');
  }

  function splitLines(el) {
    const delay = Number(el.dataset.delay || 0);
    const chunks = el.dataset.src.split(/<br\s*\/?>/i).map(c => { const d = document.createElement('div'); d.innerHTML = c; return d.textContent.trim(); });
    el.innerHTML = chunks.map(c => c.split(/\s+/).filter(Boolean).map(w => `<span class="rvl-measure">${esc(w)}</span>`).join(' ')).join('<br>');
    const lines = []; let top = null;
    el.querySelectorAll('.rvl-measure, br').forEach(node => {
      if (node.tagName === 'BR') { top = null; return; }
      if (top === null || Math.abs(node.offsetTop - top) > 2) { lines.push([]); top = node.offsetTop; }
      lines[lines.length - 1].push(node.textContent);
    });
    el.innerHTML = lines.map((words, i) =>
      `<span class="rvl-line-mask"><span class="rvl-unit" style="--d:${delay + i * CONFIG.lineStagger}">${esc(words.join(' '))}</span></span>`).join('');
    el.classList.add('is-split');
  }

  const revealIO = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-revealed'); revealIO.unobserve(e.target); }
  }, { rootMargin: '0px 0px -12% 0px' });

  function setupReveals() {
    root.querySelectorAll('[data-reveal], [data-reveal-self]').forEach(el => { el.classList.remove('is-revealed'); revealIO.unobserve(el); });
    root.querySelectorAll('[data-reveal="chars"]').forEach(splitChars);
    root.querySelectorAll('[data-reveal="lines"]').forEach(el => {
      if (!el.dataset.src) el.dataset.src = el.innerHTML;
      splitLines(el);
    });
    root.querySelectorAll('[data-reveal], [data-reveal-self]').forEach(el => {
      if (reduce) el.classList.add('is-revealed'); else revealIO.observe(el);
    });
  }
  let resizeT;
  addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (visible) root.querySelectorAll('[data-reveal="lines"]:not(.is-revealed)').forEach(splitLines); slider.measure(); }, 200);
  });

  // ── Content ────────────────────────────────────────────────────────
  function render(zine) {
    document.title = `${zine.title} — Junki Magazine`;
    const inkA = zine.inks?.[0] || '#FF48B0';
    root.style.setProperty('--ink-a', inkA);
    root.style.setProperty('--ink-b', zine.inks?.[1] || '#0078BF');
    root.style.setProperty('--tint', `color-mix(in srgb, ${inkA} 18%, #F2F0EB)`);

    titleEl.dataset.text = zine.title;
    $('hero-desc').dataset.src = esc(zine.intro || zine.description || '');
    $('hero-read').hidden = !zine.read;
    $('hero-order').innerHTML = zine.soon ? esc(zine.soon) : CART + (zine.price ? `Order a copy · ${window.junkiPrice(zine)}` : 'Order a copy');
    $('hero-order').disabled = !!zine.soon;

    const val = v => `<div class="zmeta__value">${v}</div>`;
    const inks = (zine.inks || []).map(c => `<i class="swatch" style="background:${esc(c)}"></i>`).join('');
    const cols = [
      zine.contents
        ? ['Includes', val(zine.contents.map(esc).join('<br>'))]
        : ['Contributors', val((zine.contributors?.length ? zine.contributors : ['—']).map(esc).join('<br>'))],
      ['Year', val(esc(zine.year ? String(zine.year) : '—'))],
      ['Format', `<div class="chips">${(zine.formats || ['A5', 'Stapled']).map(f => `<span class="chip">${esc(f)}</span>`).join('')}</div>`],
      ['Size', val(esc(zine.size || '148 × 210 mm'))],
      ['Pages', val(zine.pages ? esc(String(zine.pages)) : '—')],
      ['Printing', val(zine.printing ? esc(zine.printing) : `Cover: ${inks}Risograph, ${(zine.inks || []).length || 2} inks<br>Inside: Laser toner`)],
      ['Paper', val(esc(zine.paper ? zine.paper[0].toUpperCase() + zine.paper.slice(1) : '—'))],
      ['Edition', val(esc(zine.edition || '—'))],
    ];
    $('zmeta-table').innerHTML = '<span class="zmeta__rule"></span>' + cols.map(([label, value]) =>
      `<div class="zmeta__col"><p class="label zmeta__label">${esc(label)}</p>${value}</div>`).join('');

    buildOthers(zine);
    // the gallery is heavy to build (placeholder images, textures): wait until the zine has landed
    clearTimeout(galleryT); galleryT = setTimeout(() => { if (current === zine) slider.setZine(zine); }, 950);
  }

  for (const id of ['hero-order']) $(id).addEventListener('click', () => current && !current.soon && window.JunkiOrder?.open(current.slug));
  // scroll hint: glide down to the details

  // ── Photo gallery: bending ribbon + lightbox (gallery.js) ──────────
  function mix(hex, amt) {
    const n = parseInt(hex.slice(1), 16), p = [0xF2, 0xF0, 0xEB];
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(p[i] + (v - p[i]) * amt));
    return `rgb(${c.join(',')})`;
  }

  // canvas → image URL. toBlob encodes off the main thread; toDataURL froze the page
  // for ~150 ms per picture (that was the hitch on the first scroll).
  const toUrl = (c, q = 0.85) => new Promise(res => c.toBlob(b => res(b ? URL.createObjectURL(b) : ''), 'image/jpeg', q));
  // a cover shrunk to card size before encoding
  async function cardCover(z) {
    const big = await makeCover(z, 'front', { cell: 9 });
    const w = 420, h = Math.round(w * big.height / big.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(big, 0, 0, w, h);
    return toUrl(c);
  }

  async function sourcesFor(zine) {
    if (zine.spreads && zine.spreads.length) return zine.spreads;
    // Placeholders until real photos of the spreads are added in zines.js (spreads: [...])
    const inkA = zine.inks?.[0] || '#FF48B0', inkB = zine.inks?.[1] || '#0078BF';
    const [front, back] = await Promise.all([makeCover(zine, 'front', { cell: 8 }), makeCover(zine, 'back', { cell: 8 })]);
    const SW = 1200, SH = 860, ch = 645, cw = ch * COVER_W / COVER_H;
    // one picture per frame, so building them never freezes the page
    const make = async draw => { await new Promise(r => setTimeout(r, 16)); const c = document.createElement('canvas'); c.width = SW; c.height = SH; draw(c.getContext('2d')); return toUrl(c, 0.84); };
    const shadow = (ctx, fn) => { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18; fn(); ctx.restore(); };
    const out = [];
    for (const draw of [
      (ctx => { ctx.fillStyle = mix(inkA, 0.22); ctx.fillRect(0, 0, SW, SH);
        shadow(ctx, () => { ctx.drawImage(back, SW / 2 - cw, (SH - ch) / 2, cw, ch); ctx.drawImage(front, SW / 2, (SH - ch) / 2, cw, ch); }); }),
      (ctx => { ctx.fillStyle = mix(inkB, 0.25); ctx.fillRect(0, 0, SW, SH);
        ctx.translate(SW / 2, SH / 2); ctx.rotate(-0.08); shadow(ctx, () => ctx.drawImage(front, -cw / 2, -ch / 2, cw, ch)); }),
      (ctx => { ctx.fillStyle = '#F4F1EA'; ctx.fillRect(0, 0, SW, SH);
        ctx.fillStyle = inkB; for (let y = 15; y < SH; y += 20) for (let x = 15 + (y / 20 % 2) * 10; x < SW; x += 20) { const r = 7 * (x / SW); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#111'; ctx.font = '700 33px "Space Mono", monospace'; ctx.textAlign = 'center';
        ctx.fillText('SPREAD PHOTOS COMING SOON', SW / 2, SH / 2 + 15); }),
      (ctx => { ctx.fillStyle = mix(inkA, 0.4); ctx.fillRect(0, 0, SW, SH);
        ctx.translate(SW / 2, SH / 2); ctx.rotate(0.06); shadow(ctx, () => ctx.drawImage(back, -cw / 2, -ch / 2, cw, ch)); }),
    ]) out.push(await make(draw));
    return out;
  }

  const reader = createReader({
    onOpen: () => { lenis?.stop(); gallery.setPaused(true); },
    onClose: () => { if (visible) lenis?.start(); gallery.setPaused(false); },
  });
  $('hero-read').addEventListener('click', () => current && reader.open(current));

  const lightbox = createLightbox({
    onOpen: () => { lenis?.stop(); gallery.setPaused(true); },
    onClose: () => { if (visible) lenis?.start(); gallery.setPaused(false); },
  });
  const pin = $('ribbon-pin');
  // desktop: the gallery pins (sticky) while the page scrolls the ribbon through every photo;
  // the section is one screen tall plus the scroll that takes. Phones just swipe it.
  const pinMq = matchMedia('(min-width: 768px)');
  const PIN_RATE = 0.8;   // px of page scroll per px of ribbon travel
  function sizePin() {
    const t = pinMq.matches && gallery ? gallery.travel() : 0;
    const top = pin.getBoundingClientRect().top + scrollY, before = pin.offsetHeight;
    pin.style.height = t ? Math.round(innerHeight + t * PIN_RATE) + 'px' : '';
    // the gallery gets its full height once its photos are in: if you've already scrolled past
    // it, keep you where you are (otherwise the page grows above you and you land in the gallery)
    const delta = pin.offsetHeight - before;
    if (delta && visible && top + before <= scrollY + 1) {
      const y = (lenis ? lenis.targetScroll : scrollY) + delta;
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y);
    }
  }
  let gallery = null;
  gallery = createGallery({ root: $('slider'), showPill, onMeasure: () => sizePin(), onLightbox: (srcs, i, from) => lightbox.open(srcs, i, from) });
  pinMq.addEventListener('change', sizePin);
  let galleryToken = 0, galleryT = 0;
  const sourceCache = new Map();
  const slider = {
    async setZine(zine) {
      const my = ++galleryToken;
      if (!sourceCache.has(zine.slug)) sourceCache.set(zine.slug, sourcesFor(zine));
      const srcs = await sourceCache.get(zine.slug);
      if (my === galleryToken) gallery.setSources(srcs);
    },
    tick() {},
    measure() { gallery.measure(); },
  };

  // ── Other issues ───────────────────────────────────────────────────
  const row = $('others-row');
  const coverCache = new Map();
  let othersIO = null, othersT = 0;
  function buildOthers(zine) {
    const others = zines.filter(z => z.slug !== zine.slug);
    row.scrollLeft = 0;
    row.innerHTML = others.map(z => `
      <a class="card" href="${encodeURIComponent(z.slug)}" style="--ink-a:${esc(z.inks?.[0] || '#FF48B0')}" data-slug="${esc(z.slug)}">
        <span class="card__name"><strong>${esc(z.title)}</strong><span class="label">${esc(window.junkiPrice(z))}</span></span>
        <img class="card__cover" alt="" draggable="false">
        <span class="card__pill">See this issue</span>
      </a>`).join('');
    // covers are generated when the row comes close to the screen
    othersIO?.disconnect();
    let filled = false;
    const fill = async () => {
      if (filled) return; filled = true; othersIO.disconnect();
      for (const card of row.querySelectorAll('.card')) {
        const z = others.find(o => o.slug === card.dataset.slug);
        if (!coverCache.has(z.slug)) coverCache.set(z.slug, cardCover(z));
        card.querySelector('.card__cover').src = await coverCache.get(z.slug);
        await new Promise(r => setTimeout(r, 16));   // one per frame
      }
    };
    othersIO = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) fill(); }, { rootMargin: '600px 0px' });
    // usually done in idle time before you scroll there, so scrolling never waits on it
    clearTimeout(othersT);
    othersT = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (current === zine) fill(); }, { timeout: 1500 }), 2200);
    othersIO.observe(row);
  }
  // drag to scroll with a mouse; a drag doesn't count as a click
  let d = null;
  row.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button > 0) return; d = { x: e.clientX, s: row.scrollLeft, moved: false }; });
  addEventListener('pointermove', e => {
    if (!d) return;
    if (Math.abs(e.clientX - d.x) > 5) { d.moved = true; row.classList.add('is-dragging'); }
    if (d.moved) row.scrollLeft = d.s - (e.clientX - d.x);
  });
  addEventListener('pointerup', () => { if (d && d.moved) row.dataset.justDragged = '1'; d = null; row.classList.remove('is-dragging'); setTimeout(() => delete row.dataset.justDragged, 0); });
  row.addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card) return;
    e.preventDefault();
    if (row.dataset.justDragged) return;
    onOpenZine(card.dataset.slug);
  });
  row.addEventListener('dragstart', e => e.preventDefault());

  // links back to the carousel stay on this page
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-home]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    onHome();
  });

  // ── Show / hide ────────────────────────────────────────────────────
  function jumpTop() {
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    window.scrollTo(0, 0);
  }

  function show(zine) {
    current = zine;
    jumpTop();
    render(zine);
    visible = true;
    document.documentElement.classList.add('is-detail');
    root.setAttribute('aria-hidden', 'false');
    // restart the fade-in when switching between zines
    root.style.animation = 'none'; void root.offsetWidth; root.style.animation = '';
    setupReveals();
    lenis?.start();
    jumpTop();
  }

  function hide() {
    jumpTop();
    visible = false;
    current = null;
    lenis?.stop();
    document.documentElement.classList.remove('is-detail');
    root.setAttribute('aria-hidden', 'true');
    root.querySelectorAll('[data-reveal], [data-reveal-self]').forEach(el => { el.classList.remove('is-revealed'); revealIO.unobserve(el); });
    root.classList.remove('is-scrolled'); root.style.setProperty('--lead-o', '1');
    showPill(null);
    logo.style.setProperty('--logo-s', '1');
  }

  function tick(now) {
    if (lenis) lenis.raf(now);
    if (!visible) return;
    const sy = scroll();
    const range = CONFIG.scrollRange * innerHeight;
    logo.style.setProperty('--logo-s', lerp(1, 0.66, clamp(sy / 150, 0, 1)).toFixed(3));
    root.classList.toggle('is-scrolled', sy > 30);
    slider.tick(now);
    // the ribbon runs through its photos while the gallery is pinned (0 pinned → 1 released);
    // on phones (no pin) it drifts a little while the gallery passes through the screen
    const pr = pin.getBoundingClientRect();
    if (pr.bottom > 0 && pr.top < innerHeight) {
      const pinned = pr.height > innerHeight + 1;
      gallery.setScrollProgress(pinned ? clamp(-pr.top / (pr.height - innerHeight), 0, 1) : clamp((innerHeight - pr.top) / (innerHeight + pr.height), 0, 1));
    }
  }

  // Page-y (px) of the bottom of the "Order a copy" button in the zine hero, so phones can
  // start the 3D zine right under it. Uses layout offsets, so reveal animations don't move it.
  function heroButtonBottom() {
    const btn = $('hero-order'), lead = btn && btn.offsetParent, stage = $('stage');
    if (!btn || !lead || !visible) return 0;
    return stage.offsetTop + lead.offsetTop + btn.offsetTop + btn.offsetHeight;
  }

  // a smooth jump to a scroll position that goes through the smooth scroll when it's on (the tower uses it)
  window.junkiScrollTo = y => lenis ? lenis.scrollTo(y, { duration: 1.1 }) : scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  // Home and About scroll like a normal page too: start / stop the smooth scroll for them.
  function pageScroll(on) {
    jumpTop();
    if (on) lenis?.start(); else if (!visible) lenis?.stop();
    jumpTop();
  }

  return { show, hide, tick, scroll, heroButtonBottom, pageScroll, read: () => current && reader.open(current), get zine() { return current; } };
}
