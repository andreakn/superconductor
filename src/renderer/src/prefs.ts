// Per-machine UI preferences, kept in the window's localStorage.
import { useEffect, useState } from "react";
import { type ChatShow, SHOW_ALL } from "../../shared/chat.ts";
import { COLOR_SCHEMES, type ColorScheme, type Theme } from "../../shared/types.ts";

export function getTheme(): Theme {
  return (localStorage.getItem("superconductor-theme") as Theme) || "system";
}

export function applyTheme(theme: Theme): void {
  localStorage.setItem("superconductor-theme", theme);
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  window.superconductor.setTheme(theme);
}

export function getColorScheme(): ColorScheme {
  const saved = localStorage.getItem("superconductor-color-scheme");
  return COLOR_SCHEMES.find((s) => s.id === saved)?.id ?? "ember";
}

/** Ember is the stylesheet's own :root palette; any other scheme is a data-scheme block in styles.css. */
export function applyColorScheme(scheme: ColorScheme): void {
  localStorage.setItem("superconductor-color-scheme", scheme);
  if (scheme === "ember") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = scheme;
  window.superconductor.setColorScheme(scheme);
}

export function notificationsOn(): boolean {
  return localStorage.getItem("superconductor-notifications") !== "off";
}

export function setNotifications(on: boolean): void {
  localStorage.setItem("superconductor-notifications", on ? "on" : "off");
}

/** What chats show besides the conversation (progress notes, thinking, tool calls); one choice for every chat. */
export function getChatShow(): ChatShow {
  try {
    return { ...SHOW_ALL, ...(JSON.parse(localStorage.getItem("superconductor-chat-show") ?? "{}") as Partial<ChatShow>) };
  } catch {
    return SHOW_ALL;
  }
}

export function setChatShow(show: ChatShow): void {
  localStorage.setItem("superconductor-chat-show", JSON.stringify(show));
  window.dispatchEvent(new Event("superconductor-chat-show"));
}

/** The choice, kept in step across every open chat. */
export function useChatShow(): ChatShow {
  const [show, setShow] = useState(getChatShow);
  useEffect(() => {
    const on = () => setShow(getChatShow());
    window.addEventListener("superconductor-chat-show", on);
    return () => window.removeEventListener("superconductor-chat-show", on);
  }, []);
  return show;
}

const SKIN_KEY = "superconductor-skin";

/** The opt-in psychedelic rainbow skin (off by default). */
export function psychedelicOn(): boolean {
  return localStorage.getItem(SKIN_KEY) === "psychedelic";
}

/** Persists the choice and sets/clears `data-skin="psychedelic"` on <html>; every skin rule in styles.css hangs off it. */
export function applyPsychedelic(on: boolean): void {
  if (on) localStorage.setItem(SKIN_KEY, "psychedelic");
  else localStorage.removeItem(SKIN_KEY);
  if (on) document.documentElement.dataset.skin = "psychedelic";
  else delete document.documentElement.dataset.skin;
}
