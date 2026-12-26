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
  return (some.length ? some : words).map((w) => (/^\d+$/.test(w) ? w : w.replace(/([aeiou])h$/, '$1').replace(/[ae][iy]/g, 'i').replace(/c(?=[eiy])/g, 's').replace(/7/g, 'h').replace(/5/g, 'kh').replace(/8/g, 'gh').replace(/9/g, 's')
    .replace(/3(?=[aeiou])/g, '').replace(/([aeiou])3/g, '$1').replace(/3/g, 'a').replace(/2/g, '')
    .replace(/ph/g, 'f').replace(/ck|q|c(?![hei])/g, 'k').replace(/ee|ie|y/g, 'i').replace(/ou|oo|w(?=$)/g, 'u').replace(/e/g, 'i').replace(/o/g, 'u')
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
const slack = (x, y) => (Math.min(x.length, y.length) > 8 ? 2 : 1);
const nums = (x) => x.replace(/\D+/g, ' ').trim();
/** Nearly the same letters. Numbers must be right: 90 Street is not Road 9. */
const near = (x, y) => nums(x) === nums(y) && apart(x, y) <= slack(x, y);

/** Only the bones of a word: what is left when the vowels are gone and every way to write one sound is one letter.
 * mlou5iye, mlokhiye, molokheya and ملوخية are all "mlh". The letter qaf is said as k, or not at all, so there can be two. */
const LETTER = { ب: 'b', پ: 'b', ت: 't', ط: 't', ث: 't', ج: 'j', چ: 'S', گ: 'j', ح: 'H', خ: 'H', ه: 'H', د: 'd', ذ: 'd', ض: 'd', ر: 'r', ز: 'z', ظ: 'z', س: 's', ص: 's', ش: 'S', غ: 'j', ف: 'f', ڤ: 'f', ق: 'Q', ك: 'k', ل: 'l', م: 'm', ن: 'n' };
const bone = (w) => {
  if (/^\d+$/.test(w) && w.length > 1) return w;
  const x = ARABIC.test(w) ? [...w.replace(/^ال(?=..)/, '').replace(/[هة]$/, '')].map((c) => LETTER[c] ?? '').join('')
    : w.replace(/^(el|al)(?=.{3})/, '').replace(/tch|sch|sh|ch|\$/g, 'S').replace(/7'|kh|5|7/g, 'H').replace(/gh|8|3'/g, 'j').replace(/9'?/g, 's').replace(/6'?/g, 't').replace(/th/g, 't').replace(/dh/g, 'd').replace(/ph/g, 'f').replace(/[23]/g, '')
      .replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'Q').replace(/x/g, 'ks').replace(/p/g, 'b').replace(/v/g, 'f').replace(/g/g, 'j').replace(/h$/, '').replace(/h/g, 'H').replace(/[aeiouyw]/g, '');
  return x.replace(/(.)\1+/g, '$1');
};
const parts = (t) => (ARABIC.test(t) ? arabic(t) : String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u2019`]/g, '').replace(/[^a-z0-9$']+/g, ' ').trim()).split(' ').filter(Boolean);
export const bones = cache((t) => { const all = parts(t), some = all.filter((w) => !FILLER.test(w)), x = (some.length ? some : all).map(bone).join(''); return [...new Set([x.replace(/Q/g, 'k'), x.replace(/Q/g, '')])].map((y) => y.replace(/(\D)\1+/g, '$1')); });
const skinny = (t) => flat(t).replace(/(.)\1+/g, '$1').replace(/(..)h$/, '$1').replace(/[ae]$/, 'e');
/** An Arabic word as a pattern for every way to write it in Franco: كعب is ka3b, ka3eb and kaab, but never kibbeh.
 * Long vowels are written, short ones may be, and nothing hangs on at the end. */
const FRANCO = { ا: "[ae2']+", و: '[ouw]+', ي: '(?:[iy]|e(?!h))+', ب: '[bp]+', پ: '[bp]+', ت: 't+', ث: '(?:th|s+|t+)', ج: '(?:[gj]+|zh|dj)', چ: '(?:ch|tch|j|g)', گ: '[gk]+', ح: '[7h]+', خ: "(?:kh|7'|5+|k)", د: 'd+', ذ: '(?:dh|th|z+|d+)', ر: 'r+', ز: 'z+', س: '(?:s+|c)', ش: '(?:sh|ch|\\$)+',
  ص: "(?:9|s)+", ض: "(?:9'|dh|d)+", ط: '(?:6|t)+', ظ: "(?:6'|dh|th|z|d)+", ع: "(?:3|'|[ae])+", غ: "(?:gh|8|3'|g)+", ف: '(?:ph|f|v)+', ڤ: '[vf]+', ق: "[2qkg']*", ك: '(?:ck|k|c|q)+', ل: 'l+', م: 'm+', ن: 'n+', ه: 'h+', ء: "[2']?" };
const franco = cache((t) => new RegExp(`^${arabic(t).split(' ').map((w, i) => {
  let x = i || /^ال...?/.test(w) ? '(?:[aeiu]?l|[aeiu][sntdrzh]h?)?' : '(?:[ae]l)?';
  const c = [...w.replace(/^ال(?=...)/, '')];
  c.forEach((l, n) => { const end = n === c.length - 1; x += end && l === 'ه' ? (c[n - 1] === 'ي' ? '(?:[aei]+h?|h)?' : '(?:[aei]+h?|h)') : !n && l === 'ا' ? "[aeiou2']+" : end && l === 'ا' ? "[aeo]+h?" : FRANCO[l] ?? l; if (!end) x += '[aeiou]{0,2}'; });
  return x;
}).join('')}$`));
const latin = cache((t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2019`]/g, "'").replace(/[^a-z0-9$']+/g, '').replace(/^el(?=.{3})/, ''));
/** The same word in the two alphabets. */
const across = (ar, la) => { const x = latin(la); return x.length > 1 && arabic(ar).replace(/ /g, '').length > 1 && franco(ar).test(x); };
const starts_ = (t) => { const c = skinny(t)[0]; return 'aeiou'.includes(c) ? 'a' : c; };
/** Only two kinds of vowels, front and back: Franco swaps a, e and i all the time, but rarely one of them for an o. */
const rough = cache((t) => skinny(t).replace(/[aei]+/g, 'a').replace(/[ou]+/g, 'o'));
/** A qaf is a k or nothing at all. */
const said = (t) => [rough(t), rough(String(t).replace(/q/gi, '2'))];
/** The same bones, and vowels that are not too far off. The fewer bones, the closer the rest has to be. */
const boned = (a, b) => {
  const x = ARABIC.test(a), y = ARABIC.test(b);
  if (x !== y) return x ? across(a, b) : across(b, a);
  if (x) return bones(a).some((k) => k.length > 2 && bones(b).includes(k)) && apart(arabic(a), arabic(b), 1) <= 1;
  return starts_(a) === starts_(b) && bones(a).some((k) => k.length > 1 && bones(b).includes(k) && (k.length > 2 ? apart(rough(a), rough(b), 1) <= (k.length > 3 ? 1 : 0) : /[235789]/.test(a + b) ? said(a).some((x) => said(b).includes(x)) : flat(a) === flat(b)));
};


/** Every way to write one answer: the name, what is in brackets, both sides of a slash, other names. */
const ways = cache((names) => names.split('\n').flatMap((a) => [a, a.replace(/\(.*?\)/g, ''), ...(a.match(/\(([^)]*)\)/)?.slice(1) ?? []), ...(a.includes('/') ? a.split('/') : [])]).filter((x) => x.trim()));
/** Words that say nothing about which answer it is. */
const STOP = new Set('i im ive id my me we our us the a an to of in on at with your you he she his her they them their is are it its and or for do does did dont doesnt cant wont not no be been was am have has had get got getting go going someone somebody something people person too much so very all always just that this from by up out off when what who how el al fi fel b bel w wel 3al 3ala ma mou mesh mish really some any more under over behind inside near next'.split(' '));
const content = cache((t) => (ARABIC.test(t) ? arabic(t).split(' ').filter((w) => w.length > 2) : bare(t).split(' ').filter((w) => !STOP.has(w)).map((w) => (/[235789]/.test(w) ? sound(w) : w.replace(/^(.{3,})ing$/, '$1').replace(/(..[^s])s$/, '$1')))).join(' '));

/**
 * Which answer does this mean? answers is a list of lists of names. Returns the index, or -1 when it is none of them.
 * It starts strict and gets kinder. When it could be several, it is one that nobody has yet (taken: a Set).
 */
export function find(typed, answers, { taken, open } = {}) {
  typed = digits(typed).trim();
  const ar = ARABIC.test(typed), b = ar ? arabic(typed) : bare(typed);
  if (!b) return -1;
  const all = answers.map((names) => ways(names.join('\n'))), alike_ = (x) => ARABIC.test(x) === ar;
  const pick = (test) => { let first = -1; for (let i = 0; i < all.length; i++) if (all[i].some(test)) { if (!taken?.has(i)) return i; if (first < 0) first = i; } return first; };
  const f = ar ? b.replace(/ /g, '') : flat(typed), m = mean(typed), plain_ = (x) => (ar ? arabic(x) : bare(x)), flat_ = (x) => (ar ? arabic(x).replace(/ /g, '') : flat(x));
  // The name itself comes before another answer's nickname.
  const main = all.findIndex((w) => plain_(w[0]) === b); if (main >= 0) return main;
  const tests = [
    (x) => alike_(x) && plain_(x) === b,
    (x) => alike_(x) && flat_(x) !== '' && flat_(x) === f,
    (x) => mean(x) === m,
    (x) => boned(x, typed),
  ];
  for (const t of tests) { const i = pick(t); if (i >= 0) return i; }
  // "my phone charger" is a charger, and "stuck in traffic" is traffic. The most words in common wins.
  const T = content(typed).split(' ').filter(Boolean), one = b.split(' ').length === 1;
  if (T.length && !(one && (b.length < 4 || VAGUE.has(b)))) {
    let best = 0, at = -1;
    all.forEach((w, i) => { for (const x of w) if (alike_(x)) {
      const X = content(x).split(' ').filter(Boolean), both = X.filter((y) => T.includes(y));
      if (!both.length || (open ? both.length < X.length || both.length < T.length : both.length < X.length && both.length < T.length)) continue;
      const long = both.join('').length; if (long < 3 || (both.length === 1 && VAGUE.has(both[0]))) continue;
      const score = long + (both.length === X.length ? 0.5 : 0) + (X.length === T.length ? 0.2 : 0) + (taken?.has(i) ? 0 : 0.1);
      if (score > best) { best = score; at = i; }
    } });
    if (at >= 0) return at;
  }
  // A real typo is nobody's answer: it stands as its own, and the friends decide.
  return -1;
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
cigarettes, cigarette, sagayer, dokhan, smoking, سجاير, دخان
bread, khobez, 5ebez, 5obz, 3eish, 3aish, خبز, عيش
chicken, djej, jej, fera5, farrouj, دجاج, فراخ, فروج
tomato, tomatoes, banadoura, bandora, 2ota, tamatem, بندورة, طماطم, قوطة
potato, potatoes, batata, batates, بطاطا
yogurt, laban, zabady, لبن, زبادي
milk, 7alib, 7aleeb, حليب
meat, la7me, la7ma, لحمة
rice, riz, رز
egg, eggs, beid, بيض
cheese, jebne, jibne, gebna, جبنة
garlic, toum, tom, ثوم
sweets, sweet, 7elo, candy, dessert, حلو
shisha, argile, arguile, nargile, hookah, اركيلة, شيشة
mate, matte, متة
grandma, teta, tete, nana, sitto, تيتا, ستي
grandpa, jeddo, geddo, جدو
uncle, 3ammo, ammo, khalo, 5alo, عمو, خالو
aunt, tante, khalto, 3ammo, خالتو, عمتو
brother, akhi, 5ayi, bro, اخي
sister, ekhti, 5ti, sis, اختي
friend, friends, rfi2, sadi2, صديق, رفيق
wedding, 3ers, 3eres, fara7, عرس, فرح
bride, 3arous, 3aroosa, عروس
groom, 3aris, 3arees, عريس
music, aghani, songs, song, اغاني
slipper, slippers, sha7ata, shi7ata, shebsheb, شحاطة, شبشب
sea, beach, ba7r, bahr, بحر
fight, khena2a, khnaka, argue, arguing, argument, خناقة
gold, dahab, دهب, ذهب
school, madrase, madrasa, مدرسة
university, uni, jam3a, gam3a, جامعة
exam, exams, test, emte7an, fa7es, امتحان, فحص
teacher, ostaz, estez, miss, استاذ
doctor, daktor, 7akim, دكتور
hungry, jou3an, ga3an, جوعان, جعان
tired, ta3ban, ta3bane, تعبان
sick, ill, mared, مريض
late, me2akher, met2akher, متاخر
yes, eh, aywa, aiwa, اي, ايوه
no, la2, la2a, لا, لأ
damascus, sham, el sham, dimash2, دمشق, الشام
aleppo, 7alab, حلب
homs, 7oms, حمص
turkey, tarkiya, tukiya, تركيا
egypt, masr, مصر
syria, soria, souria, سوريا
football, soccer, tabe, kora, كورة, طابة
picture, pictures, photo, photos, selfie, sowar, صور
gift, present, hdiye, hedeya, هدية
clothes, teyab, hdoum, lebs, تياب, هدوم
barbecue, bbq, shawi, mashawi, grill, شوي, مشاوي
juice, 3aseer, 3asir, عصير
nuts, moukassarat, مكسرات`.split('\n').map((l) => l.split(', '));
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

const has = (long, short) => ` ${long} `.includes(` ${short} `);
/** Did two people type the same thing? A bit kinder: "phone charger" is "charger", and "5 minutes" is 5. */
export function same(a, b) {
  [a, b] = [digits(a), digits(b)];
  const n = (t) => t.match(/[\p{L}\d]+/gu)?.filter((w) => /^\d+$/.test(w)).join(' ') ?? '', rest = (t) => t.replace(/[\p{L}\d]+/gu, (w) => (/^\d+$/.test(w) ? ' ' : w)).trim();
  if (n(a) || n(b)) return n(a) === n(b) && (!rest(a) || !rest(b) || same(rest(a), rest(b))) && (rest(a) + rest(b)).split(/\s+/).length < 5;
  if (boned(a, b)) return true;
  [a, b] = [mean(a), mean(b)];
  const starts = (l, x) => l.startsWith(`${x} `) && LINK.has(l.slice(x.length + 1).split(' ')[0]);
  if (a === b || boned(a, b)) return true;
  if (ARABIC.test(a) !== ARABIC.test(b)) return false;
  const [x, y] = ARABIC.test(a) ? [arabic(a), arabic(b)] : [sound(a), sound(b)], [fx, fy] = [x.replace(/ /g, ''), y.replace(/ /g, '')];
  if (!fx || !fy) return false;
  if (fx === fy || x.split(' ').sort().join() === y.split(' ').sort().join()) return true;
  const [short, long] = fx.length < fy.length ? [x, y] : [y, x];
  const [p, q] = [content(a), content(b)];
  if (p && p === q && p.length > 2 && !few.has(p)) return true;
  // A list of everything you can think of is not an answer.
  if (long.split(' ').length > short.split(' ').length + 2) return false;
  if (short.replace(/ /g, '').length > 2 && !few.has(short) && (ARABIC.test(a) ? has(long, short) : long.endsWith(` ${short}`) || starts(a, b) || starts(b, a))) return true;
  return false;
}
