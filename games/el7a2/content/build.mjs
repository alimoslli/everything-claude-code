/** node content/build.mjs: v5/world.json (things everybody knows) and v5/*.txt (Syrian, and life in Egypt) -> data.js.
 * What people see is English or Franco. Arabic script is only there so that typing in Arabic works too. */
import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), ARABIC = /[\u0600-\u06ff]/, bad = [];
const world = JSON.parse(read('v5/world.json')), lists = world.lists.map((c) => ({ ...c, g: 'w' })), prompts = world.same.map((q) => ({ q, g: 'w' })), versus = world.vs.map((v) => ({ ...v, g: 'w' }));
const rows = (f, each) => { let g = 'w'; for (const l of read(f).split('\n').map((x) => x.trim())) { if (!l || l.startsWith('#')) continue; const m = /^GROUP (\w)$/.exec(l); if (m) g = m[1]; else each(l, g); } };
rows('v5/lists.txt', (l, g) => {
  let m = /^LIST (.+)$/.exec(l);
  if (m) return lists.push({ q: m[1], a: [], g });
  m = /^(10|25|50|75|100) (.+)$/.exec(l);
  if (!m) return bad.push(l);
  for (const a of m[2].split(' ; ')) { const [name, ...more] = a.split(' = '); if (more.length > 1) bad.push(a); lists.at(-1).a.push({ p: +m[1], n: [...new Set([name, ...(more[0] ?? '').split(',')].map((x) => x.trim()).filter(Boolean))] }); }
});
rows('v5/same.txt', (q, g) => prompts.push({ q, g }));
rows('v5/vs.txt', (l, g) => { const f = l.split('|').map((x) => x.trim()); if (f.length !== 4) return bad.push(l); versus.push({ q: f[0], y: f[1], x: f[2], t: f[3], g }); });
/** Lists with real answers. Only these are ever shown or pay more for a rare one. In all the others people's own words are the answers. */
const REAL = ['Name an American restaurant or fast food chain', 'Name a luxury brand', 'Name a Syrian city or town', 'Name a place in or near Damascus', 'Name an Arab capital city', 'Name an Arab singer everyone knows', 'Name a place in Aleppo'];
for (const q of REAL) { const c = lists.find((x) => x.q === q); if (c) c.f = 1; else bad.push(`no such list: ${q}`); }
const seen = new Set();
for (const c of [...lists, ...prompts, ...versus]) { if (seen.has(c.q + (c.y ?? ''))) bad.push(`twice: ${c.q}`); seen.add(c.q + (c.y ?? '')); if (ARABIC.test([c.q, c.y, c.x, c.t].join(''))) bad.push(`Arabic script on the screen: ${c.q}`); }
for (const c of lists) {
  const have = new Map();
  for (const a of c.a) {
    if (ARABIC.test(a.n[0])) bad.push(`Arabic script on the screen: ${c.q}: ${a.n[0]}`);
    const k = a.n[0].toLowerCase(); if (have.has(k)) bad.push(`${c.q}: ${a.n[0]} twice`); have.set(k, 1);
  }
}
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
const out = (a) => `[\n${a.map((x) => `  ${JSON.stringify(x)},`).join('\n')}\n]`;
writeFileSync(new URL('../data.js', import.meta.url), `// Made by content/build.mjs. Only ever add to the end of these lists: phones remember positions, and challenge links point at them.\n${Object.entries({ CARDS: lists, PROMPTS: prompts, VERSUS: versus }).map(([k, v]) => `export const ${k} = ${out(v)};`).join('\n')}\n`);
const per = (a) => ['h', 's', 'e', 'w'].map((g) => `${g} ${a.filter((x) => x.g === g).length}`).join(', ');
console.log(`Lists ${lists.length} (${per(lists)}), same brain ${prompts.length} (${per(prompts)}), this or that ${versus.length} (${per(versus)}), ${lists.reduce((n, c) => n + c.a.length, 0)} answers`);
