// The preload of the Stream Deck's windows (src/main/deckwindows.ts): frames in, presses out, and nothing else of the app.
import { contextBridge, ipcRenderer } from "electron";
import type { DeckApi } from "../shared/deck.ts";

const on =
  <A extends unknown[]>(channel: string) =>
  (listener: (...args: A) => void) =>
    void ipcRenderer.on(channel, (_e, ...args) => listener(...(args as A)));

const api: DeckApi = {
  ready: () => ipcRenderer.send("deckwin:ready"),
  attach: (id, usbModel, label) => ipcRenderer.send("deckwin:attach", id, usbModel, label),
  detach: (id) => ipcRenderer.send("deckwin:detach", id),
  problem: (id, label, text) => ipcRenderer.send("deckwin:problem", id, label, text),
  input: (id, e) => ipcRenderer.send("deckwin:input", id, e),
  size: (w, h) => ipcRenderer.send("deckwin:size", w, h),
  set: (change) => ipcRenderer.send("deckwin:set", change),
  goneDark: () => ipcRenderer.send("deckwin:dark"),
  onFrame: on("deckwin:frame"),
  onSettings: on("deckwin:settings"),
  onGoDark: on("deckwin:goDark"),
};
contextBridge.exposeInMainWorld("deck", api);
