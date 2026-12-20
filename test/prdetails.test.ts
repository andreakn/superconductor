import { copilotPending } from "../src/shared/types.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickMergeMethod } from "../src/shared/github.ts";
import { allowedMergeMethods, applyBlessings, buildQuery, githubSlug, PrDetailsCache, shape, STALLED_MS, textHash, trustOfText } from "../src/main/core/prdetails.ts";

test("slugs from GitHub remotes", () => {
  assert.equal(githubSlug("git@github.com:acme/shop-api.git"), "acme/shop-api");
  assert.equal(githubSlug("https://github.com/andreakn/superconductor"), "andreakn/superconductor");
  assert.equal(githubSlug("https://gitlab.com/x/y.git"), null);
});

test("one query for every repo; PRs shaped with threads, checks and reviews; cached", async () => {
  let calls = 0;
  const pr = {
    number: 714, title: "Batch sync", url: "https://github.com/o/web/pull/714", state: "OPEN", isDraft: false,
    reviewDecision: "CHANGES_REQUESTED", mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", additions: 10, deletions: 2, changedFiles: 3,
    headRefName: "superconductor/ABC-2-finse", headRefOid: "head1", baseRefName: "main", updatedAt: "2026-11-06T10:00:00Z", author: { login: "me" },
    reviewThreads: { nodes: [
      { isResolved: false, isOutdated: false, path: "src/a.ts", line: 4, comments: { totalCount: 3, nodes: [{ author: { __typename: "Bot", login: "copilot-pull-request-reviewer" }, body: "Null check?", url: "u1" }] } },
      { isResolved: true, path: "src/b.ts", line: 1, comments: { totalCount: 1, nodes: [] } },
    ] },
    latestReviews: { nodes: [
      { state: "APPROVED", author: { login: "ann" } },
      { state: "CHANGES_REQUESTED", author: { login: "bob" } },
      { state: "COMMENTED", author: { login: "copilot-pull-request-reviewer" }, submittedAt: "2026-11-10T09:29:14Z", commit: { oid: "head1" },
        body: "<!-- ccr-overview-v2 -->\n\n### 🟢 Approval recommended\n\nNo active review issues remain.\n\n**No open issues** 🎉" },
    ] },
    reviewRequests: { nodes: [{ requestedReviewer: { login: "cid" } }, { requestedReviewer: {} }, { requestedReviewer: { login: "copilot-pull-request-reviewer" } }, { requestedReviewer: { name: "Shop Developers" } }] },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [
      { __typename: "CheckRun", name: "build", conclusion: "SUCCESS", status: "COMPLETED", checkSuite: { workflowRun: { workflow: { name: "CI" } } } },
      { __typename: "CheckRun", name: "test", conclusion: "FAILURE", status: "COMPLETED", detailsUrl: "t" },
      { __typename: "StatusContext", context: "deploy", state: "PENDING" },
    ] } } } }] },
  };
  const cache = new PrDetailsCache(async (file, args) => {
    calls++;
    assert.equal(file, "gh");
    assert.match(args[3], /r0: repository\(owner: "o", name: "web"\)[\s\S]*headRefName: "superconductor\/ABC-2-finse"[\s\S]*r1: repository/);
    return JSON.stringify({ data: { r0: { squashMergeAllowed: false, mergeCommitAllowed: true, rebaseMergeAllowed: false, pullRequests: { nodes: [pr] } }, r1: { pullRequests: { nodes: [] } } } });
  });
  const qs = [
    { repo: "web", slug: "o/web", branch: "superconductor/ABC-2-finse" },
    { repo: "api", slug: "o/api", branch: "superconductor/ABC-3-finse" },
  ];
  const r = await cache.get(qs);
  assert.equal(r.prs.api, null);
  const p = r.prs.web!;
  assert.equal(p.state, "OPEN");
  assert.deepEqual(p.threads, [{ path: "src/a.ts", line: 4, outdated: false, author: "copilot-pull-request-reviewer", body: "Null check?", url: "u1", replies: 2, bot: true, trust: "copilot", hash: textHash("Null check?") }]);
  assert.deepEqual([p.approvals, p.changesRequested, p.requested], [["ann"], ["bob"], ["cid", "copilot-pull-request-reviewer", "Shop Developers"]], "a team by its name");
  assert.deepEqual(p.copilot, { verdict: "approve", summary: "Approval recommended", at: "2026-11-10T09:29:14Z", current: true }, "Copilot's green light, on the latest commit");
  assert.equal(copilotPending(p), true, "Copilot (a bot) has been asked and not reviewed yet");
  assert.equal(copilotPending({ requested: ["cid"] }), false);
  assert.deepEqual(p.mergeMethods, ["merge"], "the repo allows merge commits only");
  assert.deepEqual(p.checks, { state: "failing", total: 3, passed: 1, failed: [{ name: "test", url: "t" }], pending: 1 });
  await cache.get(qs);
  assert.equal(calls, 1, "cached");
  await cache.get(qs, true);
  assert.equal(calls, 2, "fresh bypasses the cache");
  assert.match(buildQuery([{ repo: "x", slug: 'a"b/c', branch: "b" }]), /owner: "a\\"b"/);
});

