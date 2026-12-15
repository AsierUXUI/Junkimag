// Shared render quality. Every WebGL canvas starts sharp (up to 2× on retina screens);
// if the device can't keep up (most frames slower than ~45 fps), resolution steps down
// for all of them together, so weaker tablets and laptops stay smooth.
const MAX = Math.min(window.devicePixelRatio || 1, 2);
const MIN = Math.min(MAX, 0.75);
let level = 1, frames = 0, slow = 0, last = 0, paused = false;
const listeners = new Set();

export const pixelRatio = () => Math.max(MIN, MAX * level);
export function onQualityChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// call once per animation frame from one always-running loop
export function sample(now) {
  const dt = last ? now - last : 16; last = now;
  if (paused || dt > 1000 || document.hidden) return;   // tab switches, page loads: not the device's fault
  frames++; if (dt > 22) slow++;
  if (frames < 40) return;
  if (slow > 24 && pixelRatio() > MIN) {
    level *= 0.8;
    listeners.forEach(fn => fn(pixelRatio()));
  }
  frames = 0; slow = 0;
}
// one-off heavy moments (texture uploads, page switches) shouldn't count against the device
export function hold(ms) { paused = true; clearTimeout(hold.t); hold.t = setTimeout(() => { paused = false; frames = slow = 0; }, ms); }
