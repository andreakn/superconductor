// The Whisper models for speech to text (shared/speech.ts), on this machine only: <userData>/speech-models/<id>/.
// Each file is streamed to <file>.part, checked against the table's size and SHA-256, and only then renamed, so a
// failed or cancelled download never counts as installed; a retry keeps the files that were finished. Only the
// table's addresses are fetched, with nothing about the user in the request.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type SpeechFile, speechFileUrl, SPEECH_HOST, SPEECH_MODELS, type SpeechModel, type SpeechModelStatus } from "../../shared/speech.ts";
import { log } from "./log.ts";

/** Which revision a model's folder holds: another one's files are never mixed with it. */
const REVISION_FILE = ".revision";
const PROGRESS_EVERY_MS = 200;

type Running = { abort: AbortController; received: number; done: Promise<void> };

export type SpeechModelsOptions = {
  dir: string;
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
  /** A model's status changed (a download went on, ended or failed, or the model was deleted). */
  onProgress?: (status: SpeechModelStatus) => void;
  /** The table; tests use small files. */
  models?: readonly SpeechModel[];
};

export class SpeechModels {
  private readonly o: SpeechModelsOptions;
  private readonly models: readonly SpeechModel[];
  private readonly running = new Map<string, Running>();
  private readonly errors = new Map<string, string>();

  constructor(o: SpeechModelsOptions) {
    this.o = o;
    this.models = o.models ?? SPEECH_MODELS;
  }

  private model(id: string): SpeechModel {
    const m = this.models.find((x) => x.id === id);
    if (!m) throw new Error("No such speech model.");
    return m;
  }

  private path(m: SpeechModel, file: string): string {
    return join(this.o.dir, m.id, ...file.split("/"));
  }

  /** The folder holds the table's revision (an update of the table makes it another one's). */
  private current(m: SpeechModel): boolean {
    try {
      return readFileSync(this.path(m, REVISION_FILE), "utf8") === m.revision;
    } catch {
      return false;
    }
  }

  private has(m: SpeechModel, f: SpeechFile): boolean {
    return statSync(this.path(m, f.path), { throwIfNoEntry: false })?.size === f.size;
  }

  /** Every file is there under its own name, which it gets only once its size and hash were checked. */
  private installed(m: SpeechModel): boolean {
    return !this.running.has(m.id) && this.current(m) && m.files.every((f) => this.has(m, f));
  }

  private statusOf(m: SpeechModel): SpeechModelStatus {
    const running = this.running.get(m.id);
    const error = this.errors.get(m.id);
    return { id: m.id, installed: this.installed(m), ...(running ? { received: running.received } : {}), ...(error ? { error } : {}) };
  }

  status(): SpeechModelStatus[] {
    return this.models.map((m) => this.statusOf(m));
  }

  private tell(m: SpeechModel): void {
    this.o.onProgress?.(this.statusOf(m));
  }

  /** Downloads what is missing of a model; resolves when it is installed, rejects when it failed or was cancelled. */
  download(id: string): Promise<void> {
    const m = this.model(id);
    const already = this.running.get(id);
    if (already) return already.done;
    if (this.installed(m)) return Promise.resolve();
    this.errors.delete(id);
    const abort = new AbortController();
    const run: Running = { abort, received: 0, done: Promise.resolve() };
    this.running.set(id, run);
    run.done = this.fetchAll(m, run)
      .catch((e: unknown) => {
        if (abort.signal.aborted) throw new Error("Cancelled.");
        const text = failure(e);
        this.errors.set(id, text);
        log.warn("speech", `download of ${m.repo} failed`, e);
        throw new Error(text);
      })
      .finally(() => {
        this.running.delete(id);
        this.tell(m);
      });
    this.tell(m);
    return run.done;
  }

