// Features: a song for a name, a folder, and one git worktree per repo inside it
// (<features root>/<song>/<repo>). Optionally tied to a Jira task, with a
// subtask per repo. Electron-free, tested with plain `node --test`.
import type { Snooze } from "../../shared/snooze.ts";
import { startsChat } from "../../shared/wishchat.ts";
import { log as appLog } from "./log.ts";
import { randomUUID } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type {
  FeatureSize,
  ArchivedFeature,
  Feature,
  FeatureDetails,
  FeatureJira,
  FeatureLink,
  FeatureOverview,
  FeatureRepo,
  FeatureStatus,
  StatusChange,
  JiraAlignment,
  JiraConcert,
  JiraMove,
  JiraStage,
  JiraTrack,
  RepoOverview,
  RekeyPreview,
  TaskChangePlan,
  TaskChangeRepo,
  NewFeature,
  NextPlatform,
  NextPlatformResult,
  ReleaseStage,
  RepoEntry,
  RepoScripts,
  Result,
  DroppedRepo,
  RevisionState,
  AutopilotState,
  AutoStep,
  AutoSteps,
  StartFrom,
  ComponentChooser,
} from "../../shared/types.ts";
import { AUTO_STEPS } from "../../shared/types.ts";
import { type Effective, featureRoots, forLine, loadRepoConfig, type ResolvedLocalConfig } from "./config.ts";
import type { Agent, ModelChoice } from "../../shared/chat.ts";
import { movementName, roman } from "../../shared/movements.ts";
import { MAX_QUOTA_RESUMES } from "../../shared/quota.ts";
import { addPlatformToPlan, appendLog, writeDoc } from "./docs.ts";
import { STAGE_RANK } from "./jirafollow.ts";
import { jiraHeld } from "../../shared/jirakey.ts";
import { workStage } from "../../shared/linernotes.ts";
import * as g from "./git.ts";
import * as checkpoints from "./checkpoints.ts";
import { currentPlatform, endedPlatform, platformBlockers } from "./platforms.ts";
import { branchFor, branchTag, namingRules } from "./naming.ts";
import { addToConcertSprint, type IssueExtra, type Jira, jiraBrief, leadingKey, parseKey, readFeatureJira, writeFeatureJira } from "./jira.ts";
import { copyLocalFiles, DEFAULT_LOCAL_FILES, findLocalFiles } from "./localfiles.ts";
import { servesLine } from "../../shared/lines.ts";
import { prsGetSubtasks } from "../../shared/subtaskNeed.ts";
import { git, gitLong, LONG_RUN_TIMEOUT_MS, run } from "./run.ts";
import { GitHub, type PrForMove, remoteBranch } from "./github.ts";
import type { PullRequest } from "../../shared/github.ts";
import { discardWorktree, keepReason, trashDir } from "./retire.ts";
import { runScript } from "./scripts.ts";
import { pickSong } from "../../shared/songs.ts";
import { findPictures, freeHue, isPictureHue, isPictureIcon, pictureFor, pictureName, takenIcons } from "../../shared/pictures.ts";
import type { StateStore } from "./hallstores.ts";

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (e: unknown): Result<never> => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/** Ports per feature; each repo in it gets a block of 10. */
const PORTS_PER_FEATURE = 100;
// Not Caboose's 41000: the two can run side by side without their programs taking each other's ports.
const FIRST_PORT = 45000;

/** Why an issue was moved on, for the log. */
const STAGE_WHY: Record<JiraStage, string> = { active: "work on it has started", review: "a PR is open", done: "its work is merged" };
/** A move that failed (a field Jira wants, no connection), or a task waiting for a subtask nobody here moves, is tried again after this. */
const JIRA_RETRY_MS = 10 * 60_000;

/** Whether custom models name any model at all (an empty custom choice is no choice). */
const hasModels = (m: Feature["customModels"] | null | undefined): boolean =>
  Boolean(m && Object.values(m).some((x) => x?.feature?.model || x?.repo?.model));

/** Every hall at once (core/hallstores.ts): which is on screen, and each hall's folders. */
export type FeatureHalls = {
  /** The hall new features go to unless they name one. */
  active: () => string;
  /** A hall's settings, its folders laid over them (config.ts applyHall). */
  config: (hall: string) => ResolvedLocalConfig;
  /** Where a hall keeps its features' setup and archive logs. */
  logDir: (hall: string) => string;
  /** The hall a feature is in. */
  hallOf: (featureId: string) => string;
  /** Whether there is a hall with this id. */
  has: (hall: string) => boolean;
  /** The feature's record (with its chats, comments and visits) goes into another hall's state (HallStores.move). */
  move: (featureId: string, hall: string) => void;
};

export class Features {
  private store: StateStore;
  /** Without halls: one set of folders, `config`'s, and `logDir`. */
  private halls?: FeatureHalls;
  private config: ResolvedLocalConfig;
  private logDir: string;
  /** A Jira client when Jira is configured with a token, else null. */
  /** A Jira client for a line (its own Jira, or the general one); null when that is off or not set up. */
  private jira: (line?: string) => Jira | null;
  /** PRs, for moving one to a branch with a new Jira key. */
  private gh: GitHub;
  /** Told of every issue whose status was changed from here, before the window hears of it (overview.ts jiraMoved). */
  onJiraMoved: (key: string) => void = () => {};

  constructor(store: StateStore, config: ResolvedLocalConfig, logDir: string, jira: (line?: string) => Jira | null = () => null, gh: GitHub = new GitHub()) {
    this.store = store;
    this.config = config;
    this.logDir = logDir;
    this.jira = jira;
    this.gh = gh;
  }

  setConfig(config: ResolvedLocalConfig): void {
    this.config = config;
  }

  /** Features in every hall: each made in its own hall's folders, with its logs there. */
  useHalls(halls: FeatureHalls): void {
    this.halls = halls;
  }

  /** The settings with a hall's folders (the hall on screen's when none is named). */
  private configIn(hall: string | undefined): ResolvedLocalConfig {
    return this.halls && hall ? this.halls.config(hall) : this.config;
  }

  get(id: string): Feature | undefined {
    return this.store.get().features.find((f) => f.id === id);
  }

  /** `carry`: what a continued feature brings along (its Jira subtasks, where it came from). */
  /** `startAt`: per repo, the commit its branch starts from and a checkpoint laid over it as uncommitted changes (a fork). */
  /** The new feature is `starting` until the caller gives it its first chat; a caller that cannot says so (`started`). */
  async create(input: NewFeature, carry: { subtasks?: Record<string, string>; continuedFrom?: Feature["continuedFrom"]; startAt?: Record<string, StartAt>; jiraTrack?: Feature["jiraTrack"]; hasBrief?: boolean } = {}): Promise<Result<Feature>> {
    let made: string | undefined;
    try {
      const repos = (input.repos ?? []).map((name) => this.repoEntry(name));
      // No line chosen: the line of the first repo on one (so its folder and Jira are the line's from the start).
      const line = input.line?.trim() || repos.find((r) => r.line)?.line;
      // The hall is fixed now: a switch while the worktrees are made must not move it.
      const hall = input.hall ?? this.halls?.active();
      const eff = forLine(this.configIn(hall), line);
      const off = repos.filter((r) => !servesLine(r, line));
      if (off.length) return fail(`${off.map((r) => `${r.name} plays in the ${r.line} orchestra`).join(", ")}; this feature is played by ${line}.`);
      const level = eff.jira.level;
      // No task given, but the description starts with a key ("SHOP-8259 Feature toggle…"): that is the task,
      // if Jira knows it ("UTF-8 everywhere" starts with something that only looks like a key).
      if (!input.jira && level !== "off") {
        const key = leadingKey(input.text ?? input.title ?? "");
        const j = key ? this.jira(line) : null;
        if (key && (!j || (await j.issue(key).then(() => true, () => false)))) input = { ...input, jira: { key } };
      }
      if (level === "required" && !input.jira) return fail("Jira is required: link a task or create one.");
      const concertName = input.concert?.trim() || undefined;
      const concert = concertName ? this.concert(line, concertName) : undefined;
      if (concertName && !concert) return fail(`The Jira settings${line ? ` of the ${line} orchestra` : ""} have no concert named "${concertName}".`);

      // The task first: a failed Jira call should not leave a half-made feature.
      let task: string | undefined;
      let taskSummary = "";
      let brief: string | null = null;
      if (input.jira && level !== "off") {
        if ("key" in input.jira) {
          task = parseKey(input.jira.key) ?? undefined;
          if (!task) return fail(`"${input.jira.key}" is not a Jira key.`);
          const j = this.jira(line);
          if (j) {
            const issue = await j.issue(task);
            taskSummary = issue.summary;
            // What the task says, read in here: no agent has to be asked to.
            if (!carry.hasBrief) brief = jiraBrief(issue);
          }
        } else {
          const j = this.requireJira(line);
          const project = concert?.project ?? eff.jira.project;
          if (!project) return fail(`Set the Jira project in Configure${line ? ` (the ${line} orchestra)` : ""} to create tasks.`);
          taskSummary = input.jira.create.trim();
          if (!taskSummary) return fail("Give the new Jira task a summary.");
          task = await j.createTask(project, taskSummary, extraOf(concert));
          await addToConcertSprint(j, concert, task);
        }
      }

      const name = this.freeName(hall);
      const now = new Date().toISOString();
      const folder = join(eff.featuresRoot, name);
      mkdirSync(join(folder, ".context"), { recursive: true });
      if (task) writeFeatureJira(folder, { task, subtasks: carry.subtasks ?? {} });
      if (brief) writeDoc(folder, "brief", brief);
      const feature: Feature = {
        id: randomUUID(),
        ...(hall ? { hall } : {}),
        name,
        folder,
        ...(input.title?.trim() ? { title: input.title.trim() } : {}),
        // It moves on to active, review and done by itself (autoStatus, shared/linernotes.ts).
        status: "planning",
        statusLog: [{ at: now, status: "planning", by: "auto" }],
        createdAt: now,
        archived: false,
        starting: true,
        port: this.freePort(),
        repos: [],
        ...(line ? { line } : {}),
        ...(input.size && input.size !== "piece" ? { size: input.size } : {}),
        ...(hasModels(input.customModels) ? { customModels: input.customModels } : input.profile?.trim() ? { profile: input.profile.trim() } : {}),
        ...(input.wish ? { wish: input.wish } : {}),
        ...(input.tuneUp ? { tuneUp: input.tuneUp } : {}),
        ...(input.automation ? { automation: input.automation } : {}),
        ...(carry.continuedFrom ? { continuedFrom: carry.continuedFrom } : {}),
        ...(task ? { jiraTask: { key: task, ...(taskSummary ? { summary: taskSummary } : {}) } } : {}),
        ...(carry.jiraTrack ? { jiraTrack: carry.jiraTrack } : {}),
        ...(concert && level !== "off" ? { jiraConcert: concert.name } : {}),
      };
      this.store.update((s) => ({ ...s, features: [...s.features, feature] }));
      made = feature.id;
      this.paint(feature.id);
      for (const repo of repos) {
        const r = await this.addRepo(feature.id, repo.name, input.from?.[repo.name], carry.startAt?.[repo.name]);
        if (!r.ok) throw new Error(`${repo.name}: ${r.error}`);
      }
      return ok(this.get(feature.id)!);
    } catch (e) {
      // Half-made, it stays in the list, and its maker gives it no chat.
      if (made) this.started(made);
      return fail(e);
    }
  }

  /** Nothing will give the feature its first chat any more (it has one, or its making failed): the window may. */
  started(featureId: string): void {
    if (this.get(featureId)?.starting) this.patch(featureId, ({ starting: _s, ...x }) => x);
  }

  /** At start: what was being made when Superconductor quit is not any more, but for a wish, whose run carries on. */
  endStarting(): void {
    const s = this.store.get();
    const working = new Set((s.wishRuns ?? []).filter(startsChat).map((r) => r.featureId));
    for (const f of s.features) if (f.starting && !working.has(f.id)) this.started(f.id);
  }

