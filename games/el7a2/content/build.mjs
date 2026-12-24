/** packs/*.txt and the best of the first questions -> data.js, and cards.js for the one-phone game. Run: node content/build.mjs [folder with packs] */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { find } from '../match.js';
import { PACKS } from '../packs.js';
import { OUT, NAME, NOT, ALSO, ADD, WRONG, INSIDE } from './fixes.mjs';
import * as keep from './keep.mjs';
import { parse } from './parse.mjs';
const at = (f) => new URL(f, import.meta.url);
const CARDS = new Function(`${readFileSync(at('first.js'), 'utf8')};return CARDS`)();
const wide = JSON.parse(readFileSync(at('answers.json'), 'utf8'));
const rounds = JSON.parse(readFileSync(at('rounds.json'), 'utf8'));
const PTS = [10, 25, 50, 75, 100];
const uniq = (a) => [...new Set(a.map((x) => String(x).trim()).filter(Boolean))];
// Things people say out loud were left out of the live game, so these numbers skip them.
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
/* ---------- everything together: first what was here before, then one file after the other ---------- */
const lists = [], linesOut = [], prompts = [], numbers = [], versus = [];
const at_ = (id) => PACKS.findIndex((p) => p.id === id), pick = (table, f) => { for (const [id, nums] of Object.entries(table)) for (const i of nums) f(i, at_(id)); };
pick(keep.LISTS, (i, k) => lists.push({ ...cards[i], k, d: 1 }));
pick(keep.SAME, (i, k) => prompts.push({ q: rounds.prompts[i], k }));
pick(keep.NUMBERS, (i, k) => { const n = rounds.numbers[i]; numbers.push({ q: n.q, a: n.a, u: n.unit, t: n.note, k }); });
const dir = process.argv[2] ? `${process.argv[2]}/` : at('packs/').pathname;
// The second file of a pack comes after the first files of all packs, so that adding one never moves what is there.
const files = readdirSync(dir).filter((f) => /^\w+(\.\d)?\.txt$/.test(f)).map((f) => f.slice(0, -4)).sort((a, b) => (a.split('.')[1] ?? '1').localeCompare(b.split('.')[1] ?? '1') || at_(a.split('.')[0]) - at_(b.split('.')[0]));
let bad = 0;
for (const f of files) {
  const p = parse(f, dir), k = at_(f.split('.')[0]);
  if (k < 0) throw new Error(`no pack called ${f}`);
  for (const b of p.bad) { bad++; console.log(f, b); }
  for (const c of p.lists) lists.push({ q: c.q, a: c.a, ...(c.w.length ? { w: c.w } : {}), ...(c.things ? { f: 1 } : {}), k, d: c.d });
  for (const l of p.lines) linesOut.push({ q: l.q, ...(l.ar ? { ar: l.ar } : {}), t: l.k, n: l.n, k, d: l.d });
  for (const q of p.same) prompts.push({ q, k });
  for (const n of p.numbers) numbers.push({ q: n.q, a: n.a, u: n.u, t: n.t, k });
  for (const v of p.vs) versus.push({ q: v.q, y: v.yes, x: v.no, t: v.t, k, d: v.d });
}
if (bad) process.exit(1);
const lines = (a) => `[\n${a.map((x) => `  ${JSON.stringify(x)},`).join('\n')}\n]`;
writeFileSync(at('../data.js'), `// Made by content/build.mjs. Only ever add to the end of these lists: phones remember positions, and challenge links point at them.\n${Object.entries({ CARDS: lists, LINES: linesOut, PROMPTS: prompts, NUMBERS: numbers, VERSUS: versus }).map(([k, v]) => `export const ${k} = ${lines(v)};`).join('\n')}\n`);
// The one-phone game reads its answers out loud, so it needs short lists with every number of points in them.
const one = lists.map((c) => [c.q, ...PTS.map((n) => c.a.filter((a) => a.p === n && !a.x).map((a) => a.n[0]).slice(0, 9))]).filter((c) => c.slice(1).every((l) => l.length > 1));
writeFileSync(at('../cards.js'), `// Made by content/build.mjs.\nconst CARDS = ${lines(one)};\n`);
// Small enough for the first page: how many questions each pack has, so that it can say how many are new to you.
const sizes = { c: lists, l: linesOut, p: prompts, n: numbers, v: versus };
writeFileSync(at('../sizes.js'), `// Made by content/build.mjs: which pack each question is in, one letter each.\nexport const SIZES = ${JSON.stringify(Object.fromEntries(Object.entries(sizes).map(([k, a]) => [k, a.map((x) => x.k.toString(36)).join('')])))};\n`);
const per = (a) => PACKS.map((p, k) => a.filter((x) => x.k === k).length).join(' ');
console.log(`${files.length} files. Lists ${lists.length} (${per(lists)}), lines ${linesOut.length} (${per(linesOut)}), same ${prompts.length} (${per(prompts)}), numbers ${numbers.length} (${per(numbers)}), this or that ${versus.length} (${per(versus)}). ${lists.reduce((n, c) => n + c.a.length, 0)} answers.`);
