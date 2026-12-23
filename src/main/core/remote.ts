// Remote access: the running Superconductor on a phone or another computer. It serves the window's own built UI
// (out/renderer) twice, phone/ (Offstage's phone layout, renderer/src/phone/) and desk/ (its desktop layout, for a
// tablet), the API both use, and at its root only the pairing page (remote-pair.ts). Off unless turned on (Configure → System). Whoever gets in can drive the agents,
// which run commands on this machine, so:
// - only paired devices get in: a one-time code shown here (6 digits, 5 minutes, 5 tries) gives a
//   device a long random token; only its sha256 is kept (in the data folder, never the config), and a
//   device can be revoked;
// - the token travels as an HttpOnly, SameSite=Strict cookie (or a Bearer header), and every change
//   needs a custom header, so another site cannot make the browser act;
// - it listens on one address: the Tailscale one (encrypted between your devices) by default, else the
//   local network (plain HTTP: the page says so), or (ether) 127.0.0.1 only, reached through a relay by this
//   instance's own outbound connection (core/ether.ts): then only requests carrying that client's per-process
//   secret get in, and the caller is the IP the relay saw (so per-caller limits stay per caller).
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { CLIENT_HEADER, EtherClient, type EtherIdentity, type EtherStatus, SECRET_HEADER } from "./ether.ts";
import { extname, join, relative, resolve, sep } from "node:path";
import type { AttentionState } from "../../shared/attention.ts";
import { type ChatShow, type ChatView, EFFORTS, visibleItems } from "../../shared/chat.ts";
import { COLOR_SCHEMES, type ColorScheme, type Feature, type FeatureSize, FEATURE_SIZES, type FeatureStatus, isChat, type Result, type Sidebar, type State, type Theme, type AuditionsOverview, type UpdateInfo, type UpdateRun, type Wish, WISH_AGENT_ROLES, type WishAgents, type WishCarrier } from "../../shared/types.ts";
import { cleanName, type InstanceIdentity } from "../../shared/claims.ts";
import type { BlessItem } from "../../shared/github.ts";
import { type AuditionDraft, auditionCount, type AuditionRun, type AuditionVerdict, type PostedAudition } from "../../shared/auditions.ts";
import { type Pane, paneOf } from "../../shared/panes.ts";
import { updateBlocked, updateCount } from "../../shared/update.ts";
import { addNode, findNode, localDay, removeNode, renameNode, toggleDone, type TodoList, visibleTodos } from "../../shared/todolist.ts";

/** An update under way, for the page: its state and its last lines (not the whole log). */
const brief = (run: UpdateRun | null | undefined) => (run ? { state: run.state, startedAt: run.startedAt, log: run.log.slice(-12), ...(run.error ? { error: run.error } : {}) } : null);
/** What the page's "New version" button reads: the count, the commits and the run; the same for this instance and a peer. */
const updateReport = (info: UpdateInfo, run: ReturnType<typeof brief>) => {
  const blocked = updateBlocked(info);
  return {
    count: updateCount(info),
    branch: info.branch,
    commits: [...info.newer, ...(info.dirty || info.ahead > 0 ? [] : info.commits)].slice(0, 15),
    ...(blocked ? { blocked } : {}),
    ...(info.note ? { note: info.note } : {}),
    run,
  };
};
import { pairPage } from "./remote-pair.ts";
import { noteFile } from "./linernotes.ts";
import { type Channel, FailureLimiter, packBytes, RadioGate, unpackBytes } from "./radio.ts";
import { PAGE_REQUEST_HEADERS, PAGE_RESPONSE_HEADERS, type PageRequest, type PageResponse, pickHeaders, REMOTE_API_VERSION } from "../../shared/remote-api.ts";
import { checkChannel } from "./remote-guard.ts";
import { Readable } from "node:stream";

/** Events kept for peers that follow with a cursor (the newest ones; an older cursor reloads). */
const EVENTS_MAX = 500;
/** A radio call's body at most (an open session only): attachments travel in calls, base64 inside JSON. */
const RADIO_CALL_MAX = 64 * 1024 * 1024;

export type RemoteBind = "tailscale" | "lan" | "ether";
/** What the ether medium needs: the relay's address and this instance's key (core/ether.ts). */
export type EtherOptions = { relay: string; identity: EtherIdentity; WebSocket?: typeof WebSocket; onState?(s: EtherStatus): void };
export type RemoteDevice = { id: string; name: string; hash: string; createdAt: string; lastSeen?: string };
/** What the page lists: live features and their chats, with what each chat is doing. */
export type RemoteOverview = {
  /**
   * `kind` and `wish` are the feature's own; `pane` is the left pane's tab it is listed in (shared/panes.ts
   * `paneOf`, decided here so the page does not repeat the rule).
   */
  features: { id: string; name: string; title?: string; task?: string; autopilot?: boolean; /** Muted in Offstage (Feature.offstageMuted): only its Muted section lists it. */ muted?: boolean; /** Comments of others autopilot waits for the user to bless (the feature wants you). */ blessing?: number; /** What its chats used so far (Claude's cost, else tokens). */ cost?: string; kind?: "chat"; wish?: boolean; pane: Pane;
    /** Its status, as the sidebar sorts it (shared/sidebar.ts `statusOf`). */
    status?: FeatureStatus;
    /** Its PRs as its last overview saw them (no GitHub look-up for this): absent until one was made. */
    prs?: RemotePrSummary[];
    /** Its state (shared/attention.ts) and what it waits for, as the window shows them. */
    attention?: AttentionState;
    waitingFor?: string }[];
  /** The desktop sidebar's folders and order (fitted to the live features): the page groups by it. */
  tree: Sidebar;
  chats: { id: string; featureId: string; title: string; repo?: string; agent: string; running: boolean; waiting: boolean; /** What it waits for: the question it asks (shared/attention.ts). */ waitingFor?: string; lastAt?: string }[];
  /** The Wishes tab is shown: some orchestra works its wishlist unsupervised (shared/panes.ts `anyAutoHandled`). */
  wishesTab: boolean;
  /** Wishes worked unsupervised that wait for the user: the questions triage asked, or what else it needs. */
  wishes?: RemoteWaitingWish[];
  /** Every concert hall (the page picks one to follow, on its own: the desktop's shown hall stays), and the one this is. */
  halls?: { id: string; name: string }[];
  hall?: string;
};
/**
 * Features muted in Offstage (marked `muted`) stay in `features`, for the page's Muted section and their own page,
 * but leave the tree, and their chats and waiting wishes leave the overview: no list, count or badge shows them.
 */
