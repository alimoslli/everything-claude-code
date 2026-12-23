import { describe, expect, test } from "vitest";
import * as g from "../src/engine.js";
import { PACKS, SPAN } from "../src/cards.js";

const HOST = "host";
const NAMES = Array.from({ length: 24 }, (_, i) => `Player${i + 1}`);
/** A room where everybody has a phone. Phone k0 is the host's. */
function room(n, seed = 7) {
  let s = g.create(seed, 0, HOST);
  const keys = [HOST, ...Array.from({ length: n - 1 }, (_, i) => `k${i + 1}`)];
  const r = {
    now: 0,
    keys,
    get s() { return s; },
    clock(ms = 0) { r.now += ms; s = g.step(s, g.CLOCK, { t: "tick" }, r.now).state; },
    online(list) { s = g.step(s, g.CLOCK, { t: "presence", keys: list }, r.now).state; },
    say(key, m) { const x = g.step(s, key, m, r.now); s = x.state; return x.error; },
    ok(key, m) { const e = r.say(key, m); if (e) throw new Error(`${key} ${JSON.stringify(m)}: ${e}`); },
    view: (key) => g.view(s, key),
    edit(f) { s = structuredClone(s); f(s); },
  };
  r.online(keys);
  keys.forEach((k, i) => r.ok(k, { t: "join", name: NAMES[i] }));
  return r;
}
const teamOf = (r, key) => r.view(key).me.team;
const up = (r) => r.keys.filter((k) => teamOf(r, k) === r.s.turn.team);
const rivals = (r) => r.keys.filter((k) => teamOf(r, k) !== r.s.turn.team);
function burnAll(r, pick = [0, 1, 2]) {
  for (const k of rivals(r)) for (const i of pick) r.ok(k, { t: "burn", i });
  r.clock(g.T.burn);
}
function toShout(r, pick) {
  burnAll(r, pick);
  r.ok(up(r)[0], { t: "go" });
  r.clock(g.T.count);
  expect(r.s.phase).toBe("shout");
}

describe("teams", () => {
  test("pairs fill up two by two, and shuffle keeps them even", () => {
    const r = room(8);
    const sizes = () => r.view(HOST).teams.map((t) => r.s.players.filter((p) => p.team === t.id).length);
    expect(sizes()).toEqual([2, 2, 2, 2]);
    r.ok(HOST, { t: "shuffle" });
    expect(sizes()).toEqual([2, 2, 2, 2]);
  });
  test("an odd one out makes a three", () => {
    const r = room(7);
    r.ok(HOST, { t: "start" });
    expect(r.s.order.map((t) => r.s.players.filter((p) => p.team === t).length).sort()).toEqual([2, 2, 3]);
  });
  test("two or three people still get two teams", () => {
    for (const n of [2, 3]) {
      const r = room(n);
      r.ok(HOST, { t: "start" });
      expect(r.s.order).toHaveLength(2);
    }
  });
  test("twenty people are ten pairs, and nobody is ever left out", () => {
    const sizes = (r) => r.view(HOST).teams.map((t) => r.s.players.filter((p) => p.team === t.id).length).sort();
    expect(sizes(room(20))).toEqual(Array(10).fill(2));
    for (let n = 4; n <= 24; n++) {
      const r = room(n);
      r.ok(HOST, { t: "shuffle" });
      r.ok(HOST, { t: "start" });
      const got = sizes(r);
      expect(got.reduce((a, b) => a + b)).toBe(n);
      expect(got).toHaveLength(Math.min(10, Math.floor(n / 2)));
      expect(got[0]).toBe(2);
      expect(got.at(-1)).toBeLessThan(4);
    }
  });
  test("two big teams, for people who like it loud", () => {
    const r = room(9);
    r.ok(HOST, { t: "set", split: 2 });
    expect(r.view(HOST).teams).toHaveLength(2);
    const sizes = r.view(HOST).teams.map((t) => r.s.players.filter((p) => p.team === t.id).length);
    expect(sizes.sort()).toEqual([4, 5]);
  });
  test("moving somebody leaves nobody on their own for long", () => {
    const r = room(6);
    const p = r.s.players[0];
    const other = r.view(HOST).teams.find((t) => t.id !== p.team).id;
    r.ok(HOST, { t: "team", id: p.id, team: other });
    r.ok(HOST, { t: "start" });
    expect(r.s.order.every((t) => r.s.players.filter((x) => x.team === t).length >= 2)).toBe(true);
  });
  test("only the host changes the teams, only you change yours", () => {
    const r = room(6);
    expect(r.say("k1", { t: "set", split: 2 })).toMatch(/host/);
    expect(r.say("k1", { t: "team", id: r.s.players[0].id, team: r.s.labels[1] })).toMatch(/not your player/);
  });
  test("a name can only be used once, but a lost phone gets its seat back", () => {
    const r = room(4);
    r.online([...r.keys, "new"]);
    expect(r.say("new", { t: "join", name: "player2" })).toMatch(/already playing/);
    r.online([HOST, "k2", "k3", "new"]);
    // It might be another person with the same name, so it asks first.
    expect(r.say("new", { t: "join", name: "Player2" })).toMatch(/already in the game/);
    r.ok("new", { t: "join", name: "Player2", same: true });
    expect(r.s.players).toHaveLength(4);
    expect(r.view("new").me.ids).toEqual(r.s.players.filter((p) => p.name === "Player2").map((p) => p.id));
  });
});

