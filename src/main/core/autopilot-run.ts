// Autopilot's runner: carries out what core/autopilot.ts decides for a feature (asking for PRs, marking them
// ready, resolving threads, asking Copilot, verifying, handing tasks to repo chats, merging) and keeps its state.
// Every outside thing (chats, gh, the features store, the log, the window) comes in through AutopilotRunDeps, as
// core/supervisor.ts does, so it runs under node --test without Electron; index.ts wires it.
import type { Agent, Chat, Effort, Model } from "../../shared/chat.ts";
import { baseBranch, createPrsMessage, type MergeMethod, pickMergeMethod } from "../../shared/github.ts";
import type { AgentPick, AutopilotState, AutoStep, Feature, FeatureJira, FeatureOverview, FeatureRepo, FileOverlap, Result, Risk, WishVerdict } from "../../shared/types.ts";
import { type AutopilotInput, autopilotStep, changesMessage, type ChatNow, fixVerifyMessage, keepVerdicts, needsFreshLook, recordVerification, resolveMessage, verifyMessage } from "./autopilot.ts";

export type AutopilotRunDeps = {
  now: () => number;
  featureById: (id: string) => Feature | undefined;
  /** Every chat in every feature (the store's). */
  allChats: () => Chat[];
  overviewOf: (featureId: string, fresh?: boolean) => Promise<FeatureOverview>;
  chats: {
    latest: (featureId: string, repo?: string) => Chat | undefined;
    create: (featureId: string, agent?: Agent, repo?: string) => Result<Chat>;
    send: (chatId: string, text: string) => Result<void>;
    state: (chatId: string) => { running: boolean; waiting: boolean; turns: number };
    rename: (chatId: string, title: string) => void;
    configure: (chatId: string, patch: { model?: Model; effort?: Effort }) => Promise<void>;
    /** What a waiting chat asks, in short. */
    waitingOn: (chatId: string) => string | undefined;
  };
  github: {
    markReady: (path: string, pr: number) => Promise<void>;
    resolveThread: (path: string, threadId: string) => Promise<void>;
    requestCopilotReview: (path: string, pr: number) => Promise<void>;
    merge: (path: string, pr: number, method: MergeMethod) => Promise<void>;
  };
  /** Forget the cached PRs (after changing one). */
  forgetPrs: () => void;
  features: {
    setAutopilot: (featureId: string, a: AutopilotState | undefined) => unknown;
    markAutoTaken: (featureId: string, steps: AutoStep[]) => unknown;
    jiraOf: (featureId: string) => FeatureJira;
  };
  /** The repos' Jira subtasks, made before their PRs are asked for. */
  subtasksBeforePrs: (f: Feature, repos: string[]) => Promise<void>;
  /** A task handed to a repo's chat (tracked, so the central chat is told when it finishes). */
  handOver: (f: Feature, r: FeatureRepo, chatId: string, what: string, message: string) => Promise<Result<void>>;
  /** The feature's own chat (no repo; a wish's triage and verify chats aside). */
  centralChat: (featureId: string) => Chat | undefined;
  overlapsOf: (featureId: string, repo: string) => FileOverlap[];
  /** The orchestra's settings: the highest merge risk merged by itself, its PR instructions, the verifier to start. */
  maxMergeRisk: (line: string | undefined) => Risk;
  prInstructions: (line: string | undefined) => string | undefined;
  verifierPick: (f: Feature, repo: string) => AgentPick | undefined;
  qaSkill: (f: Feature, repo: string) => string | undefined;
  /** A line in the feature's log (from Superconductor). */
  log: (folder: string, text: string) => void;
  /** A message to the window. */
  notify: (channel: string, payload: unknown) => void;
};

/** "Fight" for a feature fighting Copilot and CI (🥊, goal "review"), else "Autopilot": its log lines and news say which. */
export const pilotName = (a: AutopilotState | undefined) => (a?.goal === "review" ? "Fight" : "Autopilot");

export class AutopilotRun {
  private readonly d: AutopilotRunDeps;
  constructor(d: AutopilotRunDeps) {
    this.d = d;
  }

