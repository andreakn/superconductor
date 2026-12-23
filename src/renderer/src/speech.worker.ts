// Runs Whisper for speech to text (speech.ts), off the window's thread. Everything stays on this machine: the model
// comes from speechmodel:// (main's core/speechmodels.ts, the installed ones only), never from the network, and
// onnxruntime's own files from the build.
import { type AutomaticSpeechRecognitionPipeline, env, pipeline } from "@huggingface/transformers";
import ortMjs from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { SPEECH_HOST, SPEECH_SCHEME, type SpeechLanguage, type SpeechModelId, speechModel } from "../../shared/speech.ts";

export type SpeechJob = { model: SpeechModelId; device: "webgpu" | "wasm" };
/** Without audio: only load the model (while the user still speaks). */
export type SpeechRequest = SpeechJob & { id: number; audio?: Float32Array; language?: SpeechLanguage };
export type SpeechReply = { id: number; ok: true; text: string } | { id: number; ok: false; error: string };

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = `${SPEECH_SCHEME}://${SPEECH_HOST}/`;
env.useBrowserCache = false;
env.useWasmCache = false;
env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };

let loaded: { key: string; pipe: Promise<AutomaticSpeechRecognitionPipeline> } | null = null;

async function load({ model, device }: SpeechJob): Promise<AutomaticSpeechRecognitionPipeline> {
  const key = `${model}:${device}`;
  if (loaded?.key !== key) {
    const old = loaded;
    const dtype = speechModel(model)!.dtype;
    loaded = { key, pipe: pipeline("automatic-speech-recognition", model, { device, dtype }) };
    // Its memory is given back; a failed load has none.
    void old?.pipe.then((p) => p.dispose()).catch(() => {});
  }
  const mine = loaded!;
  try {
    return await mine.pipe;
  } catch (e) {
    if (loaded === mine) loaded = null; // the next try loads it again
    throw e;
  }
}

/** One at a time: a request waits for the one before it. */
let last: Promise<void> = Promise.resolve();
self.addEventListener("message", (e: MessageEvent<SpeechRequest>) => {
  last = last.then(() => answer(e.data));
});

async function answer(r: SpeechRequest): Promise<void> {
  let reply: SpeechReply;
  try {
    const whisper = await load(r);
    let text = "";
    if (r.audio) {
      const out = await whisper(r.audio, { language: r.language, task: "transcribe", chunk_length_s: 30 });
      text = (Array.isArray(out) ? out : [out]).map((o) => o.text).join(" ");
    }
    reply = { id: r.id, ok: true, text };
  } catch (err) {
    reply = { id: r.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
}
