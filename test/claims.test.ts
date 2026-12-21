// Claims on a wish's issue, shared by the instances working one wishlist: who holds it, and what an instance can do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { avoids, type Claim, claimBody, cleanName, commentIdOf, holderOf, identity, isStale, missingTags, needsOf, notByLabel, notByOf, parseClaim, DEFAULT_MAX_TAKEOVERS, canTakeOver, takeoversOf } from "../src/shared/claims.ts";
import { claimsIn } from "../src/main/core/wishes.ts";

const c = (id: number, by: string, over?: string): Claim => ({ id, by, at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:00:00Z", ...(over ? { over } : {}) });

test("the first claim holds; a later one only if it takes it over from the holder then", () => {
  assert.equal(holderOf([]), undefined);
  assert.equal(holderOf([c(2, "mac"), c(1, "pc")])?.by, "pc", "by comment order, not list order");
  assert.equal(holderOf([c(1, "pc"), c(2, "mac", "pc")])?.by, "mac");
  assert.equal(holderOf([c(1, "pc"), c(2, "mac", "pc"), c(3, "linux", "pc")])?.by, "mac", "two racing to take over: the earlier wins");
  assert.equal(holderOf([c(1, "pc"), c(2, "mac", "pc"), c(3, "pc", "mac")])?.by, "pc", "taken back");
  assert.equal(holderOf([c(1, "pc", "gone")])?.by, "pc", "the first claim holds whatever it says it takes over");
});

test("a claim comment reads back as the claim it makes, and carries a line for people", () => {
  const body = claimBody({ by: "mac", at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:05:00Z", over: "pc" });
  assert.match(body, /\*\*mac\*\* has taken this wish over from \*\*pc\*\*/);
  assert.deepEqual(parseClaim(7, body), { id: 7, by: "mac", at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:05:00Z", over: "pc", n: 0 });
  assert.equal(parseClaim(7, "just a comment"), undefined);
  assert.equal(parseClaim(7, "<!-- superconductor:claim {nope} -->"), undefined);
  assert.equal(commentIdOf("https://github.com/me/web/issues/3#issuecomment-123456"), 123456);
  assert.deepEqual(
    claimsIn([
      { url: "https://github.com/me/web/issues/3#issuecomment-5", body, author: { login: "me" } },
      { url: "https://github.com/me/web/issues/3#issuecomment-6", body: "thanks", author: { login: "me" } },
      { url: "https://github.com/me/web/issues/3#issuecomment-7", body, author: { login: "mallory" } },
      { url: "https://github.com/me/web/issues/3#issuecomment-8", body, author: { login: "me" }, editor: { login: "mallory" } },
    ], "Me").map((x) => x.id),
    [5],
  );
});

test("quiet: the last heartbeat older than staleAfter", () => {
  const now = Date.parse("2026-11-14T12:00:00Z");
  assert.equal(isStale({ ...c(1, "pc"), beat: "2026-11-14T11:00:00Z" }, now, 2 * 3_600_000), false);
  assert.equal(isStale({ ...c(1, "pc"), beat: "2026-11-14T09:59:00Z" }, now, 2 * 3_600_000), true);
});

test("an instance: its name (the host's by default) and tags (its OS always), as labels can carry them", () => {
  assert.deepEqual(identity(undefined, "Andreas-MacBook.local", "darwin"), { name: "andreas-macbook", tags: ["mac"], staleAfterMs: 120 * 60_000 });
  assert.deepEqual(identity({ name: "Kontor PC", tags: ["GPU", "mac", ""], staleAfterMinutes: 30 }, "x", "win32"), { name: "kontor-pc", tags: ["windows", "gpu", "mac"], staleAfterMs: 30 * 60_000 });
  assert.equal(cleanName("Blåbær Ål!"), "blabaer-al");
  assert.deepEqual(needsOf(["wish", "sc:on:mac", "sc:by:pc"], ["Xcode"]), ["mac", "xcode"]);
  assert.deepEqual(missingTags(["mac", "xcode"], ["mac"]), ["xcode"]);
});

test("not by: a label naming an instance (cleaned); only that instance avoids the wish", () => {
  assert.equal(notByLabel("Kontor PC"), "sc:not-by:kontor-pc");
  assert.equal(avoids(["wish", "sc:not-by:kontor-pc"], "Kontor PC"), true);
  assert.equal(avoids(["wish", "sc:not-by:kontor-pc"], "mac"), false, "another instance's label");
  assert.equal(avoids(["wish", "sc:by:mac"], "mac"), false);
  assert.equal(avoids(["sc:not-by:"], ""), false, "no name, nothing avoided");
  assert.deepEqual(notByOf(["wish", "sc:not-by:pc", "sc:on:mac", "sc:not-by:"]), ["pc"]);
});

test("a claim's takeover count n round-trips; old claims without it read as 0", () => {
  const body = claimBody({ by: "mac", at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:00:00Z", over: "pc", n: 2 });
  assert.equal(parseClaim(1, body)?.n, 2);
  assert.equal(parseClaim(1, claimBody({ by: "pc", at: "a", beat: "a" }))?.n, 0);
  assert.equal(parseClaim(1, '<!-- superconductor:claim {"by":"pc","at":"x"} -->')?.n, 0);
});

test("takeovers are capped at DEFAULT_MAX_TAKEOVERS (3) unless a cap is passed", () => {
  const c = (id: number, by: string, n: number, over?: string): Claim => ({ id, by, at: "a", beat: "a", n, ...(over ? { over } : {}) });
  const claims = [c(1, "pc", 0), c(2, "mac", 1, "pc"), c(3, "pc", 2, "mac")];
  assert.equal(takeoversOf(claims), 2);
  assert.equal(canTakeOver(holderOf(claims)), true);
  assert.equal(DEFAULT_MAX_TAKEOVERS, 3);
  assert.equal(canTakeOver(c(4, "mac", DEFAULT_MAX_TAKEOVERS)), false);
  assert.equal(canTakeOver(undefined), true);
  // The orchestra's maxTakeovers, passed in.
  assert.equal(canTakeOver(c(4, "mac", 1), 1), false);
  assert.equal(canTakeOver(c(4, "mac", 0), 1), true);
  assert.equal(canTakeOver(c(4, "mac", 4), 5), true);
  assert.equal(canTakeOver(c(4, "mac", 5), 5), false);
  assert.equal(canTakeOver(undefined, 1), true);
});
