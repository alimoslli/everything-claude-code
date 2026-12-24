/**
 * Every sound is synthesised, so there is nothing to download and it works with
 * no signal. One phone (the host's) keeps the tabla going; all phones play the
 * short hits. The sounds come from a Cairo street and an Egyptian wedding, and
 * everything with a pitch is in one maqam, so any two of them agree.
 */
let ctx = null;
let out = null;
let noiseBuf = null;
let muted = false;
let beat = null;

const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
muted = store('el7a2:mute') === '1';

/** Must be called from a tap: browsers keep audio locked until then. */
export function unlock() {
  // Sound off means off: leave the phone's own music alone.
  if (muted) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // Without this an iPhone on silent plays nothing at all.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not supported */ }
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    out.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  store('el7a2:mute', m ? '1' : '0');
  if (out) out.gain.value = m ? 0 : 0.9;
  if (m) ctx?.suspend().catch(() => {}); else unlock();
}
const ready = () => ctx && ctx.state === 'running' && !muted;

function tone(at, freq, dur, { type = 'triangle', vol = 0.2, to = freq, dest = out } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + dur + 0.03);
}
function noise(at, dur, { freq = 2000, to = freq, q = 0.8, vol = 0.3, type = 'bandpass', dest = out } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, at);
  if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, at + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(at, Math.random() * 0.5);
  s.stop(at + dur + 0.02);
}

/* ---------------------------------------------------------------------------
 * The workshop. Strings, metal, claps and engines are computed once, kept, and
 * played as plain buffers: one hit costs an old phone two or three nodes.
 * ------------------------------------------------------------------------- */
const TAU = Math.PI * 2;
const kept = {};
const keep = (name, make) => kept[name] || (kept[name] = make());
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
const int = (x, lo, hi) => Math.floor(clamp(x, lo, hi));
const vary = (by) => 1 + (Math.random() * 2 - 1) * by;

// Our own dice, thrown anew for each instrument, so it is the same on every phone and in any order.
let seed = 7;
const dice = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };

/** Hijaz on D: D Eb F# G A Bb C. Step 0 is the D above middle C; everything tuned uses it. */
const HIJAZ = [0, 1, 4, 5, 7, 8, 10];
const step = (n) => 62 + 12 * Math.floor(n / 7) + HIJAZ[((n % 7) + 7) % 7];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Fill a buffer once, level it so that `vol` means peak (or about as loud as its neighbours, for `even` ones), and end it on silence. */
function bake(name, secs, fill, { channels = 1, even = 0 } = {}) {
  return keep(name, () => {
    const sr = ctx.sampleRate;
    const b = ctx.createBuffer(channels, Math.ceil(secs * sr), sr);
    seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1;
    for (let c = 0; c < channels; c++) {
      const d = b.getChannelData(c);
      fill(d, sr, c);
      let top = 0;
      for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i]));
      if (even) { // one string must not shout while the next one whispers: go by what an ear gets of its first eighth of a second
        const n = Math.floor(sr / 8);
        const a = Math.exp((-TAU * 500) / sr);
        let sum = 0;
        for (let i = 1, y = 0; i < n; i++) { y = a * (y + d[i] - d[i - 1]); sum += y * y; }
        top = Math.max(top * 0.8, even * Math.sqrt(sum / n));
      }
      const fade = name === 'engine' ? 0 : sr * 0.01; // the engine loops
      for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (fade || 1)) / top;
    }
    return b;
  });
}

/**
 * Struck metal or wood: modes of [hz, seconds to die, level], and a click where
 * it was struck. Dull things get some levels below zero: those modes set off the
 * other way, so the hit is not one tall spike that eats all the loudness.
 */
function strike(d, sr, modes, click = 0) {
  for (const [f, die, a] of modes) {
    if (f > sr * 0.45) continue;
    const w = (TAU * f) / sr;
    const r = 10 ** (-3 / (die * sr));
    const k = 2 * r * Math.cos(w);
    let y1 = (a * Math.sin(-w)) / r;
    let y2 = (a * Math.sin(-2 * w)) / (r * r);
    for (let i = 0; i < d.length; i++) { const y = k * y1 - r * r * y2; y2 = y1; y1 = y; d[i] += y; }
  }
  for (let i = 0, n = Math.min(d.length, sr * 0.012); i < n; i++) d[i] += click * dice() * Math.exp(-i / (sr * 0.0016));
}

/** Add what a hollow body or a pipe does: a copy of the sound through a resonance at f. */
function body(d, sr, f, q, mix) {
  const w = (TAU * f) / sr;
  const al = Math.sin(w) / (2 * q);
  const c = 2 * Math.cos(w);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i];
    const y = (al * (x - x2) + c * y1 - (1 - al) * y2) / (1 + al);
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    d[i] += mix * y;
  }
}

/** Lay a kept sound into another one, faster or slower. */
function lay(d, from, at, vol, rate) {
  for (let i = 0, n = Math.min(d.length - at, Math.floor((from.length - 1) / rate)); i < n; i++) { const x = i * rate; const k = Math.floor(x); d[at + i] += vol * (from[k] + (from[k + 1] - from[k]) * (x - k)); }
}

/** Karplus-Strong: a burst of noise goes round a loop as long as one wave, losing its top first. */
const STRINGS = {
  // three thin strings a note, plectrum near the bridge, skin under the bridge
  qanun: { courses: [1, 1.0011, 0.9992], soft: 1, pick: 0.11, dull: 0.32, die: 1.5, body: [[640, 1.2, 0.5], [2300, 1, 0.6]] },
  // two thick strings, a feather in the middle, a big wooden bowl
  oud: { courses: [1, 1.0016], soft: 3, pick: 0.27, dull: 0.5, die: 0.9, body: [[330, 1.4, 1.1], [760, 1.6, 0.8]] },
};
function string(d, sr, f, { courses, soft, pick: where, dull: most, die, body: wood }) {
  const dull = most * Math.min(1, 620 / f); // short strings keep their shine
  const pick = Float32Array.from({ length: Math.ceil((sr / f) * 1.01) }, dice); // one plectrum for all of them
  for (const c of courses) {
    const loop = sr / (f * c) - dull; // the averaging below is worth `dull` samples of delay
    const n = Math.floor(loop - 0.2);
    const frac = loop - n;
    const ap = (1 - frac) / (1 + frac); // an all-pass makes up the rest, so high notes stay in tune
    const raw = pick.slice(0, n);
    for (let s = 0; s < soft; s++) for (let i = 0; i < n; i++) raw[i] = (raw[i] + raw[(i + 1) % n]) / 2;
    const line = raw.map((v, i) => v - raw[(i + Math.round(where * n)) % n]);
    const g = 10 ** (-3 / (f * die));
    let p = 0, x1 = 0, a1 = 0, y1 = 0;
    for (let i = 0; i < d.length; i++) {
      const x = line[p];
      const a = g * ((1 - dull) * x + dull * x1);
      const y = ap * (a - y1) + a1;
      x1 = x; a1 = a; y1 = y;
      line[p] = y;
      p = p + 1 === n ? 0 : p + 1;
      d[i] += x;
    }
  }
  for (const [at, q, mix] of wood) body(d, sr, at, q, mix);
}