describe("burning", () => {
  test("the team that is up never sees the card before the clock starts", () => {
    const r = room(6);
    r.ok(HOST, { t: "start" });
    const secret = r.s.turn.card;
    const check = () => {
      for (const k of up(r)) {
        const text = JSON.stringify(r.view(k));
        expect(text).not.toContain(secret.t);
        for (const a of secret.a) expect(text).not.toContain(JSON.stringify(a));
      }
    };
    check();
    burnAll(r);
    expect(r.s.phase).toBe("ready");
    check();
    r.ok(up(r)[0], { t: "go" });
    check();
  });
  test("while shouting they get the topic, but no answers and no warning", () => {
    const r = room(6);
    r.ok(HOST, { t: "start" });
    toShout(r);
    const v = r.view(up(r)[0]);
    expect(v.turn.topic).toBe(r.s.turn.card.t);
    expect(v.turn.answers).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('"hot":true');
    expect(r.view(rivals(r)[0]).turn.answers.filter((a) => a.hot)).toHaveLength(3);
  });
  test("three each, the three most picked burn, first picked wins a tie", () => {
    const r = room(8);
    r.ok(HOST, { t: "start" });
    const [a, b, c] = rivals(r);
    for (const i of [0, 1, 2]) { r.now += 10; r.ok(a, { t: "burn", i }); }
    expect(r.say(a, { t: "burn", i: 3 })).toMatch(/Three traps only/);
    for (const i of [5, 1, 7]) { r.now += 10; r.ok(b, { t: "burn", i }); }
    for (const i of [7, 5, 9]) { r.now += 10; r.ok(c, { t: "burn", i }); }
    r.clock(g.T.burn);
    // 1, 5 and 7 have two fingers each.
    expect([...r.s.turn.burned].sort()).toEqual([1, 5, 7]);
  });
  test("it moves on as soon as every phone has picked", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    r.clock(g.T.burnMin);
    for (const k of rivals(r)) for (const i of [0, 1, 2]) r.ok(k, { t: "burn", i });
    r.clock(g.T.settle);
    expect(r.s.phase).toBe("ready");
  });
  test("nobody picks: three burn anyway, and nobody gets the credit", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    r.clock(g.T.burn);
    expect(new Set(r.s.turn.burned).size).toBe(3);
    r.ok(up(r)[0], { t: "go" });
    r.clock(g.T.count);
    r.ok(rivals(r)[0], { t: "hit", i: r.s.turn.burned[0] });
    expect(r.view(HOST).turn.said[0].by).toEqual([]);
  });
  test("the team that is up can't burn, tap or swap", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const k = up(r)[0];
    r.ok(k, { t: "burn", i: 0 });
    r.ok(k, { t: "swap" });
    expect(r.s.turn.picks).toEqual({});
    expect(r.s.turn.swapped).toBe(false);
    toShout(r);
    r.ok(k, { t: "hit", i: 5 });
    expect(r.s.turn.said).toEqual([]);
  });
  test("a bad card can be changed once", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const first = r.s.turn.card.id;
    r.ok(rivals(r)[0], { t: "swap" });
    expect(r.s.turn.card.id).not.toBe(first);
    expect(r.say(rivals(r)[0], { t: "swap" })).toMatch(/once/);
  });
});

