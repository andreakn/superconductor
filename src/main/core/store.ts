// App state: one JSON file in the app's data folder (or a hall's .hall/), written atomically and durably.
// A missing file is a fresh start; a file that is there but does not parse is never read as empty and never
// overwritten (StateCorruptError): the app asks the user what to do (core/statefile.ts). Each good load keeps
// the file as it was in state.json.bak-1 (the older ones moving to .bak-2 and .bak-3).
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { EMPTY_SIDEBAR, type State } from "../../shared/types.ts";
import { log } from "./log.ts";

/** How many backups of a state file are kept (state.json.bak-1, the newest, to .bak-N). */
export const BACKUPS = 3;

export const backupPath = (file: string, n: number) => `${file}.bak-${n}`;

/** A state file that is there but cannot be read as the app's state. Nothing has been written over it. */
export class StateCorruptError extends Error {
  readonly file: string;
  /** The newest backup that parses, if any. */
  readonly backup?: string;
  constructor(file: string, cause: unknown) {
    const why = cause instanceof Error ? cause.message : String(cause);
    super(`The app state ${file} is corrupt (${why}); it was left as it is.`, { cause });
    this.name = "StateCorruptError";
    this.file = file;
    this.backup = latestGoodBackup(file)?.path;
  }
  /** The parse error alone, for the dialog. */
  get reason(): string {
    return this.cause instanceof Error ? this.cause.message : String(this.cause);
  }
}

const empty = (): State => ({ features: [], chats: [], comments: [], visits: [], sidebar: EMPTY_SIDEBAR });

/** The file's JSON if it is a plain object; throws (with why) otherwise. */
function parseObject(text: string): Partial<State> {
  if (!text.trim()) throw new Error("the file is empty");
  const v: unknown = JSON.parse(text);
  if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error(`expected an object, found ${v === null ? "null" : Array.isArray(v) ? "an array" : typeof v}`);
  return v as Partial<State>;
}

/** Writes a file so it survives a crash or power loss: a fsync'd tmp file renamed over it, then the folder fsync'd (not on Windows, where a folder cannot be opened for that). */
export function writeDurably(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, "w");
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
  if (process.platform === "win32") return;
  try {
    const dir = openSync(dirname(file), "r");
    try {
      fsyncSync(dir);
    } finally {
      closeSync(dir);
    }
  } catch (e) {
    log.debug("store.fsyncDir", `could not fsync ${dirname(file)} (ignored)`, e);
  }
}

/** state.json → .bak-1, the older ones one step down, the oldest beyond BACKUPS dropped. Never throws: a failed backup never stops a load. */
function rotateBackups(file: string): void {
  try {
    rmSync(backupPath(file, BACKUPS), { force: true });
    for (let n = BACKUPS - 1; n >= 1; n--) if (existsSync(backupPath(file, n))) renameSync(backupPath(file, n), backupPath(file, n + 1));
    copyFileSync(file, backupPath(file, 1));
  } catch (e) {
    log.warn("store.backup", `could not back up ${file}`, e);
  }
}

/** The newest backup of a state file that parses as an object, and when it was written. */
export function latestGoodBackup(file: string): { path: string; mtime: Date } | undefined {
  for (let n = 1; n <= BACKUPS; n++) {
    const path = backupPath(file, n);
    try {
      parseObject(readFileSync(path, "utf8"));
      return { path, mtime: statSync(path).mtime };
    } catch {
      // missing or no good: the next older one
    }
  }
  return undefined;
}

/**
 * Puts a backup in place of a (corrupt) state file. The corrupt file is kept beside it as
 * state.json.corrupt-<time>, never deleted. Returns where it was kept (undefined if there was no file).
 */
export function restoreBackup(file: string, backup: string): string | undefined {
  const text = readFileSync(backup, "utf8");
  parseObject(text); // a backup that does not parse is not put in place
  let kept: string | undefined;
  if (existsSync(file)) {
    kept = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    renameSync(file, kept);
  }
  writeDurably(file, text);
  log.warn("store.restore", `restored ${file} from ${backup}${kept ? `; the corrupt file is kept as ${kept}` : ""}`);
  return kept;
}

export class Store {
  private state: State;
  private listeners = new Set<(s: State) => void>();

  private file: string;
  private readOnly: boolean;

  /** Throws StateCorruptError for a state file that is there but does not parse. */
  constructor(file: string, opts: { readOnly?: boolean } = {}) {
    this.file = file;
    this.readOnly = opts.readOnly ?? false;
    this.state = this.readOnly ? empty() : Store.load(file);
  }

  /** An empty state that is never written: stands in for a corrupt file until the user decides what to do with it. */
  static readOnly(file: string): Store {
    return new Store(file, { readOnly: true });
  }

  private static load(file: string): State {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty();
      throw e; // unreadable (permissions, a folder …): not "missing", and nothing is written over it
    }
    let s: Partial<State>;
    try {
      s = parseObject(text);
    } catch (e) {
      throw new StateCorruptError(file, e);
    }
    rotateBackups(file);
    // Chats and comments from before features (per workspace) are left behind.
    return {
      features: s.features ?? [],
      chats: (s.chats ?? []).filter((c) => c.featureId),
      comments: (s.comments ?? []).filter((c) => c.featureId),
      visits: s.visits ?? [],
      sidebar: { ...EMPTY_SIDEBAR, ...s.sidebar },
      // Everything else the state keeps, as it was saved (forgetting these on a restart once lost the
      // wishes being worked unsupervised).
      ...(s.releaseNews ? { releaseNews: s.releaseNews } : {}),
      ...(s.wishRuns ? { wishRuns: s.wishRuns } : {}),
      ...(s.planningSeen ? { planningSeen: s.planningSeen } : {}),
      ...(s.planningCurrent ? { planningCurrent: s.planningCurrent } : {}),
      ...(s.recentReviewers ? { recentReviewers: s.recentReviewers } : {}),
      ...(s.slackPeople ? { slackPeople: s.slackPeople } : {}),
      ...(s.slackChannels ? { slackChannels: s.slackChannels } : {}),
      ...(s.slackNudges ? { slackNudges: s.slackNudges } : {}),
      ...(s.spotify ? { spotify: s.spotify } : {}),
    };
  }

  get(): State {
    return this.state;
  }

  update(fn: (s: State) => State): State {
    this.state = fn(this.state);
    if (!this.readOnly) writeDurably(this.file, JSON.stringify(this.state, null, 2));
    for (const l of this.listeners) l(this.state);
    return this.state;
  }

  subscribe(listener: (s: State) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
