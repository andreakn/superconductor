// One Durable Object per channel: the instance's one WebSocket (attached with its key, see protocol.ts) and the
// callers' requests multiplexed over it. Nothing is stored: a channel exists while its instance is attached.
// Nothing a caller sends or gets is logged.
import { DurableObject } from "cloudflare:workers";
import {
  ATTACH_PATH,
  ATTACH_WAIT_MS,
  BODY_MAX,
  CHUNK_MAX,
  CONCURRENT_MAX,
  HEAD_TIMEOUT_MS,
  PATH,
  PING,
  PONG,
  RATE_PER_MINUTE,
  REQUEST_HEADERS,
  RESPONSE_HEADERS,
  b64url,
  checkAttach,
  decodeChunk,
  encodeChunk,
  filterHeaders,
  fromB64url,
  notFound,
  type InstanceFrame,
  type RelayFrame,
} from "./protocol";

export interface Env {
  Channel: DurableObjectNamespace<Channel>;
}

type SocketState = { state: "pending"; channel: string; nonce: string; at: number } | { state: "live"; channel: string; at: number };
type Pending = {
  ip: string;
  /** Resolves with the response once its head arrives (or a failure response). */
  head: (r: Response) => void;
  headSent: boolean;
  controller?: ReadableStreamDefaultController<Uint8Array>;
  /** Body chunks that arrived before the stream was set up. */
  early: Uint8Array[];
  ended: boolean;
  timer?: ReturnType<typeof setTimeout>;
  done: boolean;
};

const NULL_BODY = new Set([101, 204, 205, 304]);

export class Channel extends DurableObject<Env> {
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private rate = new Map<string, { since: number; count: number; open: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // The instance's keepalive is answered without waking this object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const m = PATH.exec(url.pathname);
    if (!m) return notFound();
    if (m[2] === ATTACH_PATH) {
      if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") return notFound();
      return this.attach(m[1]);
    }
    return this.relay(request, m[2] + url.search);
  }

  private state(ws: WebSocket): SocketState | null {
    try {
      return (ws.deserializeAttachment() as SocketState | null) ?? null;
    } catch {
      return null;
    }
  }
  private live(): WebSocket | undefined {
    return this.ctx.getWebSockets().find((ws) => this.state(ws)?.state === "live" && ws.readyState === WebSocket.OPEN);
  }

