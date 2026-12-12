// Slack's Socket Mode: the Commissions app's events reach this instance over one outbound WebSocket, opened
// with the app-level token (xapp-…, scope connections:write). No public URL, no relay: it works beside a VPN
// as long as wss to Slack is allowed. Each envelope is acknowledged at once (Slack retries otherwise).
//
// Events only nudge: with several instances connected, Slack hands each event to just one of them, so what a
// Commission is stays in its thread, and every instance still reads the channels on its own timer. A nudge
// makes that read happen now instead of within half a minute.

/** What came in: a message or reaction (events_api), a /commission (slash_commands), a button (interactive). */
export type SlackSocketEvent = { kind: "event" | "command" | "interactive"; payload: Record<string, any> };

export type SlackSocketOptions = {
  appToken: string;
  onEvent(e: SlackSocketEvent): void;
  /** Connected or not (for Configure to show), and why not. */
  onState?(s: { connected: boolean; error?: string }): void;
  /** Tests: fetch, the WebSocket class, timers. */
  fetch?: typeof fetch;
  WebSocket?: typeof WebSocket;
  setTimeout?: (fn: () => void, ms: number) => unknown;
};

/** How long to wait before connecting again after the n-th failure in a row: 1 s, 2 s, 4 s … at most a minute. */
export const backoffMs = (n: number): number => Math.min(60_000, 1000 * 2 ** Math.max(0, n));

export class SlackSocket {
  private o: SlackSocketOptions;
  private ws?: WebSocket;
  private stopped = true;
  private failures = 0;

  constructor(o: SlackSocketOptions) {
    this.o = o;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.connect();
  }

  stop(): void {
    this.stopped = true;
    const ws = this.ws;
    this.ws = undefined;
    try {
      ws?.close();
    } catch {
      // closing a socket that never opened
    }
    this.o.onState?.({ connected: false });
  }

  /** A fresh WebSocket URL for this connection (apps.connections.open). */
  private async url(): Promise<string> {
    const f = this.o.fetch ?? fetch;
    const res = await f("https://slack.com/api/apps.connections.open", {
      method: "POST",
      headers: { authorization: `Bearer ${this.o.appToken}`, "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Slack answered ${res.status} to apps.connections.open.`);
    const b = (await res.json()) as { ok?: boolean; url?: string; error?: string };
    if (!b.ok || !b.url) {
      const code = b.error ?? "unknown_error";
      throw new Error(
        code === "invalid_auth" || code === "not_allowed_token_type"
          ? "Slack does not accept the app-level token (xapp-…, scope connections:write): paste it again in Configure → Music & Jira → Commissions."
          : `Slack refused Socket Mode: ${code}.`,
      );
    }
    return b.url;
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    let url: string;
    try {
      url = await this.url();
    } catch (e) {
      this.o.onState?.({ connected: false, error: (e as Error).message });
      return this.retry();
    }
    if (this.stopped) return;
    const WS = this.o.WebSocket ?? globalThis.WebSocket;
    const ws = new WS(url);
    this.ws = ws;
    ws.onmessage = (m: MessageEvent) => this.received(ws, m.data);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = undefined;
      this.o.onState?.({ connected: false });
      this.retry();
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // already closed
      }
    };
  }

  private retry(): void {
    if (this.stopped) return;
    const wait = backoffMs(this.failures++);
    (this.o.setTimeout ?? setTimeout)(() => void this.connect(), wait);
  }

  private received(ws: WebSocket, data: unknown): void {
    let m: Record<string, any>;
    try {
      m = JSON.parse(typeof data === "string" ? data : String(data)) as Record<string, any>;
    } catch {
      return;
    }
    if (m.type === "hello") {
      this.failures = 0;
      this.o.onState?.({ connected: true });
      return;
    }
    // Slack is about to close this connection (it refreshes them every few hours): open the next one now.
    if (m.type === "disconnect") {
      if (this.ws === ws) this.ws = undefined;
      try {
        ws.close();
      } catch {
        // already closed
      }
      void this.connect();
      return;
    }
    if (typeof m.envelope_id === "string") ws.send(JSON.stringify({ envelope_id: m.envelope_id }));
    const kind = m.type === "events_api" ? "event" : m.type === "slash_commands" ? "command" : m.type === "interactive" ? "interactive" : undefined;
    const payload = kind === "event" ? m.payload?.event : m.payload;
    if (kind && payload && typeof payload === "object") this.o.onEvent({ kind, payload });
  }
}
