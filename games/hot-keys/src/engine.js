/**
 * The whole game, as pure functions of (state, message, time). The room server
 * runs it for a table full of phones; the browser runs the very same file when
 * one phone gets passed around.
 *
 * Teams of two. Only the one holding the keys can talk: say an answer, hear the
 * ding, throw the keys. The other teams saw the answers first and trapped three.
 * Hit a trap and you swap seats while the clock runs.
 *
 * In here a trapped answer is a "burned" one, because that is how it looks.
 */
import { PACKS, SPAN, VERSION } from "./cards.js";

/** Not a possible device key, so no phone can ever speak as the clock. */
export const CLOCK = "#clock";
export const TEAMS = ["gamal", "deek", "timsa7", "otta", "samaka", "batta", "boma", "a2rab", "feel", "homar", "arnab", "kaboria"];
export const MAX_PLAYERS = 24;
export const TRAPS = 3;
export const MOST_TEAMS = 10;

/** Milliseconds. Exported so the phones can show the same clocks. */
export const T = {
  burn: 20000,
  burnMin: 5000,
  settle: 1500,
  count: 3000,
  shout: 45000,
  /** What a trap costs when nobody can get up: in a car, or stuck in a booth. */
  boom: 7000,
  undo: 4000,
  anyoneNext: 10000,
};
/** Turns each team gets, by number of teams. Two from six teams up. */
const LAPS = { 2: 5, 3: 4, 4: 3, 5: 3 };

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

/* ------------------------------------------------ what has been played */

const BYTES = (PACKS.length * SPAN) / 8;
const HEAD = `${VERSION}.`;

/** Played cards as hex bits, small enough for every phone to carry around. */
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
const mark = (hex, i) => {
  const b = bits(hex);
  b[i >> 3] |= 1 << (i & 7);
  return hexOf(b);
};

/**
 * A card nobody at this table has ever seen, if the pack has one left. Failing
 * that, one from another pack. Failing that, one not played tonight.
 */
function draw(s, pack) {
  const pile = (p) => PACKS[p].cards.map((v, i) => ({ t: v[0], a: v.slice(1), pack: p, id: p * SPAN + i }));
  const seen = bits(s.seen);
  const used = bits(s.used);
  const every = PACKS.flatMap((_, p) => pile(p));
  let left = pile(pack).filter((c) => !has(seen, c.id) && !has(used, c.id));
  if (!left.length) left = every.filter((c) => !has(seen, c.id) && !has(used, c.id));
  if (!left.length) left = every.filter((c) => !has(used, c.id));
  if (!left.length) {
    s.used = hexOf(new Uint8Array(BYTES));
    left = every;
  }
  const got = pickOne(s, left);
  s.used = mark(s.used, got.id);
  return got;
}

/* ------------------------------------------------------ people and teams */

const deviceOf = (s, key) => s.devices.find((d) => d.key === key);
const byId = (s, id) => s.players.find((p) => p.id === id);
const mine = (s, key) => {
  const d = deviceOf(s, key);
  return d ? s.players.filter((p) => p.dev === d.id) : [];
};
const online = (s, p) => s.devices.find((d) => d.id === p.dev)?.on === true;
/** A phone plays for whoever joined on it first. Adding a friend never changes that. */
const owner = (s, dev) => s.players.find((p) => p.id === dev.main && p.dev === dev.id) ?? s.players.find((p) => p.dev === dev.id);
const ownerOf = (s, devId) => {
  const d = s.devices.find((x) => x.id === devId);
  return d && owner(s, d);
};
const membersOf = (s, team) => s.players.filter((p) => p.team === team);

export const isHost = (s, key) => s.host === key;
const runsIt = (s, key) => key === (s.acting ?? s.host);
/** Someone has to be able to press the buttons: the host, or else the first phone here. */
function elect(s) {
  const host = deviceOf(s, s.host);
  const here = host?.on && (s.one || owner(s, host));
  s.acting = here ? null : s.devices.find((d) => d.on && owner(s, d))?.key ?? null;
}

