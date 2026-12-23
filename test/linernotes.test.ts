// Liner notes: the status following the work, prompts told from cues, the metrics, the pages and
// indexes, the usage the agents report, and the notes served to the phone (paired, confined).
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { ChatEvent, LastingEvent } from "../src/shared/chat.ts";
import { changesMessage, resolveMessage } from "../src/main/core/autopilot.ts";
import { ClaudeProvider, type QueryLike, resultTotals } from "../src/main/core/agents/claude.ts";
import { Chats } from "../src/main/core/chats.ts";
import { applyConfigInput, loadLocalConfig, plainCodec, saveLocalConfig } from "../src/main/core/config.ts";
import { CODA_RESUME, codaMessage } from "../src/main/core/codarun.ts";
import { kickoff } from "../src/main/core/coordination.ts";
import { type AskSummary, briefIntro, noteFile, notesForArchive, readArchiveSource, rebuildAll, sourcePrs, summarizeNote, writeIndexes, writeNote, type NotesGitHub } from "../src/main/core/linernotes.ts";
import { RemoteServer } from "../src/main/core/remote.ts";
import { blessedCommentsMessage, copilotCommentsMessage } from "../src/main/core/revise.ts";
import { Store } from "../src/main/core/store.ts";
import { IDLE_SECONDS, readWatch, Watching } from "../src/main/core/watching.ts";
import { commentsMessage } from "../src/shared/diff.ts";
import { createPrMessage, createPrsMessage, fixCiMessage, mergeBackMessage, mergeConflictsMessage, resolveConflictsMessage } from "../src/shared/github.ts";
import {
  autoStatus,
  bodyImages,
  buildIndexes,
  featureMetrics,
  isCue,
  miniMarkdown,
  type NoteData,
  type TurnUsage,
  noteRecord,
  notePath,
  openingParagraphs,
  renderNote,
  repoImage,
  shares,
  usageDelta,
} from "../src/shared/linernotes.ts";
import type { Feature, FeatureOverview, RepoOverview } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-linernotes-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

// ---------------------------------------------------------------- autoStatus

