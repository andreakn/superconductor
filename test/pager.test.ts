// The pager: the token is the contract's (a fixed vector the receiver checks too), addresses are https, reports
// are capped, and an unchanged list is not sent again until the heartbeat.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Pager, PAGER_MAX_ITEMS, PAGER_MAX_TEXT, pagerInstanceId, pagerReport, pagerToken, parsePagerUrl, type PagerReport, type PagerWaiting } from "../src/main/core/pager.ts";

const dir = mkdtempSync(join(tmpdir(), "superconductor-pager-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("the token is scrypt of the normalized name (the receiver's test vector)", () => {
  const token = pagerToken("  Bring Your  DAUGHTER to the slaughter ");
  assert.equal(token, "y_od-IPFzh3WhE4_81jgCDacnSTLLcCR3fR3HrWNPps");
  assert.equal(createHash("sha256").update(token).digest("hex"), "57d069cf983e08c48421b166ded358c200666f2c7b4d4bdb8aaeb27693ff2c17");
  assert.equal(pagerToken("bring your daughter to the slaughter"), token);
  assert.notEqual(pagerToken("bring your son to the slaughter"), token);
});

test("pager addresses are https, or http to this machine only", () => {
  assert.equal(parsePagerUrl(" https://x.supabase.co/functions/v1/sc-pager "), "https://x.supabase.co/functions/v1/sc-pager");
  assert.equal(parsePagerUrl("http://localhost:54321/functions/v1/sc-pager"), "http://localhost:54321/functions/v1/sc-pager");
  assert.equal(parsePagerUrl("http://example.com/p"), null);
  assert.equal(parsePagerUrl("https://user:pw@example.com/p"), null);
  assert.equal(parsePagerUrl("ftp://example.com"), null);
  assert.equal(parsePagerUrl("not a url"), null);
  assert.equal(parsePagerUrl(""), null);
});

test("a report caps its items and strings", () => {
  const long = "x".repeat(PAGER_MAX_TEXT + 50);
  const many: PagerWaiting[] = Array.from({ length: PAGER_MAX_ITEMS + 5 }, (_, i) => ({ chat: `c${i}`, feature: long, title: "t", ask: "a" }));
  const r = pagerReport("tok", { id: "i", label: "l", url: null }, many);
  assert.equal(r.v, 1);
  assert.equal(r.waiting.length, PAGER_MAX_ITEMS);
  assert.equal(r.waiting[0].feature.length, PAGER_MAX_TEXT);
});

test("the instance id is kept", () => {
  const a = pagerInstanceId(dir);
  assert.equal(pagerInstanceId(dir), a);
});

test("sends when the list changes, not when it is the same; off without an address or station; failures are kept", async () => {
  const posts: PagerReport[] = [];
  let status = 200;
  let url: string | undefined = "https://p.example/sc-pager";
  let station: string | undefined = "bring your daughter to the slaughter";
  let waiting: PagerWaiting[] = [];
  const pager = new Pager({
    url: () => url,
    station: () => station,
    instance: () => ({ id: "inst", label: "Superconductor on test", url: "http://100.64.0.1:7744/" }),
    waiting: () => waiting,
    post: async (_u, body) => (posts.push(body), { status, text: status === 200 ? '{"ok":true}' : "nope" }),
  });
  await pager.send(false);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].token, "y_od-IPFzh3WhE4_81jgCDacnSTLLcCR3fR3HrWNPps");
  assert.deepEqual(posts[0].waiting, []);
  assert.ok(pager.status.lastAt);

  await pager.send(false);
  assert.equal(posts.length, 1, "unchanged: not sent again");
  await pager.send(true);
  assert.equal(posts.length, 2, "heartbeat: sent anyway");

  waiting = [{ chat: "c1", feature: "Autumn Leaves", title: "Fix it", ask: "Which one?" }];
  await pager.send(false);
  assert.equal(posts.length, 3);
  assert.deepEqual(posts[2].waiting, waiting);

  status = 401;
  waiting = [];
  await pager.send(false);
  assert.match(pager.status.error ?? "", /does not know this station/);
  status = 200;
  await pager.send(false);
  assert.equal(posts.length, 5, "a failed report is not counted as sent");
  assert.equal(pager.status.error, undefined);

  url = undefined;
  await pager.send(true);
  station = undefined;
  url = "https://p.example/sc-pager";
  await pager.send(true);
  assert.equal(posts.length, 5, "nothing without an address or a station");
  pager.stop();
});
