/**
 * The whole game, as pure functions of (state, message, time). The room server
 * runs it for a table full of phones; the browser runs the very same file when
 * one phone gets passed around.
 *
 * The one rule: everyone on stage gets the same thing to act, except one phone,
 * which is lying to its owner. Then every crew picks whose phone lied.
 */
import { ACTIONS, CAIRO, LIKE, MOODS, REACT, ROOM, TABLE, TWISTS, VERSION, WARMUP } from "./scenes.js";

/** Not a possible device key, so no phone can ever speak as the clock. */
export const CLOCK = "#clock";
export const CREWS = ["blue", "yellow", "pink", "green"];
export const MAX_PLAYERS = 24;
export const MIN_PLAYERS = 4;
const MIN_CAST = 3;
const CREW_CAST = 6;
const SOLO_CAST = 7;

/** Milliseconds. Exported so the phones can animate the same beats. */
export const T = {
  count: 3600,
  countSolo: 6000,
  blind: 5000,
  twist: 9000,
  closeIn: 1400,
  close: 3500,
  pick: 40000,
  pickMin: 12000,
  settle: 3500,
  up: 3800,
  anyoneNext: 12000,
  stuck: 15000,
};

/* ------------------------------------------------------------ small tools */

function rand(s) {
  s.rnd = (s.rnd + 0x6d2b79f5) >>> 0;
  let t = s.rnd;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pickOne = (s, a) => a[Math.floor(rand(s) * a.length)];
function shuffled(s, a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
function weighted(s, items, weight) {
  const w = items.map(weight);
  let r = rand(s) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((r -= w[i]) < 0) return items[i];
  return items[items.length - 1];
}

/* ------------------------------------------------ what has been played */

const POOLS = { table: TABLE, room: ROOM, react: REACT, cairo: CAIRO, action: ACTIONS, mood: MOODS, like: LIKE };
const START = {};
let total = 0;
for (const [k, v] of Object.entries(POOLS)) {
  START[k] = total;
  total += v.length;
}
const BYTES = Math.ceil(total / 8);
const HEAD = `${VERSION}.`;

/** Played scenes as hex bits, small enough for every phone to carry around. */
function bits(str) {
  const out = new Uint8Array(BYTES);
  if (typeof str !== "string" || !str.startsWith(HEAD)) return out;
  const hex = str.slice(HEAD.length, HEAD.length + BYTES * 2);
  if (!/^[0-9a-f]*$/.test(hex)) return out;
  for (let i = 0; i < hex.length >> 1; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
const hexOf = (b) => HEAD + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
export function mergeSeen(a, b) {
  const x = bits(a);
  bits(b).forEach((v, i) => (x[i] |= v));
  return hexOf(x);
}
const has = (b, i) => (b[i >> 3] >> (i & 7)) & 1;

/**
 * Something nobody at this table has ever seen, if there is any left. Failing
 * that, something not played tonight. Failing that, start the pile again.
 */
function draw(s, pool, ok = () => true) {
  const all = POOLS[pool].map((v, i) => ({ v, id: START[pool] + i })).filter((x) => ok(x.v));
  const seen = bits(s.seen);
  const used = bits(s.used);
  let left = all.filter((x) => !has(seen, x.id) && !has(used, x.id));
  if (!left.length) left = all.filter((x) => !has(used, x.id));
  if (!left.length) {
    all.forEach((x) => (used[x.id >> 3] &= ~(1 << (x.id & 7))));
    left = all;
  }
  const got = pickOne(s, left);
  used[got.id >> 3] |= 1 << (got.id & 7);
  s.used = hexOf(used);
  return got.v;
}

/* ---------------------------------------------------------------- people */

const deviceOf = (s, key) => s.devices.find((d) => d.key === key);
const byId = (s, id) => s.players.find((p) => p.id === id);
const mine = (s, key) => {
  const d = deviceOf(s, key);
  return d ? s.players.filter((p) => p.dev === d.id) : [];
};
const online = (s, p) => s.devices.find((d) => d.id === p.dev)?.on === true;
const crewIds = (s) => CREWS.slice(0, s.crews);
const crewOf = (s, c) => s.players.filter((p) => p.crew === c);
const solo = (s) => s.crews === 1;

export const isHost = (s, key) => s.host === key;
const runsIt = (s, key) => s.host === key || s.acting === key;

function autoCrews(n) {
  if (n < 6) return 1;
  if (n < 12) return 2;
  return n < 16 ? 3 : 4;
}
const wantedCrews = (s) => s.set.crews || autoCrews(s.players.length);

/** Deal people into crews, alternating, so a phone's group gets split up. */
function dealCrews(s, order = s.players) {
  s.crews = wantedCrews(s);
  order.forEach((p, i) => (p.crew = solo(s) ? null : CREWS[i % s.crews]));
}
function smallestCrew(s) {
  return crewIds(s).reduce((a, b) => (crewOf(s, b).length < crewOf(s, a).length ? b : a));
}
function settleCrews(s, fresh) {
  if (wantedCrews(s) !== s.crews) return dealCrews(s);
  if (fresh) fresh.crew = solo(s) ? null : smallestCrew(s);
}

const cleanName = (v) =>
  typeof v === "string"
    ? [...v.replace(/[\p{C}<>{}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 12).join("").trim()
    : "";
const cleanFace = (v) => (Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 1);

/* ---------------------------------------------------------------- scenes */

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function drawScene(s, cast) {
  const seat = s.set.seat;
  const fits = (v) => !seat || v[v.length - 1] === 1;
  const watching = s.players.filter((p) => !cast.includes(p.id));
  const names = (watching.length >= 2 ? watching : s.players).filter((p) => (p.mimed || 0) < 1);
  const kinds = [["twin", 5], ["react", 3], ["mood", 3]];
  if (s.set.like && s.no >= 3 && names.length >= 2) kinds.push(["like", 2.5]);
  // The first real scene is always a plain look-alike, and nothing but those comes twice running.
  const kind = s.no <= 1 ? "twin" : weighted(s, kinds.filter(([k]) => k === "twin" || k !== s.lastKind), (k) => k[1])[0];
  s.lastKind = kind;

  let pair;
  let tell = "";
  if (kind === "twin") {
    const pool = s.set.cairo && rand(s) < 0.4 ? "cairo" : !seat && rand(s) < 0.65 ? "room" : "table";
    const v = draw(s, pool, fits);
    pair = [v[0], v[1]];
    tell = v[2];
  } else if (kind === "react") {
    const v = draw(s, "react", fits);
    pair = [v[0], v[1]];
    tell = v[2];
  } else if (kind === "mood") {
    const [action] = draw(s, "action", fits);
    const [a, b] = draw(s, "mood");
    pair = [`${action}, ${a}`, `${action}, ${b}`];
  } else {
    const [action] = draw(s, "like", fits);
    const [a, b] = shuffled(s, names);
    a.mimed = 1;
    b.mimed = 1;
    pair = [`${action}, the way ${a.name} does it`, `${action}, the way ${b.name} does it`];
  }
  if (rand(s) < 0.5) pair.reverse();
  return { kind, a: cap(pair[0]), b: cap(pair[1]), tell };
}

function drawTwist(s, kind, cast) {
  const from =
    kind === "twin" ? [...TWISTS.body, ...TWISTS.mood, ...TWISTS.more]
    : kind === "react" ? [...TWISTS.body, ...TWISTS.more]
    : TWISTS.more;
  let left = from.filter((t) => !s.twists.includes(t));
  if (!left.length) {
    s.twists = s.twists.filter((t) => !from.includes(t));
    left = from;
  }
  const t = pickOne(s, left);
  s.twists.push(t);
  return t.replaceAll("{name}", byId(s, pickOne(s, cast)).name);
}

/* ----------------------------------------------------------------- turns */

function go(s, phase, now, ms = null) {
  s.phase = phase;
  s.from = now;
  s.until = ms === null ? null : now + ms;
}

function toLobby(s, now, note = "") {
  s.turn = null;
  s.note = note;
  go(s, "lobby", now);
  settleCrews(s);
}

/** Who can act right now: here, and not just left out of this scene. */
const able = (s, list, skip) => list.filter((p) => online(s, p) && !skip.includes(p.id));

function deal(s, now, { crew = null, skip = [], practice = false } = {}) {
  let group = s.players;
  let max = SOLO_CAST;
  if (!solo(s)) {
    max = CREW_CAST;
    const at = CREWS.indexOf(crew ?? CREWS[s.next % s.crews]);
    const order = crewIds(s).map((_, i) => CREWS[(at + i) % s.crews]);
    crew = order.find((c) => able(s, crewOf(s, c), skip).length >= MIN_CAST) ?? null;
    if (!crew) return toLobby(s, now, "A crew needs three people with their phones on.");
    group = crewOf(s, crew);
  }
  const ready = able(s, group, skip);
  if (ready.length < MIN_CAST) return toLobby(s, now, "You need at least three people with their phones on.");
  const cast = shuffled(s, ready).sort((a, b) => a.acts - b.acts).slice(0, max).map((p) => p.id);
  // Keep the line-up in a fixed order so faces do not jump around between turns.
  cast.sort((a, b) => s.players.findIndex((p) => p.id === a) - s.players.findIndex((p) => p.id === b));
  const odd = weighted(s, cast, (id) => 1 / (1 + byId(s, id).odds));

  let scene;
  if (practice) {
    const [a, b, tell] = pickOne(s, s.set.seat ? WARMUP.seat : WARMUP.stand);
    scene = { kind: "twin", a: cap(a), b: cap(b), tell };
  } else {
    scene = drawScene(s, cast);
  }
  s.note = "";
  s.turn = {
    crew,
    cast,
    odd,
    practice,
    scene,
    twist: drawTwist(s, scene.kind, cast),
    order: shuffled(s, cast),
    got: [],
    votes: {},
    skip,
    out: null,
  };
  go(s, "read", now);
}

function nextTurn(s, now) {
  s.no += 1;
  deal(s, now);
}

/**
 * Who answers on which phone. With crews, a phone gives one answer per crew it
 * holds, worth as many people as it speaks for. Without, everyone answers.
 */
function ballots(s, devId = null) {
  const people = s.players.filter((p) => devId === null || p.dev === devId);
  if (solo(s)) return people.map((p) => ({ b: `p:${p.id}`, who: [p.id], crew: null, dev: p.dev }));
  const map = new Map();
  for (const p of people) {
    const b = `${p.dev}:${p.crew}`;
    if (!map.has(b)) map.set(b, { b, who: [], crew: p.crew, dev: p.dev });
    map.get(b).who.push(p.id);
  }
  return [...map.values()];
}
const isOn = (s, dev) => s.devices.find((d) => d.id === dev)?.on === true;

function checkVotes(s, now) {
  const live = ballots(s).filter((b) => isOn(s, b.dev));
  if (!live.length || !live.every((b) => s.turn.votes[b.b])) return;
  // One phone for everybody: nobody is waiting on a clock.
  const end = s.solitary ? now + 500 : Math.max(now + T.settle, s.from + T.pickMin);
  s.until = s.until === null ? end : Math.min(s.until, end);
}

/** Most taps wins. A tie goes to the face that got there first. */
function crewPick(votes) {
  const by = {};
  for (const v of votes) {
    const t = (by[v.pick] ??= { pick: v.pick, n: 0, at: 0 });
    t.n += v.w;
    t.at = Math.max(t.at, v.at);
  }
  return Object.values(by).sort((a, b) => b.n - a.n || a.at - b.at)[0]?.pick ?? null;
}

function score(s) {
  const t = s.turn;
  const list = ballots(s).filter((b) => t.votes[b.b]).map((b) => ({ ...b, ...t.votes[b.b], w: b.who.length }));
  const blame = {};
  for (const v of list) blame[v.pick] = (blame[v.pick] || 0) + v.w;
  const weight = list.reduce((n, v) => n + v.w, 0);
  const found = blame[t.odd] || 0;
  let results;
  let missed = false;
  if (solo(s)) {
    results = list.map((v) => ({ id: v.who[0], pick: v.pick, right: v.pick === t.odd }));
    // Wrecking the scene to fool everybody else wrecks your own point too.
    missed = found * 2 < weight;
  } else {
    results = crewIds(s).map((c) => {
      const pick = crewPick(list.filter((v) => v.crew === c));
      return { id: c, pick, right: pick === t.odd };
    });
  }
  const knew = list.some((v) => v.who.length === 1 && v.who[0] === t.odd && v.pick === t.odd);
  if (!t.practice) {
    for (const r of results) {
      if (!r.right || missed) continue;
      if (solo(s)) byId(s, r.id).score += 1;
      else s.score[r.id] = (s.score[r.id] || 0) + 1;
    }
    for (const v of list) {
      if (v.who.length !== 1) continue;
      const p = byId(s, v.who[0]);
      p.tries += 1;
      if (v.pick === t.odd) p.hits += 1;
    }
    for (const id of t.cast) {
      const p = byId(s, id);
      if (!p) continue;
      p.acts += 1;
      if (id !== t.odd) p.blamed += blame[id] || 0;
    }
    const o = byId(s, t.odd);
    if (o) {
      o.odds += 1;
      if (weight && found * 2 < weight) o.away += 1;
      if (knew) o.knew += 1;
    }
    s.seen = mergeSeen(s.seen, s.used);
  }
  t.out = { odd: t.odd, results, blame, missed, knew, found, weight };
}

const table = (s) =>
  solo(s)
    ? s.players.map((p) => ({ id: p.id, score: p.score }))
    : crewIds(s).map((c) => ({ id: c, score: s.score[c] || 0 }));

/** First to the target. Level at the top means one more scene. */
function champion(s) {
  const t = table(s).sort((a, b) => b.score - a.score);
  return t[0] && t[0].score >= s.set.goal && t[0].score > (t[1]?.score ?? -1) ? t[0].id : null;
}

function awards(s) {
  const out = [];
  const taken = new Set();
  const give = (title, why, value, min) => {
    const best = s.players
      .filter((p) => !taken.has(p.id) && value(p) >= min)
      .sort((a, b) => value(b) - value(a))[0];
    if (!best) return;
    taken.add(best.id);
    out.push({ id: best.id, title, why: why(best) });
  };
  const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  give("Best getaway", (p) => `Phone lied, table missed it, ${times(p.away)}`, (p) => p.away, 1);
  give("Human lie detector", (p) => `Right ${p.hits} out of ${p.tries}`, (p) => (p.tries >= 3 ? p.hits / p.tries + p.hits / 100 : 0), 0.34);
  give("Suspicious face", (p) => `Blamed ${times(p.blamed)}, innocent every time`, (p) => p.blamed, 2);
  give("Knew it was them", (p) => `Caught their own phone lying ${times(p.knew)}`, (p) => p.knew, 1);
  return out;
}

function finish(s, now) {
  const t = table(s).sort((a, b) => b.score - a.score);
  s.end = { winner: champion(s) ?? (t[0] && t[0].score > (t[1]?.score ?? -1) ? t[0].id : null), awards: awards(s), turns: s.no };
  s.turn = null;
  go(s, "end", now);
}

/** Everything that happens because time passed. */
function advance(s, now) {
  while (s.until !== null && now >= s.until) {
    const n = s.turn?.cast.length ?? 0;
    if (s.phase === "count") go(s, "act", now, T.blind + T.twist);
    else if (s.phase === "act") go(s, "close", now, T.closeIn + n * T.close);
    else if (s.phase === "close") go(s, "pick", now, s.solitary ? null : T.pick);
    else if (s.phase === "pick") go(s, "up", now, T.up);
    else if (s.phase === "up") {
      score(s);
      go(s, "reveal", now);
    } else s.until = null;
  }
}

function resetGame(s) {
  s.no = 0;
  s.score = {};
  s.end = null;
  s.lastKind = "";
  for (const p of s.players) Object.assign(p, { score: 0, acts: 0, odds: 0, blamed: 0, away: 0, knew: 0, hits: 0, tries: 0, mimed: 0 });
}

/* -------------------------------------------------------------- messages */

const ACTIONS_BY_PHONE = {
  join(s, key, m) {
    const dev = deviceOf(s, key);
    const name = cleanName(m.name);
    if (!name) return "Type a name first";
    if (m.seen) {
      s.seen = mergeSeen(s.seen, m.seen);
      // Somebody here knows the game, so nobody needs the warm-up scene again.
      if (!s.warmSet && s.phase === "lobby" && bits(s.seen).some(Boolean)) s.set.warm = false;
    }
    const same = s.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (same) {
      if (same.dev === dev.id) return;
      // A new phone, or a new browser: take your seat back.
      if (online(s, same)) return `${same.name} is already playing. Add a letter to your name.`;
      same.dev = dev.id;
      same.face = cleanFace(m.face);
      return;
    }
    if (s.players.length >= MAX_PLAYERS) return `That's ${MAX_PLAYERS} people, the game is full`;
    const p = { id: `p${++s.ids}`, name, face: cleanFace(m.face), crew: null, dev: dev.id };
    Object.assign(p, { score: 0, acts: 0, odds: 0, blamed: 0, away: 0, knew: 0, hits: 0, tries: 0, mimed: 0 });
    s.players.push(p);
    if (s.phase === "lobby") settleCrews(s, p);
    else {
      p.crew = solo(s) ? null : smallestCrew(s);
      p.acts = Math.min(...s.players.filter((x) => x !== p).map((x) => x.acts));
    }
  },
  look(s, key, m) {
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    if (m.face !== undefined) p.face = cleanFace(m.face);
    if (m.name !== undefined) {
      const name = cleanName(m.name);
      if (!name) return "Type a name first";
      if (s.players.some((x) => x !== p && x.name.toLowerCase() === name.toLowerCase())) return `${name} is taken`;
      p.name = name;
    }
  },
  crew(s, key, m) {
    if (s.phase !== "lobby") return "Crews are set until this game ends";
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    if (!crewIds(s).includes(m.crew) || solo(s)) return "No such crew";
    p.crew = m.crew;
  },
  leave(s, key, m, now) {
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    s.players = s.players.filter((x) => x !== p);
    if (s.phase === "lobby") return void settleCrews(s);
    const t = s.turn;
    if (!t || !t.cast.includes(p.id)) return;
    if (t.out) return;
    deal(s, now, { crew: t.crew, skip: t.skip, practice: t.practice });
  },
  shuffle(s, key) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "lobby") return "Crews are set until this game ends";
    dealCrews(s, shuffled(s, s.players));
  },
  set(s, key, m) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "lobby") return "Change that before the game starts";
    for (const k of ["seat", "cairo", "like", "warm"]) if (typeof m[k] === "boolean") s.set[k] = m[k];
    if (typeof m.warm === "boolean") s.warmSet = true;
    if ([3, 5, 8].includes(m.goal)) s.set.goal = m.goal;
    if ([0, 1, 2, 3, 4].includes(m.crews)) {
      if (m.crews > 1 && s.players.length < m.crews * MIN_CAST) return `${m.crews} crews need ${m.crews * MIN_CAST} people`;
      s.set.crews = m.crews;
      dealCrews(s);
    }
  },
  start(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can start";
    if (s.phase !== "lobby") return;
    if (s.players.length < MIN_PLAYERS) return `You need at least ${MIN_PLAYERS} people`;
    if (!solo(s)) {
      const thin = crewIds(s).find((c) => crewOf(s, c).length < MIN_CAST);
      if (thin) return `Every crew needs ${MIN_CAST} people. ${cap(thin)} has ${crewOf(s, thin).length}.`;
    }
    resetGame(s);
    s.solitary = s.devices.filter((d) => d.on).length <= 1;
    s.next = Math.floor(rand(s) * s.crews);
    if (s.set.warm && !s.warmed) {
      s.warmed = true;
      deal(s, now, { practice: true });
    } else nextTurn(s, now);
  },
  got(s, key, m, now) {
    const t = s.turn;
    if (s.phase !== "read" || !t.cast.includes(m.id) || t.got.includes(m.id)) return;
    if (!mine(s, key).some((p) => p.id === m.id)) return "That's not your player";
    t.got.push(m.id);
    if (t.got.length === t.cast.length) go(s, "places", now);
  },
  /** Someone can't be reached, or the scene makes no sense: deal another. */
  redeal(s, key, m, now) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "read" && s.phase !== "places") return;
    const t = s.turn;
    const skip = m.drop === true ? [...t.skip, ...t.cast.filter((id) => !t.got.includes(id))] : t.skip;
    deal(s, now, { crew: t.crew, skip, practice: t.practice });
  },
  action(s, key, _m, now) {
    if (s.phase !== "places") return;
    if (!mine(s, key).length && !runsIt(s, key)) return "Join the game first";
    go(s, "count", now, solo(s) && !s.solitary ? T.countSolo : T.count);
  },
  vote(s, key, m, now) {
    if (s.phase !== "pick") return;
    const dev = deviceOf(s, key);
    const b = ballots(s, dev.id).find((x) => x.b === m.b);
    if (!b) return "Join the game first";
    if (!s.turn.cast.includes(m.pick)) return "They weren't on stage";
    if (s.turn.votes[b.b]?.pick === m.pick) return;
    s.turn.votes[b.b] = { pick: m.pick, at: now };
    checkVotes(s, now);
  },
  next(s, key, _m, now) {
    if (s.phase !== "reveal") return;
    if (!runsIt(s, key) && now - s.from < T.anyoneNext) return "The host moves the game on";
    s.next = CREWS.indexOf(s.turn.crew) + 1;
    if (champion(s)) return void finish(s, now);
    nextTurn(s, now);
  },
  /** Which phone is filming, so only one of them has to. */
  cam(s, key, m) {
    const dev = deviceOf(s, key);
    if (m.on === true) s.cam = dev.id;
    else if (s.cam === dev.id) s.cam = null;
  },
  stop(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can end the game";
    if (s.phase === "lobby" || s.phase === "end") return;
    if (s.no < 1 || !s.players.length) return void toLobby(s, now);
    finish(s, now);
  },
  again(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "end") return;
    resetGame(s);
    toLobby(s, now);
  },
};

