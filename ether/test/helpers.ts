// A fake Superconductor instance for the tests: a key pair, a socket attached to its channel, and a handler
// answering the requests that arrive over it (the same frames the real client in Superconductor speaks).
import { SELF } from "cloudflare:test";
import { attachMessage, b64url, channelOf, decodeChunk, encodeChunk, fromB64url, type RelayFrame } from "../worker/protocol";

export const BASE = "https://ether.example.com";

export type Identity = { keys: CryptoKeyPair; pub: Uint8Array; channel: string };
export async function identity(): Promise<Identity> {
  const keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  return { keys, pub, channel: await channelOf(pub) };
}

/** A socket and the frames it got, waited for one by one. */
export class Inbox {
  frames: (RelayFrame | { id: number; data: Uint8Array })[] = [];
  private waiters: (() => void)[] = [];
  closed?: { code: number; reason: string };
  constructor(readonly ws: WebSocket) {
    (ws as unknown as { binaryType: string }).binaryType = "arraybuffer";
    ws.addEventListener("message", (e) => {
      if (typeof e.data === "string") this.frames.push(JSON.parse(e.data) as RelayFrame);
      else this.frames.push(decodeChunk(e.data as ArrayBuffer)!);
      this.wake();
    });
    ws.addEventListener("close", (e) => {
      this.closed = { code: e.code, reason: e.reason };
      this.wake();
    });
  }
  private wake() {
    for (const w of this.waiters.splice(0)) w();
  }
  /** The next frame (or null once the socket closed). */
  async next(): Promise<RelayFrame | { id: number; data: Uint8Array } | null> {
    for (;;) {
      const f = this.frames.shift();
      if (f) return f;
      if (this.closed) return null;
      await new Promise<void>((r) => this.waiters.push(r));
    }
  }
}

export async function openSocket(channel: string): Promise<Inbox> {
  const r = await SELF.fetch(`${BASE}/c/${channel}/~attach`, { headers: { Upgrade: "websocket" } });
  if (r.status !== 101 || !r.webSocket) throw new Error(`no socket: ${r.status}`);
  r.webSocket.accept();
  return new Inbox(r.webSocket);
}

/** Opens a socket and answers its challenge; `tamper` changes what is sent (for the refusals). */
export async function attach(id: Identity, tamper: { ts?: number; pub?: Uint8Array; signWith?: CryptoKey } = {}): Promise<{ inbox: Inbox; answer: RelayFrame | null }> {
  const inbox = await openSocket(id.channel);
  const challenge = (await inbox.next()) as Extract<RelayFrame, { t: "challenge" }>;
  if (challenge?.t !== "challenge") throw new Error("no challenge");
  const ts = tamper.ts ?? Date.now();
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, tamper.signWith ?? id.keys.privateKey, attachMessage(id.channel, fromB64url(challenge.nonce)!, ts)));
  inbox.ws.send(JSON.stringify({ t: "attach", pub: b64url(tamper.pub ?? id.pub), ts, sig: b64url(sig) }));
  return { inbox, answer: (await inbox.next()) as RelayFrame | null };
}

export type Seen = { method: string; path: string; headers: [string, string][]; ip: string; body: Uint8Array };
export type Answer = { status: number; headers?: [string, string][]; chunks?: (Uint8Array | string)[]; delayEndMs?: number; hold?: Promise<void> };

/** Answers every request on the socket with `handler`, sending body chunks one frame each. */
export function serve(inbox: Inbox, handler: (req: Seen) => Answer | Promise<Answer>): { seen: Seen[]; cancelled: number[] } {
  const seen: Seen[] = [];
  const cancelled: number[] = [];
  const open = new Map<number, { req: Omit<Seen, "body">; parts: Uint8Array[] }>();
  void (async () => {
    for (;;) {
      const f = await inbox.next();
      if (!f) return;
      if ("data" in f) {
        open.get(f.id)?.parts.push(new Uint8Array(f.data));
        continue;
      }
      if (f.t === "req") open.set(f.id, { req: { method: f.method, path: f.path, headers: f.headers, ip: f.ip }, parts: [] });
      else if (f.t === "cancel") cancelled.push(f.id);
      else if (f.t === "end") {
        const o = open.get(f.id);
        if (!o) continue;
        open.delete(f.id);
        const body = new Uint8Array(o.parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        for (const p of o.parts) (body.set(p, at), (at += p.length));
        const req = { ...o.req, body };
        seen.push(req);
        const id = f.id;
        void (async () => {
          const a = await handler(req);
          inbox.ws.send(JSON.stringify({ t: "res", id, status: a.status, headers: a.headers ?? [] }));
          for (const c of a.chunks ?? []) inbox.ws.send(encodeChunk(id, typeof c === "string" ? new TextEncoder().encode(c) : c));
          if (a.hold) await a.hold;
          inbox.ws.send(JSON.stringify({ t: "end", id }));
        })();
      }
    }
  })();
  return { seen, cancelled };
}
