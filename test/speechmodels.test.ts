// The speech models' downloads (core/speechmodels.ts) against a fake Hugging Face: no network.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { SpeechModels } from "../src/main/core/speechmodels.ts";
import { type SpeechModel, type SpeechModelStatus, speechFileUrl } from "../src/shared/speech.ts";

const root = mkdtempSync(join(tmpdir(), "speechmodels-"));
after(() => rmSync(root, { recursive: true, force: true }));

const CONFIG = Buffer.from('{"model_type":"whisper"}');
const WEIGHTS = Buffer.alloc(300_000, 7);
const entry = (path: string, data: Buffer) => ({ path, size: data.length, sha256: createHash("sha256").update(data).digest("hex") });
const SMALL: SpeechModel = {
  id: "small",
  label: "Test",
  description: "",
  repo: "onnx-community/test",
  revision: "a".repeat(40),
  dtype: "q4",
  files: [entry("config.json", CONFIG), entry("onnx/encoder_model_q4.onnx", WEIGHTS)],
};
const [configUrl, weightsUrl] = SMALL.files.map((f) => speechFileUrl(SMALL, f));

let n = 0;
/** Models in a folder of their own; `serve` overrides what an address answers. */
function setup(serve: Record<string, () => Response | Promise<Response>> = {}, dir = join(root, String(++n)), model = SMALL) {
  const asked: string[] = [];
  const told: SpeechModelStatus[] = [];
  const answers: Record<string, () => Response | Promise<Response>> = { [configUrl]: () => new Response(new Uint8Array(CONFIG)), [weightsUrl]: () => new Response(new Uint8Array(WEIGHTS)), ...serve };
  const models = new SpeechModels({
    dir,
    models: [model],
    onProgress: (s) => told.push(s),
    fetch: async (url, init) => {
      asked.push(url);
      assert.deepEqual(Object.keys(init), ["signal"]); // nothing about the user goes along
      init.signal.throwIfAborted();
      return (answers[url] ?? (() => new Response("?", { status: 404 })))();
    },
  });
  return { models, asked, told, dir, answers, weights: join(dir, "small", "onnx", "encoder_model_q4.onnx") };
}
const installed = (m: SpeechModels) => m.status()[0].installed;

test("a download fetches the table's files at the pinned revision, and is installed only at the end", async () => {
  const s = setup();
  assert.deepEqual(s.models.status(), [{ id: "small", installed: false }]);
  const going = s.models.download("small");
  assert.equal(s.models.download("small"), going); // asked for twice: one download
  assert.equal(s.models.status()[0].installed, false);
  assert.equal(s.models.status()[0].received, 0);
  await going;
  assert.deepEqual(s.asked, [configUrl, weightsUrl]);
  assert.ok(weightsUrl.includes(`/resolve/${SMALL.revision}/`));
  assert.deepEqual(readFileSync(s.weights), WEIGHTS);
  assert.deepEqual(s.models.status(), [{ id: "small", installed: true }]);
  assert.deepEqual(s.told.at(-1), { id: "small", installed: true });
  assert.ok(s.told.some((t) => t.received !== undefined && !t.installed));
  // Another start of the app finds it, and asks for nothing.
  const again = setup({}, s.dir);
  assert.equal(installed(again.models), true);
  await again.models.download("small");
  assert.deepEqual(again.asked, []);
});

const wrong: [string, () => Response, RegExp][] = [
  ["a wrong hash", () => new Response(new Uint8Array(Buffer.alloc(WEIGHTS.length, 8))), /checksum/],
  ["too few bytes", () => new Response(new Uint8Array(WEIGHTS.subarray(0, 1000))), /not complete/],
  ["too many bytes", () => new Response(new Uint8Array(Buffer.alloc(WEIGHTS.length + 1, 7))), /larger/],
  ["an error page", () => new Response("no", { status: 503 }), /503/],
];
for (const [what, bad, says] of wrong) {
  test(`${what} is never installed, is told, and a retry keeps what was finished`, async () => {
    const s = setup({ [weightsUrl]: bad });
    await assert.rejects(s.models.download("small"), says);
    assert.equal(installed(s.models), false);
    assert.match(s.models.status()[0].error ?? "", says);
    assert.equal(existsSync(s.weights), false);
    assert.equal(existsSync(`${s.weights}.part`), false);
    s.asked.length = 0;
    s.answers[weightsUrl] = () => new Response(new Uint8Array(WEIGHTS));
    await s.models.download("small");
    assert.deepEqual(s.asked, [weightsUrl]);
    assert.deepEqual(s.models.status(), [{ id: "small", installed: true }]);
  });
}

