import { useCallback, useEffect, useState } from "react";
import type { Chat } from "../../shared/chat.ts";
import { HUMAN_GLYPH, humanDecided, humanSummary, type PrDetails, type ReviewerEntity, reviewerKey } from "../../shared/github.ts";
import {
  checksSummary,
  createPrMessage,
  fixCiMessage,
  type GitHubStatus,
  mergeBackMessage,
  mergeConflictsMessage,
  type MergeMethod,
  pickMergeMethod,
  resolveConflictsMessage,
  type SyncWay,
  syncWays,
} from "../../shared/github.ts";
import { copilotPending, copilotWanted, type Feature, type RepoStatus, type FeatureRepo, type JiraConcert, type JiraLevel, type RepoOverview, type StageRelease } from "../../shared/types.ts";
import { activeChat } from "./Chat.tsx";
import { askConfirm, askText, tell } from "./Dialog.tsx";
import { MenuButton, type MenuItem, useApps } from "./Menu.tsx";
import { BlessChip } from "./Bless.tsx";
import { HealthDot, JiraStatusChip, PrChip, PrDetailsPanel } from "./Overview.tsx";
import { StatusChip } from "./Plan.tsx";
import { repoLabel } from "./labels.ts";
import { jiraBeforePrs, linkRepoJira, typedJiraKeyId, typedJiraKeys } from "./jiraCheck.ts";
import { RunningChips } from "./Running.tsx";
import { relevantVersions, stageEmoji, stageKind } from "../../shared/stages.ts";
import { tagOfComponents } from "../../shared/components.ts";
import { fightOffered } from "../../shared/autopilot.ts";
import { TagReleaseDialog } from "./TagRelease.tsx";
import { DropRepoDialog } from "./DropRepo.tsx";
import { SlackNotify } from "./SlackNotify.tsx";
import { SlackNudgeIcon } from "./SlackNudge.tsx";
import type { SlackReviewInfo } from "../../shared/slack.ts";

const api = window.superconductor;

