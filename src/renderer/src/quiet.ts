// Quiet hours (shared/snooze.ts) as the window knows them: read from the config once, and again after a save.
import { inQuietHours, type QuietHours } from "../../shared/snooze.ts";
import { notificationsOn } from "./prefs.ts";

let quiet: QuietHours | undefined;

/** Reads the quiet hours again (after Configure saves). */
export function loadQuietHours(): void {
  void window.superconductor.config().then((c) => (quiet = c.config.quietHours));
}

/** Whether sounds and notifications are held now. */
export const quietNow = (): boolean => inQuietHours(quiet, new Date());

loadQuietHours();

/** Whether a system notification may be shown now: they are on, and it is not quiet hours. */
export const notifyingNow = (): boolean => notificationsOn() && !quietNow();
