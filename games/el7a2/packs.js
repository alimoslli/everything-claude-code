/** The packs you can choose from. Questions point at positions here, so only ever add to the end. */
export const GROUPS = ['Egyptian and Arab', 'American and global', 'Real life'];
export const PACKS = [
  { id: 'masry', g: 0, n: 'Masry Awy', s: 'Koshks, weddings, the sayes' },
  { id: 'franco', g: 0, n: 'Franco', s: 'Sayings, nicknames, excuses' },
  { id: 'tagamo3', g: 0, n: 'Tagamo3 to Sahel', s: 'Compounds, padel, the beach' },
  { id: 'mama', g: 0, n: 'Mama Said', s: 'Home, teta and the good glasses' },
  { id: 'zaman', g: 0, n: 'Ayam Zaman', s: 'Spacetoon, PS2, the canteen' },
  { id: 'habibi', g: 0, n: 'Habibi', s: 'Dubai, Beirut and the Gulf' },
  { id: 'usa', g: 1, n: 'Only in America', s: 'Diners, high school, sitcoms' },
  { id: 'rich', g: 1, n: 'Rich or Broke', s: 'Money, brands, showing off' },
  { id: 'survive', g: 1, n: 'You’d Die First', s: 'Zombies, sharks, horror films' },
  { id: 'crime', g: 1, n: 'Guilty', s: 'Heists, villains, bad lies' },
  { id: 'weird', g: 1, n: 'Wait, What?', s: 'Strange but true' },
  { id: 'chat', g: 2, n: 'Left on Seen', s: 'Group chats, apps, passwords' },
  { id: 'flags', g: 2, n: 'Red Flags', s: 'Crushes, first dates, exes' },
  { id: 'night', g: 2, n: '3 A.M.', s: 'Cravings and overthinking' },
  { id: 'road', g: 2, n: 'Road Rage', s: 'Cars, traffic, road trips' },
  { id: 'work', g: 2, n: 'Sunday Morning', s: 'Work, uni, group projects' },
];
/** What somebody chose, cleaned up. Nothing, or all of them, means everything. */
export const choose = (a) => { const x = [...new Set(Array.isArray(a) ? a : [])].filter((i) => Number.isInteger(i) && PACKS[i]).sort((p, q) => p - q); return x.length === PACKS.length ? [] : x; };
/** What the winner of a round takes from somebody. Here, because the first page needs it and must not wait for all the questions. */
export const ROB = 200;
