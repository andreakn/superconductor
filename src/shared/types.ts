// Shapes shared by the main process, the preload bridge and the renderer.
import type { DeckModelId, DeckReport, DeckSettings, DeckStatus } from "./deck.ts";
import type { PauseStatus } from "./pause.ts";
import type { InfoStatus } from "./deckinfo.ts";
import type { DeckSetups } from "./decksetup.ts";
import type { Automation, AutomationInput, AutomationRun, AutomationsOverview } from "./automations.ts";
import type { CodaOverview, Lesson } from "./coda.ts";
import type { TuningMute, TuningOverview } from "./tuning.ts";
import type { PlaybillRepo } from "./playbill.ts";
import type { AuditionAutopilot, AuditionDraft, AuditionList, AuditionPostpone, AuditionPosting, AuditionRun, AuditionTally, AuditionVerdict, PostedAudition, RepoAuditions } from "./auditions.ts";
import type { QuietHours, Snooze, SnoozeFor } from "./snooze.ts";
import type { Agent, AgentProfile, BuiltinAgent, Chat, ChatCommand, ChatEvent, Effort, Mode, Model, ModelChoice, ModelOption } from "./chat.ts";
import type { CommitList, DiffComment, FileChange, WorkspaceChanges } from "./diff.ts";
import type { GitHubStatus, MergeMethod, MergeOutcome, PrDetails, ReviewerEntity, SyncWay } from "./github.ts";
import type { SlackNudge, SlackPerson, SlackReviewInfo, SlackSend, SlackSent } from "./slack.ts";
import type { Claim, InstanceIdentity } from "./claims.ts";
import type { TodoList } from "./todolist.ts";
import type { WorkingChat } from "./working.ts";
import type { AgentRow } from "./agentsview.ts";
import type { WorkedMusic } from "./worklog.ts";
import type { TurnUsage } from "./linernotes.ts";
import type { SpeechModelId, SpeechModelStatus } from "./speech.ts";
import type { UsageRow } from "./usage.ts";
import type { Picture } from "./pictures.ts";
import type { AllowedSite, SiteScope } from "./pageurls.ts";

export type SetupState = "none" | "running" | "ok" | "failed";

/** A repo's scripts: setup when a worktree is made, named run scripts, archive before it is removed. */
export type RepoScripts = {
  setup?: string;
  archive?: string;
  run?: { name: string; command: string }[];
};

/** A release stage: a name and the tag pattern (glob) that marks it, e.g. test = *_TEST_v*. */
export type ReleaseStage = { name: string; pattern: string };
/** The lowest tags of one stage that carry a change (one per tag prefix, for repos with several services). */
export type StageRelease = { stage: string; tags: string[] };
/**
 * What runs in an environment, from the repo's .devtools/running.sh: one
 * component (a moniker; "" for a repo with one) in one environment. `tag` is
 * the release tag the version starts with (`commit`: the commit, for an
 * untagged version that is a commit sha); `contains`, once a PR is merged,
 * whether that release has its merge commit.
 */
export type RunningVersion = {
  component: string;
  env: string;
  version: string;
  tag?: string;
  commit?: string;
  contains?: boolean;
  /** Known from a GitHub deployment (else from running.sh). */
  source?: "deployment";
  /** When it was deployed (deployments only). */
  at?: string;
  /** A newer deployment that has not succeeded (yet): WAITING for an approval, IN_PROGRESS, FAILURE… */
  next?: { version: string; state: string; at: string };
  /** Before the merge: `contains` compares with the branch head, so it says nothing about the merged change. */
  preMerge?: true;
};
/** Who chose a repo's tracked components. */
export type ComponentChooser = "agent" | "user";
/** Where a component's name was seen. */
export type ComponentSource = "tag" | "deployment" | "workflow" | "running" | "mapping";
/** A component of a repo (a tag prefix: cri for cri_v1.138). `lastAt`: its newest tag or deployment; `stale` when that is long ago. */
export type RepoComponent = { name: string; sources: ComponentSource[]; lastAt?: string; stale?: true };
/** A changed path in shared code: it may affect these components, but does not tick them. */
export type SharedChange = { path: string; mayAffect: string[] };
/** A repo's components, the suggestion from the feature's changed files, and which ones count. */
export type RepoComponents = {
  all: RepoComponent[];
  /** Components the changed files belong to (none: no signal). */
  suggested: string[];
  shared: SharedChange[];
  /** Changed files (committed on the branch) and how many no component claims. */
  changed: number;
  unmatched: number;
  /** Who chose `tracked`: the agent, the user, the suggestion, or nobody (all count). Legacy choices: "chosen". */
  by: ComponentChooser | "chosen" | "suggested" | "all";
  /** The tracked components; empty: all of them. */
  tracked: string[];
};
/** A repo's running.sh answer; `error` when it could not tell (which is not "nothing runs"). */
export type Running = { versions: RunningVersion[]; error?: string };

/** A repo the user works in, from the config: its name is also its folder name inside a feature. */
export type RepoEntry = {
  name: string;
  /** A friendly name shown instead of `name` (tabs, rows); `name` stays the id and folder name. */
  label?: string;
  /** The line it is on (a customer's repos, your own…): features never mix lines. None = it serves every line. */
  line?: string;
  /** Release tag stages for this repo, instead of the config's `releaseStages`; [] = do not track. */
  releaseStages?: ReleaseStage[];
  /** How a release of it is made, overriding the repo's own .devtools/config.json. */
  releaseStrategy?: ReleaseStrategy;
  /** Release tags never counted nor produced as "next" (a mistyped version that would outrank the real ones). */
  ignoreTags?: string[];
  /** A file listing more such tags (one per line, # comments): "~/", absolute, or relative to the repo. Read each time, so a shared list stays in one place. */
  ignoreTagsFile?: string;
  /** The Azure tenant (of its line's) each of its programs signs in with, by run script id (run_orders.sh). */
  azure?: Record<string, string>;
  path: string;
  scripts?: RepoScripts;
  /** Revisions: Superconductor may answer Copilot's unanswered review comments on its PRs by itself (and ask Copilot again). */
  autoCopilot?: boolean;
  /** Revisions: Superconductor may ask the repo's chat to fix its PRs' failing CI by itself. */
  autoCi?: boolean;
  /** Features using it may go on autopilot (core/autopilot.ts): true or false; absent: as its orchestra says. */
  autopilot?: boolean;
  /**
   * PR authors (GitHub logins) whose PRs, once approved in an audition, may go on autopilot even where `autopilot`
   * is off (shared/autopilot.ts autopilotCustomers). Overrides the orchestra's and the global list: [] = none here;
   * absent = as its orchestra (else the global setting) says. Lists are not merged.
   */
  autopilotCustomers?: string[];
  /** Its wishlist (its own GitHub issues with the orchestra's wish label): left out, or how many of its wishes run at once unsupervised. */
  /** `on`: the instance tags every wish in this repo needs (e.g. ["mac"] for an iOS app), as if each had sc:on:<tag>. */
  wishes?: { off?: boolean; parallel?: number; on?: string[]; channel?: string } & WishAgents;
  /**
   * Gitignored files to copy from the main checkout into each new worktree
   * (.env, *.local.*, …), as gitignore-style patterns. Absent: the defaults.
   */
  localFiles?: string[];
  /** Muted in Tuning (not the user's to tune): left out of the sidebar's count and listed last, for good or until `until`. */
  tuningMute?: TuningMute;
  /** Auditions (agent reviews of PRs requested of you): whether its reviews post by themselves, and its own review instructions. */
  auditions?: RepoAuditions;
};

/**
 * A local file out of step with the main checkout. `source`: changed there since the last sync;
 * `feature`: changed in the feature; `both`; `new`: in the main checkout only (added there after the
 * copy); `differs`: copies that differ, with no baseline to tell which side changed (features made
 * before baselines were kept). `source-deleted`: deleted there since the last sync, still in the
 * feature; `feature-deleted`: deleted in the feature, still there; `feature-only`: made in the feature,
 * never in the main checkout. `edited`: with a deletion, the copy that is left changed since the last sync.
 */
export type LocalDrift = {
  path: string;
  change: "source" | "feature" | "both" | "new" | "differs" | "source-deleted" | "feature-deleted" | "feature-only";
  edited?: true;
};

/** One repo's worktree inside a feature. */
export type FeatureRepo = {
  /** The repo's name (folder name in the feature). */
  name: string;
  /** The main checkout the worktree was made from. */
  source: string;
  /** Absolute path to the worktree: <feature folder>/<name>. */
  path: string;
  branch: string;
  /** What the branch started from, e.g. "origin/main". */
  baseRef: string;
  setup: SetupState;
  /** The local files copied in from the main checkout (repo-relative paths). */
  copied?: string[];
  /** Each local file's content hash at its last sync with the main checkout (core/localfiles.ts). */
  localBase?: Record<string, string>;
  /** Local files out of step with the main checkout now, as last checked (core/localsync.ts). */
  localDrift?: LocalDrift[];
  /** Local files the user chose to leave out of step: path → "<main checkout hash>:<feature hash>" then (empty: no file). */
  localKept?: Record<string, string>;
  /**
   * Taken over: an existing branch (or PR) instead of a new one. Its branch is never renamed; someone
   * else's (byOther) is never deleted from origin by Superconductor. movedFrom: the worktree it was
   * checked out in on this machine, moved here with its uncommitted work.
   */
  adopted?: { pr?: number; author?: string; byOther?: boolean; movedFrom?: string };
  /**
   * Started from a tag: the work branch was cut from the tag's commit and its PRs go into `target`
   * (baseRef is origin/<target>). `defaultBase`: the repo's default base then (e.g. "origin/master");
   * `created`: Superconductor pushed `target` to origin at the tag. A target other than the default
   * branch is to be merged into it once the feature's PR has merged.
   */
  fromTag?: { tag: string; commit: string; target: string; defaultBase: string; created: boolean };
};

/**
 * A repo dropped from a feature by archiving it: its worktree is gone, its branch (and PR) kept, so it
 * can be revived in the feature later. Shown in the repertoire as an orphan, with its feature.
 */
export type DroppedRepo = { name: string; branch: string; baseRef: string; source: string; droppedAt: string; pr?: number; adopted?: FeatureRepo["adopted"]; fromTag?: FeatureRepo["fromTag"] };

/** Where a repo's branch comes from when it joins a feature; absent: a new branch from the base. */
export type StartFrom = {
  branch: string;
  /** Revives the branch the feature dropped (archived) for this repo, as it was. */
  revive?: boolean;
  pr?: { number: number; title: string; author: string; base: string; fork: boolean; url: string; mine: boolean };
  /** A new branch (branch is "") cut from this tag's commit, whose PRs go into `target` (made at the tag on origin if missing). */
  tag?: { name: string; target: string };
};

/** Where a branch is checked out on this machine: another worktree (taken over by moving it), the main checkout (cannot), or a feature here. */
export type CheckedOut = { path: string; main: boolean; feature?: string };

export type BranchChoice = { branch: string; local: boolean; remote: boolean; date: string; subject: string; checkedOut?: CheckedOut };
export type PrChoice = {
  number: number;
  title: string;
  branch: string;
  base: string;
  author: string;
  url: string;
  fork: boolean;
  draft: boolean;
  /** Opened by the signed-in GitHub user. */
  mine: boolean;
  checkedOut?: CheckedOut;
};
/** A tag a repo can start from: its name, when it was made (ISO) and its subject. */
export type TagChoice = { name: string; date: string; subject: string };
/** What a repo can start from: its base, or one of these. */
export type RepoStarts = { base: string; branches: BranchChoice[]; prs: PrChoice[]; tags: TagChoice[]; prError?: string };

/** "waiting": waiting for a deploy (or something else) to land; `Feature.waitingFor` says what. */
export type FeatureStatus = "planning" | "active" | "review" | "waiting" | "done" | "paused";
export const FEATURE_STATUSES: FeatureStatus[] = ["planning", "active", "review", "waiting", "done", "paused"];
/** One status change: who made it (the user, or Superconductor by itself) and when. */
export type StatusChange = { at: string; status: FeatureStatus; by: "you" | "auto" };

/**
 * Another live feature that changes some of the same files in a repo (core/overlaps.ts): `repo` is this feature's
 * repo (its worktree's name), `files` the paths both change there, as git prints them.
 */
export type FileOverlap = { repo: string; other: { featureId: string; song: string; title?: string }; files: string[] };

/** A piece of work: a song for a name, a folder, and one worktree per repo. */
export type Feature = {
  id: string;
  /** The hall it was made in (core/hallstores.ts); the hall whose state file holds it decides, this only places a new one. */
  hall?: string;
  /** "chat": a standalone chat, not (yet) a feature: no repos, one chat, in the chats folder. Promoting it drops this. */
  kind?: "chat";
  /** The song it is named after (as a slug), also the folder name. */
  name: string;
  /** What it is about, in words (optional; the song's name is the id). */
  title?: string;
  /** The user typed the title by hand: the agents' SetChatTitle/SetFeatureTitle leave it alone. */
  titleByUser?: boolean;
  /** The picture it is told apart by (shared/pictures.ts); absent until its title or its agent names one. */
  picture?: Picture;
  /** Absent = active. */
  status?: FeatureStatus;
  /** Every status change, by the user or by itself (autoStatus in shared/linernotes.ts), oldest first; the liner notes' phases come from it. */
  statusLog?: StatusChange[];
  /** What a "waiting" feature waits for (single-line, optional); dropped when the status changes away from waiting. */
  waitingFor?: string;
  /** Absolute path to the feature's folder. */
  folder: string;
  createdAt: string;
  archived: boolean;
  /**
   * Still being made: its worktrees come first, then whoever makes it (the window, a wish, an automation) gives it its
   * first chat, which ends this (Chats.create). Until then the window does not make one of its own (ChatArea).
   */
  starting?: true;
  /** First of the feature's 100 ports; repo i gets port + 10·i as DEVTOOLS_PORT. */
  port: number;
  repos: FeatureRepo[];
  /** The line it runs on: only repos on it (or on none) can join. Taken from its first repo on a line, if not chosen. */
  line?: string;
  /** Per repo, the components (monikers) this feature touches: only those are shown and counted. Absent: all. */
  components?: Record<string, string[]>;
  /** Per repo, who chose its components (agent or user). Present without a `components` entry: all of them, by choice (no suggestion). */
  componentsBy?: Record<string, ComponentChooser>;
  /** The archived feature this one continues (its chats' history is in history/). */
  continuedFrom?: { name: string; folder: string; archivedAt: string };
  /** Its agent profile ("easy", "hard"…): which models its new chats start on. Absent: as its own last chat, else the agent's default. */
  profile?: string;
  /** "custom": its own models instead of a profile (per agent: the conductor's and repo chats'). */
  customModels?: AgentProfile["models"];
  /**
   * At most how many revisions (answering Copilot's comments, fixing failing CI) per repo, for the
   * repos that allow them; 0: none. Absent: DEFAULT_REVISIONS.
   */
  revisions?: number;
  /**
   * How many more times its chats are resumed by themselves after the agent's usage limit stopped them (Claude's
   * 5-hour window…), once the limit resets: one per reset, for all its stopped chats (core/quotaresume.ts). Absent: 0.
   */
  quotaResumes?: number;
  /** Where each repo's revisions stand (see core/revise.ts). */
  revision?: Record<string, RevisionState>;
  /** Other features (live or archived) linked to this one for context: the agents read their files and chats. */
  links?: FeatureLink[];
  /**
   * The Jira task it is linked to, with its summary (as last read): once there, the feature is known by
   * it in the sidebar, and its song name is only the mnemonic it started with. Kept here (jira.txt is the
   * source of the link) so the sidebar needs no Jira call.
   */
  jiraTask?: { key: string; summary?: string };
  /** Per Jira issue (its task and its repos' own), where following it stands: only in an orchestra with manual Jira status. */
  jiraTrack?: Record<string, JiraTrack>;
  /** The name of its orchestra's Jira concert its new tasks and subtasks are made to match (absent: none). */
  jiraConcert?: string;
  /** The wish it works unsupervised (see core/supervisor.ts). */
  wish?: { repo: string; number: number; url: string; carrier?: WishCarrier };
  /** Tuning a repo up: the Dependabot alerts it fixes (the Tuning view, core/tuning.ts). */
  tuneUp?: { repo: string; alerts: number[] };
  /** A run of an automation, and how the user took it on (the Automations screen, core/automations.ts). */
  automation?: AutomationRun;
  /** On autopilot: its PRs taken to merge by Superconductor (see core/autopilot.ts). */
  autopilot?: AutopilotState;
  /**
   * Muted in Offstage (the phone page): left out of its lists, counts and "need you" badges, and listed under
   * Muted there instead. Only Offstage: the window (and Offstage's Desktop layout) and the feature's work go on as before.
   */
  offstageMuted?: boolean;
  /** Snoozed (shared/snooze.ts): it works on, but does not call for you until then, until it changes, or until it asks. */
  snooze?: Snooze;
  /**
   * Which steps autopilot (or a wish worked unsupervised) may do by itself (absent step: on). A step that is
   * off is left to the user: it waits on it instead. Kept on the feature, so it outlives autopilot going off and on.
   */
  autoSteps?: AutoSteps;
  /** Steps autopilot took by itself (Coda: run by itself), so its ✈️ menu can tick them once the feature is past them. */
  autoTaken?: AutoStep[];
  /** Coda (core/codarun.ts): the merged PRs it has learnt from, and the chat that did it. */
  coda?: { prs: string[]; chatId?: string; at: string };
  /**
   * A Coda run (core/codarun.ts): a standalone chat kept out of the window's lists, working in the background.
   * The feature it learns from, and that feature's repos (its lesson tools work on them). `startedAt`:
   * runs from before Coda had its own view lack it (they were visible chats).
   */
  codaFor?: { name: string; title?: string; folder: string; archived: boolean; repos: string[]; startedAt?: string };
  /**
   * An audition (core/auditions.ts): a hidden standalone chat reviewing a PR, read-only, in a run folder with a
   * detached checkout of the PR's head (`checkout`, a worktree of the repo's main checkout `source`).
   */
  auditionFor?: AuditionFor;
  /** Repos dropped from it by archiving them (newest last): revivable here, findable in the repertoire. */
  dropped?: DroppedRepo[];
  /** Per repo, a model its chats start on instead of the profile's (for that agent; models differ per agent). */
  repoModels?: Record<string, ModelChoice & { agent: Agent }>;
  /** How big it is (absent: a piece); see FeatureSize. A feature with movements is a symphony. */
  size?: FeatureSize;
  /** The platform it is on now (absent: platform 1, with no goal of its own). */
  platform?: CurrentPlatform;
  /** Its earlier platforms, oldest first. */
  platforms?: PastPlatform[];
};