export function withoutMuted(o: RemoteOverview): RemoteOverview {
  const muted = new Set(o.features.filter((f) => f.muted).map((f) => f.id));
  if (!muted.size) return o;
  const children = Object.fromEntries(Object.entries(o.tree.children).map(([k, v]) => [k, v.filter((x) => !(x.startsWith("f:") && muted.has(x.slice(2))))]));
  return {
    ...o,
    tree: { ...o.tree, children },
    chats: o.chats.filter((c) => !muted.has(c.featureId)),
    ...(o.wishes ? { wishes: o.wishes.filter((w) => !(w.featureId && muted.has(w.featureId))) } : {}),
  };
}
/** The kind, wish flag and tab the phone's overview carries for a feature: the tab is the window's rule (`paneOf`). */
export function remotePane(f: Pick<Feature, "kind" | "wish">, wishesTab: boolean): Pick<RemoteOverview["features"][number], "kind" | "wish" | "pane"> {
  return { ...(isChat(f) ? { kind: "chat" as const } : {}), ...(f.wish ? { wish: true } : {}), pane: paneOf(f, wishesTab) };
}
/** One repo's PR in a line: its state and CI, as a feature's last overview saw them. */
export type RemotePrSummary = { repo: string; state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED"; checks: "none" | "passing" | "pending" | "failing" };
export type RemoteWaitingWish = { key: string; repo: string; number: number; title: string; url: string; featureId?: string; note?: string; questions?: string[]; /** Waits for you to merge its PR: why (the verifier's risk is above what this orchestra merges by itself). */ holds?: string; /** The verifier's risk and rubric in one line, and what its chats used. */ risk?: string; /** Why the verifier gave that risk. */ riskReason?: string; /** The hold is for 🟠 Medium risk and the user may mark it OK (acceptWish). */ canAcceptRisk?: boolean; cost?: string };
/** A feature's PRs and what its header offers now, decided as on the desktop (shared/github.ts). */
export type RemoteFeature = {
  id: string;
  autopilot?: { since: string; waitingFor?: string };
  /** ✈ Autopilot may be turned on: every repo in it allows it. */
  canAutopilot: boolean;
  /** `copilot`: "wanted", Ask Copilot to review is offered (as the desktop's 🤖↻); "pending", it is reviewing. */
  prs: {
    repo: string;
    number: number;
    state: string;
    url: string;
    checks: string;
    copilot?: "wanted" | "pending";
    /** An open PR's failing checks and open review threads, each with Fix this (a thread only when `sendable`: Copilot's, the user's own or blessed). */
    failed?: { name: string }[];
    threads?: { url: string; path: string; line?: number; author: string; sendable: boolean }[];
  }[];
  /** 🥊 Fight is offered (as on the desktop: an open PR with Copilot's comments unanswered or its verdict not an approval). */
  fight?: boolean;
  /** The repos Create PRs (and ✈ Autopilot) covers, or null when it is not offered. */
  create: string[] | null;
  /** Without PRs to create: where ✈ Autopilot would take it on from (shared/autopilot.ts autopilotStage), or null. */
  takeOff: "prs" | "work" | null;
  /** The PRs Merge PRs merges, each with its method, or null when not every PR still to merge is cleared. */
  merge: { repo: string; pr: number; method: string }[] | null;
  /** Every repo's PR is merged: time to archive it. */
  merged: boolean;
  /** Comments of others on its PRs waiting for the user to bless or dismiss them (shared/github.ts awaitingBless). */
  bless: (BlessItem & { repo: string; pr: number })[];
};
/** What archiving or deleting a feature does: the open PRs it closes and the work it loses. */
export type RemoteRetirePlan = { archiveTo: string; closing: { repo: string; pr: number }[]; losing: { repo: string; uncommitted: number; unpushed: number }[] };
/** The feature header's actions, as the desktop's: autopilot, Create PRs, Merge PRs, Archive or delete. */
export type RemoteFeatureActions = {
  state(id: string): Promise<RemoteFeature | undefined>;
  autopilot(id: string, on: boolean): Promise<Result<void>>;
  createPrs(id: string, draft: boolean): Promise<Result<void>>;
  /** Merges every cleared PR (looked at afresh first): what was merged. */
  merge(id: string): Promise<Result<string>>;
  /** Blesses or dismisses a comment of someone else's as the page showed it (its hash). */
  bless(id: string, url: string, hash: string, decision: "bless" | "dismiss"): Promise<Result<void>>;
  retirePlan(id: string): Promise<Result<RemoteRetirePlan>>;
  /** Archives or deletes it: what was done. */
  retire(id: string, mode: "archive" | "delete"): Promise<Result<string>>;
  /** 🥊 Fight: the PRs to the agent until a human can review them (never merged), as the desktop's. */
  fight(id: string): Promise<Result<void>>;
  /** Asks Copilot to review a repo's open PR, as the desktop's Copilot icon does: what was done. */
  copilot(id: string, repo: string): Promise<Result<string>>;
  /** Fix this beside a failing check: the check and the end of its failed log to the repo's chat (else the feature's): what was done. */
  fixCheck(id: string, repo: string, name: string): Promise<Result<string>>;
  /** Fix this beside a review thread: that one thread to the repo's chat (else the feature's), if it may be sent. */
  fixThread(id: string, repo: string, url: string): Promise<Result<string>>;
  /** Mutes it in Offstage, or unmutes it (Feature.offstageMuted): saved with the feature, so every paired device sees it. */
  mute(id: string, on: boolean): Promise<Result<void>>;
};
/** The desktop's look (Settings → Look): Offstage wears its colour scheme and its Light / Dark choice. */
export type RemoteLook = { scheme: ColorScheme; theme: Theme };

/** Only known ids pass (anything else: ember, system), so nothing else can reach the page's markup. */
export function cleanLook(scheme: unknown, theme: unknown): RemoteLook {
  return {
    scheme: COLOR_SCHEMES.find((s) => s.id === scheme)?.id ?? "ember",
    theme: theme === "light" || theme === "dark" ? theme : "system",
  };
}

/** The <html> attributes for a look: ember and system add none (the page's own defaults). */
export function lookAttrs(look: RemoteLook): string {
  return (look.scheme === "ember" ? "" : ` data-scheme="${look.scheme}"`) + (look.theme === "system" ? "" : ` data-theme="${look.theme}"`);
}

/** The page's <meta name="color-scheme">: Windows 3.11 is light only, a forced theme is that one, system both. */
export function lookColorScheme(look: RemoteLook): string {
  return look.scheme === "win311" ? "light" : look.theme === "system" ? "light dark" : look.theme;
}

/** Offstage's two layouts: the same built renderer under two addresses (renderer/src/webapi.ts reads which from the path). */
export type RemoteLayout = "phone" | "desk";
/** One hall, whole, for the phone layout (GET api/state): the window's State, and what its chats are doing now. */
export type RemoteHallState = {
  hall: string;
  halls: { id: string; name: string }[];
  state: State;
  /** Its chats that work or wait for an answer; `waiting`: the open questions' and permissions' ids. */
  activity: { chatId: string; running: boolean; waiting: string[] }[];
};

/** Where the desktop layout may play song previews from (as the window's own CSP). */
const DESK_MEDIA = "https://*.itunes.apple.com https://*.mzstatic.com https://*.dzcdn.net";
const DESK_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};
/** A file of the built renderer under its root, or null: no "..", absolute or encoded escapes, known types only. */
export function deskFile(root: string, urlPath: string): { file: string; type: string } | null {
  let p: string;
  try {
    p = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (p.includes("\0") || p.includes("\\") || /(^|\/)\.\.(\/|$)/.test(p) || /^[a-z]:/i.test(p.replace(/^\/+/, ""))) return null;
  p = p.replace(/^\/+/, "");
  if (!p || p.endsWith("/")) p += "index.html";
  const base = resolve(root);
  const file = resolve(base, ...p.split("/"));
  if (!file.startsWith(base + sep) || relative(base, file).startsWith("..")) return null;
  const type = DESK_TYPES[extname(file).toLowerCase()];
  if (!type) return null;
  try {
    if (!statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return { file, type };
}
/**
 * The renderer's index.html for a browser: its own CSP meta goes (the server's header rules; the window's allows
 * linernotes: frames, which a browser has not), a viewport for the layout, its name on the home screen, and the
 * desktop's look for the page to start in (renderer/src/webapi.ts). Only known ids (cleanLook).
 * After the charset, which stays first. The phone's viewport has maximum-scale=1: iOS never zooms in on a focused
 * field, and pinching still works there (it ignores the cap for that).
 */
export function deskIndex(html: string, look: RemoteLook, layout: RemoteLayout = "desk"): string {
  const head = [
    `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover${layout === "phone" ? ", maximum-scale=1" : ""}">`,
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Offstage">',
    `<meta name="superconductor-look" content="${look.scheme} ${look.theme}">`,
  ].join("\n    ");
  const out = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/i, "").replace(/<title>[^<]*<\/title>/i, "<title>Offstage</title>");
  const at = /<meta charset="[^"]*"\s*\/?>/i.test(out) ? /<meta charset="[^"]*"\s*\/?>/i : /<head>/i;
  return out.replace(at, (m) => `${m}\n    ${head}`);
}

export type RemoteDeps = {
  dataDir: string;
  /** The desktop's colour scheme and Light / Dark choice (absent: ember, system). */
  look?(): RemoteLook;
  /** Offstage changes the desktop's look (POST api/look): the window's and every open page's. Ids already checked. */
  setLook?(look: RemoteLook): void;
  /** The liner notes' root (core/linernotes.ts), served under /notes/ to paired devices. */
  notesRoot?(): string;
  /**
   * The window's own UI (the built renderer, out/renderer), served under /phone/ and /desk/ to paired devices:
   * Offstage's two layouts. Their calls come back as /api/invoke (as a radio peer's), their events as /api/events.
   */
  deskRoot?(): string | undefined;
  /** This instance's name ("Superconductor on <host>"): the radio's and the pager's. The page calls itself Offstage, with the host under it. */
  label: string;
  /** The overview of one hall (unknown or none: the hall the desktop shows). */
  overview(hallId?: string): RemoteOverview;
  /** One hall's state for the phone layout, which follows a hall of its own (unknown or none: the hall the desktop shows). */
  state?(hallId?: string): RemoteHallState;
  view(chatId: string): ChatView | null;
  send(chatId: string, text: string): Result<void>;
  answerPermission(chatId: string, id: string, answer: "allow" | "always" | "deny"): void;
  answerQuestion(chatId: string, id: string, answers: Record<string, string> | null): void;
  interrupt(chatId: string): Promise<void>;
  /** The repos a wish can be added to (on GitHub, wishes not turned off). */
  wishRepos(): Promise<string[]>;
  /** The radio station this instance answers to (normalized), or undefined when radio is off. */
  station?(): string | undefined;
  /** A peer's call of one IPC channel (the window's own handler, run here): its result, or it throws. */
  invoke?(channel: string, args: unknown[]): Promise<unknown>;
  /** The agents a wish can name for its triage and verification, each with its models. */
  wishAgents(): Promise<{ agents: RemoteAgentChoice[] }>;
  /** A new wish: an issue with the repo's wish label, as the Wishlist makes it (with the agents it names, if any). */
  addWish(repo: string, title: string, body: string, agents?: WishAgents, needs?: string[]): Promise<Result<{ number: number; url: string }>>;
  /**
   * Several instances on one wishlist (shared/claims.ts): this instance as the others see it (its name and tags,
   * and the tags each repo's wishes need), the open wishes with who holds each, and taking one over or letting
   * one go, as the Wishlist does.
   */
  /** A new standalone chat (as the window's New chat makes it): the id of its chat, to open it. */
  newChat?(hall?: string): Result<{ chatId: string }>;
  /** The repos (orchestras' repos) a new feature can start with: the settings' own, each with its orchestra. */
  featureRepos?(): { name: string; label?: string; line?: string }[];
  /** A new feature, as the window's New feature makes it: the repos get their worktrees right away; with a description, the conductor starts on it. */
  newFeature?(input: { repos: string[]; text?: string; size?: FeatureSize; hall?: string }): Promise<Result<{ featureId: string }>>;
  wishMe?(): InstanceIdentity & { repoNeeds: Record<string, string[]> };
  wishList?(): Promise<{ wishes: Wish[]; errors: { repo: string; error: string }[] }>;
  /** `carrier`: where the wish lives (a Commission is "slack"; none: a GitHub issue). */
  takeOverWish?(repo: string, number: number, carrier?: WishCarrier): Promise<Result<string>>;
  releaseWish?(key: string): Promise<Result<void>>;
  /** A wish waiting for the user ("<repo>#<number>"), with the answers given on its issue since it asked; undefined when it does not wait. */
  waitingWish?(key: string): Promise<{ wish: RemoteWaitingWish; answers: { author: string; body: string; at?: string }[] } | undefined>;
  /** The user's answers to a waiting wish (one per question); fully answered: sc:needs-human removed, so it carries on. */
  answerWish?(key: string, answers: string[], fullyAnswered: boolean): Promise<Result<string>>;
  /** Marks a wish held for 🟠 Medium merge risk OK at that risk ("<repo>#<n>"): it merges, and carries on in later rounds unless one is 🔴 High. */
  acceptWishRisk?(key: string): Promise<Result<string>>;
  /**
   * The app's own update, for the page: its version against its checkout (and, fetch, GitHub), starting an update
   * (or joining the one under way; it restarts the app when done), and the update under way, if any.
   */
  update?: { info(fetch: boolean): Promise<UpdateInfo>; start(): UpdateRun | undefined; status(): UpdateRun | null };
  /** A live feature's PR buttons and autopilot, as its header on the desktop has them. */
  features?: RemoteFeatureActions;
  /**
   * The Auditions view (core/auditions.ts), as the desktop's: its overview (force: read GitHub now), and its
   * actions, each the desktop's own function (they throw with what went wrong). `chat`: whether a chat is a live
   * audition's (hidden from the overview, opened from its run).
   */
  auditions?: RemoteAuditions;
  /** The personal Todo list (core/todolist.ts): read, and changed (saved, and the window told). */
  todos?: { get(): TodoList; update(fn: (l: TodoList) => TodoList): TodoList };
  /**
   * The other instances on this radio station, for Offstage to drive: under peer/<slug>/ a paired device gets a
   * peer's own page (phone and desktop layouts), each request forwarded over the radio session (`page`), and its
   * page events followed (`follow`, the radio's feed). The peer trusts the session (the station), as it trusts a
   * peer's window: what a paired device may do there is what a peer may already do.
   */
  peers?: RemotePeers;
};
export type RemotePeers = {
  /** Known peers: the radio's id, its name, and whether it is on the station now ("live"). Empty with radio off. */
  list(): { id: string; label: string; state: string }[];
  page(id: string, req: PageRequest): Promise<PageResponse>;
  /** A window channel on the peer (the radio's invoke): how this instance updates it for a paired device. */
  invoke(id: string, channel: string, args: unknown[]): Promise<unknown>;
  follow(id: string, onBatch: (b: { events: unknown[]; reset: boolean }) => void, onLost: (why: string) => void): () => void;
};
/** A peer in Offstage's addresses (peer/<slug>/): a short hash of its radio id (an address, or an ether URL). */
export const peerSlug = (id: string): string => createHash("sha256").update(`offstage peer\0${id}`).digest("hex").slice(0, 12);
/** What Offstage's instance picker shows: this instance, the peers, the one shown, and the way back to the root. */
export type RemotePeerList = { base: string; current: string | null; label: string; host: string; /** The radio is on (a station set). */ radio: boolean; peers: { id: string; label: string; host: string; state: string }[] };

/** A response collected in memory: a page request from a peer on the radio, answered as the page would be. */
class PageCollector {
  status = 200;
  headers: Record<string, string> = {};
  private chunks: Buffer[] = [];
  ended = false;
  setHeader(k: string, v: unknown): this {
    this.headers[k.toLowerCase()] = String(v);
    return this;
  }
  writeHead(status: number, h: Record<string, unknown> = {}): this {
    this.status = status;
    for (const [k, v] of Object.entries(h)) this.setHeader(k, v);
    return this;
  }
  write(c: string | Uint8Array): boolean {
    this.chunks.push(typeof c === "string" ? Buffer.from(c) : Buffer.from(c));
    return true;
  }
  end(c?: string | Uint8Array): this {
    if (c !== undefined) this.write(c);
    this.ended = true;
    return this;
  }
  get body(): Buffer {
    return Buffer.concat(this.chunks);
  }
}
export type RemoteAuditions = {
  overview(force: boolean): Promise<AuditionsOverview>;
  start(repo: string, number: number): Promise<AuditionRun>;
  edit(id: string, patch: { verdict?: AuditionVerdict; body?: string; drop?: string[] }): AuditionDraft | Promise<AuditionDraft>;
  post(id: string): Promise<PostedAudition>;
  discard(id: string): Promise<void>;
  postpone(slug: string, number: number, days: number | null | "off"): void | Promise<void>;
  chat(chatId: string): boolean;
};
export type RemoteAgentChoice = { value: string; label: string; models: { value: string; label: string }[] };

/** The tags a wish needs as posted by the page: at most 10 strings, cleaned as labels carry them. */
export function wishNeedsFrom(v: unknown): Result<string[] | undefined> {
  if (v === undefined || v === null) return { ok: true, value: undefined };
  if (!Array.isArray(v) || v.length > 10 || v.some((t) => typeof t !== "string" || t.length > 40)) return { ok: false, error: "Needs is a list of at most 10 short tags." };
  const tags = [...new Set(v.map((t) => cleanName(t as string)).filter(Boolean))];
  return { ok: true, value: tags.length ? tags : undefined };
}

/** A wish's agents as posted by the page: only the known roles, agents from the choices, a string model and a known effort. */
export function wishAgentsFrom(v: unknown, choices: RemoteAgentChoice[]): Result<WishAgents | undefined> {
  if (v === undefined || v === null) return { ok: true, value: undefined };
  if (typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "agents must be an object." };
  const out: WishAgents = {};
  for (const [role, pick] of Object.entries(v as Record<string, unknown>)) {
    if (!(WISH_AGENT_ROLES as readonly string[]).includes(role)) return { ok: false, error: `Unknown role "${role}".` };
    if (pick === undefined || pick === null) continue;
    const p = pick as Record<string, unknown>;
    if (typeof p !== "object" || typeof p.agent !== "string" || !choices.some((c) => c.value === p.agent)) return { ok: false, error: `Unknown agent for ${role}.` };
    if (p.model !== undefined && typeof p.model !== "string") return { ok: false, error: `The ${role} model must be a string.` };
    if (p.effort !== undefined && !(EFFORTS as unknown[]).includes(p.effort)) return { ok: false, error: `The ${role} effort must be one of ${EFFORTS.join(", ")}.` };
    out[role as keyof WishAgents] = { agent: p.agent as never, ...(p.model ? { model: p.model } : {}), ...(p.effort ? { effort: p.effort as never } : {}) };
  }
  return { ok: true, value: Object.keys(out).length ? out : undefined };
}

export const WISH_TITLE_MAX = 256;
/** A new feature's description from the page, and how many repos it may start with. */
export const FEATURE_TEXT_MAX = 20_000;
export const FEATURE_REPOS_MAX = 50;
/** A Todo item's title from the page, at most this long. */
export const TODO_TITLE_MAX = 500;
/** What the page calls itself (the desktop app and the radio keep theirs). */
export const PAGE_NAME = "Offstage";
/** The host in "Superconductor on <host>": the page's subtitle. */
export const hostOf = (label: string): string => label.replace(/^Superconductor on\s+/, "");
export const WISH_BODY_MAX = 20_000;
/** An audition's general comment from the page, at most this long (GitHub's own cap on a review's body). */
export const AUDITION_BODY_MAX = 65_536;
/** At most this many line comments dropped at once. */
const AUDITION_DROP_MAX = 200;
/** At most this many answers to a waiting wish, each at most WISH_BODY_MAX characters. */
export const WISH_ANSWERS_MAX = 50;
/** The chat view's `open` parameter: the turns the phone has opened, comma-separated (capped in total and per key). */
const OPEN_TURNS_MAX = 4000;
const TURN_KEY_MAX = 200;

const PAIR_MS = 5 * 60_000;
const COOKIE = "sc_remote";
const sha = (s: string) => createHash("sha256").update(s).digest();

/** This machine's addresses: its Tailscale one (100.64.0.0/10) and its local-network one. */
export function addresses(): { tailscale?: string; lan?: string } {
  const out: { tailscale?: string; lan?: string } = {};
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      const [x, y] = a.address.split(".").map(Number);
      if (x === 100 && y >= 64 && y <= 127) out.tailscale ??= a.address;
      else if (x === 10 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31)) out.lan ??= a.address;
    }
  }
  return out;
}

