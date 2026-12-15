// ── The crew's building (About) ──────────────────────────────────────
// A block of flats cut open at the front, one floor per member (the first name on the
// list lives at the top), a stairwell up the right side, a roof with the Junki sign and
// the Mind Inc. door at street level. Scrolling the page takes you down through it;
// pointing at a floor switches its light on.
// Placeholder people and furniture for now: each floor's real drawing goes on its back wall later.
import * as THREE from 'three';
import { pixelRatio, onQualityChange } from './perf.js';

const INK = 0x111111, PAPER = 0xF2F0EB;
const INKS = ['#FF48B0', '#0078BF', '#FFE800', '#00A95C', '#FF6C2F', '#765BA7'];
const RW = 3.4, SW = 1.1, D = 2, FH = 1.25, SLAB = 0.1, WALL = 0.12;   // room width, stairwell width, depth, floor height
const X0 = -(RW + SW) / 2, XS = X0 + RW;   // left edge of the rooms, left edge of the stairwell

export function createCrewTower({ section, canvas, names, pill }) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d0c0, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-4, 6, 8); scene.add(sun);

  const N = names.length, LEVELS = N + 2;   // street floor, one per member, roof
  const top = (N + 1) * FH;
  const mats = new Map();
  const mat = (c, o = {}) => { const k = new THREE.Color(c).getHexString() + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: c, ...o })); return mats.get(k); };
  const lineMat = new THREE.LineBasicMaterial({ color: INK });
  const building = new THREE.Group(); scene.add(building);
  // a box with ink outlines, placed by its min corner
  function box(w, h, d, x, y, z, m, parent = building) {
    const g = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(g, typeof m === 'object' && m.isMaterial ? m : mat(m));
    mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), lineMat));
    parent.add(mesh); return mesh;
  }
  const lighten = (hex, k) => { const c = new THREE.Color(hex); return c.lerp(new THREE.Color(0xffffff), k); };

  // a back wall drawn on a canvas: colour, halftone dots, the member's name on a sign
  function wallTexture(name, ink, n) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * (FH - SLAB) / RW);
    const x = c.getContext('2d');
    x.fillStyle = '#' + lighten(ink, 0.62).getHexString(); x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#' + lighten(ink, 0.35).getHexString();
    for (let yy = 8; yy < c.height; yy += 16) for (let xx = (yy / 16 % 2) * 8; xx < c.width; xx += 16) { x.beginPath(); x.arc(xx, yy, 2.6, 0, 7); x.fill(); }
    // the sign: name in the display face, issue-style number above it
    const label = name.toUpperCase();
    x.font = '800 64px "Bricolage Grotesque", "Arial Black", sans-serif';
    const w = Math.min(c.width * 0.4, x.measureText(label).width + 56), sx = c.width * 0.04, sy = c.height * 0.1;
    x.fillStyle = '#F2F0EB'; x.strokeStyle = '#111'; x.lineWidth = 6;
    x.fillRect(sx, sy, w, 118); x.strokeRect(sx, sy, w, 118);
    x.fillStyle = '#111'; x.font = '700 22px "Space Mono", ui-monospace, monospace'; x.textAlign = 'center';
    x.fillText('Nº ' + String(n).padStart(2, '0'), sx + w / 2, sy + 34);
    let fs = 64; x.font = `800 ${fs}px "Bricolage Grotesque", "Arial Black", sans-serif`;
    while (x.measureText(label).width > w - 40 && fs > 26) { fs -= 2; x.font = `800 ${fs}px "Bricolage Grotesque", "Arial Black", sans-serif`; }
    x.fillText(label, sx + w / 2, sy + 96);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  // ── placeholder people and furniture ──
  const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function person(g, x, z, shirt, r, sitting) {
    const p = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, sitting ? 0.2 : 0.34, 4, 10), mat(shirt));
    body.position.y = sitting ? 0.42 : 0.42; p.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mat(0xE9C9A6)); head.position.y = sitting ? 0.74 : 0.86; p.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(INK)); hair.position.copy(head.position); hair.position.y += 0.02; p.add(hair);
    if (!sitting) for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 3, 6), mat(INK)); leg.position.set(s * 0.06, 0.13, 0); p.add(leg); }
    p.position.set(Math.max(x, 1.75), 0, z); p.rotation.y = (r() - 0.5) * 1.2; g.add(p); return p;
  }
  const PROPS = [
    (g, r, ink) => { box(0.9, 0.06, 0.5, 0.3, 0.42, 0.25, PAPER, g); box(0.06, 0.42, 0.06, 0.32, 0, 0.27, INK, g); box(0.06, 0.42, 0.06, 1.12, 0, 0.27, INK, g); box(0.2, 0.24, 0.16, 0.5, 0.48, 0.32, ink, g); person(g, 0.75, 1.0, ink, r, true); },   // drawing desk
    (g, r, ink) => { box(1.3, 0.28, 0.55, 0.2, 0, 0.1, ink, g); box(1.3, 0.4, 0.14, 0.2, 0.28, 0.1, ink, g); person(g, 1.9, 1.1, lighten(ink, 0.3), r); },   // sofa
    (g, r, ink) => { box(0.7, 0.55, 0.5, 0.25, 0, 0.2, 0x9A9A9A, g); box(0.5, 0.05, 0.4, 0.35, 0.55, 0.25, ink, g); box(0.62, 0.04, 0.3, 0.29, 0.3, 0.75, PAPER, g); person(g, 1.4, 0.95, ink, r); },   // riso printer
    (g, r, ink) => { box(0.08, 0.9, 0.08, 2.5, 0, 0.6, INK, g); box(0.6, 0.5, 0.04, 2.24, 0.45, 0.55, PAPER, g); box(0.4, 0.3, 0.02, 2.34, 0.55, 0.59, ink, g); person(g, 1.8, 1.1, lighten(ink, 0.2), r); },   // easel (right of the name sign)
    (g, r, ink) => { box(1.2, 0.3, 0.7, 0.2, 0, 0.15, PAPER, g); box(1.2, 0.12, 0.7, 0.2, 0.3, 0.15, ink, g); box(0.3, 0.1, 0.5, 0.25, 0.42, 0.25, PAPER, g); person(g, 2.0, 1.0, ink, r); },   // bed
    (g, r, ink) => { box(0.9, 0.95, 0.3, 0.2, 0, 0.05, 0x8A5A3A, g); for (let i = 0; i < 3; i++) box(0.8, 0.04, 0.26, 0.25, 0.3 * i + 0.05, 0.07, PAPER, g); person(g, 1.5, 1.0, ink, r); },   // bookshelf
  ];
  function plant(g, x, z) { box(0.18, 0.2, 0.18, x, 0, z, 0xC0603A, g); const l = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(0x3E9A4A)); l.position.set(x + 0.09, 0.38, z + 0.09); g.add(l); }
  function lamp(g, x, z, on) { box(0.03, 0.7, 0.03, x, 0, z, INK, g); const s = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.16, 12, 1, true), on); s.position.set(x + 0.015, 0.74, z + 0.015); g.add(s); }

  // ── the building ──
  const rooms = [];
  for (let lv = 0; lv < LEVELS - 1; lv++) {
    const y = lv * FH;
    // floor slab (its front edge is the cut you look at) and the stairwell's slab
    box(RW + SW + WALL * 2, SLAB, D + 0.1, X0 - WALL, y - SLAB, -D, 0xE9E2D3);
    // the stairwell: a dim shaft with a flight of steps per floor, zig-zagging
    box(SW, FH - SLAB, 0.04, XS, y, -D, 0xBFC9D4);
    const flip = lv % 2;
    for (let s = 0; s < 7; s++) box(SW * 0.5, (FH - SLAB) / 7, 0.34, XS + (flip ? SW * 0.5 : 0), y + s * (FH - SLAB) / 7, -D + 0.1 + s * 0.24, 0xD9D2C4);
    box(0.04, FH - SLAB, D, XS, y, -D, 0xE9E2D3);   // wall between room and stairs
    if (lv === 0) {
      // street floor: Mind Inc.'s door and a sign over it
      const g = new THREE.Group(); g.position.set(X0, y, -D); building.add(g);
      box(RW, FH - SLAB, 0.04, 0, 0, 0, 0x5B7FA6, g);
      box(0.7, 0.95, 0.06, RW / 2 - 0.35, 0, 0.04, 0xFF48B0, g);
      const sc = document.createElement('canvas'); sc.width = 512; sc.height = 96; const sx = sc.getContext('2d');
      sx.fillStyle = '#FFE800'; sx.fillRect(0, 0, 512, 96); sx.fillStyle = '#111'; sx.font = '800 58px "Bricolage Grotesque", "Arial Black", sans-serif'; sx.textAlign = 'center'; sx.fillText('MIND INC.', 256, 70);
      const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
      const sign = box(1.6, 0.3, 0.06, RW / 2 - 0.8, 0.98, 0.06, new THREE.MeshLambertMaterial({ map: st }), g);
      sign.userData.sign = true;
      plant(g, 0.3, 0.5); plant(g, RW - 0.6, 0.5);
      continue;
    }
    const k = N - lv;   // member index: the first name lives at the top
    const ink = INKS[k % INKS.length];
    const r = rand(k * 977 + 13);
    const g = new THREE.Group(); g.position.set(X0, y, -D); building.add(g);
    const wallMat = new THREE.MeshLambertMaterial({ map: null, color: 0xffffff, emissive: 0x000000 });
    const back = box(RW, FH - SLAB, 0.04, 0, 0, 0, wallMat, g);
    box(RW, 0.02, D, 0, 0, 0, lighten(ink, 0.8), g);   // floor
    const shade = new THREE.MeshBasicMaterial({ color: 0xFFF6C8 });
    PROPS[(k + (r() * 2 | 0)) % PROPS.length](g, r, ink);
    if (r() > 0.4) plant(g, RW - 0.45, 0.3); else lamp(g, RW - 0.4, 0.3, shade);
    // the window in the side wall
    rooms.push({ k, name: names[k], ink, wallMat, back, group: g, y, on: 0, goal: 0.35, tex: null });
  }
  // outside walls: the left side (blue, with windows) and the right
  for (const [x, c] of [[X0 - WALL, 0x7FA3CB], [XS + SW, 0x7FA3CB]]) box(WALL, top, D + 0.1, x, -SLAB, -D, c);
  for (let lv = 1; lv <= N; lv++) box(0.02, 0.5, 0.5, X0 - WALL - 0.02, lv * FH + 0.35, -D * 0.55, PAPER);
  // the roof: parapet, a water tank, an antenna with a blinking light and the Junki sign
  const roofY = top;
  box(RW + SW + WALL * 2, SLAB, D + 0.1, X0 - WALL, roofY - SLAB, -D, 0xB8574A);
  box(RW + SW + WALL * 2, 0.22, 0.08, X0 - WALL, roofY, -0.02, 0xE9E2D3);
  box(0.6, 0.55, 0.6, XS + 0.2, roofY, -D + 0.3, 0x9AA5B0);
  box(0.03, 1.1, 0.03, X0 + 0.5, roofY, -D + 0.4, INK);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFF48B0 }));
  blink.position.set(X0 + 0.515, roofY + 1.14, -D + 0.415); building.add(blink);
  const logo = new THREE.TextureLoader().load('img/junki-logo.png', t => { t.colorSpace = THREE.SRGBColorSpace; dirty = true; });
  box(0.05, 0.75, 0.05, X0 + 1.1, roofY, -D + 0.5, INK); box(0.05, 0.75, 0.05, X0 + 2.5, roofY, -D + 0.5, INK);
  const board = box(1.9, 0.75, 0.06, X0 + 0.85, roofY + 0.7, -D + 0.45, new THREE.MeshBasicMaterial({ color: 0xFFE800 }));
  const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.62), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  logoPlane.position.set(0, 0, 0.032); board.add(logoPlane);
  // the pavement
  box(RW + SW + 2.4, 0.12, D + 1.4, X0 - 1.2, -SLAB - 0.12, -D - 0.2, 0xD9D2C4);

  // names on the back walls once the display font is in
  (document.fonts?.ready || Promise.resolve()).then(() => {
    for (const rm of rooms) { rm.tex = wallTexture(rm.name, rm.ink, rm.k + 1); rm.wallMat.map = rm.tex; rm.wallMat.needsUpdate = true; }
    dirty = true;
  });

  // ── camera: scrolling the section takes you from the roof down to the street ──
  let W = 1, H = 1, dirty = true, visible = false, raf = 0, last = 0, prog = -1, camY = top + 0.6;
  function size() {
    W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return;
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); dirty = true;
  }
  onQualityChange(r => { renderer.setPixelRatio(r); size(); });
  function progress() {
    const r = section.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
  }
  function place() {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fitW = (RW + SW + 1.2) / camera.aspect / (2 * t), fitH = 3.3 * FH / (2 * t);
    const dist = Math.max(fitW, fitH);
    camera.position.set(-dist * 0.32, camY + 0.5, dist);
    camera.lookAt(0.15, camY, -D * 0.45);
  }

  // ── pointing at a floor lights it ──
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let hover = null, lastPtr = null;
  function pick(e) {
    lastPtr = { clientX: e.clientX, clientY: e.clientY };
    const r = canvas.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera);
    // the first solid thing under the pointer (walls and floors in front block the ones behind)
    const hit = ray.intersectObject(building, true).find(h => h.object.isMesh);
    let rm = null;
    if (hit) for (let o = hit.object; o; o = o.parent) { rm = rooms.find(x => x.group === o); if (rm) break; }
    if (rm !== hover) {
      if (hover) hover.goal = 0.35;
      hover = rm; if (rm) rm.goal = 1;
      canvas.style.cursor = rm ? 'pointer' : '';
      dirty = true;
    }
    if (pill) {
      pill.textContent = rm ? rm.name : '';
      pill.classList.toggle('is-on', !!rm);
      pill.style.transform = `translate(${e.clientX - r.left + 16}px, ${e.clientY - r.top - 18}px)`;
    }
  }
  canvas.addEventListener('pointermove', pick);
  canvas.addEventListener('pointerdown', pick);
  canvas.addEventListener('pointerleave', () => { lastPtr = null; if (hover) hover.goal = 0.35; hover = null; pill?.classList.remove('is-on'); dirty = true; });

  function frame(now) {
    raf = visible ? requestAnimationFrame(frame) : 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const p = progress();
    if (p !== prog) { prog = p; dirty = true; }
    const goalY = top + 0.6 - p * (top + 0.6 - FH * 1.45);   // ends with the street floor near the bottom, over the skyline
    const ny = reduce ? goalY : camY + (goalY - camY) * Math.min(1, dt * 9);
    if (Math.abs(ny - camY) > 1e-4) { camY = ny; dirty = true; if (lastPtr) { place(); pick(lastPtr); } }
    for (const rm of rooms) {
      if (Math.abs(rm.goal - rm.on) > 0.01) { rm.on += (rm.goal - rm.on) * Math.min(1, dt * 12); dirty = true; }
      // lit: the full colour with a pink glow; off: dimmed, like a room at night
      const v = rm.on;
      rm.wallMat.color.setScalar(0.55 + 0.45 * Math.min(1, v * 1.4));
      rm.wallMat.emissive.setRGB(0.25 * Math.max(0, v - 0.5), 0.02 * Math.max(0, v - 0.5), 0.12 * Math.max(0, v - 0.5));
    }
    const b = !reduce && (now % 1600) < 800; if (blink.visible !== b) { blink.visible = b; dirty = true; }
    if (!dirty) return;
    place(); renderer.render(scene, camera); dirty = false;
  }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) { last = 0; raf = requestAnimationFrame(frame); } }, { rootMargin: '100px 0px' });
  io.observe(section);
  addEventListener('resize', size); size();
  return { refresh() { size(); dirty = true; } };
}
