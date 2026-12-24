/**
 * The ten vehicles, the man who parks them, and the roads they take.
 * A vehicle is a side view on a 120 by 72 stage, driving to the right. Classes instead of colours, so that the
 * team's own colour fills it: b body, b2 cream, g glass, k black, w white, y yellow, r red, s skin, t brown, l a line.
 */
const box = (c, x, y, w, h, r = 0) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`, p = (c, d) => `<path class="${c}" d="${d}"/>`, o = (c, x, y, r) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
/** What everybody calls them. */
export const NAMES = ['El Osta', 'El Saroukh', 'El Te2eel', 'El Tayyar', 'El Embrator', 'El Zaffa', 'El 3alamy', 'Ameeret el Nil', 'Robabekya', '3arabeyet Baba'];
export const CAST = [
  // 0 the old taxi: white wings, a suitcase tied to the roof
  { eye: [74, 30, 0.78], wheels: [[29, 58, 9], [92, 58, 9]], art: box('t', 44, 3, 24, 11, 2) + p('l thin', 'M51 3v11M61 3v11M38 18l2-4h36l2 4') + p('b', 'M6 57V41q0-5 5-5h18l8-14q2-4 7-4h32q5 0 7 4l8 14h16q6 0 6 6v15z') + p('b2', 'M6 57V41q0-5 5-5h14l-3 21zM97 57l-2-21h12q6 0 6 6v15z') + p('g', 'M37 35l6-11h13v11zM62 35V24h13l7 11z') + o('y', 108, 46, 3.4) + p('l thin', 'M59 38v16') },
  // 1 the microbus: flat nose, three windows, the door that never shuts, a hand asking how many
  { eye: [85, 27, 0.8], wheels: [[27, 59, 8.5], [91, 59, 8.5]], art: p('b', 'M5 58V17q0-8 8-8h73q9 0 13 8l9 18q6 2 6 9v14z') + p('b2', 'M5 41h108l1 8H5z') + box('g', 11, 16, 13, 15, 2) + box('g', 28, 16, 13, 15, 2) + p('g', 'M71 16h15q4 0 6 4l8 15H71z') + box('k', 47, 15, 17, 38, 2) + p('l', 'M68 12v42') + p('l arm', 'M56 26L50 6') + o('s', 49, 5, 3.6) + o('y', 109, 45, 3) },
  // 2 the truck: painted triangles, and mattresses higher than the law
  { eye: [94, 27, 0.78], wheels: [[20, 59, 8.5], [42, 59, 8.5], [98, 59, 8.5]], art: p('w', 'M9 19q-6-7 2-9h52q9 2 3 9z') + p('r', 'M13 10q-5-7 3-9h44q8 2 3 9z') + p('l thin', 'M26 1v18M49 1v18') + box('b2', 3, 19, 72, 35, 2) + p('c', 'M6 51l11-15 11 15zM28 51l11-15 11 15zM50 51l11-15 11 15z') + p('l thin', 'M3 33h72') + p('c', 'M9 23l6 8 6-8zM29 23l6 8 6-8zM49 23l6 8 6-8z') + p('b', 'M79 57V17q0-6 6-6h12q6 0 9 7l6 14q5 2 5 8v17z') + p('g', 'M84 18h12q4 0 5 4l5 12H84z') + p('k', 'M3 53h75v5H3z') + o('y', 112, 46, 3) },
  // 3 the delivery scooter: a box bigger than the scooter, a helmet on the elbow
  { eye: [69, 15, 0.56], wheels: [[24, 59, 8.5], [96, 59, 8.5]], art: box('b', 5, 15, 35, 30, 4) + p('l thin', 'M5 26h35') + p('b', 'M14 57q1-10 14-10h26q8 0 10 8h14q5 0 7-6l7-21h7l3 25q2 6-3 6h-9q-3-3-9 0-9 2-14 2H40q-2-8-14-8-6 0-8 4z') + p('w', 'M46 47q-3-20 10-24h12q8 2 8 12l-7 4 1 8z') + p('l', 'M60 47l10 1 4 8M66 31l12 6 9-5') + o('s', 66, 15, 12) + p('k', 'M54 13q0-13 13-13 9 0 11 7-12-2-16 1-2 5-8 5z') + p('r', 'M74 41a7.5 7.5 0 1 1 10-8l-5 1z') + p('l', 'M92 27l-6-2') + o('y', 98, 36, 3) },
  // 4 the tuk-tuk: egg nose, cloth roof with a fringe, a speaker as big as the seat
  { eye: [69, 32, 0.78], wheels: [[25, 59, 8.5], [97, 59, 8.5]], art: box('k', 13, 24, 17, 22, 2) + o('w', 21.5, 35, 5.5) + p('l', 'M10 22v20M55 22v20M84 24l9 20') + p('b', 'M6 58V43h62l2 8h16l4-10q12 1 17 9 4 8-2 8z') + p('k', 'M4 22q2-15 20-17h38q14 0 24 17z') + p('fringe', 'M7 25h77') + o('y', 103, 47, 3.2) + p('l', 'M92 42l5-7') + p('c', 'M94 35h8v-6h-8z') },
  // 5 the wedding car: a bow on the nose, flowers at the back, ribbon all over
  { eye: [72, 29, 0.76], wheels: [[28, 58, 9], [93, 58, 9]], art: p('b', 'M4 57V42q0-5 6-6l20-3 14-12q4-3 9-3h20q7 0 11 5l9 11 14 3q9 2 9 10v10z') + p('g', 'M37 33l10-9h10v9zM63 24h11q4 0 6 2l6 7H63z') + p('ribbon', 'M60 18v38M60 18l45 24M4 44h112') + o('r', 10, 32, 5) + o('w', 18, 28, 5) + o('r', 26, 31, 5) + o('y', 15, 36, 4) + p('w', 'M101 39l-11-9q-3 7 1 13zM101 39l12-8q3 7-2 13z') + o('r', 101, 39, 3.6) + p('l thin', 'M2 47q-6 2-1 5t-2 6') },
  // 6 the bread bicycle: one hand on the bar, a tray of bread on the head
  { eye: [64, 27, 0.54], wheels: [[30, 55, 12], [91, 55, 12]], spokes: 1, art: p('l bike', 'M30 55l14-20h32l15 20M44 35l14 20h-28M58 55l18-20M76 35l-3-8h9') + p('b', 'M42 33q-1-3 4-3h27l2 5-15 14q-3 2-5-1z') + p('l', 'M56 47l2 8h6') + p('w', 'M44 39q0-12 10-14h9q9 2 8 12z') + p('l', 'M66 33l12 0M48 28L38 14') + o('s', 62, 27, 10.5) + p('b2', 'M52 22q3-8 11-7 8 0 9 6z') + box('t', 6, 10, 108, 6, 2) + Array.from({ length: 8 }, (_, i) => `<ellipse class="bread" cx="${15 + i * 13}" cy="7.5" rx="7.4" ry="4"/>`).join('') },
  // 7 the party boat, on its trailer
  { eye: [91, 40, 0.72], wheels: [[38, 61, 6.5], [66, 61, 6.5]], art: p('l', 'M22 32V14M84 32V14M20 57h62') + p('b2', 'M14 15q38-12 78 0z') + p('ribbon', 'M35 8v6M54 6v7M72 8v6') + box('k', 44, 20, 17, 12, 2) + o('w', 52.5, 26, 3.6) + p('b', 'M2 31h97q10-2 18-15 1 28-19 38H22Q6 51 2 31z') + p('b2', 'M3 36h108l-3 6H5z') + p('l thin', 'M14 15Q8 24 4 30M92 15q12 6 24 3') + [[8, 24, 'y'], [100, 19, 'r'], [109, 20, 'y'], [29, 18, 'r'], [40, 17, 'y'], [66, 17, 'r'], [77, 18, 'y']].map(([x, y, c]) => o(`${c} bulb`, x, y, 3)).join('') },
  // 8 the junk cart: a fridge lying down, a stool on top of it, an old TV that looks where it is going
  { eye: [85, 27, 0.78], wheels: [[31, 57, 11.5], [87, 57, 11.5]], spokes: 1, art: p('l', 'M19 17V3M41 17V3M19 9h22') + box('t', 14, 13, 32, 6, 2) + box('b2', 6, 19, 54, 23, 4) + p('l', 'M42 19v23M48 26v8M36 26v8') + p('l', 'M85 13L75 2M85 13L97 2') + box('t', 63, 12, 49, 30, 4) + box('g', 68, 16, 33, 22, 5) + o('w', 106.5, 21, 2.6) + o('w', 106.5, 30, 2.6) + box('b', 2, 41, 113, 11, 3) + p('ribbon', 'M7 46.5h103') },
  // 9 the sports car: too low, a wing that is too big, a plaster on the door
  { eye: [71, 35, 0.64], wheels: [[27, 59, 8.5], [94, 59, 8.5]], art: p('l', 'M10 27l4 13M22 27l1 10') + p('b', 'M1 21h30l-2 7H3z') + p('b', 'M4 58V47q0-6 8-7l24-4 14-9q5-3 12-3h6q8 0 14 5l12 9 14 4q10 3 9 11v5z') + p('g', 'M43 37l11-7h7v7zM66 30h4q5 0 8 3l6 5H66z') + p('ribbon', 'M8 46l58-4 48 7') + p('y', 'M106 46l10 3-1 4-10-2z') + p('b2', 'M50 47l9-3 2 5-9 3z') + p('flame', 'M3 53q-6-1-11 2 5 3 11 1z') },
];
const EYES = '<g class="open"><ellipse cx="-7" cy="0" rx="6.8" ry="7.8"/><ellipse cx="7" cy="0" rx="6.8" ry="7.8"/><g class="pupil"><circle cx="-5" cy="1" r="3.4"/><circle cx="9" cy="1" r="3.4"/></g></g><path class="glad" d="M-13 3q6-9 12 0M2 3q6-9 12 0"/><path class="dead" d="M-12-5l9 9m0-9l-9 9M4-5l9 9m0-9l-9 9"/><path class="brow" d="M-14-9l12 4M14-9L2-5"/>';
const wheel = (r, spokes) => `<g class="wheel${spokes ? ' spoked' : ''}"><circle r="${r}"/><path d="${spokes ? `M0 ${-r}V${r}M${-r} 0H${r}M${-r * 0.7} ${-r * 0.7}L${r * 0.7} ${r * 0.7}M${r * 0.7} ${-r * 0.7}L${-r * 0.7} ${r * 0.7}` : `M0 ${-r + 3}V${r - 3}M${-r + 3} 0H${r - 3}`}"/></g>`;
/** mood: happy, sad, scared, angry, dead, sleep, or nothing. */
export const ride = (c, mood = '', colour = '') => { const x = CAST[c]; return `<svg class="ride ${mood}" viewBox="0 0 120 70" style="--c:${colour}" aria-hidden="true"><g class="body">${x.art}<g transform="translate(${x.eye[0]} ${x.eye[1]}) scale(${x.eye[2]})"><g class="eyes">${EYES}</g></g></g>${x.wheels.map(([a, b, r]) => `<g transform="translate(${a} ${b})">${wheel(r, x.spokes)}</g>`).join('')}</svg>`; };
/**
 * The sayes. His face hardly moves: the arm does the talking.
 * Poses: call (come, come), stop (flat palm), point, tea, pay (open palm), shrug, bow.
 */
const ARM = {
  call: ['M66 78Q86 70 84 44', 84, 38], stop: ['M66 78Q88 74 88 52', 88, 46], point: ['M66 80Q80 82 96 70', 100, 68], tea: ['M66 80Q84 88 72 66', 71, 62], pay: ['M66 82Q84 92 98 82', 102, 80], shrug: ['M66 80Q86 84 90 62', 91, 57], bow: ['M66 80Q70 98 46 88', 42, 86],
};
const HAND = {
  call: '<path class="s" d="M78 40V24q3-4 5 0v9q1-14 5-10l1 11q4-9 6-4l-3 13q-4 9-11 5-5-3-3-8z"/>', stop: '<path class="s" d="M80 50V32q2-4 5 0V26q3-4 5 0v5q3-3 5 1v5q3-2 4 1v10q-2 11-11 10-7-1-8-8z"/>',
  point: '<path class="s" d="M92 62h22q4 3 0 6h-9q3 6-3 9-9 2-12-5z"/>', tea: '<path class="s" d="M62 60q8-8 16 0 2 9-8 10-9-1-8-10z"/><path class="tea" d="M65 42h13l-2 17q-4 3-9 0z"/>',
  pay: '<path class="s" d="M92 78q12-9 25-7 3 3-2 5 5 1 2 5-10 9-20 7-8-4-5-10z"/>', shrug: '<path class="s" d="M84 60q-1-14 6-15 3-6 6 0 6-1 6 4 5 3 1 8-9 12-19 3z"/>', bow: '<path class="s" d="M50 92q-14 1-15-6 1-7 14-5z"/>',
};
export const host = (pose = 'call') => { const [d, x, y] = ARM[pose] ?? ARM.call; return `<svg class="host ${pose}" viewBox="0 0 122 104" aria-hidden="true"><path class="shirt" d="M8 106V88q0-18 20-20h22q22 1 22 20v18z"/><path class="vest" d="M17 106V73q5-5 12-5l10 14 11-14q8 0 13 5v33z"/><path class="tape" d="M17 91h46"/>${pose === 'shrug' ? '<path class="arm" d="M14 80Q-2 84-1 66"/><path class="sleeve" d="M14 80Q-2 84-1 66"/>' : ''}<path class="s" d="M30 60h19v11q-9 9-19 0z"/><path class="s" d="M20 32h39v18q-1 17-19.500 17T20 50z"/><path class="s" d="M20 42q-6-2-6 4t7 6M59 42q6-2 6 4t-7 6"/><path class="cap" d="M18 33q-1-24 21-24 21 0 21 21l11 4q2 4-4 4H20q-2 0-2-5z"/><path class="lid" d="M27 45h9M44 45h9"/><g class="look"><circle cx="33" cy="47.500" r="2.200"/><circle cx="50" cy="47.500" r="2.200"/></g><path class="tash" d="M40 54q-7-5-14 3 1 5 14 2 13 3 14-2-7-8-14-3z"/><path class="cord" d="M29 70q10 24 20 0"/><path class="whistle" d="M35 83h11v7H35z"/><g class="reach"><path class="arm" d="${d}"/><path class="sleeve" d="${d}"/>${HAND[pose] ?? HAND.call}</g></svg>`; };
/** A new trip every game. Six stops: a game alone skips the fifth, and the sixth is always the final. */
export const ROUTES = [
  { n: 'Sahel. We said 6.', stops: [['Road 90', 'شارع التسعين'], ['Ring Road', 'الدائري'], ['Rod El Farag', 'محور روض الفرج'], ['Dabaa Road', 'محور الضبعة'], ['El Alamein', 'العلمين'], ['El Sahel', 'الساحل']] },
  { n: 'Coffee, 5 minutes away', stops: [['Road 90', 'شارع التسعين'], ['The U-turn', 'اليو تيرن'], ['El Banafseg', 'البنفسج'], ['El Narges', 'النرجس'], ['Another U-turn', 'يو تيرن تاني'], ['Road 90, again', 'التسعين تاني']] },
  { n: 'Lunch at Teta’s', stops: [['Road 90', 'شارع التسعين'], ['Makram Ebeid', 'مكرم عبيد'], ['Abbas El Akkad', 'عباس العقاد'], ['El Merghany', 'الميرغني'], ['Korba', 'الكوربة'], ['Roxy', 'روكسي']] },
  { n: 'Dahab, in one go', stops: [['Suez Road', 'طريق السويس'], ['Suez Tunnel', 'نفق السويس'], ['Ras Sedr', 'رأس سدر'], ['El Tor', 'الطور'], ['Sharm El Sheikh', 'شرم الشيخ'], ['Dahab', 'دهب']] },
  { n: 'Koshary, 2 a.m.', stops: [['Road 90', 'شارع التسعين'], ['Salah Salem', 'صلاح سالم'], ['Ramses', 'رمسيس'], ['El Attaba', 'العتبة'], ['Talaat Harb', 'طلعت حرب'], ['Bab El Louk', 'باب اللوق']] },
  { n: 'October, abroad', stops: [['Road 90', 'شارع التسعين'], ['Ring Road', 'الدائري'], ['El Maadi', 'المعادي'], ['El Mehwar', 'المحور'], ['Sheikh Zayed', 'الشيخ زايد'], ['6th of October', '٦ أكتوبر']] },
  { n: 'Fish in Alex', stops: [['Ring Road', 'الدائري'], ['Desert Road', 'الصحراوي'], ['Wadi El Natrun', 'وادي النطرون'], ['El Amreya', 'العامرية'], ['The Corniche', 'الكورنيش'], ['Bahary', 'بحري']] },
  { n: 'Airport. Wrong terminal.', stops: [['Road 90', 'شارع التسعين'], ['El Rehab', 'الرحاب'], ['Suez Road', 'طريق السويس'], ['El Nozha', 'النزهة'], ['Terminal 1', 'مبنى ١'], ['Terminal 3', 'مبنى ٣']] },
  { n: 'Gouna, 4 in the back', stops: [['Road 90', 'شارع التسعين'], ['El Katameya', 'القطامية'], ['Ain Sokhna', 'العين السخنة'], ['El Zaafarana', 'الزعفرانة'], ['Ras Gharib', 'رأس غارب'], ['El Gouna', 'الجونة']] },
  { n: 'Zamalek, to park', stops: [['Road 90', 'شارع التسعين'], ['Nasr City', 'مدينة نصر'], ['October Bridge', 'كوبري أكتوبر'], ['The Opera', 'الأوبرا'], ['The Fish Garden', 'جنينة الأسماك'], ['Abu El Feda St.', 'شارع أبو الفدا']] },
  { n: 'Port Said, to shop', stops: [['Road 90', 'شارع التسعين'], ['El Obour', 'العبور'], ['Ismailia', 'الإسماعيلية'], ['El Qantara', 'القنطرة'], ['Port Said', 'بورسعيد'], ['Port Fouad', 'بورفؤاد']] },
  { n: 'Pyramids, finally', stops: [['Road 90', 'شارع التسعين'], ['Ring Road', 'الدائري'], ['El Moneeb', 'المنيب'], ['El Maryouteya', 'المريوطية'], ['El Haram Street', 'شارع الهرم'], ['The Pyramids', 'الأهرامات']] },
  { n: 'Aswan. Don’t ask.', stops: [['Beni Suef', 'بني سويف'], ['El Minya', 'المنيا'], ['Assiut', 'أسيوط'], ['Sohag', 'سوهاج'], ['Luxor', 'الأقصر'], ['Aswan', 'أسوان']] },
];
