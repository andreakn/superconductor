// An agent that speaks the Agent Client Protocol (ACP) on stdio: Copilot CLI (`copilot --acp`), OpenCode
// (`opencode acp`), Gemini CLI, Codex through its adapter, anything in the ACP registry. Superconductor is the ACP
// client: it starts the program (from Configure → Agents, `acpAgents`), opens or resumes a session in the chat's
// folder, and turns the agent's updates into the chat engine's calls. The agent owns its login; Superconductor never
// sees it. Superconductor's tools reach the agent as an MCP server (core/mcphttp.ts), by HTTP where the agent takes
// that, else through the stdio bridge (src/main/mcpbridge.ts).
import { spawn } from "node:child_process";
import { isAbsolute, relative } from "node:path";
import { Readable, Writable } from "node:stream";
import {
  type AgentApp,
  client as acpClient,
  type ClientContext,
  type ContentBlock,
  type InitializeResponse,
  type McpServer as AcpMcpServer,
  type NewSessionRequest,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionConfigOption,
  type SessionNotification,
  type Stream,
  type ToolCallContent,
} from "@agentclientprotocol/sdk";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Chat, ChatCommand, Mode, ModelOption } from "../../../shared/chat.ts";
import type { AcpAgentConfig, AcpProbe, Feature } from "../../../shared/types.ts";
import { serveMcp, type ServedMcp } from "../mcphttp.ts";
import { superconductorEnv } from "./claude.ts";
import { type AgentHost, type AgentProvider, type AgentSession, chatCwd, clip, errorText, type PermissionAnswer } from "./types.ts";

/** What a chat's session gets from Superconductor: its instructions and its tools. */
export type AcpExtras = (chat: Chat, feature: Feature) => { instructions: string; tools: () => McpServer; directories?: string[] };

/** A running agent program: the ACP stream to it (or, in tests, an agent in this process), and how to stop it. */
export type AcpProcess = { target: Stream | AgentApp; kill(): void; exited: Promise<string | undefined> };
export type AcpLauncher = (spec: AcpAgentConfig, cwd: string, env: Record<string, string>) => AcpProcess;

/** How the agent starts the stdio bridge to Superconductor's tools: Electron as plain Node, running mcpbridge.js. */
export type McpBridge = { command: string; args: string[]; env: Record<string, string> };

/** ACP's JSON-RPC code for "sign in first". */
const AUTH_REQUIRED = -32000;

/**
 * How the program is started: an argument array without a shell on macOS and Linux. On Windows an npm-installed agent
 * is a `.cmd` shim, which Node starts only through the shell, so anything but an `.exe` goes through it, its arguments
 * quoted (they are the user's own config).
 */
export function spawnArgs(spec: AcpAgentConfig, platform = process.platform): { command: string; args: string[]; shell: boolean } {
  const args = spec.args ?? [];
  if (platform !== "win32" || /\.exe$/i.test(spec.command)) return { command: spec.command, args, shell: false };
  const quote = (a: string) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);
  return { command: quote(spec.command), args: args.map(quote), shell: true };
}

/** Starts the agent's program (see spawnArgs), its stderr kept for the error if it stops. */
export const launch: AcpLauncher = (spec, cwd, env) => {
  const how = spawnArgs(spec);
  const child = spawn(how.command, how.args, { cwd, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: how.shell });
  let tail = "";
  child.stderr.on("data", (d: Buffer) => (tail = `${tail}${d.toString()}`.slice(-2000)));
  const exited = new Promise<string | undefined>((resolve) => {
    child.once("error", (e) => resolve(`${spec.name} could not be started (${spec.command}): ${e.message}`));
    child.once("exit", (code, signal) => resolve(code === 0 || signal === "SIGTERM" ? undefined : `${spec.name} stopped (${signal ?? `exit ${code}`})${tail.trim() ? `: ${clip(tail.trim())}` : ""}`));
  });
  const stream = ndJsonStream(Writable.toWeb(child.stdin) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>);
  return { target: stream, kill: () => void child.kill(), exited };
};

/** A tool call's content as text for its result in the transcript. */
export function contentText(content: ToolCallContent[] | null | undefined, rawOutput?: unknown): string {
  const parts = (content ?? []).map((c) => {
    if (c.type === "content") return blockText(c.content);
    if (c.type === "diff") return `${c.path}\n${c.newText}`;
    if (c.type === "terminal") return `(terminal ${c.terminalId})`;
    return "";
  });
  const text = parts.filter(Boolean).join("\n");
  if (text) return clip(text);
  if (rawOutput === undefined || rawOutput === null) return "";
  return clip(typeof rawOutput === "string" ? rawOutput : JSON.stringify(rawOutput));
}
const blockText = (b: ContentBlock): string => (b.type === "text" ? b.text : b.type === "resource_link" ? b.uri : b.type === "resource" && "text" in b.resource ? b.resource.text : `(${b.type})`);

