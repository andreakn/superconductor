// Chats against a fake SDK query(), so no Claude usage and no network.
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { applyEvent, type ChatEvent, type ChatItem, emptyView } from "../src/shared/chat.ts";
import { budgetOption, ClaudeProvider, type QueryLike } from "../src/main/core/agents/claude.ts";
import { localTarget } from "../src/main/core/agents/local.ts";
import { Chats } from "../src/main/core/chats.ts";
import { initLog } from "../src/main/core/log.ts";
import { addUsage, type TurnUsage } from "../src/shared/linernotes.ts";
import { Store } from "../src/main/core/store.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-chats-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** Replies to each message; "use tool" asks for permission to run Bash first; "slow" waits for release(). */
function fakeQuery() {
  const calls: { options: Options; interrupted: number; model?: string; priorities: (string | undefined)[]; starts: number } = { options: {}, interrupted: 0, priorities: [], starts: 0 };
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const fn = ({ prompt, options }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike => {
    calls.options = options;
    calls.starts++;
    async function* run(): AsyncGenerator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "sess-1" } as SDKMessage;
      let n = 0;
      for await (const msg of prompt) {
        const text = String(msg.message.content);
        calls.priorities.push(msg.priority);
        n++;
        if (text === "slow") await gate;
        if (text === "crash") throw new Error("boom");
        // The usage limit, as Claude Code reports it: a rejection with its reset (unix seconds), a reply marked rate_limit, a failed result.
        if (text === "limit") {
          yield { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1_798_000_000, rateLimitType: "five_hour" }, uuid: "rl", session_id: "sess-1" } as unknown as SDKMessage;
          yield { type: "assistant", uuid: `l${n}`, parent_tool_use_id: null, error: "rate_limit", message: { content: [{ type: "text", text: "You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)" }] } } as unknown as SDKMessage;
          yield { type: "result", subtype: "success", is_error: true, uuid: `r${n}`, duration_ms: 5, num_turns: 1, result: "You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)" } as unknown as SDKMessage;
          continue;
        }
        yield {
          type: "stream_event",
          parent_tool_use_id: null,
          event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        } as SDKMessage;
        yield {
          type: "stream_event",
          parent_tool_use_id: null,
          event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } },
        } as SDKMessage;
        if (text === "ask") {
          const decision = await options.canUseTool!(
            "AskUserQuestion",
            { questions: [{ question: "Which colour?", header: "Colour", multiSelect: false, options: [{ label: "Red", description: "" }, { label: "Blue", description: "" }] }] },
            { signal: new AbortController().signal, toolUseID: "q1" } as never,
          );
          const answer = decision?.behavior === "allow" ? JSON.stringify(decision.updatedInput?.answers) : decision?.message;
          yield {
            type: "assistant",
            uuid: `q${n}`,
            parent_tool_use_id: null,
            message: { content: [{ type: "text", text: `answer: ${answer}` }] },
          } as SDKMessage;
        }
        if (text === "use tool") {
          const decision = await options.canUseTool!("Bash", { command: "ls" }, {
            signal: new AbortController().signal,
            toolUseID: "tu1",
          } as never);
          yield {
            type: "assistant",
            uuid: `a${n}`,
            parent_tool_use_id: null,
            message: { content: [{ type: "tool_use", id: "tu1", name: "Bash", input: { command: "ls" } }] },
          } as SDKMessage;
          yield {
            type: "user",
            parent_tool_use_id: null,
            message: {
              role: "user",
              content: [{ type: "tool_result", tool_use_id: "tu1", content: decision?.behavior ?? "deny", is_error: decision?.behavior !== "allow" }],
            },
          } as SDKMessage;
        }
        yield {
          type: "assistant",
          uuid: `b${n}`,
          parent_tool_use_id: null,
          message: { content: [{ type: "text", text: `Hello, you said ${text}` }] },
        } as SDKMessage;
        yield {
          type: "result",
          subtype: "success",
          is_error: false,
          uuid: `r${n}`,
          duration_ms: 10,
          num_turns: 1,
          result: "",
          // The session's running totals (the SDK's are cumulative), for the message "cost".
          ...(text === "cost" ? { total_cost_usd: 0.5 * n, modelUsage: { opus: { inputTokens: 100 * n, outputTokens: 10 * n, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.5 * n } } } : {}),
        } as unknown as SDKMessage;
      }
    }
    const gen = run();
    return Object.assign(gen, {
      interrupt: async () => void calls.interrupted++,
      setModel: async (m?: string) => void (calls.model = m),
      setPermissionMode: async () => {},
      applyFlagSettings: async () => {},
      close: () => void gen.return(undefined),
    });
  };
  return { fn, calls, release: () => release() };
}

function setup() {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }],
  }));
  const fake = fakeQuery();
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fake.fn) }, (_id, e) => events.push(e));
  const chat = chats.create("w1");
  assert.ok(chat.ok);
  return { store, chats, fake, events, chatId: chat.value.id };
}

const view = (events: ChatEvent[]) => events.reduce(applyEvent, emptyView());
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "timed out");
};

test("a message streams a draft, then the full reply, and saves the session id", async () => {
  const { store, chats, fake, events, chatId } = setup();
  chats.send(chatId, "hi");
  await until(() => !view(events).running && events.some((e) => e.t === "result"));
  assert.ok(events.some((e) => e.t === "draft" && e.text === "Hel"));
  const v = view(events);
  assert.deepEqual(v.items.map((i) => i.kind), ["user", "text", "result"]);
  assert.equal(v.draft, undefined);
  const chat = store.get().chats[0];
  assert.equal(chat.sessionId, "sess-1");
  assert.equal(chat.title, "hi");
  assert.equal(fake.calls.options.cwd, tmp);
  assert.equal(fake.calls.options.permissionMode, "bypassPermissions", "new chats start in the configured mode");
});

test("forgetSessions: the feature's sessions end and their ids are forgotten, so the next message starts a new session; the transcript stays", async () => {
  const { store, chats, fake, events, chatId } = setup();
  chats.send(chatId, "hi");
  await until(() => !view(events).running && events.some((e) => e.t === "result"));
  assert.equal(store.get().chats[0].sessionId, "sess-1");
  chats.forgetSessions("w1");
  assert.equal(store.get().chats[0].sessionId, undefined);
  assert.equal(chats.working(), 0);
  assert.deepEqual(
    view(chats.events(chatId)).items.map((i) => i.kind),
    ["user", "text", "result"],
  );
  chats.send(chatId, "again");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(fake.calls.options.resume, undefined, "a fresh session, not a resumed one");
});

test("a note is shown and kept as the user's message but never reaches the agent", async () => {
  const { chats, fake, events, chatId } = setup();
  assert.ok(chats.note(chatId, "The settings page\n\n(posted on the issue)").ok);
  assert.ok(chats.note(chatId, "  ").ok, "empty: nothing to note");
  assert.equal(chats.note("nope", "x").ok, false);
  const items = view(chats.events(chatId)).items;
  assert.deepEqual(items.map((i) => i.kind), ["user"]);
  assert.equal((items[0] as { text: string }).text, "The settings page\n\n(posted on the issue)");
  assert.deepEqual(view(events).items.map((i) => i.kind), ["user"]);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(fake.calls.options, {}, "no session started");
  assert.deepEqual(fake.calls.priorities, []);
  assert.equal(chats.state(chatId).running, false);
});

test("the transcript is saved and replays to the same items", async () => {
  const { chats, events, chatId } = setup();
  chats.send(chatId, "hi");
  await until(() => events.some((e) => e.t === "result"));
  assert.deepEqual(view(chats.events(chatId)).items, view(events).items);
});

test("messages sent while a turn runs are queued and sent after it", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  await until(() => view(events).queued.length === 1);
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 2);
  const texts = view(events).items.filter((i) => i.kind === "text").map((i) => (i as { text: string }).text);
  assert.deepEqual(texts, ["Hello, you said slow", "Hello, you said second"]);
  assert.deepEqual(view(events).queued, []);
});

