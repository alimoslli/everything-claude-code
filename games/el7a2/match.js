/** Loose spelling. "el moneeb", "Mounib" and "monib" are one answer, and so is المنيب. */
const ARABIC = /[\u0600-\u06ff]/;
const cache = (f) => { const m = new Map(); return (x) => { let y = m.get(x); if (y === undefined) { y = f(x); if (m.size > 40000) m.clear(); m.set(x, y); } return y; }; };

export const bare = cache((t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim());
const WORDS = { manchester: 'man', barca: 'barcelona' };
const FILLER = /^(el|al|the|a|an|my|some|bank|bridge|kobry|kobri|club|fc|street|road|midan|square|river|lake|and|w|we)$/;
export const sound = cache((t) => {
  const words = bare(t).split(' ').map((w) => WORDS[w] ?? w);
  const some = words.filter((w) => !FILLER.test(w));
  return (some.length ? some : words).map((w) => (/^\d+$/.test(w) ? w : w.replace(/7/g, 'h').replace(/5/g, 'kh').replace(/8/g, 'gh').replace(/9/g, 's')
    .replace(/3(?=[aeiou])|(?<=[aeiou])3/g, '').replace(/3/g, 'a').replace(/2/g, '')
    .replace(/ph/g, 'f').replace(/ck|q|c(?![hei])/g, 'k').replace(/ee|ie|ea|y/g, 'i').replace(/ou|oo|w(?=$)/g, 'u').replace(/e/g, 'i').replace(/o/g, 'u')
    .replace(/(.)\1+/g, '$1').replace(/(..)s$/, '$1'))).join(' ');
});
const flat = (t) => sound(t).replace(/ /g, '');
const arabic = cache((t) => String(t).normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\u0621-\u064a0-9]+/g, ' ').trim().split(' ').map((w) => (w.length > 4 ? w.replace(/^ال/, '') : w)).join(' '));

export function apart(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row.at(-1);
}
const has = (long, short) => ` ${long} `.includes(` ${short} `);
const slack = (x, y) => (Math.min(x.length, y.length) > 8 ? 2 : 1);

/** Every way to write one answer: the name, what is in brackets, both sides of a slash, other names. */
const ways = cache((names) => names.split('\n').flatMap((a) => [a, a.replace(/\(.*?\)/g, ''), ...(a.match(/\(([^)]*)\)/)?.slice(1) ?? []), ...(a.includes('/') ? a.split('/') : [])]));

/**
 * Which answer does this mean? answers is a list of lists of names.
 * Returns the index, -1 when it is none of them, -2 when it could be several.
 */
export function find(typed, answers) {
  const all = answers.map((names) => ways(names.join('\n')));
  let many = false;
  const only = (test) => {
    let hit = -1;
    for (let i = 0; i < all.length; i++) if (all[i].some(test)) { if (hit >= 0) { many = true; return -1; } hit = i; }
    return hit;
  };
  const tries = [];
  if (ARABIC.test(typed)) {
    const t = arabic(typed), f = t.replace(/ /g, '');
    if (!f) return -1;
    const isAr = (x) => ARABIC.test(x);
    tries.push((x) => isAr(x) && arabic(x) === t, (x) => isAr(x) && arabic(x).replace(/ /g, '') === f);
    if (f.length > 2) tries.push((x) => isAr(x) && has(arabic(x), t));
    if (f.length > 4) tries.push((x) => { if (!isAr(x)) return false; const y = arabic(x).replace(/ /g, ''); return y.length > 3 && apart(y, f) <= slack(y, f); });
  } else {
    const b = bare(typed), t = sound(typed), f = flat(typed);
    if (!b) return -1;
    const first = all.findIndex((w) => bare(w[0]) === b);
    if (first >= 0) return first;
    tries.push((x) => bare(x) === b, (x) => flat(x) !== '' && flat(x) === f);
    if (b.length > 3) tries.push((x) => has(sound(x), t));
    if (f.length > 4) tries.push((x) => { const y = flat(x); return y[0] === f[0] && y.length > 4 && apart(y, f) <= slack(y, f); });
  }
  for (const test of tries) { const i = only(test); if (i >= 0) return i; if (many) return -2; }
  return -1;
}

/** Did two people type the same thing? A bit kinder: "phone charger" is "charger". */
export function same(a, b) {
  if (ARABIC.test(a) !== ARABIC.test(b)) return false;
  const [x, y, fx, fy] = ARABIC.test(a) ? [arabic(a), arabic(b), arabic(a).replace(/ /g, ''), arabic(b).replace(/ /g, '')] : [sound(a), sound(b), flat(a), flat(b)];
  if (!fx || !fy) return false;
  if (fx === fy) return true;
  if (/\d/.test(fx + fy)) return false;
  const [short, long] = fx.length < fy.length ? [x, y] : [y, x];
  if (short.replace(/ /g, '').length > 3 && has(long, short)) return true;
  return Math.min(fx.length, fy.length) > 4 && fx[0] === fy[0] && apart(fx, fy) <= slack(fx, fy);
}
