// A Jira token sealed by another app (a config copied from Caboose) is said to be unreadable, not a keychain error.
import assert from "node:assert/strict";
import { test } from "node:test";
import { configView, jiraToken, TOKEN_UNREADABLE, type SecretCodec } from "../src/main/core/config.ts";

const ours: SecretCodec = { canEncrypt: true, encrypt: (s) => `ours:${s}`, decrypt: (s) => {
  if (!s.startsWith("ours:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
  return s.slice(5);
} };

test("a token sealed with our key is read; one sealed by another app says what to do", () => {
  assert.equal(jiraToken({ level: "optional", token: { enc: "ours:t0k" } }, ours), "t0k");
  assert.throws(() => jiraToken({ level: "optional", token: { enc: "caboose:t0k" } }, ours), { message: TOKEN_UNREADABLE });
  assert.equal(jiraToken({ level: "optional", token: { plain: "p" } }, ours), "p");
});

test("the window is told a saved token cannot be read (never the token)", () => {
  const v = configView({ jira: { level: "optional", token: { enc: "caboose:x" } }, lines: { Work: { jira: { level: "optional", token: { enc: "ours:y" } } } } }, ours);
  assert.deepEqual(v.jira, { level: "optional", hasToken: true, tokenUnreadable: true });
  assert.deepEqual(v.lines?.Work?.jira, { level: "optional", hasToken: true });
});

test("a token is replaced or removed in one place, leaving the rest of the config", async () => {
  const { setJiraSecret } = await import("../src/main/core/config.ts");
  const stored = { repos: [{ name: "web", path: "/w" }], jira: { level: "optional" as const, site: "s", token: { enc: "caboose:x" } }, lines: { Work: { jira: { level: "off" as const } } } };
  const a = setJiraSecret(stored, null, " new ", ours);
  assert.deepEqual(a.jira, { level: "optional", site: "s", token: { enc: "ours:new" } });
  assert.deepEqual(a.repos, stored.repos);
  assert.deepEqual(setJiraSecret(stored, null, null, ours).jira, { level: "optional", site: "s" });
  assert.deepEqual(setJiraSecret(stored, "Work", "w", ours).lines?.Work?.jira, { level: "off", token: { enc: "ours:w" } });
  assert.throws(() => setJiraSecret(stored, "Home", "w", ours), /no Jira of its own/);
});
