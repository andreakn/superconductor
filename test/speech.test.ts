// Speech to text's pure parts: which fields get a microphone, how text goes in, what is kept of Whisper's answer, the
// saved choices, and that its channels stay on this machine.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { checkChannel } from "../src/main/core/remote-guard.ts";
import { INVOKE_CHANNELS } from "../src/shared/api-channels.ts";
import { REMOTE_ALLOWED, remoteDenied, runsHere } from "../src/shared/remote-api.ts";
import { cleanTranscript, insertAt, isDictatable, isSilent, modelFor, parseSpeechPrefs, SPEECH_MODELS, speechFileUrl } from "../src/shared/speech.ts";
import { getSpeechPrefs, setSpeechPrefs } from "../src/renderer/src/prefs.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("free-text fields can be dictated in, and only those", () => {
  assert.equal(isDictatable({ tag: "TEXTAREA" }), true);
  for (const type of [undefined, "", "text", "TEXT", "search"]) assert.equal(isDictatable({ tag: "INPUT", type }), true, String(type));
  for (const type of ["password", "number", "date", "datetime-local", "time", "color", "range", "checkbox", "radio", "file", "email", "url", "tel", "hidden", "button"]) assert.equal(isDictatable({ tag: "input", type }), false, type);
  assert.equal(isDictatable({ tag: "select" }), false);
  assert.equal(isDictatable({ tag: "div" }), false);
  assert.equal(isDictatable({ tag: "textarea", readOnly: true }), false);
  assert.equal(isDictatable({ tag: "input", disabled: true }), false);
  assert.equal(isDictatable({ tag: "input", type: "text", optOut: true }), false);
});

test("the plain-text inputs that hold a secret opt out", () => {
  const radio = read("src/renderer/src/Radio.tsx");
  assert.match(/<input\s[^>]*?value=\{name\}/s.exec(radio)?.[0] ?? "", /data-no-speech/);
  assert.match(/<input\s[^>]*?value=\{pagerText\}/s.exec(radio)?.[0] ?? "", /data-no-speech/);
  // Every other token is typed into a password field, which is never dictated in.
  for (const file of readdirSync(new URL("../src/renderer/src/", import.meta.url)).filter((f) => f.endsWith(".tsx"))) {
    for (const m of read(`src/renderer/src/${file}`).matchAll(/<input\s[^>]*?value=\{[^}]*(?:token|apiKey|secret)[^}]*\}/gis)) assert.match(m[0], /type="password"|data-no-speech/, `${file}: ${m[0].slice(0, 80)}`);
  }
});

test("text goes in at the cursor, with a space only where words would join", () => {
  const at = (value: string, start: number, end: number, text: string) => insertAt(value, start, end, text).value;
  assert.equal(at("", 0, 0, "Hei."), "Hei.");
  assert.equal(at("Fix this", 8, 8, "now"), "Fix this now");
  assert.equal(at("Fix this ", 9, 9, "now"), "Fix this now");
  assert.equal(at("Fix this", 4, 4, "all of"), "Fix all of this");
  assert.equal(at("line\n", 5, 5, "next"), "line\nnext");
  assert.equal(at("()", 1, 1, "inside"), "(inside)");
  assert.equal(at("Hi, bye", 2, 2, "there"), "Hi there, bye");
  assert.equal(at("Først.", 6, 6, "Så dette."), "Først. Så dette.");
  // A selection is replaced, also one made backwards; a cursor past the end is the end.
  assert.equal(at("one two three", 4, 7, "2"), "one 2 three");
  assert.equal(at("one two three", 7, 4, "2"), "one 2 three");
  assert.equal(at("ab", 9, 9, "c"), "ab c");
  assert.deepEqual(insertAt("Fix this", 4, 4, "all of"), { value: "Fix all of this", inserted: "all of ", cursor: 11 });
  assert.deepEqual(insertAt("same", 2, 2, ""), { value: "same", inserted: "", cursor: 2 });
});

test("Whisper's answer is one line, without its sound notes and made-up subtitle credits", () => {
  assert.equal(cleanTranscript("  Dette er\n en test. "), "Dette er en test.");
  assert.equal(cleanTranscript("[BLANK_AUDIO]"), "");
  assert.equal(cleanTranscript("(soft music) Hello (laughter)"), "Hello");
  assert.equal(cleanTranscript("Pick one (the latter)."), "Pick one (the latter).");
  assert.equal(cleanTranscript("♪ ♪"), "");
  assert.equal(cleanTranscript(" ... "), "");
  assert.equal(cleanTranscript("Teksting av Ola Nordmann"), "");
  assert.equal(cleanTranscript("Undertekster av Amara.org-samfunnet"), "");
  assert.equal(cleanTranscript("Subtitles by the community"), "");
  assert.equal(cleanTranscript("Subtitles are missing in the player."), "Subtitles are missing in the player.");
});

