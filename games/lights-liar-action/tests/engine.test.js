import { describe, expect, it } from "vitest";
import { ACTIONS, CAIRO, LIKE, MOODS, REACT, ROOM, TABLE, TWISTS } from "../src/scenes.js";
import { CLOCK, CREWS, T, create, mergeSeen, nextWake, step, view } from "../src/engine.js";

const key = (i) => `phone${String(i).padStart(15, "0")}`;

/** A table of friends: `phones[i]` lists the names that live on phone i. */
class Table {
  constructor(phones, { seed = 1, set = {} } = {}) {
    this.now = 1_000_000;
    this.keys = phones.map((_, i) => key(i));
    this.s = create(seed, this.now, this.keys[0]);
    this.presence();
    phones.forEach((names, i) => names.forEach((name, j) => this.ok(i, { t: "join", name, face: i * 10 + j })));
    if (Object.keys(set).length) this.ok(0, { t: "set", ...set });
  }
  presence(on = this.keys) {
    this.s = step(this.s, CLOCK, { t: "presence", keys: on }, this.now).state;
  }
  send(i, msg) {
    const r = step(this.s, this.keys[i], msg, this.now);
    this.s = r.state;
    return r.error;
  }
  ok(i, msg) {
    expect(this.send(i, msg)).toBeUndefined();
  }
  /** Let the clock run to the next thing that happens by itself. */
  tick() {
    const w = nextWake(this.s);
    expect(w).not.toBeNull();
    this.now = Math.max(this.now, w);
    this.s = step(this.s, CLOCK, { t: "tick" }, this.now).state;
  }
  until(phase) {
    for (let i = 0; i < 9 && this.s.phase !== phase; i++) this.tick();
    expect(this.s.phase).toBe(phase);
  }
  view(i) {
    return view(this.s, this.keys[i]);
  }
  read() {
    this.keys.forEach((_, i) => {
      for (const m of this.view(i).turn?.mine ?? []) this.ok(i, { t: "got", id: m.id });
    });
    expect(this.s.phase).toBe("places");
  }
  toPick() {
    this.read();
    this.ok(0, { t: "action" });
    this.until("pick");
  }
  /** Everybody answers with pick(ballot). */
  vote(pick) {
    this.keys.forEach((_, i) => {
      if (this.s.phase !== "pick") return;
      for (const b of this.view(i).turn.ballots) {
        this.now += 5;
        this.ok(i, { t: "vote", b: b.b, pick: pick(b) });
      }
    });
  }
  wrong() {
    return this.s.turn.cast.find((id) => id !== this.s.turn.odd);
  }
  play(pick) {
    this.toPick();
    this.vote(pick);
    this.until("reveal");
  }
}
const people = (n) => Array.from({ length: n }, (_, i) => [`P${i}`]);

describe("getting people in", () => {
  it("splits a table into sensible crews by itself", () => {
    const sizes = (n) => {
      const t = new Table(people(n));
      return t.s.crews === 1 ? [n] : CREWS.slice(0, t.s.crews).map((c) => t.s.players.filter((p) => p.crew === c).length);
    };
    expect(sizes(4)).toEqual([4]);
    expect(sizes(5)).toEqual([5]);
    expect(sizes(6)).toEqual([3, 3]);
    expect(sizes(9)).toEqual([5, 4]);
    expect(sizes(13)).toEqual([5, 4, 4]);
    expect(sizes(20)).toEqual([5, 5, 5, 5]);
  });

  it("cleans names and refuses one that is taken", () => {
    const t = new Table([["  Omar  "], ["Sara"]]);
    expect(t.s.players[0].name).toBe("Omar");
    expect(t.send(1, { t: "join", name: "OMAR", face: 1 })).toMatch(/already playing/);
    expect(t.send(1, { t: "join", name: "  \u0000 ", face: 1 })).toMatch(/name/);
    t.ok(1, { t: "join", name: "<b>عمر عبد الرحمن الطويل", face: 1 });
    expect(t.s.players[2].name).not.toContain("<");
    expect([...t.s.players[2].name].length).toBeLessThanOrEqual(12);
  });

  it("gives your seat back on a new phone, but only if the old one is gone", () => {
    const t = new Table(people(4));
    t.keys.push(key(9));
    t.presence();
    expect(t.send(4, { t: "join", name: "P1", face: 1 })).toMatch(/already playing/);
    t.presence([key(0), key(2), key(3), key(9)]);
    t.ok(4, { t: "join", name: "P1", face: 1 });
    expect(t.s.players).toHaveLength(4);
    expect(t.view(4).me.ids).toEqual([t.s.players[1].id]);
  });

  it("only lets the host run things, and hands over when the host is gone", () => {
    const t = new Table(people(4));
    expect(t.send(1, { t: "start" })).toMatch(/host/);
    t.presence(t.keys.slice(1));
    expect(t.view(1).me.host).toBe(true);
    t.ok(1, { t: "start" });
    t.presence();
    expect(t.view(1).me.host).toBe(false);
    expect(t.view(0).me.host).toBe(true);
  });

  it("will not start with too few people or a crew of two", () => {
    expect(new Table(people(3)).send(0, { t: "start" })).toMatch(/at least 4/);
    const t = new Table(people(6));
    t.ok(0, { t: "crew", id: t.s.players[0].id, crew: "yellow" });
    expect(t.send(0, { t: "start" })).toMatch(/Blue has 2/);
  });
});

