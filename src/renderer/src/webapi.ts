// The renderer in a browser: Offstage's desktop layout for a tablet and its phone layout (served by core/remote.ts
// under desk/ and phone/; layout.ts reads which from the address). There is no preload there, so this is window.superconductor: each method calls the same channel the preload would
// (shared/api-channels.ts), as POST ../api/invoke, which runs the window's own handler as a radio peer's call does
// (and refuses the same channels: terminals, pickers, opening things on that machine, its own switches). Events
// come from ../api/events, the radio's feed: state, chat events, the update's log and the window's notices.
// The phone layout follows a hall of its own (phone/hall.ts): its state and what its chats do come from
// ../api/state?hall=, and what it makes goes there.
// Imported first by main.tsx: every module reads window.superconductor once, as it loads.
import { INVOKE_CHANNELS } from "../../shared/api-channels.ts";
import { COLOR_SCHEMES, type Feature, type NewFeature, type RadioStatus, type Result, type State, type SuperconductorApi } from "../../shared/types.ts";
import type { Agent } from "../../shared/chat.ts";
import { instanceAddress, layoutAt, peerAt } from "./layout.ts";
import { type HallState, noteOffstage, pickedHall, shownHall } from "./phone/hall.ts";

if (!window.superconductor) installBrowserApi();

