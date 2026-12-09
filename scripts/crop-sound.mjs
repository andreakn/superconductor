// Turns a recording into one of Superconductor's sounds (src/renderer/src/assets/*.wav):
// decodes it with Chromium (an Electron window, so any format it plays, on any OS), mixes it
// to mono, trims the quiet before the first sound and after the last has died away (or
// keeps --from/--to, in seconds), normalises it and fades its ends (--fade: the fade-out, in
// seconds; 0.04 by default, longer for a sound that rings).
//   npx electron scripts/crop-sound.mjs in.mp3 out.wav [--from 2.35 --to 3.02] [--fade 0.3]
import { readFileSync, writeFileSync } from "node:fs";
import { app, BrowserWindow } from "electron";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : undefined;
};
const [src, dest] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const from = opt("from");
const to = opt("to");
const fade = opt("fade") ?? 0.04;
const input = readFileSync(src).toString("base64");

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL("data:text/html,<html></html>");
  const result = await win.webContents.executeJavaScript(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(input)}), (c) => c.charCodeAt(0));
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer);
    const rate = buf.sampleRate;
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) { const ch = buf.getChannelData(c); for (let i = 0; i < buf.length; i++) mono[i] += ch[i] / buf.numberOfChannels; }
    // Loudness in 5 ms steps, to find where the sound starts and where it has died away.
    const step = Math.round(rate * 0.005), env = [];
    for (let i = 0; i < mono.length; i += step) { let s = 0; for (let j = i; j < Math.min(i + step, mono.length); j++) s += mono[j] * mono[j]; env.push(Math.sqrt(s / step)); }
    const max = Math.max(...env);
    const onsets = []; let below = true;
    env.forEach((v, i) => { if (below && v > 0.15 * max) { onsets.push(+(i * 0.005).toFixed(3)); below = false; } else if (v < 0.05 * max) below = true; });
    const first = env.findIndex((v) => v > 0.02 * max);
    let last = env.length - 1; while (last > 0 && env[last] < 0.01 * max) last--;
    const a = Math.max(0, Math.floor((${from ?? "undefined"} ?? Math.max(0, first * 0.005 - 0.012)) * rate));
    const b = Math.min(mono.length, Math.floor((${to ?? "undefined"} ?? (last * 0.005 + 0.06)) * rate));
    const n = b - a;
    let peak = 0; for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(mono[i]));
    const gain = 0.9 / peak, fadeIn = Math.floor(0.002 * rate), fadeOut = Math.floor(${fade} * rate);
    const out = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (o, s) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
    str(0, "RIFF"); out.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      let v = mono[a + i] * gain;
      if (i < fadeIn) v *= i / fadeIn;
      if (i > n - fadeOut) v *= ((n - i) / fadeOut) ** 2; // a curve: a ringing sound dies away rather than stopping
      out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true);
    }
    let bin = ""; const u8 = new Uint8Array(out.buffer);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { wav: btoa(bin), duration: buf.duration, onsets, from: a / rate, to: b / rate };
  })()`);
  writeFileSync(dest, Buffer.from(result.wav, "base64"));
  console.log(`${src}: ${result.duration.toFixed(2)} s, sounds starting at ${result.onsets.join(", ")} s`);
  console.log(`${dest}: ${result.from.toFixed(3)}–${result.to.toFixed(3)} s (${(result.to - result.from).toFixed(3)} s)`);
  app.quit();
});
