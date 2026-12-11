// Add a wish: which repo the dialog picks, and which orchestra it shows (src/shared/wishpick.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeTarget, ALL_LINES, initialWishPick, pickTarget, repickWish, splitWish, toggleOs, WISH_TARGETS, visibleWishRepos, wishChoices, wishLinesWith } from "../src/shared/wishpick.ts";

const repos = [
  { name: "web", line: "Acme" },
  { name: "api", line: "Acme" },
  { name: "blog", line: "Personal" },
  { name: "tools" },
  { name: "local", line: "Acme" }, // not on GitHub: takes no wishes
];
const wish = ["web", "api", "blog", "tools"];

test("the open feature's repo wins over the last one, and shows its orchestra", () => {
  assert.deepEqual(initialWishPick(wish, repos, { prefer: ["local", "blog"], last: "api" }), { repo: "blog", line: "Personal" });
});

test("the last repo is picked when the feature has none that takes wishes, with its orchestra", () => {
  assert.deepEqual(initialWishPick(wish, repos, { prefer: ["local"], last: "api" }), { repo: "api", line: "Acme" });
  assert.deepEqual(initialWishPick(wish, repos, { last: "tools" }), { repo: "tools", line: "" });
});

test("a missing or stale last repo falls back to the first", () => {
  assert.deepEqual(initialWishPick(wish, repos, {}), { repo: "web", line: "Acme" });
  assert.deepEqual(initialWishPick(wish, repos, { last: "gone" }), { repo: "web", line: "Acme" });
  assert.deepEqual(initialWishPick(wish, repos, { last: "local" }), { repo: "web", line: "Acme" }, "no longer takes wishes");
  assert.deepEqual(initialWishPick([], repos, { last: "web" }), { repo: "" });
});

test("the remembered filter is kept when it shows the picked repo", () => {
  assert.deepEqual(initialWishPick(wish, repos, { last: "api", lastLine: ALL_LINES }), { repo: "api", line: undefined });
  assert.deepEqual(initialWishPick(wish, repos, { last: "api", lastLine: "Acme" }), { repo: "api", line: "Acme" });
  assert.deepEqual(initialWishPick(wish, repos, { prefer: ["blog"], last: "api", lastLine: "Acme" }), { repo: "blog", line: "Personal" });
  assert.deepEqual(initialWishPick(wish, repos, { last: "api", lastLine: "Removed" }), { repo: "api", line: "Acme" });
});

test("with no orchestras there is no filter", () => {
  const plain = [{ name: "a" }, { name: "b" }];
  assert.deepEqual(initialWishPick(["a", "b"], plain, { last: "b", lastLine: "Acme" }), { repo: "b" });
});

test("the filter narrows the list to the repos in that orchestra (or in none)", () => {
  assert.deepEqual(wishChoices(wish, repos, undefined), wish);
  assert.deepEqual(wishChoices(wish, repos, "Acme"), ["web", "api"]);
  assert.deepEqual(wishChoices(wish, repos, "Personal"), ["blog"]);
  assert.deepEqual(wishChoices(wish, repos, ""), ["tools"]);
  assert.deepEqual(wishChoices(wish, repos, "Empty"), []);
});

test("changing the filter keeps the repo if still listed, else the last in that orchestra, else the first", () => {
  assert.equal(repickWish(wish, repos, "Acme", "api", "web"), "api");
  assert.equal(repickWish(wish, repos, undefined, "blog", "web"), "blog");
  assert.equal(repickWish(wish, repos, "Acme", "blog", "api"), "api");
  assert.equal(repickWish(wish, repos, "Acme", "blog", "tools"), "web");
  assert.equal(repickWish(wish, repos, "", "web", null), "tools");
  assert.equal(repickWish(wish, repos, "Empty", "web", "web"), "");
});

test("by default only the repos worked unsupervised are listed; Show all repos lists them all, in order", () => {
  const choices = [
    { name: "web", unsupervised: true },
    { name: "blog", unsupervised: false },
    { name: "api", unsupervised: true },
    { name: "tools", unsupervised: false },
  ];
  assert.deepEqual(visibleWishRepos(choices, false), ["web", "api"]);
  assert.deepEqual(visibleWishRepos(choices, true), ["web", "blog", "api", "tools"]);
  assert.deepEqual(visibleWishRepos([{ name: "blog", unsupervised: false }], false), []);
});

test("an orchestra with no listed repo gets no button", () => {
  assert.deepEqual(wishLinesWith(["web", "api"], repos, ["Acme", "Personal"]), ["Acme"]);
  assert.deepEqual(wishLinesWith(wish, repos, ["Acme", "Personal"]), ["Acme", "Personal"]);
  assert.deepEqual(wishLinesWith([], repos, ["Acme", "Personal"]), []);
});

test("a wish written in one box: the first line is the title, the rest the details", () => {
  assert.deepEqual(splitWish("  A dark mode  "), { title: "A dark mode", body: "" });
  assert.deepEqual(splitWish("\nA dark mode\n\nFollows the OS.\nNo new setting.\n"), { title: "A dark mode", body: "Follows the OS.\nNo new setting." });
  assert.deepEqual(splitWish("   \n  "), { title: "", body: "" });
});

test("the OS logos are exclusive: picking one replaces the other, picking it again clears it", () => {
  assert.deepEqual(toggleOs([], "mac"), ["mac"]);
  assert.deepEqual(toggleOs(["mac"], "windows"), ["windows"]);
  assert.deepEqual(toggleOs(["windows"], "windows"), []);
  assert.deepEqual(toggleOs(["mac", "windows"], "mac"), ["mac"]); // both (typed by hand): the click settles on one
});

test("the OS logos leave other needs alone", () => {
  assert.deepEqual(toggleOs(["linux", "gpu"], "mac"), ["linux", "gpu", "mac"]);
  assert.deepEqual(toggleOs(["linux", "mac", "gpu"], "windows"), ["linux", "gpu", "windows"]);
  assert.deepEqual(toggleOs(["linux", "mac"], "mac"), ["linux"]);
});

test("Handled by: each pick clears the other three; picking it again clears it", () => {
  for (const t of WISH_TARGETS) {
    for (const from of WISH_TARGETS) {
      const start = pickTarget([], undefined, from);
      const next = pickTarget(start.needs, start.by, t);
      assert.equal(activeTarget(next.needs, next.by), t === from ? undefined : t, `${from} then ${t}`);
    }
  }
  assert.deepEqual(pickTarget(["mac"], undefined, "mac"), { needs: [], by: undefined });
  assert.deepEqual(pickTarget([], "me", "me"), { needs: [], by: undefined });
  assert.deepEqual(pickTarget([], "others", "not-me"), { needs: [], by: undefined });
});

test("Handled by: an OS pick clears who, a who pick takes the OS out; custom tags stay", () => {
  assert.deepEqual(pickTarget(["gpu"], "me", "windows"), { needs: ["gpu", "windows"], by: undefined });
  assert.deepEqual(pickTarget(["mac", "gpu"], undefined, "me"), { needs: ["gpu"], by: "me" });
  assert.deepEqual(pickTarget(["windows", "linux"], undefined, "not-me"), { needs: ["linux"], by: "others" });
  assert.deepEqual(pickTarget(["gpu"], "me", "not-me"), { needs: ["gpu"], by: "others" });
  assert.equal(activeTarget(["mac", "windows"], undefined), undefined, "two OSes (typed by hand): none shown");
  assert.equal(activeTarget(["gpu"], undefined), undefined);
});
