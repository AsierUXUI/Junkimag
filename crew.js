// ── The crew's building (About) ──────────────────────────────────────
// A stone tower of flats, one floor per member (the first name on the list lives at the
// top): cornices and window sills casting the sun's shadows, a shopfront with the
// Mind Inc. door at street level, a stepped crown with the Junki sign on top.
// Pointing at a floor greases its facade like oil on paper: the stone soaks through
// translucent from the pointer outwards and you see the room behind, with their name
// on the back wall. On touch screens the floor in the middle of the view does it.
// Scrolling the page takes you down the tower, roof to street; once you're past the roof
// night falls, the windows glow and the light comes from inside the rooms, and it's
// day again by the time you reach the street.
// Placeholder people and furniture for now; members with their own drawing get it instead
// (FIGURES below), and the smoking guy from the old site sits on the roof.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pixelRatio, onQualityChange } from './perf.js';

const INK = 0x111111, PAPER = 0xF2F0EB;
const INKS = ['#FF48B0', '#0078BF', '#FFE800', '#00A95C', '#FF6C2F', '#765BA7'];
const W = 4.2, DP = 2.6, FH = 1.65, SLAB = 0.12;   // tower width, depth, floor height, slab
const RW = W;   // (the back-wall texture is sized from the room width)
const BRICK = 0xA4432E, STONE_DARK = 0xCDBB9E, GLASS = '#1F4E79';   // red brick, pale limestone trim

// Furniture: KayKit Furniture Bits by Kay Lousberg (CC0, kaylousberg.com), the pieces we use
// merged into models/furniture.glb. KIT scales its metres to our rooms. Each flat gets one layout:
// pieces are [name, x, z, turn, y] in the room (x 0 → W left to right, z 0 back wall → DP front),
// boxes() adds our own home-made bits, who = where the person stands [x, z, sitting].
// Every piece keeps userData { prop, room } so it can be made clickable later.
const KIT = 0.55;
const LAYOUTS = [
  { pieces: [['couch_pillows', 2.55, 0.42], ['rug_oval_A', 2.5, 1.2], ['table_low', 2.5, 1.2, 0, 0.045], ['shelf_B_large_decorated', 0.95, 0.02, 0, 0.5],
      ['pictureframe_large_A', 3.75, 0.03, 0, 1.0], ['cactus_medium_A', 0.45, 2.2], ['lamp_standing', 3.85, 0.45]], who: [1.8, 1.75] },
  { pieces: [['bed_double_B', 3.2, 0.72], ['rug_rectangle_B', 1.9, 1.6], ['cabinet_medium_decorated', 1.0, 0.25], ['armchair_pillows', 0.6, 1.95, 0.7],
      ['pictureframe_medium', 3.2, 0.03, 0, 1.15], ['pillow_A', 2.3, 2.15, 0.4]], who: [2.0, 1.55] },
  { pieces: [['table_medium', 1.15, 0.5], ['chair_A_wood', 1.15, 1.0, Math.PI], ['lamp_table', 0.85, 0.4, 0, 0.45], ['book_set', 1.45, 0.5, 0.3, 0.45],
      ['rug_rectangle_stripes_A', 2.7, 1.45], ['cactus_small_B', 3.95, 2.2]],
    boxes: (box, g, ink) => { box(0.08, 0.9, 0.08, 3.45, 0, 0.75, 0x111111, g); box(0.6, 0.5, 0.04, 3.2, 0.45, 0.7, 0xF2F0EB, g); box(0.4, 0.3, 0.02, 3.3, 0.55, 0.74, ink, g); },   // easel
    who: [2.6, 1.35] },
  { pieces: [['armchair_pillows', 2.9, 0.62, -0.35], ['lamp_standing', 3.75, 0.4], ['shelf_A_big', 1.0, 0.02, 0, 0.75], ['book_set', 0.85, 0.12, 0, 0.76],
      ['rug_oval_A', 2.6, 1.3], ['pictureframe_small_B', 2.35, 0.03, 0, 1.05], ['pillow_A', 1.3, 1.9, -0.5]], who: [1.9, 1.55] },
  { pieces: [['bed_single_A', 3.55, 0.72], ['cabinet_medium_decorated', 1.0, 0.25], ['chair_stool', 2.35, 1.0], ['rug_rectangle_B', 2.3, 1.55],
      ['pictureframe_large_A', 2.5, 0.03, 0, 1.0], ['cactus_medium_A', 0.45, 2.2]], who: [2.2, 1.7] },
  { pieces: [['shelf_B_large_decorated', 0.95, 0.02, 0, 0.5], ['chair_stool', 1.55, 1.15], ['lamp_standing', 3.9, 0.4], ['rug_rectangle_stripes_A', 2.6, 1.5],
      ['pictureframe_medium', 3.25, 0.03, 0, 1.1], ['cactus_small_B', 0.4, 2.25]],
    boxes: (box, g, ink) => { box(0.7, 0.55, 0.5, 2.6, 0, 0.2, 0x9A9A9A, g); box(0.5, 0.05, 0.4, 2.7, 0.55, 0.25, ink, g); box(0.62, 0.04, 0.3, 2.64, 0.3, 0.75, 0xF2F0EB, g); },   // the riso printer
    who: [2.1, 1.45] },
];
const FACING = Math.atan2(0.36, 1);   // turns a flat cut-out towards the camera's 3/4 view
// members' own drawings, matched by the start of their name:
// cutout = a paper cut-out standing in the flat; face = a picture on the placeholder's head
const FIGURES = [
  { name: /^jonas/i, cutout: 'img/crew/jonas.png', h: 1.0, aspect: 527 / 700 },
  { name: /^asier/i, face: 'img/crew/asier-stamp.png' },
];