test("a check queued with no runner for long, or cancelled, is stalled: not waited for once another passed, not failing", () => {
  const now = Date.parse("2026-11-19T17:00:00Z");
  const run = (name: string, status: string, startedAt: string, conclusion = "") => ({ __typename: "CheckRun", name, status, conclusion, startedAt, detailsUrl: name });
  const checksOf = (...nodes: object[]) =>
    shape("Vam", { number: 273, state: "OPEN", isDraft: true, headRefOid: "h", commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes } } } }] } }, undefined, now).checks;
  const built = run("build", "COMPLETED", "2026-11-19T13:12:24Z", "SUCCESS");
  const ago = (ms: number) => new Date(now - ms).toISOString();
  // Vam #273: Sonar's runner label has no runner; the build passed hours ago.
  assert.deepEqual(checksOf(built, run("Build and analyze", "QUEUED", ago(4 * 3600_000))), {
    state: "passing", total: 2, passed: 1, failed: [], pending: 0, stalled: [{ name: "Build and analyze", url: "Build and analyze" }],
  });
  assert.equal(checksOf(built, run("Build and analyze", "QUEUED", ago(STALLED_MS - 60_000))).state, "pending", "queued for a while only: a runner may still come");
  assert.equal(checksOf(built, run("e2e", "IN_PROGRESS", ago(4 * 3600_000))).state, "pending", "running, however long: waited for");
  assert.deepEqual(checksOf(built, run("Build and analyze", "COMPLETED", ago(60_000), "CANCELLED")).stalled, [{ name: "Build and analyze", url: "Build and analyze" }], "cancelled: not failing");
  const alone = checksOf(run("Build and analyze", "QUEUED", ago(4 * 3600_000)));
  assert.equal(alone.state, "pending", "nothing passed: nothing proves the PR builds, so it is still waited for");
  assert.equal(alone.stalled, undefined);
});

test("Copilot's verdict from its review heading; asking again only helps when it has not seen the latest commit", async () => {
  const { copilotVerdict } = await import("../src/shared/github.ts");
  const { copilotWanted } = await import("../src/shared/types.ts");
  assert.deepEqual(copilotVerdict("<!-- ccr-overview-v2 -->\n\n### 🟢 Approval recommended\n\nNo issues"), { verdict: "approve", summary: "Approval recommended" });
  assert.deepEqual(copilotVerdict("### 🟡 Some issues to look at\n- a"), { verdict: "comments", summary: "Some issues to look at" });
  assert.deepEqual(copilotVerdict("### 🔴 Changes needed"), { verdict: "changes", summary: "Changes needed" });
  assert.deepEqual(copilotVerdict("## Pull request overview\nThis PR adds…"), { verdict: "reviewed", summary: "Pull request overview" });
  assert.equal(copilotWanted({ requested: [] }), true, "never reviewed");
  assert.equal(copilotWanted({ requested: [], copilot: { current: true } }), false, "already reviewed the latest commit");
  assert.equal(copilotWanted({ requested: [], copilot: { current: false } }), true, "new commits since");
  assert.equal(copilotWanted({ requested: ["copilot-pull-request-reviewer"] }), false, "pending");
});

