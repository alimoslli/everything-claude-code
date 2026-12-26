/** Real sockets against real servers: one server, a room split over three, a server dying mid-round, phones dropping. */
import { WebSocket } from 'ws';
import { pretendCache, site } from '../dev.mjs';
import { CARDS } from '../data.js';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let bad = 0;
const ok = (c, m) => { console.log(c ? '  ok ' : '  BAD', m); if (!c) bad++; };
const until = async (f, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return Date.now() - t; await wait(15); } return -1; };
const start = (c, id) => new Promise((r) => { const w = { dead: false }, own = { get: (k) => (w.dead ? new Promise(() => {}) : c.get(k)), set: (k, v) => (w.dead ? new Promise(() => {}) : c.set(k, v)) }; const s = { ...site(own, id), w }; s.server.listen(0, () => r({ ...s, port: s.server.address().port })); });
function phone(port, room, i, create = false) {
  const p = { key: `phone${String(i).padStart(12, '0')}abc`, view: null, errs: [], got: [], port, open(at = p.port) {
    p.port = at; p.view = null;
    const ws = p.ws = new WebSocket(`ws://localhost:${at}/api/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', room, key: p.key, create, v: 5 })));
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'view') p.view = m.view; else { p.got.push(m.t); if (m.error) p.errs.push(m.error); } });
    ws.on('close', (c) => { p.closed = c; }); ws.on('error', () => {});
  }, say: (m) => p.ws.send(JSON.stringify(m)) };
  p.open(); return p;
}
async function table(ports, room, n) {
  const P = [phone(ports[0], room, 0, true)];
  await until(() => P[0].view);
  for (let i = 1; i < n; i++) P.push(phone(ports[i % ports.length], room, i));
  await until(() => P.every((p) => p.view));
  P.forEach((p, i) => p.say({ t: 'join', name: `P${i}` }));
  const t = await until(() => P.every((p) => p.view?.me && p.view.teams.flatMap((x) => x.who).filter((w) => w.on).length === n));
  ok(t >= 0, `${room}: ${n} phones on ${ports.length} server(s) all see each other after ${t} ms`);
  return P;
}
async function toPlay(P) {
  P[0].say({ t: 'start' });
  await until(() => P.every((p) => p.view.phase === 'intro'));
  // The first round waits ten seconds, so that everybody can read what to do.
  return until(() => P.every((p) => p.view.phase === 'play'), 13000);
}
const parts = {
  async one() {
    const c = pretendCache(), s = await start(c, 'a'), P = await table([s.port], 'ONEB', 8);
    ok(await toPlay(P) >= 0, 'everyone reaches the first round');
    const card = CARDS.find((x) => x.q === P[0].view.q.q);
    const racers = P.slice(0, 6); racers.forEach((p) => p.say({ t: 'say', text: card.a[0].n[0] }));
    await until(() => P.every((p) => p.view.q.hits.length));
    await wait(200);
    ok(P[3].view.q.hits.length === 1, 'the same answer from six phones at once is only given once');
    const other = phone(s.port, 'ONEB', 50, true); await until(() => other.got.length); ok(other.got[0] === 'taken', 'a code in use is refused'); other.ws.close();
    const lost = phone(s.port, 'ZZZZ', 51); await until(() => lost.got.length, 3000); ok(lost.got[0] === 'nogame', 'a wrong code says so'); lost.ws.close();
    P[5].ws.close(); await wait(700); ok(P[0].view.teams.flatMap((t) => t.who).every((w) => w.on), 'a short drop is not shown');
    P[5].open(); ok(await until(() => P[5].view?.me) >= 0 && P[5].view.me.name === 'P5', 'a phone comes back as the same player');
    P[6].ws.close(); ok(await until(() => P[0].view.teams.flatMap((t) => t.who).some((w) => !w.on), 8000) >= 0, 'a phone that stays away is shown as gone');
    for (let i = 0; i < 60; i++) P[1].say({ t: 'say', text: `zzz${i}` }); await wait(300); ok(P[1].ws.readyState === 1 && P[0].view.phase === 'play', 'flooding is ignored');
    P[2].ws.send('{bad'); P[2].ws.send('[]'); P[2].ws.send('null'); P[2].say({ t: 'say', text: { a: 1 } }); P[2].say({ t: 'no', i: '__proto__' }); P[2].say({ t: 'sit', c: 'x' }); await wait(200); ok(P[2].ws.readyState === 1, 'nonsense does no harm');
    P.forEach((p) => p.ws.close());
  },
  async split() {
    const c = pretendCache(), S = await Promise.all(['a', 'b', 'c'].map((x) => start(c, x))), P = await table(S.map((s) => s.port), 'SPLT', 9);
    const dup = phone(S[1].port, 'SPLT', 77); await until(() => dup.view); dup.say({ t: 'join', name: 'P1' });
    ok(await until(() => dup.errs.length, 4000) >= 0, `a problem gets back to a phone on another server: ${dup.errs[0]}`); dup.ws.close();
    ok(await toPlay(P) >= 0, 'all three servers reach the first round');
    const card = CARDS.find((x) => x.q === P[0].view.q.q), took = [];
    for (let i = 0; i < 12; i++) { const p = P[i % 9], before = P[0].view.q.hits.length; p.say({ t: 'say', text: card.a[i].n[0] }); took.push(await until(() => P.every((x) => x.view.q.hits.length > before), 4000)); }
    ok(took.every((t) => t >= 0), `answers reach every phone on every server in ${took.sort((a, b) => a - b)[6]} ms, slowest ${took.at(-1)}`);
    ok(new Set(P[0].view.q.hits.map((h) => h.a)).size === 12 && P.every((p) => JSON.stringify(p.view.teams.map((t) => t.p)) === JSON.stringify(P[0].view.teams.map((t) => t.p))), 'every phone shows the same points');
    // The owner's server dies without a word.
    const total = P[0].view.teams.reduce((a, t) => a + t.p, 0); await wait(1200);
    const own = S.find((s) => [...s.live.rooms.values()][0]?.own), rest = S.filter((s) => s !== own);
    own.w.dead = true;
    P.filter((p) => p.port === own.port).forEach((p, i) => { p.ws.terminate(); p.open(rest[i % 2].port); });
    const t = await until(() => rest.some((s) => [...s.live.rooms.values()][0]?.own) && P.every((p) => p.view?.me), 15000);
    ok(t >= 0, `another server takes over after ${t} ms`);
    await wait(1500);
    ok(rest.filter((s) => [...s.live.rooms.values()][0]?.own).length === 1, 'exactly one of them runs the game');
    ok(P[0].view.teams.reduce((a, x) => a + x.p, 0) === total, 'no points were lost');
    const before = P[4].view.q.hits.length; P[4].say({ t: 'say', text: card.a[15].n[0] }); ok(await until(() => P.every((p) => p.view.q.hits?.length > before), 5000) >= 0, 'the round goes on');
    P.forEach((p) => p.ws.close());
  },
  async leave() {
    const c = pretendCache(), S = await Promise.all(['a', 'b'].map((x) => start(c, x))), P = await table(S.map((s) => s.port), 'LEAV', 6);
    // Everyone on the owner's server moves over, as happens when a connection reaches its time limit.
    P.filter((p) => p.port === S[0].port).forEach((p) => { p.ws.close(); p.open(S[1].port); });
    const t = await until(() => [...S[1].live.rooms.values()][0]?.own && P.every((p) => p.view?.me), 8000); ok(t >= 0, `the room moves to the other server in ${t} ms`);
    ok(await toPlay(P) >= 0, 'and the game starts there');
    P.forEach((p) => p.ws.close()); await wait(400); ok(!S[0].live.rooms.size && !S[1].live.rooms.size, 'an empty room is let go');
    P[2].open(S[0].port); ok(await until(() => P[2].view?.phase === 'play', 5000) >= 0, 'and can still be opened again');
    P[2].ws.close();
  },
  async full() {
    const c = pretendCache(), s = await start(c, 'a'), P = await table([s.port], 'FULL', 20);
    const x = phone(s.port, 'FULL', 90); await until(() => x.view); x.say({ t: 'join', name: 'Late' }); await until(() => x.errs.length); ok(/full/.test(x.errs[0]), 'number 21 is told it is full'); x.ws.close();
    await toPlay(P); const card = CARDS.find((y) => y.q === P[0].view.q.q); let n = 0; const count = () => { n++; }; P[0].ws.on('message', count);
    const cpu = process.cpuUsage(), t0 = Date.now(); let i = 0; while (Date.now() - t0 < 6000) { P[i % 20].say({ t: 'say', text: card.a[i % card.a.length].n[0] }); i++; await wait(60); }
    const u = process.cpuUsage(cpu); ok(true, `20 phones typing for 6 s: ${i} answers, ${n} updates per phone, ${Math.round((u.user + u.system) / 60000)}% of one processor for the server and all phones`);
    ok(P.every((p) => p.view.q.hits.length === P[0].view.q.hits.length), 'all 20 agree'); P.forEach((p) => p.ws.close());
  },
  /** What the review managed to break, so that it stays fixed. */
  async repair() {
    const c = pretendCache(), S = await Promise.all(['a', 'b'].map((x) => start(c, x))), P = await table(S.map((s) => s.port), 'RPRS', 4);
    const odd = phone(S[0].port, 'RPRS', 60); await until(() => odd.view);
    for (const m of [{ t: 'join', name: { toString: null } }, { t: 'say', text: { toString: null } }, { t: 'no', i: 'length' }, { t: { toString: null } }, { t: 'start', seen: { c: [{ toString: null }] } }]) odd.say(m);
    const raw = new WebSocket(`ws://localhost:${S[0].port}/api/ws`); await new Promise((r) => { raw.on('open', r); });
    raw.send('{"t":"hello","room":{"toString":null}}'); raw.send('{"t":"hello","room":["RPRS"],"key":["phone000000000000abc"]}'); await wait(200);
    ok(S[0].live.rooms.size === 1 && P[0].ws.readyState === 1, 'odd messages do not stop the server'); raw.close(); odd.ws.close();
    // The only phones on the second server leave it and come back: what they send must still count.
    for (let k = 0; k < 6; k++) P[1].say({ t: 'sit', c: 5 + (k % 2) }); await wait(700);
    for (const i of [1, 3]) { P[i].ws.close(); } await wait(500); for (const i of [1, 3]) P[i].open(); await until(() => P[1].view?.me && P[3].view?.me);
    P[1].say({ t: 'sit', c: 9 }); ok(await until(() => P[0].view.teams.some((t) => t.c === 9), 3000) >= 0, 'a second server that emptied and came back is still heard');
    // Leaving, as the last phone of a server.
    P[3].ws.close(); await wait(200); P[1].say({ t: 'leave' }); P[1].ws.close(); ok(await until(() => !P[0].view.teams.flatMap((t) => t.who).some((w) => w.name === 'P1'), 4000) >= 0, 'leaving works for the last phone on a server');
    // The same person on another phone.
    P[3].open(); await until(() => P[3].view?.me); P[2].ws.terminate(); await until(() => P[0].view.teams.flatMap((t) => t.who).some((w) => w.name === 'P2' && !w.on), 9000);
    const spare = phone(S[0].port, 'RPRS', 70); await until(() => spare.view); spare.say({ t: 'join', name: 'p2' }); ok(await until(() => spare.view.me?.name === 'p2', 3000) >= 0 && spare.view.teams.flatMap((t) => t.who).length === 3, 'a dead phone\'s player can come back on another phone');
    // A long break for food, then back.
    const room = [...S[0].live.rooms.values()][0]; room.state = { ...room.state, touched: Date.now() - 21 * 60e3 }; ok(await until(() => P[0].closed === 4000, 3000) >= 0, 'an idle game closes');
    await wait(400); P[0].open(); ok(await until(() => P[0].view?.me, 4000) >= 0, 'and opens again'); await wait(500); ok(P[0].ws.readyState === 1, 'and stays open');
    // The same message twice.
    P[0].say({ t: 'sit', c: 7, no: 50 }); await until(() => P[0].view.me.c === 7); P[0].say({ t: 'sit', c: 3, no: 51 }); await until(() => P[0].view.me.c === 3); P[0].say({ t: 'sit', c: 7, no: 50 }); await wait(200); ok(P[0].view.me.c === 3, 'a message sent twice counts once');
    P.forEach((p) => p.ws.close()); spare.ws.close();
  },
  /** Two servers claim the same room in the same moment. */
  async race() {
    let two = 0, slow = 0;
    for (let g = 0; g < 5; g++) {
      const c = pretendCache(), S = await Promise.all(['a', 'b', 'c'].map((x) => start(c, x))), room = 'RAC' + 'BCDFGH'[g], P = [phone(S[0].port, room, 0, true)];
      await until(() => P[0].view); P[0].say({ t: 'join', name: 'A' }); await wait(1400);
      S[0].w.dead = true; P[0].ws.terminate(); await wait(6100);
      const both = [phone(S[1].port, room, 0), phone(S[2].port, room, 1)]; await until(() => both.every((p) => p.view)); both[1].say({ t: 'join', name: 'B', no: 1 }); both[0].say({ t: 'sit', c: 6, no: 1 });
      const t = await until(() => both.every((p) => p.view.teams.flatMap((x) => x.who).filter((w) => w.on).length === 2 && p.view.teams.some((x) => x.c === 6)), 6000); if (t < 0) { slow++; console.log(JSON.stringify(both.map((p) => [p.errs, p.closed, p.view.teams.map((x) => [x.c, x.who.map((w) => w.name + w.on)])])), [S[1], S[2]].map((s) => { const q = [...s.live.rooms.values()][0]; return q && [q.own, q.by, q.term, q.since, q.slot, q.msgs.length, q.early.length]; })); } await wait(1200);
      if ([S[1], S[2]].filter((s) => [...s.live.rooms.values()][0]?.own).length !== 1) two++; both.forEach((p) => p.ws.close());
    }
    ok(two === 0 && slow === 0, `two servers racing for a room, five times: ${two} split, ${slow} lost a message`);
  },
};
const pick = process.argv[2] ? [process.argv[2]] : Object.keys(parts);
for (const p of pick) { console.log(p); await parts[p](); }
process.exit(bad ? 1 : 0);
