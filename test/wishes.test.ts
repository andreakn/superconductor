// Wishlists as GitHub issues: what gh is asked, and how stages map to labels.
import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeWishAgents, parseWishAgents, stageOf, Wishes, wishRepoChoices } from "../src/main/core/wishes.ts";
import type { LineSettings, RepoEntry } from "../src/shared/types.ts";

const fake = (answers: Record<string, string> = {}) => {
  const calls: string[][] = [];
  const run = async (_f: string, args: string[]) => {
    calls.push(args);
    return answers[args.slice(0, 2).join(" ")] ?? "";
  };
  return { calls, w: new Wishes(run) };
};

test("a wish's stage is its sc:* label; none is new", () => {
  assert.equal(stageOf(["wish"]), "new");
  assert.equal(stageOf(["wish", "sc:in-progress"]), "implementing");
  assert.equal(stageOf(["sc:needs-human", "wish"]), "needs-human");
});

test("wishes are listed oldest first, with their stage", async () => {
  const { w, calls } = fake({
    "issue list": JSON.stringify([
      { number: 7, title: "B", body: "", url: "u7", createdAt: "2026-11-10T00:00:00Z", author: { login: "me" }, labels: [{ name: "wish" }, { name: "sc:planned" }] },
      { number: 3, title: "A", body: "x", url: "u3", createdAt: "2026-11-01T00:00:00Z", labels: [{ name: "wish" }] },
    ]),
  });
  const list = await w.list("web", "/w", "wish");
  assert.deepEqual(list.map((x) => [x.number, x.stage]), [[3, "new"], [7, "planned"]]);
  assert.deepEqual(calls[0].slice(0, 5), ["issue", "list", "--label", "wish", "--state"]);
});

test("adding a wish makes sure the label exists, then creates the issue with it", async () => {
  const { w, calls } = fake({ "issue create": "https://github.com/me/web/issues/42\n" });
  assert.deepEqual(await w.create("/w", "wish", " Dark mode ", ""), { number: 42, url: "https://github.com/me/web/issues/42" });
  assert.deepEqual(calls[0].slice(0, 3), ["label", "create", "wish"]);
  assert.ok(calls[1].includes("--label") && calls[1].includes("Dark mode"));
  await assert.rejects(w.create("/w", "wish", "  ", ""), /needs a title/);
});

test("moving a stage swaps the sc:* label and leaves the others", async () => {
  const { w, calls } = fake();
  await w.setStage("/w", 5, "implementing", ["wish", "sc:planned", "bug"]);
  const edit = calls.find((c) => c[0] === "issue" && c[1] === "edit")!;
  assert.deepEqual(edit, ["issue", "edit", "5", "--add-label", "sc:in-progress", "--remove-label", "sc:planned"]);
  await w.setStage("/w", 5, "new", ["wish", "sc:needs-human"]);
  assert.deepEqual(calls.at(-1), ["issue", "edit", "5", "--remove-label", "sc:needs-human"]);
});

test("the Add-a-wish choices: repos on GitHub with wishes on, in order, each with whether its orchestra works unsupervised", () => {
  const repo = (name: string, extra: Partial<RepoEntry> = {}): RepoEntry => ({ name, path: `/code/${name}`, ...extra });
  const lines: Record<string, LineSettings> = { on: { unsupervised: { enabled: true } }, off: { unsupervised: { enabled: false } }, plain: {} };
  const repos = [
    repo("z-on", { line: "on" }),
    repo("wishes-off", { line: "on", wishes: { off: true } }),
    repo("not-github", { line: "on" }),
    repo("no-line"),
    repo("plain", { line: "plain" }),
    repo("disabled", { line: "off" }),
    repo("unknown-line", { line: "gone" }),
    repo("a-on", { line: "on" }),
  ];
  const onGitHub = [true, true, false, true, true, true, true, true];
  assert.deepEqual(wishRepoChoices(repos, lines, onGitHub), [
    { name: "z-on", unsupervised: true },
    { name: "no-line", unsupervised: false },
    { name: "plain", unsupervised: false },
    { name: "disabled", unsupervised: false },
    { name: "unknown-line", unsupervised: false },
    { name: "a-on", unsupervised: true },
  ]);
});

test("a wish's own agents are a hidden marker at the end of its body, read back and taken out", () => {
  const agents = { triage: { agent: "copilot" as const }, verifier: { agent: "claude" as const, model: "opus", effort: "high" as const } };
  const body = encodeWishAgents("Make it dark.", agents);
  assert.match(body, /^Make it dark\.\n\n<!-- superconductor:agents \{.*\} -->$/);
  assert.deepEqual(parseWishAgents(body), { agents, body: "Make it dark." });
  assert.equal(encodeWishAgents("Make it dark.", undefined), "Make it dark.", "none: no marker");
  assert.equal(encodeWishAgents("Make it dark.", {}), "Make it dark.", "no role: no marker");
  assert.deepEqual(parseWishAgents(encodeWishAgents(body, { triage: { agent: "claude" } })), { agents: { triage: { agent: "claude" } }, body: "Make it dark." }, "a new marker replaces the old");
  assert.deepEqual(parseWishAgents("Plain\r\n"), { body: "Plain\r\n" }, "no marker: the body as it is");
  assert.deepEqual(parseWishAgents("Text\n<!-- superconductor:agents {not json} -->"), { body: "Text" }, "a malformed marker is ignored (and still hidden)");
  assert.deepEqual(parseWishAgents('Text\n<!-- superconductor:agents {"triage":{"agent":"gpt"},"boss":{"agent":"claude"}} -->'), { body: "Text" }, "unknown agents and roles are dropped");
  const sneaky = encodeWishAgents("x", { triage: { agent: "claude", model: "a --> b" } });
  assert.equal(parseWishAgents(sneaky).agents?.triage?.model, "a --> b", "a model name cannot end the comment early");
});

test("a wish added with agents carries the marker; listing and viewing read it and hide it", async () => {
  const { w, calls } = fake({ "issue create": "https://github.com/me/web/issues/42\n" });
  await w.create("/w", "wish", "Dark mode", "Details", { verifier: { agent: "copilot", model: "gpt-5" } });
  const create = calls.find((c) => c[1] === "create" && c[0] === "issue")!;
  assert.equal(create[create.indexOf("--body") + 1], 'Details\n\n<!-- superconductor:agents {"verifier":{"agent":"copilot","model":"gpt-5"}} -->');
  await w.create("/w", "wish", "Plain", "Details");
  const plain = calls.filter((c) => c[1] === "create" && c[0] === "issue").at(-1)!;
  assert.equal(plain[plain.indexOf("--body") + 1], "Details", "no agents: no marker");

  const marked = 'Details\n\n<!-- superconductor:agents {"triage":{"agent":"copilot"}} -->';
  const listed = fake({ "issue list": JSON.stringify([{ number: 3, title: "A", body: marked, url: "u3", createdAt: "2026-11-01T00:00:00Z", labels: [] }]) });
  const [x] = await listed.w.list("web", "/w", "wish");
  assert.equal(x.body, "Details");
  assert.deepEqual(x.agents, { triage: { agent: "copilot" } });
  const viewed = fake({ "issue view": JSON.stringify({ title: "A", body: marked, comments: [] }) });
  const v = await viewed.w.view("/w", 3);
  assert.equal(v.body, "Details", "the agents never see the marker");
  assert.deepEqual(v.agents, { triage: { agent: "copilot" } });
});