test("restartAfterTurn ends a busy session once its turn is over, and its queued messages start the next one", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  await until(() => view(events).queued.length === 1);
  chats.restartAfterTurn(chatId);
  assert.ok(chats.state(chatId).running, "the turn carries on");
  assert.equal(fake.calls.starts, 1);
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(fake.calls.starts, 2, "the queued message went to a fresh session");
  // Raw events: the fake numbers each session's replies from 1, so the view would merge the two.
  const texts = events.filter((e) => e.t === "text").map((e) => (e as { text: string }).text);
  assert.deepEqual(texts, ["Hello, you said slow", "Hello, you said second"]);
  assert.deepEqual(view(events).queued, []);
});

test("restartAfterTurn keeps queued messages in the transcript, with the error, when the fresh session cannot start", async () => {
  const { store, chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  chats.send(chatId, "third");
  await until(() => view(events).queued.length === 2);
  chats.restartAfterTurn(chatId);
  store.update((s) => ({ ...s, features: s.features.map((f) => ({ ...f, archived: true })) }));
  fake.release();
  await until(() => events.some((e) => e.t === "error"));
  assert.equal(fake.calls.starts, 1, "no fresh session");
  const items = view(chats.events(chatId)).items;
  const users = items.filter((i) => i.kind === "user").map((i) => (i as { text: string }).text);
  assert.deepEqual(users, ["slow", "second", "third"]);
  const error = items.at(-1) as { kind: string; text: string };
  assert.equal(error.kind, "error");
  assert.match(error.text, /messages above did not reach the agent: the session could not restart \(This feature is archived\.\)/);
  assert.deepEqual(view(events).queued, []);
  assert.ok(!view(events).running);
});

test("a session that ends with messages queued keeps them in the transcript, with the error (a fresh session failing after a restart)", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "crash");
  chats.send(chatId, "third");
  await until(() => view(events).queued.length === 2);
  chats.restartAfterTurn(chatId);
  fake.release();
  // The fresh session takes "crash", queues "third", then fails after start returned.
  await until(() => events.filter((e) => e.t === "error").length === 2);
  assert.equal(fake.calls.starts, 2);
  const items = view(chats.events(chatId)).items;
  const users = items.filter((i) => i.kind === "user").map((i) => (i as { text: string }).text);
  assert.deepEqual(users, ["slow", "crash", "third"]);
  const last = items.at(-1) as { kind: string; text: string };
  assert.equal(last.kind, "error");
  assert.equal(last.text, "The message above did not reach the agent: the session ended first.");
  assert.deepEqual(view(events).queued, []);
  assert.ok(!view(events).running);
});

test("restartAfterTurn ends an idle session at once; the next message starts a fresh one", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.restartAfterTurn(chatId);
  assert.equal(fake.calls.starts, 0, "no session: nothing to end");
  chats.send(chatId, "hi");
  await until(() => events.some((e) => e.t === "result"));
  chats.restartAfterTurn(chatId);
  chats.send(chatId, "again");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(fake.calls.starts, 2);
});

test("a queued message can be cancelled without touching the turn or the rest of the queue", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  chats.send(chatId, "third");
  await until(() => view(events).queued.length === 2);
  // Stale cancels (the queue moved on before the click arrived) do nothing.
  chats.cancelQueued(chatId, 0, "third");
  chats.cancelQueued(chatId, 5, "second");
  chats.cancelQueued("no-such-chat", 0, "second");
  assert.deepEqual(view(events).queued, ["second", "third"]);
  chats.cancelQueued(chatId, 0, "second");
  assert.deepEqual(view(events).queued, ["third"]);
  assert.ok(view(events).running);
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 2);
  const texts = view(events).items.filter((i) => i.kind === "text").map((i) => (i as { text: string }).text);
  assert.deepEqual(texts, ["Hello, you said slow", "Hello, you said third"]);
  assert.ok(!view(chats.events(chatId)).items.some((i) => i.kind === "user" && i.text === "second"));
  assert.deepEqual(view(events).queued, []);
});

test("a queued message can steer the running turn instead of waiting for it", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  chats.send(chatId, "third");
  await until(() => view(events).queued.length === 2);
  chats.steerQueued(chatId, 0, "third"); // stale: does nothing
  chats.steerQueued(chatId, 1, "third");
  assert.deepEqual(view(events).queued, ["second"]);
  assert.ok(view(chats.events(chatId)).items.some((i) => i.kind === "user" && i.text === "third"));
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 3);
  const texts = view(events).items.filter((i) => i.kind === "text").map((i) => (i as { text: string }).text);
  assert.deepEqual(texts, ["Hello, you said slow", "Hello, you said third", "Hello, you said second"]);
  assert.deepEqual(fake.calls.priorities, [undefined, "next", undefined]);
  await until(() => !view(events).running);
});

test("a tool waits for the user's answer", async () => {
  const { chats, events, chatId } = setup();
  chats.send(chatId, "use tool");
  await until(() => view(events).items.some((i) => i.kind === "permission"));
  const p = view(events).items.find((i) => i.kind === "permission")!;
  chats.answerPermission(chatId, p.id, "deny");
  await until(() => events.some((e) => e.t === "result"));
  const v = view(events);
  assert.equal(v.items.find((i) => i.kind === "permission" && i.answer === false)?.id, p.id);
  const tool = v.items.find((i) => i.kind === "tool");
  assert.ok(tool?.kind === "tool" && tool.result?.isError);
});

test("stop interrupts, drops the queue and denies open questions", async () => {
  const { chats, fake, events, chatId } = setup();
  chats.send(chatId, "use tool");
  await until(() => view(events).items.some((i) => i.kind === "permission"));
  chats.send(chatId, "queued");
  await chats.interrupt(chatId);
  assert.equal(fake.calls.interrupted, 1);
  assert.deepEqual(view(events).queued, []);
  assert.ok(view(events).items.some((i) => i.kind === "permission" && i.answer === false));
});

test("settings follow into the live session and into the next chat", async () => {
  const { store, chats, fake, events, chatId } = setup();
  chats.send(chatId, "hi");
  await until(() => events.some((e) => e.t === "result"));
  await chats.configure(chatId, { model: "sonnet", mode: "plan" });
  assert.equal(fake.calls.model, "sonnet");
  const next = chats.create("w1");
  assert.ok(next.ok);
  assert.equal(next.value.model, "sonnet");
  assert.equal(next.value.mode, "bypassPermissions", "the mode comes from the setting, not the last chat");
  assert.equal(store.get().chats.length, 2);
});

const texts = (events: ChatEvent[]) => view(events).items.flatMap((i) => (i.kind === "text" ? [i.text] : []));

test("Claude's questions wait for the user's choice and pass the answers on", async () => {
  const { chats, events, chatId } = setup();
  chats.send(chatId, "ask");
  await until(() => view(events).items.some((i) => i.kind === "question"));
  const q = view(events).items.find((i) => i.kind === "question")!;
  chats.answerQuestion(chatId, q.id, { "Which colour?": "Blue" });
  await until(() => events.some((e) => e.t === "result"));
  assert.ok(texts(events).includes(`answer: {"Which colour?":"Blue"}`));
  const answered = view(events).items.find((i) => i.kind === "question");
  assert.ok(answered?.kind === "question" && answered.answered && answered.answers?.["Which colour?"] === "Blue");
});

test("replying in the chat while Claude asks answers the question in words", async () => {
  const { chats, events, chatId } = setup();
  chats.send(chatId, "ask");
  await until(() => view(events).items.some((i) => i.kind === "question"));
  chats.send(chatId, "green, actually");
  await until(() => events.some((e) => e.t === "result"));
  assert.ok(texts(events).some((t) => t.includes("replied instead") && t.includes("green, actually")));
  assert.deepEqual(view(events).queued, []);
  assert.equal(view(events).items.filter((i) => i.kind === "user").length, 2);
});

