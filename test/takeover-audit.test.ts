import assert from "node:assert/strict";
import { test } from "node:test";
import { prStateFor } from "../src/main/core/wishes.ts";
import { auditTakeover } from "../src/shared/takeover-audit.ts";

const base = { hasPlanComment: false, hasBranch: false, prState: "none" as const, localFeature: false };

test("implementing with nothing behind it rolls back to triaging, or planned with a plan", () => {
  const a = auditTakeover({ ...base, stage: "implementing" });
  assert.equal(a.resumeStage, "triaging");
  assert.equal(a.rolledBackFrom, "implementing");
  assert.match(a.summary, /Rolled back/);
  assert.equal(auditTakeover({ ...base, stage: "pr", hasPlanComment: true }).resumeStage, "planned");
});

test("verifying and pr roll back to implementing when only a branch exists", () => {
  assert.equal(auditTakeover({ ...base, stage: "verifying", hasPlanComment: true, hasBranch: true }).resumeStage, "implementing");
  assert.equal(auditTakeover({ ...base, stage: "pr", hasPlanComment: true, hasBranch: true }).rolledBackFrom, "pr");
});

test("evidence that matches changes nothing", () => {
  const a = auditTakeover({ ...base, stage: "pr", hasPlanComment: true, hasBranch: true, prState: "open" });
  assert.equal(a.resumeStage, "pr");
  assert.equal(a.rolledBackFrom, undefined);
  assert.equal(auditTakeover({ ...base, stage: "implementing", hasPlanComment: true, hasBranch: true }).rolledBackFrom, undefined);
});

test("needs-human and triaging start from what is backed; a plan is reused; a merged PR is merged", () => {
  assert.equal(auditTakeover({ ...base, stage: "needs-human", hasPlanComment: true }).resumeStage, "planned");
  assert.equal(auditTakeover({ ...base, stage: "triaging" }).resumeStage, "triaging");
  assert.equal(auditTakeover({ ...base, stage: "pr", prState: "merged" }).resumeStage, "merged");
});

test("a PR is the issue's only if it says it closes it", () => {
  assert.equal(prStateFor(5, [{ state: "OPEN", body: "Closes #5" }]), "open");
  assert.equal(prStateFor(5, [{ state: "OPEN", body: "mentions #5" }]), "none");
  assert.equal(prStateFor(5, [{ state: "OPEN", body: "fixes #50" }]), "none");
  assert.equal(prStateFor(5, [{ state: "CLOSED", body: "Closes #5" }, { state: "MERGED", body: "closes #5" }]), "merged");
});
