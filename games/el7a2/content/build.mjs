/** cards.js + answers.json + rounds.json -> data.js. Run: node content/build.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { find } from '../match.js';
import { OUT, NAME, NOT, ALSO, ADD, WRONG, INSIDE } from './fixes.mjs';
const at = (f) => new URL(f, import.meta.url);
const CARDS = new Function(`${readFileSync(at('../cards.js'), 'utf8')};return CARDS`)();
const wide = JSON.parse(readFileSync(at('answers.json'), 'utf8'));
const rounds = JSON.parse(readFileSync(at('rounds.json'), 'utf8'));
const PTS = [10, 25, 50, 75, 100];
const uniq = (a) => [...new Set(a.map((x) => String(x).trim()).filter(Boolean))];
// Things people say out loud are no fun to type.
const SPOKEN = new Set([73, 74, 75, 76, 77, 78, 79]);
let dropped = 0;
const cards = CARDS.flatMap((c, i) => {
  if (SPOKEN.has(i)) return [];
  const w = wide[i], names = new Map(w.names.map((n) => [n[0], n]));
  const list = c.slice(1).flatMap((l, k) => l.map((a) => ({ p: PTS[k], n: uniq([a, ...(names.get(a) ?? []).slice(1)]) })));
  for (const m of w.more) {
    const n = uniq(m), known = list.map((x) => x.n);
    // Already there under another name.
    if (n.some((x) => x.length > 2 && find(x, known) !== -1)) { dropped++; continue; }
    list.push({ p: 50, x: 1, n });
  }
  return [{ q: c[0], a: list }];
});
// Hand corrections. Every one must still find what it corrects.
const need = (i, name) => { const a = cards[i].a.find((x) => x.n[0] === name); if (!a) throw new Error(`${i} "${cards[i].q}" has no "${name}"`); return a; };
const each = (table, f) => { for (const [i, v] of Object.entries(table)) for (const [name, x] of Object.entries(v)) f(+i, name, x); };
each(NOT, (i, name, x) => { const a = need(i, name); a.n = a.n.filter((n) => !x.includes(n)); });
for (const [i, v] of Object.entries(ALSO)) for (const name of Object.keys(v)) if (!v[name].length) delete v[name];
each(ALSO, (i, name, x) => { const a = need(i, name); a.n = uniq([...a.n, ...x]); });
each(NAME, (i, name, x) => { const a = need(i, name); a.n = uniq([x, ...a.n.slice(1)]); });
let extra = {}; try { extra = JSON.parse(readFileSync(at('spellings.json'), 'utf8')); } catch { /* none yet */ }
each(extra, (i, name, x) => { const a = cards[i].a.find((y) => y.n[0] === name); if (a) a.n = uniq([...a.n, ...x]); });
for (const [i, names] of Object.entries(OUT)) for (const name of names) { need(i, name); cards[i].a = cards[i].a.filter((x) => x.n[0] !== name); }
for (const [i, more] of Object.entries(ADD)) for (const n of more) cards[i].a.push({ p: 50, x: 1, n });
// Football games come with a year.
const years = (i, name, tag) => { const c = cards[i].a.find((x) => x.n[0] === name); c.n = uniq([...c.n, ...Array.from({ length: 16 }, (_, k) => 1999 + k).flatMap((y) => [`${tag} ${y}`, `${tag} ${String(y).slice(2)}`])]); };
for (const a of cards[86].a) if (/^(Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune|Pluto)$/.test(a.n[0])) a.n.push(`Planet ${a.n[0]}`);
years(95, 'FIFA', 'FIFA'); years(95, 'PES', 'PES');
for (const i of [76, 78]) { const uk = cards[i].a.find((x) => x.n.some((n) => /^(UK|United Kingdom)$/.test(n))); uk.n = uniq([...uk.n, 'UK', 'United Kingdom', 'Great Britain', 'Britain', 'England']); }
for (const [i, w] of Object.entries(WRONG)) { const c = cards[i], known = new Set(c.a.flatMap((a) => a.n.map((n) => n.toLowerCase()))); c.w = w.filter((x) => !known.has(x.toLowerCase())); }
for (const i of INSIDE) cards[i].f = 1;
const emoji = rounds.emoji.map((e) => ({ e: e.emoji, k: e.kind, n: uniq([e.answer, ...e.also]) }));
const numbers = rounds.numbers.map((n) => ({ q: n.q, a: n.a, u: n.unit, t: n.note }));
const lines = (a) => `[\n${a.map((x) => `  ${JSON.stringify(x)},`).join('\n')}\n]`;
writeFileSync(at('../data.js'), `// Made by content/build.mjs. Only ever add to the end of these lists: challenge links point at positions.\nexport const CARDS = ${lines(cards)};\nexport const EMOJI = ${lines(emoji)};\nexport const PROMPTS = ${lines(rounds.prompts)};\nexport const NUMBERS = ${lines(numbers)};\n`);
console.log(cards.length, 'lists,', cards.reduce((n, c) => n + c.a.length, 0), 'answers,', dropped, 'doubles dropped,', emoji.length, 'emoji,', rounds.prompts.length, 'prompts,', numbers.length, 'numbers');
