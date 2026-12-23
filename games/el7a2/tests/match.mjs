/** Every name must find its own answer, and the spellings people really use must work. */
import { CARDS, EMOJI } from '../data.js';
import { find, same } from '../match.js';
let bad = 0;
const no = (...m) => { bad++; if (bad < 60) console.log('BAD', ...m); };
const on = (i, t) => { const c = CARDS[i], j = find(t, c.a.map((a) => a.n), { wrong: c.w, inside: c.f }); return j < 0 ? j : c.a[j].n[0]; };
let n = 0, own = 0;
CARDS.forEach((c, i) => c.a.forEach((a) => a.n.forEach((t, k) => { n++; const r = on(i, t); if (r !== a.n[0]) { if (k === 0) no(i, c.q, '/', t, '->', r); else own++; } })));
console.log(n, 'names checked,', own, 'nicknames that need a longer spelling');
for (const [i, t, want] of [
  [9, 'elmaadi', 'Maadi'], [9, 'elzamalek', 'Zamalek'], [9, 'elmohandeseen', 'Mohandessin'], [9, '6th of october', '6 October'], [9, '6th october', '6 October'], [13, 'el ahly', 'Ahly'], [13, 'al ahly', 'Ahly'], [13, 'ahli', 'Ahly'], [13, 'ahly club', 'Ahly'], [13, 'نادي الشمس', 'El Shams'], [13, 'club', -1],
  [6, 'ميدان التحرير', 'Tahrir'], [6, 'midan el tahrir', 'Tahrir'], [5, 'شارع صلاح سالم', 'Salah Salem'], [5, 'share3 el haram', 'El Haram'], [5, 'share3 el tes3een', '90 Street (El Teseen)'], [5, 'شارع 90', '90 Street (El Teseen)'], [5, '90th street', '90 Street (El Teseen)'], [5, 'road 9', 'Road 9'], [5, 'شارع 9', 'Road 9'],
  [12, 'جامعة عين شمس', 'Ain Shams'], [12, 'tanta university', 'Tanta'], [12, 'MSA University', 'MSA'], [2, 'maadi station', 'Maadi'], [14, 'king khufu', 'Khufu'], [14, 'ramses 3', 'Ramses III'], [14, 'ramses', 'Ramses II'], [15, 'queen nefertiti', 'Nefertiti'],
  [76, 'iceland', -1], [76, 'Angola', -1], [76, 'guinea', -1], [76, 'ireland', 'Ireland'], [18, 'rabat', -1], [18, 'aqaba', -1], [56, 'cheese', -1], [48, 'ahmed fatouh', -1], [1, 'city', -1], [0, 'north', -1], [0, 'kafr', -1], [75, 'serbia', -1], [78, 'poland', -1],
  [54, 'manuel neuer', 'Neuer'], [54, 'iker casillas', 'Casillas'], [54, 'mohamed el shenawy', 'El Shenawy'], [55, 'kylian mbappe', 'Mbappe'], [55, 'zinedine zidane', 'Zidane'], [74, 'tv remote', 'Remote'], [74, 'car keys', 'Keys'], [66, 'phone charger', 'Charger'], [68, 'wedding cake', 'Cake'], [95, 'gta san andreas', 'GTA'], [95, 'pes 6', 'PES'], [95, 'nfs most wanted', 'Need for Speed'], [31, 'mathaf el sham3', 'Mathaf El Sham3'], [2, '٦ أكتوبر', on(2, '6 October')],
]) { const r = on(i, t); if (r !== want && !(typeof want === 'string' && typeof r === 'string' && r.startsWith(want))) no(i, CARDS[i].q, '/', t, '->', r, 'not', want); }
const E = (e, t) => find(t, [EMOJI.find((x) => x.e === e).n], { whole: true });
for (const [e, t, w] of [['🔵🐘', 'elephant', -3], ['🔵🐘', 'the blue elephant', 0], ['🔵🐘', 'elfeel elazra2', 0], ['🔵🐘', 'الفيل الازرق', 0], ['🔵🐘', 'zzz', -1]]) if (E(e, t) !== w) no(e, t, E(e, t), 'not', w);
EMOJI.forEach((x) => x.n.forEach((t) => { if (find(t, [x.n], { whole: true }) !== 0) no('emoji', x.e, t); }));
for (const [a, b, w] of [['5', '5 minutes', 1], ['٥', '5', 1], ['5', '6', 0], ['5 minutes', '5 hours', 0], ['sea phone mama food money', 'money', 0], ['the phone charger', 'charger', 1], ['7abibi', 'habibi', 1], ['money', 'phone', 0], ['20', '20 pounds', 1], ['3ein', '3een', 1], ['شاحن', 'الشاحن', 1], ['AC', 'air conditioner', 1], ['تكييف', 'ac', 1], ['tv', 'television', 1], ['wifi', 'internet', 1], ['shoes', 'high heels', 1], ['sleep', 'sleeping', 1], ['drive', 'driving', 1], ['shop', 'shopping', 1], ['clean my room', 'cleaning my room', 1], ['ok', 'okay', 1], ['k', 'ok', 1], ['under the bed', 'bed', 1], ['behind the door', 'door', 1], ['fries', 'french fries', 1], ['mama', 'my mum', 1], ['ماما', 'mum', 1], ['charger phone', 'phone charger', 1], ['شاحن الموبايل', 'phone charger', 1], ['floos', 'money', 1], ['mobile', 'phone', 1], ['calling', 'call', 1], ['old', 'old man', 0], ['you', 'you and me', 0], ['king', 'ring', 0], ['dog', 'cat', 0], ['bed', 'bad', 0], ['tea', 'ten', 0], ['eat', 'eating', 1], ['sing', 'singing', 1], ['swim', 'swimming', 1], ['bill', 'fill', 0], ['car', 'cat', 0], ['سكر', 'قهوة', 0], ['phone', 'phone charger', 0], ['water', 'water bottle', 0], ['money', 'money in the car', 1], ['clean', 'clean my room', 1], ['sleep', 'sleeping all day', 1], ['fake call', 'call', 1]]) if (+same(a, b) !== w) no('same', a, b, 'not', w);
console.log(bad ? `${bad} problems` : 'all good');
process.exit(bad ? 1 : 0);