const pairs = (s) => s.set.split === "pairs";
/** Every team there is right now, in a fixed order. */
function teamsOf(s) {
  if (s.phase !== "lobby") return s.order;
  if (s.one) return s.labels.slice(0, s.set.n);
  if (pairs(s)) return s.labels.filter((t) => s.players.some((p) => p.team === t));
  return s.labels.slice(0, s.set.split);
}
const smallest = (s, list) => list.reduce((a, b) => (membersOf(s, b).length < membersOf(s, a).length ? b : a));

function dealTeams(s, order = s.players) {
  if (pairs(s)) {
    const k = Math.min(MOST_TEAMS, Math.max(1, Math.floor(order.length / 2)));
    // Two by two. Anybody left over makes a three, starting from the last pair.
    order.forEach((p, i) => (p.team = s.labels[i < k * 2 ? Math.floor(i / 2) : k - 1 - ((i - k * 2) % k)]));
  } else order.forEach((p, i) => (p.team = s.labels[i % s.set.split]));
}
/** Late friends squeezed into the pairs during a game. Afterwards, make real pairs again. */
function refit(s) {
  if (!pairs(s) || !s.labels.some((t) => membersOf(s, t).length > 3)) return false;
  dealTeams(s);
  return true;
}
/** Someone new: into a half empty pair, a new pair, or the smallest team. */
function seat(s, p) {
  if (s.phase !== "lobby") return void (p.team = smallest(s, s.order));
  if (!pairs(s)) return void (p.team = smallest(s, s.labels.slice(0, s.set.split)));
  const now = teamsOf(s).filter((t) => membersOf(s, t).some((x) => x !== p));
  p.team = now.find((t) => membersOf(s, t).length === 1)
    ?? (now.length < MOST_TEAMS ? s.labels.find((t) => !now.includes(t)) : smallest(s, now));
}
/** Two people left on their own become a pair. */
function pairUp(s) {
  if (!pairs(s) || s.phase !== "lobby") return;
  const alone = teamsOf(s).filter((t) => membersOf(s, t).length === 1);
  while (alone.length > 1) membersOf(s, alone.pop())[0].team = alone.shift();
}

