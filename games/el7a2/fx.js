/** Everything that flies, falls and shakes. One canvas for the small stuff, a few moving elements for the rest.
 * It only runs while something is moving, and does nothing for people who asked their phone for less motion. */
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const INK = '#16181c';
let canvas = null, g = null, parts = [], frame = 0, last = 0, W = 0, H = 0;
const rnd = (a, b) => a + Math.random() * (b - a), any = (a) => a[Math.floor(Math.random() * a.length)];

function stage() {
  if (!canvas) {
    canvas = document.createElement('canvas'); canvas.id = 'fx'; canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas); g = canvas.getContext('2d');
  }
  if (W !== innerWidth || H !== innerHeight) {
    W = innerWidth; H = innerHeight;
    const d = Math.min(1.5, devicePixelRatio || 1);
    canvas.width = W * d; canvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  }
}
const DRAW = {
  // Everything has the same thick dark edge as the number plates.
  spark(p) { g.lineWidth = p.s * 0.55; g.lineCap = 'round'; g.strokeStyle = p.c; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); g.stroke(); },
  paper(p) { g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, Math.cos(p.a * 1.7)); g.fillStyle = p.c; g.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2); g.restore(); },
  coin(p) { g.save(); g.translate(p.x, p.y); g.scale(Math.max(0.15, Math.abs(Math.cos(p.a))), 1); g.beginPath(); g.arc(0, 0, p.s, 0, 7); g.fillStyle = '#ffd02b'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.restore(); },
  smoke(p) { g.globalAlpha = p.life / p.of * 0.5; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s * (2 - p.life / p.of), 0, 7); g.fill(); },
  star(p) { g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? p.s * 0.45 : p.s; g.lineTo(Math.cos(i * 0.628) * r, Math.sin(i * 0.628) * r); } g.closePath(); g.fillStyle = p.c; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke(); g.restore(); },
};
const FALL = { spark: 500, paper: 420, coin: 1300, smoke: -60, star: 800 }, DRAG = { spark: 2.2, paper: 2.4, coin: 0.3, smoke: 2, star: 1 };
function loop(t) {
  const dt = Math.min(0.04, (t - last) / 1000 || 0.016);
  last = t;
  g.clearRect(0, 0, W, H);
  parts = parts.filter((p) => {
    if ((p.wait -= dt) > 0) return true;
    if (p.to) {
      // A coin on its way from one car to another.
      p.t += dt / p.of; const u = Math.min(1, p.t), e = u * u * (3 - 2 * u), end = p.to();
      p.x = p.x0 + (end.x - p.x0) * e + p.bend * Math.sin(u * Math.PI); p.y = p.y0 + (end.y - p.y0) * e - p.high * Math.sin(u * Math.PI); p.a += dt * 14;
      DRAW.coin(p);
      if (u >= 1) { p.done?.(); return false; }
      return true;
    }
    p.life -= dt;
    if (p.life <= 0 || p.y > H + 40) return false;
    p.vy += FALL[p.k] * dt; const f = 1 - Math.min(0.9, DRAG[p.k] * dt); p.vx *= f; p.vy *= f;
    p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
    g.globalAlpha = Math.min(1, p.life * 4);
    DRAW[p.k](p);
    g.globalAlpha = 1;
    return true;
  });
  frame = parts.length ? requestAnimationFrame(loop) : 0;
  // Nothing left to draw: give the memory back.
  if (!frame) { canvas.remove(); canvas.width = canvas.height = 1; canvas = null; W = H = 0; }
}
function add(list) {
  // An old phone with a wedding on its screen is a slow phone.
  parts.push(...list.slice(0, Math.max(0, 260 - parts.length)));
  if (!frame && parts.length) { last = performance.now(); frame = requestAnimationFrame(loop); }
}
/** The middle of an element, or a point as it is. */
export const at = (e) => { if (!e?.getBoundingClientRect) return e; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };

