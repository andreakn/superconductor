// A feature on screen: its header, the Feature scope's tabs and each repo's, and the pieces they share.
import { memo, useEffect, useState } from "react";
import { QuotaResumesChip } from "./Quota.tsx";
import { StackedTabs } from "./StackedTabs.tsx";
import { ArchiveIcon, CodaIcon, HandIcon, PlaneIcon, PullRequestIcon } from "./Icons.tsx";
import { AutopilotHolds } from "./AutopilotHolds.tsx";
import { AutopilotWaiting, autopilotWaitingTitle } from "./AutopilotWaiting.tsx";
import { usageText } from "../../shared/linernotes.ts";
import { attentionTitle, waitingText } from "../../shared/attention.ts";
import type { Chat } from "../../shared/chat.ts";
import type { DiffComment } from "../../shared/diff.ts";
import { type ConfigInfo, type Feature, type FeatureRepo, type RepoEntry, DEFAULT_REVISIONS, FEATURE_SIZES, FEATURE_STATUSES, type FeatureSize, featureTheme, sizeOf, type FeatureJira, type JiraAlignment, type LogEntry, type Result, type Terminal } from "../../shared/types.ts";
import { activityOf, attentionOf, chatLine, useActivityVersion } from "./activity.ts";
import { ChangesView, useFeatureChanges } from "./Changes.tsx";
import { CommitsView } from "./Commits.tsx";
import { activeChat, ChatArea, rememberChat } from "./Chat.tsx";
import { dispatch, useCommand } from "./commands.ts";
import { OverlapChips } from "./Overlaps.tsx";
import { JiraChip, RepoRow } from "./GitHub.tsx";
import { ActivityView } from "./Activity.tsx";
import { MenuButton, OpenAppButton } from "./Menu.tsx";
import { allMerged, HealthDot, JiraStatusChip, PrTiles, useOverview } from "./Overview.tsx";
import { askConfirm, tell } from "./Dialog.tsx";
import { PlanView, useDocs } from "./Plan.tsx";
import { FilesView } from "./Files.tsx";
import { jiraBeforePrs, taskKeyFor } from "./jiraCheck.ts";
import { useMovedIssues } from "./JiraSetStatus.tsx";
import { alignmentLines, JiraTab } from "./JiraTab.tsx";
import { allCanCreatePr, allCanMerge, createPrsMessage, fixCiMessage, type MergeMethod, pickMergeMethod, prsToCreate } from "../../shared/github.ts";
import { TodoView } from "./Todos.tsx";
import { useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { repoLabel, useRepoLabels } from "./labels.ts";
import { canQuickDrop } from "./quickDrop.ts";
import { AutoStepsMenu } from "./AutoStepsMenu.tsx";
import { repoDeploy, stageEmoji } from "../../shared/stages.ts";
import { filterRepos, isRepoFilter, REPO_FILTERS, type RepoFilter } from "../../shared/repofilter.ts";
import { LocalFilesOffer } from "./LocalFiles.tsx";
import { RunView, useRunOverview } from "./Run.tsx";
import { PagePreview } from "./PagePreview.tsx";
import { previewUrlOf } from "../../shared/pageurls.ts";
import { TerminalPanel, useTerminalDrawer } from "./Terminals.tsx";
import { lineConfig, linesOf, reposFor } from "../../shared/lines.ts";
import { autopilotStage, autoStepsPassed, featureAutopilotAllowed } from "../../shared/autopilot.ts";
import { NextPlatformDialog, PlatformStrip } from "./Platforms.tsx";
import { ForkDialog, hasTurns } from "./Turns.tsx";
import { AddRepoDialog } from "./RepoPicker.tsx";
import { ArtifactsView, useArtifacts } from "./Artifacts.tsx";
import { LessonsView } from "./Lessons.tsx";
import { LinkedFeatures } from "./Links.tsx";
import { ProfileChip } from "./Profiles.tsx";
import { DEFAULT_PROFILES } from "../../shared/chat.ts";
import { SongName } from "./SongName.tsx";
import { checkAgainMessage, defaultRepoChat, repoChatTabs } from "../../shared/repochat.ts";
import { prReposOf, statusLabel } from "./SidebarRows.tsx";

const api = window.superconductor;

/** What a "waiting for deploy" feature waits for: one line, saved on blur and Enter. */
function WaitingFor({ f }: { f: Feature }) {
  const [text, setText] = useState(f.waitingFor ?? "");
  useEffect(() => setText(f.waitingFor ?? ""), [f.id, f.waitingFor]);
  const save = async () => {
    if (text.trim() === (f.waitingFor ?? "")) return;
    const r = await api.setFeatureDetails(f.id, { waitingFor: text });
    if (!r.ok) void tell(r.error);
  };
  return (
    <input
      className="waiting-for"
      value={text}
      disabled={f.archived}
      placeholder="waiting for…"
      title={f.waitingFor ? `Waiting for deploy: ${f.waitingFor}` : "What is being waited for (a dependency that must deploy first)"}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setText(f.waitingFor ?? "");
          e.currentTarget.blur();
        }
      }}
    />
  );
}

type FeatureTab = "chat" | "plan" | "todo" | "artifacts" | "run" | "prs" | "jira" | "activity";
type RepoTab = "files" | "changes" | "commits" | "chat" | "run" | "preview" | "lessons";

