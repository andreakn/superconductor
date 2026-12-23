// The chip of a Jira issue whose status the user just picked (src/renderer/src/pickedStatus.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Picked, stillPicked } from "../src/renderer/src/pickedStatus.ts";
import type { JiraStatus } from "../src/shared/types.ts";

const pick = (status: string, until = 1000): Picked => ({ to: { id: "1", name: status, status, category: "indeterminate" }, until });
const at = (status: string) => ({ key: "SH-1", summary: "", status, category: "indeterminate", url: "" }) as JiraStatus;

test("a picked status shows until the overview has it, whatever older status the overview says meanwhile", () => {
  const picks = { "SH-1": pick("In Test") };
  // The chip said To Do, Superconductor moved the issue to In Review, then the user picked In Test.
  for (const old of ["To Do", "In Review"]) assert.equal(stillPicked(picks, [at(old)], 0), picks, `${old} is old, and nothing renders again for it`);
  assert.equal(stillPicked(picks, [undefined, { key: "SH-1" }], 0), picks, "Jira did not answer");
  assert.deepEqual(stillPicked(picks, [at("In Test")], 0), {});
});

test("after a while the overview is right, and each issue's pick stands by itself", () => {
  const picks = { "SH-1": pick("In Test", 1000), "SH-2": pick("Done", 2000) };
  assert.equal(stillPicked(picks, [at("In Review")], 999), picks);
  assert.deepEqual(stillPicked(picks, [at("In Review")], 1000), { "SH-2": picks["SH-2"] });
});