test("merging uses the method last used if the repo allows it, else one it allows", () => {
  assert.equal(pickMergeMethod("squash", ["merge"]), "merge", "squash not available: a merge commit");
  assert.equal(pickMergeMethod("rebase", ["squash", "rebase"]), "rebase");
  assert.equal(pickMergeMethod(null, ["merge", "rebase"]), "merge");
  assert.equal(pickMergeMethod(null, undefined), "squash", "not known: squash, as before");
  assert.equal(pickMergeMethod("merge", []), "merge");
});

test("the people's review: changes beat approvals beat comments beat waiting beat nobody; Copilot and bots left out", async () => {
  const { humanReview } = await import("../src/shared/github.ts");
  const copilot = { login: "copilot-pull-request-reviewer", state: "COMMENTED", bot: true, commit: "h" };
  const bot = { login: "renovate[bot]", state: "APPROVED", commit: "h" };
  assert.deepEqual(humanReview([], [], "h"), { state: "none", current: true, requested: [], people: [], reviewers: [] }, "nobody asked: ❓");
  assert.equal(humanReview([copilot, bot], [{ login: "Copilot", bot: true }, { login: "dependabot", bot: true }], "h").state, "none", "machines do not count");
  assert.deepEqual(humanReview([copilot], [{ login: "cid" }, { login: "Web Team", team: true }], "h"), { state: "requested", current: true, requested: ["cid", "Web Team"], people: ["cid"], reviewers: [] }, "asked, not reviewed yet: 💤 (a team is no one to nudge)");
  const approved = humanReview([{ login: "ann", state: "APPROVED", commit: "h" }], [], "h");
  assert.equal(approved.state, "approved");
  assert.equal(approved.current, true, "on the latest commit");
  const stale = humanReview([{ login: "ann", state: "APPROVED", commit: "old" }], [], "h");
  assert.deepEqual([stale.state, stale.current], ["approved", false], "on an older commit: ↻");
  const both = humanReview([{ login: "ann", state: "APPROVED", commit: "h" }, { login: "bob", state: "CHANGES_REQUESTED", commit: "old" }, copilot], [{ login: "cid" }], "h");
  assert.equal(both.state, "changes", "changes requested beats an approval");
  assert.equal(both.current, false, "the changes were asked on an older commit");
  assert.deepEqual(both.requested, ["cid"]);
  assert.deepEqual(both.reviewers.map((r) => r.login), ["ann", "bob"]);
  assert.equal(humanReview([{ login: "dee", state: "COMMENTED", commit: "h" }], [{ login: "cid" }], "h").state, "commented", "a comment beats waiting");
  assert.equal(humanReview([{ login: "eve", state: "DISMISSED" }, { login: "fay", state: "PENDING" }], [], "h").state, "none", "dismissed and draft reviews do not count");
});

