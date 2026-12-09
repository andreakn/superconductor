// Halls: a hall is a root folder holding features/, archive/, coda/, liner-notes/ and its own app state
// (.hall/state.json, .hall/logs/, .hall/watch/). The default hall is the setup before halls existed: it
// follows the config's folders and <userData>/state.json, so nobody migrates anything. Which halls there
// are, and which is active, is kept in <userData>/halls.json. Settings (repos, Jira, lines, agents …),
// the Todo list and the window's bounds are shared by every hall.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Hall, HallsFile } from "../../shared/types.ts";
import { defaultCodaRoot, expandHome, linerNotesRootOf, type ResolvedLocalConfig } from "./config.ts";

export const DEFAULT_HALL_ID = "default";
export const DEFAULT_HALL_NAME = "Home hall";

/** Where a hall keeps everything. */
export type HallPaths = {
  featuresRoot: string;
  chatsRoot: string;
  archiveRoot: string;
  codaRoot: string;
  linerNotesRoot: string;
  stateFile: string;
  logsDir: string;
  watchDir: string;
  /** The default hall: follows the config (lines' own folders included). */
  isDefault: boolean;
};

type Folders = Pick<ResolvedLocalConfig, "featuresRoot" | "chatsRoot" | "archiveRoot" | "codaRoot" | "linerNotesRoot">;

/** The default hall as the config describes it (its "root" is the folder holding the features folder). */
export const defaultHall = (cfg: Pick<ResolvedLocalConfig, "featuresRoot">): Hall => ({ id: DEFAULT_HALL_ID, name: DEFAULT_HALL_NAME, root: dirname(cfg.featuresRoot) });

export function hallPaths(hall: Hall, cfg: Folders, dataDir: string): HallPaths {
  if (hall.id === DEFAULT_HALL_ID) {
    return {
      featuresRoot: cfg.featuresRoot,
      chatsRoot: cfg.chatsRoot ?? cfg.featuresRoot,
      archiveRoot: cfg.archiveRoot,
      codaRoot: cfg.codaRoot ?? defaultCodaRoot(),
      linerNotesRoot: linerNotesRootOf(cfg),
      stateFile: join(dataDir, "state.json"),
      logsDir: join(dataDir, "logs"),
      watchDir: join(dataDir, "watch"),
      isDefault: true,
    };
  }
  const features = join(hall.root, "features");
  return {
    featuresRoot: features,
    chatsRoot: features,
    archiveRoot: join(hall.root, "archive"),
    codaRoot: join(hall.root, "coda"),
    linerNotesRoot: join(hall.root, "liner-notes"),
    stateFile: join(hall.root, ".hall", "state.json"),
    logsDir: join(hall.root, ".hall", "logs"),
    watchDir: join(hall.root, ".hall", "watch"),
    isDefault: false,
  };
}

/** Creates a hall's folders (the state's own folder too). */
export function ensureHall(p: HallPaths): void {
  for (const d of [p.featuresRoot, p.chatsRoot, p.archiveRoot, p.codaRoot, p.linerNotesRoot, dirname(p.stateFile), p.logsDir, p.watchDir]) mkdirSync(d, { recursive: true });
}

export const hallsFile = (dataDir: string) => join(dataDir, "halls.json");

const EMPTY: HallsFile = { halls: [], active: DEFAULT_HALL_ID };

/** halls.json: the halls besides the default one, and the active hall's id. A missing or corrupt file is the default hall alone. */
export function readHalls(file: string): HallsFile {
  try {
    const v = JSON.parse(readFileSync(file, "utf8")) as Partial<HallsFile>;
    const halls = (Array.isArray(v.halls) ? v.halls : []).filter(
      (h): h is Hall => Boolean(h) && typeof h.id === "string" && typeof h.name === "string" && typeof h.root === "string" && isAbsolute(h.root) && h.id !== DEFAULT_HALL_ID,
    );
    const active = typeof v.active === "string" && (v.active === DEFAULT_HALL_ID || halls.some((h) => h.id === v.active)) ? v.active : DEFAULT_HALL_ID;
    return { halls, active };
  } catch {
    return { ...EMPTY, halls: [] };
  }
}

