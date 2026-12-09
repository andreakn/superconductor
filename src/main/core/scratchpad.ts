// The scratchpad beside the terminal drawer: plain markdown notes.
//   feature:<name>.md  <feature folder>/scratchpad/<name>.md (stays with the feature, agents can read it)
//   repo:<repo>        <data dir>/scratchpad/<repo>.md (one note per repo, shared by every feature that has it)
//   hall:note-to-self.md <hall state dir>/scratchpad/hall/note-to-self.md (the hall's note to self, shown in every
//                      feature of the hall once it exists; the hall state dir is the data dir for the Home hall,
//                      <root>/.hall for the others; in a folder of its own, so a repo called note-to-self keeps its own note)
// "Note to self…" (a sidebar row's menu) appends a dated entry to feature:note-to-self.md, a repo's note or the
// hall's note (appendNote).
// A note's id is "<kind>:<name>"; the name never holds a path separator or "..",
// so a note can never be read or written outside its folder.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ScratchNote } from "../../shared/types.ts";

const SAFE = /^[A-Za-z0-9._-]+$/;

/** A name made safe for a file: anything outside [A-Za-z0-9._-] becomes "-". */
export const cleanName = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, "-").replace(/\.{2,}/g, ".");

const featureDir = (featureFolder: string) => join(featureFolder, "scratchpad");
const repoDir = (dataDir: string) => join(dataDir, "scratchpad");
const hallDirOf = (hallDir: string) => join(hallDir, "scratchpad", "hall");

/** The name of the note "Note to self…" appends to: the feature's and the hall's. */
export const NOTE_TO_SELF = "note-to-self.md";

/** The kind and file of a note id; throws on ids that could reach outside the note folders. */
export function notePath(featureFolder: string, dataDir: string, id: string, hallDir?: string): { kind: ScratchNote["kind"]; name: string; file: string } {
  const at = id.indexOf(":");
  const kind = id.slice(0, at);
  const name = id.slice(at + 1);
  if (at < 0 || (kind !== "feature" && kind !== "repo" && kind !== "hall")) throw new Error(`Not a note: ${id}`);
  if (!SAFE.test(name) || name === "." || name.includes("..")) throw new Error(`Not a note name: ${name}`);
  if (kind === "hall") {
    // The hall has one note only, so nothing but its name gets near its folder.
    if (name !== NOTE_TO_SELF) throw new Error(`Not a note name: ${name}`);
    if (!hallDir) throw new Error("This feature has no hall folder.");
    return { kind, name, file: join(hallDirOf(hallDir), name) };
  }
  if (kind === "feature") {
    if (!name.endsWith(".md")) throw new Error(`Not a note name: ${name}`);
    return { kind, name, file: join(featureDir(featureFolder), name) };
  }
  return { kind, name, file: join(repoDir(dataDir), `${name}.md`) };
}

const repoNote = (repo: string): ScratchNote => ({ id: `repo:${cleanName(repo)}`, kind: "repo", name: `${repo}/`, repo });
const featureNote = (file: string): ScratchNote => ({ id: `feature:${file}`, kind: "feature", name: file.replace(/\.md$/, "") });
const hallNote: ScratchNote = { id: `hall:${NOTE_TO_SELF}`, kind: "hall", name: NOTE_TO_SELF.replace(/\.md$/, "") };

/** The feature's notes (by name), then the notes of its repos that have one (in the feature's order), then the hall's note if it has one. */
export function listNotes(featureFolder: string, repos: string[], dataDir: string, hallDir?: string): ScratchNote[] {
  const dir = featureDir(featureFolder);
  const files = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".md") && SAFE.test(f) && !f.startsWith("."))
        .sort((a, b) => a.slice(0, -3).localeCompare(b.slice(0, -3), undefined, { numeric: true }))
    : [];
  const hall = hallDir && existsSync(join(hallDirOf(hallDir), NOTE_TO_SELF)) ? [hallNote] : [];
  return [...files.map(featureNote), ...repos.filter((r) => existsSync(join(repoDir(dataDir), `${cleanName(r)}.md`))).map(repoNote), ...hall];
}

export function readNote(featureFolder: string, dataDir: string, id: string, hallDir?: string): string {
  const { file } = notePath(featureFolder, dataDir, id, hallDir);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

export function writeNote(featureFolder: string, dataDir: string, id: string, text: string, hallDir?: string): void {
  const { file } = notePath(featureFolder, dataDir, id, hallDir);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const pad = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD HH:MM" in local time. */
const stamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Appends a dated entry ("### YYYY-MM-DD HH:MM" and the text) to a note, making its folder and file as needed;
 * a blank line first when the note already has text. Empty text is refused.
 */
export function appendNote(featureFolder: string, dataDir: string, id: string, text: string, now = new Date(), hallDir?: string): void {
  // Blank lines around the text go; a first line's indentation stays.
  const body = text.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
  if (!body) throw new Error("The note is empty.");
  const { file } = notePath(featureFolder, dataDir, id, hallDir);
  mkdirSync(dirname(file), { recursive: true });
  const old = existsSync(file) ? readFileSync(file, "utf8") : "";
  const sep = !old.trim() ? "" : old.endsWith("\n\n") ? "" : old.endsWith("\n") ? "\n" : "\n\n";
  appendFileSync(file, `${sep}### ${stamp(now)}\n${body}\n`);
}

/**
 * A new note: for a repo, its note (made empty if it has none yet, else the one
 * other features already share); for the feature, the next free name
 * (notes.md, notes-2.md …).
 */
export function createNote(featureFolder: string, dataDir: string, repo?: string, base = "notes"): ScratchNote {
  if (repo !== undefined) {
    const note = repoNote(repo);
    const { file } = notePath(featureFolder, dataDir, note.id);
    if (!existsSync(file)) writeNote(featureFolder, dataDir, note.id, "");
    return note;
  }
  const stem = cleanName(base).replace(/^\.+/, "") || "notes";
  const dir = featureDir(featureFolder);
  let file = `${stem}.md`;
  for (let n = 2; existsSync(join(dir, file)); n++) file = `${stem}-${n}.md`;
  const note = featureNote(file);
  writeNote(featureFolder, dataDir, note.id, "");
  return note;
}

export function deleteNote(featureFolder: string, dataDir: string, id: string, hallDir?: string): void {
  rmSync(notePath(featureFolder, dataDir, id, hallDir).file, { force: true });
}
