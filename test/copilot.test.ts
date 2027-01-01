// The Copilot adapter against a fake Copilot runtime: no network, no usage.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { copilotEnv, CopilotProvider } from "../src/main/core/agents/copilot.ts";
import { Chats } from "../src/main/core/chats.ts";
import { Store } from "../src/main/core/store.ts";
import { linkDir, tryLinkFile } from "./helpers/symlink.ts";
import { applyEvent, type ChatEvent, emptyView } from "../src/shared/chat.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-copilot-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

type Handler = (e: { type: string; data: Record<string, unknown> }) => void;

function fakeRuntime() {
  const calls = { configs: [] as any[], resumed: [] as string[], aborted: 0, modes: [] as string[], models: [] as unknown[] };
  let gate: () => void = () => {};
  class FakeSession {
    sessionId = "cp-1";
    handlers: Handler[] = [];
    config: any;
    rpc = { mode: { set: async (p: { mode: string }) => void calls.modes.push(p.mode) } };
    constructor(config: any) {
      this.config = config;
    }
    on(h: Handler) {
      this.handlers.push(h);
      return () => {};
    }
    emit(type: string, data: Record<string, unknown> = {}) {
      for (const h of this.handlers) h({ type, data });
    }
    async send({ prompt }: { prompt: string }) {
      void this.script(prompt);
      return "m";
    }
    async script(prompt: string) {
      await Promise.resolve();
      this.emit("assistant.turn_start");
      if (prompt === "slow") await new Promise<void>((r) => (gate = r));
      if (prompt === "run" || prompt === "write" || prompt === "write outside") {
        const req =
          prompt === "run"
            ? { kind: "shell", fullCommandText: "ls -la", intention: "List files", canOfferSessionApproval: true }
            : { kind: "write", fileName: prompt === "write" ? join(tmp, "a.txt") : "/etc/hosts", intention: "Edit", canOfferSessionApproval: false };
        const r = await this.config.onPermissionRequest(req, { sessionId: this.sessionId });
        this.emit("tool.execution_start", { toolCallId: `t-${prompt}`, toolName: req.kind, arguments: { x: 1 } });
        this.emit("tool.execution_complete", {
          toolCallId: `t-${prompt}`,
          success: r.kind !== "reject",
          result: { content: r.kind },
        });
      }
      if (prompt.startsWith("req ")) {
        const r = await this.config.onPermissionRequest(JSON.parse(prompt.slice(4)), { sessionId: this.sessionId });
        this.emit("assistant.message", { messageId: `r-${prompt}`, content: `decided ${r.kind}` });
        this.emit("session.idle", {});
        return;
      }
      if (prompt === "ask") {
        const a = await this.config.onUserInputRequest({ question: "Colour?", choices: ["Red", "Blue"] }, { sessionId: this.sessionId });
        this.emit("assistant.message", { messageId: "q", content: `answer=${a.answer} free=${a.wasFreeform}` });
      }
      this.emit("assistant.message_delta", { messageId: "m1", deltaContent: "Hel" });
      this.emit("assistant.message_delta", { messageId: "m1", deltaContent: "lo" });
      this.emit("assistant.message", { messageId: "m1", content: `Hello, you said ${prompt}` });
      this.emit("session.idle", {});
    }
    async abort() {
      calls.aborted++;
      gate();
    }
    async setModel(m: string, o: unknown) {
      calls.models.push([m, o]);
    }
    async disconnect() {}
  }
  const client = {
    start: async () => {},
    stop: async () => [],
    getAuthStatus: async () => ({ isAuthenticated: true, login: "me", authType: "gh-cli" }),
    listModels: async () => [
      { id: "gpt-x", name: "GPT X", supportedReasoningEfforts: ["low", "high"], policy: { state: "enabled" }, capabilities: {} },
      { id: "off", name: "Off", policy: { state: "disabled" }, capabilities: {} },
    ],
    createSession: async (config: any) => (calls.configs.push(config), new FakeSession(config)),
    resumeSession: async (id: string, config: any) => (calls.resumed.push(id), calls.configs.push(config), new FakeSession(config)),
  };
  return { client, calls, release: () => gate() };
}