/** A thin aluminium sheet the size of a number plate: where its bending modes really are. */
const plateModes = () => {
  const modes = [];
  for (let n = 1; n < 5; n++) for (let m = 1; m < 12; m += 2) {
    const f = 2.45 * ((m / 0.52) ** 2 + (n / 0.11) ** 2) * (1 + 0.03 * dice());
    if (f < 7500) modes.push([f, 0.4 / (1 + f / 3000), (modes.length % 2 ? -1 : 1) / (1 + Math.abs(f - 1300) / 1100)]);
  }
  return modes;
};
const COIN = 2349; // a D, so rates taken from the maqam stay in it
const BAKES = {
  sagat: () => bake('sagat', 0.8, (d, sr) => strike(d, sr, [[2349, 0.75, 1], [2374, 0.7, 0.7], [3990, 0.5, 0.35], [5270, 0.55, 0.55], [5330, 0.5, 0.45], [7420, 0.4, 0.3], [9150, 0.3, 0.22], [11900, 0.2, 0.12]], 0.5)),
  // the modes of a free disc: 1, 1.73, 2.33, 3.91, 4.11
  coin: () => bake('coin', 0.3, (d, sr) => strike(d, sr, [[COIN, 0.24, 1], [COIN * 1.73, 0.17, 0.75], [COIN * 2.33, 0.16, 0.6], [COIN * 3.91, 0.09, 0.3], [COIN * 4.11, 0.08, 0.22]], 0.5)),
  bell: () => bake('bell', 0.55, (d, sr) => strike(d, sr, [[1760, 0.6, 1], [1772, 0.55, 0.8], [3690, 0.4, 0.6], [3716, 0.38, 0.45], [6050, 0.25, 0.4], [8740, 0.14, 0.2]], 0.5)),
  plate: () => bake('plate', 0.34, (d, sr) => {
    strike(d, sr, plateModes(), 1.2);
    const top = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh((4 * d[i]) / top); // hit so hard that it cannot swing any further
  }),
  clunk: () => bake('clunk', 0.14, (d, sr) => strike(d, sr, [[285, 0.09, 1], [470, 0.08, -0.9], [840, 0.07, 0.8], [1460, 0.05, -0.6], [2350, 0.04, 0.4], [3900, 0.03, -0.25]], 1.2)),
  // a rubber stamp comes down on an old wooden desk
  stamp: () => bake('stamp', 0.2, (d, sr) => {
    strike(d, sr, [[135, 0.14, 0.6], [215, 0.13, -0.7], [388, 0.12, 1], [640, 0.08, -0.7], [1050, 0.05, 0.5], [1730, 0.03, -0.3]], 0.7);
    for (let i = 0; i < d.length; i++) d[i] += 0.22 * dice() * Math.exp(-i / (sr * 0.018));
  }),
  tak: () => bake('tak', 0.12, (d, sr) => strike(d, sr, [[790, 0.09, 1], [1370, 0.06, -0.6], [2130, 0.05, 0.5], [3300, 0.035, -0.35]], 0.8)),
  // the little brass discs of a riq: five of them, and none lands with the others
  jingle: () => bake('jingle', 0.16, (d, sr) => {
    for (let disc = 0; disc < 5; disc++) {
      const one = new Float32Array(Math.floor(sr * 0.13));
      const f = 5100 * 1.17 ** disc;
      strike(one, sr, [[f, 0.12, 1], [f * 1.013, 0.1, -0.7], [f * 1.61, 0.07, 0.5]], 0.6);
      lay(d, one, Math.floor(sr * 0.006 * (1 + dice())), 1 - disc * 0.12, 1);
    }
  }),
  // riq and tabla, twenty-one strokes: two hands, never quite equal, and the heel tightens the skin
  roll: () => bake('roll', 1.02, (d, sr, side) => {
    const [skin, brass] = [BAKES.tak(), BAKES.jingle()].map((b) => b.getChannelData(0));
    for (let i = 0; i < 21; i++) {
      const u = i / 20;
      const left = i % 2;
      const at = Math.floor(sr * 0.87 * u * (1.12 - 0.12 * u));
      const vol = (0.16 + 0.7 * u * u) * (left ? 0.8 : 1) * (left === side ? 1 : 0.62);
      lay(d, skin, at, vol, (left ? 0.92 : 1) * (0.88 + 0.32 * u));
      lay(d, brass, at, vol * (0.25 + 0.5 * u), left ? 0.93 : 1.04);
    }
  }, { channels: 2 }),
  // seven pairs of hands that nearly agree
  clap: () => bake('clap', 0.16, (d, sr) => {
    for (let hand = 0; hand < 7; hand++) {
      const one = new Float32Array(Math.floor(sr * 0.05));
      for (let i = 0; i < one.length; i++) one[i] = dice() * Math.exp(-i / (sr * 0.007));
      body(one, sr, 1250 + 550 * dice(), 2.2, 3);
      const from = Math.floor(sr * 0.016 * (1 + dice()));
      one.forEach((v, i) => { d[from + i] += v; });
    }
  }),
  // sixteen bangs at 100 a second from four cylinders that are not quite alike, down a pipe
  engine: () => bake('engine', 0.16, (d, sr) => {
    const x = new Float32Array(d.length * 2);
    const bangs = Array.from({ length: 16 }, (_, i) => [((i + 0.06 * dice()) * sr) / 100, [1, 0.72, 0.9, 0.62][i % 4] * (1 + 0.12 * dice())]);
    for (const lap of [0, d.length]) for (const [at, a] of bangs) {
      for (let i = 0, p = Math.max(0, Math.round(lap + at)); i < sr * 0.007 && p + i < x.length; i++) x[p + i] += a * Math.exp(-i / (sr * 0.0011)) * (1 + 0.55 * dice());
    }
    body(x, sr, 210, 2.5, 1.6); body(x, sr, 560, 4, 1.8); body(x, sr, 1350, 4, 1.4);
    const loud = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh((1.2 * x[d.length + i]) / loud); // the second lap joins its own start
    const mid = d.reduce((s, v) => s + v, 0) / d.length;
    for (let i = 0; i < d.length; i++) d[i] -= mid;
  }),
};
/** Strings are built every four semitones and played a little faster or slower in between. */
const wire = (kind, midi) => bake(`${kind}${midi}`, 0.75, (d, sr) => string(d, sr, hz(midi), STRINGS[kind]), { even: 6 });