test("a repo's recent reviewers: newest first, no one twice, at most three; a user and a team of the same name are two", async () => {
  const { pushRecentReviewer } = await import("../src/shared/github.ts");
  const ann = { kind: "user", login: "ann" } as const;
  const bob = { kind: "user", login: "bob" } as const;
  const web = { kind: "team", slug: "web", name: "Web" } as const;
  const webUser = { kind: "user", login: "web" } as const;
  let list = pushRecentReviewer([], ann);
  list = pushRecentReviewer(list, bob);
  assert.deepEqual(list, [bob, ann]);
  list = pushRecentReviewer(list, { kind: "user", login: "ANN", name: "Ann" });
  assert.deepEqual(list, [{ kind: "user", login: "ANN", name: "Ann" }, bob], "moved to the front, not twice (logins ignore case)");
  list = pushRecentReviewer(list, web);
  list = pushRecentReviewer(list, webUser);
  assert.deepEqual(list, [webUser, web, { kind: "user", login: "ANN", name: "Ann" }], "capped at three; the team and the user both kept");
});

test("prdetails fills the people's review from GraphQL, apart from Copilot's", async () => {
  const pr = {
    number: 9, title: "t", url: "u", state: "OPEN", isDraft: false, reviewDecision: "REVIEW_REQUIRED", mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED",
    headRefName: "b", headRefOid: "head2", baseRefName: "main", updatedAt: "2026-11-17T10:00:00Z", author: { login: "me" },
    latestReviews: { nodes: [
      { state: "APPROVED", author: { __typename: "User", login: "ann" }, commit: { oid: "head1" } },
      { state: "COMMENTED", author: { __typename: "Bot", login: "copilot-pull-request-reviewer" }, commit: { oid: "head2" }, body: "### 🟡 Some issues" },
      { state: "APPROVED", author: { __typename: "Bot", login: "helper" }, commit: { oid: "head2" } },
    ] },
    reviewRequests: { nodes: [
      { requestedReviewer: { __typename: "Bot", login: "copilot-pull-request-reviewer" } },
      { requestedReviewer: { __typename: "Team", name: "Web Team", slug: "web" } },
      { requestedReviewer: { __typename: "User", login: "cid" } },
    ] },
  };
  const cache = new PrDetailsCache(async (_f, args) => {
    assert.match(args[3], /author \{ __typename login \}/);
    assert.match(args[3], /\.\.\. on Team \{ name slug \}/);
    return JSON.stringify({ data: { r0: { pullRequests: { nodes: [pr] } } } });
  });
  const p = (await cache.get([{ repo: "web", slug: "o/web", branch: "b" }])).prs.web!;
  assert.deepEqual(p.human, { state: "approved", current: false, requested: ["Web Team", "cid"], people: ["cid"], reviewers: [{ login: "ann", state: "APPROVED", current: false }] }, "a team is asked, but only people can be nudged");
  assert.equal(p.copilot?.verdict, "comments", "Copilot's own verdict unchanged");
});

test("a passed per-commit sign-off (a tester's verification) is told apart; threads keep their ids", () => {
  const nodes = [
    { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-11-19T13:00:00Z" },
    { __typename: "StatusContext", context: "tester-verification/SHOP-8859", state: "SUCCESS", createdAt: "2026-11-19T13:00:00Z" },
    { __typename: "StatusContext", context: "tester-verification", state: "SUCCESS", createdAt: "2026-11-19T13:00:00Z" },
  ];
  const reviewThreads = { nodes: [{ id: "PRRT_1", isResolved: false, isOutdated: false, path: "a.ts", line: 1, comments: { totalCount: 1, nodes: [{ author: { login: "copilot-pull-request-reviewer" }, body: "x", url: "u" }] } }] };
  const p = shape("web", { number: 1, state: "OPEN", headRefOid: "h", reviewThreads, commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes } } } }] } });
  assert.deepEqual(p.checks.signedOff, ["tester-verification/SHOP-8859", "tester-verification"]);
  assert.equal(p.threads[0].id, "PRRT_1");
  const plain = shape("web", { number: 1, state: "OPEN", headRefOid: "h", commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: nodes.slice(0, 1) } } } }] } });
  assert.equal(plain.checks.signedOff, undefined);
  const waiting = shape("web", { number: 1, state: "OPEN", headRefOid: "h", commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [nodes[0], { ...nodes[1], state: "PENDING" }] } } } }] } });
  assert.deepEqual(waiting.checks.awaitingSignOff, ["tester-verification/SHOP-8859"]);
  assert.equal(waiting.checks.state, "pending");
});

