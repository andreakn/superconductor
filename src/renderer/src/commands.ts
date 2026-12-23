// Menu commands and in-app requests, as window events, so any component can
// react without threading callbacks through the tree.
import { useEffect, useRef } from "react";
import type { MenuCommand } from "../../shared/types.ts";

/**
 * openChat:<id> opens a chat wherever it is (its repo's tab, or the feature's); selectChat:<id> picks it among the tabs shown;
 * mainChat:<feature id> shows that feature's central chat (the conductor);
 * attached:<feature id> says files were just attached in one of its chats (its Attachments tab reads them again);
 * speechSettings opens Configure at Speech to text;
 * moved:<feature id> says a feature or chat left for another hall (a chat on screen gives way to the newest other chat).
 */
export type Command = MenuCommand | `selectChat:${string}` | `openChat:${string}` | `mainChat:${string}` | `breakOut:${string}` | `openFeature:${string}` | "openCoda" | "speechSettings" | `openEnded:${string}` | `attached:${string}` | `moved:${string}`;

export function dispatch(command: Command): void {
  window.dispatchEvent(new CustomEvent<Command>("superconductor-command", { detail: command }));
}

/** Calls `handler` for every command; it always sees the latest props. */
export function useCommand(handler: (command: Command) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = (e: Event) => ref.current((e as CustomEvent<Command>).detail);
    window.addEventListener("superconductor-command", listener);
    return () => window.removeEventListener("superconductor-command", listener);
  }, []);
}

window.superconductor.onMenuCommand(dispatch);
