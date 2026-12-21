// External sites for Screenshot and ReadPage (#180): a site is an origin; an external page is asked for until allowed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEvent, closeOpen, emptyView, type LastingEvent, noticeBody } from "../src/shared/chat.ts";
import { isAllowedPage, knownPageUrl, siteOf } from "../src/shared/pageurls.ts";
import type { RunOverview } from "../src/shared/types.ts";

const runs: RunOverview = {
  repos: [{ repo: "web", path: "/w", scripts: [{ id: "run.sh", label: "run.sh", command: "run.sh", urls: [{ url: "http://localhost:41010/" }], state: "running" }], strays: [] }],
};

test("a site is a page's origin, for http(s) only", () => {
  assert.equal(siteOf("https://example.com/a/b?c=1#d"), "https://example.com");
  assert.equal(siteOf("http://Example.com:8080/x"), "http://example.com:8080");
  assert.equal(siteOf("https://example.com:443/"), "https://example.com", "the default port is left out");
  for (const u of ["file:///etc/passwd", "data:text/html,hi", "javascript:alert(1)", "nonsense", ""]) assert.equal(siteOf(u), undefined, u);
});

test("isAllowedPage: this machine, or a page on an allowed site", () => {
  const allowed = ["https://example.com"];
  assert.ok(isAllowedPage("http://localhost:3000/", []));
  assert.ok(isAllowedPage("https://example.com/deep/path", allowed));
  assert.ok(!isAllowedPage("http://example.com/", allowed), "another scheme is another site");
  assert.ok(!isAllowedPage("https://sub.example.com/", allowed), "another host is another site");
  assert.ok(!isAllowedPage("https://example.com:8443/", allowed), "another port is another site");
  assert.ok(!isAllowedPage("file:///tmp/x.html", allowed));
});

test("knownPageUrl: an external page asks until its site is allowed; local rules and non-http(s) stay as they were", () => {
  assert.deepEqual(knownPageUrl(runs, "https://example.com/docs?q=1"), { ask: "https://example.com", url: "https://example.com/docs?q=1" });
  assert.deepEqual(knownPageUrl(runs, "https://example.com/docs?q=1", undefined, ["https://example.com"]), { url: "https://example.com/docs?q=1" });
  assert.deepEqual(knownPageUrl(runs, "https://other.org/", undefined, ["https://example.com"]), { ask: "https://other.org", url: "https://other.org/" });
  const error = (url: string, allowed: string[] = []) => (knownPageUrl(runs, url, undefined, allowed) as { error?: string }).error ?? "";
  assert.match(error("file:///etc/passwd", ["https://example.com"]), /not file: URLs/);
  assert.match(error("data:text/html,hi"), /not data: URLs/);
  assert.match(error("http://localhost:5173/", ["http://localhost:5173"]), /Port 5173 is not declared/, "localhost is never an allowed site: its ports are the Run tab's");
  assert.deepEqual(knownPageUrl(runs, "http://localhost:41010/x"), { url: "http://localhost:41010/x" });
});

test("a site ask is a card until answered; a finished conversation closes it", () => {
  const ask: LastingEvent = { t: "site_ask", id: "s1", site: "https://example.com", url: "https://example.com/a" };
  let v = applyEvent(emptyView(), ask);
  assert.deepEqual(v.items, [{ kind: "site_ask", id: "s1", site: "https://example.com", url: "https://example.com/a" }]);
  v = applyEvent(v, { t: "site_answer", id: "s1", scope: { repo: "web" } });
  assert.deepEqual(v.items[0], { kind: "site_ask", id: "s1", site: "https://example.com", url: "https://example.com/a", answered: true, answer: { repo: "web" } });
  assert.deepEqual(closeOpen([ask]).at(-1), { t: "site_answer", id: "s1", scope: null });
  assert.equal(closeOpen([ask, { t: "site_answer", id: "s1", scope: "feature" }]).length, 2, "an answered ask is left alone");
  assert.equal(noticeBody(ask), "Asks to open https://example.com");
});