/** One short street of echo, shared by everything: two walls, then a quick soft tail. Costs nothing while silent. */
const echo = () => keep('echo', () => {
  const c = ctx.createConvolver();
  c.buffer = bake('street', 0.4, (d, sr) => {
    let low = 0;
    for (let i = Math.floor(sr * 0.009); i < d.length; i++) { low += 0.42 * (dice() - low); d[i] = low * Math.exp(-i / (sr * 0.08)); }
    for (const wall of [0.017, 0.031]) d[Math.floor(sr * wall * (1 + 0.12 * dice()))] += 0.7;
  }, { channels: 2 });
  c.connect(out);
  return c;
});

/** After the first sound, build the rest one by one while the phone is idle. */
let warm = false;
function warmUp() {
  warm = true;
  // Muted, or a call comes in: whatever was playing must not go on where it stopped, minutes later.
  ctx.addEventListener?.('statechange', () => {
    if (ctx.state === 'running') return;
    for (const v of live) { v.mix.gain.cancelScheduledValues(0); v.mix.gain.value = 0; }
    live = [];
  });
  const jobs = [echo, ...[62, 66, 70, 74, 78, 82, 86, 90, 94, 98].map((m) => () => wire('qanun', m)), ...Object.values(BAKES), ...[50, 58, 62, 66, 70, 74].map((m) => () => wire('oud', m))];
  const next = () => {
    const job = jobs.shift();
    if (!job) return;
    try { job(); } catch { /* it is built on first use instead */ }
    setTimeout(next, 50);
  };
  setTimeout(next, 400);
}

/* ---------- playing ---------- */
/**
 * Every new sound is made by `on(level, wet, make)`: its loudness, its share of
 * echo, and what to play. Silent when locked or muted, and never able to break
 * the game. While `make` runs, `mix` is the way out.
 * - `most` of the same sound at once: one more, and the oldest makes room.
 * - `scene`: the game has moved on, so it ends the scene sound before it.
 * - `gap`: calls closer together than this are one call.
 */
let mix = null;
let last = 0; // when the sound being made falls silent
let live = []; // the sounds still playing
const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
function fade(v, t) {
  if (v.gone) return;
  v.gone = true;
  v.mix.gain.setValueAtTime(v.level, t);
  v.mix.gain.linearRampToValueAtTime(0, t + 0.06);
}
const on = (level, wet, make, { most = 4, scene = false, gap = 0 } = {}) => {
  let before = -1;
  return (...a) => {
    if (!ready()) return;
    const t = ctx.currentTime;
    if (t - before < gap) return;
    before = t;
    if (!warm) warmUp();
    try {
      live = live.filter((v) => v.until > t || v.mix.disconnect()); // over: let the phone have it back
      if (scene) live.forEach((v) => v.scene && fade(v, t));
      const same = live.filter((v) => v.make === make && !v.gone);
      if (same.length >= most) fade(same[0], t);
      mix = gain(level, out);
      if (wet) mix.connect(gain(wet, echo()));
      const v = { mix, level, make, scene, until: Infinity };
      live.push(v);
      last = t + 0.2;
      sides = {};
      try { make(t, ...a); } finally { v.until = last + 0.1; }
    } catch (e) { console.warn('sound', e); }
  };
};
const beep = (at, freq, dur, vol, to, type = 'sine') => tone(at, freq, dur, { type, vol, to, dest: mix });
const puff = (at, dur, freq, vol, q = 0.8) => noise(at, dur, { freq, vol, q, dest: mix });

/** Move a setting through [seconds, value] points in straight lines; the first point sets it. */
const lines = (param, at, pts) => pts.forEach(([t, v], i) => (i ? param.linearRampToValueAtTime(v, at + t) : param.setValueAtTime(v, at + t)));
/** Move a setting along fn(0..1). */
const curve = (param, at, dur, fn, n = Math.ceil(dur * 200)) => param.setValueCurveAtTime(Float32Array.from({ length: n + 1 }, (_, i) => fn(i / n)), at, dur);
const chain = (...nodes) => { nodes.forEach((n, i) => i && nodes[i - 1].connect(n)); return nodes[nodes.length - 1]; };
const ends = (pts) => pts[pts.length - 1][0];

/** Left or right, -1 to 1, one panner a place. Old phones without a panner get the middle. */
let sides = {};
function side(pan) {
  if (!pan || !ctx.createStereoPanner) return mix;
  if (sides[pan]) return sides[pan];
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(mix);
  sides[pan] = p;
  return p;
}
/** A volume that starts shut and follows points, or waits for the caller to move it. */
function knob(at, pts, pan) {
  const g = gain(0, side(pan));
  if (pts) lines(g.gain, at, pts);
  return g;
}
function filter(type, freq, q = 1, boost = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = boost;
  f.frequency.automationRate = 'k-rate'; // a filter that moves in tiny steps sounds the same and costs far less
  return f;
}
/** A kept sound or the noise, going round and round. */
function loop(buffer, at, dur) {
  const s = ctx.createBufferSource();
  s.buffer = buffer; s.loop = true;
  s.start(at, Math.random() * 0.15);
  s.stop(at + dur);
  last = Math.max(last, at + dur);
  return s;
}
function osc(at, dur, wave) {
  const o = ctx.createOscillator();
  if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
  o.start(at); o.stop(at + dur);
  last = Math.max(last, at + dur);
  return o;
}
/** Play a kept sound once. `len` cuts it short, `hold` is the part of it before it lets go, `to` bends its speed on the way, `dark` takes the top off. */
function play(buffer, at, vol, { rate = 1, to = rate, len = buffer.duration / Math.min(rate, to), hold = 0.5, pan, dark } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.playbackRate.setValueAtTime(rate, at);
  if (to !== rate) s.playbackRate.exponentialRampToValueAtTime(to, at + len);
  const g = knob(at, [[0, vol], [len * hold, vol * 0.9], [len, 0]], pan);
  if (dark) chain(s, filter('lowpass', dark, 0.7), g); else s.connect(g);
  s.start(at);
  s.stop(at + len);
  last = Math.max(last, at + len);
}
const hitOf = (name, at, vol, opts) => play(BAKES[name](), at, vol, opts);
/** Pluck a string at a midi note; `bend` semitones slides it while it rings. */
function pluck(kind, at, midi, vol, { len = 0.3, bend = 0, pan, dark } = {}) {
  const near = Math.round((midi - 62) / 4) * 4 + 62;
  const rate = 2 ** ((midi - near) / 12) * vary(0.0012);
  play(wire(kind, near), at, vol, { rate, to: rate * 2 ** (bend / 12), len, pan, dark });
}
/** Hiss through a moving band. */
function air(at, pts, freqs, q = 1, pan = 0) {
  const f = filter('bandpass', freqs[0][1], q);
  lines(f.frequency, at, freqs);
  chain(loop(noiseBuf, at, ends(pts)), f, knob(at, pts, pan));
}

