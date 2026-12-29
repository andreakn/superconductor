// The Stream Decks attached (on USB, or the one on screen): each shows a page of the same keys (shared/deck.ts), and
// its presses are carried out here. The windows only draw frames and pass input on (src/main/deckwindows.ts), so a deck
// of plastic and the one on screen behave alike. Without Electron, so it can be tested.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type DeckDo,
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
  HOME,
  isDeckModel,
  moveSlot,
  nextOf,
  openFeature,
  putOnSlot,
  SLOTS_MAX,
  stepOf,
  tidySlots,
} from "../../shared/deck.ts";
import { choose } from "../../shared/deckitems.ts";
import { type DeckNow, deckNow, turnPage } from "../../shared/deckpages.ts";
import { type DeckSetups, inUse, NO_SETUPS, partAt, readSetups, setupFor, stripRoom } from "../../shared/decksetup.ts";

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

type Saved = { settings: DeckSettings; slots: DeckSlots; off: string[]; setups: DeckSetups };
const FRESH: Saved = { settings: { usb: false, auto: true, brightness: 70, model: "plus-xl", onTop: true }, slots: [], off: [], setups: NO_SETUPS };

/** deck.json as it should be, whatever is in it. */
export function readSaved(raw: unknown): Saved {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const s = (o.settings && typeof o.settings === "object" ? o.settings : {}) as Partial<DeckSettings>;
  const seen = new Set<string>();
  const slots = (Array.isArray(o.slots) ? o.slots : []).slice(0, SLOTS_MAX).map((x) => (typeof x === "string" && x && !seen.has(x) ? (seen.add(x), x) : null));
  return {
    settings: {
      usb: s.usb === true,
      auto: s.auto !== false,
      brightness: typeof s.brightness === "number" && s.brightness >= 5 && s.brightness <= 100 ? Math.round(s.brightness) : FRESH.settings.brightness,
      model: isDeckModel(s.model) ? s.model : FRESH.settings.model,
      onTop: s.onTop !== false,
    },
    slots,
    off: (Array.isArray(o.off) ? o.off : []).filter((x): x is string => typeof x === "string"),
    setups: readSetups(o.setups),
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
  get slots(): DeckSlots {
    return this.saved.slots;
  }
  get setups(): DeckSetups {
    return this.saved.setups;
  }
  /** What is on the keys, the dials and the strip was changed: on the decks at once. */
  setSetups(raw: unknown): void {
    this.save({ setups: readSetups(raw) });
    this.refresh();
  }
  /** Shows a page on every deck of a model: what is being set up is seen at once. */
  showPage(model: DeckModelId, page: string): void {
    for (const s of this.sessions.values()) if (s.model === model && !this.locked) this.setView(s, { page, at: 0 });
  }
  /** Whether any deck is attached: while none is, nothing is asked for or worked out. */
  get active(): boolean {
    return this.sessions.size > 0;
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
    this.save({ slots: tidySlots([], this.deps.world().features, true, []), off: [] });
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
    const w = this.world();
    const slots = tidySlots(this.saved.slots, w.features, this.settings.auto, this.saved.off);
    if (JSON.stringify(slots) !== JSON.stringify(this.saved.slots)) this.save({ slots, off: this.saved.off.filter((id) => w.features.some((f) => f.id === id)) });
    for (const s of this.sessions.values()) this.show(s, w);
  }

  /** What is known, with a feature just opened from a deck as the open one until the window says so. */
  private world(): DeckWorld {
    const w = this.deps.world();
    const o = this.opening;
    if (!o) return w;
    const now = openFeature(w)?.id;
    // It is open, or the user went somewhere else meanwhile, or it never came.
    if (now === o.id || now !== o.from || Date.now() - o.at > OPENING_MS) {
      this.opening = undefined;
      return w;
    }
    // No chat: what needs the window to show a request (Allow) waits for the window's own word.
    return { ...w, report: { ...w.report, screen: "feature", feature: o.id, scope: "feature", tab: "chat", chat: undefined } };
  }

  private show(s: Session, w: DeckWorld): void {
    const m = deckModel(s.model);
    const own = setupFor(this.saved.setups, s.model);
    let now = deckNow(w, this.saved.slots, s.view, m, own);
    const ask = now.view.page === "answer" ? openFeature(w)?.ask?.id : undefined;
    // The dial's frame was on an answer to another question.
    if (now.view.cursor !== undefined && ask !== s.ask?.id) now = deckNow(w, this.saved.slots, { ...now.view, cursor: undefined }, m, own);
    s.now = now;
    s.view = now.view;
    const allow = now.answers.some((k) => k.tap?.do === "allow" && k.tap.allow);
    if (ask !== s.ask?.id || allow !== s.ask?.allow) s.ask = ask ? { id: ask, allow, at: Date.now() } : undefined;
    const frame: DeckFrame = this.locked
      ? { model: s.model, keys: now.keys.map(() => ({ face: { t: "blank" } })), dials: [], strip: now.strip.length ? [{ face: { t: "read", text: "" }, wide: stripRoom(m) }] : [], brightness: this.settings.brightness }
      : { model: s.model, keys: now.keys.map((k) => ({ face: k.face, ...(k.tip ? { tip: k.tip } : {}) })), dials: now.dials.map((d) => d.face), strip: now.strip.map((p) => ({ face: p.face, wide: p.wide })), brightness: this.settings.brightness };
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
    this.place(moveSlot(this.saved.slots, a, b));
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
    this.input(s.id, { t: "dialDown", dial: here });
    this.input(s.id, { t: "dialUp", dial: here });
  }

  private place(slots: DeckSlots, off = this.saved.off): void {
    this.save({ slots, off });
    this.refresh();
  }

  private do(s: Session, d: DeckDo): void {
    const v: DeckView = { ...s.view, armed: undefined };
    switch (d.do) {
      case "page": {
        // Read whole in the window, answered here.
        const f = d.page === "answer" ? openFeature(this.world()) : undefined;
        if (f?.ask) this.deps.run({ do: "open", id: f.id, chat: f.ask.chat }, s.id);
        return this.setView(s, { page: d.page, at: d.at ?? 0 });
      }
      case "turn": {
        if (!s.now) return;
        const to = turnPage(s.now, inUse(deckModel(s.model), setupFor(this.saved.setups, s.model)), this.saved.slots, d.by);
        return this.setView(s, { ...v, ...to }, v.moving !== undefined ? PICK_MS : undefined);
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
        return from === undefined ? this.refresh() : this.place(moveSlot(this.saved.slots, from, d.slot));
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
        return this.setView(s, HOME);
      }
      case "allow":
        if (!this.askShown(s, d.ask)) return;
        this.deps.run(d, s.id);
        return this.setView(s, HOME);
      case "put":
        return this.place(putOnSlot(this.saved.slots, d.id, d.slot), this.saved.off.filter((x) => x !== d.id));
      case "takeOff":
        // Remembered, or it would take a free key again at once.
        return this.place(clearSlot(this.saved.slots, d.id), [...this.saved.off.filter((x) => x !== d.id), d.id]);
      case "brightness": {
        const now = this.settings.brightness;
        return this.set({ brightness: d.by ? Math.max(10, Math.min(100, now + d.by)) : (LIGHTS.find((x) => x > now) ?? LIGHTS[0]) });
      }
      case "next":
      case "step": {
        const w = this.world();
        const f = d.do === "next" ? nextOf(w) : stepOf(w, this.saved.slots, d.by);
        return f ? this.open(s, { do: "open", id: f.id, ...(f.wantsChat ? { chat: f.wantsChat } : {}) }) : undefined;
      }
      case "open":
        return this.open(s, d);
      default:
        this.deps.run(d, s.id);
        // A first press waiting for its second is over: another key was pressed.
        if (s.view.armed) this.setView(s, v);
    }
  }

  private open(s: Session, d: Extract<DeckDo, { do: "open" }>): void {
    this.opening = { id: d.id, at: Date.now(), from: openFeature(this.deps.world())?.id };
    this.deps.run(d, s.id);
    // From the list of those without a key, back to the keys; a page about a feature shows the new one.
    this.setView(s, s.view.page === "home" ? { ...s.view, armed: undefined } : HOME);
    for (const other of this.sessions.values()) if (other !== s) this.show(other, this.world());
  }

  /** The question a press answers has been on this deck long enough to have been read there. */
  private askShown(s: Session, ask: string): boolean {
    return s.ask?.id === ask && Date.now() - s.ask.at >= ASK_SHOWN_MS;
  }
}
