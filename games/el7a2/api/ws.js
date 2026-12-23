import http from 'node:http';
import { getCache } from '@vercel/functions';
import { serve } from '../live/server.js';

const server = http.createServer((req, res) => { res.statusCode = 426; res.end('This address is for the game itself. Open the home page to play.'); });
/** Only our own pages may open a line. */
const origin = (req) => { try { return new URL(req.headers.origin).host === (req.headers['x-forwarded-host'] ?? req.headers.host); } catch { return false; } };
const live = serve(server, { cache: getCache({ namespace: 'el7a2' }), origin });
process.on('SIGTERM', () => { live.stop(); });
export default server;
