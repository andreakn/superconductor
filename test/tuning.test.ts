// Tuning: repos' open Dependabot alerts, grouped per package, and the prompt that tunes a repo up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Tuning, TUNING_FRESH_MS } from "../src/main/core/tuning.ts";
import { alertsError, compareVersions, muteFor, muteInForce, packagesOf, parseAlert, severityCounts, tuneUpPrompt, tuneUpTitle, type TuningAlert, urgentCount } from "../src/shared/tuning.ts";

const raw = (n: number, name: string, severity: string, patched: string | null, scope = "runtime", manifest = "app/yarn.lock") => ({
  number: n,
  html_url: `https://github.com/acme/idp/security/dependabot/${n}`,
  created_at: "2026-12-01T08:00:00Z",
  dependency: { package: { ecosystem: "npm", name }, manifest_path: manifest, scope, relationship: "transitive" },
  advisory: { ghsa_id: `GHSA-${n}`, cve_id: null, summary: `${name} flaw ${n}`, severity },
  vulnerable: "< 9.9.9",
  patched,
});

test("an alert from gh's jq line, with GitHub's 'moderate' as medium", () => {
  const a = parseAlert(raw(7, "undici", "moderate", "6.29.1"))!;
  assert.equal(a.severity, "medium");
  assert.equal(a.package, "undici");
  assert.equal(a.patched, "6.29.1");
  assert.equal(a.scope, "runtime");
  assert.equal(a.relationship, "transitive");
  assert.equal(a.cve, undefined);
  assert.equal(parseAlert({ number: 1 }), null);
  assert.equal(parseAlert(null), null);
});

test("versions compare part by part, numerically", () => {
  assert.ok(compareVersions("7.30.1", "7.4.0") > 0);
  assert.ok(compareVersions("6.29.1", "7.0.0") < 0);
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
});

test("alerts group per package and manifest, the worst first, with the patched versions sorted", () => {
  const alerts = [
    raw(1, "vite", "medium", "8.1.6", "development"),
    raw(2, "undici", "high", "7.30.1"),
    raw(3, "undici", "medium", "6.29.1"),
    raw(4, "undici", "low", "7.30.1"),
    raw(5, "zod", "critical", null),
    raw(6, "undici", "high", "7.30.1", "runtime", "other/package-lock.json"),
  ].map((r) => parseAlert(r)!);
  const p = packagesOf(alerts);
  assert.deepEqual(
    p.map((x) => [x.package, x.manifest, x.severity, x.alerts.length]),
    [
      ["zod", "app/yarn.lock", "critical", 1],
      ["undici", "app/yarn.lock", "high", 3],
      ["undici", "other/package-lock.json", "high", 1],
      ["vite", "app/yarn.lock", "medium", 1],
    ],
  );
  assert.deepEqual(p[1].patched, ["6.29.1", "7.30.1"]);
  assert.deepEqual(p[1].alerts.map((a) => a.number), [2, 3, 4]);
  assert.equal(p[0].unpatched, true);
  assert.equal(p[3].runtime, false);
  assert.deepEqual(severityCounts(alerts), { critical: 1, high: 2, medium: 2, low: 1 });
});

