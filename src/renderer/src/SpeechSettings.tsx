// Configure → Look & sound → Speech to text: on or off, the language spoken, and the Whisper model on this machine
// (its download, from Hugging Face, starts only when asked for).
import { useEffect, useRef, useState } from "react";
import { canRun, megabytes, modelBytes, modelFor, SPEECH_LANGUAGES, SPEECH_MODELS, type SpeechGpu, type SpeechModel, type SpeechModelStatus } from "../../shared/speech.ts";
import { useCommand } from "./commands.ts";
import { askConfirm, tell } from "./Dialog.tsx";
import { setSpeechPrefs, useSpeechPrefs } from "./prefs.ts";
import { cancelDictation, endSpeechWorker, settingsAsked, speechGpu } from "./speech.ts";

const api = window.superconductor;

export function SpeechSettings() {
  const prefs = useSpeechPrefs();
  const section = useRef<HTMLElement>(null);
  const [gpu, setGpu] = useState<SpeechGpu | null>(null);
  const [status, setStatus] = useState<SpeechModelStatus[]>([]);
  useEffect(() => {
    void speechGpu().then(setGpu);
    // Listening first: a change while the answer is on its way is not missed.
    const off = api.onSpeechProgress((s) => setStatus((all) => [...all.filter((x) => x.id !== s.id), s]));
    void api.speechStatus().then(setStatus);
    return off;
  }, []);
  // Opened from a microphone button: this section, not the top of the tab.
  const show = () => section.current?.scrollIntoView({ block: "center" });
  useEffect(() => {
    if (gpu && Date.now() - settingsAsked.at < 5000) show();
  }, [gpu]);
  useCommand((c) => {
    if (c === "speechSettings") show();
  });

  if (!gpu) return <section ref={section} />;
  const chosen = modelFor(prefs.model, gpu);
  const of = (m: SpeechModel): SpeechModelStatus => status.find((s) => s.id === m.id) ?? { id: m.id, installed: false };
  const ready = status.some((s) => s.id === chosen && s.installed);

  async function download(m: SpeechModel) {
    // The model asked for is the one to use, unless another is in use already.
    if (!ready) setSpeechPrefs({ model: m.id });
    await api.speechDownload(m.id); // a failure is in its status
  }
  async function remove(m: SpeechModel) {
    if (!(await askConfirm(`Delete ${m.label} from this machine? It can be downloaded again (${megabytes(modelBytes(m))}).`, { ok: "Delete", danger: true }))) return;
    cancelDictation();
    endSpeechWorker(); // it may hold this model in memory
    const r = await api.speechDelete(m.id);
    if (!r.ok) void tell(r.error);
  }

  return (
    <section ref={section} className="speech-settings">
      <h2>Speech to text</h2>
      <p className="muted">
        A microphone in the window's text fields: click it, speak, and click again; the text goes in at the cursor, and you send it yourself. The audio stays on this machine, where a Whisper model turns it into text. The model
        is downloaded once, from Hugging Face.
      </p>
      <label className="check">
        <input type="checkbox" checked={prefs.on} onChange={(e) => setSpeechPrefs({ on: e.target.checked })} />
        Show microphone buttons in text fields
      </label>
      {prefs.on && !ready && <p className="speech-hint">{status.some((s) => s.installed) ? "The chosen model is not on this machine yet: download it, or choose one that is." : "Download a model below to start dictating."}</p>}
      <h3>Language you speak</h3>
      <div className="segmented" role="radiogroup" aria-label="Language you speak">
        {SPEECH_LANGUAGES.map((l) => (
          <button key={l.id} role="radio" aria-checked={prefs.language === l.id} className={prefs.language === l.id ? "active" : ""} onClick={() => setSpeechPrefs({ language: l.id })}>
            {l.label}
          </button>
        ))}
      </div>
      <h3>Model</h3>
      {!gpu.webgpu && <p className="muted small">No graphics card can be used here (WebGPU), so the processor does the work: expect it to take longer than you spoke.</p>}
      <div className="speech-models" role="radiogroup" aria-label="Model">
        {SPEECH_MODELS.map((m) => {
          const s = of(m);
          const runs = canRun(m, gpu);
          const size = modelBytes(m);
          const loading = s.received !== undefined;
          return (
            <div key={m.id} className={`speech-model${chosen === m.id ? " active" : ""}`}>
              <label className={runs ? undefined : "muted"}>
                <input type="radio" name="speech-model" checked={chosen === m.id} disabled={!runs} onChange={() => setSpeechPrefs({ model: m.id })} />
                <span>
                  <b>{m.label}</b> <span className="muted">{megabytes(size)}</span>
                  <br />
                  <span className="muted small">{runs ? m.description : "Cannot run here: it needs a graphics card with 16-bit shaders (WebGPU shader-f16)."}</span>
                  {s.error && <span className="del small speech-error">Not downloaded: {s.error}</span>}
                </span>
              </label>
              <span className="speech-model-actions">
                {loading ? (
                  <>
                    <progress max={size} value={s.received} aria-label={`Downloading ${m.label}`} />
                    <span className="muted small">{Math.floor((100 * s.received!) / size)}%</span>
                    <button onClick={() => void api.speechCancel(m.id)}>Cancel</button>
                  </>
                ) : s.installed ? (
                  <>
                    <span className="muted small">✓ On this machine</span>
                    <button onClick={() => void remove(m)}>Delete</button>
                  </>
                ) : (
                  <button disabled={!runs} onClick={() => void download(m)}>
                    {s.error ? "Try again" : "Download"}
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