/** A steady wave whose harmonics follow the peaks [hz, width, level] of a horn, a reed or a mouth. */
const voice = (name, f, peaks) => keep(`wave${name}`, () => {
  const n = Math.min(64, Math.floor(11000 / f));
  const re = new Float32Array(n + 1);
  const im = new Float32Array(n + 1);
  for (let k = 1; k <= n; k++) {
    const a = peaks.reduce((s, [at, wide, level]) => s + level * Math.exp(-(((k * f - at) / wide) ** 2)), 0.07 * Math.exp((-k * f) / 2600));
    re[k] = a * Math.cos((Math.PI * k * k) / n); im[k] = a * Math.sin((Math.PI * k * k) / n); // spread phases: same sound, lower peaks
  }
  return ctx.createPeriodicWave(re, im);
});

/** An engine through [seconds, bangs a second, loudness]. `bite` is how far the exhaust opens. */
function engine(at, pts, { bite = 10, pan } = {}) {
  const s = loop(BAKES.engine(), at, ends(pts));
  const f = filter('lowpass', 1000, 0.8);
  lines(s.playbackRate, at, pts.map(([t, b]) => [t, b / 100]));
  lines(f.frequency, at, pts.map(([t, b, v]) => [t, 500 + b * bite * (0.4 + v)]));
  chain(s, f, knob(at, pts.map(([t, , v]) => [t, v]), pan));
}

/** A car goes by from left to right: pitch, loudness and side all come from where it is. */
function passBy(at, dur, vol, bangs) {
  const x = (u) => (u * 2 - 1) * 3.6;
  const where = (u) => x(u) / Math.hypot(1, x(u)); // -1 coming, 0 beside us, 1 gone
  const fall = (u) => 1 - 0.2 * where(u); // about six semitones from coming to going, a bit more than real
  const g = knob();
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
  const car = loop(BAKES.engine(), at, dur);
  const hiss = filter('bandpass', 1700, 0.7);
  curve(car.playbackRate, at, dur, (u) => (bangs / 100) * fall(u));
  curve(hiss.frequency, at, dur, (u) => 1700 * fall(u) ** 2);
  curve(g.gain, at, dur, (u) => vol * (1 - where(u) ** 2) ** 0.7 * Math.min(1, u * 4, (1 - u) * 5));
  if (p.pan) curve(p.pan, at, dur, (u) => 0.9 * where(u));
  chain(car, filter('lowpass', bangs * 14, 0.7), g, p, mix);
  chain(loop(noiseBuf, at, dur), hiss, gain(1.5, g)); // tyres and wind
}

/** A zaghroota: a high voice whose tongue flicks some thirteen times a second, then one last rising call. */
function zaghroota(at, dur, vol, f, pan) {
  const flicks = 13.2 * vary(0.05);
  const beat = (s) => flicks * s + 0.9 * s * s; // speeds up a little
  const moods = Array.from({ length: 40 }, () => vary(0.22)); // she is not a machine: no two flicks alike
  const tongue = (s) => Math.tanh(2.2 * Math.sin(TAU * beat(s))) * moods[Math.floor(beat(s))];
  const call = dur - 0.2;
  const line = (part) => (u) => { const s = u * dur; return s < call ? part(tongue(s), u, s) : part(null, (s - call) / 0.2, s); };
  const o = osc(at, dur, voice('mouth', 1000, [[1000, 700, 1], [2100, 500, 0.5], [3100, 700, 0.3], [4300, 900, 0.1]]));
  const mouth = filter('peaking', 1500, 1.4, 9);
  const g = knob(at, null, pan);
  curve(o.frequency, at, dur, line((r, u, s) => (r === null ? f * (1.04 + 0.32 * Math.sin(Math.PI * 0.72 * u)) : f * (0.94 + 0.1 * u) * 2 ** (r * 0.17) * (0.9 + 0.1 * Math.min(1, s * 14)))));
  curve(mouth.frequency, at, dur, line((r) => (r === null ? 2500 : 1700 + 600 * r)));
  curve(g.gain, at, dur, line((r, u, s) => vol * Math.min(1, s * 25, (dur - s) * 14) * (r === null ? 1 : Math.max(0.12, 0.6 + 0.4 * r))));
  chain(o, mouth, g);
  chain(loop(noiseBuf, at, dur), filter('bandpass', 3000, 1.2), gain(0.5, g)); // and she needs air
}

/** The mizmar: one breath through a double reed. Notes are [seconds, midi, seconds held, slide to midi, loudness]. */
function mizmar(at, notes, vol, { pan, shake = 26, speed = 5.8, flick = true } = {}) {
  const dur = ends(notes) + notes[notes.length - 1][2] + 0.03;
  const o = osc(at, dur, voice('reed', 520, [[700, 500, 0.75], [1350, 600, 1], [2900, 800, 0.62], [4600, 1200, 0.2]]));
  const wobble = osc(at, dur, 'sine');
  const depth = gain(0, o.detune);
  const g = knob(at, null, pan);
  wobble.frequency.value = speed;
  wobble.connect(depth);
  let breath = 0;
  notes.forEach(([t, midi, held, to = midi, loud = 1], i) => {
    const s = at + t;
    const v = vol * loud;
    // notes that touch are tongued, not stopped: the air never quite ends before the next one
    const rest = i + 1 < notes.length && notes[i + 1][0] - t - held < 0.019 ? 0.4 * v : 0;
    const from = hz(midi + (flick ? 1.6 : -1)); // a quick touch of the note above, the way mizmar players start one
    o.frequency.setValueAtTime(from, s);
    o.frequency.setValueAtTime(from, s + 0.018);
    o.frequency.exponentialRampToValueAtTime(hz(midi), s + 0.045);
    if (to !== midi) { o.frequency.setValueAtTime(hz(midi), s + held * 0.3); o.frequency.exponentialRampToValueAtTime(hz(to), s + held); }
    lines(g.gain, s, [[0, breath], [0.012, v], [0.05, v * 0.82], [held * 0.8, v * 0.85], [held, rest]]);
    breath = rest;
    lines(depth.gain, s, [[0, 0], [0.07, 0], [Math.max(0.1, held * 0.6), held > 0.16 ? shake : 0]]); // in cents
  });
  o.connect(g);
}
const stamp = (t) => { hitOf('stamp', t, 0.75); beep(t, 170, 0.1, 0.22, 70); };