function installBrowserApi(): void {
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  const on =
    (event: string) =>
    (listener: (...args: any[]) => void): (() => void) => {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(listener);
      return () => void set.delete(listener);
    };
  const emit = (event: string, ...args: unknown[]) => {
    for (const l of [...(listeners.get(event) ?? [])]) {
      try {
        l(...args);
      } catch (e) {
        console.error(e);
      }
    }
  };
  const layout = layoutAt(location.pathname);
  const phone = layout === "phone";
  const onPeer = Boolean(peerAt(location.pathname));
  /** Not paired (any more): the root pairs the device, then leads to Offstage again. */
  const toPairing = () => location.replace("../");
  const headers = { "content-type": "application/json", "x-superconductor": "1" };

  async function call(channel: string, args: unknown[]): Promise<unknown> {
    const r = await fetch("../api/invoke", { method: "POST", headers, body: JSON.stringify({ channel, args: packBytes(args) }) });
    if (r.status === 401) {
      toPairing();
      throw new Error("Not paired.");
    }
    const j = (await r.json().catch(() => ({}))) as { value?: unknown; error?: string };
    if (!r.ok) throw new Error(j.error || r.statusText);
    return unpackBytes(j.value);
  }
  const invokers = Object.fromEntries(Object.entries(INVOKE_CHANNELS).map(([method, channel]) => [method, (...args: unknown[]) => call(channel, args)]));

  // The desktop's look as this page knows it (the meta tag the server wrote, then the server's answers and notices).
  // A change equal to it posts nothing: main.tsx applies the saved look at start and again on every echo.
  let look: { scheme: string; theme: string } = deskLook();
  async function postLook(next: { scheme: string; theme: string }): Promise<void> {
    // A peer's look is that machine's own: never set from here.
    if (onPeer) return;
    if (!COLOR_SCHEMES.some((s) => s.id === next.scheme) || !["system", "light", "dark"].includes(next.theme)) return;
    if (next.scheme === look.scheme && next.theme === look.theme) return;
    const was = look;
    look = next;
    try {
      const r = await fetch("../api/look", { method: "POST", headers, body: JSON.stringify(next) });
      if (r.status === 401) return toPairing();
      const j = (await r.json().catch(() => ({}))) as { look?: { scheme: string; theme: string }; error?: string };
      if (!r.ok || !j.look) throw new Error(j.error || r.statusText);
      look = j.look;
    } catch (e) {
      console.error(e);
      // Not taken: the desktop's look stays what it was, and so does the page's record of it.
      look = was;
    }
  }

  /** A route of its own beside api/invoke: what it answered, or an error in its words. */
  async function route<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(`../api/${path}`, body === undefined ? undefined : { method: "POST", headers, body: JSON.stringify(body) });
    if (r.status === 401) {
      toPairing();
      throw new Error("Not paired.");
    }
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  }
  // The phone's hall, whole. The state and the chats' activity are asked for at the same time as a page starts: one read.
  let hallRead: Promise<HallState> | null = null;
  const readHall = (): Promise<HallState> =>
    (hallRead ??= route<HallState>(`state?hall=${encodeURIComponent(pickedHall())}`)
      .then((h) => (noteOffstage(h), h))
      .finally(() => (hallRead = null)));
  /** Something made in the phone's hall, as the window's call answers it: the feature, once the state has it. */
  async function madeInHall(make: () => Promise<(s: State) => Feature | undefined>): Promise<Result<Feature>> {
    try {
      const find = await make();
      hallRead = null; // a read from before it was made does not have it
      const { state } = await readHall();
      const f = find(state);
      emit("state", state);
      return f ? { ok: true, value: f } : { ok: false, error: "It was made, but is not in this hall." };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
  const inPhoneHall = {
    getState: async () => (await readHall()).state,
    chatActivity: async () => (await readHall()).activity,
    createStandaloneChat: (_agent?: Agent) =>
      madeInHall(async () => {
        const { chatId } = await route<{ chatId: string }>("chats/new", { hall: shownHall() });
        return (s) => s.features.find((f) => s.chats.some((c) => c.id === chatId && c.featureId === f.id));
      }),
    createFeature: ({ repos = [], text, size }: NewFeature) =>
      madeInHall(async () => {
        const { featureId } = await route<{ featureId: string }>("features/new", { repos, text, size, hall: shownHall() });
        return (s) => s.features.find((f) => f.id === featureId);
      }),
  };

  // The state: read again once the feed says it changed (several changes in a row: one read after the last).
  let reading = false;
  let readAgain = false;
  async function readState(): Promise<void> {
    if (reading) {
      readAgain = true;
      return;
    }
    reading = true;
    try {
      emit("state", phone ? await inPhoneHall.getState() : ((await call("state:get", [])) as State));
    } catch {
      // The next change, or the next poll, tries again.
    }
    reading = false;
    if (readAgain) {
      readAgain = false;
      void readState();
    }
  }
  // The feed: a long poll from a cursor. A first poll, a restart of the app or a missed stretch answers `reset`:
  // the state is read again and open chats load their transcripts again (as on a peer).
  async function follow(): Promise<void> {
    let since = -1;
    let first = true;
    let gone = 0;
    for (;;) {
      let j: { seq: number; events: { kind?: string; chatId?: string; event?: unknown; line?: string; channel?: string; args?: unknown[] }[]; reset?: boolean };
      try {
        const r = await fetch(`../api/events?since=${since}`);
        if (r.status === 401) return toPairing();
        // Another instance on the radio that is no longer on it (404 three times running): back to the paired one's
        // layout, whose switcher lists it with why.
        if (r.status === 404 && onPeer && ++gone >= 3) return location.replace(`../../../${layout}/`);
        if (!r.ok) throw new Error(r.statusText);
        gone = 0;
        j = await r.json();
      } catch {
        // Away (the tablet slept, the app restarts): try again in a moment.
        await new Promise((res) => setTimeout(res, 3000));
        continue;
      }
      since = j.seq;
      let state = false;
      for (const ev of j.events) {
        if (ev.kind === "chat" && typeof ev.chatId === "string") emit("chat", ev.chatId, ev.event);
        else if (ev.kind === "state") state = true;
        else if (ev.kind === "page" && !onPeer && (ev as { what?: { look?: { scheme: string; theme: string } } }).what?.look) {
          // The desktop's look changed (here or elsewhere): worn at once. Known before main.tsx applies it, so it posts nothing back.
          look = (ev as { what: { look: { scheme: string; theme: string } } }).what.look;
          emit("app:look", look);
        }
        else if (ev.kind === "updateLog" && typeof ev.line === "string") emit("app:updateLog", ev.line);
        else if (ev.kind === "window" && typeof ev.channel === "string") emit(ev.channel, ...(Array.isArray(ev.args) ? ev.args : []));
      }
      if (j.reset && !first) emit("remote:reset");
      if (state || (j.reset && !first)) void readState();
      first = false;
    }
  }

  // Files picked here are files on the tablet: they travel as their bytes. The picker answers names standing for
  // them (a path means nothing on the other machine), which attachFiles turns into the bytes.
  const picked = new Map<string, File>();
  let pickedSeq = 0;
  const PICKED = "picked-on-this-device:";
  function pickFiles(): Promise<string[]> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.onchange = () => {
        resolve(
          [...(input.files ?? [])].map((f) => {
            const key = `${PICKED}${++pickedSeq}/${f.name}`;
            picked.set(key, f);
            return key;
          }),
        );
      };
      input.oncancel = () => resolve([]);
      input.click();
    });
  }
  async function attachFiles(chatId: string, files: { name: string; path?: string; data?: Uint8Array }[]) {
    const out = await Promise.all(
      files.map(async (f) => {
        const file = f.path ? picked.get(f.path) : undefined;
        if (f.path) picked.delete(f.path);
        return file ? { name: f.name || file.name, data: new Uint8Array(await file.arrayBuffer()) } : f;
      }),
    );
    return call("chat:attach", [chatId, out]);
  }

  // The app's own update: Offstage's (it waits until no agent works, then restarts the app), then this page
  // reloads once the app is back, as a new version. It only returns when it failed, as the window's call does: also
  // when that shows after the restart (Windows puts the old version back, see core/updater.ts).
  async function update() {
    const r = await fetch("../api/update", { method: "POST", headers, body: "{}" });
    if (!r.ok) return { ok: false as const, error: ((await r.json().catch(() => ({}))) as { error?: string }).error || r.statusText };
    let gone = false;
    for (;;) {
      await new Promise((res) => setTimeout(res, 2000));
      let j: { run?: { state?: string; error?: string } | null } | null = null;
      try {
        const s = await fetch("../api/update");
        if (s.ok) j = await s.json();
      } catch {}
      if (!j) gone = true;
      else if (j.run?.state === "failed") return { ok: false as const, error: j.run.error ?? "The update failed." };
      else if (gone || !j.run) {
        location.reload();
        return new Promise<never>(() => {}); // the button says it is updating until the new page is there
      }
    }
  }

  // The instances on that machine's radio station: the switcher (top left) moves between them, each in its own
  // layout's page, shown through the instance this device is paired with (peer/<id>/; core/remote.ts).
  let peerBase = "";
  async function radioStatus(): Promise<RadioStatus> {
    const r = await fetch("../api/peers");
    if (!r.ok) throw new Error(r.statusText);
    const j = (await r.json()) as { base: string; current: string | null; label: string; radio?: boolean; peers: { id: string; label: string; host: string; state: RadioStatus["peers"][number]["state"] }[] };
    peerBase = j.base;
    const on = j.radio !== false;
    return {
      enabled: on,
      hasStation: on,
      on,
      label: j.label,
      listening: true,
      selected: j.current,
      peers: j.peers.map((p) => ({ id: p.id, name: p.host, label: p.label, address: p.host, port: 0, source: "manual" as const, state: p.state })),
      failures: [],
      connections: [],
    };
  }
  /** Another instance, in the same layout (null: the one this device is paired with): a new page, so this never returns. */
  function radioSelect(id: string | null): Promise<RadioStatus> {
    location.assign(instanceAddress(layout, peerBase, id));
    return new Promise(() => {});
  }

  const none = () => () => {};
  const api = {
    ...invokers,
    ...(phone ? inPhoneHall : {}),
    radioStatus,
    radioSelect,
    radioPeerLook: () => Promise.resolve(null),
    browser: true,
    onStateChanged: on("state"),
    onChatEvent: on("chat"),
    onRemoteReset: on("remote:reset"),
    // Lost: the feed keeps trying (and an unpaired device goes to pairing), so nothing is ever lost here.
    onRemoteLost: none,
    onUpdateLog: on("app:updateLog"),
    onUpdateRun: on("app:updateRun"),
    onTodoListChanged: on("todolist:changed"),
    onReleaseNews: on("release:news"),
    onAutoArchived: on("feature:autoArchived"),
    onRevision: on("feature:revision"),
    onSupervisorNews: on("supervisor:news"),
    onPlanningNew: on("planning:new"),
    onAutopilotNews: on("autopilot:news"),
    onTuningChanged: on("tuning:changed"),
    onAuditionsChanged: on("auditions:changed"),
    onAutomationsChanged: on("automations:changed"),
    onPauseChanged: on("pause:changed"),
    onCodaFinished: on("coda:finished"),
    onLessonsChanged: on("lessons:changed"),
    onOverlapsChanged: on("overlaps:changed"),
    onLinerNotes: (listener: (e: null) => void) => on("linernotes:changed")(() => listener(null)),
    // That machine's own: its halls, menu, terminals.
    onHallsChanged: none,
    onMenuCommand: none,
    onSpeechProgress: none,
    onTermData: none,
    onTerminalsChanged: none,
    terminals: async () => [],
    terminalFont: async () => undefined,
    apps: async () => [],
    termWrite: () => {},
    termResize: () => {},
    reportWatching: () => {},
    // The Stream Deck is that machine's, and shows what its own window does.
    reportDeck: () => {},
    reportSeen: () => {},
    onDeckChanged: none,
    // The desktop's look is the desktop's own: Settings here sets it there (POST api/look, as Offstage's 🎨 Look does)
    // and the feed brings every change back (`page` notices below).
    onLook: on("app:look"),
    setTheme: (theme: string) => void postLook({ scheme: look.scheme, theme }),
    setColorScheme: (scheme: string) => void postLook({ scheme, theme: look.theme }),
    logRendererError: (text: string) => console.error(text),
    focusWindow: () => window.focus(),
    setBadge: (count: number) => {
      const nav = navigator as Navigator & { setAppBadge?(n: number): Promise<void>; clearAppBadge?(): Promise<void> };
      void (count ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => {});
    },
    pickFiles,
    pathForFile: () => "",
    attachFiles,
    openUrl: async (url: string) => {
      if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
    },
    update,
  };
  window.superconductor = api as unknown as SuperconductorApi;
  document.documentElement.classList.add("browser", ...(phone ? ["phone"] : []));
  longPressMenus();
  void follow();
}

