/**
 * Worker entry. Static files are served before this runs, so only two things
 * land here: WebSocket upgrades for a room, and page loads on unknown paths.
 */
import type { Env } from "./env";
import { Room } from "./room";

export { Room };

/** Room names come from the URL, so they are untrusted: short codes only. */
const ROOM_RE = /^\/ws\/([A-Z]{4})$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/ws")) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("expected a websocket upgrade", { status: 426 });
      }
      const code = ROOM_RE.exec(url.pathname)?.[1];
      if (!code) return new Response("invalid room code", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }
    if (request.method === "GET" && request.headers.get("Accept")?.includes("text/html")) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