test("the Tester Verification check run passing is automation, not a sign-off; pending statuses mean nobody signed", () => {
  const nodes = [
    { __typename: "CheckRun", name: "Tester Verification", status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-12-10T12:00:00Z", checkSuite: { workflowRun: { workflow: { name: "Tester Verification" } } } },
    { __typename: "StatusContext", context: "tester-verification", state: "PENDING", createdAt: "2026-12-10T12:00:00Z" },
    { __typename: "StatusContext", context: "tester-verification/NWP-9056", state: "PENDING", createdAt: "2026-12-10T12:00:00Z" },
  ];
  const p = shape("storefront", { number: 2115, state: "OPEN", headRefOid: "h", commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes } } } }] } });
  assert.equal(p.checks.signedOff, undefined);
  assert.deepEqual(p.checks.awaitingSignOff, ["tester-verification", "tester-verification/NWP-9056"]);
  const alone = shape("storefront", { number: 2115, state: "OPEN", headRefOid: "h", commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: nodes.slice(0, 1) } } } }] } });
  assert.equal(alone.checks.signedOff, undefined);
  assert.equal(alone.checks.state, "passing");
});

const raw = (reviewThreads: unknown[], extra: Record<string, unknown> = {}) => ({ number: 1, state: "OPEN", headRefOid: "h", url: "pr", reviewThreads: { nodes: reviewThreads }, ...extra });
const gthread = (login: string, type: string, body: string, url: string, editor?: string) => ({ isResolved: false, path: "a.ts", line: 1, comments: { totalCount: 1, nodes: [{ author: { login, __typename: type }, editor: editor ? { login: editor } : null, body, url }] } });

test("whose text it is: Copilot's (a bot of its name), the trusted login's, or someone else's; an edit by a third party makes it someone else's", () => {
  const A = (login: string, __typename = "User") => ({ login, __typename });
  assert.equal(trustOfText("me", A("copilot-pull-request-reviewer", "Bot"), null).trust, "copilot");
  assert.equal(trustOfText("me", A("Copilot", "Bot"), null).trust, "copilot");
  assert.equal(trustOfText("me", A("copilot-pull-request-reviewer", "User"), null).trust, "other", "a person who took the name");
  assert.equal(trustOfText("me", A("copilot-fan"), null).trust, "other");
  assert.equal(trustOfText("me", A("copilot-fan", "Bot"), null).trust, "other", "another bot");
  assert.equal(trustOfText("Me", A("me"), null).trust, "me", "logins are case-insensitive");
  assert.equal(trustOfText("me", A("me"), { login: "me" }).trust, "me");
  assert.deepEqual(trustOfText("me", A("me"), { login: "mallory" }), { trust: "other", bot: false, editedBy: "mallory" }, "edited by someone else");
  assert.equal(trustOfText("me", A("copilot-pull-request-reviewer", "Bot"), { login: "mallory" }).trust, "other");
  assert.equal(trustOfText("me", A("copilot-pull-request-reviewer", "Bot"), { login: "me" }).trust, "copilot", "the trusted login may edit");
  assert.equal(trustOfText(undefined, A("me"), null).trust, "other", "gh cannot say who you are: nobody but Copilot is trusted");
  assert.equal(trustOfText(undefined, A("copilot-pull-request-reviewer", "Bot"), null).trust, "copilot");
});

