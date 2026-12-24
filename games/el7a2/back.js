/**
 * The back of a vehicle, painted on a canvas: the thing you see when somebody drives off with your points,
 * and the picture that goes to the group afterwards. Everything is measured on a stage 1000 wide.
 */
const INK = '#16181c', CREAM = '#fff4d6', RED = '#d0231a', PLATE = '#f7f7f4';
const ARAB = /[\u0600-\u06ff]/;
export const fonts = () => Promise.all(['64px Lalezar', '800 64px Plate', '800 64px Cairo'].map((f) => document.fonts.load(f, 'Aaابت'))).catch(() => {});
function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
const fill = (g, c, line = 14) => { g.fillStyle = c; g.fill(); if (line) { g.lineWidth = line; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); } };
const path = (g, d, c, line) => { const p = new Path2D(d); if (c) { g.fillStyle = c; g.fill(p); } if (line) { g.lineWidth = line; g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round'; g.stroke(p); } };
const shade = (hex, k) => `#${[1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('')}`;

/** Words in as few lines as fit, as big as they go. */
function fit(g, text, font, w, h, most, tall = 1.06) {
  const words = text.split(/\s+/);
  for (let size = most; size > 26; size -= 4) {
    g.font = font(size);
    const lines = []; let cur = '';
    for (const x of words) { const next = cur ? `${cur} ${x}` : x; if (cur && g.measureText(next).width > w) { lines.push(cur); cur = x; } else cur = next; }
    lines.push(cur);
    if (lines.every((l) => g.measureText(l).width <= w) && lines.length * size * tall <= h) return { size, lines };
  }
  g.font = font(28);
  return { size: 28, lines: [text] };
}
/** The painted sign: between the window and the plate, clear of both and of the lights. Nothing painted leaves it. */
const SIGN = { x: 112, y: 414, w: 776, h: 418, pad: 60 };
/** The same number of lines, but even ones: no word left alone on the last. */
function even(g, text, font, w, h, most, tall) {
  const r = fit(g, text, font, w, h, most, tall); if (r.lines.length < 2) return r;
  for (let n = w * 0.45; n < w; n += w * 0.03) { const x = fit(g, text, () => font(r.size), n, h, r.size, tall); if (x.size === r.size && x.lines.length === r.lines.length) return x; }
  return r;
}
/** t goes from 0 to 1: the letters appear from the first to the last. Returns where the brush is. */
function painted(g, main, sub, t = 1) {
  const w = SIGN.w - SIGN.pad * 2, big = (z) => `${z}px Lalezar, Cairo`, low = (z) => `800 ${z}px Plate`;
  const M = even(g, main, big, w, sub ? 230 : 320, sub ? 142 : 116, 1.14), B = sub ? even(g, sub, low, w, 108, 54, 1.1) : null;
  const hm = M.lines.length * M.size * 1.14, hs = B ? B.lines.length * B.size * 1.1 + 12 : 0, top = SIGN.y + (SIGN.h - hm - hs) / 2;
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.font = big(M.size);
  const wide = M.lines.map((l) => g.measureText(l).width); let left = wide.reduce((x, y) => x + y, 0) * t, tip = null;
  M.lines.forEach((l, i) => {
    const now = Math.max(0, Math.min(wide[i], left)), y = top + (i + 0.5) * M.size * 1.14, rtl = ARAB.test(l), x0 = 500 - wide[i] / 2 - 12; left -= wide[i];
    if (now <= 0) return;
    g.save(); g.direction = rtl ? 'rtl' : 'ltr'; g.beginPath(); g.rect(rtl ? 1000 - x0 - now - 24 : x0, y - M.size, now + 24, M.size * 2); g.clip(); g.fillText(l, 500, y); g.restore();
    if (now < wide[i]) tip = { x: rtl ? 1000 - x0 - now - 12 : x0 + now + 12, y };
  });
  if (B) { g.globalAlpha = Math.max(0, Math.min(1, (t - 0.85) / 0.15)); g.direction = 'ltr'; g.font = low(B.size); g.fillStyle = RED; B.lines.forEach((l, i) => g.fillText(l, 500, top + hm + 12 + (i + 0.5) * B.size * 1.1)); }
  g.restore();
  return tip;
}
function eyes(g, x, y, k = 1, look = 0) { for (const d of [-1, 1]) { g.beginPath(); g.ellipse(x + d * 27 * k, y, 26 * k, 31 * k, 0, 0, 7); fill(g, '#fff', 8 * k); g.beginPath(); g.arc(x + d * 27 * k + look * 9 * k, y + 5 * k, 12 * k, 0, 7); g.fillStyle = INK; g.fill(); } }
/** What makes each one itself from behind. Drawn over the roof line, which is at y 150. */
const TOP = [
  (g) => { path(g, 'M330 120h340M390 120V96M610 120V96', null, 14); round(g, 380, 10, 240, 88, 14); fill(g, '#a8622f'); path(g, 'M440 10v88M560 10v88', null, 10); },
  (g) => { path(g, 'M250 118h500M300 118V88h400v30M400 88v30M500 88v30M600 88v30', null, 13); },
  (g) => { round(g, 190, 62, 620, 62, 30); fill(g, '#fff'); round(g, 230, 4, 560, 62, 30); fill(g, '#ff5f4f'); path(g, 'M360 4v120M640 4v120', null, 9); },
  (g) => { round(g, 430, 20, 140, 118, 60); fill(g, INK); g.beginPath(); g.arc(500, 78, 30, 0, 7); g.fillStyle = '#c98a56'; g.fill(); },
  (g) => { path(g, 'M110 150Q130 26 330 26h340q200 0 220 124z', INK, 14); g.strokeStyle = '#ff5f4f'; g.lineWidth = 22; g.lineCap = 'round'; g.setLineDash([0.1, 38]); g.beginPath(); g.moveTo(130, 150); g.lineTo(880, 150); g.stroke(); g.setLineDash([]); },
  (g) => { for (const [x, y, c] of [[380, 96, '#ff5f4f'], [440, 60, '#fff'], [500, 44, '#ff5f4f'], [560, 60, '#fff'], [620, 96, '#ff5f4f'], [470, 100, '#ffd02b'], [535, 102, '#ffd02b']]) { g.beginPath(); g.arc(x, y, 40, 0, 7); fill(g, c, 9); } },
  (g) => { round(g, 90, 84, 820, 40, 12); fill(g, '#a8622f', 11); for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(146 + i * 89, 64, 46, 26, 0, 0, 7); fill(g, '#e9b872', 9); } },
  (g) => { g.lineWidth = 8; g.strokeStyle = INK; g.beginPath(); g.moveTo(60, 60); g.quadraticCurveTo(500, 170, 940, 60); g.stroke(); for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9, x = 60 + 880 * u, y = 60 + 110 * 2 * u * (1 - u); g.beginPath(); g.arc(x, y + 14, 21, 0, 7); fill(g, ['#ffd02b', '#ff5f4f', '#7fd058'][i % 3], 8); } },
  (g) => { path(g, 'M250 60V4M390 60V4M250 30h140', null, 13); round(g, 215, 46, 210, 26, 8); fill(g, '#a8622f', 11); round(g, 140, 72, 370, 72, 16); fill(g, '#fff6dc'); path(g, 'M395 72v72M420 96v26', null, 9); path(g, 'M690 40l-50-38M690 40l54-38', null, 11); round(g, 570, 36, 250, 108, 16); fill(g, '#a8622f'); round(g, 594, 54, 158, 72, 12); fill(g, '#2b323a', 9); for (const y of [74, 106]) { g.beginPath(); g.arc(786, y, 11, 0, 7); fill(g, '#fff6dc', 7); } },
  (g) => { path(g, 'M250 122V60M750 122V60', null, 26); round(g, 90, 16, 820, 52, 14); fill(g, '#c3c9d1'); },
];
/** who: names on the plate. big and small: the two halves of the plate. eyes: how many people look out of the window. */
export function paint(g, { c, colour, line, ar = '', big = '', small = '', people = 2, t = 1, old = '', wiped = 0 }) {
  g.save(); g.lineCap = 'round';
  for (const x of [150, 710]) { round(g, x, 1010, 140, 130, 26); fill(g, INK, 0); }
  TOP[c]?.(g);
  round(g, 50, 132, 900, 926, [70, 70, 36, 36]); fill(g, colour, 18);
  round(g, 68, 860, 864, 180, [0, 0, 22, 22]); g.fillStyle = shade(colour, 0.86); g.fill();
  round(g, 150, 188, 700, 196, 40); fill(g, '#2a3038', 14);
  path(g, 'M220 214h120l-90 142h-60z', 'rgba(255,255,255,.13)');
  const n = Math.max(1, Math.min(4, people)); for (let i = 0; i < n; i++) eyes(g, 500 + (i - (n - 1) / 2) * 190, 300, 1, i % 2 ? -0.7 : 0.7);
  round(g, SIGN.x, SIGN.y, SIGN.w, SIGN.h, 34); fill(g, CREAM, 12);
  round(g, SIGN.x + 17, SIGN.y + 17, SIGN.w - 34, SIGN.h - 34, 20); g.lineWidth = 6; g.strokeStyle = RED; g.stroke();
  let tip = null;
  if (old && t <= 0) {
    painted(g, old, '');
    if (wiped > 0) { const x = 190 + 620 * wiped, y = 650 - 54 * wiped; g.lineWidth = 26; g.strokeStyle = RED; g.beginPath(); g.moveTo(190, 650); g.lineTo(x, y); g.stroke(); tip = { x, y }; }
  } else tip = ar ? painted(g, ar, line, t) : painted(g, line, '', t);
  for (const x of [92, 828]) { round(g, x, 872, 80, 60, 12); fill(g, '#ff4a3a', 11); round(g, x, 942, 80, 46, 12); fill(g, '#ffb52b', 11); }
  // The plate
  round(g, 212, 852, 576, 176, 22); fill(g, PLATE, 14);
  g.save(); round(g, 219, 859, 562, 162, 16); g.clip(); g.fillStyle = '#ffd02b'; g.fillRect(212, 852, 576, 52); g.fillStyle = INK; g.fillRect(212, 900, 576, 9); g.restore();
  g.fillStyle = INK; g.textBaseline = 'middle'; g.font = '800 34px Plate'; g.textAlign = 'left'; g.direction = 'ltr'; g.fillText('EGYPT', 240, 880); g.font = '800 34px Cairo'; g.textAlign = 'right'; g.fillText('مصر', 760, 876);
  const name = fit(g, big, (z) => `800 ${z}px Plate, Cairo`, small ? 350 : 530, 104, 84), nx = small ? 408 : 500; g.font = `800 ${name.size}px Plate, Cairo`; g.textAlign = 'center'; name.lines.forEach((l, i) => g.fillText(l, nx, 968 + (i - (name.lines.length - 1) / 2) * name.size * 1.06));
  if (small) { g.fillRect(600, 906, 9, 118); const s = fit(g, small, (z) => `800 ${z}px Plate`, 158, 100, 74); g.font = `800 ${s.size}px Plate`; g.fillText(s.lines[0], 694, 968); }
  if (tip) { g.save(); g.translate(tip.x, tip.y); g.rotate(0.5); round(g, -13, -190, 26, 150, 10); fill(g, '#a8622f', 9); round(g, -21, -56, 42, 34, 6); fill(g, '#c3c9d1', 8); path(g, 'M-20-22h40q0 34-20 46-20-12-20-46z', CREAM, 8); g.restore(); }
  g.restore();
}
/** On the page: a canvas that fills its box and is sharp on every phone. */
export function show(canvas, x) {
  const w = canvas.clientWidth || 320, k = Math.min(3, window.devicePixelRatio || 1); const W = Math.round(w * k), H = Math.round(w * 1.15 * k);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.scale(W / 1000, W / 1000); paint(g, x);
}
/** The picture for the group: the vehicle on the road, where it got to, and when. */
export async function picture(x, { place, date }) {
  await fonts();
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const g = c.getContext('2d');
  g.fillStyle = '#49b3f0'; g.fillRect(0, 0, 1080, 1350); g.fillStyle = '#3b3f46'; g.fillRect(0, 1010, 1080, 340); g.fillStyle = INK; g.fillRect(0, 1000, 1080, 14);
  g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) g.fillRect(40 + i * 180, 1296, 104, 12);
  round(g, 40, 34, 1000, 104, 18); g.fillStyle = '#1767b1'; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); round(g, 50, 44, 980, 84, 12); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = '800 48px Plate, Cairo'; const f = fit(g, place, (z) => `800 ${z}px Plate, Cairo`, 700, 70, 48); g.font = `800 ${f.size}px Plate, Cairo`; g.fillText(f.lines[0], 76, 87); g.textAlign = 'right'; g.font = '600 38px Plate'; g.fillText(date, 1004, 87);
  g.save(); g.translate(56, 158); g.scale(0.968, 0.968); paint(g, x); g.restore();
  g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = '800 40px Plate'; g.fillText('el7a2.vercel.app', 1040, 1252);
  return new Promise((r) => { c.toBlob(r, 'image/png'); });
}
