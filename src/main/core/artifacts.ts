// Two kinds of files a feature keeps besides its code, both in its folder (so they move with it to
// the archive):
// - artifacts/: what the agents make that is not code to check in (reports, analyses, diagrams,
//   exports, screenshots), shown in the feature's Artifacts tab;
// - .context/attachments/<when>/: files the user attaches to a chat message, copied in so the
//   agents can read them wherever they came from (a download, the clipboard).
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

export const ARTIFACTS_DIR = "artifacts";
const MAX_LISTED = 500;

export type Artifact = { path: string; size: number; modified: string };

/** The feature's artifacts, newest first (paths relative to artifacts/, "/"-separated). */
export function listArtifacts(folder: string): Artifact[] {
  const root = join(folder, ARTIFACTS_DIR);
  if (!existsSync(root)) return [];
  const out: Artifact[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (out.length >= MAX_LISTED || e.name.startsWith(".")) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) {
        const st = statSync(full);
        out.push({ path: relative(root, full).split(sep).join("/"), size: st.size, modified: st.mtime.toISOString() });
      }
    }
  };
  walk(root);
  return out.sort((a, b) => b.modified.localeCompare(a.modified) || a.path.localeCompare(b.path));
}

/** The absolute path of an artifact, refusing anything outside artifacts/. */
export function artifactPath(folder: string, rel: string): string {
  if (isAbsolute(rel) || rel.split(/[\\/]/).includes("..")) throw new Error(`Not an artifact: ${rel}`);
  const root = resolve(folder, ARTIFACTS_DIR);
  const full = resolve(root, rel);
  if (!full.startsWith(root + sep)) throw new Error(`Not an artifact: ${rel}`);
  return full;
}

/** A file to attach: one on disk (dropped or picked), or bytes (a pasted image). */
export type AttachmentInput = { name: string; path?: string; data?: Uint8Array };

/** A file name that is safe on every OS, keeping its extension. */
const safeName = (name: string) => basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";

/** Copies the files into .context/attachments/<when>/ of the feature; their absolute paths. */
export function saveAttachments(folder: string, files: AttachmentInput[], now = new Date()): string[] {
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const dir = join(folder, ".context", "attachments", `${stamp}-${randomUUID().slice(0, 6)}`);
  mkdirSync(dir, { recursive: true });
  const taken = new Set<string>();
  return files.flatMap((f) => {
    let name = safeName(f.name);
    for (let n = 2; taken.has(name); n++) name = name.replace(/(\.[^.]*)?$/, (ext) => `-${n}${ext}`);
    taken.add(name);
    const dest = join(dir, name);
    if (f.data) writeFileSync(dest, f.data);
    else if (f.path && existsSync(f.path) && statSync(f.path).isFile()) copyFileSync(f.path, dest);
    else return [];
    return [dest];
  });
}

/**
 * A file attached to one of the feature's chats: its absolute path, its name within its upload, the
 * upload it came in (its folder's name) and when that was (a copied file may keep an older mtime).
 */
export type Attachment = { path: string; name: string; size: number; modified: string; batch: string; attached: string };

/** When an upload was made, from its folder's name (saveAttachments: <UTC yyyy-mm-dd-hh-mm-ss>-<id>). */
const batchTime = (dir: string, batch: string): string => {
  const m = /^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})-(\d{2})/.exec(batch);
  const t = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : statSync(dir).mtime.toISOString();
};

/** Every file attached in the feature (.context/attachments/<when>/), newest upload first. */
export function listAttachments(folder: string): Attachment[] {
  const root = join(folder, ".context", "attachments");
  if (!existsSync(root)) return [];
  const out: Attachment[] = [];
  const walk = (dir: string, batch: string, attached: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MAX_LISTED) return;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full, batch, attached);
      else if (e.isFile()) {
        const st = statSync(full);
        const name = relative(join(root, batch), full).split(sep).join("/");
        out.push({ path: full, name, size: st.size, modified: st.mtime.toISOString(), batch, attached });
      }
    }
  };
  // Batch folders are named after when they were made (saveAttachments), so their names sort by time.
  const batches = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const b of batches) walk(join(root, b), b, batchTime(join(root, b), b));
  return out;
}
