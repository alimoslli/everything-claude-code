/**
 * All the rules, with no clock, network or screen of its own. The server runs it
 * for live rooms and the browser runs it for solo games.
 * step(state, key, message, now) returns a new state; view(state, key) is what one phone may see.
 */
import { CARDS, LINES, PROMPTS, NUMBERS, VERSUS } from './data.js';
import { PACKS, ROB, choose } from './packs.js';
import { apart, arabic, find, same, sound, within } from './match.js';

export const CLOCK = '#clock';
/** Everybody plays for themselves, so there is a ride for each of them. Teams of two are possible, up to ten of them. */
export const COLOURS = 20, TEAMS = 10, MOST = 20, SEATS = 3;
const S = 1000;
export const TIME = { first: 20 * S, intro: 12 * S, count: 3.4 * S, grab: 45 * S, final: 60 * S, line: 16 * S, hint: 8 * S, vs: 8 * S, brain: 14 * S, near: 20 * S, vote: 17 * S, told: 3.2 * S, rob: 14 * S, robbed: 4.5 * S };
const WAVES = [16, 13, 11, 9, 8, 7, 6, 5, 5].map((s) => s * S);
const SHOW = { grab: 13 * S, final: 13 * S, line: 4.5 * S, vs: 3.4 * S, brain: 8 * S, near: 8 * S, last: 5 * S };
const ITEMS = { line: 5, vs: 7, brain: 4, near: 3 };
/** Only so many arguments fit in one round: first come, first heard. */
const VOTES = 4;
const VS_PTS = 50, LINE_PTS = 50, BRAIN_PTS = 100, WAVE_PTS = 20, LAST_PTS = 100;
/** Quicker is worth more: this much at the start of the clock, nothing at the end of it. */
export const FAST = { grab: 30, final: 30, line: 50, vs: 50, near: 20, last: 10 };
/** Longer is worth more: this much for every letter of an answer from a list. */
export const LETTER_PTS = 2;
/** The more people, the more of them score with a number. */
export const nearPts = (n) => (n > 5 ? [100, 60, 30] : n > 2 ? [100, 50] : [100]);
const DECK = { c: CARDS, l: LINES, p: PROMPTS, n: NUMBERS, v: VERSUS };
const FROM = { grab: 'c', final: 'c', last: 'c', line: 'l', brain: 'p', near: 'n', vs: 'v' };
/** The game climbs through five gears. The better the table does, the faster it climbs. */
export const GEARS = 5;
/** How hard the questions of one round are, easiest first, in each gear. */
const CLIMB = [[1, 1, 1, 2, 2, 2, 3], [1, 1, 2, 2, 2, 3, 3], [1, 2, 2, 2, 3, 3, 3], [2, 2, 2, 3, 3, 3, 3], [2, 2, 3, 3, 3, 3, 3]];
const LISTS = [[1], [1, 2], [2], [2, 3], [3]];
/** From this gear on, the obvious answers are banned, unless the question is hard enough by itself. */
const BAN = 3;
/** A solo game as text, so that a friend gets exactly the same one: a letter and a gear for each round, then the questions. */
const LETTER = { grab: 'g', line: 'l', vs: 'v', near: 'n', last: 's', final: 'f' };
export function tape(t) {
  const m = /^((?:[glvns][1-5]){2,6}f[1-5])((?:\.[0-9a-z]{1,3}){3,40})$/.exec(String(t));
  if (!m) return null;
  const rounds = m[1].match(/../g).map((x) => [Object.keys(LETTER).find((k) => LETTER[k] === x[0]), Number(x[1])]), items = m[2].slice(1).split('.').map((x) => parseInt(x, 36));
  let i = 0;
  for (const [k] of rounds) for (let n = ITEMS[k] ?? 1; n > 0; n--) if (!DECK[FROM[k]][items[i++]]) return null;
  return i === items.length ? { rounds, items } : null;
}

export function create(seed, now, key, opts = {}) {
  return { v: 4, seed: seed >>> 0, solo: !!opts.solo, mode: 'each', phase: 'lobby', n: 0, ends: 0, len: 0, paused: 0, host: null, maker: key, next: 1, players: [], teams: [], packs: [], order: [], plan: [], gear: 1, was: 1, gears: [], road: seed >>> 0, r: -1, q: {}, seen: { c: [], l: [], p: [], n: [], v: [] }, tape: null, used: [], notes: {}, touched: now };
}

