/**
 * Cut-paper characters, drawn in code. A face is one integer, so it fits in a
 * message and every phone draws the same person. Expressions change with the
 * moment: shifty while acting, shocked on a reveal, crying when caught.
 */
export const EXPRESSIONS = ['calm', 'shifty', 'shock', 'grin', 'sad', 'smug'];

const INK = '#1b1411';
const HEADS = ['#ffffff', '#ffe3a3', '#ffb59a', '#c9b8ff', '#a5dcff', '#b5ecc9', '#f7a8d0', '#e8a765', '#a9683f', '#7a4527'];
const HAIR = ['#1b1411', '#1b1411', '#1b1411', '#7b2d12', '#f03e23', '#ffffff', '#ff7a1a', '#3a2bbd'];
const TOPS = ['#1b1411', '#ffffff', '#f03e23', '#3a2bbd', '#ff7a1a', '#ffd23f', '#0b8f8a'];

export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (r, a) => a[Math.floor(r() * a.length)];
/** Scissors: nudge every corner a little so nothing looks machine-made. */
const cut = (r, pts, j = 1.6) =>
  pts.map(([x, y]) => `${(x + (r() - 0.5) * 2 * j).toFixed(1)},${(y + (r() - 0.5) * 2 * j).toFixed(1)}`).join(' ');
const poly = (pts, fill, extra = '') => `<polygon points="${pts}" fill="${fill}"${extra}/>`;

const HEAD_SHAPES = [
  [[28, 26], [50, 18], [72, 25], [78, 48], [72, 72], [52, 84], [32, 74], [23, 50]],
  [[25, 22], [76, 20], [78, 60], [66, 82], [36, 83], [24, 62]],
  [[34, 20], [64, 18], [76, 36], [74, 62], [58, 86], [44, 87], [27, 64], [25, 38]],
  [[30, 24], [70, 22], [83, 52], [76, 76], [50, 82], [24, 77], [18, 53]],
  [[36, 14], [62, 15], [72, 34], [70, 68], [56, 88], [42, 88], [31, 68], [29, 34]],
];

function hair(style, r, c) {
  const p = (pts, j) => poly(cut(r, pts, j), c);
  switch (style) {
    case 0: return ['', ''];
    case 1: return ['', p([[24, 34], [22, 10], [40, 14], [58, 6], [78, 12], [77, 34], [62, 27], [40, 28]])];
    case 2: return [p([[16, 40], [22, 14], [50, 6], [80, 14], [86, 42], [84, 76], [70, 78], [30, 78], [15, 74]]), p([[24, 40], [28, 18], [52, 11], [76, 20], [78, 38], [60, 28], [44, 34]])];
    case 3: return [p([[14, 44], [22, 12], [50, 4], [80, 12], [88, 46], [92, 98], [70, 98], [30, 98], [8, 98]]), p([[25, 42], [28, 16], [54, 10], [76, 20], [78, 42], [68, 26], [50, 22]])];
    case 4: return [[[22, 26, 15], [36, 13, 14], [54, 10, 15], [71, 17, 14], [81, 33, 13], [17, 43, 12], [84, 50, 10]].map(([x, y, s]) => { const n = 7; return p(Array.from({ length: n }, (_, i) => [x + s * Math.cos((i / n) * 6.283), y + s * Math.sin((i / n) * 6.283)]), 1.2); }).join(''), p([[26, 33], [36, 18], [64, 17], [76, 33], [58, 27], [42, 27]])];
    case 5: return ['', p([[42, 28], [38, 2], [47, 9], [51, -2], [56, 8], [64, 1], [60, 28]])];
    case 6: return ['', p([[23, 44], [22, 18], [46, 8], [74, 13], [80, 36], [72, 30], [40, 22], [30, 30]])];
    case 7: return [p([[38, 12], [42, -2], [58, -3], [64, 11], [52, 19]]), p([[23, 42], [27, 18], [50, 11], [74, 18], [79, 42], [66, 26], [38, 26]])];
    case 8: return ['', p([[22, 38], [14, 22], [27, 22], [24, 6], [39, 14], [46, 0], [55, 13], [68, 3], [70, 18], [85, 14], [79, 38], [62, 26], [40, 28]])];
    case 9: return ['', p([[20, 34], [26, 10], [50, 1], [75, 10], [81, 34]]) + poly(cut(r, [[17, 30], [84, 29], [84, 40], [17, 41]], 1), '#ffffff')];
    case 10: return ['', p([[23, 32], [27, 10], [52, 5], [76, 12], [78, 30], [99, 33], [97, 39], [23, 38]])];
    case 11: return [p([[12, 50], [20, 14], [50, 2], [81, 14], [89, 50], [90, 98], [10, 98]]), p([[18, 52], [22, 16], [50, 7], [79, 16], [83, 52], [74, 32], [50, 22], [27, 33]]) + p([[24, 66], [50, 87], [77, 66], [84, 98], [16, 98]])];
    case 12: return [p([[8, 44], [12, 16], [32, 0], [52, -4], [74, 0], [92, 18], [95, 46], [82, 62], [20, 62]], 3), p([[26, 34], [40, 20], [62, 19], [76, 33], [60, 27], [42, 28]])];
    default: return ['', ''];
  }
}

