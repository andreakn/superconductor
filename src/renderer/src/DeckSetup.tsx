// The Stream Deck's setup: what is on each key, what each dial does and what the strip shows, for each model. Drawn as
// the deck itself draws it, from invented features so every kind of key has something on it; saved at each change, and
// on the decks at once. What there is to choose from is the catalogue (shared/deckitems.ts).
import { createElement, type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { DECK_MODELS, type DeckFace, type DeckModel, type DeckModelId, type DeckSign, type DeckStatus, type DeckStripFace, deckModel, HOME, isDeckModel, pageGround } from "../../shared/deck.ts";
import { addPage, addView, itemAt, movePart, removePage, removeView, renamePage, renameView, setDial, setEverywhere, setKey, setOwn, setParts, setViewParts, standardViews, swapKeys, viewOf } from "../../shared/deckedit.ts";
import type { InfoBlock } from "../../shared/deckinfo.ts";
import { DECK_ICONS } from "../../shared/deck-icons.ts";
import { DECK_ENTRIES, DECK_GROUPS, type DeckEntry, deckEntry, type DeckOption, itemName, optionsOf } from "../../shared/deckitems.ts";
import { deckNow, ownPages, stripViews } from "../../shared/deckpages.ts";
import { BUILTIN_PAGES, type DeckDialSetup, type DeckItem, type DeckSetup, type DeckSetups, type DeckSituation, DIALS_VIEW, fitParts, hasOwn, inUse, isBuiltinPage, NOTHING, readSetup, resizePart, setupFor, SITUATIONS, stripRoom, viewRoom } from "../../shared/decksetup.ts";
import { findPictures, pictureName, pictureNodes } from "../../shared/pictures.ts";
import { PICTURES } from "../../shared/pictures-data.ts";
import { drawKey, drawStrip, keyWords } from "./deck/draw.ts";
import { SAMPLE_INFO, sampleSlots, sampleWorld as invented } from "./deck/sample.ts";
import { askConfirm, askText, tell } from "./Dialog.tsx";
import { MenuButton, type MenuItem } from "./Menu.tsx";

const api = window.superconductor;
type Slot = { t: "key"; i: number } | { t: "dial"; i: number; side: "turn" | "press" } | { t: "part"; i: number };
const STANDARD = "";
const newId = () => crypto.randomUUID().slice(0, 8);
/** What is dragged: an entry of the catalogue, or a key's number. */
const DRAG = "application/x-deck";
const UNDO_MAX = 100;
const GAP = 9;

/** A canvas that draws itself again when what is on it changes. */
function Drawn({ w, h, what, draw }: { w: number; h: number; what: string; draw: (c: CanvasRenderingContext2D, w: number, h: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dpr = Math.max(1, window.devicePixelRatio);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (c && ref.current) draw(c, ref.current.width, ref.current.height);
  }, [w, h, what, dpr]);
  return <canvas ref={ref} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={{ width: w, height: h }} />;
}
const Key = ({ face, ground, w, h }: { face: DeckFace; ground: string; w: number; h: number }) => <Drawn w={w} h={h} what={ground + JSON.stringify(face)} draw={(c, x, y) => drawKey(c, x, y, face, 0, Date.now(), ground)} />;
const Strip = ({ parts, w, h }: { parts: { face: DeckStripFace; wide: number }[]; w: number; h: number }) => <Drawn w={w} h={h} what={JSON.stringify(parts)} draw={(c, x, y) => drawStrip(c, x, y, parts)} />;

function Sign({ name }: { name: DeckSign }) {
  const nodes = name.startsWith("p:") ? pictureNodes(name.slice(2)) : (DECK_ICONS[name as keyof typeof DECK_ICONS] ?? []);
  return (
    <svg viewBox="0 0 24 24" className="deck-sign" aria-hidden="true">
      {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

export function DeckSetupScreen({ onSettings }: { onSettings: () => void }) {
  const [setups, setSetups] = useState<DeckSetups | null>(null);
  const [status, setStatus] = useState<DeckStatus | null>(null);
  const [model, setModel] = useState<DeckModelId>("plus-xl");
  const [page, setPage] = useState("home");
  const [situation, setSituation] = useState<DeckSituation>("always");
  const [slot, setSlot] = useState<Slot | null>(null);
  /** Which of the strip's views is set up. */
  const [view, setView] = useState(DIALS_VIEW);
  /** What the user's scripts say; undefined until it is known. */
  const [blocks, setBlocks] = useState<InfoBlock[]>();
  const past = useRef<{ setups: DeckSetups; tag?: string; at: number }[]>([]);
  const [, redraw] = useState(0);

  useEffect(() => {
    let first = true;
    const see = (s: DeckStatus) => {
      setStatus(s);
      // The deck that is there, else the one on screen.
      if (first) setModel(s.decks.find((d) => d.model)?.model ?? s.model);
      first = false;
    };
    const scripts = () => void api.deckInfo().then((i) => setBlocks(i.scripts.flatMap((s) => s.blocks)));
    const off = api.onDeckChanged((s) => {
      see(s);
      scripts();
    });
    void api.deckStatus().then(see);
    scripts();
    void api.deckSetups().then(setSetups);
    return off;
  }, []);
  // The key being set up is seen on the deck too.
  useEffect(() => void api.deckPage(model, page, view), [model, page, view]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        undoRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function save(next: DeckSetups): void {
    setSetups(next);
    void api.deckSaveSetups(next);
  }
  /** `tag`: changes that belong together (letters typed one after the other) are undone together. */
  function change(next: DeckSetups, tag?: string): void {
    if (!setups) return;
    const last = past.current.at(-1);
    if (!tag || last?.tag !== tag || Date.now() - last.at > 3_000) past.current = [...past.current, { setups, tag, at: Date.now() }].slice(-UNDO_MAX);
    else last.at = Date.now();
    save(next);
  }
  function undo(): void {
    const last = past.current.pop();
    if (last) save(last.setups);
    redraw((n) => n + 1);
  }
  const undoRef = useRef(undo);
  undoRef.current = undo;

  const m = deckModel(model);
  const own = setups ? setupFor(setups, model) : undefined;
  const use = useMemo(() => inUse(m, own), [m, own]);
  // Gone since (an undo, another setup): home.
  const shownPage = isBuiltinPage(page) || use.pages[page] ? page : "home";
  const at: DeckSituation = shownPage === "answer" ? "answer" : situation;
  // The user's own scripts where there are any, else what some might say; they are asked for often and seldom change.
  const said = JSON.stringify(blocks ?? []);
  const sampleWorld = useMemo(() => {
    const own = JSON.parse(said) as InfoBlock[];
    return (page: string, at: DeckSituation) => invented(page, at, own.length ? own : SAMPLE_INFO);
  }, [said]);
  const sample = useMemo(() => sampleWorld(shownPage, at), [sampleWorld, shownPage, at]);
  const slots = useMemo(() => sampleSlots(sample), [sample]);
  const views = useMemo(() => stripViews(use, sample), [use, sample]);
  // Answering, the strip shows what is asked; and a view may be gone (an undo, a script that went).
  const shownView = shownPage !== "answer" && situation === "always" ? views.find((v) => v.id === view) : undefined;
  // A page that is still the standard's is drawn as the user's own would begin: on a small deck its keys are placed a
  // little differently, and what is selected must be what is seen.
  const shown = useMemo((): DeckSetup => (own?.pages?.[shownPage] ? own : { ...(own ?? { id: "standard", name: "Standard", model }), pages: { ...ownPages(shownPage, m, own, sample), ...own?.pages } }), [own, shownPage, m, model, sample]);
  const seen = useMemo(() => inUse(m, shown), [m, shown]);
  const keys = useMemo(
    () =>
      deckNow(sample, slots, { ...HOME, page: shownPage }, m, shown, shownView?.id).keys.map((k, i) => {
        const it = k.face.t === "blank" ? itemAt(own, model, shownPage, i, sample) : null;
        if (!it) return k;
        // Empty on the deck for now (more keys for features than there are): here it says what it is for.
        const e = deckEntry(it.id);
        return { ...k, face: { t: "control" as const, icon: ((it.icon ?? e?.icon ?? "p:puzzle") as DeckSign), label: it.label ?? e?.label ?? it.id, dim: true as const }, tip: e?.hint };
      }),
    [sample, slots, shownPage, m, shown, own, model, shownView?.id],
  );
  const under = useMemo(() => deckNow(sampleWorld(at === "answer" ? "answer" : shownPage, at), slots, at === "answer" ? { page: "answer", at: 0 } : HOME, m, own, shownView?.id), [sampleWorld, at, shownPage, slots, m, own, shownView?.id]);
  if (!setups) return null;
  const all = setups;

  const short = m.label.replace(/ \(.*/, "");
  /** Changes the setup in use; the standard is copied first, into one of the user's own. */
  function edit(fn: (s: DeckSetup) => DeckSetup, tag?: string): void {
    if (own) return change({ ...all, list: all.list.map((s) => (s.id === own.id ? fn(s) : s)) }, tag);
    const mine: DeckSetup = { id: newId(), name: `My ${short}`, model };
    change({ list: [...all.list, fn(mine)], use: { ...all.use, [model]: mine.id } }, tag);
  }
  const pick = (id: string) => {
    const { [model]: _was, ...rest } = all.use;
    change({ ...all, use: id ? { ...rest, [model]: id } : rest });
  };

  const parts = shownView?.parts ?? use.strip(at);
  const known = { ...sample, info: blocks ?? [] };
  // An invented block is not laid out for good: its room is empty then.
  const real = (list: typeof parts) => (blocks?.length ? list : list.map((p) => (p.item.id === "script" && SAMPLE_INFO.some((b) => b.id === p.item.opt?.block) ? { ...p, item: NOTHING } : p)));
  const partsTo = (s: DeckSetup, next: typeof parts): DeckSetup => (shownView ? setViewParts(s, shownView.id, real(next), known) : setParts(s, at, next));
  const dials = use.dials(at);
  const theirs = hasOwn(m, own, at);
  const chosen: DeckItem | null | undefined = !slot ? undefined : slot.t === "key" ? itemAt(own, model, shownPage, slot.i, sampleWorld(shownPage, at)) : slot.t === "dial" ? dials[slot.i]?.[slot.side] : parts[slot.i]?.item;
  /** Puts something in the place that is chosen. */
  function putIn(s: Slot, it: DeckItem | null, tag?: string): void {
    if (s.t === "key") return edit((x) => setKey(x, shownPage, s.i, it, sample), tag);
    if (s.t === "part") return edit((x) => partsTo(x, parts.map((p, i) => (i === s.i ? { ...p, item: it ?? (shownView ? NOTHING : { id: "dial" }) } : p))), tag);
    const { [s.side]: _was, ...rest } = dials[s.i] ?? {};
    edit((x) => setDial(x, at, s.i, (it ? { ...rest, [s.side]: it } : rest) as DeckDialSetup), tag);
  }

  const setupMenu: MenuItem[] = [
    {
      label: own ? "Duplicate" : "Make it my own",
      onClick: async () => {
        const name = await askText({ title: "A new setup", label: `For the ${short}, beginning as this one is`, value: own ? `${own.name} 2` : `My ${short}` });
        if (!name?.trim()) return;
        const id = newId();
        change({ list: [...all.list, { ...(own ?? { model }), id, name: name.trim() }], use: { ...all.use, [model]: id } });
      },
    },
    ...(own
      ? [
          {
            label: "Rename…",
            onClick: async () => {
              const name = await askText({ title: "Rename the setup", value: own.name });
              if (name?.trim()) edit((s) => ({ ...s, name: name.trim() }));
            },
          },
          {
            label: "Delete…",
            onClick: async () => {
              if (!(await askConfirm(`Delete the setup “${own.name}”? The ${short} then has the standard one. Undo brings it back while this screen is open.`, { ok: "Delete", danger: true }))) return;
              const { [model]: _was, ...rest } = all.use;
              change({ list: all.list.filter((s) => s.id !== own.id), use: rest });
            },
          },
          "separator" as const,
          { label: "Copy as text", title: "To keep it, or for another machine", onClick: () => void navigator.clipboard.writeText(JSON.stringify(own, null, 2)).then(() => tell("Copied. On another machine: Paste a setup…")) },
        ]
      : ["separator" as const]),
    {
      label: "Paste a setup…",
      onClick: async () => {
        const text = await askText({ title: "Paste a setup", label: "As copied with Copy as text", multiline: true, ok: "Add" });
        if (!text) return;
        let read: DeckSetup | undefined;
        try {
          read = readSetup(JSON.parse(text));
        } catch {
          // Not JSON: said below.
        }
        if (!read) return void tell("That is not a Stream Deck setup.");
        const added = { ...read, id: newId() };
        change({ list: [...all.list, added], use: { ...all.use, [added.model]: added.id } });
        setModel(added.model);
        setPage("home");
        setSlot(null);
      },
    },
  ];

  const pages = [...BUILTIN_PAGES.map((p) => ({ id: p.id as string, name: p.label as string, hint: p.hint as string })), ...Object.entries(use.pages).flatMap(([id, p]) => (isBuiltinPage(id) ? [] : [{ id, name: p.name ?? "Page", hint: "A page of your own" }]))];
  const goPage = (id: string) => {
    setPage(id);
    setSlot(null);
  };
  const newPage = async (then?: (id: string) => void) => {
    const name = await askText({ title: "A new page", label: "Its name, as on the key that leads to it", placeholder: "Release" });
    if (!name?.trim()) return;
    const id = `p-${newId()}`;
    edit((s) => addPage(s, id, name.trim()));
    if (then) then(id);
    else goPage(id);
  };

  const from = shownView && viewOf(use, shownView.id);
  const newView = async (auto: boolean) => {
    const name = auto ? "Scripts" : await askText({ title: "Another view of the strip", label: "Its name, as on the key that goes through them", placeholder: "Release" });
    if (!name?.trim()) return;
    const id = `v-${newId()}`;
    edit((s) => addView(s, id, name.trim(), auto));
    setSituation("always");
    setView(id);
    setSlot(null);
  };
  const viewMenu: MenuItem[] = [
    { label: "New view…", title: "Laid out by you, in parts of half a dial", onClick: () => void newView(false) },
    ...(use.views.some((v) => v.auto) ? [] : [{ label: "All scripts, laid out by themselves", title: "As wide as each asks for, over as many views as they need", onClick: () => void newView(true) }]),
    ...(from
      ? [
          "separator" as const,
          {
            label: "Rename…",
            onClick: async () => {
              const name = await askText({ title: "Rename the view", value: from.name });
              if (name?.trim()) edit((s) => renameView(s, from.id, name.trim()));
            },
          },
          {
            label: "Remove",
            onClick: () => {
              edit((s) => removeView(s, from.id));
              setView(DIALS_VIEW);
              setSlot(null);
            },
          },
        ]
      : []),
    ...(own?.views ? ["separator" as const, { label: "Back to the standard views", onClick: () => (edit(standardViews), setView(DIALS_VIEW), setSlot(null)) }] : []),
  ];

  const drop = (e: DragEvent, on: Slot) => {
    e.preventDefault();
    const what = e.dataTransfer.getData(DRAG);
    if (what.startsWith("key:") && on.t === "key") {
      const from = Number(what.slice(4));
      if (from !== on.i) edit((s) => swapKeys(s, shownPage, from, on.i, sample));
      return setSlot(on);
    }
    const entry = deckEntry(what.replace(/^new:/, ""));
    if (!entry) return;
    const to: Slot = on.t === "dial" ? { ...on, side: entry.turn && (!entry.key || on.side === "turn") ? "turn" : "press" } : on;
    if (!usable(entry, to, Boolean(shownView))) return;
    putIn(to, { id: entry.id });
    setSlot(to);
  };
  const over = (e: DragEvent) => e.dataTransfer.types.includes(DRAG) && e.preventDefault();
  const same = (s: Slot) => slot?.t === s.t && slot.i === s.i;

  return (
    <div className="deck-setup">
      <header className="deck-setup-head">
        <h1>Stream Deck</h1>
        <label>
          <span className="muted small">Model</span>
          <select
            value={model}
            onChange={(e) => {
              if (!isDeckModel(e.target.value)) return;
              setModel(e.target.value);
              setSlot(null);
              setPage("home");
              setSituation("always");
              setView(DIALS_VIEW);
            }}
          >
            {DECK_MODELS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
                {status?.decks.some((d) => d.model === x.id && !d.problem) ? ", plugged in" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="muted small">Setup</span>
          <select value={own?.id ?? STANDARD} onChange={(e) => pick(e.target.value)}>
            <option value={STANDARD}>Standard</option>
            {setups.list.filter((s) => s.model === model).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <MenuButton label="⋯" title="Copy, rename, delete…" items={setupMenu} />
        <button disabled={!past.current.length} onClick={undo} title="Cmd/Ctrl+Z">
          Undo
        </button>
        <span className="spacer" />
        <button onClick={() => void api.deckSet({ model }).then(() => api.deckShow())} title="The deck in a small window, to try it">
          Try it on screen
        </button>
        <button onClick={onSettings} title="Plugging it in, brightness, and which features get a key">
          Settings
        </button>
      </header>

      <div className="deck-setup-body">
        <div className="deck-setup-main">
          <div className="deck-pages" role="tablist" aria-label="Pages">
            {pages.map((p) => (
              <button key={p.id} role="tab" aria-selected={p.id === shownPage} className={p.id === shownPage ? "active" : ""} title={`${p.hint}${isBuiltinPage(p.id) && use.pages[p.id] ? " (changed by you)" : ""}`} onClick={() => goPage(p.id)}>
                {p.name}
                {isBuiltinPage(p.id) && use.pages[p.id] ? <span className="deck-own" /> : null}
              </button>
            ))}
            <button onClick={() => void newPage()} title="A page of your own: lead to it with a “Go to a page” key">
              + Page
            </button>
            <span className="spacer" />
            {!isBuiltinPage(shownPage) && (
              <>
                <button
                  className="link"
                  onClick={async () => {
                    const name = await askText({ title: "Rename the page", value: use.pages[shownPage]?.name });
                    if (name?.trim()) edit((s) => renamePage(s, shownPage, name.trim()));
                  }}
                >
                  Rename
                </button>
                <button
                  className="link"
                  onClick={() => {
                    edit((s) => removePage(s, shownPage));
                    goPage("home");
                  }}
                >
                  Remove
                </button>
              </>
            )}
            {isBuiltinPage(shownPage) && use.pages[shownPage] && (
              <button className="link" onClick={() => (edit((s) => removePage(s, shownPage)), setSlot(null))} title="Forgets your changes to this page">
                Back to the standard
              </button>
            )}
          </div>

          <Face
            ground={pageGround(shownPage)}
            units={shownView ? viewRoom(m) : stripRoom(m)}
            m={m}
            faces={keys}
            strip={under.strip}
            everywhere={use.everywhere}
            slot={slot}
            onKey={(i) => setSlot({ t: "key", i })}
            onClear={(s) => putIn(s, null)}
            onDial={(i) => setSlot({ t: "dial", i, side: slot?.t === "dial" ? slot.side : "turn" })}
            onPart={(i) => setSlot({ t: "part", i })}
            parts={parts}
            dialNames={under.dials.map((d) => [d.face.label, d.face.sub].filter(Boolean).join(", "))}
            same={same}
            drop={drop}
            over={over}
          />

          {(m.dials > 0 || m.strip) && (
            <div className="deck-when">
              <span className="muted small">{m.dials ? "Dials and strip" : "The strip"}</span>
              <div className="segmented small" role="tablist">
                {SITUATIONS.map((s) => (
                  <button
                    key={s.id}
                    className={at === s.id ? "active" : ""}
                    title={s.hint}
                    disabled={shownPage === "answer" && s.id !== "answer"}
                    onClick={() => {
                      setSituation(s.id);
                      if (slot?.t === "part") setSlot(null);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {at !== "always" && (
                <label className="check" title="Else they are as under Always">
                  <input type="checkbox" checked={theirs} onChange={(e) => edit((s) => setOwn(s, at, e.target.checked))} />
                  <span>Different here</span>
                </label>
              )}
            </div>
          )}
          {m.strip && at === "always" && (
            <div className="deck-when">
              <span className="muted small" title="The key “The touch-screen” goes through these, and so does a swipe over it">
                The strip shows
              </span>
              <div className="segmented small" role="tablist">
                {[{ id: DIALS_VIEW, name: m.dials ? "Dials" : "In short" }, ...views].map((v) => (
                  <button
                    key={v.id}
                    className={(shownView?.id ?? DIALS_VIEW) === v.id ? "active" : ""}
                    onClick={() => {
                      setView(v.id);
                      if (slot?.t === "part") setSlot(null);
                    }}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
              <MenuButton label="⋯" title="Another view, its name…" items={viewMenu} />
              {blocks && !blocks.length && shownView && viewOf(use, shownView.id)?.auto && <span className="muted small">Invented, until there are scripts of yours: Settings says how to make one.</span>}
            </div>
          )}
          <p className="muted small">
            The features here are invented; your own are on the deck. Drag a key onto another to swap them, or something from the list onto a key{m.dials ? ", a dial or the strip" : ""}. A key with a line under it is the same on every page. Changes are saved, and on the deck, at once.
          </p>
        </div>

        <aside className="deck-side">
          {!slot ? (
            <p className="muted">Click a key{m.dials ? ", a dial or a part of the strip" : m.strip ? " or the strip" : ""} to say what it is for.</p>
          ) : (
            <>
              <h2>{slot.t === "key" ? `Key ${slot.i + 1}` : slot.t === "dial" ? `Dial ${slot.i + 1}` : "Part of the strip"}</h2>
              {slot.t === "dial" && (
                <div className="segmented small" role="tablist">
                  {(["turn", "press"] as const).map((side) => (
                    <button key={side} className={slot.side === side ? "active" : ""} onClick={() => setSlot({ ...slot, side })}>
                      {side === "turn" ? "Turned" : "Pressed"}
                    </button>
                  ))}
                </div>
              )}
              <Chosen key={JSON.stringify([slot, shownPage, at, chosen?.id])} it={chosen} name={chosen ? itemName(chosen, seen) : undefined} pages={[...pages, ...Object.entries(seen.pages).flatMap(([id, p]) => (pages.some((x) => x.id === id) ? [] : [{ id, name: p.name ?? "Page" }]))]} onNewPage={(then) => void newPage(then)} plain={slot.t !== "key" || chosen?.id === "feature"} blocks={blocks ?? []} onChange={(it, tag) => putIn(slot, it, tag)} />
              {slot.t === "key" && chosen && (
                <label className="check">
                  <input type="checkbox" checked={Boolean(use.everywhere[slot.i])} onChange={(e) => edit((s) => setEverywhere(s, shownPage, slot.i, e.target.checked, sample))} />
                  <span>The same on every page</span>
                </label>
              )}
              {slot.t === "dial" && dials[slot.i]?.turn && dials[slot.i]?.press && m.strip && (
                <label className="check">
                  <input type="checkbox" checked={dials[slot.i].named === "press"} onChange={(e) => edit((s) => setDial(s, at, slot.i, { turn: dials[slot.i].turn, press: dials[slot.i].press, ...(e.target.checked ? { named: "press" as const } : {}) }))} />
                  <span>The strip names what a press does</span>
                </label>
              )}
              {slot.t === "part" && (shownView || stripRoom(m) > 1) && (
                <div className="deck-wide">
                  <label>
                    Over
                    <select value={parts[slot.i]?.wide ?? 1} onChange={(e) => edit((s) => partsTo(s, shownView ? resizePart(parts, slot.i, Number(e.target.value), viewRoom(m), NOTHING) : resizePart(parts, slot.i, Number(e.target.value), stripRoom(m))))}>
                      {Array.from({ length: (shownView ? viewRoom(m) : stripRoom(m)) - parts.slice(0, slot.i).reduce((n, p) => n + p.wide, 0) }, (_, n) => (
                        <option key={n} value={n + 1}>
                          {shownView ? inDials(n + 1, m) : `${n + 1} dial${n ? "s" : ""}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {([-1, 1] as const).map((by) => (
                    <button
                      key={by}
                      disabled={!parts[slot.i + by]}
                      title={by < 0 ? "Changes places with the one to its left" : "Changes places with the one to its right"}
                      onClick={() => {
                        edit((s) => partsTo(s, movePart(parts, slot.i, by)));
                        setSlot({ t: "part", i: slot.i + by });
                      }}
                    >
                      {by < 0 ? "← Left" : "Right →"}
                    </button>
                  ))}
                  {shownView && (parts[slot.i]?.wide ?? 0) > 1 && (
                    <button
                      title="Makes room for another beside it"
                      onClick={() => {
                        const p = parts[slot.i];
                        const half = Math.floor(p.wide / 2);
                        edit((s) => partsTo(s, fitParts(parts.flatMap((x, i) => (i === slot.i ? [{ ...x, wide: p.wide - half }, { item: NOTHING, wide: half }] : [x])), viewRoom(m), NOTHING)));
                      }}
                    >
                      Split
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          <Catalogue slot={slot} news={Boolean(shownView)} dials={m.dials > 0} chosen={chosen?.id} onPick={(e) => slot && putIn(slot, { id: e.id })} />
        </aside>
      </div>
    </div>
  );
}

/** "1½ dials"; of a strip without dials, how much of it. */
const inDials = (halves: number, m: DeckModel): string => (m.dials ? `${halves === 1 ? "½" : `${Math.floor(halves / 2)}${halves % 2 ? "½" : ""}`} dial${halves > 2 ? "s" : ""}` : halves === 1 ? "half of it" : "all of it");

/** What can go where. The names of the dials are the strip's own, and on no view of news. */
const usable = (e: DeckEntry, s: Slot, news: boolean): boolean => (s.t === "key" ? Boolean(e.key) : s.t === "part" ? (e.id === "dial" ? !news : Boolean(e.strip)) : s.side === "turn" ? Boolean(e.turn) : Boolean(e.key) && !e.flow);

/** The deck, drawn as large as there is room for. */
function Face(p: {
  ground: string;
  /** How many parts the strip has room for, as it is divided now. */
  units: number;
  m: DeckModel;
  faces: { face: DeckFace; tip?: string }[];
  strip: { face: DeckStripFace; wide: number }[];
  parts: { item: DeckItem; wide: number }[];
  everywhere: Record<string, DeckItem>;
  slot: Slot | null;
  dialNames: string[];
  onKey: (i: number) => void;
  onDial: (i: number) => void;
  onPart: (i: number) => void;
  onClear: (s: Slot) => void;
  same: (s: Slot) => boolean;
  drop: (e: DragEvent, s: Slot) => void;
  over: (e: DragEvent) => void;
}) {
  const { m, same } = p;
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(700);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setRoom(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const w = Math.max(44, Math.min(96, Math.floor((room - 36 - (m.cols - 1) * GAP) / m.cols)));
  const h = Math.round((w * m.key.h) / m.key.w);
  const wide = m.cols * w + (m.cols - 1) * GAP;
  const sw = m.touchPoints ? Math.round(wide / 2) : wide;
  const sh = m.strip ? Math.round((sw * m.strip.h) / m.strip.w) : 0;
  const { units } = p;
  let from = 0;
  return (
    <div ref={box} className="deck-face-room">
      <div className="deck-face" style={{ width: wide + 36 }}>
        <div className="deck-face-keys" style={{ gridTemplateColumns: `repeat(${m.cols}, ${w}px)`, gap: GAP }}>
          {p.faces.map((k, i) => {
            const s: Slot = { t: "key", i };
            return (
              <button
                key={i}
                draggable
                className={`deck-face-key${same(s) ? " on" : ""}${p.everywhere[i] ? " everywhere" : ""}`}
                title={keyWords(k.face, k.tip) || "Empty"}
                aria-label={`Key ${i + 1}: ${keyWords(k.face) || "empty"}`}
                aria-pressed={same(s)}
                onClick={() => p.onKey(i)}
                onKeyDown={(e) => (e.key === "Delete" || e.key === "Backspace") && p.onClear(s)}
                onDragStart={(e) => e.dataTransfer.setData(DRAG, `key:${i}`)}
                onDragOver={p.over}
                onDrop={(e) => p.drop(e, s)}
              >
                <Key face={k.face} ground={p.ground} w={w} h={h} />
              </button>
            );
          })}
        </div>
        {m.strip && (
          <div className="deck-face-strip" style={{ width: sw, height: sh }}>
            <Strip parts={p.strip} w={sw} h={sh} />
            {p.parts.map((x, i) => {
              const s: Slot = { t: "part", i };
              const left = (from / units) * 100;
              from += x.wide;
              return <button key={i} className={same(s) ? "on" : ""} style={{ left: `${left}%`, width: `${(x.wide / units) * 100}%` }} aria-label={`Part ${i + 1} of the strip`} title="What the strip shows here" aria-pressed={same(s)} onClick={() => p.onPart(i)} onDragOver={p.over} onDrop={(e) => p.drop(e, s)} />;
            })}
          </div>
        )}
        {m.dials > 0 && (
          <div className="deck-face-dials" style={{ width: wide }}>
            {p.dialNames.map((name, i) => {
              const s: Slot = { t: "dial", i, side: "turn" };
              return <button key={i} className={same(s) ? "on" : ""} title={name} aria-label={`Dial ${i + 1}: ${name || "nothing"}`} aria-pressed={same(s)} onClick={() => p.onDial(i)} onDragOver={p.over} onDrop={(e) => p.drop(e, s)} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/** What is in the chosen place, with what it can be told. */
function Chosen({ it, name, pages, plain, blocks, onChange, onNewPage }: { blocks: InfoBlock[]; it: DeckItem | null | undefined; name?: string; pages: { id: string; name: string }[]; plain: boolean; onChange: (it: DeckItem | null, tag?: string) => void; onNewPage: (then: (id: string) => void) => void }) {
  const [signs, setSigns] = useState(false);
  if (!it) return <p className="muted">Nothing. Choose something below.</p>;
  const e = deckEntry(it.id);
  const o = e ? optionsOf(e, it) : {};
  const opt = (id: string, v: string) => onChange({ ...it, opt: { ...it.opt, [id]: v } }, `${it.id}:${id}`);
  const word = (label: string) => {
    const { label: _was, ...rest } = it;
    onChange(label ? { ...rest, label } : rest, `${it.id}:label`);
  };
  return (
    <div className="deck-chosen">
      <div className="deck-chosen-name">
        {e && <Sign name={(it.icon as DeckSign | undefined) ?? e.icon} />}
        <b>{name}</b>
        <span className="spacer" />
        <button className="link" onClick={() => onChange(null)}>
          Remove
        </button>
      </div>
      <p className="muted small">{e?.hint ?? "This version of Superconductor does not know it; the key is empty until one does."}</p>
      {e?.opts?.map((x) => <Option key={x.id} o={x} value={o[x.id] ?? ""} pages={pages} blocks={blocks} onNewPage={onNewPage} onChange={(v) => opt(x.id, v)} />)}
      {!plain && e && (
        <div className="deck-words">
          <input value={it.label ?? ""} maxLength={24} placeholder="Its own name" aria-label="Your own name for this key" onChange={(ev) => word(ev.target.value)} />
          <button onClick={() => setSigns(!signs)}>{signs ? "Close" : "Sign…"}</button>
          {it.icon && (
            <button
              className="link"
              onClick={() => {
                const { icon: _was, ...rest } = it;
                onChange(rest);
              }}
            >
              Its usual one
            </button>
          )}
        </div>
      )}
      {signs && (
        <Signs
          onPick={(icon) => {
            onChange({ ...it, icon });
            setSigns(false);
          }}
        />
      )}
    </div>
  );
}
function Option({ o, value, pages, blocks, onChange, onNewPage }: { blocks: InfoBlock[]; o: DeckOption; value: string; pages: { id: string; name: string }[]; onChange: (v: string) => void; onNewPage: (then: (id: string) => void) => void }) {
  return (
    <label className="deck-option">
      <span className="muted small">{o.label}</span>
      {o.kind === "choice" && (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {o.choices?.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      )}
      {o.kind === "page" && (
        <select value={value} onChange={(e) => (e.target.value === "+" ? onNewPage(onChange) : onChange(e.target.value))}>
          {!pages.some((p) => p.id === value) && <option value={value}>A page that is gone</option>}
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="+">A new page…</option>
        </select>
      )}
      {o.kind === "script" && (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {!value && <option value="">{blocks.length ? "Choose one…" : "No script has said anything yet"}</option>}
          {value && !blocks.some((b) => b.id === value) && <option value={value}>{value} (not there now)</option>}
          {blocks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label} ({b.id})
            </option>
          ))}
        </select>
      )}
      {o.kind === "text" && <input value={value} placeholder={o.hint} onChange={(e) => onChange(e.target.value)} />}
      {o.kind === "long" && <textarea rows={4} value={value} placeholder={o.hint} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}
function Signs({ onPick }: { onPick: (icon: string) => void }) {
  const [search, setSearch] = useState("");
  const shown = search.trim() ? findPictures(search, true) : Object.keys(PICTURES);
  return (
    <div className="deck-signs">
      <input autoFocus value={search} placeholder="Search: rocket, key, bug…" aria-label="Search signs" onChange={(e) => setSearch(e.target.value)} />
      <div className="deck-signs-grid">
        {shown.map((i) => (
          <button key={i} title={pictureName(i)} aria-label={pictureName(i)} onClick={() => onPick(`p:${i}`)}>
            <Sign name={`p:${i}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Everything there is, by what it is about; only what can go in the chosen place, when one is. */
function Catalogue({ slot, news, dials, chosen, onPick }: { slot: Slot | null; news: boolean; dials: boolean; chosen?: string; onPick: (e: DeckEntry) => void }) {
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const list = DECK_ENTRIES.filter((e) => (slot ? usable(e, slot, news) : e.key || (dials && (e.turn || e.strip)))).filter((e) => words.every((w) => `${e.label} ${e.hint} ${e.group}`.toLowerCase().includes(w)));
  return (
    <div className="deck-catalogue">
      <input value={search} placeholder="Search what there is" aria-label="Search what there is" onChange={(e) => setSearch(e.target.value)} />
      <div className="deck-catalogue-list">
        {DECK_GROUPS.map((g) => {
          const some = list.filter((e) => e.group === g);
          return some.length ? (
            <section key={g}>
              <h3>{g}</h3>
              {some.map((e) => (
                <button key={e.id} draggable className={chosen === e.id ? "on" : ""} title={e.hint} onDragStart={(x) => x.dataTransfer.setData(DRAG, `new:${e.id}`)} onClick={() => onPick(e)}>
                  <Sign name={e.icon} />
                  <span>
                    {e.label}
                    <span className="muted small">{e.hint}</span>
                  </span>
                </button>
              ))}
            </section>
          ) : null;
        })}
        {!list.length && <p className="muted small">Nothing by that name{slot ? " for this place" : ""}.</p>}
      </div>
    </div>
  );
}