describe("shouting", () => {
  test("a good answer is a point, a trap is a point for whoever set it, and the clock keeps running", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    toShout(r);
    const end = r.s.until;
    const [team, k] = [r.s.turn.team, rivals(r)[0]];
    const other = teamOf(r, k);
    r.ok(k, { t: "hit", i: 5 });
    r.ok(k, { t: "hit", i: 6 });
    r.ok(k, { t: "hit", i: 0 });
    expect(r.s.until).toBe(end);
    r.clock(g.T.shout);
    expect(r.view(HOST).turn).toMatchObject({ gain: 2, good: 2, booms: 1, gains: { [team]: 2, [other]: 1 } });
    r.ok(HOST, { t: "next" });
    expect(r.s.score).toEqual({ [team]: 2, [other]: 1 });
  });
  test("two teams on the same trap both score, once each, and a random trap pays nobody", () => {
    const r = room(8);
    r.ok(HOST, { t: "start" });
    const [team, others] = [r.s.turn.team, r.s.order.filter((t) => t !== r.s.turn.team)];
    const of = (t) => rivals(r).filter((k) => teamOf(r, k) === t);
    // Both phones of the first pair and one of the second are on 0. Nobody touches the rest.
    for (const k of [...of(others[0]), of(others[1])[0]]) r.ok(k, { t: "burn", i: 0 });
    r.clock(g.T.burn);
    r.ok(up(r)[0], { t: "go" });
    r.clock(g.T.count);
    for (const i of r.s.turn.burned) r.ok(rivals(r)[0], { t: "hit", i });
    r.clock(g.T.shout);
    expect(r.view(HOST).turn.gains).toEqual({ [team]: 0, [others[0]]: 1, [others[1]]: 1 });
    // It wasn't said after all: their point goes too.
    r.ok(HOST, { t: "fix", i: 0, on: false });
    expect(r.view(HOST).turn.gains).toEqual({ [team]: 0 });
  });
  test("no room to swap seats: a trap takes seven seconds instead", () => {
    const r = room(4);
    expect(r.say("k1", { t: "set", seats: false })).toMatch(/host/);
    r.ok(HOST, { t: "set", seats: false });
    r.ok(HOST, { t: "start" });
    toShout(r);
    const end = r.s.until;
    r.ok(rivals(r)[0], { t: "hit", i: 0 });
    expect(r.s.until).toBe(end - 7000);
  });
  test("two phones tapping the same answer count once", () => {
    const r = room(6);
    r.ok(HOST, { t: "start" });
    toShout(r);
    const end = r.s.until;
    const [a, b] = rivals(r);
    r.ok(a, { t: "hit", i: 1 });
    r.ok(b, { t: "hit", i: 1 });
    expect(r.s.turn.said).toHaveLength(1);
    expect(r.s.until).toBe(end);
  });
  test("a slip can be taken back by the same phone, and the lost seconds come back", () => {
    const r = room(6);
    r.ok(HOST, { t: "set", seats: false });
    r.ok(HOST, { t: "start" });
    toShout(r);
    const end = r.s.until;
    const [a, b] = rivals(r);
    r.ok(a, { t: "hit", i: 1 });
    r.say(b, { t: "undo" });
    expect(r.s.turn.said).toHaveLength(1);
    r.ok(a, { t: "undo" });
    expect(r.s.turn.said).toEqual([]);
    expect(r.s.until).toBe(end);
    r.ok(a, { t: "hit", i: 1 });
    r.now += g.T.undo + 1;
    expect(r.say(a, { t: "undo" })).toMatch(/Too late/);
  });
  test("a slip that ends the turn can be taken back too, with the time that was left", () => {
    const r = room(4);
    r.ok(HOST, { t: "set", seats: false });
    r.ok(HOST, { t: "start" });
    toShout(r);
    const [a, b] = rivals(r);
    r.ok(a, { t: "hit", i: 0 });
    r.clock(g.T.shout - g.T.boom - 5000);
    r.ok(a, { t: "hit", i: 1 });
    expect(r.s.phase).toBe("check");
    expect(r.view(a).turn.ended.i).toBe(1);
    expect(r.view(b).turn.ended).toBeUndefined();
    r.now += 1000;
    r.ok(b, { t: "undo", i: 1 });
    expect(r.s.phase).toBe("check");
    r.ok(a, { t: "undo", i: 1 });
    expect(r.s.phase).toBe("shout");
    expect(r.s.until - r.now).toBe(5000);
    expect(r.s.turn.said.map((h) => h.i)).toEqual([0]);
  });
  test("tapping twice on a slow line does one thing, not the opposite", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const [a] = rivals(r);
    const { n } = r.view(a).turn;
    r.ok(a, { t: "burn", i: 3, on: true, n });
    r.ok(a, { t: "burn", i: 3, on: true, n });
    expect(r.view(a).turn.answers.filter((x) => x.mine).map((x) => x.i)).toEqual([3]);
    // Somebody swapped the card: a pick meant for the old one is dropped.
    r.ok(a, { t: "swap" });
    r.ok(a, { t: "burn", i: 4, on: true, n });
    expect(r.view(a).turn.answers.filter((x) => x.mine)).toEqual([]);
    toShout(r);
    r.ok(a, { t: "hit", i: 5 });
    r.ok(a, { t: "hit", i: 6 });
    r.ok(a, { t: "undo", i: 6 });
    r.ok(a, { t: "undo", i: 6 });
    expect(r.s.turn.said.map((h) => h.i)).toEqual([5]);
  });
  test("taking a pick back gives the whole clock back", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const end = r.s.until;
    r.clock(8000);
    for (const k of rivals(r)) for (const i of [0, 1, 2]) r.ok(k, { t: "burn", i });
    expect(r.s.until).toBe(r.now + g.T.settle);
    r.ok(rivals(r)[0], { t: "burn", i: 2, on: false });
    expect(r.s.until).toBe(end);
  });
  test("a trap that costs more than is left ends the turn", () => {
    const r = room(4);
    r.ok(HOST, { t: "set", seats: false });
    r.ok(HOST, { t: "start" });
    toShout(r);
    r.clock(g.T.shout - 6000);
    r.ok(rivals(r)[0], { t: "hit", i: 0 });
    expect(r.s.phase).toBe("check");
  });
  test("all ten said ends it early", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    toShout(r);
    for (let i = 0; i < 10; i++) r.ok(rivals(r)[0], { t: "hit", i });
    r.clock(1000);
    expect(r.s.phase).toBe("check");
    expect(r.view(HOST).turn.gain).toBe(7);
  });
  test("after the bell anybody can fix a missed answer, and it is never counted twice", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    toShout(r);
    r.clock(g.T.shout);
    r.ok(up(r)[0], { t: "fix", i: 8, on: true });
    r.ok(rivals(r)[0], { t: "fix", i: 8, on: true });
    expect(r.view(HOST).turn.gain).toBe(1);
    r.ok(rivals(r)[0], { t: "fix", i: 8, on: false });
    expect(r.view(HOST).turn.gain).toBe(0);
  });
  test("the last lap is worth double, for answers and for traps", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    expect(r.s.laps).toBe(5);
    r.edit((s) => { s.lap = 5; });
    toShout(r);
    r.ok(rivals(r)[0], { t: "hit", i: 5 });
    r.ok(rivals(r)[0], { t: "hit", i: 0 });
    r.clock(g.T.shout);
    expect(Object.values(r.view(HOST).turn.gains)).toEqual([2, 2]);
  });
});

