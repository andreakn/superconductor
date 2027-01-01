// Working on a feature across repos: the central chat (in the feature folder)
// can break out a chat per repo (in that repo's worktree), message it, and see
// how everything stands; every chat reports status and notes to log.md; the
// user's notes go to the chats they are for.
import { type Agent, type Chat, toolFlavor } from "../../shared/chat.ts";
import type { Feature, FeatureJira, FeatureRepo, RepoComponents, RepoEntry, RepoStatus, Result } from "../../shared/types.ts";
import { componentsText } from "../../shared/components.ts";
import type { Chats } from "./chats.ts";
import type { SiteScope } from "../../shared/pageurls.ts";
import type { Sites } from "./sites.ts";
import { appendLog, readDocs, reportedStatuses } from "./docs.ts";
import type { StateStore } from "./hallstores.ts";
import { platformText } from "./platforms.ts";
import { transcriptMarkdown } from "./retire.ts";

/** Live facts about a repo's worktree (git and PR), for the status overview. */
export type RepoFacts = {
  uncommitted: number;
  ahead: number;
  pushed: boolean;
  pr?: { number: number; state: string; checks: string; url: string } | null;
};

export type CoordinatorDeps = {
  store: StateStore;
  chats: Chats;
  jiraOf: (featureId: string) => FeatureJira;
  facts?: (repo: FeatureRepo) => Promise<RepoFacts | null>;
  /** The configured repos a feature can add (those on its line, and those on none). */
  repos?: (featureId: string) => RepoEntry[];
  addRepo?: (featureId: string, repo: string) => Promise<Result<void>>;
  setTitle?: (featureId: string, title: string) => Result<void>;
  /** The agent's picture for it, in words; answers with the picture it got. */
  setPicture?: (featureId: string, words: string) => Result<string>;
  /** A repo's components as the last overview saw them (which count, who chose, the suggestion). */
  components?: (featureId: string, repo: string) => RepoComponents | undefined;
  /** The external sites agents may open (core/sites.ts): where an answered site ask is stored. */
  sites?: Pick<Sites, "allow">;
};

