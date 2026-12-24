/** Every name must find its own answer, and the spellings people really use must work. */
import { CARDS, LINES, PROMPTS } from '../data.js';
import { find, same } from '../match.js';
let bad = 0;
const no = (...m) => { bad++; if (bad < 60) console.log('BAD', ...m); };
const on = (c, t) => { const j = find(t, c.a.map((a) => a.n), { wrong: c.w, inside: c.f }); return j < 0 ? j : c.a[j].n[0]; };
let n = 0, own = 0;
for (const c of CARDS) for (const a of c.a) a.n.forEach((t, k) => { n++; const r = on(c, t); if (r !== a.n[0]) { if (k === 0) no(c.q, '/', t, '->', r); else own++; } });
console.log(n, 'names checked,', own, 'nicknames that need a longer spelling');
/** question: [what somebody types, the answer it is, or -1 when it must not count] */
const TYPED = {
  "Name something you find in koshary": [["cheese",-1]],
  "Name an Ahly player, past or present": [["ahmed fatouh",-1]],
  "Name something that always gets lost at home": [["tv remote","Remote"],["car keys","Keys"]],
  "Name something you buy from a koshk": [["phone charger","Charger"]],
  "Name something you see at an Egyptian wedding": [["wedding cake","Cake"]],
  "Name a PlayStation 2 game": [["gta san andreas","GTA"],["pes 6","PES"],["nfs most wanted","Need for Speed"]],
};
for (const [q, l] of Object.entries(TYPED)) { const c = CARDS.find((x) => x.q === q); if (!c) { no('no such question any more:', q); continue; } for (const [t, want] of l) { const r = on(c, t); if (r !== want && !(typeof want === 'string' && typeof r === 'string' && r.startsWith(want))) no(q, '/', t, '->', r, 'not', want); } }
for (const x of LINES) for (const t of x.n) if (find(t, [x.n], { whole: true }) !== 0) no('line', x.q, t);
for (const [a, b, w] of [['5', '5 minutes', 1], ['٥', '5', 1], ['5', '6', 0], ['5 minutes', '5 hours', 0], ['sea phone mama food money', 'money', 0], ['the phone charger', 'charger', 1], ['7abibi', 'habibi', 1], ['money', 'phone', 0], ['20', '20 pounds', 1], ['3ein', '3een', 1], ['شاحن', 'الشاحن', 1], ['AC', 'air conditioner', 1], ['تكييف', 'ac', 1], ['tv', 'television', 1], ['wifi', 'internet', 1], ['shoes', 'high heels', 1], ['sleep', 'sleeping', 1], ['drive', 'driving', 1], ['shop', 'shopping', 1], ['clean my room', 'cleaning my room', 1], ['ok', 'okay', 1], ['k', 'ok', 1], ['under the bed', 'bed', 1], ['behind the door', 'door', 1], ['fries', 'french fries', 1], ['mama', 'my mum', 1], ['ماما', 'mum', 1], ['charger phone', 'phone charger', 1], ['شاحن الموبايل', 'phone charger', 1], ['floos', 'money', 1], ['mobile', 'phone', 1], ['calling', 'call', 1], ['old', 'old man', 0], ['you', 'you and me', 0], ['king', 'ring', 0], ['dog', 'cat', 0], ['bed', 'bad', 0], ['tea', 'ten', 0], ['eat', 'eating', 1], ['sing', 'singing', 1], ['swim', 'swimming', 1], ['bill', 'fill', 0], ['car', 'cat', 0], ['سكر', 'قهوة', 0], ['phone', 'phone charger', 0], ['water', 'water bottle', 0], ['money', 'money in the car', 1], ['clean', 'clean my room', 1], ['sleep', 'sleeping all day', 1], ['fake call', 'call', 1]]) if (+same(a, b) !== w) no('same', a, b, 'not', w);
console.log(bad ? `${bad} problems` : 'all good');
process.exit(bad ? 1 : 0);