test("near-silence is told from speech", () => {
  const tone = (level: number, from = 0) => Float32Array.from({ length: 16_000 }, (_, i) => (i < from ? 0 : level * Math.sin(i / 5)));
  assert.equal(isSilent(new Float32Array()), true);
  assert.equal(isSilent(new Float32Array(16_000)), true);
  assert.equal(isSilent(tone(0.002)), true);
  assert.equal(isSilent(tone(0.1)), false);
  assert.equal(isSilent(tone(0.1, 14_000)), false); // one short word at the end
});

test("the saved choices: off by default, and what is missing or unknown is its default", () => {
  assert.deepEqual(parseSpeechPrefs(null), { on: false, language: "en", model: null });
  assert.deepEqual(parseSpeechPrefs(null, "nb-NO"), { on: false, language: "no", model: null });
  assert.deepEqual(parseSpeechPrefs("{not json", "en-GB"), { on: false, language: "en", model: null });
  for (const bad of ["1", "null", '"on"', "[]", '{"on":"yes","language":"sv","model":"huge"}']) assert.deepEqual(parseSpeechPrefs(bad), { on: false, language: "en", model: null }, bad);
  assert.deepEqual(parseSpeechPrefs('{"on":true}', "no"), { on: true, language: "no", model: null });
  assert.deepEqual(parseSpeechPrefs('{"on":true,"language":"no","model":"small","later":1}'), { on: true, language: "no", model: "small" });
});

test("the choices are kept in the window's storage and read back", () => {
  const kept = new Map<string, string>();
  const g = globalThis as unknown as Record<string, unknown>;
  const had = { localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"), window: Object.getOwnPropertyDescriptor(globalThis, "window") };
  Object.defineProperty(g, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
  Object.defineProperty(g, "window", { configurable: true, value: new EventTarget() });
  try {
    assert.equal(getSpeechPrefs().on, false);
    setSpeechPrefs({ on: true, language: "no" });
    setSpeechPrefs({ model: "turbo" });
    assert.deepEqual(getSpeechPrefs(), { on: true, language: "no", model: "turbo" });
  } finally {
    for (const [k, d] of Object.entries(had)) d ? Object.defineProperty(g, k, d) : delete g[k];
  }
});

test("the model used: the chosen one when it can run here, else the best that can", () => {
  const good = { webgpu: true, f16: true };
  const plain = { webgpu: true, f16: false };
  const none = { webgpu: false, f16: false };
  assert.equal(modelFor(null, good), "turbo");
  assert.equal(modelFor(null, plain), "small");
  assert.equal(modelFor(null, none), "small");
  assert.equal(modelFor("base", good), "base");
  assert.equal(modelFor("turbo", plain), "small");
});

test("the table: pinned revisions, whole hashes, only Hugging Face", () => {
  assert.ok(SPEECH_MODELS.length >= 3);
  for (const m of SPEECH_MODELS) {
    assert.match(m.revision, /^[0-9a-f]{40}$/);
    assert.equal(m.files.length, 7);
    for (const f of m.files) {
      assert.match(f.sha256, /^[0-9a-f]{64}$/);
      assert.ok(f.size > 0);
      assert.ok(speechFileUrl(m, f).startsWith(`https://huggingface.co/onnx-community/${m.repo.split("/")[1]}/resolve/${m.revision}/`));
    }
  }
});

test("speech:* runs on this machine while a peer is shown, and is refused for remote callers", () => {
  const channels = Object.values(INVOKE_CHANNELS).filter((c) => c.startsWith("speech:"));
  assert.deepEqual([...channels].sort(), ["speech:cancel", "speech:delete", "speech:download", "speech:microphone", "speech:status"]);
  for (const c of channels) {
    assert.equal(runsHere(c), true, c);
    assert.equal(remoteDenied(c), true, c);
    assert.equal(REMOTE_ALLOWED.has(c), false, c);
    assert.match(String(checkChannel(c, "test")), /allow-list/);
  }
});

test("the audio has nowhere to go: no outside host in connect-src, no remote models in the worker", () => {
  const csp = /Content-Security-Policy" content="([^"]*)"/.exec(read("src/renderer/index.html"))![1];
  assert.equal(/connect-src ([^;]*)/.exec(csp)?.[1], "'self' speechmodel:");
  assert.equal(/script-src ([^;]*)/.exec(csp)?.[1], "'self' 'wasm-unsafe-eval'");
  assert.match(read("src/renderer/src/speech.worker.ts"), /env\.allowRemoteModels = false;/);
  // The package's native parts stay out: only the worker imports it.
  for (const dir of ["src/main", "src/main/core", "src/main/core/agents", "src/preload"]) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((x) => x.endsWith(".ts"))) assert.doesNotMatch(read(`${dir}/${f}`), /@huggingface\/transformers/, f);
  }
});
