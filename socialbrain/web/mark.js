// A person's mark: a small print drawn from who they are, used wherever a profile photo would go.
// Every mark is different (whorl, loop or arch; where its core sits; where its ridges break), in
// flat ink on paper with one ridge in the person's own colour. Someone you have not met has no
// mark yet, only a blank one.
export const INKS = ["#d9402b", "#2747c7", "#2c7a54", "#c98a12", "#7b3f98", "#127c86", "#b8336a", "#5b6170"];
export const INK = "#1a1814";
export const PAPER = "#fffdf7";

export function hashOf(s) {
  let h = 2166136261;
  for (const c of String(s || "?")) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}
export const inkOf = (seed) => INKS[hashOf(seed) % INKS.length];

function rng(seed) {
  let a = hashOf(seed) || 1;
  return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return ((a >>> 0) % 100000) / 100000; };
}

const R = 17.2; // ridges stay inside this radius of the 40 x 40 box
// Turn a list of points into path data, lifting the pen wherever the line leaves the circle.
function pathOf(pts) {
  let d = "";
  let down = false;
  for (const [x, y] of pts) {
    if (Math.hypot(x - 20, y - 20) > R) { down = false; continue; }
    d += `${down ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    down = true;
  }
  return d;
}

function ridges(seed) {
  const r = rng(seed);
  const type = hashOf(seed + "t") % 3; // 0 whorl, 1 loop, 2 arch
  const cx = 20 + (r() - 0.5) * 6, cy = 20 + (r() - 0.5) * 5;
  const rot = (r() - 0.5) * 0.9;
  const wob = 2 + Math.floor(r() * 4), ph = r() * 6.28;
  const out = [];
  const N = 8;
  for (let i = 1; i <= N; i++) {
    const pts = [];
    if (type === 0) {
      const rad = 1.4 + i * 2.25, e = 0.78 + r() * 0.12;
      const gap0 = r() * 6.28, gap = 0.35 + r() * 0.7;
      for (let k = 0; k <= 64; k++) {
        const t = gap0 + gap + (k / 64) * (6.28 - gap);
        const w = 1 + 0.05 * Math.sin(wob * t + ph);
        const x = Math.cos(t) * rad * w, y = Math.sin(t) * rad * e * w;
        pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
      }
    } else if (type === 1) {
      const rad = 1.2 + i * 2.2, tilt = (r() - 0.5) * 0.4;
      for (let k = 0; k <= 40; k++) {
        const t = Math.PI + (k / 40) * Math.PI;
        const w = 1 + 0.04 * Math.sin(wob * t + ph);
        pts.push([cx + Math.cos(t) * rad * w, cy + Math.sin(t) * rad * 0.9 * w]);
      }
      pts.unshift([cx - rad + tilt * 24, cy + 22], [cx - rad + tilt * 8, cy + 7]);
      pts.push([cx + rad + tilt * 8, cy + 7], [cx + rad + tilt * 24, cy + 22]);
    } else {
      const y0 = 4 + i * 3.9, amp = Math.max(0.6, 7 - i * 0.75);
      for (let k = 0; k <= 40; k++) {
        const x = -2 + (k / 40) * 44;
        const bump = amp * Math.exp(-(((x - cx) / (7 + i * 0.9)) ** 2));
        pts.push([x, y0 - bump + 0.5 * Math.sin(x / 3 + ph + i)]);
      }
    }
    out.push(pathOf(pts));
  }
  if (type === 1) { // a loop also has ridges sweeping under its core
    for (let j = 0; j < 4; j++) {
      const pts = [];
      const y0 = cy + 5 + j * 3.3;
      for (let k = 0; k <= 30; k++) {
        const x = -2 + (k / 30) * 44;
        pts.push([x, y0 + ((x - cx) / 14) ** 2 * (5 - j) + 0.4 * Math.sin(x / 2.6 + ph)]);
      }
      out.push(pathOf(pts));
    }
  }
  return { paths: out, accent: 2 + (hashOf(seed + "a") % 5) };
}

const cache = new Map();
// reveal: how much of the print you can see (0..1). Inner ridges show first, like getting closer.
export function markSVG(seed, { size = 40, reveal = 1, anon = false, you = false } = {}) {
  const key = `${seed}|${size}|${reveal.toFixed(2)}|${anon}|${you}`;
  if (cache.has(key)) return cache.get(key);
  const sw = (40 / size) * 1.05 + 0.35; // keep lines crisp at any size
  let body;
  if (anon) {
    body = `<circle cx="20" cy="20" r="18.6" fill="${PAPER}" stroke="${INK}" stroke-opacity=".45" stroke-width="${sw}" stroke-dasharray="2 2.4"/>
      <circle cx="20" cy="20" r="2.6" fill="${INK}" fill-opacity=".55"/>`;
  } else {
    const { paths, accent } = ridges(seed);
    const ink = inkOf(seed);
    const shown = Math.max(2, Math.round(paths.length * reveal));
    body = `<circle cx="20" cy="20" r="18.6" fill="${PAPER}" stroke="${you ? ink : INK}" stroke-width="${you ? sw * 2.2 : sw}"/>` +
      paths.map((d, i) => i < shown
        ? `<path d="${d}" stroke="${i === accent ? ink : INK}" stroke-width="${i === accent ? sw * 1.9 : sw}"/>`
        : `<path d="${d}" stroke="${INK}" stroke-opacity=".16" stroke-width="${sw}" stroke-dasharray="1 2"/>`).join("");
  }
  const svg = `<svg viewBox="0 0 40 40" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  cache.set(key, svg);
  return svg;
}