/**
 * A long press opens the context menu, as a right-click does (Safari on a touch screen sends no contextmenu of its
 * own): a contextmenu event where the finger is. Where nothing takes it (plain text), the system's selection goes
 * on; where something does, the tap that ends the press is not a click too. Text fields keep the system's menu.
 */
function longPressMenus(): void {
  const HOLD_MS = 500;
  const SLOP = 10;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let at = { x: 0, y: 0 };
  let opened = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  document.addEventListener(
    "touchstart",
    (e) => {
      cancel();
      opened = false;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target as Element | null;
      if (!target || target.closest("input, textarea, select, [contenteditable]")) return;
      at = { x: t.clientX, y: t.clientY };
      timer = setTimeout(() => {
        timer = undefined;
        const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, button: 2, buttons: 2 });
        // Taken (a handler called preventDefault): the menu is open.
        opened = !target.dispatchEvent(menu);
      }, HOLD_MS);
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      const t = e.touches[0];
      if (timer && t && Math.hypot(t.clientX - at.x, t.clientY - at.y) > SLOP) cancel();
    },
    { passive: true },
  );
  document.addEventListener(
    "touchend",
    (e) => {
      cancel();
      if (opened) e.preventDefault();
      opened = false;
    },
    { passive: false },
  );
  document.addEventListener("touchcancel", cancel, { passive: true });
  // A real one (a trackpad's secondary click, or a system that sends its own): ours is not needed.
  document.addEventListener("contextmenu", (e) => e.isTrusted && cancel(), true);
}