export class RemoteServer {
  private d: RemoteDeps;
  private server?: Server;
  private streams = new Set<ServerResponse>();
  /** Offstage's streams of a peer's page events (peer/<slug>/api/stream): not this instance's own notices. */
  private peerStreams = new Set<ServerResponse>();
  /** Page requests that came over the radio (a peer's Offstage driving this instance): the session they came on. */
  private radioCallers = new WeakMap<IncomingMessage, Channel>();
  private pairing?: { code: string; expires: number; tries: number };
  private devicesFile: string;
  /** The radio station's handshakes and channels (core/radio.ts): the proof of a station is the handshake itself. */
  readonly radio: RadioGate;
  private events: { seq: number; ev: unknown }[] = [];
  private seq = 0;
  private eventWaiters = new Set<() => void>();
  /** Wrong pairing codes per caller: a few free, then a growing wait (the code itself still allows 5 tries in all). */
  private pairLimiter = new FailureLimiter();
  /** On ether: the relay client, the secret only it sends, and the path the page lives under. */
  private ether?: { client: EtherClient; secret: string; path: string };
  url?: string;

  constructor(d: RemoteDeps) {
    this.d = d;
    this.devicesFile = join(d.dataDir, "remote-devices.json");
    this.radio = new RadioGate(() => this.d.station?.());
  }

