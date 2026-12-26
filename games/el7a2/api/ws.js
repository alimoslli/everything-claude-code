import http from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getCache, waitUntil } from '@vercel/functions';
import { serve } from '../live/server.js';

/** A phone on which something went wrong says what, and which kind of phone it is. Only for the log, and only so many. */
let reports = 60;
function report(req, res) {
  let text = '';
  req.on('data', (b) => { if (text.length < 1000) text += b; });
  req.on('end', () => { if (reports-- > 0) console.error('phone:', text.slice(0, 1000).replace(/[\u0000-\u001f]+/g, ' ')); res.statusCode = 204; res.end(); });
}
const server = http.createServer((req, res) => { if (req.method === 'POST' && origin(req)) return report(req, res); res.statusCode = 426; res.setHeader('x-region', process.env.VERCEL_REGION ?? ''); res.end('This address is for the game itself. Open the home page to play.'); });
/** Only our own pages may open a line. */
const origin = (req) => { try { return new URL(req.headers.origin).host === (req.headers['x-forwarded-host'] ?? req.headers.host); } catch { return false; } };

// The shared cache belongs to a request, and most of the game runs outside one:
// timers and socket messages. So remember the latest request and work inside it.
let inside = (f) => f();
server.prependListener('upgrade', () => { inside = AsyncLocalStorage.snapshot(); });
const real = getCache({ namespace: 'el7a2' });
const cache = { get: (k) => inside(() => real.get(k)), set: (k, v, o) => inside(() => real.set(k, v, o)) };
const keep = (p) => { try { inside(() => waitUntil(p)); } catch { /* it still runs */ } return p; };

const live = serve(server, { cache, origin, keep });
process.on('SIGTERM', () => { live.stop(); });
export default server;