/**
 * The desktop's colour scheme and Light / Dark choice (the server put it in a meta tag, known ids only): the page
 * starts in it, as Offstage does. Written where prefs.ts reads it, before main.tsx applies it.
 */
function deskLook(): { scheme: string; theme: string } {
  const [scheme, theme] = (document.querySelector('meta[name="superconductor-look"]')?.getAttribute("content") ?? "").split(" ");
  try {
    if (scheme) localStorage.setItem("superconductor-color-scheme", scheme);
    if (theme) localStorage.setItem("superconductor-theme", theme);
  } catch {}
  return { scheme: scheme || "ember", theme: theme || "system" };
}

// Bytes travel as base64 inside JSON, as the radio packs them (core/radio.ts packBytes / unpackBytes).
function packBytes(v: unknown): unknown {
  if (v instanceof Uint8Array) {
    let s = "";
    for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000));
    return { $bytes: btoa(s) };
  }
  if (Array.isArray(v)) return v.map(packBytes);
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, packBytes(x)]));
  return v;
}
function unpackBytes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unpackBytes);
  if (isPlain(v)) {
    if (typeof v.$bytes === "string" && Object.keys(v).length === 1) return Uint8Array.from(atob(v.$bytes), (c) => c.charCodeAt(0));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpackBytes(x)]));
  }
  return v;
}
function isPlain(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
