// Writing the liner notes: a static site under the liner-notes root with a
// note per archived feature (and per finished movement), built from what the
// feature holds (feature.json, its chats, watch.jsonl, brief.md, artifacts/)
// and its PRs and wish on GitHub (through gh; offline, the PR titles only).
// No model call, except the opt-in summary of a feature that was just
// archived (summarizeNote, after the plain note is there). Best effort: callers log failures and never wait on them to
// archive. The pages and indexes are rendered in shared/linernotes.ts.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import type { Chat, LastingEvent } from "../../shared/chat.ts";
import {
  bodyImages,
  buildIndexes,
  featureMetrics,
  ghRef,
  type NoteData,
  type NotePr,
  notePath,
  type NoteRecord,
  noteRecord,
  type NoteSummary,
  openingParagraphs,
  promptBy,
  renderNote,
  repoImage,
  safeSegment,
  type TurnUsage,
  type WatchSpan,
} from "../../shared/linernotes.ts";
import { type Feature, type PastPlatform, type RetirePlan, sizeOf } from "../../shared/types.ts";
import { listArchived } from "./archived.ts";
import { docPath } from "./docs.ts";
import { cleanSummary, logText, summaryPrompt } from "./notesummary.ts";
import { noPromptEnv } from "./run.ts";
import { readWatch } from "./watching.ts";

/** Everything a note is made from: an archived feature's folder, or a live feature at the end of a movement. */
export type NoteSource = {
  feature: Feature;
  /** When it was archived (or now, for a movement of a live feature). */
  endedAt: string;
  /** The archive folder's name (none: a live feature). */
  archive?: string;
  /** Where its brief.md and artifacts/ are. */
  folder: string;
  chats: { chat: Chat; events: LastingEvent[] }[];
  watch: WatchSpan[];
  /** The PRs it had when it was archived (feature.json's plan). */
  plan?: RetirePlan;
};

/** What GitHub is asked (through gh, under the user's own login). */
export type NotesGitHub = {
  prText(slug: string, pr: number): Promise<{ title: string; state: string; body: string }>;
  issueBody(slug: string, n: number): Promise<string>;
  /** A file of a repo at a ref, raw (images in private repos). */
  rawFile(slug: string, path: string, ref: string): Promise<Buffer>;
};

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const hashOf = (file: string) => createHash("sha1").update(readFileSync(file)).digest("hex");

/** gh as NotesGitHub; `cwd` only matters for gh's own config. */
export function ghNotes(prText: NotesGitHub["prText"], issueBody: NotesGitHub["issueBody"]): NotesGitHub {
  return {
    prText,
    issueBody,
    rawFile: (slug, path, ref) =>
      new Promise((ok, fail) =>
        execFile(
          "gh",
          ["api", `repos/${slug}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`, "-H", "Accept: application/vnd.github.raw"],
          { cwd: homedir(), encoding: "buffer", maxBuffer: 32 * 1024 * 1024, windowsHide: true, timeout: 60_000, env: noPromptEnv() },
          (err, stdout) => (err ? fail(err) : ok(stdout)),
        ),
      ),
  };
}

type ArchiveRecord = { feature: Feature; archivedAt: string; chats?: Chat[]; plan?: RetirePlan };

const pad = (n: number) => String(n).padStart(2, "0");

/** An archive folder as a note's source (null: not an archived feature). */
export function readArchiveSource(folder: string): NoteSource | null {
  let record: ArchiveRecord;
  try {
    record = JSON.parse(readFileSync(join(folder, "feature.json"), "utf8")) as ArchiveRecord;
  } catch {
    return null;
  }
  if (!record.feature?.id) return null;
  const files = existsSync(join(folder, "chats")) ? readdirSync(join(folder, "chats")) : [];
  const chats = (record.chats ?? []).flatMap((chat, i) => {
    // Written in this order as NN-<name>.jsonl (see retire.ts).
    const file = files.find((x) => x.startsWith(`${pad(i + 1)}-`) && x.endsWith(".jsonl"));
    return file ? [{ chat, events: readEvents(join(folder, "chats", file)) }] : [];
  });
  return {
    feature: record.feature,
    endedAt: record.archivedAt,
    archive: basename(folder),
    folder,
    chats,
    watch: readWatch(join(folder, "watch.jsonl")),
    ...(record.plan ? { plan: record.plan } : {}),
  };
}