/** A repo's GitHub status, refreshed every 15 s, on focus and when a chat turn ends. */
export function useGitHub(feature: Feature, repo: string, chats: Chat[]) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (feature.archived || document.hidden) return;
    const r = await api.githubStatus(feature.id, repo);
    if (r.ok) {
      setStatus(r.value);
      setError(null);
    } else setError(r.error);
  }, [feature.id, repo, feature.archived]);

  useEffect(() => {
    setStatus(null);
    void refresh();
    const timer = setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  const chatIds = chats.map((c) => c.id).join();
  useEffect(
    () =>
      api.onChatEvent((chatId, e) => {
        if (e.t === "result" && chatIds.includes(chatId)) void refresh();
      }),
    [chatIds, refresh],
  );

  return { status, error, refresh };
}

/**
 * One repo of a feature, on one line: health dot, name, reported status, PR
 * (checks, open comments), Jira, a short local state, the one action that
 * matters now, and a menu with the rest. Click the line for the details.
 */
export function RepoRow(props: {
  feature: Feature;
  repo: FeatureRepo;
  chats: Chat[];
  jiraLevel: JiraLevel;
  /** The repo's subtask, else the feature's task. */
  jiraKey?: string;
  subtask?: string;
  hasTask: boolean;
  jiraSite?: string;
  /** The orchestra's Jira concerts, offered when a task is created before the PR. */
  jiraConcerts?: JiraConcert[];
  prInstructions?: string;
  /** From the feature overview: PR details, Jira status, what the agent reported. */
  ov?: RepoOverview;
  hasChat?: boolean;
  onChat?: () => void;
  onJiraChanged: () => void;
  onAskedAgent: () => void;
  /** Opens the repo's own view (its files, changes, chat, programs). */
  onOpen?: () => void;
  /** Shown in the repo's own tab row: one line, no card, details behind ⓘ. */
  inline?: boolean;
  onChanged: () => void;
}) {
  const { feature, repo, jiraKey, ov } = props;
  const { status, error, refresh } = useGitHub(feature, repo.name, props.chats);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [dropping, setDropping] = useState(false);
  const apps = useApps();

  /** Runs an action, showing `label` meanwhile; false when it failed (and said why). */
  async function act(label: string, fn: () => Promise<{ ok: boolean; error?: string } | void>): Promise<boolean> {
    setBusy(label);
    const r = await fn();
    setBusy(null);
    if (r && !r.ok) void tell(r.error);
    refresh();
    props.onJiraChanged();
    props.onChanged();
    return !r || r.ok;
  }

  // The repo's own chat if it has one, else the feature's open chat.
  const agentChat = () => props.chats.filter((c) => c.repo === repo.name).at(-1) ?? activeChat(feature, props.chats);

  async function askAgent(message: string) {
    const chat = agentChat();
    if (!chat) return;
    const r = await api.send(chat.id, message);
    if (!r.ok) return void tell(r.error);
    props.onAskedAgent();
  }

  /** Fix this beside a failing check or a review thread: main reads the PR again and sends it to that chat. */
  async function fixThis(label: string, send: (chatId: string) => Promise<{ ok: boolean; error?: string }>) {
    const chat = agentChat();
    if (!chat) return;
    setBusy(label);
    const r = await send(chat.id);
    setBusy(null);
    if (!r.ok) return void tell(r.error);
    props.onAskedAgent();
  }

  async function createPr(draft: boolean) {
    // No Jira issue for the branch: offer to create the feature's task and this repo's subtask first.
    const fresh = await jiraBeforePrs(feature, [repo], props.jiraLevel, Boolean(props.jiraSite), props.jiraConcerts);
    if (!fresh) return;
    props.onJiraChanged();
    const now = (await api.getState()).features.find((x) => x.id === feature.id)?.repos.find((r) => r.name === repo.name) ?? repo;
    void askAgent(createPrMessage(now.name, now.branch, now.baseRef, draft, fresh.subtasks[repo.name] ?? fresh.task, props.prInstructions));
  }

  async function merge(method: MergeMethod) {
    if (!pr) return;
    const c = ghPr ? checksSummary(ghPr.checks) : { failed: 0, pending: 0 };
    const warn = c.failed ? `\n\n${c.failed} check(s) are failing.` : c.pending ? "\n\nSome checks are still running." : "";
    if (await askConfirm(`Merge ${repo.name} PR #${pr.number} into ${pr.base ?? "its base"} (${method})?${warn}`)) {
      localStorage.setItem("superconductor-merge-method", method);
      void act("Merging…", () => api.merge(feature.id, repo.name, method));
    }
  }

  /** Pull or merge the base; on conflicts nothing changed, and the agent can be asked to do it. */
  async function mergeLocally(what: "pull" | SyncWay) {
    const from = what === "pull" ? (b?.upstream ?? "the upstream") : repo.baseRef;
    // Rebasing commits that are already pushed rewrites them: say so, and push with lease after.
    const forcePush = what === "rebase" && Boolean(b?.upstream);
    if (
      forcePush &&
      !(await askConfirm(
        `Rebasing rewrites ${b?.aheadBase ?? "the"} commit(s) already pushed to ${b?.upstream}${live && pr ? ` (PR #${pr.number})` : ""}. Superconductor then pushes with --force-with-lease, which refuses if someone else has pushed to it meanwhile.\n\nRebase onto ${base}?`,
      ))
    )
      return;
    setBusy({ pull: "Pulling…", ff: `Fast-forwarding to ${base}…`, rebase: `Rebasing onto ${base}…`, merge: `Merging ${base}…` }[what]);
    const r = await (what === "pull" ? api.pull(feature.id, repo.name) : api.syncBase(feature.id, repo.name, what, forcePush));
    setBusy(null);
    refresh();
    props.onChanged();
    if (!r.ok) return void tell(r.error);
    const files = r.value.conflicts;
    const verb = what === "rebase" ? `Rebasing onto ${from}` : `Merging ${from}`;
    if (files.length && (await askConfirm(`${verb} conflicts in ${files.length} file(s), so nothing was changed:\n${files.join("\n")}\n\nAsk the agent to do it and resolve the conflicts?`))) {
      void askAgent(mergeConflictsMessage(repo.name, from, files, what === "rebase" ? "rebase" : "merge"));
    }
  }

  const b = status?.branch;
  const base = repo.baseRef.replace(/^origin\//, "");
  const ghPr = status?.available ? status.pr : null;
  // PR details from the overview when there, else the per-repo status.
  const pr = ov?.pr ?? (ghPr ? { ...ghPr, base: ghPr.baseRefName } : null);
  const live = Boolean(pr && (pr.state === "OPEN" || pr.state === "DRAFT"));
  const isDraft = pr ? pr.state === "DRAFT" || ("isDraft" in pr && pr.isDraft) : false;
  const failing = ov?.pr ? ov.pr.checks.state === "failing" : ghPr ? checksSummary(ghPr.checks).failed > 0 : false;
  const conflicts = pr?.mergeable === "CONFLICTING";
  // The failing checks, from whichever PR data is there.
  const failedChecks = ov?.pr ? ov.pr.checks.failed : ghPr ? ghPr.checks.filter((c) => c.state === "failure").map((c) => ({ name: c.name, ...(c.url ? { url: c.url } : {}) })) : [];
  const canPush = Boolean(b?.upstream && b.ahead > 0);
  // GitHub says CLEAN (or HAS_HOOKS) once required checks and reviews are done and nothing conflicts.
  const mergeState = ov?.pr?.mergeState;
  const cleared = mergeState === "CLEAN" || mergeState === "HAS_HOOKS";
  const notYet: Record<string, string> = {
    BLOCKED: "GitHub would not merge yet: a required review or check is missing.",
    BEHIND: `The branch must be brought up to date with ${repo.baseRef.replace(/^origin\//, "")} first.`,
    UNSTABLE: "Checks that are not required are failing; it can still be merged.",
    DRAFT: "Still a draft.",
    UNKNOWN: "GitHub is still working out whether it can be merged.",
  };
  // The method last used, if this repo allows it (some allow only merge commits).
  const method = pickMergeMethod(localStorage.getItem("superconductor-merge-method") as MergeMethod | null, ov?.pr?.mergeMethods);

  const local = b
    ? [
        b.uncommitted > 0 && `${b.uncommitted} uncommitted`,
        b.upstream ? b.ahead > 0 && `${b.ahead} to push` : b.ahead > 0 ? `${b.ahead} unpushed` : "",
        b.behind > 0 && `${b.behind} to pull`,
      ].filter(Boolean)
    : [];
  // Started from a tag into a branch other than the default: once its PR merged, that branch goes into the default.
  const tag = repo.fromTag;
  const defaultBranch = tag ? tag.defaultBase.replace(/^origin\//, "") : base;
  const supportBranch = tag && tag.target !== defaultBranch ? tag.target : null;
  const mergeBack = supportBranch && pr?.state === "MERGED" && !feature.archived && ov?.mergedBack === false
    ? { label: `Merge ${supportBranch} into ${defaultBranch}…`, run: () => void askAgent(mergeBackMessage(repo.name, supportBranch, defaultBranch, props.prInstructions)), title: `Ask the agent to open the PR that merges ${supportBranch} into ${defaultBranch}` }
    : null;
  // Behind the base: said on its own (not as changes), with the ways to catch up. Once merged, being
  // behind says nothing: the change is in it. Nor for a start from a tag into the default branch: it is behind on purpose.
  const sync = b && pr?.state !== "MERGED" && !feature.archived && !(tag && !supportBranch) ? syncWays(b) : null;
  const syncLabel = (w: SyncWay) => ({ ff: `Fast-forward to ${base}`, rebase: `Rebase onto ${base}`, merge: `Merge ${base} in` })[w];
  const syncItems: MenuItem[] = sync
    ? sync.ways.map((w, i) => ({
        label: `${syncLabel(w)}${i === 0 && sync.ways.length > 1 ? " (recommended)" : ""}${w === "rebase" && b?.upstream ? " + force-push" : ""}`,
        title: sync.why,
        onClick: () => void mergeLocally(w),
      }))
    : [];
  const behindChip = sync && b && (
    <MenuButton
      className="behind-chip"
      label={`↓ ${b.behindBase} behind ${base}`}
      title={`${base} has ${b.behindBase} commit(s) this branch does not have. That is not a change of this branch: catch up to see only its own changes and test against the newest ${base}.\n${sync.why}`}
      items={syncItems}
    />
  );

  // The one action that matters now.
  const primary: { label: string; run: () => void; ready?: boolean; title?: string } | null = feature.archived
    ? null
    : b && b.behind > 0
      ? { label: "Pull", run: () => void mergeLocally("pull") }
      : status?.available && !live && pr?.state !== "MERGED"
      ? { label: "Create PR", run: () => createPr(false) }
      : live && conflicts
          ? { label: "Resolve conflicts", run: () => ghPr && void askAgent(resolveConflictsMessage(repo.name, ghPr)) }
          : canPush
            ? { label: "Push", run: () => void act("Pushing…", () => api.push(feature.id, repo.name)) }
            : live && !isDraft && !conflicts
              ? {
                  label: cleared ? "✓ Merge" : mergeState === "BLOCKED" ? "Merge (blocked)" : "Merge",
                  run: () => void merge(method),
                  ready: cleared,
                  title: cleared ? `Cleared for merging: checks and reviews are done (${method})` : (mergeState && notYet[mergeState]) || undefined,
                }
              : mergeBack
                ? mergeBack
              : pr?.state === "MERGED" && ov?.strategy === "tag" && !ov.release?.[0]?.tags.length
                ? { label: "Tag release…", run: () => setTagging(true), title: "Merged, but no release has it yet: tag the next version on the base branch" }
                : sync
                  ? { label: syncLabel(sync.ways[0]), run: () => void mergeLocally(sync.ways[0]), title: sync.why }
                  : null;

  const items: MenuItem[] = feature.archived
    ? []
    : [
        ...(props.onChat ? [{ label: props.hasChat ? `${repo.name}'s chat` : "Break out a chat for this repo…", onClick: props.onChat }] : []),
        ...(status?.available && !live ? [{ label: "Create draft PR", onClick: () => createPr(true) }, { label: "Create PR", onClick: () => createPr(false) }] : []),
        ...(canPush ? [{ label: "Push", onClick: () => void act("Pushing…", () => api.push(feature.id, repo.name)) }] : []),
        ...(b && b.behind > 0 ? [{ label: `Pull ${b.behind} commit(s) from ${b.upstream}`, onClick: () => void mergeLocally("pull") }] : []),
        ...syncItems,
        ...(live && pr && failing ? [{ label: "Fix CI (ask the agent)", onClick: () => void askAgent(fixCiMessage([{ repo: repo.name, pr: pr.number, checks: failedChecks }])) }] : []),
        ...(live && ghPr && conflicts ? [{ label: "Ask the agent to resolve conflicts", onClick: () => void askAgent(resolveConflictsMessage(repo.name, ghPr)) }] : []),
        ...(live && !isDraft && !conflicts
          ? (ov?.pr?.mergeMethods?.length ? ov.pr.mergeMethods : (["squash", "merge", "rebase"] as MergeMethod[])).map((m) => ({ label: `Merge (${m === "merge" ? "merge commit" : m})`, onClick: () => void merge(m) }))
          : []),
        ...(mergeBack ? [{ label: mergeBack.label, onClick: mergeBack.run }] : []),
        ...(pr ? [{ label: `Open PR #${pr.number} on GitHub`, onClick: () => void api.openUrl(pr.url) }] : []),
        ...(ov?.strategy === "tag" ? [{ label: "Tag a release…", onClick: () => setTagging(true) }] : []),
        "separator" as const,
        // In a repo's own tab the open-in button sits in the tab row instead.
        ...(props.inline
          ? []
          : [
              ...apps.map((a) => ({ label: `Open in ${a.label}`, onClick: () => void api.openIn(a.id, repo.path).then((r) => !r.ok && void tell(r.error)) })),
              "separator" as const,
            ]),
        ...(b && !b.upstream ? [{ label: "Rename branch…", onClick: () => void renameBranch(feature, repo, refresh) }] : []),
        { label: "Drop from this feature…", onClick: () => setDropping(true) },
        ...(props.jiraLevel !== "off"
          ? props.subtask
            ? [{ label: `Unlink Jira ${props.subtask}`, onClick: () => void askConfirm(`Unlink ${props.subtask}?`).then((ok) => void (ok && act("Saving…", () => api.setRepoSubtask(feature.id, repo.name, null)))) }]
            : [
                { label: "Link a Jira subtask…", onClick: () => void linkSubtask(feature, repo, act) },
                ...(props.hasTask
                  ? [{ label: "Create the Jira subtask", onClick: () => void act("Creating subtask…", () => api.createSubtask(feature.id, repo.name)) }]
                  : []),
              ]
          : []),
      ];

  const chips = (
    <>
      {ov?.reported?.status && <AgentIcon status={ov.reported.status} at={ov.reported.at} text={ov.reported.text} />}
      {ov?.pr ? <PrChip pr={ov.pr} /> : ghPr && <PrLink pr={ghPr} />}
      {live && ov?.pr && !feature.archived && (
        <BlessChip
          pr={ov.pr}
          featureId={feature.id}
          onDone={() => {
            refresh();
            props.onChanged();
          }}
        />
      )}
      {live && ov?.pr && !feature.archived && (
        <CopilotIcon pr={ov.pr} busy={!!busy} onRequest={() => void act("Asking Copilot…", () => requestCopilot(feature.id, repo.name))} />
      )}
      {live && ov?.pr && fightOffered(ov.pr, feature) && (
        <button
          className="fight-icon link"
          disabled={!!busy}
          title="Fight Copilot and CI until a human can review: conflicts, failing CI and Copilot's comments are handled; the PR is marked ready, never merged"
          onClick={() => void act("Starting the fight…", () => api.startAutopilot(feature.id, undefined, { fight: true }))}
        >
          🥊
        </button>
      )}
      {live && ov?.pr && !feature.archived && (
        <HumanReviewIcon
          pr={ov.pr}
          busy={!!busy}
          featureId={feature.id}
          repo={repo.name}
          onDone={() => {
            refresh();
            props.onChanged();
          }}
        />
      )}
      {live && ov?.pr && !feature.archived && <SlackNudgeIcon pr={ov.pr} busy={!!busy} featureId={feature.id} repo={repo.name} />}
      {ov?.release && (
        <ReleaseChips
          release={ov.release}
          hide={otherComponents(ov)}
          keep={ov.components ?? []}
          live={[...new Set(relevantVersions(ov.running, ov.components).filter((v) => !v.preMerge).map((v) => v.env))]}
          onApprove={
            feature.archived
              ? undefined
              : (tags) => void api.openApproval(feature.id, repo.name, tags).then((r) => !r.ok && void tell(r.error))
          }
        />
      )}
      {(ov?.running || ov?.componentInfo) && <RunningChips feature={feature} ov={ov} onChanged={props.onChanged} />}
      {ov?.jira ? <JiraStatusChip j={ov.jira} site={props.jiraSite} /> : props.subtask && <JiraStatusChip j={{ key: props.subtask }} site={props.jiraSite} />}
    </>
  );
  const actions = (
    <span className="row" onClick={(e) => e.stopPropagation()}>
      {live && failing && pr && !feature.archived && (
        <button
          className="fix-ci"
          disabled={!!busy}
          title={`CI fails on PR #${pr.number}: ask ${props.chats.some((c) => c.repo === repo.name) ? `${repo.name}'s chat` : "the conductor"} to find out why and fix it`}
          onClick={() => void askAgent(fixCiMessage([{ repo: repo.name, pr: pr.number, checks: failedChecks }]))}
        >
          Fix CI
        </button>
      )}
      {props.jiraLevel !== "off" && !props.subtask && !feature.archived && (
        <JiraLinkBox
          id={typedJiraKeyId(feature.id, repo.name)}
          repo={repo.name}
          task={props.hasTask ? props.jiraKey : undefined}
          disabled={!!busy}
          onLink={(key) => act("Linking…", () => linkRepoJira(feature.id, repo.name, key))}
        />
      )}
      {primary && (
        <button className={primary.ready ? "primary merge-ready" : "primary"} onClick={primary.run} disabled={!!busy} title={primary.title}>
          {primary.label}
        </button>
      )}
      {items.length > 0 && <MenuButton label="⋯" title="More" align="right" items={items} />}
    </span>
  );
  const details = (
    <div className="repo-details">
      <div>
        <span className="muted">branch</span> <code>{repo.branch}</code> <span className="muted">from</span>{" "}
        {tag ? (
          <>
            <span className="muted">tag</span> <code>{tag.tag}</code> <span className="muted">into</span> <code>{tag.target}</code>
          </>
        ) : (
          <code>{repo.baseRef}</code>
        )}
        {b && (
          <span className="muted">
            {" "}
            · {b.upstream ? `pushed to ${b.upstream}` : "not pushed"}
            {b.ahead ? ` · ${b.ahead} commit(s) ahead` : ""}
            {b.uncommitted ? ` · ${b.uncommitted} uncommitted` : ""}
            {b.behind ? ` · ${b.behind} to pull` : ""}
            {b.behindBase && pr?.state !== "MERGED" ? ` · ${b.behindBase} behind ${repo.baseRef}` : ""}
          </span>
        )}
      </div>
      {supportBranch && pr?.state === "MERGED" && ov?.mergedBack !== undefined && (
        <div className={ov.mergedBack ? "muted" : ""}>
          {ov.mergedBack ? `✓ ${supportBranch} is merged into ${defaultBranch}` : `${supportBranch} is not merged into ${defaultBranch} yet: the feature stays until it is.`}
        </div>
      )}
      {ov?.reported && (
        <div>
          <span className="muted">last report ({ov.reported.at})</span> <StatusChip status={ov.reported.status!} /> {ov.reported.text}
        </div>
      )}
      {ov?.jira && "status" in ov.jira && (
        <div>
          <span className="muted">Jira</span> {ov.jira.key}: {ov.jira.summary} · {ov.jira.status}
          {ov.jira.assignee ? ` · ${ov.jira.assignee}` : ""}
        </div>
      )}
      {status && !status.available && <div className="muted">{status.reason}</div>}
      {ov?.pr && (
        <div>
          <a href="#" onClick={(e) => (e.preventDefault(), api.openUrl(ov.pr!.url))}>
            PR #{ov.pr.number}: {ov.pr.title}
          </a>
          <PrDetailsPanel
            pr={ov.pr}
            {...(live && !feature.archived
              ? {
                  fixBusy: !!busy,
                  fixTo: props.chats.some((c) => c.repo === repo.name) ? `${repo.name}'s chat` : "the conductor",
                  onFixCheck: (name: string) => void fixThis("Sending…", (chatId) => api.fixCheck(feature.id, repo.name, chatId, name)),
                  onFixThread: (url: string) => void fixThis("Sending…", (chatId) => api.sendPrThreads(feature.id, repo.name, chatId, [url])),
                }
              : {})}
          />
        </div>
      )}
    </div>
  );

  const dropDialog = dropping && (
    <DropRepoDialog
      f={feature}
      repo={repo}
      uncommitted={b?.uncommitted ?? 0}
      unpushed={b ? (b.upstream ? b.ahead : (b.aheadBase ?? 0)) : 0}
      pr={pr}
      onClose={() => setDropping(false)}
      onDropped={() => {
        setDropping(false);
        props.onChanged();
      }}
    />
  );
  const tagDialog = tagging && (
    <TagReleaseDialog
      f={feature}
      repo={repo.name}
      ov={ov}
      onClose={() => setTagging(false)}
      onDone={() => {
        refresh();
        props.onChanged();
      }}
    />
  );

  // In the repo's own tab row: no card and no name (the tab says it), details behind ⓘ.
  if (props.inline) {
    return (
      <span className="repo-inline">
        {tagDialog}
        {dropDialog}
        {chips}
        {!busy && behindChip}
        <span className="muted repo-local one-line">{busy ?? (error ? "status failed" : local.join(" · "))}</span>
        {actions}
        <span className="info-wrap">
          <button className={`icon${open ? " active" : ""}`} title="Branch, last report, PR details" onClick={() => setOpen(!open)}>
            ⓘ
          </button>
          {open && (
            <>
              <div className="popover-backdrop" onClick={() => setOpen(false)} />
              <div className="popover repo-popover">{details}</div>
            </>
          )}
        </span>
      </span>
    );
  }

  return (
    <div className={`repo-row${open ? " open" : ""}`}>
      {tagDialog}
      {dropDialog}
      <div className="repo-line" onClick={() => setOpen(!open)}>
        <span className="twisty">{open ? "▾" : "▸"}</span>
        {ov ? <HealthDot r={ov} /> : <span className={`dot setup-${repo.setup}`} title={`Setup: ${repo.setup}`} />}
        {props.onOpen ? (
          <button
            className="repo-name-cell repo-open"
            title={`Open ${repo.name}: files, changes, its chat and programs`}
            onClick={(e) => {
              e.stopPropagation();
              props.onOpen!();
            }}
          >
            {repoLabel(repo.name)}
          </button>
        ) : (
          <b className="repo-name-cell" title={repo.name}>{repoLabel(repo.name)}</b>
        )}
        {chips}
        {!busy && behindChip}
        <span className="muted repo-local one-line">{busy ?? (error ? "status failed" : local.join(" · "))}</span>
        {actions}
      </div>
      {open && details}
    </div>
  );
}

/** "🎼 shop_v1.114 · test ✓ · prod –": the first release carrying the merged PR, and which later stages have it. */
/** Copilot's verdicts the user has looked at and dismissed: per PR, the time of the review dismissed (a newer one shows). */
const DISMISSED = "superconductor-copilot-dismissed";
const dismissedReviews = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
function copilotDismissed(pr: { url: string; copilot?: { at: string } }): boolean {
  return Boolean(pr.copilot && dismissedReviews()[pr.url] === pr.copilot.at);
}
function dismissCopilot(pr: { url: string; copilot?: { at: string } }): void {
  if (!pr.copilot) return;
  localStorage.setItem(DISMISSED, JSON.stringify({ ...dismissedReviews(), [pr.url]: pr.copilot.at }));
}

/** Components of the repo this feature does not touch (their tags are not shown). */
/** The repo's components this feature does not track (none when all count): their tags are left out of the release chips. */
function otherComponents(ov: RepoOverview): string[] {
  if (!ov.components?.length) return [];
  const all = new Set([...(ov.running?.versions ?? []).map((v) => v.component), ...(ov.componentInfo?.all ?? []).map((c) => c.name)].filter(Boolean));
  return [...all].filter((c) => !ov.components!.includes(c));
}

function ReleaseChips({ release: all, hide = [], keep = [], live = [], onApprove }: { release: StageRelease[]; hide?: string[]; keep?: string[]; live?: string[]; onApprove?: (tags: string[]) => void }) {
  // Tags of components this feature does not touch (orders_v1.2 when only stock matters) are left out.
  // A tag of a tracked component stays, also a legacy one (301-1_PROD_v1.148 while 301-1 is tracked).
  const other = (tag: string) => !tagOfComponents(tag, keep) && tagOfComponents(tag, hide);
  // A stage with no tag that running.sh or the deployments report anyway: the ▶ chip says it (no "test –" beside "▶ test ✓").
  // A prod stage one approval away stays (its chip opens the approval).
  const release = all
    .map((r) => ({ ...r, tags: r.tags.filter((t) => !other(t)) }))
    .filter((r, i, rs) => i === 0 || r.tags.length > 0 || !live.includes(r.stage) || (Boolean(onApprove) && stageKind(r.stage) === "prod" && rs[i - 1].tags.length > 0));
  const [first, ...later] = release;
  if (!first) return null;
  const title = release.map((r) => `${r.stage}: ${r.tags.length ? r.tags.join(", ") : "not yet"}`).join("\n");
  return (
    <span className="release-chips" title={title}>
      <span className={`chip release${first.tags.length ? "" : " pending"}`}>{stageEmoji(first.stage)} {first.tags.length ? first.tags.join(", ") : `no ${first.stage} yet`}</span>
      {later.map((r, i) => {
        // A prod stage the release has not reached yet, while the stage before it has: approving is a click away.
        const before = i === 0 ? first : later[i - 1];
        const approvable = onApprove && !r.tags.length && before.tags.length > 0 && stageKind(r.stage) === "prod";
        return approvable ? (
          <button
            key={r.stage}
            className="chip stage pending approvable"
            title={`Not in ${r.stage} yet: open the deploy waiting for approval in GitHub Actions`}
            onClick={(e) => {
              e.stopPropagation();
              onApprove(release.flatMap((x) => x.tags));
            }}
          >
            {r.stage} – approve ↗
          </button>
        ) : (
          <span key={r.stage} className={`chip stage${r.tags.length ? " ok" : " pending"}`}>
            {r.stage} {r.tags.length ? "✓" : "–"}
          </span>
        );
      })}
    </span>
  );
}

function PrLink({ pr }: { pr: { number: number; url: string; title: string } }) {
  return (
    <a
      className="pr-chip"
      href="#"
      title={pr.title}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void api.openUrl(pr.url);
      }}
    >
      #{pr.number}
    </a>
  );
}

/** Asks Copilot to review; says why not when it did not. */
export async function requestCopilot(featureId: string, repo?: string): Promise<{ ok: boolean; error?: string }> {
  const r = await api.requestCopilotReview(featureId, repo);
  if (!r.ok) return r;
  const { requested, skipped, failed } = r.value;
  if (failed.length) return { ok: false, error: failed.map((f) => `${f.repo}: ${f.error}`).join("\n") };
  if (!requested.length && skipped.length && repo) return { ok: false, error: `Not asked: ${skipped.map((s) => s.why).join(", ")}.` };
  return { ok: true };
}

async function renameBranch(feature: Feature, repo: FeatureRepo, done: () => void) {
  const name = await askText({ title: `Rename ${repo.name}'s branch`, value: repo.branch, ok: "Rename" });
  if (!name || name === repo.branch) return;
  const r = await api.renameBranch(feature.id, repo.name, name);
  if (!r.ok) void tell(r.error);
  done();
}

async function linkSubtask(feature: Feature, repo: FeatureRepo, act: (label: string, fn: () => Promise<{ ok: boolean; error?: string }>) => Promise<unknown>) {
  const key = await askText({ title: `Link a Jira subtask to ${repo.name}`, label: "Its key or URL", placeholder: "e.g. ABC-1234", ok: "Link" });
  if (key) await act("Saving…", () => linkRepoJira(feature.id, repo.name, key));
}

/** Branch name with an edit button while it is unpushed. */
function BranchName(props: { feature: Feature; repo: FeatureRepo; canRename: boolean; onRenamed: () => void }) {
  const { feature, repo } = props;
  return (
    <span className="branch">
      <code>{repo.branch}</code>
      {props.canRename && !feature.archived && (
        <button
          className="link"
          title="Rename branch"
          onClick={async () => {
            const name = await askText({ title: `Rename ${repo.name}'s branch`, value: repo.branch, ok: "Rename" });
            if (!name || name === repo.branch) return;
            const r = await api.renameBranch(feature.id, repo.name, name);
            if (!r.ok) void tell(r.error);
            props.onRenamed();
          }}
        >
          ✎
        </button>
      )}
    </span>
  );
}

/** A Jira key as a link, with set/clear (and create, where offered). */
export function JiraChip(props: {
  label: string;
  jiraKey?: string;
  site?: string;
  onSet: (key: string | null) => void;
  onCreate?: () => void;
}) {
  const { jiraKey, site } = props;
  if (jiraKey) {
    return (
      <span className="jira-chip">
        <a
          href="#"
          title={`Open ${jiraKey} in Jira`}
          onClick={(e) => {
            e.preventDefault();
            if (site) void api.openUrl(`${site.replace(/\/+$/, "")}/browse/${jiraKey}`);
          }}
        >
          {jiraKey}
        </a>
        <button className="link" title={`Unlink this ${/jira/i.test(props.label) ? props.label : `Jira ${props.label}`}`} onClick={() => void askConfirm(`Unlink ${jiraKey}?`).then((ok) => void (ok && props.onSet(null)))}>
          ×
        </button>
      </span>
    );
  }
  return (
    <span className="jira-chip empty">
      <button
        className="link"
        onClick={async () => {
          const key = await askText({ title: `Link a ${/jira/i.test(props.label) ? props.label : `Jira ${props.label}`}`, label: "Its key or URL", placeholder: "e.g. ABC-1234", ok: "Link" });
          if (key) props.onSet(key);
        }}
      >
        + {props.label}
      </button>
      {props.onCreate && (
        <button className="link" onClick={props.onCreate}>
          create
        </button>
      )}
    </span>
  );
}

/**
 * What the repo's agent reported, as an icon, only where Superconductor cannot see
 * it otherwise: working (🧠), waiting for you, blocked, queued. ("ready",
 * "in-review" and "done" are what git and GitHub show already.)
 */
function AgentIcon({ status, at, text }: { status: RepoStatus; at: string; text: string }) {
  const icon = ({ working: "🧠", "needs-input": "✋", blocked: "⛔", queued: "⏸" } as Partial<Record<RepoStatus, string>>)[status];
  if (!icon) return null;
  return (
    <span className={`agent-icon st-${status}`} title={`The agent reported ${status} (${at}): ${text}`}>
      {icon}
    </span>
  );
}

/**
 * Copilot in one icon: 🤖 with its verdict (🟢 / 🟡 / 🔴 / 💬; a ↻ when there
 * are commits it has not seen), 🤖… while it reviews, 🤖↻ when it has not
 * reviewed the latest commit. A click shows the verdict (dismiss it, ask
 * again), or, with no verdict to show, asks for a review.
 */
function CopilotIcon({ pr, busy, onRequest }: { pr: PrDetails; busy: boolean; onRequest: () => void }) {
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  if (copilotPending(pr)) {
    return (
      <span className="copilot-icon" title="Copilot is reviewing">
        🤖…
      </span>
    );
  }
  const review = pr.copilot && !copilotDismissed(pr) ? pr.copilot : undefined;
  const wanted = copilotWanted(pr);
  if (!review && !wanted) return null;
  if (!review) {
    return (
      <button className="copilot-icon link" disabled={busy} title={`Ask GitHub Copilot to review PR #${pr.number}${pr.copilot ? " (it has not seen the latest commits)" : ""}`} onClick={onRequest}>
        🤖↻
      </button>
    );
  }
  const verdict = ({ approve: "🟢", comments: "🟡", changes: "🔴", reviewed: "💬" } as const)[review.verdict as "approve" | "comments" | "changes" | "reviewed"];
  return (
    <span className="info-wrap">
      <button className={`copilot-icon link v-${review.verdict}`} title={`Copilot: ${review.summary}${review.current ? "" : " (on an older commit)"}`} onClick={() => setOpen(!open)}>
        🤖{verdict}
        {review.current ? "" : "↻"}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover copilot-popover">
            <div>
              <b>
                Copilot {verdict} {review.summary}
              </b>
            </div>
            <div className="muted small">
              {review.at.slice(0, 16).replace("T", " ")}
              {review.current ? ", on the latest commit" : ", on an older commit: newer commits are not reviewed"}
            </div>
            <div className="row">
              <button className="link" onClick={() => void api.openUrl(pr.url)}>
                Open the PR ↗
              </button>
              <span className="spacer" />
              {review.verdict !== "approve" && (
                <button
                  onClick={() => {
                    dismissCopilot(pr);
                    setOpen(false);
                    setTick((t) => t + 1);
                  }}
                  title="I have looked at it: hide this verdict (a newer Copilot review shows again)"
                >
                  Dismiss
                </button>
              )}
              {wanted && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setOpen(false);
                    onRequest();
                  }}
                >
                  Review again
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </span>
  );
}

const NO_HUMAN: NonNullable<PrDetails["human"]> = { state: "none", current: true, requested: [], people: [], reviewers: [] };

const reviewerLabel = (e: ReviewerEntity) => (e.kind === "user" ? `@${e.login}` : `👥 ${e.name ?? e.slug}`);

/**
 * The people's side of a PR in one icon, beside Copilot's: 👤🔴 changes asked,
 * 👤🟢 approved, 👤💬 commented (a ↻ when that was on an older commit), 👤💤 asked
 * and not reviewed yet, 👤❓ nobody asked. A click opens whom to ask.
 */
function HumanReviewIcon({ pr, busy, featureId, repo, onDone }: { pr: PrDetails; busy: boolean; featureId: string; repo: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const h = pr.human ?? NO_HUMAN;
  const decided = humanDecided(h);
  return (
    <span className="info-wrap">
      <button className={`human-icon link v-${h.state}`} disabled={busy} title={`${humanSummary(h)}. Click to ask someone to review.`} onClick={() => setOpen(!open)}>
        👤{HUMAN_GLYPH[h.state]}
        {decided && !h.current ? "↻" : ""}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <ReviewerWizard
            pr={pr}
            featureId={featureId}
            repo={repo}
            onClose={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              onDone();
            }}
          />
        </>
      )}
    </span>
  );
}

