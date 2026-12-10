// The user's blessings of comments by others: per comment and the hash of what it said; edits need a new one.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Blessings } from "../src/main/core/blessings.ts";
import { TrustedLogin, isMine, sameLogin } from "../src/main/core/trust.ts";

const dir = () => mkdtempSync(join(tmpdir(), "sc-bless-"));

test("a decision holds for the comment as it was seen: its URL and the hash of its text", () => {
  const file = join(dir(), "blessings.json");
  const b = new Blessings(file, () => new Date("2026-12-01T10:00:00Z"));
  assert.equal(b.stateOf("u1", "h1"), undefined);
  b.set("u1", "h1", "blessed");
  b.set("u2", "h2", "dismissed");
  assert.equal(b.stateOf("u1", "h1"), "blessed");
  assert.equal(b.stateOf("u2", "h2"), "dismissed");
  assert.equal(b.stateOf("u1", "h-edited"), undefined, "an edited comment is someone else's again");
  assert.equal(new Blessings(file).stateOf("u1", "h1"), "blessed", "kept across restarts");
  b.set("u1", "h3", "blessed");
  assert.equal(b.stateOf("u1", "h1"), undefined, "the newest decision for a comment is the one that counts");
  assert.throws(() => b.set("", "h", "blessed"));
  assert.throws(() => b.set("u", "", "blessed"));
});

test("a damaged or foreign file blesses nothing", () => {
  const file = join(dir(), "blessings.json");
  writeFileSync(file, "{not json");
  assert.equal(new Blessings(file).stateOf("u1", "h1"), undefined);
  writeFileSync(file, JSON.stringify({ u1: { hash: "h1", state: "yes please" }, u2: "blessed", u3: { hash: 7, state: "blessed" } }));
  const b = new Blessings(file);
  assert.deepEqual(["u1", "u2", "u3"].map((u) => b.stateOf(u, "h1")), [undefined, undefined, undefined]);
  b.set("u4", "h4", "blessed");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).u4.state, "blessed");
});

test("the trusted login is gh's own, asked once; a failure is not kept for long and trusts nobody", async () => {
  let calls = 0;
  let now = 0;
  let fail = true;
  const t = new TrustedLogin(async (file, args) => {
    calls++;
    assert.deepEqual([file, ...args], ["gh", "api", "user", "--jq", ".login"]);
    if (fail) throw new Error("not logged in");
    return "andreakn\n";
  }, () => now);
  assert.equal(await t.login(), undefined, "gh cannot say: nobody is trusted");
  assert.equal(await t.login(), undefined);
  assert.equal(calls, 1, "not asked again at once");
  now = 31_000;
  fail = false;
  assert.equal(await t.login(), "andreakn");
  assert.equal(await t.login(), "andreakn");
  assert.equal(calls, 2, "kept once found");
  t.forget();
  assert.equal(await t.login(), "andreakn");
  assert.equal(calls, 3);
  const odd = new TrustedLogin(async () => "Error: something\n");
  assert.equal(await odd.login(), undefined, "anything that is not a login is not one");
});

test("isMine: the author is the trusted login (any case) and nobody else edited it", () => {
  assert.equal(isMine("andreakn", "AndreaKN"), true);
  assert.equal(isMine("andreakn", "andreakn", "andreakn"), true);
  assert.equal(isMine("andreakn", "andreakn", "mallory"), false);
  assert.equal(isMine("andreakn", "mallory"), false);
  assert.equal(isMine(undefined, "andreakn"), false, "unknown: nobody");
  assert.equal(sameLogin(undefined, undefined), false);
});