function readEvents(file: string): LastingEvent[] {
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .flatMap((l) => {
        try {
          return l ? [JSON.parse(l) as LastingEvent] : [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

/** The PRs a note is about: a movement's own, or all the feature's (every movement's and those it was archived with). */
export function sourcePrs(src: NoteSource, movement?: PastPlatform): { repo: string; number: number; url: string; title?: string; state?: string }[] {
  const out = new Map<string, { repo: string; number: number; url: string; title?: string; state?: string }>();
  const add = (repo: string, pr: { number: number; url: string; state?: string; title?: string } | undefined) => {
    if (pr?.url && !out.has(pr.url)) out.set(pr.url, { repo, number: pr.number, url: pr.url, ...(pr.title ? { title: pr.title } : {}), ...(pr.state ? { state: pr.state } : {}) });
  };
  if (movement) for (const r of movement.repos) add(r.name, r.pr);
  else {
    for (const p of src.feature.platforms ?? []) for (const r of p.repos) add(r.name, r.pr);
    for (const r of src.plan?.repos ?? []) add(r.repo, r.pr);
  }
  return [...out.values()];
}

/** The first section of a brief (its text up to the second heading). */
export function briefIntro(md: string): string {
  const lines = md.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => l.trim() && !/^#\s/.test(l));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  return lines
    .slice(start, end < 0 ? undefined : end)
    .join("\n")
    .trim()
    .slice(0, 2500);
}

/** The first thing the user asked in the feature (its central chat first). */
function firstPrompt(src: NoteSource): string | undefined {
  const ordered = [...src.chats].sort((a, b) => Number(Boolean(a.chat.repo)) - Number(Boolean(b.chat.repo)));
  for (const { events } of ordered) {
    const e = events.find((x): x is Extract<LastingEvent, { t: "user" }> => x.t === "user" && promptBy(x).by === "you" && x.text.trim().length > 0);
    if (e) return e.text.trim().slice(0, 2500);
  }
  return undefined;
}

const readText = (path: string) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

/** The note kept from an earlier build (its fetched texts and images are reused instead of asking GitHub again). */
function previousNote(dir: string): NoteData | null {
  try {
    return JSON.parse(readFileSync(join(dir, "note.json"), "utf8")) as NoteData;
  } catch {
    return null;
  }
}

/** The paragraph an earlier build of the same archive's note has: it is paid for, so every rebuild keeps it. */
function keptSummary(dir: string, archive: string | undefined): NoteSummary | undefined {
  const n = previousNote(dir);
  return n?.summary?.text && n.archive === archive ? n.summary : undefined;
}

export type WriteOptions = {
  github: NotesGitHub;
  /** A movement's note (its PRs and its time only). */
  movement?: PastPlatform;
  /** Ask GitHub again even when an earlier build has the texts. */
  fresh?: boolean;
  log?: (msg: string) => void;
};

/** Writes one note (page, metrics.json, note.json, img/) under the root; does not rebuild the indexes. */
export async function writeNote(root: string, src: NoteSource, o: WriteOptions): Promise<NoteData> {
  const f = src.feature;
  const m = o.movement;
  const endedAt = m?.endedAt ?? src.endedAt;
  const path = notePath(f.name, endedAt, m?.n);
  const dir = join(root, ...path.split("/"));
  const before = o.fresh ? null : previousNote(dir);
  mkdirSync(join(dir, "img"), { recursive: true });
  const warn = (what: string, e: unknown) => o.log?.(`${f.name}: ${what}: ${(e as Error).message?.split("\n")[0] ?? e}`);

  // What and why: the wish, else the brief, else the first prompt.
  let what: NoteData["what"];
  if (before?.what?.from === "wish") what = before.what;
  else if (f.wish) {
    const ref = ghRef(f.wish.url);
    const body = ref ? await o.github.issueBody(ref.slug, ref.number).catch((e) => (warn("the wish", e), "")) : "";
    if (body.trim()) what = { text: openingParagraphs(body, 2500), from: "wish" };
  }
  if (!what) {
    const brief = briefIntro(readText(join(src.folder, "brief.md")));
    const first = brief ? undefined : firstPrompt(src);
    what = brief ? { text: brief, from: "brief" } : first ? { text: first, from: "chat" } : undefined;
  }

  // Key changes: each PR's opening paragraphs and its screenshots.
  const prs: NotePr[] = [];
  for (const p of sourcePrs(src, m)) {
    const kept = before?.prs.find((x) => x.url === p.url && x.body !== undefined && x.images.every((i) => existsSync(join(dir, i))));
    if (kept) {
      prs.push(kept);
      continue;
    }
    const ref = ghRef(p.url);
    const text = ref ? await o.github.prText(ref.slug, p.number).catch((e) => (warn(`PR #${p.number}`, e), null)) : null;
    const images: string[] = [];
    for (const [i, url] of (text ? bodyImages(text.body) : []).entries()) {
      const at = repoImage(url);
      if (!at) continue;
      const name = `img/${safeSegment(p.repo)}-${p.number}-${i + 1}${IMAGE.test(at.path) ? extname(at.path).toLowerCase() : ".png"}`;
      try {
        writeFileSync(join(dir, name), await o.github.rawFile(at.slug, at.path, at.ref));
        images.push(name);
      } catch (e) {
        warn(`a screenshot of PR #${p.number}`, e);
      }
    }
    prs.push({
      repo: p.repo,
      number: p.number,
      url: p.url,
      title: text?.title || p.title || `PR #${p.number}`,
      ...(text?.state || p.state ? { state: text?.state || p.state } : {}),
      ...(text ? { body: openingParagraphs(text.body) } : {}),
      images,
    });
  }

  // Screenshots: the feature's own images (artifacts/); a movement's, only those made during it.
  const screenshots: string[] = [];
  const artifacts = join(src.folder, "artifacts");
  // An artifact that is one of the PRs' screenshots already shows under its PR.
  const shown = new Set(prs.flatMap((p) => p.images).flatMap((i) => (existsSync(join(dir, i)) ? [hashOf(join(dir, i))] : [])));
  if (existsSync(artifacts)) {
    const from = Date.parse(m?.startedAt ?? "") || 0;
    const to = Date.parse(m?.endedAt ?? "") || Infinity;
    for (const name of readdirSync(artifacts).filter((n) => IMAGE.test(n)).sort()) {
      try {
        const st = statSync(join(artifacts, name));
        if (!st.isFile() || st.mtimeMs < from || st.mtimeMs > to || shown.has(hashOf(join(artifacts, name)))) continue;
        const out = `img/artifacts-${safeSegment(name.replace(IMAGE, ""))}${extname(name).toLowerCase()}`;
        copyFileSync(join(artifacts, name), join(dir, out));
        screenshots.push(out);
      } catch (e) {
        warn(`artifact ${name}`, e);
      }
    }
  }

  const metrics = featureMetrics({
    from: m?.startedAt ?? f.createdAt,
    to: endedAt,
    statusLog: f.statusLog,
    chats: src.chats.map(({ chat, events }) => ({ model: chat.model, events })),
    watch: src.watch,
  });
  const repos = [...new Set([...(m ? m.repos.map((r) => r.name) : [...f.repos.map((r) => r.name), ...(f.platforms ?? []).flatMap((p) => p.repos.map((r) => r.name)), ...(src.plan?.repos ?? []).map((r) => r.repo)])])];
  // Read only now, with nothing awaited before the note is written: a summary may have come meanwhile.
  const summary = m ? undefined : keptSummary(dir, src.archive);
  const note: NoteData = {
    path,
    ...(src.archive ? { archive: src.archive } : {}),
    song: f.name,
    ...(f.title ? { title: f.title } : {}),
    size: sizeOf(f),
    ...(f.line ? { line: f.line } : {}),
    repos,
    createdAt: m?.startedAt ?? f.createdAt,
    endedAt,
    ...(f.wish ? { wish: f.wish } : {}),
    ...(f.jiraTask ? { jira: f.jiraTask.key } : {}),
    ...(m ? { movement: { n: m.n, ...(m.goal ? { goal: m.goal } : {}) } } : {}),
    ...(what ? { what } : {}),
    prs,
    screenshots,
    metrics,
    ...(summary ? { summary } : {}),
  };
  writeFileSync(join(dir, "index.html"), renderNote(note));
  writeFileSync(join(dir, "metrics.json"), `${JSON.stringify(noteRecord(note), null, 1)}\n`);
  writeFileSync(join(dir, "note.json"), `${JSON.stringify(note, null, 1)}\n`);
  return note;
}

/** Every note's record under the root (<yyyy>/<mm>/<note>/metrics.json). */
export function readRecords(root: string): NoteRecord[] {
  const out: NoteRecord[] = [];
  const dirs = (p: string) => {
    try {
      return readdirSync(p).filter((n) => /^\d+$/.test(n) || n.includes("_"));
    } catch {
      return [];
    }
  };
  for (const y of dirs(root).filter((n) => /^\d{4}$/.test(n)))
    for (const mo of dirs(join(root, y)).filter((n) => /^\d{2}$/.test(n)))
      for (const n of dirs(join(root, y, mo))) {
        try {
          out.push(JSON.parse(readFileSync(join(root, y, mo, n, "metrics.json"), "utf8")) as NoteRecord);
        } catch {
          // not a note (yet)
        }
      }
  return out;
}

/** Writes the index pages and notes.json again from every note under the root. */
export function writeIndexes(root: string): NoteRecord[] {
  const records = readRecords(root);
  rmSync(join(root, "repos"), { recursive: true, force: true });
  for (const [path, text] of buildIndexes(records)) {
    const file = join(root, ...path.split("/"));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return records;
}

/** A feature's notes when it is archived: one per earlier movement not written yet, and its own; then the indexes. */
export async function notesForArchive(root: string, folder: string, o: Omit<WriteOptions, "movement">): Promise<NoteData | null> {
  const src = readArchiveSource(folder);
  if (!src || src.feature.kind === "chat" || src.feature.codaFor) return null;
  for (const p of src.feature.platforms ?? []) {
    if (!existsSync(join(root, ...notePath(src.feature.name, p.endedAt, p.n).split("/"), "metrics.json"))) await writeNote(root, src, { ...o, movement: p });
  }
  const note = await writeNote(root, src, o);
  writeIndexes(root);
  return note;
}

/** One question to an agent, and what it used (AgentProvider.ask, bound to a provider and a folder). */
export type AskSummary = (prompt: string, onUsage: (u: TurnUsage) => void) => Promise<string>;

/**
 * Adds an agent's paragraph to a note already written, from its PRs and the archive's log.md, and writes its page
 * and note.json again (not metrics.json: the summary's cost is not the feature's). Whether it did: with nothing to
 * tell from, nobody is asked; a failure or an empty answer is logged and leaves the note as it is.
 */
export async function summarizeNote(root: string, note: NoteData, folder: string, ask: AskSummary, log?: (msg: string) => void): Promise<boolean> {
  try {
    const said = logText(readText(docPath(folder, "log")));
    if (!note.prs.length && !said) return false;
    let usage: TurnUsage | undefined;
    const text = cleanSummary(await ask(summaryPrompt(note, said), (u) => (usage = u)));
    if (!text) throw new Error("the agent gave none");
    // The note as it is now: a rebuild may have written it again while the agent was at it.
    const dir = join(root, ...note.path.split("/"));
    const now = previousNote(dir);
    if (!now || now.archive !== note.archive) throw new Error("its note is no longer there");
    const done: NoteData = { ...now, summary: { text, at: new Date().toISOString(), ...(usage ? { usage } : {}) } };
    writeFileSync(join(dir, "index.html"), renderNote(done));
    writeFileSync(join(dir, "note.json"), `${JSON.stringify(done, null, 1)}\n`);
    return true;
  } catch (e) {
    log?.(`${note.song}: the summary: ${(e as Error).message?.split("\n")[0] ?? e}`);
    return false;
  }
}

/** Every archived feature's notes again (and the indexes), from all the archive roots. */
export async function rebuildAll(root: string, archiveRoots: string[], o: Omit<WriteOptions, "movement"> & { progress?: (done: number, total: number) => void }): Promise<{ notes: number; errors: string[] }> {
  const archived = listArchived(archiveRoots).filter((a) => a.kind !== "chat" && !a.coda);
  const errors: string[] = [];
  let notes = 0;
  let done = 0;
  const queue = [...archived];
  const worker = async () => {
    for (let a = queue.shift(); a; a = queue.shift()) {
      try {
        const src = readArchiveSource(a.folder);
        if (src) {
          for (const p of src.feature.platforms ?? []) {
            await writeNote(root, src, { ...o, movement: p });
            notes++;
          }
          await writeNote(root, src, o);
          notes++;
        }
      } catch (e) {
        errors.push(`${a.name}: ${(e as Error).message}`);
      }
      o.progress?.(++done, archived.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  writeIndexes(root);
  return { notes, errors };
}

/** The note of an archived feature (by its archive folder's name), as a path under the root; null: none yet. */
export function noteOfArchive(root: string, archive: string): string | null {
  try {
    const records = JSON.parse(readFileSync(join(root, "notes.json"), "utf8")) as NoteRecord[];
    return records.find((r) => r.archive === archive && !r.movement)?.path ?? null;
  } catch {
    return null;
  }
}

/** Content types the site is served with (in the window and on the phone): nothing else is served. */
export const NOTE_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

/**
 * A request path as a file under the root, or null: decoded once, no "..", no absolute or drive paths,
 * no NUL, only the site's own file types. A folder means its index.html.
 */
export function noteFile(root: string, urlPath: string): { file: string; type: string } | null {
  let p: string;
  try {
    p = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (p.includes("\0") || p.includes("\\") || /(^|\/)\.\.(\/|$)/.test(p) || /^[a-z]:/i.test(p.replace(/^\/+/, ""))) return null;
  p = p.replace(/^\/+/, "");
  if (!p || p.endsWith("/")) p += "index.html";
  const base = resolve(root);
  const file = resolve(base, ...p.split("/"));
  if (file !== base && !file.startsWith(base + sep)) return null;
  if (relative(base, file).startsWith("..")) return null;
  const type = NOTE_TYPES[extname(file).toLowerCase()];
  if (!type) return null;
  try {
    if (!statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return { file, type };
}
