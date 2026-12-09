// The sidebar's short Jira summary: no key or [tags] in front.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shortSummary } from "../src/shared/jirakey.ts";

test("a summary loses its own key and tags in front, nothing else", () => {
  assert.equal(shortSummary("SHOP-8261: Cart lock transient retry", "SHOP-8261"), "Cart lock transient retry");
  assert.equal(shortSummary("[FE] [Checkout] SHOP-8261 – Cart lock", "SHOP-8261"), "Cart lock");
  assert.equal(shortSummary("Automate D1 migrations (BFF)", "SHOP-8345"), "Automate D1 migrations (BFF)");
  assert.equal(shortSummary("[FE]", "SHOP-1"), "[FE]", "never nothing");
});