  devices(): RemoteDevice[] {
    try {
      return existsSync(this.devicesFile) ? (JSON.parse(readFileSync(this.devicesFile, "utf8")) as RemoteDevice[]) : [];
    } catch {
      return [];
    }
  }
  private saveDevices(list: RemoteDevice[]): void {
    writeFileSync(this.devicesFile, `${JSON.stringify(list, null, 2)}\n`, { mode: 0o600 });
  }
  /** How many pages are open now (paired devices following along). */
  get open(): number {
    return this.streams.size;
  }

  revoke(id: string): void {
    this.saveDevices(this.devices().filter((d) => d.id !== id));
  }

  /** A new one-time pairing code, valid 5 minutes (any earlier one stops working). */
  newPairingCode(): { code: string; expiresAt: string } {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    this.pairing = { code, expires: Date.now() + PAIR_MS, tries: 0 };
    return { code, expiresAt: new Date(this.pairing.expires).toISOString() };
  }

  /** Pairs a device with the code shown here: its token (shown once), or null. */
  pair(code: string, name: string): string | null {
    const p = this.pairing;
    if (!p || Date.now() > p.expires) return null;
    p.tries++;
    if (p.tries > 5) {
      this.pairing = undefined;
      return null;
    }
    if (!timingSafeEqual(sha(code.trim()), sha(p.code))) return null;
    this.pairing = undefined;
    const token = randomBytes(32).toString("base64url");
    this.saveDevices([...this.devices(), { id: randomUUID(), name: name.trim().slice(0, 60) || "a device", hash: sha(token).toString("hex"), createdAt: new Date().toISOString() }]);
    return token;
  }

  /** The device a token belongs to (and notes that it was seen), or null. */
  device(token: string | undefined): RemoteDevice | null {
    if (!token) return null;
    const h = sha(token);
    const list = this.devices();
    const d = list.find((x) => timingSafeEqual(Buffer.from(x.hash, "hex"), h));
    if (!d) return null;
    const now = new Date().toISOString();
    if (!d.lastSeen || Date.parse(now) - Date.parse(d.lastSeen) > 60_000) this.saveDevices(list.map((x) => (x.id === d.id ? { ...x, lastSeen: now } : x)));
    return d;
  }

  /** The desktop's look, checked again here (whatever deps pass). */
  private look(): RemoteLook {
    const l = this.d.look?.();
    return cleanLook(l?.scheme, l?.theme);
  }

  /** The desktop's look changed: open pages wear the new one at once. */
  lookChanged(): void {
    this.notify({ look: this.look() });
  }

  /** Something changed (a chat event, the state): open pages fetch again. */
  notify(what: { chatId?: string; auditions?: true; look?: RemoteLook }): void {
    const line = `data: ${JSON.stringify(what)}\n\n`;
    for (const s of this.streams) s.write(line);
    // A peer's Offstage showing this instance follows the radio's feed: it hears the same notices.
    this.publish({ kind: "page", what });
  }

  /**
   * `host`: tests only (an address of this machine to listen on, instead of Tailscale's or the LAN's). On ether
   * it listens on 127.0.0.1 (any free port: only the relay client calls it) and the address is the relay's.
   */
  async start(bind: RemoteBind, port: number, hostOverride?: string, ether?: EtherOptions): Promise<string> {
    await this.stop();
    if (bind === "ether") {
      if (!ether) throw new Error("Ether needs a relay address.");
      return this.startEther(ether);
    }
    const a = addresses();
    const host = hostOverride ?? (bind === "tailscale" ? a.tailscale : (a.lan ?? a.tailscale));
    if (!host) throw new Error(bind === "tailscale" ? "This machine has no Tailscale address: is Tailscale running?" : "This machine is on no local network.");
    const server = createServer((req, res) => void this.handle(req, res).catch(() => this.json(res, 500, { error: "Something went wrong." })));
    await new Promise<void>((resolve, reject) => {
      server.once("error", (e: NodeJS.ErrnoException) =>
        reject(e.code === "EADDRINUSE" ? new Error(`Port ${port} on ${host} is in use (another Superconductor?): choose another port in Configure → System → Remote access.`) : e),
      );
      server.listen(port, host, () => resolve());
    });
    this.server = server;
    const actual = (server.address() as { port: number }).port;
    this.url = `http://${host}:${actual}/`;
    return this.url;
  }

  private async startEther(o: EtherOptions): Promise<string> {
    const server = createServer((req, res) => void this.handle(req, res).catch(() => this.json(res, 500, { error: "Something went wrong." })));
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    this.server = server;
    const secret = randomBytes(32).toString("base64url");
    const client = new EtherClient({
      relay: o.relay,
      identity: o.identity,
      target: { port: (server.address() as { port: number }).port, secret },
      ...(o.WebSocket ? { WebSocket: o.WebSocket } : {}),
      ...(o.onState ? { onState: o.onState } : {}),
    });
    this.ether = { client, secret, path: new URL(client.url).pathname };
    client.start();
    this.url = client.url;
    return this.url;
  }

  /** Where it listens on this machine (on ether: the 127.0.0.1 port only the relay client uses). */
  get localAddress(): string | undefined {
    const a = this.server?.address();
    return a && typeof a === "object" ? `http://${a.address.includes(":") ? `[${a.address}]` : a.address}:${a.port}/` : undefined;
  }

  /** The relay connection's state, while on ether. */
  get etherStatus(): EtherStatus | undefined {
    return this.ether?.client.status;
  }

  /** Who is calling: on ether the IP the relay saw (passed by our own client only), else the socket's address. */
  private caller(req: IncomingMessage): string {
    if (this.ether) return String(req.headers[CLIENT_HEADER] ?? "unknown");
    return req.socket?.remoteAddress ?? "unknown";
  }

  /** Who may use the page: a paired device, or a peer on the radio station (its Offstage, forwarding a page request). */
  private paired(req: IncomingMessage): Pick<RemoteDevice, "name"> | null {
    const ch = this.radioCallers.get(req);
    if (ch) return { name: `${ch.label ?? "a peer"} (radio)` };
    return this.device(this.token(req));
  }

  async stop(): Promise<void> {
    this.ether?.client.stop();
    this.ether = undefined;
    for (const s of [...this.streams, ...this.peerStreams]) s.end();
    this.streams.clear();
    this.peerStreams.clear();
    const s = this.server;
    this.server = undefined;
    this.url = undefined;
    if (s) await new Promise<void>((r) => s.close(() => r()));
  }