export function createCrewTower({ section, canvas, names, pill, onState }) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 300);
  // late-afternoon light: a warm low sun from the left for long cornice shadows, a cool sky fill
  const hemi = new THREE.HemisphereLight(0xEAF1FF, 0xC9B79A, 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xFFE6C4, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const N = names.length;
  const top = (N + 1) * FH;   // street floor + one per member
  const mats = new Map();
  const mat = (c, o = {}) => { const k = new THREE.Color(c).getHexString() + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: c, ...o })); return mats.get(k); };
  const building = new THREE.Group(); scene.add(building);
  // a box placed by its min corner; casts and catches shadows
  function box(w, h, d, x, y, z, m, parent = building) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'object' && m.isMaterial ? m : mat(m));
    mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }
  const lighten = (hex, k) => { const c = new THREE.Color(hex); return c.lerp(new THREE.Color(0xffffff), k); };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

  // ── facades, painted once ──
  const WIN = [0.16, 0.39, 0.62];   // window left edges across the front (fractions of the width)
  const WW = 0.22;                  // window width (fraction)
  // red brick in running bond: pale mortar, every brick a slightly different fired red
  const BRICKS = ['#A4432E', '#B04A33', '#963A27', '#AA4B36', '#8E3524', '#B5563B'];
  function stone(x, w, h) {
    const BW = 30, BH = 10;   // a brick and a course in px (the facades are ~244px per unit)
    x.fillStyle = '#D6C4AF'; x.fillRect(0, 0, w, h);
    for (let row = 0, y = 0; y < h; row++, y += BH)
      for (let bx = row % 2 ? -BW / 2 : 0; bx < w; bx += BW) {
        x.fillStyle = BRICKS[Math.random() * BRICKS.length | 0]; x.fillRect(bx + 1, y + 1, BW - 2, BH - 2);
        if (Math.random() < 0.3) { x.fillStyle = `rgba(30,10,5,${Math.random() * 0.15})`; x.fillRect(bx + 1, y + 1, BW - 2, BH - 2); }
      }
  }
  function windowAt(x, wx, wy, ww, wh, lit) {
    x.fillStyle = '#F2F0EB'; x.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);   // frame
    const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    g.addColorStop(0, lit ? '#FF8CCB' : '#3B6E9C'); g.addColorStop(1, lit ? '#FF48B0' : GLASS);
    x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.moveTo(wx, wy + wh * 0.55); x.lineTo(wx + ww * 0.55, wy); x.lineTo(wx + ww * 0.75, wy); x.lineTo(wx, wy + wh * 0.8); x.fill();   // a glint
    x.fillStyle = '#F2F0EB'; x.fillRect(wx + ww / 2 - 3, wy, 6, wh); x.fillRect(wx, wy + wh * 0.38, ww, 6);   // glazing bars
  }
  // the night version: black everywhere but the windows, which glow (used as emissive maps)
  function glowAt(x, wx, wy, ww, wh, pink) {
    const g = x.createLinearGradient(wx, wy, wx, wy + wh);
    g.addColorStop(0, pink ? '#FF8CCB' : '#FFE2A0'); g.addColorStop(1, pink ? '#FF48B0' : '#FFB04A');
    x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = '#000'; x.fillRect(wx + ww / 2 - 3, wy, 6, wh); x.fillRect(wx, wy + wh * 0.38, ww, 6);
  }
  const night = (w, h, draw) => canvasTex(w, h, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); draw(x, w, h); });
  const glowMats = [];   // materials whose windows light up at night ({ userData.glow } = how bright)
  const FW = 1024, FHpx = Math.round(1024 * FH / W);
  const frontTex = canvasTex(FW, FHpx, (x, w, h) => { stone(x, w, h); for (const f of WIN) windowAt(x, f * w, h * 0.2, WW * w, h * 0.58, false); });
  const sideTex = [0, 1, 2].map(v => canvasTex(640, Math.round(640 * FH / DP), (x, w, h) => {
    stone(x, w, h); for (const f of [0.18, 0.58]) windowAt(x, f * w, h * 0.2, 0.26 * w, h * 0.58, (v + f * 10 | 0) % 3 === 0);
  }));
  const frontGlow = night(FW, FHpx, (x, w, h) => { for (const f of WIN) glowAt(x, f * w, h * 0.2, WW * w, h * 0.58); });
  const sideGlow = [0, 1, 2].map(v => night(320, Math.round(320 * FH / DP), (x, w, h) => {
    for (const f of [0.18, 0.58]) glowAt(x, f * w, h * 0.2, 0.26 * w, h * 0.58, (v + f * 10 | 0) % 3 === 0);
  }));
  const nightMat = (m, map, glow) => { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = map; m.emissiveIntensity = 0; m.userData.glow = glow; glowMats.push(m); return m; };

  // the greased facade: the stone texture, lit like the rest, made see-through around the
  // pointer by a blotchy mask that spreads out (uReveal 0 → 1) from where you point (uPt)
  function greaseMaterial() {
    const m = new THREE.MeshLambertMaterial({ map: frontTex, transparent: true });
    m.userData.u = { uReveal: { value: 0 }, uPt: { value: new THREE.Vector2(0.5, 0.5) }, uSeed: { value: Math.random() * 10 } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, m.userData.u);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform float uReveal, uSeed; uniform vec2 uPt;
float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
float gfbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gn(p); p *= 2.03; a *= 0.5; } return s; }
void main() {`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  {
    // distance from the pointer in facade units, roughened so the edge creeps like a stain
    vec2 q = (vMapUv - uPt) * vec2(${(W / FH).toFixed(3)}, 1.0);
    float n = gfbm(vMapUv * vec2(${(W / FH * 3).toFixed(2)}, 3.0) + uSeed);
    float d = length(q) + (n - 0.5) * 0.9;
    float r = uReveal * ${(W / FH * 0.75).toFixed(2)};
    float soak = 1.0 - smoothstep(r - 0.12, r + 0.02, d);
    float rim = smoothstep(0.16, 0.0, abs(d - r)) * step(0.01, uReveal);   // the darker tide line at the edge
    // greased paper: darker and warmer, mostly see-through, a little mottled
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.7, 0.52), max(soak * 0.8, rim * 0.6));
    diffuseColor.a *= 1.0 - soak;   // fully clear where greased: no window grid in the way
  }`);
    };
    return m;
  }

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

  // ── placeholder people ──
  const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const loadTex = src => { const t = new THREE.TextureLoader().load(src, () => { dirty = true; }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  // a flat drawing standing on its bottom edge, turned to the camera; its shadow follows the outline
  function cutout(src, h, aspect, frames = 1) {
    const map = loadTex(src); if (frames > 1) map.repeat.set(1 / frames, 1);
    const geo = new THREE.PlaneGeometry(h * aspect, h); geo.translate(0, h / 2, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }));
    m.rotation.y = FACING; m.castShadow = true; return m;
  }
  let figure = null;   // the drawing for the floor being built, if its member has one
  function person(g, x, z, shirt, r, sitting) {
    if (figure?.cutout) { const c = cutout(figure.cutout, figure.h, figure.aspect); c.position.set(Math.max(x, 2.4), 0, z); g.add(c); return c; }
    const p = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, sitting ? 0.2 : 0.34, 4, 10), mat(shirt));
    body.position.y = sitting ? 0.42 : 0.42; p.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mat(0xE9C9A6)); head.position.y = sitting ? 0.74 : 0.86; p.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(INK)); hair.position.copy(head.position); hair.position.y += 0.02; p.add(hair);
    if (figure?.face) {   // a postage stamp for a face, always turned to the camera
      head.visible = hair.visible = false;
      const stamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: loadTex(figure.face), alphaTest: 0.5 }));
      stamp.scale.setScalar(0.44); stamp.position.y = head.position.y + 0.08; p.add(stamp);
    }
    if (!sitting) for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 3, 6), mat(INK)); leg.position.set(s * 0.06, 0.13, 0); p.add(leg); }
    p.position.set(Math.max(x, 1.75), 0, z); p.traverse(o => { if (o.isMesh) o.castShadow = true; }); p.rotation.y = FACING + (r() - 0.5) * 0.5; g.add(p); return p;   // turned towards you
  }

  // ── the tower ──
  const rooms = [], facades = [];
  // street floor: shop window, the pink door, the yellow Mind Inc. sign
  const shopTex = canvasTex(FW, FHpx, (x, w, h) => {
    stone(x, w, h);
    windowAt(x, w * 0.06, h * 0.22, w * 0.3, h * 0.66, false); windowAt(x, w * 0.64, h * 0.22, w * 0.3, h * 0.66, false);
    x.fillStyle = '#F2F0EB'; x.fillRect(w * 0.42 - 8, h * 0.26 - 8, w * 0.16 + 16, h * 0.74 + 8);
    x.fillStyle = '#FF48B0'; x.fillRect(w * 0.42, h * 0.26, w * 0.16, h * 0.74);
    x.fillStyle = '#111'; x.beginPath(); x.arc(w * 0.555, h * 0.64, 6, 0, 7); x.fill();
  });
  const shopGlow = night(FW, FHpx, (x, w, h) => {
    glowAt(x, w * 0.06, h * 0.22, w * 0.3, h * 0.66); glowAt(x, w * 0.64, h * 0.22, w * 0.3, h * 0.66);
  });
  const shop = new THREE.Mesh(new THREE.PlaneGeometry(W, FH), nightMat(new THREE.MeshLambertMaterial({ map: shopTex }), shopGlow, 0.9));
  shop.position.set(0, FH / 2, 0); shop.receiveShadow = true; building.add(shop);
  // the shop sign: Mind Inc.'s hand-drawn wordmark on yellow
  const signTex = canvasTex(512, 96, (x) => { x.fillStyle = '#FFE800'; x.fillRect(0, 0, 512, 96); });
  { const im = new Image(); im.onload = () => { const x = signTex.image.getContext('2d'), h = 64, w = h * im.width / im.height; x.drawImage(im, 256 - w / 2, 16, w, h); signTex.needsUpdate = true; dirty = true; }; im.src = 'img/mind-inc-wordmark.png'; }
  const sign = box(1.6, 0.26, 0.08, -0.8, FH * 0.8, 0.02, new THREE.MeshLambertMaterial({ map: signTex }));   // over the door, under the cornice
  sign.material.map = signTex;
  box(W + 0.3, 0.14, 0.3, -W / 2 - 0.15, FH - 0.07, -0.05, STONE_DARK);   // the shop's cornice
  for (const sx of [-W / 2 + 0.1, W / 2 - 0.4]) box(0.3, 0.42, 0.3, sx, 0, 0.02, 0xA77B5A);   // planters
  // member floors
  for (let lv = 1; lv <= N; lv++) {
    const y = lv * FH, k = N - lv;   // the first name lives at the top
    const ink = INKS[k % INKS.length], r = rand(k * 977 + 13);
    // the room behind the facade
    const g = new THREE.Group(); g.position.set(-W / 2, y, -DP); building.add(g);
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, FH - SLAB), wallMat); back.position.set(W / 2, (FH - SLAB) / 2, 0.02); back.receiveShadow = true; g.add(back);
    // the flat's own left wall, solid, so the room reads as a box from the 3/4 view
    const sideMat = new THREE.MeshLambertMaterial({ color: lighten(ink, 0.5), emissive: 0xFFB36A, emissiveIntensity: 0 });
    box(0.06, FH - SLAB, DP, 0, 0, 0, sideMat, g);
    // a pendant lamp: the warm bulb light hangs here (see placeBulbs)
    box(0.015, 0.3, 0.015, W * 0.55, FH - SLAB - 0.3, DP * 0.55, INK, g);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0xFFE2A8 }));
    bulb.position.set(W * 0.55 + 0.0075, FH - SLAB - 0.33, DP * 0.55 + 0.0075); g.add(bulb);
    box(W, 0.02, DP, 0, 0, 0, lighten(ink, 0.8), g);   // floor
    // the furniture (loaded below) and the person, standing in the middle of the room
    const layout = LAYOUTS[(k * 5 + 2) % LAYOUTS.length];
    layout.boxes?.(box, g, ink);
    figure = FIGURES.find(f => f.name.test(names[k].trim())) || null;
    const [px, pz, sit] = layout.who; person(g, px, pz, ink, r, sit);
    figure = null;
    // the facade in front of it, and the stone sides
    const glow = r() < 0.12 ? 0.12 : 0.6 + 0.4 * r();   // a couple of flats are asleep
    const fm = nightMat(greaseMaterial(), frontGlow, glow);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W, FH), fm); front.position.set(0, y + FH / 2, 0); front.receiveShadow = true; building.add(front);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(DP, FH), nightMat(new THREE.MeshLambertMaterial({ map: sideTex[lv % 3] }), sideGlow[lv % 3], glow));
    side.rotation.y = Math.PI / 2; side.position.set(W / 2, y + FH / 2, -DP / 2); side.receiveShadow = true; building.add(side);
    const sideL = side.clone(); sideL.rotation.y = -Math.PI / 2; sideL.position.x = -W / 2; building.add(sideL);
    // relief: a cornice along the floor line and a sill under every window, front and side
    box(W + 0.16, 0.09, 0.16, -W / 2 - 0.08, y - 0.045, -0.02, STONE_DARK);
    box(0.16, 0.09, DP + 0.08, W / 2 - 0.02, y - 0.045, -DP, STONE_DARK);
    for (const f of WIN) box(WW * W + 0.14, 0.05, 0.12, -W / 2 + f * W - 0.07, y + FH * 0.2 - 0.07, 0, STONE_DARK);
    for (const f of [0.18, 0.58]) box(0.12, 0.05, 0.26 * DP + 0.14, W / 2, y + FH * 0.2 - 0.07, -DP + f * DP - 0.07, STONE_DARK);
    // the interior's ceiling (dark, so the room reads as a box)
    box(W, 0.02, DP, -W / 2, y + FH - SLAB, -DP, 0x6E6252);
    wallMat.emissive = new THREE.Color(0xFFB36A); wallMat.emissiveIntensity = 0;
    const rm = { k, y, glow, sideMat, group: g, layout, props: [], name: names[k], ink, wallMat, front, mat: fm, on: 0, goal: 0, pt: new THREE.Vector2(0.5, 0.5), ptGoal: new THREE.Vector2(0.5, 0.5) };
    front.userData.room = rm; rooms.push(rm); facades.push(front);
  }
  // the crown: a heavy cornice, a stepped-back top floor, a water tank, the antenna and the sign
  box(W + 0.4, 0.22, DP + 0.4, -W / 2 - 0.2, top - 0.02, -DP - 0.2, STONE_DARK);
  box(W - 0.8, 0.7, DP - 0.8, -W / 2 + 0.4, top + 0.2, -DP + 0.4, BRICK);
  box(W - 0.6, 0.08, DP - 0.6, -W / 2 + 0.3, top + 0.9, -DP + 0.3, STONE_DARK);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 16), mat(0x8A6A4E)); tank.position.set(W / 2 - 0.9, top + 1.3, -DP + 0.8); tank.castShadow = true; building.add(tank);
  box(0.03, 1.4, 0.03, -W / 2 + 0.7, top + 0.98, -DP + 0.7, INK);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFF48B0 }));
  blink.position.set(-W / 2 + 0.715, top + 2.42, -DP + 0.715); building.add(blink);
  const logo = new THREE.TextureLoader().load('img/junki-logo.png', t => { t.colorSpace = THREE.SRGBColorSpace; dirty = true; });
  for (const lx of [-0.8, 0.8]) box(0.05, 0.6, 0.05, lx, top + 0.98, -0.9, INK);
  const board = box(2.1, 0.85, 0.08, -1.05, top + 1.45, -0.95, new THREE.MeshLambertMaterial({ color: 0xFFE800 }));
  const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.7), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  logoPlane.position.set(0, 0, 0.042); board.add(logoPlane);
  // the smoking guy from the old site, sitting on top of the water tank (6 frames)
  const SMOKE_FRAMES = 6;
  const smoker = cutout('img/crew/smoker.png', 0.7, 324 / 328, SMOKE_FRAMES);
  // tilted so his bum and his shoes both rest on the lid (contact points measured on the drawing)
  smoker.rotation.z = 0.206; smoker.position.set(tank.position.x, tank.position.y + 0.3 - 0.067, tank.position.z); building.add(smoker);
  // room lights: a couple of warm bulbs that follow the floors in view (cheaper than one per flat)
  const bulbs = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xFFC27A, 0, 0, 2); scene.add(l); return l; });
  const DAY = { sky: new THREE.Color(0xEAF1FF), ground: new THREE.Color(0xC9B79A), sun: new THREE.Color(0xFFE6C4) };
  const NIGHT = { sky: new THREE.Color(0x5A6B9C), ground: new THREE.Color(0x1C1A26), sun: new THREE.Color(0x8FA6E0) };
  let dark = -1;
  function setNight(n) {
    if (Math.abs(n - dark) < 1e-3) return; dark = n; dirty = true;
    hemi.intensity = 1.25 + (0.3 - 1.25) * n; hemi.color.lerpColors(DAY.sky, NIGHT.sky, n); hemi.groundColor.lerpColors(DAY.ground, NIGHT.ground, n);
    sun.intensity = 2.4 + (0.45 - 2.4) * n; sun.color.lerpColors(DAY.sun, NIGHT.sun, n);
    for (const m of glowMats) m.emissiveIntensity = n * m.userData.glow;
    section.style.setProperty('--night', n.toFixed(3)); section.classList.toggle('is-night', n > 0.5);
    document.documentElement.classList.toggle('tower-night', n > 0.3);   // the phone nav gets a paper pill
  }
  function placeBulbs() {
    const near = [...rooms].sort((a, b) => (b === hover) - (a === hover) || Math.abs(a.y + FH / 2 - camY) - Math.abs(b.y + FH / 2 - camY));
    // the opened flat's lamp is on even by day; at night every flat near the view is lit
    bulbs.forEach((l, i) => { const rm = near[i]; l.position.set(-W / 2 + W * 0.55, rm.y + FH - SLAB - 0.4, -DP * 0.45); l.intensity = (Math.max(0, dark) * 7 + rm.on * 4) * rm.glow; });
  }
  let smokeFrame = 0;
  // the pavement (catches the tower's shadow)
  const pave = box(W + 6, 0.12, DP + 3, -W / 2 - 3, -0.12, -DP - 1.5, 0xD9D2C4); pave.castShadow = false;

  // the furniture: one file for the whole tower, each piece cloned into the flats that use it
  new GLTFLoader().load('models/furniture.glb', gltf => {
    const lib = {};
    for (const sc of gltf.scenes) for (const c of sc.children) lib[c.name] = c;
    for (const rm of rooms) for (const [name, x, z, turn = 0, y = 0] of rm.layout.pieces) {
      if (!lib[name]) continue;
      const o = new THREE.Group(); o.add(lib[name].clone());
      o.scale.setScalar(KIT); o.position.set(x, y, z); o.rotation.y = turn;
      o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
      o.userData = { prop: name, room: rm.k };
      rm.group.add(o); rm.props.push(o);
    }
    dirty = true;
  }, undefined, err => console.warn('furniture', err));

  // names on the back walls once the display font is in
  (document.fonts?.ready || Promise.resolve()).then(() => {
    for (const rm of rooms) { rm.wallMat.map = wallTexture(rm.name, rm.ink, rm.k + 1); rm.wallMat.needsUpdate = true; }
    dirty = true;
  });

  // ── camera: scrolling the section takes you from the roof down to the street ──
  // tells the page which flat is open and whether you're still up at the roof
  let atTop = true, said = '';
  function report() { const st = { member: hover ? hover.k : null, atTop }, k = JSON.stringify(st); if (k !== said) { said = k; onState?.(st); } }
  let wide = false, Wpx = 1, Hpx = 1, dirty = true, visible = false, raf = 0, last = 0, prog = -1, camY = top + 0.8;
  function size() {
    Wpx = canvas.clientWidth; Hpx = canvas.clientHeight; if (!Wpx || !Hpx) return;
    renderer.setSize(Wpx, Hpx, false); camera.aspect = Wpx / Hpx;
    // wide screens with a mouse: the tower stands right of centre, the member card takes the left
    wide = !touch && Wpx >= 1000;
    if (wide) camera.setViewOffset(Wpx, Hpx, -Wpx * 0.15, 0, Wpx, Hpx); else camera.clearViewOffset();
    camera.updateProjectionMatrix(); dirty = true;
  }
  onQualityChange(r => { renderer.setPixelRatio(r); size(); });
  function progress() {
    const r = section.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
  }
  function place() {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max((W + 2.2) / (wide ? 0.66 : 1) / camera.aspect / (2 * t), 3.0 * FH / (2 * t));
    // a three-quarter view from the front right, so the side and its shadows show
    camera.position.set(dist * 0.36, camY + 0.9, dist);
    camera.lookAt(0.2, camY, -DP * 0.3);
    // the sun's shadow box follows the floors in view
    sun.position.set(-9, camY + 9, 12); sun.target.position.set(0, camY - 1, -DP / 2);
    const sc = sun.shadow.camera; sc.left = -7; sc.right = 7; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40; sc.updateProjectionMatrix();
  }

  // ── grease: point at a floor ──
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let hover = null, lastPtr = null;
  function setHover(rm, uv) {
    if (rm !== hover) { if (hover) hover.goal = 0; hover = rm; report(); if (rm) { rm.goal = 1; if (rm.on < 0.05 && uv) rm.pt.copy(uv); } dirty = true; }
    if (rm && uv) rm.ptGoal.copy(uv);
  }
  function pick(e) {
    lastPtr = { clientX: e.clientX, clientY: e.clientY };
    const r = canvas.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(facades, false)[0];
    const rm = hit?.object.userData.room || null;
    setHover(rm, hit?.uv);
    canvas.style.cursor = rm ? 'pointer' : '';
    if (pill) {
      pill.textContent = rm ? rm.name : '';
      pill.classList.toggle('is-on', !!rm && !wide);
      pill.style.transform = `translate(${e.clientX - r.left + 16}px, ${e.clientY - r.top - 18}px)`;
    }
  }
  if (!touch) {
    canvas.addEventListener('pointermove', pick);
    canvas.addEventListener('pointerleave', () => { lastPtr = null; setHover(null); pill?.classList.remove('is-on'); });
  }
  // touch: the floor in the middle of the view soaks through on its own
  function centreFloor() {
    ptr.set(0, 0.05); ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(facades, false)[0];
    setHover(hit?.object.userData.room || null, hit ? new THREE.Vector2(0.5, 0.5) : null);
  }

  function frame(now) {
    raf = visible ? requestAnimationFrame(frame) : 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const p = progress();
    if (p !== prog) { prog = p; dirty = true; }
    if ((p < 0.05) !== atTop) { atTop = p < 0.05; report(); }
    const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    setNight(ss(0.015, 0.09, p) * (1 - ss(0.9, 0.985, p)));
    const goalY = top + 0.8 - p * (top + 0.8 - FH * 1.45);
    const ny = reduce ? goalY : camY + (goalY - camY) * Math.min(1, dt * 9);
    if (Math.abs(ny - camY) > 1e-4) { camY = ny; dirty = true; place(); if (touch) centreFloor(); else if (lastPtr) pick(lastPtr); }
    for (const rm of rooms) {
      const u = rm.mat.userData.u;
      // soaks in slowly, dries a little quicker
      if (Math.abs(rm.goal - rm.on) > 0.002) { rm.on += (rm.goal - rm.on) * Math.min(1, dt * (rm.goal ? 2.6 : 4)); dirty = true; }
      else if (rm.on !== rm.goal) { rm.on = rm.goal; dirty = true; }
      if (rm.pt.distanceToSquared(rm.ptGoal) > 1e-6) { rm.pt.lerp(rm.ptGoal, Math.min(1, dt * 5)); dirty = true; }
      u.uReveal.value = reduce ? rm.goal : rm.on; u.uPt.value.copy(rm.pt);
      rm.wallMat.color.setScalar(0.7 + 0.3 * rm.on);
      rm.wallMat.emissiveIntensity = rm.sideMat.emissiveIntensity = (Math.max(0, dark) * 0.45 + rm.on * 0.15) * rm.glow;
    }
    const b = !reduce && (now % 1600) < 800; if (blink.visible !== b) { blink.visible = b; dirty = true; }
    const sf = reduce ? 0 : Math.floor(now / 600) % SMOKE_FRAMES;
    if (sf !== smokeFrame) { smokeFrame = sf; smoker.material.map.offset.x = sf / SMOKE_FRAMES; dirty = true; }
    if (!dirty) return;
    place(); placeBulbs(); renderer.render(scene, camera); dirty = false;
  }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) document.documentElement.classList.remove('tower-night'); if (visible && !raf) { last = 0; raf = requestAnimationFrame(frame); } }, { rootMargin: '100px 0px' });
  io.observe(section);
  addEventListener('resize', size); size(); place(); if (touch) centreFloor(); report();
  return { refresh() { size(); dirty = true; } };
}
