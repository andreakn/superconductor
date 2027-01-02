// The pager: what this instance is waiting for you on (questions and permission requests), sent to an address of
// your choosing (Configure → System → Radio station → Pager address), so a phone can say so. Off unless an address
// is set and the radio is on. What is sent: this instance's label, its remote page's address, and per waiting chat
// its feature, title and question. The station name is never sent; a token derived from it is, so whoever runs the
// address can tell instances on one station apart from strangers (it keeps only the token's sha256). See
// docs/DECISIONS.md 252.
import { randomUUID, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeStation } from "../../shared/radio.ts";

export const PAGER_SALT = "superconductor pager v1";
/** At most this many waiting chats in one report, each string cut to this length. */
export const PAGER_MAX_ITEMS = 50;
export const PAGER_MAX_TEXT = 500;
/** A report goes at most this soon after a change (questions often come with a burst of events). */
export const PAGER_DEBOUNCE_MS = 2000;
/** And at least this often, so the receiver knows the instance is still there. */
export const PAGER_HEARTBEAT_MS = 10 * 60_000;
/** While reports are held (quiet hours, the desktop in use), how often the hold is looked at again. */
export const PAGER_HOLD_RECHECK_MS = 60_000;
const waitKey = (w: PagerWaiting) => `${w.chat}\n${w.ask}`;

let tokenMemo: { name: string; token: string } | undefined;
/** The pager token of a station: base64url(scrypt(normalized name, PAGER_SALT, N=2^15, r=8, p=1, 32 bytes)). */
export function pagerToken(station: string): string {
  const name = normalizeStation(station);
  if (tokenMemo?.name === name) return tokenMemo.token;
  const token = scryptSync(name, PAGER_SALT, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("base64url");
  tokenMemo = { name, token };
  return token;
}

/** A pager address: https, or http to this machine (for trying a receiver locally). Null when it is not one. */
export function parsePagerUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    if (u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export type PagerWaiting = { chat: string; feature: string; title: string; ask: string };
export type PagerReport = {
  v: 1;
  token: string;
  instance: { id: string; label: string; url: string | null };
  waiting: PagerWaiting[];
};

const cut = (s: string) => (s.length > PAGER_MAX_TEXT ? `${s.slice(0, PAGER_MAX_TEXT - 1)}…` : s);

export function pagerReport(token: string, instance: PagerReport["instance"], waiting: PagerWaiting[]): PagerReport {
  return {
    v: 1,
    token,
    instance,
    waiting: waiting.slice(0, PAGER_MAX_ITEMS).map((w) => ({ chat: w.chat, feature: cut(w.feature), title: cut(w.title), ask: cut(w.ask) })),
  };
}

/** This install's id for the receiver (random, kept in the data folder), so two instances on one host stay apart. */
export function pagerInstanceId(dataDir: string): string {
  const file = join(dataDir, "pager-instance.json");
  try {
    if (existsSync(file)) {
      const id = (JSON.parse(readFileSync(file, "utf8")) as { id?: unknown }).id;
      if (typeof id === "string" && id) return id;
    }
  } catch {
    // Unreadable: a new id (the receiver sees a new instance; the old one ages out).
  }
  const id = randomUUID();
  writeFileSync(file, JSON.stringify({ id }));
  return id;
}

export type PagerDeps = {
  /** The pager address, or undefined: off. */
  url(): string | undefined;
  /** The normalized station, or undefined: radio off (the pager is off too). */
  station(): string | undefined;
  instance(): PagerReport["instance"];
  waiting(): PagerWaiting[];
  /**
   * Whether to hold what is new (quiet hours, the desktop in use): while true a report carries only what the last
   * one did, less what no longer waits, so the phone hears of nothing new; it is looked at again every minute.
   */
  hold?(): boolean;
  post?(url: string, body: PagerReport): Promise<{ status: number; text: string }>;
};
export type PagerStatus = { lastAt?: string; error?: string };

const postJson = async (url: string, body: PagerReport) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  return { status: r.status, text: await r.text().catch(() => "") };
};

export class Pager {
  private d: PagerDeps;
  private timer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  /** What was last sent successfully (to that address and token): an unchanged list is not sent again before the heartbeat. */
  private sent?: string;
  private sending = false;
  private again = false;
  /** What the last report that went said was waiting (held reports carry no more than this). */
  private sentWaiting: PagerWaiting[] = [];
  private recheck?: ReturnType<typeof setTimeout>;
  status: PagerStatus = {};

  constructor(d: PagerDeps) {
    this.d = d;
  }

  start(): void {
    this.heartbeat ??= setInterval(() => void this.send(true), PAGER_HEARTBEAT_MS);
    this.changed();
  }

  stop(): void {
    clearInterval(this.heartbeat);
    clearTimeout(this.timer);
    clearTimeout(this.recheck);
    this.heartbeat = this.timer = this.recheck = undefined;
  }

  /** Something may have changed (a chat's state, the config): a report goes soon if what it says changed. */
  changed(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.send(false);
    }, PAGER_DEBOUNCE_MS);
    this.timer.unref?.();
  }

  /** The address or station changed: the next report goes whatever it says. */
  reset(): void {
    this.sent = undefined;
    this.status = {};
    this.changed();
  }

  /** Sends the report now (force: even if unchanged). Resolves when done; failures are kept in status. */
  async send(force: boolean): Promise<void> {
    const url = this.d.url();
    const station = this.d.station();
    if (!url || !station) return;
    if (this.sending) {
      this.again = true;
      return;
    }
    this.sending = true;
    try {
      let waiting = this.d.waiting();
      if (this.d.hold?.()) {
        const had = new Set(this.sentWaiting.map(waitKey));
        const held = waiting.length;
        waiting = waiting.filter((w) => had.has(waitKey(w)));
        // Looked at again in a minute: what was held goes once the hold ends.
        if (held > waiting.length && !this.recheck) {
          this.recheck = setTimeout(() => {
            this.recheck = undefined;
            this.changed();
          }, PAGER_HOLD_RECHECK_MS);
          this.recheck.unref?.();
        }
      }
      const report = pagerReport(pagerToken(station), this.d.instance(), waiting);
      const key = `${url}\n${JSON.stringify(report)}`;
      if (!force && key === this.sent) return;
      try {
        const r = await (this.d.post ?? postJson)(url, report);
        if (r.status >= 200 && r.status < 300) {
          this.sent = key;
          this.sentWaiting = waiting;
          this.status = { lastAt: new Date().toISOString() };
        } else {
          this.status = { ...this.status, error: r.status === 401 ? "The pager address does not know this station (register it there first)." : `The pager address answered ${r.status}${r.text ? `: ${r.text.slice(0, 200)}` : ""}` };
        }
      } catch (e) {
        this.status = { ...this.status, error: `The pager address cannot be reached: ${(e as Error).message}` };
      }
    } finally {
      this.sending = false;
      if (this.again) {
        this.again = false;
        this.changed();
      }
    }
  }
}