  /** A new socket for the instance: it gets a challenge and has ATTACH_WAIT_MS to answer it. */
  private attach(channel: string): Response {
    const now = Date.now();
    // Sockets that never answered their challenge go.
    for (const ws of this.ctx.getWebSockets()) {
      const s = this.state(ws);
      if (s?.state === "pending" && now - s.at > ATTACH_WAIT_MS) this.close(ws, 4008, "timeout");
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const nonce = b64url(crypto.getRandomValues(new Uint8Array(32)));
    server.serializeAttachment({ state: "pending", channel, nonce, at: now } satisfies SocketState);
    server.send(JSON.stringify({ t: "challenge", nonce } satisfies RelayFrame));
    setTimeout(() => {
      if (this.state(server)?.state === "pending") this.close(server, 4008, "timeout");
    }, ATTACH_WAIT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  private close(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const s = this.state(ws);
    if (!s) return this.close(ws, 4002, "unknown");
    if (s.state === "pending") {
      let f: InstanceFrame | null = null;
      try {
        f = typeof message === "string" ? (JSON.parse(message) as InstanceFrame) : null;
      } catch {
        f = null;
      }
      if (!f || f.t !== "attach") return this.close(ws, 4003, "refused");
      const nonce = fromB64url(s.nonce)!;
      const why = await checkAttach(s.channel, nonce, f, Date.now());
      if (why) {
        try {
          ws.send(JSON.stringify({ t: "refused", reason: why } satisfies RelayFrame));
        } catch {
          // gone
        }
        return this.close(ws, 4003, "refused");
      }
      // A newer valid attach replaces the old socket (the instance restarted or reconnected).
      for (const other of this.ctx.getWebSockets()) if (other !== ws && this.state(other)?.state === "live") this.close(other, 4001, "replaced");
      this.failAll();
      ws.serializeAttachment({ state: "live", channel: s.channel, at: Date.now() } satisfies SocketState);
      ws.send(JSON.stringify({ t: "attached", channel: s.channel } satisfies RelayFrame));
      return;
    }
    if (typeof message !== "string") {
      const c = decodeChunk(message);
      if (c) this.chunk(c.id, c.data);
      return;
    }
    if (message === PING) return void ws.send(PONG);
    let f: InstanceFrame;
    try {
      f = JSON.parse(message) as InstanceFrame;
    } catch {
      return;
    }
    if (f.t === "res") this.head(f.id, f.status, f.headers);
    else if (f.t === "end") this.end(f.id);
    else if (f.t === "error") this.fail(f.id, 502);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (this.state(ws)?.state === "live") this.failAll();
    this.close(ws, code === 1005 || code === 1006 ? 1000 : code, reason);
  }
  async webSocketError(ws: WebSocket): Promise<void> {
    if (this.state(ws)?.state === "live") this.failAll();
  }

  /** The per-caller limits: null when the request may go, else the refusal. */
  private admit(ip: string): Response | null {
    const now = Date.now();
    let r = this.rate.get(ip);
    if (!r || now - r.since >= 60_000) {
      r = { since: now, count: 0, open: r?.open ?? 0 };
      this.rate.set(ip, r);
    }
    if (r.count >= RATE_PER_MINUTE || r.open >= CONCURRENT_MAX) {
      const retry = r.count >= RATE_PER_MINUTE ? Math.ceil((r.since + 60_000 - now) / 1000) : 5;
      return new Response("Too many requests\n", { status: 429, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": String(Math.max(1, retry)), "cache-control": "no-store" } });
    }
    r.count++;
    r.open++;
    // Keep the map small: forget callers idle for a minute.
    if (this.rate.size > 1000) for (const [k, v] of this.rate) if (v.open === 0 && now - v.since >= 60_000) this.rate.delete(k);
    return null;
  }
  private release(ip: string): void {
    const r = this.rate.get(ip);
    if (r && r.open > 0) r.open--;
  }

  private send(ws: WebSocket, frame: RelayFrame | Uint8Array): boolean {
    try {
      ws.send(frame instanceof Uint8Array ? frame : JSON.stringify(frame));
      return true;
    } catch {
      return false;
    }
  }

  /** A caller's request, sent to the instance; its response streams back as it comes. */
  private async relay(request: Request, path: string): Promise<Response> {
    const ws = this.live();
    if (!ws) return notFound();
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const refused = this.admit(ip);
    if (refused) return refused;
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > BODY_MAX) {
      this.release(ip);
      return new Response("Payload too large\n", { status: 413, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const id = this.nextId++;
    if (this.nextId > 0xffffffff) this.nextId = 1;
    const response = new Promise<Response>((resolve) => {
      this.pending.set(id, { ip, head: resolve, headSent: false, early: [], ended: false, done: false });
    });
    this.send(ws, {
      t: "req",
      id,
      method: request.method,
      path,
      headers: filterHeaders(request.headers.entries(), REQUEST_HEADERS),
      ip,
    });
    if (request.body) {
      let total = 0;
      const reader = request.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > BODY_MAX) {
          this.send(ws, { t: "cancel", id });
          this.finish(id);
          void reader.cancel().catch(() => {});
          return new Response("Payload too large\n", { status: 413, headers: { "content-type": "text/plain; charset=utf-8" } });
        }
        for (let at = 0; at < value.length; at += CHUNK_MAX) this.send(ws, encodeChunk(id, value.subarray(at, at + CHUNK_MAX)));
        if (!this.pending.has(id)) break; // answered or failed already
      }
    }
    this.send(ws, { t: "end", id });
    const p = this.pending.get(id);
    if (p && !p.headSent) {
      p.timer = setTimeout(() => {
        const q = this.pending.get(id);
        if (q && !q.headSent) {
          const live = this.live();
          if (live) this.send(live, { t: "cancel", id });
          this.fail(id, 504);
        }
      }, HEAD_TIMEOUT_MS);
    }
    return response;
  }

  private head(id: number, status: number, headers: unknown): void {
    const p = this.pending.get(id);
    if (!p || p.headSent) return;
    p.headSent = true;
    if (p.timer) clearTimeout(p.timer);
    const h = new Headers();
    for (const [k, v] of filterHeaders(Array.isArray(headers) ? (headers as [string, string][]).filter((x) => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") : [], RESPONSE_HEADERS)) h.append(k, v);
    const code = Number.isInteger(status) && status >= 200 && status <= 599 ? status : 502;
    if (NULL_BODY.has(code)) {
      p.head(new Response(null, { status: code, headers: h }));
      // The body (none) still ends with an end frame; the request is finished then.
      return;
    }
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        p.controller = controller;
        for (const c of p.early) controller.enqueue(c);
        p.early = [];
        if (p.ended) {
          controller.close();
          this.finish(id);
        }
      },
      // The caller hung up: the instance stops working on it.
      cancel: () => {
        const ws = this.live();
        if (ws && this.pending.has(id)) this.send(ws, { t: "cancel", id });
        this.finish(id);
      },
    });
    p.head(new Response(body, { status: code, headers: h }));
  }

  private chunk(id: number, data: Uint8Array): void {
    const p = this.pending.get(id);
    if (!p || !p.headSent) return;
    const copy = new Uint8Array(data); // the frame's buffer is not ours to keep
    if (p.controller) {
      try {
        p.controller.enqueue(copy);
      } catch {
        this.finish(id);
      }
    } else p.early.push(copy);
  }

  private end(id: number): void {
    const p = this.pending.get(id);
    if (!p) return;
    if (!p.headSent) return this.fail(id, 502);
    p.ended = true;
    if (p.controller) {
      try {
        p.controller.close();
      } catch {
        // cancelled
      }
      this.finish(id);
    } else if (p.early.length === 0) {
      // A body-less status (204, 304): nothing to stream.
      this.finish(id);
    }
  }

  private fail(id: number, status: number): void {
    const p = this.pending.get(id);
    if (!p) return;
    if (!p.headSent) {
      p.headSent = true;
      p.head(new Response(status === 504 ? "Gateway timeout\n" : "Bad gateway\n", { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } }));
    } else if (p.controller) {
      try {
        p.controller.error(new Error("the instance went away"));
      } catch {
        // already closed
      }
    }
    this.finish(id);
  }
  private failAll(): void {
    for (const id of [...this.pending.keys()]) this.fail(id, 502);
  }

  private finish(id: number): void {
    const p = this.pending.get(id);
    if (!p || p.done) return;
    p.done = true;
    if (p.timer) clearTimeout(p.timer);
    this.pending.delete(id);
    this.release(p.ip);
  }
}