test("threads, review bodies and comments of others are marked, hashed in full, and offered with the words the user blesses", () => {
  const long = "x".repeat(5000);
  const p = shape(
    "web",
    raw([gthread("me", "User", "Mine", "t1"), gthread("alice", "User", long, "t2"), gthread("me", "User", "Edited by mallory", "t3", "mallory")], {
      latestReviews: { nodes: [{ state: "CHANGES_REQUESTED", url: "rv1", author: { login: "bob", __typename: "User" }, body: "Rework it", submittedAt: "t" }, { state: "APPROVED", url: "rv2", author: { login: "me", __typename: "User" }, body: "ok" }] },
      comments: { nodes: [{ author: { login: "carol", __typename: "User" }, body: "Looks odd", url: "cm1", createdAt: "t" }, { author: { login: "me", __typename: "User" }, body: "my note", url: "cm2" }, { author: { login: "carol", __typename: "User" }, body: "  ", url: "cm3" }] },
    }),
    undefined,
    Date.now(),
    "me",
  );
  assert.deepEqual(p.threads.map((t) => [t.url, t.trust, t.editedBy]), [["t1", "me", undefined], ["t2", "other", undefined], ["t3", "other", "mallory"]]);
  assert.equal(p.threads[1].body.length, 4000, "everything the user is asked to bless is shown, up to 4000 characters");
  assert.equal(p.threads[1].hash, textHash(long), "the hash covers the whole text");
  assert.deepEqual(p.notes?.map((n) => [n.kind, n.url, n.author, n.state, n.trust]), [["review", "rv1", "bob", "CHANGES_REQUESTED", "other"], ["comment", "cm1", "carol", undefined, "other"]], "only others' non-empty text");
  assert.equal(p.me, "me");
});

test("blessings apply to the PR as it reads now: blessed or dismissed per comment and hash; an edit needs a new blessing", async () => {
  const seen = new Map<string, "blessed" | "dismissed">([[`t2#${textHash("Rename")}`, "blessed"], [`t4#${textHash("old words")}`, "dismissed"]]);
  const lookup = (url: string, hash: string) => seen.get(`${url}#${hash}`);
  const body = JSON.stringify({ data: { r0: { pullRequests: { nodes: [raw([gthread("alice", "User", "Rename", "t2"), gthread("bob", "User", "new words", "t4"), gthread("eve", "User", "Hi", "t5")])] } } } });
  const cache = new PrDetailsCache(async (_f, args) => (args[0] === "api" ? body : ""), { trusted: async () => "me", blessing: lookup });
  const p = (await cache.get([{ repo: "web", slug: "o/web", branch: "b" }])).prs.web!;
  assert.deepEqual(p.threads.map((t) => [t.url, t.trust]), [["t2", "blessed"], ["t4", "other"], ["t5", "other"]], "t4 was edited since it was dismissed: its hash differs");
  assert.equal(applyBlessings(p, () => undefined).threads[0].trust, "blessed", "applying is on top of what is there: a blessed thread stays so");
  // The cache keeps the PR as GitHub said it: a blessing given later takes effect on the next get, without asking GitHub again.
  seen.set(`t5#${textHash("Hi")}`, "blessed");
  assert.equal((await cache.get([{ repo: "web", slug: "o/web", branch: "b" }])).prs.web!.threads[2].trust, "blessed");
});