const clean = (v, max) =>
  typeof v === "string"
    ? [...v.replace(/[\p{C}<>{}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("").trim()
    : "";
const cleanName = (v) => clean(v, 12);

/* --------------------------------------------------------------- one turn */

function go(s, phase, now, ms = null) {
  s.phase = phase;
  s.from = now;
  s.until = ms === null ? null : now + ms;
}

/** The phones holding the answers: every rival phone that is here. */
function judges(s) {
  const up = s.turn.team;
  return s.devices.filter((d) => {
    const p = d.on && owner(s, d);
    return p && p.team !== up;
  });
}
/** No rival phone here, so one phone gets handed to the next team instead. */
const passing = (s) => judges(s).length === 0;
const judging = (s, key) => (passing(s) ? runsIt(s, key) : judges(s).includes(deviceOf(s, key)));
/** ...and it shows nothing until that team says they have it. */
const holding = (s, key) => judging(s, key) && (!passing(s) || s.turn.held === deviceOf(s, key).id);
const holder = (s) => s.order[(s.order.indexOf(s.turn.team) + 1) % s.order.length];
const playsFor = (s, dev) => (passing(s) ? holder(s) : owner(s, dev)?.team);

const doubled = (s) => s.laps > 1 && s.lap === s.laps;

function newTurn(s, now) {
  const team = s.order[s.at];
  s.turn = { team, card: null, order: [], picks: {}, burned: [], said: [], swapped: false, held: null, ended: null, ms: T.shout };
  dealCard(s, now);
}

/** Rival phones race a clock. A phone being handed round takes its time. */
function openBurn(s, now) {
  go(s, "burn", now, passing(s) ? null : T.burn);
  s.turn.burnEnd = s.until;
}

/** Every team in a lap gets a card from the same pack. */
function dealCard(s, now) {
  const card = draw(s, s.packs[(s.lap - 1) % s.packs.length]);
  Object.assign(s.turn, { card, order: shuffled(s, card.a.map((_, i) => i)), picks: {}, burned: [], said: [], n: ++s.deals });
  openBurn(s, now);
}

/** The three with the most fingers on them. A tie goes to the one picked first. */
function lock(s, now) {
  const t = s.turn;
  const by = new Map();
  for (const v of Object.values(t.picks)) {
    for (const { i, at } of v.list) {
      const x = by.get(i) ?? { i, n: 0, at };
      by.set(i, { i, n: x.n + 1, at: Math.min(x.at, at) });
    }
  }
  const top = [...by.values()].sort((a, b) => b.n - a.n || a.at - b.at).map((x) => x.i);
  const rest = shuffled(s, t.order.filter((i) => !top.includes(i)));
  t.burned = [...top, ...rest].slice(0, TRAPS);
  go(s, "ready", now);
}

function checkPicks(s, now) {
  if (s.phase !== "burn" || passing(s)) return;
  const all = judges(s);
  // Someone took a pick back: they get the rest of the clock to choose again.
  if (!all.every((d) => s.turn.picks[d.id]?.list.length === TRAPS)) return void (s.until = s.turn.burnEnd);
  s.until = Math.min(s.until ?? Infinity, Math.max(now + T.settle, s.from + T.burnMin));
}

/** Phones and people came or went. Keep the turn that is running fair. */
function rebalance(s, now, was) {
  elect(s);
  if (!s.turn || !was || was.n !== s.turn.n) return;
  if (!passing(s)) s.turn.held = null;
  if (s.phase !== "burn") return;
  // The rivals' phones came back, or the last one dropped off.
  if (was.passing !== passing(s)) {
    s.turn.burnEnd = passing(s) ? null : now + T.burn;
    s.until = s.turn.burnEnd;
  }
  checkPicks(s, now);
}
const before = (s) => (s.turn ? { n: s.turn.n, passing: passing(s) } : null);

/** Whose finger was on answer i, by name. Nobody, if it was burned at random. */
const firedBy = (s, i) =>
  Object.entries(s.turn.picks)
    .filter(([, v]) => v.list.some((x) => x.i === i))
    .map(([dev, v]) => ({ team: v.team, name: v.pass ? null : ownerOf(s, dev)?.name ?? null }));

/** What this turn is worth to everybody, worked out fresh so a corrected tap just works. */
function tally(s) {
  const t = s.turn;
  const x = doubled(s) ? 2 : 1;
  const hot = t.said.filter((h) => t.burned.includes(h.i));
  const good = t.said.length - hot.length;
  const gains = { [t.team]: good * x };
  // A trap that worked is a point for every team that set it.
  for (const h of hot) for (const id of new Set(firedBy(s, h.i).map((b) => b.team))) {
    if (id !== t.team && s.order.includes(id)) gains[id] = (gains[id] || 0) + x;
  }
  return { good, booms: hot.length, gain: gains[t.team], gains };
}

/** Swapping seats takes its own time, so the clock only jumps if they can't. */
const cost = (s) => (s.set.seats ? 0 : T.boom);

/** When the clock runs out, given everything said so far. */
function setBell(s, now) {
  s.until = s.from + s.turn.ms - cost(s) * tally(s).booms;
  if (s.turn.said.length === s.turn.order.length) s.until = Math.min(s.until, now + 900);
}

function bank(s) {
  const t = s.turn;
  const r = tally(s);
  for (const [id, n] of Object.entries(r.gains)) s.score[id] = (s.score[id] || 0) + n;
  if (r.good > (s.best?.n ?? 0)) s.best = { team: t.team, n: r.good, topic: t.card.t };
  s.booms[t.team] = (s.booms[t.team] || 0) + r.booms;
  for (const [dev, v] of Object.entries(t.picks)) {
    const p = v.pass ? null : ownerOf(s, dev);
    if (p) p.fires += v.list.filter((x) => t.burned.includes(x.i) && t.said.some((h) => h.i === x.i)).length;
  }
  s.seen = mark(s.seen, t.card.id);
}

function nextTurn(s, now) {
  s.at += 1;
  if (s.at >= s.order.length) {
    s.at = 0;
    s.lap += 1;
  }
  if (s.lap > s.laps) return finish(s, now);
  newTurn(s, now);
}

/* -------------------------------------------------------- start and finish */

function resetGame(s) {
  Object.assign(s, { lap: 1, at: 0, score: {}, booms: {}, best: null, end: null, turn: null });
  for (const p of s.players) p.fires = 0;
}

function finish(s, now) {
  const table = s.order.map((id) => ({ id, score: s.score[id] || 0 })).sort((a, b) => b.score - a.score);
  const top = table.filter((x) => x.score === table[0]?.score && x.score > 0).map((x) => x.id);
  const fire = [...s.players].sort((a, b) => b.fires - a.fires)[0];
  const burnt = s.order.map((id) => ({ id, n: s.booms[id] || 0 })).sort((a, b) => b.n - a.n)[0];
  s.end = {
    winners: top,
    best: s.best,
    fire: fire && fire.fires > 1 ? { id: fire.id, n: fire.fires } : null,
    burnt: burnt && burnt.n > 1 ? burnt : null,
  };
  s.turn = null;
  go(s, "end", now);
}

function toLobby(s, now, note = "") {
  resetGame(s);
  s.note = note;
  go(s, "lobby", now);
  if (!s.one && !refit(s)) pairUp(s);
}

/** Everything that happens because time passed. */
function advance(s, now) {
  while (s.until !== null && now >= s.until) {
    if (s.phase === "burn") lock(s, now);
    else if (s.phase === "count") go(s, "shout", now, s.turn.ms);
    else if (s.phase === "shout") go(s, "check", now);
    else s.until = null;
  }
}

/* -------------------------------------------------------------- messages */

/** Sent for a card that has already been swapped or played. */
const stale = (s, m) => Number.isInteger(m.n) && m.n !== s.turn.n;

const MOVES = {
  join(s, key, m) {
    if (s.one) return "This game is on one phone";
    const dev = deviceOf(s, key);
    const name = cleanName(m.name);
    if (!name) return "Type a name first";
    if (m.seen) s.seen = mergeSeen(s.seen, m.seen);
    const same = s.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (same) {
      const old = s.devices.find((d) => d.id === same.dev);
      if (old === dev) return;
      // A dead battery, a new phone, or a friend's phone they were added on.
      const guest = old && owner(s, old) !== same && !mine(s, key).length;
      if (online(s, same) && !guest) return `${same.name} is already playing. Add a letter to your name.`;
      // It could also be somebody else with the same name, so ask.
      if (m.same !== true) return { error: `${same.name} is already in the game`, ask: same.name };
      same.dev = dev.id;
      dev.main ??= same.id;
      if (old?.main === same.id) old.main = null;
      if (old?.key === s.host && !owner(s, old)) s.host = key;
      return;
    }
    if (s.players.length >= MAX_PLAYERS) return `That's ${MAX_PLAYERS} people, the game is full`;
    const p = { id: `p${++s.ids}`, name, team: null, dev: dev.id, fires: 0 };
    s.players.push(p);
    dev.main ??= p.id;
    seat(s, p);
  },
  rename(s, key, m) {
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    const name = cleanName(m.name);
    if (!name) return "Type a name first";
    if (s.players.some((x) => x !== p && x.name.toLowerCase() === name.toLowerCase())) return `${name} is taken`;
    p.name = name;
  },
  /** Move to a team, or start a new one. */
  team(s, key, m) {
    if (s.phase !== "lobby") return "Teams are set until this game ends";
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    const list = teamsOf(s);
    if (m.team === "new" && pairs(s)) {
      if (list.length >= MOST_TEAMS) return `${MOST_TEAMS} teams is the most`;
      const free = s.labels.find((t) => !list.includes(t));
      p.team = free;
      return;
    }
    if (!list.includes(m.team)) return "No such team";
    if (m.team === p.team) return;
    if (pairs(s) && membersOf(s, m.team).length >= 3) return "That team is full";
    p.team = m.team;
  },
  leave(s, key, m, now) {
    const p = byId(s, m.id);
    if (!p || !(mine(s, key).includes(p) || runsIt(s, key))) return "That's not your player";
    s.players = s.players.filter((x) => x !== p);
    for (const d of s.devices) if (d.main === p.id) d.main = null;
    if (s.phase === "lobby") return void pairUp(s);
    if (s.phase === "end" || membersOf(s, p.team).length) return;
    dropTeam(s, p.team, now);
  },
  shuffle(s, key) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "lobby") return "Teams are set until this game ends";
    s.labels = shuffled(s, s.labels);
    if (!s.one && !refit(s)) dealTeams(s, shuffled(s, s.players));
  },
  set(s, key, m) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "lobby") return "Change that before the game starts";
    if (s.one && Number.isInteger(m.n) && m.n >= 2 && m.n <= MOST_TEAMS) s.set.n = m.n;
    if (typeof m.seats === "boolean") s.set.seats = m.seats;
    if (m.split === "pairs" || m.split === 2) {
      s.note = "";
      s.set.split = m.split;
      dealTeams(s);
    }
  },
  start(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can start";
    if (s.phase !== "lobby") return;
    if (!s.one) {
      if (s.players.length < 2) return "You need at least one more person";
      if (pairs(s) && s.players.length < 4) s.players.forEach((p, i) => (p.team = s.labels[i % 2]));
      const alone = pairs(s) && s.players.length > 3 ? teamsOf(s).filter((t) => membersOf(s, t).length === 1) : [];
      // Odd number of people: the last one makes a pair into a three.
      if (alone.length === 1 && teamsOf(s).length > 2) membersOf(s, alone[0])[0].team = smallest(s, teamsOf(s).filter((t) => t !== alone[0]));
      const empty = teamsOf(s).find((t) => !membersOf(s, t).length);
      if (empty) return "Every team needs somebody in it";
      if (teamsOf(s).length < 2) return "You need two teams";
    }
    const list = teamsOf(s);
    s.note = "";
    s.laps = LAPS[list.length] ?? 2;
    s.order = shuffled(s, list);
    s.packs = shuffled(s, PACKS.map((_, i) => i));
    resetGame(s);
    newTurn(s, now);
  },
  /** "The phone is with us": only now does it show them the card. */
  took(s, key) {
    if (s.turn && s.phase !== "check" && passing(s) && judging(s, key)) s.turn.held = deviceOf(s, key).id;
  },
  burn(s, key, m, now) {
    if (s.phase !== "burn" || !holding(s, key) || stale(s, m)) return;
    const t = s.turn;
    if (!t.order.includes(m.i)) return;
    const dev = deviceOf(s, key);
    const mineNow = (t.picks[dev.id] ??= { team: null, pass: false, list: [] });
    Object.assign(mineNow, { team: playsFor(s, dev), pass: passing(s) });
    const at = mineNow.list.findIndex((x) => x.i === m.i);
    // Say what you want, so an impatient second tap doesn't undo the first.
    if (typeof m.on === "boolean" && m.on === at >= 0) return;
    if (at >= 0) mineNow.list.splice(at, 1);
    else if (mineNow.list.length >= TRAPS) return "Three traps only. Tap one to take it back.";
    else mineNow.list.push({ i: m.i, at: now });
    checkPicks(s, now);
  },
  /** One phone going round: the team holding it says when it's done. */
  done(s, key, _m, now) {
    if (s.phase !== "burn" || !passing(s) || !holding(s, key)) return;
    if (s.turn.picks[deviceOf(s, key).id]?.list.length !== TRAPS) return `Set ${TRAPS} traps first`;
    lock(s, now);
  },
  /** A card nobody gets. Once per turn, so it can't be fished with. */
  swap(s, key, _m, now) {
    if (s.phase !== "burn" || !holding(s, key)) return;
    if (s.turn.swapped) return "You can change a card once";
    dealCard(s, now);
    s.turn.swapped = true;
  },
  go(s, key, _m, now) {
    if (s.phase !== "ready") return;
    const p = owner(s, deviceOf(s, key));
    if (!passing(s) && p?.team !== s.turn.team && !runsIt(s, key)) return "They start when they're ready";
    go(s, "count", now, T.count);
  },
  hit(s, key, m, now) {
    if (s.phase !== "shout" || !holding(s, key) || stale(s, m)) return;
    const t = s.turn;
    if (!t.order.includes(m.i) || t.said.some((h) => h.i === m.i)) return;
    const dev = deviceOf(s, key).id;
    const left = s.until - now;
    t.said.push({ i: m.i, at: now, dev });
    setBell(s, now);
    // This tap ends the turn, so if it was a slip it has to be able to start again.
    if (s.until - now < 1000) t.ended = { i: m.i, dev, at: now, left };
  },
  /** A slip of the thumb. Only the phone that tapped can take it back, and only quickly. */
  undo(s, key, m, now) {
    const t = s.turn;
    if (!t || !["shout", "check"].includes(s.phase) || stale(s, m)) return;
    const dev = deviceOf(s, key).id;
    const at = t.said.findLastIndex((h) => h.dev === dev && (m.i === undefined || h.i === m.i));
    if (at < 0) return;
    if (now - t.said[at].at > T.undo) return "Too late. Fix it after the bell.";
    const { i } = t.said[at];
    if (s.phase === "check") {
      if (t.ended?.i !== i || t.ended.dev !== dev) return;
      t.said.splice(at, 1);
      s.phase = "shout";
      s.from = now + t.ended.left - t.ms + cost(s) * tally(s).booms;
      t.ended = null;
    } else t.said.splice(at, 1);
    setBell(s, now);
  },
  /** After the bell: something was missed, or tapped by mistake. */
  fix(s, key, m, now) {
    if (s.phase !== "check") return;
    if (stale(s, m)) return;
    if (!s.one && !mine(s, key).length && !runsIt(s, key)) return "Join the game first";
    const t = s.turn;
    if (!t.order.includes(m.i)) return;
    const at = t.said.findIndex((h) => h.i === m.i);
    if (m.on === true && at < 0) t.said.push({ i: m.i, at: now, dev: null });
    if (m.on === false && at >= 0) t.said.splice(at, 1);
  },
  next(s, key, _m, now) {
    if (s.phase !== "check") return;
    if (!runsIt(s, key) && now - s.from < T.anyoneNext) return "The host moves the game on";
    bank(s);
    nextTurn(s, now);
  },
  /** They went for a smoke. Nobody should watch a minute of silence. */
  skip(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (["burn", "ready"].includes(s.phase)) nextTurn(s, now);
  },
  stop(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can end the game";
    if (s.phase === "lobby" || s.phase === "end") return;
    if (s.phase === "check") bank(s);
    if (!Object.keys(s.score).length) return void toLobby(s, now);
    finish(s, now);
  },
  again(s, key, _m, now) {
    if (!runsIt(s, key)) return "Only the host can do that";
    if (s.phase !== "end") return;
    toLobby(s, now);
  },
};

