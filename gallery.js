// Ribbon gallery for a zine's photos (detail view).
// The photos sit on one bending "ribbon": an S-curve in depth that the cards
// travel through, banking along its slope. Dragging fast makes it dive deeper
// and wring at the edges. Hovering a card dents its centre in. Clicking opens
// the photo large in a lightbox (← → to browse, Esc to close).
// Technique after a write-up of jesperlandberg.com's home carousel; this is
// our own implementation, tuned for a paper background instead of black.

import * as THREE from 'three';
import { pixelRatio, onQualityChange } from './perf.js';

const CONFIG = {
  cardHeight: 0.62,      // × gallery height
  gap: 14, radius: 16,   // px
  lerp: 0.1,             // per 60fps frame
  dragFactor: 1.5, flick: 12, wheelFactor: 1.25,
  velocityNorm: 550,     // px of lag that reads as full speed
  depth: 0.2, depthSpeed: 1.1, span: 1.15, lean: -0.12,
  dent: 0.1,
  haze: 0.4,             // how far the far side fades toward the paper colour
  mobileBend: 0.45,      // ribbon strength on phones
  scrollDistance: 1,     // × the length of one set of photos the ribbon travels while the gallery scrolls through the screen
  autoSpeed: 28,         // px per second of gentle drift when nobody is touching it (0 = off)
};

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const SHEET = /* glsl */`
uniform float uSheetW, uSheetD, uSheetT, uSheetP, uSheetV, uHover, uDent, uLeanA;
const float PI = 3.141592653589793;
const float BANK = -0.16, DIAG = 0.03, REAR_Y = 0.10, REAR_Z = 0.20, VTWIST = 1.6, TAIL = 1.0, SHIFT = -0.2;
float sheetQ(float x) { return x / max(uSheetW, 1e-4) * uSheetT + SHIFT; }
float sheetShape(float q) { return sin(PI * q) * exp(-TAIL * q * q); }
float sheetSlope(float q) { float g = exp(-TAIL * q * q); return (PI * cos(PI * q) - 2.0 * TAIL * q * sin(PI * q)) * g; }
float sheetZ(float x) { return -uSheetD * sheetShape(sheetQ(x)); }
float sheetRoll(float x) { return uSheetW < 1e-3 ? 0.0 : BANK * sheetSlope(sheetQ(x)) / PI * uSheetP; }
float leanRamp(float s) { s = clamp(s, -1.0, 1.0); return s * (1.5 - 0.5 * s * s); }
float leanSlope(float s) { s = min(abs(s), 1.0); return 1.5 * (1.0 - s * s); }
float dome(vec2 uv) { vec2 q = uv * 2.0 - 1.0; return (1.0 - q.x * q.x) * (1.0 - q.y * q.y); }
`;

