// Speech to text in the window's text fields: a Whisper model on this machine, chosen by the user (Configure → Look &
// sound). What the main process (core/speechmodels.ts: the downloads), the window (renderer/src/speech.ts,
// SpeechLayer.tsx) and the worker share. Pure: no DOM, no Node.

export type SpeechModelId = "base" | "small" | "turbo";
export type SpeechLanguage = "no" | "en";

export type SpeechFile = { path: string; size: number; sha256: string };
export type SpeechModel = {
  id: SpeechModelId;
  label: string;
  /** What to expect of it, in plain words. */
  description: string;
  /** Its repo on Hugging Face, pinned to one revision: what is downloaded never changes under us. */
  repo: string;
  revision: string;
  dtype: "q4" | "q4f16";
  /** Its weights are 16-bit floats: it runs only on a graphics card with the shader-f16 feature. */
  needsF16?: boolean;
  files: readonly SpeechFile[];
};

export const SPEECH_MODELS: readonly SpeechModel[] = [
  {
    id: "base",
    label: "Whisper base",
    description: "Smallest and fastest. Fine for English; poor in Norwegian.",
    repo: "onnx-community/whisper-base",
    revision: "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c",
    dtype: "q4",
    files: [
      { path: "config.json", size: 2243, sha256: "f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b" },
      { path: "generation_config.json", size: 3832, sha256: "61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0" },
      { path: "preprocessor_config.json", size: 339, sha256: "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d" },
      { path: "tokenizer.json", size: 2480466, sha256: "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566" },
      { path: "tokenizer_config.json", size: 282682, sha256: "2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573" },
      { path: "onnx/encoder_model_q4.onnx", size: 18772451, sha256: "9d4e9c31e8559e71de3e0e49d60b830951484699ef53747a4a06261bbbc8cb88" },
      { path: "onnx/decoder_model_merged_q4.onnx", size: 123602419, sha256: "09f83b71ceedc97dab1d90b914715dc532a646a147abda11d83c64867b7c319c" },
    ],
  },
  {
    id: "small",
    label: "Whisper small",
    description: "Good in Norwegian and English. Works on any machine, but takes a while without a graphics card it can use.",
    repo: "onnx-community/whisper-small",
    revision: "36050c46d777d46dc4b5f43f6d90574fc38f8732",
    dtype: "q4",
    files: [
      { path: "config.json", size: 2227, sha256: "457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18" },
      { path: "generation_config.json", size: 3893, sha256: "f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0" },
      { path: "preprocessor_config.json", size: 339, sha256: "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d" },
      { path: "tokenizer.json", size: 2480466, sha256: "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566" },
      { path: "tokenizer_config.json", size: 282683, sha256: "2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce" },
      { path: "onnx/encoder_model_q4.onnx", size: 66182104, sha256: "9f088ad0fe15ba2cf094c9fb22ac7fe1111fc9ef317c1e4d1f6a3bca38a931ba" },
      { path: "onnx/decoder_model_merged_q4.onnx", size: 233149327, sha256: "795c61b344576719c2b249cc9911c78b4cc552c8c6a5407be21a3380a0791b13" },
    ],
  },
  {
    id: "turbo",
    label: "Whisper large v3 turbo",
    description: "The best in Norwegian and English. Needs a graphics card it can use (any Apple silicon Mac has one).",
    repo: "onnx-community/whisper-large-v3-turbo",
    revision: "360ebcde2559d60bb474678be3c1de9ef347d01a",
    dtype: "q4f16",
    needsF16: true,
    files: [
      { path: "config.json", size: 1332, sha256: "35cd83669f75bc2867f3b3a4461850392d5e308cd6ea951c3700539883c28df1" },
      { path: "generation_config.json", size: 3897, sha256: "16f95291d2f47c944d3c2b19390bba7965666555c1ea2a0bdc850d1fab45612f" },
      { path: "preprocessor_config.json", size: 340, sha256: "7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711" },
      { path: "tokenizer.json", size: 2480617, sha256: "6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca" },
      { path: "tokenizer_config.json", size: 282843, sha256: "844b642c73a91359722f47b35705f7174686df33d252695d8572cf9ac03a6389" },
      { path: "onnx/encoder_model_q4f16.onnx", size: 369974078, sha256: "aafd3383f1aa372db0825a885730ebbbae7e34871ec0460428663c69641a63d0" },
      { path: "onnx/decoder_model_merged_q4f16.onnx", size: 193505017, sha256: "45981cdd958a4c8e1447839850d2e6e27e30974ccbe31b4a1e5ebe9ad8965a5f" },
    ],
  },
];

export const speechModel = (id: string): SpeechModel | undefined => SPEECH_MODELS.find((m) => m.id === id);
export const modelBytes = (m: SpeechModel): number => m.files.reduce((n, f) => n + f.size, 0);
/** "302 MB". */
export const megabytes = (bytes: number): string => `${Math.round(bytes / 1e6)} MB`;

/** One of a model's files on Hugging Face: the only addresses ever fetched. */
export const speechFileUrl = (m: SpeechModel, f: SpeechFile): string => `https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.path}`;

/** The window reads an installed model's files here (main's protocol handler): speechmodel://models/<id>/<file>. */
export const SPEECH_SCHEME = "speechmodel";
export const SPEECH_HOST = "models";

