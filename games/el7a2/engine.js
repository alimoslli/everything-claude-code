/**
 * All the rules, with no clock, network or screen of its own. The server runs it
 * for live rooms and the browser runs it for solo games.
 * step(state, key, message, now) returns a new state; view(state, key) is what one phone may see.
 *
 * One Start, and everything after it goes by itself: name things, this or that, same brain, final. Then the next game.
 */
import { CARDS, PROMPTS, VERSUS } from './data.js';
import { apart, arabic, find, same, sound } from './match.js';

export const VERSION = 5;
export const CLOCK = '#clock';
/** Everybody plays for themselves, so there is a ride for each of them. Teams of two are possible, up to ten of them. */
export const COLOURS = 20, TEAMS = 10, MOST = 20, SEATS = 3;
const S = 1000;
export const TIME = { first: 10 * S, intro: 6.5 * S, count: 3.2 * S, grab: 40 * S, final: 45 * S, vs: 7 * S, brain: 14 * S, rob: 9 * S, robbed: 4 * S, score: 5 * S, again: 45 * S };
const SHOW = { grab: 7 * S, final: 7 * S, vs: 3.2 * S, brain: 6.5 * S };
const ITEMS = { vs: 5, brain: 3 };
/** Whoever wins a round takes this much from anybody they like. */
export const ROB = 200;
const VS_PTS = 50, BRAIN_PTS = 100;
/** Good answers that are not on the list count, until the others say no. */
export const EXTRA_PTS = 30, SOLO_EXTRA = 10;
/** Quicker is worth more: this much at the start of the clock, nothing at the end of it. */
export const FAST = { grab: 30, final: 30, vs: 50 };
/** Longer is worth more: this much for every letter of an answer from a list. */
export const LETTER_PTS = 2;
const DECK = { c: CARDS, p: PROMPTS, v: VERSUS };
const FROM = { grab: 'c', final: 'c', brain: 'p', vs: 'v' };
/** How much of a game is about Aleppo (h), the rest of Syria (s) and life in Egypt (e). What is left is for everybody (w). */
const SHARE = { c: { h: 0.3, s: 0.34, e: 0.08 }, v: { h: 0.2, s: 0.28 }, p: { h: 0.45, s: 0.3 } };
const SOLO = ['grab', 'vs', 'grab', 'vs', 'final'];
/** A solo game as text, so that a friend gets exactly the same one: the numbers of its questions. */
export function tape(t) {
  if (!/^[0-9a-z]{1,3}(\.[0-9a-z]{1,3}){12}$/.test(String(t))) return null;
  const items = t.split('.').map((x) => parseInt(x, 36));
  let i = 0;
  for (const k of SOLO) for (let n = ITEMS[k] ?? 1; n > 0; n--) if (!DECK[FROM[k]][items[i++]]) return null;
  return items;
}