test("extra options reach the query", () => {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }],
  }));
  const fake = fakeQuery();
  const chats = new Chats(
    store,
    join(tmp, `${Math.random()}`),
    { claude: new ClaudeProvider(fake.fn, (_c, ws) => ({ allowedTools: [`x-${ws.name}`] })) },
    () => {},
  );
  const c = chats.create("w1");
  assert.ok(c.ok);
  chats.send(c.value.id, "hi");
  assert.deepEqual(fake.calls.options.allowedTools, ["x-finse"]);
  chats.stopAll();
});

test("slash commands: asked of a session that is closed again, cached per folder, Copilot has none", async () => {
  const { chatCommands } = await import("../src/main/core/agents/claude.ts");
  let started = 0;
  let closed = 0;
  const cwds: string[] = [];
  const fn = ({ options }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike =>
    Object.assign((async function* () {})(), {
      interrupt: async () => {},
      setModel: async () => {},
      setPermissionMode: async () => {},
      applyFlagSettings: async () => {},
      supportedCommands: async () => (
        started++,
        cwds.push(String(options.cwd)),
        [
          { name: "copilot-review", description: "Read GitHub Copilot's PR review", argumentHint: "[pr]" },
          { name: "__internal", description: "x", argumentHint: "" },
          { name: "agents", description: "(removed) Ask Claude to manage subagents", argumentHint: "" },
          { name: "compact", description: "Free up context", argumentHint: "" },
          { name: "compact", description: "a project command of the same name", argumentHint: "" },
        ]
      ),
      close: () => void closed++,
    });
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fn) }, () => {});
  const chat = chats.create("w1");
  assert.ok(chat.ok);
  const list = await chats.commands(chat.value.id);
  assert.deepEqual(list, [
    { name: "copilot-review", description: "Read GitHub Copilot's PR review", argumentHint: "[pr]" },
    { name: "compact", description: "Free up context" },
  ]);
  assert.deepEqual(cwds, [tmp], "asked where the chat works");
  assert.equal(closed, 1, "the session started only to ask is closed");
  await chats.commands(chat.value.id);
  assert.equal(started, 1, "the folder's list is cached");
  assert.deepEqual(await chats.commands("nope"), []);
  assert.deepEqual(chatCommands([]), []);
});

test("a permission request says why it asks, and what a shell command does that matters", async () => {
  const { shellEffects } = await import("../src/shared/chat.ts");
  const v = [{ t: "permission", id: "p", tool: "Bash", input: { command: "x" }, reason: "Commit requires your approval." } as ChatEvent].reduce(applyEvent, emptyView());
  assert.deepEqual(v.items[0], { kind: "permission", id: "p", tool: "Bash", input: { command: "x" }, reason: "Commit requires your approval." });
  // A script written to a file and run: what is inside still counts.
  const script = `cat > /tmp/cr2.sh <<'EOS'\nfor r in a b; do\ngit -C $r commit -q -am "fix"\ngit -C $r push -q\ngh api "repos/o/$r/pulls/1/comments/2/replies" -f body="done"\ndone\nEOS\nbash /tmp/cr2.sh`;
  assert.deepEqual(shellEffects(script), ["commits", "pushes", "posts to GitHub"]);
  assert.deepEqual(shellEffects("git -c core.pager=cat log --oneline && git status && gh pr view 3 && gh api repos/o/r/pulls/1"), [], "reading is fine");
  assert.deepEqual(shellEffects("git reset --hard origin/main; rm -rf build"), ["discards changes", "deletes files"]);
  assert.deepEqual(shellEffects("gh pr create --fill && kubectl rollout restart deploy/x"), ["changes a PR", "changes a cluster"]);
});

test("a continued chat shows the earlier conversation, with anything left open closed, above a marker", async () => {
  const { store, chats, chatId } = setup();
  chats.importHistory(
    chatId,
    [
      { t: "user", id: "u1", text: "Add a toggle", at: "2026-10-30T09:00:00Z" },
      { t: "text", id: "t1", text: "Done." },
      { t: "permission", id: "p1", tool: "Bash", input: { command: "git push" } },
    ],
    { name: "oslo", archivedAt: "2026-11-01T10:00:00Z", history: "history/01-gift-receipts.md" },
  );
  const v = view(chats.events(chatId));
  assert.deepEqual(v.items.map((i) => i.kind), ["user", "text", "permission", "continued"]);
  assert.equal((v.items[2] as { answer?: boolean }).answer, false, "the open request is closed");
  assert.deepEqual(v.items[3], { kind: "continued", id: (v.items[3] as { id: string }).id, from: "oslo", archivedAt: "2026-11-01T10:00:00Z", history: "history/01-gift-receipts.md" });
  chats.rename(chatId, "Gift receipts");
  assert.equal(store.get().chats.find((c) => c.id === chatId)?.title, "Gift receipts");
});

test("how chatty: answers and what needs the user always; notes, thinking and tools as chosen, summed up per finished turn", async () => {
  const { visibleItems, currentActivity, SHOW_ALL } = await import("../src/shared/chat.ts");
  const items = [
    { kind: "user", id: "u1", text: "Fix the test" },
    { kind: "thinking", id: "th1", text: "hmm" },
    { kind: "text", id: "t1", text: "Let me look." },
    { kind: "tool", id: "x1", name: "Bash", input: { command: "npm test" } },
    { kind: "permission", id: "p1", tool: "Bash", input: {}, answer: true },
    { kind: "text", id: "t2", text: "Fixed: the date was off by one." },
    { kind: "result", id: "r1", ok: true, durationMs: 1, turns: 1 },
    { kind: "user", id: "u2", text: "And the docs?" },
    { kind: "text", id: "t3", text: "Looking…" },
    { kind: "tool", id: "x2", name: "Read", input: { file_path: "/w/README.md" } },
  ] as ChatItem[];
  const ids = (xs: { id: string; kind: string }[]) => xs.map((x) => (x.kind === "hidden" ? `hidden(${JSON.stringify(x)})` : x.id));
  assert.equal(visibleItems(items, true, SHOW_ALL), items, "everything: as it was");
  const quiet = { notes: false, thinking: false, tools: false };
  assert.deepEqual(ids(visibleItems(items, true, quiet)), [
    "u1",
    "p1",
    `hidden(${JSON.stringify({ kind: "hidden", id: "user:u1", turn: "user:u1", notes: 1, thinking: 1, tools: 1 })})`,
    "t2",
    "r1",
    "u2",
  ], "the running turn hides its steps without a line; the working indicator tells");
  assert.deepEqual(
    ids(visibleItems(items, false, quiet)).slice(-3),
    ["u2", `hidden(${JSON.stringify({ kind: "hidden", id: "user:u2", turn: "user:u2", notes: 0, thinking: 0, tools: 1 })})`, "t3"],
    "once it ends, its last message is its answer",
  );
  assert.deepEqual(ids(visibleItems(items, true, { notes: false, thinking: true, tools: true })).slice(0, 4), ["u1", "th1", "x1", "p1"]);
  assert.deepEqual(ids(visibleItems(items, true, quiet, new Set(["user:u1"]))).slice(0, 7), ["u1", "th1", "t1", "x1", "p1", "t2", "r1"], "an opened turn shows all");
  assert.equal(currentActivity(items)?.id, "x2");
  assert.equal(currentActivity(items.slice(0, 8)), undefined, "a new turn has done nothing yet");
});

