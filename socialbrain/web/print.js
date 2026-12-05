// SocialBrain life print: a fingerprint drawn from a person's life.
//
// The whole fingertip is always there, in faint ink: ridges, endings, forks and pores, unique to
// the person (seeded by their id). What they have shared, or what you have discovered about them,
// is inked over it: every dark stroke is one thing in their life. Strokes are grouped in layers
// that run from the core outward (what they are looking for at the centre, then what they can do,
// what they have made, what they love, their music, their people, where and when, what they offer
// back, and what has been checked). Every stroke can be pointed at.
//
// The engine knows nothing about the API. It takes items:
//   { id, layer, label, status, weight, detail, source, shared, media: [] }
// and layers (see LAYERS). New layers, new item kinds and attachments such as photos need no
// change here: a layer is a name in a list, and an item carries whatever the card shows.
//
// Rendering is two-step: build() works out, once, every pixel's ridge, layer, item and position
// along that item; draw(state) composes a frame from those buffers in a few milliseconds, so
// pointing, isolating a layer and the forming animation are cheap.

const TAU = Math.PI * 2;

// ---- noise -----------------------------------------------------------------------------------
export function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function h2(ix, iy, s) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy, s), b = h2(ix + 1, iy, s), c = h2(ix, iy + 1, s), d = h2(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// ---- what a print is made of -----------------------------------------------------------------
// From the core outward. `self` and `other` are how the layer is named to its owner and to others.
export const LAYERS = [
  { id: "seeking", self: "What you are looking for", other: "What they are looking for", tint: "#b8553b" },
  { id: "skill", self: "What you can do", other: "What they can do", tint: "#2f5d8a" },
  { id: "made", self: "What you have made", other: "What they have made", tint: "#3f7a4f" },
  { id: "interest", self: "What you love", other: "What they love", tint: "#a8741f" },
  { id: "music", self: "What you listen to", other: "What they listen to", tint: "#76509a" },
  { id: "people", self: "Your people", other: "People you both know", tint: "#b4506f" },
  { id: "when", self: "Where and when", other: "Where and when", tint: "#33787f" },
  { id: "give", self: "What you offer back", other: "What they offer back", tint: "#86683a" },
  { id: "checked", self: "Checked", other: "Checked", tint: "#5c6470" },
];
// Pattern by what someone is looking for: building (whorl), learning (loop), company (arch).
export const KIND = { cofounder: "whorl", collaborator: "whorl", hire: "whorl", job: "whorl", investor: "whorl", cocreator: "whorl",
  mentor: "loop", mentee: "loop", study_partner: "loop", advice: "loop", helper: "loop",
  friend: "arch", activity_partner: "arch", music_friend: "arch" };

// ---- ridge flow --------------------------------------------------------------------------------
// f: how far out from the core (ridge k runs where f / spacing is between k and k+1)
// u: where along the ridge, 0..1
function makeField(kind, seed) {
  const r = rng(seed);
  const tilt = (r() - 0.5) * 0.42, sx = 0.9 + r() * 0.18, sy = 1.1 + r() * 0.22;
  const cx = (r() - 0.5) * 0.14, cy = (kind === "whorl" ? -0.16 : -0.06) + (r() - 0.5) * 0.12;
  const side = r() < 0.5 ? -1 : 1;
  const s1 = (seed % 9973) + 11, s2 = (seed % 7919) + 101, s3 = (seed % 6113) + 57;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const ex = side * 1.2, ey = 1.55;
  const spin = (r() - 0.5) * 0.9; // a whorl's rings drift into a slight spiral
  return (px, py, out) => {
    // three scales of warp: no two prints share a line
    const wx = px + 0.1 * (noise(px * 1.5 + 3.1, py * 1.5, s1) - 0.5) + 0.035 * (noise(px * 4.2, py * 4.2, s2) - 0.5) + 0.012 * (noise(px * 11, py * 11, s3) - 0.5);
    const wy = py + 0.1 * (noise(px * 1.5, py * 1.5 + 7.7, s2) - 0.5) + 0.035 * (noise(px * 4.2 + 9, py * 4.2, s1) - 0.5) + 0.012 * (noise(px * 11 + 4, py * 11, s3) - 0.5);
    const x = wx - cx, y = wy - cy;
    let f, u;
    if (kind === "whorl") {
      const rx = (x * ct - y * st) / sx, ry = (x * st + y * ct) / (sy * 1.1);
      const rr = Math.sqrt(rx * rx + ry * ry), g = -0.32 + 1.22 * y; // below the core the ridges flatten into the base
      const e = 0.1, hh = Math.max(0, Math.min(1, 0.5 + (rr - g) / (2 * e)));
      const ang = Math.atan2(ry, rx);
      f = g + (rr - g) * hh + e * hh * (1 - hh) + spin * 0.012 * (ang / Math.PI) * hh * Math.exp(-rr * 3);
      u = ang / TAU + 0.5;
    } else if (kind === "loop") {
      const L2 = ex * ex + ey * ey;
      const t = (x * ex + y * ey) / L2, tc = Math.max(0, t);
      const qx = x - ex * tc, qy = y - ey * tc;
      f = Math.sqrt(qx * qx + qy * qy) * 1.06;
      u = t <= 0 ? Math.atan2(qy, qx) / TAU + 0.5 : 0.5 + (side * (qx * ey - qy * ex) > 0 ? 1 : -1) * (0.25 + t * 0.9);
      u = ((u % 1) + 1) % 1;
    } else {
      const bow = 0.5 * Math.exp(-(x * x) / 0.24) * (1 - sstep(-1.0, 1.15, y));
      f = (0.97 - y - bow) * 0.55;
      if (f < 0) f = 9;
      u = Math.min(0.999, Math.max(0, x * 0.5 + 0.5));
    }
    out.f = f; out.u = u;
  };
}
// fingertip outline: 1 at the edge
function tip(px, py, seed) {
  const y = py + 0.02, w = y < 0 ? 0.86 : 0.86 - 0.05 * y * y, hgt = y < 0 ? 1.08 : 1.0;
  const d = Math.sqrt((px / w) * (px / w) + (y / hgt) * (y / hgt));
  return d + 0.06 * (noise(px * 2.3 + 5, py * 2.3, seed % 1000) - 0.5);
}

const NB = 240; // positions along each ridge

export class LifePrint {
  // o: { items, layers (ids in use, in order), seed, kind, cssWidth, cssHeight, dpr, ink, accent }
  constructor(canvas, o) {
    this.canvas = canvas;
    this.o = o;
    this.items = o.items || [];
    this.build();
  }

  build() {
    const o = this.o, dpr = o.dpr || 1;
    const W = Math.round(o.cssWidth * dpr), H = Math.round(o.cssHeight * dpr);
    this.canvas.width = W; this.canvas.height = H;
    this.W = W; this.H = H; this.dpr = dpr;
    const R = Math.min(W * 0.44, H / 2.24), CX = W / 2, CY = H / 2 + R * 0.03;
    this.R = R; this.CX = CX; this.CY = CY;
    const seed = o.seed >>> 0;
    const N = Math.max(16, Math.min(46, Math.round((1.04 * R) / (6.4 * dpr)))); // ridges from core to edge
    const sp = 1.04 / N, period = sp * R; // in pixels
    this.N = N; this.period = period;
    const field = makeField(o.kind || "whorl", seed);
    const x0 = Math.max(0, Math.floor(CX - R * 1.0)), x1 = Math.min(W, Math.ceil(CX + R * 1.0));
    const y0 = Math.max(0, Math.floor(CY - R * 1.18)), y1 = Math.min(H, Math.ceil(CY + R * 1.12));
    this.box = [x0, y0, x1, y1];
    const n = W * H;
    const K = new Int16Array(n).fill(-1), U = new Float32Array(n), T = new Float32Array(n), M = new Float32Array(n);
    const vis = new Float32Array((N + 1) * NB);
    const out = { f: 0, u: 0 };

    // pass 1: where every pixel sits in the flow
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const nx = (px - CX) / R, ny = (py - CY) / R;
        const m = tip(nx, ny, seed);
        if (m > 1.0) continue;
        field(nx, ny, out);
        const s = out.f / sp, k = Math.floor(s);
        if (k < 0 || k >= N) continue;
        const i = py * W + px;
        K[i] = k; U[i] = out.u; T[i] = s - k; M[i] = m;
        vis[k * NB + (Math.floor(out.u * NB) % NB)] += 1;
      }
    }
    // length (px) of each piece of each ridge that is on the fingertip
    const len = new Float32Array((N + 1) * NB);
    for (let j = 0; j < len.length; j++) len[j] = vis[j] / period;
    this.len = len;
    const cum = new Float32Array((N + 1) * NB);
    for (let k = 0; k <= N; k++) { let a = 0; for (let b = 0; b < NB; b++) { cum[k * NB + b] = a; a += len[k * NB + b]; } }

    // ---- lay the person's life onto the ridges ----------------------------------------------
    const layerIds = o.layers || LAYERS.map((l) => l.id);
    const byLayer = layerIds.map((id) => this.items.map((it, idx) => (it.layer === id ? idx : -1)).filter((x) => x >= 0));
    const segItem = new Int16Array((N + 1) * NB).fill(-1);
    const segP0 = new Float32Array((N + 1) * NB), segP1 = new Float32Array((N + 1) * NB);
    const ridgeLayer = new Int8Array(N + 1).fill(-1);
    const itemLen = new Float32Array(this.items.length);
    // Each layer gets a band of whole ridges, from the core outward, sized by how much is in it
    // (an empty layer still gets a ridge when it is your own print: room to add something).
    // Within its band, a layer's items are spread evenly: the more someone shares, the denser
    // the ink. Items never fill a band completely; the faint ridges between them are room to grow.
    const ridgeLen = new Float32Array(N + 1);
    for (let k = 0; k <= N; k++) for (let b2 = 0; b2 < NB; b2++) ridgeLen[k] += len[k * NB + b2];
    const want = this.items.map((it) => period * (5 + 6 * Math.min(1, it.weight == null ? 0.8 : it.weight)));
    const used = layerIds.map((_, li) => byLayer[li].length > 0 || !!o.showEmpty);
    const demand = layerIds.map((_, li) => (used[li] ? Math.max(period * 14, byLayer[li].reduce((t, idx) => t + want[idx], 0) * 1.6) : 0));
    const first = 1, last = N - 2; // leave the core and the faded rim
    let avail = 0;
    for (let k = first; k <= last; k++) avail += ridgeLen[k];
    const sumD = demand.reduce((x, y) => x + y, 0) || 1;
    // contiguous bands by cumulative length
    const bands = [];
    let k = first, acc = 0, target = 0;
    for (let li = 0; li < layerIds.length; li++) {
      if (!used[li]) continue;
      target += (avail * demand[li]) / sumD;
      const k0 = Math.min(k, last);
      do { acc += ridgeLen[k]; ridgeLayer[k] = li; k++; } while (k <= last && acc + ridgeLen[k] * 0.5 < target);
      bands.push([li, k0, Math.max(k0, k - 1)]);
    }
    for (; k <= last; k++) ridgeLayer[k] = bands.length ? bands[bands.length - 1][0] : -1;
    // runs of visible ridge, in order, for a band
    const runsOf = (k0, k1) => {
      const runs = [];
      for (let kk = k0; kk <= k1; kk++) {
        const start = Math.floor(0.26 * NB) + ((kk * 41) % 23);
        let cur = null;
        for (let j = 0; j < NB; j++) {
          const bb = (start + j) % NB, L = len[kk * NB + bb];
          if (L >= 0.3) { if (!cur) { cur = { k: kk, bins: [], len: 0 }; runs.push(cur); } cur.bins.push(kk * NB + bb); cur.len += L; } else cur = null;
        }
      }
      return runs.filter((r) => r.len > period * 3);
    };
    for (const [li, k0, k1] of bands) {
      const list = byLayer[li];
      if (!list.length) continue;
      const runs = runsOf(k0, k1);
      const total = runs.reduce((t, r) => t + r.len, 0);
      const need = list.reduce((t, idx) => t + want[idx], 0);
      const fill = Math.min(2.4, (total * 0.55) / need);
      const gap = Math.max(period * 1.4, (total - need * fill) / list.length);
      let ri = 0, pos = gap * 0.5 * h2(li, 9, seed);
      for (const idx of list) {
        const L = want[idx] * fill;
        while (ri < runs.length && runs[ri].len - pos < L * 0.75) { ri++; pos = period * 0.8; }
        if (ri >= runs.length) break;
        const run = runs[ri], end = Math.min(run.len, pos + L);
        let x = 0;
        for (const j of run.bins) {
          const a0 = x, a1 = x + len[j];
          x = a1;
          if (a1 <= pos || a0 >= end) continue;
          segItem[j] = idx; segP0[j] = Math.max(0, (a0 - pos) / (end - pos)); segP1[j] = Math.min(1, (a1 - pos) / (end - pos));
        }
        itemLen[idx] = end - pos;
        pos = end + gap;
      }
    }
    this.ridgeLayer = ridgeLayer; this.layerIds = layerIds; this.itemLen = itemLen;

    // forks: where one ridge splits into two. Unique per print.
    const forks = new Array(N + 1).fill(null).map(() => []);
    const fr = rng(seed ^ 0x5bd1e995);
    const nForks = Math.round(N * 0.9);
    for (let f = 0; f < nForks; f++) {
      const k = 1 + Math.floor(fr() * (N - 2)), u0 = fr();
      const L = len[k * NB + Math.floor(u0 * NB)];
      if (L < 0.5) continue;
      const du = (1.7 * period / L) / NB * (fr() < 0.5 ? 1 : -1);
      forks[k].push([u0, du]);
    }

    // pass 2: ink
    const Abg = new Uint8Array(n), Ait = new Uint8Array(n), ID = new Int16Array(n).fill(-2), P = new Uint8Array(n), LY = new Int8Array(n).fill(-1);
    const aa = 0.9 / period;
    const sN = (seed % 6007) + 7;
    const statusOf = this.items.map((it) => it.status);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = py * W + px, k = K[i];
        if (k < 0) continue;
        const t = T[i], u = U[i], m = M[i];
        const bf = u * NB, b = Math.floor(bf) % NB, frac = bf - Math.floor(bf), j = k * NB + b;
        const nx = (px - CX) / R, ny = (py - CY) / R;
        const wob = 1 + 0.24 * (noise(nx * 9, ny * 9, sN + k) - 0.5);
        const hw = 0.235 * wob;
        // the faint fingertip: full ridges with natural endings
        const segLen = 9 + 10 * h2(k, 3, sN);           // ridge-lengths between endings
        const along = (cum[j] + frac * len[j]) / period; // position along the ridge, in ridge widths
        const cell = Math.floor(along / segLen), cf = along / segLen - cell;
        let bgw = hw;
        if (h2(cell, k * 7 + 1, sN) < 0.32) bgw *= Math.sqrt(Math.max(0, Math.min(1, (Math.abs(cf - 0.5) * segLen - 0.45) / 0.9)));
        let abg = 1 - sstep(bgw - aa, bgw + aa, Math.abs(t - 0.5));
        // forks: a short ridge crossing to the next one
        const kb = t >= 0.5 ? k : k - 1;
        if (kb >= 1) {
          for (const [u0, du] of forks[kb]) {
            const uu = (u - u0) / du;
            if (uu < 0 || uu > 1) continue;
            const q = (k + t) - (kb + 0.5);
            const d = Math.abs(q - uu);
            if (d < 0.3) abg = Math.max(abg, 1 - sstep(0.21 - aa * 1.3, 0.21 + aa * 1.3, d));
          }
        }
        // pores along the ridge
        const pp = along / 1.05, pc = Math.floor(pp), pf = pp - pc;
        if (h2(pc, k * 13 + 5, sN) < 0.5) {
          const dx = (pf - 0.5) * 1.05 * period, dy = (t - 0.5 - (h2(pc, k, sN) - 0.5) * 0.12) * period;
          const pr = 0.12 * period;
          if (dx * dx + dy * dy < pr * pr * 1.6) abg *= 0.15 + 0.85 * sstep(pr * 0.6, pr * 1.25, Math.sqrt(dx * dx + dy * dy));
        }
        // pressure, grain and the soft edge of the fingertip
        const edge = 1 - sstep(0.86, 1.0, m);
        let press = 1 - 0.45 * sstep(0.5, 0.9, noise(nx * 3.1, ny * 3.1, sN + 91));
        press *= 1 - 0.35 * sstep(0.62, 0.82, noise(px * 0.5 / this.dpr, py * 0.5 / this.dpr, sN + 17));
        abg *= edge * press;
        Abg[i] = Math.round(abg * 255);
        LY[i] = ridgeLayer[k];
        // a life item inked over the ridge
        const it = segItem[j];
        if (it >= 0) {
          const p = segP0[j] + (segP1[j] - segP0[j]) * frac;
          const capLen = Math.min(0.45, (0.7 * period) / Math.max(1, itemLen[it]));
          const taper = Math.max(0, Math.min(1, p / capLen, (1 - p) / capLen));
          const iw = hw * 1.08 * Math.sqrt(taper);
          let ait = 1 - sstep(iw - aa, iw + aa, Math.abs(t - 0.5));
          const st = statusOf[it];
          const pos = (p * itemLen[it]) / period;
          if (st === "inferred" || st === "missing") { // a guess: broken line
            const c = pos / 1.6, cf2 = c - Math.floor(c);
            ait *= 1 - sstep(0.55, 0.68, cf2) + sstep(0.92, 1.0, cf2);
          } else if (st === "private") { // only you: dotted
            const c = pos / 0.9, cf2 = c - Math.floor(c), dd = Math.abs(cf2 - 0.5) * 0.9 * period, ddy = (t - 0.5) * period;
            ait = 1 - sstep(0.2 * period, 0.27 * period, Math.sqrt(dd * dd + ddy * ddy));
          }
          if (ait > 0.01) {
            Ait[i] = Math.round(ait * edge * (0.75 + 0.25 * press) * 255);
            ID[i] = it; P[i] = Math.round(p * 255);
          }
        } else if (k === 0) {
          ID[i] = -3; // the core
        }
      }
    }
    Object.assign(this, { K, Abg, Ait, ID, P, LY });
    this.img = this.canvas.getContext("2d").createImageData(W, H);
  }

  // state: { highlight: item index | null, layer: layer index | null, reveal: Float32Array | null,
  //          tint: bool (colour each layer), fresh: Set of item indexes (draw in accent) }
  draw(state = {}) {
    const ctx = this.canvas.getContext("2d");
    const d = this.img.data;
    d.fill(0);
    const ink = hex(this.o.ink || "#1d2129"), acc = hex(this.o.accent || "#c0563b");
    const tints = this.layerIds.map((id) => hex((LAYERS.find((l) => l.id === id) || {}).tint || "#5c6470"));
    const colors = this.items.map((it, idx) => {
      if (it.status === "need" || it.shared || (state.fresh && state.fresh.has(idx))) return acc;
      if (state.tint) { const li = this.layerIds.indexOf(it.layer); return li >= 0 ? tints[li] : ink; }
      return ink;
    });
    const hl = state.highlight == null ? -1 : state.highlight, lay = state.layer == null ? -1 : state.layer;
    const reveal = state.reveal;
    const bgBase = this.o.bgAlpha == null ? 0.2 : this.o.bgAlpha;
    const [x0, y0, x1, y1] = this.box, W = this.W;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = py * W + px;
        const abg0 = this.Abg[i], ait0 = this.Ait[i];
        if (!abg0 && !ait0) continue;
        const ly = this.LY[i];
        let bgA = (abg0 / 255) * bgBase;
        if (lay >= 0) bgA *= ly === lay ? 1.5 : 0.45;
        let r = ink[0], g = ink[1], b = ink[2], a = bgA;
        if (state.tint && ly >= 0 && lay < 0) { const c = tints[ly]; r = c[0]; g = c[1]; b = c[2]; a = bgA * 1.15; }
        const it = this.ID[i];
        if (it >= 0 && ait0) {
          let ia = ait0 / 255;
          if (reveal && this.P[i] / 255 > reveal[it]) ia = 0;
          if (hl >= 0 && it !== hl) ia *= 0.5;
          if (lay >= 0 && this.items[it] && this.layerIds.indexOf(this.items[it].layer) !== lay) ia *= 0.18;
          if (ia > 0) {
            const c = it === hl ? acc : colors[it];
            const na = ia + a * (1 - ia);
            r = (c[0] * ia + r * a * (1 - ia)) / na; g = (c[1] * ia + g * a * (1 - ia)) / na; b = (c[2] * ia + b * a * (1 - ia)) / na; a = na;
          }
        }
        const o4 = i * 4;
        d[o4] = r; d[o4 + 1] = g; d[o4 + 2] = b; d[o4 + 3] = Math.min(255, a * 255);
      }
    }
    ctx.putImageData(this.img, 0, 0);
  }

  // what is under a point (CSS pixels): { item } | { layer } | { core } | null
  hit(cssX, cssY) {
    const px = Math.round(cssX * this.dpr), py = Math.round(cssY * this.dpr), r = Math.round(4 * this.dpr), W = this.W;
    let best = -1, bd = 1e9;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = px + dx, y = py + dy;
        if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
        const i = y * W + x, id = this.ID[i];
        if (id >= 0 && this.Ait[i] > 60) { const dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = id; } }
      }
    }
    if (best >= 0) return { item: best };
    if (px < 0 || py < 0 || px >= W || py >= this.H) return null;
    const i = py * W + px;
    if (this.ID[i] === -3) return { core: true };
    if (this.K[i] < 0) return null;
    const ly = this.LY[i];
    return ly >= 0 ? { layer: ly } : { outer: true };
  }
}