/** A permission request as a tool name and input the approval card understands (as Copilot's are). */
export function describePermission(req: RequestPermissionRequest): { tool: string; input: Record<string, unknown> } {
  const t = req.toolCall;
  const raw = (t.rawInput && typeof t.rawInput === "object" ? t.rawInput : {}) as Record<string, unknown>;
  const path = t.locations?.[0]?.path;
  const title = t.title ?? t.name ?? "a tool";
  switch (t.kind) {
    case "execute":
      return { tool: "Shell", input: { command: raw.command ?? raw.cmd ?? title, description: title } };
    case "edit":
    case "delete":
    case "move":
      return { tool: "Write", input: { file_path: path ?? raw.path ?? raw.file_path, description: title } };
    case "read":
      return { tool: "Read", input: { file_path: path ?? raw.path ?? raw.file_path, description: title } };
    case "fetch":
      return { tool: "Fetch", input: { url: raw.url ?? title, description: title } };
    default:
      return { tool: t.name ?? title, input: { ...raw, description: title } };
  }
}

/** The ACP option for an answer: the kind asked for, else the nearest there is, else "cancelled". */
export function permissionOutcome(req: RequestPermissionRequest, answer: PermissionAnswer): RequestPermissionResponse {
  const kinds = answer === "deny" ? ["reject_once", "reject_always"] : answer === "always" ? ["allow_always", "allow_once"] : ["allow_once", "allow_always"];
  for (const k of kinds) {
    const o = req.options.find((x) => x.kind === k);
    if (o) return { outcome: { outcome: "selected", optionId: o.optionId } };
  }
  return { outcome: { outcome: "cancelled" } };
}

/** Whether the chat's mode answers the request without asking: bypass yes; reads, and edits in Accept edits, inside the feature. */
export function answersItself(req: RequestPermissionRequest, mode: Mode, feature: Feature): boolean {
  if (feature.auditionFor) return false; // an audition decides every request itself (core/chats.ts)
  if (mode === "bypassPermissions") return true;
  const paths = (req.toolCall.locations ?? []).map((l) => l.path);
  const inside = paths.length > 0 && paths.every((p) => {
    const rel = relative(feature.folder, isAbsolute(p) ? p : `${feature.folder}/${p}`);
    return !rel.startsWith("..") && !isAbsolute(rel);
  });
  if (req.toolCall.kind === "read" || req.toolCall.kind === "search") return inside;
  return mode === "acceptEdits" && req.toolCall.kind === "edit" && inside;
}

/** The agent's models, from its config option of category "model" (flattened out of groups). */
export function modelOptionsOf(options: SessionConfigOption[] | null | undefined): { configId: string; current: string; list: ModelOption[] } | undefined {
  const o = options?.find((x) => x.category === "model" && x.type === "select");
  if (!o || o.type !== "select") return undefined;
  const flat = o.options.flatMap((x) => ("group" in x ? x.options.map((y) => ({ ...y, group: x.name })) : [x]));
  return { configId: o.id, current: o.currentValue, list: flat.map((x) => ({ value: x.value, label: x.name, ...("group" in x && x.group ? { group: x.group as string } : {}) })) };
}

const signInText = (spec: AcpAgentConfig) =>
  `${spec.name} needs you to sign in. Start it once in a terminal (${[spec.command, ...(spec.args ?? []).filter((a) => !/acp/i.test(a))].join(" ")}) and sign in there: Superconductor never handles its login.`;

export class AcpProvider implements AgentProvider {
  private models_: ModelOption[] = [];
  private commandList = new Map<string, ChatCommand[]>();

  private spec: () => AcpAgentConfig | undefined;
  private extras: AcpExtras;
  private bridge: McpBridge;
  private launcher: AcpLauncher;

  constructor(spec: () => AcpAgentConfig | undefined, extras: AcpExtras, bridge: McpBridge, launcher: AcpLauncher = launch) {
    this.spec = spec;
    this.extras = extras;
    this.bridge = bridge;
    this.launcher = launcher;
  }