test("Claude sessions are marked as Superconductor's (SUPERCONDUCTOR=1, the feature, the repo) for the user's hooks", async () => {
  const fake = fakeQuery();
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [{ name: "web", source: tmp, path: tmp, branch: "b", baseRef: "main", setup: "none" }] }] }));
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fake.fn) }, () => {});
  const chat = chats.create("w1", undefined, "web");
  assert.ok(chat.ok);
  chats.send(chat.value.id, "hi");
  await new Promise((r) => setTimeout(r, 20));
  const env = fake.calls.options.env as Record<string, string>;
  assert.equal(env.SUPERCONDUCTOR, "1");
  assert.equal(env.DEVTOOLS_FEATURE, "finse");
  assert.equal(env.DEVTOOLS_REPO, "web");
  // Windows spells it "Path": process.env does not mind the case, a copied object does.
  const path = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH")!;
  assert.equal(env[path], process.env[path], "the rest of the environment is kept");
});

test("a notification says what it is about: the question, what approval is for, how the turn ended", async () => {
  const { noticeBody } = await import("../src/shared/chat.ts");
  assert.equal(
    noticeBody({ t: "question", id: "q", questions: [{ question: "Which currency should the receipt use?", header: "", options: [], multiSelect: false }] }),
    "Which currency should the receipt use?",
  );
  assert.equal(
    noticeBody({ t: "permission", id: "p", tool: "Bash", input: { command: "git push", description: "Push the fix" }, reason: "Commit requires your approval." }),
    "Wants to use Bash: Push the fix. Commit requires your approval.",
  );
  assert.equal(noticeBody({ t: "permission", id: "p", tool: "mcp__superconductor__AddTodo", input: {} }), "Wants to use AddTodo");
  assert.equal(noticeBody({ t: "result", id: "r", ok: true, durationMs: 1, turns: 1 }, "Fixed: the date was off by one.\n\nDetails…"), "Fixed: the date was off by one.");
  assert.equal(noticeBody({ t: "result", id: "r", ok: false, durationMs: 1, turns: 1, error: "Credit balance too low" }), "Stopped: Credit balance too low");
});

test("a feature's agent profile decides the model and effort its new chats start on: the conductor's and the repos'", async () => {
  const { DEFAULT_PROFILES, profileModel } = await import("../src/shared/chat.ts");
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [
      { id: "hard", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [{ name: "web", source: tmp, path: tmp, branch: "b", baseRef: "main", setup: "none" }], profile: "hard" },
      { id: "plain", name: "voss", folder: tmp, createdAt: "", archived: false, port: 41100, repos: [] },
    ],
  }));
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fakeQuery().fn) }, () => {}, () => ({
    agent: "claude",
    mode: "bypassPermissions",
    model: (f, agent, repo) => profileModel(DEFAULT_PROFILES, f.profile, agent, repo),
  }));
  const central = chats.create("hard");
  const repo = chats.create("hard", "claude", "web");
  assert.ok(central.ok && repo.ok);
  assert.deepEqual([central.value.model, central.value.effort], ["opus", "high"], "the conductor");
  assert.deepEqual([repo.value.model, repo.value.effort], ["sonnet", "high"], "a repo chat");
  const plain = chats.create("plain");
  assert.ok(plain.ok);
  assert.deepEqual([plain.value.model, plain.value.effort], ["default", "high"], "no profile: never another feature's last chat, the agent's default");
  await chats.configure(plain.value.id, { model: "haiku", effort: "low" });
  const again = chats.create("plain", "claude", undefined);
  assert.ok(again.ok);
  assert.deepEqual([again.value.model, again.value.effort], ["haiku", "low"], "no profile: as this feature's own last chat");
  assert.equal(profileModel(DEFAULT_PROFILES, "hard", "copilot"), undefined, "a provider the profile says nothing about: its default");
  assert.equal(profileModel(DEFAULT_PROFILES, "gone", "claude"), undefined);
});

test("the default profile: the setting's while it exists, else the first", async () => {
  const { DEFAULT_PROFILES, defaultProfileName } = await import("../src/shared/chat.ts");
  assert.equal(defaultProfileName(DEFAULT_PROFILES, "hard"), "hard");
  assert.equal(defaultProfileName(DEFAULT_PROFILES, undefined), "easy");
  assert.equal(defaultProfileName(DEFAULT_PROFILES, "gone"), "easy");
  assert.equal(defaultProfileName([], "hard"), undefined);
});

test("a local LLM source is an agent of its own: Claude Code on that server, with its model for everything", async () => {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const fake = fakeQuery();
  const target = localTarget({ id: "gpu", name: "Ollama (gpu)", baseUrl: "http://gpu.local:11434/v1", defaultModel: "qwen3-coder:30b" }, () => undefined, (async () => new Response(JSON.stringify({ data: [] }))) as typeof fetch);
  const local = new ClaudeProvider(fake.fn, () => ({}), target);
  const chats = new Chats(store, join(tmp, `${Math.random()}`), (agent) => (agent === "local:gpu" ? local : undefined), () => {});
  assert.ok(!chats.create("w1", "local:other").ok, "a source that is not configured is not available");
  const chat = chats.create("w1", "local:gpu");
  assert.ok(chat.ok);
  chats.send(chat.value.id, "hi");
  await until(() => Boolean(fake.calls.options.env));
  const env = fake.calls.options.env as Record<string, string>;
  assert.equal(env.ANTHROPIC_BASE_URL, "http://gpu.local:11434", "Anthropic's API is at the server's root, not under /v1");
  assert.equal(env.ANTHROPIC_DEFAULT_HAIKU_MODEL, "qwen3-coder:30b", "background calls use the local model too");
  assert.equal(env.ANTHROPIC_API_KEY, "", "never the user's Anthropic key");
  assert.equal(fake.calls.options.model, "qwen3-coder:30b");
  assert.equal(fake.calls.options.thinking, undefined, "no Claude-only options");
  fake.release();
});

test("MCP servers that need signing in are offered; signing in opens the agent's page and clears once it is signed in", async () => {
  const signedIn = new Set<string>();
  const asked: string[] = [];
  const fn = ({ prompt }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike => {
    async function* run(): AsyncGenerator<SDKMessage> {
      yield {
        type: "system",
        subtype: "init",
        session_id: "sess-mcp",
        mcp_servers: [
          { name: "clickstack", status: "needs-auth" },
          { name: "superconductor", status: "connected" },
        ],
      } as SDKMessage;
      for await (const _ of prompt) yield { type: "result", subtype: "success", is_error: false, uuid: "r", duration_ms: 1, num_turns: 1, result: "" } as unknown as SDKMessage;
    }
    const gen = run();
    return Object.assign(gen, {
      interrupt: async () => {},
      setModel: async () => {},
      setPermissionMode: async () => {},
      applyFlagSettings: async () => {},
      close: () => void gen.return(undefined),
      mcpAuthenticate: async (name: string) => {
        asked.push(name);
        return { authUrl: `https://auth.example/${name}`, requiresUserAction: true, callbackExpected: true };
      },
      mcpServerStatus: async () => [{ name: "clickstack", status: signedIn.has("clickstack") ? "connected" : "needs-auth" }],
    });
  };
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fn) }, (_id, e) => events.push(e));
  const chat = chats.create("w1");
  assert.ok(chat.ok);
  chats.send(chat.value.id, "hi");
  await until(() => Boolean(view(events).mcpAuth?.length));
  assert.deepEqual(view(events).mcpAuth, [{ name: "clickstack" }]);
  // Reopening the chat shows it too.
  assert.deepEqual(chats.events(chat.value.id).reduce(applyEvent, emptyView()).mcpAuth, [{ name: "clickstack" }]);

  const r = await chats.mcpSignIn(chat.value.id, "clickstack");
  assert.deepEqual(r, { ok: true, value: { url: "https://auth.example/clickstack" } });
  assert.deepEqual(asked, ["clickstack"]);
  assert.deepEqual(view(events).mcpAuth, [{ name: "clickstack", waiting: true }]);

  // The browser sign-in finishes (Claude Code hears it on localhost): the strip clears on the next check.
  signedIn.add("clickstack");
  await new Promise((r) => setTimeout(r, 2200));
  await until(() => view(events).mcpAuth?.length === 0);
  assert.deepEqual(view(events).mcpAuth, []);
  chats.stopAll();
});

