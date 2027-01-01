// Sounds for when an agent is done or needs you, like Conductor's ping.
// Synthesised with Web Audio, so they play the same on macOS, Windows and
// Linux; the baton and the marimba are short recordings bundled with the app.

import { quietNow } from "./quiet.ts";
import BATON from "./assets/baton.wav?inline";
import MARIMBA from "./assets/marimba.wav?inline";

/** A recorded sound, bundled as a data URL (no fetch, so the content security policy needs nothing), decoded for Web Audio. */
function recorded(ac: AudioContext, dataUrl: string): Promise<AudioBuffer> {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  return ac.decodeAudioData(bytes.buffer);
}
/** The recorded sounds (made with scripts/crop-sound.mjs), decoded once each. */
const RECORDINGS = { baton: BATON, marimba: MARIMBA } as const;
const decoded = new Map<keyof typeof RECORDINGS, Promise<AudioBuffer>>();

export type SoundName = "ping" | "chime" | "bell" | "pop" | "baton" | "marimba" | "tick";
export type SoundChoice = SoundName | "off";
/** `progress`: a wish worked unsupervised finished one of its steps (triage, plan, implement…): not worth a "come and look". */
export type SoundKind = "done" | "needs" | "progress";

export const SOUNDS: { value: SoundName; label: string }[] = [
  { value: "ping", label: "Ping" },
  { value: "chime", label: "Chime" },
  { value: "bell", label: "Bell (ding-ding)" },
  { value: "pop", label: "Pop" },
  { value: "baton", label: "Baton on the stand (click click click)" },
  { value: "marimba", label: "Marimba" },
  { value: "tick", label: "Tick (very subtle)" },
];

const DEFAULTS: Record<SoundKind, SoundChoice> = { done: "ping", needs: "bell", progress: "tick" };

// --- preferences (this machine, localStorage like the other UI prefs)

/** The sound chosen for a kind; the default when none is, or the one chosen has been removed. */
export function soundFor(kind: SoundKind): SoundChoice {
  const saved = localStorage.getItem(`superconductor-sound-${kind}`);
  return saved === "off" || SOUNDS.some((s) => s.value === saved) ? (saved as SoundChoice) : DEFAULTS[kind];
}
export function setSoundFor(kind: SoundKind, choice: SoundChoice): void {
  localStorage.setItem(`superconductor-sound-${kind}`, choice);
}
export function soundVolume(): number {
  const v = Number(localStorage.getItem("superconductor-sound-volume") ?? "0.6");
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.6;
}
export function setSoundVolume(v: number): void {
  localStorage.setItem("superconductor-sound-volume", String(v));
}
/** Only while Superconductor is not the app in front. */
export function soundsInBackgroundOnly(): boolean {
  return localStorage.getItem("superconductor-sound-background-only") === "1";
}
export function setSoundsInBackgroundOnly(on: boolean): void {
  localStorage.setItem("superconductor-sound-background-only", on ? "1" : "0");
}

/** Plays the sound chosen for `kind`, if any (and if allowed right now). */
export function notifySound(kind: SoundKind): void {
  const choice = soundFor(kind);
  if (choice === "off" || quietNow() || (soundsInBackgroundOnly() && document.hasFocus())) return;
  playSound(choice, soundVolume());
}

// --- synthesis

let ctx: AudioContext | null = null;
let lastAt = 0;

/** One tone: `freq` Hz, starting `at` seconds from now, fading out over `decay` s. */
function tone(ac: AudioContext, out: AudioNode, freq: number, at: number, decay: number, gain: number, type: OscillatorType = "sine"): void {
  const t = ac.currentTime + at;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

export function playSound(name: SoundName, volume = soundVolume()): void {
  // Several chats finishing at once ring once.
  if (performance.now() - lastAt < 400) return;
  // A tick is background noise: it neither holds back a louder sound nor rings on top of one.
  if (name !== "tick") lastAt = performance.now();
  ctx ??= new AudioContext();
  const ac = ctx;
  if (ac.state === "suspended") void ac.resume();
  const out = ac.createGain();
  out.gain.value = volume;
  out.connect(ac.destination);
  switch (name) {
    case "ping":
      tone(ac, out, 1318.5, 0, 0.7, 0.5);
      tone(ac, out, 2637, 0, 0.25, 0.08);
      break;
    case "chime":
      tone(ac, out, 880, 0, 0.9, 0.4);
      tone(ac, out, 1318.5, 0.13, 1.0, 0.4);
      break;
    case "tick":
      // Barely there: one short, soft, high note, a hint that something moved.
      tone(ac, out, 1760, 0, 0.1, 0.16);
      break;
    case "bell":
      // A struck bell: a fundamental with inharmonic partials, struck twice.
      for (const at of [0, 0.28]) {
        tone(ac, out, 1046.5, at, 1.2, 0.35);
        tone(ac, out, 1046.5 * 2.76, at, 0.5, 0.08);
        tone(ac, out, 1046.5 * 5.4, at, 0.25, 0.04);
      }
      break;
    case "baton":
    case "marimba": {
      // Recordings (assets/*.wav): decoded once, then played through the same volume as the others.
      if (!decoded.has(name)) decoded.set(name, recorded(ac, RECORDINGS[name]));
      void decoded.get(name)!.then((buffer) => {
        const src = ac.createBufferSource();
        src.buffer = buffer;
        src.connect(out);
        src.start();
      });
      break;
    }
    case "pop": {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.frequency.setValueAtTime(700, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.09);
      g.gain.setValueAtTime(0.6, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.15);
      break;
    }
  }
}