export const FeatureView = memo(function FeatureView(props: {
  feature: Feature;
  config: ConfigInfo;
  chats: Chat[];
  /** Its repos' lessons chats (their Lessons tabs), kept apart from the feature's own chats. */
  lessonsChats: Chat[];
  comments: DiffComment[];
  terminals: Terminal[];
  /** The chat whose request paused this feature's wish (its tab is marked). */
  asking?: string;
  /** Shown from another machine (a radio peer, or a browser): its programs' pages are not reachable from here. */
  remote: boolean;
  onArchive: () => void;
  onRestore: () => void;
}) {
  // Its repos' friendly names (tabs, chips): a rename renders it again even when its props stay the same.
  useRepoLabels();
  const { feature: f, config } = props;
  // Two levels: the feature (what every repo shares) or one repo (its files, changes, chat, programs).
  const [scopeRaw, setScopeRaw] = useState<string>(() =>
    location.hash === "#changes" ? (f.repos[0]?.name ?? "feature") : (localStorage.getItem(`superconductor-scope-${f.id}`) ?? "feature"),
  );
  const scopeRepo = f.repos.find((r) => r.name === scopeRaw);
  // The feature's own chats (not a repo's): the Feature tab and its Chat view-tab share them.
  const featureChats = props.chats.filter((c) => !c.repo || !f.repos.some((r) => r.name === c.repo));
  const setScope = (s: string) => {
    setScopeRaw(s);
    localStorage.setItem(`superconductor-scope-${f.id}`, s);
  };
  const [featureTab, setFeatureTab] = useState<FeatureTab>(location.hash === "#run" ? "run" : "chat");
  /** A feature tab (and the feature level). */
  const setTab = (t: FeatureTab) => {
    setScope("feature");
    setFeatureTab(t);
  };
  const tab = scopeRepo ? null : featureTab;
  const [repoTab, setRepoTabRaw] = useState<RepoTab>(() =>
    location.hash === "#changes" ? "changes" : ((localStorage.getItem("superconductor-repo-tab") as RepoTab | null) ?? "chat"),
  );
  const setRepoTab = (t: RepoTab) => {
    setRepoTabRaw(t);
    localStorage.setItem("superconductor-repo-tab", t);
  };
  const openRepo = (repo: string, t?: RepoTab) => {
    setScope(repo);
    if (t) setRepoTab(t);
  };
  /**
   * Going to the feature or a repo (its tab above): its Chat tab, on its
   * default chat, the feature's central one (its first) or the repo's first
   * (the central one when the repo has none: it is a tab there too).
   */
  const goTo = (repo?: string) => {
    const chat = repo ? defaultRepoChat(props.chats, repo) : (props.chats.find((c) => !c.repo) ?? props.chats[0]);
    if (chat) rememberChat(f, chat.id, repo);
    if (repo) openRepo(repo, "chat");
    else setTab("chat");
    // The feature's chat area may already be there (another feature tab was open): tell it too.
    if (chat) setTimeout(() => dispatch(`selectChat:${chat.id}`));
  };
  /** The repo's own chat when it has one, else the feature's. */
  const showChat = (repo?: string) => {
    if (repo && props.chats.some((c) => c.repo === repo)) openRepo(repo, "chat");
    else setTab("chat");
  };
  const [changeFile, setChangeFile] = useState<string | null>(null);
  /** A changed file (from a to-do), in its repo's Changes tab. */
  const openFile = (repo: string, path: string) => {
    setChangeFile(path);
    openRepo(repo, "changes");
  };
  // Its part of the place on screen, for the window's back and forward (viewHistory.ts).
  useReportPlace(
    "view",
    scopeRepo ? { feature: f.id, scope: scopeRepo.name, tab: repoTab, ...(changeFile ? { file: changeFile } : {}) } : { feature: f.id, scope: "feature", tab: featureTab },
  );
  useRestorePlace((p) => {
    if (p.screen !== "feature" || p.feature !== f.id || !p.scope || !p.tab) return;
    if (p.scope !== "feature" && f.repos.some((r) => r.name === p.scope)) {
      setScope(p.scope);
      setRepoTab(p.tab as RepoTab);
      setChangeFile(p.file ?? null);
    } else setTab(p.tab as FeatureTab);
  });
  const overview = useOverview(f);
  const movedIssues = useMovedIssues(overview.ov);
  // Which repo tabs show: all, or only those not yet merged / in test / in prod. Kept per feature.
  const [repoFilter, setRepoFilterRaw] = useState<RepoFilter>(() => {
    const v = localStorage.getItem(`superconductor-repo-filter-${f.id}`);
    return isRepoFilter(v) ? v : "all";
  });
  const setRepoFilter = (v: RepoFilter) => {
    setRepoFilterRaw(v);
    localStorage.setItem(`superconductor-repo-filter-${f.id}`, v);
  };
  const shownRepos = new Set(
    filterRepos(
      f.repos.map((r) => ({ name: r.name, ...overview.ov?.repos.find((x) => x.name === r.name) })),
      repoFilter,
      scopeRepo?.name,
    ),
  );
  const visibleRepos = f.repos.filter((r) => shownRepos.has(r.name));
  const openChat = (id: string) => {
    setTab("chat");
    setTimeout(() => dispatch(`selectChat:${id}`));
  };
  const { docs, reload: reloadDocs } = useDocs(f);
  const reported: Record<string, LogEntry | undefined> = {};
  for (const e of docs?.log ?? []) if (e.status) reported[e.from] = e;
  const diff = useFeatureChanges(f);
  // A repo's chats working or waiting hide its × (quick drop): re-render when they change.
  useActivityVersion();
  /** The × on a repo tab with no changes: after "are you sure?", the repo leaves the feature (its worktree and unchanged branch deleted). */
  const quickDrop = async (r: FeatureRepo) => {
    if (!(await askConfirm(`Remove ${repoLabel(r.name)} from this feature? It has no changes; its worktree and branch ${r.branch} are deleted.`, { danger: true }))) return;
    // It may have changed while the dialog was open (an agent, an editor): check again before deleting.
    const now = await api.changes(f.id, r.name);
    if (!now.ok || now.value.files.length > 0) return void tell(`${repoLabel(r.name)} has changes now: use Drop from this feature… instead.`);
    const out = await api.dropRepo(f.id, r.name, "delete");
    if (!out.ok) return void tell(out.error);
    if (out.value.warnings.length) void tell(`Removed ${repoLabel(r.name)}, with warnings:\n${out.value.warnings.join("\n")}`);
    if (scopeRepo?.name === r.name) goTo();
    void overview.reload();
  };
  const unsent = props.comments.filter((c) => c.author === "user" && !c.sentAt && !c.resolved).length;
  const own = lineConfig(config.config, f.line);
  const level = own.jira?.level ?? "off";
  const site = own.jira?.site;
  const concerts = level !== "off" ? (own.jira?.concerts ?? []) : [];

  const [jira, setJira] = useState<FeatureJira>({ subtasks: {} });
  const [nextPlatform, setNextPlatform] = useState(false);
  const [forking, setForking] = useState(false);
  const [addingRepo, setAddingRepo] = useState(false);
  const loadJira = () => api.featureJira(f.id).then(setJira);
  // Again whenever the overview refreshes: an agent may have linked an issue (LinkJira).
  useEffect(() => void loadJira(), [f.id, overview.ov]);

  const artifacts = useArtifacts(f, tab === "artifacts");
  const runs = useRunOverview(f, props.terminals, tab === "run" || (Boolean(scopeRepo) && (repoTab === "run" || repoTab === "preview")));
  // Preview tabs: one per program of the shown repo that runs and declares a URL on this machine.
  const [previewTarget, setPreviewTarget] = useState<{ repo: string; id: string; url: string } | null>(null);
  const previews =
    scopeRepo && !props.remote
      ? (runs.ov?.repos.find((r) => r.repo === scopeRepo.name)?.scripts ?? []).flatMap((s) => {
          const url = previewUrlOf(s);
          return url ? [{ id: s.id, label: s.label, url }] : [];
        })
      : [];
  const picked = previewTarget && scopeRepo && previewTarget.repo === scopeRepo.name ? previewTarget : null;
  const shownPreview = repoTab === "preview" ? (picked ? previews.find((p) => p.id === picked.id) : previews[0]) : undefined;
  const previewUrl = shownPreview && picked?.id === shownPreview.id ? picked.url : shownPreview?.url;
  const openPreview = (repo: string, id: string, url: string) => {
    setPreviewTarget({ repo, id, url });
    openRepo(repo, "preview");
  };
  // Its program stopped (or another repo is shown): back to the Run tab.
  useEffect(() => {
    if (repoTab === "preview" && scopeRepo && runs.ov && !shownPreview) setRepoTab("run");
  }, [repoTab, scopeRepo?.name, runs.ov, shownPreview?.id]);
  const running = runs.ov?.repos.reduce((n, r) => n + r.scripts.filter((x) => x.state === "running").length, 0) ?? 0;

  const drawer = useTerminalDrawer(f);
  /** Every program of every repo that is not running. */
  const runAll = async () => {
    const r = await api.runStartAll(f.id);
    if (!r.ok) void tell(r.error);
    void runs.reload();
  };

  /** Says what linking Jira changed. */
  const reportAlignment = (r: Result<JiraAlignment>) => {
    if (!r.ok) return void tell(r.error);
    const lines = alignmentLines(r.value);
    if (lines.length) void tell(lines.join("\n"));
  };

  useCommand(async (c) => {
    if (c.startsWith("openChat:")) {
      const id = c.slice("openChat:".length);
      // A repo's lessons chat lives in its Lessons tab.
      const lessons = props.lessonsChats.find((x) => x.id === id);
      if (lessons?.repo && f.repos.some((r) => r.name === lessons.repo)) return openRepo(lessons.repo, "lessons");
      const chat = props.chats.find((x) => x.id === id);
      if (!chat) return;
      if (chat.repo && f.repos.some((r) => r.name === chat.repo)) openRepo(chat.repo, "chat");
      else {
        setScope("feature");
        setTab("chat");
      }
      setTimeout(() => dispatch(`selectChat:${chat.id}`), 50);
    }
    if (c === `mainChat:${f.id}`) goTo();
    if (c === "showChat" || c === "focusComposer" || c === "findInChat") {
      if (scopeRepo) setRepoTab("chat");
      else setTab("chat");
    }
    if (c === "showChanges") {
      const repo = scopeRepo ?? f.repos.find((r) => (diff.byRepo[r.name]?.files.length ?? 0) > 0) ?? f.repos[0];
      if (repo) openRepo(repo.name, "changes");
    }
    if (c === "toggleTerminal" && !f.archived) drawer.setOpen(!drawer.open);
    if (c === "run" && !f.archived) {
      setTab("run");
      void runAll();
    }
    if (c === "newTerminal" && !f.archived) {
      const r = await api.openShell(f.id, f.repos[0]?.name);
      if (!r.ok) return void tell(r.error);
      drawer.show(r.value.id);
    }
  });

  const lines = linesOf(config.config.repos ?? []);
  const missing = reposFor(config.config.repos ?? [], f.line).filter((r) => !f.repos.some((x) => x.name === r.name));
  // Repos on GitHub with work and no PR yet (none, or only a closed one): what "Create PRs" covers.
  const prReady = f.repos.filter((r) => {
    const o = overview.ov?.repos.find((x) => x.name === r.name);
    const changes = Boolean(o?.local && (o.local.uncommitted > 0 || o.local.aheadBase > 0));
    // pr: null = on GitHub without a PR; undefined = not on GitHub (or not known yet).
    return changes && (o?.pr === null || o?.pr?.state === "CLOSED");
  });
  // Feature-level PR buttons: when every repo can create a PR (or every one without a PR reported ready),
  // and when every PR still to merge is cleared (shared/github.ts; the phone page offers the same).
  const prRepos = prReposOf(f, overview.ov);
  const canCreateAll = allCanCreatePr(prRepos);
  const toCreateNames = prsToCreate(prRepos.map((r) => ({ ...r, reported: reported[r.name]?.status })));
  const toCreate = toCreateNames ? f.repos.filter((r) => toCreateNames.includes(r.name)) : null;
  const canMergeAll = f.archived ? null : allCanMerge(prRepos);
  const [merging, setMerging] = useState(false);
  /** Merges every cleared PR, one after the other, each with its repo's merge method (the last one used, where allowed). */
  const mergeAll = async (names: string[]) => {
    const preferred = localStorage.getItem("superconductor-merge-method") as MergeMethod | null;
    const plan = names.map((n) => {
      const pr = prRepos.find((r) => r.name === n)!.pr!;
      return { repo: n, pr: pr.number, method: pickMergeMethod(preferred, pr.mergeMethods) };
    });
    if (!(await askConfirm(`Merge ${plan.length} PRs?\n\n${plan.map((p) => `${repoLabel(p.repo)} #${p.pr} (${p.method})`).join("\n")}`))) return;
    setMerging(true);
    const failed: string[] = [];
    for (const p of plan) {
      const r = await api.merge(f.id, p.repo, p.method);
      if (!r.ok) failed.push(`${repoLabel(p.repo)} #${p.pr}: ${r.error}`);
    }
    setMerging(false);
    void overview.reload();
    if (failed.length) void tell(`Merged ${plan.length - failed.length} of ${plan.length}. Not merged:\n${failed.join("\n")}`);
  };
  // Repos whose PR fails CI: what the header's "Fix CI" covers.
  const failingCi = (overview.ov?.repos ?? []).filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && r.pr.checks.state === "failing");
  /** One message to the feature's chat: find out why CI fails in each, fix it (or re-run what is flaky). */
  const fixCi = async () => {
    let chat = props.chats.filter((c) => !c.repo).at(-1);
    if (!chat) {
      const made = await api.createChat(f.id);
      if (!made.ok) return void tell(made.error);
      chat = made.value;
    }
    const r = await api.send(chat.id, fixCiMessage(failingCi.map((x) => ({ repo: x.name, pr: x.pr!.number, checks: x.pr!.checks.failed }))));
    if (!r.ok) return void tell(r.error);
    openChat(chat.id);
  };
  // Autopilot may be offered when every repo in the feature allows it (its own setting, else its orchestra's), or
  // every repo took over a PR by one of its autopilot customers (✈ Autopilot from an approved audition).
  const canAutopilot = featureAutopilotAllowed(f.repos, config.config.repos ?? [], config.config.lines, f.line, config.config.autopilotCustomers);
  // Beside Create PRs it asks for them right away; at other stages it takes the feature on from where it stands.
  // A fighting feature (🥊) may still go on full autopilot: its goal becomes merging.
  const fighting = f.autopilot?.goal === "review";
  const stage = !f.archived && (!f.autopilot || fighting) && canAutopilot && !toCreate && overview.ov ? autopilotStage(prRepos, Boolean(activityOf(props.chats.map((c) => c.id)).running)) : null;
  const takeOff =
    stage &&
    ({
      label: "✈ Autopilot",
      title:
        stage === "prs"
          ? "Take the open PRs from here: resolve conflicts, answer Copilot's and reviewers' comments, fix CI, and merge once every PR is cleared. It hands control back only if it gets stuck"
          : "Take the feature from here: once every chat is done with the work, ask the conductor to open the PRs, then see them through to merge. It hands control back only if it gets stuck",
      onClick: () =>
        void api.startAutopilot(f.id).then((r) => {
          if (!r.ok) void tell(r.error);
        }),
    } as const);
  /** One message to the feature's chat, which works across every repo; on autopilot, it takes the PRs on from there. */
  const createPrs = async (draft: boolean, picked = prReady, autopilot: boolean | "fight" = false) => {
    // No Jira issue for the branches: offer to create the task and subtasks first.
    const connected = Boolean(own.jira?.site && own.jira?.email && own.jira?.hasToken && !own.jira?.tokenUnreadable);
    const fresh = await jiraBeforePrs(f, picked, level, connected, concerts);
    if (!fresh) return;
    void loadJira();
    const keyOf = (repo: string) => fresh.subtasks[repo] ?? fresh.task;
    // Branches may have been renamed to carry their keys.
    const now = (await api.getState()).features.find((x) => x.id === f.id) ?? f;
    const repos = picked.map((r) => now.repos.find((x) => x.name === r.name) ?? r);
    let chat = props.chats.filter((c) => !c.repo).at(-1);
    if (!chat) {
      const made = await api.createChat(f.id);
      if (!made.ok) return void tell(made.error);
      chat = made.value;
    }
    const message = createPrsMessage(
      repos.map((r) => ({ repo: r.name, branch: r.branch, baseRef: r.baseRef, ...(keyOf(r.name) ? { jiraKey: keyOf(r.name) } : {}) })),
      draft,
      own.prInstructions,
    );
    if (autopilot) {
      const on = await api.startAutopilot(f.id, message, autopilot === "fight" ? { fight: true } : undefined);
      if (!on.ok) void tell(on.error);
      return;
    }
    const r = await api.send(chat.id, message);
    if (!r.ok) return void tell(r.error);
    openChat(chat.id);
  };
  const autoStart = toCreate && !f.archived && !f.autopilot && canAutopilot
    ? { label: "✈ Autopilot", title: "Create the PRs, then take them all the way: resolve conflicts, answer Copilot's and reviewers' comments, fix CI, and merge once every PR is cleared. It hands control back only if it gets stuck", onClick: () => void createPrs(false, toCreate, true) }
    : takeOff || undefined;
  const repoRow = (r: FeatureRepo, inline = false) => (
    <RepoRow
      key={r.name}
      inline={inline}
      feature={f}
      repo={r}
      chats={props.chats}
      jiraLevel={level}
      jiraKey={jira.subtasks[r.name] ?? jira.task}
      subtask={jira.subtasks[r.name]}
      hasTask={Boolean(jira.task)}
      jiraSite={site}
      jiraConcerts={concerts}
      prInstructions={own.prInstructions}
      ov={overview.ov?.repos.find((x) => x.name === r.name)}
      onChanged={() => void overview.reload()}
      hasChat={props.chats.some((c) => c.repo === r.name)}
      onChat={() => {
        openRepo(r.name, "chat");
        if (!props.chats.some((c) => c.repo === r.name)) setTimeout(() => dispatch(`breakOut:${r.name}`));
      }}
      onJiraChanged={() => void loadJira()}
      onAskedAgent={() => showChat(r.name)}
      onOpen={scopeRepo ? undefined : () => openRepo(r.name)}
    />
  );

  return (
    <div className={`ws-view ${featureTheme(f)}`.trim()}>
      <header className="ws-header">
        <div>
          <h1>
            <SongName name={f.name} />{" "}
            <FeatureTitle f={f} />
            <FeatureCost featureId={f.id} />
            {/* Always by the title: blinking while on autopilot, translucent while off; either way it opens the steps menu. */}
            {!f.archived && (f.autopilot || canAutopilot) && (
              <AutoStepsMenu
                featureId={f.id}
                autoSteps={f.autoSteps}
                passed={overview.ov ? autoStepsPassed(prRepos, f) : []}
                taken={f.autoTaken}
                start={autoStart}
                glyph={fighting ? "🥊" : "✈️"}
                className={`autopilot-head ${fighting ? "fight-mini" : f.autopilot ? "autopilot-mini" : "off"}`}
                title={
                  fighting
                    ? `Fighting Copilot and CI${f.autopilot?.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
                    : f.autopilot
                      ? `On autopilot${f.autopilot.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
                      : "Autopilot is off"
                }
              />
            )}
          </h1>
          {/* The feature's settings and links, on a row of their own under its name. */}
          <div className="feature-meta">
              <select
                className={`status-chip st-${f.status ?? "active"}`}
                value={f.status ?? "active"}
                disabled={f.archived}
                title="Status"
                onChange={(e) => void api.setFeatureDetails(f.id, { status: e.target.value as Feature["status"] })}
              >
                {FEATURE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </select>{" "}
              {f.status === "waiting" && <WaitingFor f={f} />}
              <select
                className={`size-chip size-${sizeOf(f)}`}
                value={sizeOf(f)}
                disabled={f.archived}
                title={`${FEATURE_SIZES.find((s) => s.value === sizeOf(f))?.hint}${f.platforms?.length ? " (it has movements, so it stays a symphony)" : ""}`}
                onChange={async (e) => {
                  const r = await api.setFeatureDetails(f.id, { size: e.target.value as FeatureSize });
                  if (!r.ok) void tell(r.error);
                }}
              >
                {FEATURE_SIZES.map((s) => (
                  <option key={s.value} value={s.value} disabled={Boolean(f.platforms?.length) && s.value !== "symphony"} title={s.hint}>
                    {s.label}
                  </option>
                ))}
              </select>{" "}
              <ProfileChip f={f} profiles={config.config.agentProfiles?.length ? config.config.agentProfiles : DEFAULT_PROFILES} />
              <RevisionsChip f={f} repos={config.config.repos ?? []} />
              <QuotaResumesChip f={f} />
              {!f.archived && <OverlapChips featureId={f.id} open={(id) => dispatch(`openFeature:${id}`)} />}
              {lines.length > 0 && (
                <select
                  className={`line-chip${f.line ? "" : " none"}`}
                  value={f.line ?? ""}
                  disabled={f.archived}
                  title="The orchestra this feature is played by: only musicians (repos) in it (or in none) can join"
                  onChange={async (e) => {
                    const r = await api.setFeatureDetails(f.id, { line: e.target.value || null });
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  <option value="">any orchestra</option>
                  {[...new Set([...lines, ...(f.line ? [f.line] : [])])].map((l) => (
                    <option key={l} value={l}>
                      {l} orchestra
                    </option>
                  ))}
                </select>
              )}
              {level !== "off" &&
                (jira.task ? (
                  <span className="jira-chip">
                    <JiraStatusChip j={movedIssues.shown(overview.ov?.task ?? { key: jira.task })} site={site} />
                    <button
                      className="link"
                      title="Unlink the Jira task"
                      onClick={async () => {
                        if (!(await askConfirm(`Unlink ${jira.task}?`))) return;
                        reportAlignment(await api.setFeatureTask(f.id, null));
                        void loadJira();
                      }}
                    >
                      ×
                    </button>
                  </span>
                ) : (
                  <JiraChip
                    label="Jira task"
                    site={site}
                    onSet={async (key) => {
                      const task = key ? await taskKeyFor(key, f.title ?? "", f.line, f.jiraConcert) : key;
                      if (key && !task) return;
                      reportAlignment(await api.setFeatureTask(f.id, task));
                      void loadJira();
                      void overview.reload();
                    }}
                  />
                ))}
              {concerts.length > 0 && (
                <select
                  className={`line-chip${f.jiraConcert ? "" : " none"}`}
                  value={concerts.some((c) => c.name === f.jiraConcert) ? f.jiraConcert : ""}
                  disabled={f.archived}
                  title="The concert (a Jira filter or board) this feature's new Jira task and subtasks are made to match: its project, labels and fields"
                  onChange={async (e) => {
                    const r = await api.setFeatureConcert(f.id, e.target.value || null);
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  <option value="">no concert</option>
                  {concerts.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} concert
                    </option>
                  ))}
                </select>
              )}
            <LinkedFeatures f={f} />
            <PlatformStrip f={f} ov={overview.ov} onNext={() => setNextPlatform(true)} />
          </div>
        </div>
        <div className="actions">
          {f.archived ? (
            <>
              <button onClick={props.onRestore}>Restore</button>
              <button className="danger" onClick={props.onArchive} title="Move it to the archive folder, or delete it">
                Archive or delete…
              </button>
            </>
          ) : (
            <>
              {failingCi.length > 0 && (
                <button
                  className="fix-ci"
                  onClick={() => void fixCi()}
                  title={`CI fails in ${failingCi.map((r) => repoLabel(r.name)).join(", ")}: ask the conductor (the feature's chat) to find out why and fix it`}
                >
                  Fix CI ({failingCi.length})
                </button>
              )}
              {canMergeAll && (
                <button
                  className="primary merge-ready"
                  disabled={merging}
                  onClick={() => void mergeAll(canMergeAll)}
                  title={`Every PR still to merge is cleared (checks and reviews done, no conflicts): merge ${canMergeAll.map(repoLabel).join(", ")}`}
                >
                  {merging ? "Merging…" : `✓ Merge PRs (${canMergeAll.length})`}
                </button>
              )}
              {f.autopilot && (
                <span
                  className={`autopilot-bar${fighting ? " fight-bar" : ""}`}
                  title={
                    fighting
                      ? `${f.autopilot.waitingFor ? `${autopilotWaitingTitle(f.autopilot)}\n\n` : ""}Fighting Copilot and CI since ${new Date(f.autopilot.since).toLocaleString()}: conflicts, failing CI and Copilot's comments are handled until a human can review; the PRs are then marked ready, never merged. Click 🥊 by the title to choose which steps it takes by itself`
                      : `${f.autopilot.waitingFor ? `${autopilotWaitingTitle(f.autopilot)}\n\n` : ""}On autopilot since ${new Date(f.autopilot.since).toLocaleString()}: its PRs are opened, kept up to date, revised and merged by themselves. Click ✈️ by the title to choose which steps it takes by itself`
                  }
                >
                  <span className="autopilot-what" aria-label={fighting ? "Fight" : "Autopilot"}>
                    {fighting ? "🥊" : <PlaneIcon />}
                    {f.autopilot.waitingKind ? <AutopilotWaiting a={f.autopilot} /> : f.autopilot.waitingFor ? "…" : ""}
                  </span>
                  {!fighting && f.autopilot.holds?.length ? <AutopilotHolds featureId={f.id} holds={f.autopilot.holds} /> : null}
                  <button onClick={() => void api.stopAutopilot(f.id)} aria-label="Manual control" title={`Manual control: turn ${fighting ? "the fight" : "autopilot"} off, the feature is yours again`}>
                    <HandIcon />
                  </button>
                </span>
              )}
              {autoStart && (
                <button className="primary autopilot-start" onClick={autoStart.onClick} title={autoStart.title} aria-label="Autopilot">
                  <PlaneIcon />
                </button>
              )}
              {toCreate && !f.archived && !f.autopilot && (
                <span
                  className="split-button"
                  title={`${canCreateAll ? "Every musician with changes can create a PR" : "Every musician with changes reported ready"}: ask the conductor (the feature's chat) to open a PR for ${toCreate.map((r) => repoLabel(r.name)).join(", ")}`}
                >
                  <button className="primary open-prs" onClick={() => void createPrs(false, toCreate)} aria-label={`Create PRs (${toCreate.length})`}>
                    <PullRequestIcon /> {toCreate.length}
                  </button>
                  <MenuButton
                    className="primary open-prs-more"
                    label="▾"
                    title="Other ways to open them"
                    align="right"
                    items={[
                      { label: "Create PRs", onClick: () => void createPrs(false, toCreate) },
                      { label: "Create draft PRs", onClick: () => void createPrs(true, toCreate) },
                      { label: "🥊 Create draft PRs and fight", onClick: () => void createPrs(true, toCreate, "fight") },
                    ]}
                  />
                </span>
              )}
              <button
                className="primary"
                onClick={() => setTab("run")}
                title={`${running > 0 ? `${running} program${running === 1 ? "" : "s"} running. ` : ""}The Run tab: start and stop each repo's programs (Cmd/Ctrl+R runs them all)`}
              >
                ▶{running > 0 ? ` ${running}` : ""}
              </button>
              {f.repos.length > 0 && (
                <button
                  onClick={async () => {
                    if (f.coda?.chatId && !(await askConfirm(`Coda already looked back over this feature (${f.coda.at.slice(0, 10)}). Run it again?`))) return;
                    const r = await api.runCoda(f.id);
                    if (r.ok) dispatch("openCoda");
                    else void tell(r.error);
                  }}
                  aria-label="Coda"
                  title={`Coda: look back over this feature's reviews, CI and chats for lessons for ${f.repos.map((r) => r.name).join(", ")}, in the background. Any worth keeping wait in the Coda view to learn or forget. It runs by itself once the PRs are merged.${f.coda ? `\nRan ${f.coda.at.slice(0, 10)}.` : ""}`}
                >
                  <CodaIcon />
                </button>
              )}
              <FeatureInfo f={f} />
              {props.chats.some((c) => c.featureId === f.id && hasTurns(c, f)) && (
                <button onClick={() => setForking(true)} title="A new feature as this one was after a turn of one of its chats: its worktrees and chats as they were then. This one stays as it is">
                  Fork…
                </button>
              )}
              <button className="danger" onClick={props.onArchive} title="Archive or delete the feature: closes its open PRs and deletes its branches" aria-label="Archive">
                <ArchiveIcon />
              </button>
            </>
          )}
        </div>
      </header>

      {!f.archived && allMerged(overview.ov) && (
        <MergedOffer f={f} prs={overview.ov!.repos.map((r) => r.pr!.number)} onArchive={props.onArchive} onNextPlatform={() => setNextPlatform(true)} />
      )}
      <LocalFilesOffer f={f} />
      {addingRepo && (
        <AddRepoDialog
          f={f}
          repos={missing}
          agent={props.chats.find((c) => c.featureId === f.id && !c.repo)?.agent ?? config.config.defaultAgent ?? "claude"}
          profiles={config.config.agentProfiles?.length ? config.config.agentProfiles : DEFAULT_PROFILES}
          onCancel={() => setAddingRepo(false)}
          onAdded={(repo) => {
            setAddingRepo(false);
            void loadJira();
            goTo(repo);
          }}
        />
      )}
      {forking && <ForkDialog f={f} chats={props.chats} onCancel={() => setForking(false)} />}
      {nextPlatform && (
        <NextPlatformDialog
          f={f}
          ov={overview.ov}
          hasTask={Boolean(jira.task) && level !== "off"}
          manualStatus={own.jiraStatus === "manual"}
          onCancel={() => setNextPlatform(false)}
          onDone={() => {
            setNextPlatform(false);
            void loadJira();
            void overview.reload();
          }}
        />
      )}

      <NeedsYou f={f} chats={props.chats} reported={reported} merged={new Set((overview.ov?.repos ?? []).filter((r) => r.pr?.state === "MERGED").map((r) => r.name))} onOpenChat={(id) => dispatch(`openChat:${id}`)} />

      <StackedTabs activeIndex={scopeRepo ? 1 + visibleRepos.findIndex((r) => r.name === scopeRepo.name) : 0}>
        <button
          key="feature"
          className={`scope-feature${scopeRepo ? "" : " active"}`}
          onClick={() => goTo()}
          title="What the musicians (repos) share: the conductor (the central chat), the plan, every program, the PRs, all activity"
        >
          Feature
          <AttentionDot chats={featureChats} />
          <BlessDot f={f} />
        </button>
        {visibleRepos.map((r) => {
          const n = diff.byRepo[r.name]?.files.length ?? 0;
          const rov = overview.ov?.repos.find((x) => x.name === r.name);
          return (
            <button key={r.name} className={scopeRepo?.name === r.name ? "active" : ""} onClick={() => goTo(r.name)} title={r.path}>
              {rov && <HealthDot r={rov} />}
              {repoLabel(r.name)}
              <AttentionDot chats={props.chats.filter((c) => c.repo === r.name)} />
              {rov?.pr &&
                (() => {
                  const pr = rov.pr;
                  const label = (
                    <>
                      #{pr.number}
                      {{ passing: "✓", failing: "✗", pending: "●", none: "" }[pr.checks.state]}
                    </>
                  );
                  // On the open tab the PR is a link to GitHub; on the others a click just opens the tab.
                  return scopeRepo?.name === r.name ? (
                    <a
                      href={pr.url}
                      className={`tab-pr link pr-${pr.state.toLowerCase()}`}
                      title={`Open PR #${pr.number} on GitHub: ${pr.title}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void api.openUrl(pr.url);
                      }}
                    >
                      {label}
                    </a>
                  ) : (
                    <span className={`tab-pr pr-${pr.state.toLowerCase()}`} title={`PR #${pr.number}: ${pr.title}`}>
                      {label}
                    </span>
                  );
                })()}
              {rov &&
                (() => {
                  // How far its change has shipped: 🎼 release tagged, 🎧 in test (rehearsal), 🎭 in prod (on stage).
                  const d = repoDeploy(rov);
                  return d.reached ? (
                    <span className="tab-deploy" title={`Shipped as far as ${d.reached}:\n${d.lines.join("\n")}`}>
                      {stageEmoji(d.reached)}
                    </span>
                  ) : null;
                })()}
              {/* Once merged, the count of changed files says nothing new: the deploy mark takes its place. */}
              {n > 0 && rov?.pr?.state !== "MERGED" && (
                <span className="badge" title={`${n} changed file(s)`}>
                  {n}
                </span>
              )}
              {canQuickDrop({
                changes: diff.byRepo[r.name],
                error: diff.errors[r.name],
                pr: rov?.pr,
                overviewLoaded: Boolean(rov),
                archived: f.archived,
                busyChat: (() => {
                  const a = activityOf(props.chats.filter((c) => c.repo === r.name).map((c) => c.id));
                  return a.running || a.waiting > 0;
                })(),
              }) && (
                <span
                  className="tab-x link"
                  role="button"
                  aria-label={`Remove ${repoLabel(r.name)}`}
                  title={`Remove ${repoLabel(r.name)} from this feature (it has no changes)`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void quickDrop(r);
                  }}
                >
                  ×
                </span>
              )}
            </button>
          );
        })}
        {/* The "+" tab adds a repo: search, pick, and the model its chats start on. */}
        {!f.archived && missing.length > 0 && (
          <button key="add" className="scope-tab-add" title="Add a repo to this feature" onClick={() => setAddingRepo(true)}>
            +
          </button>
        )}
        {/* Which musicians (repos) to list: all, or those not yet recorded (merged), in rehearsal (test) or on stage (prod). */}
        {f.repos.length > 1 && (
          <label key="filter" className="repo-filter" title="Show only the repo tabs that have not reached this yet. The open tab always stays.">
            <select value={repoFilter} onChange={(e) => setRepoFilter(e.target.value as RepoFilter)} aria-label="Filter repo tabs">
              {REPO_FILTERS.map((o) => (
                <option key={o.id} value={o.id} title={o.title}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="repo-filter-count" title={`${visibleRepos.length} of ${f.repos.length} repo tabs shown`}>
              {visibleRepos.length}/{f.repos.length}
            </span>
          </label>
        )}
      </StackedTabs>

      <div className={`scope-panel ${scopeRepo ? "in-repo" : "in-feature"}`}>
        {scopeRepo ? (
          <>
            {/* The repo's state and actions on their own line, so the tab row stays tabs. */}
            <div className="repo-statusline">{repoRow(scopeRepo, true)}</div>
            <div className="view-tabs">
              {/* Open the repo in an app: first, before its Chat tab. */}
              {!f.archived && <OpenAppButton path={scopeRepo.path} what={repoLabel(scopeRepo.name)} align="left" />}
              <button className={repoTab === "chat" ? "active" : ""} onClick={() => setRepoTab("chat")}>
                Chat
                {(() => {
                  const n = props.chats.filter((c) => c.repo === scopeRepo.name).length;
                  return n > 0 ? <span className="badge">{n}</span> : null;
                })()}
                <AttentionDot chats={props.chats.filter((c) => c.repo === scopeRepo.name)} />
              </button>
              <button className={repoTab === "files" ? "active" : ""} onClick={() => setRepoTab("files")}>
                Files
              </button>
              <button className={repoTab === "changes" ? "active" : ""} onClick={() => setRepoTab("changes")}>
                Changes
                {(diff.byRepo[scopeRepo.name]?.files.length ?? 0) > 0 && <span className="badge">{diff.byRepo[scopeRepo.name]!.files.length}</span>}
                {(() => {
                  const n = props.comments.filter((c) => c.repo === scopeRepo.name && !c.resolved).length;
                  return n > 0 ? <span className="badge comments">💬{n}</span> : null;
                })()}
              </button>
              <button className={repoTab === "commits" ? "active" : ""} onClick={() => setRepoTab("commits")} title="The branch's commits: message, diff, link to GitHub">
                Commits
              </button>
              <button className={repoTab === "run" ? "active" : ""} onClick={() => setRepoTab("run")}>
                Run
                {(() => {
                  const n = runs.ov?.repos.find((r) => r.repo === scopeRepo.name)?.scripts.filter((x) => x.state === "running").length ?? 0;
                  return n > 0 ? <span className="badge ok">{n}</span> : null;
                })()}
              </button>
              {previews.map((p) => (
                <button
                  key={p.id}
                  className={shownPreview?.id === p.id ? "active" : ""}
                  title={`${p.label}'s page (${p.url}), shown inside Superconductor`}
                  onClick={() => {
                    setPreviewTarget({ repo: scopeRepo.name, id: p.id, url: picked?.id === p.id ? picked.url : p.url });
                    setRepoTab("preview");
                  }}
                >
                  {previews.length > 1 ? `Preview ${p.label}` : "Preview"}
                </button>
              ))}
              <button
                className={repoTab === "lessons" ? "active" : ""}
                onClick={() => setRepoTab("lessons")}
                title="Coda: what earlier work in this repo taught (kept on this machine only), told to every new chat in it; tweak them with the chat beside"
              >
                Lessons
                <AttentionDot chats={props.lessonsChats.filter((c) => c.repo === scopeRepo.name)} />
              </button>
            </div>
            <div className="view-panel">
              {repoTab === "files" && (
                <FilesView
                  key={scopeRepo.name}
                  f={f}
                  repo={scopeRepo}
                  changes={diff.byRepo[scopeRepo.name]}
                  onShowChange={(path) => {
                    setChangeFile(path);
                    setRepoTab("changes");
                  }}
                />
              )}
              {repoTab === "changes" && (
                <ChangesView
                  key={scopeRepo.name}
                  ws={f}
                  repo={scopeRepo}
                  unsent={unsent}
                  changes={diff.byRepo[scopeRepo.name]}
                  error={diff.errors[scopeRepo.name]}
                  comments={props.comments.filter((c) => c.repo === scopeRepo.name)}
                  refresh={diff.refresh}
                  selectedPath={changeFile}
                  onSendComments={async () => {
                    const chat = props.chats.filter((c) => c.repo === scopeRepo.name).at(-1) ?? activeChat(f, props.chats);
                    if (!chat) return;
                    const r = await api.sendComments(f.id, chat.id);
                    if (r.ok) showChat(chat.repo);
                    else void tell(r.error);
                  }}
                  pr={overview.ov?.repos.find((r) => r.name === scopeRepo.name)?.pr ?? null}
                  onPrChanged={() => void overview.refresh()}
                  onSendPrThreads={async (urls) => {
                    const chat = props.chats.filter((c) => c.repo === scopeRepo.name).at(-1) ?? activeChat(f, props.chats);
                    if (!chat) return;
                    const r = await api.sendPrThreads(f.id, scopeRepo.name, chat.id, urls);
                    if (r.ok) showChat(chat.repo);
                    else void tell(r.error);
                    void overview.refresh();
                  }}
                />
              )}
              {repoTab === "commits" && <CommitsView key={scopeRepo.name} ws={f} repo={scopeRepo} />}
              {repoTab === "chat" && (
                <ChatArea key={scopeRepo.name} ws={f} chats={repoChatTabs(props.chats, scopeRepo.name)} repo={scopeRepo.name} asking={props.asking} />
              )}
              {repoTab === "run" && <RunView f={f} ov={runs.ov} reload={runs.reload} onShow={drawer.show} only={scopeRepo.name} onPreview={props.remote ? undefined : openPreview} />}
              {repoTab === "preview" && shownPreview && previewUrl && <PagePreview key={`${scopeRepo.name}:${shownPreview.id}:${previewUrl}`} url={previewUrl} label={shownPreview.label} />}
              {repoTab === "lessons" && (
                <LessonsView key={scopeRepo.name} f={f} repo={scopeRepo.name} chat={props.lessonsChats.find((c) => c.repo === scopeRepo.name)} />
              )}
            </div>
          </>
        ) : (
          <>
            <div className="view-tabs">
              {/* Open the feature folder in an app: first, before its Chat tab. */}
              {!f.archived && <OpenAppButton path={f.folder} what="the feature folder" align="left" />}
              <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
                Chat
                <AttentionDot chats={featureChats} />
                <BlessDot f={f} />
              </button>
              <button className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}>
                Plan
                {docs && docs.progress.total > 0 && (
                  <span className="badge">
                    {docs.progress.done}/{docs.progress.total}
                  </span>
                )}
              </button>
              <button className={tab === "todo" ? "active" : ""} onClick={() => setTab("todo")} title="Steps for you to do by hand (migrations, secrets, settings)">
                To do
                {docs && docs.todos.some((t) => !t.done) && <span className="badge todo-badge">{docs.todos.filter((t) => !t.done).length}</span>}
              </button>
              <button className={tab === "artifacts" ? "active" : ""} onClick={() => setTab("artifacts")} title="What the agents made besides code: reports, analyses, diagrams, exports">
                Artifacts{artifacts.length > 0 && <span className="badge">{artifacts.length}</span>}
              </button>
              <button className={tab === "run" ? "active" : ""} onClick={() => setTab("run")}>
                Run{running > 0 && <span className="badge ok">{running}</span>}
              </button>
              <button className={tab === "prs" ? "active" : ""} onClick={() => setTab("prs")} title="Every musician (repo): its branch, PR, Jira and what to do next">
                Musicians
                {(() => {
                  const n = overview.ov?.repos.filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT")).length ?? 0;
                  return n > 0 ? <span className="badge">{n}</span> : null;
                })()}
              </button>
              {level !== "off" && (
                <button className={tab === "jira" ? "active" : ""} onClick={() => setTab("jira")} title="The feature's Jira task and each musician's (repo's) key, branches and PR">
                  Jira
                </button>
              )}
              <button className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}>
                Activity
              </button>
            </div>

            <div className="view-panel">
              <ChatArea ws={f} chats={props.chats} hidden={tab !== "chat"} asking={props.asking} />
              {tab === "plan" && <PlanView f={f} docs={docs} reload={() => void reloadDocs()} />}
              {tab === "artifacts" && <ArtifactsView f={f} list={artifacts} />}
              {tab === "todo" && (
                <TodoView
                  f={f}
                  docs={docs}
                  chats={props.chats}
                  changes={diff.byRepo}
                  onOpenFile={openFile}
                  reload={() => void reloadDocs()}
                  onTold={(c) => (c.repo ? showChat(c.repo) : openChat(c.id))}
                />
              )}
              {tab === "run" && <RunView f={f} ov={runs.ov} reload={runs.reload} onShow={drawer.show} onPreview={props.remote ? undefined : openPreview} />}
              {tab === "prs" && (
                <div className="plan-view">
                  <PrTiles
                    ov={overview.ov}
                    loading={overview.loading}
                    refresh={() => void overview.refresh()}
                    featureId={f.archived ? undefined : f.id}
                    extra={!f.archived && prReady.length > 0 && (
                      <MenuButton
                        className="create-prs"
                        label={`Create PRs (${prReady.length}) ▾`}
                        title={`Ask the conductor (the feature's chat) to commit, push and open a PR for: ${prReady.map((r) => repoLabel(r.name)).join(", ")}`}
                        items={[
                          { label: `Create PRs for ${prReady.map((r) => repoLabel(r.name)).join(", ")}`, onClick: () => void createPrs(false) },
                          { label: "Create them as drafts", onClick: () => void createPrs(true) },
                        ]}
                      />
                    )}
                  />
                <div className="repos">
                  {f.repos.map((r) => repoRow(r))}
                  {!f.archived && missing.length > 0 && (
                    <div className="add-repo-row">
                      {/* The same dialog as the repo tabs' "+": pick the repo, and the branch or PR it starts from. */}
                      <button className="repo-chip add" onClick={() => setAddingRepo(true)}>
                        + Add a repo to this feature
                      </button>
                    </div>
                  )}
                  {(f.dropped ?? []).length > 0 && (
                    <div className="dropped-repos">
                      <div className="muted small">Dropped (archived): their branches are kept, to be revived here</div>
                      {[...(f.dropped ?? [])].reverse().map((d) => (
                        <div key={`${d.name}:${d.branch}`} className="dropped-repo">
                          <b>{repoLabel(d.name)}</b> <code>{d.branch}</code>
                          <span className="muted small">
                            dropped {d.droppedAt.slice(0, 10)}
                            {d.pr ? ` · PR #${d.pr}` : ""}
                          </span>
                          {!f.archived && !f.repos.some((r) => r.name === d.name) && (
                            <button
                              className="link"
                              onClick={() =>
                                void api.addRepoToFeature(f.id, d.name, { branch: d.branch, revive: true }).then((r) => {
                                  if (!r.ok) return void tell(r.error);
                                  void loadJira();
                                  goTo(d.name);
                                })
                              }
                            >
                              Revive
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                </div>
              )}
              {tab === "jira" && level !== "off" && (
                <JiraTab
                  f={f}
                  ov={overview.ov}
                  jira={jira}
                  site={site}
                  concerts={concerts}
                  manualStatus={own.jiraStatus === "manual"}
                  moved={movedIssues}
                  onChanged={() => {
                    void loadJira();
                    void overview.refresh();
                  }}
                />
              )}
              {tab === "activity" && <ActivityView f={f} chats={props.chats} onOpenChat={openChat} />}
            </div>
          </>
        )}
      </div>
      <TerminalPanel
        ws={f}
        terminals={props.terminals}
        open={drawer.open}
        setOpen={drawer.setOpen}
        activeId={drawer.activeId}
        setActiveId={drawer.setActiveId}
      />
    </div>
  );
});

/** ⓘ in the header: folder, ports, setup and copied files per repo, created. */
function FeatureInfo({ f }: { f: Feature }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-wrap">
      <button className={open ? "active" : ""} title="Feature details: folder, ports, setup" onClick={() => setOpen(!open)}>
        ⓘ
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover info-popover">
            <div className="muted small">
              Ports {f.port}–{f.port + 99}
            </div>
            <dl className="facts">
              <dt>Folder</dt>
              <dd>
                <code>{f.folder}</code>
              </dd>
              {f.repos.map((r, i) => (
                <SetupFacts key={r.name} f={f} repo={r.name} setup={r.setup} port={f.port + 10 * i} path={r.path} copied={r.copied} />
              ))}
              <dt>Created</dt>
              <dd>{new Date(f.createdAt).toLocaleString()}</dd>
            </dl>
          </div>
        </>
      )}
    </span>
  );
}

/** Every branch is merged: offer to archive (once per set of PRs; "Not now" hides it until another PR is merged). */
function MergedOffer({ f, prs, onArchive, onNextPlatform }: { f: Feature; prs: number[]; onArchive: () => void; onNextPlatform: () => void }) {
  const key = `superconductor-merged-offer-${f.id}`;
  const value = [...prs].sort((a, b) => a - b).join(",");
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === value);
  if (hidden) return null;
  return (
    <div className="merged-offer">
      <span className="hdot h-merged" />
      <span>
        {f.repos.length === 1 ? "Its branch is merged." : `All ${f.repos.length} branches are merged.`} Archive the feature, or go on with its next movement?
        <span className="muted"> Its releases are still followed either way.</span>
      </span>
      <span className="spacer" />
      <button onClick={onNextPlatform} title="The next wave of this feature, as its next movement: new branches, the same chats, log and plan">
        Next movement…
      </button>
      <button className="primary" onClick={onArchive}>
        Archive…
      </button>
      <button
        onClick={() => {
          localStorage.setItem(key, value);
          setHidden(true);
        }}
      >
        Not now
      </button>
    </div>
  );
}

/** Only what waits for you: chats with a question or approval, repos that reported needs-input or blocked. */
function NeedsYou(props: { f: Feature; chats: Chat[]; reported: Record<string, LogEntry | undefined>; merged: Set<string>; onOpenChat: (id: string) => void }) {
  useActivityVersion();
  // The report (by its time) each repo was last asked about: a newer report enables the button again.
  const [askedAgain, setAskedAgain] = useState<Record<string, string>>({});
  const waiting = props.chats.filter((c) => activityOf([c.id]).waiting > 0);
  const stuck = Object.entries(props.reported).filter(([repo, e]) => e && (e.status === "needs-input" || (e.status === "blocked" && !props.merged.has(repo))));
  if (!waiting.length && !stuck.length) return null;
  return (
    <div className="needs-you">
      <b>Needs you:</b>
      {waiting.map((c) => (
        <button key={c.id} className="link" title={waitingText(chatLine(c.id))} onClick={() => props.onOpenChat(c.id)}>
          {c.repo ? `${repoLabel(c.repo)}'s chat` : c.title} is asking
          {chatLine(c.id).waitingFor ? `: ${chatLine(c.id).waitingFor!.replace(/^your answer: /, "")}` : ""}
        </button>
      ))}
      {stuck.map(([repo, e]) => {
        const chat = props.chats.filter((c) => c.repo === repo).at(-1);
        const asked = askedAgain[repo] === e!.at;
        const checkAgain = async () => {
          const target = defaultRepoChat(props.chats, repo);
          if (!target) return void tell(`${repoLabel(repo)} has no chat to ask.`);
          const r = await api.send(target.id, checkAgainMessage(repo, e!.status!, e!.text));
          if (!r.ok) return void tell(r.error);
          setAskedAgain((a) => ({ ...a, [repo]: e!.at }));
        };
        return (
          <span key={repo} className="needs-you-item">
            <button className="link" title={e!.text} onClick={() => chat && props.onOpenChat(chat.id)}>
              {repo}: {e!.status} — {e!.text.split("\n")[0].slice(0, 80)}
            </button>
            <button
              className="link"
              disabled={asked}
              onClick={() => void checkAgain()}
              title="Ask this repo's chat to check whether that still holds and report its current status; the warning goes away when it does"
            >
              {asked ? "asked…" : "check again"}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A tab's chats that want the user: a dot, red when one is waiting for an answer; its tooltip names them. */
function AttentionDot({ chats }: { chats: Chat[] }) {
  useActivityVersion();
  const states = chats.map((c) => ({ title: chatName(c), state: attentionOf(c.id), waitingFor: chatLine(c.id).waitingFor }));
  const title = attentionTitle(states);
  if (!title) return null;
  const needs = states.some((s) => s.state === "needs");
  return <span className={`wants-dot${needs ? " needs" : ""}`} title={title} />;
}

/** A feature on autopilot waiting for the user to bless comments of others (core/autopilot.ts): a red dot, as for a chat that asks. */
function BlessDot({ f }: { f: Feature }) {
  const n = f.autopilot?.blessing;
  if (!n) return null;
  return <span className="wants-dot needs" title={`Waiting for you to bless ${n === 1 ? "a comment" : `${n} comments`} by others on the PRs: no agent reads them before (the ✋ beside the PR)`} />;
}

/** A chat's name in a tooltip: its title, or where it lives while it has none yet. */
function chatName(c: Chat): string {
  if (c.title && c.title !== "New chat") return c.title;
  return c.repo ? `${repoLabel(c.repo)}'s chat` : "feature chat";
}

/** What all the feature's chats used so far (Claude's cost, else tokens), by its title; fetched when shown and every 15 s. */
function FeatureCost({ featureId }: { featureId: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    let gone = false;
    const load = () => void api.featureUsage(featureId).then((u) => !gone && setText(usageText(u)));
    load();
    const t = setInterval(load, 15_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [featureId]);
  return text ? <span className="feature-cost" title="What this feature's chats used so far: Claude's cost, or Copilot's tokens (it reports no money)">{text}</span> : null;
}

/** The feature's title, edited in place (click it). */
export function FeatureTitle({ f, placeholder }: { f: Feature; placeholder?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(f.title ?? "");
  useEffect(() => setText(f.title ?? ""), [f.title]);
  const save = () => {
    setEditing(false);
    if (text.trim() !== (f.title ?? "")) void api.setFeatureDetails(f.id, { title: text });
  };
  if (editing) {
    return (
      <input
        className="title-edit"
        autoFocus
        value={text}
        placeholder={placeholder ?? "What is this feature about?"}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setText(f.title ?? "");
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <span className={`feature-title${f.title ? "" : " empty"}`} onClick={() => !f.archived && setEditing(true)} title={f.folder}>
      {f.title ? f.title : f.archived ? "" : "+ add a title"}
    </span>
  );
}

function SetupFacts(props: { f: Feature; repo: string; setup: string; port: number; path: string; copied?: string[] }) {
  const [log, setLog] = useState("");
  useEffect(() => {
    void api.setupLog(props.f.id, props.repo).then(setLog);
  }, [props.f.id, props.repo, props.setup]);
  return (
    <>
      <dt>{props.repo}</dt>
      <dd>
        <code>{props.path}</code> · DEVTOOLS_PORT <code>{props.port}</code> · setup{" "}
        {{ none: "not configured", running: "running…", ok: "done", failed: "failed" }[props.setup]}
        <div className="copied">
          <span className="muted">Local files from the main checkout:</span>{" "}
          {props.copied?.length ? props.copied.map((c) => <code key={c}>{c}</code>) : <span className="muted">none</span>}{" "}
          {!props.f.archived && (
            <button
              className="link"
              title="Copy them again from the main checkout, overwriting the feature's copies"
              onClick={async () => {
                if (!(await askConfirm(`Copy ${props.repo}'s local files from its main checkout again? Changed copies in the feature are overwritten.`))) return;
                const r = await api.copyLocalFilesAgain(props.f.id, props.repo);
                void tell(r.ok ? `Copied ${r.value.length} file(s)${r.value.length ? `:\n${r.value.join("\n")}` : "."}` : r.error);
              }}
            >
              ↻ copy again
            </button>
          )}
        </div>
        {log && <pre className="log">{log}</pre>}
      </dd>
    </>
  );
}

/**
 * At most how many times Superconductor revises a repo's PR by itself (answers Copilot's comments
 * and asks it again; fixes failing CI). Only shown when one of the feature's repos allows it.
 */
function RevisionsChip({ f, repos }: { f: Feature; repos: RepoEntry[] }) {
  const allowing = f.repos.filter((r) => {
    const e = repos.find((x) => x.name === r.name);
    return e?.autoCopilot || e?.autoCi;
  });
  if (!allowing.length) return null;
  const n = f.revisions ?? DEFAULT_REVISIONS;
  const what = (r: { name: string }) => {
    const e = repos.find((x) => x.name === r.name)!;
    return `${repoLabel(r.name)} (${[e.autoCopilot && "Copilot's comments", e.autoCi && "failing CI"].filter(Boolean).join(", ")})`;
  };
  const used = allowing
    .map((r) => {
      const st = f.revision?.[r.name];
      return st && (st.copilot || st.ci) ? `${repoLabel(r.name)}: ${[st.copilot && `${st.copilot} for Copilot`, st.ci && `${st.ci} for CI`].filter(Boolean).join(", ")}` : null;
    })
    .filter(Boolean);
  return (
    <select
      className={`profile-chip${n ? "" : " none"}`}
      value={n}
      disabled={f.archived}
      title={`Revise until good enough, at most this many times per repo: Superconductor asks the repo's chat to answer Copilot's unanswered comments (then asks Copilot again) or to fix failing CI, by itself.\nAllowed in ${allowing.map(what).join("; ")}.${used.length ? `\nUsed so far: ${used.join("; ")}.` : ""}`}
      onChange={async (e) => {
        const r = await api.setRevisions(f.id, Number(e.target.value));
        if (!r.ok) void tell(r.error);
      }}
    >
      <option value={0}>no revising</option>
      {[1, 2, 3, 4, 5, ...(n > 5 ? [n] : [])].map((k) => (
        <option key={k} value={k}>
          revise ≤ {k}×
        </option>
      ))}
    </select>
  );
}
