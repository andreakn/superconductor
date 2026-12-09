// The Agents overview: every working chat with its agent, model, effort, profile and hall.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentTally, describeAgents, isHeavy } from "../src/shared/agentsview.ts";

const features = [
  { id: "m", name: "autumn-leaves", title: "Add the thing", profile: "critical" },
  { id: "w", name: "blue-in-green", title: "A wish", wish: { repo: "r", number: 1, url: "u" }, profile: "easy" },
  { id: "c", name: "so-what", customModels: {} },
  { id: "x", name: "all-blues" },
];
const chats = [
  { id: "central", featureId: "m", model: "opus", effort: "max" as const, title: "New chat" },
  { id: "web", featureId: "m", repo: "web", model: "opus", effort: "xhigh" as const },
  { id: "wish", featureId: "w", model: "sonnet", effort: "medium" as const, title: "Verify 1" },
  { id: "local", featureId: "c", agent: "local:ollama" as const, model: "qwen", effort: "high" as const },
  { id: "plain", featureId: "x", agent: "copilot" as const, model: "default", effort: "high" as const },
];
const hallOf = (id: string) => (id === "x" ? { id: "work", name: "Work", shown: false } : { id: "home", name: "Home", shown: true });

test("each working chat with what it runs on, its feature's profile and its hall", () => {
  const rows = describeAgents(
    [{ chatId: "central" }, { chatId: "web", queued: true }, { chatId: "wish" }, { chatId: "local" }, { chatId: "plain" }, { chatId: "gone" }],
    { features, chats },
    hallOf,
  );
  const by = Object.fromEntries(rows.map((r) => [r.chatId, r]));
  assert.equal(rows.length, 5, "a chat that is gone is left out");
  assert.deepEqual([by.central.agent, by.central.model, by.central.effort, by.central.profile], ["claude", "opus", "max", "critical"]);
  assert.equal(by.web.queued, true);
  assert.equal(by.web.repo, "web");
  assert.equal(by.wish.concept, "wish");
  assert.equal(by.wish.chatTitle, "Verify 1", "the chat's own name");
  assert.equal(by.central.chatTitle, undefined, "a chat still called New chat has no name of its own");
  assert.equal(by.local.effort, undefined, "a local LLM has no effort");
  assert.equal(by.local.profile, "custom");
  assert.equal(by.plain.profile, undefined, "no profile");
  assert.deepEqual(by.plain.hall, { id: "work", name: "Work", shown: false });
});

test("xhigh and max are heavy; the tally counts each agent, model and effort, heaviest first", () => {
  assert.ok(isHeavy({ effort: "max" }) && isHeavy({ effort: "xhigh" }));
  assert.ok(!isHeavy({ effort: "high" }) && !isHeavy({}));
  const rows = describeAgents([{ chatId: "wish" }, { chatId: "central" }, { chatId: "web" }, { chatId: "plain" }], { features, chats: [...chats, { id: "wish2", featureId: "w", model: "sonnet", effort: "medium" }] }, hallOf);
  const more = describeAgents([{ chatId: "wish2" }], { features, chats: [...chats, { id: "wish2", featureId: "w", model: "sonnet", effort: "medium" }] }, hallOf);
  const tally = agentTally([...rows, ...more]);
  assert.deepEqual(
    tally.map((t) => [t.model, t.effort, t.count, t.heavy]),
    [
      ["opus", "max", 1, true],
      ["opus", "xhigh", 1, true],
      ["sonnet", "medium", 2, false],
      ["default", "high", 1, false],
    ],
  );
});