describe("one scene", () => {
  it("gives everyone on stage the same thing except one, and tells nobody", () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = new Table(people(12), { seed, set: { warm: false } });
      t.ok(0, { t: "start" });
      const texts = t.keys.flatMap((_, i) => t.view(i).turn.mine.map((m) => m.text));
      const count = {};
      texts.forEach((x) => (count[x] = (count[x] || 0) + 1));
      expect(Object.values(count).sort()).toEqual([1, texts.length - 1]);
      for (let i = 0; i < 12; i++) {
        const seen = JSON.stringify(t.view(i));
        expect(seen).not.toContain('"odd"');
        expect(seen).not.toContain("phone000");
      }
    }
  });

  it("keeps the answer off every phone until the reveal", () => {
    const t = new Table(people(9), { set: { warm: false } });
    t.ok(0, { t: "start" });
    t.toPick();
    const { a, b, tell } = t.s.turn.scene;
    const hidden = () => t.keys.forEach((_, i) => {
      const v = JSON.stringify(t.view(i));
      for (const x of [a, b, tell]) expect(v).not.toContain(x);
      expect(v).not.toContain('"odd"');
    });
    hidden();
    t.vote(() => t.s.turn.odd);
    hidden();
    t.until("up");
    hidden();
    t.until("reveal");
    expect(t.view(3).turn).toMatchObject({ a, b, tell, out: { odd: t.s.turn.odd } });
  });

  it("waits for every reader, then for someone to shout action", () => {
    const t = new Table(people(9), { set: { warm: false } });
    t.ok(0, { t: "start" });
    expect(nextWake(t.s)).toBeNull();
    const i = t.keys.findIndex((_, k) => t.view(k).turn.mine.length);
    const id = t.view(i).turn.mine[0].id;
    expect(t.send((i + 1) % 9, { t: "got", id })).toBeTruthy();
    t.read();
    expect(nextWake(t.s)).toBeNull();
    t.ok(5, { t: "action" });
    expect(t.s.phase).toBe("count");
    t.tick();
    expect(t.s.until - t.s.from).toBe(T.blind + T.twist);
    t.tick();
    expect(t.s.until - t.s.from).toBe(T.closeIn + t.s.turn.cast.length * T.close);
  });

  it("deals again without the person who wandered off", () => {
    const t = new Table(people(10), { set: { warm: false } });
    t.ok(0, { t: "start" });
    const { crew, cast } = t.s.turn;
    const lost = cast[1];
    t.keys.forEach((_, i) => {
      for (const m of t.view(i).turn.mine) if (m.id !== lost) t.ok(i, { t: "got", id: m.id });
    });
    const before = t.s.turn.scene;
    t.ok(0, { t: "redeal", drop: true });
    expect(t.s.turn.crew).toBe(crew);
    expect(t.s.turn.cast).toEqual(cast.filter((c) => c !== lost));
    expect(t.s.turn.scene).not.toEqual(before);
  });

  it("never puts someone on stage whose phone is off", () => {
    const t = new Table(people(9), { set: { warm: false } });
    t.presence(t.keys.slice(0, 8));
    for (let i = 0; i < 6; i++) {
      t.ok(0, i ? { t: "next" } : { t: "start" });
      expect(t.s.turn.cast).not.toContain(t.s.players[8].id);
      t.play(() => t.wrong());
    }
  });
});

