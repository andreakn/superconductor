// The one song preview playing (30 seconds, from Apple Music or Deezer): a
// single audio element for the whole window, so it keeps playing when the
// song card that started it closes. Components follow it with usePreview().
import { useSyncExternalStore } from "react";
import type { SongPreview } from "../../shared/types.ts";

const api = window.superconductor;

export type PreviewState = {
  /** The feature name whose song it is; null when nothing is loaded. */
  name: string | null;
  preview?: SongPreview;
  status: "idle" | "finding" | "playing" | "paused" | "none";
  /** 0..1 through the preview. */
  progress: number;
};

let state: PreviewState = { name: null, status: "idle", progress: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<PreviewState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};

let audio: HTMLAudioElement | null = null;
function player(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.volume = 0.8;
  audio.addEventListener("timeupdate", () => set({ progress: audio!.duration ? audio!.currentTime / audio!.duration : 0 }));
  audio.addEventListener("play", () => set({ status: "playing" }));
  audio.addEventListener("pause", () => state.status === "playing" && set({ status: "paused" }));
  audio.addEventListener("ended", () => stopPreview());
  return audio;
}

/** Plays the feature's song (finding its preview first); the same song again pauses or resumes it. */
export async function togglePreview(name: string): Promise<void> {
  const a = player();
  if (state.name === name && state.preview) {
    if (a.paused) void a.play();
    else a.pause();
    return;
  }
  a.pause();
  set({ name, preview: undefined, status: "finding", progress: 0 });
  const preview = await api.songPreview(name).catch(() => null);
  if (state.name !== name) return; // another song was asked for meanwhile
  if (!preview) return set({ status: "none" });
  set({ preview });
  a.src = preview.url;
  await a.play().catch(() => set({ status: "none" }));
}

export function stopPreview(): void {
  audio?.pause();
  set({ name: null, preview: undefined, status: "idle", progress: 0 });
}

export function usePreview(): PreviewState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}