describe("a whole game", () => {
  function play(r) {
    const cards = [];
    const turns = {};
    for (let guard = 0; r.s.phase !== "end" && guard < 60; guard++) {
      turns[r.s.turn.team] = (turns[r.s.turn.team] || 0) + 1;
      toShout(r, [3, 4, 5]);
      cards.push(r.s.turn.card);
      r.ok(rivals(r)[0], { t: "hit", i: guard % 3 });
      r.clock(80000);
      r.ok(HOST, { t: "next" });
    }
    return { cards, turns };
  }
  test("every team gets the same number of turns, and one lap shares one pack", () => {
    for (const [n, laps] of [[4, 5], [6, 4], [8, 3], [10, 3], [12, 2], [20, 2]]) {
      const r = room(n);
      r.ok(HOST, { t: "start" });
      const { cards, turns } = play(r);
      expect(new Set(Object.values(turns))).toEqual(new Set([laps]));
      expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
      for (let i = 0; i < cards.length; i += n / 2) expect(new Set(cards.slice(i, i + n / 2).map((c) => c.pack)).size).toBe(1);
      expect(r.s.phase).toBe("end");
      expect(r.s.end.winners.length).toBeGreaterThan(0);
    }
  });
  test("the next night skips every card anybody at the table has seen", () => {
    let seen = "";
    const met = new Set();
    let repeats = 0;
    for (let night = 0; night < 5; night++) {
      const r = room(6, 100 + night);
      r.online([...r.keys, "x"]);
      r.ok("x", { t: "join", name: "Traveller", seen });
      r.keys.push("x");
      r.ok(HOST, { t: "start" });
      for (const c of play(r).cards) { if (met.has(c.id)) repeats++; met.add(c.id); }
      seen = r.view("x").seen;
    }
    expect(repeats).toBe(0);
  });
  test("when every card has been seen the game still goes on", () => {
    const r = room(4);
    r.edit((s) => { s.seen = `${s.seen.split(".")[0]}.${"ff".repeat((PACKS.length * SPAN) / 8)}`; });
    r.ok(HOST, { t: "start" });
    expect(play(r).cards).toHaveLength(10);
  });
  test("again goes back to the lobby with the same teams and no score", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    play(r);
    r.ok(HOST, { t: "again" });
    expect(r.s.phase).toBe("lobby");
    expect(r.view("k1").teams.every((t) => t.score === 0)).toBe(true);
  });
});

