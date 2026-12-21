/**
 * Should this start leave the user's frontmost app alone (window not raised; on macOS not shown at all, see `hidesBackgroundWindow`)?
 *
 * - `SUPERCONDUCTOR_BACKGROUND=1|true` or `--background`: yes.
 * - `SUPERCONDUCTOR_BACKGROUND=0` (or `false`): never, even with a throwaway data folder or from an agent.
 * - Otherwise yes when `SUPERCONDUCTOR_DATA` is set: a throwaway state folder means a test or
 *   screenshot run (agents checking a change), which should not steal focus.
 * - And yes when an agent starts it: `SUPERCONDUCTOR=1` (every Superconductor chat, Claude or
 *   Copilot) or `CLAUDECODE` (Claude Code's shell, in or out of Superconductor). Such a start
 *   without a data folder of its own hits the user's running instance (`second-instance`),
 *   which then stays where it is too.
 * A plain start (`npm start`, Dock, `superconductor`) comes to the front as always.
 */
export function startsInBackground(env: Record<string, string | undefined>, argv: readonly string[]): boolean {
  const flag = env.SUPERCONDUCTOR_BACKGROUND?.trim().toLowerCase();
  if (flag === "0" || flag === "false") return false;
  if (flag === "1" || flag === "true") return true;
  if (argv.includes("--background")) return true;
  return Boolean(env.SUPERCONDUCTOR_DATA) || env.SUPERCONDUCTOR === "1" || Boolean(env.CLAUDECODE);
}

/**
 * Does a background start keep its window hidden instead of showing it inactive?
 * On macOS, `showInactive()` orders the window in front of every other app's windows
 * (`orderFrontRegardless`), so a test run still landed on top of the user's work. A window that is
 * never shown still renders there (the page stays `visible`, animation frames run) and the Chrome
 * DevTools protocol's `Page.captureScreenshot` and `capturePage()` still work, so it stays hidden;
 * clicking its Dock icon shows it. Windows and Linux are untested hidden, so they keep `showInactive()`.
 */
export function hidesBackgroundWindow(platform: NodeJS.Platform): boolean {
  return platform === "darwin";
}

/** What a second start tells the running instance (Electron's single-instance `additionalData`). */
export interface SecondStart {
  background?: boolean;
}

/** Should the running instance raise its window for this second start? Not for a background (agent/test) one. */
export function raisesForSecondStart(data: unknown): boolean {
  return !(data && typeof data === "object" && (data as SecondStart).background === true);
}

/** What a click on the Dock icon (app "activate") does with the main window: the window's own state, not the app's window count. */
export type DockActivation = "create" | "show" | "none";

/**
 * Decided by the main window alone: other windows (the agents' hidden page browser, src/main/pagebrowser.ts) do not
 * count. None, or closed (destroyed): make one. Hidden (a background start, core/background.ts): show it.
 */
export function dockActivation(main: { isDestroyed(): boolean; isVisible(): boolean } | null): DockActivation {
  if (!main || main.isDestroyed()) return "create";
  return main.isVisible() ? "none" : "show";
}
