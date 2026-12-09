import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Store } from "../src/main/core/store.ts";

test("a repo's recent reviewers are kept across a restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "superconductor-store-"));
  try {
    const file = join(dir, "state.json");
    new Store(file).update((s) => ({ ...s, recentReviewers: { "acme/web": [{ kind: "team", slug: "web" }, { kind: "user", login: "ann" }] } }));
    assert.deepEqual(new Store(file).get().recentReviewers, { "acme/web": [{ kind: "team", slug: "web" }, { kind: "user", login: "ann" }] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