/** The names the agents know Superconductor's tools by. */
export const TOOL_NAMES = {
  claude: { status: "mcp__superconductor__ReportStatus", log: "mcp__superconductor__Log", ask: "AskUserQuestion", central: "mcp__superconductor__GetCentralChat" },
  copilot: { status: "superconductor_report_status", log: "superconductor_log", ask: "ask_user", central: "superconductor_get_central_chat" },
  // An ACP agent: the superconductor MCP server's tools by their bare names, and no question tool (it asks in its reply).
  acp: { status: "ReportStatus", log: "Log", ask: "a question in your reply", central: "GetCentralChat" },
};

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: string): Result<never> => ({ ok: false, error });
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export class Coordinator {
  private d: CoordinatorDeps;

  constructor(deps: CoordinatorDeps) {
    this.d = deps;
  }

  private feature(id: string): Feature | undefined {
    return this.d.store.get().features.find((f) => f.id === id);
  }

  log(featureId: string, e: { from: string; to?: string; status?: RepoStatus; text: string }): Result<void> {
    const f = this.feature(featureId);
    if (!f) return fail("Unknown feature.");
    try {
      appendLog(f.folder, e);
      return ok(undefined);
    } catch (err) {
      return fail((err as Error).message);
    }
  }

  /**
   * Breaks out a chat for one repo, in its worktree, starting with `message`
   * plus how to work in Superconductor. If the repo has a chat already, the message
   * goes there instead.
   */
  startRepoChat(featureId: string, repo: string, message: string, opts: { agent?: Agent; from?: string } = {}): Result<Chat> {
    const f = this.feature(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    const r = f.repos.find((x) => x.name === repo);
    if (!r) return fail(`No repo "${repo}" in this feature. Its repos: ${f.repos.map((x) => x.name).join(", ")}.`);
    const existing = this.d.chats.latest(featureId, repo);
    if (existing) {
      const sent = this.d.chats.send(existing.id, `Message from ${opts.from ?? "the coordinator"}:\n${message}`);
      return sent.ok ? ok(existing) : sent;
    }
    const agent = opts.agent ?? this.d.chats.latest(featureId)?.agent ?? this.d.chats.mainAgent();
    const created = this.d.chats.create(featureId, agent, repo);
    if (!created.ok) return created;
    const sent = this.d.chats.send(created.value.id, kickoff(f, r, message, agent, opts.from ?? "the coordinator"));
    if (!sent.ok) return sent;
    appendLog(f.folder, { from: opts.from === "you" ? "you" : "coordinator", to: repo, text: `Started a chat for ${repo}: ${clip(message.split("\n")[0], 200)}` });
    return ok(created.value);
  }

  /** Sends a message to the repo's chat (queued if it is busy). */
  messageRepoChat(featureId: string, repo: string, message: string, from = "the coordinator"): Result<string> {
    const chat = this.d.chats.latest(featureId, repo);
    if (!chat) return fail(`${repo} has no chat yet. Start one with the start-repo-chat tool.`);
    const sent = this.d.chats.send(chat.id, `Message from ${from}:\n${message}`);
    if (!sent.ok) return sent;
    const state = this.d.chats.state(chat.id);
    return ok(state.running ? `Queued for ${repo}'s chat (it is busy; it gets the message when its current turn ends).` : `Sent to ${repo}'s chat.`);
  }

  /** What a repo's chat is doing and what it said last. */
  repoChat(featureId: string, repo: string): string {
    const chat = this.d.chats.latest(featureId, repo);
    if (!chat) return `${repo} has no chat.`;
    const s = this.d.chats.state(chat.id);
    const doing = s.waiting ? "waiting for the user (a question or approval)" : s.running ? "working" : "idle";
    return `${repo}'s chat (${chat.agent ?? "claude"}, ${s.turns} message(s) so far) is ${doing}.${s.lastText ? `\n\nIts last reply:\n${clip(s.lastText, 3000)}` : ""}`;
  }

  /**
   * The central chat's conversation, for a repo chat catching up: what the user asked and
   * decided there, and what it is doing now. Without tool calls; cut to its newest `max` characters.
   */
  centralChat(featureId: string, max = 40_000): string {
    const f = this.feature(featureId);
    if (!f) return "Unknown feature.";
    const chat = this.d.chats.latest(featureId);
    if (!chat) return "The feature has no central chat.";
    const s = this.d.chats.state(chat.id);
    const doing = s.waiting ? "waiting for the user" : s.running ? "working" : "idle";
    const md = transcriptMarkdown(chat, this.d.chats.events(chat.id).filter((e) => e.t !== "status"), { tools: false });
    const body = md.length > max ? `(the start is cut; its last ${max} characters)\n\n${md.slice(-max)}` : md;
    return `The central chat (${chat.agent ?? "claude"}, ${s.turns} message(s) from the user) is ${doing}. The newest messages are last.\n\n${body}`;
  }

  /** Repos named that the feature (or standalone chat) cannot have: unconfigured, or on another line. */
  private notAddable(featureId: string, names: string[]): string | undefined {
    const known = this.d.repos?.(featureId) ?? [];
    const unknown = names.filter((n) => !known.some((k) => k.name === n));
    return unknown.length ? `Not repos this feature can have: ${unknown.join(", ")}. The repos it can have are: ${known.map((k) => k.name).join(", ")}.` : undefined;
  }

  /**
   * The agent adds a repo it is sure the work needs, without asking first: the
   * same worktree (and Jira subtask) as the user's "Add repo". It works in a
   * standalone chat too, which keeps the chat as it is but gives it the worktree.
   */
  async addRepo(featureId: string, name: string, reason?: string): Promise<Result<string>> {
    const f = this.feature(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    const not = this.notAddable(featureId, [name]);
    if (not) return fail(not);
    const had = f.repos.find((r) => r.name === name);
    if (had) return ok(`${name} is already here: its worktree is ${had.path} (branch ${had.branch}). Work there.`);
    const r = (await this.d.addRepo?.(featureId, name)) ?? fail("Adding repos is not available.");
    if (!r.ok) return r;
    const now = this.feature(featureId)?.repos.find((x) => x.name === name);
    appendLog(f.folder, { from: "agent", text: `Added ${name}${reason?.trim() ? `: ${reason.trim()}` : ""}.` });
    return ok(
      `Added ${name}: its worktree is ${now?.path ?? name} (branch ${now?.branch ?? "?"}), from the latest default branch. Make the code changes, builds and commits there, never in the main checkout.`,
    );
  }

  /**
   * The agent suggests repos to add. Shown as a card in its chat; nothing is
   * added until the user answers (see answerProposal), and the answer comes
   * back to the chat as a message, so the agent does not wait on a tool call.
   */
  proposeRepos(featureId: string, chatId: string, repos: { name: string; reason: string }[]): Result<string> {
    const f = this.feature(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    const not = this.notAddable(featureId, repos.map((r) => r.name));
    if (not) return fail(not);
    const fresh = repos.filter((r, i) => !f.repos.some((x) => x.name === r.name) && repos.findIndex((x) => x.name === r.name) === i);
    if (!fresh.length) return fail("Those repos are already in the feature.");
    this.d.chats.propose(chatId, fresh);
    return ok(
      `The user sees your suggestion (${fresh.map((r) => r.name).join(", ")}) and can confirm, correct or decline it. Their answer comes back as a message; until then, do not assume the repos are there.`,
    );
  }

  /**
   * An agent's Screenshot or ReadPage wants an external page on a site it may not open: a card in its chat asks
   * the user (one per site while it is open), whose answer comes back as a message (answerSiteAsk).
   */
  askSite(featureId: string, chatId: string, site: string, url: string): Result<string> {
    const f = this.feature(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    return ok(this.d.chats.askSite(chatId, site, url));
  }

  /** The user's answer to a site ask: stores the site for the feature or a repo (null: not allowed, not stored) and tells the chat. */
  answerSiteAsk(featureId: string, chatId: string, id: string, scope: SiteScope | null): Result<void> {
    const f = this.feature(featureId);
    if (!f) return fail("Unknown feature.");
    const asked = this.d.chats.openSiteAsk(chatId, id);
    if (!asked) return fail("That request was already answered.");
    if (scope) {
      if (!this.d.sites) return fail("Sites cannot be allowed here.");
      const stored = this.d.sites.allow(featureId, asked.site, scope);
      if (!stored.ok) return stored;
    }
    this.d.chats.settleSiteAsk(chatId, id, scope);
    const where = scope === "feature" ? "for this feature" : scope ? `for the ${scope.repo} repo (in every feature that has it)` : "";
    this.d.chats.send(
      chatId,
      scope
        ? `I allowed ${asked.site} ${where}: Screenshot and ReadPage may open its pages now. Retry ${asked.url}.`
        : `Not allowed: agents may not open ${asked.site}. Do not try it again unless I say so.`,
    );
    appendLog(f.folder, { from: "you", text: scope ? `Allowed agents to open ${asked.site} ${where}.` : `Did not allow agents to open ${asked.site}.` });
    return ok(undefined);
  }

  /** The user's answer to a proposal: adds the chosen repos (worktrees, Jira subtasks) and tells the chat. */
  async answerProposal(featureId: string, chatId: string, id: string, chosen: string[]): Promise<Result<string[]>> {
    const f = this.feature(featureId);
    if (!f) return fail("Unknown feature.");
    const proposed = this.d.chats.openProposal(chatId, id);
    if (!proposed) return fail("That suggestion was already answered.");
    const added: string[] = [];
    const failed: string[] = [];
    for (const name of chosen) {
      if (f.repos.some((r) => r.name === name)) continue;
      const r = (await this.d.addRepo?.(featureId, name)) ?? fail("Adding repos is not available.");
      if (r.ok) added.push(name);
      else failed.push(`${name} (${r.error})`);
    }
    const declined = proposed.map((p) => p.name).filter((n) => !chosen.includes(n));
    this.d.chats.settleProposal(chatId, id, { added, declined, ...(failed.length ? { failed } : {}) });
    const now = this.feature(featureId)!;
    const lines = [
      added.length
        ? `I added ${added.join(", ")} to the feature. Their worktrees: ${added.map((n) => `${n}/ (branch ${now.repos.find((r) => r.name === n)?.branch})`).join(", ")}.`
        : "",
      declined.length ? `Not ${declined.join(", ")}.` : "",
      failed.length ? `Could not add: ${failed.join("; ")}.` : "",
      !added.length && !failed.length ? "None of those, thanks." : "",
    ].filter(Boolean);
    this.d.chats.send(chatId, lines.join("\n"));
    if (added.length) appendLog(f.folder, { from: "you", text: `Added ${added.join(", ")} to the feature.` });
    return ok(added);
  }

  setTitle(featureId: string, title: string): Result<void> {
    return this.d.setTitle?.(featureId, title) ?? fail("Not available.");
  }

  setPicture(featureId: string, words: string): Result<string> {
    return this.d.setPicture?.(featureId, words) ?? fail("Not available.");
  }

  /** A note from the user: logged, and sent to the chats it is for (a repo's, else the central one; "all" = every chat). */
  noteFromUser(featureId: string, to: string | undefined, text: string): Result<string[]> {
    const f = this.feature(featureId);
    if (!f) return fail("Unknown feature.");
    if (!text.trim()) return fail("Write something first.");
    const target = to && to !== "all" ? to : undefined;
    appendLog(f.folder, { from: "you", ...(target ? { to: target } : {}), text });
    const chats = target
      ? [this.d.chats.latest(featureId, target) ?? this.d.chats.latest(featureId)]
      : [this.d.chats.latest(featureId), ...f.repos.map((r) => this.d.chats.latest(featureId, r.name))];
    const delivered: string[] = [];
    for (const c of chats) {
      if (!c || delivered.includes(c.id)) continue;
      const sent = this.d.chats.send(c.id, `Note from the user${target && !c.repo ? ` (about ${target})` : ""}:\n${text}`, "you");
      if (sent.ok) delivered.push(c.id);
    }
    return ok(delivered);
  }

  /** Everything at a glance, as text for an agent (and the user). */
  async status(featureId: string): Promise<string> {
    const f = this.feature(featureId);
    if (!f) return "Unknown feature.";
    const docs = readDocs(f.folder, f.repos.map((r) => r.name));
    const reported = reportedStatuses(docs.log);
    const jira = this.d.jiraOf(featureId);
    const lines = [
      `Feature ${f.name}${f.title ? ` — ${f.title}` : ""} [${f.status ?? "active"}]` +
        `${docs.progress.total ? ` · plan ${docs.progress.done}/${docs.progress.total}` : ""}${jira.task ? ` · Jira ${jira.task}` : ""}`,
      `Folder: ${f.folder}`,
      ...(platformText(f) ? [platformText(f)] : []),
      "",
      "Repos:",
    ];
    for (const r of f.repos) {
      const rep = reported[r.name];
      const chat = this.d.chats.latest(featureId, r.name);
      const cs = chat ? this.d.chats.state(chat.id) : null;
      const facts = await this.d.facts?.(r).catch(() => null);
      const parts = [
        rep ? `reported ${rep.status} (${rep.at}: ${clip(rep.text.split("\n")[0], 120)})` : "nothing reported",
        cs ? `chat ${cs.waiting ? "waiting for the user" : cs.running ? "working" : "idle"}` : "no chat",
        facts
          ? [facts.uncommitted ? `${facts.uncommitted} uncommitted` : "", facts.ahead ? `${facts.ahead} commit(s) ahead` : "", facts.pushed ? "" : "not pushed"]
              .filter(Boolean)
              .join(", ") || "clean"
          : "",
        facts?.pr ? `PR #${facts.pr.number} ${facts.pr.state}, checks ${facts.pr.checks} (${facts.pr.url})` : facts ? "no PR" : "",
        jira.subtasks[r.name] ? `Jira ${jira.subtasks[r.name]}` : "",
        componentsText(this.d.components?.(featureId, r.name), f.components?.[r.name], f.componentsBy?.[r.name]),
      ].filter(Boolean);
      lines.push(`- ${r.name} (${r.branch}): ${parts.join(" · ")}`);
    }
    const open = docs.todos.filter((t) => !t.done);
    if (open.length) {
      lines.push("", `Waiting on the user (todo.md, ${open.length} open):`);
      for (const t of open) lines.push(`- ${t.repo ? `[${t.repo}] ` : ""}${t.title}`);
    }
    const recent = docs.log.slice(-8);
    if (recent.length) {
      lines.push("", "Recent log:");
      for (const e of recent) lines.push(`- ${e.at} ${e.from}${e.to ? ` → ${e.to}` : ""}${e.status ? ` [${e.status}]` : ""}: ${clip(e.text.split("\n")[0], 160)}`);
    }
    return lines.join("\n");
  }
}

/** The first message of a repo chat: the task, and how to work in a Superconductor feature. */
export function kickoff(f: Feature, r: FeatureRepo, task: string, agent: Agent, from: string): string {
  const t = TOOL_NAMES[toolFlavor(agent)];
  // Name only the files there are: an agent told to read a brief that does not exist goes looking for it.
  const docs = readDocs(f.folder, [r.name]);
  const files = [
    docs.brief.trim() && `${f.folder}/brief.md (the goal)`,
    docs.plan.trim() && `${f.folder}/plan.md`,
    docs.repoBriefs[r.name]?.trim() && `${f.folder}/briefs/${r.name}.md (your part)`,
  ].filter(Boolean);
  const read = files.length
    ? `Read the feature's files first: ${files.join(", ")}.${docs.repoBriefs[r.name]?.trim() ? "" : ` There is no brief for ${r.name} yet: your part is the task below.`}`
    : `The feature has no brief or plan yet, and no brief for ${r.name}: do not go looking for them. What the user has said about the feature so far is in its central chat (${t.central}): read it. If the task and the central chat do not say clearly what to do here, ask the user before you change anything; once you know, write your part to ${f.folder}/briefs/${r.name}.md so the feature's other chats see it.`;
  return [
    `You are the agent for the ${r.name} repo in the feature "${f.title || f.name}" (${f.name}).`,
    `Your worktree is ${r.path}, on branch ${r.branch}. Other repos of the feature are other agents' work: do not change them.`,
    read,
    `Report as you go with ${t.status} (working when you start; needs-input or blocked when stuck; ready when your work is committed locally; in-review once a PR exists; done when merged), and use ${t.log} for decisions worth keeping. When you need a decision, ask the user directly with ${t.ask}; they see it in Superconductor.`,
    "Do not push, open pull requests or change Jira unless you are asked to.",
    "",
    ...(task.trim()
      ? [`Your task (from ${from}):`, task]
      : [`No task was given yet. Ask the user what to do in ${r.name} with ${t.ask} before you change anything.`]),
  ].join("\n");
}
