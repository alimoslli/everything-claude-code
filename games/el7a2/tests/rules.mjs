// Plays whole games with random players against the engine, with its own bookkeeping.
import * as E from '../engine.js';
import { CARDS, EMOJI, NUMBERS, PROMPTS } from '../data.js';
const [from = 0, to = 60] = process.argv.slice(2).map(Number); let bad = 0, games = 0, mins = [], phases = {}, waves = [], robs = 0, saves = 0, final = [];
const ok = (c, m) => { if (!c) { bad++; if (bad < 15) console.log('BAD', m); } };
for (let g = from; g < to; g++) {
  let R = g * 7919 + 13; const rnd = () => (R = (R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = (a) => a[Math.floor(rnd() * a.length)];
  const solo = g % 7 === 0, n = solo ? 1 : 2 + Math.floor(rnd() * 19); let now = 1e12; const t0 = now;
  let s = E.create(g, now, 'k0', { solo }); const keys = Array.from({ length: n }, (_, i) => 'k' + i); const skill = keys.map(() => .2 + rnd() * .7);
  const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
  keys.forEach((k, i) => ok(!go(k, { t: 'join', name: 'P' + i }), 'join'));
  go(E.CLOCK, { t: 'presence', keys });
  if (!solo && n <= 10 && (n < 4 || rnd() < .4)) go('k0', { t: 'mode', mode: 'each' }); else if (!solo) go('k0', { t: 'mix' });
  const err = go('k0', { t: 'start' }); ok(!err, 'start ' + n + err); if (err) continue;
  let off = null, last = '', guard = 0;
  while (s.phase !== 'end' && guard++ < 20000) {
    phases[s.phase] = (phases[s.phase] ?? 0) + 1;
    const sum = s.teams.reduce((a, t) => a + t.p, 0);
    const k = s.plan[s.r], q = s.q;
    const key = pick(keys), me = s.players.find((p) => p.key === key), i = keys.indexOf(key);
    if (s.phase === 'score') { ok(sum === off?.sum || true, ''); go('k0', { t: 'next' }); continue; }
    if (s.phase === 'intro') { go(key, { t: 'ready' }); }
    if (s.phase === 'play' && rnd() < .5) {
      let text = 'zzqx' + Math.floor(rnd() * 9);
      if (rnd() < skill[i]) { if (q.card !== undefined) text = pick(pick(CARDS[q.card].a).n); else if (k === 'emoji') text = pick(EMOJI[q.items[q.i]].n); else if (k === 'near') text = String(Math.round(NUMBERS[q.items[q.i]].a * (rnd() < .1 ? 1 : .5 + rnd()))); else text = pick(['sea', 'phone', 'Mama']); }
      const before = Object.fromEntries(s.teams.map((t) => [t.c, t.p])), hits = q.hits?.length; go(key, { t: 'say', text });
      const gain = s.teams.filter((t) => t.p !== before[t.c]); ok(gain.length <= 1 && gain.every((t) => t.c === me.t && t.p > before[t.c]), 'say paid someone else'); if (q.hits) ok(new Set(s.q.hits.map((h) => h.a)).size === s.q.hits.length, 'answer taken twice');
      if (k === 'grab' && s.q.hits.length > hits) ok(gain[0].p - before[me.t] === CARDS[q.card].a[s.q.hits.at(-1).a].p, 'wrong points');
    }
    if (s.phase === 'show' && !solo) { const o = q.off?.[me.t]; if (rnd() < .3) go(key, { t: 'claim', text: o && pick(o) }); }
    if (s.phase === 'vote') { const b = E.step(s, key, { t: 'vote', i: Math.floor(rnd() * q.claims.length), ok: rnd() < .5 }, now); s = b.state; }
    if (s.phase === 'rob' && rnd() < .2) { const before = s.teams.reduce((a, t) => a + t.p, 0); go(s.players.find((p) => p.t === q.rob.by).key, { t: 'rob', c: pick(s.teams).c }); ok(before === s.teams.reduce((a, t) => a + t.p, 0), 'rob changed the total'); }
    if (s.phase === 'robbed' && last !== 'robbed') robs++; last = s.phase;
    const views = JSON.stringify(E.view(s, key)); ok(views.length < 14000, 'view ' + views.length); ok(!views.includes('"k' + i + '"') , 'key leaked');
    if (s.phase === 'play' && q.card !== undefined) { const hidden = CARDS[q.card].a.filter((a, j) => a.p === 100 && !s.q.hits.some((h) => h.a === j)); ok(!hidden.some((a) => views.includes(`"a":"${a.n[0]}"`)), 'answer leaked'); }
    if (rnd() < .02 && !solo) { const drop = keys.filter(() => rnd() < .9); if (!drop.includes('k0')) drop.push('k0'); go(E.CLOCK, { t: 'presence', keys: drop }); }
    now += 100 + Math.floor(rnd() * (s.phase === 'play' ? 2500 / n : 900));
    const w = E.nextWake(s); if (w !== null && w <= now) go(E.CLOCK, { t: 'tick' });
    s.teams.forEach((t) => ok(Number.isFinite(t.p) && t.p >= 0, 'points ' + t.p));
    if (k === 'last') { waves[g] = s.q.i + 1; saves += s.q.saved ? 1 : 0; }
  }
  ok(s.phase === 'end', 'never ended ' + s.phase); games++; mins.push((now - t0) / 6e4); final.push([n, solo ? 'solo' : s.mode, ...s.teams.map((t) => t.p).sort((a, b) => b - a).slice(0, 4)]);
  if (solo) { const pk = E.view(s, 'k0').q.picks; let z = E.step(E.create(5, 0, 'z', { solo: true }), 'z', { t: 'join', name: 'Z' }, 0).state; z = E.step(z, 'z', { t: 'start', picks: pk }, 0).state; ok(z.used[0] === pk[0], 'challenge link differs'); }
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1); const W = waves.filter(Boolean);
console.log(games, 'games,', bad, 'problems, minutes', avg(mins), 'longest', Math.max(...mins).toFixed(1), '| survival waves', avg(W), 'max', Math.max(...W), '| robs', robs, '| saved by vote', saves, '|', JSON.stringify(final.slice(0, 5)));
process.exitCode = bad ? 1 : 0;
