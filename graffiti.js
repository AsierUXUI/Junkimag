// ── Spray paint on the crew's building (About, desktop) ──────────────
// A "Spray" button under the tower switches spray mode on. While it's on, dragging on the
// brick walls sprays riso ink onto them: a soft cloud with speckle round the edge, and
// paint drips if you hold the can still. Tags on a flat's front hide while that flat is
// open (its front goes see-through) and come back when it closes.
// Tags stay in this browser only (localStorage): nothing is sent anywhere. Undo, clear,
// and export a picture of the tagged building.
import * as THREE from 'three';

const INKS = [['Pink', '#FF48B0'], ['Blue', '#0078BF'], ['Yellow', '#FFE800'], ['Green', '#00A95C'], ['Orange', '#FF6C2F'], ['White', '#F2F0EB'], ['Black', '#111111']];
const SIZES = [['Fine', 9], ['Fat', 20]];   // nozzle radius in canvas px
const PX = 128;                            // canvas px per metre of wall
const STORE = 'junki-graffiti-v1';
const ico = n => `<i class="px" style="--px:url(img/icons/pixel/${n}.svg)" aria-hidden="true"></i>`;
const CAN = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><rect x="5" y="7" width="8" height="11" rx="1.5" fill="currentColor"/><rect x="7" y="4" width="4" height="3" fill="currentColor"/><g fill="currentColor"><circle cx="15" cy="3" r="1"/><circle cx="17.5" cy="5.5" r="1"/><circle cx="15" cy="7" r="1"/></g></svg>';