test("signing in to an MCP server needs a running session", async () => {
  const { chats, chatId } = setup();
  const r = await chats.mcpSignIn(chatId, "clickstack");
  assert.equal(r.ok, false);
});

test("a Coda run answers its own requests: reading and Superconductor's tools, nothing else", async () => {
  const { codaAnswer } = await import("../src/main/core/chats.ts");
  for (const t of ["Read", "Grep", "Glob", "mcp__superconductor__RecordLesson", "superconductor_list_lessons"]) assert.equal(codaAnswer(t), "allow", t);
  for (const t of ["Bash", "Write", "Edit", "Shell", "Fetch", "mcp__github__create_issue"]) assert.equal(codaAnswer(t), "deny", t);
});

test("working counts the chats with a turn running or messages queued (an update when idle waits for none)", async () => {
  const { chats, fake, events, chatId } = setup();
  assert.equal(chats.working(), 0);
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  assert.equal(chats.working(), 1);
  fake.release();
  await until(() => !view(events).running && events.some((e) => e.t === "result"));
  assert.equal(chats.working(), 0, "a finished turn no longer counts, though its session stays open");
});

test("a chat's usage is kept as its turns end (and read from its transcript once), for a wish's cost", async () => {
  const { chats, events, chatId } = setup();
  assert.deepEqual(chats.usageOf(chatId), {}, "nothing yet");
  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  assert.equal(chats.usageOf(chatId).costUsd, 0.5);
  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  const u = chats.usageOf(chatId);
  assert.equal(u.costUsd, 1, "each turn adds only its own share of the session's running total");
  assert.deepEqual(u.tokens, { input: 200, output: 20, cacheRead: 0, cacheWrite: 0 });
  assert.equal(chats.usageSoFar(chatId).costUsd, 1, "the transcript says the same");
});

test("a wish's budget that is left caps the session (maxBudgetUsd); none, no cap", async () => {
  const a = setup();
  a.chats.send(a.chatId, "hi");
  await until(() => a.events.some((e) => e.t === "result"));
  assert.equal(a.fake.calls.options.maxBudgetUsd, undefined);
  const b = setup();
  b.chats.budgetFor = (featureId) => (featureId === "w1" ? 2.345 : undefined);
  b.chats.send(b.chatId, "hi");
  await until(() => b.events.some((e) => e.t === "result"));
  assert.equal(b.fake.calls.options.maxBudgetUsd, 2.35, "to the cent");
  assert.equal(budgetOption(0).maxBudgetUsd, 0.01, "a spent budget stops the session at once, never means no cap");
});

/** state() and usage as they were derived before the summary: a replay of the whole transcript (plus the live status). */
function replayed(events: ChatEvent[]) {
  const v = view(events);
  const texts = v.items.filter((i) => i.kind === "text");
  let usage: TurnUsage = {};
  for (const e of events) {
    if (e.t === "continued") usage = {};
    else if (e.t === "result") usage = addUsage(usage, { ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}), ...(e.tokens ? { tokens: e.tokens } : {}), ...(e.models ? { models: e.models } : {}) });
  }
  return {
    state: {
      running: v.running,
      waiting: v.items.some((i) => (i.kind === "permission" && i.answer === undefined) || (i.kind === "question" && !i.answered)),
      lastText: (texts.at(-1) as { text: string } | undefined)?.text,
      turns: v.items.filter((i) => i.kind === "user").length,
    },
    usage,
  };
}

test("a transcript cut off mid-line still opens: the torn line is skipped and logged, and the next event is a line of its own", () => {
  const { chats, chatId } = setup();
  const logDir = mkdtempSync(join(tmp, "log-"));
  initLog(logDir);
  const file = chats.file(chatId);
  mkdirSync(dirname(file), { recursive: true });
  const lines = [
    { t: "user", id: "u1", text: "hi", at: "2026-12-01T10:00:00Z" },
    { t: "text", id: "t1", text: "Hello" },
    { t: "permission", id: "p1", tool: "Bash", input: { command: "ls" } },
    { t: "result", id: "r1", ok: true, durationMs: 5, turns: 1, costUsd: 0.25 },
  ];
  writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n{"t":"text","id":"t2","te`);
  assert.deepEqual(chats.events(chatId).map((e) => e.t), ["user", "text", "permission", "result"]);
  assert.deepEqual(chats.state(chatId), { running: false, waiting: true, lastText: "Hello", turns: 1 });
  assert.equal(chats.usageOf(chatId).costUsd, 0.25);
  assert.deepEqual(view(chats.events(chatId)).items.map((i) => i.kind), ["user", "text", "permission", "result"]);
  assert.match(readFileSync(join(logDir, "app.log"), "utf8"), new RegExp(`WARN \\[chats\\] chat ${chatId}: skipped 1 unparseable transcript line\\(s\\): line 5: `));

  assert.ok(chats.note(chatId, "after the tear").ok);
  const after = chats.events(chatId);
  assert.deepEqual(after.map((e) => e.t), ["user", "text", "permission", "result", "user"]);
  assert.equal((after.at(-1) as { text: string }).text, "after the tear");
  assert.equal(chats.state(chatId).turns, 2);
  const raw = readFileSync(file, "utf8").split("\n");
  assert.equal(raw.at(-1), "", "the file ends in a newline again");
  assert.equal(raw.at(-3), '{"t":"text","id":"t2","te', "the torn line stays as it was, on its own");
  assert.doesNotThrow(() => JSON.parse(raw.at(-2)!));
});

test("the kept summary answers state() and usage as a replay of the transcript does, after every step and an append from outside", async () => {
  const { store, chats, events, chatId } = setup();
  const dataDir = dirname(dirname(chats.file(chatId)));
  const check = (step: string) => {
    const want = replayed(chats.events(chatId));
    // When the live session last showed a sign of life is not in the transcript: only the live engine knows it.
    const { lastEventAt: _live, ...state } = chats.state(chatId);
    assert.deepEqual(state, want.state, `state after ${step}`);
    assert.deepEqual(chats.usageOf(chatId), want.usage, `usage after ${step}`);
    // A fresh engine reads the transcript from scratch (no live session: nothing running).
    const fresh = new Chats(store, dataDir, {}, () => {});
    assert.deepEqual(fresh.state(chatId), { ...want.state, running: false }, `a fresh read after ${step}`);
    assert.deepEqual(fresh.usageOf(chatId), want.usage, `a fresh read's usage after ${step}`);
  };
  check("nothing");
  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  check("a turn with usage");

  chats.send(chatId, "use tool");
  await until(() => view(events).items.some((i) => i.kind === "permission"));
  assert.ok(chats.state(chatId).waiting && chats.state(chatId).running);
  check("an open permission");
  chats.answerPermission(chatId, view(events).items.find((i) => i.kind === "permission")!.id, "allow");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  check("the permission answered");

  chats.send(chatId, "ask");
  await until(() => view(events).items.some((i) => i.kind === "question"));
  check("an open question");
  chats.answerQuestion(chatId, view(events).items.find((i) => i.kind === "question")!.id, { "Which colour?": "Red" });
  await until(() => events.filter((e) => e.t === "result").length === 3);
  check("the question answered");

  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 4);
  check("a second turn with usage");
  assert.ok((chats.usageOf(chatId).costUsd ?? 0) > 0.5, "the second turn added its share");

  // importHistory writes its lines itself, then records the marker: usage starts over.
  chats.importHistory(chatId, [{ t: "question", id: "q-old", questions: [] }], { name: "oslo", archivedAt: "2026-11-01T10:00:00Z" });
  check("a continued chat");
  assert.deepEqual(chats.usageOf(chatId), {});

  // Written from outside (a hand-written transcript, another writer): picked up by its size.
  appendFileSync(chats.file(chatId), `${JSON.stringify({ t: "permission", id: "p-ext", tool: "Bash", input: {} })}\n${JSON.stringify({ t: "text", id: "t-ext", text: "from outside" })}\n${JSON.stringify({ t: "result", id: "r-ext", ok: true, durationMs: 1, turns: 1, costUsd: 2 })}\n`);
  assert.deepEqual({ ...chats.state(chatId), lastEventAt: undefined }, { running: false, waiting: true, lastText: "from outside", turns: 4, lastEventAt: undefined });
  assert.equal(chats.usageOf(chatId).costUsd, 2);
  check("an append from outside");
});