/**
 * Ten horns. `hz` are the trumpets of the horn, `peaks` its colour, `beeps` are
 * [start, length, pitch, pitch at the end], `up` is how far it winds up at the
 * start of a beep, `slow` how long it takes to open.
 */
const HORNS = [
  { hz: [370, 437], peaks: [[650, 450, 1], [1650, 500, 0.9], [2700, 500, 0.25]], beeps: [[0, 0.1], [0.16, 0.24]], vol: 0.327, up: 0.04 }, // old taxi: two notes, one gone flat
  { hz: [587, 740], peaks: [[900, 500, 0.6], [2900, 900, 1]], beeps: [[0, 0.05], [0.09, 0.05], [0.18, 0.05], [0.29, 0.28]], vol: 0.261, up: 0.02 }, // microbus: tet tet tet teeet
  { hz: [147, 185, 220], peaks: [[620, 350, 1], [1300, 500, 0.8], [2300, 700, 0.4]], beeps: [[0, 0.42]], vol: 0.3, up: 0.09, slow: 0.05, brakes: 0.49 }, // truck: a wall of air, and the brakes let go: tsssh
  { hz: [155.5], peaks: [[466, 60, 0.7], [1400, 200, 0.5], [3300, 700, 1]], beeps: [[0, 0.42, 1, 1.06]], vol: 0.7, up: 0.12, rattle: 23 }, // Vespa: thin, and everything on it rattles
  { hz: [620], peaks: [[700, 500, 1], [2100, 700, 0.6]], beeps: [[0, 0.13, 0.8, 1.7], [0.15, 0.13, 0.8, 1.7], [0.3, 0.16, 0.8, 1.9]], vol: 0.414, up: 0 }, // tuk-tuk: wiu wiu wiu
  { hz: [293.7, 440], peaks: [[800, 500, 1], [1700, 600, 0.7], [3000, 700, 0.3]], beeps: [[0, 0.09], [0.13, 0.09], [0.26, 0.05, 1.2599], [0.325, 0.05, 1.3348], [0.39, 0.26, 1.4983]], vol: 0.32, up: 0.03 }, // wedding: a zaffa on air trumpets
  { bell: true, vol: 0.434 },
  { hz: [73.4, 110.4, 147.4], peaks: [[400, 200, 1], [740, 260, 0.8], [1250, 300, 0.25]], beeps: [[0, 0.6]], vol: 0.414, up: 0.03, slow: 0.16 }, // a ship on the Nile
  { hz: [330], peaks: [[850, 260, 1], [1500, 300, 0.7], [2700, 400, 0.3]], beeps: [[0, 0.17, 0.82, 1.2], [0.2, 0.1, 1.85, 1.3]], vol: 0.436, up: 0.15 }, // squeeze horn: honk, and the breath back in
  { hz: [740, 880, 1175], peaks: [[900, 500, 1], [2000, 800, 0.5]], beeps: [[0.24, 0.06], [0.34, 0.33]], vol: 0.212, up: 0.01, rev: true }, // sports car: vroom, bip beeeep
];
function honk(t, name, { hz: pipes, peaks, beeps, vol, up, slow = 0.008, rattle }) {
  const end = beeps[beeps.length - 1];
  const shut = 0.015 + slow / 2;
  const whole = end[0] + end[1] + shut;
  const g = knob();
  let pipe = g;
  if (rattle) {
    pipe = gain(0.62, g);
    const loose = osc(t, whole, 'triangle');
    loose.frequency.value = rattle;
    loose.connect(gain(0.38, pipe.gain));
  }
  beeps.forEach(([s, len], i) => {
    const next = i + 1 < beeps.length ? beeps[i + 1][0] - s : Infinity;
    lines(g.gain, t + s, [[0, 0], [slow, vol], [len - 0.01, vol * 0.9], [Math.min(len + shut, next - 0.001), 0]]);
  });
  pipes.forEach((f, i) => {
    const o = osc(t, whole, voice(`${name}-${i}`, f, peaks));
    for (const [s, len, a = 1, b = a] of beeps) {
      o.frequency.setValueAtTime(f * a * (1 - up), t + s);
      o.frequency.exponentialRampToValueAtTime(f * a, t + s + slow + 0.02);
      o.frequency.exponentialRampToValueAtTime(f * b, t + s + len);
    }
    o.connect(pipe);
  });
}

/** The happiest four strings that start on each step of Hijaz: D, Eb, D, Gm, D, Eb, Cm. Plain thirds would make some answers sound like bad news. */
const CHORDS = [[0, 2, 4, 7], [0, 2, 4, 7], [0, 2, 5, 7], [0, 2, 4, 7], [0, 3, 5, 7], [0, 3, 5, 7], [0, 2, 4, 7]];

let treat = -1; // when the last tier 4 was

