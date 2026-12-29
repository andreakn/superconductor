// The Stream Deck's windows: a hidden one that talks to the decks on USB (WebHID needs a page), so they work with the
// app's window minimised, closed or loading another hall; and the deck on screen. Both only draw what core/deck.ts
// sends and pass presses on. Kept out of core/ because it needs Electron.
import { join } from "node:path";
import { BrowserWindow, ipcMain, screen, session, type WebContents } from "electron";
import type { Decks } from "./core/deck.ts";
import { type DeckInput, type DeckModelId, type DeckSettings, isDeckModel, modelOfUsb, SCREEN_DECK } from "../shared/deck.ts";

const ELGATO = 0x0fd9;
/** A session of its own: only here may a page use HID devices, and only Elgato's. */
const PARTITION = "deck";
/** The app does not wait longer than this for the decks to let go when it quits. */
const DARK_MS = 1_200;

export type UsbDeckInfo = { id: string; label: string; model?: DeckModelId; problem?: string };

export class DeckWindows {
  private usb: BrowserWindow | null = null;
  private onScreen: BrowserWindow | null = null;
  private found = new Map<string, UsbDeckInfo>();
  private darkDone: (() => void) | undefined;
  private guarded = false;
  private restarts = 0;
  private decks: Decks;
  private o: { background: boolean; hidden: boolean; icon?: string; changed: () => void; log: (what: string, e?: unknown) => void };

  constructor(decks: Decks, o: DeckWindows["o"]) {
    this.decks = decks;
    this.o = o;
    const own = (c: WebContents) => (this.usb && !this.usb.isDestroyed() && c === this.usb.webContents ? "usb" : this.onScreen && !this.onScreen.isDestroyed() && c === this.onScreen.webContents ? "screen" : undefined);
    const from =
      (fn: (who: "usb" | "screen", sender: WebContents, ...args: any[]) => void) =>
      (e: Electron.IpcMainEvent, ...args: unknown[]) => {
        const who = own(e.sender);
        if (who) fn(who, e.sender, ...args);
      };
    /** The deck on screen is the visible window's, the others the hidden one's. */
    const mine = (who: "usb" | "screen", id: unknown): id is string => typeof id === "string" && (who === "screen") === (id === SCREEN_DECK);
    ipcMain.on("deckwin:ready", from((who) => who === "screen" && this.settings()));
    ipcMain.on("deckwin:attach", from((who, sender, id: unknown, usbModel: unknown, label: unknown) => {
      const model = who === "screen" ? (isDeckModel(usbModel) ? usbModel : undefined) : modelOfUsb(String(usbModel));
      if (!mine(who, id) || !model) return;
      if (who === "usb") {
        this.found.set(id, { id, label: String(label), model });
        this.restarts = 0;
      }
      this.decks.attach(id, model, (f) => !sender.isDestroyed() && sender.send("deckwin:frame", id, f));
      this.o.changed();
    }));
    ipcMain.on("deckwin:detach", from((who, _s, id: unknown) => {
      if (!mine(who, id)) return;
      this.found.delete(id);
      this.decks.detach(id);
      this.o.changed();
    }));
    ipcMain.on("deckwin:problem", from((who, _s, id: unknown, label: unknown, text: unknown) => {
      if (!mine(who, id)) return;
      this.found.set(id, { id, label: String(label), problem: String(text) });
      this.o.log(`${String(label)}: ${String(text)}`);
      this.o.changed();
    }));
    ipcMain.on("deckwin:input", from((who, _s, id: unknown, input: DeckInput) => mine(who, id) && this.decks.input(id, input)));
    ipcMain.on("deckwin:size", from((who, _s, w: unknown, h: unknown) => {
      if (who === "screen" && typeof w === "number" && typeof h === "number") this.onScreen?.setContentSize(Math.round(Math.min(w, 2400)), Math.round(Math.min(h, 1200)));
    }));
    ipcMain.on("deckwin:set", from((who, _s, change: Partial<DeckSettings>) => {
      if (who !== "screen") return;
      this.decks.set({ ...(isDeckModel(change?.model) ? { model: change.model } : {}), ...(typeof change?.onTop === "boolean" ? { onTop: change.onTop } : {}) });
      this.settings();
    }));
    ipcMain.on("deckwin:dark", from(() => this.darkDone?.()));
  }

