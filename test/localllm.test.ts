// Local LLM sources: their models, and how they are kept in the (gitignored) config.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anthropicBase, listLocalModels } from "../src/main/core/agents/local.ts";
import { applyConfigInput, configView, localLlmKey, type SecretCodec } from "../src/main/core/config.ts";

const codec: SecretCodec = { canEncrypt: true, encrypt: (s) => `sealed:${s}`, decrypt: (s) => s.replace(/^sealed:/, "") };
const fakeFetch = (body: unknown, seen: string[] = []) =>
  (async (url: string | URL | Request) => {
    seen.push(String(url));
    return new Response(JSON.stringify(body));
  }) as typeof fetch;

test("models come from the server's /v1/models, local ones first, cloud ones grouped apart", async () => {
  const seen: string[] = [];
  const list = await listLocalModels({ baseUrl: "http://gpu.local:11434/v1/" }, undefined, fakeFetch({ data: [{ id: "kimi-k3:cloud" }, { id: "qwen3-coder:30b" }, { id: "gpt-oss:20b" }] }, seen));
  assert.equal(seen[0], "http://gpu.local:11434/v1/models");
  assert.deepEqual(list.map((m) => m.value), ["gpt-oss:20b", "qwen3-coder:30b", "kimi-k3:cloud"]);
  assert.match(list[2].group ?? "", /Cloud/);
  const only = await listLocalModels({ baseUrl: "http://x/v1", models: ["gpt-oss:20b"] }, undefined, fakeFetch({ data: [{ id: "gpt-oss:20b" }, { id: "llama3.1:8b" }] }));
  assert.deepEqual(only.map((m) => m.value), ["gpt-oss:20b"], "a configured subset");
  assert.equal(anthropicBase("http://gpu.local:11434/v1/"), "http://gpu.local:11434");
});

test("sources are saved with safe ids and sealed keys, and the window never sees a key", () => {
  const saved = applyConfigInput({}, { localLlms: [{ id: "", name: "Ollama (GPU box)", baseUrl: " http://gpu.local:11434/v1/ ", apiKey: "k1" }, { id: "x", name: "", baseUrl: "" }] }, codec);
  assert.deepEqual(saved.localLlms, [{ id: "ollama-gpu-box", name: "Ollama (GPU box)", baseUrl: "http://gpu.local:11434/v1", apiKey: { enc: "sealed:k1" } }]);
  assert.equal(localLlmKey(saved.localLlms![0], codec), "k1");
  const view = configView(saved, codec);
  assert.deepEqual(view.localLlms, [{ id: "ollama-gpu-box", name: "Ollama (GPU box)", baseUrl: "http://gpu.local:11434/v1", hasApiKey: true }]);
  // Saved again from the window (no key sent, renamed): the key stays with it.
  const again = applyConfigInput(saved, { localLlms: [{ ...view.localLlms![0], id: "gpu", renamedFrom: "ollama-gpu-box" }] }, codec);
  assert.deepEqual(again.localLlms![0].apiKey, { enc: "sealed:k1" });
  assert.equal(again.localLlms![0].id, "gpu");
  assert.equal(applyConfigInput(saved, { localLlms: [] }, codec).localLlms, undefined, "all removed");
});
