// The Stream Decks attached (on USB, or the one on screen): each shows a page of the same keys (shared/deck.ts), and
// its presses are carried out here. The windows only draw frames and pass input on (src/main/deckwindows.ts), so a deck
// of plastic and the one on screen behave alike. Without Electron, so it can be tested.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type DeckDo,
  type DeckFeature,
  type DeckFrame,
  type DeckInput,
  type DeckKey,
  type DeckModelId,
  type DeckSettings,
  type DeckSlots,
  type DeckView,
  type DeckWorld,
  clearSlot,
  deckModel,
  goBack,
  goTo,
  HOME,
  isDeckModel,
  moveSlot,
  nextOf,
  openFeature,
  pageGround,
  placeBefore,
  putOnSlot,
  SLOTS_MAX,
  stepOf,
  tidySlots,
  tintOf,
} from "../../shared/deck.ts";
import { choose } from "../../shared/deckitems.ts";
import { freshNow, readSeen, type SeenTallies, seeTallies } from "../../shared/deckfresh.ts";
import { type DeckNow, deckNow, slideBy, turnPage } from "../../shared/deckpages.ts";
import { type DeckInUse, type DeckSetups, DIALS_VIEW, inUse, NO_SETUPS, partAt, readSetups, setupFor, stripRoom } from "../../shared/decksetup.ts";
import { readLooks, withLooks } from "../../shared/instruments.ts";

export const HOLD_MS = 500;
/** What was pressed once waits this long for the second press; one sooner than a hand means it (a bounce) does not count. */
export const ARM_MS = 3_000;
export const BOUNCE_MS = 350;
/** A question must have been on the deck this long before a press answers it: one that just took another's place is not. */
export const ASK_SHOWN_MS = 600;
const PICK_MS = 20_000;
/** Until the window says so itself, a feature just opened from the deck counts as open this long. */
const OPENING_MS = 4_000;
const LIGHTS = [30, 60, 100];

type Saved = {
  settings: DeckSettings;
  slots: DeckSlots;
  /** The parking lot. */
  off: string[];
  setups: DeckSetups;
  /** The orchestra the decks and the window's left pane are on (none: all of them), and in each its own places for its features. */
  orchestra?: string;
  places: [string, DeckSlots][];
  /** What each model's strip shows, where that is not the dials. */
  strips: Partial<Record<DeckModelId, string>>;
  /** The counts last seen of the screens that call for you when theirs goes up. */
  seen: SeenTallies;
};
const FRESH: Saved = { settings: { usb: false, auto: true, brightness: 70, model: "plus-xl", onTop: true, looks: [] }, slots: [], off: [], setups: NO_SETUPS, places: [], strips: {}, seen: {} };
const PLACES_MAX = 100;

function readSlots(raw: unknown): DeckSlots {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).slice(0, SLOTS_MAX).map((x) => (typeof x === "string" && x && !seen.has(x) ? (seen.add(x), x) : null));
}

/** deck.json as it should be, whatever is in it. */
export function readSaved(raw: unknown): Saved {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const s = (o.settings && typeof o.settings === "object" ? o.settings : {}) as Partial<DeckSettings>;
  const strips = o.strips && typeof o.strips === "object" ? Object.entries(o.strips).filter(([m, v]) => isDeckModel(m) && typeof v === "string") : [];
  return {
    settings: {
      usb: s.usb === true,
      auto: s.auto !== false,
      brightness: typeof s.brightness === "number" && s.brightness >= 5 && s.brightness <= 100 ? Math.round(s.brightness) : FRESH.settings.brightness,
      model: isDeckModel(s.model) ? s.model : FRESH.settings.model,
      onTop: s.onTop !== false,
      looks: readLooks(s.looks),
    },
    slots: readSlots(o.slots),
    off: (Array.isArray(o.off) ? o.off : []).filter((x): x is string => typeof x === "string"),
    setups: readSetups(o.setups),
    ...(typeof o.orchestra === "string" && o.orchestra ? { orchestra: o.orchestra } : {}),
    places: (Array.isArray(o.places) ? o.places : []).slice(0, PLACES_MAX).flatMap((x) => (Array.isArray(x) && typeof x[0] === "string" && x[0] ? [[x[0], readSlots(x[1])] as [string, DeckSlots]] : [])),
    strips: Object.fromEntries(strips),
    seen: readSeen(o.seen),
  };
}