  private chatNow(chatId: string): ChatNow {
    const st = this.d.chats.state(chatId);
    return { running: st.running, waiting: st.waiting, turns: st.turns, ...(st.waiting ? { question: this.d.chats.waitingOn(chatId) } : {}) };
  }

  private orCreate(made: () => Result<Chat>): Chat | undefined {
    const m = made();
    return m.ok ? m.value : undefined;
  }

  private news(f: Feature, text: string, landed: boolean): void {
    const fight = f.autopilot?.goal === "review";
    this.d.log(f.folder, `${pilotName(f.autopilot)}: ${text}`);
    this.d.notify("autopilot:news", { featureId: f.id, text, landed, ...(fight ? { fight } : {}) });
  }

  /** One pass of autopilot (or fight) for a feature, on `ov`; `fresh`: `ov` was just read from GitHub. */
  async run(featureId: string, ov: FeatureOverview, fresh = false): Promise<void> {
    const { d } = this;
    const f = d.featureById(featureId);
    if (!f?.autopilot || f.archived) return;
    const a = f.autopilot;
    const repoChat = (repo: string) => d.chats.latest(f.id, repo);
    const input: AutopilotInput = {
      now: d.now(),
      repos: f.repos.map((r) => {
        const o = ov.repos.find((x) => x.name === r.name);
        const c = repoChat(r.name);
        const work = Boolean(o?.local && (o.local.uncommitted > 0 || o.local.aheadBase > 0));
        const unpushed = o?.local?.pushed ? o.local.ahead : 0;
        return { name: r.name, base: baseBranch(r.baseRef), work, pr: o?.pr, ...(c ? { chat: this.chatNow(c.id) } : {}), ...(unpushed ? { unpushed } : {}) };
      }),
      ...(a.prsChat && d.allChats().some((c) => c.id === a.prsChat) ? { central: this.chatNow(a.prsChat) } : {}),
      chats: d
        .allChats()
        .filter((c) => c.featureId === f.id)
        .map((c) => ({ ...this.chatNow(c.id), title: c.title })),
      revision: f.revision ?? {},
      ...(f.autoSteps ? { steps: f.autoSteps } : {}),
      // Before it merges, a fresh-context verifier checks each PR's head, and only up to the orchestra's highest risk is merged by itself.
      ...(a.goal === "review"
        ? {}
        : {
            verify: {
              max: d.maxMergeRisk(f.line),
              chats: Object.fromEntries(
                Object.entries(a.verify ?? {})
                  .filter(([, x]) => x.chatId && d.allChats().some((c) => c.id === x.chatId))
                  .map(([repo, x]) => [repo, this.chatNow(x.chatId!)]),
              ),
            },
          }),
    };
    const dec = autopilotStep(a, input);
    // Merging, marking ready, asking Copilot, asking for PRs and handing control back: never on cached PRs (needsFreshLook).
    if (needsFreshLook(dec) && !fresh) return this.run(featureId, await d.overviewOf(featureId, true), true);
    if (dec.took?.length) d.features.markAutoTaken(f.id, dec.took);
    if (dec.stop) {
      d.features.setAutopilot(f.id, undefined);
      return this.news(f, `handed control back to you: ${dec.stop}`, false);
    }
    if (dec.landed) {
      d.features.setAutopilot(f.id, undefined);
      return this.news(f, `landed: merged ${dec.landed.join(", ")}.`, true);
    }
    let state = dec.state;
    const log = (text: string) => d.log(f.folder, `${pilotName(a)}: ${text}`);
    for (const x of dec.actions) {
      if (x.kind === "askPrs") {
        const known = state.prsChat ? d.allChats().find((y) => y.id === state.prsChat) : undefined;
        const c = known ?? d.centralChat(f.id) ?? this.orCreate(() => d.chats.create(f.id));
        if (!c) throw new Error("could not start a chat to open the PRs");
        // Their subtasks first (that is when they are made), so the message names the renamed branches and their keys.
        await d.subtasksBeforePrs(f, x.repos);
        const now = d.featureById(f.id) ?? f;
        const jira = d.features.jiraOf(f.id);
        const repos = now.repos
          .filter((y) => x.repos.includes(y.name))
          .map((y) => ({ repo: y.name, branch: y.branch, baseRef: y.baseRef, ...((jira.subtasks[y.name] ?? jira.task) ? { jiraKey: jira.subtasks[y.name] ?? jira.task } : {}) }));
        state = { ...state, prsChat: c.id, prsTurns: d.chats.state(c.id).turns };
        const sent = d.chats.send(c.id, createPrsMessage(repos, Boolean(x.draft), d.prInstructions(f.line)));
        if (!sent.ok) throw new Error(`could not ask for the PRs: ${sent.error}`);
        log(x.first ? `the chats are done; asked the feature's chat to open PRs for ${x.repos.join(", ")}.` : `asked again for PRs for ${x.repos.join(", ")}.`);
      } else if (x.kind === "ready") {
        const r = f.repos.find((y) => y.name === x.repo);
        if (!r) continue;
        await d.github.markReady(r.path, x.pr);
        d.forgetPrs();
        log(`${x.repo}'s PR #${x.pr} marked ready for review.`);
      } else if (x.kind === "resolveThreads") {
        const r = f.repos.find((y) => y.name === x.repo);
        if (!r) continue;
        const failed: string[] = [];
        for (const id of x.threads) await d.github.resolveThread(r.path, id).catch((e: Error) => failed.push(e.message.split("\n")[0]));
        d.forgetPrs();
        const done = x.threads.length - failed.length;
        if (done) log(`resolved ${done} of Copilot's settled thread${done === 1 ? "" : "s"} on ${x.repo}'s PR #${x.pr}.`);
        if (failed.length) log(`could not resolve ${failed.length} thread(s) on ${x.repo}'s PR #${x.pr}: ${failed[0]}`);
      } else if (x.kind === "copilot") {
        const r = f.repos.find((y) => y.name === x.repo);
        if (!r) continue;
        try {
          await d.github.requestCopilotReview(r.path, x.pr);
        } catch (e) {
          d.features.setAutopilot(f.id, undefined);
          d.forgetPrs();
          return this.news(f, `handed control back to you: could not ask Copilot to review ${x.repo}'s PR #${x.pr}: ${(e as Error).message.split("\n")[0]}`, false);
        }
        d.forgetPrs();
        log(`asked Copilot to review ${x.repo}'s PR #${x.pr}.`);
      } else if (x.kind === "verify") {
        const pick = d.verifierPick(f, x.repo);
        // Its own fresh chat, in the feature (like a wish's verifier): never the repo's chat that did the work.
        const c = d.chats.create(f.id, pick?.agent);
        if (!c.ok) throw new Error(`could not start a verifier: ${c.error}`);
        d.chats.rename(c.value.id, `Verify ${x.round}`);
        if (pick?.model) await d.chats.configure(c.value.id, { model: pick.model as Model, ...(pick.effort ? { effort: pick.effort } : {}) });
        const sent = d.chats.send(c.value.id, verifyMessage({ repo: x.repo, pr: x.pr, head: x.head, ...(x.from ? { from: x.from } : {}), skill: d.qaSkill(f, x.repo) }));
        if (!sent.ok) throw new Error(`could not ask the verifier: ${sent.error}`);
        state = { ...state, verify: { ...state.verify, [x.repo]: { ...state.verify![x.repo], chatId: c.value.id, turns: d.chats.state(c.value.id).turns } } };
        log(`asked a fresh verifier to check ${x.repo}'s PR #${x.pr} (commit ${x.head.slice(0, 8)}${x.from ? `, what came after ${x.from.slice(0, 8)}` : ""}) before merging it.`);
      } else if (x.kind === "nudgeVerify") {
        d.chats.send(x.chatId, "Give your verdict with VerificationVerdict (approved or not, the rubric and the merge risk).");
        log(`the verifier of ${x.repo} ended without a verdict; asked once more.`);
      } else if (x.kind === "fixVerify") {
        const c = repoChat(x.repo) ?? this.orCreate(() => d.chats.create(f.id, undefined, x.repo));
        if (!c) throw new Error(`could not start a chat for ${x.repo}`);
        const r = f.repos.find((y) => y.name === x.repo)!;
        const sent = await d.handOver(f, r, c.id, `fix what the verifier found in PR #${x.pr}`, fixVerifyMessage(x));
        if (!sent.ok) throw new Error(`could not hand ${x.repo} what the verifier found: ${sent.error}`);
        log(`the verifier found problems in ${x.repo}'s PR #${x.pr}; asked its chat to fix them.`);
      } else if (x.kind === "resolve" || x.kind === "changes") {
        const c = repoChat(x.repo) ?? this.orCreate(() => d.chats.create(f.id, undefined, x.repo));
        if (!c) throw new Error(`could not start a chat for ${x.repo}`);
        const r = f.repos.find((y) => y.name === x.repo)!;
        const sent = await d.handOver(
          f,
          r,
          c.id,
          x.kind === "resolve" ? `bring PR #${x.pr} up to date with ${x.base}` : `make the changes ${x.reviewers.join(", ")} requested on PR #${x.pr}`,
          x.kind === "resolve" ? resolveMessage(x, d.overlapsOf(f.id, x.repo)) : changesMessage(x),
        );
        if (!sent.ok) throw new Error(`could not hand ${x.repo} its task: ${sent.error}`);
        if (x.kind === "resolve") log(`${x.repo}'s PR #${x.pr} ${x.behind ? "is behind" : "conflicts with"} ${x.base}; asked its chat to bring it up to date (try ${x.n}).`);
        else log(`${x.reviewers.join(", ")} requested changes on ${x.repo}'s PR #${x.pr}; asked its chat to make them.`);
      } else if (x.kind === "merge") {
        for (const p of x.prs) {
          const repo = f.repos.find((y) => y.name === p.repo)!;
          const method = pickMergeMethod(null, p.methods);
          try {
            await d.github.merge(repo.path, p.pr, method);
          } catch (e) {
            d.features.setAutopilot(f.id, undefined);
            d.forgetPrs();
            return this.news(f, `handed control back to you: merging ${p.repo}'s PR #${p.pr} failed: ${(e as Error).message.split("\n")[0]}`, false);
          }
          log(`merged ${p.repo}'s PR #${p.pr} (${method}).`);
        }
        d.features.markAutoTaken(f.id, ["merge"]);
        d.forgetPrs();
        d.features.setAutopilot(f.id, undefined);
        return this.news(f, `landed: merged ${x.prs.map((p) => `${p.repo} #${p.pr}`).join(", ")}.`, true);
      }
    }
    // Fight: the drafts are marked ready (above); a human takes it from here.
    if (dec.reviewReady) {
      d.features.setAutopilot(f.id, undefined);
      return this.news(f, `ready for human review: ${dec.reviewReady.join(", ")}.`, true);
    }
    if (dec.held?.length) this.news(f, `${dec.held.join("; ")} wait for you to merge: only ${d.maxMergeRisk(f.line)} risk or below is merged by itself (the orchestra's setting).`, false);
    // Still on? (Manual control may have been taken meanwhile.) A verdict that came in during the pass is kept.
    if (d.featureById(f.id)?.autopilot) d.features.setAutopilot(f.id, keepVerdicts(state, d.featureById(f.id)?.autopilot));
  }

  /**
   * A verifier chat of an autopilot feature gives its verdict (the Superconductor tool): kept in the feature's autopilot
   * state, and the answer for the verifier comes back. Undefined: not an autopilot verifier's verdict.
   */
  verdict(featureId: string, chatId: string | undefined, v: WishVerdict): string | undefined {
    const { d } = this;
    const f = d.featureById(featureId);
    if (!f?.autopilot || !chatId || v.kind !== "verification") return undefined;
    const r = recordVerification(f.autopilot, chatId, v, d.now());
    if (!r) return undefined;
    d.features.setAutopilot(f.id, r.state);
    const [repo, x] = Object.entries(r.state.verify ?? {}).find(([, y]) => y.chatId === chatId)!;
    d.log(f.folder, `Autopilot: the verifier of ${repo} says ${x.done?.approved ? "approved" : "not yet"}, ${x.done?.risk} merge risk${x.done?.riskReason ? ` (${x.done.riskReason})` : ""}: ${x.done?.summary}`);
    return r.message;
  }
}