/** What an audition reviews, and how its review reaches GitHub. */
export type AuditionFor = {
  repo: string;
  slug: string;
  number: number;
  url: string;
  title: string;
  author: string;
  headSha: string;
  base: string;
  source: string;
  checkout: string;
  post: AuditionPosting;
  startedAt: string;
  instructionsFrom: string[];
  /** Posting it failed (GitHub's answer); it waits in the view to be posted again. */
  postError?: string;
};

/**
 * A feature is delivered in one or more platforms (waves): each has its own
 * goal, repos and branches, while the feature keeps its chats, log, plan,
 * to-dos and Jira task. A staged rollout (contracts, data, cleanup) is one
 * platform per stage; a revision of something already merged is a new one.
 */
export type CurrentPlatform = {
  n: number;
  goal?: string;
  startedAt: string;
  /** Its repos get new Jira subtasks of their own (made with their PRs), even a feature's only repo. */
  ownSubtasks?: true;
};

/** An earlier platform: what it delivered, its releases still followed (unless superseded). */
export type PastPlatform = CurrentPlatform & {
  endedAt: string;
  /** No longer counted: a wrong revision fixed by a later platform, or work that was dropped. */
  superseded?: boolean;
  repos: { name: string; branch: string; pr?: { number: number; url: string; state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED" }; jira?: string }[];
  /** Its merged repos, with what is needed to keep reading their release tags. */
  releases?: VisitRelease[];
};

/**
 * Starting a feature's next platform. `jira`: "own" gives each repo a new
 * subtask (the platform tracked on its own), "reuse" keeps the subtasks and
 * moves them and the task back to in progress (with manual Jira status, those the user does not hold).
 */
export type NextPlatform = { goal?: string; repos: string[]; jira?: "own" | "reuse" };
export type NextPlatformResult = { n: number; warnings: string[] };

/** An archived feature, read from its archive folder (feature.json, chats/, its files). */
export type ArchivedFeature = {
  id: string;
  name: string;
  title?: string;
  line?: string;
  /** A standalone chat that was archived. */
  kind?: "chat";
  /** It was a Coda run (left out of the Todo log). */
  coda?: true;
  folder: string;
  archivedAt: string;
  createdAt: string;
  repos: { name: string; branch: string; baseRef: string }[];
  /** `file`: its events, relative to the folder; `messages`: what was said in it (0: never used); `aside`: a lessons or Coda chat. */
  chats: { id: string; title: string; repo?: string; agent: Agent; file: string; messages: number; aside?: true }[];
  /** The Jira issues the user held then (manual Jira status): an encore holds them on. */
  jiraTrack?: Record<string, JiraTrack>;
  /** The PRs that were closed (unmerged) when it was archived. */
  closedPrs: number[];
  /** Repos it had dropped (archived) before it was archived itself: their branches are kept. */
  dropped?: DroppedRepo[];
};

export type Terminal = {
  id: string;
  featureId: string;
  /** The repo it was opened in; none = the feature folder. */
  repo?: string;
  kind: "shell" | "run";
  /** Which run script it runs: the file name (run_orders.sh), or config:<name>. */
  script?: string;
  title: string;
  startedAt: string;
  /** Set once the process has exited. */
  exitCode?: number;
};

/** A file for the Files tab. */
export type FileContent =
  | { kind: "text"; size: number; text: string }
  | { kind: "image"; size: number; dataUrl: string }
  | { kind: "binary"; size: number }
  | { kind: "tooLarge"; size: number };

/** What archiving or deleting a feature will do to one repo. */
export type RetireRepo = {
  repo: string;
  branch: string;
  /** Its PR; an open or draft one is closed. */
  pr?: { number: number; state: string; url: string; title: string };
  /** Why the PR could not be looked up (it is then not closed). */
  prError?: string;
  /** Lost with the worktree. */
  uncommitted: number;
  /** Commits that are on no remote branch: lost with the branch. */
  unpushed: number;
  /** Set when the branch is kept (it is a main branch). */
  keepBranch?: string;
};

export type RetirePlan = { feature: string; title?: string; archiveTo: string; repos: RetireRepo[] };

/** Archive: PRs closed, branches deleted, folder and chat logs moved to the archive. Delete: the same, but the folder and logs are deleted. */
export type RetireMode = "archive" | "delete";
export type RetireOutcome = {
  archivedTo?: string;
  closedPrs: number[];
  deletedBranches: string[];
  warnings: string[];
  /** Every repo's PR had been merged (the feature was finished, not abandoned). */
  merged: boolean;
};

/** A URL a run script declares (`# url: http://localhost:5173/ app`). */
export type RunUrl = { url: string; label?: string };

/** running: in its terminal; exited: ended by itself, its terminal still open; stopped: no terminal. */
export type RunState = "running" | "exited" | "stopped";

/** A program holding a port: one outside the Run tab (stray), or whatever holds a port a script wants. */
export type PortHolder = {
  pid: number;
  name: string;
  ports: number[];
  command: string;
  /** Where it runs from: "oslo/web", "web (main checkout)", "oslo: run web"; absent = somewhere Superconductor does not know. */
  where?: string;
  /** Superconductor may stop it: it runs from a feature or a configured repo, or in one of Superconductor's terminals. */
  stoppable: boolean;
};

export type RunScript = {
  /** The file name (run_orders.sh), or config:<name>. */
  id: string;
  /** The moniker (orders), "run" for run.sh, or the configured name. */
  label: string;
  /** From the moniker file. */
  description?: string;
  command: string;
  urls: RunUrl[];
  state: RunState;
  terminalId?: string;
  exitCode?: number;
  /** While it is not running: what already listens on a port its URLs use. */
  busy?: PortHolder[];
  /** The same program (repo and script) running in other features: it likely holds the port this one needs. */
  elsewhere?: { featureId: string; feature: string }[];
  /** The Azure tenant it signs in with (its store is its AZURE_CONFIG_DIR). */
  azure?: string;
};

/** A feature's programs at a glance, for the sidebar. */
export type RunSummary = { running: number; total: number; programs: string[] };

export type RunRepo = {
  repo: string;
  path: string;
  moniker?: string;
  description?: string;
  scripts: RunScript[];
  /** Programs listening from this worktree that the Run tab did not start. */
  strays: PortHolder[];
};

export type RunOverview = {
  repos: RunRepo[];
  /** Why programs outside the Run tab cannot be seen (lsof/ss/PowerShell missing). */
  strayError?: string;
  /** The Azure tenants of the feature's line, by name, that its programs can sign in with. */
  azureTenants?: string[];
};

/**
 * An Azure tenant a line works with. Each has its own Azure CLI store (its
 * AZURE_CONFIG_DIR), so being signed in to one does not sign out the other;
 * a program started with that folder (az, AzureCliCredential) uses that
 * tenant's sign-in.
 */
export type AzureTenant = {
  /** What it is called in Superconductor (ops, tech…). */
  name: string;
  /** The tenant's id (a GUID) or domain, for az login --tenant. */
  tenantId: string;
  /** The store; default ~/.azure-tenant-<name>. */
  configDir?: string;
};

/**
 * Whether a tenant's store has a sign-in that still works: "ok" (a token can
 * be had), "expired" (signed in once, but the sign-in has run out), "none"
 * (never signed in), "no-cli" (no az), "error" (anything else).
 */
export type AzureState = "ok" | "expired" | "none" | "no-cli" | "error";
export type AzureStatus = { tenant: string; tenantId: string; configDir: string; state: AzureState; user?: string; detail?: string; checkedAt: string };

/** A merged repo of an ended feature, with what is needed to keep reading its release tags. */
export type VisitRelease = {
  repo: string;
  source: string;
  mergeCommit: string;
  stages: string[];
  release: StageRelease[];
  /** What ran where at the last look (repos with a running.sh), and the components that mattered. */
  running?: Running;
  components?: string[];
};

/** A feature that ended (archived or deleted), kept for the timeline (and its releases followed). */
export type StationVisit = {
  /** The feature's name: a song's slug, maybe with "-2". */
  station: string;
  featureId: string;
  title?: string;
  repos: string[];
  createdAt: string;
  endedAt: string;
  ended: "archived" | "deleted";
  /** Every repo's PR was merged when it ended. */
  merged: boolean;
  /** Its merged repos' releases, still followed after it ended. */
  releases?: VisitRelease[];
};

/** The sidebar's folders and the order of everything in it. */
export type Sidebar = {
  folders: { id: string; name: string }[];
  /** What each folder ("root" for the top level) holds, in order: "f:<feature id>" or "d:<folder id>". */
  children: Record<string, string[]>;
  /** Folders shown closed. */
  collapsed: string[];
};

export const EMPTY_SIDEBAR: Sidebar = { folders: [], children: {}, collapsed: [] };

export type State = {
  features: Feature[];
  chats: Chat[];
  comments: DiffComment[];
  /** Features that have ended, newest last. */
  visits: StationVisit[];
  sidebar: Sidebar;
  /** "<feature id>:<stage>" for every feature that reached a stage and was announced. */
  releaseNews?: string[];
  /** Wishes being worked unsupervised (see core/supervisor.ts). */
  wishRuns?: WishRun[];
  /** The automations (core/automations.ts); machine-wide, whichever hall is shown. */
  automations?: Automation[];
  /** Per orchestra: the shadow trial of a raised "Merges up to" (see core/verdictlog.ts), while it runs. */
  mergeShadows?: Record<string, MergeShadow>;
  /** Planning: the open issues assigned to the user last seen, per Jira setup (see core/planning.ts). */
  planningSeen?: Record<string, string[]>;
  /** Planning: the URLs of the issues the user marked as current (unique per Jira site; see core/planning.ts). */
  planningCurrent?: string[];
  /** Per GitHub repo ("owner/name"): the people and teams last asked to review its PRs, most recent first (at most 3). */
  recentReviewers?: Record<string, ReviewerEntity[]>;
  /** Per orchestra: the Slack person each GitHub login (lowercased) is linked to. */
  slackPeople?: Record<string, Record<string, SlackPerson>>;
  /** Per orchestra: the Slack channels last told about a review, most recent first. */
  slackChannels?: Record<string, string[]>;
  /** Per PR (by its URL): how often each requested reviewer (login, lowercased) was nudged on Slack, and when last. */
  slackNudges?: Record<string, Record<string, SlackNudge>>;
  /** The Spotify playlist's track lookups and last sync (see core/spotify.ts). */
  spotify?: SpotifyCache;
};

/** A wish being worked unsupervised: where it stands, kept so a restart carries on. */
export type WishRun = {
  /** wishKey: "<repo>#<number>" (a Commission: "<repo>~<number>") */
  key: string;
  repo: string;
  number: number;
  carrier?: WishCarrier;
  title: string;
  url: string;
  line: string;
  stage: WishStage;
  featureId?: string;
  /** The implement ⇄ verify rounds done. */
  rounds: number;
  startedAt: string;
  updatedAt: string;
  /** Since when it has only waited for the user (to merge or open its PR): that time is not counted against Max hours. */
  heldSince?: string;
  /** The time it only waited for the user since `startedAt`, in earlier waits that ended (ms). */
  heldMs?: number;
  /** The triage chat, and the chat that verifies the current round. */
  triageChatId?: string;
  verifyChatId?: string;
  /** The verdict the current step's chat gave (cleared when the next step starts). */
  verdict?: WishVerdict;
  /** The plan triage wrote (ending with its "## Done means" checklist). */
  plan?: string;
  /** The plan's done-means items: the verifier grades each one. */
  done?: string[];
  /** The repo's own rubric items (`## Rubric` of .devtools/wish.md on the base, read when the verification started): graded and enforced like done items. */
  wishRubric?: string[];
  /**
   * The verifier did not approve: a second fresh chat (`chatId`) is reproducing its fixes before any of them counts.
   * `verdict`: the verifier's verdict, as it was recorded.
   */
  reproducing?: { chatId: string; verdict: Extract<WishVerdict, { kind: "verification" }> };
  /** This instance's claim on the issue (its comment's id), and when it last said it is alive. */
  claimId?: number;
  beatAt?: string;
  /**
   * No longer this instance's: another took it over (`to`), its claim is gone, or it was let go here
   * (`released`). Its feature is kept, paused.
   */
  handedOff?: { to?: string; at: string; released?: boolean };
  /** Asked once already to give its verdict (it ended its turn without). */
  nudged?: boolean;
  /** The implementer's turn being waited on (the number of turns when it was asked). */
  waitTurns?: number;
  pr?: number;
  /** When the PR was first seen (merging waits at least 15 s after it). */
  prSeenAt?: string;
  /** The commit the verifier approved: the PR is merged only if its head is still this; else the delta is verified first. */
  verifiedHead?: string;
  /** What the verifier approved with: its rubric and risk (the gate to merging, decision 337). */
  verified?: VerifiedWork;
  /** A short verification round of the commits pushed since `verifiedHead` (revisions, CI fixes) is under way; `from` is that commit. */
  reverifying?: { from?: string; /** The PR's head being checked (the verified commit once approved). */ to?: string };
  /** How many such rounds ran (at most REVERIFY_MAX before it asks the user). */
  reverifies?: number;
  /** The risk the issue was told is waiting for the user (said once per level). */
  riskNoted?: Risk;
  /** Its PR was held in its orchestra's shadow trial (the risk merges by itself once the trial is passed): "Would not merge" applies, and its verdict record says so. */
  shadowHeld?: boolean;
  /** Its verdict record (core/verdictlog.ts) was written for how it ended; a later approval (it was worked again) allows the next. */
  verdictLogged?: boolean;
  /** The user marked this wish OK at this risk after reading the verifier's warning: it merges by itself up to it, in every later round too (a higher verdict still pauses it). */
  acceptedRisk?: { risk: Risk; by: string; at: string };
  /** The cost already spent when the user last let it carry on: the budget counts from there. */
  budgetBase?: number;
  /** The agent turns its chats had taken when the user last let it carry on: Max turns counts from there. */
  turnsBase?: number;
  /** The current step's attempt (absent: the first); a stalled chat, or one that ended without a verdict, is tried again, at most 3 times. */
  attempt?: number;
  /** Why the step's last attempt failed (told to the next attempt). */
  lastFailure?: string;
  /** A stalled step is sent again at this time (ISO), once its chat is idle. */
  retryAt?: string;
  /** What the current step's chat was last asked (triage, implement or verify): sent again, with the attempt, on a retry. */
  stepPrompt?: string;
  /** What its chats used so far (kept fresh every tick; stays after its chats are gone). */
  usage?: TurnUsage;
  /** What it is waiting for now, in words (shown in 🔁 and the Wishlist). */
  waitingFor?: string;
  /** Consecutive failed tries to bring its PR up to date with the base (conflicts, or behind it): at most 3 before it asks the user. Back to 0 once the PR is seen clean. */
  conflicts?: number;
  /** The current round follows resolving conflicts (the verifier is told to look at the resolution). */
  afterConflicts?: boolean;
  /** While resolving conflicts: the PR's head before the base was merged in (what the verifier diffs the merge against). */
  conflictFrom?: string;
  /** While resolving conflicts: the base branch being merged in (e.g. "main"); the implementer's turn must end with origin/<it> in HEAD. */
  conflictBase?: string;
  /** Fresh verification chats started this round because the last one ended twice without a verdict (one at most, then the user). */
  verifyRestarts?: number;
  /** Verified, but opening the PR was left to the user (auto-create off in its 🧞 menu): asked for once it is on again. */
  prLeft?: boolean;
  /** Why it stopped, when it did. */
  note?: string;
  /** The questions triage (or one of its chats) asked, while the wish waits for the user's answers (the remote page and 🔁 show them). */
  questions?: string[];
  /** The chat whose question or permission request paused the wish (🔁 opens it); cleared when it carries on. */
  askingChatId?: string;
  /** The stage the asking chat's request paused it in: once the user has answered that chat, it carries on there. */
  pausedFrom?: WishStage;
  /** The user has answered the asking chat (or pressed Carry on after doing so): it carries on where it was at the next look. */
  answeredInChat?: boolean;
};

/** Per-repo settings, read from `.devtools/config.json` in the repo (its main line, else its main checkout). */
export type RepoConfig = {
  /** Shell command run in a new worktree (e.g. "npm install"). */
  setup?: string;
  /** Shell command for the Run button. */
  run?: string;
  /** Shell command run before a worktree is removed. */
  archive?: string;
  /** More local-file patterns (like RepoEntry.localFiles), kept in the repo itself. */
  copy?: string[];
  /** How a release of it is made (see ReleaseStrategy). */
  releaseStrategy?: ReleaseStrategy;
  /** Release tags never counted nor produced as "next". */
  ignoreTags?: string[];
  /** A file listing more such tags (one per line, # comments): "~/", absolute, or relative to the repo. */
  ignoreTagsFile?: string;
};

/**
 * How a repo's releases are made. "tag": someone tags the next version
 * (<prefix>_v<major>.<minor> + 1) on the base branch; Superconductor can do it.
 * "merge": every merge to the base branch is a release and goes to the test
 * environment (no tagging), so a merged change counts as released and in test.
 */
export type ReleaseStrategy = "tag" | "merge";
export const RELEASE_STRATEGIES: { value: ReleaseStrategy; label: string; hint: string }[] = [
  { value: "tag", label: "Tag the next version", hint: "A tag like orders_v1.338 on the base branch makes a release; Superconductor can cut it after a merge." },
  { value: "merge", label: "Every merge is a release", hint: "Merging to the base branch releases it to the test environment; nothing to tag." },
];

/** How strongly features must be tied to Jira. */
export type JiraLevel = "off" | "optional" | "expected" | "required";
export const JIRA_LEVELS: { value: JiraLevel; label: string; hint: string }[] = [
  { value: "off", label: "Off", hint: "No Jira anywhere." },
  { value: "optional", label: "Optional", hint: "A feature can link a Jira task, and each repo a subtask." },
  { value: "expected", label: "Expected", hint: "New features ask for a task (you can skip); PRs warn without one." },
  { value: "required", label: "Required", hint: "Every feature needs a task; each repo gets a subtask, created if missing." },
];

/** A secret in the config file: encrypted with the OS keychain, or plain where there is none. */
export type Secret = { enc: string } | { plain: string };

export type JiraConfig = {
  level: JiraLevel;
  /** e.g. https://yourcompany.atlassian.net */
  site?: string;
  email?: string;
  token?: Secret;
  /** Project key for new tasks, e.g. ABC. */
  project?: string;
  /** Named concerts: saved filters (boards) a feature's new task can be made to show up in. */
  concerts?: JiraConcert[];
  /**
   * The site's custom user field for an issue's tester (Jira has none built in): its name ("Tester") or
   * id ("customfield_10050"). Planning lists the open issues it names the user in.
   */
  testerField?: string;
};

/**
 * A concert: a saved Jira filter (or board) plus the values a new issue needs to match it. The filter id
 * and JQL are for reference and links only (never parsed); project, labels and fields are what gets written.
 */
export type JiraConcert = {
  name: string;
  filterId?: string;
  jql?: string;
  /** The project new tasks go in (absent: the Jira setup's project). */
  project?: string;
  labels?: string[];
  /** Field values by field id, as Jira takes them on create, e.g. { "customfield_11801": "<team id>" }. */
  fields?: Record<string, unknown>;
  /** The Scrum board that shows the filter (its id is in …/boards/919). Only used to find the active sprint. */
  boardId?: number;
  /** Put a new task (and so its subtasks) in the board's active sprint, so it shows on the board and not only in its backlog. Needs `boardId`. */
  addToSprint?: boolean;
};

/**
 * A line's own settings (a customer's Jira, folders, branch prefix…). Each
 * one that is absent is the general setting. Jira is taken as a whole: a
 * line with its own Jira has its own site, account, token and project, or
 * level "off" for none.
 */
export type LineSettings = {
  jira?: JiraConfig;
  /**
   * "manual": Superconductor moves its features' Jira issues along as the work advances (Features.followJira), and the
   * user can take an issue over in the feature's Jira tab and give it back. Absent: automatic, Jira's own workflow
   * follows GitHub. Beside `jira`, so an orchestra on the general Jira can have it.
   */
  jiraStatus?: "manual";
  featuresRoot?: string;
  archiveRoot?: string;
  branchPrefix?: string;
  prInstructions?: string;
  releaseStages?: ReleaseStage[];
  /** How its repos' releases are made, unless a repo says otherwise (in Configure or its .devtools/config.json). */
  releaseStrategy?: ReleaseStrategy;
  /** The Azure tenants its programs sign in to; each program picks one in the Run tab. */
  azureTenants?: AzureTenant[];
  /** Unsupervised work on its repos' wishlists (see core/supervisor.ts). */
  unsupervised?: UnsupervisedSettings;
  /** Its features may go on autopilot (core/autopilot.ts), unless a repo says otherwise. */
  autopilot?: boolean;
  /** Autopilot customers for its repos (see RepoEntry.autopilotCustomers): [] = none; absent = the global list. A repo's own list wins. */
  autopilotCustomers?: string[];
  /** Its Slack workspace, to tell reviewers when they are asked (see shared/slack.ts). */
  slack?: SlackConfig;
};

/**
 * An orchestra's Slack: its workspace's domain ("acme" of acme.slack.com) and a user token
 * (xoxp-…, sealed like the Jira token) with the user scopes chat:write, im:write and users:read.
 */
export type SlackConfig = { domain?: string; token?: Secret; nudgeTemplate?: string };
/** Slack as the window sees it: never the token, only whether there is one. */
export type SlackView = Omit<SlackConfig, "token"> & { hasToken: boolean };
/** Slack as the window saves it: `token` is a new token to store, null to remove it, absent to keep it. */
export type SlackInput = Omit<SlackConfig, "token"> & { token?: string | null; hasToken?: boolean };

/** The Wishlist's load: the open wishes, the repos that failed, the repos looked at, and each repo's takeover cap (its orchestra's maxTakeovers; absent: the default). */
export type WishList = { wishes: Wish[]; errors: { repo: string; error: string }[]; repos: string[]; maxTakeovers?: Record<string, number> };
/** How an orchestra works its wishlist unsupervised. Absent numbers: the defaults below. */
export type UnsupervisedSettings = {
  /** Picks wishes and works them by itself. */
  enabled?: boolean;
  /** The label that makes an issue a wish (default "wish"). */
  label?: string;
  /** How many wishes at once, in the whole orchestra (each repo can cap its own). */
  parallel?: number;
  /** At most this many implement ⇄ verify rounds before it asks you. */
  maxRounds?: number;
  /** At most this many hours on one wish before it asks you. */
  maxHours?: number;
  /** At most this many US dollars of Claude's usage on one wish before it asks you (absent or 0: no cap). Copilot reports tokens only, so its chats are not counted. */
  maxUsd?: number;
  /** At most this many agent turns (Claude's own count; one per reply for an agent without one) on one wish before it asks you (absent or 0: no cap). */
  maxTurns?: number;
  /** The highest risk the verifier may call a wish's work for it to be merged by itself (default low); above it, the PR waits for you. */
  maxMergeRisk?: Risk;
  /** Merges the PR once GitHub would, its CI has run and passed (true unless false). */
  merge?: boolean;
  /**
   * After "Merges up to" is raised, the first this many verdicts at the new level wait for you ("Would have merged")
   * before it merges by itself (default 3; 0: at once). A "Would not merge" starts the count again.
   */
  shadowMerges?: number;
  /** How many times a wish may be taken over (by hand, or from a holder gone quiet) before it needs a person (default 3). */
  maxTakeovers?: number;
} & WishAgents;
/** Who does an unsupervised step: an agent and (optionally) its model and effort. */
export type AgentPick = { agent: Agent; model?: string; effort?: Effort };
/**
 * Who triages and who verifies a wish. Set on an orchestra (Unsupervised), a repo (its wishes) and a wish
 * itself (kept on its issue); each role on its own: the wish's, else the repo's, else the orchestra's, else Claude.
 */
export type WishAgents = {
  /** Who reads a wish and decides whether it is specified well enough (default: Claude, its default model). */
  triage?: AgentPick;
  /** Who checks the work, in a fresh chat that has not seen the implementer's (default: Claude, its default model). */
  verifier?: AgentPick;
};
export const WISH_AGENT_ROLES = ["triage", "verifier"] as const;
export const UNSUPERVISED_DEFAULTS = { label: "wish", parallel: 1, maxRounds: 3, maxHours: 2, maxMergeRisk: "low", shadowMerges: 3, maxTakeovers: 3 } as const;
/**
 * An orchestra's shadow trial: "Merges up to" was raised from `from` to `to`; until `agreed` reaches its
 * shadowMerges, a verdict above `from` waits for you as if the setting were still `from`.
 */
export type MergeShadow = { from: Risk; to: Risk; since: string; agreed: number };
/** What the user (or the setting) did with a wish's last verdict. */
export type VerdictDecision = "auto-merged" | "marked-ok" | "merged-by-you" | "would-not-merge" | "closed" | "issue-closed" | "abandoned";
/** One line of verdicts.jsonl: how a wish ended, against what its verifier said. */
export type VerdictRecord = {
  at: string;
  line: string;
  repo: string;
  number: number;
  key: string;
  title: string;
  /** Whether its last verification approved the work. */
  approved: boolean;
  risk?: Risk;
  riskReason?: string;
  decision: VerdictDecision;
  /** Who decided (as the app says it: "you (Offstage)"). */
  by?: string;
  pr?: number;
  /** The PR's fate when the record was written. */
  fate: "merged" | "closed" | "open" | "none";
  /** It was held in a shadow trial. */
  shadow?: boolean;
  /** Where the setting would have merged it and a person decided: whether they agreed (merged it, or marked it OK). */
  agreed?: boolean;
};
/** An orchestra's verdict log, summed up for the Unsupervised view. */
export type VerdictStats = { total: number; decided: number; agreed: number; rate?: number; shadow?: { agreed: number; needed: number; from: Risk; to: Risk } };
/** How many short verification rounds of commits pushed after approval a wish gets before it asks the user. */
export const REVERIFY_MAX = 3;

/** Where a wish stands; kept on the issue as an sc:* label (none: new). */
export type WishStage = "new" | "triaging" | "planned" | "implementing" | "verifying" | "pr" | "merged" | "needs-human";
export const WISH_STAGE_LABELS: Record<Exclude<WishStage, "new">, { label: string; color: string; description: string }> = {
  triaging: { label: "sc:triaging", color: "c5def5", description: "Superconductor is reading it" },
  planned: { label: "sc:planned", color: "bfdadc", description: "Superconductor has a plan for it" },
  implementing: { label: "sc:in-progress", color: "fbca04", description: "Superconductor is working on it" },
  verifying: { label: "sc:verifying", color: "d4c5f9", description: "Superconductor is checking the work" },
  pr: { label: "sc:pr", color: "0e8a16", description: "Superconductor opened a PR" },
  merged: { label: "sc:done", color: "5319e7", description: "Merged by Superconductor" },
  "needs-human": { label: "sc:needs-human", color: "d93f0b", description: "Superconductor needs you: see its last comment, then remove this label" },
};
/** What a triage or verification chat reports through its verdict tool. */
export type WishVerdict =
  | { kind: "triage"; ready: boolean; plan?: string; questions?: string[]; needs?: string[]; /** Done means: each item a checkable outcome and how it is verified. */ done?: string[] }
  | { kind: "verification"; approved: boolean; summary: string; fixes?: string[]; rubric?: Rubric; risk?: Risk; riskReason?: string; /** Each done-means item of the plan, graded. */ done?: DoneGrade[] }
  /** A second fresh context's attempt to reproduce each of a not-approved verdict's fixes (#118). */
  | { kind: "reproduction"; findings: ReproFinding[] };

/** A done-means item of a wish's plan, as the verifier graded it. */
export type DoneGrade = { item: string; grade: "pass" | "fail"; note: string };
/** One of the verifier's fixes, as the reproducer found it: reproduced (it holds) or not. */
export type ReproFinding = { fix: string; reproduced: boolean; note: string };

/** What the verifier grades, each criterion on its own (shared/verdict.ts). */
export const RUBRIC_CRITERIA = ["requirements", "builds", "tests", "coverage", "testQuality", "codeQuality", "scope", "recorded"] as const;
export type RubricCriterion = (typeof RUBRIC_CRITERIA)[number];
export type RubricGrade = "pass" | "fail" | "n/a";
export type RubricEntry = { grade: RubricGrade; note: string };
export type Rubric = Record<RubricCriterion, RubricEntry>;
/** How risky it is to merge the work without a person reading it. */
export const RISKS = ["low", "medium", "high"] as const;
export type Risk = (typeof RISKS)[number];
/** The verifier's approval, kept on the run: the rubric and risk, the commit and round it was given for. */
export type VerifiedWork = { risk: Risk; riskReason?: string; rubric?: Rubric; head?: string; round: number; at: string };
/**
 * Where a wish lives (absent: "github"). github: an open issue with the wish label in the repo's own GitHub
 * issues, `number` its issue number. slack: a Commission, a thread in the repo's Slack channel, `number` its
 * first message's ts as an integer (seconds × 10⁶ + microseconds, exact below 2⁵³).
 */
export type WishCarrier = "github" | "slack";
/** A wish: an open issue with the wish label in a repo's own GitHub issues, or a Commission (a Slack thread, `carrier`). */
export type Wish = {
  repo: string;
  number: number;
  carrier?: WishCarrier;
  title: string;
  body: string;
  url: string;
  labels: string[];
  createdAt: string;
  author: string;
  stage: WishStage;
  agents?: WishAgents;
  claim?: Claim;
  /** The issue was written by the trusted login (the one gh is logged in as) and nobody else edited it: only such wishes are worked on. */
  trusted: boolean;
  /** Why it is not (shown in the Wishlist): "written by alice", "edited by bob". */
  untrustedWhy?: string;
};
/** The settings a line can have of its own, in the order Configure shows them. */
export const LINE_SETTINGS = ["jira", "featuresRoot", "archiveRoot", "branchPrefix", "prInstructions", "releaseStages", "releaseStrategy", "azureTenants"] as const;

/** This machine's settings, in `superconductor.local.json` in the Superconductor checkout (gitignored). */
/** A hall: a root folder holding features/, archive/, coda/, liner-notes/ and its own app state (core/halls.ts). */
export type Hall = { id: string; name: string; root: string };
/** halls.json: the halls besides the default one, and the active hall's id ("default" or a hall's). */
export type HallsFile = { halls: Hall[]; active: string };
/**
 * What the window shows of the halls: all of them (the default first), the one on screen, and per hall its chats
 * at work and waiting for the user (every hall runs at once; halls with neither are left out).
 */
export type HallsView = { halls: (Hall & { isDefault: boolean })[]; active: string; busy: Record<string, { working: number; waiting: number }> };

export type LocalConfig = {
  /** Where feature folders go. Default: ~/superconductor/features */
  featuresRoot?: string;
  /** Where standalone chats' folders go. Default: the features folder. */
  chatsRoot?: string;
  /** Where Coda keeps each repo's lessons and review feedback, on this machine only (absent: coda/ beside the default features folder). */
  codaRoot?: string;
  /** Where archived features go (folder, docs and chat logs). Default: ~/superconductor/archive */
  archiveRoot?: string;
  /** Where the liner notes (a static site of summaries of archived features) are written. Default: liner-notes/ beside the archive folder. */
  linerNotesRoot?: string;
  /**
   * An archived feature's liner note gets a paragraph written by the main agent (defaultAgent): one small model
   * call per feature. Default: off, no model is ever called for them. Only `true` is saved.
   */
  linerNotesSummary?: boolean;
  /** Branch prefix. Default: "feature". */
  branchPrefix?: string;
  repos?: RepoEntry[];
  jira?: JiraConfig;
  /** Path to bash for repo scripts. Default: bash on PATH, or Git for Windows' bash. */
  bashPath?: string;
  /** Shell for terminals. Default: $SHELL on macOS/Linux, PowerShell on Windows. */
  shellPath?: string;
  /** Font for terminals, e.g. a Nerd Font your prompt needs. Default: common Nerd/Powerline fonts, then monospace. */
  terminalFont?: string;
  /** Which agent new chats use unless you pick another: Claude Code or GitHub Copilot. */
  defaultAgent?: Agent;
  /** The permission mode new chats start in. Default: bypass (like Conductor). */
  defaultMode?: Mode;
  /**
   * Agents get the tools Push and CreatePr (core/agentpush.ts): Superconductor pushes for them, outside their own
   * sandbox, each time the user approves it. Default: off. Only `true` is saved.
   */
  agentPushes?: boolean;
  /** Agent profiles ("easy", "hard", "critical"…): which models a feature's chats start on. Absent: DEFAULT_PROFILES. */
  agentProfiles?: AgentProfile[];
  /** The profile Make music opens on every time (not the last one used), and wishes' features get. */
  defaultProfile?: string;
  /** Release tag stages for every repo (optional): which tag marks a release, a test deploy, a prod deploy… */
  releaseStages?: ReleaseStage[];
  /**
   * Autopilot customers everywhere (see RepoEntry.autopilotCustomers): PR authors whose approved auditions may go on
   * autopilot. An orchestra's or a repo's own list (even []) replaces this one.
   */
  autopilotCustomers?: string[];
  /** A moniker file (moniker, path, description per line) that names and describes repos and their run_<moniker>.sh scripts. */
  monikersFile?: string;
  /** How PRs should be written (title, description style); added to Create PR requests to the agent. */
  prInstructions?: string;
  /** What auditions (agent reviews) look for, instead of the built-in default; a repo can have its own. */
  reviewInstructions?: string;
  /** Commands to open a folder in an app, overriding detection; "{path}" is replaced. */
  openWith?: Partial<Record<AppId, string>>;
  /** The year new features' songs are picked around, likelier the nearer (SPREAD_YEARS; picked on the timeline). */
  favouriteYear?: number;
  /** Settings of a line of its own, by line name (see RepoEntry.line). */
  lines?: Record<string, LineSettings>;
  /**
   * Local LLM sources (Ollama and the like): each is an agent of its own beside Claude Code and
   * Copilot. Kept only in this machine's gitignored config, never in the repo.
   */
  localLlms?: LocalLlm[];
  /**
   * ACP agents (Agent Client Protocol: Copilot CLI, OpenCode, Gemini CLI, Codex through its adapter…): each is an
   * agent of its own, a program Superconductor starts and talks to over stdio. It owns its login: nothing of it is
   * kept here.
   */
  acpAgents?: AcpAgentConfig[];
  /** Quiet hours (shared/snooze.ts): no sounds, notifications or pager reports from `from` to `to`; badges still count. */
  quietHours?: QuietHours;
  /**
   * Remote access: this Superconductor on a phone or another computer (off unless enabled). `bind` is the medium
   * (it carries the radio too): Tailscale, the local network, or ether (a relay at `etherUrl`, your own deploy of
   * ether/, reached by an outbound connection only; no default; see core/ether.ts).
   */
  remote?: { enabled?: boolean; bind?: RemoteBindChoice; port?: number; etherUrl?: string };
  /**
   * The radio station (off unless enabled): instances on the same Tailscale network that know the name find each
   * other. The name is sealed like the Jira token (the OS keychain where there is one), never sent and never
   * shown to the window; `peers` are addresses typed in by hand. Saved only by the radio's own controls.
   */
  radio?: { enabled?: boolean; station?: Secret; peers?: RadioManualPeer[]; pagerUrl?: string };
  /**
   * This instance as other Superconductors working the same wishlists see it (shared/claims.ts): its name in
   * claims and sc:by:* labels (default: the host's), the tags of the wishes it can do (its OS always, plus
   * these), and how long a holder may be quiet before this instance takes its wish over (default 120 min).
   */
  instance?: { name?: string; tags?: string[]; staleAfterMinutes?: number };
  /**
   * The Spotify playlist of the live features' songs (core/spotify.ts): the user's own Spotify app's Client ID,
   * the refresh token (sealed like the Jira token, never sent to the window) and the playlist made for it.
   * Saved only by its own controls (spotify:*), never by the form.
   */
  spotify?: SpotifyConfig;
  /** Commissions: wishes carried by Slack (core/commissions.ts); each repo's channel is its `wishes.channel`. */
  commissions?: CommissionsConfig;
  /** At most this many wishes worked unsupervised at once on this machine, across every orchestra (absent: no cap of its own). */
  unsupervisedParallel?: number;
};
export type SpotifyConfig = { clientId?: string; refreshToken?: Secret; playlistId?: string };
/** Spotify as the window sees it: never the token, only whether there is one. */
export type SpotifyView = Omit<SpotifyConfig, "refreshToken"> & { connected: boolean };
/** How the last sync of the playlist went: its songs, those Spotify has no track for, or why it failed. */
export type SpotifySyncResult = { at: string; songs: number; missing: number; error?: string };
/** The playlist as the window shows it (Configure → Music & Jira → Spotify). */
export type SpotifyStatus = { clientId?: string; connected: boolean; playlistId?: string; redirectUri: string; syncing: boolean; connecting: boolean; last?: SpotifySyncResult };
/** What the main process remembers between syncs (in the state): each song's track (null: none found) and what was last sent. */
export type SpotifyCache = { tracks: Record<string, string | null>; lastUris?: string[]; lastPlaylistId?: string; last?: SpotifySyncResult };
export type RemoteBindChoice = "tailscale" | "lan" | "ether";
/** A radio peer typed in by hand: an address (and port) on the tailnet or network, or another instance's ether address. */
export type RadioManualPeer = { address: string; port?: number } | { url: string };
/** The radio station as the window sees it (never the name itself). */
export type RadioStatus = {
  enabled: boolean;
  /** A name is set (the window shows only that). */
  hasStation: boolean;
  /** A name is set but cannot be read here (sealed with another keychain): it must be typed again. */
  unreadable?: boolean;
  /** Set and on: the peers on this station are probed. */
  on: boolean;
  /** This instance's label (as the peers see it). */
  label: string;
  /** Whether Remote access is listening (a peer reaches this instance only then). */
  listening: boolean;
  /** This instance's ether address, while Remote access is on ether (another instance adds it as a peer). */
  ether?: string;
  /** The peer the window is looking at (its calls, state and events come from there), or null: this instance. */
  selected: string | null;
  peers: { id: string; name: string; address: string; port: number; url?: string; source: "tailnet" | "manual"; state: "live" | "other-station" | "offline" | "blocked" | "update-needed"; label?: string; lastSeen?: string; retryInMs?: number }[];
  /** Failed handshakes against this instance, one entry per caller, newest first: how many, since when, why. */
  failures: { peer: string; count: number; first: string; last: string; reason: string }[];
  /** Peers with an open channel to this instance; `viewing`: it is showing (driving) this instance now. */
  connections: { peer: string; label?: string; since: string; lastSeen: string; viewing: boolean }[];
  tailnetError?: string;
  /** The pager (core/pager.ts): where this instance's questions are sent, when it last got through, and why not. */
  pager?: { url: string; lastAt?: string; error?: string };
};
/** Remote access as the window sees it. */
export type RemoteStatus = {
  enabled: boolean;
  bind: RemoteBindChoice;
  /** Pages open now. */
  open: number;
  url?: string;
  error?: string;
  /** `ether`: this instance's address on the relay (known once its key exists). */
  addresses: { tailscale?: string; lan?: string; ether?: string };
  /** The relay connection, while on ether ("error" with why it is down; it keeps trying). */
  ether?: { state: "connecting" | "live" | "error"; error?: string };
  /** The relay set for ether, if any (there is no default: each user deploys their own, ether/README.md). */
  etherUrl?: string;
  devices: { id: string; name: string; createdAt: string; lastSeen?: string }[];
};

/**
 * A local LLM server, run as an agent by Claude Code pointed at it: it must speak Anthropic's
 * Messages API (Ollama does, from 0.14). `baseUrl` as for OpenAI clients ("http://host:11434/v1").
 */
export type LocalLlm = {
  /** Short, stable id (the agent is "local:<id>"). */
  id: string;
  /** Shown in the agent pickers, e.g. "Ollama (gpu box)". */
  name: string;
  baseUrl: string;
  /** Most local servers need none. */
  apiKey?: Secret;
  /** Its default model; else the first the server lists. */
  defaultModel?: string;
  /** Only these models are offered (else all the server lists). */
  models?: string[];
};
export type LocalLlmView = Omit<LocalLlm, "apiKey"> & { hasApiKey: boolean };
/** An ACP agent: the command that starts it speaking ACP on stdio (e.g. `opencode` with `acp`). */
/** What Test tells about an ACP agent (core/agents/acp.ts probeAcp). */
export type AcpProbe = { agent: string; version?: string; resume: boolean; httpMcp: boolean; signIn: string[] };
export type AcpAgentConfig = {
  /** Short, stable id (the agent is "acp:<id>"). */
  id: string;
  /** Shown in the agent pickers, e.g. "OpenCode". */
  name: string;
  /** The program, found on PATH or by its full path. */
  command: string;
  /** Its arguments, one per entry (no shell: nothing is split or expanded). */
  args?: string[];
};
/** `apiKey`: a new key to store, null to remove it, absent to keep it. `renamedFrom`: its id when loaded. */
export type LocalLlmInput = Omit<LocalLlm, "apiKey"> & { apiKey?: string | null; hasApiKey?: boolean; renamedFrom?: string };


/** Apps a folder can be opened in. */
export type AppId = "vscode" | "rider" | "visualStudio" | "terminal" | "files";
export type AppInfo = { id: AppId; label: string; /** The app's own icon, as a data URL (macOS and Windows). */ icon?: string };

/** A repo offered for import from Conductor, with what was found for it. */
export type ImportCandidate = RepoEntry & {
  exists: boolean;
  /** Where its local-file rules came from (".worktreeinclude", ".conductor/settings.local.toml", …). */
  rulesFrom: string;
  alreadyConfigured: boolean;
};

export type ConductorImport = {
  available: boolean;
  repos: ImportCandidate[];
  /** Conductor's global "create PR" prompt, if any. */
  prInstructions?: string;
};

/** The config as the window sees it: the token is never sent, only whether there is one. */
/** Jira as the window sees it: never the token, only whether there is one. */
export type JiraView = Omit<JiraConfig, "token"> & { hasToken: boolean; /** Saved, but sealed with another app's key (a config copied from Caboose): paste it again. */ tokenUnreadable?: boolean };
/** Jira as the window saves it: `token` is a new token to store, null to remove it, absent to keep it. */
export type JiraInput = Omit<JiraConfig, "token"> & { token?: string | null; hasToken?: boolean };
export type LineView = Omit<LineSettings, "jira" | "slack"> & { jira?: JiraView; slack?: SlackView };
/** `renamedFrom`: the line's name when it was loaded, so its saved token follows a rename. */
export type LineInput = Omit<LineSettings, "jira" | "slack"> & { jira?: JiraInput; slack?: SlackInput; renamedFrom?: string };
/**
 * The Auditions view: what is requested of you, the auditions under way or ready, what was posted lately, and what is postponed.
 * `autopilot`: by auditionKey, the approved PRs ✈ Autopilot is offered for (open, not taken over, allowed) and why.
 */
export type AuditionsOverview = { list: AuditionList; runs: AuditionRun[]; posted: PostedAudition[]; postponed: AuditionPostpone[]; autopilot?: Record<string, AuditionAutopilot> };

export type ConfigView = Omit<LocalConfig, "jira" | "lines" | "localLlms" | "spotify" | "commissions"> & { jira?: JiraView; lines?: Record<string, LineView>; localLlms?: LocalLlmView[]; spotify?: SpotifyView; commissions?: CommissionsView };
export type ConfigInput = Omit<LocalConfig, "jira" | "lines" | "localLlms" | "spotify" | "commissions"> & { jira?: JiraInput; lines?: Record<string, LineInput>; localLlms?: LocalLlmInput[]; commissions?: CommissionsInput };

/**
 * Commissions (wishes carried by Slack): the Commissions app's bot token (xoxb-…) and app-level token (xapp-…,
 * for Socket Mode), sealed like the Jira token, and the Slack member ids whose messages count.
 */
export type CommissionsConfig = { botToken?: Secret; appToken?: Secret; people?: string[] };
/** Commissions as the window sees them: never the tokens, only whether there are. */
export type CommissionsView = Omit<CommissionsConfig, "botToken" | "appToken"> & { hasBotToken: boolean; hasAppToken: boolean };
/** Commissions as the window saves them: a token is a new one to store, null to remove it, absent to keep it. */
export type CommissionsInput = Omit<CommissionsConfig, "botToken" | "appToken"> & { botToken?: string | null; appToken?: string | null; hasBotToken?: boolean; hasAppToken?: boolean };
/** Whether Commissions are reaching Slack on this machine (Configure shows it). */
export type CommissionsStatus = { configured: boolean; connected: boolean; error?: string; team?: string };

export type ConfigInfo = {
  config: ConfigView;
  /** With defaults filled in. */
  defaults: { featuresRoot: string; chatsRoot: string; archiveRoot: string; codaRoot: string; linerNotesRoot: string; branchPrefix: string; localFiles: string[] };
  /** No config file yet: show the setup screen. */
  firstRun: boolean;
  file: string;
  dataDir: string;
  /** Whether secrets can be encrypted on this machine (false on Linux without a keyring). */
  canEncrypt: boolean;
};

/** An issue's status for the overview. Category: new (to do), indeterminate (in progress), done. */
export type JiraStatus = { key: string; summary: string; status: string; category: "new" | "indeterminate" | "done"; assignee?: string; url: string };

/** Where an issue's work is: started, a PR open, all merged (as a feature's own status; shared/linernotes.ts workStage). */
export type JiraStage = "active" | "review" | "done";
/**
 * Where Superconductor stands with a Jira issue it follows. `held`: the user picked its status, so nothing moves it until
 * they give it back. `stage`: how far the work was when it was last moved. `status`: where that (or the user) left it.
 */
export type JiraTrack = { held?: true; stage?: JiraStage; status?: string };

/** A move Jira offers for an issue now: the transition's id and name, and the status it leads to. */
export type JiraMove = { id: string; name: string; status: string; category: JiraStatus["category"] };

/**
 * A subtask Superconductor made (a "<repo>: <KEY>" line of a live or archived feature's jira.txt) that never
 * got a PR, for Configure → Jira → Clean up empty subtasks (core/subtaskcleanup.ts). `reason`: "no-pr" (GitHub
 * has no PR for its branch or key), "unchecked" (could not ask GitHub; `detail` says why) or "not-found"
 * (Jira has no such issue, or none Superconductor can reach; it cannot be closed).
 */
export type EmptySubtask = {
  key: string;
  summary: string;
  status: string;
  url?: string;
  /** The feature's title, else its song. */
  feature: string;
  archived: boolean;
  repo: string;
  reason: "no-pr" | "unchecked" | "not-found";
  detail?: string;
};
/** What closing one subtask came to: its new status, or why it was not closed. */
export type SubtaskCloseOutcome = { key: string; ok: true; status: string } | { key: string; ok: false; error: string };

/** One repo in the overview. `pr`: undefined = unknown (no GitHub), null = none on the branch. */
export type RepoOverview = {
  name: string;
  branch: string;
  reported?: LogEntry;
  /** `upstream`: its branch's name on origin, once pushed. */
  local?: { uncommitted: number; ahead: number; aheadBase: number; behindBase: number; pushed: boolean; upstream?: string };
  pr?: PrDetails | null;
  jira?: JiraStatus | { key: string };
  /** Once merged: the lowest tags per release stage that contain the merge commit. */
  release?: StageRelease[];
  /** The release stages this repo is tracked for (its tag rules); none = it does not count. */
  stages?: string[];
  /** What runs where now, if the repo has a .devtools/running.sh. */
  running?: Running;
  /** The components (monikers) that matter to this feature; absent = all of them. */
  components?: string[];
  /** The repo's components, the suggestion from the changed files and who chose the tracked ones (repos with any components known). */
  componentInfo?: RepoComponents;
  /** How its releases are made (absent: not said). */
  strategy?: ReleaseStrategy;
  /** Started from a tag with a PR target other than the default branch: whether the work is in the default branch yet. */
  mergedBack?: boolean;
};

/** A feature at a glance: what the board and the feature page show. */
export type FeatureOverview = {
  id: string;
  progress: { done: number; total: number };
  /** Open steps on the user's to-do list. */
  todosOpen: number;
  task?: JiraStatus | { key: string };
  repos: RepoOverview[];
  errors: string[];
};

export type JiraIssue = {
  key: string;
  summary: string;
  status: string;
  type: string;
  /** An epic (or above): a feature is better linked to a story under it than to it. */
  epic?: true;
  /** Its description, as markdown (only when it has one, and it was read by itself). */
  description?: string;
  url: string;
  subtasks?: { key: string; summary: string }[];
};

/** An issue on the Planning screen: with its status category and when it last changed (ISO). */
export type PlanningIssue = JiraIssue & { category: JiraStatus["category"]; updated?: string };
/** Issues of one Jira concert (none: "Other", in no concert) of one orchestra's Jira (none: the general one). */
export type PlanningGroup = { line?: string; concert?: string; issues: PlanningIssue[] };
/**
 * The Planning screen: open issues assigned to the user and those naming the user as tester, per Jira
 * setup and concert. `setups`: how many Jira setups there are (0: Jira is not set up); `noTester`: those
 * without a tester field ("" the general one, else the orchestra).
 */
export type PlanningView = { assigned: PlanningGroup[]; testing: PlanningGroup[]; errors: string[]; fetchedAt: number; setups: number; noTester: string[]; current: PlanningCurrent[] };
/** An issue the user marked as current (`line`: the orchestra whose Jira it is in; none: the general one). */
export type PlanningCurrent = PlanningIssue & { line?: string; concert?: string };
/** Issues newly assigned to the user since the last look (`line`: the orchestra whose Jira it is in). */
export type PlanningNews = { issues: (PlanningIssue & { line?: string })[] };

/** What a repo's agent last reported about its work. */
export type RepoStatus = "queued" | "working" | "blocked" | "needs-input" | "ready" | "in-review" | "done";
export const REPO_STATUSES: RepoStatus[] = ["queued", "working", "blocked", "needs-input", "ready", "in-review", "done"];

export type PlanTask = { line: number; done: boolean; text: string; depth: number };
/** A step only the user can do (todo.md): `repo` it is about, `from` the chat that asked ("feature": the central one). */
export type TodoItem = { line: number; done: boolean; title: string; repo?: string; from?: string; details?: string };
export type LogEntry = { at: string; from: string; to?: string; status?: RepoStatus; text: string };

/** The feature's working documents (plain files in its folder). */
/**
 * A scratchpad note: the feature's own (in its folder's scratchpad/), a repo's (shared by every feature with that repo)
 * or the hall's note to self (shown in every feature of the hall).
 */
export type ScratchNote = { id: string; kind: "feature" | "repo" | "hall"; name: string; repo?: string };

export type FeatureDocs = {
  brief: string;
  plan: string;
  tasks: PlanTask[];
  progress: { done: number; total: number };
  repoBriefs: Record<string, string>;
  log: LogEntry[];
  /** The user's to-do list (todo.md). */
  todos: TodoItem[];
};

/** What linking Jira changed: subtasks created and branches renamed to carry their keys. */
export type JiraAlignment = {
  created: string[];
  /** Local branches renamed (not pushed yet). */
  renamed: { repo: string; from: string; to: string }[];
  /** Taken-over branches: their names are not Superconductor's to change. */
  skipped: string[];
  /** Pushed branches (no PR) renamed and pushed under the new name; the old remote branch is deleted. */
  repushed: { repo: string; from: string; to: string }[];
  /** PRs reopened on the renamed branch (the old one closed with a link to the new). */
  movedPr: { repo: string; from: number; to: number; url?: string }[];
  /** Repos whose key did not change, and why (a human reviews its PR, its PR is merged or closed, or a PR move was not confirmed: `needsConfirm`). */
  refused: { repo: string; why: string; needsConfirm?: true }[];
  /** A concert's new task that could not be put in its board's active sprint (the task was made all the same). */
  warning?: string;
};

/**
 * What changing a repo's key would do to its branch: nothing (the key is in it already, or there is
 * no key), rename it locally, rename and push it again, move its open PR to the new branch (asked
 * first), or nothing because it is refused (`why`); `adopted`: a taken-over branch, left as it is.
 */
export type RekeyPreview =
  | { kind: "none" | "rename" | "repush" | "adopted" }
  | { kind: "move"; pr: { number: number; url: string; title: string } }
  | { kind: "refused"; why: string; pr?: { number: number; url: string; title: string } };

/** A repo in the task-change dialog: its key now, the choice made for it, and what its branch would go through. */
export type TaskChangeRepo = {
  repo: string;
  /** Its key now (its own, else the feature's task). */
  current?: string;
  /** Its own key, linked by hand and not a subtask of the old task: it may keep it. */
  keep?: string;
  /** The preselected choice: "create", "task", "keep" or a subtask's key. */
  preselect: string;
  preview: RekeyPreview;
};
/** The task-change dialog: the new task, its subtasks, and each repo. `canCreate`: Jira is connected, so subtasks can be made. */
export type TaskChangePlan = { task: string; summary?: string; subtasks: { key: string; summary: string }[]; canCreate: boolean; repos: TaskChangeRepo[] };

/** The Jira links of a feature, as written in its jira.txt. */
export type FeatureJira = { task?: string; subtasks: Record<string, string> };

/** What can be changed about a feature after it is made. `line: null` takes it off its line. */
export type FeatureDetails = {
  title?: string;
  /** The user's picture for it; null hands it back to its title and agents. */
  picture?: Pick<Picture, "icon" | "hue"> | null;
  status?: FeatureStatus;
  /** What it waits for; only while the status is (or becomes) "waiting". Empty clears it. */
  waitingFor?: string;
  line?: string | null;
  size?: FeatureSize;
  /** A profile by name (clears custom models); null: none. */
  profile?: string | null;
  /** Its own models ("custom", clears the profile); null: none. */
  customModels?: AgentProfile["models"] | null;
};

/** What is known about the song a feature is named after (shown when hovering its name). */
export type SongTrivia = {
  title: string;
  year: number;
  performers?: string[];
  composers?: string[];
  genre?: string;
  /** A line about it (Wikidata's description). */
  description?: string;
  /** Its English Wikipedia article, and the start of it (when it could be fetched). */
  wikipedia?: string;
  extract?: string;
};

/** Revisions a feature may make per repo unless it says otherwise. */
export const DEFAULT_REVISIONS = 3;

/**
 * One repo's revisions: rounds used for Copilot's comments and for CI; the Copilot review last
 * answered (its time) and the head commit whose failing CI was last handed over; `askAgainFrom`:
 * the head when Copilot's comments were handed over, so a push after it asks Copilot again;
 * `usedUp`: what has run out of rounds (said once).
 */
export type RevisionState = {
  copilot: number;
  ci: number;
  copilotReview?: string;
  ciHead?: string;
  askAgainFrom?: string;
  usedUp?: ("copilot" | "ci" | "reviews")[];
  /** Rounds spent on others' review comments (autopilot only), and the threads handed over (by URL). */
  reviews?: number;
  reviewed?: string[];
};

/**
 * A feature on autopilot (core/autopilot.ts): its PRs are opened, kept free of conflicts, revised
 * (CI, Copilot's and others' comments) and merged by Superconductor, as if it were a wish.
 */
export type AutopilotState = {
  /** When it was put on autopilot. */
  since: string;
  /** The chat asked to open the PRs, and how many turns it had then; asked again once at most. */
  prsChat?: string;
  prsTurns?: number;
  askedAgain?: boolean;
  /** Per repo: conflict resolutions asked (at most 3), and its chat's turns then. */
  conflicts?: Record<string, { n: number; turns: number }>;
  /** Per repo: the blessed review texts a "changes requested" review was handed over for (their URLs with their hashes). */
  changes?: Record<string, string>;
  /** How many comments of others wait for the user's blessing (autopilot waits for it: the feature wants the user). */
  blessing?: number;
  /** When each repo's PR was first seen open (CI gets 2 minutes to start). */
  seen?: Record<string, string>;
  /** What it waits for now, in words (shown in the feature's header). */
  waitingFor?: string;
  /** What kind of thing it waits for: the window shows an icon for each (absent: not known, an older state). */
  waitingKind?: AutopilotWait;
  /** Waiting for CI: its checks done, of all, over the open PRs whose CI is still running (people's sign-offs aside). */
  ci?: { done: number; total: number };
  /** Since when it has been waiting for the same thing (waitingFor unchanged). */
  waitingSince?: string;
  /**
   * Its goal: "merge" (✈ autopilot, absent) takes the PRs all the way to merged; "review" (🥊 fight) only
   * until a human can review them (conflicts, CI and Copilot's comments seen to, drafts marked ready), never merging.
   */
  goal?: "merge" | "review";
  /** Fight: per repo, the PR head Copilot was asked to review (once per head). */
  copilotAsked?: Record<string, string>;
  /** Before it merges, a fresh-context verifier checks each PR's head (core/autopilot.ts): per repo, where that stands. */
  verify?: Record<string, AutopilotVerify>;
  /** The PRs the user was told wait for them to merge (their text), so it is said once. */
  heldNoted?: string;
  /** The PRs waiting for the user now because the verifier's risk is above what the orchestra merges by itself: the window offers to greenlight each. */
  holds?: AutopilotHold[];
};

/** A PR autopilot holds for its merge risk (AutopilotState.holds), with what the verifier said about it. */
export type AutopilotHold = { repo: string; pr: number; head: string; risk: Risk; riskReason?: string; summary: string; rubric?: Rubric; max: Risk };

/** Autopilot's verification of one PR, for the head it was asked about. */
export type AutopilotVerify = {
  head: string;
  /** The verifier's chat, and its turns when asked; nudged once if it ends without a verdict. */
  chatId?: string;
  turns?: number;
  nudged?: boolean;
  /** Rounds that found problems so far (at most 3 before control goes back to the user). */
  rounds: number;
  /** The risk an earlier head was approved at: a verdict on what came after never lowers it. */
  floor?: Risk;
  /** The fixes were handed to the repo's chat: the head moves when it pushes (`turns`: its turns then). */
  handed?: boolean;
  /** The verdict, once given. */
  done?: { approved: boolean; risk: Risk; riskReason?: string; summary: string; fixes?: string[]; rubric?: Rubric; at: string };
  /** The user greenlit this head at this risk after reading the verdict: it merges even above the orchestra's highest risk. A new head starts without. */
  greenlit?: { risk: Risk; by: string; at: string };
};

/**
 * What autopilot waits for, by kind (AutopilotState.waitingKind): "ci" CI running; "fix" a chat handed failing CI,
 * comments or conflicts; "chat" a chat at its work (or opening the PRs); "copilot" Copilot's review; "people" a
 * reviewer or a person's sign-off; "github" GitHub working something out; "you" a step left to the user; "merge" merging.
 */
export type AutopilotWait = "ci" | "fix" | "chat" | "copilot" | "people" | "github" | "you" | "merge";

/** A step autopilot or a wish takes by itself, unless the feature turns it off (its ✈️ / 🧞 menu). */
export type AutoStep = "createPr" | "conflicts" | "ci" | "feedback" | "merge" | "coda" | "archive";
export type AutoSteps = Partial<Record<AutoStep, boolean>>;
export const AUTO_STEPS: { value: AutoStep; label: string }[] = [
  { value: "createPr", label: "Create PR" },
  { value: "conflicts", label: "Handle merge conflicts" },
  { value: "ci", label: "Handle CI" },
  { value: "feedback", label: "Handle PR feedback" },
  { value: "merge", label: "Merge PR" },
  { value: "coda", label: "Coda: learn lessons" },
  { value: "archive", label: "Archive" },
];
/** Whether the feature lets autopilot (or its wish) take this step by itself: absent means yes. */
export const autoOn = (f: { autoSteps?: AutoSteps } | undefined, s: AutoStep): boolean => f?.autoSteps?.[s] !== false;
/** Every step, on or off, for the feature. */
export const autoStepsOf = (f: { autoSteps?: AutoSteps } | undefined): Record<AutoStep, boolean> =>
  Object.fromEntries(AUTO_STEPS.map((s) => [s.value, autoOn(f, s.value)])) as Record<AutoStep, boolean>;

/** A feature linked to another for context, by id (it may be archived since): its name and title as they were. */
export type FeatureLink = { featureId: string; name: string; title?: string };

/** A 30-second preview of a feature's song: the recording found (its title and artist), where from, and the audio. */
export type SongPreview = { name: string; url: string; title: string; artist: string; source: "Apple Music" | "Deezer"; link?: string };

/**
 * How big a feature is, which decides how far it is followed:
 * - sketch: too small to follow; it archives itself once merged.
 * - piece: followed all the way into prod; it archives itself once every
 *   part (repo) of it is verified there.
 * - symphony: delivered in movements over time; archived by hand.
 */
export type FeatureSize = "sketch" | "piece" | "symphony";
export const FEATURE_SIZES: { value: FeatureSize; label: string; hint: string }[] = [
  { value: "sketch", label: "🎵 sketch", hint: "Too small to follow: no release tracking, and it archives itself once merged." },
  { value: "piece", label: "🎶 piece", hint: "Followed all the way into prod: it archives itself once every repo's change is verified there." },
  { value: "symphony", label: "🎼 symphony", hint: "Delivered in movements over time (prepare, migrate, clean up…): followed per movement, and archived by hand." },
];
/** A standalone chat (not yet a feature). */
export const isChat = (f: { kind?: string }): boolean => f.kind === "chat";
/** A feature's size: its own, a symphony once it has movements, else a piece. */
export const sizeOf = (f: { size?: FeatureSize; platforms?: unknown[] }): FeatureSize => (f.platforms?.length ? "symphony" : (f.size ?? "piece"));
/** The glyph a feature row shows for its size: 🧞 for a wish worked unsupervised, 🎵 for other sketches, 🎼 for symphonies, none for pieces. */
export const sizeGlyph = (f: { size?: FeatureSize; platforms?: unknown[]; wish?: unknown }): string | undefined => {
  const size = sizeOf(f);
  return size === "piece" ? undefined : size === "symphony" ? "🎼" : f.wish ? "🧞" : "🎵";
};

/** The class that gives a feature its colours: a wish wears the genie's purple accent (`.wish-theme` in styles.css), the rest the red. */
export const featureTheme = (f: { wish?: unknown }): string => (f.wish ? "wish-theme" : "");

export type NewFeature = {
  /** Repos to add right away (none = an empty feature, built out later). */
  repos?: string[];
  /** Per repo: an existing branch or PR to take over instead of a new branch. */
  from?: Record<string, StartFrom>;
  /** The line it runs on (none: any, until a repo on a line joins). */
  line?: string;
  title?: string;
  /** What the user wants, in their words: sent to the feature's central chat, which proposes the repos. */
  text?: string;
  /** Which agent the feature's first chat uses (default: the main agent). */
  agent?: Agent;
  /** How big it is (default: a piece). */
  size?: FeatureSize;
  /** Its agent profile (default: the default profile, if any). */
  profile?: string;
  /** "custom": its own models instead of a profile. */
  customModels?: AgentProfile["models"];
  /** The wish it works unsupervised. */
  wish?: Feature["wish"];
  /** The alerts it tunes up. */
  tuneUp?: Feature["tuneUp"];
  /** The automation it is a run of. */
  automation?: AutomationRun;
  /** An existing task key, or the summary of a task to create in the configured project. */
  jira?: { key: string } | { create: string };
  /** The orchestra's Jira concert the feature's new tasks and subtasks match. */
  concert?: string;
  /** The hall it goes in (set by the main process; default: the hall on screen). */
  hall?: string;
};

export type DoctorCheck = { name: string; ok: boolean; detail: string; hint?: string; optional?: boolean; /** The Configure tab where it is fixed. */ fixIn?: "features" | "lines" };

/** Whether each agent can run here (logged in), for choosing the main agent. */
export type AgentLogins = Record<BuiltinAgent, { ok: boolean; detail: string }>;

export type UpdateInfo = {
  branch: string;
  commit: string;
  behind: number;
  ahead: number;
  dirty: boolean;
  /** "abc1234 subject" for each commit an update would bring. */
  commits: string[];
  note?: string;
  /** The commit the running app was started from. */
  running?: string;
  /** Commits the checkout already has that the running app does not (pulled or committed since it started): a restart brings them. */
  newer: string[];
};
/**
 * An update of the app under way, wherever it was started (this window, a peer on the radio, a phone): pulling
 * and building, failed, or about to restart into the new version. Its log is the latest lines of git and npm. "waiting": it waits for no agent to be working (whenIdle), before pulling and building
 * and again before the restart; working counts the chats at work meanwhile.
 */
export type UpdateRun = {
  state: "waiting" | "running" | "failed" | "restarting";
  startedAt: string;
  log: string[];
  error?: string;
  whenIdle?: boolean;
  working?: number;
  /** It failed after the app had quit (Windows, core/updater.ts): this is the old version, started again. */
  afterRestart?: boolean;
};

export type Theme = "system" | "light" | "dark";

/** A palette for the window's surfaces and accent, next to the Light / Dark choice (each has both variants); kept per machine. */
export type ColorScheme = "ember" | "ocean" | "forest" | "amber" | "rose" | "slate" | "win311";

/**
 * Every scheme, the default (ember, the original warm paper and superconductor red) first. No purple: that is the 🧞 wish
 * accent. light/dark are the picker's swatch colours, copies of each scheme's --sidebar and --accent in styles.css (a test keeps them equal).
 */
export const COLOR_SCHEMES: readonly { id: ColorScheme; label: string; light: SchemeSwatch; dark: SchemeSwatch }[] = [
  { id: "ember", label: "Ember", light: { surface: "#efebe6", accent: "#b5452f" }, dark: { surface: "#242220", accent: "#e0674d" } },
  { id: "ocean", label: "Ocean", light: { surface: "#e6ecf2", accent: "#2b62b8" }, dark: { surface: "#1c232b", accent: "#3c73cc" } },
  { id: "forest", label: "Forest", light: { surface: "#e7ede5", accent: "#4a7020" }, dark: { surface: "#1e241f", accent: "#558125" } },
  { id: "amber", label: "Amber", light: { surface: "#f0e9da", accent: "#a35a00" }, dark: { surface: "#25211a", accent: "#ad620d" } },
  { id: "rose", label: "Rose", light: { surface: "#f3e7ea", accent: "#b0365f" }, dark: { surface: "#261f22", accent: "#cb4171" } },
  { id: "slate", label: "Slate", light: { surface: "#e9ebed", accent: "#0f7474" }, dark: { surface: "#1f2123", accent: "#148282" } },
  // A retro look rather than a palette: light only (its dark blocks repeat the light ones), with bevelled, square widgets.
  { id: "win311", label: "Windows 3.11", light: { surface: "#c0c0c0", accent: "#000080" }, dark: { surface: "#c0c0c0", accent: "#000080" } },
];
export type SchemeSwatch = { surface: string; accent: string };

export type MenuCommand =
  | "settings"
  | "newFeature"
  | "addWish"
  | "newChat"
  | "newTerminal"
  | "addRepo"
  | "showChat"
  | "showChanges"
  | "toggleTerminal"
  | "focusComposer"
  | "findInChat"
  | "nextChat"
  | "prevChat"
  | "run"
  | "stopClaude"
  | "nextFeature"
  | "prevFeature"
  | "back"
  | "forward"
  | "nextUnread"
  /** From the Stream Deck (shared/deck.ts, main's runDeck). */
  | `deck${string}:${string}`;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** What the preload script exposes as `window.superconductor`. */
export type SuperconductorApi = {
  /** Set only in a browser: the desktop UI as Offstage serves it to a tablet (renderer/src/webapi.ts), not a window. */
  browser?: true;
  getState(): Promise<State>;
  /** The shown hall's ended features moved out of its state file (state-archive.json, decision in docs/DECISIONS.md): the timeline shows them too. */
  archivedVisits(): Promise<StationVisit[]>;
  onStateChanged(listener: (state: State) => void): () => void;

  config(): Promise<ConfigInfo>;
  saveConfig(config: ConfigInput): Promise<Result<void>>;
  /** One Jira token replaced or removed (null: removed): the general one (line null) or an orchestra's own. */
  setJiraToken(line: string | null, token: string | null): Promise<Result<void>>;
  /** Tries a local LLM source: the models it lists, and whether it speaks Anthropic's Messages API. No apiKey: the saved one (by id). */
  testLocalLlm(input: { id?: string; baseUrl: string; apiKey?: string }): Promise<Result<{ models: string[]; anthropic: boolean }>>;
  /** Starts an ACP agent, asks what it can do, and stops it (no session: nothing is used). */
  testAcpAgent(spec: AcpAgentConfig): Promise<Result<AcpProbe>>;
  /** Snoozes a feature or standalone chat (an hour, until tomorrow morning, until it changes), or wakes it (null). */
  snoozeFeature(featureId: string, kind: SnoozeFor | null): Promise<Result<void>>;
  /** Remote access: whether it runs and where, and the paired devices. */
  remoteStatus(): Promise<RemoteStatus>;
  /** A one-time code for pairing a device (5 minutes). */
  remotePairingCode(): Promise<{ code: string; expiresAt: string }>;
  remoteRevoke(id: string): Promise<void>;
  /** Turns remote access on or off at once (saved), outside Configure. */
  remoteSetEnabled(enabled: boolean): Promise<RemoteStatus>;
  /** A QR code (data URL) of the page's address; null when it is off. */
  remoteQr(): Promise<{ link: string; qr: string } | null>;
  /** A new pairing code, and a QR code of the address that pairs on opening; null when it is off. */
  remotePairQr(): Promise<{ code: string; expiresAt: string; link: string; qr: string } | null>;
  /** The radio station: on or off, the name (null keeps the stored one, "" clears it), the peers and the failed attempts. */
  radioStatus(): Promise<RadioStatus>;
  radioSetStation(enabled: boolean, station: string | null): Promise<RadioStatus>;
  /** A peer's address typed in by hand (or removed by its id). Result: the status, or the reason it is not one. */
  radioAddPeer(address: string): Promise<Result<RadioStatus>>;
  /** The pager address ("" turns it off). */
  radioSetPager(url: string): Promise<Result<RadioStatus>>;
  radioRemovePeer(id: string): Promise<RadioStatus>;
  /** The instance the window shows: a peer on the station (its calls, state and events), or null for this one. */
  radioSelect(peerId: string | null): Promise<RadioStatus>;
  /** The look (Settings → Look) of the peer the window shows; null when this instance is shown, or the peer does not tell (an older one). */
  radioPeerLook(): Promise<{ scheme: ColorScheme; theme: Theme } | null>;
  /** The open wishes of the repos (in an orchestra, "" for none, or all): their own GitHub issues with the wish label. */
  wishes(line?: string): Promise<Result<WishList>>;
  /** A new wish: an issue with the wish label in the repo's GitHub. */
  createWish(repo: string, title: string, body: string, agents?: WishAgents, needs?: string[], by?: "me" | "others"): Promise<Result<{ number: number; url: string }>>;
  /** The repos a wish can be added to (on GitHub, wishes not turned off), each with whether its orchestra works its wishlist unsupervised. */
  wishRepos(): Promise<Result<{ name: string; unsupervised: boolean }[]>>;
  /** The wishes worked (or paused) unsupervised. */
  wishRuns(): Promise<WishRun[]>;
  /** What all of a feature's chats used so far (cost, tokens, models). */
  featureUsage(featureId: string): Promise<TurnUsage>;
  /** The Usage view's rows: the shown hall's liner notes (archived features) and its live features' turns (shared/usage.ts). */
  usageSummary(): Promise<UsageRow[]>;
  /** This instance as the other instances see it (its name, tags, how long a holder may be quiet), and the tags each repo's wishes need. */
  wishMe(): Promise<InstanceIdentity & { repoNeeds: Record<string, string[]> }>;
  /** Takes a wish over by hand (whoever holds it) and starts it here, from triage. */
  takeOverWish(repo: string, number: number, carrier?: WishCarrier): Promise<Result<string>>;
  /** Whether Commissions reach Slack on this machine (configured, connected, why not). */
  commissionsStatus(): Promise<CommissionsStatus>;
  /** Lets go of a wish worked here ("<repo>#<n>"): another instance may take it. */
  releaseWish(key: string): Promise<Result<void>>;
  /**
   * Answers a wish paused for the user ("<repo>#<n>"), as the remote page does: the answers as a comment on its
   * issue; fully answered, sc:needs-human removed and it carries on. What happened, in words.
   */
  answerWish(key: string, answers: string[], fullyAnswered: boolean): Promise<Result<string>>;
  /** Marks a wish held for its 🟠 Medium merge risk as OK at that risk: it merges now, and in later rounds unless one is 🔴 High. */
  acceptWishRisk(key: string): Promise<Result<string>>;
  /** "Would not merge" on a wish's PR held in its orchestra's shadow trial: the trial's count starts again, and the wish waits for you. */
  rejectWishShadow(key: string): Promise<Result<string>>;
  /** An orchestra's verdict log summed up (agreement rate), and its shadow trial's progress. */
  verdictStats(line: string): Promise<VerdictStats>;
  /** Posts a reply on a waiting wish's issue as given in its chat, Fully answered (the chat already has it). */
  answerWishFromChat(key: string, text: string): Promise<Result<string>>;
  /** The stop switch: unsupervised off everywhere, and every wish in flight paused. */
  pauseUnsupervised(): Promise<void>;
  /** Unsupervised on or off for an orchestra (saved at once). */
  setUnsupervised(line: string, enabled: boolean): Promise<void>;
  /** News from unsupervised work (a merge, a wish that needs you). */
  onSupervisorNews(listener: (text: string) => void): () => void;
    /** What is known about the song a feature is named after, built in (null: its name is no song). */
  songTrivia(name: string): Promise<SongTrivia | null>;
  /** The start of that song's Wikipedia article, fetched (null: none, or offline). */
  songExtract(name: string): Promise<string | null>;
  /** A 30-second preview of the feature's song (null: none found, or offline). */
  songPreview(name: string): Promise<SongPreview | null>;
  /** Looks the song up on Spotify: in its app when installed, else in the web player. */
  playOnSpotify(name: string): Promise<Result<void>>;
  /** The Spotify playlist of the live features' songs: connected or not, and how the last sync went. */
  spotifyStatus(): Promise<SpotifyStatus>;
  /** Saves the Client ID and signs in to Spotify in the browser (PKCE); resolves once Spotify has answered. */
  spotifyConnect(clientId: string): Promise<Result<SpotifyStatus>>;
  /** Forgets the Spotify login (the playlist stays in Spotify). */
  spotifyDisconnect(): Promise<Result<SpotifyStatus>>;
  /** Syncs the playlist now, even when nothing changed. */
  spotifySync(): Promise<Result<SpotifyStatus>>;
  /** Opens the playlist in the Spotify app when installed, else on open.spotify.com. */
  spotifyOpen(): Promise<Result<void>>;
  /** The year new features' names are picked nearest (null: anywhere). */
  setFavouriteYear(year: number | null): Promise<Result<void>>;
  pickFolder(title: string): Promise<string | null>;
  /** The halls (the default one first), the one on screen, and which have agents working or waiting. */
  listHalls(): Promise<HallsView>;
  /** Another hall's agents started, stopped or began to wait for you. */
  onHallsChanged(listener: (view: HallsView) => void): () => void;
  /** Adds a hall in a folder (created if needed). */
  addHall(name: string, root: string): Promise<Result<HallsView>>;
  renameHall(id: string, name: string): Promise<Result<HallsView>>;
  /** Points a hall at another folder; nothing is moved. */
  moveHall(id: string, root: string): Promise<Result<HallsView>>;
  /** Forgets a hall's entry; its files stay. Not the default hall, not the one on screen, not while anything runs in it. */
  removeHall(id: string): Promise<Result<HallsView>>;
  /** Shows another hall: the window starts again on it; every hall's agents and programs carry on. */
  switchHall(id: string): Promise<Result<void>>;
  /**
   * Moves a feature or standalone chat to another hall: its folder with its worktrees, its chats' transcripts and
   * its logs. Refused while any of its chats works or a program or terminal of it is open; its agents start fresh
   * sessions afterwards, the transcripts stay.
   */
  moveToHall(featureId: string, hallId: string): Promise<Result<void>>;
  /** A repo's top folder and name, if `path` is inside a git repo. */
  checkRepo(path: string): Promise<Result<RepoEntry>>;
  /** Git repos directly inside a folder (e.g. ~/code). */
  scanRepos(folder: string): Promise<RepoEntry[]>;

  /** `line`: that line's Jira (its own, or the general one). */
  jiraTest(line?: string): Promise<Result<string>>;
  /** Subtasks Superconductor made that never got a PR and are not done in Jira (Configure → Jira → Clean up empty subtasks). */
  emptySubtasks(): Promise<Result<EmptySubtask[]>>;
  /** Closes these subtasks (each of Superconductor's own, on its own): one outcome per key. */
  closeSubtasks(keys: string[]): Promise<Result<SubtaskCloseOutcome[]>>;
  jiraIssue(key: string, line?: string): Promise<Result<JiraIssue>>;
  jiraMyIssues(line?: string): Promise<Result<JiraIssue[]>>;
  /** The Planning screen's issues, fetched now (newly assigned ones are also announced, see onPlanningNew). */
  planning(): Promise<PlanningView>;
  /** Marks (`on`) or unmarks the Planning issue with this URL as current. */
  planningCurrent(url: string, on: boolean): Promise<void>;
  /** Issues newly assigned to the user, found by the 5-minute check or by opening Planning. */
  onPlanningNew(listener: (news: PlanningNews) => void): () => void;
  featureJira(featureId: string): Promise<FeatureJira>;
  /** The moves Jira offers now for the feature's task or a repo's subtask (only in an orchestra with manual Jira status). */
  jiraMoves(featureId: string, key: string): Promise<Result<JiraMove[]>>;
  /** Moves the feature's task or a repo's subtask by one of those (its id), and holds it there; the new status's name. */
  setJiraStatus(featureId: string, key: string, moveId: string): Promise<Result<string>>;
  /** Gives an issue the user holds back to Superconductor, which moves it on from where it is as the work advances. */
  giveBackJira(featureId: string, key: string): Promise<Result<void>>;
  /** Links (or unlinks) the feature's task; linking adds subtasks and puts their keys in unpushed branches. */
  setFeatureTask(featureId: string, key: string | null, opts?: { movePr?: boolean }): Promise<Result<JiraAlignment>>;
  /** What changing the feature's task to this key would do, per repo (the task-change dialog). */
  planTaskChange(featureId: string, key: string): Promise<Result<TaskChangePlan>>;
  /** Changes the feature's task, each repo to the key chosen for it ("create", "task", "keep" or a subtask's key). */
  applyTaskChange(featureId: string, key: string, choices: Record<string, string>, opts?: { movePr?: boolean }): Promise<Result<JiraAlignment>>;
  /** What changing a repo's key (null: to the feature's task; "": to a subtask not made yet) would do to its branch and PR. */
  previewRekey(featureId: string, repo: string, key: string | null): Promise<Result<RekeyPreview>>;
  /** A feature reached a release stage (every tracked repo tagged for it). */
  onReleaseNews(listener: (news: { featureId: string; station: string; title?: string; stage: string; repos: number; running?: boolean }) => void): () => void;
  /** A sketch (merged) or a piece (in prod) archived itself. */
  onAutoArchived(listener: (news: { featureId: string; station: string; title?: string; size: FeatureSize; reason: string; folder?: string }) => void): () => void;
  /** A revision Superconductor started (or could not) by itself. */
  onRevision(listener: (news: { featureId: string; station: string; title?: string; repo: string; kind: "copilot" | "askCopilot" | "ci" | "reviews" | "usedUp"; text: string }) => void): () => void;
  /** Saves the sidebar's folders and order. */
  saveSidebar(sidebar: Sidebar): Promise<void>;
  /** The personal Todo list (this machine only), and saving it whole. */
  todoList(): Promise<TodoList>;
  saveTodoList(list: TodoList): Promise<void>;
  /** The Todo list was changed elsewhere (on a phone, through Offstage): load it again. */
  onTodoListChanged(listener: () => void): () => void;
  /** The Todo log's music: features and standalone chats (live and archived) with a message of yours on a day in [from, to] (YYYY-MM-DD). */
  workLog(from: string, to: string): Promise<WorkedMusic[]>;
  /** Turns a Todo item into a new standalone chat started with `text`. */
  todoToChat(text: string): Promise<Result<Feature>>;
  setFeatureDetails(featureId: string, details: FeatureDetails): Promise<Result<void>>;
  /** Asks the feature's agent for a fresh short title from every prompt given in its chats; resolves with it. */
  updateBlurb(featureId: string): Promise<Result<string>>;
  /** The configured repos this feature can add (its line's and those on no line), by name. */
  addableRepos(featureId: string): Promise<string[]>;
  /** For a repo whose releases are tags: origin's base and each prefix's next tag. */
  releasePlan(featureId: string, repo: string): Promise<Result<{ base: string; commit: string; subject: string; prefixes: { prefix: string; latest: string; next: string }[] }>>;
  /** Tags origin's base as the prefix's next version and pushes the tag. */
  tagRelease(featureId: string, repo: string, prefix: string): Promise<Result<{ tag: string; previous: string; commit: string }>>;
  /** Asks Copilot to review the open PRs of one repo or of all (skipping PRs where a Copilot review is already pending). */
  requestCopilotReview(featureId: string, repo?: string): Promise<Result<CopilotRequestOutcome>>;
  /** Whom to ask to review a repo's PR: those this repo asked last (at most 3), GitHub's suggestions, and who is asked already. */
  reviewerSuggestions(featureId: string, repo: string, pr: number): Promise<Result<{ recent: ReviewerEntity[]; suggested: ReviewerEntity[]; requested: ReviewerEntity[] }>>;
  /** The repo's people (and its organization's teams) matching the text. */
  searchReviewers(featureId: string, repo: string, text: string): Promise<Result<ReviewerEntity[]>>;
  /** Asks these people and teams to review the PR, and remembers them as this repo's recent reviewers. */
  requestReviewers(featureId: string, repo: string, pr: number, who: ReviewerEntity[]): Promise<Result<void>>;
  /** The feature's orchestra's Slack (its links, recent channels, nudge template, and who was nudged about `prUrl`); null when it has no Slack token. */
  slackReviewInfo(featureId: string, prUrl?: string): Promise<Result<SlackReviewInfo | null>>;
  /** DMs a requested reviewer (linked to a Slack person) the text, and counts the nudge for the PR. */
  slackNudge(featureId: string, prUrl: string, login: string, text: string): Promise<Result<SlackNudge>>;
  /** People in the feature's orchestra's Slack matching the text, to link a GitHub login to. */
  slackSearchPeople(featureId: string, text: string): Promise<Result<SlackPerson[]>>;
  /** Links a GitHub login to a Slack person in the feature's orchestra (null: unlinks it). */
  slackLinkPerson(featureId: string, login: string, person: SlackPerson | null): Promise<Result<void>>;
  /** Sends the messages in the feature's orchestra's Slack, as the user; each one's outcome. */
  slackSend(featureId: string, sends: SlackSend[]): Promise<Result<SlackSent[]>>;
  /** Tries an orchestra's saved Slack token: who it is, in which workspace. */
  slackTest(line: string): Promise<Result<string>>;
  /** Opens where a release's prod deploy is approved: its waiting workflow run (by the release's tags), else the waiting runs. */
  openApproval(featureId: string, repo: string, tags: string[]): Promise<Result<string>>;
  /** Archived features (from the archive folders), newest first. */
  archivedFeatures(): Promise<ArchivedFeature[]>;
  /** The liner notes (core/linernotes.ts): where they are, and whether the site has been written yet. */
  linerNotesInfo(): Promise<{ root: string; exists: boolean }>;
  /** Writes every archived feature's notes again, and the indexes. */
  rebuildLinerNotes(): Promise<Result<{ notes: number; errors: string[] }>>;
  /** Archive folder → its note's path in the site, for the archived features that have one. */
  linerNotesOfArchived(folders: string[]): Promise<Record<string, string>>;
  openLinerNotesFolder(): Promise<void>;
  /** The notes changed (written or rebuilt); and how far a rebuild is. */
  onLinerNotes(listener: (e: { done: number; total: number } | null) => void): () => void;
  /** Which feature the window shows now: null when none, or the window is hidden or not focused (looking time, core/watching.ts). */
  reportWatching(featureId: string | null): void;
  /** The Stream Deck (shared/deck.ts): its settings and the decks there are, changed, the one on screen opened, every key dealt out again. */
  /** Everything paused or not (core/pause.ts); pausing and resuming it, and resuming one feature. */
  pauseStatus(): Promise<PauseStatus>;
  setPause(on: boolean): Promise<PauseStatus>;
  resumeFeature(featureId: string): Promise<PauseStatus>;
  onPauseChanged(listener: (s: PauseStatus) => void): () => void;
  deckStatus(): Promise<DeckStatus>;
  deckSet(change: Partial<DeckSettings>): Promise<DeckStatus>;
  /** The orchestra shown, on the decks and in the left pane alike (null: all of them). */
  deckOrchestra(name: string | null): Promise<DeckStatus>;
  deckShow(): Promise<void>;
  deckDeal(): Promise<void>;
  /** What is on its keys, dials and strip (shared/decksetup.ts); saving them shows on the decks at once. */
  deckSetups(): Promise<DeckSetups>;
  deckSaveSetups(setups: DeckSetups): Promise<DeckSetups>;
  /** Shows a page on the decks of a model, and one of the strip's views: what is being set up. */
  deckPage(model: DeckModelId, page: string, strip?: string): Promise<void>;
  /** The user's info scripts (shared/deckinfo.ts): what they found last; one run now; their folder opened, made first when there is none. */
  deckInfo(): Promise<InfoStatus>;
  deckInfoRun(file: string): Promise<InfoStatus>;
  deckInfoOpen(): Promise<InfoStatus>;
  onDeckChanged(listener: (s: DeckStatus) => void): () => void;
  /** What the window shows and offers, for the deck's keys (deckReport.ts). */
  reportDeck(report: DeckReport): void;
  /** The chat on screen, and those just read: main knows then what finished unseen, also in halls not shown. */
  reportSeen(visible: string | null, read: string[]): void;
  /** An archived chat's events, and the archived feature's own files. */
  archivedChat(folder: string, chatId: string): Promise<ChatEvent[]>;
  archivedDocs(folder: string): Promise<{ name: string; text: string }[]>;
  /** A new feature that carries on where an archived one ended: its repos, files, Jira task and chats' history. */
  continueFeature(folder: string, opts: { repos: string[]; title?: string }): Promise<Result<Feature>>;
  /** Which components of a repo the feature touches, as the user chose; null: all of them; "suggest": back to the suggestion. */
  setComponents(featureId: string, repo: string, components: string[] | null | "suggest"): Promise<Result<void>>;
  /** The repo's scripts: from the config, plus its own .devtools/config.json. */
  repoScripts(featureId: string, repo: string): Promise<RepoScripts>;
  conductorImport(): Promise<Result<ConductorImport>>;
  /** Local-file rules a repo itself declares (.worktreeinclude, .conductor/*.toml), if any. */
  repoRules(repoPath: string): Promise<{ patterns: string[]; from: string } | null>;
  apps(): Promise<AppInfo[]>;
  openIn(app: AppId, path: string): Promise<Result<void>>;
  setRepoSubtask(featureId: string, repo: string, key: string | null, opts?: { movePr?: boolean }): Promise<Result<JiraAlignment>>;
  /** The files these patterns would copy from a repo's main checkout. */
  previewLocalFiles(repoPath: string, patterns: string[]): Promise<Result<{ copy: string[]; notIgnored: string[] }>>;
  /** Copies the repo's local files into the feature again, overwriting. */
  copyLocalFilesAgain(featureId: string, repo: string): Promise<Result<string[]>>;
  /**
   * Local files out of step with the main checkout: `take` copies the main checkout's into the feature,
   * `send` the feature's into the main checkout (the other features are then offered it), `keep` leaves
   * them as they are until either changes again. A deletion goes the same way: `take` deletes the feature's
   * copy of a `source-deleted` file, `send` the main checkout's of a `feature-deleted` one. `take` of a
   * `feature-only` file is refused. Fails, changing nothing, when a file is no longer as it was offered.
   */
  syncLocalFiles(featureId: string, repo: string, paths: string[], how: "take" | "send" | "keep"): Promise<Result<void>>;
  /** Both copies of an out-of-step local file (null: missing on that side). */
  localFilePair(featureId: string, repo: string, path: string): Promise<Result<{ source: string | null; feature: string | null }>>;
  createSubtask(featureId: string, repo: string, opts?: { movePr?: boolean }): Promise<Result<JiraAlignment>>;
  /** Subtasks for the repos whose PRs are about to open (only where the feature's repos get them); their keys into the branches. */
  subtasksForPrs(featureId: string, repos: string[]): Promise<Result<JiraAlignment>>;
  /** A new task in the line's Jira project for the feature; its repos get subtasks (and their branches the keys). `link: false`: only made in Jira. */
  createFeatureTask(featureId: string, summary: string, link?: boolean): Promise<Result<JiraAlignment & { task: string }>>;
  /** A story under an epic (in its project, matching the concert), to link a feature to instead of the epic; its key. */
  createJiraStory(epic: string, summary: string, line?: string, concert?: string): Promise<Result<{ key: string; warning?: string }>>;
  /** Picks the orchestra's Jira concert the feature's new tasks and subtasks match (null: none). */
  setFeatureConcert(featureId: string, name: string | null): Promise<Result<void>>;
  /** Subtasks for every repo without one, and their keys into unpushed branches. */
  alignJira(featureId: string): Promise<Result<JiraAlignment>>;

  createFeature(f: NewFeature): Promise<Result<Feature>>;
  /** A standalone chat (a feature of kind "chat") with its one chat. */
  createStandaloneChat(agent?: Agent): Promise<Result<Feature>>;
  /** Makes a standalone chat a feature (in place: its folder and chat stay). */
  promoteChat(id: string, opts: { size?: FeatureSize; title?: string }): Promise<Result<Feature>>;
  addRepoToFeature(featureId: string, repo: string, from?: StartFrom): Promise<Result<void>>;
  /**
   * Drops a repo from a feature. archive: its worktree goes, its branch and PR stay (revivable later);
   * delete: its PR is closed and its branch deleted here and on origin (never a main branch or someone
   * else's), its chats with it.
   */
  dropRepo(featureId: string, repo: string, mode: "archive" | "delete"): Promise<Result<{ warnings: string[] }>>;
  /** What a repo can start from: its base, its branches and open PRs matching `query` (a name, a PR number or URL). */
  repoStarts(repo: string, query: string): Promise<Result<RepoStarts>>;
  /** Links another feature (live or archived) to this one for context, or unlinks it. */
  linkFeature(featureId: string, other: FeatureLink): Promise<Result<void>>;
  unlinkFeature(featureId: string, otherId: string): Promise<Result<void>>;
  /** The model a repo's chats start on in this feature, instead of the profile's (null: as the profile). */
  setRepoModel(featureId: string, repo: string, choice: (ModelChoice & { agent: Agent }) | null): Promise<Result<void>>;
  /** At most how many revisions per repo (0: none); null: the default. */
  setRevisions(featureId: string, n: number | null): Promise<Result<void>>;
  /** How many more times its chats resume by themselves after the usage limit (0: none). */
  setQuotaResumes(featureId: string, n: number): Promise<Result<void>>;
  /** Resumes its chats the usage limit stopped, now (no automatic resume used); the titles of those resumed. */
  resumeQuotaNow(featureId: string): Promise<Result<string[]>>;
  /**
   * Puts the feature on autopilot. With `message` (Create PRs' request), it goes to its central chat (that chat's
   * id comes back); without, autopilot takes the feature on from where it stands (null). `fight`: 🥊, only until a
   * human can review the PRs (goal "review"), never merging, and allowed whatever the repos' autopilot setting.
   */
  startAutopilot(featureId: string, message?: string, opts?: { fight?: boolean }): Promise<Result<string | null>>;
  /** Manual control: autopilot off. */
  stopAutopilot(featureId: string): Promise<Result<void>>;
  /** Merge a PR autopilot holds for its risk anyway (AutopilotState.holds): the user read the verdict and greenlit it. */
  greenlightAutopilot(featureId: string, repo: string): Promise<Result<string>>;
  /**
   * Blesses or dismisses a comment of someone else's on a feature's PR as the user saw it (`hash`: of its whole text):
   * blessed, it is handed to the agents like the user's own; dismissed, never. An edited comment must be decided anew.
   */
  blessComment(featureId: string, url: string, hash: string, decision: "bless" | "dismiss"): Promise<Result<void>>;
  /** Which steps autopilot (or its wish) takes by itself; merged into the feature's (absent: on). */
  setAutoSteps(featureId: string, steps: AutoSteps): Promise<Result<void>>;
  /** News from autopilot (merged, or handing control back). */
  onAutopilotNews(listener: (n: { featureId: string; text: string; landed: boolean; fight?: boolean }) => void): () => void;
  archiveFeature(featureId: string): Promise<Result<void>>;
  /** What archiving or deleting the feature would do: PRs to close, branches to delete, work that would be lost. */
  retirePlan(featureId: string): Promise<Result<RetirePlan>>;
  /** Closes its open PRs, deletes its branches (here and on origin), then moves its folder and chat logs to the archive, or deletes them. */
  retireFeature(featureId: string, mode: RetireMode): Promise<Result<RetireOutcome>>;
  restoreFeature(featureId: string): Promise<Result<void>>;
  /** Ends the current platform (its work merged or closed) and starts the next, with its goal and repos. */
  nextPlatform(featureId: string, input: NextPlatform): Promise<Result<NextPlatformResult>>;
  /** Marks an earlier platform superseded (its releases stop counting), or counted again. */
  supersedePlatform(featureId: string, n: number, superseded: boolean): Promise<Result<void>>;
  openPath(path: string): Promise<void>;
  /** Where the app log (app.log) is on this machine. */
  logPath(): Promise<string>;
  setupLog(featureId: string, repo: string): Promise<string>;

  /** A chat in the feature folder (central), or in one repo's worktree. */
  createChat(featureId: string, agent?: Agent, repo?: string): Promise<Result<Chat>>;
  /** Answers a repo proposal card: the repos to add (empty = none). */
  answerProposal(featureId: string, chatId: string, id: string, repos: string[]): Promise<Result<string[]>>;
  /** Answers a site ask card (#180): allow the site for the feature, for a repo (in every feature), or not (null). */
  answerSiteAsk(featureId: string, chatId: string, id: string, scope: SiteScope | null): Promise<Result<void>>;
  /** The external sites the feature's agents may open, each with where it was allowed. */
  allowedSites(featureId: string): Promise<AllowedSite[]>;
  /** Takes back an allowed site (from the feature, or from the repo in every feature). */
  revokeSite(featureId: string, site: string, scope: SiteScope): Promise<Result<void>>;
  /** Breaks out a chat for a repo with a task (or sends the task to the repo's chat if it has one). */
  startRepoChat(featureId: string, repo: string, message: string, agent?: Agent): Promise<Result<Chat>>;

  docs(featureId: string): Promise<FeatureDocs>;
  writeDoc(featureId: string, doc: "brief" | "plan", text: string): Promise<Result<void>>;
  writeRepoBrief(featureId: string, repo: string, text: string): Promise<Result<void>>;
  /** The scratchpad's notes for a feature or chat: its own, then its repos' (core/scratchpad.ts). */
  scratchList(featureId: string): Promise<Result<ScratchNote[]>>;
  scratchRead(featureId: string, id: string): Promise<Result<string>>;
  scratchWrite(featureId: string, id: string, text: string): Promise<Result<void>>;
  /** A new feature note, or (with a repo) that repo's shared note. */
  scratchCreate(featureId: string, repo?: string): Promise<Result<ScratchNote>>;
  scratchDelete(featureId: string, id: string): Promise<Result<void>>;
  /**
   * "Note to self…": appends a dated entry to the feature's note-to-self note, a repo's shared note or the note to
   * self of the feature's hall (each made if it is not there yet); the note it went to.
   */
  noteToSelf(featureId: string, scope: "hall" | "feature" | "repo", text: string, repo?: string): Promise<Result<ScratchNote>>;
  tickPlan(featureId: string, line: number, done: boolean): Promise<Result<void>>;
  /** Ticks a to-do (logged for the agents), or adds one of the user's own. */
  tickTodo(featureId: string, line: number, done: boolean): Promise<Result<void>>;
  addTodo(featureId: string, todo: { title: string; details?: string; repo?: string }): Promise<Result<void>>;
  /** Logs a note from the user and sends it to the chats it is for ("all"/absent: every chat). */
  note(featureId: string, to: string | undefined, text: string): Promise<Result<string[]>>;
  featureStatus(featureId: string): Promise<string>;
  /** Overview of a feature (cached 60 s for GitHub and Jira; fresh bypasses it). */
  overview(featureId: string, fresh?: boolean): Promise<FeatureOverview>;
  models(agent: Agent): Promise<Result<ModelOption[]>>;
  /** The slash commands the chat's agent offers (skills, project commands, Claude Code's own); none for Copilot. */
  commands(chatId: string): Promise<ChatCommand[]>;
  removeChat(chatId: string): Promise<void>;
  chatEvents(chatId: string): Promise<ChatEvent[]>;
  /** A chat's turns that have checkpoints (core/checkpoints.ts), oldest first, with the repos each was saved in. */
  chatTurns(chatId: string): Promise<ChatTurn[]>;
  /** Rewinds a chat to turn `n`: its worktrees as they were then, its transcript cut there, a fresh agent session next. */
  rewindChat(chatId: string, n: number): Promise<Result<{ restored: string[]; history: string }>>;
  /** Undoes the chat's last rewind, until its next message (Chats.undoRewind). */
  undoRewind(chatId: string): Promise<Result<{ restored: string[] }>>;
  /** A new feature forked from this one at turn `n` of one of its chats: its worktrees and chats as they were then. */
  forkFeature(featureId: string, chatId: string, n: number, opts: { repos: string[]; title?: string }): Promise<Result<Feature>>;
  /** What a chat's turns used since its conversation last started over (cost, tokens, models). */
  chatUsage(chatId: string): Promise<TurnUsage>;
  /** The shown hall's chats at work: whether a turn runs (not only queued) and the questions/approvals they wait on. */
  chatActivity(): Promise<{ chatId: string; running: boolean; waiting: string[] }[]>;
  send(chatId: string, text: string): Promise<Result<void>>;
  /**
   * The composer's send (only the composer's: other sends use send). In a wish feature whose wish waits for
   * the user, intent "answer" posts it on the issue first, and only then to the chat; the outcome in words.
   */
  sendUser(chatId: string, m: { text: string; attached: string[]; intent: "answer" | "chat"; fullyAnswered?: boolean }): Promise<Result<{ answered?: string }>>;
  /** Copies files into the chat's feature (.context/attachments/) to attach to a message; their paths. */
  attachFiles(chatId: string, files: { name: string; path?: string; data?: Uint8Array }[]): Promise<Result<string[]>>;
  /** Lets the user pick files to attach. */
  pickFiles(): Promise<string[]>;
  /** The path of a dropped or picked file (none for a pasted one). */
  pathForFile(file: File): string;
  /** The feature's artifacts (artifacts/), newest first. */
  listArtifacts(featureId: string): Promise<{ path: string; size: number; modified: string }[]>;
  /** A repo's Coda lessons (all, retired too), how many review comments are kept for it, and its Coda folder. */
  listLessons(repo: string): Promise<{ lessons: Lesson[]; feedback: number; people: number; folder: string; laws: Lesson[]; auditions: Record<string, AuditionTally> }>;
  /** The laws of the land in force: lessons told to every chat in every hall. */
  listLaws(): Promise<Lesson[]>;
  /** Elevates a lesson of a repo to a law of the land (the repo's copy is retired). */
  makeLaw(repo: string, id: string): Promise<Result<void>>;
  /** Unmakes a law of the land (retires it). */
  unmakeLaw(id: string): Promise<Result<void>>;
  /** The feature's lessons chat for a repo (made on first use). */
  lessonsChat(featureId: string, repo: string): Promise<Result<Chat>>;
  /** Retires a lesson (true) or brings it back (false). */
  retireLesson(repo: string, id: string, retire: boolean): Promise<Result<void>>;
  /** Runs a live feature's Coda now, in the background (its proposals show in the Coda view); the run's host (kind "chat", never listed). */
  runCoda(featureId: string): Promise<Result<Feature>>;
  /** Runs the Coda of an archived feature (by its archive folder). */
  runCodaArchived(folder: string): Promise<Result<Feature>>;
  /** The Coda view: runs under way or failed, the proposals waiting, and each repo's lessons in force. */
  codaOverview(): Promise<CodaOverview>;
  /**
   * Tuning: the repos' open Dependabot alerts (an orchestra's, "" for those in none, undefined for all), as kept
   * while fresh; `force` reads them all from GitHub again.
   */
  tuningOverview(line?: string, force?: boolean): Promise<Result<TuningOverview>>;
  /** The Playbill: a repo's version in each environment and the changes still on their way there (`fresh`: fetch origin and read again). */
  playbillRepo(repo: string, fresh?: boolean): Promise<Result<PlaybillRepo>>;
  /** For a repo whose releases are tags, from the Playbill (no feature): origin's main line and each prefix's next tag. */
  playbillReleasePlan(repo: string): Promise<Result<{ base: string; commit: string; subject: string; prefixes: { prefix: string; latest: string; next: string }[] }>>;
  /** From the Playbill: tags origin's main line as the prefix's next version and pushes the tag. */
  playbillTagRelease(repo: string, prefix: string): Promise<Result<{ tag: string; previous: string; commit: string }>>;
  /**
   * Tunes a repo up: a sketch that fixes its open alerts (those of the given packages, else all not being tuned
   * already), on autopilot where allowed, else fighting until a human can review. The feature and which it is on.
   */
  tuneUp(repo: string, packages?: string[]): Promise<Result<{ feature: Feature; goal: "merge" | "review" }>>;
  /** Mutes a repo in Tuning for `days` days (null: for good), or unmutes it (`days` "off"). */
  muteTuning(repo: string, days: number | null | "off"): Promise<Result<void>>;
  /** The kept alerts changed (read again from GitHub), or a repo was muted or unmuted. */
  onTuningChanged(listener: () => void): () => void;
  /**
   * Auditions: the open PRs whose review is requested of you or your teams (kept 5 minutes; `force` reads again),
   * the auditions under way or waiting to be posted, and the reviews posted lately.
   */
  auditions(force?: boolean): Promise<Result<AuditionsOverview>>;
  /** Starts an audition of a PR in a configured repo: an agent reviews it in the background, read-only. */
  startAudition(repo: string, number: number): Promise<Result<AuditionRun>>;
  /** Changes a draft before it is posted: its verdict, its general comment, or drops line comments (by id). */
  editAudition(id: string, patch: { verdict?: AuditionVerdict; body?: string; drop?: string[] }): Promise<Result<AuditionDraft>>;
  /** Posts an audition's review to GitHub as yours, then ends the run. */
  postAudition(id: string): Promise<Result<PostedAudition>>;
  /** Ends an audition without posting anything (its checkout and chat go). */
  discardAudition(id: string): Promise<Result<void>>;
  /** Postpones a PR's review request (`slug` owner/name) for `days` days, indefinitely (null), or brings it back ("off"). */
  postponeAudition(slug: string, number: number, days: number | null | "off"): Promise<Result<void>>;
  /**
   * ✈ Autopilot for a PR approved in an audition (`slug` owner/name): a sketch that takes over its branch, on autopilot
   * to merge. Refused unless its repo allows autopilot or its author is an autopilot customer, and for forks, PRs no
   * longer open or taken over already.
   */
  autopilotAudition(slug: string, number: number): Promise<Result<Feature>>;
  onAuditionsChanged(listener: () => void): () => void;
  /** The automations, and their inbox: the runs, wishes, auditions and alerts that wait for the user. */
  automations(): Promise<Result<AutomationsOverview>>;
  /** Makes an automation, or (with `id`) changes one. */
  saveAutomation(input: AutomationInput): Promise<Result<Automation>>;
  /** Deletes an automation; its runs stay. */
  removeAutomation(id: string): Promise<Result<void>>;
  /** Starts a run now, whatever its schedule (also while it is off); the run's feature id. */
  runAutomation(id: string): Promise<Result<string>>;
  /** Takes the error of a run that could not start off the inbox. */
  dismissAutomationError(id: string): Promise<Result<void>>;
  /** Has a run's agent open the pull request for its changes. */
  approveAutomationRun(featureId: string): Promise<Result<void>>;
  /** Sends a run's agent back to work with the user's words. */
  reviseAutomationRun(featureId: string, text: string): Promise<Result<void>>;
  /** Deletes a run's feature, its changes included. */
  discardAutomationRun(featureId: string): Promise<Result<void>>;
  /** Archives a run without changes. */
  archiveAutomationRun(featureId: string): Promise<Result<void>>;
  onAutomationsChanged(listener: () => void): () => void;
  /** Learns a proposal: told to every new chat in the repo from now on. */
  learnLesson(repo: string, id: string): Promise<Result<void>>;
  /** Forgets a lesson: a proposal is dropped (and not proposed again), a lesson in force is retired. */
  forgetLesson(repo: string, id: string): Promise<Result<void>>;
  /** Clears a failed run from the Coda view. */
  dismissCodaRun(id: string): Promise<Result<void>>;
  /** A Coda run ended with lessons to look at. */
  onCodaFinished(listener: (news: { station: string; title?: string; proposed: number }) => void): () => void;
  /** A repo's lessons changed (by an agent, the Lessons tab or the Coda view; "" for the Coda runs). */
  onLessonsChanged(listener: (repo: string) => void): () => void;
  /** Every live feature's file overlaps with others (core/overlaps.ts), by feature id, as last refreshed. */
  overlaps(): Promise<Record<string, FileOverlap[]>>;
  /** The overlaps changed after a refresh. */
  onOverlapsChanged(listener: (all: Record<string, FileOverlap[]>) => void): () => void;
  readArtifact(featureId: string, path: string): Promise<Result<FileContent>>;
  /** Every file attached in the feature's chats (.context/attachments/), newest upload first; paths are absolute. */
  listAttachments(featureId: string): Promise<{ path: string; name: string; size: number; modified: string; batch: string; attached: string }[]>;
  /** Opens an artifact in its app (null: the artifacts folder). */
  openArtifact(featureId: string, path: string | null): Promise<Result<void>>;
  interrupt(chatId: string): Promise<void>;
  /** Drops one queued (not yet sent) message; a no-op when the queue has moved on. */
  cancelQueued(chatId: string, index: number, text: string): Promise<void>;
  steerQueued(chatId: string, index: number, text: string): Promise<void>;
  answerPermission(chatId: string, id: string, answer: "allow" | "always" | "deny"): Promise<void>;
  configureChat(chatId: string, patch: { model?: Model; effort?: Effort; mode?: Mode }): Promise<void>;
  /** Starts the chat's agent's sign-in to one of its MCP servers; the page to open in the browser. */
  mcpSignIn(chatId: string, server: string): Promise<Result<{ url?: string }>>;
  answerQuestion(chatId: string, id: string, answers: Record<string, string> | null): Promise<void>;
  onChatEvent(listener: (chatId: string, event: ChatEvent) => void): () => void;
  /** The peer the window shows sent events this window missed: open chats load their transcript again. */
  onRemoteReset(listener: () => void): () => void;
  /** The peer the window showed is lost (another station, version, refusing, gone): the window is back on this instance. */
  onRemoteLost(listener: (why: string) => void): () => void;

  changes(featureId: string, repo: string): Promise<Result<WorkspaceChanges>>;
  /** Every file git sees in a repo's worktree (tracked + untracked, not ignored). */
  repoFiles(featureId: string, repo: string): Promise<Result<RepoFiles>>;
  /** One level of an ignored folder, when it is opened in the Files tab. */
  repoDir(featureId: string, repo: string, dir: string): Promise<Result<{ files: string[]; dirs: string[]; truncated: boolean }>>;
  /** One file of a repo's worktree. */
  readRepoFile(featureId: string, repo: string, path: string): Promise<Result<FileContent>>;
  /** Writes a text file of a repo's worktree; refused when it no longer holds `expected` (what the editor opened). */
  writeRepoFile(featureId: string, repo: string, path: string, text: string, expected: string): Promise<Result<void>>;
  /** A file as it was at the branch's base (what Changes compares with); null when it did not exist there. */
  readBaseFile(featureId: string, repo: string, path: string): Promise<Result<FileContent | null>>;
  /** VS Code on the feature folder, with this file of a repo open at `line`. */
  openInVsCode(featureId: string, repo: string, path: string, line?: number): Promise<Result<void>>;
  filePatch(featureId: string, repo: string, path: string): Promise<Result<string>>;
  /** Reverts one hunk of a file's diff in the worktree; refused when the hunk at `hunkIndex` no longer has `header`. */
  discardHunk(featureId: string, repo: string, path: string, hunkIndex: number, header: string): Promise<Result<void>>;
  /** The branch's own commits, then the latest ones on its base. */
  commits(featureId: string, repo: string): Promise<Result<CommitList>>;
  /** The files a commit changed (against its first parent). */
  commitFiles(featureId: string, repo: string, sha: string): Promise<Result<FileChange[]>>;
  /** One file's diff in a commit. */
  commitPatch(featureId: string, repo: string, sha: string, path: string): Promise<Result<string>>;
  addComment(c: {
    featureId: string;
    repo: string;
    file: string;
    line: number;
    side: "new" | "old";
    lineText: string;
    body: string;
  }): Promise<void>;
  removeComment(id: string): Promise<void>;
  resolveComment(id: string, resolved: boolean): Promise<void>;
  /** Sends the unsent user comments to a chat as one message. */
  sendComments(featureId: string, chatId: string): Promise<Result<void>>;
  /** Sends a repo's open PR review threads (those with the URLs, else all) to a chat; only Copilot's, the user's own and blessed ones. */
  sendPrThreads(featureId: string, repo: string, chatId: string, urls?: string[]): Promise<Result<void>>;
  /** Fix this beside a failing check: sends the check (still failing, as GitHub says now) and the end of its failed log to a chat. */
  fixCheck(featureId: string, repo: string, chatId: string, checkName: string): Promise<Result<void>>;

  githubStatus(featureId: string, repo: string): Promise<Result<GitHubStatus>>;
  push(featureId: string, repo: string): Promise<Result<void>>;
  /** Pulls the branch's upstream (fast-forward, else merge); on conflicts it is undone and the files named. */
  pull(featureId: string, repo: string): Promise<Result<MergeOutcome>>;
  /** Merges the base (origin/main) into the branch; on conflicts it is undone and the files named. */
  /** Catches a repo's branch up with its base: fast-forward, rebase (forcePush: then pushed with --force-with-lease) or merge. */
  syncBase(featureId: string, repo: string, how: SyncWay, forcePush?: boolean): Promise<Result<MergeOutcome>>;
  merge(featureId: string, repo: string, method: MergeMethod): Promise<Result<void>>;
  renameBranch(featureId: string, repo: string, name: string): Promise<Result<void>>;
  openUrl(url: string): Promise<void>;

  doctor(): Promise<DoctorCheck[]>;
  agentLogins(): Promise<AgentLogins>;
  /** Compares the running app with its checkout, and (fetch, the default) the checkout with GitHub. */
  checkForUpdate(fetch?: boolean): Promise<Result<UpdateInfo>>;
  /**
   * Pulls, installs and builds, then restarts the app (a moment after it resolves ok; on failure, the error).
   * While a peer on the radio is shown: that peer's update, resolved once it restarts.
   */
  update(): Promise<Result<void>>;
  /**
   * The same update, once no agent is working (on), or not after all (off: only while it still waits). Answers the
   * update as it is then; onUpdateRun follows it.
   */
  updateWhenIdle(on: boolean): Promise<UpdateRun | null>;
  /** The update under way here, if any. */
  updateStatus(): Promise<UpdateRun | null>;
  /** How many chats are at work here (a turn running or messages queued): what an update when idle waits on. */
  agentsWorking(): Promise<number>;
  /** Which chats those are: concept, song, title and which chat, sorted (see describeWorking). */
  agentsWorkingList(): Promise<WorkingChat[]>;
  /** The Agents overview: those chats in every hall, with the agent, model and effort each runs on (see describeAgents). */
  agentsOverview(): Promise<AgentRow[]>;
  /** Stops one subagent of a chat (the id from its row in the overview); the chat's own turn goes on. */
  stopSubagent(chatId: string, id: string): Promise<void>;
  onUpdateRun(listener: (run: UpdateRun | null) => void): () => void;
  onUpdateLog(listener: (line: string) => void): () => void;
  /** Offstage changed the desktop's look (POST api/look): the window saves and wears it (prefs.ts). */
  onLook(listener: (look: { scheme: ColorScheme; theme: Theme }) => void): () => void;
  setTheme(theme: Theme): void;
  /** Tells main the colour scheme (Offstage wears it too). */
  setColorScheme(scheme: ColorScheme): void;
  /** Writes a renderer error to the main process's log (the window's own console never reaches it). */
  logRendererError(text: string): void;
  focusWindow(): void;
  setBadge(count: number): void;
  /** Speech to text's models on this machine (core/speechmodels.ts), and one's download, cancelled or deleted. */
  speechStatus(): Promise<SpeechModelStatus[]>;
  speechDownload(id: SpeechModelId): Promise<Result<void>>;
  speechCancel(id: SpeechModelId): Promise<void>;
  speechDelete(id: SpeechModelId): Promise<Result<void>>;
  /** Whether the system lets Superconductor use the microphone (macOS asks the first time). */
  speechMicrophone(): Promise<boolean>;
  /** A model's status, as its download goes on and ends. */
  onSpeechProgress(listener: (status: SpeechModelStatus) => void): () => void;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;

  terminalFont(): Promise<string | undefined>;
  terminals(): Promise<Terminal[]>;
  /** A shell in one of the feature's repos, or in the feature folder. */
  openShell(featureId: string, repo?: string): Promise<Result<Terminal>>;
  /** Per feature: how many of its programs run, of how many (for the sidebar). */
  runSummary(): Promise<Record<string, RunSummary>>;
  /** Every repo's run scripts with their state, and programs running outside the Run tab. */
  runOverview(featureId: string): Promise<RunOverview>;
  /** Starts a run script (by id; absent = the repo's first). */
  runStart(featureId: string, repo: string, script?: string): Promise<Result<Terminal>>;
  /** Starts every script that is not running, of one repo or (no repo) of the whole feature. */
  runStartAll(featureId: string, repo?: string): Promise<Result<number>>;
  /** Ctrl-C, then hang up after a grace period, and close its terminal. */
  runStop(terminalId: string): Promise<void>;
  /** Stops every running script of the feature. */
  runStopAll(featureId: string): Promise<void>;
  /** Stops a program holding a port (a stray, or the holder of a port a script needs). */
  runStopHolder(featureId: string, pid: number): Promise<Result<void>>;
  /** Opens a URL a run script declares. */
  runBrowse(featureId: string, repo: string, script: string, url: string): Promise<Result<void>>;
  /** The sign-in of each Azure tenant of the feature's line (checked at most every minute unless `fresh`). */
  azureStatus(featureId: string, fresh?: boolean): Promise<AzureStatus[]>;
  /** az login to the tenant, into its own store (opens the browser); its status after. */
  azureLogin(featureId: string, tenant: string): Promise<Result<AzureStatus>>;
  /** Which tenant a repo's program signs in with (null: none); kept in the config. */
  azureSubscribe(featureId: string, repo: string, script: string, tenant: string | null): Promise<Result<void>>;
  stopTerminal(id: string): Promise<void>;
  closeTerminal(id: string): Promise<void>;
  termWrite(id: string, data: string): void;
  termResize(id: string, cols: number, rows: number): void;
  termBuffer(id: string): Promise<string>;
  onTermData(listener: (id: string, data: string) => void): () => void;
  onTerminalsChanged(listener: (terminals: Terminal[]) => void): () => void;
};

export type CopilotRequestOutcome = { requested: string[]; skipped: { repo: string; why: string }[]; failed: { repo: string; error: string }[] };

/** Copilot has been asked to review and has not yet (its request is still pending). */
export const copilotPending = (pr: { requested: string[] }) => pr.requested.some((l) => /copilot/i.test(l));

/** Whether asking Copilot for a review would add anything: not pending, and not already done on the latest commit. */
export const copilotWanted = (pr: { requested: string[]; copilot?: { current: boolean } }) => !copilotPending(pr) && !pr.copilot?.current;

/** A repo's files: what git sees, and what it ignores (files, and whole folders as one entry). */
export type RepoFiles = { files: string[]; truncated: boolean; ignored: string[]; ignoredDirs: string[] };

/** One turn of a chat with a checkpoint: `text` the first line of the message that started it (none: before the first one), `repos` the worktrees it was saved in. */
export type ChatTurn = { n: number; id: string; text?: string; at?: string; repos: string[] };
