// Subagents in the Agents overview: followed from the SDK's task_* events and their own messages (a fake query, no Claude).
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { describeAgents, subagentTally } from "../src/shared/agentsview.ts";
import { elapsedShort, isBigContext, modelShort, type Subagent, subagentTree, tokensShort, visibleSubagents } from "../src/shared/subagents.ts";
import { ClaudeProvider, type QueryLike } from "../src/main/core/agents/claude.ts";
import { SubagentTracker, type SubagentMessage } from "../src/main/core/agents/subagents.ts";
import { Chats } from "../src/main/core/chats.ts";
import { Store } from "../src/main/core/store.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-subagents-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const started = (o: Partial<SubagentMessage> = {}): SubagentMessage => ({ type: "system", subtype: "task_started", task_id: "t1", tool_use_id: "tool1", task_type: "local_agent", description: "Pack B: print", subagent_type: "general-purpose", is_backgrounded: true, ...o });
const side = (o: { tool?: string; id: string; model?: string; ctx?: number; out?: number; content?: unknown }): SubagentMessage => ({
  type: "assistant",
  parent_tool_use_id: o.tool ?? "tool1",
  message: { id: o.id, model: o.model ?? "claude-opus-5-5", usage: { input_tokens: 5, cache_read_input_tokens: (o.ctx ?? 1000) - 5, output_tokens: o.out ?? 10 }, content: o.content ?? [] },
});

function tracker() {
  const seen: Subagent[] = [];
  let t = 1000;
  const tr = new SubagentTracker((s) => seen.push(s), () => (t += 1000));
  return { tr, last: () => seen.at(-1)!, seen, all: () => [...new Map(seen.map((s) => [s.id, s])).values()] };
}

test("a task starts as running with what the Agent tool call asked for", () => {
  const { tr, last } = tracker();
  tr.toolUse("tool1", "Agent", { description: "Pack B", subagent_type: "general-purpose", model: "opus", run_in_background: true });
  tr.system(started({ description: "" }));
  assert.equal(last().id, "t1");
  assert.equal(last().description, "Pack B", "the tool call's description when the task has none");
  assert.equal(last().model, "opus", "the model asked for, until its own messages say");
  assert.equal(last().status, "running");
  assert.equal(last().background, true);
});

test("its own messages give the model, the context of the latest request and the requests made (once per message, not per block)", () => {
  const { tr, last } = tracker();
  tr.system(started());
  tr.sidechain(side({ id: "m1", ctx: 30_000, out: 5 }));
  tr.sidechain(side({ id: "m1", ctx: 30_000, out: 120 })); // the same request's next content block
  tr.sidechain(side({ id: "m2", ctx: 31_000, out: 40 }));
  assert.equal(last().model, "claude-opus-5-5");
  assert.equal(last().calls, 2);
  assert.equal(last().contextTokens, 31_000);
  assert.equal(last().outputTokens, 160, "120 of the first request and 40 of the second");
  assert.ok(!isBigContext(last()));
  tr.sidechain(side({ id: "m3", ctx: 480_000 }));
  assert.ok(isBigContext(last()));
});

test("progress and the end: tools used, the tool it is on, how it ended", () => {
  const { tr, last } = tracker();
  tr.system(started());
  tr.system({ type: "system", subtype: "task_progress", task_id: "t1", description: "Running Sleep 8 seconds", usage: { tool_uses: 7 }, last_tool_name: "Bash" });
  assert.equal(last().toolUses, 7);
  assert.equal(last().lastTool, "Bash");
  assert.equal(last().doing, "Running Sleep 8 seconds");
  assert.equal(last().description, "Pack B: print", "the progress line is not its description");
  tr.system({ type: "system", subtype: "task_notification", task_id: "t1", status: "completed", usage: { tool_uses: 9 } });
  assert.equal(last().status, "completed");
  assert.equal(last().toolUses, 9);
  assert.ok(last().endedAt);
  tr.system(started({ task_id: "t2", tool_use_id: "tool2" }));
  tr.system({ type: "system", subtype: "task_updated", task_id: "t2", patch: { status: "killed" } });
  assert.equal(last().status, "stopped");
});

test("shell commands, monitors and housekeeping tasks are not subagents", () => {
  const { tr, seen } = tracker();
  tr.system(started({ task_type: "local_bash" }));
  tr.system(started({ task_id: "t2", ambient: true }));
  tr.system({ type: "system", subtype: "task_notification", task_id: "t3", status: "completed" });
  assert.equal(seen.length, 0);
});