export function create(seed, now, hostKey) {
  return {
    v: 1,
    rnd: seed >>> 0,
    touched: now,
    host: hostKey,
    acting: null,
    ids: 0,
    devices: [],
    players: [],
    crews: 1,
    set: { crews: 0, goal: 5, seat: true, cairo: false, like: true, warm: true },
    seen: hexOf(new Uint8Array(BYTES)),
    used: hexOf(new Uint8Array(BYTES)),
    twists: [],
    phase: "lobby",
    from: now,
    until: null,
    note: "",
    no: 0,
    next: 0,
    score: {},
    turn: null,
    end: null,
    lastKind: "",
    warmed: false,
    warmSet: false,
    solitary: false,
    cam: null,
  };
}

function presence(s, keys, now) {
  for (const key of keys) if (!deviceOf(s, key)) s.devices.push({ key, id: `d${++s.ids}`, on: false });
  for (const d of s.devices) d.on = keys.includes(d.key);
  const hostOn = deviceOf(s, s.host)?.on === true;
  s.acting = hostOn ? null : s.devices.find((d) => d.on && s.players.some((p) => p.dev === d.id))?.key ?? null;
  if (s.cam && !isOn(s, s.cam)) s.cam = null;
  if (s.phase === "pick") {
    if (s.solitary && s.devices.filter((d) => d.on).length > 1) {
      s.solitary = false;
      s.until ??= now + T.pick;
    }
    checkVotes(s, now);
  } else if (s.solitary && s.devices.filter((d) => d.on && s.players.some((p) => p.dev === d.id)).length > 1) s.solitary = false;
}

