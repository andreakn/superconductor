// To-do details name changed files; the To do tab links them to Changes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findChangedFile } from "../src/renderer/src/todoLinks.ts";
import { historyKey, pushView, stepView, type ViewHistory } from "../src/renderer/src/viewHistory.ts";

const files = (...paths: string[]) => ({ files: paths.map((path) => ({ path })) });
const byRepo = {
  api: files("db/migrations/V42__add_orders.sql", "src/orders.ts", "README.md"),
  web: files("src/orders.ts", "web/README.md"),
};

test("findChangedFile: an exact repo-relative path", () => {
  assert.deepEqual(findChangedFile("db/migrations/V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
  assert.deepEqual(findChangedFile("  web/README.md ", byRepo), { repo: "web", path: "web/README.md" });
});

test("findChangedFile: a ./ prefix and Windows backslashes", () => {
  assert.deepEqual(findChangedFile("./db/migrations/V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
  assert.deepEqual(findChangedFile("db\\migrations\\V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
  assert.deepEqual(findChangedFile(".\\db\\migrations\\V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
});

test("findChangedFile: a path prefixed with its repo's name", () => {
  assert.deepEqual(findChangedFile("web/src/orders.ts", byRepo), { repo: "web", path: "src/orders.ts" });
  assert.deepEqual(findChangedFile("api/src/orders.ts", byRepo, "web"), { repo: "api", path: "src/orders.ts" });
});

test("findChangedFile: a bare file name or path suffix", () => {
  assert.deepEqual(findChangedFile("V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
  assert.deepEqual(findChangedFile("migrations/V42__add_orders.sql", byRepo), { repo: "api", path: "db/migrations/V42__add_orders.sql" });
});

test("findChangedFile: ambiguous names go to the preferred repo, else nowhere", () => {
  assert.deepEqual(findChangedFile("src/orders.ts", byRepo, "web"), { repo: "web", path: "src/orders.ts" });
  assert.deepEqual(findChangedFile("orders.ts", byRepo, "api"), { repo: "api", path: "src/orders.ts" });
  assert.equal(findChangedFile("src/orders.ts", byRepo), null);
  assert.equal(findChangedFile("orders.ts", byRepo), null);
  // README.md: exact in api, a suffix in web; the exact path wins.
  assert.deepEqual(findChangedFile("README.md", byRepo), { repo: "api", path: "README.md" });
});

test("findChangedFile: unknown paths and other code are not files", () => {
  assert.equal(findChangedFile("db/migrations/V43__other.sql", byRepo), null);
  assert.equal(findChangedFile("npm run migrate", byRepo), null);
  assert.equal(findChangedFile("", byRepo), null);
  assert.equal(findChangedFile("orders", byRepo), null);
  assert.equal(findChangedFile("src/orders.ts", {}), null);
});

test("view history: back, forward, no repeats, forward dropped by a new view, capped", () => {
  const same = (a: string, b: string) => a === b;
  let h: ViewHistory<string> = { entries: [], index: -1 };
  assert.equal(stepView(h, -1), null);
  for (const v of ["todo", "todo", "changes"]) h = pushView(h, v, same);
  assert.deepEqual(h.entries, ["todo", "changes"]);
  const back = stepView(h, -1)!;
  assert.equal(back.view, "todo");
  assert.equal(stepView(back.history, -1), null);
  assert.equal(stepView(back.history, 1)!.view, "changes");
  const branched = pushView(back.history, "plan", same);
  assert.deepEqual(branched.entries, ["todo", "plan"]);
  let big: ViewHistory<string> = { entries: [], index: -1 };
  for (let i = 0; i < 60; i++) big = pushView(big, `v${i}`, same, 50);
  assert.equal(big.entries.length, 50);
  assert.equal(big.entries[0], "v10");
  assert.equal(big.index, 49);
});

test("view history keys: Cmd+[ / ] on macOS, Alt+←/→ elsewhere; not Cmd+Shift+[ (chat tabs)", () => {
  const k = (o: Partial<Parameters<typeof historyKey>[0]>) => ({ key: "", altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
  assert.equal(historyKey(k({ key: "[", code: "BracketLeft", metaKey: true }), true), -1);
  assert.equal(historyKey(k({ key: "]", code: "BracketRight", metaKey: true }), true), 1);
  assert.equal(historyKey(k({ key: "{", code: "BracketLeft", metaKey: true, shiftKey: true }), true), 0);
  assert.equal(historyKey(k({ key: "ArrowLeft", altKey: true }), false), -1);
  assert.equal(historyKey(k({ key: "ArrowRight", altKey: true }), false), 1);
  assert.equal(historyKey(k({ key: "ArrowLeft" }), false), 0);
  assert.equal(historyKey(k({ key: "[", metaKey: true }), false), 0);
});
