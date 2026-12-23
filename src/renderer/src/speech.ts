// Speech to text: one dictation at a time, from the microphone to the text (SpeechLayer.tsx draws the buttons and puts
// the text in the field). The audio stays in this window's memory: it goes to the worker (speech.worker.ts), which runs
// a Whisper model on this machine, and is dropped. Nothing here runs, and no worker exists, until a dictation starts.
import { useSyncExternalStore } from "react";
import { cleanTranscript, isSilent, MAX_DICTATION_MS, modelFor, SPEECH_RATE, type SpeechGpu, type SpeechLanguage, type SpeechModelId } from "../../shared/speech.ts";
import { isChunkLoadError } from "./chunks.ts";
import type { SpeechJob, SpeechReply, SpeechRequest } from "./speech.worker.ts";

const api = window.superconductor;

export type SpeechField = HTMLInputElement | HTMLTextAreaElement;
export type SpeechState =
  | { phase: "idle" }
  /** The field the text goes to: starting (asking for the microphone), recording, or transcribing what was said. */
  | { phase: "starting" | "recording" | "transcribing"; field: SpeechField }
  | { phase: "error"; message: string };

/** The microphone's answer is waited for this long; macOS's own question (the first time) longer, as the user reads it. */
const MICROPHONE_MS = 10_000;
const PERMISSION_MS = 60_000;
/** The worker (and the model in its memory) goes after this long without a dictation. */
const IDLE_MS = 10 * 60_000;

let state: SpeechState = { phase: "idle" };
const listeners = new Set<() => void>();
function set(next: SpeechState): void {
  state = next;
  for (const l of [...listeners]) l();
}
export const speechState = (): SpeechState => state;
export function useSpeech(): SpeechState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** When the speech settings were asked for from a microphone button: Configure scrolls to them as it opens. */
export const settingsAsked = { at: 0 };

let gpu: Promise<SpeechGpu> | null = null;
/** What this machine's graphics card offers; asked once. */
export function speechGpu(): Promise<SpeechGpu> {
  gpu ??= (async () => {
    try {
      const adapter = await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: { has(f: string): boolean } } | null> } }).gpu?.requestAdapter();
      return { webgpu: Boolean(adapter), f16: Boolean(adapter?.features.has("shader-f16")) };
    } catch {
      return { webgpu: false, f16: false };
    }
  })();
  return gpu;
}

/** The installed model a dictation would use; null: it is not downloaded. */
export async function dictationModel(chosen: SpeechModelId | null): Promise<SpeechModelId | null> {
  const [g, status] = await Promise.all([speechGpu(), api.speechStatus()]);
  const id = modelFor(chosen, g);
  return status.some((s) => s.id === id && s.installed) ? id : null;
}

/** The dictation under way. `over`: ended or cancelled, so whatever still arrives for it is dropped. */
type Dictation = { field: SpeechField; over: boolean; stream?: MediaStream; recorder?: MediaRecorder; timer?: ReturnType<typeof setTimeout>; onText: (text: string, field: SpeechField) => void };
let current: Dictation | null = null;

/** A problem said to the user in these words; anything else thrown is a fault, told with its own message. */
class SpeechError extends Error {}

/** The microphone is let go, whatever happened. */
function release(d: Dictation): void {
  clearTimeout(d.timer);
  for (const t of d.stream?.getTracks() ?? []) t.stop();
  d.stream = undefined;
}

