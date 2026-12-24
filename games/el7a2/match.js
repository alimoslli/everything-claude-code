/** Loose spelling. "el moneeb", "Mounib" and "monib" are one answer, and so is المنيب. */
const ARABIC = /[\u0600-\u06ff]/;
const cache = (f) => { const m = new Map(); return (x) => { let y = m.get(x); if (y === undefined) { y = f(x); if (m.size > 40000) m.clear(); m.set(x, y); } return y; }; };

/** ٣ is 3. */
export const digits = (t) => String(t).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
export const bare = cache((t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(\d+)(st|nd|rd|th)\b/g, '$1').trim());
const WORDS = Object.assign(Object.create(null), { manchester: 'man', barca: 'barcelona' });
const FILLER = /^(el|al|the|a|an|my|some|of|bank|bridge|kobry|kobri|club|nady|nadi|fc|street|road|share3|shar3|shari3|share|midan|medan|square|river|lake|university|uni|gam3et|gam3a|mall|station|mahatet|ma7atet|compound|village|king|queen|sultan|and|w|we)$/;
/** The same words in Arabic, when something else follows. */
const ARABIC_FILLER = /^(شارع|ميدان|نادي|جامعه|كوبري|محطه|مول|بنك|الملك|الملكه|السلطان|كمبوند|قريه) (?=.)/;
/** Too vague to mean one answer when they stand alone. */
const VAGUE = new Set('city name north south west east port kafr great black white red blue green big small old new saint beach bay island desert temple palace museum first last good man woman people thing'.split(' '));
export const sound = cache((t) => {
  const words = bare(t).split(' ').map((w) => WORDS[w] ?? w.replace(/^(el|al)(?=.{3})/, ''));
  const some = words.filter((w) => !FILLER.test(w));
  return (some.length ? some : words).map((w) => (/^\d+$/.test(w) ? w : w.replace(/7/g, 'h').replace(/5/g, 'kh').replace(/8/g, 'gh').replace(/9/g, 's')
    .replace(/3(?=[aeiou])/g, '').replace(/([aeiou])3/g, '$1').replace(/3/g, 'a').replace(/2/g, '')
    .replace(/ph/g, 'f').replace(/ck|q|c(?![hei])/g, 'k').replace(/ee|ie|ea|y/g, 'i').replace(/ou|oo|w(?=$)/g, 'u').replace(/e/g, 'i').replace(/o/g, 'u')
    .replace(/(.)\1+/g, '$1').replace(/(..)s$/, '$1'))).join(' ');
});
const flat = (t) => sound(t).replace(/ /g, '');
export const arabic = cache((t) => String(t).normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[٠-٩]/g, digits).replace(/[^\u0621-\u064a0-9]+/g, ' ').trim().replace(ARABIC_FILLER, '').split(' ').map((w) => (w.length > 4 ? w.replace(/^ال/, '') : w)).join(' '));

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
const nums = (x) => x.replace(/\D+/g, ' ').trim();
/** Nearly the same letters. Numbers must be right: 90 Street is not Road 9. */
const near = (x, y) => nums(x) === nums(y) && apart(x, y) <= slack(x, y);

/** Every way to write one answer: the name, what is in brackets, both sides of a slash, other names. */
const ways = cache((names) => names.split('\n').flatMap((a) => [a, a.replace(/\(.*?\)/g, ''), ...(a.match(/\(([^)]*)\)/)?.slice(1) ?? []), ...(a.includes('/') ? a.split('/') : [])]));

/**
 * Which answer does this mean? answers is a list of lists of names.
 * Returns the index, -1 when it is none of them, -2 when it could be several,
 * -3 when it is only a part of one (with whole: true, where a part is not enough).
 * wrong: things people type that look like an answer and are not one.
 * inside: "tv remote" is fine for "remote".
 */