export function step(state, key, msg, now) {
  const s = structuredClone(state);
  if (key === CLOCK) {
    if (msg.t === "presence" && Array.isArray(msg.keys)) presence(s, msg.keys, now);
    advance(s, now);
    return { state: s };
  }
  const act = Object.hasOwn(ACTIONS_BY_PHONE, msg.t) ? ACTIONS_BY_PHONE[msg.t] : null;
  if (!act) return { state, error: "Unknown move" };
  if (!deviceOf(s, key)) return { state, error: "Say hello first" };
  advance(s, now);
  const error = act(s, key, msg, now);
  if (error) return { state, error };
  advance(s, now);
  return { state: s };
}

export const nextWake = (s) => s.until;

/** Who is filming. A phone whose owner is on stage sits this one out, so another can step in. */
function camera(s, dev) {
  if (!s.cam) return null;
  const owners = s.players.filter((p) => p.dev === s.cam);
  if (!s.solitary && s.turn && owners.some((p) => s.turn.cast.includes(p.id))) return null;
  return s.cam === dev?.id ? "me" : owners[0]?.name ?? "someone";
}

/** What one phone is allowed to know. */
export function view(s, key) {
  const dev = deviceOf(s, key);
  const ids = mine(s, key).map((p) => p.id);
  const t = s.turn;
  const out = {
    phase: s.phase,
    from: s.from,
    until: s.until,
    no: s.no,
    note: s.note,
    set: s.set,
    solo: solo(s),
    solitary: s.solitary,
    crews: solo(s) ? [] : crewIds(s).map((c) => ({ id: c, score: s.score[c] || 0 })),
    players: s.players.map((p) => ({ id: p.id, name: p.name, face: p.face, crew: p.crew, on: online(s, p), score: p.score })),
    me: { host: runsIt(s, key), ids },
    cam: camera(s, dev),
  };
  if (["lobby", "reveal", "end"].includes(s.phase)) out.seen = s.seen;
  if (s.phase === "end") out.end = s.end;
  if (!t) return out;
  out.turn = {
    crew: t.crew,
    cast: t.cast,
    practice: t.practice,
    got: t.got,
    mine: s.phase === "read" || s.phase === "places"
      ? t.cast.filter((id) => ids.includes(id)).map((id) => ({ id, text: id === t.odd ? t.scene.b : t.scene.a }))
      : [],
  };
  if (["count", "act", "close", "pick"].includes(s.phase)) Object.assign(out.turn, { twist: t.twist, order: t.order });
  if (s.phase === "pick" || s.phase === "up") {
    const all = ballots(s).filter((b) => isOn(s, b.dev));
    out.turn.ballots = ballots(s, dev?.id ?? "").map((b) => ({ b: b.b, who: b.who, crew: b.crew, pick: t.votes[b.b]?.pick ?? null }));
    out.turn.voted = all.filter((b) => t.votes[b.b]).length;
    out.turn.voters = all.length;
  }
  if (s.phase === "reveal") {
    Object.assign(out.turn, { a: t.scene.a, b: t.scene.b, tell: t.scene.tell, twist: t.twist, out: t.out, last: champion(s) !== null });
  }
  return out;
}
