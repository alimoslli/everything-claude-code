/** Reads one question file. The format is described in packs/README.md. */
import { readFileSync } from 'node:fs';
export function parse(id, dir = import.meta.dirname) {
  const raw = readFileSync(`${dir}/${id}.txt`, 'utf8'), out = { id, lists: [], lines: [], same: [], numbers: [], vs: [] }, bad = [];
  let cur = null;
  raw.split('\n').forEach((l, i) => {
    l = l.trim(); const no = (m) => bad.push(`line ${i + 1}: ${m}: ${l.slice(0, 90)}`);
    if (!l || l.startsWith('#')) return;
    let m;
    if ((m = /^PACK (\w+)$/.exec(l))) { if (m[1] !== id.split('.')[0]) no('wrong pack name'); return; }
    if ((m = /^LIST([123]?) (.+)$/.exec(l))) { cur = { q: m[2].trim(), d: +(m[1] || 1), things: null, a: [], w: [] }; out.lists.push(cur); return; }
    if (l === 'THINGS' || l === 'NAMES') { if (cur) cur.things = l === 'THINGS'; else no('outside a list'); return; }
    if ((m = /^(10|25|50|75|100)[: ]\s*(.+)$/.exec(l))) {
      if (!cur) return no('outside a list');
      for (const a of m[2].split(';').map((x) => x.trim()).filter(Boolean)) { const [n, ...rest] = a.split('='); if (rest.length > 1) no(`two = in "${a.slice(0, 40)}"`); cur.a.push({ p: +m[1], n: [...new Set([n.trim(), ...(rest[0] ?? '').split(',').map((x) => x.trim())].filter(Boolean))] }); }
      return;
    }
    if ((m = /^WRONG (.+)$/.exec(l))) { cur.w.push(...m[1].split(/[;,]/).map((x) => x.trim()).filter(Boolean)); return; }
    if ((m = /^LINE([123]?) (.+)$/.exec(l))) { const f = m[2].split('|').map((x) => x.trim()); if (f.length !== 4) return no('LINE needs 4 fields'); out.lines.push({ d: +(m[1] || 1), k: f[0], q: f[1], ar: f[2], n: f[3].split(/[;,]/).map((x) => x.trim()).filter(Boolean) }); return; }
    if ((m = /^SAME (.+)$/.exec(l))) { out.same.push(m[1].trim()); return; }
    if ((m = /^NUMBER (.+)$/.exec(l))) { const f = m[1].split('|').map((x) => x.trim()); if (f.length !== 5) return no('NUMBER needs 5 fields'); out.numbers.push({ q: f[0], a: Number(f[1].replace(/,/g, '')), u: f[2], t: f[3], src: f[4] }); return; }
    if ((m = /^VS([123]?) (.+)$/.exec(l))) { const f = m[2].split('|').map((x) => x.trim()); if (f.length !== 5) return no('VS needs 5 fields'); out.vs.push({ d: +(m[1] || 1), q: f[0], yes: f[1], no: f[2], t: f[3], src: f[4] }); return; }
    no('cannot read this');
  });
  return { ...out, bad };
}
