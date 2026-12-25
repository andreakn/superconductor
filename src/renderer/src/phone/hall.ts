// The phone's own hall. Every hall runs at once, and the desktop shows one of them; Offstage's phone layout follows a
// hall it picks itself, kept on the device (per instance), and never changes the desktop's (halls:* is not called
// from here). webapi.ts reads the state of that hall (GET api/state?hall=) and makes chats and features in it.
import { useSyncExternalStore } from "react";
import type { State } from "../../../shared/types.ts";
import { peerAt } from "../layout.ts";

/** What GET api/state answers (core/remote.ts RemoteHallState, and who is asking). */
export type HallState = {
  label: string;
  /** The machine's name: what the page calls itself after "Offstage". */
  host: string;
  /** This device's name, as it was paired. */
  device: string;
  hall: string;
  halls: { id: string; name: string }[];
  state: State;
  activity: { chatId: string; running: boolean; waiting: string[] }[];
};
/** All of it but the state, which lives in the store. */
export type Offstage = Omit<HallState, "state" | "activity">;

const peer = peerAt(location.pathname);
const KEY = `sc-remote-hall${peer ? `-${peer}` : ""}`;

/** The hall picked here ("": none yet, so the one the desktop shows). */
export const pickedHall = (): string => localStorage.getItem(KEY) ?? "";
/** The hall on this page: the one picked, else the desktop's as last read. What is made here goes there. */
export const shownHall = (): string => info?.hall ?? pickedHall();
/** Follows another hall: the page loads again, as the desktop's window does when it switches. */
export function pickHall(id: string): void {
  localStorage.setItem(KEY, id);
  location.reload();
}

let info: Offstage | null = null;
const listeners = new Set<() => void>();
/** The latest answer (webapi.ts, after each read of the state). */
export function noteOffstage({ label, host, device, hall, halls }: HallState): void {
  const next = { label, host, device, hall, halls };
  if (JSON.stringify(next) === JSON.stringify(info)) return;
  info = next;
  for (const l of [...listeners]) l();
}
export const useOffstage = (): Offstage | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => info,
  );
