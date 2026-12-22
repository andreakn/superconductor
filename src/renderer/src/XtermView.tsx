// One terminal's screen: xterm.js on a shell the main process runs (core/terminals.ts), its output and the user's input.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as Xterm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef } from "react";

const api = window.superconductor;
/** Fonts with the symbols fancy prompts use, before plain monospace. */
const TERMINAL_FONTS = `"MesloLGS NF", "Meslo LG M DZ for Powerline", "JetBrainsMono Nerd Font", "Hack Nerd Font", "FiraCode Nerd Font", "CaskaydiaCove Nerd Font"`;
const fontSetting = api.terminalFont();

export function XtermView({ id, visible }: { id: string; visible: boolean }) {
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