export function find(typed, answers, { wrong, inside, whole } = {}) {
  typed = digits(typed);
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
    const exact = [(x) => isAr(x) && arabic(x) === t, (x) => isAr(x) && arabic(x).replace(/ /g, '') === f];
    for (const test of exact) { const i = only(test); if (i >= 0) return i; if (many) return -2; }
    if (wrong?.some((x) => isAr(x) && arabic(x) === t)) return -1;
    const part = (x) => isAr(x) && has(arabic(x), t);
    if (f.length > 4) tries.push((x) => { if (!isAr(x)) return false; const y = arabic(x).replace(/ /g, ''); return y.length > 3 && near(y, f); });
    if (f.length > 2) { if (whole) { for (const test of tries) { const i = only(test); if (i >= 0) return i; } return all.some((w) => w.some(part)) ? -3 : -1; } tries.unshift(part); }
    if (inside) tries.push((x) => isAr(x) && arabic(x).length > 2 && has(t, arabic(x)));
  } else {
    const b = bare(typed), t = sound(typed), f = flat(typed);
    if (!b) return -1;
    const first = all.findIndex((w) => bare(w[0]) === b);
    if (first >= 0) return first;
    const same = only((x) => bare(x) === b);
    if (same >= 0) return same;
    if (many) return -2;
    if (wrong?.some((x) => !ARABIC.test(x) && bare(x) === b)) return -1;
    // Its main name beats another answer's nickname.
    const main = all.map((w, i) => (flat(w[0]) === f ? i : -1)).filter((i) => i >= 0);
    if (main.length === 1) return main[0];
    const part = (x) => has(sound(x), t), typo = (x) => { const y = flat(x); return y[0] === f[0] && y.length > 4 && near(y, f); };
    tries.push((x) => flat(x) !== '' && flat(x) === f);
    if (whole) {
      if (f.length > 4) tries.push(typo);
      for (const test of tries) { const i = only(test); if (i >= 0) return i; }
      return b.length > 2 && all.some((w) => w.some(part)) ? -3 : -1;
    }
    if (b.length > 3 && !VAGUE.has(b)) tries.push(part);
    if (f.length > 4) tries.push(typo);
    if (inside) tries.push((x) => { const y = sound(x); return y.length > 2 && has(t, y); });
  }
  for (const test of tries) { const i = only(test); if (i >= 0) return i; if (many) return -2; }
  return -1;
}

/**
 * The missing word of a line. Somebody in a hurry may type the whole line, or the last few words
 * of it, so words from the line in front of the answer are ignored. 0 is right, -3 is only a part of it.
 */
export function within(typed, line) {
  const words = String(typed).trim().split(/\s+/), got = find(typed, [line.n], { whole: true });
  if (got === 0 || words.length < 2) return got;
  const norm = (w) => (ARABIC.test(w) ? arabic(w) : sound(w)), known = new Set(`${line.q} ${line.ar ?? ''}`.split(/[\s_]+/).filter(Boolean).map(norm));
  for (let i = 1; i < words.length && known.has(norm(words[i - 1])); i++) if (find(words.slice(i).join(' '), [line.n], { whole: true }) === 0) return 0;
  // The gap can be in the middle, with the rest of the line typed after it.
  for (let i = words.length - 1; i > 0 && known.has(norm(words[i])); i--) for (let j = 0; j < i && (!j || known.has(norm(words[j - 1]))); j++) if (find(words.slice(j, i).join(' '), [line.n], { whole: true }) === 0) return 0;
  return got;
}