/** A model on this machine; `received` while it downloads, `error` when its last download failed. */
export type SpeechModelStatus = { id: SpeechModelId; installed: boolean; received?: number; error?: string };

export const SPEECH_LANGUAGES: readonly { id: SpeechLanguage; label: string }[] = [
  { id: "no", label: "Norwegian" },
  { id: "en", label: "English" },
];

/** This machine's choices (the window's localStorage). `model` null: not chosen, so the best one this machine can run. */
export type SpeechPrefs = { on: boolean; language: SpeechLanguage; model: SpeechModelId | null };

/** The saved choices; anything missing or unknown is its default (off; Norwegian on a Norwegian system, else English). */
export function parseSpeechPrefs(saved: string | null | undefined, locale = ""): SpeechPrefs {
  const defaults: SpeechPrefs = { on: false, language: /^(no|nb|nn)\b/i.test(locale) ? "no" : "en", model: null };
  let v: unknown;
  try {
    v = JSON.parse(saved ?? "null");
  } catch {
    return defaults;
  }
  if (!v || typeof v !== "object") return defaults;
  const o = v as Record<string, unknown>;
  return {
    on: o.on === true,
    language: SPEECH_LANGUAGES.find((l) => l.id === o.language)?.id ?? defaults.language,
    model: SPEECH_MODELS.find((m) => m.id === o.model)?.id ?? null,
  };
}

/** What the graphics card offers: WebGPU at all, and 16-bit floats in its shaders. */
export type SpeechGpu = { webgpu: boolean; f16: boolean };
export const canRun = (m: SpeechModel, gpu: SpeechGpu): boolean => !m.needsF16 || (gpu.webgpu && gpu.f16);
/** The model to dictate with: the chosen one when this machine can run it, else the best it can run. */
export function modelFor(chosen: SpeechModelId | null, gpu: SpeechGpu): SpeechModelId {
  const m = chosen ? speechModel(chosen) : undefined;
  if (m && canRun(m, gpu)) return m.id;
  return gpu.webgpu && gpu.f16 ? "turbo" : "small";
}

/** Can this field be dictated in? Free text only: `type` is an input's type ("" when it has none). */
export function isDictatable(f: { tag: string; type?: string; readOnly?: boolean; disabled?: boolean; optOut?: boolean }): boolean {
  if (f.readOnly || f.disabled || f.optOut) return false;
  const tag = f.tag.toLowerCase();
  if (tag === "textarea") return true;
  return tag === "input" && ["", "text", "search"].includes((f.type ?? "").toLowerCase());
}

/** `text` put at start–end of `value`, with a space only where two words would run together; what goes in, and where the cursor ends. */
export function insertAt(value: string, start: number, end: number, text: string): { value: string; inserted: string; cursor: number } {
  const from = Math.max(0, Math.min(start, end, value.length));
  const to = Math.max(from, Math.min(Math.max(start, end), value.length));
  const before = value.slice(0, from);
  const after = value.slice(to);
  if (!text) return { value, inserted: "", cursor: to };
  // A word, or the end of a sentence, right before; a word right after. Not after an opening bracket, quote or slash.
  const lead = /[\p{L}\p{N}.,;:!?…)\]}%]$/u.test(before) && /^[\p{L}\p{N}([{"'«“‘$€#@]/u.test(text) ? " " : "";
  const trail = /^[\p{L}\p{N}([{«“‘$€#@]/u.test(after) && /[\p{L}\p{N}.,;:!?…)\]}%]$/u.test(text) ? " " : "";
  const inserted = lead + text + trail;
  return { value: before + inserted + after, inserted, cursor: from + inserted.length };
}

/**
 * Whisper's answer as text to insert: one line, without its notes on sounds ("[BLANK_AUDIO]", "(musikk)", "♪") and
 * without the subtitle credits it makes up for noise ("Teksting av …"). "" when nothing was said.
 */
export function cleanTranscript(raw: string): string {
  const text = raw
    .replace(/<\|[^|]*\|>/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:\p{L}+ )?(?:music|musikk|applause|applaus|laughter|silence|stillhet|inaudible|noise|støy)(?: \p{L}+)?\)|\(latter\)/giu, " ")
    .replace(/[♪♫]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return "";
  if (/^(?:teksting|tekstet|undertekster|undertekst|subtitles?|captions?|subtitled)\s+(?:av|by)\b.{0,60}$/i.test(text)) return "";
  return text;
}

/** Whisper listens at this rate. */
export const SPEECH_RATE = 16_000;
/** The longest dictation; it stops by itself then, and what was said is transcribed. */
export const MAX_DICTATION_MS = 10 * 60_000;

/** Nothing but near-silence: no tenth of a second is louder than about -46 dB. Whisper makes words up for such audio. */
export function isSilent(samples: Float32Array, rate = SPEECH_RATE): boolean {
  const window = Math.max(1, Math.round(rate / 10));
  for (let i = 0; i < samples.length; i += window) {
    const end = Math.min(samples.length, i + window);
    let sum = 0;
    for (let j = i; j < end; j++) sum += samples[j] * samples[j];
    if (Math.sqrt(sum / (end - i)) > 0.005) return false;
  }
  return true;
}
