/** Things that once broke a game: joining late, odd words, a stopped clock, padding an answer. */
import * as E from '../engine.js';
import { same, sound } from '../match.js';
let bad = 0; const ok = (c, m) => { console.log(c ? '  ok ' : '  BAD', m); if (!c) bad++; };
const K = (i) => `phone${String(i).padStart(12, '0')}abc`;
for (const mode of ['each', 'pairs']) {
  let now = 1e6, s = E.create(7, now, K(0)), top = 0;
  const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
  for (let i = 0; i < 4; i++) go(K(i), { t: 'join', name: `P${i}` });
  if (mode === 'pairs') go(K(0), { t: 'mode', mode });
  go(K(0), { t: 'start' });
  for (let i = 0; i < 5000 && s.phase !== 'end'; i++) { const at = E.nextWake(s); if (at === null) break; now = Math.max(now + 1, at); go(E.CLOCK, { t: 'tick' }); }
  ok(s.phase === 'end', `${mode}: a game nobody plays still ends (${s.phase}, wakes ${E.nextWake(s)})`);
  ok(!go(K(9), { t: 'join', name: 'Late' }), `${mode}: somebody joins on the last screen`);
  try { for (const k of [0, 1, 2, 3, 9, 77]) E.view(s, K(k)); ok(true, `${mode}: and every phone still gets its screen`); } catch (e) { ok(false, `${mode}: ${e.message}`); }
}
for (const w of ['constructor', 'car constructor', 'valueOf', '__proto__', 'toString', 'hasOwnProperty']) { try { sound(w); same(w, 'doctor'); } catch (e) { ok(false, `${w}: ${e.message}`); } }
ok(true, 'odd words are only words');
{
  let now = 1e6, s = E.create(3, now, K(0), { solo: true });
  const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
  go(K(0), { t: 'join', name: 'A' }); go(K(0), { t: 'start' });
  for (let i = 0; i < 50 && s.phase !== 'play'; i++) { now = E.nextWake(s); go(E.CLOCK, { t: 'tick' }); }
  const left = s.ends - now, began = now - s.q.from;
  go(K(0), { t: 'pause' }); now += 3e5; go(E.CLOCK, { t: 'shift', ms: 3e5 }); go(K(0), { t: 'pause' });
  ok(s.ends - now === left && now - s.q.from === began, 'five minutes with the clock stopped and the phone asleep change nothing');
}
{
  const { CARDS } = await import('../data.js'), card = CARDS.findIndex((c) => c.a.some((a) => a.n[0] === 'Gold')), word = 'Gold', pay = (text) => {
    let now = 1e6, s = E.create(3, now, K(0), { solo: true }); const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r; };
    go(K(0), { t: 'join', name: 'A' }); go(K(0), { t: 'start' });
    for (let i = 0; i < 50 && s.phase !== 'play'; i++) { now = E.nextWake(s); go(E.CLOCK, { t: 'tick' }); }
    s.q.card = card; const before = s.q.hits.length; go(K(0), { t: 'say', text });
    const h = s.q.hits[before]; return h ? h.p : null;
  };
  const plain = pay(word), padded = pay(`${word} the the the the the the`);
  ok(plain > 0 && plain === padded, `padding an answer pays nothing (${word}: ${plain}, padded ${padded})`);
}
{
  // Three friends all say no: it is gone. One of three says no: it stays.
  for (const [n, out] of [[1, 0], [2, 1], [3, 1]]) {
    let now = 1e6, s = E.create(5, now, K(0)); const go = (k, m) => { const r = E.step(s, k, m, now); s = r.state; return r.error; };
    for (let i = 0; i < 4; i++) go(K(i), { t: 'join', name: `P${i}` }); go(K(2), { t: 'start' });
    while (s.phase !== 'play') { now = E.nextWake(s); go(E.CLOCK, { t: 'tick' }); }
    go(K(0), { t: 'say', text: 'purple monkey' }); const got = s.teams.find((t) => t.p > 0)?.p ?? 0;
    while (s.phase !== 'check') { now = E.nextWake(s); go(E.CLOCK, { t: 'tick' }); }
    go(K(0), { t: 'no', i: 0, on: true }); for (let i = 1; i <= n; i++) go(K(i), { t: 'no', i: 0, on: true });
    for (let i = 0; i < 4; i++) go(K(i), { t: 'fine' }); now = E.nextWake(s); go(E.CLOCK, { t: 'tick' });
    ok(s.phase === 'show' && got > 0 && !!s.q.extra[0].out === !!out && (s.teams.some((t) => t.p > 0) === !out), `${n} of 3 say no: the answer ${out ? 'goes, and its points too' : 'stays'}`);
  }
}
console.log(bad ? `${bad} bad` : 'all good'); process.exit(bad ? 1 : 0);