test("the tune-up prompt lists every alert per package and says whether autopilot merges", () => {
  const alerts = [raw(2, "undici", "high", "7.30.1"), raw(5, "zod", "critical", null)].map((r) => parseAlert(r)!) as TuningAlert[];
  const merge = tuneUpPrompt("idp", alerts, "merge");
  assert.match(merge, /^Tune up idp: fix these 2 open Dependabot security alerts \(1 critical, 1 high\), in 2 packages\./);
  assert.match(merge, /### zod \(npm, app\/yarn\.lock\)\n- #5 critical, transitive: zod flaw 5 \(GHSA-5\)\. Vulnerable < 9\.9\.9; no patched version yet\./);
  assert.match(merge, /#2 high.*patched in 7\.30\.1\. https:\/\/github\.com\/acme\/idp\/security\/dependabot\/2/);
  assert.match(merge, /Autopilot merges it/);
  assert.match(tuneUpPrompt("idp", alerts, "review"), /never merged by itself/);
});

test("a tune-up's title names the packages only when some are picked, within 48 characters", () => {
  assert.equal(tuneUpTitle("cust-customer-idp", ["undici", "vite"], true), "Tune up cust-customer-idp");
  assert.equal(tuneUpTitle("idp", ["undici", "vite"], false), "Tune up idp: undici, vite");
  assert.equal(tuneUpTitle("cust-customer-idp", ["undici", "vite", "brace-expansion", "zod"], false).length, 48);
});

test("GitHub's refusals read as plain reasons", () => {
  assert.match(alertsError("gh: Dependabot alerts are disabled for this repository. (HTTP 403)"), /off for this repo/);
  assert.match(alertsError("gh: Resource not accessible by integration (HTTP 403)"), /No access/);
  assert.equal(alertsError("boom\nmore"), "boom");
});

test("a repo's alerts are read once while fresh, together while being read, and again when forced or stale", async () => {
  let now = Date.parse("2026-12-04T10:00:00Z");
  const calls: string[][] = [];
  const t = new Tuning(async (_f, args) => {
    calls.push(args);
    if (args[0] === "pr") return JSON.stringify([{ number: 1 }, { number: 2 }]);
    return [raw(1, "vite", "high", "8.1.6"), raw(2, "zod", "low", "4.6.6")].map((r) => JSON.stringify(r)).join("\n") + "\n";
  }, () => now);
  const repo = { name: "idp", path: "/x", line: "northwind" };
  const [a, b] = await Promise.all([t.repo(repo), t.repo(repo)]);
  assert.equal(a, b);
  assert.equal(calls.length, 2); // alerts + Dependabot PRs, once
  assert.equal(a.alerts.length, 2);
  assert.equal(a.dependabotPrs, 2);
  assert.equal(a.line, "northwind");
  assert.ok(calls[0].includes("repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100"));
  await t.repo(repo);
  assert.equal(calls.length, 2);
  await t.repo(repo, true);
  assert.equal(calls.length, 4);
  now += TUNING_FRESH_MS + 1;
  await t.repo(repo);
  assert.equal(calls.length, 6);
});

test("a repo whose alerts cannot be read is kept with the reason, not thrown", async () => {
  const t = new Tuning(async (_f, args) => {
    if (args[0] === "pr") return "[]";
    throw Object.assign(new Error("gh api …: long command"), { stderr: "gh: Dependabot alerts are disabled for this repository. (HTTP 403)\n" });
  });
  const r = await t.repo({ name: "idp", path: "/x" });
  assert.deepEqual(r.alerts, []);
  assert.match(r.error!, /off for this repo/);
  assert.equal(t.kept("idp"), r);
});

test("a mute holds for good, or until its moment", () => {
  const now = Date.parse("2026-12-04T10:00:00Z");
  assert.deepEqual(muteFor(null, now), {});
  assert.deepEqual(muteFor(3, now), { until: "2026-12-07T10:00:00.000Z" });
  assert.deepEqual(muteInForce({}, now), {});
  assert.deepEqual(muteInForce(muteFor(1, now), now + 60_000), { until: "2026-12-05T10:00:00.000Z" });
  assert.equal(muteInForce(muteFor(1, now), now + 86_400_000), undefined);
  assert.equal(muteInForce({ until: "nonsense" }, now), undefined);
  assert.equal(muteInForce(undefined, now), undefined);
});

test("the sidebar's count leaves muted repos out", () => {
  const alerts = [parseAlert(raw(1, "a", "critical", "1.0.1"))!, parseAlert(raw(2, "b", "high", "1.0.1"))!, parseAlert(raw(3, "c", "low", null))!];
  const repo = (name: string, muted?: { until?: string }) => ({ repo: name, alerts, dependabotPrs: 0, checkedAt: "", ...(muted ? { muted } : {}) });
  assert.equal(urgentCount({ repos: [repo("ours"), repo("theirs", {})], notOnGitHub: [] }), 2);
  assert.equal(urgentCount({ repos: [repo("theirs", {})], notOnGitHub: [] }), 0);
  assert.equal(urgentCount(null), 0);
});