const VERT = /* glsl */`
${SHEET}
varying vec2 vUv; varying vec3 vFlat;
uniform vec2 uRes;
vec4 wind(vec4 w) {
  float a = sheetRoll(w.x);
  if (uSheetV > 1e-3 && uSheetW > 1e-3) { float qe = w.x / uSheetW; a += VTWIST * uSheetV * smoothstep(0.3, 0.9, abs(qe)) * sign(qe) * uSheetP; }
  float s = sin(a), c = cos(a);
  return vec4(w.x, w.y * c - w.z * s, w.y * s + w.z * c, w.w);
}
void main() {
  vUv = uv;
  vFlat = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 p = position;
  p.z -= uHover * uDent * uRes.y * dome(uv);          // hover: the centre bows away, edges stay put
  vec4 w = modelMatrix * vec4(p, 1.0);
  w = wind(w);                                         // roll first, then bend
  w.z += sheetZ(w.x) * uSheetP;
  if (uSheetW > 1e-3) {
    float qw = w.x / uSheetW;
    w.y += DIAG * w.x * uSheetP;
    float m = 1.0 - smoothstep(-1.0, 0.3, qw);         // speed lifts the left side toward you
    w.y += REAR_Y * uSheetW * uSheetV * m * uSheetP;
    w.z += REAR_Z * uSheetW * uSheetV * m * uSheetP;
    w.z += uLeanA * leanRamp(qw) * uSheetP;
  }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
${SHEET}
uniform sampler2D uTexture; uniform vec2 uSize, uRes; uniform float uAlpha, uCorner, uHaze; uniform vec3 uPaper;
varying vec2 vUv; varying vec3 vFlat;
vec2 cover(vec2 plane, vec2 img, vec2 uv) {
  float pr = plane.x / plane.y, ir = img.x / img.y;
  vec2 ns = pr < ir ? vec2(img.x * (plane.y / img.y), plane.y) : vec2(plane.x, img.y * (plane.x / img.x));
  vec2 off = (pr < ir ? vec2((ns.x - plane.x) / 2.0, 0.0) : vec2(0.0, (ns.y - plane.y) / 2.0)) / ns;
  return uv * plane / ns + off;
}
float roundedBox(vec2 p, vec2 mid, float r) { vec2 q = abs(p - mid) - (mid - r); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec4 tex = texture2D(uTexture, cover(uRes, uSize, vUv));
  vec3 col = tex.rgb;
  // far side of the ribbon fades into the paper; near side stays crisp
  if (uSheetD > 1e-3) {
    float d = clamp((uSheetD - sheetZ(vFlat.x)) / (2.0 * uSheetD), 0.0, 1.0) * uSheetP;
    d += uHover * uDent * uRes.y * dome(vUv) / (2.0 * uSheetD);
    col = mix(col, uPaper, uHaze * clamp(d, 0.0, 1.0) * clamp(d, 0.0, 1.0));
  }
  // analytic normal for a soft sheen that slides across as cards move through the bend
  float dzdx = -uSheetD * sheetSlope(sheetQ(vFlat.x)) * uSheetT / max(uSheetW, 1e-4) * uSheetP;
  dzdx += (uLeanA / max(uSheetW, 1e-4)) * leanSlope(vFlat.x / max(uSheetW, 1e-4)) * uSheetP;
  vec2 q = vUv * 2.0 - 1.0; float a = uHover * uDent;
  dzdx += 4.0 * a * uRes.y * q.x * (1.0 - q.y * q.y) / max(uRes.x, 1e-4);
  float dzdy = 4.0 * a * q.y * (1.0 - q.x * q.x);
  vec3 n = normalize(vec3(-dzdx, -dzdy, 1.0));
  vec3 L = normalize(vec3(-0.4, 0.5, 1.0));
  float diff = dot(n, L) * 0.5 + 0.5;
  col *= 1.0 - 0.14 * (1.0 - diff);
  col += pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 48.0) * 0.22;
  float alpha = uAlpha;
  vec2 sz = vec2(uRes.x / max(uRes.y, 1e-4), 1.0), mid = sz * 0.5;
  float dd = roundedBox(vUv * sz, mid, min(uCorner, min(mid.x, mid.y)));
  float aa = max(fwidth(dd), 1e-4);
  alpha *= 1.0 - smoothstep(-aa, aa, dd);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export function createGallery({ root, showPill, onLightbox, onMeasure }) {
  // ── DOM ────────────────────────────────────────────────────────────
  root.classList.add('ribbon');
  root.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'ribbon__gl';
  canvas.setAttribute('aria-hidden', 'true');
  const list = document.createElement('ul');   // accessible copy: real buttons for keyboard and screen readers
  list.className = 'ribbon__list sr-only';
  root.append(canvas, list);

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { renderer = null; }
  if (renderer) {
    renderer.setPixelRatio(pixelRatio());
    onQualityChange(r => { renderer.setPixelRatio(r); measure(); if (visible) renderer.render(scene, camera); wake(); });   // redraw now: a resized canvas is blank
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(53.4, 1, 0.1, 2000);
  camera.position.z = 41.18;
  const geo = new THREE.PlaneGeometry(1, 1, 24, 24);
  const shared = {
    uSheetW: { value: 0 }, uSheetD: { value: 0 }, uSheetT: { value: CONFIG.span }, uSheetP: { value: 1 },
    uSheetV: { value: 0 }, uLeanA: { value: 0 }, uDent: { value: CONFIG.dent },
    uHaze: { value: CONFIG.haze }, uPaper: { value: new THREE.Color('#F2F0EB') },
  };
  const loader = new THREE.TextureLoader();

  let cards = [], sources = [], W = 0, H = 0, cardH = 0, total = 0, setW = 0, baseN = 0;
  let target = 0, current = 0, vel = 0, hover = -1, visible = false, running = false, token = 0;
  let drag = null, justDragged = false, scrollP = null, paused = false;

  // ── Layout ─────────────────────────────────────────────────────────
  function measure() {
    W = root.clientWidth; H = root.clientHeight;
    if (!W || !H) return;
    // the canvas overhangs the section so the bend never clips
    const over = 0.25;
    canvas.style.top = `${-H * over}px`; canvas.style.height = `${H * (1 + 2 * over)}px`;
    renderer?.setSize(W, H * (1 + 2 * over), false);
    camera.aspect = W / (H * (1 + 2 * over)); camera.updateProjectionMatrix();
    cardH = H * CONFIG.cardHeight;
    let x = 0;
    for (const c of cards) { c.w = cardH * c.aspect; c.left = x; x += c.w + CONFIG.gap; }
    total = x;
    setW = cards.slice(0, baseN).reduce((t, c) => t + c.w + CONFIG.gap, 0);   // one pass through every photo
    onMeasure?.();
  }
  // how far the ribbon travels while the page scrolls through the (pinned) gallery:
  // far enough that every photo has crossed the screen once
  const travel = () => (W && setW ? Math.max(W * 0.5, setW - W * 0.4) * CONFIG.scrollDistance : 0);

  // CSS px rect (relative to the section) → plane position/scale in world space
  function pose(c, left) {
    const ch = H * 1.5;   // canvas height in px (section × (1 + 2 × overhang))
    const fullH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.position.z;
    const fullW = fullH * camera.aspect;
    const top = H * 0.25 + (H - cardH) / 2;
    const sx = fullW * (c.w / W), sy = fullH * (cardH / ch);
    c.mesh.position.set(-fullW / 2 + sx / 2 + left / W * fullW, fullH / 2 - sy / 2 - top / ch * fullH, 0);
    c.mesh.scale.set(sx, sy, 1);
    c.mat.uniforms.uRes.value.set(sx, sy);
    c.mat.uniforms.uCorner.value = CONFIG.radius / cardH;
  }

  // each card wraps on its own around the centre, so the strip never ends
  function wrappedLeft(c) {
    const min = W / 2 - total / 2;
    let x = c.left - current;
    return ((x - min) % total + total) % total + min;
  }

  // ── Content ────────────────────────────────────────────────────────
  async function setSources(list_) {
    const my = ++token;
    for (const c of cards) { scene.remove(c.mesh); c.mat.dispose(); c.tex?.dispose(); }
    cards = []; sources = list_;
    list.innerHTML = sources.map((_, i) => `<li><button type="button" data-i="${i}">Open photo ${i + 1} of ${sources.length}</button></li>`).join('');
    const imgs = await Promise.all(sources.map(src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; })));
    if (my !== token) return;
    // fewer photos than ~2.5 screens wide: repeat them so the loop has no gaps
    const base = imgs.map((im, i) => ({ im, i })).filter(o => o.im);
    if (!base.length) return;
    baseN = base.length;
    let pool = base.slice();
    const estW = () => pool.reduce((s, o) => s + (root.clientHeight * CONFIG.cardHeight) * (o.im.width / o.im.height) + CONFIG.gap, 0);
    while (estW() < root.clientWidth * 2.6 && pool.length < 40) pool = pool.concat(base);
    cards = pool.map(({ im, i }, k) => {
      const tex = new THREE.Texture(im); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
        uniforms: { ...shared, uTexture: { value: tex }, uSize: { value: new THREE.Vector2(im.width, im.height) },
          uRes: { value: new THREE.Vector2(1, 1) }, uAlpha: { value: 0 }, uCorner: { value: 0.05 }, uHover: { value: 0 } },
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = k;
      scene.add(mesh);
      return { mesh, mat, tex, i, aspect: im.width / im.height, w: 0, left: 0, alpha: 0, hover: 0, born: performance.now() + k * 50 };
    });
    measure();
    current = target = cards[0].left + cards[0].w / 2 - W / 2;   // first photo centred
    wake();
  }

  // ── Frame ──────────────────────────────────────────────────────────
  let lastT = 0;
  function frame(now) {
    if (!visible || !renderer) { running = false; return; }
    requestAnimationFrame(frame);
    const ratio = lastT ? Math.min((now - lastT) / (1000 / 60), 3) : 1; lastT = now;
    // gentle drift while nobody is touching it
    // gentle drift on desktop only; on phones it moves only when swiped
    const drifting = CONFIG.autoSpeed > 0 && finePointer && !reduce && !drag && hover < 0 && !paused && cards.length > 0;
    if (drifting) target += CONFIG.autoSpeed * ratio / 60;
    const k = 1 - Math.pow(1 - CONFIG.lerp, ratio);
    current += (target - current) * (reduce ? 1 : k);
    const n = Math.tanh((target - current) / CONFIG.velocityNorm);
    vel = reduce ? 0 : n * Math.abs(n);

    const fullH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.position.z;
    const halfW = fullH * camera.aspect / 2;
    const V = Math.min(1, Math.abs(vel));
    const bend = (W < 650 ? CONFIG.mobileBend : 1) * (reduce ? 0.6 : 1);
    shared.uSheetW.value = halfW;
    shared.uSheetD.value = halfW * CONFIG.depth * (1 + CONFIG.depthSpeed * V) * bend;
    shared.uSheetV.value = V * bend;
    shared.uSheetP.value = 1;
    shared.uLeanA.value = halfW * CONFIG.lean * bend;

    let busy = Math.abs(target - current) > 0.05;
    for (const c of cards) pose(c, wrappedLeft(c));
    if (busy || drifting) updateHover();
    const kh = 1 - Math.pow(1 - 0.12, ratio);   // hover ease, the same speed at any frame rate
    for (const c of cards) {
      const a = now >= c.born ? 1 : 0;
      c.alpha += (a - c.alpha) * (reduce ? 1 : 0.08);
      c.hover += ((hover >= 0 && cards[hover] === c ? 1 : 0) - c.hover) * (reduce ? 1 : kh);
      c.mat.uniforms.uAlpha.value = c.alpha;
      c.mat.uniforms.uHover.value = c.hover;
      if (Math.abs(a - c.alpha) > 0.002 || c.hover > 0.002 && c.hover < 0.998) busy = true;
    }
    renderer.render(scene, camera);
    if (!busy && !drag && !drifting) running = false;   // idle: stop until something moves
    if (!running) lastT = 0;
  }
  function wake() { if (!running && visible) { running = true; requestAnimationFrame(frame); } }

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { measure(); wake(); } }, { rootMargin: '200px 0px' });
  io.observe(root);
  addEventListener('resize', () => { measure(); wake(); });

  function push(dx) {
    target += dx;
    const lim = W;                           // never run more than a screen ahead
    target = current + Math.tanh((target - current) / lim) * lim;
    wake();
  }

  // ── Hit testing ────────────────────────────────────────────────────
  // The cards are drawn bent, banked and leaning (vertex shader above), so hits are
  // tested against the same shape: each card's outline goes through the same
  // deformation in JS, is projected to the screen, and the pointer is tested inside it.
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const BANK = -0.16, DIAG = 0.03, REAR_Y = 0.10, REAR_Z = 0.20, VTWIST = 1.6, TAIL = 1.0, SHIFT = -0.2;
  const _v = new THREE.Vector3();
  function deform(x, y, z) {
    const sw = shared.uSheetW.value, sd = shared.uSheetD.value, st = shared.uSheetT.value, P = shared.uSheetP.value, V = shared.uSheetV.value, LA = shared.uLeanA.value;
    const q = x / Math.max(sw, 1e-4) * st + SHIFT, g = Math.exp(-TAIL * q * q);
    let a = sw < 1e-3 ? 0 : BANK * ((Math.PI * Math.cos(Math.PI * q) - 2 * TAIL * q * Math.sin(Math.PI * q)) * g) / Math.PI * P;
    if (V > 1e-3 && sw > 1e-3) { const qe = x / sw; a += VTWIST * V * smooth(0.3, 0.9, Math.abs(qe)) * Math.sign(qe) * P; }
    const sn = Math.sin(a), cs = Math.cos(a);
    let yy = y * cs - z * sn, zz = y * sn + z * cs;
    zz += -sd * Math.sin(Math.PI * q) * g * P;
    if (sw > 1e-3) {
      const qw = x / sw, m = 1 - smooth(-1, 0.3, qw), r = clamp(qw, -1, 1);
      yy += DIAG * x * P + REAR_Y * sw * V * m * P;
      zz += REAR_Z * sw * V * m * P + LA * r * (1.5 - 0.5 * r * r) * P;
    }
    _v.set(x, yy, zz).project(camera);
    return [(_v.x + 1) / 2 * W, (1 - _v.y) / 2 * H * 1.5 - H * 0.25];   // section px
  }
  function outline(c) {
    const m = c.mesh, pts = [], N = 6;
    const at = (u, v) => pts.push(deform(m.position.x + (u - 0.5) * m.scale.x, m.position.y + (v - 0.5) * m.scale.y, 0));
    for (let i = 0; i < N; i++) at(i / N, 1);
    for (let i = 0; i < N; i++) at(1, 1 - i / N);
    for (let i = 0; i < N; i++) at(1 - i / N, 0);
    for (let i = 0; i < N; i++) at(0, i / N);
    return pts;
  }
  function inside(pts, x, y) {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  function cardAt(clientX, clientY) {
    if (!W || !H) return -1;
    const r = root.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    for (let k = cards.length - 1; k >= 0; k--) {
      const c = cards[k], l = wrappedLeft(c);
      if (l + c.w < -W * 0.3 || l > W * 1.3) continue;   // well off screen
      if (inside(outline(c), x, y)) return k;
    }
    return -1;
  }
  // the pointer, so hover can be re-checked while the ribbon moves under a still mouse
  const ptr = { x: 0, y: 0, in: false };
  function updateHover() {
    if (!ptr.in || drag || !finePointer) return;
    const h = cardAt(ptr.x, ptr.y);
    if (h !== hover) { hover = h; showPill(h >= 0 ? 'View' : 'Drag'); }
  }

  // ── Input ──────────────────────────────────────────────────────────
  root.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    drag = { x: e.clientX, y: e.clientY, last: e.clientX, lastT: performance.now(), d: 0, moved: false, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 10 && Math.abs(dx) > Math.abs(dy)) {
        drag.moved = true; root.classList.add('is-dragging');
        try { root.setPointerCapture(drag.id); } catch (err) {}
      }
      if (drag.moved) {
        drag.d = (drag.last - e.clientX) * CONFIG.dragFactor; drag.last = e.clientX; drag.lastT = performance.now();
        push(drag.d);
      }
      return;
    }
    if (!finePointer || !root.contains(e.target)) { ptr.in = false; return; }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true;
    const h = cardAt(e.clientX, e.clientY);
    if (h !== hover) { hover = h; wake(); }
    showPill(h >= 0 ? 'View' : 'Drag');
  });
  const end = () => {
    if (!drag) return;
    if (drag.moved && performance.now() - drag.lastT < 100) push(drag.d * CONFIG.flick);   // flick
    justDragged = drag.moved;
    drag = null; root.classList.remove('is-dragging');
    setTimeout(() => { justDragged = false; }, 0);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  root.addEventListener('pointerleave', () => { ptr.in = false; hover = -1; wake(); showPill(null); });
  root.addEventListener('click', e => {
    if (justDragged) return;
    const k = cardAt(e.clientX, e.clientY);
    if (k < 0) return;
    const c = cards[k], r = root.getBoundingClientRect();
    onLightbox(sources, c.i, { left: r.left + wrappedLeft(c), top: r.top + (H - cardH) / 2, width: c.w, height: cardH });
  });
  // horizontal trackpad swipes move the ribbon; vertical scrolling passes to the page
  root.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    push(e.deltaX * (e.deltaMode === 1 ? 16 : 1) * CONFIG.wheelFactor);
  }, { passive: false });
  root.setAttribute('data-lenis-prevent-touch', '');
  list.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) onLightbox(sources, Number(b.dataset.i), null); });

  // Page scroll through the pinned section (0 → 1) moves the ribbon along.
  function setScrollProgress(p) {
    if (scrollP === null) { scrollP = p; return; }
    const d = p - scrollP; scrollP = p;
    if (Math.abs(d) < 1e-5 || !W) return;
    // scrolling through the gallery runs the ribbon through every photo once
    target += d * travel();
    wake();
  }
  function setPaused(on) { paused = on; wake(); }

  return { setSources, setScrollProgress, setPaused, travel, measure: () => { measure(); wake(); } };
}

// ── Lightbox ─────────────────────────────────────────────────────────
export function createLightbox({ onOpen, onClose }) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Photo');
  el.setAttribute('data-lenis-prevent', '');
  el.innerHTML = `
    <img class="lightbox__img" alt="">
    <button class="lightbox__btn lightbox__close" type="button" aria-label="Close">✕</button>
    <button class="lightbox__btn lightbox__prev" type="button" aria-label="Previous photo">←</button>
    <button class="lightbox__btn lightbox__next" type="button" aria-label="Next photo">→</button>
    <canvas class="lightbox__ink" aria-hidden="true"></canvas>
    <p class="lightbox__count label" aria-live="polite"></p>`;
  document.body.appendChild(el);
  const img = el.querySelector('.lightbox__img'), count = el.querySelector('.lightbox__count');
  const ink = createSketch(el, img);
  let srcs = [], i = 0, lastFocus = null;

  function fitRect(w, h) {
    const maxW = innerWidth * 0.9, maxH = innerHeight * 0.82;
    const s = Math.min(maxW / w, maxH / h);
    return { width: w * s, height: h * s, left: (innerWidth - w * s) / 2, top: (innerHeight - h * s) / 2 };
  }
  function place(from) {
    const w = img.naturalWidth || 16, h = img.naturalHeight || 10;
    const r = fitRect(w, h);
    Object.assign(img.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    if (from && !reduce) {
      // grow out of the card that was clicked
      img.style.transition = 'none';
      img.style.transform = `translate(${from.left - r.left}px, ${from.top - r.top}px) scale(${from.width / r.width}, ${from.height / r.height})`;
      img.style.transformOrigin = '0 0';
      void img.offsetWidth;
      img.style.transition = '';
      img.style.transform = 'none';
    } else {
      img.style.transform = 'none';
    }
  }
  function show(k, from) {
    i = (k + srcs.length) % srcs.length;
    img.onload = () => place(from);
    img.src = srcs[i];
    ink.redraw();
    if (img.complete && img.naturalWidth) place(from);
    count.textContent = `${String(i + 1).padStart(2, '0')} / ${String(srcs.length).padStart(2, '0')}`;
    el.classList.toggle('is-single', srcs.length < 2);
  }
  function open(list, k, from) {
    srcs = list; lastFocus = document.activeElement;
    el.classList.add('is-open');
    document.documentElement.classList.add('lightbox-open');
    show(k, from);
    onOpen?.();
    el.querySelector('.lightbox__close').focus({ preventScroll: true });
  }
  function close() {
    ink.reset();
    el.classList.remove('is-open');
    document.documentElement.classList.remove('lightbox-open');
    onClose?.();
    lastFocus?.focus?.({ preventScroll: true });
  }
  el.querySelector('.lightbox__close').addEventListener('click', close);
  el.querySelector('.lightbox__prev').addEventListener('click', () => show(i - 1));
  el.querySelector('.lightbox__next').addEventListener('click', () => show(i + 1));
  el.addEventListener('click', e => { if (e.target === el) close(); });
  addEventListener('keydown', e => {
    if (!el.classList.contains('is-open')) return;
    if (e.key === 'Escape') { if (!ink.escape()) close(); }
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'ArrowRight') show(i + 1);
  });
  // swipe on phones
  let sx = null;
  el.addEventListener('touchstart', e => { sx = ink.busy ? null : e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1)); sx = null; });
  addEventListener('resize', () => { if (el.classList.contains('is-open')) place(null); });
  return { open, close };
}

// Drawing on the enlarged photo: a small toolbar (pen, colours, undo, clear, export).
// Drawings stay on each photo until the lightbox is closed; export saves photo + drawing as a PNG.
const INKS = [['Pink', '#FF48B0'], ['Blue', '#0078BF'], ['Yellow', '#FFE800'], ['Green', '#00A95C'], ['Orange', '#FF6C2F'], ['Black', '#111111']];
const TOOLS = [
  ['pen', 'Fineliner', '<path d="M3 15c4-8 7 3 11-4 2-3 3-5 4-7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'],
  ['marker', 'Marker', '<path d="M3 15c4-8 7 3 11-4 2-3 3-5 4-7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>'],
  ['brush', 'Brush', '<path d="M2 16c3-1 5-6 8-8s5-3 9-5c-3 3-5 6-8 8s-5 4-9 5z" fill="currentColor"/>'],
  ['highlighter', 'Highlighter', '<path d="M3 12h15" stroke="currentColor" stroke-width="7" opacity=".45"/>'],
  ['spray', 'Spray', '<g fill="currentColor"><circle cx="5" cy="9" r="1"/><circle cx="9" cy="6" r="1"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="9" r="1"/><circle cx="11" cy="14" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="6" cy="14" r="1"/><circle cx="18" cy="10" r="1"/></g>'],
];
const ico = n => `<i class="px" style="--px:url(img/icons/pixel/${n}.svg)" aria-hidden="true"></i>`;
function createSketch(el, img) {
  const bar = document.createElement('div');
  bar.className = 'sketchbar';
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Draw on the photo');
  bar.innerHTML = `
    <button class="sketchbar__btn sketchbar__pen" type="button" aria-pressed="false">${ico('design-pencil')}<span>Draw</span></button>
    <span class="sketchbar__tools">${TOOLS.map(([k, n, svg]) => `<button class="sketchbar__tool${k === 'marker' ? ' is-on' : ''}" type="button" aria-label="${n}" title="${n}" data-tool="${k}"><svg viewBox="0 0 21 20" width="21" height="20" aria-hidden="true">${svg}</svg></button>`).join('')}</span>
    <span class="sketchbar__inks">${INKS.map(([n, c], k) => `<button class="sketchbar__ink${k ? '' : ' is-on'}" type="button" style="--c:${c}" aria-label="${n}" data-c="${c}"></button>`).join('')}</span>
    <button class="sketchbar__btn" type="button" data-act="undo" aria-label="Undo">↶</button>
    <button class="sketchbar__btn" type="button" data-act="clear" aria-label="Clear drawing">${ico('interface-essential-eraser')}</button>
    <button class="sketchbar__btn sketchbar__export" type="button" data-act="export">${ico('internet-network-download')}<span>Export</span></button>`;
  el.appendChild(bar);
  const modal = document.createElement('div');
  modal.className = 'sketch-modal';
  modal.innerHTML = `
    <div class="sketch-modal__card" role="dialog" aria-modal="true" aria-labelledby="sketch-modal-title">
      <p class="label">Saved to your downloads</p>
      <h3 id="sketch-modal-title">We would love to see your masterpiece</h3>
      <p>Feel free to shoot it into our DMs:</p>
      <p class="sketch-modal__links">
        <a href="https://www.instagram.com/junkimag/" target="_blank" rel="noopener">${ico('logo-social-media-instagram')} Instagram @junkimag ↗</a>
        <a href="mailto:junkimagazine@comic.com">${ico('email-envelope-close')} junkimagazine@comic.com</a>
      </p>
      <button class="sketchbar__btn sketch-modal__close" type="button">Back to drawing</button>
    </div>`;
  el.appendChild(modal);

  const canvas = el.querySelector('.lightbox__ink'), ctx = canvas.getContext('2d');
  const penBtn = bar.querySelector('.sketchbar__pen');
  const drawings = new Map();          // photo src → strokes, kept until the lightbox closes
  let on = false, color = INKS[0][1], tool = 'marker', cur = null, dpr = 1;
  const strokes = () => { const k = img.currentSrc || img.src; if (!drawings.has(k)) drawings.set(k, []); return drawings.get(k); };
  // pen styles: size is relative to the photo width so exports match the screen
  const width = (w, tool) => Math.max(1.5, w * ({ pen: 0.0028, marker: 0.007, brush: 0.011, highlighter: 0.03, spray: 0.03 }[tool] || 0.007));
  function line(c, pts, X, Y) {
    c.beginPath(); c.moveTo(X(pts[0]), Y(pts[0]));
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1];
      c.quadraticCurveTo(X(a), Y(a), (X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2);
    }
    const z = pts[pts.length - 1]; c.lineTo(X(z), Y(z));
  }
  function size() { dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; kick(); }
  // tiny seeded random so spray dots don't jump around on every redraw
  const rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  function paint(c, list, x0, y0, w, h) {
    const X = p => x0 + p.x * w, Y = p => y0 + p.y * h;
    for (const s of list) {
      if (!s.pts.length) continue;
      const tool = s.tool || 'marker', lw = width(w, tool), pts = s.pts;
      c.save();
      c.strokeStyle = c.fillStyle = s.color; c.lineCap = 'round'; c.lineJoin = 'round';
      if (tool === 'spray') {
        // riso-ish stipple: a cloud of dots around each point
        // fill in gaps between far-apart points so quick strokes stay dense
        let n = 0;
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k - 1] || pts[k], b = pts[k];
          const steps = Math.max(1, Math.ceil(Math.hypot(X(b) - X(a), Y(b) - Y(a)) / (lw * 0.25)));
          for (let q = 1; q <= steps; q++) {
            const cx = X(a) + (X(b) - X(a)) * q / steps, cy = Y(a) + (Y(b) - Y(a)) * q / steps;
            for (let d = 0; d < 9; d++, n++) {
              const ang = rnd(n) * Math.PI * 2, r = Math.sqrt(rnd(n + 0.5)) * lw / 2;
              c.beginPath(); c.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, Math.max(0.6, lw * 0.035), 0, Math.PI * 2); c.fill();
            }
          }
        }
      } else if (tool === 'brush') {
        // ink brush: fast strokes go thin, slow strokes swell
        let prev = lw * 0.5;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k], d = Math.hypot(X(b) - X(a), Y(b) - Y(a));
          const t = Math.max(0.18, Math.min(1, 1.25 - d / (lw * 1.6)));
          prev = prev * 0.75 + lw * t * 0.25;
          c.lineWidth = prev; c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke();
        }
        if (pts.length === 1) { c.beginPath(); c.arc(X(pts[0]), Y(pts[0]), lw / 3, 0, Math.PI * 2); c.fill(); }
      } else {
        if (tool === 'highlighter') { c.globalAlpha = 0.45; c.globalCompositeOperation = 'multiply'; c.lineCap = 'square'; c.lineJoin = 'miter'; }
        if (pts.length === 1) { c.beginPath(); c.arc(X(pts[0]), Y(pts[0]), lw / 2, 0, Math.PI * 2); c.fill(); }
        else { c.lineWidth = lw; line(c, pts, X, Y); c.stroke(); }
      }
      c.restore();
    }
  }
  let raf = 0;
  function render() {
    raf = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!el.classList.contains('is-open') || !img.naturalWidth) return;
    const r = img.getBoundingClientRect();
    ctx.save(); ctx.beginPath(); ctx.roundRect(r.left, r.top, r.width, r.height, 10); ctx.clip();
    paint(ctx, strokes(), r.left, r.top, r.width, r.height);
    ctx.restore();
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(render); };
  addEventListener('resize', size); size();
  // the photo grows in with a CSS transition: keep redrawing while it moves
  img.addEventListener('transitionrun', () => { const t0 = performance.now(); const f = () => { render(); if (performance.now() - t0 < 800) requestAnimationFrame(f); }; f(); });
  img.addEventListener('load', kick);

  function setOn(v) {
    on = v; el.classList.toggle('is-drawing', on);
    penBtn.setAttribute('aria-pressed', String(on));
  }
  penBtn.addEventListener('click', () => setOn(!on));
  bar.querySelectorAll('.sketchbar__tool').forEach(b => b.addEventListener('click', () => {
    tool = b.dataset.tool;
    bar.querySelectorAll('.sketchbar__tool').forEach(x => x.classList.toggle('is-on', x === b));
    setOn(true);
  }));
  bar.querySelectorAll('.sketchbar__ink').forEach(b => b.addEventListener('click', () => {
    color = b.dataset.c;
    bar.querySelectorAll('.sketchbar__ink').forEach(x => x.classList.toggle('is-on', x === b));
    setOn(true);
  }));
  const rel = e => { const r = img.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  img.addEventListener('pointerdown', e => {
    if (!on || e.button > 0) return;
    e.preventDefault();
    img.setPointerCapture(e.pointerId);
    cur = { color, tool, pts: [rel(e)] }; strokes().push(cur); kick();
  });
  img.addEventListener('pointermove', e => {
    if (!cur) return;
    for (const p of (e.getCoalescedEvents?.() || [e])) cur.pts.push(rel(p));
    kick();
  });
  const end = () => { cur = null; };
  img.addEventListener('pointerup', end); img.addEventListener('pointercancel', end);
  img.addEventListener('dragstart', e => e.preventDefault());

  function exportPng() {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w) return;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, w, h);
    paint(x, strokes(), 0, 0, w, h);
    // made synchronously, so the save/share still counts as the tap that asked for it (phones block it otherwise)
    const bin = atob(c.toDataURL('image/png').split(',')[1]), bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    const file = new File([bytes], 'junki-masterpiece.png', { type: 'image/png' });
    const thanks = () => { modal.classList.add('is-open'); modal.querySelector('.sketch-modal__close').focus({ preventScroll: true }); };
    // phones: the share sheet ("Save Image" puts it in Photos); a plain download often goes nowhere there
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: 'Junki masterpiece' }).then(thanks, err => { if (err?.name !== 'AbortError') download(); });
      return;
    }
    download();
    function download() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      thanks();
    }
  }
  bar.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'undo') { strokes().pop(); kick(); }
    else if (act === 'clear') { strokes().length = 0; kick(); }
    else if (act === 'export') exportPng();
  });
  const closeModal = () => modal.classList.remove('is-open');
  modal.querySelector('.sketch-modal__close').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  return {
    redraw: kick,
    get busy() { return on; },
    // Esc closes the modal first
    escape() { if (modal.classList.contains('is-open')) { closeModal(); return true; } return false; },
    reset() { drawings.clear(); cur = null; setOn(false); closeModal(); kick(); },
  };
}