  /** Adds a repo's worktree to the feature, its branch named with the feature's Jira task (its subtask comes with its PR). */
  async addRepo(featureId: string, repoName: string, from?: StartFrom, start?: StartAt): Promise<Result<void>> {
    const f = this.get(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    if (f.repos.some((r) => r.name === repoName)) return fail(`${repoName} is already in this feature.`);
    try {
      const repo = this.repoEntry(repoName);
      if (!servesLine(repo, f.line)) return fail(`${repo.name} plays in the ${repo.line} orchestra, and this feature is played by ${f.line}: a feature never mixes orchestras.`);
      const root = await g.repoRoot(repo.path);
      if (!root) return fail(`${repo.path} is not a git repository.`);
      if (from?.branch.trim()) return await this.takeOver(f, repo, root, from);
      // From a tag: its commit and the PR target, checked before anything is made.
      const tag = from?.tag ? await this.tagStart(root, from.tag) : null;
      if (tag && !tag.ok) return tag;

      // The repo's own key (a subtask carried over), else the task's, goes in the branch. Its subtask
      // is made when its PR is opened (subtasksForPrs): a repo that never ships leaves no issue behind.
      const jira = readFeatureJira(f.folder);
      const key = jira.subtasks[repo.name] ?? jira.task;

      await g.fetchOrigin(root).catch((e) => appLog.debug("features.fetchOrigin", "failed (ignored)", e)); // offline is fine: branch from what we have
      const defaultBase = await g.defaultBaseRef(root);
      const branch = await this.freeBranch(root, this.branchName(f, key, root));
      const path = join(f.folder, repo.name);
      if (existsSync(path)) return fail(`${path} already exists.`);
      let baseRef = defaultBase;
      let fromTag: FeatureRepo["fromTag"];
      if (tag?.ok) {
        const { name, commit, target } = tag.value;
        // The target is made on origin at the tag when it is not there yet (never pushed over when it is).
        const created = !(await g.refExists(root, `refs/remotes/origin/${target}`));
        if (created) {
          await gitLong(root, "push", "origin", `${commit}:refs/heads/${target}`);
          await gitLong(root, "fetch", "--quiet", "origin", `refs/heads/${target}:refs/remotes/origin/${target}`);
        }
        baseRef = `origin/${target}`;
        fromTag = { tag: name, commit, target, defaultBase, created };
        await g.addWorktree(root, path, branch, commit);
        appendLog(f.folder, {
          from: "superconductor",
          text: `New branch ${branch} for ${repo.name} from tag ${name}; PRs into ${target}${created ? " (created on origin)" : ""}.${target === g.shortBranch(defaultBase) ? "" : ` Once merged there, ${target} is to be merged into ${g.shortBranch(defaultBase)}.`}`,
        });
      } else if (start) {
        // A fork: from the commit the source was at, its uncommitted work laid over it (before setup runs).
        await g.addWorktree(root, path, branch, start.commit);
        if (start.snapshot) await checkpoints.applyTree(path, start.snapshot);
      } else await g.addWorktree(root, path, branch, baseRef);

      // The gitignored files it needs to run (.env, *.local.*), before setup runs.
      const scripts = this.scriptsFor(repo.name, root);
      const copied = await findLocalFiles(root, this.localFilePatterns(repo.name, root));
      const localBase = copyLocalFiles(root, path, copied);
      const fr: FeatureRepo = {
        name: repo.name,
        source: root,
        path,
        branch,
        baseRef,
        setup: scripts.setup ? "running" : "none",
        copied,
        localBase,
        ...(fromTag ? { fromTag } : {}),
      };
      // A feature on no line takes the line of its first repo that has one.
      this.patch(featureId, (x) => ({ ...x, repos: [...x.repos, fr], ...(!x.line && repo.line ? { line: repo.line } : {}) }));
      if (scripts.setup) void this.runSetup(featureId, fr, scripts.setup);
      return ok(undefined);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * A tag start, resolved: the tag's commit (tags fetched first) and the PR target, a valid branch name
   * (a leading "origin/" dropped). Nothing is made here: a bad tag or target fails before anything is.
   */
  private async tagStart(root: string, t: NonNullable<StartFrom["tag"]>): Promise<Result<{ name: string; commit: string; target: string }>> {
    const name = t.name.trim();
    const target = t.target.trim().replace(/^origin\//, "");
    if (!name) return fail("Which tag?");
    if (!(await g.hasRemote(root))) return fail("Starting from a tag needs the repo's origin: its PRs go into a branch there.");
    await g.fetchTags(root).catch((e) => appLog.debug("features.fetchTags", "failed (ignored)", e)); // offline: the tags we have
    let commit: string;
    try {
      commit = await git(root, "rev-parse", "--verify", "--quiet", `refs/tags/${name}^{commit}`);
    } catch (e) {
      appLog.debug("features.tagRelease.verifyTag", "failed (ignored)", e);
      return fail(`There is no tag ${name} here or on origin.`);
    }
    if (!target) return fail("Which branch should its PRs go into?");
    try {
      await git(root, "check-ref-format", "--branch", target);
    } catch (e) {
      appLog.debug("features.tagRelease.checkBranchName", "failed (ignored)", e);
      return fail(`"${target}" is not a valid branch name.`);
    }
    return ok({ name, commit, target });
  }

  /**
   * Takes over an existing branch (or a PR's) for a repo, instead of a new one: a worktree that already
   * has it checked out on this machine is moved into the feature (its uncommitted work, local files
   * and installed dependencies with it); else the local branch, or origin's (tracked), is checked out;
   * a PR from a fork is checked out by gh (with a remote for the fork). Its branch is never renamed, no
   * subtask is created for it, and a Jira key in its name (or the PR's title) links the feature's task
   * when it has none, else becomes the repo's subtask.
   */
  private async takeOver(f: Feature, repo: RepoEntry, root: string, from: StartFrom): Promise<Result<void>> {
    if (from.revive) return this.revive(f, repo, root, from.branch);
    const wanted = from.branch.trim();
    const holder = this.store.get().features.find((x) => !x.archived && x.repos.some((r) => r.source === root && r.branch === wanted));
    if (holder) return fail(`${wanted} is already in the feature ${holder.title || holder.name} here.`);
    const path = join(f.folder, repo.name);
    if (existsSync(path)) return fail(`${path} already exists.`);
    await g.fetchOrigin(root).catch((e) => appLog.debug("features.fetchOrigin", "failed (ignored)", e));
    const baseRef = from.pr && (await g.refExists(root, `refs/remotes/origin/${from.pr.base}`)) ? `origin/${from.pr.base}` : await g.defaultBaseRef(root);
    mkdirSync(f.folder, { recursive: true });

    let branch = wanted;
    let movedFrom: string | undefined;
    const wt = await g.worktreeOf(root, wanted);
    if (wt) {
      if (wt.main) return fail(`${wanted} is checked out in the repo's main checkout (${wt.path}). Switch that checkout to another branch first: Superconductor never moves a main checkout.`);
      if (wt.locked) return fail(`The worktree ${wt.path}, which has ${wanted} checked out, is locked: unlock it first (git worktree unlock).`);
      await g.moveWorktree(root, wt.path, path);
      movedFrom = wt.path;
    } else if (await g.branchExists(root, wanted)) {
      await g.addWorktreeForBranch(root, path, wanted);
      if (!(await g.hasUpstream(path)) && (await g.refExists(root, `refs/remotes/origin/${wanted}`))) await git(path, "branch", "--set-upstream-to", `origin/${wanted}`);
    } else if (await g.refExists(root, `refs/remotes/origin/${wanted}`)) {
      await gitLong(root, "worktree", "add", "--track", "-b", wanted, path, `origin/${wanted}`);
    } else if (from.pr) {
      // A PR from a fork: gh adds the fork as a remote and checks out its branch (pushing needs the
      // author to allow edits by maintainers).
      await gitLong(root, "worktree", "add", "--detach", path, baseRef);
      await run("gh", ["pr", "checkout", String(from.pr.number)], path, undefined, LONG_RUN_TIMEOUT_MS);
      branch = await git(path, "branch", "--show-current");
    } else return fail(`There is no branch ${wanted} here or on origin.`);

    // Named as it is on origin: a branch pushed under another name (Caboose pushed under the Jira
    // key's) is known by that name, its PR's, and a plain `git push` refuses mismatched names.
    const renamed = await this.matchUpstreamName(root, path, branch);
    const localName = branch;
    branch = renamed ?? branch;

    // Moved: already set up, with its local files. Else as a new worktree.
    const scripts = this.scriptsFor(repo.name, root);
    let copied: string[] = [];
    let localBase: Record<string, string> = {};
    if (!movedFrom) {
      copied = await findLocalFiles(root, this.localFilePatterns(repo.name, root));
      localBase = copyLocalFiles(root, path, copied);
    }
    const runSetup = !movedFrom && Boolean(scripts.setup);
    const fr: FeatureRepo = {
      name: repo.name,
      source: root,
      path,
      branch,
      baseRef,
      setup: runSetup ? "running" : "none",
      ...(copied.length ? { copied, localBase } : {}),
      adopted: {
        ...(from.pr ? { pr: from.pr.number, author: from.pr.author, ...(from.pr.mine ? {} : { byOther: true }) } : {}),
        ...(movedFrom ? { movedFrom } : {}),
      },
    };
    this.patch(f.id, (x) => ({ ...x, repos: [...x.repos, fr], ...(!x.line && repo.line ? { line: repo.line } : {}) }));
    if (runSetup) void this.runSetup(f.id, fr, scripts.setup!);

    // A Jira key in the branch's name or the PR's title: the feature's task if it has none, else the repo's own.
    const level = this.eff(f.line ?? repo.line).jira.level;
    const project = this.eff(f.line ?? repo.line).jira.project;
    const key = [branch, from.pr?.title ?? ""].map((t) => parseKey(t)).find((k) => k && (!project || k.startsWith(`${project}-`)));
    if (key && level !== "off") {
      const jira = readFeatureJira(f.folder);
      if (!jira.task) {
        writeFeatureJira(f.folder, { ...jira, task: key });
        this.noteTask(f.id, { key });
        const j = (() => {
          try {
            return this.jira(f.line ?? repo.line);
          } catch (e) {
            appLog.debug("features.startSetup.jira", "failed (ignored)", e);
            return null;
          }
        })();
        if (j) void j.issue(key).then((i) => this.noteTask(f.id, { key, summary: i.summary }), () => {});
      } else if (key !== jira.task && !jira.subtasks[repo.name]) writeFeatureJira(f.folder, { ...jira, subtasks: { ...jira.subtasks, [repo.name]: key } });
    }

    appendLog(f.folder, {
      from: "superconductor",
      text: [
        `Took over ${repo.name}'s branch ${branch}${from.pr ? ` (PR #${from.pr.number} by ${from.pr.author}: ${from.pr.title}, ${from.pr.url})` : ""} instead of starting a new one.`,
        movedFrom ? `Its worktree was moved here from ${movedFrom}, with its uncommitted work.` : "",
        renamed ? `Its local name was ${localName}; it is now ${branch}, as on origin and in its PR.` : "",
        from.pr && !from.pr.mine ? `It is ${from.pr.author}'s PR: commits pushed to it land in their PR. Keep its history (no force-push, no rebase of what is pushed) unless the user says otherwise.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
    return ok(undefined);
  }

  /**
   * Drops a repo from the feature: its archive script runs and its worktree goes (uncommitted work
   * with it: the window says so first). archive: its branch is kept and the repo is noted in
   * `dropped`, to be revived later; delete: its branch is deleted here and on origin (never a main
   * branch or someone else's taken-over one). Its PR is the caller's (closed on delete).
   */
  async dropRepo(featureId: string, repoName: string, mode: "archive" | "delete", pr?: number): Promise<Result<{ warnings: string[] }>> {
    const f = this.get(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    const r = f.repos.find((x) => x.name === repoName);
    if (!r) return fail(`${repoName} is not in this feature.`);
    const warnings: string[] = [];
    const warn = (what: string, e: unknown) => warnings.push(`${what}: ${(e as Error).message.split("\n")[0]}`);
    if (existsSync(r.path)) {
      const archive = this.scriptsFor(r.name, r.source).archive;
      if (archive) await runScript(archive, r.path, this.logFile(f, r.name), this.scriptEnv(featureId, r.name), this.config.bashPath).catch((e) => warn("archive script", e));
      await discardWorktree(r, trashDir(f)).catch((e) => warn("removing the worktree", e));
    }
    const deleted: string[] = [];
    if (mode === "delete" && !keepReason(r)) {
      await git(r.source, "branch", "-D", r.branch).then(
        () => deleted.push(r.branch),
        (e) => /not found/.test((e as Error).message) || warn(`deleting ${r.branch}`, e),
      );
      await gitLong(r.source, "push", "origin", "--delete", r.branch).then(
        () => deleted.push(`origin/${r.branch}`),
        (e) => /remote ref does not exist|unable to delete|does not appear to be a git repository|No such remote/.test((e as Error).message) || warn(`deleting origin/${r.branch}`, e),
      );
    }
    const record: DroppedRepo = {
      name: r.name,
      branch: r.branch,
      baseRef: r.baseRef,
      source: r.source,
      droppedAt: new Date().toISOString(),
      ...(pr ? { pr } : {}),
      ...(r.adopted ? { adopted: r.adopted } : {}),
      ...(r.fromTag ? { fromTag: r.fromTag } : {}),
    };
    this.patch(featureId, (x) => {
      const repos = x.repos.filter((y) => y.name !== repoName);
      const others = (x.dropped ?? []).filter((d) => !(d.name === repoName && d.branch === r.branch));
      const dropped = mode === "archive" ? [...others, record] : others;
      const { dropped: _d, ...rest } = x;
      return { ...rest, repos, ...(dropped.length ? { dropped } : {}) };
    });
    appendLog(f.folder, {
      from: "user",
      text:
        mode === "archive"
          ? `Dropped ${r.name} from the feature, archived: its worktree is gone; its branch ${r.branch}${pr ? ` and PR #${pr}` : ""} are kept, to be revived later.`
          : `Dropped ${r.name} from the feature, deleted${deleted.length ? `: ${deleted.join(", ")}` : ` (its branch ${r.branch} was kept: ${keepReason(r) ?? "it could not be deleted"})`}.`,
    });
    return ok({ warnings });
  }

  /** A repo the feature dropped (archived), back on its branch as it was: a fresh worktree, set up as usual. */
  private async revive(f: Feature, repo: RepoEntry, root: string, branch: string): Promise<Result<void>> {
    const d = (f.dropped ?? []).findLast((x) => x.name === repo.name && x.branch === branch);
    if (!d) return fail(`${repo.name}'s branch ${branch} was not dropped from this feature.`);
    const path = join(f.folder, repo.name);
    if (existsSync(path)) return fail(`${path} already exists.`);
    const wt = await g.worktreeOf(root, branch);
    if (wt) return fail(`${branch} is checked out in ${wt.path} now: take it over from there instead.`);
    await g.fetchOrigin(root).catch((e) => appLog.debug("features.fetchOrigin", "failed (ignored)", e));
    if (await g.branchExists(root, branch)) await g.addWorktreeForBranch(root, path, branch);
    else if (await g.refExists(root, `refs/remotes/origin/${branch}`)) await gitLong(root, "worktree", "add", "--track", "-b", branch, path, `origin/${branch}`);
    else return fail(`${branch} is gone, here and on origin: start ${repo.name} afresh instead.`);
    const scripts = this.scriptsFor(repo.name, root);
    const copied = await findLocalFiles(root, this.localFilePatterns(repo.name, root));
    const localBase = copyLocalFiles(root, path, copied);
    const fr: FeatureRepo = {
      name: repo.name,
      source: root,
      path,
      branch,
      baseRef: d.baseRef,
      setup: scripts.setup ? "running" : "none",
      copied,
      localBase,
      ...(d.adopted ? { adopted: d.adopted } : {}),
      ...(d.fromTag ? { fromTag: d.fromTag } : {}),
    };
    this.patch(f.id, (x) => {
      const dropped = (x.dropped ?? []).filter((y) => y !== d && !(y.name === d.name && y.branch === d.branch));
      const { dropped: _d, ...rest } = x;
      return { ...rest, repos: [...x.repos, fr], ...(dropped.length ? { dropped } : {}) };
    });
    if (scripts.setup) void this.runSetup(f.id, fr, scripts.setup);
    appendLog(f.folder, { from: "user", text: `Revived ${repo.name} on its branch ${branch} (dropped ${d.droppedAt.slice(0, 10)}).` });
    return ok(undefined);
  }

  /**
   * A local branch that tracks an origin branch of another name is renamed to that name (when it is
   * free here); returns the new name, or null when nothing changed. Only for taken-over branches:
   * origin's name is theirs, and the one their PR has.
   */
  private async matchUpstreamName(root: string, path: string, branch: string): Promise<string | null> {
    const upstream = await git(path, "rev-parse", "--abbrev-ref", `${branch}@{upstream}`).catch(() => "");
    const remote = upstream.startsWith("origin/") ? upstream.slice(7) : "";
    if (!remote || remote === branch || (await g.branchExists(root, remote))) return null;
    await g.renameBranch(path, branch, remote);
    return remote;
  }

  /**
   * Taken-over repos whose local branch is named otherwise than on origin (taken over before this was
   * done on takeover) get origin's name. Run at start; a rename is noted in the feature's log.
   */
  async matchAdoptedNames(): Promise<void> {
    for (const f of this.store.get().features) {
      if (f.archived) continue;
      for (const r of f.repos) {
        if (!r.adopted || !existsSync(r.path)) continue;
        const to = await this.matchUpstreamName(r.source, r.path, r.branch).catch(() => null);
        if (!to) continue;
        this.setBranch(f.id, r.name, to);
        appendLog(f.folder, { from: "superconductor", text: `${r.name}'s branch ${r.branch} is now called ${to}, as on origin and in its PR (a plain git push needs the names to match).` });
      }
    }
  }

  /** Runs archive scripts, removes the worktrees and keeps the branches and the folder. */
  async archive(featureId: string): Promise<Result<void>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    try {
      for (const r of f.repos) {
        const archive = this.scriptsFor(r.name, r.source).archive;
        if (archive && existsSync(r.path)) {
          await runScript(archive, r.path, this.logFile(f, r.name), this.scriptEnv(featureId, r.name), this.config.bashPath);
        }
        if (existsSync(r.path)) await g.removeWorktree(r.source, r.path);
      }
      await checkpoints.dropTurns(f, this.store.get().chats.filter((c) => c.featureId === featureId).map((c) => c.id));
      this.patch(featureId, (x) => ({ ...x, archived: true }));
      return ok(undefined);
    } catch (e) {
      return fail(e);
    }
  }

  /** Runs a repo's archive script, if it has one, logging to its setup log. */
  async runArchiveScript(featureId: string, r: FeatureRepo): Promise<void> {
    const f = this.get(featureId);
    const archive = this.scriptsFor(r.name, r.source).archive;
    if (!f || !archive || !existsSync(r.path)) return;
    const code = await runScript(archive, r.path, this.logFile(f, r.name), this.scriptEnv(featureId, r.name), this.config.bashPath);
    if (code !== 0) throw new Error(`exited with code ${code} (see logs/setup-${r.name}.log)`);
  }

  /** The feature's setup/archive logs: [file name, text]. */
  logs(featureId: string): [string, string][] {
    const f = this.get(featureId);
    if (!f) return [];
    return f.repos.flatMap((r): [string, string][] =>
      existsSync(this.logFile(f, r.name)) ? [[`setup-${r.name}.log`, readFileSync(this.logFile(f, r.name), "utf8")]] : [],
    );
  }

  /** Forgets an archived or deleted feature: its record, review comments and logs. */
  forget(featureId: string): void {
    const f = this.get(featureId);
    if (!f) return;
    for (const r of f.repos) rmSync(this.logFile(f, r.name), { force: true });
    this.store.update((s) => ({ ...s, features: s.features.filter((x) => x.id !== featureId), comments: s.comments.filter((c) => c.featureId !== featureId) }));
  }

  /** Checks the kept branches out again in the same places. */
  async restore(featureId: string): Promise<Result<void>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    try {
      for (const r of f.repos) {
        if (!(await g.branchExists(r.source, r.branch))) return fail(`Branch ${r.branch} no longer exists in ${r.name}.`);
        if (existsSync(r.path)) return fail(`${r.path} already exists.`);
      }
      mkdirSync(join(f.folder, ".context"), { recursive: true });
      for (const r of f.repos) await g.addWorktreeForBranch(r.source, r.path, r.branch);
      this.patch(featureId, (x) => ({
        ...x,
        archived: false,
        port: this.freePort(featureId),
        // The local files went with the old worktree: without their baselines they are offered as new, not as deleted here.
        repos: x.repos.map(({ localBase: _b, localDrift: _d, localKept: _k, ...r }) => ({ ...r, setup: this.scriptsFor(r.name, r.source).setup ? "running" : "none" })),
      }));
      for (const r of this.get(featureId)!.repos) {
        const setup = this.scriptsFor(r.name, r.source).setup;
        if (setup) void this.runSetup(featureId, r, setup);
      }
      return ok(undefined);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Copies the repo's local files from its main checkout again (they changed there), overwriting. What is
   * known of the others (deleted there, or only in the feature) stays: without its baseline, a file deleted
   * in the main checkout would pass for one made in the feature.
   */
  async copyLocalFilesAgain(featureId: string, repoName: string): Promise<Result<string[]>> {
    const f = this.get(featureId);
    const r = f?.repos.find((x) => x.name === repoName);
    if (!f || !r || f.archived) return fail("Unknown or archived feature.");
    try {
      const files = await findLocalFiles(r.source, this.localFilePatterns(r.name, r.source));
      const localBase = copyLocalFiles(r.source, r.path, files);
      this.patch(featureId, (x) => ({
        ...x,
        repos: x.repos.map((y) => {
          if (y.name !== r.name) return y;
          const { localDrift, localKept, ...rest } = y;
          const drift = (localDrift ?? []).filter((d) => !(d.path in localBase));
          const kept = Object.entries(localKept ?? {}).filter(([p]) => !(p in localBase));
          return {
            ...rest,
            copied: files,
            localBase: { ...y.localBase, ...localBase },
            ...(drift.length ? { localDrift: drift } : {}),
            ...(kept.length ? { localKept: Object.fromEntries(kept) } : {}),
          };
        }),
      }));
      return ok(files);
    } catch (e) {
      return fail(e);
    }
  }

  /** The repo's patterns from the config (or the defaults), plus any in its own .devtools/config.json. */
  localFilePatterns(repoName: string, root: string): string[] {
    const configured = this.config.repos.find((r) => r.name === repoName)?.localFiles ?? DEFAULT_LOCAL_FILES;
    let inRepo: string[] = [];
    try {
      inRepo = loadRepoConfig(root).copy ?? [];
    } catch (e) {
      appLog.debug("features.localFilesOf.loadRepoConfig", "failed (ignored)", e);
      // a broken .devtools/config.json should not stop the feature
    }
    return [...configured, ...inRepo];
  }

  jiraOf(featureId: string): FeatureJira {
    const f = this.get(featureId);
    return f ? readFeatureJira(f.folder) : { subtasks: {} };
  }

  /** The moves Jira offers for the feature's task or a repo's subtask, for the user to pick from (manual Jira status). */
  async jiraMoves(featureId: string, key: string): Promise<Result<JiraMove[]>> {
    try {
      return ok(await this.manualJira(featureId, key).transitions(key));
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Moves the feature's task or a repo's subtask as the user picked (manual Jira status), and holds it: Superconductor
   * does not move it until the user gives it back. The new status's name.
   */
  async setJiraStatus(featureId: string, key: string, moveId: string): Promise<Result<string>> {
    try {
      const j = this.manualJira(featureId, key);
      const before = this.get(featureId)?.jiraTrack?.[key];
      // Held first, so a move under way stops before it (Jira.follow asks).
      this.track(featureId, key, { ...before, held: true });
      let status: string;
      try {
        status = await j.transition(key, moveId);
      } catch (e) {
        this.track(featureId, key, before);
        throw e;
      } finally {
        this.jiraChanged(key);
      }
      this.track(featureId, key, { ...before, held: true, status });
      this.logJira(featureId, `${key} set to ${status} by you: it stays there until you give it back.`);
      return ok(status);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Gives an issue the user holds back to Superconductor, in every feature that has it: from the status it has now it
   * follows the work again (followJira), forward only.
   */
  async giveBackJira(featureId: string, key: string): Promise<Result<void>> {
    try {
      const { status } = await this.manualJira(featureId, key).issue(key);
      this.jiraWaiting.clear();
      for (const f of this.store.get().features) if (f.id === featureId || (!f.archived && f.jiraTrack?.[key]?.held)) this.track(f.id, key, { status });
      this.logJira(featureId, `${key} (${status}) given back: Superconductor moves it as the work advances.`);
      return ok(undefined);
    } catch (e) {
      return fail(e);
    }
  }

  /** An issue's status was changed from here: a task that waited for it may be done now, in any feature. */
  private jiraChanged(key: string): void {
    this.jiraWaiting.clear();
    this.onJiraMoved(key);
  }

  /** What following an issue stands at (undefined: nothing kept). */
  private track(featureId: string, key: string, t: JiraTrack | undefined): void {
    this.patch(featureId, (x) => {
      const { [key]: _old, ...others } = x.jiraTrack ?? {};
      const next = t && Object.keys(t).length ? { ...others, [key]: t } : others;
      const { jiraTrack: _t, ...rest } = x;
      return Object.keys(next).length ? { ...rest, jiraTrack: next } : rest;
    });
  }

  private logJira(featureId: string, text: string): void {
    const f = this.get(featureId);
    if (f) appendLog(f.folder, { from: "superconductor", text });
  }

  /** The passes under way, by feature: one at a time, and archiving waits for it. */
  private following = new Map<string, Promise<boolean>>();
  /** Features whose next movement is starting: their issues go back to in progress, whatever an overview of the old one says. */
  private turning = new Set<string>();
  /** Issues Jira refused to move, until when they are left alone (by feature, key and stage). */
  private jiraRetry = new Map<string, number>();
  /** Tasks whose work is done but a subtask is not, until when Jira is not asked again: all dropped once an issue is moved or given back here. */
  private jiraWaiting = new Map<string, number>();

  /**
   * Manual Jira status: moves the feature's task and its repos' own issues on as the work advances, as an overview shows
   * it: in progress once there are changes, in review once a PR is open, done once all is merged. An issue is moved once
   * per stage, only forward, through Jira's own transitions (Jira.follow), and never while the user holds it. Whether
   * anything was moved. `now`: a pass of its own, after one under way, that also tries what is left alone for a while
   * (the last one before archiving; an issue just given back).
   */
  followJira(featureId: string, ov: Pick<FeatureOverview, "repos">, now = false): Promise<boolean> {
    const running = this.following.get(featureId);
    if (running) return now ? running.then(() => this.followJira(featureId, ov, true)) : running;
    const pass = this.followPass(featureId, ov, now)
      .catch((e: Error) => {
        appLog.warn("features.followJira", `could not follow ${this.get(featureId)?.name ?? featureId}'s issues: ${e.message}`);
        return false;
      })
      .finally(() => this.following.delete(featureId));
    this.following.set(featureId, pass);
    return pass;
  }

  private async followPass(featureId: string, ov: Pick<FeatureOverview, "repos">, now: boolean): Promise<boolean> {
    const f = this.get(featureId);
    if (!f || f.archived || f.kind === "chat" || this.turning.has(featureId)) return false;
    const eff = this.eff(f.line);
    if (eff.jiraStatus !== "manual" || eff.jira.level === "off") return false;
    // An overview from before a movement (or a renamed branch) is about other work.
    const repos = f.repos.flatMap((r) => ov.repos.find((x) => x.name === r.name && x.branch === r.branch) ?? []);
    if (repos.length !== f.repos.length) return false;
    const links = readFeatureJira(f.folder);
    const issues = new Map<string, RepoOverview[]>();
    for (const r of repos) {
      const own = links.subtasks[r.name];
      if (own && own !== links.task) issues.set(own, [...(issues.get(own) ?? []), r]);
    }
    // The task last: it is done only once its subtasks are.
    if (links.task) issues.set(links.task, repos);
    let j: Jira | null = null;
    let moved = false;
    for (const [key, its] of issues) {
      const stage = workStage(its);
      const held = () => jiraHeld(this.store.get().features, key);
      const track = this.get(featureId)?.jiraTrack?.[key];
      const retry = `${featureId} ${key} ${stage}`;
      if (!stage || held() || (track?.stage && STAGE_RANK[stage] <= STAGE_RANK[track.stage])) continue;
      if (!now && Math.max(this.jiraRetry.get(retry) ?? 0, this.jiraWaiting.get(retry) ?? 0) > Date.now()) continue;
      if (stage === "done" && this.unfinishedElsewhere(f, key)) continue;
      j ??= this.jira(f.line);
      if (!j) return moved;
      try {
        const r = await j.follow(key, stage, track?.status, held);
        if (!r) continue;
        if (r === "waiting") {
          this.jiraWaiting.set(retry, Date.now() + JIRA_RETRY_MS);
          continue;
        }
        if (r.moved) this.jiraChanged(key);
        moved ||= r.moved;
        if (held()) continue;
        this.track(featureId, key, { stage, ...(r.ours ? { status: r.status } : track?.status ? { status: track.status } : {}) });
        if (r.moved) this.logJira(featureId, `${key} moved to ${r.status} in Jira: ${STAGE_WHY[stage]}.`);
      } catch (e) {
        // Refused on the way, perhaps after a first move.
        this.jiraChanged(key);
        if (!this.jiraRetry.has(retry)) this.logJira(featureId, `Could not move ${key} on in Jira (${STAGE_WHY[stage]}): ${(e as Error).message}`);
        this.jiraRetry.set(retry, Date.now() + JIRA_RETRY_MS);
      }
    }
    return moved;
  }

  /** Whether another live feature with this issue still has work to do on it. */
  private unfinishedElsewhere(f: Feature, key: string): boolean {
    return this.store.get().features.some((x) => {
      if (x.id === f.id || x.archived || x.kind === "chat" || x.status === "done") return false;
      const l = readFeatureJira(x.folder);
      return l.task === key || Object.values(l.subtasks).includes(key);
    });
  }

  /** The Jira client to set `key`'s status with; throws unless the feature's orchestra is manual and the key is in its jira.txt. */
  private manualJira(featureId: string, key: string): Jira {
    const f = this.get(featureId);
    if (!f || f.archived) throw new Error("Unknown or archived feature.");
    const eff = this.eff(f.line);
    if (eff.jiraStatus !== "manual") throw new Error(`Jira status is automatic${f.line ? ` in the ${f.line} orchestra` : " without an orchestra"}: set it to manual in Configure → Orchestras to change it here.`);
    if (eff.jira.level === "off") throw new Error("Jira is off for this feature.");
    const links = readFeatureJira(f.folder);
    if (key !== links.task && !Object.values(links.subtasks).includes(key)) throw new Error(`${key} is not an issue of this feature.`);
    return this.requireJira(f.line);
  }

  /**
   * Links the feature's task (null unlinks it). Linking puts the task's key in every branch name; a
   * repo gets its subtask with its PR (`subtasksForPrs`), or now when its PR is open already.
   * Changing it to another task goes through `applyTaskChange`, with each
   * repo's preselected choice (`planTaskChange`).
   */
  async setTask(featureId: string, key: string | null, opts: RekeyOptions = {}): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const parsed = key === null ? undefined : parseKey(key);
    if (key !== null && !parsed) return fail(`"${key}" is not a Jira key.`);
    const now = readFeatureJira(f.folder);
    if (parsed && now.task && now.task !== parsed) {
      const plan = await this.planTaskChange(featureId, parsed);
      if (!plan.ok) return plan;
      return this.applyTaskChange(featureId, parsed, Object.fromEntries(plan.value.repos.map((r) => [r.repo, r.preselect])), opts);
    }
    writeFeatureJira(f.folder, { ...now, task: parsed ?? undefined });
    this.noteTask(featureId, parsed ? { key: parsed } : null);
    if (!parsed) return ok(noAlignment());
    this.fetchTaskSummary(f, parsed);
    return this.alignWithJira(featureId, undefined, opts, true);
  }

  /** The task's summary for the sidebar, when Jira answers (the overview fills it in later otherwise). */
  private fetchTaskSummary(f: Feature, key: string): void {
    const j = this.jiraOrNull(f.line);
    if (j) void j.issue(key).then((i) => this.noteTask(f.id, { key, summary: i.summary }), () => {});
  }

  private jiraOrNull(line?: string): Jira | null {
    try {
      return this.jira(line);
    } catch (e) {
      appLog.debug("features.jiraOrNull", "failed (ignored)", e);
      return null;
    }
  }

  /**
   * Keeps the feature's Jira task (key and summary) in its state, for the sidebar; null: unlinked.
   * Called when the task is linked, and with each overview (which reads it from jira.txt and Jira).
   */
  noteTask(featureId: string, task: { key: string; summary?: string } | null): void {
    const f = this.get(featureId);
    if (!f) return;
    const now = f.jiraTask;
    if (task === null ? !now : now?.key === task.key && (!task.summary || now.summary === task.summary)) return;
    this.patch(featureId, (x) => {
      const { jiraTask: _t, ...rest } = x;
      if (!task) return rest;
      const summary = task.summary ?? (now?.key === task.key ? now.summary : undefined);
      return { ...rest, jiraTask: { key: task.key, ...(summary ? { summary } : {}) } };
    });
  }

  /** Picks the orchestra's Jira concert the feature's new tasks and subtasks match; null: none. */
  async setConcert(featureId: string, name: string | null): Promise<Result<void>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const wanted = name?.trim() || null;
    const concert = wanted ? this.concert(f.line, wanted) : undefined;
    if (wanted && !concert) return fail(`The Jira settings${f.line ? ` of the ${f.line} orchestra` : ""} have no concert named "${wanted}".`);
    this.patch(featureId, (x) => {
      const { jiraConcert: _c, ...rest } = x;
      return concert ? { ...rest, jiraConcert: concert.name } : rest;
    });
    return ok(undefined);
  }

  /**
   * A story under the epic `epic` (in the epic's project, with the concert's labels and fields), to link a
   * feature to instead of the epic: subtasks straight under an epic are odd. Not linked here: the window
   * links the key it gets, as it would have linked the epic's. `line`/`concert`: the feature's, or the new
   * feature's when there is none yet.
   */
  async createStory(epic: string, summary: string, line?: string, concert?: string): Promise<Result<{ key: string; warning?: string }>> {
    const key = parseKey(epic);
    if (!key) return fail(`"${epic}" is not a Jira key.`);
    if (!summary.trim()) return fail("Give the new story a summary.");
    try {
      const c = concert ? this.concert(line, concert) : undefined;
      const j = this.requireJira(line);
      const story = await j.createStory(key, summary.trim(), extraOf(c));
      const warning = await addToConcertSprint(j, c, story);
      return ok({ key: story, ...(warning ? { warning } : {}) });
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * A new task in the line's Jira project, linked to the feature (its repos get subtasks with their PRs).
   * `link: false`: only made in Jira (the window then changes the feature's task to it, asking per repo).
   */
  async createTask(featureId: string, summary: string, link = true): Promise<Result<JiraAlignment & { task: string }>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    if (!summary.trim()) return fail("Give the new Jira task a summary.");
    try {
      const j = this.requireJira(f.line);
      const concert = this.featureConcert(f);
      if (f.jiraConcert && !concert) return fail(`The concert "${f.jiraConcert}" is no longer in the Jira settings: pick another, or none.`);
      const project = concert?.project ?? this.eff(f.line).jira.project;
      if (!project) return fail(`Set the Jira project in Configure${f.line ? ` (the ${f.line} orchestra)` : ""} to create tasks.`);
      const task = await j.createTask(project, summary.trim(), extraOf(concert));
      const warning = await addToConcertSprint(j, concert, task);
      if (!link) return ok({ ...noAlignment(), task, ...(warning ? { warning } : {}) });
      const r = await this.setTask(featureId, task);
      return r.ok ? ok({ ...r.value, task, ...(warning ? { warning } : {}) }) : fail(`Created ${task}, but: ${r.error}`);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Subtasks for repos without one (if Jira is connected), then each repo's key into its branch.
   * A repo whose branch cannot take a new key (a human reviews its PR, the PR is done, or a PR move
   * was not confirmed) gets no subtask, and is named in `refused`. `lazy` (linking a task): only a
   * repo whose PR is open already gets its subtask, and only where `prsGetSubtasks` says so; the
   * others take the task's key and get theirs with their PRs.
   */
  async alignWithJira(featureId: string, only?: string, opts: RekeyOptions = {}, lazy = false): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const out = noAlignment();
    try {
      const jira = readFeatureJira(f.folder);
      if (!jira.task) return fail("Link the feature to a Jira task first.");
      const j = lazy && !prsGetSubtasks(f, jira, this.eff(f.line).jira.level) ? null : this.jira(f.line);
      const repos = f.repos.filter((r) => !only || r.name === only);
      const refused = new Set<string>();
      if (j) {
        let summary: string | undefined;
        for (const r of repos) {
          if (jira.subtasks[r.name]) continue;
          const step = await this.moveStep(f, r);
          // No PR yet: the task's key for now, the subtask with the PR.
          if (lazy && step.kind !== "move" && !(step.kind === "refused" && step.pr)) continue;
          const why = blocked(step, opts);
          if (why) {
            out.refused.push({ repo: r.name, ...why });
            refused.add(r.name);
            continue;
          }
          summary ??= this.subtaskSummary(f, (await j.issue(jira.task)).summary);
          jira.subtasks[r.name] = await j.createSubtask(jira.task, `${r.name}: ${summary}`, extraOf(this.featureConcert(f)));
          out.created.push(jira.subtasks[r.name]);
          writeFeatureJira(f.folder, jira);
        }
      }
      await this.keysIntoBranches(f, jira, repos.filter((r) => !refused.has(r.name)), out, opts);
      return ok(out);
    } catch (e) {
      return out.created.length || out.renamed.length ? ok(out) : fail(e);
    }
  }

  /** Each repo's key (its own, else the task's) into its branch names, by the rules of `rekeyRepo`. */
  private async keysIntoBranches(f: Feature, jira: FeatureJira, repos: FeatureRepo[], out: JiraAlignment, opts: RekeyOptions = {}): Promise<void> {
    for (const r of repos) await this.rekeyRepo(f, r, jira.subtasks[r.name] ?? jira.task, opts, out);
  }

  /**
   * What giving a repo this key does to its branch (see RekeyStep): nothing when the key is in both
   * its local and its remote name already; else `moveStep`.
   */
  private async rekeyStep(f: Feature, r: FeatureRepo, key: string | undefined): Promise<RekeyStep> {
    if (!key || f.archived) return { kind: "none" };
    const upstream = await this.upstreamOf(r);
    const remote = remoteBranch(upstream);
    if (hasKey(r.branch, key) && (!upstream || (remote && hasKey(remote, key)))) return { kind: "none" };
    return this.moveStep(f, r);
  }

  /**
   * What a new key in the branch would take, whatever the key: a taken-over branch is left alone;
   * an unpushed one is renamed; a pushed one without a PR is pushed again under the new name; an open
   * (or draft) PR is moved to the new branch, unless a human reviews it; a merged or closed PR's work
   * is done. The old remote name is the upstream's (decision 197: pushed under another name).
   */
  private async moveStep(f: Feature, r: FeatureRepo): Promise<RekeyStep> {
    if (f.archived) return { kind: "none" };
    if (r.adopted) return { kind: "adopted" };
    const upstream = await this.upstreamOf(r);
    if (!upstream) return { kind: "rename" };
    const remote = remoteBranch(upstream);
    if (!remote) return { kind: "refused", why: `its branch tracks ${upstream}, not a branch on origin` };
    let pr: PullRequest | null;
    try {
      pr = await this.gh.pr(r.path, r.branch);
    } catch (e) {
      // No PRs off GitHub; on GitHub, not knowing is no reason to guess.
      const url = await git(r.path, "remote", "get-url", "origin").catch(() => "");
      if (/github\.com[:/]/.test(url)) return { kind: "refused", why: `could not tell whether ${remote} has a PR (${e instanceof Error ? e.message : String(e)})` };
      pr = null;
    }
    if (!pr) return { kind: "repush", remote };
    const info = { number: pr.number, url: pr.url, title: pr.title };
    if (pr.state === "MERGED" || pr.state === "CLOSED")
      return { kind: "refused", why: `its PR #${pr.number} is ${pr.state === "MERGED" ? "merged" : "closed"}: its work is done`, pr: info };
    const full = await this.gh.prForMove(r.path, pr.number);
    if (full.humanReviewer) return { kind: "refused", why: `${full.humanReviewer} reviews its PR #${pr.number}, so its branch stays as it is`, pr: info };
    return { kind: "move", remote, pr: full };
  }

  private upstreamOf(r: FeatureRepo): Promise<string> {
    return git(r.path, "rev-parse", "--abbrev-ref", `${r.branch}@{upstream}`).catch(() => "");
  }

  /**
   * Gives the repo's branch its key (`step`: worked out already), and notes what happened in `out`.
   * Unpushed: renamed. Pushed, no PR: renamed, pushed under the new name, the old remote branch
   * deleted. Open PR (with `movePr` only: the user confirmed): the same, plus an identical PR on the
   * new branch, and the old one closed with a link to it.
   */
  private async rekeyRepo(f: Feature, r: FeatureRepo, key: string | undefined, opts: RekeyOptions, out: JiraAlignment, step?: RekeyStep): Promise<void> {
    step ??= await this.rekeyStep(f, r, key);
    if (!key || step.kind === "none") return;
    if (step.kind === "adopted") return void out.skipped.push(r.name); // taken over: its name is not ours to change
    const why = blocked(step, opts);
    if (why) return void out.refused.push({ repo: r.name, ...why });
    if (step.kind === "rename") {
      const to = await this.freeBranch(r.source, this.branchName(f, key, r.source));
      await g.renameBranch(r.path, r.branch, to);
      this.setBranch(f.id, r.name, to);
      out.renamed.push({ repo: r.name, from: r.branch, to });
      return;
    }
    if (step.kind !== "repush" && step.kind !== "move") return;
    const to = await this.freeBranch(r.source, this.branchName(f, key, r.source), true);
    await g.renameBranch(r.path, r.branch, to);
    let pushed = false;
    try {
      await gitLong(r.path, "push", "-u", "origin", `${to}:${to}`);
      pushed = true;
      if (step.kind === "move") {
        const p = step.pr;
        const made = await this.gh.createPr(r.path, { head: to, base: p.base, title: p.title, body: p.body, draft: p.draft, labels: p.labels, assignees: p.assignees });
        this.setBranch(f.id, r.name, to);
        out.movedPr.push({ repo: r.name, from: p.number, to: made.number, url: made.url });
        await this.gh.closePr(r.path, p.number, `Moved to #${made.number} (Jira key changed to ${key})`);
      } else {
        this.setBranch(f.id, r.name, to);
        out.repushed.push({ repo: r.name, from: step.remote, to });
      }
    } catch (e) {
      if (this.get(f.id)?.repos.find((x) => x.name === r.name)?.branch === to) throw e; // the new PR is there: nothing to undo
      // Back as it was: the old name, tracking the old remote branch.
      if (pushed) await gitLong(r.path, "push", "origin", "--delete", to).catch((e) => appLog.debug("features.gitPushDelete", "failed (ignored)", e));
      await g.renameBranch(r.path, to, r.branch).catch((e) => appLog.debug("features.renameBranch", "failed (ignored)", e));
      await git(r.path, "branch", "--set-upstream-to", `origin/${step.remote}`, r.branch).catch((e) => appLog.debug("features.gitSetUpstream", "failed (ignored)", e));
      throw e;
    }
    await this.gh.deleteRemoteBranch(r.path, step.remote).catch((e: Error) =>
      appendLog(f.folder, { from: "superconductor", text: `${r.name}: ${step.remote} could not be deleted on origin after the rename to ${to} (${e.message}).` }),
    );
  }

  /**
   * What changing the repo's key would do to its branch, for the window to confirm or explain first.
   * null: to the feature's task; "": to a new key not known yet (a subtask about to be created).
   */
  async previewRekey(featureId: string, repo: string, key: string | null): Promise<Result<RekeyPreview>> {
    const f = this.get(featureId);
    const r = f?.repos.find((x) => x.name === repo);
    if (!f || !r) return fail("Unknown feature or repo.");
    const parsed = key === null ? readFeatureJira(f.folder).task : parseKey(key);
    if (key && !parsed) return fail(`"${key}" is not a Jira key.`);
    try {
      return ok(preview(key === "" ? await this.moveStep(f, r) : await this.rekeyStep(f, r, parsed ?? undefined)));
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * The dialog for changing the feature's task to `newKey`: its subtasks, and per repo its key now,
   * the choice preselected (a subtask of the new task named after the repo, else a new one; a key
   * linked by hand that is no subtask of the old task: kept) and what its branch would go through.
   */
  async planTaskChange(featureId: string, newKey: string): Promise<Result<TaskChangePlan>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const task = parseKey(newKey);
    if (!task) return fail(`"${newKey}" is not a Jira key.`);
    try {
      const jira = readFeatureJira(f.folder);
      const j = this.jiraOrNull(f.line);
      const issue = j ? await j.issue(task) : undefined;
      const subtasks = issue?.subtasks ?? [];
      // The old task's subtasks: a repo linked to one of them follows the task; another key was linked by hand.
      let oldSubs: Set<string> | undefined = new Set();
      if (jira.task && jira.task !== task && Object.keys(jira.subtasks).length) {
        oldSubs = j ? await j.issue(jira.task).then((i) => new Set((i.subtasks ?? []).map((s) => s.key)), () => undefined) : undefined;
      }
      const repos = await Promise.all(
        f.repos.map(async (r): Promise<TaskChangeRepo> => {
          const own = jira.subtasks[r.name];
          const current = own ?? jira.task;
          const isNewSub = own ? subtasks.some((s) => s.key === own) : false;
          const keep = own && own !== task && !isNewSub && !oldSubs?.has(own) ? own : undefined;
          const match = subtasks.find((s) => s.summary.trim().toLowerCase().startsWith(`${r.name.toLowerCase()}:`)) ?? subtasks.find((s) => namesRepo(s.summary, r.name));
          // A repo without a subtask of its own stays on the task: it gets one with its PR.
          const preselect = isNewSub ? own! : keep && oldSubs ? "keep" : match ? match.key : own === task || !own ? "task" : j ? "create" : "task";
          const step = current && hasKey(r.branch, preselect === "keep" ? current : preselect) ? ({ kind: "none" } as const) : await this.moveStep(f, r);
          return { repo: r.name, ...(current ? { current } : {}), ...(keep ? { keep } : {}), preselect, preview: preview(step) };
        }),
      );
      return ok({ task, ...(issue?.summary ? { summary: issue.summary } : {}), subtasks, canCreate: Boolean(j), repos });
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Changes the feature's task to `newKey`, each repo to the key chosen for it (`choices`: "create" a
   * subtask, "task" itself, "keep" its own key, or a subtask's key), then renames the branches by the
   * rules of `rekeyRepo`. A repo whose branch cannot follow keeps its key (written as its own) and is
   * named in `refused`.
   */
  async applyTaskChange(featureId: string, newKey: string, choices: Record<string, string>, opts: RekeyOptions = {}): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const task = parseKey(newKey);
    if (!task) return fail(`"${newKey}" is not a Jira key.`);
    const out = noAlignment();
    try {
      const jira = readFeatureJira(f.folder);
      const next: FeatureJira = { task, subtasks: { ...jira.subtasks } };
      const j = this.jiraOrNull(f.line);
      let summary: string | undefined;
      const follow: FeatureRepo[] = [];
      for (const r of f.repos) {
        const choice = choices[r.name] ?? (j && jira.subtasks[r.name] ? "create" : "task");
        const old = jira.subtasks[r.name] ?? jira.task;
        const wanted: string | null = choice === "create" ? "create" : choice === "task" ? task : choice === "keep" ? (jira.subtasks[r.name] ?? task) : parseKey(choice);
        if (!wanted) return fail(`"${choice}" is not a Jira key (${r.name}).`);
        if (wanted !== old) {
          const why = blocked(wanted === "create" ? await this.moveStep(f, r) : await this.rekeyStep(f, r, wanted), opts);
          if (why) {
            out.refused.push({ repo: r.name, ...why });
            if (old) next.subtasks[r.name] = old;
            continue;
          }
        }
        if (wanted === "create") {
          if (!j) return fail("Jira is not connected, so no subtask can be created: pick one, or the task itself.");
          try {
            summary ??= (await j.issue(task)).summary;
            next.subtasks[r.name] = await j.createSubtask(task, `${r.name}: ${summary}`, extraOf(this.featureConcert(f)));
            out.created.push(next.subtasks[r.name]);
          } catch (e) {
            out.refused.push({ repo: r.name, why: `its subtask could not be created: ${e instanceof Error ? e.message : String(e)}` });
            if (old) next.subtasks[r.name] = old;
            continue;
          }
        } else if (wanted === task) delete next.subtasks[r.name];
        else next.subtasks[r.name] = wanted;
        follow.push(r);
      }
      writeFeatureJira(f.folder, next);
      this.noteTask(featureId, { key: task });
      this.fetchTaskSummary(f, task);
      for (const r of follow) {
        try {
          await this.rekeyRepo(f, r, next.subtasks[r.name] ?? task, opts, out);
        } catch (e) {
          out.refused.push({ repo: r.name, why: `its key is ${next.subtasks[r.name] ?? task} now, but its branch was not renamed: ${e instanceof Error ? e.message : String(e)}` });
        }
      }
      return ok(out);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * Changes a feature's details; `by: "agent"` (SetChatTitle/SetFeatureTitle) never overwrites a title the user typed.
   * `"refresh"`: the user's Update blurb, written by an agent: it replaces any title and hands it back to the agents.
   */
  setDetails(featureId: string, details: FeatureDetails, by: "user" | "agent" | "refresh" = "user"): Result<void> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    if (by === "agent" && details.title !== undefined && f.titleByUser) return fail(`The user chose the title "${f.title ?? ""}"; it stays.`);
    if (details.size && f.platforms?.length && details.size !== "symphony") return fail("It has movements, so it is a symphony.");
    const line = details.line === undefined ? undefined : details.line?.trim() || null;
    if (line) {
      const off = f.repos.filter((r) => !servesLine(this.config.repos.find((x) => x.name === r.name) ?? {}, line));
      if (off.length) return fail(`${off.map((r) => r.name).join(", ")} ${off.length === 1 ? "plays" : "play"} in another orchestra.`);
    }
    const picture = details.picture;
    if (picture && (!isPictureIcon(picture.icon) || !isPictureHue(picture.hue))) return fail("There is no such picture.");
    const waitingFor = details.waitingFor === undefined ? undefined : details.waitingFor.replace(/\s+/g, " ").trim();
    if (waitingFor !== undefined && (details.status ?? f.status) !== "waiting") return fail("Only a feature that is waiting for deploy can say what it waits for.");
    this.patch(featureId, (f) => {
      const { line: _old, ...rest } = f;
      const next: Feature = {
        ...(line === undefined ? f : line === null ? rest : { ...rest, line }),
        ...(details.title !== undefined ? { title: details.title.trim() || undefined } : {}),
        // A title typed by the user wins over the agents' until they clear it.
        ...(details.title !== undefined && by === "user" ? { titleByUser: details.title.trim() ? true : undefined } : {}),
        ...(details.title !== undefined && by === "refresh" ? { titleByUser: undefined } : {}),
        ...(details.status && details.status !== f.status ? { status: details.status, statusLog: withStatus(f, details.status, by === "user" ? "you" : "auto").statusLog } : {}),
        ...(details.size ? { size: details.size } : {}),
        ...(picture ? { picture: { icon: picture.icon, hue: picture.hue, by: "user" as const } } : {}),
      };
      // Handed back: its title's words choose again (paint, below), in the tint it had.
      if (picture === null && next.picture) next.picture = { ...next.picture, by: "title" };
      // The note belongs to the waiting status only: any other status drops it, and an empty one clears it.
      if (next.status !== "waiting" || waitingFor === "") delete next.waitingFor;
      if (next.status === "waiting" && waitingFor) next.waitingFor = waitingFor;
      if (details.customModels !== undefined) {
        // Custom models and a profile exclude each other.
        const { customModels: _c, profile: _p, ...rest } = next;
        return hasModels(details.customModels) ? { ...rest, customModels: details.customModels! } : details.customModels === null && next.profile ? { ...rest, profile: next.profile } : rest;
      }
      if (details.profile !== undefined) {
        const { profile: _p, customModels: _c, ...rest } = next;
        return details.profile ? { ...rest, profile: details.profile } : rest;
      }
      return next;
    });
    if (details.title !== undefined || picture === null) this.paint(featureId);
    return ok(undefined);
  }

  /** The live features a picture must differ from, in every hall (background runs are never listed). */
  private pictured(but: string): Feature[] {
    return this.store.get().features.filter((f) => f.id !== but && !f.archived && !f.codaFor && !f.auditionFor);
  }

  /** Lets a feature's title choose its picture (shared/pictures.ts), unless its agent or the user has. */
  private paint(featureId: string): void {
    const f = this.get(featureId);
    if (!f || f.archived || f.codaFor || f.auditionFor) return;
    const picture = pictureFor(f, this.pictured(featureId));
    if (picture && picture !== f.picture) this.patch(featureId, (x) => ({ ...x, picture }));
  }

  /** Every live feature without a picture gets the one its title names (features from before there were pictures). */
  paintAll(): void {
    for (const f of this.store.get().features) if (!f.picture) this.paint(f.id);
  }

  /**
   * The agents' picture for a feature, in words ("shop", "fingerprint"): the best fit no other live feature has. Never
   * over one the user chose. Answers with what it looks like.
   */
  setPicture(featureId: string, words: string): Result<string> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    if (f.picture?.by === "user") return fail(`The user chose its picture (${pictureName(f.picture.icon)}); it stays.`);
    const others = this.pictured(featureId);
    const taken = takenIcons(others);
    const found = findPictures(words);
    const icon = found.find((i) => !taken.has(i));
    if (!icon) return fail(found.length ? `Other features have the pictures of "${words}"; name another thing.` : `No picture of "${words}"; name a common, concrete thing.`);
    this.patch(featureId, (x) => ({ ...x, picture: { icon, hue: x.picture?.hue ?? freeHue(others), by: "agent" } }));
    return ok(pictureName(icon));
  }

  /**
   * A standalone chat: named after a song like a feature, in its own folder
   * under the chats folder, with no repos (and no Jira) until it is promoted.
   */
  /** A standalone chat in the chats folder (`folder`: elsewhere, as a Coda run's). */
  createChat(extra: Pick<Feature, "title" | "codaFor" | "auditionFor" | "hall"> & { folder?: string } = {}): Result<Feature> {
    try {
      const { folder: at, hall: named, ...rest } = extra;
      const hall = named ?? this.halls?.active();
      const name = this.freeName(hall);
      const cfg = this.configIn(hall);
      const folder = at ?? join(cfg.chatsRoot ?? cfg.featuresRoot, name);
      mkdirSync(join(folder, ".context"), { recursive: true });
      const chat: Feature = { id: randomUUID(), ...(hall ? { hall } : {}), kind: "chat", name, folder, status: "active", createdAt: new Date().toISOString(), archived: false, port: this.freePort(), repos: [], ...rest };
      this.store.update((s) => ({ ...s, features: [...s.features, chat] }));
      this.paint(chat.id);
      return ok(this.get(chat.id)!);
    } catch (e) {
      return fail((e as Error).message);
    }
  }

  /**
   * A standalone chat becomes a feature. Its folder stays where it is, so the
   * agent's session (bound to its working folder) carries on; repos are added
   * to it as to any feature.
   */
  promote(id: string, opts: { size?: FeatureSize; title?: string } = {}): Result<Feature> {
    const f = this.get(id);
    if (!f || f.archived) return fail("Unknown or archived chat.");
    if (f.kind !== "chat") return fail("That is a feature already.");
    // A title the user changed in the promote dialog is theirs; otherwise the flag stays as it was.
    const typed = opts.title?.trim();
    this.patch(id, ({ kind: _k, ...x }) => ({
      ...x,
      // Its status so far (as a chat), so its first change does not claim the time before it.
      statusLog: statusLogOf(x),
      ...(typed ? { title: typed, ...(typed !== x.title ? { titleByUser: true } : {}) } : {}),
      ...(opts.size && opts.size !== "piece" ? { size: opts.size } : {}),
    }));
    this.paint(id);
    return ok(this.get(id)!);
  }

  /**
   * Moves a feature or standalone chat to another hall: its folder (worktrees, docs, artifacts and `.context/`)
   * goes under that hall's features folder (a chat's under its chats folder), each worktree is pointed at its
   * new place (`git worktree repair`: the main checkout stays where it is), its setup logs go to the hall's
   * logs, and its record moves into the hall's state with its chats, comments and visits. Refused for an
   * archived feature, the hall it is in, a repo being set up, or a folder of its name already there; nothing
   * is touched then. The chats' sessions are bound to the old folder: the caller ends them (Chats.forgetSessions).
   */
  async moveToHall(featureId: string, hall: string): Promise<Result<Feature>> {
    try {
      const halls = this.halls;
      if (!halls) return fail("There is only one hall.");
      if (!halls.has(hall)) return fail("That hall is gone.");
      const f = this.get(featureId);
      if (!f || f.archived) return fail("Unknown or archived feature.");
      if (halls.hallOf(f.id) === hall) return fail("It is in that hall already.");
      const running = f.repos.filter((r) => r.setup === "running").map((r) => r.name);
      if (running.length) return fail(`${running.join(", ")}: setup is still running; wait for it to finish.`);
      if (!existsSync(f.folder)) return fail(`Its folder is missing: ${f.folder}`);
      const cfg = this.configIn(hall);
      const root = f.kind === "chat" ? (cfg.chatsRoot ?? cfg.featuresRoot) : forLine(cfg, f.line).featuresRoot;
      const folder = join(root, f.name);
      if (existsSync(folder)) return fail(`There is a folder of that name there already: ${folder}`);
      // Its setup logs, where they are now (logFile follows the feature's hall, which changes below).
      const logs = f.repos.map((r) => this.logFile(f, r.name)).filter((p) => existsSync(p));
      const repos = f.repos.map((r) => ({ ...r, path: join(folder, r.name) }));
      mkdirSync(root, { recursive: true });
      movePath(f.folder, folder);
      try {
        for (const r of repos) if (existsSync(r.path)) await g.repairWorktree(r.source, r.path);
      } catch (e) {
        // Back where it was, so nothing is half-moved.
        movePath(folder, f.folder);
        for (const r of f.repos) if (existsSync(r.path)) await g.repairWorktree(r.source, r.path).catch((e) => appLog.debug("features.repairWorktree", "failed (ignored)", e));
        throw e;
      }
      // The logs follow it (best effort: they are only there to read).
      const logDir = halls.logDir(hall);
      for (const log of logs) {
        try {
          mkdirSync(logDir, { recursive: true });
          movePath(log, join(logDir, basename(log)));
        } catch (e) {
          appLog.debug("features.moveSetupLogs", "failed (ignored)", e);
          // left behind
        }
      }
      this.patch(f.id, (x) => ({ ...x, folder, repos }));
      halls.move(f.id, hall);
      return ok(this.get(f.id)!);
    } catch (e) {
      return fail(e);
    }
  }

  /**
   * A new feature carrying on an archived one: the chosen repos (fresh
   * branches from their base: the old ones were deleted), the same line,
   * title and Jira task (and the repos' subtasks), its brief, plan and
   * per-repo briefs, its log with a note, and every chat's transcript in
   * history/ for the agents to read. The chats themselves are carried over by
   * the caller (Chats).
   */
  async continueFrom(a: ArchivedFeature, opts: { repos: string[]; title?: string }): Promise<Result<Feature>> {
    const r = await this.carryOn(a, { repos: opts.repos, ...((opts.title ?? a.title) ? { title: opts.title ?? a.title } : {}) }, {
      subtasks: true,
      continuedFrom: { name: a.name, folder: a.folder, archivedAt: a.archivedAt },
      note: `Continues ${a.name} (archived ${a.archivedAt.slice(0, 10)}, ${a.folder}). Its chats are in history/.`,
    });
    if (!r.ok) return r;
    const to = r.value.folder;
    // Every chat's transcript, as the agents' way back into the conversation.
    try {
      if (existsSync(join(a.folder, "chats"))) {
        mkdirSync(join(to, "history"), { recursive: true });
        for (const f of readdirSync(join(a.folder, "chats")).filter((n) => n.endsWith(".md"))) cpSync(join(a.folder, "chats", f), join(to, "history", f));
      }
    } catch (e) {
      this.started(r.value.id); // the caller carries no chats over now
      throw e;
    }
    return r;
  }

  /**
   * A new live feature forked from one at turn `n` of its chat `chatId`: Encore (continueFrom) applied to a live
   * feature. The same line, Jira task, brief, plan, per-repo briefs and log; each chosen repo on a new branch from
   * where its branch was at that turn, with that turn's uncommitted work laid over it (the turn's checkpoint,
   * core/checkpoints.ts). A repo the chat has no checkpoint in (a repo chat's fork, for the other repos) starts
   * from its branch as it is now, committed work only. The source feature is not touched. The chats are carried
   * over by the caller (Chats.importHistory).
   */
  async forkAt(featureId: string, chatId: string, n: number, opts: { repos: string[]; title?: string }): Promise<Result<Feature>> {
    const src = this.get(featureId);
    if (!src || src.archived) return fail("Unknown or archived feature.");
    const repos = src.repos.filter((r) => opts.repos.includes(r.name));
    if (repos.length !== opts.repos.length) return fail(`Not in ${src.name}: ${opts.repos.filter((x) => !src.repos.some((r) => r.name === x)).join(", ")}.`);
    const startAt: Record<string, StartAt> = {};
    try {
      for (const r of repos) {
        const cp = await checkpoints.find(r.path, chatId, n);
        startAt[r.name] = cp ? { commit: cp.parent, snapshot: cp.sha } : { commit: await git(r.path, "rev-parse", "HEAD") };
      }
    } catch (e) {
      return fail(e);
    }
    if (!repos.some((r) => startAt[r.name].snapshot) && repos.length) return fail(`Turn ${n} of that chat was not saved in ${repos.map((r) => r.name).join(", ")}.`);
    const title = opts.title?.trim() || `${src.title || src.name} (fork)`;
    const chat = this.store.get().chats.find((c) => c.id === chatId);
    const which = chat ? `its chat "${chat.title}"` : "one of its chats";
    return this.carryOn(src, { repos: opts.repos, title }, { startAt, note: `Forked from ${src.name} (${src.folder}) at turn ${n} of ${which}. Its chats up to then are in history/.` });
  }

  /**
   * What Encore and Fork share: a new feature on the same line with the source's Jira task (and, for Encore, the
   * repos' subtasks: the old branches are gone; a fork's source still has its own), its brief, plan and per-repo
   * briefs, and its log with a note at the end.
   */
  private async carryOn(
    src: Pick<Feature, "name" | "folder" | "line" | "jiraTrack">,
    opts: { repos: string[]; title?: string },
    carry: { subtasks?: boolean; continuedFrom?: Feature["continuedFrom"]; startAt?: Record<string, StartAt>; note: string },
  ): Promise<Result<Feature>> {
    const known = opts.repos.filter((r) => this.config.repos.some((x) => x.name === r));
    const jira = readFeatureJira(src.folder);
    const level = this.eff(src.line).jira.level;
    // What the user held stays held; how far the old work was says nothing about the new branches.
    const held = Object.entries(src.jiraTrack ?? {}).flatMap(([key, t]) => (t.held ? [[key, { held: true, ...(t.status ? { status: t.status } : {}) }] as const] : []));
    const r = await this.create(
      {
        repos: known,
        ...(src.line ? { line: src.line } : {}),
        ...(opts.title ? { title: opts.title } : {}),
        ...(jira.task && level !== "off" ? { jira: { key: jira.task } } : {}),
      },
      {
        ...(carry.subtasks ? { subtasks: Object.fromEntries(Object.entries(jira.subtasks).filter(([repo]) => known.includes(repo))) } : {}),
        ...(carry.continuedFrom ? { continuedFrom: carry.continuedFrom } : {}),
        ...(carry.startAt ? { startAt: carry.startAt } : {}),
        ...(held.length ? { jiraTrack: Object.fromEntries(held) } : {}),
        hasBrief: existsSync(join(src.folder, "brief.md")),
      },
    );
    if (!r.ok) return r;
    // The caller carries the chats over after this; an error here means it never does.
    try {
      this.carryFiles(src.folder, r.value.folder, carry.note);
    } catch (e) {
      this.started(r.value.id);
      throw e;
    }
    return ok(this.get(r.value.id)!);
  }

  /** The source's brief, plan, per-repo briefs and log (with a note at its end) in the new feature's folder. */
  private carryFiles(fromFolder: string, to: string, text: string): void {
    const copy = (rel: string) => {
      const from = join(fromFolder, rel);
      if (existsSync(from) && !existsSync(join(to, rel))) cpSync(from, join(to, rel), { recursive: true });
    };
    for (const rel of ["brief.md", "plan.md", "briefs"]) copy(rel);
    const old = existsSync(join(fromFolder, "log.md")) ? readFileSync(join(fromFolder, "log.md"), "utf8") : "";
    const note = `\n- ${new Date().toISOString().slice(0, 16).replace("T", " ")} superconductor: ${text}\n`;
    const current = existsSync(join(to, "log.md")) ? readFileSync(join(to, "log.md"), "utf8") : "";
    writeFileSync(join(to, "log.md"), `${old.trimEnd()}${old ? "\n" : ""}${current}${note}`);
  }

  /**
   * Which components of a repo the feature touches, chosen by the agent or the
   * user; null or [] = all of them (by choice: the suggestion no longer
   * applies). `by` null: no choice, back to the suggestion. `was`: what counted
   * before, for the log note (else the previous choice).
   */
  setComponents(featureId: string, repo: string, components: string[] | null, by: ComponentChooser | null = "agent", was?: string[]): Result<void> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    if (!f.repos.some((r) => r.name === repo)) return fail(`${repo} is not in this feature.`);
    const list = by ? [...new Set((components ?? []).map((c) => c.trim()).filter(Boolean))].sort() : [];
    const before = was ?? f.components?.[repo] ?? [];
    const sameChoice = (f.componentsBy?.[repo] ?? null) === by && JSON.stringify(f.components?.[repo] ?? []) === JSON.stringify(list);
    this.patch(featureId, (x) => {
      const { [repo]: _old, ...others } = x.components ?? {};
      const { [repo]: _oldBy, ...othersBy } = x.componentsBy ?? {};
      const next = list.length ? { ...others, [repo]: list } : others;
      const nextBy = by ? { ...othersBy, [repo]: by } : othersBy;
      const { components: _c, componentsBy: _b, ...rest } = x;
      return { ...rest, ...(Object.keys(next).length ? { components: next } : {}), ...(Object.keys(nextBy).length ? { componentsBy: nextBy } : {}) };
    });
    if (!sameChoice) {
      const names = (l: string[]) => (l.length ? l.join(", ") : "all");
      const what = by ? `tracking ${list.length ? list.join(", ") : "all components"}` : "back to the suggested components";
      appendLog(f.folder, { from: by === "user" ? "user" : "superconductor", text: `${repo}: ${what} (was: ${names(before)})${by === "agent" ? ", set by the agent" : ""}.` });
    }
    return ok(undefined);
  }

  /** `<prefix>/<KEY>-<song>` with a Jira key, else `<prefix>/<song>-<tag>`; `-p<n>` from platform 2 on; renamed to pass the repo's own branch rule (core/naming.ts). */
  private branchName(f: Feature, key: string | undefined, repoRoot: string): string {
    return branchFor(namingRules(repoRoot), this.eff(f.line).branchPrefix, f.name, key, currentPlatform(f).n, branchTag(f.id));
  }

  /**
   * Ends the current platform and starts the next one, with its goal and
   * repos. The current one's work must be merged or closed (see
   * platformBlockers; `ov` is a fresh overview). Repos that stay get a new
   * branch from their base in the same worktree, so their chats carry on;
   * repos that leave have their worktree removed; new ones are added.
   */
  async nextPlatform(featureId: string, input: NextPlatform, ov: FeatureOverview, stagesFor: (repo: string) => ReleaseStage[]): Promise<Result<NextPlatformResult>> {
    await this.following.get(featureId);
    this.turning.add(featureId);
    try {
      return await this.startMovement(featureId, input, ov, stagesFor);
    } finally {
      this.turning.delete(featureId);
    }
  }

  private async startMovement(featureId: string, input: NextPlatform, ov: FeatureOverview, stagesFor: (repo: string) => ReleaseStage[]): Promise<Result<NextPlatformResult>> {
    const f = this.get(featureId);
    if (!f || f.archived) return fail("Unknown or archived feature.");
    const repos = [...new Set(input.repos)];
    if (!repos.length) return fail("Pick the repos the next movement is played by.");
    const blockers = platformBlockers(f, ov);
    if (blockers.length) return fail(`${movementName(currentPlatform(f).n, currentPlatform(f).goal)} is not finished: ${blockers.join("; ")}.`);
    for (const name of repos.filter((n) => !f.repos.some((r) => r.name === n))) {
      const entry = this.config.repos.find((r) => r.name === name);
      if (!entry) return fail(`${name} is not a configured repo.`);
      if (!servesLine(entry, f.line)) return fail(`${name} plays in the ${entry.line} orchestra, and this feature is played by ${f.line}.`);
    }
    const warnings: string[] = [];
    const jira = readFeatureJira(f.folder);
    const ended = endedPlatform(f, ov, jira, stagesFor);
    const n = ended.n + 1;
    const goal = input.goal?.trim() || undefined;
    const { jira: { level }, jiraStatus } = this.eff(f.line);
    const ownSubtasks = Boolean(jira.task) && level !== "off" && input.jira !== "reuse";
    // A second movement makes it a symphony.
    this.patch(featureId, (x) => ({
      ...withStatus(x, "planning", "auto"),
      size: "symphony",
      platforms: [...(x.platforms ?? []), ended],
      platform: { n, ...(goal ? { goal } : {}), startedAt: new Date().toISOString(), ...(ownSubtasks ? { ownSubtasks: true as const } : {}) },
    }));

    // Jira: new subtasks for the platform (with its PRs), or the old ones (and the task) back in progress.
    if (jira.task && level !== "off") {
      const manual = jiraStatus === "manual";
      const reuse = input.jira === "reuse";
      const all = [jira.task, ...(reuse ? repos.map((r) => jira.subtasks[r]).filter((k): k is string => Boolean(k)) : [])];
      // Manual: the task follows the new movement even when its subtasks are new; what the user holds stays put.
      const keys = manual ? all.filter((k) => !jiraHeld(this.store.get().features, k)) : reuse ? all : [];
      const j = keys.length ? this.jira(f.line) : null;
      if (keys.length && !j) warnings.push("Jira is not connected: move the task and subtasks back to in progress yourself.");
      for (const k of j ? keys : []) {
        // The new movement's work moves it on from there (followJira).
        const back = await j!.startProgress(k).catch((e: Error) => void warnings.push(`${k}: ${e.message}`));
        this.jiraChanged(k);
        if (manual) this.track(featureId, k, back ? { status: back } : {});
      }
      if (!reuse) {
        // New subtasks for the movement, made as each repo's PR is opened (named after its goal).
        for (const r of repos) delete jira.subtasks[r];
        writeFeatureJira(f.folder, jira);
      }
    }

    const merged = (repo: string) => ov.repos.find((x) => x.name === repo)?.pr?.state === "MERGED";
    const now = this.get(featureId)!;
    for (const r of now.repos) {
      try {
        if (repos.includes(r.name)) {
          // Same worktree, new branch from the (fetched) base: the repo's chat keeps its folder.
          await g.fetchOrigin(r.source).catch((e) => appLog.debug("features.fetchOrigin", "failed (ignored)", e));
          const branch = await this.freeBranch(r.source, this.branchName(now, jira.subtasks[r.name] ?? jira.task, r.source));
          // From a tag into the default branch: each movement starts at the tag again, not at the default's head.
          const start = r.fromTag && r.baseRef === r.fromTag.defaultBase ? r.fromTag.commit : r.baseRef;
          await g.switchToNewBranch(r.path, branch, start);
          this.setBranch(featureId, r.name, branch);
          if (merged(r.name)) await g.deleteBranch(r.source, r.branch).catch((e) => appLog.debug("features.deleteBranch", "failed (ignored)", e));
          appendLog(f.folder, { from: r.name, status: "queued", text: `${movementName(n, goal)}. New branch ${branch} from ${start === r.baseRef ? r.baseRef : `tag ${r.fromTag!.tag}`}.` });
        } else {
          // Not in the next platform: its worktree goes (its work is merged or closed; the chat stays).
          await g.removeWorktree(r.source, r.path);
          if (merged(r.name)) await g.deleteBranch(r.source, r.branch).catch((e) => appLog.debug("features.deleteBranch", "failed (ignored)", e));
          this.patch(featureId, (x) => ({ ...x, repos: x.repos.filter((y) => y.name !== r.name) }));
        }
      } catch (e) {
        warnings.push(`${r.name}: ${(e as Error).message}`);
      }
    }
    for (const name of repos.filter((x) => !now.repos.some((y) => y.name === x))) {
      const r = await this.addRepo(featureId, name);
      if (!r.ok) warnings.push(`${name}: ${r.error}`);
      else appendLog(f.folder, { from: name, status: "queued", text: `Joins in ${movementName(n, goal)}.` });
    }
    appendLog(f.folder, {
      from: "superconductor",
      text: `${movementName(ended.n, ended.goal)} ended; ${movementName(n, goal)} starts with ${repos.join(", ")}.${warnings.length ? ` Problems: ${warnings.join("; ")}` : ""}`,
    });
    addPlatformToPlan(f.folder, n, goal);
    return ok({ n, warnings });
  }

  /** Links another feature (live or archived) for context, or (null) unlinks it; noted in the log for the agents. */
  setLink(featureId: string, other: FeatureLink, linked: boolean): Result<void> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    if (other.featureId === featureId) return fail("A feature cannot be linked to itself.");
    const has = (f.links ?? []).some((l) => l.featureId === other.featureId);
    if (linked === has) return ok(undefined);
    this.patch(featureId, (x) => {
      const links = linked ? [...(x.links ?? []), other] : (x.links ?? []).filter((l) => l.featureId !== other.featureId);
      const { links: _l, ...rest } = x;
      return links.length ? { ...rest, links } : rest;
    });
    appendLog(f.folder, {
      from: "superconductor",
      text: linked
        ? `Linked to the feature ${other.name}${other.title ? ` (${other.title})` : ""} for context: its brief, plan, log, artifacts and chats can be read (see the instructions; LinkedFeatureChats for its chats).`
        : `No longer linked to the feature ${other.name}.`,
    });
    return ok(undefined);
  }

  /** The model a repo's chats start on in this feature, instead of the profile's; null: as the profile. */
  setRepoModel(featureId: string, repo: string, choice: (ModelChoice & { agent: Agent }) | null): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    this.patch(featureId, (x) => {
      const { [repo]: _old, ...others } = x.repoModels ?? {};
      const repoModels = choice ? { ...others, [repo]: choice } : others;
      const { repoModels: _r, ...rest } = x;
      return Object.keys(repoModels).length ? { ...rest, repoModels } : rest;
    });
    return ok(undefined);
  }

  /** At most how many revisions per repo (0: none); null: the default. */
  setRevisions(featureId: string, n: number | null): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 20)) return fail("Revisions: a whole number from 0 to 20.");
    this.patch(featureId, (x) => {
      const { revisions: _r, ...rest } = x;
      return n === null ? rest : { ...rest, revisions: n };
    });
    return ok(undefined);
  }

  /** How many more automatic resumes after the usage limit (0: none, the default). */
  setQuotaResumes(featureId: string, n: number): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    if (!Number.isInteger(n) || n < 0 || n > MAX_QUOTA_RESUMES) return fail(`Automatic resumes: a whole number from 0 to ${MAX_QUOTA_RESUMES}.`);
    this.patch(featureId, (x) => {
      const { quotaResumes: _q, ...rest } = x;
      return n ? { ...rest, quotaResumes: n } : rest;
    });
    return ok(undefined);
  }

  /** Autopilot on (its state, kept by the autopilot runner) or off (undefined). */
  setAutopilot(featureId: string, autopilot: AutopilotState | undefined): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    this.patch(featureId, (x) => {
      const { autopilot: _a, ...rest } = x;
      return autopilot ? { ...rest, autopilot } : rest;
    });
    return ok(undefined);
  }

  /** Snoozes it (shared/snooze.ts) or wakes it (undefined): kept on the feature, so it outlives restarts. */
  setSnooze(featureId: string, snooze: Snooze | undefined): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    this.patch(featureId, (x) => {
      const { snooze: _s, ...rest } = x;
      return snooze ? { ...rest, snooze } : rest;
    });
    return ok(undefined);
  }

  /** Mutes it in Offstage (the phone page) or unmutes it: kept on the feature, so it outlives restarts. */
  setOffstageMuted(featureId: string, on: boolean): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    this.patch(featureId, (x) => {
      const { offstageMuted: _m, ...rest } = x;
      return on ? { ...rest, offstageMuted: true } : rest;
    });
    return ok(undefined);
  }

  /** Which steps autopilot (or its wish) takes by itself: merged into the feature's; all on again drops the setting. */
  setAutoSteps(featureId: string, steps: AutoSteps): Result<void> {
    if (!this.get(featureId)) return fail("Unknown feature.");
    const known = new Set<string>(AUTO_STEPS.map((s) => s.value));
    if (Object.entries(steps).some(([k, v]) => !known.has(k) || typeof v !== "boolean")) return fail("Unknown autopilot step.");
    this.patch(featureId, (x) => {
      const { autoSteps: old, ...rest } = x;
      const merged = Object.fromEntries(Object.entries({ ...old, ...steps }).filter(([, v]) => v === false)) as AutoSteps;
      return Object.keys(merged).length ? { ...rest, autoSteps: merged } : rest;
    });
    return ok(undefined);
  }

  /** Steps autopilot (or Coda by itself) took for the feature: its ✈️ menu ticks them once they are past. */
  markAutoTaken(featureId: string, steps: AutoStep[]): void {
    const f = this.get(featureId);
    if (!f) return;
    const had = f.autoTaken ?? [];
    const add = steps.filter((s) => !had.includes(s));
    if (add.length) this.patch(featureId, (x) => ({ ...x, autoTaken: [...(x.autoTaken ?? []), ...add] }));
  }

  /** Where each repo's revisions stand (kept by the revision runner). */
  /** Coda has learnt from these merged PRs (core/codarun.ts). */
  /** Changes what an audition's host records (a failed post's error, cleared on the next try). */
  patchAudition(featureId: string, patch: Partial<NonNullable<Feature["auditionFor"]>>): void {
    this.patch(featureId, (x) => (x.auditionFor ? { ...x, auditionFor: { ...x.auditionFor, ...patch } } : x));
  }

  /** Changes what an automation's run records (its report, how the user took it on). */
  patchAutomation(featureId: string, patch: Partial<NonNullable<Feature["automation"]>>): void {
    this.patch(featureId, (x) => (x.automation ? { ...x, automation: { ...x.automation, ...patch } } : x));
  }

  setCoda(featureId: string, coda: NonNullable<Feature["coda"]>): void {
    if (this.get(featureId)) this.patch(featureId, (x) => ({ ...x, coda }));
  }

  setRevisionState(featureId: string, revision: Record<string, RevisionState>): void {
    if (this.get(featureId)) this.patch(featureId, (x) => ({ ...x, revision }));
  }

  /** Marks an earlier platform superseded (its releases stop counting), or counted again. */
  setPlatformSuperseded(featureId: string, n: number, superseded: boolean): Result<void> {
    const f = this.get(featureId);
    if (!f?.platforms?.some((p) => p.n === n)) return fail(`No earlier movement ${roman(n)}.`);
    this.patch(featureId, (x) => ({
      ...x,
      platforms: x.platforms!.map((p) => {
        if (p.n !== n) return p;
        const { superseded: _s, ...rest } = p;
        return superseded ? { ...rest, superseded: true } : rest;
      }),
    }));
    return ok(undefined);
  }

  /** A repo's scripts: the config's, plus what its .devtools/config.json adds (setup/archive only where the config has none). */
  scriptsFor(repoName: string, root: string): RepoScripts {
    const configured = this.config.repos.find((r) => r.name === repoName)?.scripts ?? {};
    let own: ReturnType<typeof loadRepoConfig> = {};
    try {
      own = loadRepoConfig(root);
    } catch (e) {
      appLog.debug("features.scriptsOf.loadRepoConfig", "failed (ignored)", e);
      // a broken .devtools/config.json should not stop the feature
    }
    const run = [...(configured.run ?? [])];
    if (own.run && !run.some((r) => r.command === own.run)) run.push({ name: run.some((r) => r.name === "run") ? "config.json" : "run", command: own.run });
    return {
      setup: configured.setup || own.setup,
      archive: configured.archive || own.archive,
      ...(run.length ? { run } : {}),
    };
  }

  /**
   * Links (or changes) the repo's own Jira issue (null: back to the feature's task) and puts the key
   * in its branch names (see `rekeyRepo`). When its branch cannot follow (a human reviews its PR, the
   * PR is done, or a PR move is not confirmed), nothing changes and the repo is named in `refused`.
   */
  async setSubtask(featureId: string, repo: string, key: string | null, opts: RekeyOptions = {}): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const j = readFeatureJira(f.folder);
    const out = noAlignment();
    const parsed = key === null ? undefined : parseKey(key);
    if (key !== null && !parsed) return fail(`"${key}" is not a Jira key.`);
    const r = f.repos.find((x) => x.name === repo);
    let step: RekeyStep | undefined;
    if (r && (parsed ?? j.task) !== (j.subtasks[repo] ?? j.task)) {
      try {
        step = await this.rekeyStep(f, r, parsed ?? j.task);
      } catch (e) {
        return fail(e);
      }
      const why = blocked(step, opts);
      if (why) return ok({ ...out, refused: [{ repo, ...why }] });
    }
    if (parsed) j.subtasks[repo] = parsed;
    else delete j.subtasks[repo];
    writeFeatureJira(f.folder, j);
    if (!r) return ok(out);
    try {
      await this.rekeyRepo(f, r, parsed ?? j.task, opts, out, step);
      return ok(out);
    } catch (e) {
      return fail(`Linked ${parsed ?? j.task ?? "no key"}, but the branch was not renamed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /**
   * Before PRs are opened for the repos `names`: each of them without a key of its own gets its
   * subtask (where `prsGetSubtasks` says the feature's repos get them) and its key into its branch.
   * This is where subtasks are made, so one exists only for a repo that ships. A subtask that cannot
   * be made does not hold the PR back: it goes out with the task's key, and `refused` says why.
   */
  async subtasksForPrs(featureId: string, names: string[], opts: RekeyOptions = {}): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    if (!f) return fail("Unknown feature.");
    const out = noAlignment();
    const jira = readFeatureJira(f.folder);
    if (!prsGetSubtasks(f, jira, this.eff(f.line).jira.level) || !this.jiraOrNull(f.line)) return ok(out);
    for (const name of names) {
      if (readFeatureJira(f.folder).subtasks[name] || !f.repos.some((r) => r.name === name)) continue;
      const r = await this.alignWithJira(featureId, name, opts);
      if (!r.ok) {
        out.refused.push({ repo: name, why: `its subtask could not be created: ${r.error}` });
        continue;
      }
      for (const k of Object.keys(out) as (keyof JiraAlignment)[]) (out[k] as unknown[]).push(...(r.value[k] as unknown[]));
    }
    return ok(out);
  }

  /** What a repo's new subtask is named after (after "<repo>: "): the movement's goal, else the task's summary. */
  private subtaskSummary(f: Feature, taskSummary: string): string {
    return currentPlatform(f).goal ?? taskSummary;
  }

  /** Creates the repo's subtask and puts its key in the repo's branch. */
  async createSubtask(featureId: string, repo: string, opts: RekeyOptions = {}): Promise<Result<JiraAlignment>> {
    const f = this.get(featureId);
    try {
      this.requireJira(f?.line);
    } catch (e) {
      return fail(e);
    }
    // A repo with a key of its own gets a new subtask in its place.
    if (f && readFeatureJira(f.folder).subtasks[repo]) {
      const jira = readFeatureJira(f.folder);
      if (!jira.task) return fail("Link the feature to a Jira task first.");
      const r = f.repos.find((x) => x.name === repo);
      if (r) {
        const why = blocked(await this.moveStep(f, r), opts);
        if (why) return ok({ ...noAlignment(), refused: [{ repo, ...why }] });
      }
      delete jira.subtasks[repo];
      writeFeatureJira(f.folder, jira);
    }
    return this.alignWithJira(featureId, repo, opts);
  }

  setBranch(featureId: string, repo: string, branch: string): void {
    this.patch(featureId, (f) => ({ ...f, repos: f.repos.map((r) => (r.name === repo ? { ...r, branch } : r)) }));
  }

  /** Environment for scripts and terminals; `repo` absent = the feature folder. */
  scriptEnv(featureId: string, repo?: string): Record<string, string> {
    const f = this.get(featureId);
    if (!f) return {};
    const i = repo ? f.repos.findIndex((r) => r.name === repo) : -1;
    const r = f.repos[i];
    return {
      DEVTOOLS_FEATURE: f.name,
      DEVTOOLS_FEATURE_PATH: f.folder,
      DEVTOOLS_FEATURE_PORT: String(f.port),
      DEVTOOLS_PORT: String(f.port + 10 * Math.max(0, i)),
      ...(r
        ? {
            DEVTOOLS_REPO: r.name,
            DEVTOOLS_WORKSPACE_PATH: r.path,
            DEVTOOLS_ROOT_PATH: r.source,
            DEVTOOLS_BRANCH: r.branch,
          }
        : {}),
    };
  }

  setupLog(featureId: string, repo: string): string {
    const f = this.get(featureId);
    if (!f || !existsSync(this.logFile(f, repo))) return "";
    return readFileSync(this.logFile(f, repo), "utf8");
  }

  private async runSetup(featureId: string, r: FeatureRepo, command: string): Promise<void> {
    const f = this.get(featureId)!;
    mkdirSync(dirname(this.logFile(f, r.name)), { recursive: true });
    writeFileSync(this.logFile(f, r.name), "");
    const set = (setup: FeatureRepo["setup"]) =>
      this.patch(featureId, (x) => ({ ...x, repos: x.repos.map((y) => (y.name === r.name ? { ...y, setup } : y)) }));
    try {
      const code = await runScript(command, r.path, this.logFile(f, r.name), this.scriptEnv(featureId, r.name), this.config.bashPath);
      set(code === 0 ? "ok" : "failed");
    } catch (e) {
      appendFileSync(this.logFile(f, r.name), `\n${(e as Error).message}\n`);
      set("failed");
    }
  }

  private repoEntry(name: string): RepoEntry {
    const repo = this.config.repos.find((r) => r.name === name);
    if (!repo) throw new Error(`No repository called "${name}" in the config.`);
    return repo;
  }

  private requireJira(line?: string): Jira {
    const j = this.jira(line);
    if (!j) throw new Error(`Jira is not set up${line && this.config.lines[line]?.jira ? ` for the ${line} orchestra` : ""}: add the site, email and API token in Configure.`);
    return j;
  }

  /** A concert of the line's Jira, by name. */
  private concert(line: string | undefined, name: string): JiraConcert | undefined {
    return this.eff(line).jira.concerts?.find((c) => c.name === name);
  }

  /** The concert the feature picked, while its orchestra's Jira still has it. */
  private featureConcert(f: Feature): JiraConcert | undefined {
    return f.jiraConcert ? this.concert(f.line, f.jiraConcert) : undefined;
  }

  /** The settings a feature on `line` works with. */
  private eff(line?: string): Effective {
    return forLine(this.config, line);
  }

  /** A song no feature has used (live or ended, in any hall) and with no folder of that name in `hall`. */
  private freeName(hall?: string): string {
    const s = this.store.get();
    // Songs of ended features too: each feature gets its own dot on the timeline, and names keep spreading from the favourite year.
    // Archived visits (state-archive.json) are on the timeline still: their names stay taken.
    const visits = [...s.visits, ...(this.store.archived?.().visits ?? [])];
    const taken = new Set([...s.features.map((f) => f.name), ...visits.map((v) => v.station)]);
    for (const root of featureRoots(this.configIn(hall))) if (existsSync(root)) for (const d of readdirSync(root)) taken.add(d);
    return pickSong(taken, this.config.favouriteYear);
  }

  /** `wanted`, else with -2, -3…: free here (and with `remote`, on origin as last fetched). */
  private async freeBranch(root: string, wanted: string, remote = false): Promise<string> {
    const taken = async (b: string) => (await g.branchExists(root, b)) || (remote && (await g.refExists(root, `refs/remotes/origin/${b}`)));
    let branch = wanted;
    for (let n = 2; await taken(branch); n++) branch = `${wanted}-${n}`;
    return branch;
  }

  /** The lowest free block of ports from 45000, skipping live features' blocks (every hall's: they all run at once). */
  private freePort(except?: string): number {
    const used = new Set(this.store.get().features.filter((f) => !f.archived && f.id !== except).map((f) => f.port));
    let port = FIRST_PORT;
    while (used.has(port)) port += PORTS_PER_FEATURE;
    return port;
  }

  private logFile(f: Feature, repo: string): string {
    return join(this.halls ? this.halls.logDir(this.halls.hallOf(f.id)) : this.logDir, `setup-${f.id}-${repo}.log`);
  }

  /**
   * A status change Superconductor makes by itself (the feature's work moved on, its wish's stage changed):
   * logged like the user's. Whether it changed.
   */
  setStatus(featureId: string, status: FeatureStatus, by: StatusChange["by"] = "auto"): boolean {
    const f = this.get(featureId);
    if (!f || f.archived || (f.status ?? "active") === status) return false;
    this.patch(featureId, (x) => {
      const next = withStatus(x, status, by);
      if (status !== "waiting") delete next.waitingFor;
      return next;
    });
    return true;
  }

  private patch(id: string, fn: (f: Feature) => Feature): void {
    this.store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === id ? fn(f) : f)) }));
  }
}

/** The top folder and name of the git repo containing `path`. */
/** What a concert writes on a new issue besides its project. */
/** Whether a branch name has the key (ABC-1 is not in ABC-12). */
export function hasKey(name: string, key: string): boolean {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9])${k}(?![0-9])`).test(name);
}

/** Whether a subtask's summary names the repo (as a word). */
function namesRepo(summary: string, repo: string): boolean {
  const r = repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_-])${r}($|[^A-Za-z0-9_-])`, "i").test(summary);
}

/** Where a fork's repo starts: its branch from `commit`, with a checkpoint's files laid over it as uncommitted changes. */
export type StartAt = { commit: string; snapshot?: string };

export const noAlignment = (): JiraAlignment => ({ created: [], renamed: [], skipped: [], repushed: [], movedPr: [], refused: [] });

/** `movePr`: the user confirmed that an open PR may move to a new branch (agents never may). */
export type RekeyOptions = { movePr?: boolean };

/** What giving a repo a new key takes; see `moveStep`. */
type RekeyStep =
  | { kind: "none" | "adopted" | "rename" }
  | { kind: "repush"; remote: string }
  | { kind: "move"; remote: string; pr: PrForMove }
  | { kind: "refused"; why: string; pr?: { number: number; url: string; title: string } };

/** Why the step cannot be taken (refused, or a PR move not confirmed); null: it can. */
function blocked(step: RekeyStep, opts: RekeyOptions): { why: string; needsConfirm?: true } | null {
  if (step.kind === "refused") return { why: step.why };
  if (step.kind === "move" && !opts.movePr)
    return { why: `its open PR #${step.pr.number} would have to move to a new branch, which the user confirms in the feature's Jira tab`, needsConfirm: true };
  return null;
}

function preview(step: RekeyStep): RekeyPreview {
  if (step.kind === "move") return { kind: "move", pr: { number: step.pr.number, url: step.pr.url, title: step.pr.title } };
  if (step.kind === "refused") return { kind: "refused", why: step.why, ...(step.pr ? { pr: step.pr } : {}) };
  return { kind: step.kind === "repush" ? "repush" : step.kind };
}

function extraOf(concert: JiraConcert | undefined): IssueExtra {
  return concert ? { labels: concert.labels, fields: concert.fields } : {};
}

export async function checkRepo(path: string): Promise<Result<RepoEntry>> {
  const root = await g.repoRoot(path);
  return root ? ok({ name: basename(root), path: root }) : fail(`${path} is not inside a git repository.`);
}

/** Git repos directly inside `folder`. */
export function scanRepos(folder: string): RepoEntry[] {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith(".") && existsSync(join(folder, d.name, ".git")))
      .map((d) => ({ name: d.name, path: join(folder, d.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) {
    appLog.debug("features.reposIn", "failed (ignored)", e);
    return [];
  }
}

/**
 * Moves a file or folder, across volumes too: a rename cannot cross them, so it is then copied (links as they
 * are written, so relative ones still hold) and the original removed; a copy that fails leaves nothing behind.
 */
export function movePath(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    try {
      cpSync(from, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
    } catch (copy) {
      rmSync(to, { recursive: true, force: true });
      throw copy;
    }
    rmSync(from, { recursive: true, force: true });
  }
}

/** The feature with a new status, the change added to its status log. */
export function withStatus(f: Feature, status: FeatureStatus, by: StatusChange["by"], at = new Date().toISOString()): Feature {
  return { ...f, status, statusLog: [...statusLogOf(f), { at, status, by }] };
}

/**
 * The feature's status log, started with the status it has had since it was made when it has none (a
 * feature from before the log, or a promoted chat): its earlier time then counts in its own phase,
 * not in the phase of its first change.
 */
export function statusLogOf(f: Pick<Feature, "statusLog" | "status" | "createdAt">): StatusChange[] {
  return f.statusLog?.length ? f.statusLog : [{ at: f.createdAt, status: f.status ?? "active", by: "auto" }];
}