export function create(seed, now, key, opts = {}) {
  return { v: VERSION, seed: seed >>> 0, solo: !!opts.solo, mode: 'each', phase: 'lobby', n: 0, ends: 0, len: 0, paused: 0, host: null, maker: key, next: 1, players: [], teams: [], plan: [], road: seed >>> 0, r: -1, q: {}, seen: { c: [], p: [], v: [] }, tape: null, used: [], notes: {}, touched: now };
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
const ZERO = { p: 0, was: 0, robbed: 0, lost: 0, same: 0, late: 0, votes: 0, mid: 0 };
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
/** What a phone has already played is not asked again. The oldest first, so that a used-up list starts with those. */
function learn(s, seen) {
  for (const k of Object.keys(DECK)) {
    if (!Array.isArray(seen?.[k])) continue;
    const have = new Set(s.seen[k]);
    s.seen[k] = [...new Set(seen[k].filter((i) => Number.isInteger(i) && DECK[k][i] && !have.has(i)).slice(-800)), ...s.seen[k]];
  }
}
const lucky = (x, share) => { for (const [g, n] of Object.entries(share)) if ((x -= n) < 0) return g; return 'w'; };
/** A question nobody here has had. */
function draw(s, k) {
  const deck = DECK[k];
  let i = s.tape?.shift();
  if (i === undefined) {
    const seen = new Set(s.seen[k]), g = k === 'c' && s.home === s.r ? 'h' : lucky(rand(s), SHARE[k]);
    let left = deck.map((_, j) => j).filter((j) => !seen.has(j));
    // Used up: take the ones from longest ago.
    if (!left.length) left = s.seen[k].slice(0, deck.length >> 1);
    // Alone there are no friends to decide about home and habits, so the lists are the ones for everybody and the real ones.
    if (k === 'c' && s.solo) { const l = left.filter((j) => deck[j].f || deck[j].g === 'w'); if (l.length) left = l; }
    const kin = left.filter((j) => deck[j].g === g);
    if (kin.length) left = kin;
    // A big group needs a long list.
    const need = k === 'c' && !s.solo ? Math.min(45, s.teams.length * 4) : 0, long_ = left.filter((j) => deck[j].a?.length >= need);
    if (need && long_.length) left = long_;
    i = left[Math.floor(rand(s) * left.length)];
  }
  s.seen[k] = [...s.seen[k].filter((j) => j !== i), i];
  s.used.push(i);
  return i;
}

/* ---------- the running order ---------- */
function begin(s, now, m = {}) {
  learn(s, m.seen);
  s.tape = s.solo && m.tape ? tape(m.tape) : null;
  s.road += 1;
  s.used = [];
  s.paused = 0;
  s.teams = s.teams.filter((t) => crew(s, t.c).length);
  s.teams.forEach((t) => Object.assign(t, ZERO));
  s.players.forEach((p) => Object.assign(p, { hits: 0, off: 0, acts: 0, best: null }));
  s.plan = s.solo ? [...SOLO] : ['grab', ...shuffle(s, ['vs', 'brain']), 'final'];
  // With friends, one of the two lists is always about Aleppo.
  s.home = s.solo ? -1 : rand(s) < 0.5 ? 0 : s.plan.length - 1;
  s.r = -1;
  intro(s, now);
}
function intro(s, now) {
  s.r += 1;
  s.teams.forEach((t) => { t.was = t.p; });
  const k = kind(s), q = { pts: {}, i: 0 };
  if (list(k)) Object.assign(q, { card: draw(s, 'c'), hits: [], extra: [], fine: [] });
  else q.items = Array.from({ length: ITEMS[k] }, () => draw(s, FROM[k]));
  if (k === 'vs') q.flip = q.items.map(() => rand(s) < 0.5);
  s.q = q;
  s.notes = {};
  s.phase = 'intro';
  setEnds(s, now, s.r ? TIME.intro : TIME.first);
}
function play(s, now) {
  s.phase = 'play';
  s.notes = {};
  s.q.said = {};
  const ms = TIME[kind(s)];
  setEnds(s, now, ms);
  s.q.from = now; s.q.time = ms;
}
const answers = (s) => CARDS[s.q.card].a;
/** Most lists have no right answers, only what people say. There every answer is worth the same, it stays in the words of whoever typed it, and what the list knows is only used to notice two people saying one thing. */
const free = (s) => !CARDS[s.q.card].f;
const open = (s) => answers(s).length - s.q.hits.length;

/** Time is up, or everybody is done. */
function close(s, now) {
  const k = kind(s), n = s.q.extra?.length ?? 0;
  // Answers that are not on the list: the others have a look first.
  if (n && !s.solo && live(s).length > 1) { s.phase = 'check'; return setEnds(s, now, Math.min(16 * S, (7 + n) * S)); }
  if (k === 'brain') brainScore(s);
  if (k === 'vs') vsScore(s);
  show(s, now);
}
function show(s, now) { s.phase = 'show'; setEnds(s, now, s.solo && kind(s) === 'brain' ? 4 * S : SHOW[kind(s)]); }
const voters = (s, x) => s.players.filter((p) => p.on && p.t !== x.t);
/** It takes more than half of the others to throw an answer out. */
const thrown = (s, x) => { const v = voters(s, x); return v.filter((p) => x.no.includes(p.id)).length * 2 > v.length; };
function judge(s, now) {
  for (const x of s.q.extra) {
    if (thrown(s, x)) { x.out = 1; pay(s, x.t, -x.p); const p = s.players.find((y) => y.id === x.by); if (p) { p.hits -= 1; p.off += 1; } } else team(s, x.t).votes += 1;
  }
  show(s, now);
}
function after(s, now) {
  const q = s.q;
  if (!list(kind(s)) && q.i + 1 < q.items.length) { q.i += 1; return play(s, now); }
  finish(s, now);
}
function finish(s, now) {
  const q = s.q;
  if (s.solo || kind(s) === 'final') return rest(s, now);
  const top = Math.max(0, ...Object.values(q.pts));
  const best = s.teams.filter((t) => top && q.pts[t.c] === top).sort((a, b) => a.p - b.p)[0];
  const from = s.teams.filter((t) => t.c !== best?.c && t.p > 0);
  if (!best || !here1(s, best.c).length || !from.length) return rest(s, now);
  s.phase = 'rob';
  q.rob = { by: best.c, from: null, n: 0, tie: s.teams.filter((t) => q.pts[t.c] === top).length > 1 };
  // Only one to take from: nothing to choose.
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
/** The next game comes by itself, as long as at least two people are really playing. */
const again = (s) => !s.solo && s.players.filter((p) => p.on && p.acts > 0).length > 1 && live(s).length > 1;
function rest(s, now) {
  if (kind(s) === 'final') { s.phase = 'end'; s.ends = 0; repaint(s); if (again(s)) setEnds(s, now, TIME.again); return; }
  if (s.r === 1) s.teams.forEach((t) => { t.mid = rank(s, t); });
  if (s.solo) return intro(s, now);
  s.phase = 'score';
  setEnds(s, now, TIME.score);
}

/* ---------- scoring ---------- */
function brainScore(s) {
  const q = s.q, all = s.players.filter((p) => q.said[p.id]), each = s.teams.length < 4 ? 50 : 25;
  q.res = s.teams.map((t) => {
    // A partner whose phone died does not count against you.
    const us = crew(s, t.c).filter((p) => p.on || q.said[p.id]), words = us.filter((p) => q.said[p.id]).map((p) => ({ id: p.id, text: q.said[p.id] }));
    let pts = 0, with_ = 0;
    if (us.length > 1) { if (words.some((a, i) => words.some((b, j) => j > i && same(a.text, b.text)))) pts = BRAIN_PTS; }
    else if (words[0]) { with_ = all.filter((p) => p.t !== t.c && same(q.said[p.id], words[0].text)).length; pts = Math.min(BRAIN_PTS, with_ * each); }
    if (pts) { pay(s, t.c, pts); t.same += 1; }
    return { t: t.c, words, pts, with: with_ };
  });
  // Who stands together: g is the first one who said the same.
  for (const r of q.res) if (r.words.length === 1) r.g = q.res.find((x) => x.words.length === 1 && same(x.words[0].text, r.words[0].text))?.t ?? r.t;
}
function vsScore(s) {
  const q = s.q, right = q.flip[q.i] ? 1 : 0;
  q.res = Object.entries(q.said).map(([c, x]) => {
    const ok = x.v === right, pts = ok ? VS_PTS + x.fast : 0, p = s.players.find((y) => y.id === x.by);
    if (p) { if (ok) p.hits += 1; else p.off += 1; }
    pay(s, Number(c), pts);
    return { t: Number(c), v: x.v, by: x.by, ok, pts };
  });
}
const rank = (s, t) => 1 + s.teams.filter((x) => x.p > t.p).length;
/** Every car gets a new saying on its back, for what it did tonight. It keeps it for the next game. k is the kind of night, x the number or the word that goes with it. */
function repaint(s) {
  const T = s.teams, n = T.length, got = new Map(), give = (t, k, x = 0) => { if (t && !got.has(t)) got.set(t, { k, x }); };
  const most = (f, min = 1) => T.filter((y) => !got.has(y) && f(y) >= min).sort((a, b) => f(b) - f(a))[0];
  const best = (t) => crew(s, t.c).map((p) => p.best).filter(Boolean).sort((a, b) => b.p - a.p)[0];
  const add = (k, f, min, x = f) => { const t = most(f, min); if (t) give(t, k, x(t)); };
  if (s.solo) { const b = best(T[0]); give(T[0], b?.p >= 75 ? 'rare' : 'any', b?.p >= 75 ? b.a : 0); } else {
    for (const t of T) if (rank(s, t) === 1) give(t, 'win', t.p);
    const low = Math.min(...T.map((t) => t.p)), last = T.filter((t) => t.p === low && !got.has(t));
    if (last.length === 1) give(last[0], 'lose', n);
    add('comeback', (t) => (t.mid ? t.mid - rank(s, t) : 0), Math.max(2, Math.ceil(n / 4)), (t) => t.mid);
    add('took', (t) => t.robbed, ROB);
    add('robbed', (t) => t.lost, ROB);
    add('rare', (t) => best(t)?.p ?? 0, 75, (t) => best(t).a);
    add('vote', (t) => t.votes, 2);
    add('match', (t) => t.same, 2);
    add('slow', (t) => t.late, 3);
    add('wrong', (t) => crew(s, t.c).reduce((a, p) => a + p.off, 0), 3);
    T.forEach((t) => give(t, 'any'));
  }
  T.forEach((t, i) => { t.had = t.line; t.line = { ...got.get(t), i: s.road + i }; });
}

/* ---------- what players type ---------- */
/** How many answers of their own one person may add to a round, so that the check stays short. */
const extras = (s) => (s.solo ? 5 : Math.min(8, Math.max(2, Math.round(36 / Math.max(1, s.players.filter((p) => p.on).length)))));
function say(s, p, m, now) {
  const k = kind(s), q = s.q, text = (typeof m.text === 'string' ? m.text : '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!text || s.paused) return;
  if (s.phase !== 'play' || (m.at !== undefined && m.at !== `${s.r}.${q.i}`)) return;
  p.acts = (p.acts ?? 0) + 1;
  if (k === 'vs') {
    // One tap for the whole team: the first one counts.
    if ((text !== '0' && text !== '1') || q.said[p.t]) return;
    q.said[p.t] = { v: Number(text), by: p.id, fast: fast(s, now) };
    if (live(s).every((t) => q.said[t.c])) sooner(s, now, 0.5 * S);
    return;
  }
  if (k === 'brain') {
    q.said[p.id] = text;
    note(s, p, 'sent');
    if (s.players.every((x) => !x.on || q.said[x.id])) sooner(s, now, 1.5 * S);
    return;
  }
  const all = answers(s), i = find(text, all.map((a) => a.n), { taken: new Set(q.hits.map((h) => h.a)), open: free(s) }), quick = fast(s, now);
  if (i < 0) {
    const x = q.extra.find((y) => same(y.text, text));
    if (x) { if (x.t !== p.t) team(s, p.t).late += 1; return note(s, p, x.t === p.t ? 'have' : 'taken', { text: x.text, t: x.t }); }
    if (letters(text) < 2) return note(s, p, 'short', { text });
    if (q.extra.filter((y) => y.by === p.id).length >= extras(s)) return note(s, p, 'full', { text, max: extras(s) });
    const size = s.solo ? 0 : Math.min(20, LETTER_PTS * letters(text)), base = s.solo ? SOLO_EXTRA : EXTRA_PTS, pts = (base + (s.solo ? 0 : quick) + size) * mult(s);
    q.extra.push({ text, t: p.t, by: p.id, p: pts, no: [], out: 0 });
    p.hits += 1;
    pay(s, p.t, pts);
    return note(s, p, 'extra', { pts, text });
  }
  const h = q.hits.find((x) => x.a === i);
  if (h) { if (h.t !== p.t) team(s, p.t).late += 1; return note(s, p, h.t === p.t ? 'have' : 'taken', { text: h.text, t: h.t }); }
  const own = free(s), name = own ? text : all[i].n[0], base = own ? EXTRA_PTS : all[i].p, size = own ? Math.min(20, long(text, all[i].n)) : long(text, all[i].n), pts = (base + quick + size) * mult(s);
  q.hits.push({ a: i, text: name, t: p.t, by: p.id, p: pts });
  if (open(s) < 1) sooner(s, now, 1.2 * S);
  p.hits += 1;
  if (!own && (!p.best || base > p.best.p)) p.best = { a: name, p: base };
  pay(s, p.t, pts);
  note(s, p, 'yes', { pts, text: name, base, fast: quick, long: size });
}

/* ---------- messages ---------- */
const NAME = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/** Everybody has had a look at the answers that are not on the list. */
const looked = (s) => s.phase === 'check' && s.players.every((p) => !p.on || s.q.fine.includes(p.id));
export function step(state, key, m, now) {
  const s = structuredClone(state);
  const fail = (error) => ({ state, error });
  if (key === CLOCK) {
    if (m.t === 'presence') {
      const on = new Set(m.keys);
      for (const p of s.players) p.on = on.has(p.key);
      if (looked(s)) sooner(s, now, 0.8 * S);
      s.n += 1;
      return { state: s };
    }
    if (m.t === 'shift') {
      // A stopped clock has nothing to move: starting it again counts all of that time.
      if (s.paused) return { state };
      if (s.ends) s.ends += m.ms;
      if (s.q.from) s.q.from += m.ms;
      return { state: s };
    }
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
      // Whoever comes late starts level with the last one, not from nothing.
      const low = s.phase === 'lobby' || s.phase === 'end' ? 0 : Math.min(...s.teams.filter((t) => t.c !== c && here1(s, t.c).length).map((t) => t.p));
      p = { id: s.next++, key, name, t: c, on: true, hits: 0, off: 0, acts: 0, best: null };
      s.players.push(p);
      if (s.host === null || key === s.maker) s.host = p.id;
      sync(s);
      const t = team(s, c);
      if (s.phase !== 'lobby' && crew(s, c).length === 1) { t.p = t.was = Number.isFinite(low) ? low : 0; if (s.phase === 'end') t.line ??= { k: 'any', x: 0, i: s.road + c }; }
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
      if (s.phase !== 'lobby') return fail('You can change it before the next game');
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
      // Anybody may: whoever is late can still join.
      if (!['lobby', 'end'].includes(s.phase)) return { state };
      if (!s.solo && live(s).length < 2) return fail(s.mode === 'each' ? 'You need at least two players' : 'You need at least two teams');
      begin(s, now, m); break;
    case 'wait':
      if (s.phase !== 'end' || !s.ends) return { state };
      s.ends = 0; s.paused = 0; break;
    case 'lobby':
      if (s.phase !== 'end' && !lead) return fail('Only the host can do that');
      s.phase = 'lobby'; s.ends = 0; s.paused = 0; s.r = -1; s.plan = []; s.q = {};
      s.players = s.players.filter((x) => x.on); sync(s); break;
    case 'say': say(s, p, m, now); break;
    case 'no': {
      const x = s.phase === 'check' && Number.isInteger(m.i) ? s.q.extra[m.i] : null;
      if (!x || x.t === p.t) return { state };
      x.no = x.no.filter((id) => id !== p.id);
      if (m.on) x.no.push(p.id);
      // Time to say it out loud before it is gone.
      if (m.on) s.q.fine = s.q.fine.filter((id) => id === p.id);
      break;
    }
    case 'fine':
      if (s.phase !== 'check') return { state };
      if (!s.q.fine.includes(p.id)) s.q.fine.push(p.id);
      if (looked(s)) sooner(s, now, 0.8 * S);
      break;
    case 'rob':
      if (s.phase !== 'rob' || s.q.rob.by !== p.t) return { state };
      if (!team(s, m.c) || m.c === p.t || !(team(s, m.c).p > 0)) return fail('Pick somebody with points');
      rob(s, now, m.c); break;
    case 'skip':
      if (!s.solo) return { state };
      if (s.phase === 'intro') { sooner(s, now, TIME.count); break; }
      if (s.phase !== 'show') return { state };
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
  if (s.paused || !s.ends || now < s.ends) return;
  const q = s.q;
  if (s.phase === 'intro') return play(s, now);
  if (s.phase === 'play') return close(s, now);
  if (s.phase === 'check') return judge(s, now);
  if (s.phase === 'show') return after(s, now);
  if (s.phase === 'rob') {
    // Too slow to choose: it comes from whoever is on top.
    const c = s.teams.filter((t) => t.c !== q.rob.by && t.p > 0).sort((a, b) => b.p - a.p)[0];
    return c ? rob(s, now, c.c) : rest(s, now);
  }
  if (s.phase === 'robbed') return rest(s, now);
  if (s.phase === 'score') return intro(s, now);
  if (s.phase === 'end') { if (again(s)) begin(s, now); else s.ends = 0; }
}
/** When the clock next needs to look, or null. */
export const nextWake = (s) => (s.paused || !s.ends ? null : s.ends);

/* ---------- what a phone sees ---------- */
export function view(s, key) {
  const p = who(s, key), k = kind(s), q = s.q, at = s.phase, me = p?.t;
  const o = {
    n: s.n, phase: at, kind: k, r: s.r, of: s.plan.length, next: s.plan[s.r + 1] ?? null, mode: s.mode, solo: s.solo, ends: s.ends, len: s.len, paused: s.paused, road: s.road,
    me: p ? { id: p.id, name: p.name, c: p.t, note: s.notes[p.id] ?? null, boss: boss(s, p) } : null,
    host: s.players.find((x) => x.id === s.host)?.name ?? '',
    teams: s.teams.map((t) => ({ c: t.c, p: t.p, was: t.was, h: t.h ?? 0, line: t.line ? [t.line.k, t.line.i] : null, who: crew(s, t.c).map((x) => ({ id: x.id, name: x.name, on: x.on })) })),
  };
  if (at === 'lobby') return o;
  const shown = at !== 'play' && at !== 'intro' && at !== 'check', v = { i: q.i, fast: at === 'play' ? FAST[k] ?? 0 : 0, pts: q.pts };
  // Which question this is, so that this phone never gets it again.
  if (at !== 'intro' && k) v.id = [FROM[k], q.card ?? q.items[q.i]];
  if (at === 'intro') { /* only which round it is */ }
  else if (list(k)) {
    const all = answers(s);
    v.q = CARDS[q.card].q;
    v.hits = q.hits.map((h) => ({ a: h.text, t: h.t, p: h.p, by: h.by }));
    v.extra = q.extra.map((x) => ({ a: x.text, t: x.t, by: x.by, p: x.p, no: x.no.length, mine: !!p && x.no.includes(p.id), out: x.out || (at === 'check' && thrown(s, x) ? 1 : 0) }));
    const left = all.filter((a, i) => !a.x && !q.hits.some((h) => h.a === i));
    v.left = left.length;
    if (at === 'check') { v.fine = !!p && q.fine.includes(p.id); v.done = s.players.filter((x) => x.on && q.fine.includes(x.id)).length; v.on = s.players.filter((x) => x.on).length; }
    if (shown) v.missed = free(s) ? [] : left.sort((a, b) => a.p - b.p).slice(0, s.solo ? 24 : 12).map((a) => ({ a: a.n[0], p: a.p * mult(s) }));
  } else if (k === 'vs') {
    const x = VERSUS[q.items[q.i]], two = [x.y, x.x], flip = q.flip[q.i];
    Object.assign(v, { count: q.items.length, q: x.q, two: flip ? two.reverse() : two, done: Object.keys(q.said).map(Number), mine: q.said[me]?.v ?? null, by: q.said[me]?.by ?? null });
    if (shown) Object.assign(v, { right: flip ? 1 : 0, note: x.t, res: q.res });
  } else if (k === 'brain') {
    Object.assign(v, { count: q.items.length, q: PROMPTS[q.items[q.i]].q, done: s.players.filter((x) => q.said[x.id]).map((x) => x.id), mine: p ? q.said[p.id] ?? '' : '' });
    if (shown) v.res = q.res;
  }
  if (at === 'rob' || at === 'robbed') v.rob = q.rob;
  if (at === 'end') Object.assign(v, { paint: s.teams.map((t) => ({ c: t.c, k: t.line?.k ?? 'any', x: t.line?.x ?? 0, had: t.had ? [t.had.k, t.had.i] : null })), tape: s.solo ? s.used.map((x) => x.toString(36)).join('.') : '' });
  o.q = v;
  return o;
}