/* ---------- small helpers ---------- */
function rand(s) { s.seed = (s.seed + 0x6d2b79f5) >>> 0; let t = s.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const shuffle = (s, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const who = (s, key) => s.players.find((p) => p.key === key);
const team = (s, c) => s.teams.find((t) => t.c === c);
const crew = (s, c) => s.players.filter((p) => p.t === c);
const here1 = (s, c) => crew(s, c).filter((p) => p.on);
const kind = (s) => s.plan[s.r];
const mult = (s) => (kind(s) === 'final' ? 2 : 1);
const list = (k) => k === 'grab' || k === 'final';
export const here = (s) => s.players.filter((p) => p.on).map((p) => p.key);
/** The host runs the game. If their phone is gone, anyone can. */
const boss = (s, p) => p.id === s.host || !s.players.find((x) => x.id === s.host)?.on;
const live = (s) => s.teams.filter((t) => here1(s, t.c).length);
const pay = (s, c, n) => { const t = team(s, c); if (!t || !n) return; t.p += n; s.q.pts[c] = (s.q.pts[c] ?? 0) + n; };
const note = (s, p, k, x = {}) => { s.notes[p.id] = { n: (s.notes[p.id]?.n ?? 0) + 1, k, ...x }; };
const setEnds = (s, now, ms) => { s.ends = now + ms; s.len = ms; };
const sooner = (s, now, ms) => { if (s.ends - now > ms) s.ends = now + ms; };
/** Any free ride, so that the first one in is not in the same car every night. The second ten only when the first are gone. */
const freeColour = (s) => { const taken = new Set(s.players.map((p) => p.t)), some = (a, b) => { const l = []; for (let c = a; c < b; c++) if (!taken.has(c)) l.push(c); return l; }, first = some(0, TEAMS), l = first.length ? first : s.mode === 'each' ? some(TEAMS, COLOURS) : []; return l.length ? l[Math.floor(rand(s) * l.length)] : -1; };
/** How much the clock still adds. */
const fast = (s, now, k = kind(s)) => Math.min(FAST[k], Math.max(0, Math.ceil(FAST[k] * (1 - (now - s.q.from) / s.q.time))));
/** How many letters somebody typed, but never more than the longest way to write that answer. Arabic leaves its short vowels out, so there a letter counts for one and a half. */
const letters = (t) => { const n = [...String(t).normalize('NFKC')].filter((c) => /[\p{L}\p{N}]/u.test(c)).length; return /[\u0600-\u06ff]/.test(t) ? Math.round(n * 1.5) : n; };
/** Counted against the name closest to what was typed, so 'MSA the the the' is worth as much as 'MSA'. */
const long = (text, names) => {
  const ar = /[\u0600-\u06ff]/.test(text), key = ar ? arabic : sound, said = key(text);
  const all = names.filter((n) => /[\u0600-\u06ff]/.test(n) === ar), far = all.map((n) => apart(said, key(n), 99)), near = Math.min(...far);
  return LETTER_PTS * Math.min(letters(text), Math.max(...(all.length ? all.filter((_, i) => far[i] === near) : names).map(letters)));
};
const ZERO = { p: 0, was: 0, robbed: 0, lost: 0, same: 0, off: 0, late: 0, votes: 0, mid: 0 };
/** Keep one team for every colour somebody sits in. Alone in a car is a team too. */
function sync(s) {
  for (const p of s.players) if (!team(s, p.t)) s.teams.push({ c: p.t, line: null, ...ZERO });
  if (s.phase === 'lobby') s.teams = s.teams.filter((t) => crew(s, t.c).length);
  s.teams.sort((a, b) => a.c - b.c);
}
function seat(s) {
  if (s.mode === 'pairs') {
    const half = s.teams.find((t) => crew(s, t.c).length === 1);
    if (half) return half.c;
  }
  const c = freeColour(s);
  if (c >= 0) return c;
  const room = s.teams.map((t) => [crew(s, t.c).length, t.c]).sort((a, b) => a[0] - b[0])[0];
  return room && room[0] < SEATS ? room[1] : -1;
}
/** What a phone has already played is not asked again. The oldest first, so that a used-up pack starts with those. */
function learn(s, seen) {
  for (const k of Object.keys(DECK)) {
    if (!Array.isArray(seen?.[k])) continue;
    const have = new Set(s.seen[k]);
    s.seen[k] = [...new Set(seen[k].filter((i) => Number.isInteger(i) && DECK[k][i] && !have.has(i)).slice(-800)), ...s.seen[k]];
  }
}
const fresh = (s, k, pack) => { const f = FROM[k], seen = new Set(s.seen[f]); return DECK[f].filter((x, j) => x.k === pack && !seen.has(j)).length >= (ITEMS[k] ?? 1); };
/** The packs take turns, but one that has nothing new left for this round is passed over. */
function packFor(s, k) {
  const turn = s.order.map((_, i) => s.order[(s.r + i) % s.order.length]);
  return turn.find((p) => fresh(s, k, p)) ?? turn[0];
}
/** A question nobody here has had, from this pack, as hard as we want it. */
function draw(s, k, pack, want) {
  const deck = DECK[k];
  let i = s.tape?.items.shift();
  if (i === undefined) {
    const all = deck.map((_, j) => j).filter((j) => deck[j].k === pack), seen = new Set(s.seen[k]);
    let left = all.filter((j) => !seen.has(j));
    // Used up: take the ones from longest ago.
    if (!left.length) left = s.seen[k].filter((j) => deck[j].k === pack).slice(0, Math.max(3, all.length >> 1));
    // A pack may have none of this kind. Then any other pack will do, new ones first.
    if (!left.length) left = deck.map((_, j) => j).filter((j) => !seen.has(j));
    if (!left.length) left = deck.map((_, j) => j);
    if (want) { const far = (j) => Math.min(...want.map((d) => Math.abs(d - (deck[j].d ?? 1)))), best = Math.min(...left.map(far)); left = left.filter((j) => far(j) === best); }
    // A big group needs a long list.
    const need = k === 'c' && !s.solo ? Math.min(55, Math.max(s.players.length * 3, s.teams.length * 5)) : 0, long = left.filter((j) => deck[j].a?.length >= need);
    if (need && long.length) left = long;
    i = left[Math.floor(rand(s) * left.length)];
  }
  s.seen[k] = [...s.seen[k].filter((j) => j !== i), i];
  s.used.push(i);
  return i;
}
/** How well the table did, 0 to 1, or null when that says nothing. */
function went(s) {
  const k = kind(s), q = s.q, n = Math.max(1, live(s).length);
  if (list(k)) return q.hits.length / Math.min(n * (s.solo ? 9 : s.mode === 'each' ? 10 : 12), answers(s).length * 0.85);
  if (k === 'line' || k === 'near') return q.right / (q.items.length * n);
  // Tapping without reading is right half of the time, so half right says nothing.
  if (k === 'vs') return (q.right / (q.items.length * n)) * 2 - 1;
  if (k === 'last') return (q.i + 1) / 7;
  return null;
}

/* ---------- the running order ---------- */
function begin(s, now, m) {
  learn(s, m.seen);
  s.tape = s.solo && m.tape ? tape(m.tape) : null;
  // A table that did well last time does not start from the bottom again.
  s.gear = s.solo ? Math.min(3, Math.max(1, Math.trunc(Number(m.gear)) || 1)) : s.phase === 'end' ? Math.min(3, Math.max(1, s.gear - 2)) : 1;
  s.was = s.gear; s.gears = [];
  // Another road every game.
  s.road += 1;
  s.used = [];
  if (s.solo) s.packs = choose(m.packs);
  s.order = shuffle(s, s.packs.length ? [...s.packs] : PACKS.map((_, i) => i));
  s.teams.forEach((t) => Object.assign(t, ZERO));
  s.players.forEach((p) => Object.assign(p, { hits: 0, off: 0, best: null }));
  s.plan = s.tape ? s.tape.rounds.map((x) => x[0]) : ['grab', ...middle(s, s.solo ? ['line', 'near', 'last', 'vs'] : ['line', 'brain', 'last', 'near', 'vs'], s.solo ? 3 : 4), 'final'];
  s.r = -1;
  intro(s, now);
}
/** A different mix every time. Rounds with nothing new left come last in line, and the two quick-fire ones are kept apart. */
function middle(s, kinds, n) {
  shuffle(s, kinds);
  const some = [...kinds.filter((k) => s.order.some((p) => fresh(s, k, p))), ...kinds.filter((k) => !s.order.some((p) => fresh(s, k, p)))].slice(0, n);
  const clash = () => some.some((k, i) => ['line', 'vs'].includes(k) && ['line', 'vs'].includes(some[i + 1]));
  for (let i = 0; i < 9 && clash(); i++) shuffle(s, some);
  return some;
}
function intro(s, now) {
  s.r += 1;
  s.teams.forEach((t) => { t.was = t.p; });
  const k = kind(s), q = { pts: {}, i: 0, ready: [], claims: [], tried: [], right: 0 };
  if (s.tape) { s.was = s.gears.at(-1) ?? s.tape.rounds[0][1]; s.gear = s.tape.rounds[s.r][1]; }
  s.gears.push(s.gear);
  // Every round comes from one pack. With a few packs they take turns.
  q.pack = packFor(s, k);
  if (list(k) || k === 'last') q.card = draw(s, 'c', q.pack, LISTS[s.gear - 1]);
  if (q.card !== undefined) q.ban = s.gear >= BAN && (CARDS[q.card].d ?? 1) < 3 ? CARDS[q.card].a.map((a, i) => (a.p === 10 ? i : -1)).filter((i) => i >= 0).slice(0, 6) : [];
  if (list(k)) Object.assign(q, { hits: [], off: {} });
  if (k === 'last') Object.assign(q, { hits: [], off: {}, in: s.teams.map((t) => t.c), safe: [], block: [], fell: [], out: [] });
  if (ITEMS[k]) q.items = Array.from({ length: ITEMS[k] }, () => null).map((_, i, a) => draw(s, FROM[k], q.pack, k === 'line' || k === 'vs' ? [CLIMB[s.gear - 1][Math.round((i * 6) / (a.length - 1))]] : null));
  if (k === 'vs') q.flip = q.items.map(() => rand(s) < 0.5);
  // A friend's game brings its own questions.
  if (s.tape) q.pack = DECK[FROM[k]][q.card ?? q.items[0]].k;
  s.q = q;
  s.notes = {};
  s.phase = 'intro';
  setEnds(s, now, s.r || s.solo ? TIME.intro : TIME.first);
}
function play(s, now) {
  const k = kind(s), q = s.q;
  s.phase = 'play';
  s.notes = {};
  q.said = {};
  if (k === 'line') { q.got = []; q.hint = 0; }
  if (k === 'last') { q.saved = 0; q.safe = []; q.worth = {}; q.block = []; q.fell = []; q.off = {}; }
  const ms = k === 'last' ? WAVES[Math.min(q.i, WAVES.length - 1)] : TIME[k];
  setEnds(s, now, ms);
  q.from = now; q.time = ms;
}
const answers = (s) => CARDS[s.q.card].a;
const open = (s) => answers(s).length - s.q.hits.length - s.q.ban.length;

/** Time is up, or everybody is done. */
function close(s, now) {
  const k = kind(s), q = s.q;
  s.phase = 'show';
  if (k === 'brain') brainScore(s);
  if (k === 'near') nearScore(s);
  if (k === 'vs') vsScore(s);
  if (k === 'line') q.right += q.got.length;
  if (k === 'last') {
    q.fell = q.in.filter((c) => !q.safe.includes(c));
    // Nobody had one: nobody is worse than the others, so they all share the end.
    q.dead = !q.safe.length;
    if (!q.dead) q.in = q.in.filter((c) => q.safe.includes(c));
    q.safe.forEach((c) => pay(s, c, q.worth[c] ?? WAVE_PTS));
    if (!q.dead) q.out.push(...q.fell);
  }
  if (list(k)) for (const t of s.teams) t.off += (q.off[t.c] ?? []).length;
  setEnds(s, now, s.solo && list(k) ? 9 * S : k === 'last' && !q.fell.length ? 2.5 * S : SHOW[k]);
}
function after(s, now) {
  const k = kind(s), q = s.q;
  const lastItem = k === 'last' || list(k) || q.i + 1 >= q.items.length;
  if (s.phase === 'show') {
    // Nobody left to judge it.
    for (const c of q.claims) if (!c.done && !voters(s, c).length) Object.assign(c, { done: 1, ok: false });
    const open = q.claims.filter((c) => !c.done).length;
    if (open) { s.phase = 'vote'; return setEnds(s, now, TIME.vote + 5 * S * (open - 1)); }
  }
  if (k === 'last' && !lastOver(s)) { q.i += 1; return play(s, now); }
  if (!lastItem) { q.i += 1; return play(s, now); }
  if (k === 'last') { const w = q.in; w.forEach((c) => pay(s, c, s.solo ? 0 : LAST_PTS)); }
  finish(s, now);
}
const lastOver = (s) => { const q = s.q; return (q.dead && !q.saved) || (s.solo ? !q.in.length || q.fell.length > 0 : q.in.length < 2) || q.i + 1 >= WAVES.length || open(s) < 1; };

function finish(s, now) {
  const q = s.q, f = went(s);
  s.was = s.gear;
  // Doing great skips a gear at first, doing fine goes up one, struggling stays, and lost goes back down.
  s.gear = Math.min(GEARS, Math.max(1, s.gear + (f === null ? 0 : f >= 0.75 && s.gear < 3 ? 2 : f >= 0.4 ? 1 : f >= 0.15 ? 0 : -1)));
  if (s.solo || kind(s) === 'final') return rest(s, now);
  const top = Math.max(0, ...Object.values(q.pts));
  const best = s.teams.filter((t) => top && q.pts[t.c] === top).sort((a, b) => a.p - b.p)[0];
  const from = s.teams.filter((t) => t.c !== best?.c && t.p > 0);
  if (!best || !here1(s, best.c).length || !from.length) return rest(s, now);
  s.phase = 'rob';
  q.rob = { by: best.c, from: null, n: 0, tie: s.teams.filter((t) => q.pts[t.c] === top).length > 1 };
  // Only one team to take from: nothing to choose.
  if (from.length === 1) return rob(s, now, from[0].c);
  setEnds(s, now, TIME.rob);
}
function rob(s, now, c) {
  const { by } = s.q.rob, a = team(s, by), b = team(s, c), n = Math.min(ROB, b.p);
  b.p -= n; a.p += n; a.robbed += n; b.lost += n;
  Object.assign(s.q.rob, { from: c, n });
  s.phase = 'robbed';
  setEnds(s, now, TIME.robbed);
}
function rest(s, now) {
  if (kind(s) === 'final') { s.phase = 'end'; s.ends = 0; repaint(s); return; }
  if (s.r === 2) s.teams.forEach((t) => { t.mid = rank(s, t); });
  if (s.solo) return intro(s, now);
  s.phase = 'score';
  s.ends = 0;
}

/* ---------- scoring ---------- */
function brainScore(s) {
  const q = s.q, all = s.players.filter((p) => q.said[p.id]);
  q.res = s.teams.map((t) => {
    // A partner whose phone died does not count against you.
    const us = crew(s, t.c).filter((p) => p.on || q.said[p.id]), words = us.filter((p) => q.said[p.id]).map((p) => ({ id: p.id, text: q.said[p.id] }));
    let pts = 0, with_ = 0;
    if (us.length > 1) { if (words.some((a, i) => words.some((b, j) => j > i && same(a.text, b.text)))) pts = BRAIN_PTS; }
    else if (words[0]) { with_ = all.filter((p) => p.t !== t.c && same(q.said[p.id], words[0].text)).length; pts = Math.min(100, with_ * 25); }
    if (pts) { pay(s, t.c, pts); t.same += 1; }
    return { t: t.c, words, pts, with: with_ };
  });
}
function nearScore(s) {
  const q = s.q, card = NUMBERS[q.items[q.i]];
  const got = s.teams.filter((t) => q.said[t.c]).map((t) => ({ t: t.c, v: q.said[t.c].v, d: Math.abs(q.said[t.c].v - card.a) })).sort((a, b) => a.d - b.d);
  const near = nearPts(s.teams.length);
  let place = 0;
  got.forEach((x, i) => {
    if (i && x.d > got[i - 1].d + 1e-9) place = i;
    x.exact = x.d < (Number.isInteger(card.a) ? 0.5 : 0.051);
    if (s.solo) {
      const off = card.u === 'year' ? [2, 5, 15, 40] : [0.02, 0.1, 0.25, 0.5].map((f) => f * card.a), at = off.findIndex((o) => x.d <= o);
      x.pts = at < 0 ? 0 : [100, 75, 50, 25][at];
    } else x.pts = (near[place] ?? 0) + (x.exact ? 50 : 0);
    if (x.pts) x.pts += q.said[x.t].fast;
    pay(s, x.t, x.pts);
    // Close enough to say they know roughly how much it is.
    if (x.d <= (card.u === 'year' ? 10 : 0.25 * card.a)) q.right += 1;
  });
  q.res = got;
}
function vsScore(s) {
  const q = s.q, right = q.flip[q.i] ? 1 : 0;
  q.res = Object.entries(q.said).map(([c, x]) => {
    const ok = x.v === right, pts = ok ? VS_PTS + x.fast : 0, p = s.players.find((y) => y.id === x.by);
    if (ok) { q.right += 1; if (p) p.hits += 1; } else if (p) p.off += 1;
    pay(s, Number(c), pts);
    return { t: Number(c), v: x.v, by: x.by, ok, pts };
  });
}
const rank = (s, t) => 1 + s.teams.filter((x) => x.p > t.p).length;
/** Every car gets a new saying on its back, for what it did tonight. It keeps it for the next game. k is the kind of night, x the number or the word that goes with it. */
function repaint(s) {
  const T = s.teams, n = T.length, got = new Map(), give = (t, k, x = 0) => { if (t && !got.has(t)) got.set(t, { k, x }); };
  const most = (f, min = 1) => { const t = T.filter((y) => !got.has(y) && f(y) >= min).sort((a, b) => f(b) - f(a))[0]; return t; };
  const best = (t) => crew(s, t.c).map((p) => p.best).filter(Boolean).sort((a, b) => b.p - a.p)[0];
  const add = (k, f, min, x = f) => { const t = most(f, min); if (t) give(t, k, x(t)); };
  if (s.solo) { const top = Math.max(...s.gears), b = best(T[0]); give(T[0], top > 3 ? 'win' : b?.p >= 75 ? 'rare' : 'any', top > 3 ? top : b?.p >= 75 ? b.a : 0); } else {
    for (const t of T) if (rank(s, t) === 1) give(t, 'win', t.p);
    const low = Math.min(...T.map((t) => t.p)), last = T.filter((t) => t.p === low && !got.has(t));
    if (last.length === 1) give(last[0], 'lose', n);
    add('comeback', (t) => (t.mid ? t.mid - rank(s, t) : 0), Math.max(2, Math.ceil(n / 4)), (t) => t.mid);
    add('took', (t) => t.robbed, ROB);
    add('robbed', (t) => t.lost, ROB);
    add('rare', (t) => best(t)?.p ?? 0, 75, (t) => best(t).a);
    add('vote', (t) => t.votes, 1);
    add('match', (t) => t.same, 2);
    add('slow', (t) => t.late, 3);
    add('wrong', (t) => crew(s, t.c).reduce((a, p) => a + p.off, 0), 4);
    T.forEach((t) => give(t, 'any'));
  }
  T.forEach((t, i) => { t.had = t.line; t.line = { ...got.get(t), i: s.road + i }; });
}

/* ---------- what players type ---------- */
export function number(t) {
  const x = String(t).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,،٬\s]/g, '');
  return /^\d{1,12}(\.\d{1,3})?$/.test(x) ? Number(x) : NaN;
}
function say(s, p, m, now) {
  const k = kind(s), q = s.q, text = (typeof m.text === 'string' ? m.text : '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!text) return;
  if (s.paused) return;
  if (s.phase !== 'play' || (m.at !== undefined && m.at !== `${s.r}.${q.i}`)) return;
  if (k === 'vs') {
    // One tap for the whole team: the first one counts.
    if ((text !== '0' && text !== '1') || q.said[p.t]) return;
    q.said[p.t] = { v: Number(text), by: p.id, fast: fast(s, now) };
    if (live(s).every((t) => q.said[t.c])) sooner(s, now, 0.5 * S);
    return;
  }
  if (k === 'near') {
    const v = number(text);
    if (Number.isNaN(v)) return note(s, p, 'nan');
    q.said[p.t] = { v, by: p.id, fast: fast(s, now) };
    note(s, p, 'sent');
    if (live(s).every((t) => q.said[t.c])) sooner(s, now, s.solo ? 0 : 4 * S);
    return;
  }
  if (k === 'brain') {
    q.said[p.id] = text;
    note(s, p, 'sent');
    if (s.players.every((x) => !x.on || q.said[x.id])) sooner(s, now, 1.5 * S);
    return;
  }
  if (k === 'line') {
    if (q.got.some((g) => g.t === p.t)) return;
    const hit = within(text, LINES[q.items[q.i]]);
    if (hit === -3) return note(s, p, 'more', { text });
    if (hit !== 0) { p.off += 1; return note(s, p, 'no', { text }); }
    const pts = LINE_PTS + fast(s, now);
    q.got.push({ t: p.t, by: p.id, pts });
    p.hits += 1;
    pay(s, p.t, pts);
    note(s, p, 'yes', { pts, text });
    if (live(s).every((x) => q.got.some((g) => g.t === x.c))) sooner(s, now, 0.7 * S);
    return;
  }
  // Lists: grab, final, last.
  const all = answers(s), { w: wrong, f: inside } = CARDS[q.card], i = find(text, all.map((a) => a.n), { wrong, inside });
  if (i === -2) return note(s, p, 'which', { text });
  if (q.ban.includes(i)) return note(s, p, 'banned', { text: all[i].n[0] });
  if (k === 'last') {
    const inside = q.in.includes(p.t);
    if (inside ? q.safe.includes(p.t) : q.block.includes(p.t)) return;
    if (i < 0) { p.off += 1; if (inside) q.off[p.t] = [...(q.off[p.t] ?? []).filter((x) => x !== text), text].slice(-3); return note(s, p, 'off', { text }); }
    const h = q.hits.find((x) => x.a === i);
    if (h) { team(s, p.t).late += 1; return note(s, p, 'taken', { text: all[i].n[0], t: h.t }); }
    q.hits.push({ a: i, t: p.t, b: inside ? 0 : 1 });
    if (inside) { q.safe.push(p.t); q.worth[p.t] = WAVE_PTS + fast(s, now) + long(text, all[i].n); q.said[p.t] = i; p.hits += 1; } else q.block.push(p.t);
    note(s, p, inside ? 'safe' : 'blocked', { text: all[i].n[0], pts: q.worth[p.t] });
    if (q.in.every((c) => q.safe.includes(c) || !here1(s, c).length) || open(s) < 1) sooner(s, now, 0.8 * S);
    return;
  }
  if (i < 0) {
    const mine = q.off[p.t] ?? [];
    p.off += 1;
    if (!mine.some((x) => same(x, text))) q.off[p.t] = [...mine, text].slice(-6);
    return note(s, p, 'off', { text });
  }
  const h = q.hits.find((x) => x.a === i);
  if (h) { if (h.t !== p.t) team(s, p.t).late += 1; return note(s, p, h.t === p.t ? 'have' : 'taken', { text: all[i].n[0], t: h.t }); }
  const base = all[i].p, quick = fast(s, now), size = long(text, all[i].n), pts = (base + quick + size) * mult(s);
  q.hits.push({ a: i, t: p.t, by: p.id, p: pts });
  if (open(s) < 1) sooner(s, now, 1.2 * S);
  p.hits += 1;
  if (!p.best || all[i].p > p.best.p) p.best = { a: all[i].n[0], p: all[i].p };
  pay(s, p.t, pts);
  note(s, p, 'yes', { pts, text: all[i].n[0], base, fast: quick, long: size });
}
const mayClaim = (s, c) => !s.solo && !s.q.tried.includes(c) && s.q.claims.length < VOTES;
/** Each team may fight for one answer a round. The others decide. */
function claim(s, p, m) {
  const k = kind(s), q = s.q;
  if (s.phase !== 'show' || s.solo || k === 'line' || k === 'vs' || k === 'near' || !mayClaim(s, p.t)) return;
  let c = null;
  if (list(k)) { const text = (q.off[p.t] ?? []).find((x) => x === m.text); if (text) c = { text, pts: 50 * mult(s) }; }
  if (k === 'last' && !q.dead && q.fell.includes(p.t)) { const text = (q.off[p.t] ?? []).find((x) => x === m.text); if (text) c = { text, pts: 0 }; }
  if (k === 'brain') { const r = q.res.find((x) => x.t === p.t); if (r && !r.pts && r.words.length > 1) c = { text: r.words.map((w) => w.text).join(' = '), pts: BRAIN_PTS }; }
  if (!c) return;
  q.tried.push(p.t);
  q.claims.push({ t: p.t, i: q.i, ...c, v: {}, done: 0, ok: null });
}
const voters = (s, c) => s.players.filter((p) => p.on && p.t !== c.t);
function count(s) {
  const q = s.q;
  q.saved = 0;
  for (const c of q.claims.filter((x) => !x.done)) {
    const v = Object.values(c.v), yes = v.filter(Boolean).length;
    // Half is enough: when nobody can agree, it counts. When nobody votes, it doesn't.
    Object.assign(c, { done: 1, ok: v.length > 0 && yes * 2 >= v.length });
    if (!c.ok) continue;
    team(s, c.t).votes += 1;
    if (kind(s) === 'last') { q.in.push(c.t); q.out = q.out.filter((x) => x !== c.t); q.saved += 1; pay(s, c.t, WAVE_PTS); } else pay(s, c.t, c.pts);
  }
}

/* ---------- messages ---------- */
const NAME = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
export function step(state, key, m, now) {
  const s = structuredClone(state);
  const fail = (error) => ({ state, error });
  if (key === CLOCK) {
    if (m.t === 'presence') {
      const on = new Set(m.keys);
      for (const p of s.players) p.on = on.has(p.key);
      if (s.phase === 'play' && kind(s) === 'last' && s.q.in.every((c) => s.q.safe.includes(c) || !here1(s, c).length)) sooner(s, now, 1.5 * S);
      s.n += 1;
      return { state: s };
    }
    if (m.t === 'shift') {
      // A stopped clock has nothing to move: starting it again counts all of that time.
      if (s.paused) return { state };
      if (s.ends) s.ends += m.ms; if (s.q.from) s.q.from += m.ms; return { state: s }; }
    tick(s, now);
    s.n += 1;
    return { state: s };
  }
  let p = who(s, key);
  if (m.t === 'join') {
    learn(s, m.seen);
    if (m.name !== undefined && typeof m.name !== 'string') return fail('Type your name first');
    const name = String(m.name ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
    if (!NAME.test(name)) return fail('Type your name first');
    const twin = s.players.find((x) => x !== p && x.name.toLowerCase() === name.toLowerCase());
    // Back on another phone: the old one is gone, so this is the same person.
    if (twin && !p && !twin.on) { if (s.maker === twin.key) s.maker = key; twin.key = key; twin.on = true; twin.no = 0; p = twin; }
    else if (twin) return fail(`${name} is already in this game. Add a letter to your name.`);
    if (!p) {
      if (s.players.length >= MOST) return fail('This game is full (20 people)');
      const c = seat(s);
      if (c < 0) return fail('No seats left in this game');
      p = { id: s.next++, key, name, t: c, on: true, hits: 0, off: 0, best: null };
      s.players.push(p);
      if (s.host === null || key === s.maker) s.host = p.id;
      sync(s);
      if (s.phase !== 'lobby') { const t = team(s, c); if (crew(s, c).length === 1) t.p = t.was = 0; if (s.phase === 'end') t.line ??= { k: 'any', x: 0, i: s.road + c }; }
    }
    p.name = name;
    s.n += 1;
    return { state: s };
  }
  if (!p) return fail('Join first');
  p.on = true;
  // A message sent again after the line dropped is only used once.
  if (Number.isFinite(m.no)) { if (m.no <= (p.no ?? 0)) return { state }; p.no = m.no; }
  const lead = boss(s, p);
  switch (m.t) {
    case 'sit': {
      if (s.phase !== 'lobby') return fail('The game has started');
      const c = Number(m.c), pairs = s.mode === 'pairs';
      if (!(Number.isInteger(c) && c >= 0 && c < (pairs ? TEAMS : COLOURS)) || c === p.t) return { state };
      if (crew(s, c).length >= (pairs ? SEATS : 1)) return fail(pairs ? 'That team is full' : 'Somebody just took that one');
      p.t = c; sync(s); break;
    }
    case 'mode':
      if (!lead || s.phase !== 'lobby') return fail('Only the host can change that');
      s.mode = m.mode === 'pairs' ? 'pairs' : 'each';
      if (s.mode === 'pairs') { const c = shuffle(s, Array.from({ length: TEAMS }, (_, x) => x)); s.players.forEach((x, y) => { x.t = c[y >> 1]; }); } else { const all = s.players.map((x) => x.t); s.players.forEach((x, y) => { if (all.indexOf(x.t) < y) { x.t = -1; x.t = freeColour(s); } }); }
      sync(s); break;
    case 'packs':
      if (!lead || !['lobby', 'end'].includes(s.phase)) return fail('Only the host can change that');
      s.packs = choose(m.packs); break;
    case 'mix': {
      if (!lead || s.phase !== 'lobby' || s.mode !== 'pairs') return fail('Only the host can change that');
      const order = shuffle(s, [...s.players]);
      order.forEach((x, i) => { x.t = i >> 1; });
      // With an odd number the last one makes a three.
      if (order.length > 3 && order.length % 2) order.at(-1).t = order.at(-2).t;
      sync(s); break;
    }
    case 'honk': {
      const t = team(s, p.t);
      if (s.phase === 'play' || !t || now - (p.beep ?? 0) < 600) return { state };
      p.beep = now; t.h = (t.h ?? 0) + 1; break;
    }
    case 'kick': {
      const x = s.players.find((y) => y.id === m.id);
      if (!lead || s.phase !== 'lobby' || !x || x === p) return fail('You can’t do that now');
      s.players = s.players.filter((y) => y !== x); sync(s); break;
    }
    case 'leave':
      if (s.phase === 'lobby') { s.players = s.players.filter((y) => y !== p); if (s.host === p.id) s.host = s.players.find((x) => x.on)?.id ?? s.players[0]?.id ?? null; sync(s); } else p.on = false;
      break;
    case 'start':
      if (!lead) return fail('Only the host can start');
      if (!['lobby', 'end'].includes(s.phase)) return { state };
      if (s.phase === 'end') s.teams = s.teams.filter((t) => crew(s, t.c).length);
      if (!s.solo && live(s).length < 2) return fail(s.mode === 'each' ? 'You need at least two players' : 'You need at least two teams');
      begin(s, now, m); break;
    case 'lobby':
      if (!lead) return fail('Only the host can do that');
      s.phase = 'lobby'; s.ends = 0; s.paused = 0; s.r = -1; s.plan = []; s.q = {};
      s.players = s.players.filter((x) => x.on); sync(s); break;
    case 'ready':
      if (s.phase !== 'intro') return { state };
      if (!s.q.ready.includes(p.id)) s.q.ready.push(p.id);
      if (s.players.every((x) => !x.on || s.q.ready.includes(x.id))) sooner(s, now, TIME.count);
      break;
    case 'say': say(s, p, m, now); break;
    case 'claim': claim(s, p, m); break;
    case 'vote': {
      const c = Number.isInteger(m.i) ? s.q.claims?.[m.i] : null;
      if (s.phase !== 'vote' || s.q.told || !c || c.done || c.t === p.t) return { state };
      c.v[p.id] = !!m.ok;
      if (s.q.claims.every((x) => x.done || voters(s, x).every((y) => y.id in x.v))) sooner(s, now, 1.2 * S);
      break;
    }
    case 'rob':
      if (s.phase !== 'rob' || s.q.rob.by !== p.t) return { state };
      if (!team(s, m.c) || m.c === p.t || !(team(s, m.c).p > 0)) return fail('Pick a team with points');
      rob(s, now, m.c); break;
    case 'next':
      if (s.phase !== 'score') return { state };
      if (!lead) return fail('Only the host can go on');
      intro(s, now); break;
    case 'skip':
      if (!s.solo || s.phase !== 'show') return { state };
      s.ends = now; tick(s, now); break;
    case 'pause':
      if (!lead) return fail('Only the host can stop the clock');
      if (s.paused) { s.ends = now + s.paused; if (s.q.from) s.q.from += now - s.stopped; s.paused = 0; } else if (s.ends) { s.paused = Math.max(1, s.ends - now); s.stopped = now; }
      break;
    default: return { state };
  }
  s.n += 1;
  return { state: s };
}
function tick(s, now) {
  if (s.paused || !s.ends) return;
  const q = s.q;
  if (s.phase === 'play' && kind(s) === 'line' && !q.hint && now >= q.from + TIME.hint) q.hint = 1;
  if (now < s.ends) return;
  if (s.phase === 'intro') return play(s, now);
  if (s.phase === 'play') return close(s, now);
  if (s.phase === 'show') return after(s, now);
  if (s.phase === 'vote') {
    // First the verdict, on everyone's screen. Then on with the game.
    if (q.told) { q.told = 0; return after(s, now); }
    count(s); q.told = 1;
    return setEnds(s, now, TIME.told);
  }
  if (s.phase === 'rob') {
    // Too slow to choose: it comes from whoever is on top.
    const c = s.teams.filter((t) => t.c !== q.rob.by && t.p > 0).sort((a, b) => b.p - a.p)[0];
    return c ? rob(s, now, c.c) : rest(s, now);
  }
  if (s.phase === 'robbed') return rest(s, now);
}
/** When the clock next needs to look, or null. */
export function nextWake(s) {
  if (s.paused || !s.ends) return null;
  if (s.phase === 'play' && kind(s) === 'line' && !s.q.hint) return Math.min(s.ends, s.q.from + TIME.hint);
  return s.ends;
}

/* ---------- what a phone sees ---------- */
const mask = (t) => t.split(' ').map((w) => [...w].map((c, i) => (i && /[\p{L}\p{N}]/u.test(c) ? '_' : c)).join('')).join('  ');
export function view(s, key) {
  const p = who(s, key), k = kind(s), q = s.q, at = s.phase, me = p?.t;
  const o = {
    n: s.n, phase: at, kind: k, r: s.r, of: s.plan.length, mode: s.mode, solo: s.solo, ends: s.ends, len: s.len, paused: s.paused, packs: s.packs, gear: s.gear, was: s.was, road: s.road,
    me: p ? { id: p.id, name: p.name, c: p.t, note: s.notes[p.id] ?? null, boss: boss(s, p) } : null,
    host: s.players.find((x) => x.id === s.host)?.name ?? '',
    teams: s.teams.map((t) => ({ c: t.c, p: t.p, was: t.was, h: t.h ?? 0, line: t.line ? [t.line.k, t.line.i] : null, who: crew(s, t.c).map((x) => ({ id: x.id, name: x.name, on: x.on })) })),
  };
  if (at === 'lobby') return o;
  const show = at !== 'play' && at !== 'intro';
  const v = { i: q.i, fast: at === 'play' ? FAST[k] ?? 0 : 0, pack: q.pack, pts: q.pts, told: !!q.told, claims: at === 'vote' || show ? q.claims.map((c) => ({ t: c.t, i: c.i, text: c.text, pts: c.pts, v: Object.entries(c.v).map(([id, ok]) => ({ t: s.players.find((x) => x.id === +id)?.t, ok })), mine: p ? c.v[p.id] : undefined, done: c.done, ok: c.ok })) : [] };
  // Which question this is, so that this phone never gets it again.
  if (at !== 'intro' && k) v.id = [FROM[k], q.card ?? q.items[q.i]];
  if (at === 'intro') { const here = s.players.filter((x) => x.on); v.ready = here.filter((x) => q.ready.includes(x.id)).length; v.on = here.length; v.set = !!p && q.ready.includes(p.id); }
  else if (list(k)) {
    const all = answers(s);
    v.q = CARDS[q.card].q;
    v.hits = q.hits.map((h) => ({ a: all[h.a].n[0], t: h.t, p: h.p, by: h.by }));
    const left = all.filter((a, i) => !a.x && !q.ban.includes(i) && !q.hits.some((h) => h.a === i));
    v.ban = q.ban.map((i) => all[i].n[0]);
    v.left = [100, 75, 50, 25, 10].map((n) => [n * mult(s), left.filter((a) => a.p === n).length]);
    v.off = q.off[me] ?? [];
    v.can = at === 'show' && mayClaim(s, me);
    if (show) v.missed = left.sort((a, b) => b.p - a.p).slice(0, s.solo ? 30 : 10).map((a) => ({ a: a.n[0], p: a.p * mult(s) }));
  } else if (k === 'line') {
    const l = LINES[q.items[q.i]];
    Object.assign(v, { count: q.items.length, q: l.q, ar: l.ar, k: l.t, got: q.got, hint: q.hint ? mask(l.n[0]) : '' });
    if (show) Object.assign(v, { a: l.n[0], aa: l.ar ? l.n.find((x) => /[\u0600-\u06ff]/.test(x)) ?? '' : '' });
  } else if (k === 'vs') {
    const x = VERSUS[q.items[q.i]], two = [x.y, x.x], flip = q.flip[q.i];
    Object.assign(v, { count: q.items.length, q: x.q, two: flip ? two.reverse() : two, done: Object.keys(q.said).map(Number), mine: q.said[me]?.v ?? null, by: q.said[me]?.by ?? null });
    if (show) Object.assign(v, { right: flip ? 1 : 0, note: x.t, res: q.res });
  } else if (k === 'brain') {
    Object.assign(v, { count: q.items.length, q: PROMPTS[q.items[q.i]].q, done: s.players.filter((x) => q.said[x.id]).map((x) => x.id), mine: p ? q.said[p.id] ?? '' : '', can: mayClaim(s, me) });
    if (show) v.res = q.res;
  } else if (k === 'near') {
    const c = NUMBERS[q.items[q.i]];
    Object.assign(v, { count: q.items.length, q: c.q, done: Object.keys(q.said).map(Number), mine: q.said[me] ?? null });
    if (show) Object.assign(v, { a: c.a, note: c.t, u: c.u, res: q.res });
  } else if (k === 'last') {
    const all = answers(s);
    Object.assign(v, { q: CARDS[q.card].q, hits: q.hits.map((h) => ({ a: all[h.a].n[0], t: h.t, b: h.b })), in: q.in, safe: q.safe, worth: q.worth?.[me], blocked: q.block.includes(me), left: open(s), ban: q.ban.map((i) => all[i].n[0]) });
    if (show) Object.assign(v, { fell: q.fell, dead: !!q.dead, over: at !== 'show' || lastOver(s), off: q.off[me] ?? [], can: !q.dead && q.fell.includes(me) && mayClaim(s, me), missed: all.filter((a, i) => !a.x && !q.ban.includes(i) && !q.hits.some((h) => h.a === i)).slice(0, 8).map((a) => a.n[0]) });
  }
  if (at === 'rob' || at === 'robbed') v.rob = q.rob;
  if (at === 'end') Object.assign(v, { paint: s.teams.map((t) => ({ c: t.c, k: t.line?.k ?? 'any', x: t.line?.x ?? 0, had: t.had ? [t.had.k, t.had.i] : null })), top: Math.max(...s.gears), tape: s.solo ? `${s.plan.map((x, i) => LETTER[x] + s.gears[i]).join('')}.${s.used.map((x) => x.toString(36)).join('.')}` : '' });
  o.q = v;
  return o;
}