describe("filming", () => {
  it("lets someone else film while the camera's owner is on stage", () => {
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    const watcher = t.keys.findIndex((_, i) => !t.view(i).turn.mine.length);
    t.ok(watcher, { t: "cam", on: true });
    expect(t.view(watcher).cam).toBe("me");
    expect(t.view((watcher + 1) % 8).cam).toBe(t.s.players[watcher].name);
    t.play(() => t.wrong());
    t.ok(0, { t: "next" });
    expect(t.s.turn.cast).toContain(t.s.players[watcher].id);
    expect(t.keys.map((_, i) => t.view(i).cam)).toEqual(Array(8).fill(null));
    t.play(() => t.wrong());
    t.ok(0, { t: "next" });
    expect(t.view(watcher).cam).toBe("me");
  });
});

describe("points", () => {
  it("gives a point to every crew that is right, the one on stage too", () => {
    const t = new Table(people(9), { set: { warm: false } });
    t.ok(0, { t: "start" });
    t.play((b) => (b.crew === "blue" ? t.s.turn.odd : t.wrong()));
    expect(t.s.score).toEqual({ blue: 1 });
    t.ok(0, { t: "next" });
    t.play(() => t.s.turn.odd);
    expect(t.s.score).toEqual({ blue: 2, yellow: 1 });
  });

  it("takes a crew's most tapped face, and the first to get there when it's level", () => {
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    t.toPick();
    const [x, y] = t.s.turn.cast;
    let k = 0;
    t.vote((b) => (b.crew === "blue" ? [x, y, y, x][k++] : x));
    t.until("reveal");
    expect(t.s.turn.out.results.find((r) => r.id === "blue").pick).toBe(y);
  });

  it("lets people change their mind until time is up", () => {
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    t.toPick();
    t.vote(() => t.wrong());
    expect(nextWake(t.s)).toBeLessThan(t.s.from + T.pick);
    t.vote(() => t.s.turn.odd);
    t.until("reveal");
    expect(t.s.turn.out.results.every((r) => r.right)).toBe(true);
  });

  it("does not hang when nobody answers", () => {
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    t.toPick();
    t.until("reveal");
    expect(t.s.turn.out.results.every((r) => r.pick === null && !r.right)).toBe(true);
    expect(t.s.score).toEqual({});
  });

  it("without crews, nobody scores if most of the table was fooled", () => {
    const t = new Table(people(5), { set: { warm: false } });
    t.ok(0, { t: "start" });
    let k = 0;
    t.play(() => (k++ < 2 ? t.s.turn.odd : t.wrong()));
    expect(t.s.turn.out.missed).toBe(true);
    expect(t.s.players.map((p) => p.score)).toEqual([0, 0, 0, 0, 0]);
    t.ok(0, { t: "next" });
    k = 0;
    t.play(() => (k++ < 3 ? t.s.turn.odd : t.wrong()));
    expect(t.s.players.map((p) => p.score)).toEqual([1, 1, 1, 0, 0]);
  });

  it("keeps the warm-up off the scoreboard", () => {
    const t = new Table(people(8));
    t.ok(0, { t: "start" });
    expect(t.s.turn.practice).toBe(true);
    t.play(() => t.s.turn.odd);
    expect(t.s.score).toEqual({});
    t.ok(0, { t: "next" });
    expect(t.s.no).toBe(1);
    expect(t.s.turn.practice).toBe(false);
  });

  it("ends at the target, but never on a tie", () => {
    const t = new Table(people(8), { set: { warm: false, goal: 3 } });
    t.ok(0, { t: "start" });
    for (let i = 0; i < 4; i++) {
      t.play(() => t.s.turn.odd);
      t.ok(0, { t: "next" });
      expect(t.s.phase).toBe("read");
    }
    t.play((b) => (b.crew === "yellow" ? t.s.turn.odd : t.wrong()));
    expect(t.view(2).turn.last).toBe(true);
    t.ok(0, { t: "next" });
    expect(t.s.phase).toBe("end");
    expect(t.view(3).end.winner).toBe("yellow");
    t.ok(0, { t: "again" });
    expect(t.s.phase).toBe("lobby");
    expect(t.s.players.every((p) => p.score === 0)).toBe(true);
  });
});

