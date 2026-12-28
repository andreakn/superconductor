// The Stream Deck on screen: the same keys as one of plastic, in a small window of its own, to try a layout or to do
// without a deck. A click is a press, holding holds, a feature dragged to another key moves there, the wheel turns a dial.
import { DECK_MODELS, type DeckApi, type DeckFrame, type DeckModel, type DeckModelId, type DeckSettings, deckModel, isDeckModel, SCREEN_DECK } from "../../../shared/deck.ts";
import { drawDial, drawKey, drawLine, moves, STEP_MS, STEPS } from "./draw.ts";
import "./screen.css";

const GAP = 12;
const PAD = 18;
const BAR = 34;
/** A key's width on screen: smaller where there are many. */
const keyWidth = (m: DeckModel) => (m.cols > 9 ? 60 : m.cols > 5 ? 76 : 88);

export function startScreen(api: DeckApi): void {
  let model: DeckModel | undefined;
  let frame: DeckFrame | undefined;
  let step = 0;
  let keys: HTMLButtonElement[] = [];
  let dials: HTMLButtonElement[] = [];
  let strip: HTMLCanvasElement | undefined;
  const drawn: string[] = [];

  const bar = document.createElement("div");
  bar.className = "bar";
  const pick = document.createElement("select");
  pick.setAttribute("aria-label", "Which Stream Deck to show");
  for (const m of DECK_MODELS) pick.add(new Option(m.label, m.id));
  pick.onchange = () => isDeckModel(pick.value) && api.set({ model: pick.value });
  const top = document.createElement("label");
  const topBox = document.createElement("input");
  topBox.type = "checkbox";
  topBox.onchange = () => api.set({ onTop: topBox.checked });
  top.append(topBox, " Keep in front");
  bar.append(pick, top);
  const deck = document.createElement("div");
  deck.className = "deck";
  document.body.append(bar, deck);

  const canvas = (w: number, h: number): HTMLCanvasElement => {
    const c = document.createElement("canvas");
    const dpr = Math.max(1, window.devicePixelRatio);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    return c;
  };

  function build(m: DeckModel): void {
    model = m;
    drawn.length = 0;
    const w = keyWidth(m);
    const h = Math.round((w * m.key.h) / m.key.w);
    const grid = document.createElement("div");
    grid.className = "keys";
    grid.style.gridTemplateColumns = `repeat(${m.cols}, ${w}px)`;
    grid.style.gap = `${GAP}px`;
    keys = Array.from({ length: m.cols * m.rows }, (_, i) => {
      const b = document.createElement("button");
      b.className = "key";
      b.dataset.key = String(i);
      b.append(canvas(w, h));
      return b;
    });
    grid.append(...keys);
    const wide = m.cols * w + (m.cols - 1) * GAP;
    let high = m.rows * h + (m.rows - 1) * GAP;
    const parts: HTMLElement[] = [grid];
    strip = undefined;
    dials = [];
    if (m.strip) {
      const sw = m.touchPoints ? wide / 2 : wide;
      const sh = Math.round((sw * m.strip.h) / m.strip.w);
      strip = canvas(sw, sh);
      strip.className = "strip";
      const row = document.createElement("div");
      row.className = "under";
      if (m.touchPoints) {
        const touch = (by: number, name: string) => {
          const b = document.createElement("button");
          b.className = "touch";
          b.setAttribute("aria-label", name);
          b.title = name;
          b.onclick = () => api.input(SCREEN_DECK, { t: "page", by });
          return b;
        };
        row.append(touch(-1, "The page before"), strip, touch(1, "The next page"));
      } else row.append(strip);
      parts.push(row);
      high += GAP + sh;
    }
    if (m.dials) {
      const row = document.createElement("div");
      row.className = "dials";
      dials = Array.from({ length: m.dials }, (_, i) => {
        const b = document.createElement("button");
        b.className = "dial";
        const send = (t: "dialDown" | "dialUp") => api.input(SCREEN_DECK, { t, dial: i });
        press(b, () => send("dialDown"), () => send("dialUp"));
        let turned = 0;
        b.addEventListener(
          "wheel",
          (e) => {
            e.preventDefault();
            // A mouse wheel's notch (100 or more at once) is one step, as a dial's; a trackpad's small moves add up to one.
            turned += Math.max(-40, Math.min(40, e.deltaY || e.deltaX));
            const by = Math.trunc(turned / 40);
            if (!by) return;
            turned -= by * 40;
            api.input(SCREEN_DECK, { t: "dial", dial: i, by });
          },
          { passive: false },
        );
        b.addEventListener("keydown", (e) => {
          const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
          if (by) api.input(SCREEN_DECK, { t: "dial", dial: i, by });
        });
        return b;
      });
      row.append(...dials);
      parts.push(row);
      high += GAP + 44;
    }
    deck.replaceChildren(...parts);
    api.size(wide + 2 * PAD, high + 2 * PAD + BAR);
  }

  /** Down and up, by mouse, finger or the keyboard. */
  function press(b: HTMLElement, down: () => void, up: () => void): void {
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      down();
    });
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    keyboard(b, down, up);
  }
  function keyboard(b: HTMLElement, down: () => void, up: () => void): void {
    b.addEventListener("keydown", (e) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
      e.preventDefault();
      down();
    });
    b.addEventListener("keyup", (e) => (e.key === "Enter" || e.key === " ") && up());
  }

  // The keys: one listener for all, since a drag goes from one to another.
  const keyAt = (e: PointerEvent): number | undefined => {
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".key");
    return b ? Number(b.dataset.key) : undefined;
  };
  let from: number | undefined;
  let dragging = false;
  deck.addEventListener("pointerdown", (e) => {
    const k = keyAt(e);
    if (k === undefined || e.button !== 0) return;
    from = k;
    dragging = false;
    api.input(SCREEN_DECK, { t: "down", key: k });
  });
  window.addEventListener("pointermove", (e) => {
    if (from === undefined || dragging || keyAt(e) === from) return;
    dragging = true;
    document.body.classList.add("dragging");
    api.input(SCREEN_DECK, { t: "cancel", key: from });
  });
  const end = (e: PointerEvent, dropped: boolean) => {
    if (from === undefined) return;
    const to = dropped ? keyAt(e) : undefined;
    if (!dragging) api.input(SCREEN_DECK, { t: "up", key: from });
    else if (to !== undefined && to !== from) api.input(SCREEN_DECK, { t: "drag", from, to });
    from = undefined;
    dragging = false;
    document.body.classList.remove("dragging");
  };
  window.addEventListener("pointerup", (e) => end(e, true));
  window.addEventListener("pointercancel", (e) => end(e, false));

  function draw(): void {
    if (!frame || !model) return;
    const now = Date.now();
    frame.keys.forEach(({ face, tip }, i) => {
      const b = keys[i];
      const c = b?.firstElementChild as HTMLCanvasElement | undefined;
      const moving = moves(face, now);
      const what = `${JSON.stringify(face)}${moving ? step : ""}`;
      if (!c || drawn[i] === what) return;
      drawn[i] = what;
      const ctx = c.getContext("2d");
      if (ctx) drawKey(ctx, c.width, c.height, face, step, now);
      const own = face.t === "control" ? [face.label, face.sub, face.badge].filter(Boolean).join(", ") : face.t === "text" ? face.text : face.t === "repo" ? `${face.name}, ${face.pr}` : "";
      const name = tip ?? own;
      if (b.title !== name) b.title = name;
      b.setAttribute("aria-label", face.t === "feature" ? `${name} (${face.state})` : tip && own && tip !== own ? `${own}: ${tip}` : name);
      b.disabled = face.t === "blank";
    });
    const line = JSON.stringify([frame.dials, frame.line]);
    const c = strip?.getContext("2d");
    if (strip && c && drawn[1000] !== line) {
      drawn[1000] = line;
      if (model.dials) for (let i = 0; i < model.dials; i++) frame.dials[i] && drawDial(c, (i * strip.width) / model.dials, strip.width / model.dials, strip.height, frame.dials[i]);
      else {
        c.save();
        const s = strip.width / (model.strip?.w ?? strip.width);
        c.scale(s, s);
        drawLine(c, strip.width / s, strip.height / s, frame.line ?? "");
        c.restore();
      }
    }
    // The Studio has no strip: its dials say what they are when pointed at.
    dials.forEach((d, i) => {
      const f = frame?.dials[i];
      const name = f ? [f.label, f.sub, "turn: the wheel or the arrow keys"].filter(Boolean).join(", ") : "";
      if (d.title !== name) {
        d.title = name;
        d.setAttribute("aria-label", name);
      }
    });
  }
  setInterval(() => {
    step = (step + 1) % STEPS;
    draw();
  }, STEP_MS);

  api.onSettings((s: DeckSettings) => {
    pick.value = s.model;
    topBox.checked = s.onTop;
    const id: DeckModelId = s.model;
    if (model?.id === id) return;
    build(deckModel(id));
    api.attach(SCREEN_DECK, id, "On screen");
  });
  api.onFrame((id, f) => {
    if (id !== SCREEN_DECK || f.model !== model?.id) return;
    frame = f;
    draw();
  });
  api.ready();
}
