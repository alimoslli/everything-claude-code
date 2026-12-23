/** node dev.mjs [port] [servers]: the whole game on this computer. With 2 or more servers they
 * share one pretend cache, slow and sometimes out of date like the real one. */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { serve } from './server.js';
import * as engine from './engine.js';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
export function pretendCache({ lag = 60, old = 0.35 } = {}) {
  const m = new Map(), nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const stats = { reads: 0, writes: 0 };
  return {
    stats, map: m,
    async set(k, v) { stats.writes++; const s = JSON.stringify(v); await nap(5); const l = m.get(k) ?? []; l.push({ at: Date.now() + lag * (0.5 + Math.random()), s }); m.set(k, l.slice(-6)); },
    async get(k) { stats.reads++; await nap(4); const l = (m.get(k) ?? []).filter((x) => x.at <= Date.now()); const x = l.length > 1 && Math.random() < old ? l.at(-2) : l.at(-1); return x ? JSON.parse(x.s) : null; },
    async delete(k) { m.delete(k); },
  };
}
/** PAGES=<folder> serves the packed page from there; everything else still comes from here. */
const page = (f) => (process.env.PAGES ? readFile(new URL(f, pathToFileURL(`${process.env.PAGES}/`))).catch(() => readFile(new URL(f, import.meta.url))) : readFile(new URL(f, import.meta.url)));
export function site(cache, id) {
  let live;
  const server = http.createServer(async (req, res) => {
    if (req.url === '/skip') { // Tests only: jump to the end of whatever is being timed.
      for (const r of live.rooms.values()) if (r.own && r.state.ends) r.state = engine.step(r.state, engine.CLOCK, { t: 'shift', ms: Date.now() + 150 - r.state.ends }, Date.now()).state;
      return res.end('ok');
    }
    const path = new URL(req.url, 'http://x').pathname, file = path === '/' ? 'index.html' : path.slice(1);
    if (!/^[\w-]+\.\w+$/.test(file)) { res.statusCode = 404; return res.end(); }
    try { const b = await page(file); res.setHeader('content-type', TYPES[file.split('.').pop()] ?? 'text/plain'); res.end(b); } catch { res.statusCode = 404; res.end(); }
  });
  live = serve(server, { cache, id });
  return { server, live };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 8790), many = Number(process.argv[3] ?? 1), cache = pretendCache();
  for (let i = 0; i < many; i++) site(cache, `s${i}`).server.listen(port + i, () => console.log(`http://localhost:${port + i}`));
}
