// "Read the zine": a full-screen flipbook of the zine's scanned pages.
// Opened from the zine page when the zine has `read` set in zines.js, e.g.
//   read: { pages: 48, dir: 'img/zines/issue-01' }
// Pages live at <dir>/pages/01.jpg … and small thumbnails at <dir>/thumbs/01.jpg.
// Page turning: StPageFlip (page-flip on npm, MIT), loaded the first time it's needed.
// Pages load lazily: only the ones around the open spread get their image.

const PAGEFLIP_SRC = 'https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.js';
const RATIO = 1414 / 1000;   // page height / width (A5)
const pad = n => String(n).padStart(2, '0');

let libPromise = null;
function loadLib() {
  if (window.St?.PageFlip) return Promise.resolve();
  libPromise ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = PAGEFLIP_SRC; s.onload = res; s.onerror = () => { libPromise = null; rej(new Error('page-flip failed to load')); };
    document.head.appendChild(s);
  });
  return libPromise;
}

export function createReader({ onOpen, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'reader';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Read the zine');
  el.innerHTML = `
    <div class="reader__bar">
      <p class="reader__title label"></p>
      <button class="reader__close" type="button">Close <span aria-hidden="true">✕</span></button>
    </div>
    <div class="reader__stage"><div class="reader__book"></div></div>
    <div class="reader__controls">
      <button class="reader__nav reader__prev" type="button" aria-label="Previous page"><span aria-hidden="true">←</span></button>
      <p class="reader__count label" aria-live="polite"></p>
      <button class="reader__nav reader__next" type="button" aria-label="Next page"><span aria-hidden="true">→</span></button>
    </div>
    <div class="reader__thumbs" aria-label="Pages"></div>`;
  document.body.appendChild(el);

  const $ = s => el.querySelector(s);
  const stage = $('.reader__stage'), count = $('.reader__count'), thumbs = $('.reader__thumbs');
  let pf = null, book = null, zine = null, total = 0, pages = [], lastFocus = null, isOpen = false;

  const portrait = () => innerWidth < 768 && innerHeight > innerWidth;

  // give the pages around the current one their image
  function loadAround(i) {
    for (let k = Math.max(0, i - 3); k <= Math.min(total - 1, i + 5); k++) {
      const img = pages[k]?.querySelector('img');
      if (img && !img.src) img.src = img.dataset.src;
    }
  }

  function updateUi(i) {
    const p = portrait();
    // the cover and back cover show alone; inside, pages come in spreads (even + odd)
    let label;
    if (p || i === 0 || i === total - 1) label = `${i + 1}`;
    else { const l = i % 2 ? i : i - 1; label = `${l + 1}–${Math.min(l + 2, total)}`; }
    count.textContent = `${label} / ${total}`;
    $('.reader__prev').disabled = i <= 0;
    $('.reader__next').disabled = i >= total - 1;
    thumbs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('is-on', k === i || (!p && i > 0 && i < total - 1 && k === (i % 2 ? i + 1 : i - 1))));
    const on = thumbs.querySelector('.is-on');
    on?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    loadAround(i);
  }

  function build(startAt = 0) {
    pf?.destroy(); pf = null;
    stage.innerHTML = '<div class="reader__book"></div>';
    book = $('.reader__book');
    const p = portrait();
    const barH = 56, ctrlH = 64, thumbsH = p ? 0 : 96;
    const availH = innerHeight - barH - ctrlH - thumbsH - 24;
    const availW = innerWidth * (p ? 0.92 : 0.9);
    let pageW = p ? availW : availW / 2;
    let pageH = pageW * RATIO;
    if (pageH > availH) { pageH = availH; pageW = pageH / RATIO; }
    pageW = Math.round(pageW); pageH = Math.round(pageH);
    book.style.width = (p ? pageW : pageW * 2) + 'px';
    book.style.height = pageH + 'px';

    pages = [];
    for (let n = 1; n <= total; n++) {
      const pg = document.createElement('div');
      pg.className = 'reader__page';
      // covers are hard pages, the rest bend
      if (n === 1 || n === total) pg.dataset.density = 'hard';
      pg.innerHTML = `<img alt="Page ${n}" data-src="${zine.read.dir}/pages/${pad(n)}.jpg" draggable="false">`;
      book.appendChild(pg);
      pages.push(pg);
    }
    loadAround(startAt);
    pf = new window.St.PageFlip(book, {
      width: pageW, height: pageH, size: 'fixed',
      showCover: true, usePortrait: p, maxShadowOpacity: 0.35,
      mobileScrollSupport: false, swipeDistance: 20, flippingTime: 700, startPage: startAt,
    });
    pf.loadFromHTML(pages);
    pf.on('flip', e => updateUi(e.data));
    updateUi(startAt);
  }

  function buildThumbs() {
    thumbs.innerHTML = Array.from({ length: total }, (_, k) =>
      `<button type="button" data-i="${k}" aria-label="Page ${k + 1}"><img loading="lazy" alt="" src="${zine.read.dir}/thumbs/${pad(k + 1)}.jpg"><span>${k + 1}</span></button>`).join('');
  }

  async function open(z) {
    if (!z?.read) return;
    zine = z; total = z.read.pages;
    lastFocus = document.activeElement;
    $('.reader__title').textContent = `${z.title} · ${total} pages`;
    buildThumbs();
    el.classList.add('is-open'); isOpen = true;
    document.documentElement.classList.add('reader-open');
    onOpen?.();
    count.textContent = 'Loading…';
    try { await loadLib(); } catch (e) { count.textContent = 'Could not load the reader'; return; }
    if (!isOpen) return;
    build(0);
    $('.reader__close').focus({ preventScroll: true });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    el.classList.remove('is-open');
    document.documentElement.classList.remove('reader-open');
    setTimeout(() => { if (!isOpen) { pf?.destroy(); pf = null; stage.innerHTML = ''; } }, 400);
    onClose?.();
    lastFocus?.focus?.({ preventScroll: true });
  }

  $('.reader__close').addEventListener('click', close);
  $('.reader__prev').addEventListener('click', () => pf?.flipPrev());
  $('.reader__next').addEventListener('click', () => pf?.flipNext());
  thumbs.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (b && pf) { const i = Number(b.dataset.i); loadAround(i); pf.flip(i); }
  });
  // click the dark around the book to close
  stage.addEventListener('click', e => { if (e.target === stage) close(); });
  addEventListener('keydown', e => {
    if (!isOpen) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') pf?.flipNext();
    else if (e.key === 'ArrowLeft') pf?.flipPrev();
  });
  let rt = 0;
  addEventListener('resize', () => {
    if (!isOpen || !pf) return;
    clearTimeout(rt);
    rt = setTimeout(() => { const i = pf.getCurrentPageIndex(); build(i); }, 250);
  });

  return { open, close, get isOpen() { return isOpen; } };
}
