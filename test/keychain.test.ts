// Secrets sealed through the keychain's async API (core/keychain.ts), read and sealed synchronously by the rest of the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConfigInput, configView, jiraToken, sealedSecrets, SecretPending } from "../src/main/core/config.ts";
import { type AsyncKeychain, KeychainCodec } from "../src/main/core/keychain.ts";

/** A keychain that seals as "ours:<text>" and cannot read anything else; counts its calls. */
function fakeKeychain(available = true) {
  const calls = { encrypt: 0, decrypt: 0 };
  const k: AsyncKeychain = {
    available: async () => available,
    encrypt: async (t) => (calls.encrypt++, `ours:${t}`),
    decrypt: async (s) => {
      calls.decrypt++;
      if (!s.startsWith("ours:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.");
      return s.slice(5);
    },
  };
  return { k, calls };
}

test("the saved secrets are read once at start; another app's stays unreadable", async () => {
  const { k, calls } = fakeKeychain();
  const codec = new KeychainCodec(k);
  await codec.start(["ours:a", "ours:a", "caboose:b"]);
  assert.equal(calls.decrypt, 2);
  assert.equal(codec.canEncrypt, true);
  assert.equal(codec.decrypt("ours:a"), "a");
  assert.throws(() => codec.decrypt("caboose:b"), /decrypting/);
  assert.equal(calls.decrypt, 2, "read once, not on every use");
});

test("a secret not read yet is pending (not unreadable), and is read for the next time", async () => {
  const { k } = fakeKeychain();
  const codec = new KeychainCodec(k);
  assert.throws(() => codec.decrypt("ours:x"), SecretPending, "before the start");
  assert.equal(codec.canEncrypt, false);
  await codec.start([]);
  const jira = { level: "optional" as const, token: { enc: "ours:t" } };
  assert.throws(() => jiraToken(jira, codec), SecretPending, "pending, not TOKEN_UNREADABLE");
  assert.equal(configView({ jira }, codec).jira?.tokenUnreadable, undefined, "the window is not told it is unreadable");
  await codec.read([]); // lets the background read finish
  await new Promise((r) => setImmediate(r));
  assert.equal(jiraToken(jira, codec), "t");
});

test("secrets are sealed ahead: sealing() encrypts what a config change seals, then applies it", async () => {
  const { k, calls } = fakeKeychain();
  const codec = new KeychainCodec(k);
  await codec.start([]);
  assert.throws(() => codec.encrypt("new"), /without being sealed first/);
  const out = await codec.sealing((c) =>
    applyConfigInput({}, { jira: { level: "optional", token: " t0k " }, lines: { Work: { slack: { token: "xoxb" } } } }, c),
  );
  assert.deepEqual(out.jira?.token, { enc: "ours:t0k" });
  assert.deepEqual(out.lines?.Work?.slack?.token, { enc: "ours:xoxb" });
  assert.equal(calls.encrypt, 2);
  assert.equal(codec.decrypt("ours:t0k"), "t0k", "what it sealed it can read without the keychain");
});

test("without a keychain secrets are kept in plain text", async () => {
  const { k } = fakeKeychain(false);
  const codec = new KeychainCodec(k);
  await codec.start([]);
  const out = await codec.sealing((c) => applyConfigInput({}, { jira: { level: "optional", token: "p" } }, c));
  assert.deepEqual(out.jira?.token, { plain: "p" });
});

test("every sealed secret in a config is found, an early build's bare station too", () => {
  const found = sealedSecrets({
    jira: { level: "optional", token: { enc: "j" } },
    lines: { Work: { slack: { token: { enc: "s" } }, jira: { level: "off", token: { plain: "p" } } } },
    localLlms: [{ id: "l", name: "l", baseUrl: "http://x", apiKey: { enc: "k" } }],
    radio: { station: "old" as never },
  });
  assert.deepEqual(found.sort(), ["j", "k", "old", "s"]);
  assert.deepEqual(sealedSecrets(undefined), []);
});