test("a subagent seen from its own messages first is the same one when its task event comes", () => {
  const { tr, all } = tracker();
  tr.toolUse("tool1", "Task", { description: "Look around", subagent_type: "Explore" });
  tr.sidechain(side({ id: "m1" }));
  assert.equal(all()[0].id, "tool1");
  assert.equal(all()[0].description, "Look around");
  tr.system(started({ description: "Look around" }));
  assert.equal(all().length, 1, "one subagent, not two");
  assert.equal(tr.taskId("tool1"), "t1", "stopped by its task");
  assert.equal(all()[0].calls, 1, "what it had made so far is kept");
});

test("a subagent started by a subagent sits under it", () => {
  const { tr, all } = tracker();
  tr.system(started());
  tr.sidechain(side({ id: "m1", content: [{ type: "tool_use", id: "tool9", name: "Agent", input: { description: "Inner", subagent_type: "Explore" } }] }));
  tr.system(started({ task_id: "t9", tool_use_id: "tool9", description: "Inner", parent_task_id: "t1" }));
  const inner = all().find((s) => s.id === "t9")!;
  assert.equal(inner.parentId, "t1");
  assert.deepEqual(subagentTree(all()).map((x) => [x.s.id, x.depth]), [["t1", 0], ["t9", 1]]);
});

test("the tree puts children under their parent; a parent that is gone counts as none; a cycle ends", () => {
  const mk = (id: string, startedAt: number, parentId?: string): Subagent => ({ id, startedAt, ...(parentId ? { parentId } : {}), description: id, status: "running", calls: 0, contextTokens: 0, outputTokens: 0 });
  assert.deepEqual(
    subagentTree([mk("c", 3, "a"), mk("b", 2), mk("a", 1), mk("d", 4, "missing")]).map((x) => [x.s.id, x.depth]),
    [["a", 0], ["c", 1], ["b", 0], ["d", 0]],
  );
  assert.equal(subagentTree([mk("x", 1, "y"), mk("y", 2, "x")]).length, 0, "nothing starts a cycle: it is left out rather than looping");
});

test("subagents that ended long ago are no longer shown", () => {
  const mk = (id: string, status: Subagent["status"], endedAt?: number): Subagent => ({ id, startedAt: 0, description: id, status, calls: 0, contextTokens: 0, outputTokens: 0, ...(endedAt ? { endedAt } : {}) });
  const list = [mk("run", "running"), mk("fresh", "completed", 9 * 60_000), mk("old", "completed", 1000)];
  assert.deepEqual(visibleSubagents(list, 12 * 60_000).map((s) => s.id), ["run", "fresh"]);
});

test("short forms: tokens, time and model names", () => {
  assert.deepEqual([tokensShort(850), tokensShort(31_400), tokensShort(1_200_000), tokensShort(2_000_000)], ["850", "31k", "1.2M", "2M"]);
  assert.deepEqual([elapsedShort(41_000), elapsedShort(125_000), elapsedShort(3_780_000)], ["41s", "2m 05s", "1h 03m"]);
  assert.deepEqual([modelShort("claude-opus-5-5"), modelShort("claude-sonnet-5-5"), modelShort("opus"), modelShort(undefined)], ["opus 5.5", "sonnet 5.5", "opus", "—"]);
});

test("the overview carries each chat's subagents, and tallies the running ones by model", () => {
  const sub = (id: string, model: string, contextTokens: number, status: Subagent["status"] = "running"): Subagent => ({ id, startedAt: 1, description: id, model, status, calls: 1, contextTokens, outputTokens: 0 });
  const rows = describeAgents(
    [{ chatId: "a" }, { chatId: "b" }],
    { features: [{ id: "f", name: "autumn-leaves" }], chats: [{ id: "a", featureId: "f", model: "opus", effort: "high" }, { id: "b", featureId: "f", repo: "r", model: "opus", effort: "high" }] },
    () => ({ id: "h", name: "Home", shown: true }),
    (id) => (id === "a" ? [sub("p1", "claude-opus-5-5", 400_000), sub("p2", "claude-opus-5-5", 200_000), sub("p3", "claude-sonnet-5-5", 20_000), sub("done", "claude-opus-5-5", 500_000, "completed")] : []),
  );
  assert.equal(rows.find((r) => r.chatId === "b")!.subagents.length, 0);
  assert.equal(rows.find((r) => r.chatId === "a")!.subagents.length, 4);
  assert.deepEqual(subagentTally(rows).map((t) => [t.model, t.count, t.contextTokens]), [["claude-opus-5-5", 2, 600_000], ["claude-sonnet-5-5", 1, 20_000]], "a finished one is not counted; the biggest context first");
});