  models(): Promise<ModelOption[]> {
    // What the agent offers is told in a session: until one has run, its own default.
    return Promise.resolve([{ value: "default", label: "default" }, ...this.models_]);
  }

  commands(cwd: string): Promise<ChatCommand[]> {
    return Promise.resolve(this.commandList.get(cwd) ?? []);
  }

  start(chat: Chat, feature: Feature, host: AgentHost): AgentSession {
    const spec = this.spec();
    if (!spec) {
      setTimeout(() => host.ended("This ACP agent is no longer in Configure → Agents."));
      return { send: () => {}, interrupt: async () => {}, configure: async () => {}, close: () => {} };
    }
    const cwd = chatCwd(chat, feature);
    const { instructions, tools, directories = [] } = this.extras(chat, feature);
    let mode: Mode = chat.mode;
    let closed = false;
    let proc: AcpProcess | undefined;
    let served: ServedMcp | undefined;
    let agent: ClientContext | undefined;
    let sessionId = "";
    let models: ReturnType<typeof modelOptionsOf>;
    /** A new session whose instructions are still to be given (the agent takes no system prompt): with the first message. */
    let instructionsDue = false;
    /** While a session/load replays the conversation: nothing of it is news. */
    let replaying = false;
    let turn: { started: number; abort: AbortController; costAtStart?: number } | undefined;
    let cost: number | undefined;
    const queue: string[] = [];
    let blockId = 0;
    const draft = { kind: "" as "" | "text" | "thinking", text: "", id: "" };
    /** The turn's tool calls. One is shown once under way (or asked for): while pending, an agent may still be filling in its input. */
    const tools_ = new Map<string, { done: boolean; shown: boolean; name: string; input?: unknown; title: string; paths: string[] }>();

    const flush = () => {
      if (draft.kind && draft.text) (draft.kind === "text" ? host.text : host.thinking).call(host, draft.id, draft.text);
      draft.kind = "";
      draft.text = "";
    };
    const chunk = (kind: "text" | "thinking", text: string, messageId?: string | null) => {
      if (draft.kind !== kind || (messageId && draft.id !== messageId && draft.text)) {
        flush();
        draft.kind = kind;
        draft.id = messageId ?? `acp-${++blockId}`;
      }
      draft.text += text;
      host.draft(kind, draft.text);
    };
    const hasInput = (x: unknown) => x !== undefined && x !== null && !(typeof x === "object" && !Array.isArray(x) && Object.keys(x as object).length === 0);
    const showTool = (id: string) => {
      const t = tools_.get(id);
      if (!t || t.shown) return;
      flush();
      t.shown = true;
      host.tool(id, t.name, hasInput(t.input) ? t.input : { title: t.title, ...(t.paths.length ? { paths: t.paths } : {}) });
    };
    const toolDone = (id: string, content: string, failed: boolean) => {
      const t = tools_.get(id);
      if (!t || t.done) return;
      showTool(id);
      t.done = true;
      host.toolResult(id, content, failed);
    };
    /** What is left at the end of a turn: drafts written, tool calls shown. */
    const settle = () => {
      flush();
      for (const id of tools_.keys()) showTool(id);
    };

    const onUpdate = (n: SessionNotification) => {
      if (replaying || n.sessionId !== sessionId) return;
      const u = n.update;
      switch (u.sessionUpdate) {
        case "agent_message_chunk":
          return chunk("text", blockText(u.content), u.messageId);
        case "agent_thought_chunk":
          return chunk("thinking", blockText(u.content), u.messageId);
        case "tool_call": {
          flush();
          if (tools_.has(u.toolCallId)) return;
          tools_.set(u.toolCallId, { done: false, shown: false, name: u.name ?? u.title, input: u.rawInput, title: u.title, paths: (u.locations ?? []).map((l) => l.path) });
          // Pending, its input may still be partial (OpenCode sends the command once it runs): shown once under way.
          if (u.status === "in_progress") showTool(u.toolCallId);
          if (u.status === "completed" || u.status === "failed") toolDone(u.toolCallId, contentText(u.content, u.rawOutput), u.status === "failed");
          return;
        }
        case "tool_call_update": {
          const t = tools_.get(u.toolCallId);
          if (t && !t.shown) {
            if (hasInput(u.rawInput)) t.input = u.rawInput;
            if (u.title) t.title = u.title;
            if (u.locations?.length) t.paths = u.locations.map((l) => l.path);
            if (u.status === "in_progress") showTool(u.toolCallId);
          }
          if (u.status === "completed" || u.status === "failed") toolDone(u.toolCallId, contentText(u.content, u.rawOutput), u.status === "failed");
          return;
        }
        case "plan": {
          flush();
          const id = `acp-plan-${++blockId}`;
          tools_.set(id, { done: false, shown: false, name: "Plan", input: { entries: u.entries.map((e) => `${e.status === "completed" ? "[x]" : e.status === "in_progress" ? "[~]" : "[ ]"} ${e.content}`) }, title: "Plan", paths: [] });
          return toolDone(id, u.entries.map((e) => `- ${e.status === "completed" ? "[x]" : "[ ]"} ${e.content}`).join("\n"), false);
        }
        case "available_commands_update":
          this.commandList.set(cwd, u.availableCommands.map((c) => ({ name: c.name, description: c.description })));
          return;
        case "config_option_update":
          models = modelOptionsOf(u.configOptions) ?? models;
          if (models) this.models_ = models.list;
          return;
        case "usage_update":
          if (u.cost && u.cost.currency === "USD") cost = u.cost.amount;
          return;
        default:
          return;
      }
    };

    const onPermission = async (req: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse> => {
      const t = tools_.get(req.toolCall.toolCallId);
      if (t && !t.shown && hasInput(req.toolCall.rawInput)) t.input = req.toolCall.rawInput;
      showTool(req.toolCall.toolCallId);
      flush();
      if (answersItself(req, mode, feature)) return permissionOutcome(req, "allow");
      const { tool, input } = describePermission(req);
      const abort = turn?.abort.signal;
      const both = abort ? AbortSignal.any([signal, abort]) : signal;
      const answer = await host.askPermission(tool, input, both);
      if (both.aborted) return { outcome: { outcome: "cancelled" } };
      return permissionOutcome(req, answer);
    };

    const fail = (e: unknown): string => {
      const code = (e as { code?: number }).code;
      return code === AUTH_REQUIRED ? signInText(spec) : errorText(e);
    };

    const setModel = async (model: string) => {
      if (!agent || !models || model === "default" || !models.list.some((m) => m.value === model)) return;
      const r = await agent.request(methods.agent.session.setConfigOption, { sessionId, configId: models.configId, value: model });
      models = modelOptionsOf(r.configOptions) ?? models;
    };

    const ready = (async () => {
      served = await serveMcp(tools());
      proc = this.launcher(spec, cwd, superconductorEnv(feature, chat));
      void proc.exited.then((error) => {
        if (!closed) host.ended(error ?? `${spec.name} stopped.`);
        closed = true;
      });
      const app = acpClient({ name: "superconductor" })
        .onNotification(methods.client.session.update, ({ params }) => onUpdate(params))
        .onRequest(methods.client.session.requestPermission, ({ params, signal }) => onPermission(params, signal));
      const conn = "connect" in proc.target ? app.connect(proc.target as AgentApp) : app.connect(proc.target as Stream);
      agent = conn.agent;
      const init: InitializeResponse = await agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: "superconductor", version: "1" },
      });
      const caps = init.agentCapabilities ?? {};
      const mcpServers: AcpMcpServer[] = caps.mcpCapabilities?.http
        ? [{ type: "http", name: "superconductor", url: served.url, headers: [{ name: "Authorization", value: `Bearer ${served.token}` }] }]
        : [
            {
              name: "superconductor",
              command: this.bridge.command,
              args: this.bridge.args,
              env: Object.entries({ ...this.bridge.env, SUPERCONDUCTOR_MCP_URL: served.url, SUPERCONDUCTOR_MCP_TOKEN: served.token }).map(([name, value]) => ({ name, value })),
            },
          ];
      const dirs = [...(chat.repo ? [feature.folder] : []), ...directories];
      const where: NewSessionRequest = {
        cwd,
        mcpServers,
        ...(dirs.length && caps.sessionCapabilities?.additionalDirectories ? { additionalDirectories: dirs } : {}),
        ...(caps.sessionCapabilities?.systemPrompt ? { systemPrompt: { mode: "append", content: [{ type: "text", text: instructions }] } } : {}),
      };

      let resumed = false;
      if (chat.sessionId) {
        try {
          if (caps.sessionCapabilities?.resume) {
            const r = await agent.request(methods.agent.session.resume, { ...where, sessionId: chat.sessionId });
            models = modelOptionsOf(r.configOptions);
            resumed = true;
          } else if (caps.loadSession) {
            replaying = true;
            sessionId = chat.sessionId;
            const r = await agent.request(methods.agent.session.load, { ...where, sessionId: chat.sessionId });
            models = modelOptionsOf(r.configOptions);
            resumed = true;
          } else host.resumeFailed?.(`${spec.name} cannot resume a session`);
        } catch (e) {
          host.resumeFailed?.(fail(e));
        } finally {
          replaying = false;
        }
        if (resumed) sessionId = chat.sessionId;
      }
      if (!resumed) {
        const r = await agent.request(methods.agent.session.new, where);
        sessionId = r.sessionId;
        models = modelOptionsOf(r.configOptions);
        instructionsDue = !caps.sessionCapabilities?.systemPrompt;
        host.sessionId(sessionId);
      }
      if (models) this.models_ = models.list;
      if (chat.model && chat.model !== "default") await setModel(chat.model).catch(() => {});
    })();
    // A start that fails is told by the turn that waits for it (or by `ended`): never an unhandled rejection.
    ready.catch(() => {});


    const run = async () => {
      if (turn || closed) return;
      const text = queue.shift();
      if (text === undefined) return;
      turn = { started: Date.now(), abort: new AbortController(), costAtStart: cost };
      const started = turn.started;
      try {
        await ready;
        const prompt = instructionsDue ? `<instructions from Superconductor>\n${instructions}\n</instructions from Superconductor>\n\n${text}` : text;
        instructionsDue = false;
        const r = await agent!.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: "text", text: prompt }] });
        settle();
        const stopped = r.stopReason === "cancelled";
        const spent = cost !== undefined ? cost - (turn?.costAtStart ?? 0) : undefined;
        host.turnEnd({
          ok: r.stopReason === "end_turn",
          durationMs: Date.now() - started,
          turns: 1,
          ...(stopped ? { error: "Interrupted" } : r.stopReason !== "end_turn" ? { error: `${spec.name} stopped: ${r.stopReason.replace(/_/g, " ")}.` } : {}),
          ...(spent !== undefined && spent >= 0 ? { costUsd: spent } : {}),
        });
      } catch (e) {
        settle();
        if (!closed) host.turnEnd({ ok: false, durationMs: Date.now() - started, turns: 0, error: fail(e) });
      } finally {
        turn = undefined;
        tools_.clear();
      }
      if (queue.length) void run();
    };

    return {
      send: (text) => {
        queue.push(text);
        void run();
      },
      interrupt: async () => {
        turn?.abort.abort();
        queue.length = 0;
        if (agent && sessionId) await agent.notify(methods.agent.session.cancel, { sessionId }).catch(() => {});
      },
      configure: async (patch) => {
        if (patch.mode) mode = patch.mode;
        if (patch.model) {
          await ready.catch(() => {});
          await setModel(patch.model);
        }
      },
      close: () => {
        closed = true;
        turn?.abort.abort();
        proc?.kill();
        void ready.finally(() => served?.close()).catch(() => {});
      },
    };
  }
}


