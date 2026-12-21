// External sites agents may open (#180): per feature in its folder, per repo in its hall's state folder.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Sites } from "../src/main/core/sites.ts";
import type { Feature } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-sites-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const feature = (id: string, repos: string[], hall = "home"): Feature => {
  const folder = join(tmp, "features", id);
  for (const r of repos) mkdirSync(join(folder, r), { recursive: true });
  return {
    id, name: id, folder, createdAt: "", archived: false, port: 41000, hall,
    repos: repos.map((name) => ({ name, source: `/src/${name}`, path: join(folder, name), branch: "b", baseRef: "origin/main", setup: "none" as const })),
  };
};
const features = [feature("a", ["web", "api"]), feature("b", ["web"]), feature("c", ["cms"]), feature("d", ["web"], "away")];
const stateDir = (hall: string) => join(tmp, "halls", hall);
const sites = new Sites({ features: () => features, hallOf: (id) => features.find((f) => f.id === id)?.hall ?? "home", halls: () => ["home", "away"], stateDir });

test("a site allowed for a feature is in its folder and that feature's list only", () => {
  const r = sites.allow("a", "https://example.com/some/page", "feature");
  assert.deepEqual(r, { ok: true, value: "https://example.com" }, "stored as the origin");
  assert.deepEqual(JSON.parse(readFileSync(join(features[0].folder, "sites.json"), "utf8")), { sites: ["https://example.com"] });
  assert.ok(!existsSync(join(features[0].folder, "web", "sites.json")), "never in a worktree");
  assert.deepEqual(sites.allowedFor("a"), ["https://example.com"]);
  assert.deepEqual(sites.allowedFor("b"), []);
  sites.allow("a", "https://example.com/again", "feature");
  assert.deepEqual(sites.list("a"), [{ site: "https://example.com", scope: "feature" }], "no duplicate");
  assert.equal(sites.allow("a", "file:///etc/passwd", "feature").ok, false);
  assert.equal(sites.allow("nope", "https://example.com", "feature").ok, false);
});

test("a site allowed for a repo counts in every feature of the hall with that repo, and not elsewhere", () => {
  assert.equal(sites.allow("a", "https://docs.web.dev", { repo: "cms" }).ok, false, "only one of the feature's repos");
  assert.ok(sites.allow("a", "https://docs.web.dev/x", { repo: "web" }).ok);
  assert.deepEqual(JSON.parse(readFileSync(join(stateDir("home"), "sites.json"), "utf8")), { repos: { web: ["https://docs.web.dev"] } });
  assert.deepEqual(sites.allowedFor("a").sort(), ["https://docs.web.dev", "https://example.com"]);
  assert.deepEqual(sites.list("b"), [{ site: "https://docs.web.dev", scope: { repo: "web" } }]);
  assert.deepEqual(sites.allowedFor("c"), [], "a feature without the repo");
  assert.deepEqual(sites.allowedFor("d"), [], "another hall keeps its own");
  assert.deepEqual(sites.allAllowed().sort(), ["https://docs.web.dev", "https://example.com"]);
});

test("revoking takes a site out of the feature's list and out of the union", () => {
  assert.equal(sites.revoke("b", "https://example.com", "feature").ok, false, "b never had it");
  assert.ok(sites.revoke("b", "https://docs.web.dev", { repo: "web" }).ok, "a repo's site is revoked from any feature with the repo");
  assert.deepEqual(sites.allowedFor("a"), ["https://example.com"]);
  assert.deepEqual(sites.allowedFor("b"), []);
  assert.ok(sites.revoke("a", "https://example.com", "feature").ok);
  assert.deepEqual(sites.allowedFor("a"), []);
  assert.deepEqual(sites.allAllowed(), []);
});