// --- through the chat engine, with a fake Claude that spawns a subagent

function spawningQuery(opts: { finish: boolean }) {
  const stopped: string[] = [];
  const fn = ({ prompt }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike => {
    async function* run(): AsyncGenerator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "s" } as unknown as SDKMessage;
      for await (const _ of prompt) {
        yield { type: "assistant", uuid: "u1", parent_tool_use_id: null, message: { content: [{ type: "tool_use", id: "tool1", name: "Agent", input: { description: "Pack A", subagent_type: "general-purpose", run_in_background: true } }] } } as unknown as SDKMessage;
        yield { type: "system", subtype: "task_started", task_id: "t1", tool_use_id: "tool1", task_type: "local_agent", description: "Pack A", subagent_type: "general-purpose", is_backgrounded: true, uuid: "x", session_id: "s" } as unknown as SDKMessage;
        yield { type: "assistant", uuid: "u2", parent_tool_use_id: "tool1", message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 3, cache_read_input_tokens: 300_000, cache_creation_input_tokens: 0, output_tokens: 20 }, content: [{ type: "text", text: "inside" }] } } as unknown as SDKMessage;
        yield { type: "assistant", uuid: "u3", parent_tool_use_id: null, message: { content: [{ type: "text", text: "spawned" }] } } as unknown as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, uuid: "r", duration_ms: 1, num_turns: 1, result: "" } as unknown as SDKMessage;
        if (opts.finish) yield { type: "system", subtype: "task_notification", task_id: "t1", status: "completed", uuid: "y", session_id: "s" } as unknown as SDKMessage;
      }
    }
    const gen = run();
    return Object.assign(gen, {
      interrupt: async () => {},
      setModel: async () => {},
      setPermissionMode: async () => {},
      applyFlagSettings: async () => {},
      stopTask: async (id: string) => void stopped.push(id),
      close: () => void gen.return(undefined),
    });
  };
  return { fn, stopped };
}

function engine(opts: { finish: boolean }) {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const fake = spawningQuery(opts);
  const events: { t: string }[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fake.fn) }, (_id, e) => events.push(e));
  const chat = chats.create("w1");
  assert.ok(chat.ok);
  return { chats, fake, events, chatId: chat.value.id };
}
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "timed out");
};

test("a background subagent keeps its chat counted as working after the turn, is shown with its model and context, and can be stopped", async () => {
  const { chats, fake, events, chatId } = engine({ finish: false });
  chats.send(chatId, "go");
  await until(() => events.some((e) => e.t === "result"));
  assert.equal(events.some((e) => e.t === "text" && (e as unknown as { text: string }).text === "inside"), false, "its own messages stay out of the transcript");
  const [s] = chats.subagentsOf(chatId);
  assert.deepEqual([s.description, s.model, s.status, s.contextTokens, s.background], ["Pack A", "claude-opus-5-5", "running", 300_003, true]);
  assert.equal(chats.workingIds().length, 0, "no turn is running");
  assert.equal(chats.working(), 1, "but quitting or restarting would stop the subagent");
  assert.deepEqual(chats.busyIds(), [{ chatId, queued: false }]);
  await chats.stopSubagent(chatId, s.id);
  assert.deepEqual(fake.stopped, ["t1"], "stopped through its task");
});

test("a finished subagent no longer counts as work, but is still shown", async () => {
  const { chats, events, chatId } = engine({ finish: true });
  chats.send(chatId, "go");
  await until(() => chats.subagentsOf(chatId)[0]?.status === "completed");
  assert.ok(events.some((e) => e.t === "result"));
  assert.equal(chats.working(), 0);
  assert.equal(chats.subagentsOf(chatId).length, 1);
  assert.equal(chats.subagentsOf(chatId, Date.now() + 11 * 60_000).length, 0, "until it is long past");
});
