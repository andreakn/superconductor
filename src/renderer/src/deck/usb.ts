/// <reference types="w3c-web-hid" />
// Stream Decks on USB, over WebHID, in a hidden window (src/main/deckwindows.ts): found as they are plugged in, drawn
// from the frames the main process sends, their presses sent back. No native module and no Elgato app.
import { findModelByUsb, openDevice, type StreamDeckWeb, VENDOR_ID } from "@elgato-stream-deck/webhid";
import { type DeckApi, type DeckFrame, type DeckModel, deckModel, modelOfUsb } from "../../../shared/deck.ts";
import { drawKey, drawPart, moves, STEP_MS, STEPS } from "./draw.ts";

type Prepared = Awaited<ReturnType<StreamDeckWeb["prepareFillKeyBuffer"]>>;
/** How often plugged-in decks are looked for, beside the browser's own word of it. */
const LOOK_MS = 4_000;

/** The pixels of a picture drawn by `draw`. */
function pixels(w: number, h: number, draw: (c: OffscreenCanvasRenderingContext2D) => void): Uint8Array {
  const c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("no canvas");
  draw(c);
  return new Uint8Array(c.getImageData(0, 0, w, h).data.buffer);
}

export class UsbDeck {
  readonly id: string;
  readonly model: DeckModel;
  private deck: StreamDeckWeb;
  private frame?: DeckFrame;
  /** What each key was last asked to show, with the pictures made for it (one per step while it moves). */
  private keys: { face: string; made: Map<number, Prepared>; moving: boolean }[] = [];
  private strip: Record<number, string> = {};
  private dirty = new Set<number>();
  private sending = false;
  private step = 0;
  private bright = -1;
  private timer: ReturnType<typeof setInterval>;
  private lost: (e: unknown) => void;
  closed = false;

  constructor(id: string, model: DeckModel, deck: StreamDeckWeb, api: Pick<DeckApi, "input">, lost: (e: unknown) => void) {
    this.id = id;
    this.model = model;
    this.deck = deck;
    this.lost = lost;
    const keys = model.cols * model.rows;
    deck.on("down", (c) => {
      if (c.type === "encoder") api.input(id, { t: "dialDown", dial: c.index });
      else if (c.index < keys) api.input(id, { t: "down", key: c.index });
      // The Neo's two touch points, under the keys: the page before and after.
      else api.input(id, { t: "page", by: c.index === keys ? -1 : 1 });
    });
    deck.on("up", (c) => {
      if (c.type === "encoder") api.input(id, { t: "dialUp", dial: c.index });
      else if (c.index < keys) api.input(id, { t: "up", key: c.index });
    });
    deck.on("rotate", (c, by) => api.input(id, { t: "dial", dial: c.index, by }));
    deck.on("lcdShortPress", (_c, at) => {
      api.input(id, { t: "strip", at: at.x / (model.strip?.w ?? 1) });
    });
    deck.on("lcdSwipe", (_c, from, to) => api.input(id, { t: "swipe", by: from.x > to.x ? 1 : -1 }));
    deck.on("error", (e) => lost(e));
    this.timer = setInterval(() => this.tick(), STEP_MS);
  }

  show(frame: DeckFrame): void {
    this.frame = frame;
    frame.keys.forEach(({ face }, i) => {
      const f = frame.ground + JSON.stringify(face);
      if (this.keys[i]?.face === f) return;
      this.keys[i] = { face: f, made: new Map(), moving: moves(face, Date.now()) };
      this.dirty.add(i);
    });
    void this.send();
  }

  private tick(): void {
    if (!this.frame) return;
    this.step = (this.step + 1) % STEPS;
    const now = Date.now();
    this.frame.keys.forEach(({ face }, i) => {
      const k = this.keys[i];
      const moving = moves(face, now);
      // Once more when it comes to rest, so it does not stop halfway.
      if (moving || k.moving) this.dirty.add(i);
      k.moving = moving;
    });
    void this.send();
  }

  /** Sends what is to be drawn, one after the other. Steps that come while the deck is busy are left out, never queued. */
  private async send(): Promise<void> {
    if (this.sending || this.closed) return;
    this.sending = true;
    try {
      const f = this.frame;
      if (f && f.brightness !== this.bright) {
        this.bright = f.brightness;
        await this.deck.setBrightness(f.brightness);
      }
      while (this.dirty.size && !this.closed) {
        const [i] = this.dirty;
        this.dirty.delete(i);
        await this.sendKey(i);
      }
      await this.sendStrip();
    } catch (e) {
      this.lost(e);
    } finally {
      this.sending = false;
    }
  }