/** Friends mix English, Franco and Arabic. These are one word each. */
const ONE = `ac, a c, air con, aircon, air condition, air conditioner, air conditioning, takyeef, takeef, تكييف
tv, television, telly, telefezyon, تلفزيون, تليفزيون
wifi, wi fi, internet, el net, انترنت, النت, واي فاي
shoes, shoe, heels, heel, high heels, gazma, kaab, جزمه, كعب
ok, okay, okey, oki, k, اوكي, اوك
phone, mobile, mobile phone, cell phone, telephone, telephon, موبايل, تليفون
car, 3arabeya, 3arabia, 3arbeya, عربيه
money, cash, floos, feloos, فلوس, كاش
food, akl, اكل
sleep, noom, nom, نوم
water, mayya, maya, مايه, ميه
charger, sha7en, شاحن
keys, key, mafatee7, mofta7, مفاتيح, مفتاح
traffic, za7ma, zahma, زحمه
mum, mom, mama, mother, ماما, امي
dad, baba, father, papa, بابا
coffee, ahwa, 2ahwa, قهوه
tea, shai, shay, شاي
bathroom, toilet, 7ammam, 7amam, wc, restroom, حمام
fries, french fries, batates, بطاطس
perfume, cologne, barfan, parfum, برفان
wallet, ma7faza, محفظه
bill, check, 7esab, el 7esab, حساب
laundry, ghaseel, غسيل
dog, kalb, كلب
cat, otta, قطه
home, house, beit, بيت
work, shoghl, شغل
cigarettes, cigarette, sagayer, سجاير`.split('\n').map((l) => l.split(', '));
/** sleeping is sleep, driving is drive. */
const stem = (w) => { const m = /^(.*[aeiou].*)ing$/.exec(w); if (m) w = m[1].length > 3 ? m[1].replace(/([^aeiouls])\1$/, '$1') : m[1]; return w.length > 3 ? w.replace(/([^aeiou])e$/, '$1') : w; };
const plain = (t) => (ARABIC.test(t) ? arabic(t) : bare(t).split(' ').map(stem).join(' '));
const SAME = ONE.flatMap(([to, ...rest]) => [to, ...rest].map((x) => [plain(x), to.replace(/ /g, '')])).sort((x, y) => y[0].length - x[0].length);
const mean = cache((t) => { let x = ` ${plain(t)} `; for (const [from, to] of SAME) if (x.includes(` ${from} `)) x = x.replaceAll(` ${from} `, ` ${to} `); return x.trim(); });
/** Little words that say nothing alone. */
const LITTLE = new Set('get got not you for his her your one all out off too how why who can have with from very when what that this mish mesh msh with'.split(' '));

/** "money in the car" is money, but "phone charger" is not a phone. */
const LINK = new Set('in on at to for with from of my your the a an all and w el fel fi fe early late more again up out off over under near next'.split(' '));
const few = new Set([...VAGUE, ...LITTLE].map(sound));

/** Did two people type the same thing? A bit kinder: "phone charger" is "charger", and "5 minutes" is 5. */
export function same(a, b) {
  [a, b] = [digits(a), digits(b)];
  const n = (t) => t.match(/[\p{L}\d]+/gu)?.filter((w) => /^\d+$/.test(w)).join(' ') ?? '', rest = (t) => t.replace(/[\p{L}\d]+/gu, (w) => (/^\d+$/.test(w) ? ' ' : w)).trim();
  if (n(a) || n(b)) return n(a) === n(b) && (!rest(a) || !rest(b) || same(rest(a), rest(b))) && (rest(a) + rest(b)).split(/\s+/).length < 5;
  [a, b] = [mean(a), mean(b)];
  const starts = (l, x) => l.startsWith(`${x} `) && LINK.has(l.slice(x.length + 1).split(' ')[0]);
  if (ARABIC.test(a) !== ARABIC.test(b)) return false;
  const [x, y] = ARABIC.test(a) ? [arabic(a), arabic(b)] : [sound(a), sound(b)], [fx, fy] = [x.replace(/ /g, ''), y.replace(/ /g, '')];
  if (!fx || !fy) return false;
  if (fx === fy || x.split(' ').sort().join() === y.split(' ').sort().join()) return true;
  const [short, long] = fx.length < fy.length ? [x, y] : [y, x];
  // A list of everything you can think of is not an answer.
  if (long.split(' ').length > short.split(' ').length + 2) return false;
  if (short.replace(/ /g, '').length > 2 && !few.has(short) && (ARABIC.test(a) ? has(long, short) : long.endsWith(` ${short}`) || starts(a, b) || starts(b, a))) return true;
  return Math.min(fx.length, fy.length) > 4 && fx[0] === fy[0] && near(fx, fy);
}