// surfaces: [{ key, mesh (a PlaneGeometry wall), w, h (metres), room? }]
export function createGraffiti({ section, canvas, camera, surfaces, render, markDirty }) {
  // a see-through paint layer just in front of every wall; its canvas is made on the first spray
  const walls = surfaces.map(s => {
    const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0xffffff, emissiveIntensity: 0.65 });   // catches the street light: reads at night
    const mesh = new THREE.Mesh(s.mesh.geometry, mat);
    mesh.position.copy(s.mesh.position); mesh.quaternion.copy(s.mesh.quaternion); mesh.translateZ(0.006);
    mesh.visible = false; mesh.renderOrder = 2; mesh.receiveShadow = true;
    s.mesh.parent.add(mesh);
    const wall = { key: s.key, mesh, mat, room: s.room, w: Math.round(s.w * PX), h: Math.round(s.h * PX), c: null, ctx: null, tex: null };
    mesh.userData.wall = wall;
    if (s.room) s.room.paint = wall;
    return wall;
  });
  const byKey = new Map(walls.map(w => [w.key, w]));
  const meshes = walls.map(w => w.mesh);
  function ensure(wall) {
    if (wall.c) return;
    wall.c = document.createElement('canvas'); wall.c.width = wall.w; wall.c.height = wall.h;
    wall.ctx = wall.c.getContext('2d', { willReadFrequently: true });
    wall.tex = new THREE.CanvasTexture(wall.c); wall.tex.colorSpace = THREE.SRGBColorSpace; wall.tex.anisotropy = 8;
    wall.mat.map = wall.mat.emissiveMap = wall.tex; wall.mat.needsUpdate = true; wall.mesh.visible = true;
  }
  const touched = wall => { wall.tex.needsUpdate = true; markDirty(); };

  // ── the can ──
  let ink = INKS[0][1], size = SIZES[1][1];
  function puff(wall, x, y) {
    const c = wall.ctx, r = size;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, ink + '88'); g.addColorStop(0.6, ink + '33'); g.addColorStop(1, ink + '00');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.fillStyle = ink;   // overspray: a scatter of fine dots, thicker towards the middle
    for (let i = 0; i < r * 1.4; i++) {
      const a = Math.random() * 6.283, d = r * 0.5 * Math.sqrt(-2 * Math.log(Math.random() + 1e-6));
      c.globalAlpha = 0.35 + Math.random() * 0.6;
      const s = Math.random() < 0.85 ? 1 : 2;
      c.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, s, s);
    }
    c.globalAlpha = 1;
  }

  // ── strokes, drips and undo ──
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let on = false, down = false, last = null, stillSince = 0, dripped = false, stroke = null;
  const undo = [], drips = [];
  function hitAt(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(meshes, false)) {
      const wall = h.object.userData.wall;
      if (wall.room && wall.room.on > 0.3) continue;   // an open flat: its front is see-through, nothing to paint on
      return { wall, x: h.uv.x * wall.w, y: (1 - h.uv.y) * wall.h };
    }
    return null;
  }
  function snapshot(wall) {   // the wall as it was before this stroke, for undo
    if (stroke.has(wall)) return;
    stroke.set(wall, wall.c ? wall.ctx.getImageData(0, 0, wall.w, wall.h) : null);
  }
  function sprayTo(hit) {
    snapshot(hit.wall); ensure(hit.wall);
    if (last && last.wall === hit.wall) {   // fill the gap since the last point
      const dx = hit.x - last.x, dy = hit.y - last.y, n = Math.ceil(Math.hypot(dx, dy) / (size * 0.35));
      for (let i = 1; i <= n; i++) puff(hit.wall, last.x + dx * i / n, last.y + dy * i / n);
    } else puff(hit.wall, hit.x, hit.y);
    touched(hit.wall);
    if (!last || Math.hypot(hit.x - last.x, hit.y - last.y) > size * 0.5) { stillSince = performance.now(); dripped = false; }
    last = hit;
  }
  canvas.addEventListener('pointerdown', e => {
    if (!on || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    canvas.setPointerCapture(e.pointerId);
    down = true; last = null; stroke = new Map();
    const hit = hitAt(e); if (hit) sprayTo(hit);
  });
  canvas.addEventListener('pointermove', e => {
    if (!on || !down) return;
    const hit = hitAt(e); if (hit) sprayTo(hit); else last = null;
  });
  const end = () => {
    if (!down) return; down = false; last = null;
    if (stroke?.size) { undo.push(stroke); if (undo.length > 30) undo.shift(); save(); }
    stroke = null; sync();
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  // clicks while spraying are paint, not "go to this floor"
  canvas.addEventListener('click', e => { if (on) e.stopImmediatePropagation(); }, true);

  // called every frame by the tower: grows the drips; true when something changed
  function tick(now) {
    if (on && down && last && !dripped && now - stillSince > 380) {   // held still: the paint runs
      dripped = true;
      drips.push({ wall: last.wall, x: last.x + (Math.random() - 0.5) * size * 0.6, y: last.y + size * 0.3, len: 0, max: size * (1.5 + Math.random() * 2.5), w: 1.5 + Math.random() * 1.5, ink });
    }
    if (!drips.length) return false;
    for (let i = drips.length - 1; i >= 0; i--) {
      const d = drips[i], c = d.wall.ctx, step = Math.max(0.4, (d.max - d.len) * 0.06);
      c.strokeStyle = d.ink; c.lineWidth = d.w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(d.x, d.y + d.len); d.len = Math.min(d.max, d.len + step); c.lineTo(d.x, d.y + d.len); c.stroke();
      if (d.max - d.len < 0.5) { c.fillStyle = d.ink; c.beginPath(); c.arc(d.x, d.y + d.len, d.w * 0.9, 0, 7); c.fill(); drips.splice(i, 1); save(); }
      touched(d.wall);
    }
    return true;
  }
  function restore(snap) {
    for (const [wall, img] of snap) {
      for (let i = drips.length - 1; i >= 0; i--) if (drips[i].wall === wall) drips.splice(i, 1);
      if (img) wall.ctx.putImageData(img, 0, 0); else wall.ctx?.clearRect(0, 0, wall.w, wall.h);
      if (wall.c) touched(wall);
    }
    save(); sync();
  }
  function clearAll() {
    const snap = new Map(walls.filter(w => w.c).map(w => [w, w.ctx.getImageData(0, 0, w.w, w.h)]));
    if (!snap.size) return;
    undo.push(snap); drips.length = 0;
    for (const w of snap.keys()) { w.ctx.clearRect(0, 0, w.w, w.h); touched(w); }
    save(); sync();
  }

  // ── kept in this browser ──
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const out = {};
      for (const w of walls) if (w.c && !isBlank(w)) out[w.key] = w.c.toDataURL('image/png');
      try { if (Object.keys(out).length) localStorage.setItem(STORE, JSON.stringify(out)); else localStorage.removeItem(STORE); } catch {}
    }, 600);
  }
  function isBlank(w) {
    const d = w.ctx.getImageData(0, 0, w.w, w.h).data;
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i]) return false;
    return true;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const [k, src] of Object.entries(saved)) {
      const wall = byKey.get(k); if (!wall) continue;
      const img = new Image(); img.onload = () => { ensure(wall); wall.ctx.drawImage(img, 0, 0, wall.w, wall.h); touched(wall); sync(); }; img.src = src;
    }
  } catch {}

  // ── the bar ──
  const bar = document.createElement('div');
  bar.className = 'spraybar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Spray paint the building');
  bar.innerHTML = `
    <button class="sketchbar__btn sketchbar__pen spraybar__toggle" type="button" aria-pressed="false">${CAN}<span>Spray</span></button>
    <span class="spraybar__more">
      <span class="sketchbar__inks">${INKS.map(([n, c], k) => `<button class="sketchbar__ink${k ? '' : ' is-on'}" type="button" style="--c:${c}" aria-label="${n}" title="${n}" data-c="${c}"></button>`).join('')}</span>
      <span class="sketchbar__tools">${SIZES.map(([n, r], k) => `<button class="sketchbar__tool${k ? ' is-on' : ''}" type="button" aria-label="${n} nozzle" title="${n} nozzle" data-r="${r}"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="${k ? 6 : 3}" fill="currentColor"/></svg></button>`).join('')}</span>
      <button class="sketchbar__btn" type="button" data-act="undo" aria-label="Undo" title="Undo">↶</button>
      <button class="sketchbar__btn" type="button" data-act="clear" aria-label="Clear all graffiti" title="Clear all">${ico('interface-essential-eraser')}</button>
      <button class="sketchbar__btn sketchbar__export" type="button" data-act="export">${ico('internet-network-download')}<span>Export</span></button>
    </span>`;
  canvas.parentElement.append(bar);
  const toggle = bar.querySelector('.spraybar__toggle');
  function setOn(v) {
    on = v; toggle.setAttribute('aria-pressed', String(v));
    section.classList.toggle('is-spraying', v);
    if (!v) end();
  }
  function sync() {
    bar.querySelector('[data-act="undo"]').disabled = !undo.length;
    bar.querySelector('[data-act="clear"]').disabled = !walls.some(w => w.c);
  }
  toggle.addEventListener('click', () => setOn(!on));
  bar.querySelectorAll('.sketchbar__ink').forEach(b => b.addEventListener('click', () => {
    ink = b.dataset.c; bar.querySelectorAll('.sketchbar__ink').forEach(x => x.classList.toggle('is-on', x === b));
  }));
  bar.querySelectorAll('.sketchbar__tool').forEach(b => b.addEventListener('click', () => {
    size = +b.dataset.r; bar.querySelectorAll('.sketchbar__tool').forEach(x => x.classList.toggle('is-on', x === b));
  }));
  bar.querySelector('[data-act="undo"]').addEventListener('click', () => { const s = undo.pop(); if (s) restore(s); });
  bar.querySelector('[data-act="clear"]').addEventListener('click', clearAll);
  bar.querySelector('[data-act="export"]').addEventListener('click', () => {
    // the night sky behind, then a fresh frame of the building read straight back (before the browser clears it)
    const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
    const x = out.getContext('2d'), g = x.createLinearGradient(0, 0, 0, out.height);
    g.addColorStop(0, '#0B1024'); g.addColorStop(0.6, '#161D3C'); g.addColorStop(1, '#0B1024');
    x.fillStyle = g; x.fillRect(0, 0, out.width, out.height);
    render(); x.drawImage(canvas, 0, 0);
    const a = document.createElement('a'); a.download = 'junki-building.png'; a.href = out.toDataURL('image/png'); a.click();
  });
  addEventListener('keydown', e => {
    if (!on) return;
    if (e.key === 'Escape') setOn(false);
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); const s = undo.pop(); if (s) restore(s); }
  });
  sync();

  return { tick, get on() { return on; } };
}