export const sfx = {
  /** Any button: a fingertip on the skin of a riq. */
  tap: on(0.85, 0, (t) => { puff(t, 0.028, 2600, 0.12); beep(t, 1050, 0.035, 0.09, 760); }),

  /** An answer: a qanun that climbs Hijaz with every answer in a row, and says more for a better one. */
  hit: on(0.45, 0.2, (t, tier, streak) => {
    const n = int(streak, 0, 14);
    let k = int(tier, 0, 4);
    if (k === 4 && t - treat < 0.3) k = 3; // a treat on top of a treat is only mud, and hard work for an old phone
    if (k === 4) treat = t;
    const note = (at, s, vol, len, pan) => pluck('qanun', t + at, step(s), vol * vary(0.06), { len, pan });
    beep(t, 620, 0.05, 0.2, 330); // the thumb behind the pick
    if (k < 4) {
      // one string, then two, three, four
      CHORDS[n % 7].slice(0, k + 1).forEach((up, i) => note(i * 0.046, n + up, 0.5 + 0.03 * i, i === k ? 0.25 - 0.008 * k : 0.15));
      if (k === 3) hitOf('sagat', t + 0.138, 0.09, { len: 0.2, rate: 1.5 });
      return;
    }
    // a run of an octave that always lands at home, on a D or an A above the last answer, and the other one on top
    const top = [7, 11, 14, 18].find((s) => s >= n + 4);
    for (let i = 0; i < 8; i++) note(i * 0.043, top - 7 + i, 0.56 + i * 0.05, i < 7 ? 0.17 : 0.5, i < 3 ? -0.4 : i < 5 ? 0 : 0.3);
    note(0.36, top + (top % 7 ? 3 : 4), 0.5, 0.42, 0.2);
    [0.301, 0.4, 0.48, 0.55].forEach((d, i) => hitOf('sagat', t + d, [0.36, 0.2, 0.15, 0.11][i], { rate: i % 2 ? 1.5 : 1, len: 0.42 - i * 0.05, pan: i % 2 ? 0.5 : -0.5 }));
  }, { most: 5 }),

  /** Wrong: a flat hand on a slack oud string. */
  no: on(0.31, 0, (t) => { pluck('oud', t, 57, 0.7, { len: 0.15, bend: -9, dark: 2200 }); puff(t, 0.03, 700, 0.2); }),

  /** Somebody had it first: a toy car, disappointed. */
  late: on(0.3, 0, (t) => honk(t, 'late', { hz: [660, 673], peaks: [[700, 600, 1], [2000, 500, 0.5], [3200, 500, 0.2]], beeps: [[0, 0.06], [0.1, 0.12, 0.79, 0.7]], vol: 0.28, up: 0.03 })),

  /** Ten team horns, 0 to 9. */
  horn: on(0.5, 0.25, (t, c) => {
    const i = int(c, 0, 9);
    const h = HORNS[i];
    if (h.rev) engine(t, [[0, 150, h.vol * 0.4], [0.17, 430, h.vol], [0.23, 330, h.vol * 0.3], [0.3, 250, 0]], { bite: 14 });
    if (h.brakes) air(t + h.brakes, [[0, 0], [0.012, 0.42], [0.06, 0.28], [0.2, 0]], [[0, 5200], [0.2, 3300]], 0.8);
    if (!h.bell) { honk(t, i, h); return; }
    // a thumb on a bicycle bell: the lever strikes on the way in and on the way out
    [0, 0.035, 0.07, 0.105, 0.2, 0.235, 0.27, 0.305].forEach((d, k) => hitOf('bell', t + d, h.vol * (k % 4 ? 0.6 : 1), { len: k % 4 === 3 ? 0.35 : 0.12, rate: vary(0.004) }));
  }),

  /** A round starts: the starter grinds, the engine catches, one short rev, go. */
  start: on(0.25, 0.2, (t) => {
    const whine = osc(t, 0.26, 'triangle');
    lines(whine.frequency, t, [[0, 330], [0.05, 450], [0.09, 410], [0.13, 460], [0.17, 420], [0.24, 520]]);
    chain(whine, knob(t, [[0, 0], [0.02, 0.24], [0.22, 0.24], [0.26, 0]]));
    for (const d of [0, 0.08, 0.16]) engine(t + d, [[0, 62, 0], [0.015, 70, 0.6], [0.055, 52, 0.45], [0.075, 50, 0]], { bite: 40 });
    puff(t + 0.24, 0.07, 900, 0.8);
    engine(t + 0.24, [[0, 80, 0.4], [0.05, 130, 0.7], [0.17, 270, 0.75], [0.27, 175, 0.35], [0.32, 185, 0.6], [0.5, 350, 0.85], [0.58, 390, 0]], { bite: 16 });
  }, { most: 1, scene: true }),

  /** The game shifts up: rev, clutch, clunk, higher rev. */
  gear: on(0.21, 0.2, (t, g) => {
    const n = int(g, 1, 5);
    const k = 2 ** ((n - 1) * 0.22);
    const bite = 8 + n * 1.5;
    engine(t, [[0, 110 * k, 0.3], [0.05, 120 * k, 0.6], [0.3, 235 * k, 0.8], [0.34, 215 * k, 0.2], [0.42, 150 * k, 0.18], [0.46, 165 * k, 0.75], [0.8, 300 * k, 0.9], [0.9, 330 * k, 0]], { bite });
    hitOf('clunk', t + 0.385, 1.5, { rate: 1 + n * 0.04 });
    if (n > 2) engine(t + 0.44, [[0, 250 * k, 0], [0.05, 250 * k, 0.3], [0.36, 450 * k, 0.4], [0.46, 480 * k, 0]], { bite });
    if (n > 3) air(t + 0.44, [[0, 0], [0.34, 0.3 * (n - 3)], [0.46, 0]], [[0, 1500], [0.4, 1300 * n]], 14); // the turbo sings
    for (let i = 0; i < n - 1; i++) puff(t + 0.33 + i * 0.03, 0.03, 1500 + 500 * i, 0.9); // the exhaust spits
  }, { most: 1, scene: true }),

  /** A number plate slams onto the screen, and rattles on its screws. */
  slam: on(0.165, 0.2, (t) => {
    beep(t, 180, 0.12, 0.3, 62);
    puff(t, 0.06, 2600, 1, 0.6);
    hitOf('clunk', t, 0.45, { rate: 0.9 });
    [[0, 1, 1], [0.075, 0.5, 1.09], [0.125, 0.33, 0.95], [0.162, 0.2, 1.12]].forEach(([d, v, r]) => hitOf('plate', t + d, v, { rate: r }));
  }, { most: 1, scene: true }),

  /** Time is up: a traffic policeman and the pea in his whistle. fwit, fweeeet! */
  whistle: on(0.82, 0.25, (t) => {
    const blow = [[0, 0], [0.012, 1], [0.1, 0.9], [0.125, 0], [0.165, 0], [0.18, 1], [0.52, 0.95], [0.6, 0]];
    const pea = osc(t, 0.6, 'triangle');
    const trill = gain(0.55, knob(t, blow.map(([d, v]) => [d, v * 0.12])));
    const bend = gain(170);
    lines(pea.frequency, t, [[0, 30], [0.1, 38], [0.17, 32], [0.35, 41], [0.6, 36]]);
    pea.connect(gain(0.45, trill.gain));
    pea.connect(bend);
    for (const f of [2350, 2790]) {
      const o = osc(t, 0.6, 'sine');
      lines(o.frequency, t, blow.map(([d, v]) => [d, f * (0.86 + 0.14 * v)])); // harder breath, higher note
      bend.connect(o.frequency);
      o.connect(trill);
    }
    chain(loop(noiseBuf, t, 0.6), filter('bandpass', 2700, 3), trill);
  }, { most: 1, scene: true }),

  /** A car drives past the screen, left to right. */
  whoosh: on(0.14, 0.2, (t) => passBy(t, 0.7, 0.8, 215), { most: 1, scene: true }),

  /** A letter appears. */
  hint: on(0.44, 0.2, (t) => { pluck('qanun', t, step(11), 0.4, { len: 0.09 }); pluck('qanun', t + 0.07, step(14), 0.45, { len: 0.14 }); }),

  /** A hundred points change hands: tyres scream, coins pour. */
  steal: on(0.54, 0.25, (t) => {
    const g = knob(t, [[0, 0], [0.02, 0.4], [0.1, 0.3], [0.2, 0.4], [0.42, 0.28], [0.52, 0]], -0.2);
    const slip = gain(1500);
    chain(loop(noiseBuf, t, 0.52), filter('lowpass', 130), slip); // rubber grips and slips, so the note never holds still
    for (const f of [1, 1.31]) {
      const o = osc(t, 0.52, voice('tyre', 1000, [[1000, 900, 1], [2200, 900, 0.5], [3600, 900, 0.25]]));
      lines(o.frequency, t, [[0, 820 * f], [0.07, 1180 * f], [0.26, 1060 * f], [0.52, 640 * f]]);
      slip.connect(o.frequency);
      o.connect(g);
    }
    air(t, [[0, 0], [0.02, 0.5], [0.3, 0.36], [0.54, 0]], [[0, 2200], [0.1, 3000], [0.54, 1300]], 1.4, -0.2);
    for (let i = 0, d = 0.46; i < 18; i++, d += 0.022 + 0.0022 * i * vary(0.5)) {
      hitOf('coin', t + d, (0.62 - 0.022 * i) * vary(0.3), { rate: hz(step(7 + int(Math.random() * 10, 0, 9))) / 1175, pan: Math.random() * 1.2 - 0.5, len: 0.2 });
    }
  }, { most: 1, scene: true }),

  /**
   * One coin of many, each a step higher, for ever: after an octave the high coin
   * fades while a low one comes in under it, so a long count never gets shrill.
   * Many scores counting in the same frame are one stream of coins.
   */
  coin: on(0.36, 0, (t, i) => {
    const n = int(i, 0, 9999);
    const coin = (s, vol) => hitOf('coin', t, 0.5 * vol * vary(0.1), { rate: (hz(step(s)) * 2) / COIN, len: 0.09 });
    const u = (n % 7) / 7;
    if (n > 6) coin(14 + (n % 7), Math.cos(u * Math.PI / 2));
    if (n < 7 || u) coin(7 + (n % 7), n < 7 ? 1 : Math.sin(u * Math.PI / 2));
  }, { most: 6, gap: 0.035 }),

  /** Riq and tabla hold their breath before a verdict. */
  roll: on(0.42, 0.2, (t) => {
    hitOf('roll', t, 1, { hold: 0.95 });
    hitOf('sagat', t + 0.87, 0.2, { len: 0.3 });
  }, { most: 1, scene: true }),

  /** Verdict, it counts: the stamp comes down and two aunties approve. */
  yes: on(0.37, 0.3, (t) => {
    stamp(t);
    zaghroota(t + 0.12, 0.76, 0.3, 1060, -0.3);
    zaghroota(t + 0.15, 0.7, 0.18, 1190, 0.35);
    [0.12, 0.27, 0.42, 0.57, 0.72].forEach((d, i) => hitOf('sagat', t + d, i % 2 ? 0.14 : 0.22, { len: 0.25, rate: i % 2 ? 1.5 : 1, pan: 0.2 }));
  }, { most: 1, scene: true }),

  /** Verdict, rejected: the stamp comes down and the mizmar sits down with it. */
  nope: on(0.43, 0.25, (t) => {
    stamp(t);
    mizmar(t + 0.12, [[0, 69, 0.15], [0.17, 67, 0.15], [0.34, 66, 0.44, 61.5]], 0.5, { shake: 95, speed: 7.5, flick: false });
  }, { most: 1, scene: true }),

  /** Knocked out: the engine coughs, coughs again, and gives up. */
  out: on(0.36, 0.2, (t) => {
    engine(t, [[0, 190, 0.6], [0.08, 170, 0.7], [0.1, 150, 0.1], [0.13, 150, 0.6], [0.2, 120, 0.6], [0.22, 110, 0.08], [0.26, 105, 0.55], [0.33, 75, 0.45], [0.36, 70, 0]], { bite: 20 });
    [[0.38, 0.9, 1.1], [0.47, 0.75, 0.96], [0.585, 0.65, 0.82], [0.73, 0.55, 0.68]].forEach(([d, v, r]) => { hitOf('clunk', t + d, v, { rate: r }); puff(t + d, 0.07, 1000 * r, v * 1.7, 0.7); });
    air(t + 0.74, [[0, 0], [0.03, 0.5], [0.16, 0]], [[0, 2600], [0.16, 900]], 1.5);
  }, { most: 1, scene: true }),

  /** Safe this turn: a warm oud comes home to D. */
  safe: on(0.34, 0.2, (t) => {
    pluck('oud', t, step(4), 0.55, { len: 0.12 });
    pluck('oud', t + 0.07, step(7), 0.6, { len: 0.22 });
    pluck('oud', t + 0.075, step(0), 0.4, { len: 0.22 });
  }),

  /** Little engines race for ms, and the winner goes by. */
  race: on(0.12, 0.2, (t, ms) => {
    const s = clamp(ms === undefined ? 1900 : ms, 700, 6000) / 1000;
    const end = s - 0.6;
    [[150, -0.7], [205, 0.6], [262, -0.2], [330, 0.3]].forEach(([b, pan], i) => {
      const pts = [[0, b * 0.6, 0]];
      let d = 0.08 + i * 0.03;
      for (let up = 0; d < end - 0.1; up++) { // everyone changes gear in their own time
        const long = 0.24 + 0.08 * ((i * 3 + up) % 4);
        pts.push([d, b * (0.72 + 0.08 * Math.min(up, 6)), 0.3], [Math.min(end, d + long), b * (1.2 + 0.08 * Math.min(up, 6)), 0.75]);
        d += long + 0.05;
      }
      pts.push([end + 0.22, b * 1.3, 0]);
      engine(t, pts, { bite: 9, pan });
    });
    passBy(t + s - 0.75, 0.75, 0.9, 250);
  }, { most: 1, scene: true }),

  /** The end: a street wedding in six seconds. Saidi drums, a mizmar, hands, and everybody's aunt. */
  win: on(0.58, 0.3, (t) => {
    const e = 0.2; // an eighth note
    const at = (n) => t + 0.4 + n * e;
    const drums = gain(0.5, mix);
    zaghroota(t, 1, 0.2, 1060, -0.4);
    zaghroota(t + 0.06, 0.9, 0.12, 1210, 0.45);
    tek(at(-1), 0.7, drums); tek(at(-0.5), 0.9, drums);
    const boom = (when, vol) => { dum(when, vol, drums); hitOf('stamp', when, 0.42 * vol, { rate: 1.08 }); }; // the wood is what a phone can say of a drum
    [...'DTkDDkTkDTkDDkTkDTkDDTTt'].forEach((c, n) => (c === 'D' ? boom(at(n), 1) : tek(at(n), c === 'k' ? 0.4 : 1.2, drums)));
    tek(at(23.5), 0.9, drums);
    for (let n = 0; n < 24; n++) {
      if (n % 4 < 3) hitOf('sagat', at(n), n % 4 ? 0.08 : 0.15, { len: n % 4 === 2 ? 0.3 : 0.12, rate: n % 4 ? 1.5 : 1, pan: 0.45 });
      if (n % 4 === 2 || n === 20 || n === 23) hitOf('clap', at(n) - 0.022, 0.5, { rate: vary(0.06), pan: -0.25 });
    }
    // the tune: a line, the same line one step lower, and the way home. [eighth, step of the maqam, length]
    mizmar(t + 0.4, [
      [0, 11, 1.5], [1.5, 12, 0.5], [2, 11, 1], [3, 10, 1], [4, 9, 1], [5, 10, 1], [6, 11, 1.8],
      [8, 10, 1.5], [9.5, 11, 0.5], [10, 10, 1], [11, 9, 1], [12, 8, 1], [13, 9, 1], [14, 10, 1.8],
      [16, 9, 1], [17, 10, 0.5], [17.5, 11, 0.5], [18, 10, 1], [19, 9, 1], [20, 9, 0.5], [20.5, 8, 0.5], [21, 8, 1], [22, 7, 1], [23, 7, 0.9],
      [24, 7, 0.45], [24.5, 14, 3],
    ].map(([n, s, l]) => [n * e, step(s), l * e * 0.94, undefined, n > 24 ? 1.2 : n % 4 ? 0.86 : 1.08]), 0.28);
    mizmar(t + 0.4, [0, 8, 16].map((n) => [n * e, 62, 7.7 * e]), 0.07, { pan: 0.3, shake: 8 }); // his friend holds the D
    zaghroota(at(18), 1.15, 0.16, 1390, 0.4); // well above the tune
    // everybody together: da DUM!
    for (let i = 0; i < 8; i++) pluck('qanun', at(23.5) + i * 0.028, step(7 + i), 0.36, { len: i < 7 ? 0.14 : 0.7, pan: 0.2 });
    boom(at(24), 1); boom(at(24.5), 1.1);
    hitOf('clap', at(24.5) - 0.022, 0.7); hitOf('sagat', at(24.5), 0.32);
  }, { most: 1, scene: true }),

  /** Nobody got it: the round has a flat tyre. psssst, flub, flub. */
  zero: on(0.36, 0, (t) => {
    air(t, [[0, 0], [0.012, 0.8], [0.14, 0.6], [0.24, 0]], [[0, 5600], [0.24, 2300]], 1.2);
    [[0.23, 0.12, 57, -6], [0.35, 0.16, 53, -9]].forEach(([d, len, note, bend]) => {
      pluck('oud', t + d, note, 1, { len, bend, dark: 1100 });
      hitOf('tak', t + d, 0.3, { rate: 0.45, len: 0.05 });
    });
  }, { most: 1, scene: true }),

  /** A wet cloth wipes the old line off the back of the car: two rubs. */
  brush: on(0.5, 0, (t) => {
    [[0, 0.22, 1900, 3300], [0.25, 0.2, 3100, 1700]].forEach(([d, len, from, to]) => air(t + d, [[0, 0], [0.05, 0.7], [len - 0.05, 0.5], [len, 0]], [[0, from], [len, to]], 1.6));
  }, { most: 1 }),
  /** And the new one is painted: seven strokes of a bristle brush in 1.7 s, then a qanun signs it. */
  paint: on(0.5, 0.15, (t) => {
    [0, 0.22, 0.4, 0.66, 0.86, 1.12, 1.32].forEach((d, i) => { const len = i % 2 ? 0.16 : 0.2, up = i % 2; air(t + d, [[0, 0], [0.03, 0.55], [len * 0.7, 0.35], [len, 0]], [[0, up ? 2500 : 4300], [len, up ? 4600 : 2300]], 2.4); });
    pluck('qanun', t + 1.6, step(7), 0.6); pluck('qanun', t + 1.7, step(11), 0.7, { len: 0.5 });
  }, { most: 1 }),

  /* the two they love, untouched */
  count() { if (ready()) { dum(ctx.currentTime, 1, out); } },
  tick() { if (ready()) noise(ctx.currentTime, 0.03, { freq: 5200, q: 6, vol: 0.4 }); },
};

