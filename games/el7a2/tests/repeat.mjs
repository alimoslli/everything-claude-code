/** The complaint that started version 4: "I tried playing alone 3 times and the questions were the same."
 * One phone plays many games in a row the way real people do (finishing some, leaving some half way, alone and with friends),
 * and must never get a question twice while there are new ones left. */
import * as E from '../engine.js';
import * as D from '../data.js';
const DECK = { c: D.CARDS, l: D.LINES, p: D.PROMPTS, n: D.NUMBERS, v: D.VERSUS };
let bad = 0; const no = (m) => { bad++; if (bad < 20) console.log('BAD', m); };
/** How a phone remembers: the moment a question is on the screen. */
const look = (seen, v, met) => { const id = v.q?.id; if (!id) return; const [k, i] = id; if (seen[k]?.at(-1) === i) return; if ((seen[k] ?? []).includes(i)) met.push([k, i]); seen[k] = [...(seen[k] ?? []).filter((x) => x !== i), i]; };
function game(seed, seen, { friends = 0, leave = 1, packs = [], other = {} }) {
  let now = 1e12, R = seed * 7919 + 7; const rnd = () => (R = (R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, met = [], first = [];
  let s = E.create(seed, now, 'k0', { solo: !friends }); const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; if (r.error) no(`${m.t}: ${r.error}`); };
  const keys = Array.from({ length: friends + 1 }, (_, i) => `k${i}`);
  keys.forEach((k, i) => go(k, { t: 'join', name: `P${i}`, seen: i ? other[k] : seen })); go(E.CLOCK, { t: 'presence', keys });
  go('k0', { t: 'start', seen, packs });
  for (let g = 0; g < 9000 && s.phase !== 'end' && s.r / s.plan.length < leave; g++) {
    const v = E.view(s, 'k0'); look(seen, v, met); if (v.q?.id && first.length < 1) first.push(v.q.id.join()); keys.slice(1).forEach((k) => look(other[k] ??= {}, E.view(s, k), []));
    if (s.phase === 'intro') keys.forEach((k) => go(k, { t: 'ready' }));
    if (s.phase === 'play' && rnd() < .5) { const q = s.q, k = s.plan[s.r]; const t = q.card !== undefined ? D.CARDS[q.card].a[Math.floor(rnd() * D.CARDS[q.card].a.length)].n[0] : k === 'vs' ? String(rnd() < .5 ? 0 : 1) : k === 'near' ? '20' : k === 'line' ? D.LINES[q.items[q.i]].n[0] : 'phone'; s = E.step(s, 'k0', { t: 'say', text: t }, now).state; }
    if (s.phase === 'score') go('k0', { t: 'next' });
    now += 700; const w = E.nextWake(s); if (w !== null && w <= now) go(E.CLOCK, { t: 'tick' });
  }
  return { met, first: first[0], items: 0 };
}
// Three in a row, alone, as in the complaint: straight through, and leaving each one after the first question.
for (const leave of [1, .01]) for (let i = 0; i < 40; i++) { const seen = {}, f = [0, 1, 2].map((j) => game(i * 10 + j, seen, { leave })); if (new Set(f.map((x) => x.first)).size < 3) no(`three games, same first question (${f.map((x) => x.first)})`); if (f.some((x) => x.met.length)) no('a repeat within three games'); }
// How long until something comes back, with everything on.
const runs = [];
for (let p = 0; p < 6; p++) { const seen = {}, other = {}; let g = 0, n = 0; for (; g < 200; g++) { const friends = p % 2 ? [0, 3, 5, 1][g % 4] : 0; const r = game(p * 1000 + g, seen, { friends, leave: g % 5 === 3 ? .4 : 1, other }); if (r.met.length) break; n = Object.values(seen).reduce((a, x) => a + x.length, 0); } runs.push(`${p % 2 ? 'mixed' : 'alone'}: ${g} games, ${n} questions`); if (g < 12) no(`a repeat after only ${g} games`); }
const all = Object.fromEntries(Object.entries(DECK).map(([k, d]) => [k, d.length]));
console.log('questions', JSON.stringify(all)); console.log('before the first repeat ->', runs.join(' | '));
// One pack only: nothing twice until that pack has run out.
const [P] = [Math.max(...D.CARDS.map((c) => c.k)) + 1]; let least = 99; for (let k = 0; k < P; k++) { const seen = {}; let g = 0; for (; g < 60; g++) if (game(k * 77 + g, seen, { packs: [k] }).met.length) break; least = Math.min(least, g); }
console.log('one pack alone lasts at least', least, 'games'); if (least < 1) no('one pack repeats in its first game');
console.log(bad ? `${bad} problems` : 'all good'); process.exit(bad ? 1 : 0);
