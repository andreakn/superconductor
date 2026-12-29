// Drives a running Superconductor over the Chrome DevTools protocol, to check UI changes for real.
// Start the app with: SUPERCONDUCTOR_DATA=<dir> npx electron . --remote-debugging-port=9333
// Then: node scripts/drive.ts 9333 steps.json [deck]   (deck: the Stream Deck on screen's window instead of the app's)
// script: [{ "eval": "js" } | { "wait": ms } | { "shot": "file.png" } | { "until": "js", "timeout": ms } | { "mouse": "back" | "forward" } | { "hover": "css selector" }]
import { readFileSync, writeFileSync } from "node:fs";

const [port, scriptFile, page = "index"] = process.argv.slice(2);
const steps = JSON.parse(readFileSync(scriptFile, "utf8"));
let targets: { type: string; url: string; webSocketDebuggerUrl: string }[] = [];
for (let i = 0; i < 100 && !targets.some((t) => t.type === "page"); i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
// The app's own window, not the agents' hidden page browser (src/main/pagebrowser.ts) or the Stream Deck's windows, which are pages too.
const kind = (url: string) => (!url.includes("/deck.html") ? "index" : url.endsWith("#usb") ? "usb" : "deck");
const own = (t: { url: string }) => (t.url.startsWith("file:") || Boolean(process.env.ELECTRON_RENDERER_URL && t.url.startsWith(process.env.ELECTRON_RENDERER_URL))) && kind(t.url) === page;
const pages = targets.filter((t) => t.type === "page");
const ws = new WebSocket((pages.find(own) ?? pages[0]).webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0;
const pending = new Map<number, (v: any) => void>();
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(String(m.data));
  pending.get(msg.id)?.(msg);
});
const call = (method: string, params: object = {}) =>
  new Promise<any>((r) => {
    const id = ++seq;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression: string) => {
  const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};
await new Promise((r) => setTimeout(r, 1500));
for (const s of steps) {
  if (s.eval) console.log("eval →", JSON.stringify(await evaluate(s.eval))?.slice(0, 300));
  // A mouse side-button click (press and release), as the real buttons send it.
  if (s.mouse) {
    const button = s.mouse;
    const buttons = button === "back" ? 8 : button === "forward" ? 16 : 0;
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: 400, y: 300, button, buttons, clickCount: 1 });
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: 400, y: 300, button, buttons: 0, clickCount: 1 });
  }
  // The mouse over the middle of the first element matching the selector (for :hover styles).
  if (s.hover) {
    const at = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(s.hover)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  }
  if (s.wait) await new Promise((r) => setTimeout(r, s.wait));
  if (s.until) {
    const end = Date.now() + (s.timeout ?? 30000);
    while (!(await evaluate(s.until))) {
      if (Date.now() > end) throw new Error(`timed out: ${s.until}`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  if (s.shot) {
    const r = await call("Page.captureScreenshot", { format: "png" });
    writeFileSync(s.shot, Buffer.from(r.result.data, "base64"));
    console.log("shot →", s.shot);
  }
}
ws.close();
process.exit(0);
