/**
 * One game room: owns the sockets, the clock and storage. Every rule lives in
 * ./engine.js, which is pure and also runs inside the browser for one-phone
 * games. State is written on every change because an idle room is evicted from
 * memory while its sockets stay open.
 */
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import * as engine from "./engine.js";

const PING = "__ping";
const PONG = "__pong";
const MAX_FRAME = 4096;
const MAX_SOCKETS = 48;
/** A room nobody has touched for this long is wiped, names and all. */
const IDLE_MS = 8 * 60 * 60 * 1000;
/** After this long, the same code may be reused for a new game. */
const STALE_MS = 2 * 60 * 60 * 1000;

/** Phones ping every few seconds. This much silence means locked, dead or out of signal. */
const SILENT_MS = 20 * 1000;
/** How often to look for silent phones while anyone is connected. */
const SWEEP_MS = 15 * 1000;

interface Tag {
  key: string;
  /** When this socket said hello. */
  at: number;
  /** Flood guard: messages in the current second. */
  sec: number;
  n: number;
}

interface Hello {
  t: "hello";
  key: string;
  create: boolean;
}

function parse(raw: string | ArrayBuffer): Record<string, unknown> | null {
  if (typeof raw !== "string" || raw.length > MAX_FRAME) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class Room extends DurableObject<Env> {
  private nextSweep = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  override async fetch(): Promise<Response> {
    this.sweep(Date.now());
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("room is full", { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = parse(raw);
    if (!msg) return;
    const now = Date.now();
    const tag = ws.deserializeAttachment() as Tag | null;
    if (msg.t === "hello") return this.hello(ws, msg as unknown as Hello, now);
    if (!tag) return this.send(ws, { t: "error", error: "Say hello first" });

    const sec = Math.floor(now / 1000);
    const n = tag.sec === sec ? tag.n + 1 : 1;
    ws.serializeAttachment({ ...tag, sec, n } satisfies Tag);
    if (n > 25) return;

    const state = await this.load();
    if (!state) return this.send(ws, { t: "error", error: "This game has ended", gone: true });
    const res = engine.step(state, tag.key, msg, now);
    if (res.error) return this.send(ws, { t: "error", error: res.error, ask: res.ask });
    await this.commit(res.state, now);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.presence(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.presence(ws);
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    let state = await this.load();
    if (!state) return;
    if (now - state.touched >= IDLE_MS) {
      for (const ws of this.ctx.getWebSockets()) ws.close(1000, "idle");
      await this.ctx.storage.deleteAll();
      return;
    }
    this.sweep(now);
    const before = state;
    const keys = this.keys();
    if (keys.sort().join() !== engine.here(state).sort().join()) {
      state = engine.step(state, engine.CLOCK, { t: "presence", keys }, now).state;
    }
    const wake = engine.nextWake(state);
    if (wake !== null && wake <= now + 20) {
      state = engine.step(state, engine.CLOCK, { t: "tick" }, Math.max(now, wake)).state;
    }
    if (state === before) await this.setAlarm(state, now);
    else await this.commit(state, now, false);
  }

  private async hello(ws: WebSocket, msg: Hello, now: number): Promise<void> {
    if (typeof msg.key !== "string" || !/^[a-z0-9]{16,40}$/.test(msg.key)) {
      return this.send(ws, { t: "error", error: "Bad key" });
    }
    let state = await this.load();
    if (msg.create === true) {
      const busy = state && now - state.touched < STALE_MS && !engine.isHost(state, msg.key);
      if (busy) return this.send(ws, { t: "taken" });
      if (!state || !engine.isHost(state, msg.key)) {
        const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
        state = engine.create(seed, now, msg.key);
      }
    } else if (!state) {
      return this.send(ws, { t: "nogame" });
    }
    // One phone, one line. The old one may never have been closed properly.
    for (const old of this.ctx.getWebSockets()) {
      const tag = old === ws ? null : (old.deserializeAttachment() as Tag | null);
      if (tag?.key === msg.key) this.drop(old);
    }
    ws.serializeAttachment({ key: msg.key, at: now, sec: 0, n: 0 } satisfies Tag);
    if (!state) return;
    const res = engine.step(state, engine.CLOCK, { t: "presence", keys: this.keys() }, now);
    await this.commit(res.state, now);
  }

  private async presence(gone: WebSocket): Promise<void> {
    const now = Date.now();
    const state = await this.load();
    if (!state) return;
    const res = engine.step(state, engine.CLOCK, { t: "presence", keys: this.keys(gone) }, now);
    await this.commit(res.state, now, false);
  }

  /** Close lines that have gone quiet, so a dead phone doesn't hold up the table. */
  private sweep(now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      const tag = ws.deserializeAttachment() as Tag | null;
      if (!tag) continue;
      const heard = Math.max(tag.at, tag.sec * 1000, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (now - heard > SILENT_MS) this.drop(ws);
    }
  }

  /** From here on this socket counts for nobody, even while it is still closing. */
  private drop(ws: WebSocket): void {
    ws.serializeAttachment(null);
    try {
      ws.close(1000, "replaced");
    } catch {
      /* already closing */
    }
  }

  /** Keys of every device connected right now. */
  private keys(except?: WebSocket): string[] {
    const set = new Set<string>();
    for (const s of this.ctx.getWebSockets()) {
      if (s === except || s.readyState !== WebSocket.READY_STATE_OPEN) continue;
      const tag = s.deserializeAttachment() as Tag | null;
      if (tag) set.add(tag.key);
    }
    return [...set];
  }

  private async load(): Promise<engine.State | null> {
    return (await this.ctx.storage.get<engine.State>("state")) ?? null;
  }

  private async commit(state: engine.State, now: number, touch = true): Promise<void> {
    if (touch) state = { ...state, touched: now };
    await this.ctx.storage.put("state", state);
    await this.setAlarm(state, now);
    for (const ws of this.ctx.getWebSockets()) {
      const tag = ws.deserializeAttachment() as Tag | null;
      if (tag) this.send(ws, { t: "view", now, view: engine.view(state, tag.key) });
    }
  }

  private async setAlarm(state: engine.State, now: number): Promise<void> {
    if (this.nextSweep <= now) this.nextSweep = now + SWEEP_MS;
    const sweep = this.keys().length ? this.nextSweep : Infinity;
    await this.ctx.storage.setAlarm(Math.min(engine.nextWake(state) ?? Infinity, sweep, state.touched + IDLE_MS));
  }

  private send(ws: WebSocket, data: unknown): void {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      /* closed mid-send; its close handler tidies up */
    }
  }
}