/** A whole team went home. Carry on with whoever is left. */
function dropTeam(s, team, now) {
  const was = s.order.indexOf(team);
  if (was < 0) return;
  const up = s.turn?.team === team;
  if (s.order.length <= 2) {
    if (s.phase === "check") bank(s);
    // There was a game here, so it gets its ending.
    if (Object.values(s.score).some((n) => n > 0)) return finish(s, now);
    return toLobby(s, now, "Everybody else left, so the game stopped.");
  }
  s.order = s.order.filter((t) => t !== team);
  delete s.score[team];
  if (was < s.at) s.at -= 1;
  if (!up) return;
  s.at -= 1;
  nextTurn(s, now);
}

export function create(seed, now, hostKey, one = false) {
  const s = {
    v: 3,
    one,
    rnd: seed >>> 0,
    touched: now,
    host: hostKey,
    acting: null,
    ids: 0,
    deals: 0,
    devices: [],
    players: [],
    labels: TEAMS,
    order: [],
    packs: [],
    set: { split: "pairs", n: 2, seats: true },
    seen: hexOf(new Uint8Array(BYTES)),
    used: hexOf(new Uint8Array(BYTES)),
    phase: "lobby",
    from: now,
    until: null,
    note: "",
    laps: 0,
  };
  resetGame(s);
  s.labels = shuffled(s, TEAMS);
  return s;
}

