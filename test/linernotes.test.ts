// Liner notes: the status following the work, prompts told from cues, the metrics, the pages and
// indexes, the usage the agents report, and the notes served to the phone (paired, confined).
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { ChatEvent, LastingEvent } from "../src/shared/chat.ts";
import { changesMessage, resolveMessage } from "../src/main/core/autopilot.ts";
import { ClaudeProvider, type QueryLike, resultTotals } from "../src/main/core/agents/claude.ts";
import { Chats } from "../src/main/core/chats.ts";
import { CODA_RESUME, codaMessage } from "../src/main/core/codarun.ts";
import { kickoff } from "../src/main/core/coordination.ts";
import { briefIntro, noteFile, readArchiveSource, sourcePrs, writeIndexes, writeNote, type NotesGitHub } from "../src/main/core/linernotes.ts";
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
