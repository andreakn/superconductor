// Make music from a Planning issue: the dialog's prefill.
import assert from "node:assert/strict";
import { test } from "node:test";
import { prefillDraft } from "../src/shared/prefill.ts";
import { leadingKey } from "../src/shared/jirakey.ts";

const base = { text: "", key: "", line: "Acme", size: "piece", picked: [] as string[] };
const concerts = (line: string) => (line === "Personal" ? ["Home"] : ["Checkout", "Search"]);

test("key and summary become the description and the task", () => {
  const { draft } = prefillDraft(base, { key: "SHOP-1", summary: "Cart lock retry" }, ["Acme", "Personal"], concerts);
  assert.equal(draft.text, "SHOP-1 Cart lock retry");
  assert.equal(draft.key, "SHOP-1");
  assert.equal(leadingKey(draft.text), "SHOP-1");
  assert.deepEqual({ ...draft, text: "", key: "" }, { ...base }, "size, picked and the rest stay as they were");
});

test("an unknown orchestra falls back to the base one", () => {
  const { draft } = prefillDraft(base, { key: "SHOP-1", summary: "x", line: "Gone" }, ["Acme"], concerts);
  assert.equal(draft.line, "Acme");
});

test("a known orchestra and concert are taken", () => {
  const r = prefillDraft(base, { key: "SHOP-1", summary: "x", line: "Personal", concert: "Home" }, ["Acme", "Personal"], concerts);
  assert.equal(r.draft.line, "Personal");
  assert.equal(r.concert, "Home");
});

test("a concert that is not one of the orchestra's is ignored", () => {
  assert.equal(prefillDraft(base, { key: "SHOP-1", summary: "x", concert: "Home" }, ["Acme", "Personal"], concerts).concert, "");
  assert.equal(prefillDraft(base, { key: "SHOP-1", summary: "x", line: "Acme" }, ["Acme"], concerts).concert, "");
});

test("an empty summary leaves just the key", () => {
  assert.equal(prefillDraft(base, { key: "SHOP-1", summary: " " }, [], concerts).draft.text, "SHOP-1");
});

test("no prefill: the base unchanged", () => {
  assert.deepEqual(prefillDraft(base, null, ["Acme"], concerts), { draft: base, concert: "" });
  assert.equal(prefillDraft(base, undefined, ["Acme"], concerts).draft, base);
});

test("a text-only prefill (a Todo item) is the description, with no task", () => {
  const { draft, concert } = prefillDraft({ ...base, key: "OLD" }, { summary: "  Fix the gutters " }, ["Acme"], concerts);
  assert.equal(draft.text, "Fix the gutters");
  assert.equal(draft.key, "OLD", "the base's task is left alone");
  assert.equal(draft.line, "Acme");
  assert.equal(concert, "");
  assert.equal(prefillDraft(base, { summary: "x", line: "Personal", concert: "Home" }, ["Acme", "Personal"], concerts).draft.line, "Personal");
});
