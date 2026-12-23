/**
 * Every sound is synthesised, so there is nothing to download and it works with
 * no signal. One phone (the host's) keeps the tabla going; all phones play the
 * short hits.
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

export const sfx = {
  tap() { if (ready()) noise(ctx.currentTime, 0.035, { freq: 2600, vol: 0.22 }); },
  /** Wrong: short and dull. */
  no() { if (ready()) { const t = ctx.currentTime; tone(t, 190, 0.14, { type: 'square', vol: 0.1, to: 130 }); } },
  /** Somebody had it first. */
  late() { if (ready()) { const t = ctx.currentTime; tone(t, 420, 0.1, { vol: 0.2 }); tone(t + 0.1, 300, 0.18, { vol: 0.2 }); } },
  /** A Cairo hello: beep beep beeeep. */
  horn() {
    if (!ready()) return;
    const t = ctx.currentTime;
    for (const [d, l] of [[0, 0.09], [0.14, 0.09], [0.28, 0.5]]) { tone(t + d, 392, l, { type: 'sawtooth', vol: 0.16 }); tone(t + d, 494, l, { type: 'sawtooth', vol: 0.16 }); }
  },
  /** Engines pulling away. */
  go() { if (ready()) { const t = ctx.currentTime; tone(t, 60, 1.5, { type: 'sawtooth', vol: 0.12, to: 150 }); noise(t, 1.5, { freq: 300, to: 900, q: 0.6, vol: 0.12 }); } },
  /** Higher every time, so a run of answers climbs. */
  hit(n = 0) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const f = 440 * 2 ** (([0, 2, 4, 5, 7, 9, 11, 12, 14, 16][Math.min(n, 9)]) / 12);
    noise(t, 0.09, { freq: 5200, vol: 0.22 });
    tone(t, f, 0.13, { vol: 0.26 });
    tone(t + 0.08, f * 1.5, 0.3, { vol: 0.24 });
  },
  boom() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, 170, 1.1, { type: 'sine', vol: 0.95, to: 28 });
    tone(t, 90, 0.7, { type: 'square', vol: 0.22, to: 30 });
    noise(t, 1.2, { freq: 2600, to: 160, q: 0.3, vol: 0.85, type: 'lowpass' });
    [0.18, 0.3, 0.37, 0.52, 0.66].forEach((d) => noise(t + d, 0.06, { freq: 3000 + 2500 * Math.random(), q: 3, vol: 0.3 }));
  },
  count() { if (ready()) { dum(ctx.currentTime, 1, out); } },
  tick() { if (ready()) noise(ctx.currentTime, 0.03, { freq: 5200, q: 6, vol: 0.4 }); },
  bell() {
    if (!ready()) return;
    const t = ctx.currentTime;
    for (const d of [0, 0.11, 0.22, 0.33, 0.44]) { tone(t + d, 1900, 0.16, { type: 'square', vol: 0.09 }); tone(t + d, 2490, 0.12, { vol: 0.12 }); }
  },
  /** The zaghroota at the end of a wedding, more or less. */
  win() {
    if (!ready()) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 26; i++) tone(t + i * 0.052, i % 2 ? 1180 : 1420, 0.06, { type: 'sawtooth', vol: 0.09 + 0.05 * Math.sin(i / 4) });
    [0, 0.25, 0.375, 0.5, 0.75, 1, 1.25, 1.375, 1.5].forEach((d, i) => (i % 3 ? tek : dum)(t + d, 0.9, out));
    dum(t + 1.75, 1.2, out);
  },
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
