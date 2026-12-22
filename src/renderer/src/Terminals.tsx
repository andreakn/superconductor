import { Suspense, useEffect, useState } from "react";
import { chunks, lazyFrom } from "./chunks.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { type Feature, isChat, type Terminal } from "../../shared/types.ts";
import { Scratchpad, useScratchVisible } from "./Scratchpad.tsx";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;
/** xterm.js (and its stylesheet) load with the first terminal shown, not with the window. */
const XtermView = lazyFrom(chunks.chunk(() => import("./XtermView.tsx")), (m) => m.XtermView);

/** All open terminals, kept current from the main process. */
export function useTerminals(): Terminal[] {
  const [list, setList] = useState<Terminal[]>([]);
  useEffect(() => {
    void api.terminals().then(setList);
    return api.onTerminalsChanged(setList);
  }, []);
  return list;
}

/** Whether a feature's or chat's terminal drawer is open (kept per feature) and which tab shows. */
export function useTerminalDrawer(f: Feature) {
  const key = `superconductor-term-open-${f.id}`;
  const [open, setOpenRaw] = useState(() => localStorage.getItem(key) === "1");
  const [activeId, setActiveId] = useState<string | null>(null);
  const setOpen = (o: boolean) => {
    setOpenRaw(o);
    localStorage.setItem(key, o ? "1" : "0");
  };
  /** Opens the drawer on one terminal. */
  const show = (id: string) => {
    setActiveId(id);
    setOpen(true);
  };
  return { open, setOpen, activeId, setActiveId, show };
}

/** The workspace's terminal drawer: tabs for the run script and shells. */
export function TerminalPanel(props: {
  ws: Feature;
  terminals: Terminal[];
  open: boolean;
  setOpen: (open: boolean) => void;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
}) {
  const { ws, terminals, open, activeId } = props;
  const active = terminals.find((t) => t.id === activeId) ?? terminals.at(-1);
  const [height, setHeight] = useState(() => Number(localStorage.getItem("superconductor-term-height")) || 260);
  const [padVisible, setPadVisible] = useScratchVisible();
  const showPad = open && padVisible;

  // Where the "+" menu opens (fixed, so the scrolling tab strip does not clip it).
  const [picking, setPicking] = useState<{ x: number; y: number } | null>(null);

  /** A shell in one of the feature's repos, or (no repo) in the feature folder. */
  async function newShell(repo?: string) {
    setPicking(null);
    const r = await api.openShell(ws.id, repo);
    if (r.ok) {
      props.setActiveId(r.value.id);
      props.setOpen(true);
    } else void tell(r.error);
  }

  const folder = isChat(ws) ? "the chat's folder" : "the feature folder";
  const menu = picking && (
    <div className="menu" style={{ left: picking.x, bottom: window.innerHeight - picking.y }} onMouseLeave={() => setPicking(null)}>
      {ws.repos.map((r) => (
        <button key={r.name} onClick={() => newShell(r.name)}>
          Terminal in {r.name}/
        </button>
      ))}
      <button onClick={() => newShell()}>Terminal in {folder}</button>
    </div>
  );
  const openMenu = (e: React.MouseEvent<HTMLElement>) => {
    // No repos (a chat): the folder is the only place, so no one-item menu.
    if (ws.repos.length === 0) return void newShell();
    const r = e.currentTarget.getBoundingClientRect();
    setPicking(picking ? null : { x: r.left, y: r.top });
  };

  function startResize(e: React.MouseEvent) {
    const startY = e.clientY;
    const startH = height;
    const move = (ev: MouseEvent) => setHeight(Math.min(window.innerHeight - 200, Math.max(120, startH + startY - ev.clientY)));
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setHeight((h) => (localStorage.setItem("superconductor-term-height", String(h)), h));
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  if (ws.archived) return null;

  return (
    <div className={`term-panel${open ? " open" : ""}`} style={open ? { height } : undefined}>
      {open && <div className="term-resize" onMouseDown={startResize} />}
      <div className="term-split">
        <div className="term-main">
          <div className="term-bar">
            <button className="link term-toggle" onClick={() => props.setOpen(!open)} title={open ? "Hide terminals" : "Show terminals"}>
              {open ? "▾" : "▸"} Terminal
            </button>
            {terminals.map((t) => (
              <div
                key={t.id}
                className={`term-tab${t.id === active?.id && open ? " active" : ""}`}
                onClick={() => {
                  props.setActiveId(t.id);
                  props.setOpen(true);
                }}
              >
                <span className={`dot ${t.exitCode === undefined ? "setup-ok" : t.exitCode === 0 ? "" : "setup-failed"}`} />
                {t.title}
                <button
                  className="tab-close"
                  title="Close"
                  onClick={(e) => {
                    e.stopPropagation();
                    void api.closeTerminal(t.id);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
            <button className="tab-new" title={ws.repos.length === 0 ? `New terminal in ${folder}` : "New terminal"} onClick={openMenu}>
              +
            </button>
            {menu}
            {!showPad && (
              <button
                className="link term-toggle scratch-show"
                title="Show the scratchpad beside the terminals"
                onClick={() => {
                  setPadVisible(true);
                  props.setOpen(true);
                }}
              >
                ◂ Scratchpad
              </button>
            )}
          </div>
          {open && (
            <div className="term-body">
              {terminals.length === 0 && (
                <div className="term-empty muted">
                  No terminals.{" "}
                  {ws.repos.map((r) => (
                    <button key={r.name} className="link" onClick={() => newShell(r.name)}>
                      Open one in {r.name}/
                    </button>
                  ))}
                  <button className="link" onClick={() => newShell()}>
                    {ws.repos.length === 0 ? `Open one in ${folder}` : `in ${folder}`}
                  </button>
                </div>
              )}
              {/* Its own boundary: a terminal that fails (its chunk gone after a rebuild, say) never takes the chat with it. */}
              <ErrorBoundary pane="The terminal" resetKey={ws.id}>
                <Suspense fallback={null}>
                  {terminals.map((t) => (
                    <XtermView key={t.id} id={t.id} visible={t.id === active?.id} />
                  ))}
                </Suspense>
              </ErrorBoundary>
            </div>
          )}
        </div>
        {showPad && <Scratchpad key={ws.id} ws={ws} onHide={() => setPadVisible(false)} />}
      </div>
    </div>
  );
}