test("the summary is read from the transcript once: a file changed behind its back at the same size is not read again", () => {
  const { chats, chatId } = setup();
  chats.note(chatId, "aaaa");
  assert.equal(chats.state(chatId).turns, 1);
  const file = chats.file(chatId);
  // Same bytes count, but no longer a user message: a re-read would count no turns.
  writeFileSync(file, readFileSync(file, "utf8").replace('"t":"user"', '"t":"xxxx"'));
  assert.equal(chats.state(chatId).turns, 1, "kept, not re-read");
  appendFileSync(file, "\n");
  assert.equal(chats.state(chatId).turns, 0, "a new size: read again");
});

test("a turn the usage limit stops is kept on the chat with its reset, the resumer is told, and the next message clears it", async () => {
  const { store, chats, events, chatId } = setup();
  const told: string[] = [];
  chats.onQuotaStop = (id) => told.push(id);
  chats.send(chatId, "limit");
  await until(() => events.some((e) => e.t === "result"));
  const result = events.find((e) => e.t === "result");
  assert.ok(result && result.t === "result");
  assert.equal(result.ok, false);
  assert.deepEqual(result.quota, { resetsAt: new Date(1_798_000_000_000).toISOString() }, "the SDK's reset time (seconds) wins over the text");
  const stop = store.get().chats[0].quotaStop;
  assert.equal(stop?.resetsAt, new Date(1_798_000_000_000).toISOString());
  assert.ok(stop?.at);
  assert.deepEqual(told, [chatId]);
  assert.equal(chats.state(chatId).quota, true);
  // Anything sent to it resumes it: it no longer waits on the limit.
  chats.send(chatId, "hi");
  assert.equal(store.get().chats[0].quotaStop, undefined);
  assert.equal(chats.state(chatId).quota, undefined);
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(store.get().chats[0].quotaStop, undefined, "a good turn leaves no stop");
});

test("an ordinary failed turn is no quota stop", async () => {
  const { quotaOf } = await import("../src/main/core/agents/claude.ts");
  assert.equal(quotaOf(undefined, "API Error: 500 Internal server error"), undefined);
  assert.equal(quotaOf(undefined, undefined), undefined);
  assert.deepEqual(quotaOf({ resetsAt: 5 }, "anything"), { resetsAt: 5 });
  assert.deepEqual(quotaOf({}, "Claude stopped."), {}, "marked by the SDK, with no time said");
  const now = Date.parse("2026-12-19T21:58:45Z");
  assert.deepEqual(quotaOf(undefined, "You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)", now), { resetsAt: Date.parse("2026-12-20T02:30:00Z") }, "the time read from the words");
});

/** A chat whose Chats can be built again on the same store and folder (a restart). */
function restartable() {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const dataDir = join(tmp, `${Math.random()}`);
  const boot = () => {
    const fake = fakeQuery();
    const events: ChatEvent[] = [];
    const chats = new Chats(store, dataDir, { claude: new ClaudeProvider(fake.fn) }, (_id, e) => events.push(e));
    return { chats, fake, events };
  };
  const first = boot();
  const chat = first.chats.create("w1");
  assert.ok(chat.ok);
  const pendingFile = join(dataDir, "chats", "pending.json");
  const pending = () => {
    try {
      return JSON.parse(readFileSync(pendingFile, "utf8")) as { queued: Record<string, { text: string; by: string }[]>; handovers: { chatId: string }[] };
    } catch {
      return undefined;
    }
  };
  return { store, dataDir, boot, ...first, chatId: chat.value.id, pending };
}

test("quitting mid-turn leaves a failed result saying the turn was cut short; the chat is not running after", async () => {
  const { chats, events, chatId, boot } = restartable();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.quitAll();
  assert.equal(chats.state(chatId).running, false);
  const again = boot().chats;
  const last = view(again.events(chatId)).items.at(-1);
  assert.ok(last?.kind === "result" && !last.ok, "a failed result ends the transcript");
  assert.match(last.error ?? "", /cut short: Superconductor quit mid-turn/);
  assert.equal(again.state(chatId).running, false);
  assert.ok(!view(again.events(chatId)).running);
});

test("messages queued at quit are kept in pending.json and sent in order after the restart, resuming the session", async () => {
  const { chats, events, chatId, boot, pending } = restartable();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "slow", "you");
  chats.send(chatId, "second");
  await until(() => view(events).queued.length === 2);
  assert.deepEqual(pending()?.queued[chatId], [{ text: "slow", by: "you" }, { text: "second", by: "superconductor" }]);
  chats.quitAll();
  assert.deepEqual(pending()?.queued[chatId]?.map((q) => q.text), ["slow", "second"], "quitting keeps the queue");

  const next = boot();
  const restored = next.chats.restorePending();
  assert.deepEqual(restored.sent, [chatId]);
  await until(() => next.fake.calls.starts === 1 && view(next.events).running);
  assert.equal(next.fake.calls.options.resume, "sess-1", "the first resumes the old session");
  assert.deepEqual(view(next.events).queued, ["second"], "the rest queue behind it");
  assert.deepEqual(pending()?.queued[chatId], [{ text: "second", by: "superconductor" }], "only what is queued again is kept");
  next.fake.release();
  await until(() => next.events.filter((e) => e.t === "result").length === 2);
  assert.equal(pending(), undefined, "nothing pending: no file");
  const users = next.chats.events(chatId).flatMap((e) => (e.t === "user" ? [[e.text, e.by]] : []));
  assert.deepEqual(users.slice(-2), [["slow", "you"], ["second", "superconductor"]]);
  next.chats.stopAll();
});

test("a queue kept for a chat whose feature was archived meanwhile is shown as undelivered, with why", async () => {
  const { store, chats, events, chatId, boot, pending } = restartable();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  chats.send(chatId, "third");
  chats.quitAll();
  store.update((s) => ({ ...s, features: s.features.map((f) => ({ ...f, archived: true })) }));
  const next = boot();
  next.chats.restorePending();
  assert.equal(next.fake.calls.starts, 0);
  const items = view(next.chats.events(chatId)).items;
  const users = items.filter((i) => i.kind === "user").map((i) => (i as { text: string }).text);
  assert.deepEqual(users.slice(-2), ["second", "third"]);
  const error = items.at(-1);
  assert.ok(error?.kind === "error");
  assert.match(error.text, /messages above did not reach the agent: Superconductor quit before they were sent, and the chat can no longer be resumed \(This feature is archived\)/);
  assert.equal(pending(), undefined);
});

test("cancelling a queued message and interrupting keep pending.json up to date", async () => {
  const { chats, fake, events, chatId, pending } = restartable();
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  chats.send(chatId, "second");
  chats.send(chatId, "third");
  assert.deepEqual(pending()?.queued[chatId]?.map((q) => q.text), ["second", "third"]);
  chats.cancelQueued(chatId, 0, "second");
  assert.deepEqual(pending()?.queued[chatId]?.map((q) => q.text), ["third"]);
  await chats.interrupt(chatId);
  assert.equal(pending(), undefined, "an interrupt drops the queue, and its entry");
  chats.send(chatId, "fourth");
  assert.ok(pending()?.queued[chatId]);
  chats.stop(chatId);
  assert.equal(pending(), undefined, "stopping a chat (archive, close) drops its entry");
  fake.release();
});

