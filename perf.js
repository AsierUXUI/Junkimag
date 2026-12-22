// Shared render quality. Every WebGL canvas starts sharp (up to 2× on retina screens);
// if the device can't keep up (most frames slower than ~45 fps), resolution steps down
// for all of them together, so weaker tablets and laptops stay smooth. Once it's running
// smoothly again it steps back up, so one heavy moment doesn't leave everything blurry.
const DPR = window.devicePixelRatio || 1;
const MAX = Math.min(DPR, 2);
const MIN = Math.min(MAX, DPR >= 2 ? 1.5 : 1);   // never softer than this: below it things look visibly blurry
let level = 1, frames = 0, slow = 0, last = 0, paused = false, smooth = 0, cap = 1, raised = false;
const listeners = new Set();

// cap: the sharpest a canvas may go (light scenes like the tower can go up to 3× on phones)
export const pixelRatio = (cap = 2) => Math.max(MIN, Math.min(DPR, cap) * level);
export function onQualityChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// call once per animation frame from one always-running loop
export function sample(now) {
  const dt = last ? now - last : 16; last = now;
  if (paused || dt > 1000 || document.hidden) return;   // tab switches, page loads: not the device's fault
  frames++; if (dt > 22) slow++;
  if (frames < 40) return;
  if (slow > 24 && pixelRatio() > MIN) {
    level *= 0.8;
    if (raised) cap = level;   // it couldn't hold the sharper setting: stay at this one from now on
    raised = false;
    listeners.forEach(fn => fn(pixelRatio()));
  } else if (slow < 3 && level < cap && ++smooth >= 3) {   // ~2 s of smooth frames: sharpen again
    level = Math.min(cap, level / 0.8); smooth = 0; raised = true;
    listeners.forEach(fn => fn(pixelRatio()));
  }
  if (slow >= 3) smooth = 0;
  frames = 0; slow = 0;
}
// one-off heavy moments (texture uploads, page switches) shouldn't count against the device
export function hold(ms) { paused = true; clearTimeout(hold.t); hold.t = setTimeout(() => { paused = false; frames = slow = 0; }, ms); }
