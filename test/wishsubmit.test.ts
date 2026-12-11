// Adding a wish in the background: a notice on success, the dialog again on failure (src/shared/wishsubmit.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterWish, type FailedWish, wishClosed, wishFailed, type WishForm } from "../src/shared/wishsubmit.ts";

const form: WishForm = { repo: "acme/web", line: "Acme", title: "Dark mode", body: "All screens", agents: { triage: { agent: "claude", model: "sonnet" } }, needs: ["mac", "gpu"] };

test("a wish added gives a notice naming it, reloads the Wishlist and passes on the issue URL and the Todo item", () => {
  const r = afterWish(form, "todo-1", { ok: true, value: { number: 42, url: "https://github.com/acme/web/issues/42" } });
  assert.deepEqual(r, { kind: "added", notice: "Added wish #42 to acme/web", reload: true, url: "https://github.com/acme/web/issues/42", number: 42, from: "todo-1" });
  const l = afterWish(form, null, { ok: true, value: { number: 7, url: "u" } }, "Web");
  assert.equal(l.kind === "added" && l.notice, "Added wish #7 to Web");
});

test("a wish gh refused reopens with the whole form, the error and the Todo item", () => {
  const r = afterWish(form, "todo-1", { ok: false, error: "gh: repository not found" });
  assert.deepEqual(r, { kind: "failed", failed: { form, error: "gh: repository not found", from: "todo-1" } });
});

test("a failed wish keeps who handles it", () => {
  const mine = { ...form, by: "me" as const };
  const r = afterWish(mine, null, { ok: false, error: "nope" });
  assert.equal(r.kind === "failed" && r.failed.form.by, "me");
});

test("a thrown error reopens too, with its message", () => {
  const r = afterWish(form, null, { thrown: new Error("IPC gone") });
  assert.deepEqual(r, { kind: "failed", failed: { form, error: "IPC gone", from: null } });
  const s = afterWish(form, null, { thrown: "odd" });
  assert.equal(s.kind === "failed" && s.failed.error, "odd");
});

const failed = (title: string): FailedWish<string> => ({ form: { ...form, title }, error: "nope", from: null });

test("a failure reopens at once when no dialog is open", () => {
  assert.deepEqual(wishFailed(false, [], failed("a")), { reopen: failed("a"), queue: [] });
});

test("a failure waits behind an open dialog, in order, and opens when it closes", () => {
  let s = wishFailed(true, [], failed("a"));
  assert.equal(s.reopen, null);
  s = wishFailed(true, s.queue, failed("b"));
  assert.deepEqual(s.queue.map((f) => f.form.title), ["a", "b"]);
  const c = wishClosed(s.queue);
  assert.equal(c.reopen?.form.title, "a");
  assert.deepEqual(c.queue.map((f) => f.form.title), ["b"]);
  assert.deepEqual(wishClosed([]), { reopen: null, queue: [] });
});
