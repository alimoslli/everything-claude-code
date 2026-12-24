/** Two ways to run a game with the same shape: a live room, or this phone alone. */
const LETTERS = 'BCDFGHJKLMNPRSTVWXZ';
/** The same number as in engine.js. The server sends an older page away to refresh. */
export const VERSION = 4;
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');

/** A room on the server. Reconnects by itself for as long as you stay. */
export function connect({ code, create, key, on }) {
  let ws = null, shut = false, tries = 0, making = create, ping = 0, retry = 0, heard = 0, began = 0, up = false, no = Date.now(), sent = [], pings = [];
  code = code || newCode();
  function open() {
    clearTimeout(retry);
    if (shut) return;
    const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
    ws = mine; up = false; pings = [];
    began = Date.now();
    // A line that never opens would otherwise hang until the browser gives up.
    retry = setTimeout(() => { if (mine === ws && mine.readyState === 0) lost(); }, 8000);
    mine.onopen = () => {
      heard = Date.now();
      mine.send(JSON.stringify({ t: 'hello', room: code, key, create: making, v: VERSION }));
      clearInterval(ping);
      ping = setInterval(() => {
        // A phone that changed network can hold a dead line for minutes.
        if (Date.now() - heard > 8000) return lost();
        beat(mine);
      }, 3000);
      beat(mine);
    };
    mine.onmessage = (e) => {
      if (mine !== ws) return;
      heard = Date.now();
      // Everything sent before that ping has arrived.
      if (e.data === '__pong') { const t = pings.shift(); if (up && t) sent = sent.filter((x) => x.at > t); return; }
      const m = JSON.parse(e.data);
      if (m.t === 'taken') { code = newCode(); return lost(true); }
      if (m.t === 'old') { stop(); if (!fresher()) on.gone('The game was updated. Close this page and open the link again.'); return; }
      if (m.t === 'nogame') { stop(); return on.gone('There is no game with that code. Check it with your friends.'); }
      if (m.t === 'full') { stop(); return on.gone('That game is full.'); }
      if (m.t === 'error') return on.error(m.error);
      tries = 0; making = false;
      const fresh = !up; up = true;
      on.view(m.view, m.now, code, fresh);
      // What was typed on a line that turned out to be dead goes again. Each one is numbered, so none counts twice.
      if (fresh && m.view.me) { sent = sent.filter((x) => Date.now() - x.at < 15e3); for (const x of sent) mine.send(JSON.stringify(x.m)); }
      // Lines are cut after about 13 minutes, so change over early, between rounds.
      if (Date.now() - began > 9 * 60e3 && ['score', 'lobby', 'end'].includes(m.view.phase)) lost(true);
    };
    mine.onclose = (e) => {
      if (mine !== ws) return;
      if (e.code === 4001) { stop(); return on.gone('This game is open in another tab.', 'tab'); }
      if (e.code === 4000) { stop(); return on.gone('Nobody played for a while, so the game was paused.', true); }
      lost();
    };
    mine.onerror = () => {};
  }
  function lost(now = false) {
    const old = ws;
    ws = null;
    clearInterval(ping);
    try { old?.close(); } catch { /* already closed */ }
    if (shut) return;
    if (!now) on.lost();
    clearTimeout(retry);
    retry = setTimeout(open, now ? 0 : Math.min(4000, 300 * 2 ** tries++));
    if (!now && tries === 4) blocked();
  }
  // The host sometimes wants to check a busy Wi-Fi before it lets lines through. Only a fresh page can pass that.
  async function blocked() {
    try {
      if ((await fetch('/', { cache: 'no-store' })).status === 403 && !shut) fresher();
    } catch { /* no signal at all: keep trying */ }
  }
  /** Load the page again, once a minute at most. */
  function fresher() {
    try { if (Date.now() - Number(sessionStorage.getItem('checked') ?? 0) < 60e3) return false; sessionStorage.setItem('checked', Date.now()); } catch { return false; }
    location.reload();
    return true;
  }
  function stop() {
    shut = true;
    clearInterval(ping);
    clearTimeout(retry);
    try { ws?.close(); } catch { /* already closed */ }
  }
  const beat = (line) => { try { line.send('__ping'); pings.push(Date.now()); } catch { /* closing */ } };
  /** Ask, and if nothing at all comes back, start over on a fresh line. */
  function probe() {
    const [line, asked] = [ws, Date.now()];
    if (!line) return;
    beat(line);
    setTimeout(() => { if (!shut && line === ws && heard < asked) lost(true); }, 2500);
  }
  // Coming back from a locked screen: check the line straight away.
  const wake = () => {
    if (document.visibilityState !== 'visible' || shut) return;
    if (!ws || ws.readyState > 1) { tries = 0; return open(); }
    if (ws.readyState === 0) { if (Date.now() - began > 2000) lost(true); return; }
    probe();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  open();
  return {
    send(m) {
      if (!up || ws?.readyState !== 1) { on.error('No signal. Try that again in a second.'); return false; }
      m = { ...m, no: ++no };
      ws.send(JSON.stringify(m));
      if (m.t !== 'join') sent.push({ at: Date.now(), m });
      if (Date.now() - heard > 1500) probe();
      return true;
    },
    stop() {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      stop();
    },
  };
}

/** Alone: the same rules, on this phone. */
export async function local({ key, name, tape, seen, gear, packs, on }) {
  let engine;
  try { engine = await import('./engine.js'); } catch { on.error('No signal. Check your internet and try again.'); return null; }
  let timer = 0, off = false;
  let state = engine.create(crypto.getRandomValues(new Uint32Array(1))[0], Date.now(), key, { solo: true });
  const apply = (next) => {
    if (off) return;
    state = next;
    clearTimeout(timer);
    const at = engine.nextWake(state);
    if (at !== null) timer = setTimeout(() => apply(engine.step(state, engine.CLOCK, { t: 'tick' }, Date.now()).state), Math.max(0, at - Date.now()) + 5);
    on.view(engine.view(state, key), Date.now(), null);
  };
  const send = (m) => {
    const r = engine.step(state, key, m, Date.now());
    if (r.error) { on.error(r.error); return false; }
    apply(r.state);
    return true;
  };
  // A phone that slept through the round gets its time back.
  let last = Date.now();
  const watch = setInterval(() => { const now = Date.now(); if (now - last > 4000 && state.ends) apply(engine.step(state, engine.CLOCK, { t: 'shift', ms: now - last }, now).state); last = now; }, 1000);
  state = engine.step(state, key, { t: 'join', name }, Date.now()).state;
  send({ t: 'start', seen, tape, gear, packs });
  return { send, stop() { off = true; clearTimeout(timer); clearInterval(watch); } };
}
