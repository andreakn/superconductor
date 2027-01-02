// The ACP adapter against an ACP agent in this process (the SDK's own agent side): no program, no network, no usage.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { agent as acpAgentApp, type AgentApp, methods, type RequestPermissionRequest } from "@agentclientprotocol/sdk";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AcpProvider, answersItself, contentText, describePermission, modelOptionsOf, permissionOutcome, spawnArgs } from "../src/main/core/agents/acp.ts";
import type { AgentHost, PermissionAnswer } from "../src/main/core/agents/types.ts";
import { serveMcp, tokenMatches } from "../src/main/core/mcphttp.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { Feature } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-acp-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const feature: Feature = { id: "f1", name: "song", folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] };
const chat = (extra: Partial<Chat> = {}): Chat => ({ id: "c1", featureId: "f1", agent: "acp:fake", title: "t", model: "default", effort: "high", mode: "default", createdAt: "", ...extra });
const spec = { id: "fake", name: "Fake", command: "fake-agent", args: ["acp"] };
const bridge = { command: "node", args: ["mcpbridge.js"], env: { ELECTRON_RUN_AS_NODE: "1" } };
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 300 && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "timed out");
};

type Seen = { news: unknown[]; prompts: string[]; loads: string[]; cancels: number; mcp: unknown[]; models: string[] };

