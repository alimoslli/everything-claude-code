/** cards.js + answers.json + rounds.json -> data.js. Run: node content/build.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { find } from '../match.js';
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
const emoji = rounds.emoji.map((e) => ({ e: e.emoji, k: e.kind, n: uniq([e.answer, ...e.also]) }));
const numbers = rounds.numbers.map((n) => ({ q: n.q, a: n.a, u: n.unit, t: n.note }));
const lines = (a) => `[\n${a.map((x) => `  ${JSON.stringify(x)},`).join('\n')}\n]`;
writeFileSync(at('../data.js'), `// Made by content/build.mjs. Only ever add to the end of these lists: challenge links point at positions.\nexport const CARDS = ${lines(cards)};\nexport const EMOJI = ${lines(emoji)};\nexport const PROMPTS = ${lines(rounds.prompts)};\nexport const NUMBERS = ${lines(numbers)};\n`);
console.log(cards.length, 'lists,', cards.reduce((n, c) => n + c.a.length, 0), 'answers,', dropped, 'doubles dropped,', emoji.length, 'emoji,', rounds.prompts.length, 'prompts,', numbers.length, 'numbers');
