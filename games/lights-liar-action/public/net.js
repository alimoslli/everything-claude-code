/** Two ways to run a game with the same shape: a live room, or this phone alone. */
import * as engine from '/engine.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');

/** A room on the server. Reconnects by itself for as long as you stay. */
export function connect({ code, create, key, on }) {
  let ws = null;
  let shut = false;
  let tries = 0;
  let making = create;
  let ping = 0;
  let retry = 0;
  let heard = 0;
  code = code || newCode();

  function open() {
    clearTimeout(retry);
    if (shut) return;
    const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${code}`);
    ws = mine;
    mine.onopen = () => {
      heard = Date.now();
      mine.send(JSON.stringify({ t: 'hello', key, create: making }));
      clearInterval(ping);
      ping = setInterval(() => {
        // A phone that changed network can hold a dead socket for minutes.
        if (Date.now() - heard > 25000) return lost();
        try { mine.send('__ping'); } catch { /* closing */ }
      }, 8000);
    };
    mine.onmessage = (e) => {
      if (mine !== ws) return;
      heard = Date.now();
      if (e.data === '__pong') return;
      const m = JSON.parse(e.data);
      if (m.t === 'taken') { code = newCode(); lost(true); return; }
      if (m.t === 'nogame') { stop(); on.gone('There is no game with that code'); return; }
      if (m.t === 'error') { if (m.gone) { stop(); on.gone(m.error); } else on.error(m.error); return; }
      tries = 0;
      making = false;
      on.view(m.view, m.now, code);
    };
    mine.onclose = () => { if (mine === ws) lost(); };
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
  }
  function stop() {
    shut = true;
    clearInterval(ping);
    clearTimeout(retry);
    try { ws?.close(); } catch { /* already closed */ }
  }
  // Coming back from a locked screen: check the line straight away.
  const wake = () => {
    if (document.visibilityState !== 'visible' || shut) return;
    if (!ws || ws.readyState > 1) { tries = 0; open(); return; }
    if (ws.readyState === 1) {
      const asked = Date.now();
      ws.send('__ping');
      setTimeout(() => { if (!shut && heard < asked && ws?.readyState === 1) lost(true); }, 2500);
    }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  open();
  return {
    send(m) {
      if (ws?.readyState === 1) ws.send(JSON.stringify(m));
      else on.error('Reconnecting, try that again in a second');
    },
    stop() {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      stop();
    },
  };
}

/** One phone, no signal needed. The game survives a refresh. */
export function local({ key, seen, fresh, on }) {
  const SAVE = 'lla:solo';
  let state = null;
  let timer = 0;
  try {
    const old = JSON.parse(localStorage.getItem(SAVE) || 'null');
    if (!fresh && old && old.v === 1 && Date.now() - old.touched < 8 * 3600e3) state = old;
  } catch { /* nothing saved */ }
  if (!state) {
    state = engine.create(crypto.getRandomValues(new Uint32Array(1))[0], Date.now(), key);
    state.seen = engine.mergeSeen(state.seen, seen);
    state.set.warm = state.seen === engine.mergeSeen('', '');
  }
  const apply = (next) => {
    state = { ...next, touched: Date.now() };
    try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch { /* storage full or blocked */ }
    clearTimeout(timer);
    const wake = engine.nextWake(state);
    if (wake !== null) timer = setTimeout(() => apply(engine.step(state, engine.CLOCK, { t: 'tick' }, Date.now()).state), Math.max(0, wake - Date.now()) + 5);
    on.view(engine.view(state, key), Date.now(), null);
  };
  queueMicrotask(() => apply(engine.step(state, engine.CLOCK, { t: 'presence', keys: [key] }, Date.now()).state));
  return {
    send(m) {
      const r = engine.step(state, key, m, Date.now());
      if (r.error) on.error(r.error);
      else apply(r.state);
    },
    stop() {
      clearTimeout(timer);
      try { localStorage.removeItem(SAVE); } catch { /* blocked */ }
    },
  };
}
export const savedLocal = () => {
  try {
    const s = JSON.parse(localStorage.getItem('lla:solo') || 'null');
    return !!s && s.players?.length > 0 && Date.now() - s.touched < 8 * 3600e3;
  } catch { return false; }
};