/** An agent that greets, calls a tool (asking first), streams its answer and reports a cost. */
function fakeAgent(caps: Record<string, unknown> = {}, opts: { ask?: boolean; slow?: boolean } = {}): { app: AgentApp; seen: Seen; release: () => void } {
  const seen: Seen = { news: [], prompts: [], loads: [], cancels: 0, mcp: [], models: [] };
  let release = () => {};
  const models = { id: "model", name: "Model", category: "model", type: "select" as const, currentValue: "big", options: [{ group: "main", name: "Main", options: [{ value: "big", name: "Big" }] }, { group: "cheap", name: "Cheap", options: [{ value: "small", name: "Small" }] }] };
  const app = acpAgentApp({ name: "fake" })
    .onRequest(methods.agent.initialize, () => ({ protocolVersion: 1, agentCapabilities: caps }))
    .onRequest(methods.agent.session.new, ({ params }) => {
      seen.mcp.push(params.mcpServers);
      return { sessionId: "s1", configOptions: [models] };
    })
    .onRequest(methods.agent.session.load, async ({ params, client }) => {
      seen.loads.push(params.sessionId);
      // The replay of the conversation so far: not news.
      await client.notify(methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "old" } } });
      return {};
    })
    .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
      seen.models.push(String(params.value));
      return { configOptions: [{ ...models, currentValue: String(params.value) }] };
    })
    .onNotification(methods.agent.session.cancel, () => {
      seen.cancels++;
      release();
    })
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      const text = params.prompt.map((b) => (b.type === "text" ? b.text : "")).join("");
      seen.prompts.push(text);
      const say = (update: Record<string, unknown>) => client.notify(methods.client.session.update, { sessionId: params.sessionId, update } as never);
      if (opts.slow) {
        await new Promise<void>((r) => (release = r));
        return { stopReason: "cancelled" as const };
      }
      await say({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Hmm" } });
      await say({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello " } });
      await say({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "there." } });
      await say({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Run ls", kind: "execute", status: "pending", rawInput: { command: "ls" } });
      if (opts.ask !== false) {
        const r = await client.request(methods.client.session.requestPermission, {
          sessionId: params.sessionId,
          toolCall: { toolCallId: "t1", title: "Run ls", kind: "execute", rawInput: { command: "ls" } },
          options: [
            { optionId: "yes", name: "Allow", kind: "allow_once" },
            { optionId: "always", name: "Always", kind: "allow_always" },
            { optionId: "no", name: "Reject", kind: "reject_once" },
          ],
        });
        seen.news.push(r.outcome);
      }
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed", content: [{ type: "content", content: { type: "text", text: "a.txt" } }] });
      await say({ sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: 0.25, currency: "USD" } });
      await say({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done." } });
      return { stopReason: "end_turn" as const };
    });
  return { app, seen, release: () => release() };
}

function recorder(answer: PermissionAnswer = "allow") {
  const log: string[] = [];
  const ends: Record<string, unknown>[] = [];
  const asked: { tool: string; input: unknown }[] = [];
  let session = "";
  const resumeFailures: string[] = [];
  const host = {
    sessionId: (id: string) => void (session = id),
    draft: () => {},
    text: (_id: string, t: string) => void log.push(`text:${t}`),
    thinking: (_id: string, t: string) => void log.push(`thinking:${t}`),
    tool: (id: string, name: string) => void log.push(`tool:${id}:${name}`),
    toolResult: (id: string, c: string, e: boolean) => void log.push(`result:${id}:${c}:${e}`),
    turnEnd: (r: Record<string, unknown>) => void ends.push(r),
    ended: (e?: string) => void log.push(`ended:${e}`),
    askPermission: async (tool: string, input: unknown) => {
      asked.push({ tool, input });
      return answer;
    },
    askQuestions: async () => null,
    resumeFailed: (r: string) => void resumeFailures.push(r),
  } as unknown as AgentHost;
  return { host, log, ends, asked, session: () => session, resumeFailures };
}

const provider = (app: AgentApp, launched: { cwd?: string; env?: Record<string, string> } = {}) =>
  new AcpProvider(
    () => spec,
    () => ({ instructions: "Be brief.", tools: () => new McpServer({ name: "superconductor", version: "1" }) }),
    bridge,
    (_s, cwd, env) => {
      Object.assign(launched, { cwd, env });
      return { target: app, kill: () => {}, exited: new Promise(() => {}) };
    },
  );

test("an ACP chat: a new session, the instructions with the first message, thinking, text, a tool asked for and its result, the cost", async () => {
  const { app, seen } = fakeAgent();
  const launched: { cwd?: string; env?: Record<string, string> } = {};
  const r = recorder("allow");
  const s = provider(app, launched).start(chat(), feature, r.host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  s.send("again");
  await until(() => r.ends.length === 2);
  s.close();
  assert.equal(launched.cwd, tmp);
  assert.equal(launched.env?.SUPERCONDUCTOR, "1");
  assert.equal(r.session(), "s1");
  assert.match(seen.prompts[0], /^<instructions from Superconductor>\nBe brief\.\n<\/instructions from Superconductor>\n\nhi$/);
  assert.equal(seen.prompts[1], "again", "the instructions only once");
  assert.deepEqual(r.log.slice(0, 5), ["thinking:Hmm", "text:Hello there.", "tool:t1:Run ls", "result:t1:a.txt:false", "text:Done."]);
  assert.deepEqual(r.asked[0], { tool: "Shell", input: { command: "ls", description: "Run ls" } });
  assert.deepEqual(seen.news[0], { outcome: "selected", optionId: "yes" });
  assert.equal(r.ends[0].ok, true);
  assert.equal(r.ends[0].costUsd, 0.25);
  assert.equal(r.ends[1].costUsd, 0, "the agent reports the session's cost: each turn gets what it added");
  // No HTTP MCP: Superconductor's tools come through the stdio bridge, with the address and token in its environment.
  const [mcp] = seen.mcp[0] as { name: string; command: string; args: string[]; env: { name: string; value: string }[] }[];
  assert.equal(mcp.name, "superconductor");
  assert.equal(mcp.command, "node");
  assert.deepEqual(mcp.args, ["mcpbridge.js"]);
  assert.match(mcp.env.find((e) => e.name === "SUPERCONDUCTOR_MCP_URL")!.value, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  assert.ok(mcp.env.find((e) => e.name === "SUPERCONDUCTOR_MCP_TOKEN")!.value.length >= 40);
});

test("an agent that takes HTTP MCP and a system prompt gets Superconductor's tools by address, and the instructions as its system prompt", async () => {
  const { app, seen } = fakeAgent({ mcpCapabilities: { http: true }, sessionCapabilities: { systemPrompt: {} } }, { ask: false });
  const r = recorder();
  const s = provider(app).start(chat(), feature, r.host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  s.close();
  assert.equal(seen.prompts[0], "hi");
  const [mcp] = seen.mcp[0] as { type: string; url: string; headers: { name: string; value: string }[] }[];
  assert.equal(mcp.type, "http");
  assert.match(mcp.headers[0].value, /^Bearer .{40,}$/);
});

test("a denied request is answered with the agent's reject option; bypass answers itself; an interrupt cancels the turn", async () => {
  const denied = fakeAgent();
  const r = recorder("deny");
  const s = provider(denied.app).start(chat(), feature, r.host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  s.close();
  assert.deepEqual(denied.seen.news[0], { outcome: "selected", optionId: "no" });

  const bypass = fakeAgent();
  const r2 = recorder("deny");
  const s2 = provider(bypass.app).start(chat({ mode: "bypassPermissions" }), feature, r2.host);
  s2.send("hi");
  await until(() => r2.ends.length === 1);
  s2.close();
  assert.equal(r2.asked.length, 0);
  assert.deepEqual(bypass.seen.news[0], { outcome: "selected", optionId: "yes" });

  const slow = fakeAgent({}, { slow: true });
  const r3 = recorder();
  const s3 = provider(slow.app).start(chat(), feature, r3.host);
  s3.send("hi");
  await until(() => slow.seen.prompts.length === 1);
  await s3.interrupt();
  await until(() => r3.ends.length === 1);
  s3.close();
  assert.equal(slow.seen.cancels, 1);
  assert.deepEqual([r3.ends[0].ok, r3.ends[0].error], [false, "Interrupted"]);
});

test("resuming: loaded where the agent can (its replay is not news), else a new session and the chat is told", async () => {
  const loads = fakeAgent({ loadSession: true }, { ask: false });
  const r = recorder();
  const s = provider(loads.app).start(chat({ sessionId: "s0" }), feature, r.host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  s.close();
  assert.deepEqual(loads.seen.loads, ["s0"]);
  assert.equal(r.log.includes("text:old"), false);
  assert.equal(loads.seen.prompts[0], "hi", "a resumed session already has its instructions");

  const cannot = fakeAgent({}, { ask: false });
  const r2 = recorder();
  const s2 = provider(cannot.app).start(chat({ sessionId: "s0" }), feature, r2.host);
  s2.send("hi");
  await until(() => r2.ends.length === 1);
  s2.close();
  assert.deepEqual(r2.resumeFailures, ["Fake cannot resume a session"]);
  assert.equal(r2.session(), "s1");
});

test("the agent's models come from its model option, and a chat's model is set there", async () => {
  const { app, seen } = fakeAgent({}, { ask: false });
  const p = provider(app);
  const r = recorder();
  const s = p.start(chat({ model: "small" }), feature, r.host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  await s.configure({ model: "big" });
  s.close();
  assert.deepEqual(seen.models, ["small", "big"]);
  assert.deepEqual((await p.models()).map((m) => m.value), ["default", "big", "small"]);
});

test("the pure parts: permission answers, descriptions, tool content, models, the token check", async () => {
  const req = (kind: string, paths: string[] = []): RequestPermissionRequest => ({
    sessionId: "s",
    toolCall: { toolCallId: "t", title: "x", kind: kind as never, locations: paths.map((path) => ({ path })) },
    options: [{ optionId: "a", name: "Allow", kind: "allow_once" }],
  });
  assert.deepEqual(permissionOutcome(req("execute"), "deny"), { outcome: { outcome: "cancelled" } }, "no reject option: cancelled");
  assert.deepEqual(permissionOutcome(req("execute"), "always"), { outcome: { outcome: "selected", optionId: "a" } }, "nearest allow");
  assert.equal(answersItself(req("read", [join(tmp, "a")]), "default", feature), true);
  assert.equal(answersItself(req("read", ["/etc/hosts"]), "default", feature), false);
  assert.equal(answersItself(req("edit", [join(tmp, "a")]), "acceptEdits", feature), true);
  assert.equal(answersItself(req("edit", [join(tmp, "a")]), "default", feature), false);
  assert.equal(answersItself(req("execute"), "acceptEdits", feature), false);
  assert.equal(answersItself(req("execute"), "bypassPermissions", { ...feature, auditionFor: {} as never }), false, "an audition decides itself");
  assert.deepEqual(describePermission(req("edit", ["/x/a.ts"])).input.file_path, "/x/a.ts");
  assert.equal(contentText([{ type: "diff", path: "a.ts", newText: "b" }]), "a.ts\nb");
  assert.equal(contentText([], { ok: 1 }), '{"ok":1}');
  assert.equal(modelOptionsOf([]), undefined);
  assert.equal(tokenMatches("Bearer abc", "abc"), true);
  assert.equal(tokenMatches("Bearer abd", "abc"), false);
  assert.equal(tokenMatches(undefined, "abc"), false);
  // No shell but on Windows, where an npm shim (.cmd) only starts through it.
  assert.deepEqual(spawnArgs({ id: "o", name: "O", command: "opencode", args: ["acp"] }, "darwin"), { command: "opencode", args: ["acp"], shell: false });
  assert.deepEqual(spawnArgs({ id: "o", name: "O", command: "C:\\Tools\\codex-acp.exe" }, "win32"), { command: "C:\\Tools\\codex-acp.exe", args: [], shell: false });
  assert.deepEqual(spawnArgs({ id: "o", name: "O", command: "C:\\Program Files\\nodejs\\opencode.cmd", args: ["acp", "a b"] }, "win32"), { command: '"C:\\Program Files\\nodejs\\opencode.cmd"', args: ["acp", '"a b"'], shell: true });
});

test("the MCP endpoint serves the tools with the token only", async () => {
  const server = new McpServer({ name: "superconductor", version: "1" });
  server.registerTool("Ping", { description: "ping" }, async () => ({ content: [{ type: "text", text: "pong" }] }));
  const served = await serveMcp(server);
  try {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    assert.equal((await fetch(served.url, { method: "POST", headers, body })).status, 401);
    const ok = await fetch(served.url, { method: "POST", headers: { ...headers, authorization: `Bearer ${served.token}` }, body });
    assert.equal(ok.status, 200);
    const sid = ok.headers.get("mcp-session-id")!;
    const h2 = { ...headers, authorization: `Bearer ${served.token}`, "mcp-session-id": sid, "mcp-protocol-version": "2025-06-18" };
    await fetch(served.url, { method: "POST", headers: h2, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    const call = await fetch(served.url, { method: "POST", headers: h2, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "Ping", arguments: {} } }) });
    const json = (await call.json()) as { result: { content: { text: string }[] } };
    assert.equal(json.result.content[0].text, "pong");
  } finally {
    await served.close();
  }
});

test("the stdio bridge carries an agent's MCP calls to the endpoint and the answers back", async () => {
  const { spawn } = await import("node:child_process");
  const server = new McpServer({ name: "superconductor", version: "1" });
  server.registerTool("Ping", { description: "ping" }, async () => ({ content: [{ type: "text", text: "pong" }] }));
  const served = await serveMcp(server);
  const child = spawn(process.execPath, [join(import.meta.dirname, "../src/main/mcpbridge.ts")], {
    env: { ...process.env, SUPERCONDUCTOR_MCP_URL: served.url, SUPERCONDUCTOR_MCP_TOKEN: served.token },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines: Record<string, unknown>[] = [];
  let buf = "";
  child.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
      lines.push(JSON.parse(buf.slice(0, i)));
      buf = buf.slice(i + 1);
    }
  });
  const write = (m: unknown) => child.stdin.write(`${JSON.stringify(m)}\n`);
  try {
    write({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "agent", version: "1" } } });
    await until(() => lines.some((l) => l.id === 1));
    write({ jsonrpc: "2.0", method: "notifications/initialized" });
    write({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "Ping", arguments: {} } });
    await until(() => lines.some((l) => l.id === 2));
    const answer = lines.find((l) => l.id === 2) as { result: { content: { text: string }[] } };
    assert.equal(answer.result.content[0].text, "pong");
  } finally {
    child.kill();
    await served.close();
  }
});

test("a tool call is shown once under way, with its whole input (it may come after the first, partial one), and only once", async () => {
  const app = acpAgentApp({ name: "late" })
    .onRequest(methods.agent.initialize, () => ({ protocolVersion: 1, agentCapabilities: {} }))
    .onRequest(methods.agent.session.new, () => ({ sessionId: "s1" }))
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      const say = (update: Record<string, unknown>) => client.notify(methods.client.session.update, { sessionId: params.sessionId, update } as never);
      await say({ sessionUpdate: "tool_call", toolCallId: "t1", title: "bash", status: "pending", rawInput: { cwd: "/x" } });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "in_progress", rawInput: { command: "ls", cwd: "/x" } });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "in_progress", rawInput: { command: "ls", cwd: "/x" } });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed", rawOutput: "a.txt" });
      // One that never tells its input is still shown, by its title, when it ends.
      await say({ sessionUpdate: "tool_call", toolCallId: "t2", title: "Read a.txt", status: "pending", locations: [{ path: "/x/a.txt" }] });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t2", status: "completed" });
      return { stopReason: "end_turn" as const };
    });
  const tools: unknown[] = [];
  const r = recorder();
  const host = Object.assign(r.host, { tool: (id: string, name: string, input: unknown) => void tools.push([id, name, input]) });
  const s = provider(app).start(chat(), feature, host);
  s.send("hi");
  await until(() => r.ends.length === 1);
  s.close();
  assert.deepEqual(tools, [
    ["t1", "bash", { command: "ls", cwd: "/x" }],
    ["t2", "Read a.txt", { title: "Read a.txt", paths: ["/x/a.txt"] }],
  ]);
  assert.ok(r.log.includes("result:t1:a.txt:false"));
});
