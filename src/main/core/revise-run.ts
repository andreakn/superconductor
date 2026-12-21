// The revisions' runner: every round, each feature's revisions (core/revise.ts decides them) handed to its repos'
// chats, and its autopilot pass (core/autopilot-run.ts). Every outside thing comes in through ReviserDeps, as
// core/supervisor.ts does, so it runs under node --test without Electron; index.ts wires and schedules it.
import type { Agent, Chat } from "../../shared/chat.ts";
import { fixCiMessage } from "../../shared/github.ts";
import { autoOn, DEFAULT_REVISIONS, type Feature, type FeatureOverview, type FeatureRepo, type Result, type RevisionState } from "../../shared/types.ts";
import { blessedCommentsMessage, copilotCommentsMessage, reviseEach, type ReviseState, reviseState, revisionSteps } from "./revise.ts";

/** Which revisions a repo gets by itself. */
export type RevisionsAllowed = { copilot: boolean; ci: boolean; reviews?: boolean };

export type ReviserDeps = {
  /** Every feature (archived ones are skipped). */
  features: () => Feature[];
  /** A feature's overview (its repos' PRs); `fresh`: read from GitHub, not the cache. */
  overviewOf: (featureId: string, fresh?: boolean) => Promise<FeatureOverview>;
  /** What the repo's own settings allow (RepoEntry.autoCopilot / autoCi). */
  revisionAllowed: (repo: string) => RevisionsAllowed;
  setRevisionState: (featureId: string, state: Record<string, RevisionState>) => void;
  chats: {
    latest: (featureId: string, repo?: string) => Chat | undefined;
    create: (featureId: string, agent?: Agent, repo?: string) => Result<Chat>;
    state: (chatId: string) => { running: boolean; waiting: boolean };
  };
  github: { requestCopilotReview: (path: string, pr: number) => Promise<void> };
  /** Forget the cached PRs (after changing one). */
  forgetPrs: () => void;
  /** A task handed to a repo's chat (tracked, so the central chat is told when it finishes). */
  handOver: (f: Feature, r: FeatureRepo, chatId: string, what: string, message: string) => Promise<Result<void>>;
  /** A line in the feature's log (from Superconductor). */
  log: (folder: string, text: string) => void;
  /** A message to the window. */
  notify: (channel: string, payload: unknown) => void;
  /** The feature's autopilot pass on `ov` (core/autopilot-run.ts). */
  autopilot: (featureId: string, ov: FeatureOverview) => Promise<void>;
  /** How long one feature may take in a round (default REVISE_STEP_MS). */
  timeoutMs?: number;
};

/**
 * Revisions: Copilot's unanswered comments and failing CI handed to the repo's chat by itself, in the repos that
 * allow it, at most `revisions` rounds each; and each feature on autopilot taken a step further.
 */
export class Reviser {
  private revising = false;
  private readonly state: ReviseState = reviseState();

  private readonly d: ReviserDeps;
  constructor(d: ReviserDeps) {
    this.d = d;
  }

  /** One round over every feature; a round still going makes this one a no-op. */
  async tick(): Promise<void> {
    if (this.revising) return;
    this.revising = true;
    try {
      // Each feature gets REVISE_STEP_MS: one that hangs (a git or gh call that never answers) is logged and
      // skipped, and the others' revisions and autopilot go on in the same round.
      await reviseEach(
        this.d.features().filter((f) => !f.archived),
        (f) => this.one(f),
        { log: (f, text) => this.d.log(f.folder, text), state: this.state, ...(this.d.timeoutMs !== undefined ? { timeoutMs: this.d.timeoutMs } : {}) },
      );
    } finally {
      this.revising = false;
    }
  }

