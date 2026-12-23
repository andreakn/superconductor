// Per-machine UI preferences, kept in the window's localStorage.
import { useEffect, useState } from "react";
import { type ChatShow, SHOW_ALL } from "../../shared/chat.ts";
import { lookDataset } from "../../shared/look.ts";
import { parseSpeechPrefs, type SpeechPrefs } from "../../shared/speech.ts";
import { COLOR_SCHEMES, type ColorScheme, type Theme } from "../../shared/types.ts";

export function getTheme(): Theme {
  return (localStorage.getItem("superconductor-theme") as Theme) || "system";
}

export function applyTheme(theme: Theme): void {
  localStorage.setItem("superconductor-theme", theme);
  if (!peerLook) paintLook(getColorScheme(), theme);
  window.superconductor.setTheme(theme);
}

export function getColorScheme(): ColorScheme {
  const saved = localStorage.getItem("superconductor-color-scheme");
  return COLOR_SCHEMES.find((s) => s.id === saved)?.id ?? "ember";
}

/** Ember is the stylesheet's own :root palette; any other scheme is a data-scheme block in styles.css. */
export function applyColorScheme(scheme: ColorScheme): void {
  localStorage.setItem("superconductor-color-scheme", scheme);
  if (!peerLook) paintLook(scheme, getTheme());
  window.superconductor.setColorScheme(scheme);
}

/** The look of the peer the window shows (null: this machine's own is shown). While set, saving this machine's look does not repaint. */
let peerLook: { scheme: unknown; theme: unknown } | null = null;

function paintLook(scheme: unknown, theme: unknown): void {
  const d = lookDataset(scheme, theme);
  const el = document.documentElement.dataset;
  if (d.scheme) el.scheme = d.scheme;
  else delete el.scheme;
  if (d.theme) el.theme = d.theme;
  else delete el.theme;
}

/** Shows a peer's look on the page only: nothing is saved, and the native window and Offstage keep this machine's look. */
export function showLook(scheme: unknown, theme: unknown): void {
  peerLook = { scheme, theme };
  paintLook(scheme, theme);
}

/** This machine's own look again, from what is saved. */
export function restoreOwnLook(): void {
  peerLook = null;
  paintLook(getColorScheme(), getTheme());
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

const SPEECH_KEY = "superconductor-speech";

/** Speech to text on this machine: off until turned on, the language spoken and the model chosen. */
export function getSpeechPrefs(): SpeechPrefs {
  return parseSpeechPrefs(localStorage.getItem(SPEECH_KEY), navigator.language);
}

export function setSpeechPrefs(change: Partial<SpeechPrefs>): void {
  localStorage.setItem(SPEECH_KEY, JSON.stringify({ ...getSpeechPrefs(), ...change }));
  window.dispatchEvent(new Event(SPEECH_KEY));
}

/** The choices, kept in step between Settings and the microphone buttons. */
export function useSpeechPrefs(): SpeechPrefs {
  const [prefs, setPrefs] = useState(getSpeechPrefs);
  useEffect(() => {
    const on = () => setPrefs(getSpeechPrefs());
    window.addEventListener(SPEECH_KEY, on);
    return () => window.removeEventListener(SPEECH_KEY, on);
  }, []);
  return prefs;
}