  get list(): UsbDeckInfo[] {
    return [...this.found.values()];
  }
  get shown(): boolean {
    return Boolean(this.onScreen && !this.onScreen.isDestroyed());
  }

  private guard(): void {
    if (this.guarded) return;
    this.guarded = true;
    const s = session.fromPartition(PARTITION);
    s.setPermissionCheckHandler((_c, permission) => permission === "hid");
    s.setPermissionRequestHandler((_c, _p, answer) => answer(false));
    s.setDevicePermissionHandler((d) => d.deviceType === "hid" && d.device.vendorId === ELGATO);
  }

  private open(hash: "usb" | "screen", o: Electron.BrowserWindowConstructorOptions): BrowserWindow {
    this.guard();
    const w = new BrowserWindow({
      ...o,
      title: "Stream Deck",
      autoHideMenuBar: true,
      ...(this.o.icon ? { icon: this.o.icon } : {}),
      webPreferences: { preload: join(import.meta.dirname, "../preload/deck.mjs"), partition: PARTITION, sandbox: false, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    w.webContents.on("will-navigate", (e) => e.preventDefault());
    w.webContents.on("console-message", (e) => e.level === "error" && this.o.log(`${hash}: ${e.message}`));
    if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(`${process.env.ELECTRON_RENDERER_URL}/deck.html#${hash}`);
    else void w.loadFile(join(import.meta.dirname, "../renderer/deck.html"), { hash });
    return w;
  }

  /** Takes over the decks on USB, or gives them back. */
  async setUsb(on: boolean): Promise<void> {
    if (!on) {
      await this.dark();
      this.closeUsb();
      return;
    }
    if (this.usb && !this.usb.isDestroyed()) return;
    const w = this.open("usb", { show: false, width: 200, height: 100, skipTaskbar: true });
    this.usb = w;
    w.webContents.on("render-process-gone", (_e, d) => {
      this.o.log(`the hidden window ended: ${d.reason}`);
      this.closeUsb();
      // Started again, but not for ever.
      if (d.reason !== "clean-exit" && this.restarts++ < 3) setTimeout(() => this.decks.settings.usb && void this.setUsb(true), 2_000);
    });
  }
  private closeUsb(): void {
    const w = this.usb;
    this.usb = null;
    for (const id of this.found.keys()) this.decks.detach(id);
    this.found.clear();
    if (w && !w.isDestroyed()) w.destroy();
    this.o.changed();
  }

  /** The decks show their own logo again, so none goes on showing what was; not waited for longer than a moment. */
  async dark(): Promise<void> {
    if (!this.usb || this.usb.isDestroyed() || !this.list.some((d) => !d.problem)) return;
    const w = this.usb;
    await new Promise<void>((done) => {
      const t = setTimeout(done, DARK_MS);
      this.darkDone = () => {
        clearTimeout(t);
        done();
      };
      w.webContents.send("deckwin:goDark");
    });
    this.darkDone = undefined;
  }
  get drivesUsb(): boolean {
    return this.list.some((d) => !d.problem);
  }

  /** The deck on screen, brought to the front when it is open already. */
  show(): void {
    if (this.onScreen && !this.onScreen.isDestroyed()) return void this.onScreen.show();
    const area = screen.getPrimaryDisplay().workArea;
    const w = this.open("screen", { show: false, width: 740, height: 440, useContentSize: true, resizable: false, maximizable: false, fullscreenable: false, backgroundColor: "#1d1e20", x: area.x + 40, y: area.y + area.height - 520, alwaysOnTop: this.decks.settings.onTop });
    this.onScreen = w;
    // A background start (an agent's check) never puts a window before the user (core/background.ts).
    if (!this.o.hidden) w.once("ready-to-show", () => (this.o.background ? w.showInactive() : w.show()));
    w.on("closed", () => {
      this.onScreen = null;
      this.decks.detach(SCREEN_DECK);
      this.o.changed();
    });
    this.o.changed();
  }
  /** Tells the window of the deck on screen its settings. */
  settings(): void {
    const w = this.onScreen;
    if (!w || w.isDestroyed()) return;
    w.setAlwaysOnTop(this.decks.settings.onTop);
    w.webContents.send("deckwin:settings", this.decks.settings);
  }

  /** The app's window closed: these must not keep the app alive (elsewhere than on macOS, where it stays anyway). */
  closeAll(): void {
    this.closeUsb();
    if (this.onScreen && !this.onScreen.isDestroyed()) this.onScreen.destroy();
  }
}