const repo = (r: Omit<Partial<RepoOverview>, "pr"> & { pr?: { state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED" } | null }): RepoOverview =>
  ({ name: "app", branch: "b", ...r }) as RepoOverview;
const ov = (...repos: RepoOverview[]): Pick<FeatureOverview, "repos"> => ({ repos });
const f = (status: Feature["status"], extra: Partial<Feature> = {}) => ({ status, archived: false, ...extra }) as Feature;

test("autoStatus: planning → active on changes, → review on an open PR, → done once merged; never back", () => {
  assert.equal(autoStatus(f("planning"), ov(repo({ local: { uncommitted: 0, ahead: 0, aheadBase: 0, behindBase: 0, pushed: false } }))), null, "nothing done yet");
  assert.equal(autoStatus(f("planning"), ov(repo({ local: { uncommitted: 2, ahead: 0, aheadBase: 0, behindBase: 0, pushed: false } }))), "active");
  assert.equal(autoStatus(f("planning"), ov(repo({ local: { uncommitted: 0, ahead: 1, aheadBase: 1, behindBase: 0, pushed: false } }))), "active", "commits ahead of base");
  assert.equal(autoStatus(f("active"), ov(repo({ pr: { state: "DRAFT" } }))), "review");
  assert.equal(autoStatus(f("planning"), ov(repo({ pr: { state: "OPEN" } }))), "review", "straight on");
  assert.equal(autoStatus(f("review"), ov(repo({ pr: { state: "MERGED" } }), repo({ name: "web", pr: { state: "CLOSED" } }))), "done");
  assert.equal(autoStatus(f("review"), ov(repo({ pr: { state: "CLOSED" } }))), null, "closed only: not done");
  assert.equal(autoStatus(f("review"), ov(repo({ local: { uncommitted: 3, ahead: 0, aheadBase: 0, behindBase: 0, pushed: true } }))), null, "never back to active");
  assert.equal(autoStatus(f("done"), ov(repo({ pr: { state: "OPEN" } }))), null, "never back from done");
  assert.equal(autoStatus(f(undefined), ov(repo({ pr: { state: "OPEN" } }))), "review", "absent is active");
});

test("autoStatus leaves paused, waiting, chats and archived features alone; a wish follows its stage both ways", () => {
  const open = ov(repo({ pr: { state: "OPEN" } }));
  assert.equal(autoStatus(f("paused"), open), null);
  assert.equal(autoStatus(f("waiting"), open), null);
  assert.equal(autoStatus(f("active", { kind: "chat" }), open), null);
  assert.equal(autoStatus(f("active", { archived: true }), open), null);
  const wish = { repo: "app", number: 4, url: "u" };
  assert.equal(autoStatus(f("planning", { wish }), open), null, "a wish ignores its overview");
  assert.equal(autoStatus(f("planning", { wish }), null, "implementing"), "active");
  assert.equal(autoStatus(f("active", { wish }), null, "verifying"), "review");
  assert.equal(autoStatus(f("review", { wish }), null, "implementing"), "active", "back to implementing after a failed verification");
  assert.equal(autoStatus(f("review", { wish }), null, "pr"), null, "already there");
  assert.equal(autoStatus(f("review", { wish }), null, "merged"), "done");
  assert.equal(autoStatus(f("active", { wish }), null, "needs-human"), null);
  assert.equal(autoStatus(f("paused", { wish }), null, "implementing"), null, "paused stays paused");
});

// ---------------------------------------------------------------- cues

test("isCue knows Superconductor's own messages, and not the user's", () => {
  const feature = { id: "f", name: "song", folder: "/f", title: "T" } as Feature;
  const r = { name: "app", path: "/f/app", branch: "b" } as Feature["repos"][number];
  const thread = { path: "a.ts", line: 3, outdated: false, author: "copilot", body: "Nit", url: "u", replies: 0 };
  const cues = [
    kickoff(feature, r, "Do it", "claude", "the coordinator"),
    "Message from the coordinator:\nCarry on",
    createPrMessage("app", "b", "origin/main", false),
    createPrMessage("app", "b", "origin/main", true),
    createPrsMessage([{ repo: "app", branch: "b", baseRef: "origin/main" }], false),
    mergeBackMessage("app", "release", "main"),
    fixCiMessage([{ repo: "app", pr: 3, checks: [{ name: "build" }] }]),
    fixCiMessage([{ repo: "app", pr: 3, checks: [] }, { repo: "web", pr: 4, checks: [] }]),
    mergeConflictsMessage("app", "main", ["a.ts"]),
    mergeConflictsMessage("app", "main", ["a.ts"], "rebase"),
    resolveConflictsMessage("app", { number: 3, baseRefName: "main" } as never),
    copilotCommentsMessage(3, [thread]),
    blessedCommentsMessage(3, [thread], []),
    resolveMessage({ kind: "resolve", repo: "app", pr: 3, base: "main", n: 1, behind: true }),
    changesMessage({ kind: "changes", repo: "app", pr: 3, reviewers: ["alice"], reviews: [{ author: "alice", body: "Fix it", url: "u" }] }),
    codaMessage({ name: "song", folder: "/f", archived: true, repos: [{ name: "app", branch: "b" }], chats: [] }, "/tmp/in"),
    CODA_RESUME,
    "/copilot-review 12",
    "Triage a wish for unsupervised work: GitHub issue #4 in app (u).",
    "You are working on wish #4 in app (u), unsupervised: nobody watches.",
    "Verify the work on wish #4 in app (u), independently.",
    "Verification passed. Push your commits.",
    "I have done this step from my to-do list: [app] Set the secret",
  ];
  for (const c of cues) assert.equal(isCue(c), true, c.slice(0, 60));
  const yours = ["Please fix the login page", "Note from the user:\nuse the blue one", "Message me when done", commentsMessage([]), "autopilot: what does it do?"];
  for (const y of yours) assert.equal(isCue(y), false, y);
});

// ---------------------------------------------------------------- metrics

const H = 3_600_000;
const at = (h: number) => new Date(Date.UTC(2026, 10, 2, 8) + h * H).toISOString();
const user = (h: number, text: string, by?: "you" | "superconductor"): LastingEvent => ({ t: "user", id: `u${h}${text}`, text, at: at(h), ...(by ? { by } : {}) });
const result = (h: number, durationMs: number, usage: object = {}): LastingEvent => ({ t: "result", id: `r${h}`, ok: true, durationMs, turns: 1, at: at(h), ...usage });
const tok = (input: number, output: number) => ({ input, output, cacheRead: 0, cacheWrite: 0 });

test("featureMetrics: phases from the status log, prompts and cues, compute, cost, tokens, models and looking time", () => {
  const m = featureMetrics({
    from: at(0),
    to: at(10),
    statusLog: [
      { at: at(0), status: "planning", by: "auto" },
      { at: at(2), status: "active", by: "auto" },
      { at: at(6), status: "review", by: "auto" },
      { at: at(8), status: "waiting", by: "you" },
    ],
    chats: [
      {
        model: "opus",
        events: [
          user(0.5, "What should we build?", "you"),
          result(0.6, 60_000, { costUsd: 1, tokens: tok(100, 10), models: { "claude-opus-5-5": { costUsd: 1, tokens: tok(100, 10) } } }),
          user(3, "Message from the coordinator:\ngo", "superconductor"),
          result(4, 120_000, { costUsd: 3, tokens: tok(300, 30), models: { "claude-opus-5-5": { costUsd: 2, tokens: tok(200, 20) }, "claude-haiku-5-5": { costUsd: 1, tokens: tok(100, 10) } } }),
          user(7, "Looks good", "you"),
          result(7.5, 30_000, { costUsd: 0.5, tokens: tok(50, 5), models: { "claude-haiku-5-5": { costUsd: 0.5, tokens: tok(50, 5) } } }),
          user(11, "after the end", "you"),
        ],
      },
    ],
    watch: [
      { from: at(1), to: at(3) },
      { from: at(9), to: at(12) },
    ],
  });
  assert.equal(m.estimated, false);
  assert.equal(m.modelBasis, "cost");
  assert.equal(m.total.spentMs, 10 * H, "total = the whole span");
  assert.equal(m.total.lookedMs, 3 * H, "looked: inside the span only");
  assert.equal(m.total.yourPrompts, 2, "the prompt after the end is not counted");
  assert.equal(m.total.cues, 1);
  assert.equal(m.total.computeMs, 210_000);
  assert.equal(m.total.costUsd, 4.5);
  assert.deepEqual(m.total.tokens, tok(450, 45));
  assert.deepEqual(m.total.models, [
    { model: "claude-opus-5-5", pct: 67 },
    { model: "claude-haiku-5-5", pct: 33 },
  ]);
  const p = m.phases!;
  assert.deepEqual([p.planning.spentMs, p.implementing.spentMs, p.verifying.spentMs], [2 * H, 4 * H, 2 * H], "waiting counts toward the total only");
  assert.deepEqual([p.planning.lookedMs, p.implementing.lookedMs, p.verifying.lookedMs], [H, H, 0]);
  assert.deepEqual([p.planning.yourPrompts, p.implementing.cues, p.verifying.yourPrompts], [1, 1, 1]);
  assert.deepEqual([p.planning.costUsd, p.implementing.costUsd, p.verifying.costUsd], [1, 3, 0.5]);
  assert.deepEqual(p.verifying.models, [{ model: "claude-haiku-5-5", pct: 100 }]);
  for (const x of [m.total, p.planning, p.implementing, p.verifying]) assert.equal(x.models.reduce((s, y) => s + y.pct, 0), 100);
});

test("featureMetrics: an old transcript is estimated, with no phases, prompts told by their words and models by compute time", () => {
  const m = featureMetrics({
    from: at(0),
    to: at(5),
    chats: [
      { model: "opus", events: [user(1, "Build it"), { t: "result", id: "r", ok: true, durationMs: 3000, turns: 1 } as LastingEvent, user(2, "Autopilot: PR #3 is behind main")] },
      { model: "sonnet", events: [user(3, "Message from the coordinator:\nx"), result(3.5, 1000)] },
    ],
    watch: [],
  });
  assert.equal(m.estimated, true);
  assert.equal(m.phases, undefined);
  assert.equal(m.modelBasis, "compute");
  assert.deepEqual([m.total.yourPrompts, m.total.cues, m.total.computeMs, m.total.costUsd], [1, 2, 4000, undefined]);
  assert.deepEqual(m.total.models, [
    { model: "opus", pct: 75 },
    { model: "sonnet", pct: 25 },
  ]);
  assert.equal(m.total.spentMs, 5 * H);
});

test("featureMetrics: a status log that starts after the window does is an estimate", () => {
  const late = featureMetrics({ from: at(0), to: at(10), statusLog: [{ at: at(9), status: "review", by: "auto" }], chats: [], watch: [] });
  assert.equal(late.estimated, true);
  assert.equal(late.phases!.verifying.spentMs, 10 * H, "its only status is all it has to go on");
  const seeded = featureMetrics({ from: at(0), to: at(10), statusLog: [{ at: at(0), status: "active", by: "auto" }, { at: at(9), status: "review", by: "auto" }], chats: [], watch: [] });
  assert.equal(seeded.estimated, false);
  assert.deepEqual([seeded.phases!.implementing.spentMs, seeded.phases!.verifying.spentMs], [9 * H, H]);
});

test("shares add up to 100", () => {
  const s = shares([
    ["a", 1],
    ["b", 1],
    ["c", 1],
  ]);
  assert.equal(s.reduce((x, y) => x + y.pct, 0), 100);
  assert.deepEqual(shares([["a", 0]]), []);
});

// ---------------------------------------------------------------- usage

test("Claude's running totals become each turn's share; a reset or a resume is handled", () => {
  const t1 = resultTotals({ total_cost_usd: 0.5, modelUsage: { opus: { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 100, cacheCreationInputTokens: 20, costUSD: 0.5 } } });
  assert.deepEqual(t1, { costUsd: 0.5, models: { opus: { costUsd: 0.5, tokens: { input: 10, output: 5, cacheRead: 100, cacheWrite: 20 } } }, tokens: { input: 10, output: 5, cacheRead: 100, cacheWrite: 20 } });
  assert.deepEqual(usageDelta(undefined, t1), t1, "the first turn is all of it");
  const t2 = resultTotals({
    total_cost_usd: 1.25,
    modelUsage: {
      opus: { inputTokens: 30, outputTokens: 15, cacheReadInputTokens: 300, cacheCreationInputTokens: 20, costUSD: 1.0 },
      haiku: { inputTokens: 4, outputTokens: 2, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.25 },
    },
  });
  const d = usageDelta(t1, t2);
  assert.equal(d.costUsd, 0.75);
  assert.deepEqual(d.models?.opus, { costUsd: 0.5, tokens: { input: 20, output: 10, cacheRead: 200, cacheWrite: 0 } });
  assert.deepEqual(d.models?.haiku, { costUsd: 0.25, tokens: { input: 4, output: 2, cacheRead: 0, cacheWrite: 0 } });
  assert.deepEqual(d.tokens, { input: 24, output: 12, cacheRead: 200, cacheWrite: 0 });
  // /clear (or a resume that did not carry the total): the total went down, so all of it is this turn's.
  const t3 = resultTotals({ total_cost_usd: 0.1, modelUsage: { opus: { inputTokens: 1, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.1 } } });
  assert.deepEqual(usageDelta(t2, t3), t3);
});

/** A fake Claude session whose results carry running totals (as the SDK's do): $0.25 more per turn. */
function costlyQuery() {
  const fn = ({ prompt }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike => {
    async function* run(): AsyncGenerator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "s" } as SDKMessage;
      let total = 1; // a resumed session starts from what it had
      for await (const _m of prompt) {
        total += 0.25;
        yield {
          type: "result",
          subtype: "success",
          is_error: false,
          uuid: `r${total}`,
          duration_ms: 1000,
          num_turns: 1,
          result: "",
          total_cost_usd: total,
          modelUsage: { opus: { inputTokens: total * 100, outputTokens: 10, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: total } },
        } as unknown as SDKMessage;
      }
    }
    const gen = run();
    return Object.assign(gen, { interrupt: async () => {}, setModel: async () => {}, setPermissionMode: async () => {}, applyFlagSettings: async () => {}, close: () => void gen.return(undefined) });
  };
  return fn;
}

test("a chat records who sent each message, and each turn's own cost after a resume", async () => {
  const store = new Store(join(tmp, "chats", "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const events: ChatEvent[] = [];
  const dataDir = join(tmp, "chats-data");
  const chats = new Chats(store, dataDir, { claude: new ClaudeProvider(costlyQuery()) }, (_id, e) => events.push(e));
  const c = chats.create("w1");
  assert.ok(c.ok);
  // The session resumes, and the chat had recorded $1 before.
  store.update((s) => ({ ...s, chats: s.chats.map((x) => ({ ...x, sessionId: "s" })) }));
  mkdirSync(join(dataDir, "chats"), { recursive: true });
  writeFileSync(chats.file(c.value.id), `${JSON.stringify({ t: "result", id: "old", ok: true, durationMs: 1, turns: 1, costUsd: 1, models: { opus: { costUsd: 1, tokens: { input: 100, output: 10, cacheRead: 0, cacheWrite: 0 } } } })}\n`);
  assert.equal(chats.usageSoFar(c.value.id).costUsd, 1);
  chats.send(c.value.id, "Hi there", "you");
  chats.send(c.value.id, "Message from the coordinator:\nmore");
  for (let i = 0; i < 200 && events.filter((e) => e.t === "result").length < 2; i++) await new Promise((r) => setTimeout(r, 5));
  const saved = chats.events(c.value.id).filter((e) => e.t === "user" || e.t === "result");
  assert.deepEqual(
    saved.filter((e) => e.t === "user").map((e) => (e as { by?: string }).by),
    ["you", "superconductor"],
  );
  const costs = saved.filter((e) => e.t === "result").map((e) => (e as { costUsd?: number }).costUsd);
  assert.deepEqual(costs, [1, 0.25, 0.25], "each turn its own share, not the running total");
  chats.stopAll();
});

// ---------------------------------------------------------------- pages

const metrics = featureMetrics({
  from: at(0),
  to: at(4),
  statusLog: [
    { at: at(0), status: "planning", by: "auto" },
    { at: at(1), status: "active", by: "auto" },
  ],
  chats: [{ model: "opus", events: [user(0.5, "x", "you"), result(1.5, 1000, { costUsd: 2, models: { opus: { costUsd: 2, tokens: tok(1, 1) } } })] }],
  watch: [],
});
const note = (extra: Partial<NoteData> = {}): NoteData => ({
  path: notePath("autumn-leaves", at(4)),
  song: "autumn-leaves",
  title: 'Dark <script>alert("x")</script> mode',
  size: "piece",
  repos: ["app", "web"],
  createdAt: at(0),
  endedAt: at(4),
  what: { text: "Make it **dark** <img src=x onerror=alert(1)> [docs](https://example.com) [bad](javascript:alert(1))", from: "brief" },
  prs: [
    { repo: "app", number: 12, url: "https://github.com/o/app/pull/12", title: "Add <b>dark</b> mode", state: "MERGED", body: "It adds a theme.", images: ["img/app-12-1.png"] },
    { repo: "web", number: 3, url: "javascript:alert(1)", title: "Web", images: [] },
  ],
  screenshots: ["img/artifacts-shot.png"],
  metrics,
  ...extra,
});

test("a note page escapes the user's text, links relatively, and puts each PR's screenshots under it", () => {
  const html = renderNote(note());
  assert.ok(!html.includes("<script>"), "no script from the title");
  assert.ok(html.includes("Dark &lt;script&gt;"));
  assert.ok(!/<img src=x/.test(html), "html in the brief is dropped");
  assert.ok(!/(href|src)="javascript:/i.test(html), "no javascript links");
  assert.ok(html.includes('<strong>dark</strong>'), "a little markdown");
  for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(/^https:\/\//.test(href) || !/^([a-z]+:|\/)/i.test(href), `relative or https only: ${href}`);
  const pr = html.indexOf("app #12");
  const img = html.indexOf('src="img/app-12-1.png"');
  const next = html.indexOf("web #3");
  assert.ok(pr > 0 && img > pr && img < next, "the PR's screenshot sits under it");
  assert.ok(html.indexOf("Screenshots") < html.indexOf("img/artifacts-shot.png"));
  assert.ok(html.includes('href="../../../repos/app/index.html"'));
  assert.ok(html.includes("<th>Planning</th>") && html.includes("$2.00"));
  assert.ok(html.includes('class="bar"'), "the phase bar");
  // Without a status log, the phase cells are dashes and it says it is estimated.
  const old = renderNote(note({ metrics: featureMetrics({ from: at(0), to: at(1), chats: [], watch: [] }) }));
  assert.ok(old.includes("Estimated") && !old.includes('class="bar"'));
});

test("a note page shows the summary first, with who wrote it and what it cost; without one it is as before", () => {
  const page = (usage?: TurnUsage) => renderNote(note({ summary: { text: "Adds a **dark** mode <script>alert(1)</script> & more.", at: at(5), ...(usage ? { usage } : {}) } }));
  const paid = page({ costUsd: 0.0149, tokens: tok(900, 100), models: { haiku: { costUsd: 0.0149, tokens: tok(900, 100) } } });
  assert.ok(paid.includes("<h2>Summary</h2>") && paid.indexOf("<h2>Summary</h2>") < paid.indexOf("<h2>What and why</h2>"), "the first section");
  assert.ok(paid.includes("Adds a <strong>dark</strong> mode") && paid.includes("&amp; more") && !paid.includes("<script>"), "escaped, with a little markdown");
  assert.ok(paid.includes('<p class="meta">Written by haiku · $0.01</p>'));
  assert.ok(page({ costUsd: 0.004, models: { haiku: { costUsd: 0.004, tokens: tok(1, 1) } } }).includes("Written by haiku · &lt;$0.01<"), "less than a cent is not $0.00");
  assert.ok(page({ tokens: tok(1200, 34), models: { "gpt-x": { tokens: tok(1200, 34) } } }).includes("Written by gpt-x · 1234 tokens<"));
  assert.ok(page().includes("Written by an agent · cost not reported<"));
  assert.ok(page({ models: { "<b>x</b>": { tokens: tok(0, 0) } } }).includes("Written by &lt;b&gt;x&lt;/b&gt; · cost not reported<"));
  assert.ok(!renderNote(note()).includes("Summary"));
});

test("the summary and its cost stay out of the note's record and the indexes", () => {
  const summary = { text: "A paragraph.", at: at(5), usage: { costUsd: 7.77 } };
  assert.deepEqual(noteRecord(note({ summary })), noteRecord(note()));
  for (const [path, text] of buildIndexes([noteRecord(note({ summary }))])) assert.ok(!text.includes("7.77") && !text.includes("A paragraph."), path);
});

test("PR descriptions: opening paragraphs, their images (GitHub's own files), a safe markdown subset", () => {
  const body = "Adds dark mode.\n\nIt follows the OS.\n\n![shot](https://github.com/o/app/blob/pr-screenshots/dark/one.png?raw=true)\n<img src=\"https://raw.githubusercontent.com/o/app/main/docs/a%20b.png\" width=400>\n\n## Tests\n\nAll green.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)";
  assert.equal(openingParagraphs(body), "Adds dark mode.\n\nIt follows the OS.");
  const imgs = bodyImages(body);
  assert.deepEqual(imgs, ["https://github.com/o/app/blob/pr-screenshots/dark/one.png?raw=true", "https://raw.githubusercontent.com/o/app/main/docs/a%20b.png"]);
  assert.deepEqual(repoImage(imgs[0]), { slug: "o/app", ref: "pr-screenshots", path: "dark/one.png" });
  assert.deepEqual(repoImage(imgs[1]), { slug: "o/app", ref: "main", path: "docs/a b.png" });
  assert.equal(repoImage("https://example.com/x.png"), null);
  assert.equal(miniMarkdown("- one\n- two"), "<ul><li>one</li><li>two</li></ul>");
  assert.equal(miniMarkdown("what the customer *does* (2 * 3)"), "<p>what the customer <em>does</em> (2 * 3)</p>");
  assert.equal(briefIntro("# Goal\n\nShip it.\nToday.\n\n## Plan\n\nlater"), "Ship it.\nToday.");
});

test("indexes: by date, by repo, and notes.json with every record", () => {
  const a = noteRecord(note());
  const b = noteRecord(note({ path: notePath("blue-moon", at(30), 2), song: "blue-moon", title: "Moon", repos: ["web"], endedAt: at(30), movement: { n: 2, goal: "polish" } }));
  const c = noteRecord(note({ path: notePath("so-what", at(200)), song: "so-what", title: "Later", repos: ["app"], endedAt: at(200) }));
  assert.ok(buildIndexes([a, b]).get("index.html")!.includes("Not enough notes yet"), "a trend needs two features");
  const pages = buildIndexes([a, b, c]);
  assert.deepEqual([...pages.keys()].sort(), ["index.html", "notes.json", "repos/app/index.html", "repos/index.html", "repos/web/index.html"]);
  const index = pages.get("index.html")!;
  const list = index.slice(index.lastIndexOf("</figure>"));
  assert.ok(list.indexOf("Later") < list.indexOf("Moon") && list.indexOf("Moon") < list.indexOf("Dark &lt;script&gt;"), "newest first");
  assert.ok(index.includes(`href="${a.path}/index.html"`) && index.includes("<svg"), "relative links and trend charts");
  assert.ok(b.path.endsWith("_blue-moon-movement-ii"));
  assert.ok(pages.get("repos/web/index.html")!.includes(`href="../../${b.path}/index.html"`));
  assert.ok(!pages.get("repos/app/index.html")!.includes("Moon"));
  assert.deepEqual(JSON.parse(pages.get("notes.json")!).map((r: { song: string }) => r.song), ["so-what", "blue-moon", "autumn-leaves"]);
  for (const html of [...pages].filter(([k]) => k.endsWith(".html")).map(([, v]) => v)) assert.ok(!/(href|src)="\//.test(html), "no absolute links");
});

// ---------------------------------------------------------------- writing from an archive

test("a note from an archive folder: wish, PRs with their screenshots, artifacts, movements; the indexes after", async () => {
  const folder = join(tmp, "archive", "2026-11-03_10-00_autumn-leaves");
  mkdirSync(join(folder, "chats"), { recursive: true });
  mkdirSync(join(folder, "artifacts"), { recursive: true });
  const feature = {
    id: "f1",
    name: "autumn-leaves",
    title: "Dark mode",
    folder: "/gone",
    createdAt: at(0),
    archived: false,
    port: 1,
    repos: [{ name: "app" }],
    wish: { repo: "app", number: 4, url: "https://github.com/o/app/issues/4" },
    statusLog: [{ at: at(0), status: "planning", by: "auto" }],
    platforms: [{ n: 1, startedAt: at(0), endedAt: at(2), repos: [{ name: "app", branch: "b", pr: { number: 11, url: "https://github.com/o/app/pull/11", state: "MERGED" } }] }],
    platform: { n: 2, startedAt: at(2) },
  };
  const plan = { repos: [{ repo: "app", branch: "b2", pr: { number: 12, state: "MERGED", url: "https://github.com/o/app/pull/12", title: "Polish" } }] };
  writeFileSync(join(folder, "feature.json"), JSON.stringify({ feature, archivedAt: at(5), chats: [{ id: "c", title: "Main", model: "opus" }], plan }));
  writeFileSync(join(folder, "chats", "01-main.jsonl"), [user(0.1, "Make it dark", "you"), result(0.2, 5000)].map((e) => JSON.stringify(e)).join("\n"));
  writeFileSync(join(folder, "watch.jsonl"), `${JSON.stringify({ from: at(1), to: at(2) })}\n`);
  writeFileSync(join(folder, "artifacts", "shot.png"), "png");
  writeFileSync(join(folder, "artifacts", "same-as-pr.png"), "image x/12.png"); // the PR's own screenshot: shown under the PR only
  const asked: string[] = [];
  const github: NotesGitHub = {
    prText: async (slug, n) => (asked.push(`pr ${slug}#${n}`), { title: `PR ${n}`, state: "MERGED", body: `Change ${n}.\n\n![s](https://github.com/o/app/blob/pr-screenshots/x/${n}.png?raw=true)` }),
    issueBody: async () => (asked.push("issue"), "The wish: dark mode."),
    rawFile: async (_slug, path) => Buffer.from(`image ${path}`),
  };
  const src = readArchiveSource(folder)!;
  assert.equal(src.archive, "2026-11-03_10-00_autumn-leaves");
  assert.equal(src.watch.length, 1);
  assert.deepEqual(sourcePrs(src).map((p) => p.number), [11, 12]);
  assert.deepEqual(sourcePrs(src, src.feature.platforms![0]).map((p) => p.number), [11]);
  const root = join(tmp, "notes");
  const n = await writeNote(root, src, { github });
  assert.equal(n.what?.from, "wish");
  assert.deepEqual(n.prs.map((p) => [p.number, p.images]), [
    [11, ["img/app-11-1.png"]],
    [12, ["img/app-12-1.png"]],
  ]);
  assert.equal(readFileSync(join(root, ...n.path.split("/"), "img", "app-12-1.png"), "utf8"), "image x/12.png");
  assert.deepEqual(n.screenshots, ["img/artifacts-shot.png"]);
  assert.equal(n.metrics.total.lookedMs, H);
  const m = await writeNote(root, src, { github, movement: src.feature.platforms![0] });
  assert.ok(m.path.endsWith("-movement-i"));
  assert.deepEqual(m.prs.map((p) => p.number), [11]);
  assert.equal(m.metrics.total.spentMs, 2 * H, "a movement counts its own time");
  // A second build reuses what GitHub said.
  const before = asked.length;
  await writeNote(root, src, { github });
  assert.equal(asked.length, before, "nothing asked again");
  const records = writeIndexes(root);
  assert.equal(records.length, 2);
  assert.ok(readFileSync(join(root, "index.html"), "utf8").includes("Dark mode"));
  assert.equal(JSON.parse(readFileSync(join(root, "notes.json"), "utf8")).length, 2);
});

// ---------------------------------------------------------------- the summary

/** An archive folder with one PR (or none) and a log.md (or none), its note's root, and a GitHub that answers. */
function archived(name: string, { pr = true, log = "# Log\n\n### 2026-11-02 10:00:00 · app · status: done\n\nChose CSS variables over two stylesheets.\n" as string | null } = {}) {
  const roots = join(tmp, name);
  const folder = join(roots, "archive", `2026-11-03_10-00_${name}`);
  mkdirSync(join(folder, "chats"), { recursive: true });
  const feature = { id: name, name, title: "Dark mode", folder: "/gone", createdAt: at(0), archived: false, port: 1, repos: [{ name: "app" }] };
  const plan = { repos: pr ? [{ repo: "app", branch: "b", pr: { number: 12, state: "MERGED", url: "https://github.com/o/app/pull/12", title: "Polish" } }] : [] };
  writeFileSync(join(folder, "feature.json"), JSON.stringify({ feature, archivedAt: at(5), chats: [], plan }));
  if (log !== null) writeFileSync(join(folder, "log.md"), log);
  const github: NotesGitHub = { prText: async () => ({ title: "Add dark mode", state: "MERGED", body: "It follows the OS." }), issueBody: async () => "", rawFile: async () => Buffer.from("") };
  const root = join(roots, "notes");
  const read = (n: NoteData, file: string) => readFileSync(join(root, ...n.path.split("/"), file), "utf8");
  return { archive: join(roots, "archive"), folder, github, root, read };
}
const USED: TurnUsage = { costUsd: 0.02, tokens: tok(900, 80), models: { haiku: { costUsd: 0.02, tokens: tok(900, 80) } } };

test("a summary is added to the plain note, from the PRs and the log; its cost is not the feature's", async () => {
  const { folder, github, root, read } = archived("blue-in-green");
  const n = (await notesForArchive(root, folder, { github }))!;
  assert.ok(!read(n, "index.html").includes("Summary"), "the plain note first");
  const metricsBefore = read(n, "metrics.json");
  const indexBefore = readFileSync(join(root, "notes.json"), "utf8");
  let prompt = "";
  const ask: AskSummary = async (p, onUsage) => {
    prompt = p;
    assert.ok(read(n, "index.html").includes("Key changes"), "the note is there while the agent is asked");
    onUsage(USED);
    return "## Summary\n\nAdds dark mode, so the app follows the OS.\n";
  };
  assert.equal(await summarizeNote(root, n, folder, ask), true);
  assert.ok(prompt.includes("app #12: Add dark mode") && prompt.includes("It follows the OS."), "the PR");
  assert.ok(prompt.includes("Chose CSS variables over two stylesheets."), "the log");
  const html = read(n, "index.html");
  assert.ok(html.includes("<p>Adds dark mode, so the app follows the OS.</p>") && html.includes("Written by haiku · $0.02"));
  const kept = JSON.parse(read(n, "note.json")) as NoteData;
  assert.equal(kept.summary?.text, "Adds dark mode, so the app follows the OS.");
  assert.deepEqual(kept.summary?.usage, USED);
  assert.deepEqual({ ...kept, summary: undefined }, { ...(JSON.parse(JSON.stringify(n)) as NoteData), summary: undefined }, "the rest as it was");
  assert.equal(read(n, "metrics.json"), metricsBefore);
  writeIndexes(root);
  assert.equal(readFileSync(join(root, "notes.json"), "utf8"), indexBefore);
});

test("a failing or empty answer leaves the plain note, and is logged", async () => {
  const { folder, github, root, read } = archived("so-what");
  const n = (await notesForArchive(root, folder, { github }))!;
  const [html, json] = [read(n, "index.html"), read(n, "note.json")];
  const logged: string[] = [];
  assert.equal(await summarizeNote(root, n, folder, async () => Promise.reject(new Error("Claude gave no answer (timed out?).")), (m) => logged.push(m)), false);
  assert.equal(await summarizeNote(root, n, folder, async () => " \n```\n```\n", (m) => logged.push(m)), false);
  assert.deepEqual(logged, ["so-what: the summary: Claude gave no answer (timed out?).", "so-what: the summary: the agent gave none"]);
  assert.equal(read(n, "index.html"), html);
  assert.equal(read(n, "note.json"), json);
});

test("nobody is asked for a summary without PRs and a log; either one is enough", async () => {
  const asked: string[] = [];
  const ask: AskSummary = async (p) => (asked.push(p), "Something changed.");
  for (const [name, o, calls] of [
    ["nothing", { pr: false, log: null }, 0],
    ["empty-log", { pr: false, log: "# Log\n" }, 0],
    ["only-log", { pr: false }, 1],
    ["only-pr", { log: null }, 1],
  ] as const) {
    asked.length = 0;
    const { folder, github, root } = archived(name, o);
    const n = (await notesForArchive(root, folder, { github }))!;
    assert.equal(await summarizeNote(root, n, folder, ask, (m) => assert.fail(m)), calls === 1, name);
    assert.equal(asked.length, calls, name);
  }
});

test("a rebuild keeps a paragraph already written (also with fresh), and one that comes during it; another archive's is not kept", async () => {
  const { archive, folder, github, root, read } = archived("round-midnight");
  const n = (await notesForArchive(root, folder, { github }))!;
  const text = () => (JSON.parse(read(n, "note.json")) as NoteData).summary?.text;
  // The agent answers while a rebuild waits for GitHub: neither undoes the other.
  let answered = false;
  const slow: NotesGitHub = { ...github, prText: async (...a) => (await summarizeNote(root, n, folder, async () => "First words."), (answered = true), github.prText(...a)) };
  assert.deepEqual(await rebuildAll(root, [archive], { github: slow, fresh: true }), { notes: 1, errors: [] });
  assert.ok(answered);
  assert.equal(text(), "First words.");
  for (const fresh of [false, true]) {
    await rebuildAll(root, [archive], { github, fresh });
    assert.equal(text(), "First words.", `fresh: ${fresh}`);
    assert.ok(read(n, "index.html").includes("<p>First words.</p>"));
  }
  // The feature restored and archived again the same day: its note is written anew, without the old paragraph.
  const again = await writeNote(root, { ...readArchiveSource(folder)!, archive: "2026-11-03_12-00_round-midnight" }, { github });
  assert.equal(again.path, n.path);
  assert.equal(text(), undefined);
  // The answer for the earlier archive comes too late: it is not put in this note.
  const logged: string[] = [];
  assert.equal(await summarizeNote(root, n, folder, async () => "Late.", (m) => logged.push(m)), false);
  assert.equal(text(), undefined);
  assert.equal(logged.length, 1);
});

test("a note.json from before summaries is still reused, and its page has none", async () => {
  const { folder, github, root, read } = archived("freddie-freeloader");
  const n = (await notesForArchive(root, folder, { github }))!;
  assert.ok(!("summary" in JSON.parse(read(n, "note.json"))), "a plain note has no such field: the shape it always had");
  const offline: NotesGitHub = { ...github, prText: async () => assert.fail("GitHub asked again") };
  const m = await writeNote(root, readArchiveSource(folder)!, { github: offline });
  assert.deepEqual(m.prs, n.prs);
  assert.ok(!read(n, "index.html").includes("Summary"));
});

test("linerNotesSummary: off by default, true survives a save, anything else is not saved", () => {
  const dir = mkdtempSync(join(tmp, "config-"));
  assert.ok(!existsSync(join(dir, "superconductor.local.json")));
  assert.equal(loadLocalConfig(dir).linerNotesSummary, undefined, "off without a config");
  const on = applyConfigInput({}, { linerNotesSummary: true }, plainCodec);
  assert.equal(on.linerNotesSummary, true);
  saveLocalConfig(dir, on);
  assert.equal(loadLocalConfig(dir).linerNotesSummary, true);
  for (const off of [false, undefined]) {
    const saved = applyConfigInput(on, { linerNotesSummary: off }, plainCodec);
    assert.ok(!("linerNotesSummary" in saved), String(off));
    saveLocalConfig(dir, saved);
    assert.equal(loadLocalConfig(dir).linerNotesSummary, undefined);
  }
});

test("Claude's one-shot answer reports what it used, also when it failed; without a listener it is as before", async () => {
  const provider = (over: object) => {
    const options: Options[] = [];
    const p = new ClaudeProvider(((o: { options: Options }) => {
      options.push(o.options);
      async function* run(): AsyncGenerator<SDKMessage> {
        yield { type: "result", subtype: "success", is_error: false, result: "Words.", total_cost_usd: 0.004, modelUsage: { haiku: { inputTokens: 700, outputTokens: 60, cacheReadInputTokens: 5, cacheCreationInputTokens: 0, costUSD: 0.004 } }, ...over } as unknown as SDKMessage;
      }
      return Object.assign(run(), { close: () => {} });
    }) as never);
    return { p, options };
  };
  const used: TurnUsage[] = [];
  const { p, options } = provider({});
  assert.equal(await p.ask("q", tmp, (u) => used.push(u)), "Words.");
  const tokens = { input: 700, output: 60, cacheRead: 5, cacheWrite: 0 };
  assert.deepEqual([...used], [{ costUsd: 0.004, tokens, models: { haiku: { costUsd: 0.004, tokens } } }]);
  assert.equal(options[0].model, "haiku");
  assert.deepEqual(options[0].tools, []);
  assert.equal(await p.ask("q", tmp), "Words.");
  await assert.rejects(provider({ subtype: "error_during_execution", is_error: true, errors: ["no"] }).p.ask("q", tmp, (u) => used.push(u)), /no/);
  assert.equal(used.length, 2);
});

// ---------------------------------------------------------------- watching

test("looking time: spans while a feature is shown and the user is there; idle stops them", () => {
  let now = Date.UTC(2026, 10, 2, 8);
  let idle = 0;
  const w = new Watching({ dir: join(tmp, "watch"), idleSeconds: () => idle, now: () => now });
  w.report("f1");
  now += 60_000;
  w.tick();
  now += 60_000;
  idle = IDLE_SECONDS + 60; // away for longer than the last minute: nothing of it counts
  w.tick();
  now += 10 * 60_000;
  idle = 0;
  w.tick(); // back
  now += 30_000;
  w.report(null);
  w.stop();
  const spans = readWatch(w.file("f1"));
  const total = spans.reduce((s, x) => s + Date.parse(x.to) - Date.parse(x.from), 0);
  assert.equal(total, 90_000, "the minute before the tick, nothing while away, half a minute after coming back");
  assert.equal(spans.length, 2, "one span before going idle, one after coming back");
  assert.equal(Date.parse(spans[1].to) - Date.parse(spans[1].from), 30_000);
  w.forget("f1");
  assert.deepEqual(readWatch(w.file("f1")), []);
});

// ---------------------------------------------------------------- serving

test("the notes' files: only under the root, only the site's types", () => {
  const root = join(tmp, "site");
  mkdirSync(join(root, "2026", "11"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<p>hi</p>");
  writeFileSync(join(root, "secret.txt"), "no");
  writeFileSync(join(tmp, "outside.html"), "no");
  assert.equal(noteFile(root, "/")?.type, "text/html; charset=utf-8");
  assert.equal(noteFile(root, "/index.html")?.file, join(root, "index.html"));
  for (const bad of ["/../outside.html", "/2026/../../outside.html", "/%2e%2e/outside.html", "/..%2Foutside.html", "/%2e%2e%5coutside.html", `/${join(tmp, "outside.html")}`, "//etc/passwd", "/C:/x.html", "/secret.txt", "/nope.html", "/%E0%A4%A"]) {
    assert.equal(noteFile(root, bad), null, bad);
  }
});

test("the phone gets the notes only when paired, and never outside the root", async () => {
  const root = join(tmp, "phone-site");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "index.html"), "<p>notes</p>");
  writeFileSync(join(tmp, "phone-outside.html"), "secret");
  mkdirSync(join(tmp, "phone"), { recursive: true });
  const server = new RemoteServer({ dataDir: join(tmp, "phone"), label: "test", notesRoot: () => root } as never);
  const base = await server.start("lan", 0, "127.0.0.1");
  try {
    const raw = (path: string, headers: Record<string, string> = {}) =>
      new Promise<{ status: number; body: string; csp?: string }>((ok, fail) => {
        const u = new URL(base);
        const req = request({ host: u.hostname, port: u.port, path, headers }, (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => ok({ status: res.statusCode!, body, csp: res.headers["content-security-policy"] as string | undefined }));
        });
        req.on("error", fail);
        req.end();
      });
    assert.equal((await raw("/notes/index.html")).status, 401, "not paired");
    const { code } = server.newPairingCode();
    const cookie = `sc_remote=${server.pair(code, "phone")!}`;
    const okPage = await raw("/notes/index.html", { cookie });
    assert.equal(okPage.status, 200);
    assert.equal(okPage.body, "<p>notes</p>");
    assert.ok(okPage.csp?.includes("default-src 'none'") && !okPage.csp.includes("script-src"), "nothing runs in it");
    assert.equal((await raw("/notes/", { cookie })).status, 200, "a folder is its index");
    for (const bad of ["/notes/../phone-outside.html", "/notes/%2e%2e/phone-outside.html", "/notes/..%2fphone-outside.html", `/notes/${encodeURIComponent(join(tmp, "phone-outside.html"))}`]) {
      const r = await raw(bad, { cookie });
      assert.notEqual(r.status, 200, bad);
      assert.ok(!r.body.includes("secret"), bad);
    }
  } finally {
    await server.stop();
  }
});