function setup(mode: "default" | "acceptEdits" = "default") {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [{ id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }],
  }));
  const rt = fakeRuntime();
  const provider = new CopilotProvider(() => rt.client as never, () => ({ tools: [{ name: "superconductor_x" } as never], instructions: "NOTE" }));
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { copilot: provider }, (_id, e) => events.push(e));
  const c = chats.create("w1", "copilot");
  assert.ok(c.ok);
  void chats.configure(c.value.id, { mode });
  return { store, chats, rt, provider, events, chatId: c.value.id };
}

const view = (events: ChatEvent[]) => events.reduce(applyEvent, emptyView());
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 400 && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "timed out");
};
const texts = (events: ChatEvent[]) => view(events).items.flatMap((i) => (i.kind === "text" ? [i.text] : []));

test("a Copilot chat streams, finishes a turn and keeps its session id", async () => {
  const { store, chats, rt, events, chatId } = setup();
  chats.send(chatId, "hi");
  await until(() => events.some((e) => e.t === "result"));
  assert.ok(events.some((e) => e.t === "draft" && e.text === "Hello"));
  assert.deepEqual(view(events).items.map((i) => i.kind), ["user", "text", "result"]);
  assert.equal(store.get().chats[0].sessionId, "cp-1");
  const config = rt.calls.configs[0];
  assert.equal(config.workingDirectory, tmp);
  assert.equal(config.streaming, true);
  assert.deepEqual(config.systemMessage, { mode: "append", content: "NOTE" });
  assert.equal(config.tools[0].name, "superconductor_x");
  assert.equal(config.model, undefined);
});

test("shell commands ask first; 'always' approves for the session", async () => {
  const { chats, events, chatId } = setup();
  chats.send(chatId, "run");
  await until(() => view(events).items.some((i) => i.kind === "permission"));
  const p = view(events).items.find((i) => i.kind === "permission")!;
  assert.ok(p.kind === "permission" && p.tool === "Shell" && (p.input as { command: string }).command === "ls -la");
  chats.answerPermission(chatId, p.id, "always");
  await until(() => events.some((e) => e.t === "result"));
  const tool = view(events).items.find((i) => i.kind === "tool");
  assert.ok(tool?.kind === "tool" && tool.result?.content === "approve-for-session" && !tool.result.isError);
});

test("accept-edits approves writes inside the worktree without asking, but not outside it", async () => {
  const { chats, events, chatId } = setup("acceptEdits");
  chats.send(chatId, "write");
  await until(() => events.some((e) => e.t === "result"));
  assert.equal(view(events).items.filter((i) => i.kind === "permission").length, 0);
  chats.send(chatId, "write outside");
  await until(() => view(events).items.some((i) => i.kind === "permission"));
  const p = view(events).items.find((i) => i.kind === "permission")!;
  chats.answerPermission(chatId, p.id, "deny");
  await until(() => events.filter((e) => e.t === "result").length === 2);
  const tools = view(events).items.filter((i) => i.kind === "tool");
  assert.ok(tools[1]?.kind === "tool" && tools[1].result?.isError);
});

test("Copilot's questions use the question card, or a reply in the chat", async () => {
  const a = setup();
  a.chats.send(a.chatId, "ask");
  await until(() => view(a.events).items.some((i) => i.kind === "question"));
  const q = view(a.events).items.find((i) => i.kind === "question")!;
  assert.ok(q.kind === "question" && q.questions[0].options.map((o) => o.label).join() === "Red,Blue");
  a.chats.answerQuestion(a.chatId, q.id, { "Colour?": "Blue" });
  await until(() => a.events.some((e) => e.t === "result"));
  assert.ok(texts(a.events).includes("answer=Blue free=false"));

  const b = setup();
  b.chats.send(b.chatId, "ask");
  await until(() => view(b.events).items.some((i) => i.kind === "question"));
  b.chats.send(b.chatId, "green please");
  await until(() => b.events.some((e) => e.t === "result"));
  assert.ok(texts(b.events).includes("answer=green please free=true"));
});

test("stop aborts the turn; the next session resumes by id", async () => {
  const { store, chats, rt, events, chatId } = setup();
  chats.send(chatId, "slow");
  await until(() => view(events).running && rt.calls.configs.length === 1);
  await chats.interrupt(chatId);
  await until(() => events.some((e) => e.t === "result"));
  assert.equal(rt.calls.aborted, 1);
  const r = view(events).items.find((i) => i.kind === "result");
  assert.ok(r?.kind === "result" && !r.ok && r.error === "Interrupted");

  chats.stopAll();
  const again = new Chats(store, join(tmp, `${Math.random()}`), { copilot: new CopilotProvider(() => rt.client as never) }, () => {});
  again.send(chatId, "hi");
  await until(() => rt.calls.resumed.length === 1);
  assert.deepEqual(rt.calls.resumed, ["cp-1"]);
  again.stopAll();
});

