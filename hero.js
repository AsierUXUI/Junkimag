// Junki home page and zine pages, as one page.
// Home: a diagonal row of 3D zines. Scroll steps one zine at a time, drag
// flips a zine to its back cover, printer's crop marks frame the zine in front.
// Clicking the zine in front opens its detail view (/<slug>):
// the same 3D zine moves out of the row into the detail hero, so there is no
// page load in between. The detail content lives in detail.js.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { makeCover, waitForFonts } from './covers.js';
import { createZineKit } from './zine-mesh.js';
import { createWheelStepper } from './wheel-steps.js';
import { createDetailView } from './detail.js';
import { createTrail } from './trail.js';
import { createLanding } from './landing.js';
import { pixelRatio, onQualityChange, sample as sampleFrame, hold as holdQuality } from './perf.js';

// Every tunable value lives here. Add ?debug to the URL for a live panel.
const CONFIG = {
  // scene & camera
  cameraFOV: 40, cameraDistance: 4.4, galleryScale: 1.08,
  galleryRotX: -30, galleryRotY: -30, itemYaw: 18, itemPitch: 12,
  exposure: 0.86, environmentIntensity: 0.55,
  hGap: 1.85, depthGap: 1, depthK: 0.18,
  activeY: 0.06, inactiveScale: 0.8, renderRadius: 5,
  // lights
  keyIntensity: 0.75, keyX: 3.5, keyY: 8, fillIntensity: 0.3, rimIntensity: 0.75, topStripIntensity: 1.9,
  // zine
  zineHeight: 2.0, zineThickness: 0.012,
  // snap spring
  snapFreq: 9.5, snapDamping: 12,
  // flow while moving
  flowLean: 0.055, flowLeanMax: 0.3, flowBank: 0.032, flowBankMax: 0.3, flowDip: 0.014, flowDipMax: 0.09,
  followTight: 15, followBase: 11, followFalloff: 1.15, followMin: 6.5,
  // wipe
  wipePush: 0.012, wipePushMax: 0.5, wipeSpin: 0.009, wipeSpinMax: 0.4, wipeMinSpeed: 9, pushReturn: 3.4,
  // hover / press / drag
  hoverTiltStrength: 0.21,
  dragStartDistance: 5, dragSensitivity: 0.95, dragVelocitySmoothing: 0.32, dragMaxVelocity: 0.5,
  friction: 0.89, maxSpinAngle: 180, resetRate: 4, pressDepth: 0.55, pressTilt: 1.5,
  // wheel classifier
  wheelNoiseFloor: 0.3, wheelStepThreshold: 6, wheelEventCap: 24, wheelEnvelopeTau: 550,
  wheelRiseFactor: 1.2, wheelTickGap: 34, wheelPauseGap: 130, wheelIdleReset: 150,
  wheelMinStepTick: 90, wheelMinStepFlick: 190, wheelSustainDelay: 480, wheelSustainRatio: 0.8,
  // touch
  touchFlickVelocity: 0.35, touchLeadMaxHeight: 0.56,
  mobileDrop: 0.11,      // phones: how far the row sits below the middle (× screen height)
  // intro
  preloadSpin: 1.1, preloadRiseFrom: 3, preloadRiseDepth: 0.7, preloadFanDuration: 1.15, preloadStagger: 0.07,
  // opening a zine: the others drop back out of view, the chosen one moves into the detail hero
  // Home ↔ Zines: the row slides in from / out to the right (gallery units)
  slideDistance: 11, slideInTime: 0.6, slideOutTime: 0.45, slideStagger: 0.03,
  openDuration: 0.8, closeDuration: 0.65, othersRecede: 4, othersDrop: 2.5, othersRate: 4, othersOpenRate: 11, othersHideAt: 0.45,
  // detail hero choreography (scroll-driven)
  detailIdleSpin: 0.32,   // radians per second the zine turns on its page when left alone
  detailScrollRange: 0.45, detailRise: 0.24, detailTilt: 20,
  detailScaleFrom: 1.25, detailScaleTo: 0.8, detailMobileScaleFrom: 1.1, detailMobileScaleTo: 0.75, detailMobileRestTop: 0.52, detailMobileGap: 36,
  detailExposure: 1.0, detailKeyIntensity: 1.3,
  // crop marks around the zine in front (px)
  marksEnabled: 1, marksGap: 10, marksLength: 22, marksDrawTime: 0.5,
  marksFollow: 11, marksSpread: 14, marksBoil: 0.7, marksBoilFps: 10,
  // back layer
  badgePerItem: 14, shapeSway: 0.8,
};

const ZINES = window.JUNKI_ZINES || [];
const N = ZINES.length;
// Longest frame step in seconds. Slow frames play in slow motion instead of jumping.
// (?maxdt=0.25 lets automated screenshots on software rendering run at real speed.)
const MAX_DT = Number(new URLSearchParams(location.search).get('maxdt')) || 1 / 30;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(hover: none)').matches;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const easeExpoOut = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeCubicOut = t => 1 - Math.pow(1 - t, 3);
const easeCubicIn = t => t * t * t;
const easeCubicInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easePow2Out = t => 1 - (1 - t) * (1 - t);

const $ = id => document.getElementById(id);
const hero = $('hero'), glCanvas = $('gl'), scribbleCanvas = $('scribble');
const metaEl = $('meta'), liveEl = $('live');
const pill = $('cursor-pill'), pillText = $('cursor-pill-text');
const badgeEl = $('badge'), shapeEl = $('shape');
const preloader = $('preloader'), preloaderCount = $('preloader-count');

// The whole site is one page with four views: Home (the landing), Zines (the carousel),
// a zine's page, and About. Addresses: /, /zines, /<slug> (e.g. /issue-05), /about.
// Each of those is a real file (zines.html, issue-05.html…, built by tools/build-pages.mjs)
// that loads this same app, so links, search engines and link previews all work.
// The old ?zine=<slug> and ?view=… links still open the right view.
const pageName = () => decodeURIComponent(location.pathname.split('/').pop().replace(/\.html$/, ''));
const detailUrl = z => z.slug;
const slugFromUrl = () => new URLSearchParams(location.search).get('zine') || (ZINES.some(z => z.slug === pageName()) ? pageName() : null);
const viewFromUrl = () => {
  const q = new URLSearchParams(location.search);
  if (slugFromUrl()) return 'detail';
  const v = q.get('view') || pageName();
  return v === 'zines' || v === 'about' ? v : 'landing';
};
const viewUrl = v => (v === 'landing' ? './' : v);
const indexOfSlug = slug => ZINES.findIndex(z => z.slug === slug);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// riso ink-dot mouse trail, in the inks of the zine in front / the open zine
const trail = createTrail();

// ── Renderer ─────────────────────────────────────────────────────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  renderer = null;
}
if (!renderer || !N) {
  startFallback();
} else {
  init();
}

function startFallback() {
  document.documentElement.classList.add('no-webgl');
  const fb = $('fallback');
  ZINES.forEach(async z => {
    const a = document.createElement('a'); a.href = encodeURIComponent(z.slug); a.setAttribute('aria-label', z.title);
    fb.appendChild(a);
    const c = await makeCover(z, 'front'); const img = new Image(); img.alt = z.title; img.src = c.toDataURL('image/jpeg', 0.85); a.appendChild(img);
  });
  renderMeta(0, false);
  document.documentElement.removeAttribute('data-preload');
  preloader.classList.add('is-done');
  hero.classList.add('is-ready');
}

