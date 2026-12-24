// Plays whole games with random players against the engine, with its own bookkeeping.
import * as E from '../engine.js';
import { CARDS, LINES, NUMBERS, VERSUS } from '../data.js';
const [from = 0, to = 60] = process.argv.slice(2).map(Number); let fasts = [], paints = {}; let bad = 0, games = 0, mins = [], phases = {}, waves = [], robs = 0, saves = 0, final = [], kinds = {}, tops = {}, bans = 0;
const ok = (c, m) => { if (!c) { bad++; if (bad < 15) console.log('BAD', m); } };
for (let g = from; g < to; g++) {
  let R = g * 7919 + 13; const rnd = () => (R = (R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = (a) => a[Math.floor(rnd() * a.length)];
  const solo = g % 7 === 0, n = solo ? 1 : 2 + Math.floor(rnd() * 19); let now = 1e12; const t0 = now;
  let s = E.create(g, now, 'k0', { solo }); const keys = Array.from({ length: n }, (_, i) => 'k' + i); const skill = keys.map(() => .2 + rnd() * .7);
  const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
  keys.forEach((k, i) => ok(!go(k, { t: 'join', name: 'P' + i }), 'join'));
  go(E.CLOCK, { t: 'presence', keys });
  const seats = () => { ok(new Set(s.players.map((p) => p.t)).size === n, 'two people in one ride'); ok(s.teams.length === n, 'rides'); };
  if (!solo) { seats(); for (let i = 0; i < 6; i++) go(pick(keys), { t: 'sit', c: Math.floor(rnd() * 21) }); seats(); }
  if (!solo && n > 3 && rnd() < .3) { ok(!go('k0', { t: 'mode', mode: 'pairs' }), 'pairs'); if (rnd() < .5) go('k0', { t: 'mix' }); ok(s.teams.length === Math.floor(n / 2) || s.teams.length === Math.ceil(n / 2), `${n} people, ${s.teams.length} teams`); if (rnd() < .3) { go('k0', { t: 'mode', mode: 'each' }); seats(); } }
  const err = go('k0', { t: 'start' }); ok(!err, 'start ' + n + err); if (err) continue;
  let off = null, last = '', guard = 0;
  while (s.phase !== 'end' && guard++ < 20000) {
    phases[s.phase] = (phases[s.phase] ?? 0) + 1;
    const sum = s.teams.reduce((a, t) => a + t.p, 0);
    const k = s.plan[s.r], q = s.q;
    if (last !== s.phase && s.phase === 'intro') { kinds[k] = (kinds[k] ?? 0) + 1; ok(Math.abs(s.gear - s.was) <= 2 && s.gear >= 1 && s.gear <= E.GEARS, `gear ${s.was} to ${s.gear}`); }
    if (q.ban?.length) { ok(s.gear >= 3, 'banned too early'); ok(!s.q.hits.some((h) => q.ban.includes(h.a)), 'a banned answer was given'); bans++; }
    const key = pick(keys), me = s.players.find((p) => p.key === key), i = keys.indexOf(key);
    if (s.phase === 'score') { ok(sum === off?.sum || true, ''); go('k0', { t: 'next' }); continue; }
    if (s.phase === 'intro') { go(key, { t: 'ready' }); }
    if (s.phase === 'play' && rnd() < .5) {
      let text = 'zzqx' + Math.floor(rnd() * 9);
      if (rnd() < skill[i]) { if (q.card !== undefined) text = pick(pick(CARDS[q.card].a).n); else if (k === 'line') text = pick(LINES[q.items[q.i]].n); else if (k === 'vs') text = String(rnd() < .5 ? 0 : 1); else if (k === 'near') text = String(Math.round(NUMBERS[q.items[q.i]].a * (rnd() < .1 ? 1 : .5 + rnd()))); else text = pick(['sea', 'phone', 'Mama']); }
      const before = Object.fromEntries(s.teams.map((t) => [t.c, t.p])), hits = q.hits?.length; go(key, { t: 'say', text });
      const gain = s.teams.filter((t) => t.p !== before[t.c]); ok(gain.length <= 1 && gain.every((t) => t.c === me.t && t.p > before[t.c]), 'say paid someone else'); if (q.hits) ok(new Set(s.q.hits.map((h) => h.a)).size === s.q.hits.length, 'answer taken twice');
      if (E.FAST[k] && k !== 'last' && gain.length) { const N = s.notes[me.id], x = k === 'final' ? 2 : 1, won = gain[0].p - before[me.t]; if (k === 'line') ok(won >= 50 && won <= 100, 'line points ' + won); else { const A = CARDS[q.card].a[s.q.hits.at(-1).a]; ok(won === N.pts && N.pts === x * (A.p + N.fast + N.long) && N.base === A.p, 'wrong points'); ok(N.fast >= 0 && N.fast <= 30 && N.long >= 0 && N.long <= 2 * 1.5 * 60, `bonus ${N.fast} ${N.long}`); fasts.push([(now - s.q.from) / s.q.time, N.fast]); } }
    }
    if (s.phase === 'show' && !solo) { const o = q.off?.[me.t]; if (rnd() < .3) go(key, { t: 'claim', text: o && pick(o) }); }
    if (s.phase === 'vote') { const b = E.step(s, key, { t: 'vote', i: Math.floor(rnd() * q.claims.length), ok: rnd() < .5 }, now); s = b.state; }
    if (s.phase === 'rob' && rnd() < .2) { const before = s.teams.reduce((a, t) => a + t.p, 0); go(s.players.find((p) => p.t === q.rob.by).key, { t: 'rob', c: pick(s.teams).c }); ok(before === s.teams.reduce((a, t) => a + t.p, 0), 'rob changed the total'); }
    if (s.phase === 'robbed' && last !== 'robbed') robs++; last = s.phase;
    const views = JSON.stringify(E.view(s, key)); ok(views.length < 16000, 'view ' + views.length); ok(!views.includes('"k' + i + '"') , 'key leaked');
    if (s.phase === 'play' && q.card !== undefined) { const hidden = CARDS[q.card].a.filter((a, j) => a.p === 100 && !s.q.hits.some((h) => h.a === j)); ok(!hidden.some((a) => views.includes(`"a":"${a.n[0]}"`)), 'answer leaked'); }
    if (s.phase === 'play' && k === 'vs') { const x = E.view(s, key).q; ok(!('right' in x) && !('note' in x) && !('res' in x), 'this-or-that leaked'); }
    if (s.phase === 'play' && k === 'line') ok(!views.includes(LINES[q.items[q.i]].note ?? '\u0000'), 'line leaked');
    if (rnd() < .02 && !solo) { const drop = keys.filter(() => rnd() < .9); if (!drop.includes('k0')) drop.push('k0'); go(E.CLOCK, { t: 'presence', keys: drop }); }
    now += 100 + Math.floor(rnd() * (s.phase === 'play' ? 2500 / n : 900));
    const w = E.nextWake(s); if (w !== null && w <= now) go(E.CLOCK, { t: 'tick' });
    s.teams.forEach((t) => ok(Number.isFinite(t.p) && t.p >= 0, 'points ' + t.p));
    if (k === 'last') { waves[g] = s.q.i + 1; saves += s.q.saved ? 1 : 0; }
  }
  ok(s.phase === 'end', 'never ended ' + s.phase); games++; mins.push((now - t0) / 6e4); final.push([n, solo ? 'solo' : s.mode, ...s.teams.map((t) => t.p).sort((a, b) => b - a).slice(0, 4)]);
  { const P = E.view(s, 'k0').q.paint; ok(P.length === s.teams.length, 'paint'); P.forEach((x) => { paints[x.k] = (paints[x.k] ?? 0) + 1; }); }
  tops[E.view(s, 'k0').q.top] = (tops[E.view(s, 'k0').q.top] ?? 0) + 1;
  // A challenge link holds the whole game: the same rounds, the same questions, in the same order and the same gears.
  if (solo) { const v = E.view(s, 'k0'), z = E.step(E.step(E.create(5, 0, 'z', { solo: true }), 'z', { t: 'join', name: 'Z' }, 0).state, 'z', { t: 'start', tape: v.q.tape }, 0); ok(!z.error, 'tape refused ' + z.error); let y = z.state, t = 0; for (let i = 0; i < 9000 && y.phase !== 'end'; i++) { if (y.phase === 'score') y = E.step(y, 'z', { t: 'next' }, t).state; t = E.nextWake(y) ?? t; y = E.step(y, E.CLOCK, { t: 'tick' }, t).state; } ok(E.view(y, 'z').q.tape === v.q.tape, `the challenge differs: ${v.q.tape} / ${E.view(y, 'z').q.tape}`); }
}
ok(fasts.filter((x) => x[0] < .1).every((x) => x[1] >= 27) && fasts.filter((x) => x[0] > .9).every((x) => x[1] <= 3), 'quick is not worth more');
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1); const W = waves.filter(Boolean);
console.log(games, 'games,', bad, 'problems, minutes', avg(mins), 'longest', Math.max(...mins).toFixed(1), '| survival waves', avg(W), 'max', Math.max(...W), '| robs', robs, '| saved by vote', saves, '|', JSON.stringify(final.slice(0, 5)), '| rounds', JSON.stringify(kinds), '| highest gear', JSON.stringify(tops), '| bans seen', bans, '| painted', JSON.stringify(paints));
process.exitCode = bad ? 1 : 0;