function fail(d: Dictation, e: unknown): void {
  release(d);
  if (d.over) return;
  d.over = true;
  current = null;
  if (!(e instanceof SpeechError)) api.logRendererError(`speech to text: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  set({ phase: "error", message: e instanceof SpeechError ? e.message : `Speech to text failed: ${e instanceof Error ? e.message : String(e)}` });
}

/** Something to tell where the errors are told. */
export function tellSpeech(message: string): void {
  if (!current) set({ phase: "error", message });
}

export function dismissSpeechError(): void {
  if (state.phase === "error") set({ phase: "idle" });
}

/** Rejects when `p` takes longer than `ms`; `late` gets what it answers after that. */
function within<T>(p: Promise<T>, ms: number, message: string, late?: (v: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let gone = false;
    const t = setTimeout(() => {
      gone = true;
      reject(new SpeechError(message));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        if (gone) late?.(v);
        else resolve(v);
      },
      (e) => {
        clearTimeout(t);
        if (!gone) reject(e);
      },
    );
  });
}

const NO_MICROPHONE_ALLOWED =
  "Superconductor may not use the microphone. Allow it in the system's privacy settings (macOS: System Settings → Privacy & Security → Microphone; it may be listed as the terminal Superconductor was started from), then try again.";

/** Starts dictating to a field: `onText` gets the text once it has stopped and been transcribed ("" is told as an error). */
export async function startDictation(field: SpeechField, model: SpeechModelId, language: SpeechLanguage, onText: Dictation["onText"]): Promise<void> {
  if (current) return;
  const d: Dictation = { field, over: false, onText };
  current = d;
  set({ phase: "starting", field });
  try {
    if (!(await within(api.speechMicrophone(), PERMISSION_MS, "The system did not answer whether Superconductor may use the microphone. Try again."))) throw new SpeechError(NO_MICROPHONE_ALLOWED);
    if (d.over) return;
    const stop = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());
    const stream = await within(
      navigator.mediaDevices.getUserMedia({ audio: true }),
      MICROPHONE_MS,
      "The microphone did not answer. Check that one is connected and that Superconductor may use it, then try again.",
      stop,
    ).catch((e: unknown) => {
      const name = (e as Error).name;
      if (name === "NotAllowedError" || name === "SecurityError") throw new SpeechError(NO_MICROPHONE_ALLOWED);
      if (name === "NotFoundError") throw new SpeechError("No microphone was found. Connect one, then try again.");
      if (name === "NotReadableError") throw new SpeechError("The microphone could not be opened: another program may be using it.");
      throw e;
    });
    // Cancelled while it was asked for: never kept open.
    if (d.over) return stop(stream);
    d.stream = stream;
    const recorder = new MediaRecorder(stream);
    d.recorder = recorder;
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", (e) => e.data.size && parts.push(e.data));
    recorder.addEventListener("error", () => fail(d, new SpeechError("The recording failed. Try again.")));
    recorder.addEventListener("stop", () => {
      release(d);
      if (d.over) return;
      // Also when it stopped by itself (the microphone was unplugged): what was said so far.
      set({ phase: "transcribing", field });
      void transcribe(d, new Blob(parts, { type: recorder.mimeType }), model, language).catch((e) => fail(d, e));
    });
    recorder.start();
    d.timer = setTimeout(stopDictation, MAX_DICTATION_MS);
    set({ phase: "recording", field });
    // The model is read in while the user speaks.
    void ask({ model, device: await device() }).catch(() => {});
  } catch (e) {
    fail(d, e);
  }
}

/** Stops the recording: what was said is transcribed. */
export function stopDictation(): void {
  const d = current;
  if (!d?.recorder || d.recorder.state === "inactive") return;
  set({ phase: "transcribing", field: d.field });
  d.recorder.stop();
}

/** Drops the dictation, wherever it is: the microphone is let go and nothing is inserted. */
export function cancelDictation(): void {
  const d = current;
  if (!d) return;
  d.over = true;
  current = null;
  if (d.recorder && d.recorder.state !== "inactive") d.recorder.stop();
  release(d);
  // A transcription under way cannot be stopped otherwise, and would hold up the next one.
  if (state.phase === "transcribing") endSpeechWorker();
  set({ phase: "idle" });
}

const device = async (): Promise<SpeechJob["device"]> => ((await speechGpu()).webgpu ? "webgpu" : "wasm");

async function transcribe(d: Dictation, recording: Blob, model: SpeechModelId, language: SpeechLanguage): Promise<void> {
  const audio = await samples(recording);
  if (d.over) return;
  const text = isSilent(audio) ? "" : cleanTranscript(await ask({ model, device: await device(), audio, language }));
  if (d.over) return;
  if (!text) throw new SpeechError("Nothing was heard. Check that the right microphone is picked in the system's sound settings, then try again.");
  d.over = true;
  current = null;
  set({ phase: "idle" });
  d.onText(text, d.field);
}

/** The recording as Whisper hears it: one channel at 16 kHz. */
async function samples(recording: Blob): Promise<Float32Array> {
  if (!recording.size) return new Float32Array();
  const decoded = await new OfflineAudioContext(1, 1, SPEECH_RATE).decodeAudioData(await recording.arrayBuffer()).catch((e: unknown) => {
    // Stopped before any sound came (a double click): a recording without audio cannot be decoded.
    if ((e as Error).name === "EncodingError") return null;
    throw e;
  });
  if (!decoded) return new Float32Array();
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
  }
  return mono;
}

/** The worker's files are named by their content: a build while the window runs replaces them (chunks.ts). */
const REBUILT = "Speech to text could not start. Superconductor was probably rebuilt while this window was open: reload the window (View → Reload) and try again.";

let worker: Worker | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const waiting = new Map<number, { resolve: (text: string) => void; reject: (e: Error) => void }>();

/** The worker and its model leave the memory; a later dictation starts them again. */
export function endSpeechWorker(): void {
  clearTimeout(idle);
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) w.reject(new SpeechError("Speech to text was stopped."));
  waiting.clear();
}

function ask(r: Omit<SpeechRequest, "id">): Promise<string> {
  if (!worker) {
    const w = new Worker(new URL("./speech.worker.ts", import.meta.url), { type: "module" });
    worker = w;
    w.addEventListener("message", (e: MessageEvent<SpeechReply>) => {
      const asked = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.ok) asked?.resolve(e.data.text);
      else asked?.reject(isChunkLoadError(new Error(e.data.error)) ? new SpeechError(REBUILT) : new Error(e.data.error));
    });
    // The worker itself did not load.
    w.addEventListener("error", (e) => {
      e.preventDefault();
      if (worker !== w) return;
      api.logRendererError(`speech worker: ${e.message || "did not load"}`);
      for (const x of waiting.values()) x.reject(new SpeechError(REBUILT));
      waiting.clear();
      endSpeechWorker();
    });
  }
  clearTimeout(idle);
  idle = setTimeout(function rest() {
    // Not in the middle of a long transcription or recording.
    if (waiting.size || current) idle = setTimeout(rest, IDLE_MS);
    else endSpeechWorker();
  }, IDLE_MS);
  const id = ++seq;
  const w = worker;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ ...r, id } satisfies SpeechRequest, r.audio ? [r.audio.buffer] : []);
  });
}
