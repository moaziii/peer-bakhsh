/* Pointer-driven 3D: the hero scene follows the pointer, cards tilt under it. Light, no libraries.
   Everything is skipped for people who prefer reduced motion. */
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* a missing photo simply falls back to the illustration (inline onerror is blocked by our CSP, so listen here) */
document.addEventListener('error', e => { const el = e.target; if (el && el.tagName === 'IMG' && el.closest && el.closest('.art')) el.remove(); }, true);

export function fx(root) {
  if (still()) return;
  const scene = root.querySelector('#scene');
  if (scene) {
    const st = scene.querySelector('.stage'); let raf = 0, tx = 0, ty = 0;
    const apply = () => { raf = 0; st.style.setProperty('--ry', (tx * 16).toFixed(2) + 'deg'); st.style.setProperty('--rx', (ty * -12).toFixed(2) + 'deg'); };
    const move = e => { const r = scene.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)); ty = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1)); if (!raf) raf = requestAnimationFrame(apply); };
    const home = () => { tx = ty = 0; if (!raf) raf = requestAnimationFrame(apply); };
    scene.addEventListener('pointermove', move); scene.addEventListener('pointerleave', home);
    window.addEventListener('deviceorientation', e => { if (e.gamma == null) return; tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); if (!raf) raf = requestAnimationFrame(apply); }, { passive: true });
  }
  root.querySelectorAll('.tilt').forEach(el => {
    let raf = 0, px = 0, py = 0;
    const apply = () => { raf = 0; el.style.setProperty('--ty', (px * 9).toFixed(2) + 'deg'); el.style.setProperty('--tx', (py * -9).toFixed(2) + 'deg'); el.style.setProperty('--gx', ((px + 1) * 50).toFixed(0) + '%'); el.style.setProperty('--gy', ((py + 1) * 50).toFixed(0) + '%'); };
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); px = (e.clientX - r.left) / r.width * 2 - 1; py = (e.clientY - r.top) / r.height * 2 - 1; if (!raf) raf = requestAnimationFrame(apply); });
    el.addEventListener('pointerleave', () => { px = py = 0; el.classList.add('rest'); if (!raf) raf = requestAnimationFrame(apply); setTimeout(() => el.classList.remove('rest'), 500); });
  });
}
