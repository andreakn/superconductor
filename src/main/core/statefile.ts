// A corrupt state file (core/store.ts StateCorruptError): the main process asks the user what to do, with a
// native dialog (no window, no renderer). Restore puts the newest good backup in place (the corrupt file kept
// beside it) and starts the app again; Quit leaves everything as it was. `ui` is Electron's, injected for tests.
import { restoreBackup, latestGoodBackup, type StateCorruptError } from "./store.ts";

export type RecoverUi = {
  showMessageBox(opts: { type: "error"; title: string; message: string; detail: string; buttons: string[]; defaultId: number; cancelId: number; noLink: true }): Promise<{ response: number }>;
  relaunch(): void;
  exit(code: number): void;
  showItemInFolder(path: string): void;
};

export type Recovered = "restored" | "quit" | "cancelled";

const when = (d: Date) => d.toLocaleString();

/** The dialog's text: each corrupt file, why, and the backup that would be put back. */
export function corruptText(errors: StateCorruptError[]): { message: string; detail: string; restorable: boolean } {
  const restorable = errors.every((e) => latestGoodBackup(e.file));
  const lines = errors.map((e) => {
    const b = latestGoodBackup(e.file);
    return `${e.file}\n  Error: ${e.reason}\n  ${b ? `Latest good backup: ${b.path} (${when(b.mtime)})` : "No good backup."}`;
  });
  const message = errors.length === 1 ? "Superconductor's state file is corrupt." : "Superconductor's state files are corrupt.";
  const detail = [
    ...lines,
    "",
    "Nothing has been written over it.",
    restorable ? "Restore puts the latest good backup in place and keeps the corrupt file beside it (.corrupt-<time>)." : "There is no good backup to restore for every file: fix or move the file by hand.",
  ].join("\n");
  return { message, detail, restorable };
}

/**
 * Asks what to do with corrupt state files. At start (`atStart`, the default): Restore restores every file and
 * relaunches; Quit exits; nothing else is written. While running (a hall added): the last button is Cancel and
 * nothing exits; Restore restores and returns "restored" so the caller can try again.
 */
export async function recoverCorrupt(errors: StateCorruptError[], ui: RecoverUi, opts: { atStart?: boolean } = {}): Promise<Recovered> {
  const atStart = opts.atStart ?? true;
  const { message, detail, restorable } = corruptText(errors);
  const buttons = [...(restorable ? ["Restore latest backup"] : []), "Show in folder", atStart ? "Quit" : "Cancel"];
  const restore = restorable ? 0 : -1;
  const show = buttons.indexOf("Show in folder");
  const leave = buttons.length - 1;
  for (;;) {
    const { response } = await ui.showMessageBox({ type: "error", title: "Superconductor", message, detail, buttons, defaultId: leave, cancelId: leave, noLink: true });
    if (response === show) {
      for (const e of errors) ui.showItemInFolder(e.file);
      continue; // the question stays open until it is answered
    }
    if (response === restore) {
      for (const e of errors) restoreBackup(e.file, latestGoodBackup(e.file)!.path);
      if (atStart) {
        ui.relaunch();
        ui.exit(0);
      }
      return "restored";
    }
    if (atStart) ui.exit(0);
    return atStart ? "quit" : "cancelled";
  }
}