/** Whom to ask to review: the repo's recent ones, GitHub's suggestions, and a search; then ask them. */
function ReviewerWizard({ pr, featureId, repo, onClose, onDone }: { pr: PrDetails; featureId: string; repo: string; onClose: () => void; onDone: () => void }) {
  const h = pr.human ?? NO_HUMAN;
  const [lists, setLists] = useState<{ recent: ReviewerEntity[]; suggested: ReviewerEntity[]; requested: ReviewerEntity[] } | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<ReviewerEntity[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Map<string, ReviewerEntity>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // The orchestra's Slack (null: none), and whom to tell there once they are asked.
  const [slack, setSlack] = useState<SlackReviewInfo | null>(null);
  const [asked, setAsked] = useState<ReviewerEntity[] | null>(null);

  useEffect(() => {
    let live = true;
    void api.slackReviewInfo(featureId).then((r) => live && r.ok && setSlack(r.value));
    void api.reviewerSuggestions(featureId, repo, pr.number).then((r) => {
      if (!live) return;
      if (r.ok) setLists(r.value);
      else {
        setLists({ recent: [], suggested: [], requested: [] });
        setError(r.error);
      }
    });
    return () => {
      live = false;
    };
  }, [featureId, repo, pr.number]);

  // Searches once typing pauses (300 ms); an answer to older text is dropped.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setFound(null);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void api.searchReviewers(featureId, repo, text).then((r) => {
        if (!live) return;
        setSearching(false);
        if (r.ok) setFound(r.value);
        else setError(r.error);
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, featureId, repo]);

  const already = new Set((lists?.requested ?? []).map(reviewerKey));
  const toggle = (e: ReviewerEntity) =>
    setPicked((m) => {
      const next = new Map(m);
      const k = reviewerKey(e);
      if (next.has(k)) next.delete(k);
      else next.set(k, e);
      return next;
    });
  const chips = (list: ReviewerEntity[], empty: string) =>
    list.length ? (
      <div className="reviewer-chips">
        {list.map((e) => {
          const k = reviewerKey(e);
          const isAsked = already.has(k);
          // GitHub does not let a PR's author review it.
          const author = e.kind === "user" && e.login.toLowerCase() === pr.author.toLowerCase();
          const why = isAsked ? `${e.name ?? reviewerLabel(e)} is asked already` : author ? "The PR's author cannot review it" : e.name;
          return (
            <label key={k} className={`reviewer-chip${picked.has(k) ? " on" : ""}${isAsked || author ? " asked" : ""}`} title={why ?? undefined}>
              <input type="checkbox" checked={picked.has(k)} disabled={isAsked || author} onChange={() => toggle(e)} />
              {reviewerLabel(e)}
              {isAsked ? " ✓" : author ? " (author)" : ""}
            </label>
          );
        })}
      </div>
    ) : (
      <div className="muted small">{empty}</div>
    );

  async function request() {
    setSending(true);
    setError(null);
    const r = await api.requestReviewers(featureId, repo, pr.number, [...picked.values()]);
    setSending(false);
    if (!r.ok) return setError(r.error);
    if (slack) setAsked([...picked.values()]);
    else onDone();
  }

  if (asked && slack)
    return (
      <div className="popover human-popover" onClick={(e) => e.stopPropagation()}>
        <div>
          <b>✓ Asked {asked.map(reviewerLabel).join(", ")} to review.</b>
        </div>
        <SlackNotify featureId={featureId} repo={repo} pr={pr} who={asked} info={slack} onDone={onDone} />
      </div>
    );

  const who = (state: string) => h.reviewers.filter((r) => r.state === state);
  return (
    <div className="popover human-popover" onClick={(e) => e.stopPropagation()}>
      <div>
        <b>
          👤{HUMAN_GLYPH[h.state]} {humanSummary(h)}
        </b>
      </div>
      {h.reviewers.length > 0 && (
        <div className="muted small">
          {[
            ["APPROVED", "approved"],
            ["CHANGES_REQUESTED", "asked for changes"],
            ["COMMENTED", "commented"],
          ]
            .filter(([s]) => who(s).length)
            .map(([s, said]) => `${who(s).map((r) => `${r.login}${r.current ? "" : " ↻"}`).join(", ")} ${said}`)
            .join("; ")}
        </div>
      )}
      <div className="row">
        <button className="link" onClick={() => void api.openUrl(pr.url)}>
          Open the PR ↗
        </button>
      </div>
      <h4>Recent</h4>
      {lists ? chips(lists.recent, "Nobody asked from here yet.") : <div className="muted small">Loading…</div>}
      <h4>Suggested by GitHub</h4>
      {lists ? chips(lists.suggested, "No suggestions.") : <div className="muted small">Loading…</div>}
      <h4>Search</h4>
      <input className="reviewer-search" value={query} placeholder="A person or a team…" autoFocus onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onClose()} />
      {searching ? <div className="muted small">Searching…</div> : found && chips(found, "No one found.")}
      {error && <div className="human-error small">{error}</div>}
      <div className="row">
        <span className="muted small">{picked.size ? [...picked.values()].map(reviewerLabel).join(", ") : "Pick whom to ask."}</span>
        <span className="spacer" />
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!picked.size || sending} onClick={() => void request()}>
          {sending ? "Asking…" : slack ? "Request review…" : "Request review"}
        </button>
      </div>
    </div>
  );
}

/**
 * A repo with no Jira issue of its own: type its key (or paste its URL) and
 * press Enter. Right in the status line, next to the main action, because a
 * PR wants its key.
 */
function JiraLinkBox({ id, repo, task, disabled, onLink }: { id: string; repo: string; task?: string; disabled: boolean; onLink: (key: string) => Promise<boolean> }) {
  const [key, setKeyState] = useState(() => typedJiraKeys.get(id) ?? "");
  // Kept outside too: Create PR links a key that was typed but not entered.
  const setKey = (v: string) => {
    setKeyState(v);
    if (v.trim()) typedJiraKeys.set(id, v);
    else typedJiraKeys.delete(id);
  };
  const link = async () => {
    if (key.trim() && (await onLink(key.trim()))) setKey("");
  };
  return (
    <input
      className="jira-link-box"
      value={key}
      disabled={disabled}
      placeholder={task ? "Jira subtask" : "Jira key"}
      title={`Link ${repo} to its Jira issue: type its key (ABC-123) or paste its URL, then Enter.${task ? ` Until then it goes by the feature's task, ${task}.` : ""}`}
      onChange={(e) => setKey(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") void link();
        if (e.key === "Escape") setKey("");
      }}
    />
  );
}