function presence(s, keys, now) {
  const was = before(s);
  for (const key of keys) if (!deviceOf(s, key)) s.devices.push({ key, id: `d${++s.ids}`, on: false, main: null });
  for (const d of s.devices) d.on = keys.includes(d.key);
  rebalance(s, now, was);
}

export function step(state, key, msg, now) {
  const s = structuredClone(state);
  if (key === CLOCK) {
    if (msg.t === "presence" && Array.isArray(msg.keys)) presence(s, msg.keys, now);
    advance(s, now);
    return { state: s };
  }
  const act = Object.hasOwn(MOVES, msg.t) ? MOVES[msg.t] : null;
  if (!act) return { state, error: "Unknown move" };
  if (!deviceOf(s, key)) return { state, error: "Say hello first" };
  advance(s, now);
  const was = before(s);
  const no = act(s, key, msg, now);
  if (no) return typeof no === "string" ? { state, error: no } : { state, ...no };
  rebalance(s, now, was);
  advance(s, now);
  return { state: s };
}

export const nextWake = (s) => s.until;
export const here = (s) => s.devices.filter((d) => d.on).map((d) => d.key);

/** What one phone is allowed to know. */
export function view(s, key) {
  const dev = deviceOf(s, key);
  const ids = mine(s, key).map((p) => p.id);
  const t = s.turn;
  const list = teamsOf(s);
  const out = {
    phase: s.phase,
    from: s.from,
    until: s.until,
    one: s.one,
    note: s.note,
    set: s.set,
    lap: s.lap,
    laps: s.laps,
    double: !!t && doubled(s),
    teams: list.map((id) => ({ id, score: s.score[id] || 0 })),
    players: s.players.map((p) => ({ id: p.id, name: p.name, team: p.team, on: online(s, p), host: s.devices.some((d) => d.id === p.dev && runsIt(s, d.key) && owner(s, d) === p) })),
    me: { host: runsIt(s, key), ids, team: (dev && owner(s, dev)?.team) ?? null },
  };
  if (["lobby", "check", "end"].includes(s.phase)) out.seen = s.seen;
  if (s.phase === "end") out.end = s.end;
  if (!t) return out;

  // Only the burning waits for the phone to go round. After that a lost signal
  // changes nothing on screen: handing over is offered, never forced.
  const judge = s.phase === "burn" ? judging(s, key) : holding(s, key);
  const pass = passing(s) && judging(s, key);
  out.turn = {
    n: t.n,
    team: t.team,
    next: s.at + 1 < s.order.length ? s.order[s.at + 1] : s.lap < s.laps ? s.order[0] : null,
    judge,
    // This phone is standing in for a team that has none.
    pass: pass ? holder(s) : null,
    held: holding(s, key),
    pack: PACKS[t.card.pack].name,
    size: t.order.length,
    ms: t.ms,
  };
  const all = s.phase === "check";
  if (s.phase === "burn") {
    const js = judges(s);
    out.turn.ready = js.filter((d) => t.picks[d.id]?.list.length === TRAPS).length;
    out.turn.of = js.length;
    out.turn.swapped = t.swapped;
  }
  if (out.turn.held || all) {
    const heat = {};
    if (s.phase === "burn") for (const v of Object.values(t.picks)) for (const x of v.list) heat[x.i] = (heat[x.i] || 0) + 1;
    const picked = t.picks[dev?.id]?.list.map((x) => x.i) ?? [];
    out.turn.topic = t.card.t;
    out.turn.answers = t.order.map((i) => ({
      i,
      text: t.card.a[i],
      said: t.said.some((h) => h.i === i),
      hot: t.burned.includes(i),
      mine: picked.includes(i),
      heat: heat[i] || 0,
      ...(all ? { at: t.said.find((h) => h.i === i)?.at } : {}),
      ...(all && t.burned.includes(i) ? { by: firedBy(s, i) } : {}),
    }));
  } else if (s.phase === "shout") {
    out.turn.topic = t.card.t;
  }
  if (s.phase === "shout") {
    out.turn.said = t.said.map((h) => {
      const hot = t.burned.includes(h.i);
      return { i: h.i, text: t.card.a[h.i], hot, at: h.at, mine: h.dev === dev?.id, by: hot ? firedBy(s, h.i) : [] };
    });
  }
  if (all) {
    Object.assign(out.turn, tally(s));
    if (t.ended && t.ended.dev === dev?.id && t.said.some((h) => h.i === t.ended.i)) out.turn.ended = { i: t.ended.i, text: t.card.a[t.ended.i], at: t.ended.at };
    out.turn.last = s.lap === s.laps && s.at === s.order.length - 1;
  }
  return out;
}
