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

// StPageFlip folds a page from wherever the pointer is, so a grab in the middle of a
// page made the corner jump to the cursor (only corner grabs felt right). Instead, a
// grab anywhere holds the nearest corner, and the corner moves faster than the pointer.
// A short pull is enough to turn the page: let go after ~70px toward the spine and it
// finishes the turn; less than that and it falls back.
const DRAG_GAIN = 2.2, TURN_PX = 70;
function grabAnywhere(pf, book) {
  let g = null;
  const start = pf.startUserTouch.bind(pf), move = pf.userMove.bind(pf), stop = pf.userStop.bind(pf);
  pf.startUserTouch = pos => {
    const w = book.clientWidth, h = book.clientHeight;
    const corner = { x: pos.x > w / 2 ? w - 2 : 2, y: pos.y > h / 2 ? h - 2 : 2 };
    g = { corner, from: pos, right: pos.x > w / 2 };
    start(corner);
  };
  const shift = pos => g ? { x: g.corner.x + (pos.x - g.from.x) * DRAG_GAIN, y: g.corner.y + (pos.y - g.from.y) * DRAG_GAIN } : pos;
  pf.userMove = (pos, isTouch) => move(shift(pos), isTouch);
  pf.userStop = (pos, isSwipe) => {
    if (!g) return stop(pos, isSwipe);
    const dx = pos.x - g.from.x, w = book.clientWidth, from = shift(pos), right = g.right;
    g = null;
    // pulled far enough toward the spine: glide the corner past it (the library only
    // finishes a turn whose fold has crossed the middle), then let go so it lands
    if (isSwipe || !(right ? dx < -TURN_PX : dx > TURN_PX)) return stop(from, isSwipe);
    const to = { x: right ? w / 2 - w * 0.08 : w / 2 + w * 0.08, y: from.y }, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / 110), e = 1 - (1 - t) ** 2;
      move({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }, false);
      if (t < 1) requestAnimationFrame(step); else stop(to, false);
    };
    requestAnimationFrame(step);
  };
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
      <div class="reader__actions">
        <button class="reader__pages-btn reader__zoom-btn" type="button" aria-pressed="false" aria-label="Magnifying glass" title="Magnifying glass (Z)"><i class="px" style="--px:url(img/icons/pixel/interface-essential-zoom-in.svg)" aria-hidden="true"></i><span class="reader__label">Magnify</span></button>
        <button class="reader__pages-btn" type="button" aria-expanded="false" aria-controls="reader-thumbs" aria-label="Pages"><span class="reader__grid" aria-hidden="true"></span><span class="reader__label">Pages</span></button>
        <button class="reader__close" type="button">Close <span aria-hidden="true">✕</span></button>
      </div>
    </div>
    <div class="reader__main">
      <button class="reader__nav reader__prev" type="button" aria-label="Previous page"><span aria-hidden="true">←</span></button>
      <div class="reader__stage"><div class="reader__book"></div></div>
      <button class="reader__nav reader__next" type="button" aria-label="Next page"><span aria-hidden="true">→</span></button>
      <div class="reader__drawer" id="reader-thumbs"><div class="reader__thumbs" aria-label="Pages"></div></div>
    </div>
    <p class="reader__count label" aria-live="polite"></p>
    <div class="reader__loupe" aria-hidden="true"></div>`;
  document.body.appendChild(el);

  const $ = s => el.querySelector(s);
  const stage = $('.reader__stage'), count = $('.reader__count'), thumbs = $('.reader__thumbs');
  const pagesBtn = $('.reader__pages-btn:not(.reader__zoom-btn)');
  // the page previews live in a drawer over the bottom of the book, closed by default
  function setDrawer(on) {
    el.classList.toggle('is-drawer', on);
    if (on) loupe?.classList.remove('is-on');
    pagesBtn.setAttribute('aria-expanded', String(on));
    if (on) thumbs.querySelector('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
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
    if (el.classList.contains('is-drawer')) thumbs.querySelector('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    loadAround(i);
  }

  // ── Magnifier: with a mouse, a round loupe follows the cursor over the pages and shows
  // that spot close up (from a sharper copy of the page, <dir>/hd/NN.jpg). It steps aside
  // while a page is being grabbed or turned, and outside the pages.
  const loupe = $('.reader__loupe'), zoomBtn = $('.reader__zoom-btn');
  // off until you switch it on with the Magnify button (or Z)
  let loupeOn = false;
  function setLoupe(on) {
    loupeOn = on; el.classList.toggle('is-zoom', on); zoomBtn.setAttribute('aria-pressed', String(on));
    if (on && lastPtr) moveLoupe(lastPtr); else if (!on) hideLoupe();
  }
  zoomBtn.addEventListener('click', () => setLoupe(!loupeOn));
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const ZOOM = 2.6, D = 260;
  const hd = new Map();     // page src → { url, ready }
  let flipState = 'read', down = false, lastPtr = null;
  function hdFor(img) {
    const src = img.dataset.src; let e = hd.get(src);
    if (!e) {
      e = { url: src.replace('/pages/', '/hd/'), ready: false };
      const im = new Image(); im.onload = () => { e.ready = true; if (lastPtr) moveLoupe(lastPtr); }; im.src = e.url;
      hd.set(src, e);
    }
    return e.ready ? e.url : img.src;
  }
  function hideLoupe() { loupe.classList.remove('is-on'); book?.classList.remove('is-loupe'); }
  function moveLoupe(pt) {
    lastPtr = pt;
    if (!loupeOn || !fine.matches || !pf || down || flipState !== 'read' || el.classList.contains('is-drawer')) return hideLoupe();
    let hit = null, r = null;
    for (const pg of pages) {
      if (pg.style.display === 'none' || !pg.offsetWidth) continue;
      const b = pg.getBoundingClientRect();
      if (pt.x >= b.left && pt.x <= b.right && pt.y >= b.top && pt.y <= b.bottom) { hit = pg; r = b; }
    }
    const img = hit?.querySelector('img');
    if (!img || !img.src) return hideLoupe();
    const fx = (pt.x - r.left) / r.width, fy = (pt.y - r.top) / r.height;
    const bw = r.width * ZOOM, bh = r.height * ZOOM;
    const url = hdFor(img);
    if (loupe.dataset.url !== url) { loupe.style.backgroundImage = `url("${url}")`; loupe.dataset.url = url; }
    loupe.style.backgroundSize = `${bw}px ${bh}px`;
    loupe.style.backgroundPosition = `${D / 2 - fx * bw}px ${D / 2 - fy * bh}px`;
    loupe.style.transform = `translate(${pt.x - D / 2}px, ${pt.y - D / 2}px)`;
    loupe.classList.add('is-on'); book.classList.add('is-loupe');
  }
  stage.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') moveLoupe({ x: e.clientX, y: e.clientY }); });
  stage.addEventListener('pointerleave', () => { lastPtr = null; hideLoupe(); });
  stage.addEventListener('pointerdown', () => { down = true; hideLoupe(); });
  addEventListener('pointerup', () => { if (!down) return; down = false; if (lastPtr) moveLoupe(lastPtr); });

  function build(startAt = 0) {
    pf?.destroy(); pf = null;
    stage.innerHTML = '<div class="reader__book"></div>';
    book = $('.reader__book');
    const p = portrait();
    // the book gets nearly the whole screen: a slim bar on top, the page count under it,
    // the arrows beside it (on phones they sit over the page edges)
    const barH = 52, countH = 34, sideW = p ? 0 : 2 * 76;
    const availH = innerHeight - barH - countH - 16;
    const availW = p ? innerWidth - 24 : innerWidth - sideW - 32;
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
    grabAnywhere(pf, book);
    pf.on('flip', e => updateUi(e.data));
    // the loupe waits while a corner is folded or a page turns, and comes back when it lands
    pf.on('changeState', e => { flipState = e.data; if (flipState === 'read' && lastPtr) moveLoupe(lastPtr); else if (flipState !== 'read') hideLoupe(); });
    flipState = 'read';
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
    // its own history entry (same URL), so the phone's back button closes the reader instead of leaving the page
    if (!history.state?.reader) history.pushState({ ...(history.state || {}), reader: true }, '', location.href);
    document.documentElement.classList.add('reader-open');
    onOpen?.();
    count.textContent = 'Loading…';
    try { await loadLib(); } catch (e) { count.textContent = 'Could not load the reader'; return; }
    if (!isOpen) return;
    build(0);
    $('.reader__close').focus({ preventScroll: true });
  }

  function close(fromBack = false) {
    if (!isOpen) return;
    isOpen = false;
    if (!fromBack && history.state?.reader) history.back();   // drop the reader's history entry too
    el.classList.remove('is-open'); setDrawer(false); setLoupe(false); lastPtr = null;
    document.documentElement.classList.remove('reader-open');
    setTimeout(() => { if (!isOpen) { pf?.destroy(); pf = null; stage.innerHTML = ''; } }, 400);
    onClose?.();
    lastFocus?.focus?.({ preventScroll: true });
  }

  $('.reader__close').addEventListener('click', () => close());
  addEventListener('popstate', () => { if (isOpen) close(true); });
  pagesBtn.addEventListener('click', () => setDrawer(!el.classList.contains('is-drawer')));
  $('.reader__prev').addEventListener('click', () => pf?.flipPrev());
  $('.reader__next').addEventListener('click', () => pf?.flipNext());
  thumbs.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (b && pf) { const i = Number(b.dataset.i); loadAround(i); pf.flip(i); setDrawer(false); }
  });
  // click the dark around the book to close
  stage.addEventListener('click', e => { if (e.target !== stage) return; if (el.classList.contains('is-drawer')) setDrawer(false); else close(); });
  addEventListener('keydown', e => {
    if (!isOpen) return;
    if (e.key === 'Escape') { if (el.classList.contains('is-drawer')) setDrawer(false); else if (loupeOn) setLoupe(false); else close(); }
    else if ((e.key === 'z' || e.key === 'Z') && fine.matches && !e.metaKey && !e.ctrlKey) setLoupe(!loupeOn);
    else if (e.key === 'ArrowRight') pf?.flipNext();
    else if (e.key === 'ArrowLeft') pf?.flipPrev();
  });
  // a sideways trackpad swipe turns the page (instead of the browser's "go back" gesture,
  // which left the reader and reloaded the view)
  // one turn per swipe: after a turn, the rest of that gesture (and its inertia) is ignored
  // until the wheel events pause
  let swipeX = 0, lastWheel = 0, spent = false;
  el.addEventListener('wheel', e => {
    if (!isOpen) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel > 220) { spent = false; swipeX = 0; }
    lastWheel = now;
    if (spent || !pf || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    swipeX += e.deltaX;
    if (Math.abs(swipeX) > 40) { swipeX > 0 ? pf.flipNext() : pf.flipPrev(); spent = true; }
  }, { passive: false });
  let rt = 0;
  addEventListener('resize', () => {
    if (!isOpen || !pf) return;
    clearTimeout(rt);
    rt = setTimeout(() => { const i = pf.getCurrentPageIndex(); build(i); }, 250);
  });

  return { open, close, get isOpen() { return isOpen; } };
}