test("open hand-overs are kept in pending.json beside the queues and handed back after a restart", async () => {
  const { chats, chatId, boot, pending } = restartable();
  const { Handovers } = await import("../src/main/core/handovers.ts");
  const handovers = new Handovers((open) => chats.saveHandovers(open));
  await handovers.track({ chatId, featureId: "w1", repo: "api", path: join(tmp, "not-a-repo"), branch: "feature/x", what: "fix failing CI on PR #7" });
  assert.deepEqual(pending()?.handovers.map((h) => h.chatId), [chatId]);
  chats.quitAll();
  handovers.finish(chatId); // after the quit nothing is written
  assert.deepEqual(pending()?.handovers.map((h) => h.chatId), [chatId]);

  const next = boot();
  const { handovers: open } = next.chats.restorePending();
  assert.deepEqual(open.map((h) => [h.chatId, h.what, h.head]), [[chatId, "fix failing CI on PR #7", ""]]);
  assert.equal(pending(), undefined, "cleared once read");
  const again = new Handovers((list) => next.chats.saveHandovers(list));
  again.load(open);
  assert.deepEqual(pending()?.handovers.map((h) => h.chatId), [chatId], "kept again until it is reported");
  again.finish(chatId);
  assert.equal(pending(), undefined);
});

test("state() says when the live session last showed a sign of life, and the agent turns its replies took are summed", async () => {
  const { chats, events, chatId } = setup();
  assert.equal(chats.state(chatId).lastEventAt, undefined, "no live session: no time");
  const before = Date.now();
  chats.send(chatId, "hi");
  assert.ok((chats.state(chatId).lastEventAt ?? 0) >= before, "a turn starting is one");
  await until(() => !view(events).running && events.some((e) => e.t === "result"));
  const after = chats.state(chatId).lastEventAt ?? 0;
  assert.ok(after >= before && after <= Date.now());
  assert.equal(chats.agentTurnsOf(chatId), 1, "Claude's num_turns");
  chats.send(chatId, "again");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(chats.agentTurnsOf(chatId), 2);
});

/** A feature whose one repo is a real git worktree (a plain repo here), for checkpoints. */
function gitSetup() {
  const repo = mkdtempSync(join(tmp, "repo-"));
  const sh = (...args: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...args], { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();
  sh("init", "-q", "-b", "main");
  writeFileSync(join(repo, "a.txt"), "a0\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "first");
  const folder = mkdtempSync(join(tmp, "feature-"));
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [{ id: "w1", name: "finse", folder, createdAt: "", archived: false, port: 41000, repos: [{ name: "web", source: repo, path: repo, branch: "main", baseRef: "main", setup: "none" }] }],
  }));
  const fake = fakeQuery();
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(fake.fn) }, (_id, e) => events.push(e));
  const chat = chats.create("w1");
  assert.ok(chat.ok);
  return { store, chats, fake, events, chatId: chat.value.id, repo, folder, sh };
}

test("checkpoints: one before the first message and one after each turn, on hidden refs, mapped to the transcript", async () => {
  const { chats, events, chatId, sh } = gitSetup();
  chats.send(chatId, "first message\nmore");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  chats.send(chatId, "second");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  await chats.settled(chatId);
  const saved = chats.events(chatId).filter((e) => e.t !== "status");
  assert.deepEqual(
    saved.map((e) => (e.t === "checkpoint" ? `cp${e.n}` : e.t)),
    ["cp0", "user", "text", "result", "cp1", "user", "text", "result", "cp2"],
  );
  assert.deepEqual(sh("for-each-ref", "--format=%(refname)", `refs/devtools/turns/${chatId}/`).split("\n").sort(), [0, 1, 2].map((n) => `refs/devtools/turns/${chatId}/${n}`));
  assert.equal(sh("branch", "--list"), "* main", "no branch made");
  const turns = await chats.turns(chatId);
  assert.deepEqual(
    turns.map((t) => [t.n, t.text, t.repos]),
    [
      [0, undefined, ["web"]],
      [1, "first message", ["web"]],
      [2, "second", ["web"]],
    ],
  );
});

test("truncateAfter keeps the events up to the turn and drops the rest; the summary follows", async () => {
  const { chats, events, chatId } = gitSetup();
  chats.send(chatId, "one");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  chats.send(chatId, "two");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  const cp1 = chats.events(chatId).find((e) => e.t === "checkpoint" && e.n === 1)!;
  assert.ok(chats.truncateAfter(chatId, (cp1 as { id: string }).id));
  assert.deepEqual(
    chats.events(chatId).map((e) => (e.t === "checkpoint" ? `cp${e.n}` : e.t)),
    ["cp0", "user", "text", "result", "cp1", "status"],
  );
  assert.equal(chats.state(chatId).turns, 1);
  assert.equal(chats.truncateAfter(chatId, "no-such-event"), null);
});

test("rewind: the worktree goes back to the turn, the transcript is cut there, later turns go, and the next message starts a fresh session", async () => {
  const { store, chats, fake, events, chatId, repo, folder, sh } = gitSetup();
  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  await chats.settled(chatId);
  // The agent's second turn changes things (here by hand: the fake agent writes nothing).
  writeFileSync(join(repo, "a.txt"), "a2\n");
  writeFileSync(join(repo, "later.txt"), "l\n");
  chats.send(chatId, "two");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  await chats.settled(chatId);
  assert.equal(store.get().chats[0].sessionId, "sess-1");

  const r = await chats.rewind(chatId, 1);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), "a0\n");
  assert.equal(sh("status", "--porcelain"), "");
  assert.deepEqual(
    chats
      .events(chatId)
      .filter((e) => e.t !== "status")
      .map((e) => (e.t === "checkpoint" ? `cp${e.n}` : e.t === "continued" ? `${e.t}:${e.how}:${e.turn}` : e.t)),
    ["cp0", "user", "text", "result", "cp1", "continued:rewind:1"],
  );
  assert.deepEqual(
    sh("for-each-ref", "--format=%(refname)", `refs/devtools/turns/${chatId}/`).split("\n").sort(),
    [...[0, 1].map((n) => `refs/devtools/turns/${chatId}/${n}`), `refs/devtools/turns/${chatId}/undo`, `refs/devtools/turns/${chatId}/undo-2`],
    "later turns are parked for Undo rewind, beside the state from before it",
  );
  const chat = store.get().chats[0];
  assert.equal(chat.sessionId, undefined, "the session id is dropped");
  assert.equal(chat.history, r.value.history);
  assert.match(readFileSync(join(folder, r.value.history), "utf8"), /## You[\s\S]*cost/);
  assert.equal(chats.state(chatId).turns, 1);
  assert.equal(chats.usageOf(chatId).costUsd, 0.5, "the kept turn's cost still counts: a rewind is not a new start for usage");

  const starts = fake.calls.starts;
  chats.send(chatId, "three");
  await until(() => events.filter((e) => e.t === "result").length === 3);
  await chats.settled(chatId);
  assert.equal(fake.calls.starts, starts + 1, "a new session");
  assert.equal(fake.calls.options.resume, undefined, "not a resumed one");
  assert.deepEqual((await chats.turns(chatId)).map((t) => t.n), [0, 1, 2], "the next turn is turn 2 again");
  assert.equal(store.get().chats[0].rewound, undefined, "the next message gives up the undo");
  await until(() => !sh("for-each-ref", "--format=%(refname)", `refs/devtools/turns/${chatId}/`).includes("undo"));
  assert.equal((await chats.undoRewind(chatId)).ok, false, "nothing to undo any more");
});

