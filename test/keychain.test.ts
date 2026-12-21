// Secrets sealed through the keychain's async API (core/keychain.ts), read and sealed synchronously by the rest of the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConfigInput, configView, jiraToken, resealIn, sealedSecrets, SecretPending } from "../src/main/core/config.ts";
import { type AsyncKeychain, KeychainCodec } from "../src/main/core/keychain.ts";

/**
 * A keychain that seals as "ours:<text>", reads "old:<text>" (sealed with its previous key: shouldReEncrypt) and
 * cannot read anything else; counts its calls.
 */
function fakeKeychain(available = true) {
  const calls = { encrypt: 0, decrypt: 0 };
  const k: AsyncKeychain = {
    available: async () => available,
    encrypt: async (t) => (calls.encrypt++, `ours:${t}`),
    decrypt: async (s) => {
      calls.decrypt++;
      if (s.startsWith("ours:")) return { text: s.slice(5), shouldReEncrypt: false };
      if (s.startsWith("old:")) return { text: s.slice(4), shouldReEncrypt: true };
      throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.");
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

test("secrets the keychain flags are sealed again, once; the new ciphertext reads without the keychain", async () => {
  const { k, calls } = fakeKeychain();
  const codec = new KeychainCodec(k);
  await codec.start(["old:a", "ours:b"]);
  assert.equal(codec.decrypt("old:a"), "a", "the old one still reads");
  const map = await codec.reseal();
  assert.deepEqual([...map], [["old:a", "ours:a"]]);
  assert.equal(calls.encrypt, 1);
  const decrypts = calls.decrypt;
  assert.equal(codec.decrypt("ours:a"), "a");
  assert.equal(calls.decrypt, decrypts, "no keychain call for the new ciphertext");
  assert.equal((await codec.reseal()).size, 0, "nothing the second time");
  assert.equal(calls.encrypt, 1);
});

test("without a keychain to encrypt with, nothing is sealed again", async () => {
  const { k, calls } = fakeKeychain(false);
  const codec = new KeychainCodec(k);
  await codec.start(["old:a"]);
  assert.equal((await codec.reseal()).size, 0);
  assert.equal(calls.encrypt, 0);
});

test("a secret whose new sealing fails is left as it is, and reseal() does not throw", async () => {
  const { k } = fakeKeychain();
  const codec = new KeychainCodec({ ...k, encrypt: async () => Promise.reject(new Error("keychain locked")) });
  await codec.start(["old:a"]);
  assert.equal((await codec.reseal()).size, 0);
  assert.equal(codec.decrypt("old:a"), "a");
});

test("another app's secret (unreadable) is never sealed again", async () => {
  const { k, calls } = fakeKeychain();
  const codec = new KeychainCodec(k);
  await codec.start(["caboose:x", "old:a"]);
  const map = await codec.reseal();
  assert.deepEqual([...map.keys()], ["old:a"]);
  assert.equal(calls.encrypt, 1);
});

test("resealIn replaces each old ciphertext in the config and the ether key, and changes nothing else", () => {
  const map = new Map([
    ["old:a", "ours:a"],
    ["old:sl", "ours:sl"],
    ["old:k", "ours:k"],
    ["old:s", "ours:s"],
    ["old:e", "ours:e"],
  ]);
  const config = {
    featuresRoot: "/f",
    jira: { level: "optional" as const, token: { enc: "old:a" } },
    lines: { Work: { slack: { token: { enc: "old:sl" } }, jira: { level: "off" as const, token: { plain: "p" } } } },
    localLlms: [
      { id: "l", name: "l", baseUrl: "http://x", apiKey: { enc: "old:k" } },
      { id: "m", name: "m", baseUrl: "http://y", apiKey: { enc: "other" } },
    ],
    radio: { enabled: true, station: "old:s" as never },
  };
  const before = structuredClone(config);
  const out = resealIn(config, map);
  assert.deepEqual(config, before, "the input is not changed");
  assert.deepEqual(out, {
    featuresRoot: "/f",
    jira: { level: "optional", token: { enc: "ours:a" } },
    lines: { Work: { slack: { token: { enc: "ours:sl" } }, jira: { level: "off", token: { plain: "p" } } } },
    localLlms: [
      { id: "l", name: "l", baseUrl: "http://x", apiKey: { enc: "ours:k" } },
      { id: "m", name: "m", baseUrl: "http://y", apiKey: { enc: "other" } },
    ],
    radio: { enabled: true, station: "ours:s" },
  });
  const ether = { v: 1, key: { enc: "old:e" } };
  assert.deepEqual(resealIn(ether, map), { v: 1, key: { enc: "ours:e" } });
  assert.deepEqual(ether, { v: 1, key: { enc: "old:e" } });
  const untouched = { v: 1, key: { enc: "ours:z" } };
  assert.equal(resealIn(untouched, map), untouched, "nothing matched: the same object");
  assert.equal(resealIn(config, new Map()), config);
});
