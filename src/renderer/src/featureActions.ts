// A feature's header actions, once for the desktop's FeatureView and Offstage's phone layout (phone/PhoneFeature.tsx):
// ✈ Autopilot and 🥊 Fight, Create PRs, Merge PRs, Fix CI. When each is offered is decided in shared/github.ts and
// shared/autopilot.ts; how it is drawn is the view's own.
import { useState } from "react";
import { autopilotStage, featureAutopilotAllowed } from "../../shared/autopilot.ts";
import type { Chat } from "../../shared/chat.ts";
import { allCanCreatePr, allCanMerge, createPrsMessage, type FeatureRepoPr, fixCiMessage, type MergeMethod, pickMergeMethod, prsToCreate } from "../../shared/github.ts";
import { lineConfig } from "../../shared/lines.ts";
import type { ConfigView, Feature, FeatureOverview } from "../../shared/types.ts";
import { activityOf } from "./activity.ts";
import { askConfirm, tell } from "./Dialog.tsx";
import { jiraBeforePrs } from "./jiraCheck.ts";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;

/** A feature's repos as the PR buttons and the ✈️ menu see them (shared/github.ts FeatureRepoPr), from its overview. */
export function prReposOf(f: Feature, ov: FeatureOverview | null | undefined): FeatureRepoPr[] {
  return f.repos.map((r) => {
    const o = ov?.repos.find((x) => x.name === r.name);
    return { name: r.name, pr: o?.pr, ...(o?.local ? { local: o.local } : {}) };
  });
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

/** 🥊 Fight: the PRs to the agent until a human can review them (marked ready, never merged). */
export const startFight = (featureId: string) => api.startAutopilot(featureId, undefined, { fight: true });

export function useFeatureActions(p: {
  feature: Feature;
  /** The feature's chats (not its repos' lessons chats). */
  chats: Chat[];
  config: ConfigView;
  ov: FeatureOverview | null;
  reload: () => void;
  /** What a repo's agent reported last (its log), when the view reads it itself; else as the overview has it. */
  reported?: (repo: string) => string | undefined;
  /** Shows the chat a message went to. */
  openChat: (id: string) => void;
  /** The feature's Jira may have changed (issues made for its PRs). */
  onJiraChanged?: () => void;
}) {
  const { feature: f, chats, config, ov } = p;
  const own = lineConfig(config, f.line);
  const level = own.jira?.level ?? "off";
  const concerts = level !== "off" ? (own.jira?.concerts ?? []) : [];

  /** The feature's central chat (made when there is none), or null after saying why not. */
  const centralChat = async (): Promise<Chat | null> => {
    const chat = chats.filter((c) => !c.repo).at(-1);
    if (chat) return chat;
    const made = await api.createChat(f.id);
    if (made.ok) return made.value;
    void tell(made.error);
    return null;
  };

  // Repos on GitHub with work and no PR yet (none, or only a closed one): what "Create PRs" covers.
  const prReady = f.repos.filter((r) => {
    const o = ov?.repos.find((x) => x.name === r.name);
    const changes = Boolean(o?.local && (o.local.uncommitted > 0 || o.local.aheadBase > 0));
    // pr: null = on GitHub without a PR; undefined = not on GitHub (or not known yet).
    return changes && (o?.pr === null || o?.pr?.state === "CLOSED");
  });
  // Feature-level PR buttons: when every repo can create a PR (or every one without a PR reported ready),
  // and when every PR still to merge is cleared (shared/github.ts).
  const prRepos = prReposOf(f, ov);
  const canCreateAll = allCanCreatePr(prRepos);
  const toCreateNames = prsToCreate(prRepos.map((r) => ({ ...r, reported: p.reported ? p.reported(r.name) : ov?.repos.find((x) => x.name === r.name)?.reported?.status })));
  const toCreate = toCreateNames ? f.repos.filter((r) => toCreateNames.includes(r.name)) : null;
  const canMergeAll = f.archived ? null : allCanMerge(prRepos);
  const [merging, setMerging] = useState(false);
  /** Merges every cleared PR, one after the other, each with its repo's merge method (the last one used, where allowed). `sure`: it was confirmed already (on the Stream Deck). */
  const mergeAll = async (names: string[], sure = false) => {
    const preferred = localStorage.getItem("superconductor-merge-method") as MergeMethod | null;
    const plan = names.map((n) => {
      const pr = prRepos.find((r) => r.name === n)!.pr!;
      return { repo: n, pr: pr.number, method: pickMergeMethod(preferred, pr.mergeMethods) };
    });
    if (!sure && !(await askConfirm(`Merge ${plan.length} PRs?\n\n${plan.map((p) => `${repoLabel(p.repo)} #${p.pr} (${p.method})`).join("\n")}`))) return;
    setMerging(true);
    const failed: string[] = [];
    for (const p of plan) {
      const r = await api.merge(f.id, p.repo, p.method);
      if (!r.ok) failed.push(`${repoLabel(p.repo)} #${p.pr}: ${r.error}`);
    }
    setMerging(false);
    p.reload();
    if (failed.length) void tell(`Merged ${plan.length - failed.length} of ${plan.length}. Not merged:\n${failed.join("\n")}`);
  };
  // Repos whose PR fails CI: what the header's "Fix CI" covers.
  const failingCi = (ov?.repos ?? []).filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && r.pr.checks.state === "failing");
  /** One message to the feature's chat: find out why CI fails in each, fix it (or re-run what is flaky). */
  const fixCi = async () => {
    const chat = await centralChat();
    if (!chat) return;
    const r = await api.send(chat.id, fixCiMessage(failingCi.map((x) => ({ repo: x.name, pr: x.pr!.number, checks: x.pr!.checks.failed }))));
    if (!r.ok) return void tell(r.error);
    p.openChat(chat.id);
  };
  // Autopilot may be offered when every repo in the feature allows it (its own setting, else its orchestra's), or
  // every repo took over a PR by one of its autopilot customers (✈ Autopilot from an approved audition).
  const canAutopilot = featureAutopilotAllowed(f.repos, config.repos ?? [], config.lines, f.line, config.autopilotCustomers);
  // Beside Create PRs it asks for them right away; at other stages it takes the feature on from where it stands.
  // A fighting feature (🥊) may still go on full autopilot: its goal becomes merging.
  const fighting = f.autopilot?.goal === "review";
  const stage = !f.archived && (!f.autopilot || fighting) && canAutopilot && !toCreate && ov ? autopilotStage(prRepos, Boolean(activityOf(chats.map((c) => c.id)).running)) : null;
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
    p.onJiraChanged?.();
    const keyOf = (repo: string) => fresh.subtasks[repo] ?? fresh.task;
    // Branches may have been renamed to carry their keys.
    const now = (await api.getState()).features.find((x) => x.id === f.id) ?? f;
    const repos = picked.map((r) => now.repos.find((x) => x.name === r.name) ?? r);
    const chat = await centralChat();
    if (!chat) return;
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
    p.openChat(chat.id);
  };
  const autoStart = toCreate && !f.archived && !f.autopilot && canAutopilot
    ? { label: "✈ Autopilot", title: "Create the PRs, then take them all the way: resolve conflicts, answer Copilot's and reviewers' comments, fix CI, and merge once every PR is cleared. It hands control back only if it gets stuck", onClick: () => void createPrs(false, toCreate, true) }
    : takeOff || undefined;
  return { prRepos, prReady, canCreateAll, toCreate, createPrs, canMergeAll, merging, mergeAll, failingCi, fixCi, canAutopilot, fighting, autoStart };
}
