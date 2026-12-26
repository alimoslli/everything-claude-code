/** Whole games with random people who type, tap, join late, leave and come back. node tests/rules.mjs [from] [to] */
import * as E from '../engine.js';
import { CARDS, PROMPTS, VERSUS } from '../data.js';
const [from, to] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 60)];
let bad = 0; const no = (m) => { bad++; if (bad < 25) console.log('BAD', m); };
const K = (i) => `phone${String(i).padStart(12, '0')}abc`, secs = { each: [], pairs: [], solo: [] }, kinds = new Set(), paint = new Set(); let robs = 0, thrown = 0, extras = 0, late = 0, halabi = 0, games = 0;
for (let g = from; g < to; g++) {
  let R = g * 7919 + 13; const rnd = () => (R = (R * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = (a) => a[Math.floor(rnd() * a.length)];
  const mode = g % 5 === 4 ? 'solo' : g % 5 === 3 ? 'pairs' : 'each', n = mode === 'solo' ? 1 : mode === 'pairs' ? 4 + (g * 3) % 15 : 2 + (g * 5) % 17, tag = `game ${g} (${mode} ${n})`;
  let now = 1e12, s = E.create(g, now, K(0), { solo: mode === 'solo' });
  const go = (k, m, may) => { const was = JSON.stringify(s), r = E.step(s, k, m, now); if (JSON.stringify(s) !== was) no(`${tag}: a step changed the old state`); if (r.error && !may) no(`${tag}: ${m.t}: ${r.error}`); s = r.state; return r.error; };
  for (let i = 0; i < n; i++) go(K(i), { t: 'join', name: `P${i}` });
  if (mode === 'pairs') { go(K(0), { t: 'mode', mode: 'pairs' }); if (rnd() < .5) go(K(0), { t: 'mix' }); }
  // Anybody can start.
  go(K(n - 1), { t: 'start' }); let t0 = now, people = n, done = 0, last = '', stuck = 0, second = false;
  for (let i = 0; i < 20000; i++) {
    const at = `${s.phase}.${s.r}.${s.q.i}`; if (at === last) stuck++; else { stuck = 0; last = at; } if (stuck > 900) { no(`${tag}: stuck in ${at}`); break; }
    const k = s.plan[s.r]; kinds.add(k);
    // What a phone may know.
    const v = E.view(s, K(0)), text = JSON.stringify(v);
    if (/undefined|NaN/.test(text)) no(`${tag}: a hole in the screen at ${at}`);
    if (s.phase === 'intro' && v.q.id) no(`${tag}: the question is out too early`);
    if (s.phase === 'play') {
      if (v.q.missed || v.q.right !== undefined || v.q.res) no(`${tag}: the answer is on the phone while the clock runs (${k})`);
      if (k === 'brain' && s.players.some((p) => p.key !== K(0) && s.q.said[p.id] && text.includes(`~${p.id}~`))) no(`${tag}: somebody else's word shows`);
      const p = pick(s.players);
      if (k === 'vs') { if (rnd() < .3) go(p.key, { t: 'say', text: String(rnd() < .7 ? (s.q.flip[s.q.i] ? 1 : 0) : 2 * rnd() | 0), at: `${s.r}.${s.q.i}` }); }
      else if (k === 'brain') { if (rnd() < .3) go(p.key, { t: 'say', text: `${pick(['tea', 'coffee', 'mate'])}${rnd() < .2 ? ` ~${p.id}~` : ''}`, at: `${s.r}.${s.q.i}` }); }
      else if (rnd() < .5) go(p.key, { t: 'say', text: rnd() < .15 ? pick(['purple monkey', 'zebra crossing', 'spaceship', 'my uncle samir', 'qqqq wwww']) + (rnd() < .5 ? ' two' : '') : pick(pick(CARDS[s.q.card].a).n), at: `${s.r}.${s.q.i}` });
      // An answer to the last question that arrives late does nothing.
      if (rnd() < .05) { const b = JSON.stringify(s.q); go(p.key, { t: 'say', text: 'late', at: '9.9' }); if (JSON.stringify(s.q) !== b) no(`${tag}: an old answer counted`); }
    }
    if (s.phase === 'check') { if (mode === 'solo') no(`${tag}: a check alone`); const p = pick(s.players); if (rnd() < .5) go(p.key, { t: 'no', i: Math.floor(rnd() * s.q.extra.length), on: rnd() < .85 }); else if (rnd() < .3) go(p.key, { t: 'fine' }); }
    if (s.phase === 'show' && !stuck && s.q.extra) { extras += s.q.extra.length ? 1 : 0; thrown += s.q.extra.some((x) => x.out) ? 1 : 0; for (const x of s.q.extra) { const v2 = s.players.filter((p) => p.on && p.t !== x.t).length; if (x.out && !(x.no.length * 2 > v2)) no(`${tag}: thrown out by too few`); } }
    if (s.phase === 'rob' && rnd() < .2) { const c = pick(s.teams.filter((t) => t.c !== s.q.rob.by && t.p > 0)).c, sum = s.teams.reduce((a, t) => a + t.p, 0); go(s.players.find((p) => p.t === s.q.rob.by).key, { t: 'rob', c }); robs++; if (s.teams.reduce((a, t) => a + t.p, 0) !== sum) no(`${tag}: points appeared while taking`); if (s.q.rob.n > E.ROB) no(`${tag}: took too much`); }
    if (mode === 'solo' && ['intro', 'show'].includes(s.phase) && rnd() < .2) go(K(0), { t: 'skip' });
    // Somebody new in the middle, somebody who goes, somebody who is back.
    if (mode !== 'solo' && rnd() < .004 && people < 20 && s.phase !== 'end') {
      const others = s.teams.filter((t) => s.players.some((p) => p.on && p.t === t.c)).map((t) => t.p), i2 = people++; const e = go(K(i2), { t: 'join', name: `P${i2}` }, true); if (e && !/No seats/.test(e)) no(`${tag}: ${e}`);
      const me = s.players.find((p) => p.key === K(i2)); if (me) { late++; if (s.players.filter((p) => p.t === me.t).length === 1 && s.teams.find((t) => t.c === me.t).p !== Math.min(...others)) no(`${tag}: a latecomer does not start level with the last`); }
    }
    if (mode !== 'solo' && rnd() < .01) go(E.CLOCK, { t: 'presence', keys: s.players.filter((p, j) => j < 2 || rnd() < .9).map((p) => p.key) });
    if (rnd() < .003) { go(K(0), { t: 'pause' }, true); now += 60e3; if (s.paused) t0 += 60e3; go(K(0), { t: 'pause' }, true); if (s.paused) no(`${tag}: still stopped`); }
    if (s.teams.some((t) => t.p < 0 || !Number.isInteger(t.p))) no(`${tag}: strange points`);
    if (s.phase === 'end') {
      if (!second) {
        secs[mode].push((now - t0) / 1000); games++;
        const e = E.view(s, K(0)).q; e.paint.forEach((x) => paint.add(x.k)); if (e.paint.length !== s.teams.length) no(`${tag}: a car without a saying`);
        if (mode === 'solo') { if (!E.tape(e.tape)) no(`${tag}: the challenge link does not work: ${e.tape}`); break; }
        if (!s.ends) no(`${tag}: no next game`); second = true; done = s.road;
        if (rnd() < .3) { go(K(1), { t: 'wait' }); now += 120e3; go(E.CLOCK, { t: 'tick' }); if (s.phase !== 'end') no(`${tag}: it went on although somebody said stop`); break; }
      }
    } else if (second) { if (s.road !== done + 1 || s.phase !== 'intro' || s.teams.some((t) => t.p)) no(`${tag}: the next game does not start fresh`); break; }
    now += 200 + rnd() * 500; const w = E.nextWake(s); if (w !== null && now >= w) go(E.CLOCK, { t: 'tick' });
    if (w === null && !s.paused && s.phase !== 'end') { no(`${tag}: nothing will ever happen in ${at}`); break; }
  }
  if (s.phase === 'lobby') no(`${tag}: never started`);
  halabi += [...s.seen.c.map((i) => CARDS[i].g), ...s.seen.p.map((i) => PROMPTS[i].g), ...s.seen.v.map((i) => VERSUS[i].g)].filter((x) => x === 'h').length;
}
// A friend with the same link gets the same questions.
{ const t = '1.2.3.4.5.6.7.8.9.a.b.c.d', run = (seed) => { let now = 1, s = E.create(seed, now, K(0), { solo: true }); const go = (k, m) => { s = E.step(s, k, m, now).state; }; go(K(0), { t: 'join', name: 'A' }); go(K(0), { t: 'start', tape: t }); for (let i = 0; i < 300 && s.phase !== 'end'; i++) { now = E.nextWake(s); go(E.CLOCK, { t: 'tick' }); } return E.view(s, K(0)).q.tape; }; if (run(1) !== t || run(2) !== t) no(`a challenge changes the questions: ${run(1)}`); }
for (const t of ['', 'x', '1.2', 'zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz.zzz', null, {}]) if (E.tape(t)) no(`a broken link is accepted: ${t}`);
const avg = (a) => (a.length ? `${Math.floor(a.reduce((x, y) => x + y, 0) / a.length / 60)}:${String(Math.round(a.reduce((x, y) => x + y, 0) / a.length % 60)).padStart(2, '0')}` : '-');
console.log(`${games} games; minutes each ${avg(secs.each)}, pairs ${avg(secs.pairs)}, solo ${avg(secs.solo)}; rounds ${[...kinds].filter(Boolean)}; ${robs} robberies, ${thrown} of ${extras} checks threw something out, ${late} latecomers, ${(halabi / games).toFixed(1)} Halabi questions a game; painted ${[...paint]}`);
console.log(bad ? `${bad} problems` : 'all good'); process.exit(bad ? 1 : 0);