/* The tabla: a low open hit in the middle, a dry one on the rim. */
function dum(at, vol, dest) {
  tone(at, 165, 0.34, { type: 'sine', vol: 0.8 * vol, to: 74, dest });
  noise(at, 0.03, { freq: 700, vol: 0.25 * vol, dest });
}
function tek(at, vol, dest) {
  tone(at, 860, 0.07, { vol: 0.2 * vol, to: 640, dest });
  noise(at, 0.045, { freq: 3400, q: 1.4, vol: 0.42 * vol, dest });
}
const riq = (at, vol, dest) => noise(at, 0.09, { freq: 8200, q: 1.1, vol: 0.16 * vol, type: 'highpass', dest });

/** Maqsoum: dum tek, tek dum, tek. Faster as the time runs out. */
const MAQSOUM = 'DT.TD.T.';
export function startBeat(left, total) {
  stopBeat();
  if (!ready()) return;
  const bus = ctx.createGain();
  bus.gain.value = 0.8;
  bus.connect(out);
  let at = ctx.currentTime + 0.04;
  let n = 0;
  const b = { bus, end: ctx.currentTime + left / 1000 };
  const run = () => {
    while (at < ctx.currentTime + 0.35 && at < b.end) {
      const p = 1 - (b.end - at) / (total / 1000);
      const hot = p > 0.68;
      const c = MAQSOUM[n % 8];
      if (c === 'D') dum(at, 1, bus);
      if (c === 'T') tek(at, 1, bus);
      if (c === '.' && p > 0.3) tek(at, 0.35, bus);
      const step = 0.215 - 0.085 * Math.max(0, Math.min(1, p));
      if (hot) { riq(at, 1, bus); riq(at + step / 2, 0.7, bus); }
      at += step;
      n += 1;
    }
  };
  run();
  b.id = setInterval(run, 110);
  beat = b;
}
export const beating = () => !!beat;
export function stopBeat() {
  if (!beat) return;
  clearInterval(beat.id);
  beat.bus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.06);
  beat = null;
}

export function buzz(pattern) {
  // Browsers refuse, and complain, until the page has been tapped once.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate?.(pattern); } catch { /* not allowed */ }
}