  private async fetchAll(m: SpeechModel, run: Running): Promise<void> {
    const { signal } = run.abort;
    if (!this.current(m)) {
      await rm(join(this.o.dir, m.id), { recursive: true, force: true });
      await mkdir(join(this.o.dir, m.id), { recursive: true });
      await writeFile(this.path(m, REVISION_FILE), m.revision);
    }
    let told = 0;
    const count = (bytes: number) => {
      run.received += bytes;
      if (Date.now() - told < PROGRESS_EVERY_MS) return;
      told = Date.now();
      this.tell(m);
    };
    for (const f of m.files) {
      signal.throwIfAborted();
      // Finished by an earlier try: kept, once its hash is checked again.
      if (this.has(m, f) && (await sha256(this.path(m, f.path))) === f.sha256) count(f.size);
      else await this.fetchFile(m, f, signal, count);
    }
    signal.throwIfAborted();
  }

  private async fetchFile(m: SpeechModel, f: SpeechFile, signal: AbortSignal, count: (bytes: number) => void): Promise<void> {
    const file = this.path(m, f.path);
    const part = `${file}.part`;
    await mkdir(dirname(file), { recursive: true });
    try {
      const r = await this.o.fetch(speechFileUrl(m, f), { signal });
      if (!r.ok || !r.body) throw new Error(`Hugging Face answered ${r.status} for ${f.path}.`);
      const hash = createHash("sha256");
      let size = 0;
      const check = new Transform({
        transform(chunk: Buffer, _enc, done) {
          size += chunk.length;
          if (size > f.size) return done(new Error(`${f.path} is larger than it should be.`));
          hash.update(chunk);
          count(chunk.length);
          done(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]), check, createWriteStream(part), { signal });
      if (size !== f.size) throw new Error(`${f.path} is not complete: ${size} of ${f.size} bytes came.`);
      if (hash.digest("hex") !== f.sha256) throw new Error(`${f.path} is not the file it should be (its checksum differs).`);
      signal.throwIfAborted();
      await rename(part, file);
    } catch (e) {
      await rm(part, { force: true });
      throw e;
    }
  }

  /** Stops a download; resolves once it has stopped. */
  async cancel(id: string): Promise<void> {
    const run = this.running.get(this.model(id).id);
    if (!run) return;
    run.abort.abort();
    await run.done.catch(() => {});
  }

  async delete(id: string): Promise<void> {
    const m = this.model(id);
    await this.cancel(id);
    await rm(join(this.o.dir, m.id), { recursive: true, force: true });
    this.errors.delete(id);
    this.tell(m);
  }

  /** What speechmodel:// may serve at this address: a file of the table, of an installed model. Null: anything else. */
  file(url: string): { file: string; size: number } | null {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (u.host !== SPEECH_HOST) return null;
    // Compared with the table as it is written, never joined to a path: ".." and %2e match nothing.
    const [, id, ...rest] = u.pathname.split("/");
    const m = this.models.find((x) => x.id === id);
    const f = m?.files.find((x) => x.path === rest.join("/"));
    if (!m || !f || !this.installed(m)) return null;
    return { file: this.path(m, f.path), size: f.size };
  }

  /** The answer to a speechmodel:// request. The window's page is file://, so any origin may read it. */
  respond(url: string): Response {
    const hit = this.file(url);
    if (!hit || !existsSync(hit.file)) return new Response("Not found.", { status: 404, headers: { "content-type": "text/plain", "access-control-allow-origin": "*" } });
    return new Response(Readable.toWeb(createReadStream(hit.file)) as unknown as ReadableStream, {
      headers: {
        "content-type": hit.file.endsWith(".json") ? "application/json" : "application/octet-stream",
        "content-length": String(hit.size),
        "access-control-allow-origin": "*",
        "x-content-type-options": "nosniff",
      },
    });
  }
}

async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Why a download failed, for the user. */
function failure(e: unknown): string {
  const err = e as Error & { code?: string; cause?: { code?: string } };
  const code = err.code ?? err.cause?.code;
  if (code === "ENOSPC") return "There is not enough room on the disk.";
  if (err.message === "fetch failed" || err.message === "terminated") return `Hugging Face could not be reached${code ? ` (${code})` : ""}.`;
  return err.message;
}
