// Claude Code's models as Superconductor lists them: the default, the kinds that follow new releases, and the exact models.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ClaudeProvider } from "../src/main/core/agents/claude.ts";
import { CLAUDE_MODELS, claudeModelOptions, EXACT_GROUP, LATEST_GROUP } from "../src/shared/chat.ts";

// As the SDK answered (supportedModels), shortened.
const LIST = [
  { value: "default", resolvedModel: "claude-opus-5-5", displayName: "Default (recommended)", description: "Opus 5.5 · Best for everyday, complex tasks", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "opus", resolvedModel: "claude-opus-5-5", displayName: "Opus 5.5", description: "For complex work", supportedEffortLevels: ["low", "high"] },
  { value: "claude-fable-5-2", resolvedModel: "claude-fable-5-2", displayName: "Fable 5.2", description: "For your toughest challenges" },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-5", displayName: "Sonnet 5.5" },
  { value: "claude-haiku-4-5-20251001", resolvedModel: "claude-haiku-4-5-20251001", displayName: "Haiku 4.5" },
  { value: "claude-opus-4-8", resolvedModel: "claude-opus-4-8", displayName: "Opus 4.8" },
];

test("the default, the kinds that follow new releases, then every exact model once", () => {
  const options = claudeModelOptions(LIST);
  assert.deepEqual(
    options.map((o) => [o.value, o.label, o.group ?? ""]),
    [
      ["default", "Default (now Opus 5.5)", ""],
      ["opus", "Opus: latest (now Opus 5.5)", LATEST_GROUP],
      ["sonnet", "Sonnet: latest (now Sonnet 5.5)", LATEST_GROUP],
      ["claude-opus-5-5", "Opus 5.5 · claude-opus-5-5", EXACT_GROUP],
      ["claude-fable-5-2", "Fable 5.2 · claude-fable-5-2", EXACT_GROUP],
      ["claude-sonnet-5-5", "Sonnet 5.5 · claude-sonnet-5-5", EXACT_GROUP],
      ["claude-haiku-4-5-20251001", "Haiku 4.5 · claude-haiku-4-5-20251001", EXACT_GROUP],
      ["claude-opus-4-8", "Opus 4.8 · claude-opus-4-8", EXACT_GROUP],
    ],
  );
  assert.deepEqual(options.find((o) => o.value === "opus")?.efforts, ["low", "high"]);
});

test("the provider asks Claude Code once, and falls back to the short list when it cannot", async () => {
  let asked = 0;
  const fake = (() => ({
    async *[Symbol.asyncIterator]() {},
    interrupt: async () => {},
    setModel: async () => {},
    setPermissionMode: async () => {},
    applyFlagSettings: async () => {},
    supportedModels: async () => (asked++, LIST),
    close: () => {},
  })) as never;
  const p = new ClaudeProvider(fake);
  assert.equal((await p.models())[0].label, "Default (now Opus 5.5)");
  await p.models();
  assert.equal(asked, 1, "asked once");
  const broken = new ClaudeProvider((() => ({ async *[Symbol.asyncIterator]() {}, interrupt: async () => {}, setModel: async () => {}, setPermissionMode: async () => {}, applyFlagSettings: async () => {}, supportedModels: async () => { throw new Error("not logged in"); }, close: () => {} })) as never);
  assert.deepEqual(await broken.models(), CLAUDE_MODELS);
});
