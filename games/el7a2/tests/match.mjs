/** The spellings people really use must find their answer, and every name must find its own. */
import { CARDS } from '../data.js';
import { find, same } from '../match.js';
let bad = 0; const no = (...m) => { bad++; if (bad < 70) console.log('BAD', ...m); };
const on = (c, t) => { const j = find(t, c.a.map((a) => a.n)); return j < 0 ? -1 : c.a[j].n[0]; };
let n = 0, own = 0;
for (const c of CARDS) for (const a of c.a) a.n.forEach((t, k) => { n++; const r = on(c, t); if (r === -1 || (k === 0 && r !== a.n[0])) no(c.q, '/', t, '->', r, 'not', a.n[0]); else if (r !== a.n[0]) own++; });
console.log(n, 'names checked,', own, 'nicknames that mean another answer first');
/** question: [what somebody types, the answer, or -1 when it is not on the list] */
const TYPED = {
  'Name a Syrian city or town': [['7alab', 'Aleppo'], ['halab', 'Aleppo'], ['حلب', 'Aleppo'], ['dimashk', 'Damascus'], ['the sham', 'Damascus'], ['ladi2iyye', 'Latakia'], ['lattaqia', 'Latakia'], ['tartoos', 'Tartus'], ['deir ezzour', 'Deir ez-Zor'], ['qamshli', 'Qamishli'], ['2amshli', 'Qamishli'], ['swaidaa', 'Sweida'], ['دير الزور', 'Deir ez-Zor'], ['paris', -1]],
  'Name something on a Syrian breakfast table': [['zeit w zaatar', 'Zeit w za3tar'], ['zayt', 'Zeit w za3tar'], ['lebne', 'Labneh'], ['lebneh', 'Labneh'], ['jibneh', 'Cheese'], ['makdoos', 'Makdous'], ['zaytoun', 'Olives'], ['bed ma2li', 'Eggs'], ['biyd', 'Eggs'], ['5obez', 'Bread'], ['mrabba meshmosh', 'Jam'], ['shay', 'Tea'], ['زعتر', 'Zeit w za3tar'], ['fatteh 7omos', 'Fatteh']],
  'Name a dish teta cooks better than any restaurant': [['mlou5iye', 'Mloukhiye'], ['mulukhiyah', 'Mloukhiye'], ['yabraq', 'Yabra2'], ['kebbeh', 'Kibbeh'], ['kubbeh', 'Kibbeh'], ['kousa mahshi', 'Ma7shi'], ['shakriyye', 'Shakriye'], ['maqlube', 'Ma2loube'], ['harra2 esb3o', 'Harra2 osb3o'], ['كبة', 'Kibbeh'], ['mjadara', 'Mjaddara']],
  'Name something in a Syrian sweet shop': [['knafe', 'Knafeh'], ['kunefe', 'Knafeh'], ['baqlawa', 'Baklava'], ['mamoul', 'Ma3moul'], ['halawet el jibneh', 'Halawet el jebn'], ['bouza', 'Ice cream'], ['8raybe', 'Ghraybe'], ['zunoud el sitt', 'Znoud el sit']],
  "Name a Syrian word Egyptians don't understand": [['shou', 'Shu'], ['halla2', 'Hal2'], ['hal2', 'Hal2'], ['kteer', 'Ktir'], ['3an jadd', '3anjad'], ['lesh', 'Leish'], ['addeish', '2addesh'], ['شو', 'Shu']],
  'Name an Arab singer everyone knows': [['fairouz', 'Fairuz'], ['fayrooz', 'Fairuz'], ['kazem', 'Kadim Al Sahir'], ['nansy', 'Nancy Ajram'], ['3amr diab', 'Amr Diab'], ['wassouf', 'George Wassouf'], ['george wasouf', 'George Wassouf'], ['ragheb', 'Ragheb Alama'], ['فيروز', 'Fairuz'], ['elisa', 'Elissa'], ['oum kalthum', 'Umm Kulthum']],
  'Name something that always gets lost at home': [['tv remote', 'Remote'], ['the remote control', 'Remote'], ['my car keys', 'Keys']],
  'Name an app that eats your time': [['insta', 'Instagram'], ['instgram', 'Instagram'], ['tik tok', 'TikTok'], ['watsapp', 'WhatsApp'], ['whats app', 'WhatsApp'], ['انستا', 'Instagram'], ['تيك توك', 'TikTok']],
  'Name an excuse for being late': [['traffic was crazy', 'Traffic'], ['stuck in traffic', 'Traffic'], ['za7me', 'Traffic'], ['زحمة', 'Traffic']],
  'Name an American restaurant or fast food chain': [['mcdonalds', "McDonald's"], ['mac', "McDonald's"], ['kfc', 'KFC']],
};
for (const [q, l] of Object.entries(TYPED)) { const c = CARDS.find((x) => x.q === q); if (!c) { no('no such question:', q); continue; } for (const [t, want] of l) { const r = on(c, t); if (r !== want) no(q, '/', t, '->', r, 'not', want); } }
// Any Franco spelling is the word, in both alphabets. A word that only looks a bit like it is not, and neither is a typo.
for (const [ar, yes, not] of [['كعب', 'ka3b kaab ka3eb ka3ab kaeb', 'kibbeh kitab kalb'], ['قهوة', '2ahwe ahwe qahwa kahwe 2ahwa', 'cheese'], ['خبز', '5ebz khebez khobz 5obez', 'beard'], ['حلب', '7alab halab 7aleb', 'milky'], ['بيت', 'beit bayt', 'bat boat'], ['ملوخية', 'mlou5iye mlokhiye molokheya mloukhiyeh', 'milk']]) {
  for (const x of yes.split(' ')) if (find(x, [['zzz'], [ar]], {}) !== 1) no(`${x} should be ${ar}`);
  for (const x of not.split(' ')) if (find(x, [['zzz'], [ar]], {}) !== -1) no(`${x} is not ${ar}`);
}
for (const [x, l] of [['kibbeh', ['High heels', 'heels', 'ka3eb', 'كعب']], ['fine', ['Phone', 'mobile']], ['math', ['Mat']], ['safe', ['Sale']]]) if (find(x, [l], {}) !== -1) no(`${x} is not ${l[0]}`);
for (const [a, b, w] of [['5', '5 minutes', 1], ['٥', '5', 1], ['5', '6', 0], ['5 minutes', '5 hours', 0], ['sea phone mama food money', 'money', 0], ['the phone charger', 'charger', 1], ['7abibi', 'habibi', 1], ['money', 'phone', 0], ['20', '20 pounds', 1], ['3ein', '3een', 1], ['شاحن', 'الشاحن', 1], ['AC', 'air conditioner', 1], ['تكييف', 'ac', 1], ['tv', 'television', 1], ['wifi', 'internet', 1], ['shoes', 'high heels', 1], ['sleep', 'sleeping', 1], ['drive', 'driving', 1], ['ok', 'okay', 1], ['under the bed', 'bed', 1], ['fries', 'french fries', 1], ['mama', 'my mum', 1], ['ماما', 'mum', 1], ['شاحن الموبايل', 'phone charger', 1], ['floos', 'money', 1], ['mobile', 'phone', 1], ['old', 'old man', 0], ['king', 'ring', 0], ['dog', 'cat', 0], ['tea', 'ten', 0], ['eat', 'eating', 1], ['bill', 'fill', 0], ['car', 'cat', 0], ['سكر', 'قهوة', 0], ['phone', 'phone charger', 0], ['money', 'money in the car', 1],
  ['7alab', 'aleppo', 1], ['الشام', 'damascus', 1], ['yabra2', 'yabraq', 1], ['mlou5iye', 'ملوخية', 1], ['kebbeh', 'كبة', 1], ['kibbe', 'kebbeh', 1], ['mate', 'matte', 1], ['teta', 'grandma', 1], ['argile', 'shisha', 1], ['shawerma', 'shawarma', 1], ['شاورما', 'shawarma', 1], ['homs', 'hama', 0], ['makdous', 'mansaf', 0], ['tabbouleh', 'tabouli', 1], ['ktir', 'kteer', 1]]) if (+same(a, b) !== w) no('same', a, b, 'not', w);
console.log(bad ? `${bad} problems` : 'all good');
process.exit(bad ? 1 : 0);