describe("people come and go", () => {
  test("when every rival phone drops, the host's phone stands in", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    if (teamOf(r, HOST) !== r.s.turn.team) r.edit((s) => { s.at = 1; s.turn.team = s.order.find((t) => t === teamOf(r, HOST)); });
    r.online(up(r));
    const v = r.view(HOST);
    expect(v.turn.judge).toBe(true);
    expect(v.turn.pass).toBe(r.s.order.find((t) => t !== r.s.turn.team));
    expect(v.until).toBe(null);
    // Nothing to see, and nothing to press, until that team has the phone.
    expect(v.turn.answers ?? v.turn.topic).toBeUndefined();
    r.ok(HOST, { t: "burn", i: 0 });
    expect(r.s.turn.picks).toEqual({});
    r.ok(HOST, { t: "took" });
    for (const i of [0, 1, 2]) r.ok(HOST, { t: "burn", i });
    r.ok(HOST, { t: "done" });
    expect(r.s.phase).toBe("ready");
  });
  test("losing the last rival phone never shows the playing team the answers", () => {
    for (const when of ["ready", "count", "shout"]) {
      const r = room(4);
      r.ok(HOST, { t: "start" });
      burnAll(r);
      if (when !== "ready") r.ok(up(r)[0], { t: "go" });
      if (when === "shout") r.clock(g.T.count);
      expect(r.s.phase).toBe(when);
      const [secret, team, all] = [r.s.turn.card, up(r), r.keys];
      r.online(team);
      for (const k of team) for (const a of secret.a) expect(JSON.stringify(r.view(k))).not.toContain(JSON.stringify(a));
      const boss = team.find((k) => r.view(k).me.host);
      // Handing the phone over is offered. Until then they just play on.
      expect(r.view(boss).turn).toMatchObject({ pass: expect.any(String), judge: false });
      if (when === "shout") expect(r.view(boss).turn.topic).toBe(secret.t);
      r.ok(boss, { t: "took" });
      expect(r.view(boss).turn.answers).toHaveLength(10);
      // The rivals are back, so the phone goes back to its own team.
      r.online(all);
      expect(r.view(boss).turn.answers).toBeUndefined();
    }
  });
  test("late friends squeeze in, and the next game gives everybody a pair", () => {
    const r = room(12);
    r.ok(HOST, { t: "start" });
    r.keys.push(...Array.from({ length: 6 }, (_, i) => `late${i}`));
    r.online(r.keys);
    for (let i = 0; i < 6; i++) r.ok(`late${i}`, { t: "join", name: `Late${i}` });
    r.ok(HOST, { t: "stop" });
    if (r.s.phase === "end") r.ok(HOST, { t: "again" });
    r.ok(HOST, { t: "shuffle" });
    r.ok(HOST, { t: "start" });
    expect(r.s.order).toHaveLength(9);
    expect(r.s.laps).toBe(2);
  });
  test("four people and six late friends come back to real pairs", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    r.keys.push(...Array.from({ length: 6 }, (_, i) => `late${i}`));
    r.online(r.keys);
    for (let i = 0; i < 6; i++) r.ok(`late${i}`, { t: "join", name: `Late${i}` });
    r.ok(HOST, { t: "stop" });
    if (r.s.phase === "end") r.ok(HOST, { t: "again" });
    expect(r.view(HOST).teams.map((t) => r.s.players.filter((p) => p.team === t.id).length)).toEqual([2, 2, 2, 2, 2]);
  });
  test("adding a friend whose battery died doesn't move your phone to their team", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const [friend] = up(r);
    const [dead] = rivals(r).filter((k) => k !== HOST);
    const [team, name] = [teamOf(r, friend), r.s.players.find((p) => r.view(dead).me.ids.includes(p.id)).name];
    r.online(r.keys.filter((k) => k !== dead));
    r.ok(friend, { t: "join", name, same: true });
    expect(teamOf(r, friend)).toBe(team);
    expect(r.view(friend).turn.judge).toBe(false);
    // Charged again: they get their seat back although the friend's phone is on.
    r.online(r.keys);
    r.ok(dead, { t: "join", name, same: true });
    expect(r.view(dead).me.ids).toHaveLength(1);
    expect(r.view(friend).me.ids).toHaveLength(1);
    expect(r.s.players).toHaveLength(4);
  });
  test("the host's old phone wakes up without a seat and blocks nobody", () => {
    const r = room(4);
    r.online(["k1", "k2", "k3", "new"]);
    r.ok("new", { t: "join", name: "Player1", same: true });
    expect(r.view("new").me.host).toBe(true);
    r.online([...r.keys, "new"]);
    expect(r.view("new").me.host).toBe(true);
    r.ok("new", { t: "start" });
    expect(r.s.phase).toBe("burn");
  });
  test("a team that went for a smoke can be skipped", () => {
    const r = room(6);
    r.ok(HOST, { t: "start" });
    const [was, k] = [r.s.turn.team, r.keys.find((x) => !r.view(x).me.host)];
    expect(r.say(k, { t: "skip" })).toMatch(/host/);
    r.ok(HOST, { t: "skip" });
    expect(r.s.turn.team).not.toBe(was);
    expect(r.s.phase).toBe("burn");
  });
  test("when the other team goes home, the scores still get their ending", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    toShout(r);
    r.ok(rivals(r)[0], { t: "hit", i: 5 });
    r.clock(g.T.shout);
    const won = r.s.turn.team;
    for (const p of r.s.players.filter((x) => x.team === won)) r.ok(HOST, { t: "leave", id: p.id });
    expect(r.s.phase).toBe("end");
    expect(r.s.end.winners).toEqual([won]);
  });
  test("they come back, and the clock comes back with them", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    const all = r.keys;
    r.online(up(r));
    expect(r.s.until).toBe(null);
    r.online(all);
    expect(r.s.until).toBe(r.now + g.T.burn);
  });
  test("the host leaves and somebody else can move the game on", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    toShout(r);
    r.clock(g.T.shout);
    r.online(["k1", "k2", "k3"]);
    expect(r.keys.slice(1).filter((k) => r.view(k).me.host)).toHaveLength(1);
    r.now += 11000;
    r.ok("k3", { t: "next" });
    expect(r.s.phase).toBe("burn");
  });
  test("a whole team leaves in the middle and the rest play on", () => {
    const r = room(6);
    r.ok(HOST, { t: "start" });
    const gone = r.s.turn.team;
    for (const p of r.s.players.filter((x) => x.team === gone)) r.ok(HOST, { t: "leave", id: p.id });
    expect(r.s.order).toHaveLength(2);
    expect(r.s.turn.team).not.toBe(gone);
    expect(r.s.phase).toBe("burn");
    for (const p of r.s.players.filter((x) => x.team === r.s.turn.team)) r.ok(HOST, { t: "leave", id: p.id });
    expect(r.s.phase).toBe("lobby");
  });
  test("a teammate without a phone doesn't let the phone peek", () => {
    const r = room(4);
    r.ok("k1", { t: "join", name: "Teta" });
    r.ok(HOST, { t: "start" });
    for (const k of up(r)) expect(r.view(k).turn.judge).toBe(false);
  });
  test("somebody watching sees no answers", () => {
    const r = room(4);
    r.ok(HOST, { t: "start" });
    r.online([...r.keys, "tv"]);
    expect(r.view("tv").turn.judge).toBe(false);
    expect(r.view("tv").turn.answers).toBeUndefined();
  });
});