test("the base branch's rules narrow the merge methods the settings allow", () => {
  const all = { squashMergeAllowed: true, mergeCommitAllowed: true, rebaseMergeAllowed: true };
  assert.deepEqual(allowedMergeMethods(all), ["squash", "merge", "rebase"], "no rules known: the settings");
  assert.deepEqual(allowedMergeMethods(all, { rules: { nodes: [{ type: "DELETION" }] } }), ["squash", "merge", "rebase"], "other rules change nothing");
  assert.deepEqual(allowedMergeMethods(all, { rules: { nodes: [{ type: "REQUIRED_LINEAR_HISTORY" }] } }), ["squash", "rebase"], "a ruleset for linear history: no merge commits");
  assert.deepEqual(allowedMergeMethods(all, { branchProtectionRule: { requiresLinearHistory: true } }), ["squash", "rebase"], "so does a branch protection");
  assert.deepEqual(allowedMergeMethods(all, { branchProtectionRule: null, rules: { nodes: [] } }), ["squash", "merge", "rebase"]);
  assert.deepEqual(allowedMergeMethods(all, { rules: { nodes: [{ type: "PULL_REQUEST", parameters: { allowedMergeMethods: ["SQUASH", "REBASE"] } }] } }), ["squash", "rebase"], "a pull request rule naming its methods");
  assert.deepEqual(allowedMergeMethods(all, { rules: { nodes: [{ type: "PULL_REQUEST", parameters: { allowedMergeMethods: ["SQUASH"] } }, { type: "REQUIRED_LINEAR_HISTORY" }] } }), ["squash"], "rules add up");
  assert.deepEqual(allowedMergeMethods({ mergeCommitAllowed: true }, { rules: { nodes: [{ type: "REQUIRED_LINEAR_HISTORY" }] } }), ["merge"], "rules that leave nothing: the settings, GitHub decides");
});

test("threads carry their side and the line they were written on; one resolved on GitHub is gone at the next fresh read", async () => {
  const node = (isResolved: boolean) => ({
    id: "T1", isResolved, isOutdated: false, path: "src/a.ts", line: 12, diffSide: "LEFT", originalLine: 10,
    comments: { totalCount: 1, nodes: [{ author: { __typename: "Bot", login: "copilot-pull-request-reviewer" }, body: "Why?", url: "u1" }] },
  });
  const p = shape("web", { number: 1, url: "pr", state: "OPEN", reviewThreads: { nodes: [node(false), { ...node(false), id: "T2", diffSide: "RIGHT", originalLine: null, comments: { totalCount: 1, nodes: [{ body: "x", url: "u2" }] } }] } });
  assert.deepEqual(p.threads.map((t) => [t.side, t.originalLine]), [["old", 10], ["new", undefined]]);
  assert.deepEqual(shape("web", { number: 1, url: "pr", state: "OPEN", reviewThreads: { nodes: [node(true)] } }).threads, [], "resolved threads are dropped");
  assert.match(buildQuery([{ repo: "web", slug: "o/web", branch: "b" }]), /diffSide originalLine/);

  // The overview polls (30 s, or on focus): once GitHub says the thread is resolved, it is gone.
  let resolved = false;
  const cache = new PrDetailsCache(async () => JSON.stringify({ data: { r0: { pullRequests: { nodes: [{ number: 1, url: "pr", state: "OPEN", reviewThreads: { nodes: [node(resolved)] } }] } } } }));
  const qs = [{ repo: "web", slug: "o/web", branch: "b" }];
  assert.equal((await cache.get(qs)).prs.web!.threads.length, 1);
  resolved = true;
  assert.equal((await cache.get(qs, true)).prs.web!.threads.length, 0);
});

test("a thread's whole body is kept up to 4000 characters, whoever wrote it (it may be sent to a chat in full)", () => {
  const long = "z".repeat(5000);
  const p = shape("web", { number: 1, url: "pr", state: "OPEN", reviewThreads: { nodes: [{ isResolved: false, path: "a", line: 1, comments: { totalCount: 1, nodes: [{ author: { __typename: "Bot", login: "copilot-pull-request-reviewer" }, body: long, url: "u" }] } }] } });
  assert.equal(p.threads[0].body.length, 4000);
  assert.equal(p.threads[0].clipped, true, "marked as cut, so nobody takes it for the whole comment");
  assert.equal(p.threads[0].hash, textHash(long));
  const short = shape("web", { number: 1, url: "pr", state: "OPEN", reviewThreads: { nodes: [{ isResolved: false, path: "a", line: 1, comments: { totalCount: 1, nodes: [{ body: "ok", url: "u" }] } }] } });
  assert.equal(short.threads[0].clipped, undefined);
});