const EYE = { calm: [0, 0, 1], shifty: [3.4, 0.4, 0.72], shock: [0, 0, 1.45], grin: [0, -0.6, 0.8], sad: [0, 1.6, 0.9], smug: [-2.6, 0, 0.55] };

function eyes(r, style, expr, dark) {
  const [dx, dy, open] = EYE[expr];
  const white = '#ffffff';
  const y = 47;
  const one = (x, w, h) => {
    const hh = h * open;
    const shape = style === 1
      ? [[x - w, y], [x - w * 0.3, y - hh], [x + w * 0.6, y - hh * 0.8], [x + w, y + 0.5], [x + w * 0.2, y + hh * 0.8], [x - w * 0.6, y + hh * 0.6]]
      : [[x - w, y - hh * 0.4], [x, y - hh], [x + w, y - hh * 0.5], [x + w, y + hh * 0.5], [x, y + hh], [x - w, y + hh * 0.4]];
    const pr = expr === 'shock' ? 2.1 : 3.3;
    return poly(cut(r, shape, 0.5), white, dark ? '' : ` stroke="${INK}" stroke-width="1.6"`) +
      `<circle class="pupil" cx="${(x + dx).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="${pr}" fill="${INK}"/>`;
  };
  const big = style === 2 ? 1.35 : 1;
  const brow = (x, s) => {
    const lift = { calm: 0, shifty: s < 0 ? -3 : 2, shock: -8, grin: -2, sad: s < 0 ? 0 : 0, smug: s < 0 ? -5 : 2 }[expr];
    const tilt = { calm: 0, shifty: 2, shock: 0, grin: 0, sad: 5, smug: 2 }[expr] * s;
    const f = dark ? white : INK;
    return poly(cut(r, [[x - 8, 35 + lift - tilt], [x + 8, 35 + lift + tilt], [x + 8, 38.4 + lift + tilt], [x - 8, 38.4 + lift - tilt]], 0.6), f);
  };
  return one(38, 7.5 * big, 6.2 * big) + one(62, 7.5, 6.2) + brow(38, -1) + brow(62, 1);
}

