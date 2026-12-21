// The agents' page browser (Screenshot, ReadPage): one hidden window that opens
// pages of the programs in the Run tab (and external sites the user allowed), out of
// the user's sight, so it works with the Preview tab closed or the app's window
// hidden. The URLs it gets were already allowed by shared/pageurls.ts (knownPageUrl);
// it also refuses to be navigated or redirected anywhere but this machine and the
// calling feature's allowed sites, and opens no popups. Calls run one at a time.
// Kept out of core/ because it needs Electron.
import { BrowserWindow, session } from "electron";
import { MAX_CHARS, type PageBrowser } from "./core/mcp.ts";
import { isAllowedPage } from "../shared/pageurls.ts";

/** The partition the preview webview uses too: a session of its own, apart from the app's. */
export const PREVIEW_PARTITION = "preview";
/**
 * The preview session (the Preview tab's webview and the hidden window) loads no page or frame off this machine
 * but on a site allowed somewhere (`allowed`: every feature's and repo's allowed sites, read on each request, since
 * the session is shared by all features), however it is asked to: a src attribute, a link, a redirect. A page's
 * own resources (fonts, scripts, API calls) may still come from elsewhere. Called once the app is ready.
 */
export function guardPreviewSession(allowed: () => string[]): void {
  session.fromPartition(PREVIEW_PARTITION).webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, answer) => {
    const frame = details.resourceType === "mainFrame" || details.resourceType === "subFrame";
    answer({ cancel: frame && !isAllowedPage(details.url, allowed()) });
  });
}

const WIDTH = 1280;
const HEIGHT = 800;
const LOAD_TIMEOUT = 15_000;
const SETTLE_MS = 500;

/** Runs in the page: its title, URL, visible text and an outline of what can be read and used. */
const READ_SCRIPT = `(() => {
  const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const outline = [];
  for (const el of document.querySelectorAll("h1,h2,h3,h4,h5,h6,a[href],button,input,select,textarea,[role=button]")) {
    if (!seen(el) || outline.length >= 300) continue;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) outline.push("#".repeat(Number(tag[1])) + " " + clean(el.innerText));
    else if (tag === "a") outline.push("link: " + (clean(el.innerText) || el.getAttribute("aria-label") || "") + " → " + el.getAttribute("href"));
    else if (tag === "button" || el.getAttribute("role") === "button") outline.push("button: " + (clean(el.innerText) || el.getAttribute("aria-label") || el.title || ""));
    else {
      const label = (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')?.innerText) || el.getAttribute("aria-label") || el.placeholder || el.name || "";
      const type = tag === "input" ? (el.type || "text") : tag;
      const value = type === "password" ? "" : (el.type === "checkbox" || el.type === "radio" ? (el.checked ? " [checked]" : "") : (el.value ? " = " + JSON.stringify(String(el.value).slice(0, 80)) : ""));
      outline.push("field (" + type + "): " + clean(label) + value);
    }
  }
  return { title: document.title, url: location.href, text: document.body ? document.body.innerText : "", outline };
})()`;

export class PageWindow implements PageBrowser {
  private win: BrowserWindow | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private status: number | undefined;
  /** The calling feature's allowed external sites, for the call under way (calls run one at a time). */
  private allowed: string[] = [];

  /** One call at a time: they share the window. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private window(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: HEIGHT,
      useContentSize: true,
      webPreferences: { partition: PREVIEW_PARTITION, nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    const wc = win.webContents;
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    const notAllowed = (e: Electron.Event, url: string) => {
      if (!isAllowedPage(url, this.allowed)) e.preventDefault();
    };
    wc.on("will-navigate", notAllowed);
    wc.on("will-redirect", notAllowed);
    wc.on("did-navigate", (_e, _url, code) => (this.status = code));
    wc.on("will-prevent-unload", (e) => e.preventDefault());
    this.win = win;
    return win;
  }

  /** Loads the page and lets it settle; rejects on a load error or after the timeout. */
  private async open(url: string, allowed: string[]): Promise<BrowserWindow> {
    if (!isAllowedPage(url, allowed)) throw new Error("only pages on this machine (localhost) or on a site the user allowed can be opened");
    this.allowed = allowed;
    const win = this.window();
    this.status = undefined;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, no) => {
      timer = setTimeout(() => {
        win.webContents.stop();
        no(new Error(`the page did not finish loading in ${LOAD_TIMEOUT / 1000} s`));
      }, LOAD_TIMEOUT);
    });
    try {
      await Promise.race([win.webContents.loadURL(url), timeout]);
    } finally {
      clearTimeout(timer);
    }
    await new Promise((ok) => setTimeout(ok, SETTLE_MS));
    return win;
  }

  private statusNote(): string {
    return this.status && this.status >= 400 ? ` (HTTP ${this.status})` : "";
  }

  screenshot(url: string, allowed: string[]): Promise<string> {
    return this.serial(async () => {
      const win = await this.open(url, allowed);
      const image = await win.webContents.capturePage();
      if (image.isEmpty()) throw new Error("the captured image is empty");
      // A high-density screen captures at 2×: the agent gets the window's own size (fewer tokens, same page).
      const sized = image.getSize().width > WIDTH ? image.resize({ width: WIDTH, quality: "best" }) : image;
      return sized.toPNG().toString("base64");
    });
  }

  read(url: string, allowed: string[]): Promise<string> {
    return this.serial(async () => {
      const win = await this.open(url, allowed);
      const page = (await win.webContents.executeJavaScript(READ_SCRIPT, true)) as { title: string; url: string; text: string; outline: string[] };
      const out = [
        `${page.title || "(no title)"} — ${page.url}${this.statusNote()}`,
        "",
        "## Text",
        page.text.trim() || "(no visible text)",
        "",
        "## Outline (headings, links, buttons, fields)",
        page.outline.join("\n") || "(none)",
      ].join("\n");
      return out.length > MAX_CHARS ? `${out.slice(0, MAX_CHARS)}\n… (cut at ${MAX_CHARS} of ${out.length} characters)` : out;
    });
  }

  /** On quit. */
  destroy(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }
}