describe("one phone", () => {
  test("no names, just teams, handed round", () => {
    let s = g.create(3, 0, "me", true);
    const go = (m, now = 0) => { const x = g.step(s, "me", m, now); if (x.error) throw new Error(x.error); s = x.state; };
    s = g.step(s, g.CLOCK, { t: "presence", keys: ["me"] }, 0).state;
    go({ t: "set", n: 3 });
    go({ t: "start" });
    let v = g.view(s, "me");
    expect(v.teams).toHaveLength(3);
    expect(v.turn).toMatchObject({ judge: true, team: v.teams[0].id, pass: v.teams[1].id });
    expect(v.until).toBe(null);
    expect(v.turn.answers).toBeUndefined();
    go({ t: "took" });
    expect(g.step(s, "me", { t: "done" }, 0).error).toMatch(/3 traps first/);
    for (const i of [0, 1, 2]) go({ t: "burn", i });
    go({ t: "done" });
    go({ t: "go" });
    s = g.step(s, g.CLOCK, { t: "tick" }, g.T.count).state;
    go({ t: "hit", i: 1 }, g.T.count + 10);
    expect(g.view(s, "me").turn.said[0].by).toEqual([{ team: v.teams[1].id, name: null }]);
    expect(s.turn.ms).toBe(g.T.shout);
  });
});

