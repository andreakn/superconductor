import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { ChatEvent } from "../shared/chat.ts";
import type { ColorScheme, SuperconductorApi, MenuCommand, State, Terminal, Theme, UpdateRun } from "../shared/types.ts";
import { INVOKE_CHANNELS, type InvokeMethod } from "../shared/api-channels.ts";

const invoke =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);
/** Every method that calls a channel and waits for its answer: one table with the browser's (shared/api-channels.ts). */
const invokers = Object.fromEntries(Object.entries(INVOKE_CHANNELS).map(([method, channel]) => [method, invoke(channel)])) as Record<InvokeMethod, (...args: unknown[]) => Promise<unknown>>;

/** Whether the window shows a peer (the main process says so on radio:select): then its events are the ones shown. */
let remoteMode = false;
ipcRenderer.on("remote:mode", (_e, on: boolean) => {
  remoteMode = on;
});

const api: SuperconductorApi = {
  ...invokers,
  onTodoListChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("todolist:changed", handler);
    return () => ipcRenderer.removeListener("todolist:changed", handler);
  },
  onReleaseNews: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("release:news", handler);
    return () => ipcRenderer.removeListener("release:news", handler);
  },
  onAutoArchived: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("feature:autoArchived", handler);
    return () => ipcRenderer.removeListener("feature:autoArchived", handler);
  },
  onRevision: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("feature:revision", handler);
    return () => ipcRenderer.removeListener("feature:revision", handler);
  },
  onStateChanged: (listener) => {
    // The window's own state, or (while a peer is selected) the peer's: "remote:mode" says which.
    const own = (_e: unknown, s: State) => !remoteMode && listener(s);
    const peer = (_e: unknown, s: State) => remoteMode && listener(s);
    ipcRenderer.on("state:changed", own);
    ipcRenderer.on("remote:state", peer);
    return () => {
      ipcRenderer.removeListener("state:changed", own);
      ipcRenderer.removeListener("remote:state", peer);
    };
  },

  onSupervisorNews: (listener) => {
    const handler = (_e: unknown, text: string) => listener(text);
    ipcRenderer.on("supervisor:news", handler);
    return () => ipcRenderer.removeListener("supervisor:news", handler);
  },
  onHallsChanged: (listener) => {
    const handler = (_e: unknown, view: Parameters<typeof listener>[0]) => listener(view);
    ipcRenderer.on("halls:changed", handler);
    return () => ipcRenderer.removeListener("halls:changed", handler);
  },

  onPlanningNew: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("planning:new", handler);
    return () => ipcRenderer.removeListener("planning:new", handler);
  },
  onLinerNotes: (listener) => {
    const changed = () => listener(null);
    const progress = (_e: unknown, p: { done: number; total: number }) => listener(p);
    ipcRenderer.on("linernotes:changed", changed);
    ipcRenderer.on("linernotes:progress", progress);
    return () => {
      ipcRenderer.removeListener("linernotes:changed", changed);
      ipcRenderer.removeListener("linernotes:progress", progress);
    };
  },
  reportWatching: (featureId) => ipcRenderer.send("watch:report", featureId),
  reportDeck: (report) => ipcRenderer.send("deck:report", report),
  reportSeen: (visible, read) => ipcRenderer.send("deck:seen", visible, read),
  onPauseChanged: (listener) => {
    const handler = (_e: unknown, status: Parameters<typeof listener>[0]) => listener(status);
    ipcRenderer.on("pause:changed", handler);
    return () => ipcRenderer.removeListener("pause:changed", handler);
  },
  onDeckChanged: (listener) => {
    const handler = (_e: unknown, status: Parameters<typeof listener>[0]) => listener(status);
    ipcRenderer.on("deck:changed", handler);
    return () => ipcRenderer.removeListener("deck:changed", handler);
  },

  onAutopilotNews: (listener) => {
    const handler = (_e: unknown, n: { featureId: string; text: string; landed: boolean; fight?: boolean }) => listener(n);
    ipcRenderer.on("autopilot:news", handler);
    return () => ipcRenderer.removeListener("autopilot:news", handler);
  },

  pathForFile: (file: File) => webUtils.getPathForFile(file),
  onAuditionsChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("auditions:changed", handler);
    return () => ipcRenderer.removeListener("auditions:changed", handler);
  },
  onAutomationsChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("automations:changed", handler);
    return () => ipcRenderer.removeListener("automations:changed", handler);
  },
  onTuningChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("tuning:changed", handler);
    return () => ipcRenderer.removeListener("tuning:changed", handler);
  },
  onCodaFinished: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("coda:finished", handler);
    return () => ipcRenderer.removeListener("coda:finished", handler);
  },
  onLessonsChanged: (listener) => {
    const handler = (_e: unknown, repo: string) => listener(repo);
    ipcRenderer.on("lessons:changed", handler);
    return () => ipcRenderer.removeListener("lessons:changed", handler);
  },
  onOverlapsChanged: (listener) => {
    const handler = (_e: unknown, all: Parameters<typeof listener>[0]) => listener(all);
    ipcRenderer.on("overlaps:changed", handler);
    return () => ipcRenderer.removeListener("overlaps:changed", handler);
  },
  onRemoteReset: (listener) => {
    const handler = () => remoteMode && listener();
    ipcRenderer.on("remote:reset", handler);
    return () => ipcRenderer.removeListener("remote:reset", handler);
  },
  onRemoteLost: (listener) => {
    const handler = (_e: unknown, why: string) => listener(why);
    ipcRenderer.on("remote:lost", handler);
    return () => ipcRenderer.removeListener("remote:lost", handler);
  },
  onChatEvent: (listener) => {
    const own = (_e: unknown, chatId: string, event: ChatEvent) => !remoteMode && listener(chatId, event);
    const peer = (_e: unknown, chatId: string, event: ChatEvent) => remoteMode && listener(chatId, event);
    ipcRenderer.on("chat:event", own);
    ipcRenderer.on("remote:chat", peer);
    return () => {
      ipcRenderer.removeListener("chat:event", own);
      ipcRenderer.removeListener("remote:chat", peer);
    };
  },



  onUpdateRun: (listener) => {
    const handler = (_e: unknown, run: UpdateRun | null) => listener(run);
    ipcRenderer.on("app:updateRun", handler);
    return () => ipcRenderer.removeListener("app:updateRun", handler);
  },
  onUpdateLog: (listener) => {
    const handler = (_e: unknown, line: string) => listener(line);
    ipcRenderer.on("app:updateLog", handler);
    return () => ipcRenderer.removeListener("app:updateLog", handler);
  },
  onLook: (listener) => {
    const handler = (_e: unknown, look: { scheme: ColorScheme; theme: Theme }) => listener(look);
    ipcRenderer.on("app:look", handler);
    return () => ipcRenderer.removeListener("app:look", handler);
  },
  setTheme: (theme) => ipcRenderer.send("app:theme", theme),
  setColorScheme: (scheme) => ipcRenderer.send("app:color-scheme", scheme),
  logRendererError: (text) => ipcRenderer.send("app:rendererError", text),
  focusWindow: () => ipcRenderer.send("window:focus"),
  setBadge: (count) => ipcRenderer.send("app:badge", count),
  onSpeechProgress: (listener) => {
    const handler = (_e: unknown, status: Parameters<typeof listener>[0]) => listener(status);
    ipcRenderer.on("speech:progress", handler);
    return () => ipcRenderer.removeListener("speech:progress", handler);
  },
  onMenuCommand: (listener) => {
    const handler = (_e: unknown, command: MenuCommand) => listener(command);
    ipcRenderer.on("menu:command", handler);
    return () => ipcRenderer.removeListener("menu:command", handler);
  },

  termWrite: (id, data) => ipcRenderer.send("term:write", id, data),
  termResize: (id, cols, rows) => ipcRenderer.send("term:resize", id, cols, rows),
  onTermData: (listener) => {
    // This window's terminals are not a peer's: while a peer is shown, they stay quiet.
    const handler = (_e: unknown, id: string, data: string) => !remoteMode && listener(id, data);
    ipcRenderer.on("term:data", handler);
    return () => ipcRenderer.removeListener("term:data", handler);
  },
  onTerminalsChanged: (listener) => {
    const handler = (_e: unknown, list: Terminal[]) => !remoteMode && listener(list);
    ipcRenderer.on("term:list", handler);
    return () => ipcRenderer.removeListener("term:list", handler);
  },
} as SuperconductorApi;

contextBridge.exposeInMainWorld("superconductor", api);