function mouth(r, expr, dark) {
  const f = dark ? '#ffffff' : INK;
  const red = '#f03e23';
  switch (expr) {
    case 'shock': return poly(cut(r, [[45, 67], [55, 66], [58, 72], [55, 79], [46, 79], [42, 73]], 0.6), INK) + poly('47,76 54,76 53,79 48,79', red);
    case 'grin': return poly(cut(r, [[36, 65], [65, 64], [60, 74], [50, 78], [41, 74]], 0.6), INK) + poly('39,66.4 62,65.6 60,69.4 41,70', '#ffffff');
    case 'sad': return poly(cut(r, [[40, 76], [45, 70], [56, 70], [61, 76], [55, 73.4], [46, 73.4]], 0.4), f);
    case 'shifty': return poly(cut(r, [[42, 70], [60, 67], [61, 70.4], [43, 73.4]], 0.5), f);
    case 'smug': return poly(cut(r, [[40, 69], [55, 72], [64, 65], [57, 75.5], [44, 73.5]], 0.4), f);
    default: return poly(cut(r, [[41, 69], [60, 69], [58, 72.6], [43, 72.6]], 0.6), f);
  }
}

/** Inline SVG string for a face. `expr` is one of EXPRESSIONS. */
export function faceSVG(seed, expr = 'calm', cls = '') {
  const r = rng(seed * 7919 + 13);
  const head = pick(r, HEADS);
  const dark = head === '#7a4527';
  let hc = pick(r, HAIR);
  if (hc === head) hc = INK;
  const style = Math.floor(r() * 13);
  const top = pick(r, TOPS);
  const [back, front] = hair(style, rng(seed + 5), style === 11 || style === 9 || style === 10 ? pick(r, ['#f03e23', '#3a2bbd', '#1b1411', '#0b8f8a', '#ff7a1a']) : hc);
  const eyeStyle = Math.floor(r() * 3);
  const acc = Math.floor(r() * 9);
  const shape = pick(r, HEAD_SHAPES);
  const s = rng(seed + 99);
  const f = dark ? '#ffffff' : INK;
  const nose = pick(r, [
    [[49, 48], [57, 62], [47, 63]], [[51, 49], [54, 63], [45, 61]], [[48, 52], [54, 52], [55, 62], [46, 62]],
  ]);
  const shade = { '#ffffff': '#e4ded6', '#7a4527': '#5a2f18', '#a9683f': '#84492a' }[head] || 'rgba(27,20,17,.2)';
  let extra = '';
  if (acc === 0) extra = `<g fill="none" stroke="${f}" stroke-width="2.6"><rect x="27" y="39" width="21" height="16" rx="3"/><rect x="53" y="39" width="21" height="16" rx="3"/><path d="M48 45h5"/></g>`;
  if (acc === 1) extra = `<g fill="none" stroke="${f}" stroke-width="2.6"><circle cx="38" cy="47" r="10"/><circle cx="62" cy="47" r="10"/><path d="M48 46h4"/></g>`;
  if (acc === 2 && style !== 11) extra = poly(cut(s, [[37, 66], [50, 62], [63, 66], [68, 70], [56, 68.4], [50, 66], [44, 68.4], [32, 70]], 0.5), hc === '#ffffff' ? INK : hc);
  if (acc === 3 && style !== 11 && style !== 3) extra = `<circle cx="22" cy="62" r="3.4" fill="#ffd23f"/><circle cx="79" cy="62" r="3.4" fill="#ffd23f"/>`;
  const tear = expr === 'sad' ? `<path d="M36 56l4 9a4.4 4.4 0 1 1-8 0z" fill="#4fb4ff"/>` : '';
  return `<svg class="face ${cls}" viewBox="0 -6 100 106" aria-hidden="true">` + back +
    poly(cut(s, [[42, 74], [59, 74], [61, 94], [40, 94]], 0.8), shade) +
    poly(cut(s, [[8, 101], [14, 91], [38, 86], [50, 92], [63, 86], [87, 91], [93, 101]], 1), top) +
    poly(cut(s, [[21, 46], [15, 47], [16, 58], [23, 60]], 0.6), head) + poly(cut(s, [[79, 46], [85, 47], [84, 58], [77, 60]], 0.6), head) +
    poly(cut(s, shape), head) + eyes(s, eyeStyle, expr, dark) + poly(cut(s, nose, 0.6), shade) + mouth(s, expr, dark) + extra + front + tear + '</svg>';
}
