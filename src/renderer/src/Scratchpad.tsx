import { useEffect, useRef, useState } from "react";
import { type Feature, isChat, type ScratchNote } from "../../shared/types.ts";
import { SCRATCH_CHANGED, SCRATCH_FLUSH } from "./NoteToSelf.tsx";
import { askConfirm, tell } from "./Dialog.tsx";

const api = window.superconductor;
const WIDTH_KEY = "superconductor-scratch-width";
const SAVE_AFTER_MS = 500;

/** Whether the scratchpad shows beside the terminals (one setting for every feature, like the drawer's height). */
export function useScratchVisible() {
  const [visible, setRaw] = useState(() => localStorage.getItem("superconductor-scratch-show") !== "0");
  const setVisible = (v: boolean) => {
    setRaw(v);
    localStorage.setItem("superconductor-scratch-show", v ? "1" : "0");
  };
  return [visible, setVisible] as const;
}

/**
 * The scratchpad on the right of the terminal drawer: tabs of plain notes, each
 * saved on its own as you type (core/scratchpad.ts says where they live).
 */
export function Scratchpad({ ws, onHide }: { ws: Feature; onHide: () => void }) {
  const activeKey = `superconductor-scratch-active-${ws.id}`;
  const [notes, setNotes] = useState<ScratchNote[] | null>(null);
  const [activeId, setActiveRaw] = useState<string | null>(() => localStorage.getItem(activeKey));
  const [text, setText] = useState("");
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [width, setWidth] = useState(() => Number(localStorage.getItem(WIDTH_KEY)) || 360);
  const [picking, setPicking] = useState<{ x: number; y: number } | null>(null);

  // What is typed but not saved yet, and the timer that saves it.
  const pending = useRef<{ id: string; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    return p ? api.scratchWrite(ws.id, p.id, p.text).then((r) => void (!r.ok && void tell(r.error))) : Promise.resolve();
  };
  // Bumped to read the shown note again (a note to self was appended to it).
  const [readAgain, setReadAgain] = useState(0);

  const refresh = async () => {
    const r = await api.scratchList(ws.id);
    if (r.ok) setNotes(r.value);
  };
  useEffect(() => {
    void refresh();
    // Note to self… (NoteToSelf.tsx): what is typed is saved before it appends (so it is not lost, nor written over
    // the new entry afterwards), and the notes are read again after. Any feature's: repo and hall notes are shared.
    const before = (e: Event) => (e as CustomEvent<{ wait: Promise<void>[] }>).detail.wait.push(flush());
    const after = () => {
      void refresh();
      setReadAgain((n) => n + 1);
    };
    window.addEventListener(SCRATCH_FLUSH, before);
    window.addEventListener(SCRATCH_CHANGED, after);
    return () => {
      window.removeEventListener(SCRATCH_FLUSH, before);
      window.removeEventListener(SCRATCH_CHANGED, after);
      void flush();
    };
  }, []);

  const active = notes?.find((n) => n.id === activeId) ?? notes?.at(0);
  const setActive = (id: string) => {
    void flush();
    setActiveRaw(id);
    localStorage.setItem(activeKey, id);
  };

  // Each time a note is shown it is read afresh: an agent, or another feature with the same repo, may have written it.
  useEffect(() => {
    if (!active) return;
    let gone = false;
    void api.scratchRead(ws.id, active.id).then((r) => {
      if (gone) return;
      setText(r.ok ? r.value : "");
      setLoadedId(active.id);
    });
    return () => {
      gone = true;
    };
  }, [active?.id, readAgain]);

  const edit = (value: string) => {
    if (!active) return;
    setText(value);
    pending.current = { id: active.id, text: value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  };

  async function create(repo?: string) {
    setPicking(null);
    void flush();
    const r = await api.scratchCreate(ws.id, repo);
    if (!r.ok) return void tell(r.error);
    await refresh();
    setActive(r.value.id);
  }

  async function close(n: ScratchNote) {
    await flush();
    const r = await api.scratchRead(ws.id, n.id);
    const shared =
      n.kind === "repo" ? ` It is ${n.repo}'s note, shared by every feature with ${n.repo}.` : n.kind === "hall" ? " It is the hall's note to self, shown in every feature in this hall." : "";
    if (r.ok && r.value.trim() && !(await askConfirm(`Delete the note "${n.name}"? Its text is thrown away.${shared}`, { danger: true }))) return;
    const d = await api.scratchDelete(ws.id, n.id);
    if (!d.ok) return void tell(d.error);
    await refresh();
  }

  const folder = isChat(ws) ? "the chat" : "the feature";
  const openMenu = (e: React.MouseEvent<HTMLElement>) => {
    // No repos (a chat): the folder is the only place, so no one-item menu.
    if (ws.repos.length === 0) return void create();
    const r = e.currentTarget.getBoundingClientRect();
    setPicking(picking ? null : { x: r.left, y: r.top });
  };
  const menu = picking && (
    <div className="menu" style={{ left: picking.x, bottom: window.innerHeight - picking.y }} onMouseLeave={() => setPicking(null)}>
      <button onClick={() => create()}>Notes for {folder}</button>
      {ws.repos.map((r) => (
        <button key={r.name} onClick={() => create(r.name)}>
          Notes for {r.name}/
        </button>
      ))}
    </div>
  );

  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const max = () => Math.max(220, window.innerWidth - 480);
    const move = (ev: MouseEvent) => setWidth(Math.min(max(), Math.max(180, startW + startX - ev.clientX)));
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setWidth((w) => (localStorage.setItem(WIDTH_KEY, String(w)), w));
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  return (
    <>
      <div className="scratch-resize" onMouseDown={startResize} title="Drag to resize the scratchpad" />
      <div className="scratch-pane" style={{ width }}>
        <div className="term-bar">
          <button className="link term-toggle" onClick={onHide} title="Hide the scratchpad">
            ▾ Scratchpad
          </button>
          {notes?.map((n) => (
            <div
              key={n.id}
              className={`term-tab${n.id === active?.id ? " active" : ""}`}
              title={
                n.kind === "repo" ? `${n.repo}'s note, the same in every feature with ${n.repo}` : n.kind === "hall" ? "This hall's note to self" : `scratchpad/${n.name}.md in ${folder}'s folder`
              }
              onClick={() => setActive(n.id)}
            >
              {n.kind === "hall" ? `⌂ ${n.name}` : n.name}
              <button
                className="tab-close"
                title="Close (deletes the note)"
                onClick={(e) => {
                  e.stopPropagation();
                  void close(n);
                }}
              >
                ×
              </button>
            </div>
          ))}
          <button className="tab-new" title={ws.repos.length === 0 ? `New note for ${folder}` : "New note"} onClick={openMenu}>
            +
          </button>
          {menu}
        </div>
        {active && loadedId === active.id ? (
          <textarea
            key={active.id}
            className="scratch-text"
            value={text}
            spellCheck={false}
            placeholder={active.kind === "repo" ? `Notes for ${active.repo}, in every feature with it…` : active.kind === "hall" ? "Notes for this hall, in every feature in it…" : `Notes for ${folder}…`}
            onChange={(e) => edit(e.target.value)}
            onBlur={() => void flush()}
          />
        ) : (
          notes?.length === 0 && (
            <div className="term-empty muted">
              No notes.{" "}
              <button className="link" onClick={() => create()}>
                New note for {folder}
              </button>
              {ws.repos.map((r) => (
                <button key={r.name} className="link" onClick={() => create(r.name)}>
                  for {r.name}/
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </>
  );
}