  private async sendKey(i: number): Promise<void> {
    const face = this.frame?.keys[i]?.face;
    const k = this.keys[i];
    const ground = this.frame?.ground;
    if (!face || !k) return;
    const step = k.moving ? this.step : -1;
    let made = k.made.get(step);
    if (!made) {
      const { w, h } = this.model.key;
      const data = pixels(w, h, (c) => drawKey(c, w, h, face, Math.max(0, step), Date.now(), ground));
      made = await this.deck.prepareFillKeyBuffer(i, data, { format: "rgba" });
      k.made.set(step, made);
    }
    await this.deck.sendPreparedBuffer(made);
  }

  private async sendStrip(): Promise<void> {
    const f = this.frame;
    const s = this.model.strip;
    if (!f || !s) return;
    const room = f.strip.reduce((n, p) => n + p.wide, 0) || 1;
    let from = 0;
    for (const p of f.strip) {
      const x = Math.round((from * s.w) / room);
      const wide = Math.round(((from + p.wide) * s.w) / room) - x;
      from += p.wide;
      const now = JSON.stringify(p);
      // Kept by where it begins: a part that became wider is another one, and so is what it now covers.
      if (this.strip[x] === now) continue;
      for (const k of Object.keys(this.strip)) if (Number(k) > x && Number(k) < x + wide) delete this.strip[Number(k)];
      this.strip[x] = now;
      const data = pixels(wide, s.h, (c) => drawPart(c, 0, wide, s.h, p.face));
      // The Neo's screen is sent whole.
      if (!this.model.dials) await this.deck.fillLcd(0, data, { format: "rgba" });
      else await this.deck.fillLcdRegion(0, x, 0, data, { format: "rgba", width: wide, height: s.h });
    }
  }

  /** Lets the deck go: with `logo`, back to its own picture, so it does not go on showing what was. */
  async close(logo: boolean): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    try {
      if (logo) await this.deck.resetToLogo();
      await this.deck.close();
    } catch {
      // Unplugged: nothing to close.
    }
  }
}

export function startUsb(api: DeckApi): void {
  /** Each deck there: as it is driven, being opened, or what is wrong with it. */
  const open = new Map<HIDDevice, UsbDeck | "opening" | { problem: string; again: boolean }>();
  let ending = false;
  /** What a deck goes by until its serial number is read. */
  const unread = (d: HIDDevice) => `usb-${d.productId.toString(16)}`;

  async function add(d: HIDDevice): Promise<void> {
    const was = open.get(d);
    open.set(d, "opening");
    const info = findModelByUsb(d.vendorId, d.productId);
    const label = info?.name ?? (d.productName || "Stream Deck");
    /** `again`: it may work later (another app holds it, the udev rule is missing), so it is tried at each look. */
    const wrong = (problem: string, again: boolean) => {
      open.set(d, { problem, again });
      if (typeof was !== "object" || was instanceof UsbDeck || was.problem !== problem) api.problem(unread(d), label, problem);
    };
    const model = info && modelOfUsb(info.id);
    if (!model) return wrong("This one is not supported: it has no keys with a picture.", false);
    try {
      const deck = await openDevice(d);
      const id = (await deck.getSerialNumber().catch(() => "")).replace(/[^\w-]/g, "") || unread(d);
      const usb = new UsbDeck(id, deckModel(model), deck, api, (e) => {
        console.error(`${label} was lost:`, e);
        void drop(d);
      });
      if (ending) return void usb.close(true);
      open.set(d, usb);
      if (was && id !== unread(d)) api.detach(unread(d));
      api.attach(id, info.id, label);
    } catch (e) {
      wrong(`${e instanceof Error ? e.message : String(e)} Is Elgato's app, or another program, using it? Close it: the deck is tried again by itself.`, true);
    }
  }
  async function drop(d: HIDDevice): Promise<void> {
    const u = open.get(d);
    open.delete(d);
    if (!(u instanceof UsbDeck)) return u && u !== "opening" ? api.detach(unread(d)) : undefined;
    await u.close(false);
    api.detach(u.id);
  }
  async function look(): Promise<void> {
    if (ending) return;
    const there = (await navigator.hid.getDevices()).filter((d) => d.vendorId === VENDOR_ID);
    for (const d of open.keys()) if (!there.includes(d)) await drop(d);
    for (const d of there) {
      const o = open.get(d);
      if (!o || (typeof o === "object" && !(o instanceof UsbDeck) && o.again)) await add(d);
    }
  }
  let looking = Promise.resolve();
  const lookSoon = () => {
    looking = looking.then(look).catch((e) => console.error("deck", e));
  };
  navigator.hid.addEventListener("connect", lookSoon);
  navigator.hid.addEventListener("disconnect", (e) => void drop(e.device));
  setInterval(lookSoon, LOOK_MS);
  lookSoon();

  api.onFrame((id, frame) => {
    for (const u of open.values()) if (u instanceof UsbDeck && u.id === id) u.show(frame);
  });
  api.onGoDark(() => {
    ending = true;
    void Promise.all([...open.values()].map((u) => (u instanceof UsbDeck ? u.close(true) : undefined))).finally(() => api.goneDark());
  });
}