describe("different kinds of tables", () => {
  it("plays a whole game on one phone", () => {
    for (const n of [4, 7, 11]) {
      const t = new Table([Array.from({ length: n }, (_, i) => `P${i}`)], { seed: n, set: { goal: 3 } });
      t.ok(0, { t: "start" });
      let turns = 0;
      while (t.s.phase !== "end") {
        expect(turns++).toBeLessThan(60);
        t.toPick();
        expect(nextWake(t.s)).toBeNull();
        let k = turns;
        t.vote(() => (k++ % 3 ? t.s.turn.odd : t.wrong()));
        t.until("reveal");
        t.ok(0, { t: "next" });
      }
    }
  });

  it("gives a shared phone one answer worth everyone on it", () => {
    const t = new Table([["A", "B", "C"], ["D"], ["E"], ["F"], ["G"], ["H"]], { set: { warm: false } });
    const crews = Object.groupBy(t.s.players, (p) => p.crew);
    expect(Object.keys(crews)).toHaveLength(2);
    t.ok(0, { t: "start" });
    t.toPick();
    const mine = t.view(0).turn.ballots;
    expect(mine.reduce((n, b) => n + b.who.length, 0)).toBe(3);
    expect(new Set(mine.map((b) => b.crew)).size).toBe(mine.length);
  });

  it("copes with people joining, leaving and dropping at any moment", { timeout: 30000 }, () => {
    const visited = new Set();
    for (let seed = 1; seed <= 60; seed++) {
      let r = seed * 2654435761;
      const rnd = (n) => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) >>> 8) % n;
      const n = 4 + rnd(17);
      const t = new Table(people(n), { seed, set: { goal: 3, seat: rnd(2) === 0, cairo: rnd(2) === 0 } });
      let extra = 0;
      for (let k = 0; k < 400; k++) {
        const i = rnd(t.keys.length);
        const v = t.view(i);
        const roll = rnd(100);
        if (roll < 3) t.presence(t.keys.filter(() => rnd(5) > 0));
        else if (roll < 5) t.presence();
        else if (roll < 7 && extra < 6) {
          t.keys.push(key(100 + extra));
          t.presence();
          t.send(t.keys.length - 1, { t: "join", name: `X${extra++}`, face: 3 });
        } else if (roll < 8 && v.me.ids.length) t.send(i, { t: "leave", id: v.me.ids[0] });
        else if (roll < 10) t.send(0, { t: "redeal", drop: rnd(2) === 0 });
        else if (roll < 11 && rnd(4) === 0) t.send(0, { t: "stop" });
        else if (nextWake(t.s) !== null && roll < 40) t.tick();
        else if (v.phase === "lobby") t.send(0, { t: "start" });
        else if (v.phase === "read") for (const m of v.turn.mine) t.send(i, { t: "got", id: m.id });
        else if (v.phase === "places") t.send(i, { t: "action" });
        else if (v.phase === "pick") for (const b of v.turn.ballots) t.send(i, { t: "vote", b: b.b, pick: rnd(3) ? t.s.turn.odd : v.turn.cast[rnd(v.turn.cast.length)] });
        else if (v.phase === "reveal") t.send(0, { t: "next" });
        else if (v.phase === "end") t.send(0, { t: "again" });
        const { phase, turn } = t.s;
        if (["read", "places", "count", "act", "close", "pick", "up", "reveal"].includes(phase)) {
          expect(turn.cast.length).toBeGreaterThanOrEqual(3);
          expect(turn.cast.length).toBeLessThanOrEqual(7);
          expect(turn.cast).toContain(turn.odd);
          expect(new Set(turn.order)).toEqual(new Set(turn.cast));
        }
        if (["count", "act", "close", "up"].includes(phase)) expect(nextWake(t.s)).not.toBeNull();
        visited.add(phase);
        t.keys.forEach((_, j) => JSON.stringify(t.view(j)));
      }
    }
    expect([...visited].sort()).toEqual(["act", "close", "count", "end", "lobby", "pick", "places", "read", "reveal", "up"]);
  });
});