  /** One feature's revisions and autopilot for this round. */
  async one(f: Feature): Promise<void> {
    // A wish worked unsupervised, or a feature on autopilot, has its PRs revised whatever its repos say:
    // nobody else would. Autopilot also hands over others' review comments; fight (🥊) leaves those to the
    // human reviewer. The feature's ✈️/🧞 menu can leave CI or PR feedback to the user (Feature.autoSteps).
    const feedback = autoOn(f, "feedback");
    const fight = f.autopilot?.goal === "review";
    const allowed = (repo: string): RevisionsAllowed =>
      f.autopilot ? { copilot: feedback, ci: autoOn(f, "ci"), reviews: !fight && feedback } : f.wish ? { copilot: feedback, ci: autoOn(f, "ci") } : this.d.revisionAllowed(repo);
    const revisions = (f.revisions ?? DEFAULT_REVISIONS) > 0 && f.repos.some((r) => allowed(r.name).copilot || allowed(r.name).ci);
    if (!revisions && !f.autopilot) return;
    const ov = await this.d.overviewOf(f.id).catch(() => null);
    if (!ov) return;
    if (revisions) await this.feature(f, ov, allowed);
    if (f.autopilot) await this.d.autopilot(f.id, ov).catch((e: Error) => this.d.log(f.folder, `${fight ? "Fight" : "Autopilot"}: ${e.message.split("\n")[0]} (trying again)`));
  }

  /** The feature's revision steps for this round, carried out, each logged and told to the window. */
  async feature(f: Feature, ov: FeatureOverview, allowed: (repo: string) => RevisionsAllowed): Promise<void> {
    const { d } = this;
    const busy = (repo: string) => {
      const c = d.chats.latest(f.id, repo);
      if (!c) return false;
      const st = d.chats.state(c.id);
      return st.running || st.waiting;
    };
    const { steps, state } = revisionSteps(f, ov, allowed, busy);
    if (!steps.length && JSON.stringify(state) === JSON.stringify(f.revision ?? {})) return;
    d.setRevisionState(f.id, state);
    for (const s of steps) {
      const r = f.repos.find((x) => x.name === s.repo);
      if (!r) continue;
      const round = (what: "copilot" | "ci" | "reviews") => `${state[s.repo]?.[what] ?? 0} of ${f.revisions ?? DEFAULT_REVISIONS}`;
      let text: string;
      if (s.kind === "usedUp") {
        text = `${s.repo}: no revisions left (${s.rounds} used) for ${s.what === "ci" ? "failing CI" : s.what === "reviews" ? "review comments" : "Copilot's comments"}; over to you.`;
      } else if (s.kind === "askCopilot") {
        const out = await d.github.requestCopilotReview(r.path, s.pr).then(
          () => null,
          (e: Error) => e.message,
        );
        d.forgetPrs();
        text = out ? `${s.repo}: could not ask Copilot to review PR #${s.pr} again: ${out}` : `${s.repo}: asked Copilot to review PR #${s.pr} again.`;
      } else {
        const existing = d.chats.latest(f.id, s.repo);
        const made = existing ? { ok: true as const, value: existing } : d.chats.create(f.id, undefined, s.repo);
        if (!made.ok) {
          d.log(f.folder, `${s.repo}: could not start a chat for a revision: ${made.error}`);
          continue;
        }
        let message: string;
        if (s.kind === "ci") message = fixCiMessage([{ repo: s.repo, pr: s.pr, checks: s.checks }]);
        else if (s.kind === "reviews") message = blessedCommentsMessage(s.pr, s.comments, s.notes, ov.repos.find((x) => x.name === s.repo)?.pr?.me);
        else message = copilotCommentsMessage(s.pr, s.comments);
        const what = s.kind === "ci" ? `fix the failing CI on PR #${s.pr}` : `answer ${s.kind === "reviews" ? "reviewers'" : "Copilot's"} comments on PR #${s.pr}`;
        const sent = await d.handOver(f, r, made.value.id, what, message);
        if (!sent.ok) {
          d.log(f.folder, `${s.repo}: could not hand over a revision: ${sent.error}`);
          continue;
        }
        if (s.kind === "ci") text = `${s.repo}: CI fails on PR #${s.pr}; asked its chat to fix it (revision ${round("ci")}).`;
        else {
          const n = s.comments.length + (s.kind === "reviews" ? s.notes.length : 0);
          const who = s.kind === "reviews" ? "reviewers" : "Copilot";
          text = `${s.repo}: ${who} left ${n} unanswered comment${n === 1 ? "" : "s"} on PR #${s.pr}; asked its chat to answer them (revision ${round(s.kind === "reviews" ? "reviews" : "copilot")}).`;
        }
      }
      d.log(f.folder, `Revision: ${text}`);
      d.notify("feature:revision", { featureId: f.id, station: f.name, ...(f.title ? { title: f.title } : {}), repo: s.repo, kind: s.kind, text });
    }
  }
}
