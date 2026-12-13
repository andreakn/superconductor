import { FitAddon } from "@xterm/addon-fit";
import { Terminal as Xterm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { type Feature, isChat, type Terminal } from "../../shared/types.ts";
import { Scratchpad, useScratchVisible } from "./Scratchpad.tsx";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;
/** Fonts with the symbols fancy prompts use, before plain monospace. */
const TERMINAL_FONTS = `"MesloLGS NF", "Meslo LG M DZ for Powerline", "JetBrainsMono Nerd Font", "Hack Nerd Font", "FiraCode Nerd Font", "CaskaydiaCove Nerd Font"`;
const fontSetting = api.terminalFont();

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
              {terminals.map((t) => (
                <XtermView key={t.id} id={t.id} visible={t.id === active?.id} />
              ))}
            </div>
          )}
        </div>
        {showPad && <Scratchpad key={ws.id} ws={ws} onHide={() => setPadVisible(false)} />}
      </div>
    </div>
  );
}

function XtermView({ id, visible }: { id: string; visible: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const fit = useRef<FitAddon | null>(null);
  const term = useRef<Xterm | null>(null);

  useEffect(() => {
    const v = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const colours = () => ({ background: v("--card"), foreground: v("--text"), cursor: v("--accent"), selectionBackground: v("--accent-soft") });
    const t = new Xterm({
      fontFamily: `${TERMINAL_FONTS}, ${v("--mono")}`,
      fontSize: 12.5,
      cursorBlink: true,
      scrollback: 5000,
      theme: colours(),
    });
    // The colours follow the window: a new colour scheme or Light / Dark (on <html>), or the system turning dark.
    const recolour = () => {
      t.options.theme = colours();
    };
    const look = new MutationObserver(recolour);
    look.observe(document.documentElement, { attributes: true, attributeFilter: ["data-scheme", "data-theme"] });
    const systemDark = matchMedia("(prefers-color-scheme: dark)");
    systemDark.addEventListener("change", recolour);
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current!);
    void fontSetting.then((font) => {
      if (font) t.options.fontFamily = `${font}, ${v("--mono")}`;
    });
    term.current = t;
    fit.current = f;

    // Output that arrives before the saved buffer is already in it.
    let loaded = false;
    const off = api.onTermData((tid, data) => {
      if (tid === id && loaded) t.write(data);
    });
    void api.termBuffer(id).then((buf) => {
      loaded = true;
      t.write(buf);
    });
    // Like Git Bash: selecting text copies it; right-click copies a selection, or pastes when nothing is selected.
    const selected = t.onSelectionChange(() => {
      if (t.hasSelection()) void navigator.clipboard.writeText(t.getSelection()).catch(() => {});
    });
    const rightClick = (e: MouseEvent) => {
      e.preventDefault();
      if (t.hasSelection()) {
        void navigator.clipboard.writeText(t.getSelection()).catch(() => {});
        t.clearSelection();
      } else {
        void navigator.clipboard.readText().then((text) => text && t.paste(text)).catch(() => {});
      }
    };
    host.current!.addEventListener("contextmenu", rightClick);
    const hostEl = host.current!;
    const input = t.onData((d) => api.termWrite(id, d));
    const resized = t.onResize(({ cols, rows }) => api.termResize(id, cols, rows));

    const observer = new ResizeObserver(() => {
      if (host.current?.offsetParent) f.fit();
    });
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      look.disconnect();
      systemDark.removeEventListener("change", recolour);
      off();
      selected.dispose();
      hostEl.removeEventListener("contextmenu", rightClick);
      input.dispose();
      resized.dispose();
      t.dispose();
    };
  }, [id]);

  useEffect(() => {
    if (!visible) return;
    requestAnimationFrame(() => {
      fit.current?.fit();
      term.current?.focus();
    });
  }, [visible]);

  return <div className="xterm-host" ref={host} hidden={!visible} />;
}