describe("never the same thing twice", () => {
  /** Play n scenes and list every line that was put in front of people. */
  const night = (t, n) => {
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push(t.s.turn.scene);
      t.play(() => t.wrong());
      t.ok(0, { t: "next" });
    }
    return lines;
  };

  it("does not repeat a scene in a very long night, sitting down", () => {
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    const lines = night(t, 100).flatMap((x) => [x.a, x.b]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("remembers earlier nights through any one friend's phone", () => {
    const t = new Table(people(8), { set: { warm: false, like: false } });
    t.ok(0, { t: "start" });
    const first = new Set(night(t, 40).flatMap((x) => [x.a, x.b]));
    t.ok(0, { t: "stop" });
    const memory = t.view(5).seen;

    const u = new Table(people(8), { seed: 77, set: { warm: false, like: false } });
    u.keys.push(key(50));
    u.presence();
    u.ok(8, { t: "join", name: "Regular", face: 4, seen: memory });
    u.ok(0, { t: "start" });
    for (const x of night(u, 40)) {
      expect(first.has(x.a)).toBe(false);
      expect(first.has(x.b)).toBe(false);
    }
  });

  it("only warms up a table where nobody has played before", () => {
    const t = new Table(people(4));
    expect(t.s.set.warm).toBe(true);
    t.keys.push(key(9));
    t.presence();
    t.ok(4, { t: "join", name: "Regular", face: 1, seen: "1.01" });
    expect(t.s.set.warm).toBe(false);
    t.ok(0, { t: "set", warm: true });
    t.ok(4, { t: "join", name: "Regular2", face: 1, seen: "1.03" });
    expect(t.s.set.warm).toBe(true);
  });

  it("ignores a memory that makes no sense", () => {
    const empty = mergeSeen("", "");
    for (const bad of ["nope", "1.zz", "9.ffff", 5, null, { a: 1 }]) expect(mergeSeen(empty, bad)).toBe(empty);
  });

  it("only asks for things you can do sitting down when you are sitting down", () => {
    const standing = new Set([...ROOM.filter((x) => !x[3]).map((x) => x[0]), ...ACTIONS.filter((x) => !x[1]).map((x) => x[0]), ...LIKE.filter((x) => !x[1]).map((x) => x[0])].map((x) => x.toLowerCase()));
    const t = new Table(people(8), { set: { warm: false } });
    t.ok(0, { t: "start" });
    for (const x of night(t, 60)) for (const s of standing) expect(x.a.toLowerCase().startsWith(s)).toBe(false);
  });

  it("only uses the names of people who are watching", () => {
    const t = new Table(people(12), { set: { warm: false } });
    t.ok(0, { t: "start" });
    let seen = 0;
    for (let i = 0; i < 40; i++) {
      const x = t.s.turn.scene;
      if (x.kind === "like") {
        seen++;
        for (const id of t.s.turn.cast) {
          const { name } = t.s.players.find((p) => p.id === id);
          for (const s of [x.a, x.b]) expect(s).not.toContain(`way ${name} does`);
        }
      }
      t.play(() => t.wrong());
      t.ok(0, { t: "next" });
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("has scenes that are all different, short, and complete", () => {
    const pairs = [...TABLE, ...ROOM, ...REACT, ...CAIRO];
    const lines = pairs.flatMap((x) => [x[0], x[1]]);
    expect(new Set(lines).size).toBe(lines.length);
    for (const [a, b, tell] of pairs) for (const x of [a, b, tell]) {
      expect(x.length).toBeGreaterThan(5);
      expect(x.length).toBeLessThan(75);
    }
    expect(ACTIONS.length * MOODS.length).toBeGreaterThan(3000);
    for (const l of Object.values(TWISTS)) expect(new Set(l).size).toBe(l.length);
  });
});
