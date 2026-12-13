// Radio station, finding peers: the tailnet's machines (from `tailscale status --json`) and addresses typed
// in by hand (a host on the tailnet or network, or another instance's ether address: https://…/c/<channel>/). Each one is probed on its remote port; a peer on this station gets a session (kept alive by a
// poll), the others are shown as not on the station, or offline. Nothing is sent to a peer but the handshake
// (core/radio.ts); a failed handshake waits (backoff) before the next one.
import { execFile } from "node:child_process";
import { FailureLimiter, dial, packBytes, type Session, unpackBytes } from "./radio.ts";
import { type PageRequest, type PageResponse, REMOTE_API_VERSION } from "../../shared/remote-api.ts";

/** A machine of the tailnet, as `tailscale status --json` lists it (its Tailscale IPv4 address). */
export type TailnetPeer = { name: string; address: string; online: boolean; os?: string };
/** A peer typed in by hand: an address or a name, and a port (else this instance's remote port); or an ether address. */
export type ManualPeer = { address: string; port?: number } | { url: string };
export type PeerState = "live" | "other-station" | "offline" | "blocked" | "update-needed";
export type PeerInfo = {
  id: string;
  name: string;
  address: string;
  port: number;
  /** An ether peer: its address on the relay (dialed there, over https). */
  url?: string;
  source: "tailnet" | "manual";
  state: PeerState;
  /** The peer's own name for itself (its Superconductor's label), once it answered. */
  label?: string;
  lastSeen?: string;
  /** For "blocked": how long until it may try again. */
  retryInMs?: number;
};

const TAILNET_IPV4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

/** The peers of `tailscale status --json` (its Peer entries with a Tailscale IPv4 address; the machine itself is not listed). */
export function parseTailscaleStatus(text: string): TailnetPeer[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const peer = (json as { Peer?: unknown })?.Peer;
  if (!peer || typeof peer !== "object") return [];
  const out: TailnetPeer[] = [];
  for (const p of Object.values(peer as Record<string, unknown>)) {
    if (!p || typeof p !== "object") continue;
    const e = p as { HostName?: unknown; DNSName?: unknown; TailscaleIPs?: unknown; Online?: unknown; OS?: unknown };
    const ips = Array.isArray(e.TailscaleIPs) ? e.TailscaleIPs : [];
    const address = ips.find((a): a is string => typeof a === "string" && TAILNET_IPV4.test(a));
    if (!address) continue;
    const dns = typeof e.DNSName === "string" ? e.DNSName.replace(/\.$/, "") : "";
    const host = typeof e.HostName === "string" ? e.HostName : "";
    out.push({ name: host || dns || address, address, online: e.Online === true, ...(typeof e.OS === "string" ? { os: e.OS } : {}) });
  }
  return out;
}