/** Starts the agent, asks it `initialize`, and stops it again (a session is never opened: nothing is used). */
export async function probeAcp(spec: AcpAgentConfig, cwd: string, launcher: AcpLauncher = launch, timeoutMs = 30_000): Promise<AcpProbe> {
  const proc = launcher(spec, cwd, { SUPERCONDUCTOR: "1" });
  try {
    const conn = "connect" in proc.target ? acpClient({ name: "superconductor" }).connect(proc.target as AgentApp) : acpClient({ name: "superconductor" }).connect(proc.target as Stream);
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${spec.name} did not answer in ${timeoutMs / 1000} s: is it an ACP agent (check its arguments)?`)), timeoutMs));
    const gone = proc.exited.then((e) => Promise.reject(new Error(e ?? `${spec.name} stopped before it answered.`)));
    const init = (await Promise.race([
      conn.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {}, clientInfo: { name: "superconductor", version: "1" } }),
      timeout,
      gone,
    ])) as InitializeResponse;
    conn.close();
    const caps = init.agentCapabilities ?? {};
    return {
      agent: init.agentInfo?.title ?? init.agentInfo?.name ?? spec.name,
      ...(init.agentInfo?.version ? { version: init.agentInfo.version } : {}),
      resume: Boolean(caps.loadSession || caps.sessionCapabilities?.resume),
      httpMcp: Boolean(caps.mcpCapabilities?.http),
      signIn: (init.authMethods ?? []).map((m) => m.name),
    };
  } finally {
    proc.kill();
  }
}
