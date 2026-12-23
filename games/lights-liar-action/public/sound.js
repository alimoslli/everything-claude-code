/**
 * Every sound is synthesised, so there is nothing to download and it works with
 * no signal. One phone (the "speaker", the host's by default) plays the music
 * and the voice; all phones play the short hits.
 */
let ctx = null;
let out = null;
let noiseBuf = null;
let muted = false;
let music = null;

const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
muted = store('lla:mute') === '1';

/** Must be called from a tap: browsers keep audio locked until then. */
export function unlock() {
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
  store('lla:mute', m ? '1' : '0');
  if (out) out.gain.value = m ? 0 : 0.9;
  if (m && 'speechSynthesis' in window) speechSynthesis.cancel();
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

function noise(at, dur, { freq = 2000, q = 0.8, vol = 0.3, type = 'bandpass', dest = out } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(at, Math.random() * 0.5);
  s.stop(at + dur + 0.02);
}

/** A small bright piano: two detuned strings and the knock of the hammer. */
function key(at, midi, dur, vol, dest) {
  const f = 440 * 2 ** ((midi - 69) / 12);
  tone(at, f, dur, { type: 'triangle', vol, dest });
  tone(at, f * 2.003, dur * 0.5, { type: 'square', vol: vol * 0.12, dest });
  tone(at, f * 1.006, dur * 0.8, { type: 'sawtooth', vol: vol * 0.14, dest });
}

export const sfx = {
  tap() { if (ready()) tone(ctx.currentTime, 520, 0.06, { vol: 0.08, to: 700 }); },
  pin() { if (ready()) { noise(ctx.currentTime, 0.04, { freq: 3200, vol: 0.2 }); tone(ctx.currentTime, 190, 0.08, { vol: 0.2, to: 120 }); } },
  beep() { if (ready()) tone(ctx.currentTime, 660, 0.12, { type: 'square', vol: 0.07 }); },
  tick() { if (ready()) noise(ctx.currentTime, 0.03, { freq: 5200, q: 6, vol: 0.35 }); },
  clap() {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(t, 0.09, { freq: 1500, vol: 0.9, q: 0.5 });
    noise(t + 0.012, 0.16, { freq: 700, vol: 0.5, q: 0.7 });
    tone(t, 150, 0.12, { vol: 0.5, to: 60 });
  },
  cut() {
    if (!ready()) return;
    const t = ctx.currentTime;
    sfx.clap();
    tone(t + 0.12, 233, 0.35, { type: 'sawtooth', vol: 0.12, to: 220 });
    tone(t + 0.12, 294, 0.35, { type: 'sawtooth', vol: 0.1, to: 277 });
  },
  roll(ms = 2600) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const end = ms / 1000;
    for (let x = 0; x < end; x += 0.045) noise(t + x, 0.06, { freq: 260, q: 0.6, vol: 0.1 + 0.32 * (x / end) });
  },
  liar() {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(t, 0.9, { freq: 5000, q: 0.3, vol: 0.35, type: 'highpass' });
    [[0, 392], [0.22, 370], [0.44, 349], [0.66, 311]].forEach(([d, f], i) => {
      tone(t + d, f, i === 3 ? 0.9 : 0.2, { type: 'sawtooth', vol: 0.2, to: i === 3 ? f * 0.86 : f });
      tone(t + d, f / 2, i === 3 ? 0.9 : 0.2, { type: 'square', vol: 0.08, to: i === 3 ? f * 0.43 : f / 2 });
    });
  },
  tada() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [[0, [60, 64, 67]], [0.13, [60, 64, 67]], [0.26, [65, 69, 72]], [0.44, [67, 71, 74, 79]]].forEach(([d, c], i) =>
      c.forEach((m) => tone(t + d, 440 * 2 ** ((m - 69) / 12), i === 3 ? 0.9 : 0.12, { type: 'sawtooth', vol: 0.09 })));
    noise(t + 0.44, 0.9, { freq: 6000, q: 0.3, vol: 0.2, type: 'highpass' });
  },
};

/** Silent-film chase: oom-pah left hand, tumbling right hand, faster as time runs out. */
const CHASE = [
  [48, [64, 67, 72], [76, 75, 76, 72, 67, 72, 76, 79]],
  [43, [62, 65, 71], [77, 76, 77, 74, 71, 74, 77, 81]],
  [43, [62, 65, 71], [79, 78, 79, 77, 74, 71, 74, 77]],
  [48, [64, 67, 72], [76, 79, 84, 79, 76, 72, 67, 64]],
  [45, [61, 64, 69], [73, 76, 81, 76, 73, 76, 81, 85]],
  [50, [62, 65, 69], [81, 80, 81, 77, 74, 77, 81, 86]],
  [43, [62, 65, 71], [83, 81, 79, 77, 76, 74, 71, 67]],
  [48, [64, 67, 72], [72, null, 67, null, 72, 72, null, null]],
];

export function startChase(ms) {
  stopMusic();
  if (!ready()) return;
  const bus = ctx.createGain();
  bus.gain.value = 0.75;
  bus.connect(out);
  const t0 = ctx.currentTime + 0.05;
  let at = t0;
  let step = 0;
  const end = t0 + ms / 1000;
  const run = () => {
    while (at < ctx.currentTime + 0.35 && at < end) {
      const p = Math.min(1, (at - t0) / (ms / 1000));
      const eighth = 0.158 - 0.05 * p;
      const bar = CHASE[Math.floor(step / 8) % CHASE.length];
      const i = step % 8;
      if (i % 4 === 0) key(at, bar[0] - (i === 4 ? 5 : 0), eighth * 1.6, 0.3, bus);
      if (i % 4 === 2) bar[1].forEach((m) => key(at, m, eighth * 0.9, 0.075, bus));
      if (bar[2][i]) key(at, bar[2][i], eighth * 1.2, 0.17, bus);
      at += eighth;
      step++;
    }
  };
  run();
  music = { bus, id: setInterval(run, 120) };
}
export function stopMusic() {
  if (!music) return;
  clearInterval(music.id);
  music.bus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.08);
  music = null;
}

/** The director's voice, from whatever English voice the phone ships with. */
export function say(text, { rate = 1.05, pitch = 0.8 } = {}) {
  if (muted || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = speechSynthesis.getVoices();
    u.voice = v.find((x) => /en-GB/i.test(x.lang)) || v.find((x) => /^en/i.test(x.lang)) || null;
    u.lang = u.voice?.lang || 'en-GB';
    u.rate = rate;
    u.pitch = pitch;
    speechSynthesis.speak(u);
  } catch { /* no voices on this phone */ }
}

export function buzz(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* not allowed */ }
}
