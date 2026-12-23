import { describe, expect, it } from "vitest";
import { PACKS, SPAN } from "../src/cards.js";

const all = PACKS.flatMap((p) => p.cards.map((c) => ({ pack: p.id, topic: c[0], answers: c.slice(1) })));
const plain = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, "");

describe("the cards", () => {
  it("has hundreds, and each pack leaves room to grow", () => {
    expect(all.length).toBeGreaterThan(290);
    for (const p of PACKS) expect(p.cards.length).toBeLessThanOrEqual(SPAN);
  });

  it("gives every card 10 different answers that fit on a phone", () => {
    for (const c of all) {
      expect(c.answers, c.topic).toHaveLength(10);
      expect(new Set(c.answers.map(plain)).size, c.topic).toBe(10);
      expect(c.topic.length, c.topic).toBeLessThanOrEqual(60);
      for (const a of c.answers) expect(a.length, `${c.topic}: ${a}`).toBeLessThanOrEqual(26);
    }
  });

  it("is plain English: no accents, and no numbers used as letters", () => {
    for (const c of all) for (const t of [c.topic, ...c.answers]) {
      expect(t).toMatch(/^[\x20-\x7e]+$/);
      expect(t.replace(/\b\d+(am|pm|st|nd|rd|th|k|g|d)\b/gi, "")).not.toMatch(/[a-z]\d+[a-z]|\b[2357][a-z]{2}/i);
    }
  });

  it("never asks the same thing twice", () => {
    expect(new Set(all.map((c) => plain(c.topic))).size).toBe(all.length);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const other = new Set(all[j].answers.map(plain));
      const same = all[i].answers.filter((a) => other.has(plain(a))).length;
      expect(same, `${all[i].topic} / ${all[j].topic}`).toBeLessThan(6);
    }
  });
});