describe("nothing breaks it", () => {
  test("random phones doing random things", () => {
    const seen = new Set();
    for (let seed = 1; seed <= 80; seed++) {
      let x = seed * 7919;
      const rnd = (n) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; };
      const r = room(2 + rnd(18), seed);
      if (!rnd(3)) r.say(HOST, { t: "set", split: 2 });
      if (!rnd(3)) r.say(HOST, { t: "set", seats: false });
      for (let n = 0; n < 260; n++) {
        const k = r.keys[rnd(r.keys.length)];
        const moves = [
          { t: "start" }, { t: "burn", i: rnd(12) }, { t: "burn", i: rnd(10) }, { t: "go" }, { t: "go" }, { t: "hit", i: rnd(11) }, { t: "hit", i: rnd(10) },
          { t: "undo" }, { t: "fix", i: rnd(10), on: rnd(2) === 1 }, { t: "next" }, { t: "next" }, { t: "swap" }, { t: "done" }, { t: "again" }, { t: "shuffle" },
          { t: "took" }, { t: "took" }, { t: "undo", i: rnd(10) }, { t: "burn", i: rnd(10), on: true, n: rnd(9) }, { t: "join", name: NAMES[rnd(24)], same: rnd(2) === 1 },
        ];
        if (!rnd(60)) moves.push(...Array(20).fill({ t: "leave", id: `p${1 + rnd(20)}` }));
        if (!rnd(90)) moves.push(...Array(20).fill({ t: "stop" }), ...Array(9).fill({ t: "skip" }));
        r.say(rnd(3) ? k : HOST, moves[rnd(moves.length)]);
        if (!rnd(4)) r.clock(rnd(30000));
        if (!rnd(12)) r.online(r.keys.filter(() => rnd(4)));
        seen.add(r.s.phase);
        const s = r.s;
        for (const key of r.keys) {
          const v = JSON.parse(JSON.stringify(r.view(key)));
          if (v.turn && !v.turn.judge && v.phase !== "check") {
            expect(v.turn.answers).toBeUndefined();
            if (v.phase !== "shout") expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.turn.card.a[4]));
          }
        }
        if (s.turn) {
          expect(s.laps).toBeGreaterThan(1);
          const c = r.view(HOST);
          if (c.phase === "check") expect(c.turn.next === null).toBe(c.turn.last);
          expect(s.order).toContain(s.turn.team);
          expect(s.order[s.at]).toBe(s.turn.team);
          expect(new Set(s.turn.said.map((h) => h.i)).size).toBe(s.turn.said.length);
          if (["ready", "count", "shout", "check"].includes(s.phase)) expect(new Set(s.turn.burned).size).toBe(3);
        }
        for (const p of s.players) if (s.phase !== "lobby") expect(s.order).toContain(p.team);
      }
    }
    expect([...seen].sort()).toEqual(["burn", "check", "count", "end", "lobby", "ready", "shout"]);
  }, 60000);
});
