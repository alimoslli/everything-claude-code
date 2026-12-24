/** It must get harder for people who are good, and stay friendly for people who are not. */
import * as E from '../engine.js';
import * as D from '../data.js';
let bad = 0; const no = (m) => { bad++; console.log('BAD', m); };
// per second: how often a team gives a right answer on a list; know: chance to know a line, a this-or-that, or be close to a number; brain: to match
const WHO = { lost: { list: .05, know: [.12, .05, .02], vs: .5, last: .55 }, normal: { list: .15, know: [.6, .4, .25], vs: .72, last: .85 }, sharp: { list: .3, know: [.9, .8, .65], vs: .93, last: .97 } };
function game(seed, w, teams) {
  let now = 1e12, R = seed * 7919 + 3; const rnd = () => (R = (R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let s = E.create(seed, now, 'k0', { solo: teams === 1 }); const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
  const keys = Array.from({ length: teams }, (_, i) => `k${i}`); keys.forEach((k, i) => go(k, { t: 'join', name: `P${i}` })); go(E.CLOCK, { t: 'presence', keys }); go('k0', { t: 'start' });
  const caps = s.teams.map((t) => s.players.find((p) => p.t === t.c).key); let last = '', plan;
  while (s.phase !== 'end') {
    const id = `${s.r}.${s.q.i}.${s.phase}`, k = s.plan[s.r], q = s.q;
    if (id !== last) { last = id; plan = caps.map(() => ({ go: rnd() * 5000 + 1500, ok: k === 'last' ? rnd() < w.last : k === 'vs' ? rnd() < w.vs : rnd() < w.know[(k === 'line' ? D.LINES[q.items[q.i]].d ?? 1 : 1) - 1], done: 0 })); }
    if (s.phase === 'intro') keys.forEach((x) => go(x, { t: 'ready' }));
    if (s.phase === 'score') go('k0', { t: 'next' });
    if (s.phase === 'play') caps.forEach((key, i) => {
      if (s.phase !== 'play' || s.q !== q && s.q.i !== q.i) return; const c = s.players.find((p) => p.key === key).t, P = plan[i], card = q.card !== undefined && D.CARDS[q.card];
      const free = () => { const L = card.a.map((a, j) => [a, j]).filter(([, j]) => !s.q.ban.includes(j) && !s.q.hits.some((h) => h.a === j)); return L.length ? L[Math.floor(rnd() * L.length)][0].n[0] : null; };
      if (k === 'grab' || k === 'final') { if (rnd() < w.list * .25 / Math.sqrt(s.gear)) { const t = free(); if (t) go(key, { t: 'say', text: t }); } return; }
      if (P.done || now - q.from < P.go || !P.ok && k !== 'vs' && k !== 'near') return; P.done = 1;
      if (k === 'last') { if (s.q.in.includes(c)) { const t = free(); if (t) go(key, { t: 'say', text: t }); } }
      if (k === 'line') go(key, { t: 'say', text: D.LINES[q.items[q.i]].n[0] });
      if (k === 'vs') go(key, { t: 'say', text: String((q.flip[q.i] ? 1 : 0) ^ (P.ok ? 0 : 1)) });
      if (k === 'near') go(key, { t: 'say', text: String(Math.round(D.NUMBERS[q.items[q.i]].a * (P.ok ? 1.15 : 1.9))) });
      if (k === 'brain') go(key, { t: 'say', text: 'phone' });
    });
    now += 250; const n = E.nextWake(s); if (n !== null && n <= now) go(E.CLOCK, { t: 'tick' });
  }
  return s.gears;
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, out = {};
for (const teams of [1, 4, 12]) { for (const [name, w] of Object.entries(WHO)) { const G = Array.from({ length: 40 }, (_, i) => game(i, w, teams)); out[name] = avg(G.map((g) => g.at(-1))); console.log(`${teams} playing, ${name}:`.padEnd(18), G[0].map((_, i) => avg(G.map((g) => g[i])).toFixed(1)).join('  ')); }
  if (out.lost > 2.4) no('too hard for people who are lost'); if (out.normal < 3 || (teams < 12 && out.normal > 4.8)) no('normal people should end in a high gear, but not all in the last'); if (out.sharp < 4.6) no('too easy for sharp people'); }
console.log(bad ? `${bad} problems` : 'all good'); process.exit(bad ? 1 : 0);