export function burst(e, { k = 'spark', n = 14, colours = ['#fff', '#ffd02b'], power = 1, up = 0, size = 1, wide = 0 } = {}) {
  if (calm.matches || !e) return;
  stage();
  const o = at(e);
  add(Array.from({ length: n }, () => { const a = rnd(0, 6.28), v = rnd(120, 430) * power; const of = k === 'paper' ? rnd(1.6, 3) : k === 'smoke' ? rnd(0.5, 1) : rnd(0.4, 0.9); return { k, x: o.x + rnd(-wide, wide), y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, a: a, spin: rnd(-9, 9), s: rnd(4, 8) * size, c: any(colours), life: of, of, wait: 0 }; }));
}
/** Paper from the top of the screen, for as long as the party lasts. */
export function rain(colours, secs = 3) {
  if (calm.matches) return;
  stage();
  add(Array.from({ length: 120 }, () => ({ k: 'paper', x: rnd(0, W), y: -20, vx: rnd(-90, 90), vy: rnd(60, 260), a: rnd(0, 6), spin: rnd(-8, 8), s: rnd(5, 10), c: any(colours), life: 5, of: 5, wait: rnd(0, secs) })));
}
/** Coins pour out of one thing into another. done runs once for every coin that lands. */
export function pour(from, to, n, done) {
  if (calm.matches || !from || !to) { done?.(n - 1); return; }
  stage();
  const o = at(from);
  let landed = 0;
  add(Array.from({ length: n }, (_, i) => ({ k: 'coin', x: 0, y: 0, x0: o.x + rnd(-18, 18), y0: o.y + rnd(-8, 8), to: () => at(to), bend: rnd(-60, 60), high: rnd(30, 120), a: rnd(0, 6), s: rnd(8, 12), t: 0, of: rnd(0.5, 0.75), wait: i * 0.055, done: () => done?.(landed++) })));
}
/** A little plate with some words on it, from here to there. */
export function fly(text, from, to, cls = '') {
  if (calm.matches || !from || !to) return Promise.resolve();
  const a = at(from), b = at(to), e = document.createElement('div');
  e.className = `fly ${cls}`; e.textContent = text; e.setAttribute('aria-hidden', 'true');
  document.body.append(e);
  const put = (x, y, s, r = 0) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${s}) rotate(${r}deg)`;
  const run = e.animate([{ transform: put(a.x, a.y - 30, 0.3, -8), opacity: 1, easing: 'cubic-bezier(.2,1.6,.4,1)' }, { transform: put(a.x, a.y - 92, 1.15, 3), opacity: 1, offset: 0.34 }, { transform: put(a.x, a.y - 96, 1.1, 0), opacity: 1, offset: 0.56, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: put(b.x, b.y, 0.45, 0), opacity: 1 }], { duration: 720 });
  return run.finished.catch(() => {}).then(() => e.remove());
}
/** The whole screen, or one thing, gets a knock. */
export function jolt(e, px = 8, ms = 320) {
  if (calm.matches || !e?.animate) return;
  e.animate([0, 1, -0.8, 0.55, -0.35, 0.15, 0].map((k, i) => ({ transform: `translate(${k * px * (i % 2 ? 1 : 0.6)}px,${k * px * 0.7}px) rotate(${k * px * 0.06}deg)` })), { duration: ms, easing: 'linear' });
}
export function hop(e, k = 1) {
  if (calm.matches || !e?.animate) return;
  e.animate([{ transform: 'none' }, { transform: `scale(${1 + 0.12 * k},${1 - 0.2 * k})`, offset: 0.18 }, { transform: `translateY(${-16 * k}px) scale(${1 - 0.06 * k},${1 + 0.12 * k})`, offset: 0.45 }, { transform: `scale(${1 + 0.1 * k},${1 - 0.14 * k})`, offset: 0.75 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
}
/** A light over the whole screen. */
export function flash(colour = '#fff', strength = 0.7) {
  if (calm.matches) return;
  const e = document.createElement('div'); e.className = 'flash'; e.style.background = colour;
  document.body.append(e);
  e.animate([{ opacity: strength }, { opacity: 0 }], { duration: 340, easing: 'ease-out' }).finished.catch(() => {}).then(() => e.remove());
}
/** Numbers do not jump, they run. Every element with data-n goes from what it showed to what it should show. */
const shown = new WeakMap();
export function run(root, each) {
  for (const e of root.querySelectorAll('[data-n]')) {
    const to = Number(e.dataset.n), was = shown.get(e), from = was?.to ?? Number(e.dataset.from ?? to);
    if (was?.to === to) continue;
    cancelAnimationFrame(was?.id);
    const s = { to, id: 0 }, sign = e.dataset.sign ?? '', put = (n) => { e.textContent = `${sign && n > 0 ? sign : ''}${n.toLocaleString('en-US')}`; };
    shown.set(e, s);
    if (from === to || calm.matches) { put(to); continue; }
    const t0 = performance.now(), ms = Number(e.dataset.ms ?? 500);
    let step = 0;
    const go = (t) => { if (!e.isConnected) return; const u = Math.min(1, (t - t0) / ms), n = Math.round(from + (to - from) * (1 - (1 - u) ** 2)); put(n); if (each && u < 1 && t - t0 > step * 70) each(step++); if (u < 1) s.id = requestAnimationFrame(go); };
    put(from); s.id = requestAnimationFrame(go);
  }
}
export const still = () => calm.matches;
