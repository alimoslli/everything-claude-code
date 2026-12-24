/**
 * Live rooms over WebSocket. One server owns a room and runs its rules in memory.
 * Vercel may send a phone to another server: that one relays through the shared
 * cache, and takes the room over if the owner goes away.
 *
 * r:CODE    what the owner writes: { own, by, since, term, n, at, state, ack, errs }
 *           own is empty once the owner has let go. Two servers may claim a room
 *           in the same moment: the higher term wins, then whoever was first.
 * b:CODE:i  what relay i writes:   { id, at, keys, msgs: [{ n, key, m }] }
 * The cache can hand back an older value, so everything carries a rising number.
 */
import { WebSocketServer } from 'ws';
import { randomInt, randomUUID } from 'node:crypto';
import * as engine from './engine.js';

const TTL = 2 * 3600, STALE = 2 * 3600e3, IDLE = 20 * 60e3;
const DEAD = 6000, BEAT = 2000, GRACE = 5000, SILENT = 20000;
const SLOTS = 4, SOCKETS = 24, ROOMS = 300, RATE = 15;
/** A page and a server that play by different rules cannot share a game. */
const VERSION = engine.create(0, 0, '').v;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function serve(http, { cache, id = randomUUID().slice(0, 8), origin = () => true, keep = (p) => p }) {
  const rooms = new Map();
  const wss = new WebSocketServer({ server: http, maxPayload: 32768, verifyClient: ({ req }) => origin(req) });
  const put = (k, v) => cache.set(k, v, { ttl: TTL }).catch((e) => console.error('cache write', e.message));
  const get = (k) => cache.get(k).catch(() => null);
  const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  let loop = 0;

  /* ---------- finding or making a room ---------- */
  async function open(code, key, create) {
    const have = rooms.get(code);
    if (have) { await have.ready; if (rooms.get(code) === have) return create && have.state.maker !== key ? 'taken' : have; }
    const r = { code, own: false, state: null, by: id, since: 0, term: 0, n: 0, socks: new Map(), gone: new Map(), relays: new Map(), ack: {}, errs: [], dirty: false, tell: false, wrote: 0, beat: Date.now(), told: 0, polled: 0, looked: 0, busy: false, last: Date.now(), slot: -1, msgs: [], seq: Date.now(), err: 0, early: [], boxed: 0, boxDirty: false, boxBusy: false, reading: false };
    let out = r;
    r.ready = (async () => {
      let rec = await get(`r:${code}`);
      // The room may be a moment old and not here yet.
      for (let i = 0; !rec && !create && i < 4; i++) { await wait(180); rec = await get(`r:${code}`); }
      const now = Date.now();
      if (rec && rec.state?.v !== VERSION) rec = null;
      if (create && rec && now - rec.state.touched < STALE && rec.state.maker !== key) { out = 'taken'; return; }
      if (!rec) {
        if (!create) { out = 'nogame'; return; }
        Object.assign(r, { own: true, by: id, since: now, term: 1, n: 1, state: engine.create(randomInt(2 ** 32), now, key) });
        await flush(r, now);
      } else if (rec.own && rec.own !== id && now - rec.at < DEAD) follow(r, rec);
      else await claim(r, rec);
    })();
    rooms.set(code, r);
    try { await r.ready; } catch (e) { console.error('open', e.message); out = 'nogame'; }
    if (out !== r) rooms.delete(code);
    else if (!loop) loop = setInterval(run, 50);
    return out;
  }
  function follow(r, rec) {
    // We ran it for a moment by mistake: hand what our phones said to the real owner. Each is numbered, so none counts twice.
    if (r.own && r.early.length) r.msgs.push(...r.early.map((x) => ({ n: ++r.seq, ...x })));
    r.early = [];
    Object.assign(r, { own: false, by: rec.by, since: rec.since, term: rec.term, n: rec.n, state: rec.state, beat: Date.now(), slot: -1, boxDirty: true, err: Math.max(0, ...(rec.errs ?? []).map((e) => e.n)) });
    r.relays.clear();
  }
  /** The owner is gone. If two servers try at once, the first one keeps it. */
  async function claim(r, rec) {
    r.claiming = true;
    try { await take(r, rec); } finally { r.claiming = false; }
  }
  async function take(r, rec) {
    // The cache may have handed us an older copy. Ask again and keep the newest.
    for (const x of await Promise.all([20, 60, 110, 170].map((ms) => wait(ms).then(() => get(`r:${r.code}`))))) if (x?.state && (x.term > rec.term || (x.term === rec.term && (x.by === rec.by ? x.n > rec.n : first(x, rec))))) rec = x;
    if (rec.own && rec.own !== id && Date.now() - rec.at < DEAD) return follow(r, rec);
    const now = Date.now(), gap = now - rec.at;
    Object.assign(r, { own: true, by: id, since: now, term: rec.term + 1, n: rec.n + 1, state: { ...rec.state, touched: now }, ack: rec.ack ?? {}, errs: rec.errs ?? [], last: now });
    if (gap > 1500) r.state = engine.step(r.state, engine.CLOCK, { t: 'shift', ms: gap }, now).state;
    for (const k of engine.here(r.state)) if (!r.socks.has(k)) r.gone.set(k, now);
    await flush(r, now);
    // Look a few times: the cache can take a moment to show what another server wrote.
    for (let i = 0; i < 4; i++) {
      await wait(130);
      const x = await get(`r:${r.code}`);
      if (!x || x.by === id) continue;
      if (beaten(r, x)) { if (x.own) return follow(r, x); return take(r, x); }
      await flush(r, Date.now());
    }
    r.early = [];
    for (const x of r.msgs.splice(0)) { r.early.push({ key: x.key, m: x.m }); const error = apply(r, x.key, x.m); if (error && r.socks.has(x.key)) send(r.socks.get(x.key), { t: 'error', error }); }
    presence(r, Date.now());
  }
  const first = (a, b) => a.since < b.since || (a.since === b.since && a.by < b.by);
  const beaten = (r, rec) => rec.by !== id && (rec.term > r.term || (rec.term === r.term && first(rec, r)));
  const newer = (r, rec) => rec.term > r.term || (rec.term === r.term && (rec.by === r.by ? rec.n > r.n : first(rec, r)));

  /* ---------- the owner ---------- */
  function commit(r, state) {
    const turned = state.phase !== r.state.phase || state.q?.i !== r.state.q?.i;
    r.state = state; r.n += 1; r.dirty = true; r.tell = true;
    if (turned) r.wrote = 0;
  }
  function apply(r, key, m) {
    const now = Date.now();
    let res;
    // One strange message must never stop the room.
    try { res = engine.step(r.state, key, m, now); } catch (e) { console.error('step', e.message); return ''; }
    if (res.error) return res.error;
    commit(r, { ...res.state, touched: now });
    return '';
  }
  function presence(r, now) {
    const keys = new Set(r.socks.keys());
    for (const [k, at] of r.gone) if (keys.has(k) || now - at > GRACE) r.gone.delete(k); else keys.add(k);
    for (const x of r.relays.values()) for (const k of x.keys) keys.add(k);
    if ([...keys].filter((k) => r.state.players.some((p) => p.key === k)).sort().join() !== engine.here(r.state).sort().join()) commit(r, engine.step(r.state, engine.CLOCK, { t: 'presence', keys: [...keys] }, now).state);
  }
  async function flush(r, now, own = id) {
    r.dirty = false; r.wrote = now;
    await put(`r:${r.code}`, { own, by: id, since: r.since, term: r.term, n: ++r.n, at: now, state: r.state, ack: r.ack, errs: r.errs });
  }
  async function readBoxes(r, now, all) {
    const slots = all ? [0, 1, 2, 3] : [...r.relays.values()].map((x) => x.slot);
    for (const [i, box] of (await Promise.all(slots.map((s) => get(`b:${r.code}:${s}`)))).entries()) {
      if (!box || !r.own || box.id === id) continue;
      const old = r.relays.get(box.id);
      if (now - box.at > DEAD) { if (old && old.slot === slots[i]) { r.relays.delete(box.id); for (const k of old.keys) r.gone.set(k, now); } continue; }
      if (old && box.at < old.at) continue;
      if (old) for (const k of old.keys) if (!box.keys.includes(k)) r.gone.set(k, now);
      r.relays.set(box.id, { slot: slots[i], at: box.at, keys: box.keys });
      for (const x of box.msgs) {
        if (x.n <= (r.ack[box.id] ?? 0)) continue;
        r.ack[box.id] = x.n;
        const error = apply(r, x.key, x.m);
        if (error) { r.errs = [...r.errs, { n: Math.max(0, ...r.errs.map((e) => e.n)) + 1, key: x.key, error }].slice(-12); r.dirty = true; r.wrote = 0; }
        else r.dirty = true;
      }
    }
    presence(r, now);
  }

  /* ---------- a relay ---------- */
  async function takeSlot(r) {
    for (let i = 0; i < SLOTS; i++) {
      const box = await get(`b:${r.code}:${i}`);
      if (box && box.id !== id && Date.now() - box.at < DEAD + 2000) continue;
      r.slot = i;
      await writeBox(r, Date.now());
      await wait(250);
      if ((await get(`b:${r.code}:${i}`))?.id === id) return;
    }
    r.slot = -1;
    // Every place is taken: a fresh connection may well land on the right server.
    for (const ws of r.socks.values()) ws.close(1013, 'try again');
  }
  async function writeBox(r, now) {
    r.boxDirty = false; r.boxed = now;
    await put(`b:${r.code}:${r.slot}`, { id, at: now, keys: [...r.socks.keys()], msgs: r.msgs.slice(-60) });
  }
  async function readRoom(r, now) {
    const rec = await get(`r:${r.code}`);
    if (r.own || rooms.get(r.code) !== r) return;
    if (rec && newer(r, rec)) {
      Object.assign(r, { by: rec.by, since: rec.since, term: rec.term, n: rec.n, state: rec.state, beat: now, tell: true });
      const done = rec.ack?.[id] ?? 0;
      r.msgs = r.msgs.filter((x) => x.n > done);
      for (const e of rec.errs ?? []) if (e.n > r.err) { r.err = e.n; if (r.socks.has(e.key)) send(r.socks.get(e.key), { t: 'error', error: e.error }); }
      if (rec.own) return;
      return claim(r, rec);
    }
    if (rec && now - r.beat > DEAD) return claim(r, rec);
    if (!rec && now - r.beat > DEAD * 2) return claim(r, { term: r.term, n: r.n, state: r.state, at: r.beat });
  }

  /* ---------- everything on a clock ---------- */
  const tell = (r, now) => { r.tell = false; r.told = now; for (const [key, ws] of r.socks) send(ws, { t: 'view', now, view: engine.view(r.state, key) }); };
  function run() {
    const now = Date.now();
    // One room in trouble must never take the others down with it.
    for (const r of rooms.values()) try {
      if (!r.state || r.claiming) continue;
      for (const [key, ws] of r.socks) if (now - ws.heard > SILENT) { ws.terminate(); left(r, key, ws); }
      if (now - r.state.touched > IDLE) { for (const ws of r.socks.values()) ws.close(4000, 'idle'); r.socks.clear(); close(r); continue; }
      if (r.own) {
        // This server was asleep: nobody could play, so nobody loses that time.
        if (now - r.last > 3000) commit(r, engine.step(r.state, engine.CLOCK, { t: 'shift', ms: now - r.last }, now).state);
        r.last = now;
        const wake = engine.nextWake(r.state);
        if (wake !== null && now >= wake) commit(r, engine.step(r.state, engine.CLOCK, { t: 'tick' }, now).state);
        if (r.gone.size) presence(r, now);
        if (!r.busy && (now - r.wrote > BEAT || (r.dirty && now - r.wrote > (r.relays.size ? 100 : 1000)))) { r.busy = true; flush(r, now).finally(() => { r.busy = false; }); }
        const all = now - r.polled > 900;
        if (!r.reading && (all || (r.relays.size && now - r.looked > 150))) {
          r.reading = true; r.looked = now; if (all) r.polled = now;
          Promise.all([readBoxes(r, now, all), all ? get(`r:${r.code}`).then((rec) => { if (rec && r.own && !r.claiming && beaten(r, rec)) return rec.own ? follow(r, rec) : claim(r, rec); }) : null]).catch((e) => console.error('boxes', e.message)).finally(() => { r.reading = false; });
        }
      } else {
        if (!r.reading && now - r.looked > 150) { r.reading = true; r.looked = now; readRoom(r, now).catch((e) => console.error('room', e.message)).finally(() => { r.reading = false; }); }
        if (!r.boxBusy) {
          if (r.slot < 0) { r.boxBusy = true; takeSlot(r).finally(() => { r.boxBusy = false; }); }
          else if ((r.boxDirty && now - r.boxed > 40) || now - r.boxed > BEAT) {
            r.boxBusy = true;
            const check = now - r.boxed > BEAT ? get(`b:${r.code}:${r.slot}`) : null;
            Promise.resolve(check).then((box) => { if (box && box.id !== id && now - box.at < DEAD) { r.slot = -1; return; } return writeBox(r, Date.now()); }).finally(() => { r.boxBusy = false; });
          }
        }
      }
      if (r.tell && now - r.told > 70) tell(r, now);
    } catch (e) { if (now - (r.cried ?? 0) > 5000) { r.cried = now; console.error('room', r.code, e.stack); } }
    if (!rooms.size) { clearInterval(loop); loop = 0; }
  }
  function left(r, key, ws) {
    if (r.socks.get(key) !== ws) return;
    r.socks.delete(key);
    r.gone.set(key, Date.now());
    r.boxDirty = true;
    if (!r.socks.size) close(r);
  }
  /** Nobody here any more: let go now, because this server may be put to sleep. */
  function close(r) {
    rooms.delete(r.code);
    if (r.own && r.state) keep(flush(r, Date.now(), null));
    // The last thing somebody sent may still be in here.
    else if (r.slot >= 0) keep(put(`b:${r.code}:${r.slot}`, { id, at: Date.now(), keys: [], msgs: r.msgs.slice(-60) }));
  }

  /* ---------- one phone ---------- */
  wss.on('connection', (ws) => {
    ws.heard = Date.now();
    let r = null, key = '', sec = 0, n = 0, busy = false;
    setTimeout(() => { if (!key) ws.close(1008, 'hello?'); }, 8000);
    ws.on('error', () => {});
    ws.on('close', () => { if (r) left(r, key, ws); });
    ws.on('message', (raw) => { hear(raw).catch((e) => { console.error('message', e.message); busy = false; }); });
    async function hear(raw) {
      ws.heard = Date.now();
      const text = raw.toString();
      if (text === '__ping') return ws.send('__pong');
      const s = Math.floor(ws.heard / 1000);
      n = s === sec ? n + 1 : 1; sec = s;
      if (n > RATE) return;
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object' || Array.isArray(m)) return;
      if (m.t !== 'hello') {
        if (!r) return;
        if (r.own && !r.claiming) {
          if (r.early.length < 200 && ws.heard - r.since < 4000) r.early.push({ key, m });
          const error = apply(r, key, m);
          if (error) return send(ws, { t: 'error', error });
          return send(ws, { t: 'view', now: Date.now(), view: engine.view(r.state, key) });
        }
        r.msgs.push({ n: ++r.seq, key, m }); r.boxDirty = true;
        return;
      }
      if (busy || r) return;
      if (typeof m.room !== 'string' || typeof m.key !== 'string' || !/^[A-Z]{4}$/.test(m.room) || !/^[a-z0-9]{16,40}$/.test(m.key)) return ws.close(1008, 'bad hello');
      // An old page from before an update: a refresh brings the new one.
      if (m.v !== VERSION) { if (m.v) return send(ws, { t: 'old' }); send(ws, { t: 'error', error: 'The game was updated. Refresh this page!' }); return ws.close(1008, 'old page'); }
      if (rooms.size >= ROOMS) return ws.close(1013, 'busy');
      busy = true;
      const got = await open(m.room, m.key, m.create === true);
      busy = false;
      if (typeof got === 'string') return send(ws, { t: got });
      if (ws.readyState !== 1) { if (!got.socks.size) close(got); return; }
      // The last phone may have left while this one was waiting.
      if (rooms.get(m.room) !== got) return ws.close(1013, 'try again');
      if (got.socks.size >= SOCKETS && !got.socks.has(m.key)) return send(ws, { t: 'full' });
      ({ key } = m); r = got;
      const old = r.socks.get(key);
      r.socks.set(key, ws); r.gone.delete(key); r.boxDirty = true;
      if (old && old !== ws) old.close(4001, 'replaced');
      if (r.own && !r.claiming) presence(r, Date.now());
      send(ws, { t: 'view', now: Date.now(), view: engine.view(r.state, key) });
    }
  });
  const stop = () => Promise.all([...rooms.values()].map((r) => { for (const ws of r.socks.values()) ws.close(1012, 'moving'); r.socks.clear(); rooms.delete(r.code); return r.own && r.state ? flush(r, Date.now(), null) : null; }));
  return { rooms, stop, id };
}