/** The tailnet's peers, from the Tailscale CLI (where it is installed); empty when there is none or it is not running. */
export function tailnetPeers(): Promise<{ peers: TailnetPeer[]; error?: string }> {
  const candidates = ["tailscale"];
  if (process.platform === "win32") candidates.push(`${process.env.ProgramFiles ?? "C:\\Program Files"}\\Tailscale\\tailscale.exe`);
  if (process.platform === "darwin") candidates.push("/Applications/Tailscale.app/Contents/MacOS/Tailscale");
  const run = (bin: string) =>
    new Promise<string>((resolve, reject) => {
      execFile(bin, ["status", "--json"], { timeout: 5000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
  return (async () => {
    for (const bin of candidates) {
      try {
        return { peers: parseTailscaleStatus(await run(bin)) };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") return { peers: [], error: "Tailscale is not running here." };
      }
    }
    return { peers: [], error: "Tailscale is not installed here: add a peer by its address." };
  })();
}

/** A typed address: "host", "host:port", "[ipv6]:port" or a bare IPv6 address. Null when it is not one. */
export function parsePeerAddress(raw: string): { address: string; port?: number } | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  let address = s;
  let portText: string | undefined;
  const bracketed = /^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i.exec(s);
  if (bracketed) {
    address = bracketed[1];
    portText = bracketed[2];
  } else if (s.split(":").length === 2) {
    [address, portText] = s.split(":");
  }
  if (!/^[a-z0-9._-]+$/i.test(address) && !/^[0-9a-f:.]+$/i.test(address)) return null;
  if (address.startsWith("-") || address.startsWith(".")) return null;
  const port = portText === undefined ? undefined : Number(portText);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return null;
  return { address, ...(port !== undefined ? { port } : {}) };
}

export type RadioPeersDeps = {
  /** The normalized station, or undefined when radio is off (then nothing is probed). */
  station(): string | undefined;
  /** This instance's remote port (a tailnet peer's port, and a manual peer's by default). */
  port(): number;
  /** This instance's own Tailscale address, if any: never probed. */
  self(): string | undefined;
  /** This instance's own ether address, while on ether: never probed either. */
  selfUrl?(): string | undefined;
  /** This instance's name, said to each peer after the handshake (shown there under "connected"). */
  label?(): string;
  manual(): ManualPeer[];
  /** The tailnet's peers (injectable for tests). */
  tailnet?(): Promise<{ peers: TailnetPeer[]; error?: string }>;
  now?(): number;
};
type Known = { id: string; name: string; address: string; port: number; url?: string; source: "tailnet" | "manual" };
/** Where a peer's radio routes are: its ether address (without the last slash), else http://address:port. */
export function baseOf(p: { address: string; port: number; url?: string }): string {
  if (p.url) return p.url.replace(/\/+$/, "");
  return `http://${p.address.includes(":") ? `[${p.address}]` : p.address}:${p.port}`;
}
const POLL_MS = 10_000;
const TAILNET_MS = 60_000;

/** The peers this instance knows, their state, and a session with each one on the station. */
export class RadioPeers {
  private d: RadioPeersDeps;
  private tailnet: TailnetPeer[] = [];
  private tailnetError?: string;
  private tailnetAt = -Infinity;
  private links = new Map<string, { session: Session; label?: string; lastSeen?: string }>();
  private states = new Map<string, { state: PeerState; retryInMs?: number; label?: string }>();
  private limiter: FailureLimiter;
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  /** Peers expected to restart (their update), until when. */
  private restarting = new Map<string, number>();
  /** The probe under way per peer: every caller waits for the same one (see probeOnce). */
  private probing = new Map<string, Promise<void>>();
  private now: () => number;

  constructor(d: RadioPeersDeps) {
    this.d = d;
    this.now = d.now ?? Date.now;
    this.limiter = new FailureLimiter(this.now);
  }

  /** The tailnet's error, if the CLI could not be run (shown in the panel). */
  get problem(): string | undefined {
    return this.tailnetError;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    void this.tick();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.links.clear();
    this.states.clear();
  }
  /** The station changed: every session and state is from before, so they go. */
  reset(): void {
    this.links.clear();
    this.states.clear();
    this.limiter = new FailureLimiter(this.now);
  }

  private id(address: string, port: number): string {
    return `${address}:${port}`;
  }
  /** Every known peer (the tailnet's online ones, then the manual ones), without this instance. */
  private known(): Known[] {
    const out = new Map<string, Known>();
    const port = this.d.port();
    for (const p of this.tailnet) {
      if (!p.online || p.address === this.d.self()) continue;
      out.set(this.id(p.address, port), { id: this.id(p.address, port), name: p.name, address: p.address, port, source: "tailnet" });
    }
    for (const m of this.d.manual()) {
      if ("url" in m) {
        if (m.url === this.d.selfUrl?.() || out.has(m.url)) continue;
        const u = new URL(m.url);
        const channel = /\/c\/([^/]+)\/$/.exec(u.pathname)?.[1] ?? "";
        out.set(m.url, { id: m.url, name: `${u.host} · ${channel.slice(0, 6)}`, address: u.hostname, port: Number(u.port) || (u.protocol === "https:" ? 443 : 80), url: m.url, source: "manual" });
        continue;
      }
      const mp = m.port ?? port;
      const id = this.id(m.address, mp);
      if (!out.has(id) && m.address !== this.d.self()) out.set(id, { id, name: m.address, address: m.address, port: mp, source: "manual" });
    }
    return [...out.values()];
  }

  /** The peers as the panel shows them. */
  peers(): PeerInfo[] {
    return this.known().map((p) => {
      const link = this.links.get(p.id);
      const st = this.states.get(p.id);
      const state: PeerState = link ? "live" : (st?.state ?? "offline");
      return {
        ...p,
        state,
        ...((link?.label ?? st?.label) ? { label: link?.label ?? st?.label, name: (link?.label ?? st?.label) as string } : {}),
        ...(link?.lastSeen ? { lastSeen: link.lastSeen } : {}),
        ...(state === "blocked" && st?.retryInMs ? { retryInMs: st.retryInMs } : {}),
      };
    });
  }

  /** One pass: the tailnet (every minute), then every known peer probed in parallel. */
  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!this.d.station()) return this.reset();
      if (this.now() - this.tailnetAt > TAILNET_MS) {
        this.tailnetAt = this.now();
        const r = await (this.d.tailnet ?? tailnetPeers)();
        this.tailnet = r.peers;
        this.tailnetError = r.error;
      }
      await Promise.all(this.known().map((p) => this.probeOnce(p)));
    } finally {
      this.busy = false;
    }
  }
  /**
   * One probe per peer at a time; callers that come while it runs wait for it. Without this, a burst of requests
   * with no session (a window opening a peer, or every request at once after the peer closed the channel) dialed
   * once each: the peer keeps only a few handshakes per caller, the pushed-out ones failed as "not on this
   * station", and those failures put this instance's own limiter in its wait ("refuses for now after failed
   * tries") while the peer itself had refused nothing.
   */
  private probeOnce(p: Known): Promise<void> {
    const running = this.probing.get(p.id);
    if (running) return running;
    const probe = this.probe(p).finally(() => this.probing.delete(p.id));
    this.probing.set(p.id, probe);
    return probe;
  }
  private async probe(p: Known): Promise<void> {
    const station = this.d.station();
    if (!station) return;
    const link = this.links.get(p.id);
    if (link) {
      const r = await link.session.request<{ status: number; body: { label?: unknown } }>({ op: "overview" }).catch(() => null);
      if (r?.status === 200) {
        link.lastSeen = new Date(this.now()).toISOString();
        if (typeof r.body.label === "string") link.label = r.body.label;
        return;
      }
      this.links.delete(p.id);
    }
    const wait = this.limiter.retryIn(p.id);
    if (wait > 0) {
      this.states.set(p.id, { state: "blocked", retryInMs: wait });
      return;
    }
    const r = await dial(baseOf(p), station);
    if (r.ok) {
      this.limiter.ok(p.id);
      // The peer's version first: calls only match between the same protocol versions.
      const o = await r.session.request<{ status: number; body: { label?: unknown; api?: unknown } }>({ op: "overview" }).catch(() => null);
      if (o?.status === 200 && o.body.api !== REMOTE_API_VERSION) {
        this.states.set(p.id, { state: "update-needed", label: typeof o.body.label === "string" ? o.body.label : undefined });
        return;
      }
      this.links.set(p.id, { session: r.session, lastSeen: new Date(this.now()).toISOString(), ...(typeof o?.body.label === "string" ? { label: o.body.label } : {}) });
      this.states.delete(p.id);
      if (this.d.label) await r.session.request({ op: "iam", label: this.d.label() }).catch(() => null);
      return;
    }
    if (r.reason === "blocked") {
      this.states.set(p.id, { state: "blocked", retryInMs: r.retryMs });
      return;
    }
    if (r.reason === "other-station") {
      const waitMs = this.limiter.fail(p.id);
      this.states.set(p.id, { state: "other-station", ...(waitMs ? { retryInMs: waitMs } : {}) });
      return;
    }
    this.states.set(p.id, { state: "offline" });
  }

  /** A live session with a peer (dialing now if needed), or throws why not. */
  private async connect(id: string): Promise<Session> {
    const known = this.known().find((p) => p.id === id);
    if (!known) throw new Error("That peer is not known here.");
    if (!this.links.has(id)) await this.probeOnce(known);
    const link = this.links.get(id);
    if (!link) throw new Error(this.states.get(id)?.state === "other-station" ? "That peer is not on this radio station." : "That peer does not answer.");
    return link.session;
  }

  /** Calls one IPC channel of a peer (its window's handler, run there); throws what the peer says went wrong. */
  async invoke(id: string, channel: string, args: unknown[]): Promise<unknown> {
    return unpackBytes(await this.request(id, { op: "invoke", channel, args: packBytes(args) }));
  }

  /** The peer's overview (its label, version and look), or throws why not. */
  async overview(id: string): Promise<{ look?: unknown }> {
    return (await this.request(id, { op: "overview" })) as { look?: unknown };
  }

  /** One request to a peer's own page (Offstage driving it from here): the page's answer, or throws why not. */
  async page(id: string, req: PageRequest): Promise<PageResponse> {
    try {
      return (await this.request(id, { op: "page", ...req })) as PageResponse;
    } catch (e) {
      // A peer from before Offstage could drive peers answers this.
      if ((e as Error).message === "Unknown request.") throw new Error("it runs an older Superconductor: update it to drive it from here.");
      throw e;
    }
  }

  /**
   * Follows a peer's events (long-polls, with a cursor) until stopped: `onBatch` gets each batch, and `reset`
   * when the cursor was too old (or the peer restarted): the caller then reloads what it shows. When the peer is
   * lost (no longer on this station, another version, waiting after failed tries, or unreachable for a while),
   * following ends and `onLost` says why.
   */
  follow(id: string, onBatch: (b: { events: unknown[]; reset: boolean }) => void, onLost: (why: string) => void = () => {}): () => void {
    let stopped = false;
    void (async () => {
      let since = -1; // a new follower: the peer answers with its current cursor and a reset
      let misses = 0;
      // Its name now, while it is live (once lost, only its address is left).
      const name = this.peers().find((p) => p.id === id)?.name ?? id;
      while (!stopped) {
        try {
          const r = (await this.request(id, { op: "events", since })) as { seq: number; events: unknown[]; reset?: boolean };
          if (stopped) break;
          // Back after a gap: an expected restart is over (a later outage counts as one again).
          if (misses > 0) this.restarting.delete(id);
          misses = 0;
          since = r.seq;
          if (r.reset || r.events.length) onBatch({ events: r.events, reset: Boolean(r.reset) });
        } catch {
          if (stopped) break;
          misses++;
          const why = this.lostWhy(id, name, misses);
          if (why) {
            stopped = true;
            onLost(why);
            break;
          }
          await new Promise((res) => setTimeout(res, 2000));
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }

  /**
   * The peer is about to restart (its update): while it is gone, for up to `ms`, following it keeps trying
   * instead of calling it lost.
   */
  expectRestart(id: string, ms = 20 * 60_000): void {
    this.restarting.set(id, this.now() + ms);
  }

  /** Why a followed peer counts as lost, or undefined to keep trying (a short network blip, or its restart). */
  private lostWhy(id: string, name: string, misses: number): string | undefined {
    const state = this.states.get(id)?.state;
    if (state === "other-station") return `${name} is no longer on your radio station (its name changed, or its radio is off).`;
    if (state === "update-needed") return `${name} runs another version of Superconductor: update one of them.`;
    if (state === "blocked") return `${name} refuses for now after failed tries.`;
    if ((this.restarting.get(id) ?? 0) > this.now()) return undefined;
    if (misses >= 3) return `${name} does not answer.`;
    return undefined;
  }

  /**
   * One request over the peer's session. When the peer refuses the session itself (it ended there: rotation,
   * idle, a restart), the request never ran, so it is sent once more over a new handshake. A network error is
   * not retried: the request may have run.
   */
  private async request(id: string, op: Record<string, unknown>, retried = false): Promise<unknown> {
    const session = await this.connect(id);
    let r: { status: number; body: unknown } | null;
    try {
      r = await session.request<{ status: number; body: unknown }>(op);
    } catch {
      this.links.delete(id);
      throw new Error("The peer did not answer.");
    }
    if (!r) {
      this.links.delete(id);
      if (!retried) return this.request(id, op, true);
      throw new Error("The peer did not answer.");
    }
    if (r.status !== 200) throw new Error((r.body as { error?: string })?.error ?? "The peer refused.");
    return r.body;
  }
}