function init() {
  renderer.setPixelRatio(pixelRatio());
  onQualityChange(r => { renderer.setPixelRatio(r); renderer.setSize(hero.clientWidth, hero.clientHeight, false); dirty = true; });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(CONFIG.cameraFOV, 1, 0.1, 100);
  camera.position.set(0, 0, CONFIG.cameraDistance);

  // lights
  RectAreaLightUniformsLib.init();
  const key = new THREE.DirectionalLight(0xffffff, CONFIG.keyIntensity);
  key.position.set(CONFIG.keyX, CONFIG.keyY, 6);
  const fill = new THREE.DirectionalLight(0xfff4ea, CONFIG.fillIntensity);
  fill.position.set(-5, -2, 4);
  const rim = new THREE.DirectionalLight(0xffffff, CONFIG.rimIntensity);
  rim.position.set(-2, 4, -6);
  const strip = new THREE.RectAreaLight(0xffffff, CONFIG.topStripIntensity, 9, 0.35);
  strip.position.set(0, 2.6, 2.2);
  strip.lookAt(0, 0, 0);
  // extra light from the left for the detail view, faded in with it
  const detailKey = new THREE.DirectionalLight(0xffffff, 0);
  detailKey.position.set(-1, 0.35, 0.9);
  scene.add(key, fill, rim, strip, detailKey);

  const gallery = new THREE.Group();
  scene.add(gallery);

  // ── Zine meshes ────────────────────────────────────────────────────
  const kit = createZineKit(renderer, { height: CONFIG.zineHeight, thickness: CONFIG.zineThickness, envIntensity: CONFIG.environmentIntensity });
  const { ZW, ZH, ZT } = kit;

  const items = ZINES.map((zine, i) => {
    const z = zine.kind === 'set' ? kit.buildSet(zine, ZINES.filter(o => o.kind !== 'set')) : kit.build(zine);
    z.mesh.userData.index = i;
    const group = new THREE.Group(); group.add(z.inner); group.visible = false;
    z.onInside = () => { dirty = true; };   // an inside page came in
    gallery.add(group);
    return {
      ...z, i, zine, group,
      px: i * CONFIG.hGap, py: 0, pz: 0, ps: CONFIG.inactiveScale,
      push: 0, pushSpin: 0,
      spin: 0, spinVel: 0,
      tiltX: 0, tiltY: 0, press: 0, pressX: 0, pressY: 0,
    };
  });

  async function loadTextures(item) {
    await kit.loadTextures(item, item.zine, () => { dirty = true; });
    // upload to the GPU now, so its first frame on screen doesn't have to
    for (const m of [item.front, item.back]) if (m?.map) renderer.initTexture(m.map);
    dirty = true;
  }

  // ── State ──────────────────────────────────────────────────────────
  const entryIndex = indexOfSlug(slugFromUrl());
  const startIndex = Math.max(0, entryIndex);
  let x = startIndex, v = 0, target = startIndex;   // spring on the float index
  let dirty = true, lastT = performance.now(), clock = 0;
  let introStart = -1, introDone = reduce;
  let mode = 'home', detailIndex = -1, away = 0;
  let slide = null;   // { dir: 1 in from the right | -1 out to the right, start }      // away: 0 = row in view, 1 = row gone (detail view)
  const detailTilt = { x: 0, y: 0 };
  let hovered = null, pointer = { x: -1e4, y: -1e4, nx: 0, ny: 0, ndc: new THREE.Vector2(), inside: false };
  let layout = { rotX: CONFIG.galleryRotX, rotY: CONFIG.galleryRotY, scale: CONFIG.galleryScale, gap: CONFIG.hGap, narrow: false };
  const raycaster = new THREE.Raycaster();

  function goTo(i, { fromUser = true } = {}) {
    const t = clamp(Math.round(i), 0, N - 1);
    if (t === target) return;
    target = t;
    if (reduce) { x = t; v = 0; }
    startMarks(t);
    dirty = true;
    if (fromUser) hero.focus({ preventScroll: true });
  }
  const step = dir => goTo(target + dir);

  // ── Layout / resize ────────────────────────────────────────────────
  function resize() {
    const w = hero.clientWidth, h = hero.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const dpr = Math.min(devicePixelRatio, 2);
    scribbleCanvas.width = Math.round(w * dpr); scribbleCanvas.height = Math.round(h * dpr);
    const visH = 2 * CONFIG.cameraDistance * Math.tan(CONFIG.cameraFOV * DEG / 2);
    const visW = visH * camera.aspect;
    const narrow = camera.aspect < 0.9;
    if (narrow) {
      const s = Math.min(CONFIG.touchLeadMaxHeight * visH / ZH, 0.62 * visW / ZW);
      // taller phones have more room under the row, so it drops a bit further toward the button
      const drop = clamp(CONFIG.mobileDrop + (1 / camera.aspect - 2) * 0.2, 0.06, 0.18);
      layout = { rotX: -14, rotY: -16, scale: s, gap: ZW * 1.08, narrow, drop: drop * visH };
    } else {
      const s = Math.min(CONFIG.galleryScale, 0.68 * visH / ZH);
      layout = { rotX: CONFIG.galleryRotX, rotY: CONFIG.galleryRotY, scale: s, gap: CONFIG.hGap, narrow };
    }
    gallery.rotation.set(layout.rotX * DEG, layout.rotY * DEG, 0);
    gallery.position.y = -(layout.drop || 0);
    gallery.scale.setScalar(layout.scale);
    dirty = true;
    // resizing clears the canvas; draw again right away so it never shows a blank frame
    // (phones resize when the address bar shows or hides, e.g. as a zine page opens)
    gallery.updateMatrixWorld(true);
    for (const it of items) if (it.override) applyOverride(it);   // an open zine keeps its place
    renderer.render(scene, camera);
  }
  addEventListener('resize', resize);
  resize();

  // ── Frame ──────────────────────────────────────────────────────────
  function frame(now) {
    requestAnimationFrame(frame);
    // a resolution change reallocates the canvas (a visible hitch): never in the middle of a
    // transition, only once things are still
    if (slide || zooming || introStart >= 0 && !introDone || items.some(it => it.override && clock - it.override.start < it.override.dur)) holdQuality(800);
    sampleFrame(now);
    let dt = (now - lastT) / 1000; lastT = now;
    dt = Math.min(dt, MAX_DT);
    clock += dt;
    detail.tick(now);
    trail.setInks(ZINES[mode === 'detail' ? detailIndex : target]?.inks);

    // the row steps back while a zine is open, and comes back after
    let awayTarget = mode === 'home' ? 0 : 1;
    if (slide) {
      const total = (slide.dir > 0 ? CONFIG.slideInTime : CONFIG.slideOutTime) + CONFIG.slideStagger * 6;
      if (clock - slide.start > total) {
        if (slide.dir > 0) startMarks(target, true);
        else { away = 1; html.classList.remove('is-morphing'); }
        slide = null;
      } else if (slide.dir < 0) { awayTarget = 0; away = 0; }   // stay in view while sliding out
    }
    const prevAway = away;
    // opening: the rest of the row clears out quickly; closing: it comes back at the normal pace
    away = reduce ? awayTarget : away + (awayTarget - away) * damp(awayTarget ? CONFIG.othersOpenRate : CONFIG.othersRate, dt);
    if (Math.abs(away - awayTarget) < 1e-3) away = awayTarget;

    // spring on the index (semi-implicit Euler, two sub-steps for stability)
    const prevX = x;
    if (!reduce) {
      const subs = Math.max(2, Math.ceil(dt * 120));
      for (let k = 0; k < subs; k++) {
        const h = dt / subs;
        v += (-(CONFIG.snapFreq ** 2) * (x - target) - CONFIG.snapDamping * v) * h;
        x += v * h;
      }
      if (Math.abs(x - target) < 1e-4 && Math.abs(v) < 1e-3) { x = target; v = 0; }
    } else {
      x = target; v = 0;
    }
    if (swipe) { x = swipe.live; v = swipe.vel; }

    let motion = Math.abs(x - prevX) + Math.abs(away - prevAway);
    const speed = Math.abs(v);
    const tIntro = introStart < 0 ? -1 : clock - introStart;
    if (tIntro >= 0 && !introDone && tIntro > 0.6 + CONFIG.preloadFanDuration + CONFIG.preloadStagger * 6) introDone = true;

    for (const it of items) {
      const d = it.i - x, ad = Math.abs(d);
      const inRange = ad <= CONFIG.renderRadius + 0.5 || !!it.override;
      it.group.visible = inRange && (introStart >= 0 || reduce) && !!it.ready;
      if (inRange && it.i !== detailIndex && !it.override && (mode !== 'home' ? away > CONFIG.othersHideAt : away > 0.97)) it.group.visible = false;
      if (!inRange) continue;
      if (!it.loaded) loadTextures(it);

      // slot on the diagonal
      const near = Math.min(ad, 1);
      const sx = d * layout.gap;
      const sz = -ad * CONFIG.depthGap * CONFIG.depthK;
      const sy = CONFIG.activeY * (1 - near);
      const ss = lerp(1, CONFIG.inactiveScale, near);

      // follow-through: the zine in front follows tightly, the far ones lag like a loose chain
      const dist = Math.abs(it.i - target);
      const rate = dist < 0.5 ? CONFIG.followTight : Math.max(CONFIG.followMin, CONFIG.followBase * Math.pow(CONFIG.followFalloff, -dist));
      const k = reduce ? 1 : damp(rate, dt);
      const before = it.px + it.py + it.pz + it.ps;
      it.px += (sx - it.px) * k; it.py += (sy - it.py) * k; it.pz += (sz - it.pz) * k; it.ps += (ss - it.ps) * k;

      // wipe: fast moves shove the zines passing the centre
      if (!reduce && speed > CONFIG.wipeMinSpeed && ad < 1) {
        it.push = Math.max(it.push, Math.min(speed * CONFIG.wipePush * 10, CONFIG.wipePushMax) * (1 - ad));
        it.pushSpin = Math.max(it.pushSpin, Math.min(speed * CONFIG.wipeSpin * 10, CONFIG.wipeSpinMax) * (1 - ad));
      }
      it.push += (0 - it.push) * damp(CONFIG.pushReturn, dt);
      it.pushSpin += (0 - it.pushSpin) * damp(CONFIG.pushReturn, dt);

      // flow: lean, bank and dip into the movement
      const lean = reduce ? 0 : clamp(v * CONFIG.flowLean, -CONFIG.flowLeanMax, CONFIG.flowLeanMax);
      const bank = reduce ? 0 : clamp(v * CONFIG.flowBank, -CONFIG.flowBankMax, CONFIG.flowBankMax);
      const dip = reduce ? 0 : Math.min(speed * CONFIG.flowDip, CONFIG.flowDipMax);

      // spin (drag to flip), inertia, then settle on the nearest face
      const isActive = it.i === target;
      if (drag && drag.item === it && drag.mode === 'spin') {
        // set by pointer
      } else {
        it.spin += it.spinVel * dt;
        it.spinVel *= Math.pow(CONFIG.friction, dt * 60);
        const lim = CONFIG.maxSpinAngle * DEG;
        if (Math.abs(it.spin) > lim) { it.spin = Math.sign(it.spin) * lim; it.spinVel = 0; }
        if (Math.abs(it.spinVel) < 1.2) {
          const face = isActive ? Math.round(it.spin / Math.PI) * Math.PI : 0;
          it.spin += (face - it.spin) * damp(isActive ? 6 : CONFIG.resetRate, dt);
          it.spinVel *= 0.9;
        }
      }

      // hover tilt and press
      const hTarget = hovered && hovered.item === it && !drag ? hovered : null;
      it.tiltX += ((hTarget ? hTarget.ly : 0) - it.tiltX) * damp(10, dt);
      it.tiltY += ((hTarget ? hTarget.lx : 0) - it.tiltY) * damp(10, dt);
      const pressed = drag && drag.item === it && drag.mode !== 'swipe' ? 1 : 0;
      it.press += (pressed - it.press) * damp(14, dt);

      // intro choreography: rise from below spinning, stack, then fan out
      let ix = it.px, iy = it.py - dip, iz = it.pz - it.push, is = it.ps, extraSpin = it.pushSpin * Math.sign(v || 1);
      if (!introDone && tIntro >= 0) {
        const rank = Math.abs(it.i - target);
        const rise = easeCubicOut(clamp(tIntro / 0.7, 0, 1));
        const fan = easeExpoOut(clamp((tIntro - 0.55 - rank * CONFIG.preloadStagger) / CONFIG.preloadFanDuration, 0, 1));
        const stackX = rank * 0.02, stackY = lerp(-CONFIG.preloadRiseFrom, 0, rise), stackZ = -rank * 0.03 - (1 - rise) * CONFIG.preloadRiseDepth;
        ix = lerp(stackX, ix, fan); iy = lerp(stackY, iy, fan); iz = lerp(stackZ, iz, fan);
        is = lerp(CONFIG.inactiveScale * 0.9, is, fan);
        extraSpin += (1 - rise) * CONFIG.preloadSpin * Math.PI;
        motion += 1;
      } else if (tIntro < 0 && !reduce) {
        it.group.visible = false;
      }

      // a zine is open: the rest of the row drops back out of view (staggered by distance)
      if (away > 0 && it.i !== detailIndex) {
        const rank = Math.min(Math.abs(it.i - target), 4);
        const a = easeCubicInOut(clamp(away * (1.25 - rank * 0.06), 0, 1));
        iz -= CONFIG.othersRecede * a;
        iy -= CONFIG.othersDrop * a * (0.6 + rank * 0.1);
      }

      // Home ↔ Zines: slide in from / out to the right, one after another
      if (slide) {
        const rank = Math.min(Math.abs(it.i - x), 6);
        const ts = clock - slide.start - rank * CONFIG.slideStagger;
        if (slide.dir > 0) {
          const e = easeExpoOut(clamp(ts / CONFIG.slideInTime, 0, 1));
          ix += (1 - e) * CONFIG.slideDistance; extraSpin += (1 - e) * 0.9;
        } else {
          const e = easeCubicIn(clamp(ts / CONFIG.slideOutTime, 0, 1));
          ix += e * CONFIG.slideDistance; extraSpin -= e * 0.6;
        }
        motion += 1;
      }

      it.group.position.set(ix, iy, iz);
      it.group.scale.setScalar(is);
      it.group.rotation.set(CONFIG.itemPitch * DEG - dip * 0.5, CONFIG.itemYaw * DEG - lean, -bank);
      it.inner.position.z = -it.press * CONFIG.pressDepth * 0.25;
      it.inner.rotation.set(
        -it.tiltX * CONFIG.hoverTiltStrength - it.press * it.pressY * CONFIG.pressTilt * 0.08,
        it.spin + extraSpin + it.tiltY * CONFIG.hoverTiltStrength + it.press * it.pressX * CONFIG.pressTilt * 0.08,
        0,
      );
      motion += Math.abs(it.px + it.py + it.pz + it.ps - before) + Math.abs(it.spinVel) * dt + Math.abs(it.push)
        + Math.abs(it.tiltX) * 0.01 + Math.abs(it.press) * 0.01;
      if (Math.abs(it.spin - Math.round(it.spin / Math.PI) * Math.PI) > 1e-3) motion += 1e-3;
    }

    // back layer follows the index
    badgeEl.style.setProperty('--badge-rot', (-x * CONFIG.badgePerItem).toFixed(3) + 'deg');
    shapeEl.style.setProperty('--shape-y', clamp(v * CONFIG.shapeSway * 3, -8, 8).toFixed(2) + 'px');

    // cursor pill eases after the pointer
    pillPos.x += (pointer.x - pillPos.x) * 0.25; pillPos.y += (pointer.y - pillPos.y) * 0.25;
    pill.style.setProperty('--x', pillPos.x.toFixed(1) + 'px'); pill.style.setProperty('--y', pillPos.y.toFixed(1) + 'px');

    // zines on their way into / out of / sitting in the detail view
    gallery.updateMatrixWorld(true);
    if (mode === 'detail' && !slotDrag && Math.abs(userVel) > 1e-4) { userSpin += userVel * dt; userVel *= Math.exp(-2.2 * dt); }
    if (mode === 'detail' && !coarse && !reduce) {
      detailTilt.x += (pointer.ny * 0.06 - detailTilt.x) * damp(5, dt);
      detailTilt.y += (pointer.nx * 0.08 - detailTilt.y) * damp(5, dt);
    }
    // hovering the zine on its page: it stops turning, swings round to face you,
    // then lifts its front cover a little. Let go and it turns on from there.
    const hoverOn = mode === 'detail' && slotHover && !slotDrag && !reduce;
    if (mode === 'detail' && !reduce && clock > detailSince) idleAngle += dt * CONFIG.detailIdleSpin * (hoverOn ? 0 : 1 - coverOpen);
    let facing = true;
    if (hoverOn) {
      const p = clamp(detail.scroll() / (0.85 * innerHeight), 0, 1);
      const base = p * Math.PI * 2 + idleAngle + userSpin, TAU = Math.PI * 2;
      const off = Math.round(base / TAU) * TAU - base;
      userSpin += off * damp(6, dt); userVel = 0;
      facing = Math.abs(off) < 0.7;
      if (Math.abs(off) > 1e-4) motion += 1e-3;
    }
    // the open zine's inside pages come first (right after its covers); it only opens once they're in
    const cur = mode === 'detail' ? items[detailIndex] : null;
    if (cur?.ready) cur.loadInside?.();
    const openGoal = hoverOn && facing && cur?.insideReady?.() !== false ? 1 : 0;
    if (Math.abs(openGoal - coverOpen) > 1e-4) {
      coverOpen += (openGoal - coverOpen) * damp(openGoal ? 7 : 9, dt);
      if (Math.abs(openGoal - coverOpen) < 1e-3) coverOpen = openGoal;
      motion += 1e-3;
    }
    for (const it of items) it.setOpen?.(mode === 'detail' && it === items[detailIndex] ? easeOpen(coverOpen) : 0);
    for (const it of items) if (it.override) { applyOverride(it); motion += 1e-3; }
    renderer.toneMappingExposure = lerp(CONFIG.exposure, CONFIG.detailExposure, away);
    detailKey.intensity = CONFIG.detailKeyIntensity * away;

    const detailKeyNow = mode === 'detail' ? [detail.scroll(), detailTilt.x, detailTilt.y, innerWidth, innerHeight].map(n => n.toFixed(3)).join() : '';
    const detailChanged = detailKeyNow !== lastDetailKey; lastDetailKey = detailKeyNow;
    // scrolled down the zine page, past the zine: nothing on the canvas moves, so stop
    // drawing it (after one last frame) and leave the frame time to the page and its gallery
    const dz = mode === 'detail' ? items[detailIndex]?.override : null;
    let hidden = false;
    if (dz && dz.kind === 'detail' && clock - dz.start > dz.dur + 0.1 && !slide) {
      const r = zineSlot.getBoundingClientRect();
      hidden = r.bottom < -innerHeight * 0.15 || r.top > innerHeight * 1.15;
    }
    let draw = motion > 1e-5 || dirty || detailChanged;
    if (!hidden) hiddenDrawn = false;
    else if (hiddenDrawn) draw = false;
    else if (draw) hiddenDrawn = true;
    if (draw) {
      gallery.updateMatrixWorld(true);
      renderer.render(scene, camera);
      dirty = false;
      marksDirty = true;
      if (poster && mode === 'detail' && items[detailIndex]?.group.visible) dropPoster();
    }
    drawMarks(motion > 1e-5, dt);
    maybeSwapMeta();
  }
  const pillPos = { x: -100, y: -100 };
  let lastDetailKey = '', hiddenDrawn = false;

  // ── Detail view: where the open zine sits, driven by page scroll ───
  const visH = () => 2 * CONFIG.cameraDistance * Math.tan(CONFIG.cameraFOV * DEG / 2);
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _qz = new THREE.Quaternion();
  const _p2 = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _s2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

  // World matrix of the zine in the detail hero for a given scroll position.
  // offsetVh moves it down (in viewport heights) for entering/leaving.
  // The zine sits in the page's zine box (#zine-slot: right of the info on desktop, under the
  // description on phones) and scrolls away with the page, turning a little as it goes.
  // offsetVh moves it down (in viewport heights) for entering/leaving.
  const zineSlot = $('zine-slot');
  let detailSince = 0;   // clock time the zine page opened (the idle spin starts from there)
  let idleAngle = 0;     // how far the idle spin has turned it (pauses while you hover it)
  // you can also grab it and spin it by hand; it coasts to a stop and the idle turn carries on
  let userSpin = 0, userVel = 0, slotDrag = null;
  let slotHover = false, coverOpen = 0;
  const OPEN_ANGLE = 1.45;   // ~83°, as in zine-mesh.js
  const easeOpen = t => 1 - Math.pow(1 - t, 2) + Math.sin(t * Math.PI) * 0.12;   // quick lift, soft landing
  function detailPose(sy, out, offsetVh = 0, extraSpin = 0) {
    const W = innerWidth, H = innerHeight;
    const r = zineSlot.getBoundingClientRect();
    const box = r.height > 0 ? r : { left: W * 0.55, top: H * 0.15, width: W * 0.4, height: H * 0.7 };
    const h = Math.min(box.height, box.width / 0.705);                 // the zine's height in px
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2 + offsetVh * H;
    const k = visH() / H;   // world units per CSS pixel on the z = 0 plane
    // scrolling down: it tips over and spins a full turn as it leaves the screen
    const p = clamp(sy / (0.85 * H), 0, 1);
    _p.set((cx - W / 2) * k, -(cy - H / 2) * k, 0);
    _qz.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -CONFIG.detailTilt * DEG * Math.sin(p * Math.PI / 2));
    // and it keeps turning slowly on its own (a full turn every ~20 s), scroll or not
    const idle = idleAngle;
    // hovered, it faces you and opens into a V (like a book stood up, half open): the spine
    // turns away and the opening faces you, so you look straight in at both inside pages
    const o = easeOpen(coverOpen), A = OPEN_ANGLE * o;   // the cover's angle (matches zine-mesh.js)
    // turns the V's bisector to the camera (which sits off to the side of the slot, so aim at it)
    const spreadYaw = ((Math.PI - A) / 2 + 0.7 * Math.atan2(_p.x, CONFIG.cameraDistance)) * o;
    _q.setFromEuler(_e.set(detailTilt.x * (1 - o), p * Math.PI * 2 + detailTilt.y * (1 - o) + extraSpin + idle + userSpin - spreadYaw, 0));
    _q.premultiply(_qz);
    // seen down the bisector the open zine is 2·ZW·sin(A/2) wide; shrink it if the box is narrower
    const openW = lerp(ZW, Math.max(ZW * 0.6, 2 * ZW * Math.sin(A / 2)), o);
    const fit = Math.min(1, box.width / (h * openW / ZH) * 0.92);
    _s.setScalar(h * k / ZH * (1 + (fit - 1) * o));
    // keep the middle of the V (halfway from the spine to the open edges) on the slot centre
    const cxLocal = lerp(0, (-ZW / 2 + ZW * Math.cos(A) / 2) / 2, o), czLocal = lerp(0, ZW * Math.sin(A) / 4, o);
    _p.sub(new THREE.Vector3(cxLocal, 0, czLocal).multiply(_s).applyQuaternion(_q));
    return out.compose(_p, _q, _s);
  }

  function blendMatrix(a, b, t, out) {
    a.decompose(_p, _q, _s); b.decompose(_p2, _q2, _s2);
    _p.lerp(_p2, t); _q.slerp(_q2, t); _s.lerp(_s2, t);
    return out.compose(_p, _q, _s);
  }

  // The zine's natural transform in the row (what the carousel would show).
  function naturalWorld(it, out) {
    _m.compose(it.inner.position, it.inner.quaternion, it.inner.scale);
    return out.multiplyMatrices(it.group.matrixWorld, _m);
  }

  // Overrides place a zine directly in world space, on top of the row layout.
  //   kind 'detail': follow the detail pose (blending in from `from`)
  //   kind 'exit':   leave the detail view downwards, then drop the override
  //   kind 'return': blend back into the row, then drop the override
  const _target = new THREE.Matrix4(), _world = new THREE.Matrix4();
  function applyOverride(it) {
    const o = it.override;
    const t = o.dur > 0 ? clamp((clock - o.start) / o.dur, 0, 1) : 1;
    const e = easeCubicInOut(t);
    // arriving on its page: it lands with a turn that winds down as it settles
    if (o.kind === 'detail') detailPose(detail.scroll(), _target, 0, t < 1 && !reduce ? -1.4 * Math.pow(1 - t, 2) : 0);
    else if (o.kind === 'exit') detailPose(0, _target, 1.25);
    else naturalWorld(it, _target);
    if (o.from && t < 1) blendMatrix(o.from, _target, e, _world); else _world.copy(_target);
    it.group.visible = !!it.ready;
    it.inner.matrixAutoUpdate = false;
    _inv.copy(it.group.matrixWorld).invert();
    it.inner.matrix.multiplyMatrices(_inv, _world);
    it.inner.updateMatrixWorld(true);
    if (t >= 1 && o.kind !== 'detail') {
      it.override = null;
      it.inner.matrixAutoUpdate = true;
      if (o.kind === 'return' && mode === 'home') startMarks(target, true);
    }
  }
  function currentWorld(it) { it.inner.updateMatrixWorld(true); return it.inner.matrixWorld.clone(); }


  // ── Crop marks ─────────────────────────────────────────────────────
  // Printer's crop marks frame the zine in front, with a registration target,
  // the issue number and its two ink swatches, like a print proof.
  // Motion: the frame chases the zine with a little lag (each corner at its
  // own pace, so it skews as it travels), glides across to the next zine on
  // every change, spreads out while moving and snaps back in when it lands,
  // and the lines "boil" slightly at 10 fps like hand-registered print.
  const sctx = scribbleCanvas.getContext('2d');
  let marks = null, marksDirty = true, disp = null, travel = 0, lastBoil = -1, spin = 0;

  function startMarks(index, force = false) {
    if (!CONFIG.marksEnabled) return;
    if (marks && marks.index === index && !force) return;
    const fresh = !marks || force;
    marks = { index, start: fresh ? clock : marks.start };
    if (force) disp = null;        // coming back from a zine page: draw on again
    marksDirty = true;
  }

  const tmpV = new THREE.Vector3();
  function screenCorners(item) {
    const w = scribbleCanvas.width, h = scribbleCanvas.height;
    return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => {
      tmpV.set(sx * item.dims.w / 2, sy * item.dims.h / 2, item.dims.d / 2);
      item.mesh.localToWorld(tmpV);
      tmpV.project(camera);
      return [(tmpV.x * 0.5 + 0.5) * w, (-tmpV.y * 0.5 + 0.5) * h];
    });
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k];
  const boilAt = (seed, tick) => { const s = Math.sin(seed * 127.1 + tick * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

  function strokeMarks(item, corners, progress, tick) {
    const dpr = scribbleCanvas.width / Math.max(1, hero.clientWidth);
    const boil = reduce ? 0 : CONFIG.marksBoil * dpr;
    const jit = (k, axis) => boil * boilAt(k * 7.3 + axis, tick);
    const [TL, TR, BR, BL] = corners.map((c, k) => [c[0] + jit(k, 1), c[1] + jit(k, 2)]);
    // spread out while travelling, snap in when settled
    const gap = (CONFIG.marksGap + (1 - progress) * 16 + travel * CONFIG.marksSpread) * dpr;
    const lenFor = k => CONFIG.marksLength * dpr * easeCubicOut(clamp(progress * 1.4 - k * 0.1, 0, 1)) * (1 - travel * 0.35);
    sctx.save();
    sctx.globalAlpha = Math.min(1, progress * 2);
    sctx.strokeStyle = '#111'; sctx.fillStyle = '#111';
    sctx.lineWidth = 1.15 * dpr; sctx.lineCap = 'butt';
    sctx.beginPath();
    // each corner: one mark on the extension of each edge, not touching the zine
    [[TL, TR, BL], [TR, TL, BR], [BR, BL, TR], [BL, BR, TL]].forEach(([c, nh, nv], k) => {
      const len = lenFor(k);
      for (const n of [nh, nv]) {
        const d = unit(sub(c, n));
        const p0 = along(c, d, gap), p1 = along(c, d, gap + len);
        sctx.moveTo(p0[0], p0[1]); sctx.lineTo(p1[0], p1[1]);
      }
    });
    sctx.stroke();

    // registration target above the top edge; it rolls as the frame travels
    const topMid = [(TL[0] + TR[0]) / 2, (TL[1] + TR[1]) / 2];
    const botMid = [(BL[0] + BR[0]) / 2, (BL[1] + BR[1]) / 2];
    const up = unit(sub(topMid, botMid)), down = [-up[0], -up[1]];
    const rc = along(topMid, up, gap + 10 * dpr), r = 6 * dpr * progress;
    sctx.save();
    sctx.translate(rc[0], rc[1]); sctx.rotate(spin + boilAt(9.1, tick) * (reduce ? 0 : 0.03));
    sctx.beginPath();
    sctx.arc(0, 0, r, 0, Math.PI * 2);
    sctx.moveTo(-r * 1.7, 0); sctx.lineTo(r * 1.7, 0);
    sctx.moveTo(0, -r * 1.7); sctx.lineTo(0, r * 1.7);
    sctx.stroke();
    sctx.restore();

    // slug line under the bottom edge: issue number + the zine's two inks (dips while travelling)
    let b1 = BL, b2 = BR;
    if (b1[0] > b2[0]) [b1, b2] = [b2, b1];   // keep the text upright when the zine is flipped
    const ang = Math.atan2(b2[1] - b1[1], b2[0] - b1[0]);
    const z = item.zine;
    sctx.globalAlpha = clamp(progress * 1.6 - 0.5, 0, 1) * (1 - Math.min(1, travel * 2.5));
    sctx.save();
    const tp = along(b1, down, gap + 12 * dpr);
    sctx.translate(tp[0], tp[1]); sctx.rotate(ang);
    sctx.font = `700 ${9.5 * dpr}px "Space Mono", ui-monospace, monospace`;
    sctx.textBaseline = 'middle';
    if ('letterSpacing' in sctx) sctx.letterSpacing = `${1.6 * dpr}px`;
    sctx.fillText(`JUNKI ${z.issue || ''}`.toUpperCase(), gap + 4 * dpr, 0);   // starts clear of the corner mark
    sctx.restore();
    sctx.save();
    const sp = along(b2, down, gap + 12 * dpr);
    sctx.translate(sp[0], sp[1]); sctx.rotate(ang);
    const sq = 8 * dpr;
    (z.inks || ['#FF48B0', '#0078BF']).slice(0, 2).forEach((ink, i) => {
      sctx.fillStyle = ink; sctx.fillRect(-gap - 4 * dpr - sq * (2 - i) - (1 - i) * 3 * dpr, -sq / 2, sq, sq);
    });
    sctx.restore();
    sctx.restore();
  }

  function drawMarks(moving, dt = 1 / 60) {
    if (!introDone && introStart >= 0) {
      // the first marks wait for the fan-out to land
      const t = clock - introStart;
      if (t < 0.55 + CONFIG.preloadFanDuration * 0.6) { if (marks) marks.start = clock; }
    }
    const hidden = mode !== 'home' || introStart < 0 || items.some(it => it.override);
    if (hidden) {
      if (marksDirty) { sctx.clearRect(0, 0, scribbleCanvas.width, scribbleCanvas.height); marksDirty = false; }
      disp = null;
      return;
    }
    const item = marks && items[marks.index];
    if (!item || !item.group.visible) return;
    const progress = reduce ? 1 : easeCubicOut(clamp((clock - marks.start) / CONFIG.marksDrawTime, 0, 1));

    // chase the zine: every corner eases toward its target at a slightly different pace
    const goal = screenCorners(item);
    const diag = Math.hypot(scribbleCanvas.width, scribbleCanvas.height);
    let off = 0;
    if (!disp || reduce) disp = goal.map(c => c.slice());
    else goal.forEach((g, k) => {
      const kk = damp(CONFIG.marksFollow * (1 - k * 0.09), dt);
      disp[k][0] += (g[0] - disp[k][0]) * kk; disp[k][1] += (g[1] - disp[k][1]) * kk;
      off += Math.hypot(g[0] - disp[k][0], g[1] - disp[k][1]);
    });
    const travelNow = clamp(off / diag * 6, 0, 1);
    const prevTravel = travel;
    travel += (travelNow - travel) * damp(10, dt);
    spin += (disp ? (travel * 6) : 0) * dt;

    const tick = reduce ? 0 : Math.floor(clock * CONFIG.marksBoilFps);
    const settling = progress < 1 || off > 0.5 || Math.abs(travel - prevTravel) > 1e-4;
    if (!moving && !marksDirty && !settling && tick === lastBoil) return;
    lastBoil = tick; marksDirty = false;
    sctx.clearRect(0, 0, scribbleCanvas.width, scribbleCanvas.height);
    strokeMarks(item, disp, progress, tick);
  }

  // ── Meta block ─────────────────────────────────────────────────────
  let shownIndex = -1, swapping = false;
  function maybeSwapMeta() {
    if (swapping || shownIndex === target || introStart < 0 || mode !== 'home') return;
    if (!introDone && clock - introStart < 0.9) return;
    if (Math.abs(x - target) < 0.15 && Math.abs(v) < 2.5) swapMeta(target);
  }
  // the hill and the circular text take the zine's two inks: the lighter one fills the hill,
  // the darker one prints the text (no inks: the house lime and pink)
  function paintHill(index) {
    const inks = (ZINES[index]?.inks || []).filter(Boolean);
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const lum = h => rgb(h).reduce((t, c, i) => t + c * [0.299, 0.587, 0.114][i], 0);
    let hill = '#8EE000', ring = '#FF48B0', light = '#E4FF5C';
    if (inks.length >= 2) {
      [ring, hill] = [...inks].sort((a, b) => lum(a) - lum(b));
      light = '#' + rgb(hill).map(c => Math.round(c + (255 - c) * 0.45).toString(16).padStart(2, '0')).join('');
    }
    html.style.setProperty('--hill-a', light); html.style.setProperty('--hill-b', hill); html.style.setProperty('--ring', ring);
    // on black (the back button): the ring ink, unless it's nearly black itself (issue 01), then the hill ink
    html.style.setProperty('--ring-on-ink', lum(ring) < 70 ? hill : ring);
  }
  function swapMeta(index) {
    swapping = true;
    paintHill(index);
    const first = shownIndex < 0;
    const done = () => { shownIndex = index; swapping = false; announce(index); };
    if (first || reduce) { renderMeta(index, !reduce && first); done(); return; }
    metaEl.classList.add('is-out');
    setTimeout(() => { renderMeta(index, true); done(); }, 360);
  }

  // ── Input: wheel ───────────────────────────────────────────────────
  // pages change only by clicking (with their transitions); scrolling just browses the row
  const wheelSteps = createWheelStepper(CONFIG, dir => step(dir));
  addEventListener('wheel', e => {
    if (mode !== 'home') return;   // the detail view scrolls normally
    e.preventDefault();
    if (!introDoneForInput()) return;
    const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    wheelSteps(raw, e.deltaMode, performance.now());
  }, { passive: false });

  function introDoneForInput() { return introStart >= 0 && (introDone || clock - introStart > 0.9); }

  // ── Input: keyboard ────────────────────────────────────────────────
  addEventListener('keydown', e => {
    if (mode !== 'home' || !introDoneForInput()) return;
    if (e.target.closest && e.target.closest('a, button') && e.key === 'Enter') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter' && (e.target === hero || e.target === document.body)) { e.preventDefault(); open(target); }
  });

  // ── Input: pointer (hover, press, drag to flip, swipe) ─────────────
  let drag = null, swipe = null;
  function setPointer(e) {
    const r = hero.getBoundingClientRect();
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  function pick() {
    gallery.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer.ndc, camera);
    const meshes = items.filter(it => it.group.visible).map(it => it.mesh);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    const item = items[hit.object.userData.index];
    const local = item.mesh.worldToLocal(hit.point.clone());
    return { item, lx: clamp(local.x / (ZW / 2), -1, 1), ly: clamp(local.y / (ZH / 2), -1, 1) };
  }
  function updateHover() {
    if (drag || mode !== 'home' || coarse) { setPill(null); return; }
    hovered = pick();
    hero.classList.toggle('is-hovering', !!hovered);
    setPill(hovered);
    dirty = true;
  }
  function setPill(h) { showPill(h ? (h.item.i === target ? 'Peep this' : 'Bring to front') : null); }
  function showPill(text) {
    if (coarse) return;
    pill.classList.toggle('is-visible', !!text);
    if (text) { pillText.textContent = text; pill.classList.toggle('is-peep', text === 'Peep this'); pill.classList.toggle('is-read', text === 'Read this zine'); }
  }
  addEventListener('pointermove', e => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.nx = e.clientX / innerWidth * 2 - 1; pointer.ny = e.clientY / innerHeight * 2 - 1;
  });

  hero.addEventListener('pointermove', e => {
    setPointer(e);
    if (!drag) { updateHover(); return; }
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    const now = performance.now();
    if (!drag.moved && Math.hypot(dx, dy) > CONFIG.dragStartDistance) {
      drag.moved = true;
      // a mouse drag on a zine flips it; anything else swipes the row
      drag.mode = (drag.item && e.pointerType !== 'touch' && !reduce) ? 'spin' : 'swipe';
      if (drag.mode === 'swipe') swipe = { start: x, live: x, vel: 0, lastX: e.clientX, lastT: now };
      hero.classList.add('is-grabbing');
      setPill(null);
    }
    if (!drag.moved) return;
    if (drag.mode === 'spin') {
      const it = drag.item;
      const ang = drag.spin0 + dx / innerWidth * Math.PI * 2 * CONFIG.dragSensitivity;
      const lim = CONFIG.maxSpinAngle * DEG;
      const next = clamp(ang, -lim, lim);
      const dtp = Math.max(1, now - drag.lastT) / 1000;
      const inst = clamp((next - it.spin) / dtp, -CONFIG.dragMaxVelocity * 60, CONFIG.dragMaxVelocity * 60);
      drag.vel = lerp(drag.vel, inst, 1 - CONFIG.dragVelocitySmoothing);
      it.spin = next; drag.lastT = now;
    } else if (swipe) {
      const perItem = (layout.narrow ? 0.55 : 0.3) * innerWidth;
      const dtp = Math.max(1, now - swipe.lastT);
      const inst = -(e.clientX - swipe.lastX) / perItem / (dtp / 1000);
      swipe.vel = lerp(swipe.vel, inst, 0.4);
      swipe.lastX = e.clientX; swipe.lastT = now;
      swipe.live = clamp(swipe.start - dx / perItem, -0.4, N - 0.6);
      swipe.pxVel = Math.abs(e.clientX - drag.x0) / Math.max(1, now - drag.t0);
    }
    dirty = true;
  });

  hero.addEventListener('pointerdown', e => {
    if (mode !== 'home' || !introDoneForInput() || e.button > 0) return;
    if (e.target.closest('a, button')) return;
    setPointer(e);
    const h = pick();
    drag = { x0: e.clientX, y0: e.clientY, t0: performance.now(), lastT: performance.now(), item: h?.item || null, moved: false, mode: null, vel: 0, spin0: h?.item.spin || 0 };
    if (h) { h.item.pressX = h.lx; h.item.pressY = h.ly; h.item.spinVel = 0; }
    hero.setPointerCapture(e.pointerId);
  });

  function endPointer(e) {
    if (!drag) return;
    const d = drag; drag = null;
    hero.classList.remove('is-grabbing');
    if (!d.moved) {
      if (d.item && e.type === 'pointerup') {
        if (d.item.i === target) open(target); else goTo(d.item.i);
      }
    } else if (d.mode === 'spin') {
      d.item.spinVel = d.vel;
    } else if (swipe) {
      const s = swipe; swipe = null;
      x = s.live; v = clamp(s.vel, -12, 12);
      let next = Math.round(s.live);
      const flick = (s.pxVel || 0) > CONFIG.touchFlickVelocity;
      if (next === target && flick) next = target + Math.sign(s.live - s.start || -s.vel);
      if (next !== target) goTo(next, { fromUser: false });
    }
    setPointer(e); updateHover();
  }
  hero.addEventListener('pointerup', endPointer);
  hero.addEventListener('pointercancel', endPointer);
  hero.addEventListener('pointerleave', e => { if (!drag) { hovered = null; setPill(null); hero.classList.remove('is-hovering'); } });

  // ── The zine on its page: drag to spin it, click to read it ────────
  const slotPill = () => (ZINES[detailIndex]?.read ? 'Read this zine' : 'Drag to spin');
  zineSlot.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') slotHover = true; if (mode === 'detail' && !slotDrag) showPill(slotPill()); });
  zineSlot.addEventListener('pointerleave', () => { slotHover = false; if (!slotDrag) showPill(null); });
  zineSlot.addEventListener('pointerdown', e => {
    if (mode !== 'detail' || e.button > 0) return;
    slotDrag = { x0: e.clientX, start: userSpin, moved: false, lastX: e.clientX, lastT: performance.now(), vel: 0 };
    userVel = 0;
    zineSlot.setPointerCapture(e.pointerId);
  });
  zineSlot.addEventListener('pointermove', e => {
    if (!slotDrag) return;
    const dx = e.clientX - slotDrag.x0, now = performance.now();
    if (!slotDrag.moved && Math.abs(dx) > 5) { slotDrag.moved = true; zineSlot.classList.add('is-grabbing'); showPill(null); }
    if (!slotDrag.moved) return;
    userSpin = slotDrag.start + dx * 0.012;
    const dt = Math.max(1, now - slotDrag.lastT);
    slotDrag.vel = (e.clientX - slotDrag.lastX) * 0.012 / (dt / 1000);
    slotDrag.lastX = e.clientX; slotDrag.lastT = now;
    dirty = true;
  });
  const endSlotDrag = e => {
    if (!slotDrag) return;
    const d = slotDrag; slotDrag = null;
    zineSlot.classList.remove('is-grabbing');
    if (d.moved) { userVel = performance.now() - d.lastT < 100 ? clamp(d.vel, -14, 14) : 0; }
    else if (e.type === 'pointerup' && ZINES[detailIndex]?.read) { showPill(null); detail.read(); return; }
    if (e.type === 'pointerup' && zineSlot.matches(':hover')) showPill(slotPill());
  };
  zineSlot.addEventListener('pointerup', endSlotDrag);
  zineSlot.addEventListener('pointercancel', endSlotDrag);

  // ── Open / close a zine (no page load) ─────────────────────────────
  const detail = createDetailView({
    zines: ZINES,
    showPill,
    onOpenZine: slug => switchDetail(indexOfSlug(slug)),
    onHome: () => closeDetail(),
  });

  function openDetail(index, { push = true, fromBelow = false, instant = false } = {}) {
    if (index < 0 || mode === 'detail') return;
    const it = items[index];
    if (!it.loaded) loadTextures(it);
    goTo(index, { fromUser: false });
    x = index; v = 0;
    hovered = null; setPill(null); hero.classList.remove('is-hovering', 'is-grabbing'); drag = null; swipe = null;
    gallery.updateMatrixWorld(true);
    const from = fromBelow ? detailPose(0, new THREE.Matrix4(), 0.7) : currentWorld(it);
    mode = 'detail'; detailIndex = index; detailSince = clock; idleAngle = 0; userSpin = 0; userVel = 0;
    it.spin = 0; it.spinVel = 0;
    it.override = { kind: 'detail', from, start: clock, dur: reduce || instant ? 0 : CONFIG.openDuration };
    if (push) history.pushState({ zine: ZINES[index].slug }, '', detailUrl(ZINES[index]));
    document.title = zineTitle(ZINES[index]);
    paintHill(index);   // the detail page prints in the zine's own ink, like the carousel
    detail.show(ZINES[index]);
    updateNav();
    marksDirty = true; dirty = true;
  }

  function closeDetail({ push = true } = {}) {
    if (mode !== 'detail') return;
    const it = items[detailIndex];
    const from = currentWorld(it);
    dropPoster();
    detail.hide();
    mode = 'home';
    it.override = { kind: 'return', from, start: clock, dur: reduce ? 0 : CONFIG.closeDuration };
    detailIndex = -1;
    if (push) history.pushState({}, '', viewUrl('zines'));
    document.title = 'Zines — Junki Magazine';
    updateNav();
    hero.focus({ preventScroll: true });
    dirty = true;
  }

  // From one zine's page to another (the "Other issues" cards).
  function switchDetail(index) {
    if (index < 0) return;
    if (mode !== 'detail') { openDetail(index); return; }
    if (index === detailIndex) return;
    dropPoster();
    const old = items[detailIndex];
    old.override = { kind: 'exit', from: currentWorld(old), start: clock, dur: reduce ? 0 : 0.7 };
    const it = items[index];
    if (!it.loaded) loadTextures(it);
    target = index; x = index; v = 0;
    detailIndex = index; detailSince = clock + 0.15; idleAngle = 0; userSpin = 0; userVel = 0;
    it.spin = 0; it.spinVel = 0;
    it.override = { kind: 'detail', from: detailPose(0, new THREE.Matrix4(), 0.9), start: clock + (reduce ? 0 : 0.15), dur: reduce ? 0 : CONFIG.openDuration };
    history.pushState({ zine: ZINES[index].slug }, '', detailUrl(ZINES[index]));
    document.title = zineTitle(ZINES[index]);
    paintHill(index);   // the detail page prints in the zine's own ink, like the carousel
    detail.show(ZINES[index]);
    dirty = true;
  }

  function open(index) { openDetail(index); }

  // restored from the browser's back/forward cache: drop any loading screen
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    document.documentElement.removeAttribute('data-preload');
    preloader.classList.add('is-done');
    dirty = true;
  });

  // ── Views: Home (landing) / Zines (carousel) / a zine / About ────────
  const html = document.documentElement;
  const landing = createLanding({ root: $('landing'), onEnter: () => { if (mode === 'landing') go('zines'); }, onSection: v => { if (mode === 'landing') updateNav(v); } });
  const DIVE_DONE = 0.44;   // landing progress once the dive into the eye is done
  let zooming = false;   // Home → Zines zoom playing
  const TITLES = { landing: 'Junki Magazine', home: 'Zines — Junki Magazine', about: 'About — Junki Magazine' };
  const zineTitle = z => `${z.title} — Junki Magazine`;
  const viewOf = m => (m === 'home' || m === 'detail' ? 'zines' : m);

  function updateNav(focus) {
    const v = focus || viewOf(mode);
    document.querySelectorAll('.nav [data-view]').forEach(a => {
      const on = a.dataset.view === v && a.classList.contains('nav__link');
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  // leave Home or About (they scroll like a page; the carousel doesn't)
  function leavePage({ keepLanding = false } = {}) {
    zooming = false;
    if (mode !== 'landing' && mode !== 'about') return;
    html.classList.remove('is-landing', 'is-about');
    if (!keepLanding) landing.hide();
    detail.pageScroll(false);
  }

  // drop out of a zine's page without the glide back into the row
  function dropDetail() {
    if (mode !== 'detail') return;
    const it = items[detailIndex];
    detail.hide();
    if (it) { it.override = null; it.inner.matrixAutoUpdate = true; }
    detailIndex = -1;
  }

  // the carousel shows for the first time: zines fan in once their covers are ready
  async function enterCarousel({ slideIn = false } = {}) {
    if (introStart < 0) {
      await ready;
      if (mode !== 'home' || introStart >= 0) return;
      html.removeAttribute('data-preload');
      introStart = clock; target = startIndex; x = startIndex;
      if (slideIn) introDone = true;   // they slide in from the right instead of fanning out
      else startMarks(startIndex);
      setTimeout(() => hero.classList.add('is-ready'), reduce ? 0 : 1400);
    }
    if (slideIn && !reduce) { away = 0; slide = { dir: 1, start: clock }; marksDirty = true; }
  }

  function switchView(view, { push = true } = {}) {
    holdQuality(2500);   // switching views is a one-off heavy moment
    if (view === 'zines') {
      if (mode === 'home') return;
      if (mode === 'detail') { closeDetail({ push }); return; }
      const fromHome = mode === 'landing', fromAbout = mode === 'about';
      // Home → Zines: first play the zoom (into the eye, paper closing in to the hill), then switch
      if (fromHome && !reduce && landing.progress < DIVE_DONE) {
        if (zooming) return;
        zooming = true; updateNav('zines');
        landing.zoomIn(() => { if (zooming && mode === 'landing') { zooming = false; switchView('zines', { push }); } });
        return;
      }
      // Home → Zines: the zoomed-in drawing fades away fast while the zines slide in
      if (fromHome) landing.leaveQuick();
      leavePage({ keepLanding: fromHome });
      mode = 'home';
      if (push) history.pushState({}, '', viewUrl('zines'));
      enterCarousel({ slideIn: fromHome || fromAbout });
      hero.focus({ preventScroll: true });
    } else {
      if (mode === view) return;
      // Zines → Home: the zines slide out to the right while the hill grows back into the drawing
      const hillToHome = view === 'landing' && mode === 'home' && introStart >= 0 && !reduce;
      dropDetail();
      leavePage();
      if (hillToHome) { slide = { dir: -1, start: clock }; setPill(null); }
      mode = view;
      html.classList.add(view === 'landing' ? 'is-landing' : 'is-about');
      if (view === 'about') { aboutEl.classList.remove('is-reveal'); void aboutEl.offsetWidth; aboutEl.classList.add('is-reveal'); }
      detail.pageScroll(view === 'about');   // Home doesn't scroll
      if (view === 'landing') landing.show({ zoomOut: hillToHome });
      setPill(null);
      if (push) history.pushState({}, '', viewUrl(view));
    }
    document.title = TITLES[mode] || TITLES.landing;
    updateNav();
    if (mode === 'landing') landing.refresh();   // the nav follows the scroll position
    marksDirty = true; dirty = true;
  }

  // ── About ↔ the rest: the lime hill rises to fill the screen, the view
  // changes behind it, then it lifts away (or sinks back into the hill)
  const aboutEl = $('about'), wipeEl = $('wipe');
  let buildTower = () => Promise.resolve();
  // the crew's 3D building: only built once About is open and you scroll near it
  { const sec = $('tower'); let made = false;
    // start fetching the tower's code as soon as someone heads for About, so it's ready on arrival
    const warm = () => import('./crew.js').catch(() => {});
    // and once the first page has settled, fetch the tower's files quietly in the background
    // (not on slow or data-saving connections), so About opens from the cache
    addEventListener('load', () => setTimeout(() => {
      const c = navigator.connection; if (c?.saveData || /2g/.test(c?.effectiveType || '')) return;
      (window.requestIdleCallback || setTimeout)(() => {
        warm();
        for (const href of ['models/furniture.glb', 'img/crew/smoker.webp', 'img/crew/jonas.webp', 'img/crew/asier-stamp.webp', 'img/mind-inc-mark.png']) {
          const l = document.createElement('link'); l.rel = 'prefetch'; l.href = href; document.head.append(l);
        }
      });
    }, 2500), { once: true });
    document.querySelectorAll('[data-view="about"]').forEach(l => ['pointerenter', 'touchstart', 'focus'].forEach(t => l.addEventListener(t, warm, { once: true, passive: true })));
    const members = sec ? [...sec.querySelectorAll('#crew-names li')] : [];
    // the card for the floor in focus: name, a short bio and the issues they're in (from the list's data-*).
    // Left of the tower on wide screens; a slim one under the open flat otherwise
    const card = sec?.querySelector('.tower__card');
    // wide screens with a mouse: the About text lives in that card while you're up at the roof
    // (phones keep it above the tower). It's moved, not copied, so the page has it once.
    const intro = aboutEl.querySelector('.about-intro'), introHome = intro?.parentElement;
    const cardAbout = card?.querySelector('.tower__card-about'), cardMember = card?.querySelector('.tower__card-member');
    const wideMq = matchMedia('(hover: hover) and (min-width: 1000px)');
    // Every screen: the About text lives in that card while you're up at the roof. It's moved, not
    // copied, so the page has it once. On narrow screens the card is a slip at the bottom, so the
    // text is cut into slides with arrows underneath.
    const SLIDES = [['.lead', '.manifesto__mark', '.manifesto__head'], ['.manifesto p:not(.manifesto__head)'], ['.contacts', '.company', '.credits']];
    let slide = 0, pager = null;
    if (intro) SLIDES.forEach((sels, k) => sels.forEach(sel => intro.querySelectorAll(sel).forEach(n => { n.dataset.slide = k; })));
    function setSlide(k) {
      slide = Math.max(0, Math.min(SLIDES.length - 1, k)); intro.dataset.at = slide;
      if (!pager) return;
      pager.querySelector('[data-go="-1"]').disabled = slide === 0;
      pager.querySelector('[data-go="1"]').disabled = slide === SLIDES.length - 1;
      pager.querySelectorAll('.about-pager__dot').forEach((d, i) => d.classList.toggle('is-on', i === slide));
      pager.querySelector('.about-pager__count').textContent = `${slide + 1} / ${SLIDES.length}`;
    }
    if (intro && cardAbout) {
      pager = document.createElement('div'); pager.className = 'about-pager';
      pager.innerHTML = `<button type="button" class="about-pager__btn" data-go="-1" aria-label="Previous">←</button>
        <span class="about-pager__dots" aria-hidden="true">${SLIDES.map(() => '<i class="about-pager__dot"></i>').join('')}</span><span class="sr-only about-pager__count"></span>
        <button type="button" class="about-pager__btn" data-go="1" aria-label="Next">→</button>`;
      pager.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { setSlide(slide + Number(b.dataset.go)); intro.classList.remove('is-turn'); void intro.offsetWidth; intro.classList.add('is-turn'); } });
      // a sideways swipe on the card turns the slide too
      let sx = null;
      cardAbout.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
      cardAbout.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 40) pager.querySelector(`[data-go="${dx < 0 ? 1 : -1}"]`).click(); });
    }
    function placeIntro() {
      if (!intro || !cardAbout) return;
      cardAbout.append(intro); if (pager) cardAbout.append(pager);
      aboutEl.classList.add('intro-in-card');
      setSlide(slide); showAbout();
    }
    function swap(about) {
      cardAbout.hidden = !about; cardMember.hidden = about; card.classList.toggle('is-about', about);
      card.classList.add('is-on'); card.classList.remove('is-swap'); void card.offsetWidth; card.classList.add('is-swap');
    }
    function showAbout() { if (card && !card.classList.contains('is-about')) swap(true); }
    placeIntro(); wideMq.addEventListener?.('change', placeIntro);
    function showMember(k) {
      const li = members[k]; if (!card || !li) return;
      const name = li.textContent.trim();
      const issues = (li.dataset.issues || '').split(/\s+/).map(s => (window.JUNKI_ZINES || []).find(z => z.slug === s)).filter(Boolean);
      card.querySelector('.tower__card-no').textContent = 'Junki crew';
      card.querySelector('.tower__card-name').textContent = name;
      card.querySelector('.tower__card-bio').textContent = li.dataset.bio || `Placeholder bio for ${name}. A short paragraph about who they are and what they make: drawings, comics, words, photos. Where they're based, what they're working on now, and where to find more of their work.`;
      // the issues as mini covers, fanned a little askew
      const tilt = [-5, 3, -2, 6, -4, 2, -6, 4];
      const ul = card.querySelector('.tower__card-issues'); ul.replaceChildren(...issues.map((z, i) => {
        const a = document.createElement('a'); a.className = 'tower__zine'; a.href = encodeURIComponent(z.slug);
        a.title = `${z.issue} · ${z.title}`; a.style.setProperty('--r', tilt[i % tilt.length] + 'deg');
        const img = new Image(120, 170); img.src = z.front ? z.front.replace('/pages/', '/preview/') : `${z.read.dir}/thumbs/01.jpg`;   // 320 px wide: sharp on retina img.alt = z.issue; img.loading = 'lazy'; img.decoding = 'async';
        const tag = document.createElement('span'); tag.textContent = z.issue.replace(/^Nº\s*/, '');
        a.append(img, tag);
        const item = document.createElement('li'); item.append(a); return item;
      }));
      card.querySelector('.tower__card-label').textContent = issues.length ? 'Appears in' : 'Appears in · first issue coming';
      swap(false);
    }
    // its issue links open the zine like the back button would: no reload
    card?.addEventListener('click', e => {
      const a = e.target.closest('.tower__card-issues a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      e.preventDefault(); history.pushState({}, '', a.getAttribute('href')); dispatchEvent(new PopStateEvent('popstate'));
    });
    // build it (once); the page switch waits for this behind its cover, so the heavy part
    // happens while nothing moves on screen
    buildTower = () => {
      if (made || !sec || mode !== 'about') return made || Promise.resolve();
      made = import('./crew.js').then(({ createCrewTower }) => createCrewTower({
        section: sec, canvas: sec.querySelector('.tower__gl'),
        names: members.map(li => li.textContent.trim()),
        onState: ({ member, atTop }) => {
          if (member !== null) showMember(member);
          else if (atTop) showAbout();   // the rooftop: the About card
          else if (!wideMq.matches) card?.classList.remove('is-on');   // narrow, between floors: no card
        },
      })).catch(err => console.error(err));
      return made;
    };
    if (sec) new IntersectionObserver(([e]) => { if (e.isIntersecting) buildTower(); }, { rootMargin: '600px 0px' }).observe(sec); }
  aboutEl.querySelectorAll(':is(.lead, .manifesto > *, .contacts, .company, .credits)')
    .forEach((el, i) => el.style.setProperty('--i', i));
  // the hill is a circle arc (centre 515, 532, radius 500 in its SVG units): sampled into points
  // so the wipe can stretch it, plus the two bottom corners
  const hillNums = [];
  { const a0 = Math.asin(92 / 500);   // the arc meets the shape's bottom (y 440) at this angle
    for (let i = 0; i <= 24; i++) { const a = Math.PI - a0 - (Math.PI - 2 * a0) * i / 24; hillNums.push(515 + 500 * Math.cos(a), 532 - 500 * Math.sin(a)); } }
  const hillCmds = 'M# #' + ' L# #'.repeat(hillNums.length / 2 - 1) + ' Z';
  // the hill's outline in screen px: where it sits ('hill'), blown up past the
  // screen edges ('full'), or that big shape parked just below / above the screen
  function wipePts(state) {
    const W = innerWidth, H = innerHeight, out = [];
    if (state === 'hill') {
      const r = $('shape').getBoundingClientRect(), k = Math.min(r.width / 1030, r.height / 440);
      const ox = r.left + (r.width - 1030 * k) / 2;
      for (let i = 0; i < hillNums.length; i += 2) {
        const y = r.top + hillNums[i + 1] * k;
        out.push(ox + hillNums[i] * k, hillNums[i + 1] >= 439.5 ? Math.max(y, H + 2) : y);
      }
      return out;
    }
    const shift = state === 'below' ? H * 1.6 : state === 'above' ? -H * 1.25 : 0;
    for (let i = 0; i < hillNums.length; i += 2)
      out.push(W / 2 + (hillNums[i] - 515) * (0.8 * W / 395), -0.2 * H + (hillNums[i + 1] - 100) * (1.35 * H / 340) + shift);   // big enough to cover the corners
    return out;
  }
  function wipeTo(from, to, dur, ease) {
    const a = wipePts(from), b = wipePts(to), t0 = performance.now();
    return new Promise(res => {
      const step = now => {
        const e = ease(clamp((now - t0) / (dur * 1000), 0, 1));
        let k = 0;
        const d = hillCmds.replace(/#/g, () => { const v = a[k] + (b[k] - a[k]) * e; k++; return v.toFixed(1); });
        wipeEl.style.clipPath = `path('${d}')`;
        if (e < 1) requestAnimationFrame(step); else res();
      };
      wipeEl.classList.add('is-on'); wipeEl.style.opacity = 1;
      step(t0);
    });
  }
  let wiping = false, queued = null;

  async function go(view, opts = {}) {
    if (wiping) { queued = [view, opts]; return; }
    const toAbout = view === 'about' && mode !== 'about', fromAbout = mode === 'about' && view !== 'about';
    if (reduce || (!toAbout && !fromAbout) || (view === 'zines' && mode === 'detail')) { switchView(view, opts); return; }
    wiping = true;
    const io = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    // the cover takes the colours of where you're going: night sky into About, the hill out of it
    wipeEl.classList.toggle('is-night', toAbout);
    if (toAbout) {
      // out of the carousel's hill, or up from below
      await wipeTo(mode === 'home' ? 'hill' : 'below', 'full', 0.34, io);
      switchView(view, opts); scrollTo(0, 0);
      // build the tower while the screen is covered (at most ~1.2 s), then lift off
      const tower = await Promise.race([buildTower(), new Promise(r => setTimeout(r, 1200))]);
      // first visit to About this session: the express elevator up the building as the cover lifts
      let rode = false; try { rode = !!sessionStorage.getItem('junki-ride'); } catch {}
      if (!rode && tower?.ride?.()) try { sessionStorage.setItem('junki-ride', '1'); } catch {}
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      aboutEl.classList.remove('is-reveal'); void aboutEl.offsetWidth; aboutEl.classList.add('is-reveal');   // the text prints in as the cover lifts
      holdQuality(2800);   // the lift (and the elevator ride) aren't the device's fault
      await wipeTo('full', 'above', 0.42, easeCubicIn);
    } else {
      await wipeTo('below', 'full', 0.28, io);
      switchView(view, opts); scrollTo(0, 0);
      if (mode === 'home') {
        // sink back into the hill, then let the real hill take over
        await wipeTo('full', 'hill', 0.36, io);
        wipeEl.style.transition = 'opacity .15s'; wipeEl.style.opacity = 0;
        await new Promise(r => setTimeout(r, 150)); wipeEl.style.transition = '';
      } else await wipeTo('full', 'above', 0.3, easeCubicIn);
    }
    wipeEl.classList.remove('is-on');
    wiping = false;
    if (queued) { const q = queued; queued = null; go(...q); }
  }

  // header / footer / landing links that switch views (no page load)
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-view]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    go(a.dataset.view);
  });

  // browser back / forward
  addEventListener('popstate', () => {
    const view = viewFromUrl();
    if (view !== 'detail') {
      if (view === 'zines' && mode === 'detail') closeDetail({ push: false });
      else go(view, { push: false });
      return;
    }
    const i = indexOfSlug(slugFromUrl());
    if (i < 0) return;
    if (mode !== 'detail') {
      if (mode !== 'home') { leavePage(); mode = 'home'; }
      openDetail(i, { push: false });
    } else if (i !== detailIndex) {
      // same as switchDetail, without adding a history entry
      const old = items[detailIndex];
      old.override = { kind: 'exit', from: currentWorld(old), start: clock, dur: reduce ? 0 : 0.7 };
      const it = items[i]; if (!it.loaded) loadTextures(it);
      target = i; x = i; v = 0; detailIndex = i;
      it.override = { kind: 'detail', from: detailPose(0, new THREE.Matrix4(), 0.9), start: clock, dur: reduce ? 0 : CONFIG.openDuration };
      document.title = zineTitle(ZINES[i]);
      detail.show(ZINES[i]);
    }
  });

  // phones: "See more" opens the zine in front
  $('see-more').addEventListener('click', () => { if (mode === 'home') open(target); });


  // ── Debug panel (?debug) ───────────────────────────────────────────
  if (new URLSearchParams(location.search).has('debug')) {
    import('https://cdn.jsdelivr.net/npm/lil-gui@0.19.2/+esm').then(({ default: GUI }) => {
      const gui = new GUI({ title: 'Junki hero' });
      for (const k of Object.keys(CONFIG)) gui.add(CONFIG, k).onChange(() => { resize(); dirty = true; });
    }).catch(() => {});
  }

  // ── Preload → intro ────────────────────────────────────────────────
  // Coming back in the same session (e.g. back from About us): no loading
  // screen, the zines just fan in again once their covers are ready.
  // ?loader in the address: always show the loading screen, and hold it a few seconds (to look at it)
  const holdLoader = new URLSearchParams(location.search).has('loader');
  let quick = false;
  if (!holdLoader) try { quick = sessionStorage.getItem('junki-visited') === '1'; sessionStorage.setItem('junki-visited', '1'); } catch (e) {}
  const initialView = viewFromUrl();
  // old-style links (?zine=…, ?view=…) switch to the clean address, keeping any other settings
  { const q = new URLSearchParams(location.search);
    const clean = q.get('zine') ? slugFromUrl() : q.has('view') ? viewUrl(initialView) : null;
    if (clean) { q.delete('zine'); q.delete('view'); history.replaceState(history.state, '', clean + (q.size ? '?' + q : '') + location.hash); } }
  const pageFirst = initialView === 'landing' || initialView === 'about';
  if (quick || pageFirst) preloader.classList.add('is-done');
  if (pageFirst) { html.removeAttribute('data-preload'); switchView(initialView, { push: false }); }
  else { updateNav(); if (initialView === 'zines') document.title = TITLES.home; }

  // Reloading a zine's page (or coming back to it in the same visit): no loading screen and no
  // fly-in. The page is there at once, with its cover as a plain picture where the 3D zine goes
  // (the browser has it from the page's own preload); the 3D zine takes over as soon as it's drawn.
  paintHill(startIndex);
  let poster = null, revealed = false;
  function dropPoster() {
    const p = poster; if (!p) return; poster = null;
    requestAnimationFrame(() => p.classList.add('is-out'));
    setTimeout(() => p.remove(), 700);
  }
  function revealEntry(instant) {
    html.removeAttribute('data-preload');
    introStart = clock; target = startIndex; x = startIndex;
    introDone = true; away = 1;
    openDetail(entryIndex, { push: false, fromBelow: !instant, instant });
    hero.classList.add('is-ready');
    revealed = true;
  }
  if (quick && entryIndex >= 0) {
    const z = ZINES[entryIndex];
    if (z.front) {
      poster = document.createElement('div'); poster.className = 'zine-poster';
      poster.innerHTML = [z.front.replace('/pages/', '/preview/'), z.front].map(src => `<img src="${esc(src)}" alt="" decoding="async">`).join('');
      const full = poster.lastChild;
      if (full.complete) full.classList.add('is-in'); else full.onload = () => full.classList.add('is-in');
      zineSlot.append(poster);
    }
    revealEntry(true);
  }

  const ready = (async () => {
    try {
      // the zine you land on first, then its neighbours (all downloading at once)
      const first = items.filter(it => Math.abs(it.i - startIndex) <= CONFIG.renderRadius)
        .sort((a, b) => Math.abs(a.i - startIndex) - Math.abs(b.i - startIndex));
      let done = 0;
      const tick = () => { preloaderCount.textContent = Math.round(done / first.length * 100) + '%'; };
      tick();
      // the one you land on gets the connection to itself, then its neighbours together
      await loadTextures(first[0]); done++; tick();
      await Promise.all(first.slice(1).map(it => loadTextures(it).then(() => { done++; tick(); })));
      await waitForFonts();
      // then every other zine in the background (nearest first), and after them the inside
      // pages the hover pose shows, so nothing turns up blank later on
      const rest = items.filter(it => !first.includes(it)).sort((a, b) => Math.abs(a.i - startIndex) - Math.abs(b.i - startIndex));
      (async () => {
        for (const it of rest) { await loadTextures(it); await new Promise(r => setTimeout(r, 30)); }
        for (const it of [...first, ...rest]) { it.loadInside?.(); await new Promise(r => setTimeout(r, 60)); }
      })().catch(e => console.error(e));
      // compile shaders now, while the preloader is still up, so the intro doesn't stall
      for (const it of items) it.group.visible = true;
      renderer.compile(scene, camera);
      for (const it of items) it.group.visible = false;
    } catch (err) {
      console.error(err);   // never leave the visitor on the loading screen
    }
  })();
  // Opened on Home: the zines aren't drawn yet, so the first frame after "Enter the mind" would
  // upload every cover to the GPU and finish linking the shaders at once (a ~0.5 s hitch in the
  // middle of the dive). Do that early instead, a piece at a time while the page is idle.
  if (pageFirst) ready.then(() => warmUp());
  function warmUp() {
    // a few ms of uploads per animation frame: the landing keeps animating, so waiting for idle
    // time took several seconds and a quick click still hit the hitch
    const idle = f => requestAnimationFrame(() => setTimeout(() => { const t0 = performance.now(); f({ timeRemaining: () => 8 - (performance.now() - t0) }); }, 0));
    const textures = [];
    for (const it of items) if (it.loaded) it.inner.traverse(o => {
      for (const m of [].concat(o.material || [])) for (const k of ['map', 'roughnessMap', 'bumpMap']) if (m[k] && !textures.includes(m[k])) textures.push(m[k]);
    });
    const step = deadline => {
      if (mode !== 'landing' || introStart >= 0) return;   // already gone: nothing left to save
      if (textures.length) {
        do renderer.initTexture(textures.shift());
        while (textures.length && deadline.timeRemaining() > 0);
        idle(step); return;
      }
      // last: one draw of every zine, so their programs are linked and ready
      const vis = items.map(it => it.group.visible), culled = [];
      for (const it of items) { it.group.visible = true; it.inner.traverse(o => { if (o.isMesh) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } }); }
      // a full-size draw (the canvas is still invisible under the landing): the GPU sets up its
      // buffers and finishes the shaders now, not on the first frame after "Enter the mind"
      renderer.render(scene, camera);
      renderer.clear();
      items.forEach((it, i) => { it.group.visible = vis[i]; });
      for (const [o, f] of culled) o.frustumCulled = f;
      dirty = true;
    };
    idle(step);
  }
  // opened on Zines or a zine: the loading screen and the fan-in as before
  // the falling guy gets at least one full fall (20 frames × 200 ms) before the zines come in
  const MIN_LOADER_MS = 4000;
  if (!pageFirst) ready.then(() => {
    const wait = quick || reduce ? 0 : Math.max(0, (holdLoader ? 8000 : MIN_LOADER_MS) - performance.now());
    if (revealed) return;   // already showing (a reload of a zine's page)
    wait ? setTimeout(runIntro, wait) : runIntro();
  });

  function runIntro() {
    const reveal = () => {
      document.documentElement.removeAttribute('data-preload');
      introStart = clock; target = startIndex; x = startIndex;
      // opened straight from a link to a zine: skip the fan-out, the zine rises into its page
      if (entryIndex >= 0) { revealEntry(false); return; }
      startMarks(startIndex);
      setTimeout(() => hero.classList.add('is-ready'), reduce ? 0 : 1400);
    };
    if (reduce || quick) {
      preloader.classList.add('is-done'); reveal(); return;
    }
    preloader.classList.add('is-covering');
    setTimeout(() => {
      preloader.classList.add('is-revealing');
      reveal();
      setTimeout(() => preloader.classList.add('is-done'), 700);
    }, 650);
  }

  hero.focus({ preventScroll: true });
  requestAnimationFrame(t => { lastT = t; frame(t); });
}