test("models come from the plan, without disabled ones; effort only where supported", async () => {
  const { chats, rt, chatId } = setup();
  const models = await chats.models("copilot");
  assert.deepEqual(models.map((m) => m.value), ["default", "gpt-x"]);
  chats.send(chatId, "hi");
  await until(() => rt.calls.configs.length === 1);
  await chats.configure(chatId, { model: "gpt-x", effort: "high" });
  assert.deepEqual(rt.calls.models.at(-1), ["gpt-x", { reasoningEffort: "high" }]);
  await chats.configure(chatId, { effort: "max" });
  assert.deepEqual(rt.calls.models.at(-1), ["gpt-x", { reasoningEffort: undefined }]);
  await chats.configure(chatId, { mode: "plan" });
  assert.deepEqual(rt.calls.modes, ["plan"]);
  chats.stopAll();
});

test("classic tokens are hidden from the Copilot runtime, other tokens are kept", () => {
  const env = copilotEnv({ GH_TOKEN: "ghp_x", GITHUB_TOKEN: "github_pat_y", PATH: "/bin" });
  assert.deepEqual(env, { GITHUB_TOKEN: "github_pat_y", PATH: "/bin", SUPERCONDUCTOR: "1" }, "and marked as Superconductor's");
});

test("an audition decides Copilot's requests itself: reads inside its run folder only, nothing else, whatever the mode", async (t) => {
  const run = join(tmp, "audition-run");
  mkdirSync(join(run, "api"), { recursive: true });
  writeFileSync(join(run, "api", "a.ts"), "x");
  writeFileSync(join(tmp, "secret.txt"), "key");
  const fileLinked = tryLinkFile(join(tmp, "secret.txt"), join(run, "api", "link.ts"));
  if (!fileLinked) t.diagnostic("file symlinks need Developer Mode on Windows: the file-link assertion is skipped");
  linkDir(tmp, join(run, "api", "up"));
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({
    ...s,
    features: [{ id: "a1", kind: "chat", name: "finse", folder: run, createdAt: "", archived: false, port: 41000, repos: [], auditionFor: {} as never }],
  }));
  const rt = fakeRuntime();
  const provider = new CopilotProvider(() => rt.client as never, () => ({ tools: [], instructions: "" }));
  const events: ChatEvent[] = [];
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { copilot: provider }, (_id, e) => events.push(e));
  const c = chats.create("a1", "copilot", undefined, { audition: true });
  assert.ok(c.ok);
  await chats.configure(c.value.id, { mode: "bypassPermissions" });
  assert.equal(store.get().chats[0].mode, "default", "an audition keeps asking");
  const ask = async (req: object) => {
    const before = events.filter((e) => e.t === "result").length;
    chats.send(c.value.id, `req ${JSON.stringify(req)}`);
    await until(() => events.filter((e) => e.t === "result").length > before);
    return texts(events).at(-1);
  };
  assert.equal(await ask({ kind: "read", path: join(run, "api", "a.ts"), intention: "read" }), "decided approve-once");
  assert.equal(await ask({ kind: "read", path: join(tmp, "secret.txt"), intention: "read" }), "decided reject");
  if (fileLinked) assert.equal(await ask({ kind: "read", path: join(run, "api", "link.ts"), intention: "read" }), "decided reject", "a symlink out of the checkout");
  assert.equal(await ask({ kind: "read", path: join(run, "api", "up", "secret.txt"), intention: "read" }), "decided reject", "a folder link out of the checkout");
  assert.equal(await ask({ kind: "write", fileName: join(run, "api", "a.ts"), intention: "edit", canOfferSessionApproval: false }), "decided reject");
  assert.equal(await ask({ kind: "shell", fullCommandText: "cat ~/.aws/credentials", intention: "run", canOfferSessionApproval: true }), "decided reject");
  assert.equal(view(events).items.filter((i) => i.kind === "permission").length, 0, "nobody is asked");
});

