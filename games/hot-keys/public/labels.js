/**
 * The teams: twelve animals, printed like old matchbox labels. Each is flat
 * colour on a 100 by 100 square, `a` the paper and `b` the ink.
 */
export const LABELS = {
  gamal: { name: 'The Camels', a: '#ffd60a', b: '#d3132d', art: (a, b) => `<g transform="translate(-3 5) scale(.93)">
    <path d="M22 84V62q-6-2-7-12 1-14 13-13 4-15 14-15 9 0 12 13 3-11 12-11 10 0 12 16l2 12q6-1 6-9V31q0-9 9-10l10 1q4 1 3 5l-1 3q-1 2-4 2h-7v14q0 16-12 19v19h-8V66H36v18h-8V68l-1 16z" fill="${b}"/>
    <path d="M36 40h38l-3 13H39z" fill="${a}"/><path d="M43 53l3 9 4-9 4 9 4-9 4 9 4-9z" fill="${a}"/><circle cx="91" cy="26" r="1.7" fill="${a}"/></g>` },
  deek: { name: 'The Roosters', a: '#fff', b: '#d3132d', art: (a, b) => `
    <path d="M30 28q-3-7 3-9 1-8 7-5 5-6 9 1 6 0 4 8 6 8 5 17 6 8 14 6 1-22 18-26-6 6-4 11 5-1 6 5-5 0-6 5 4 2 3 7-4-2-7 2-3 24-27 26l-1 9 7 4H44l5-4-1-9Q28 72 27 52l2-14-12-3z" fill="${b}"/>
    <path d="M27 41q-6 6-1 12 6-5 4-11z" fill="${b}"/><circle cx="37" cy="31" r="3" fill="${a}"/><path d="M42 52q14 12 30 1-4 15-17 14-10-2-13-15z" fill="${a}"/>` },
  timsa7: { name: 'The Crocodiles', a: '#0b8f56', b: '#ffd60a', art: (a, b) => `
    <path d="M6 45l6-5 6 2q2-9 11-7l2 3 5-5 4 6 5-5 4 6 5-5 4 6 5-4 4 6 6-3 3 6q14 4 19 18-10-7-20-6l2 11h7v5H71l-3-11q-13 3-26 1l1 10h-6v5H27l2-15q-3-1-4-4L7 56l-1-3 16-2z" fill="${b}"/>
    <path d="M9 50l3 4 3-4 3 4 3-5" fill="none" stroke="${a}" stroke-width="2.4"/><circle cx="25" cy="42" r="2.4" fill="${a}"/>` },
  otta: { name: 'The Cats', a: '#ff8a1f', b: '#241512', art: (a, b) => `
    <path d="M27 14l12 11q11-3 22 0l12-11 3 26q2 11-6 18 12 9 12 28H24q-2-17 8-27-10-8-8-19z" fill="${b}"/>
    <path d="M80 86q14-4 11-17-2-8-9-4 5 2 2 7-3 4-8 4z" fill="${b}"/>
    <path d="M32 38q6-7 13 0-7 7-13 0zM55 38q6-7 13 0-7 7-13 0z" fill="${a}"/><path d="M37.500 33h2.500v10h-2.500zM60 33h2.500v10H60z" fill="${b}"/>
    <path d="M46 47h8l-4 5z" fill="${a}"/><path d="M20 46l14 2M20 54l14-2M80 46l-14 2M80 54l-14-2" stroke="${a}" stroke-width="2"/>` },
  samaka: { name: 'The Fish', a: '#7fd4ff', b: '#1238a8', art: (a, b) => `
    <path d="M6 51q18-27 44-25l9-10 5 14q10 4 16 13l16-15q-7 21 0 42L80 57q-8 11-20 14l-6 12-9-10Q22 73 6 51z" fill="${b}"/>
    <circle cx="24" cy="46" r="5" fill="${a}"/><circle cx="24" cy="46" r="2.200" fill="${b}"/>
    <path d="M37 33q8 17 0 35M47 40q6 5 0 11M57 38q6 6 0 12M47 53q6 5 0 11M57 52q5 5 0 11" fill="none" stroke="${a}" stroke-width="3" stroke-linecap="round"/>` },
  batta: { name: 'The Ducks', a: '#ff9ac1', b: '#fff', art: (a, b) => `
    <path d="M37 47q-9-4-9-15 1-15 16-15t16 15q0 7-3 11 17 5 32-6 6 34-23 40H42Q19 76 20 60q1-10 17-13z" fill="${b}"/>
    <path d="M29 28L10 33q-2 5 6 6l14-2z" fill="#ff7a00"/><circle cx="40" cy="28" r="3" fill="#241512"/><path d="M44 56q15 10 32-3-3 17-17 17-13-1-15-14z" fill="${a}"/>
    <path d="M46 77v9h-8M60 77v9h-8" fill="none" stroke="#ff7a00" stroke-width="4"/>` },
  boma: { name: 'The Owls', a: '#5b2a86', b: '#ffd60a', art: (a, b) => `
    <path d="M22 16q14 8 28 8t28-8q6 16 1 28 4 34-29 43-33-9-29-43-5-12 1-28z" fill="${b}"/>
    <circle cx="37" cy="41" r="13" fill="${a}"/><circle cx="63" cy="41" r="13" fill="${a}"/><circle cx="37" cy="41" r="7.500" fill="#fff"/><circle cx="63" cy="41" r="7.500" fill="#fff"/><circle cx="38" cy="42" r="3.600" fill="${a}"/><circle cx="62" cy="42" r="3.600" fill="${a}"/>
    <path d="M45 50h10l-5 10z" fill="#ff7a00"/><path d="M34 65l4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4M40 74l3 3 4-3 3 3 3-3 4 3 3-3" fill="none" stroke="${a}" stroke-width="2.600"/>` },
  a2rab: { name: 'The Scorpions', a: '#f3d9a4', b: '#241512', art: (a, b) => `
    <path d="M50 88q-13-4-12-20 0-14 5-20-3-26 15-32 17-4 21 9l6-3-2 13-11-5 4-2q-3-6-11-4-9 4-7 24 6 7 5 20 0 16-13 20z" fill="${b}"/>
    <path d="M40 62L24 55M39 69l-18-2M40 76l-15 5M61 62l16-7M62 69l18-2M61 76l15 5" stroke="${b}" stroke-width="4.200" stroke-linecap="round"/>
    <path d="M41 83q-14 10-24-1-7-10 2-17l1 8 7-5q3 11 14 8zM59 83q14 10 24-1 7-10-2-17l-1 8-7-5q-3 11-14 8z" fill="${b}"/><path d="M42 57h17M42 65h18M42 73h17" stroke="${a}" stroke-width="2.400"/>` },
  feel: { name: 'The Elephants', a: '#ff5a36', b: '#fff', art: (a, b) => `
    <path d="M10 84V46q3-22 28-22h20q9-9 20-4 14 7 13 26v25q1 6 5 3v7q-14 5-14-9V55h-9v29H60V68H33v16z" fill="${b}"/>
    <path d="M58 29q-12 8-8 24 13 5 20-6 1-12-12-18z" fill="${a}"/><circle cx="79" cy="38" r="3" fill="#241512"/><path d="M82 58q8 3 7 12l-9-3z" fill="#ffd60a"/>` },
  homar: { name: 'The Donkeys', a: '#c9f25b', b: '#1238a8', art: (a, b) => `
    <path d="M30 6q12 6 13 25h10Q55 11 68 6q6 18-3 32 6 8 5 21 4 10-1 20-6 9-19 9t-19-9q-5-10-1-20-1-13 5-21-10-14-5-32z" fill="${b}"/>
    <path d="M34 13q6 7 5 19l-3 2q-6-9-2-21zM64 13q-5 7-5 19l3 2q6-9 2-21z" fill="${a}"/><circle cx="39" cy="48" r="3.400" fill="${a}"/><circle cx="61" cy="48" r="3.400" fill="${a}"/>
    <ellipse cx="50" cy="73" rx="15" ry="10.500" fill="${a}"/><path d="M44 69v4M56 69v4M42 78q8 5 16 0" stroke="${b}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
  arnab: { name: 'The Rabbits', a: '#d3132d', b: '#fff', art: (a, b) => `
    <path d="M35 5q12 5 12 31h6Q53 10 65 5q9 17-1 36 12 8 11 22 13 8 6 20-3 5-9 5H28q-6 0-9-5-7-12 6-20-1-14 11-22-10-19-1-36z" fill="${b}"/>
    <path d="M37 13q6 7 6 20l-4 2q-6-11-2-22zM63 13q-6 7-6 20l4 2q6-11 2-22z" fill="${a}"/><circle cx="39" cy="53" r="3.200" fill="#241512"/><circle cx="61" cy="53" r="3.200" fill="#241512"/>
    <path d="M46 60h8l-4 4z" fill="${a}"/><path d="M46 68h4v9h-4zM51 68h4v9h-4z" fill="#ffd60a"/>` },
  kaboria: { name: 'The Crabs', a: '#17c3b2', b: '#d3132d', art: (a, b) => `
    <path d="M50 42q26 0 30 20-4 18-30 18T20 62q4-20 30-20z" fill="${b}"/>
    <path d="M38 44V30M62 44V30" stroke="${b}" stroke-width="4.500"/><circle cx="38" cy="28" r="6.500" fill="#fff"/><circle cx="62" cy="28" r="6.500" fill="#fff"/><circle cx="39" cy="28" r="2.800" fill="#241512"/><circle cx="61" cy="28" r="2.800" fill="#241512"/>
    <path d="M23 58Q8 52 10 38q-8-10 1-21l4 11 9-8q6 11-5 19 0 9 10 12zM77 58q15-6 13-20 8-10-1-21l-4 11-9-8q-6 11 5 19 0 9-10 12z" fill="${b}"/>
    <path d="M24 72L10 80M31 78l-9 10M76 72l14 8M69 78l9 10" stroke="${b}" stroke-width="4.500" stroke-linecap="round"/><path d="M40 64q10 9 20 0" fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round"/>` },
};
export const TEAM_IDS = Object.keys(LABELS);

export function label(id) {
  const l = LABELS[id] ?? LABELS.gamal;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${l.a}"/>${l.art(l.a, l.b)}</svg>`;
}