// ── Shared DOM helpers ───────────────────────────────────────────────
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function rowsHTML(rows, startI) {
  let i = startI;
  return rows.map(([label, values]) => {
    const vals = (Array.isArray(values) ? values : [values]).map(val => `<span class="mask"><span class="line" style="--i:${i++}">${esc(val)}</span></span>`).join('');
    return `<div class="meta__row"><span class="rule" style="--i:${i}"></span><span class="mask"><span class="meta__label line" style="--i:${i}">${esc(label)}</span></span><span class="meta__value">${vals}</span></div>`;
  }).join('');
}

function renderMeta(index, animate) {
  const z = ZINES[index]; if (!z) return;
  // one table, desktop and phones: contributors live on the zine's own page
  metaEl.innerHTML =
    `<h2 class="meta__title"><span class="mask"><span class="line" style="--i:0">${esc(z.title)}</span></span></h2>` +
    rowsHTML([
      ['Issue', z.issue || '—'],
      ['Year', z.year || '—'],
      ['Format', z.format || 'A5, stapled'],
      ['Price', window.junkiPrice(z) || '—'],
    ], 1);
  metaEl.classList.remove('is-out');
  if (animate) {
    metaEl.classList.add('is-pre');
    void metaEl.offsetWidth; // apply the start state before animating in
    metaEl.classList.remove('is-pre');
  }
}

function announce(index) {
  const z = ZINES[index]; if (!z) return;
  liveEl.textContent = [z.issue, z.title, z.year].filter(Boolean).join(', ');
}