test("a Copilot session that cannot be resumed starts a new one, and the chat says the earlier conversation is gone", async () => {
  const { store, chats, rt, events, chatId } = setup();
  store.update((s) => ({ ...s, chats: s.chats.map((c) => ({ ...c, sessionId: "cp-old" })) }));
  rt.client.resumeSession = async () => {
    throw new Error("Session not found: cp-old");
  };
  chats.send(chatId, "hi");
  await until(() => events.some((e) => e.t === "result"));
  assert.equal(rt.calls.configs.length, 1, "a new session was created");
  assert.equal(store.get().chats[0].sessionId, "cp-1");
  const error = view(chats.events(chatId)).items.find((i) => i.kind === "error");
  assert.ok(error?.kind === "error");
  assert.equal(error.text, "Could not resume the earlier Copilot session (Session not found: cp-old); this is a new session without the conversation so far.");
  chats.stopAll();
});

test("the adapter tells its host why a resume failed", async () => {
  const rt = fakeRuntime();
  rt.client.resumeSession = async () => {
    throw new Error("gone");
  };
  const reasons: string[] = [];
  const provider = new CopilotProvider(() => rt.client as never, () => ({ tools: [], instructions: "" }));
  const host = { sessionId: () => {}, resumeFailed: (r: string) => reasons.push(r) } as never;
  const session = provider.start({ id: "c", featureId: "w1", agent: "copilot", title: "t", model: "default", effort: "high", mode: "default", createdAt: "", sessionId: "cp-old" }, { id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] }, host);
  await until(() => reasons.length === 1);
  assert.deepEqual(reasons, ["gone"]);
  assert.equal(rt.calls.configs.length, 1, "created instead");
  session.close();
});

test("Copilot's one-shot answer adds up what its model calls used: tokens only, no money", async () => {
  const rt = fakeRuntime();
  const create = rt.client.createSession;
  const deleted: string[] = [];
  let calls = 2;
  Object.assign(rt.client, {
    createSession: async (config: unknown) => {
      const s = await create(config);
      return Object.assign(s, {
        sendAndWait: async () => {
          for (let i = 0; i < calls; i++) s.emit("assistant.usage", { model: "gpt-x", inputTokens: 100, outputTokens: 10, cacheReadTokens: 5, cost: 3 });
          return { data: { content: "Words." } };
        },
      });
    },
    deleteSession: async (id: string) => void deleted.push(id),
  });
  const provider = new CopilotProvider(() => rt.client as never);
  const used: unknown[] = [];
  assert.equal(await provider.ask("q", tmp, (u) => used.push(u)), "Words.");
  const tokens = { input: 200, output: 20, cacheRead: 10, cacheWrite: 0 };
  assert.deepEqual([...used], [{ tokens, models: { "gpt-x": { tokens } } }]);
  assert.equal(await provider.ask("q", tmp), "Words.", "without a listener as before");
  calls = 0;
  assert.equal(await provider.ask("q", tmp, (u) => used.push(u)), "Words.");
  assert.equal(used.length, 1, "nothing reported, nothing told");
  assert.equal(deleted.length, 3);
});

test("in someone else's taken-over branch, Copilot runs none of its .github/hooks; in your own it runs them as before", async () => {
  const rt = fakeRuntime();
  const provider = new CopilotProvider(() => rt.client as never, () => ({ tools: [], instructions: "" }));
  const host = { sessionId: () => {} } as never;
  const repo = (byOther: boolean) => ({ name: "app", source: join(tmp, "main"), path: join(tmp, "wt"), branch: "their-fix", baseRef: "origin/main", setup: "none" as const, adopted: { pr: 7, author: "someone", ...(byOther ? { byOther: true } : {}) } });
  for (const byOther of [true, false]) {
    const session = provider.start(
      { id: `c${byOther}`, featureId: "w1", agent: "copilot", repo: "app", title: "t", model: "default", effort: "high", mode: "default", createdAt: "" },
      { id: "w1", name: "finse", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [repo(byOther)] },
      host,
    );
    await until(() => rt.calls.configs.length === (byOther ? 1 : 2));
    session.close();
  }
  assert.equal(rt.calls.configs[0].enableFileHooks, false);
  assert.equal(rt.calls.configs[0].workingDirectory, join(tmp, "wt"));
  assert.equal("enableFileHooks" in rt.calls.configs[1], false, "your own branch: the runtime's default");
});