test("undo rewind: the worktree, its later turns, the whole transcript and the session come back, until the next message", async () => {
  const { store, chats, fake, events, chatId, repo, folder, sh } = gitSetup();
  chats.send(chatId, "cost");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  await chats.settled(chatId);
  writeFileSync(join(repo, "a.txt"), "a2\n");
  writeFileSync(join(repo, "later.txt"), "l\n");
  chats.send(chatId, "two");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  await chats.settled(chatId);
  // Work after the last turn, not yet in any checkpoint: an undo must bring it back too.
  writeFileSync(join(repo, "after.txt"), "unsaved\n");
  const transcript = () => chats.events(chatId).filter((e) => e.t !== "status").map((e) => (e.t === "checkpoint" ? `cp${e.n}` : e.t === "continued" ? `${e.t}:${e.how}` : e.t));
  const before = transcript();

  const r = await chats.rewind(chatId, 1);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), "a0\n");
  assert.equal(existsSync(join(repo, "after.txt")), false);
  assert.deepEqual(store.get().chats[0].rewound?.repos, ["web"]);

  const u = await chats.undoRewind(chatId);
  assert.ok(u.ok, u.ok ? "" : u.error);
  assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), "a2\n");
  assert.equal(readFileSync(join(repo, "later.txt"), "utf8"), "l\n");
  assert.equal(readFileSync(join(repo, "after.txt"), "utf8"), "unsaved\n", "what came after the last turn too");
  assert.deepEqual(transcript(), before, "the transcript as it was, without the rewind's marker");
  assert.equal(chats.state(chatId).turns, 2);
  assert.deepEqual((await chats.turns(chatId)).map((t) => t.n), [0, 1, 2], "its later turn is saved again");
  assert.equal(sh("for-each-ref", "--format=%(refname)", `refs/devtools/turns/${chatId}/`).includes("undo"), false, "nothing of the undo is left");
  const chat = store.get().chats[0];
  assert.equal(chat.sessionId, "sess-1", "its session is back");
  assert.equal(chat.rewound, undefined);
  assert.equal(chat.history, undefined, "the rewind's history is gone");
  assert.equal(existsSync(join(folder, r.value.history)), false);

  chats.send(chatId, "three");
  await until(() => events.filter((e) => e.t === "result").length === 3);
  assert.equal(fake.calls.options.resume, "sess-1", "the next message resumes the session it had");
});

test("undo rewind is refused once the worktree changed after the rewind, and leaves everything as it is", async () => {
  const { store, chats, events, chatId, repo } = gitSetup();
  chats.send(chatId, "one");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  await chats.settled(chatId);
  writeFileSync(join(repo, "a.txt"), "a2\n");
  chats.send(chatId, "two");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  await chats.settled(chatId);
  assert.ok((await chats.rewind(chatId, 1)).ok);
  writeFileSync(join(repo, "mine.txt"), "made by hand\n");
  const u = await chats.undoRewind(chatId);
  assert.equal(u.ok, false);
  assert.match(u.ok ? "" : u.error, /web: files changed since the rewind/);
  assert.equal(readFileSync(join(repo, "mine.txt"), "utf8"), "made by hand\n");
  assert.ok(store.get().chats[0].rewound, "it can still be undone once that change is gone");
});

test("rewind is refused while an agent in the feature is working", async () => {
  const { chats, fake, events, chatId } = gitSetup();
  chats.send(chatId, "one");
  await until(() => events.filter((e) => e.t === "result").length === 1);
  chats.send(chatId, "slow");
  await until(() => chats.state(chatId).running);
  const r = await chats.rewind(chatId, 1);
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.error, /Agents are working/);
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal((await chats.rewind(chatId, 7)).ok, false, "no such turn");
});

test("one of Superconductor's own tools can ask in a chat, whatever its mode; without a session, or once stopped, it is a no", async () => {
  const { chats, events, chatId } = setup();
  const ask = { tool: "Push", input: { description: "d", details: "x" }, reason: "why", once: true };
  assert.equal(await chats.askPermission(chatId, ask), "deny", "no session yet");
  chats.send(chatId, "slow");
  const cards = () => view(events).items.filter((i) => i.kind === "permission");
  const first = chats.askPermission(chatId, ask);
  assert.deepEqual(cards().map((i) => i.kind === "permission" && [i.tool, i.reason, i.once, i.answer]), [["Push", "why", true, undefined]]);
  assert.equal(chats.state(chatId).waiting, true);
  chats.answerPermission(chatId, cards()[0].id, "allow");
  assert.equal(await first, "allow");
  const gone = new AbortController();
  const second = chats.askPermission(chatId, ask, gone.signal);
  gone.abort();
  assert.equal(await second, "deny", "the agent gave up on the call");
  const third = chats.askPermission(chatId, ask);
  await chats.interrupt(chatId);
  assert.equal(await third, "deny", "the turn was stopped");
  assert.equal(chats.state(chatId).waiting, false);
});

test("a chat the usage limit stopped carries on with the other agent: a new session pointed at its history, on that agent's default model", async () => {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  const folder = join(tmp, `switch-${Math.random()}`);
  mkdirSync(folder, { recursive: true });
  store.update((s) => ({ ...s, features: [{ id: "w1", name: "finse", folder, createdAt: "", archived: false, port: 41000, repos: [] }] }));
  const claude = fakeQuery();
  const copilot = fakeQuery();
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(claude.fn), copilot: new ClaudeProvider(copilot.fn) }, (_id, e) => events.push(e));
  const made = chats.create("w1", "claude");
  assert.ok(made.ok);
  const chatId = made.value.id;
  chats.configure(chatId, { model: "opus" });
  chats.send(chatId, "limit");
  await until(() => events.some((e) => e.t === "result") && !view(events).running);
  assert.ok(store.get().chats[0].quotaStop);
  assert.equal(chats.continueWith(chatId, "claude").ok, false, "not to the agent it has");
  assert.equal(chats.continueWith("nope", "copilot").ok, false);

  const r = chats.continueWith(chatId, "copilot");
  assert.ok(r.ok, !r.ok ? r.error : "");
  const chat = store.get().chats[0];
  assert.equal(chat.agent, "copilot");
  assert.equal(chat.model, "default", "the other agent's default, not Claude's model");
  assert.equal(chat.quotaStop, undefined);
  assert.equal(chat.history, r.value.history);
  assert.match(readFileSync(join(folder, r.value.history), "utf8"), /limit/);
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.equal(copilot.calls.starts, 1, "the new agent's session");
  assert.equal(copilot.calls.options.resume, undefined, "a fresh session, not Claude's");
  const items = view(chats.events(chatId)).items;
  const marker = items.find((i) => i.kind === "continued");
  assert.ok(marker && marker.kind === "continued" && marker.how === "switch" && marker.agent === "claude");
  const carry = items.findLast((i) => i.kind === "user");
  assert.ok(carry && carry.kind === "user" && carry.text.includes(r.value.history) && carry.text.startsWith("Claude stopped at its usage limit"));

  // Its own turns before the switch are still this feature's usage.
  const { keepsOwnPast } = await import("../src/shared/chat.ts");
  assert.ok(keepsOwnPast("switch") && keepsOwnPast("rewind") && !keepsOwnPast("fork") && !keepsOwnPast(undefined));
});

test("a cue reaches a working chat only: into its turn, never starting one of its own", async () => {
  const { chats, fake, events, chatId } = setup();
  assert.equal(chats.cue(chatId, "heads-up"), false, "an idle chat is not woken");
  assert.equal(fake.calls.starts, 0);
  chats.send(chatId, "slow");
  await until(() => view(events).running);
  assert.equal(chats.cue(chatId, "heads-up"), true);
  assert.ok(view(chats.events(chatId)).items.some((i) => i.kind === "user" && i.text === "heads-up"));
  fake.release();
  await until(() => events.filter((e) => e.t === "result").length === 2);
  assert.deepEqual(fake.calls.priorities, [undefined, "next"], "steered into the running turn");
  await until(() => !view(events).running);
  assert.equal(chats.cue(chatId, "again"), false);
});