type Press = { key: DeckKey; timer?: ReturnType<typeof setTimeout>; held?: boolean };
type Session = {
  id: string;
  model: DeckModelId;
  send: (f: DeckFrame) => void;
  view: DeckView;
  now?: DeckNow;
  sent?: string;
  pressed: Map<string, Press>;
  armedAt?: number;
  timer?: ReturnType<typeof setTimeout>;
  /** The question on it, whether it may be allowed there, and since when both are so. */
  ask?: { id: string; allow: boolean; at: number };
};

export type DeckDeps = {
  /** What is known now. Asked for at every refresh. */
  world(): DeckWorld;
  /** Does what is not the deck's own (opening a feature, a command for the window, an answer…). */
  run(d: DeckDo, deck: string): void;
  /** The settings or the keys changed (Configure shows them). */
  changed?(): void;
  failed?(what: string, e: unknown): void;
};

export class Decks {
  private file: string;
  private deps: DeckDeps;
  private saved: Saved;
  private sessions = new Map<string, Session>();
  private locked = false;
  private later?: ReturnType<typeof setTimeout>;
  private opening?: { id: string; at: number; from?: string };

  constructor(file: string, deps: DeckDeps) {
    this.file = file;
    this.deps = deps;
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // None yet, or not readable: a fresh one.
    }
    this.saved = readSaved(raw);
  }

  get settings(): DeckSettings {
    return this.saved.settings;
  }
  /** Every feature's place, whichever orchestra is shown. */
  get slots(): DeckSlots {
    return this.saved.slots;
  }
  get orchestra(): string | undefined {
    return this.saved.orchestra;
  }
  /** The places on the keys now: the shown orchestra's own. */
  private get here(): DeckSlots {
    const o = this.saved.orchestra;
    return o === undefined ? this.saved.slots : (this.saved.places.find(([name]) => name === o)?.[1] ?? []);
  }
  private useOf(s: Session): DeckInUse {
    return inUse(deckModel(s.model), setupFor(this.saved.setups, s.model));
  }
  get setups(): DeckSetups {
    return this.saved.setups;
  }
  /** What is on the keys, the dials and the strip was changed: on the decks at once. */
  setSetups(raw: unknown): void {
    this.save({ setups: readSetups(raw) });
    this.refresh();
  }
  /** Shows a page on every deck of a model, and one of the strip's views: what is being set up is seen at once. */
  showPage(model: DeckModelId, page: string, strip?: string): void {
    if (strip !== undefined) this.setStrip(model, strip);
    for (const s of this.sessions.values()) if (s.model === model && !this.locked) this.setView(s, { page, at: 0 });
  }
  /** Whether any deck is attached: while none is, nothing is asked for or worked out. */
  get active(): boolean {
    return this.sessions.size > 0;
  }

  /** Somebody may be looking at one: what only a deck shows is worth finding out. */
  get awake(): boolean {
    return this.active && !this.locked;
  }

  private save(change: Partial<Saved>): void {
    this.saved = { ...this.saved, ...change };
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, `${JSON.stringify(this.saved, null, 2)}\n`);
      renameSync(`${this.file}.tmp`, this.file);
    } catch (e) {
      this.deps.failed?.("deck.json could not be written", e);
    }
    this.deps.changed?.();
  }

  set(change: Partial<DeckSettings>): void {
    this.save({ settings: readSaved({ settings: { ...this.saved.settings, ...change } }).settings });
    this.refresh();
  }
  /** Every key is dealt out again: features first, in the order they were made. */
  dealAgain(): void {
    this.save({ slots: tidySlots([], this.deps.world().features, true, []), off: [], places: [] });
    this.refresh();
  }

  attach(id: string, model: DeckModelId, send: (f: DeckFrame) => void): void {
    this.detach(id);
    this.sessions.set(id, { id, model, send, view: HOME, pressed: new Map() });
    this.refresh();
  }
  detach(id: string): void {
    const s = this.sessions.get(id);
    if (!s) return;
    this.letGo(s);
    clearTimeout(s.timer);
    this.sessions.delete(id);
  }

  /** The screen was locked: the keys go dark and do nothing, or whoever passes could read and press them. */
  lock(on: boolean): void {
    this.locked = on;
    for (const s of this.sessions.values()) {
      if (on) this.letGo(s);
      s.view = HOME;
      s.sent = undefined;
    }
    this.refresh();
  }

  /** Everything is drawn afresh (the deck may have lost its pictures while the machine slept). */
  redraw(): void {
    if (this.locked) return;
    this.lock(true);
    this.lock(false);
  }

  /** Soon: something the keys show may have changed (many such at once make one refresh). */
  soon(): void {
    if (!this.active || this.later) return;
    this.later = setTimeout(() => {
      this.later = undefined;
      this.refresh();
    }, 120);
  }

  refresh(): void {
    if (!this.active) return;
    this.see();
    const w = this.world();
    // One not seen before has got its instrument: it keeps it.
    if (w.looks && w.looks !== this.settings.looks) this.save({ settings: { ...this.settings, looks: [...w.looks] } });
    const { slots, off, places } = this.tidied(w.features);
    if (JSON.stringify([slots, places]) !== JSON.stringify([this.saved.slots, this.saved.places])) this.save({ slots, places, off: off.filter((id) => w.features.some((f) => f.id === id)) });
    for (const s of this.sessions.values()) this.show(s, w);
  }

  /** What went up while the screen was locked is news from when it is unlocked: nobody was there to see it. */
  private see(): void {
    const report = this.locked ? null : this.deps.world().report;
    // A peer's counts are not this machine's.
    if (!report?.tallies || report.peer) return;
    const seen = seeTallies(this.saved.seen, report.tallies, Date.now());
    if (seen !== this.saved.seen) this.save({ seen });
  }

  /** The places, once features came and went; and the shown orchestra's own, begun from the order they have among all. */
  private tidied(features: DeckFeature[]): Pick<Saved, "slots" | "off" | "places"> {
    const { auto } = this.settings;
    const was = this.saved;
    const slots = tidySlots(was.slots, features, auto, was.off);
    const of = (name: string) => features.filter((f) => !f.line || f.line === name);
    const at = this.saved.orchestra;
    const places = at === undefined || was.places.some(([name]) => name === at) ? was.places : [...was.places, [at, slots.filter((id) => id && of(at).some((f) => f.id === id))] as [string, DeckSlots]];
    // An orchestra with nothing live in it keeps no places (its next feature begins them again).
    return { slots, off: was.off, places: places.flatMap(([name, s]) => (name === at || features.some((f) => f.line === name) ? [[name, tidySlots(s, of(name), auto, was.off)] as [string, DeckSlots]] : [])).slice(-PLACES_MAX) };
  }

  /** What is known, with a feature just opened from a deck as the open one until the window says so. */
  private world(): DeckWorld {
    const base = this.deps.world();
    const at = this.saved.orchestra;
    // The one shown stays, also when its last feature ended.
    const orchestras = [...new Set([...base.features.flatMap((f) => (f.line ? [f.line] : [])), ...(at === undefined ? [] : [at])])].sort((a, b) => a.localeCompare(b));
    const w: DeckWorld = { ...base, orchestras, looks: withLooks(this.settings.looks, orchestras), parked: this.saved.off, fresh: base.report?.peer ? {} : freshNow(this.saved.seen, Date.now()), ...(at === undefined ? {} : { orchestra: at }) };
    const o = this.opening;
    if (!o) return w;
    const now = openFeature(w)?.id;
    // It is open, or the user went to another meanwhile, or it never came. None open: the window is on its way there.
    if (now === o.id || (now !== undefined && now !== o.from) || Date.now() - o.at > OPENING_MS) {
      this.opening = undefined;
      return w;
    }
    // No chat: what needs the window to show a request (Allow) waits for the window's own word.
    return { ...w, report: { ...w.report, screen: "feature", feature: o.id, scope: "feature", tab: "chat", chat: undefined } };
  }

  private show(s: Session, w: DeckWorld): void {
    const m = deckModel(s.model);
    const own = setupFor(this.saved.setups, s.model);
    const strip = this.saved.strips[s.model];
    let now = deckNow(w, this.here, s.view, m, own, strip);
    const ask = now.view.page === "answer" ? openFeature(w)?.ask?.id : undefined;
    // The dial's frame was on an answer to another question.
    if (now.view.cursor !== undefined && ask !== s.ask?.id) now = deckNow(w, this.here, { ...now.view, cursor: undefined }, m, own, strip);
    s.now = now;
    s.view = now.view;
    const allow = now.answers.some((k) => k.tap?.do === "allow" && k.tap.allow);
    if (ask !== s.ask?.id || allow !== s.ask?.allow) s.ask = ask ? { id: ask, allow, at: Date.now() } : undefined;
    const frame: DeckFrame = this.locked
      ? { model: s.model, ground: "#000000", keys: now.keys.map(() => ({ face: { t: "blank" } })), dials: [], strip: now.strip.length ? [{ face: { t: "read", text: "" }, wide: stripRoom(m) }] : [], brightness: this.settings.brightness }
      : { model: s.model, ground: pageGround(now.view.page, tintOf(w)), keys: now.keys.map((k) => ({ face: k.face, ...(k.tip ? { tip: k.tip } : {}) })), dials: now.dials.map((d) => d.face), strip: now.strip.map((p) => ({ face: p.face, wide: p.wide })), brightness: this.settings.brightness };
    const text = JSON.stringify(frame);
    if (text === s.sent) return;
    s.sent = text;
    s.send(frame);
  }

  private setView(s: Session, view: DeckView, forMs?: number): void {
    s.view = view;
    clearTimeout(s.timer);
    // Something half done (a first press, a picked-up feature) is dropped after a while.
    if (forMs) s.timer = setTimeout(() => this.setView(s, { ...s.view, armed: undefined, moving: undefined }), forMs);
    this.show(s, this.world());
  }

  /** Whatever is held down is let go: a dictation ends, a hold does nothing. */
  private letGo(s: Session): void {
    for (const p of s.pressed.values()) {
      clearTimeout(p.timer);
      if (p.key.up) this.do(s, p.key.up);
    }
    s.pressed.clear();
  }

  input(id: string, e: DeckInput): void {
    const s = this.sessions.get(id);
    if (!s?.now || this.locked) return;
    if (e.t === "page") return this.do(s, { do: "turn", by: e.by });
    // The + and the + XL: what the touch-screen shows; one with a single view turns the page.
    if (e.t === "swipe") return this.do(s, s.now.views.length > 1 ? { do: "stripView", by: e.by } : { do: "turn", by: e.by });
    if (e.t === "drag") return this.drag(s, e.from, e.to);
    if (e.t === "strip") return this.touch(s, e.at);
    if (e.t === "dial") {
      const d = s.now.dials[e.dial];
      const what = e.by < 0 ? d?.left : d?.right;
      // One step per event for pages and features (a quick turn sends several at once), as many as turned for the rest.
      if (what) for (let i = 0; i < Math.min(Math.abs(e.by), 5); i++) this.do(s, what);
      return;
    }
    const name = "dial" in e ? `d${e.dial}` : `k${e.key}`;
    if (e.t === "cancel") {
      const p = s.pressed.get(name);
      clearTimeout(p?.timer);
      if (p?.key.up) this.do(s, p.key.up);
      s.pressed.delete(name);
      return;
    }
    if (e.t === "down" || e.t === "dialDown") {
      const key: DeckKey | undefined = "dial" in e ? s.now.dials[e.dial] && { face: { t: "blank" }, tap: s.now.dials[e.dial].tap, up: s.now.dials[e.dial].up } : s.now.keys[e.key];
      if (!key) return;
      // Its release never came (a deck unplugged, a window that lost the mouse): this is a new press.
      clearTimeout(s.pressed.get(name)?.timer);
      const p: Press = { key };
      s.pressed.set(name, p);
      const hold = key.hold;
      if (hold) {
        p.timer = setTimeout(() => {
          p.held = true;
          this.do(s, hold);
        }, HOLD_MS);
      } else if (key.tap) this.do(s, key.tap);
      return;
    }
    const p = s.pressed.get(name);
    if (!p) return;
    s.pressed.delete(name);
    clearTimeout(p.timer);
    if (p.key.up) this.do(s, p.key.up);
    else if (p.key.hold && !p.held && p.key.tap) this.do(s, p.key.tap);
  }

  /** On the deck on screen: a feature dragged to another key. */
  private drag(s: Session, from: number, to: number): void {
    const [a, b] = [s.now?.keys[from]?.slot, s.now?.keys[to]?.slot];
    if (a === undefined || b === undefined) return;
    s.view = { ...s.view, moving: undefined };
    this.move(a, b);
  }

  /** The strip was touched: what is there acts, or the dial it names is pressed. */
  private touch(s: Session, at: number): void {
    const parts = s.now?.strip ?? [];
    const room = parts.reduce((n, p) => n + p.wide, 0);
    const here = Math.min(room - 1, Math.max(0, Math.floor(at * room)));
    const i = parts.findIndex((p, k) => here < partAt(parts, k) + p.wide);
    const p = parts[i];
    if (!p) return;
    if (p.face.t !== "dial") return p.tap && this.do(s, p.tap);
    const dials = s.now?.dials.length ?? 0;
    const dial = Math.min(dials - 1, Math.floor(at * dials));
    this.input(s.id, { t: "dialDown", dial });
    this.input(s.id, { t: "dialUp", dial });
  }

  /** Two places change: the shown orchestra's own, the others stay as they are. */
  private move(from: number, to: number): void {
    const slots = moveSlot(this.here, from, to);
    const at = this.saved.orchestra;
    this.save(at === undefined ? { slots } : { places: this.saved.places.map(([name, s]) => [name, name === at ? slots : s]) });
    this.refresh();
  }
  /** Gives a feature a key again: where it was put, and the first free one everywhere else. */
  private put(id: string, slot?: number): void {
    const f = this.deps.world().features.find((x) => x.id === id);
    if (!f) return;
    const at = this.saved.orchestra;
    const on = (name: string | undefined, s: DeckSlots) => (name !== undefined && f.line && f.line !== name ? s : putOnSlot(s, id, name === at ? slot : undefined));
    this.save({ slots: on(undefined, this.saved.slots), places: this.saved.places.map(([name, s]) => [name, on(name, s)]), off: this.saved.off.filter((x) => x !== id) });
    this.refresh();
  }
  /** Off every key and remembered, or it would take a free one again at once. */
  private park(id: string): void {
    this.save({ slots: clearSlot(this.saved.slots, id), places: this.saved.places.map(([name, s]) => [name, clearSlot(s, id)]), off: [...this.saved.off.filter((x) => x !== id), id] });
    this.refresh();
  }
  /** The orchestra shown, on every deck and in the window's left pane (none: all of them). `by`: the deck its key was pressed on. */
  setOrchestra(name: string | undefined, by?: Session): void {
    const orchestra = name || undefined;
    if (orchestra === this.saved.orchestra) return;
    this.save({ orchestra });
    // The keys are others: what was half done on them is dropped, and where it was pressed they are shown.
    for (const x of this.sessions.values()) if (x === by || x.view.page === "home" || x.view.page === "off") x.view = x.view.page === "off" ? { page: "off", at: 0 } : HOME;
      // The way back leads to the same page, from its beginning.
      else if (x.view.from) x.view = { ...x.view, from: { page: x.view.from.page, at: 0 } };
    this.refresh();
  }
  private setStrip(model: DeckModelId, view: string): void {
    const { [model]: was, ...rest } = this.saved.strips;
    if ((was ?? DIALS_VIEW) === view) return;
    this.save({ strips: view === DIALS_VIEW ? rest : { ...rest, [model]: view } });
    this.refresh();
  }

  private do(s: Session, d: DeckDo): void {
    const v: DeckView = { ...s.view, armed: undefined };
    switch (d.do) {
      case "page": {
        // Read whole in the window, answered here.
        const f = d.page === "answer" ? openFeature(this.world()) : undefined;
        if (f?.ask) this.deps.run({ do: "open", id: f.id, chat: f.ask.chat }, s.id);
        // The window shows them too, with what they print.
        if (d.page === "programs") this.deps.run({ do: "window", command: "deckTab:run", show: true }, s.id);
        return this.setView(s, goTo(v, d.page, d.at));
      }
      case "back":
        return this.setView(s, goBack(v));
      case "turn": {
        if (!s.now) return;
        const { slide: _s, ...still } = v;
        const to = turnPage(s.now, this.useOf(s), d.by);
        return this.setView(s, { ...still, ...to }, v.moving !== undefined ? PICK_MS : undefined);
      }
      case "slide":
        // Something picked up stays so: it may go to a place that is out of view.
        return v.page === "home" ? this.setView(s, slideBy(v, this.useOf(s), s.now?.shelf ?? this.here, d.by), v.moving !== undefined ? PICK_MS : undefined) : undefined;
      case "stripView": {
        const views = s.now?.views ?? [];
        const here = Math.max(0, views.indexOf(s.now?.stripView ?? ""));
        const to = d.to ?? views[(((here + (d.by ?? 1)) % views.length) + views.length) % views.length];
        return to === undefined ? undefined : this.setStrip(s.model, to);
      }
      case "orchestra": {
        const all = this.world().orchestras ?? [];
        return this.setOrchestra(all[this.saved.orchestra === undefined ? 0 : all.indexOf(this.saved.orchestra) + 1], s);
      }
      case "cursor": {
        const n = s.now?.answers.length ?? 0;
        if (!n) return;
        const cursor = v.cursor === undefined ? (d.by > 0 ? 0 : n - 1) : (((v.cursor + d.by) % n) + n) % n;
        // It may be on another of the page's pages.
        for (let i = 0; i < (s.now?.pages ?? 1); i++) {
          this.setView(s, { ...v, cursor, at: (v.at + i) % (s.now?.pages ?? 1) });
          if (s.now?.keys.some((k) => k.answer === cursor)) return;
        }
        return;
      }
      case "cursorPress": {
        const what = v.cursor === undefined ? undefined : s.now?.answers[v.cursor]?.tap;
        return what && this.do(s, what);
      }
      case "pick":
        return this.setView(s, { ...v, moving: d.slot }, PICK_MS);
      case "drop": {
        const from = s.view.moving;
        s.view = { ...v, moving: undefined };
        clearTimeout(s.timer);
        return from === undefined ? this.refresh() : this.move(from, d.slot);
      }
      case "arm": {
        const armed = s.view.armed === d.what;
        if (armed && Date.now() - (s.armedAt ?? 0) < BOUNCE_MS) return;
        if (armed) {
          this.setView(s, v);
          return this.do(s, d.then);
        }
        s.armedAt = Date.now();
        return this.setView(s, { ...v, armed: d.what }, ARM_MS);
      }
      case "choose":
      case "chosen": {
        const ask = openFeature(this.world())?.ask;
        if (ask?.kind !== "question" || ask.id !== d.ask || !this.askShown(s, d.ask)) return;
        const r = choose(ask, v, d.question, d.do === "choose" ? d.option : undefined);
        if ("view" in r) return this.setView(s, r.view);
        this.deps.run({ do: "answer", chat: ask.chat, ask: ask.id, answers: r.answers }, s.id);
        return this.setView(s, placeBefore(v));
      }
      case "allow":
        if (!this.askShown(s, d.ask)) return;
        this.deps.run(d, s.id);
        return this.setView(s, placeBefore(v));
      case "put":
        return this.put(d.id, d.slot);
      case "takeOff":
        // Out of sight: the page about it goes too.
        if (s.view.page !== "home") s.view = s.view.from ?? HOME;
        return this.park(d.id);
      case "brightness": {
        const now = this.settings.brightness;
        return this.set({ brightness: d.by ? Math.max(10, Math.min(100, now + d.by)) : (LIGHTS.find((x) => x > now) ?? LIGHTS[0]) });
      }
      case "next":
      case "step": {
        const w = this.world();
        const f = d.do === "next" ? nextOf(w) : stepOf(w, this.here, d.by);
        // The dial goes along the keys, and they stay in view while it does.
        return f ? this.open(s, { do: "open", id: f.id, ...(f.wantsChat ? { chat: f.wantsChat } : {}) }, d.do === "step") : undefined;
      }
      case "open":
        return this.open(s, d);
      default:
        this.deps.run(d, s.id);
        // A first press waiting for its second is over: another key was pressed.
        if (s.view.armed) this.setView(s, v);
    }
  }

  /** Opens a feature in the window, and its page on this deck. `stay`: the deck keeps the page it is on, where that is not about another feature. */
  private open(s: Session, d: Extract<DeckDo, { do: "open" }>, stay = false): void {
    const was = openFeature(this.world())?.id;
    const from = openFeature(this.deps.world())?.id;
    this.opening = { id: d.id, at: Date.now(), ...(from ? { from } : {}) };
    this.deps.run(d, s.id);
    const { armed: _a, ...still } = s.view;
    // To read in the window what is answered here: the answers stay.
    const keep = stay ? s.view.page !== "answer" : s.view.page === "answer" && was === d.id;
    this.setView(s, keep ? still : goTo(s.view, "feature"));
    for (const other of this.sessions.values()) if (other !== s) this.show(other, this.world());
  }

  /** The question a press answers has been on this deck long enough to have been read there. */
  private askShown(s: Session, ask: string): boolean {
    return s.ask?.id === ask && Date.now() - s.ask.at >= ASK_SHOWN_MS;
  }
}