  private json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
    res.end(JSON.stringify(body));
  }

  /** An answer that may be large (a hall's whole state), gzipped where the caller takes it. */
  private bigJson(req: IncomingMessage, res: ServerResponse, body: unknown): void {
    if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return this.json(res, 200, body);
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "content-encoding": "gzip", vary: "accept-encoding" });
    res.end(gzipSync(JSON.stringify(body)));
  }

  /** The JSON body, up to `max` bytes (200 KB; a radio call of an open session may carry attachments). */
  private async body(req: IncomingMessage, max = 200_000): Promise<Record<string, unknown>> {
    const raw = await this.rawBody(req, max);
    try {
      return raw.length ? (JSON.parse(raw.toString("utf8")) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  /** The body's bytes, up to `max`. */
  private async rawBody(req: IncomingMessage, max: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const b = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
      size += b.length;
      if (size > max) throw new Error("too big");
      chunks.push(b);
    }
    return Buffer.concat(chunks);
  }

  private token(req: IncomingMessage): string | undefined {
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (bearer) return bearer;
    return (req.headers.cookie ?? "")
      .split(";")
      .map((c) => c.trim().split("="))
      .find(([k]) => k === COOKIE)?.[1];
  }

  /**
   * The liner notes' static site, to paired devices only: files under its root only (no "..", absolute
   * or encoded escapes), and only its own file types; nothing runs in it (scripts are not allowed).
   */
  private notes(req: IncomingMessage, res: ServerResponse, rest: string): void {
    if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
    if (!this.paired(req)) return this.json(res, 401, { error: "Not paired." });
    const root = this.d.notesRoot?.();
    const hit = root ? noteFile(root, rest || "/") : null;
    if (!hit) return this.json(res, 404, { error: "Not found." });
    const svg = hit.type.startsWith("image/svg");
    res.writeHead(200, {
      "content-type": hit.type,
      "cache-control": "no-store",
      "content-security-policy": svg ? "default-src 'none'; style-src 'unsafe-inline'" : "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
    });
    res.end(readFileSync(hit.file));
  }

  /** To another of this server's pages: always a relative address, so it works under the ether's path and peer/<slug>/ too. */
  private redirect(res: ServerResponse, location: string): void {
    res.writeHead(302, { location, "cache-control": "no-store" });
    res.end();
  }

  /**
   * Offstage's layouts, phone/ and desk/: the built renderer's files, to paired devices only (an unpaired one is sent
   * to the root to pair). index.html gets the layout's viewport and the desktop's look; scripts only from here.
   */
  private layout(layout: RemoteLayout, req: IncomingMessage, res: ServerResponse, rest: string): void {
    if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
    const page = rest === "/" || rest === "/index.html";
    if (!this.paired(req)) {
      return page ? this.redirect(res, "../") : this.json(res, 401, { error: "Not paired." });
    }
    const root = this.d.deskRoot?.();
    if (!root && page) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      return void res.end("Offstage needs a built app: run `npm run build` in Superconductor's folder on that machine, then load this page again.");
    }
    const hit = root ? deskFile(root, rest) : null;
    if (!hit) return this.json(res, 404, { error: root ? "Not found." : "Offstage needs a built app (npm run build)." });
    const index = hit.file.endsWith("index.html");
    const headers: Record<string, string> = {
      "content-type": hit.type,
      // Its scripts and styles have hashed names: kept; the page itself is read again each time.
      "cache-control": index ? "no-store" : "private, max-age=31536000, immutable",
    };
    let body: Buffer = readFileSync(hit.file);
    if (index) {
      headers["content-security-policy"] = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; media-src ${DESK_MEDIA}; frame-ancestors 'none'`;
      headers["x-frame-options"] = "DENY";
      body = Buffer.from(deskIndex(body.toString("utf8"), this.look(), layout));
    }
    if (/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? "")) && body.length > 1024) {
      body = index ? gzipSync(body) : this.gzipped(hit.file, body);
      headers["content-encoding"] = "gzip";
      headers.vary = "accept-encoding";
    }
    res.writeHead(200, headers);
    res.end(body);
  }
  /** The renderer's bundle is a few MB: gzipped once per build. */
  private gzipCache = new Map<string, { mtime: number; gz: Buffer }>();
  private gzipped(file: string, body: Buffer): Buffer {
    const mtime = statSync(file).mtimeMs;
    const hit = this.gzipCache.get(file);
    if (hit && hit.mtime === mtime) return hit.gz;
    const gz = gzipSync(body);
    this.gzipCache.set(file, { mtime, gz });
    return gz;
  }

  /** The radio station's routes: probe, confirmation, then sealed requests (read-only). No pairing: the handshake is the proof. */
  private async radioRoute(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
    const peer = this.caller(req);
    const reply = (r: { ok: true; value: unknown } | { ok: false; status: number; error: string; retryMs?: number }) =>
      r.ok ? this.json(res, 200, r.value) : this.json(res, r.status, { error: r.error, ...(r.retryMs ? { retryMs: r.retryMs } : {}) });
    if (path === "/api/radio/call") {
      // The session is checked before the body is read: only an open session may send a big one (attachments).
      const sid = String(req.headers["x-radio-session"] ?? "");
      const ch = this.radio.channel(sid);
      if (!ch) return this.json(res, 401, { error: "No open session: start again." });
      const b = await this.body(req, RADIO_CALL_MAX);
      if (String(b.sid ?? "") !== sid) return this.json(res, 400, { error: "That message does not open." });
      const seq = Number(b.seq);
      const plain = ch.open(seq, String(b.iv ?? ""), String(b.data ?? ""));
      if (!plain) return this.json(res, 400, { error: "That message does not open." });
      const answer = await this.radioOp(plain, ch);
      return this.json(res, 200, ch.seal(seq, Buffer.from(JSON.stringify(answer))));
    }
    const b = await this.body(req, 16_000);
    if (path === "/api/radio/hello") return reply(this.radio.hello(peer, String(b.x ?? "")));
    if (path === "/api/radio/confirm") return reply(this.radio.confirm(peer, String(b.sid ?? ""), String(b.mac ?? "")));
    return this.json(res, 404, { error: "Not found." });
  }

  /**
   * Events published since a cursor (see publish), or the wait for the next one (up to 15 s). A new follower
   * (cursor -1), a cursor older than the buffer, or one from before a restart gets the current cursor and `reset`
   * at once: it reloads what it shows instead of replaying old events.
   */
  private async eventsSince(since: number): Promise<{ seq: number; events: unknown[]; reset?: boolean }> {
    const resetNow = () => since < 0 || since > this.seq || since + 1 < (this.events[0]?.seq ?? this.seq + 1);
    if (resetNow()) return { seq: this.seq, events: [], reset: true };
    const newer = () => this.events.filter((e) => e.seq > since);
    if (newer().length === 0) {
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer);
          this.eventWaiters.delete(wake);
          resolve();
        };
        const timer = setTimeout(wake, 15_000);
        this.eventWaiters.add(wake);
      });
    }
    // Many events while it waited can push the cursor out of the buffer: then it reloads, too.
    if (resetNow()) return { seq: this.seq, events: [], reset: true };
    return { seq: this.seq, events: newer().map((e) => e.ev) };
  }

  /** The radio changed (rotation, off): open channels end here too. */
  resetRadio(): void {
    this.radio.forget();
  }

  /** Something the peers should hear of (a chat event, a change of the state): buffered briefly, waits woken. */
  publish(ev: unknown): void {
    this.seq++;
    this.events.push({ seq: this.seq, ev });
    if (this.events.length > EVENTS_MAX) this.events.splice(0, this.events.length - EVENTS_MAX);
    for (const wake of [...this.eventWaiters]) wake();
  }

  /** What a caller on the radio may do: read the overview or a chat's view, call a window channel, follow events. */
  private async radioOp(plain: Buffer, ch: Channel): Promise<{ status: number; body: unknown }> {
    let op: { op?: unknown; chat?: unknown; channel?: unknown; args?: unknown; since?: unknown; label?: unknown };
    try {
      op = JSON.parse(plain.toString("utf8")) as typeof op;
    } catch {
      return { status: 400, body: { error: "Bad request." } };
    }
    if (op.op === "overview") return { status: 200, body: { label: this.d.label, api: REMOTE_API_VERSION, look: this.look(), ...this.d.overview() } };
    if (op.op === "view") {
      const chat = String(op.chat ?? "");
      if (!this.d.overview().chats.some((c) => c.id === chat)) return { status: 404, body: { error: "No such chat." } };
      return { status: 200, body: this.d.view(chat) };
    }
    // The caller's own name for itself (shown under "connected to this instance"; it is the caller's word only).
    if (op.op === "iam") {
      ch.label = String(op.label ?? "").slice(0, 80) || undefined;
      return { status: 200, body: {} };
    }
    if (op.op === "invoke") {
      ch.viewed();
      const channel = String(op.channel ?? "");
      if (checkChannel(channel, "radio")) return { status: 403, body: { error: "That only works on the instance it runs on." } };
      if (!this.d.invoke) return { status: 501, body: { error: "This instance takes no calls." } };
      try {
        const args = unpackBytes(Array.isArray(op.args) ? op.args : []) as unknown[];
        return { status: 200, body: packBytes(await this.d.invoke(channel, args)) };
      } catch (e) {
        return { status: 500, body: { error: (e as Error).message || "Failed." } };
      }
    }
    if (op.op === "page") {
      ch.viewed();
      return { status: 200, body: await this.pageForPeer(op as Record<string, unknown>, ch) };
    }
    if (op.op === "events") {
      ch.viewed();
      return { status: 200, body: await this.eventsSince(typeof op.since === "number" && Number.isFinite(op.since) ? op.since : -1) };
    }
    return { status: 400, body: { error: "Unknown request." } };
  }

  /**
   * A peer's Offstage drives this instance: one request to this page (its phone layout, desktop layout and their
   * API), answered as to a paired device. Pairing, the radio's own routes, the event stream (the caller follows the
   * radio's feed instead), passing it on to yet another peer and this instance's own controls (api/update, as
   * `invoke` refuses app:update: see remoteDenied) are refused. Every other route does what a window channel
   * allowed to a peer does (wishes, chats, features, auditions, todos: the same as `invoke` reaches).
   */
  private async pageForPeer(op: Record<string, unknown>, ch: Channel): Promise<PageResponse> {
    const refuse = (status: number, error: string): PageResponse => ({ status, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify({ error })).toString("base64") });
    const method = op.method === "POST" ? "POST" : op.method === "GET" ? "GET" : null;
    const target = typeof op.path === "string" && op.path.startsWith("/") && op.path.length <= 8000 ? op.path : null;
    if (!method || !target) return refuse(400, "Bad request.");
    const path = new URL(target, "http://x").pathname;
    if (path === "/api/pair" || path.startsWith("/api/radio/") || path === "/api/stream" || path === "/peer" || path.startsWith("/peer/")) return refuse(404, "Not found.");
    // This instance's own controls (as app:update and app:updateWhenIdle are in LOCAL_ONLY): updating and restarting
    // it is for its own window and its own paired devices, never for a peer on the radio, whatever the method.
    // Its look too: a peer's look is that machine's own (Settings → Look there, or its own Offstage).
    if (path === "/api/update" || path === "/api/look") return refuse(403, "That only works on the instance it runs on.");
    const body = typeof op.body === "string" ? Buffer.from(op.body, "base64") : Buffer.alloc(0);
    const headers = pickHeaders(op.headers && typeof op.headers === "object" ? (op.headers as Record<string, unknown>) : {}, PAGE_REQUEST_HEADERS);
    const req = Object.assign(Readable.from(body.length ? [body] : []), { method, url: target, headers }) as unknown as IncomingMessage;
    this.radioCallers.set(req, ch);
    const res = new PageCollector();
    try {
      await this.handle(req, res as unknown as ServerResponse);
    } catch (e) {
      return refuse((e as Error).message === "too big" ? 413 : 500, "Failed.");
    }
    if (!res.ended) return refuse(500, "No answer.");
    return { status: res.status, headers: pickHeaders(res.headers, PAGE_RESPONSE_HEADERS), body: res.body.toString("base64") };
  }

  /** The instances Offstage can show: this one and the peers on its station; `current`, the peer shown (null: this one). */
  private peerList(current: string | null, viaRadio = false): RemotePeerList {
    const peers = viaRadio ? [] : (this.d.peers?.list() ?? []);
    return {
      base: current ? "../../" : "",
      current,
      label: this.d.label,
      host: hostOf(this.d.label),
      radio: !viaRadio && Boolean(this.d.station?.()),
      peers: peers.map((p) => ({ id: peerSlug(p.id), label: p.label, host: hostOf(p.label), state: p.state })),
    };
  }

  /**
   * peer/<slug>/…: a peer on the radio station, as its own Offstage would show it, for a device paired here. The
   * instance picker (api/peers) and the event stream are answered here; everything else is the peer's page,
   * forwarded over the radio session. An unknown or lost peer sends a page back to this instance's Offstage.
   */
  private async peerRoute(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const m = /^\/peer\/([0-9a-f]{12})(\/.*)?$/.exec(url.pathname);
    if (!m || !this.d.peers) return this.json(res, 404, { error: "Not found." });
    const [, slug, rest] = m;
    if (!rest) return this.redirect(res, `${slug}/`);
    // Back to this instance's Offstage: as many steps up as the path is deep (relative, so it works on ether too).
    const home = "../".repeat(url.pathname.split("/").length - 2);
    const wantsPage = req.method === "GET" && !rest.startsWith("/api/") && (rest.endsWith("/") || rest.endsWith(".html"));
    const toHome = () => this.redirect(res, home);
    if (!this.paired(req)) return wantsPage ? toHome() : this.json(res, 401, { error: "Not paired." });
    if (req.method !== "GET" && req.headers["x-superconductor"] !== "1") return this.json(res, 403, { error: "Forbidden." });
    if (req.method === "GET" && rest === "/api/peers") return this.json(res, 200, this.peerList(slug));
    const peer = this.d.peers.list().find((p) => peerSlug(p.id) === slug);
    if (!peer || peer.state !== "live") return wantsPage ? toHome() : this.json(res, 404, { error: "That instance is not on your radio station right now." });
    if (req.method === "GET" && rest === "/api/stream") return this.peerStream(req, res, peer.id, peer.label);
    // Updating a peer: this instance does it for its paired devices over the radio's invoke channels (as the window's
    // updatePeer does); the peer's own `page` op still refuses api/update (see pageForPeer).
    if (rest === "/api/update" && (req.method === "GET" || req.method === "POST")) {
      try {
        if (req.method === "POST") return this.json(res, 200, { run: brief((await this.d.peers.invoke(peer.id, "app:updateStart", [])) as UpdateRun | null) });
        const run = brief((await this.d.peers.invoke(peer.id, "app:updateStatus", [])) as UpdateRun | null);
        // app:checkForUpdate answers a Result (the window's channel), not the bare info.
        const r = (await this.d.peers.invoke(peer.id, "app:checkForUpdate", [url.searchParams.get("fetch") === "1"])) as Result<UpdateInfo>;
        if (!r.ok) return this.json(res, 200, { count: 0, commits: [], error: r.error, run });
        return this.json(res, 200, updateReport(r.value, run));
      } catch (e) {
        return this.json(res, 502, { error: `${hostOf(peer.label)}: ${(e as Error).message}` });
      }
    }
    let body: Buffer;
    try {
      body = await this.rawBody(req, RADIO_CALL_MAX);
    } catch {
      return this.json(res, 413, { error: "Too big to send to another instance." });
    }
    try {
      const r = await this.d.peers.page(peer.id, {
        method: req.method ?? "GET",
        path: rest + url.search,
        headers: pickHeaders(req.headers, PAGE_REQUEST_HEADERS),
        ...(body.length ? { body: body.toString("base64") } : {}),
      });
      res.writeHead(r.status, pickHeaders(r.headers, PAGE_RESPONSE_HEADERS));
      res.end(Buffer.from(r.body, "base64"));
    } catch (e) {
      this.json(res, 502, { error: `${hostOf(peer.label)}: ${(e as Error).message}` });
    }
  }

  /** A peer's page events (its notices, as its own stream sends them), from the radio's feed; `lost` when it is gone. */
  private peerStream(req: IncomingMessage, res: ServerResponse, id: string, label: string): void {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(": hi\n\n");
    this.peerStreams.add(res);
    let first = true;
    const stop = this.d.peers!.follow(
      id,
      ({ events, reset }) => {
        // The first batch is the follower's own reset (the page has just loaded); a later one means events were missed.
        if (reset && !first) res.write("data: {}\n\n");
        first = false;
        for (const ev of events as { kind?: string; what?: unknown }[]) if (ev.kind === "page" && ev.what && typeof ev.what === "object") res.write(`data: ${JSON.stringify(ev.what)}\n\n`);
      },
      (why) => {
        res.write(`data: ${JSON.stringify({ lost: why || `${hostOf(label)} is gone.` })}\n\n`);
        res.end();
      },
    );
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => {
      stop();
      clearInterval(ping);
      this.peerStreams.delete(res);
    });
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // On ether, only our own relay client gets in: a local process cannot go around the relay's caller IPs.
    const viaRadio = this.radioCallers.has(req);
    if (this.ether && !viaRadio) {
      if (!timingSafeEqual(sha(String(req.headers[SECRET_HEADER] ?? "")), sha(this.ether.secret))) return this.json(res, 403, { error: "Forbidden." });
    }
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    // Another instance on the radio station, driven from here (never passed on again: one hop only).
    if (path === "/peer" || path.startsWith("/peer/")) return viaRadio ? this.json(res, 404, { error: "Not found." }) : this.peerRoute(req, res, url);
    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      // A paired device goes to Offstage (the query with it: ?layout=phone), any other gets the page that pairs it.
      if (this.paired(req)) return this.redirect(res, `phone/${url.search}`);
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
        "x-frame-options": "DENY",
      });
      const look = this.look();
      return void res.end(pairPage({ host: hostOf(this.d.label).replace(/[<>&"]/g, ""), lookAttrs: lookAttrs(look), colorScheme: lookColorScheme(look) }));
    }
    if (path === "/notes" || path.startsWith("/notes/")) return this.notes(req, res, url.pathname.slice("/notes".length));
    for (const layout of ["phone", "desk"] as const) {
      if (path === `/${layout}`) return this.redirect(res, `${layout}/${url.search}`);
      if (path.startsWith(`/${layout}/`)) return this.layout(layout, req, res, path.slice(layout.length + 1));
    }
    if (!path.startsWith("/api/")) return this.json(res, 404, { error: "Not found." });
    // Changes need a header a plain cross-site form or image cannot send.
    if (req.method !== "GET" && req.headers["x-superconductor"] !== "1") return this.json(res, 403, { error: "Forbidden." });

    if (req.method === "POST" && path === "/api/pair") {
      const who = this.caller(req);
      const wait = this.pairLimiter.retryIn(who);
      if (wait > 0) return this.json(res, 429, { error: `Too many wrong codes: try again in ${Math.ceil(wait / 1000)} s.`, retryMs: wait });
      const b = await this.body(req);
      const token = this.pair(String(b.code ?? ""), String(b.name ?? ""));
      if (!token) {
        this.pairLimiter.fail(who);
        return this.json(res, 401, { error: "That code is wrong or has expired: make a new one in Superconductor (Configure → System → Remote access)." });
      }
      this.pairLimiter.ok(who);
      // On ether the page is HTTPS at the relay, under its channel's path: the cookie goes nowhere else.
      const scope = this.ether ? `Secure; Path=${this.ether.path}` : "Path=/";
      return this.json(res, 200, { ok: true }, { "set-cookie": `${COOKIE}=${token}; HttpOnly; SameSite=Strict; ${scope}; Max-Age=31536000` });
    }

    if (path.startsWith("/api/radio/")) return this.radioRoute(req, res, path);

    const device = this.paired(req);
    if (!device) return this.json(res, 401, { error: "Not paired." });

    if (req.method === "GET" && path === "/api/overview") {
      const hall = url.searchParams.get("hall") || undefined;
      return this.json(res, 200, { label: this.d.label, host: hostOf(this.d.label), device: device.name, look: this.look(), ...this.d.overview(hall) });
    }
    // The phone layout's state: one hall whole, whichever the desktop shows (it follows a hall of its own).
    if (req.method === "GET" && path === "/api/state") {
      if (!this.d.state) return this.json(res, 404, { error: "Not found." });
      const s = this.d.state(url.searchParams.get("hall") || undefined);
      return this.bigJson(req, res, { label: this.d.label, host: hostOf(this.d.label), device: device.name, ...s });
    }
    if (req.method === "GET" && path === "/api/peers") return this.json(res, 200, this.peerList(null, this.radioCallers.has(req)));
    if (path === "/api/todos") return this.todoRoute(req, res);
    // The desktop layout's calls: a window channel, run by the window's own handler, as a radio peer's call is
    // (the same channels are refused: terminals, pickers, opening things on this machine, its own switches).
    if (path === "/api/invoke") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      if (!this.d.invoke) return this.json(res, 404, { error: "Not found." });
      const b = await this.body(req, RADIO_CALL_MAX);
      const channel = String(b.channel ?? "");
      if (!channel || checkChannel(channel, "offstage")) return this.json(res, 403, { error: "That only works on the machine Superconductor runs on." });
      try {
        const args = unpackBytes(Array.isArray(b.args) ? b.args : []) as unknown[];
        return this.json(res, 200, { value: packBytes(await this.d.invoke(channel, args)) });
      } catch (e) {
        return this.json(res, 500, { error: (e as Error).message || "Failed." });
      }
    }
    // The desktop layout's events: the radio's feed (state, chat events, update log, window notices), as a long poll.
    if (req.method === "GET" && path === "/api/events") {
      const since = Number(url.searchParams.get("since") ?? "-1");
      return this.json(res, 200, await this.eventsSince(Number.isFinite(since) ? since : -1));
    }
    if (req.method === "GET" && path === "/api/stream") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(": hi\n\n");
      this.streams.add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => {
        clearInterval(ping);
        this.streams.delete(res);
      });
      return;
    }
    // Offstage changes the desktop's look: known ids only (an unknown one is refused, never taken for ember or system).
    if (path === "/api/look") {
      if (!this.d.setLook) return this.json(res, 404, { error: "Not found." });
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      const b = await this.body(req);
      const next = cleanLook(b.scheme, b.theme);
      if (next.scheme !== b.scheme || next.theme !== b.theme) return this.json(res, 400, { error: "Unknown colour scheme or theme." });
      this.d.setLook(next);
      return this.json(res, 200, { look: this.look() });
    }
    if (path === "/api/update") {
      const u = this.d.update;
      if (!u) return this.json(res, 404, { error: "Not found." });
      // Starting it: pulls, installs and builds, then restarts the app (the page waits for it to come back).
      if (req.method === "POST") return this.json(res, 200, { run: brief(u.start()) });
      if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
      const run = brief(u.status());
      try {
        const info = await u.info(url.searchParams.get("fetch") === "1");
        return this.json(res, 200, updateReport(info, run));
      } catch (e) {
        return this.json(res, 200, { count: 0, commits: [], error: (e as Error).message, run });
      }
    }
    if (path === "/api/wishes/repos" && req.method === "GET") return this.json(res, 200, { repos: await this.d.wishRepos() });
    if (path === "/api/wishes/agents" && req.method === "GET") return this.json(res, 200, await this.d.wishAgents());
    if (path === "/api/wishes/me" && req.method === "GET") return this.d.wishMe ? this.json(res, 200, this.d.wishMe()) : this.json(res, 404, { error: "Not found." });
    if (path === "/api/wishes/list" && req.method === "GET") {
      if (!this.d.wishList || !this.d.wishMe) return this.json(res, 404, { error: "Not found." });
      return this.json(res, 200, { ...(await this.d.wishList()), me: this.d.wishMe() });
    }
    if (path === "/api/wishes/take" || path === "/api/wishes/release") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      const b = await this.body(req);
      const r =
        path === "/api/wishes/take"
          ? this.d.takeOverWish && typeof b.repo === "string" && Number.isInteger(b.number)
            ? await this.d.takeOverWish(b.repo, b.number as number, b.carrier === "slack" ? "slack" : undefined)
            : undefined
          : this.d.releaseWish && typeof b.key === "string"
            ? await this.d.releaseWish(b.key)
            : undefined;
      if (!r) return this.json(res, 400, { error: "Bad request." });
      return r.ok ? this.json(res, 200, { ok: true, ...(typeof r.value === "string" ? { message: r.value } : {}) }) : this.json(res, 409, { error: r.error });
    }
    if (path === "/api/wishes") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      const b = await this.body(req);
      const repo = String(b.repo ?? "");
      const title = String(b.title ?? "").trim();
      const body = String(b.body ?? "");
      if (!title) return this.json(res, 400, { error: "A wish needs a title." });
      if (title.length > WISH_TITLE_MAX) return this.json(res, 400, { error: `The title is too long (at most ${WISH_TITLE_MAX} characters).` });
      if (body.length > WISH_BODY_MAX) return this.json(res, 400, { error: `The details are too long (at most ${WISH_BODY_MAX} characters).` });
      if (!(await this.d.wishRepos()).includes(repo)) return this.json(res, 400, { error: "Wishes cannot be added to that repo." });
      const agents = b.agents === undefined ? { ok: true as const, value: undefined } : wishAgentsFrom(b.agents, (await this.d.wishAgents()).agents);
      if (!agents.ok) return this.json(res, 400, { error: agents.error });
      const needs = wishNeedsFrom(b.needs);
      if (!needs.ok) return this.json(res, 400, { error: needs.error });
      const r = needs.value ? await this.d.addWish(repo, title, body, agents.value, needs.value) : await this.d.addWish(repo, title, body, agents.value);
      return r.ok ? this.json(res, 200, { number: r.value.number, url: r.value.url }) : this.json(res, 502, { error: r.error });
    }
    if (path === "/api/wish" && req.method === "GET") {
      const key = url.searchParams.get("key") ?? "";
      const w = this.d.waitingWish && (await this.d.waitingWish(key).catch((e: Error) => ({ error: e.message.split("\n")[0] })));
      if (w && "error" in w) return this.json(res, 502, { error: w.error });
      return w ? this.json(res, 200, w) : this.json(res, 404, { error: "This wish is not waiting for you." });
    }
    if (path === "/api/wish/accept-risk") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      if (!this.d.acceptWishRisk) return this.json(res, 404, { error: "Not found." });
      const b = await this.body(req);
      if (typeof b.key !== "string" || !b.key) return this.json(res, 400, { error: "Bad request." });
      const r = await this.d.acceptWishRisk(b.key);
      return r.ok ? this.json(res, 200, { ok: true, message: r.value }) : this.json(res, 400, { error: r.error });
    }
    if (path === "/api/wish/answer") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      if (!this.d.answerWish) return this.json(res, 404, { error: "Not found." });
      const b = await this.body(req);
      const raw = Array.isArray(b.answers) ? b.answers : [];
      if (raw.length > WISH_ANSWERS_MAX) return this.json(res, 400, { error: "Too many answers." });
      const answers = raw.map((a) => (typeof a === "string" ? a : ""));
      if (answers.some((a) => a.length > WISH_BODY_MAX)) return this.json(res, 400, { error: `An answer is too long (at most ${WISH_BODY_MAX} characters).` });
      const r = await this.d.answerWish(String(b.key ?? ""), answers, b.fullyAnswered === true);
      return r.ok ? this.json(res, 200, { ok: true, message: r.value }) : this.json(res, 400, { error: r.error });
    }
    if (path === "/api/features/repos" && req.method === "GET") return this.d.featureRepos ? this.json(res, 200, { repos: this.d.featureRepos() }) : this.json(res, 404, { error: "Not found." });
    if (path === "/api/features/new") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      if (!this.d.newFeature || !this.d.featureRepos) return this.json(res, 404, { error: "Not found." });
      const b = await this.body(req);
      const text = typeof b.text === "string" ? b.text.trim() : "";
      if (text.length > FEATURE_TEXT_MAX) return this.json(res, 400, { error: `The description is too long (at most ${FEATURE_TEXT_MAX} characters).` });
      const known = new Set(this.d.featureRepos().map((r) => r.name));
      const repos = Array.isArray(b.repos) ? [...new Set(b.repos.filter((r): r is string => typeof r === "string"))] : [];
      if (repos.length > FEATURE_REPOS_MAX) return this.json(res, 400, { error: "Too many repos." });
      if (repos.some((r) => !known.has(r))) return this.json(res, 400, { error: "Unknown repo." });
      const size = FEATURE_SIZES.find((s) => s.value === b.size)?.value;
      if (b.size !== undefined && !size) return this.json(res, 400, { error: "Unknown size." });
      const hall = typeof b.hall === "string" && b.hall ? b.hall : undefined;
      const r = await this.d.newFeature({ repos, ...(text ? { text } : {}), ...(size ? { size } : {}), ...(hall ? { hall } : {}) });
      return r.ok ? this.json(res, 200, { featureId: r.value.featureId }) : this.json(res, 400, { error: r.error });
    }
    if (path === "/api/auditions" || path.startsWith("/api/auditions/")) return this.auditionRoute(req, res, path, url);
    const fm = /^\/api\/features\/([\w-]+)(?:\/(autopilot|prs|merge|retire|bless|fight|copilot|fix-check|fix-thread|mute))?$/.exec(path);
    if (fm) return this.featureRoute(req, res, fm[1], fm[2]);
    if (path === "/api/chats/new") {
      if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
      if (!this.d.newChat) return this.json(res, 404, { error: "Not found." });
      const b = await this.body(req);
      const r = this.d.newChat(typeof b.hall === "string" && b.hall ? b.hall : undefined);
      return r.ok ? this.json(res, 200, { chatId: r.value.chatId }) : this.json(res, 500, { error: r.error });
    }
    const m = /^\/api\/chats\/([\w-]+)(?:\/(send|permission|question|stop))?$/.exec(path);
    if (!m) return this.json(res, 404, { error: "Not found." });
    const chatId = m[1];
    // An audition's chat (hidden from the overview) opens from its run to be read and steered; its permissions and
    // questions stay its own (core/auditions.ts answers them), so those routes do not reach it.
    const listed = this.inAnyHall((o) => o.chats.some((c) => c.id === chatId));
    const audition = !listed && Boolean(this.d.auditions?.chat(chatId));
    if (!listed && (!audition || m[2] === "permission" || m[2] === "question")) return this.json(res, 404, { error: "No such chat." });
    if (req.method === "GET" && !m[2]) {
      const view = this.d.view(chatId);
      if (!view) return this.json(res, 200, view);
      const q = url.searchParams;
      // Same Show filter as the desktop chat; a missing parameter shows that kind (SHOW_ALL), so old pages get everything.
      const show: ChatShow = { notes: q.get("notes") !== "0", thinking: q.get("thinking") !== "0", tools: q.get("tools") !== "0" };
      const open = new Set(
        (q.get("open") ?? "")
          .slice(0, OPEN_TURNS_MAX)
          .split(",")
          .filter((k) => k && k.length <= TURN_KEY_MAX),
      );
      return this.json(res, 200, { ...view, items: visibleItems(view.items, view.running, show, open) });
    }
    if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
    const b = await this.body(req);
    switch (m[2]) {
      case "send": {
        const r = this.d.send(chatId, String(b.text ?? ""));
        return r.ok ? this.json(res, 200, { ok: true }) : this.json(res, 400, { error: r.error });
      }
      case "permission": {
        const answer = b.answer === "allow" || b.answer === "always" ? b.answer : "deny";
        this.d.answerPermission(chatId, String(b.id ?? ""), answer);
        return this.json(res, 200, { ok: true });
      }
      case "question": {
        const answers = b.answers && typeof b.answers === "object" ? (Object.fromEntries(Object.entries(b.answers).map(([k, v]) => [k, String(v)])) as Record<string, string>) : null;
        this.d.answerQuestion(chatId, String(b.id ?? ""), answers);
        return this.json(res, 200, { ok: true });
      }
      case "stop":
        await this.d.interrupt(chatId);
        return this.json(res, 200, { ok: true });
    }
    return this.json(res, 404, { error: "Not found." });
  }

  /**
   * The Auditions view: GET /api/auditions[?force=1] (with the desktop sidebar's count); POST start {repo, number},
   * postpone {slug, number, days} (days > 0, null: indefinitely, "off": bring back), and :id/edit {verdict?, body?,
   * drop?}, :id/post, :id/discard. Checked here as the IPC handlers check them, then run by the desktop's own code.
   */
  private async auditionRoute(req: IncomingMessage, res: ServerResponse, path: string, url: URL): Promise<void> {
    const a = this.d.auditions;
    if (!a) return this.json(res, 404, { error: "Not found." });
    const run = async (fn: () => unknown): Promise<void> => {
      try {
        const value = await fn();
        return this.json(res, 200, { ok: true, ...(value && typeof value === "object" ? { value } : {}) });
      } catch (e) {
        return this.json(res, 400, { error: (e as Error).message });
      }
    };
    if (path === "/api/auditions") {
      if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
      try {
        const o = await a.overview(url.searchParams.get("force") === "1");
        return this.json(res, 200, { ...o, count: auditionCount(o.list, o.runs, o.posted, o.postponed) });
      } catch (e) {
        return this.json(res, 502, { error: (e as Error).message });
      }
    }
    if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
    const pr = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0;
    if (path === "/api/auditions/start") {
      const b = await this.body(req);
      if (typeof b.repo !== "string" || !b.repo || b.repo.length > 200 || !pr(b.number)) return this.json(res, 400, { error: "Which PR? Give its repo and number." });
      return run(() => a.start(b.repo as string, b.number as number));
    }
    if (path === "/api/auditions/postpone") {
      const b = await this.body(req);
      const days = b.days;
      if (days !== null && days !== "off" && !(typeof days === "number" && Number.isFinite(days) && days > 0 && days <= 3650)) return this.json(res, 400, { error: "Postpone for a number of days, indefinitely, or bring it back." });
      if (typeof b.slug !== "string" || b.slug.length > 200 || !/^[\w.-]+\/[\w.-]+$/.test(b.slug)) return this.json(res, 400, { error: "Not a GitHub repo (owner/name)." });
      if (!pr(b.number)) return this.json(res, 400, { error: "Not a PR number." });
      return run(() => a.postpone(b.slug as string, b.number as number, days as number | null | "off"));
    }
    const m = /^\/api\/auditions\/([\w-]{1,100})\/(edit|post|discard)$/.exec(path);
    if (!m) return this.json(res, 404, { error: "Not found." });
    const id = m[1];
    if (m[2] === "post") return run(() => a.post(id));
    if (m[2] === "discard") return run(() => a.discard(id));
    // A general comment of AUDITION_BODY_MAX characters can take 4 bytes each.
    const b = await this.body(req, 4 * AUDITION_BODY_MAX + 10_000);
    if (b.verdict !== undefined && b.verdict !== "approve" && b.verdict !== "comment") return this.json(res, 400, { error: "The verdict is approve or comment." });
    if (b.body !== undefined && typeof b.body !== "string") return this.json(res, 400, { error: "The general comment is text." });
    if (typeof b.body === "string" && b.body.length > AUDITION_BODY_MAX) return this.json(res, 400, { error: `The general comment is too long (at most ${AUDITION_BODY_MAX} characters).` });
    if (b.drop !== undefined && (!Array.isArray(b.drop) || b.drop.length > AUDITION_DROP_MAX || b.drop.some((d) => typeof d !== "string" || d.length > 100))) return this.json(res, 400, { error: "Drop is a list of comment ids." });
    const patch = { ...(b.verdict ? { verdict: b.verdict as AuditionVerdict } : {}), ...(typeof b.body === "string" ? { body: b.body } : {}), ...(Array.isArray(b.drop) ? { drop: b.drop as string[] } : {}) };
    return run(() => a.edit(id, patch));
  }

  /** Whether some hall's overview has it (the shown hall's first): the page may follow any hall. */
  private inAnyHall(has: (o: RemoteOverview) => boolean): boolean {
    const shown = this.d.overview();
    if (has(shown)) return true;
    return (shown.halls ?? []).some((h) => h.id !== shown.hall && has(this.d.overview(h.id)));
  }

  /** The Todo list as the desktop shows it today (done items stay on the day they were done). */
  private todoView(list: TodoList): { nodes: TodoList["nodes"]; today: string } {
    const today = localDay(new Date());
    return { nodes: visibleTodos(list.nodes, today), today };
  }

  /**
   * The personal Todo list: GET it as shown today; POST {op:"add", title, parentId?}, {op:"edit", id, title},
   * {op:"done", id, done} or {op:"delete", id}. Answers with the list as it is now.
   */
  private async todoRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const t = this.d.todos;
    if (!t) return this.json(res, 404, { error: "Not found." });
    if (req.method === "GET") return this.json(res, 200, this.todoView(t.get()));
    if (req.method !== "POST") return this.json(res, 405, { error: "Method not allowed." });
    const b = await this.body(req);
    const title = typeof b.title === "string" ? b.title.trim() : "";
    const badTitle = !title ? "A todo needs a title." : title.length > TODO_TITLE_MAX ? `The title is too long (at most ${TODO_TITLE_MAX} characters).` : "";
    const list = t.get();
    const id = typeof b.id === "string" ? b.id : "";
    const node = id ? findNode(list.nodes, id) : undefined;
    const needNode = () => (node ? "" : "No such todo.");
    let change: ((l: TodoList) => TodoList) | undefined;
    switch (b.op) {
      case "add": {
        if (badTitle) return this.json(res, 400, { error: badTitle });
        const parentId = b.parentId === undefined || b.parentId === null ? null : typeof b.parentId === "string" ? b.parentId : "";
        if (parentId !== null && findNode(list.nodes, parentId)?.kind !== "folder") return this.json(res, 404, { error: "No such folder." });
        const newId = randomUUID().slice(0, 8);
        change = (l) => addNode(l, parentId, "item", title, newId, new Date().toISOString());
        break;
      }
      case "edit":
        if (needNode()) return this.json(res, 404, { error: needNode() });
        if (badTitle) return this.json(res, 400, { error: badTitle });
        change = (l) => renameNode(l, id, title);
        break;
      case "done":
        if (needNode()) return this.json(res, 404, { error: needNode() });
        if (node!.kind !== "item" || typeof b.done !== "boolean") return this.json(res, 400, { error: "Only an item can be checked, with done true or false." });
        if (Boolean(node!.done) !== b.done) change = (l) => toggleDone(l, id, localDay(new Date()));
        break;
      case "delete":
        if (needNode()) return this.json(res, 404, { error: needNode() });
        change = (l) => removeNode(l, id);
        break;
      default:
        return this.json(res, 400, { error: "Unknown change." });
    }
    return this.json(res, 200, this.todoView(change ? t.update(change) : list));
  }

  /**
   * A live feature's header actions: GET its state (and GET retire: what archiving it would close and lose);
   * POST autopilot {on}, prs {draft}, merge, bless {url, hash, decision}, retire {mode}, fight, copilot {repo},
   * fix-check {repo, name}, fix-thread {repo, url}, mute {on} (in Offstage only).
   */
  private async featureRoute(req: IncomingMessage, res: ServerResponse, id: string, action: string | undefined): Promise<void> {
    const fa = this.d.features;
    if (!fa || !this.inAnyHall((o) => o.features.some((f) => f.id === id))) return this.json(res, 404, { error: "No such feature." });
    const reply = <T>(r: Result<T>) => (r.ok ? this.json(res, 200, { ok: true, ...(typeof r.value === "string" ? { message: r.value } : {}) }) : this.json(res, 409, { error: r.error }));
    if (req.method === "GET") {
      if (!action) return this.json(res, 200, await fa.state(id));
      if (action !== "retire") return this.json(res, 405, { error: "Method not allowed." });
      const p = await fa.retirePlan(id);
      return p.ok ? this.json(res, 200, p.value) : this.json(res, 409, { error: p.error });
    }
    if (req.method !== "POST" || !action) return this.json(res, 405, { error: "Method not allowed." });
    const b = await this.body(req);
    switch (action) {
      case "autopilot":
        if (typeof b.on !== "boolean") return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.autopilot(id, b.on));
      case "mute":
        if (typeof b.on !== "boolean") return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.mute(id, b.on));
      case "prs":
        return reply(await fa.createPrs(id, b.draft === true));
      case "merge":
        return reply(await fa.merge(id));
      case "bless":
        if (typeof b.url !== "string" || typeof b.hash !== "string" || (b.decision !== "bless" && b.decision !== "dismiss")) return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.bless(id, b.url, b.hash, b.decision));
      case "fight":
        return reply(await fa.fight(id));
      case "copilot":
        if (typeof b.repo !== "string" || !b.repo) return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.copilot(id, b.repo));
      case "fix-check":
        if (typeof b.repo !== "string" || !b.repo || typeof b.name !== "string" || !b.name) return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.fixCheck(id, b.repo, b.name));
      case "fix-thread":
        if (typeof b.repo !== "string" || !b.repo || typeof b.url !== "string" || !/^https:\/\//.test(b.url)) return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.fixThread(id, b.repo, b.url));
      default:
        if (b.mode !== "archive" && b.mode !== "delete") return this.json(res, 400, { error: "Bad request." });
        return reply(await fa.retire(id, b.mode));
    }
  }
}