test("a cancelled download stops, leaves no model and no error, and can be started again", async () => {
  let started = () => {};
  const flowing = new Promise<void>((r) => (started = r));
  const s = setup({
    // Half of it, then nothing more: only a cancel ends this.
    [weightsUrl]: () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(WEIGHTS.subarray(0, 150_000)));
            started();
          },
        }),
      ),
  });
  const going = s.models.download("small");
  const ended = assert.rejects(going, /Cancelled/);
  await flowing;
  await s.models.cancel("small");
  await ended;
  assert.deepEqual(s.models.status(), [{ id: "small", installed: false }]);
  assert.equal(existsSync(`${s.weights}.part`), false);
  s.answers[weightsUrl] = () => new Response(new Uint8Array(WEIGHTS));
  await s.models.download("small");
  assert.equal(installed(s.models), true);
});

test("a kept file that was damaged is fetched again; another revision's files are not mixed in", async () => {
  const s = setup();
  await s.models.download("small");
  rmSync(s.weights);
  writeFileSync(join(s.dir, "small", "config.json"), Buffer.alloc(CONFIG.length, 1)); // the right size, not the right bytes
  s.asked.length = 0;
  await s.models.download("small");
  assert.deepEqual(s.asked, [configUrl, weightsUrl]);
  const newer = { ...SMALL, revision: "b".repeat(40) };
  const next = setup(Object.fromEntries(newer.files.map((f, i) => [speechFileUrl(newer, f), () => new Response(new Uint8Array([CONFIG, WEIGHTS][i]))])), s.dir, newer);
  assert.equal(installed(next.models), false);
  await next.models.download("small");
  assert.equal(next.asked.length, 2);
  assert.equal(installed(next.models), true);
});

test("delete removes the model, also in the middle of its download", async () => {
  const s = setup();
  await s.models.download("small");
  await s.models.delete("small");
  assert.equal(existsSync(join(s.dir, "small")), false);
  assert.equal(installed(s.models), false);
  const ended = assert.rejects(s.models.download("small"), /Cancelled/);
  await s.models.delete("small");
  await ended;
  assert.equal(existsSync(join(s.dir, "small")), false);
  assert.throws(() => s.models.download("../small"), /No such/);
  await assert.rejects(s.models.delete(".."), /No such/);
});

test("speechmodel:// serves the listed files of an installed model, and nothing else", async () => {
  const s = setup();
  assert.equal(s.models.respond("speechmodel://models/small/config.json").status, 404); // not installed yet
  await s.models.download("small");
  writeFileSync(join(s.dir, "secret.txt"), "x");
  const ok = s.models.respond("speechmodel://models/small/onnx/encoder_model_q4.onnx");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-length"), String(statSync(s.weights).size));
  assert.equal(ok.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), WEIGHTS);
  for (const path of ["small", "small/", "small/.revision", "small/other.json", "small/../secret.txt", "small/%2e%2e/secret.txt", "small/..%2fsecret.txt", "../secret.txt", "secret.txt", "base/config.json", "small//config.json", "small/onnx/../../secret.txt", ""]) {
    const r = s.models.respond(`speechmodel://models/${path}`);
    assert.equal(r.status, 404, path);
  }
  assert.equal(s.models.respond("speechmodel://other/small/config.json").status, 404);
  assert.equal(s.models.respond("not a url").status, 404);
});