export function writeHalls(file: string, v: HallsFile): void {
  mkdirSync(dirname(file), { recursive: true });
  // Written aside and moved over, so a crash never leaves half a file.
  writeFileSync(`${file}.tmp`, `${JSON.stringify(v, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

/** Every hall, the default first. */
export const allHalls = (v: HallsFile, cfg: Pick<ResolvedLocalConfig, "featuresRoot">): Hall[] => [defaultHall(cfg), ...v.halls];

/** The active hall (the default one if the id is gone). */
export const activeHall = (v: HallsFile, cfg: Pick<ResolvedLocalConfig, "featuresRoot">): Hall => allHalls(v, cfg).find((h) => h.id === v.active) ?? defaultHall(cfg);

const same = (a: string, b: string) => relative(a, b) === "";
/** `inner` is `outer` or below it. */
const within = (outer: string, inner: string) => {
  const r = relative(outer, inner);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};

/** The folder as an absolute path (`~` expanded, trailing separators gone); throws if it is not one a hall can have. */
function cleanRoot(root: string): string {
  const r = expandHome(root.trim());
  if (!r) throw new Error("A hall needs a folder.");
  if (!isAbsolute(r)) throw new Error("The hall's folder must be an absolute path.");
  return resolve(r);
}

/** Throws unless `root` can be a hall's folder: absolute, creatable, and neither inside nor around another hall's (or the default hall's folders). */
function checkRoot(v: HallsFile, cfg: Folders, root: string, except?: string): string {
  const r = cleanRoot(root);
  for (const h of v.halls) {
    if (h.id === except) continue;
    if (within(h.root, r) || within(r, h.root)) throw new Error(same(h.root, r) ? `${h.name} is in that folder already.` : `That folder is nested with ${h.name}'s (${h.root}).`);
  }
  const d = hallPaths(defaultHall(cfg), cfg, "");
  for (const f of [d.featuresRoot, d.chatsRoot, d.archiveRoot, d.codaRoot, d.linerNotesRoot]) {
    if (within(f, r) || within(r, f)) throw new Error(`That folder is nested with the ${DEFAULT_HALL_NAME}'s (${f}).`);
  }
  // Creatable: the nearest folder that exists must be a folder.
  let probe = r;
  while (!existsSync(probe)) probe = dirname(probe);
  if (!statSync(probe).isDirectory()) throw new Error(`${probe} is a file, not a folder.`);
  return r;
}

const cleanName = (name: string) => {
  const n = name.trim();
  if (!n) throw new Error("A hall needs a name.");
  return n;
};

/** A new hall in `root` (not created on disk: see ensureHall). Returns the new list and the hall. */
export function addHall(v: HallsFile, cfg: Folders, name: string, root: string, id: string = randomUUID().slice(0, 8)): { halls: HallsFile; hall: Hall } {
  const hall: Hall = { id, name: cleanName(name), root: checkRoot(v, cfg, root) };
  return { halls: { ...v, halls: [...v.halls, hall] }, hall };
}

const find = (v: HallsFile, id: string) => {
  const h = v.halls.find((x) => x.id === id);
  if (!h) throw new Error(id === DEFAULT_HALL_ID ? `The ${DEFAULT_HALL_NAME} follows the settings' folders: it cannot be changed here.` : "That hall is gone.");
  return h;
};

export function renameHall(v: HallsFile, id: string, name: string): HallsFile {
  find(v, id);
  return { ...v, halls: v.halls.map((h) => (h.id === id ? { ...h, name: cleanName(name) } : h)) };
}

/** Points the hall at another folder. Nothing is moved: the files stay where they were. */
export function moveHall(v: HallsFile, cfg: Folders, id: string, root: string): HallsFile {
  const h = find(v, id);
  if (v.active === id) throw new Error(`${h.name} is the hall you are in: switch to another one before pointing it at another folder.`);
  const r = checkRoot(v, cfg, root, id);
  return { ...v, halls: v.halls.map((h) => (h.id === id ? { ...h, root: r } : h)) };
}

/** Forgets the hall's entry. Its files are never touched. The default hall and the active hall stay. */
export function removeHall(v: HallsFile, id: string): HallsFile {
  if (id === DEFAULT_HALL_ID) throw new Error(`The ${DEFAULT_HALL_NAME} cannot be removed.`);
  const h = find(v, id);
  if (v.active === id) throw new Error(`${h.name} is the hall you are in: switch to another one first.`);
  return { ...v, halls: v.halls.filter((x) => x.id !== id) };
}

/** Makes `id` the active hall. */
export function activate(v: HallsFile, id: string): HallsFile {
  if (id !== DEFAULT_HALL_ID) find(v, id);
  return { ...v, active: id };
}
