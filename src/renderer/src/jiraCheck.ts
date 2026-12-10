// Before PRs are opened: their branches should have Jira issues (Jira automation follows
// the key in the branch name). This is where a repo's subtask is made: when the
// feature has a task, the repos going out get theirs now, without asking (a repo
// that never ships gets none). Without a task, the user is asked whether to
// create one (or link an existing one). A one-repo feature with a task needs no
// subtask: the task is its repo's issue.
import { parseKeyLike } from "../../shared/jirakey.ts";
import { type Feature, type FeatureJira, type FeatureRepo, type JiraAlignment, type JiraConcert, type JiraLevel, sizeOf } from "../../shared/types.ts";
import { alignmentLines } from "./JiraTab.tsx";
import { askChoice, tell } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";
import { reposNeedingSubtasks } from "../../shared/subtaskNeed.ts";

const api = window.superconductor;

/**
 * Keys typed into a repo's Jira box but not linked yet (no Enter), by "<feature id>/<repo>".
 * Create PR takes them as linked: the user clicked it with the key right there.
 */
export const typedJiraKeys = new Map<string, string>();
export const typedJiraKeyId = (featureId: string, repo: string) => `${featureId}/${repo}`;

/** The feature's Jira as it is after asking (null: cancelled). Without Jira, or when it is off, as it was. */
export async function jiraBeforePrs(f: Feature, repos: FeatureRepo[], level: JiraLevel, connected: boolean, concerts: JiraConcert[] = []): Promise<FeatureJira | null> {
  let jira = await api.featureJira(f.id);
  // A key typed into a repo's Jira box but not entered yet: link it now.
  let linked = false;
  for (const r of repos) {
    const id = typedJiraKeyId(f.id, r.name);
    const key = parseKeyLike(typedJiraKeys.get(id) ?? "");
    if (!key || jira.subtasks[r.name]) continue;
    const res = await api.setRepoSubtask(f.id, r.name, key);
    if (!res.ok) {
      void tell(res.error);
      return null;
    }
    typedJiraKeys.delete(id);
    tellAlignment(res.value);
    linked = true;
  }
  if (linked) jira = await api.featureJira(f.id);
  // A sketch is too small to track: no Jira prompt unless Jira is required.
  if (level === "off" || !connected || !repos.length || (sizeOf(f) === "sketch" && level !== "required")) return jira;
  // Every repo going out has its own key (linked by hand, or a subtask), or is the feature's only repo
  // and has its task: its PR uses that key.
  const without = reposNeedingSubtasks(f, repos, jira);
  if (!without.length) return jira;
  const names = without.map((r) => repoLabel(r.name)).join(", ");

  if (!jira.task) {
    const skip = level === "required" ? [] : [{ id: "skip", label: "Open without Jira" }];
    const linked = repos.filter((r) => jira.subtasks[r.name]).map((r) => `${repoLabel(r.name)} (${jira.subtasks[r.name]})`);
    const c = await askChoice({
      title: "No Jira task for this feature",
      body: `${linked.length ? `${names} would have no Jira issue; ${linked.join(", ")} keep${linked.length === 1 ? "s" : ""} ${linked.length === 1 ? "its" : "their"} own. ` : `The PR${repos.length === 1 ? "" : "s"} would have no Jira issue. `}Create a task for the feature${f.repos.length > 1 ? `, and a subtask under it for ${names}` : ""}? ${f.repos.length > 1 ? "Their keys go into the branches" : "Its key goes into the branch"} if not pushed yet. Other repos get their subtasks when their PRs are opened.`,
      input: { label: "Summary of the new task, or the key of an existing one", value: f.title ?? "", placeholder: "What the feature does, or ABC-123" },
      ...(concerts.length ? { select: concertSelect(concerts, f.jiraConcert) } : {}),
      buttons: [{ id: "cancel", label: "Cancel" }, ...skip, { id: "create", label: f.repos.length > 1 ? "Create task and subtasks" : "Create the task", primary: true }],
    });
    if (!c || c.id === "cancel") return null;
    if (c.id === "skip") return jira;
    const key = parseKeyLike(c.value);
    if (c.picked !== undefined && c.picked !== (f.jiraConcert ?? "")) {
      const set = await api.setFeatureConcert(f.id, c.picked || null);
      if (!set.ok) {
        void tell(set.error);
        return null;
      }
    }
    const task = key ? await taskKeyFor(key, f.title ?? "", f.line, f.jiraConcert) : null;
    if (key && !task) return null;
    const r = task ? await api.setFeatureTask(f.id, task) : await api.createFeatureTask(f.id, c.value.trim());
    if (!r.ok) {
      void tell(r.error);
      return null;
    }
    tellAlignment(r.value);
    return subtasksNow(f, without);
  }

  // The feature has its task: the repos going out get their subtasks now, with their PRs (not when they joined).
  return subtasksNow(f, without);
}

/** Subtasks for these repos, made as their PRs are about to open (one that cannot be made is said, and the PR uses the task). */
async function subtasksNow(f: Feature, repos: FeatureRepo[]): Promise<FeatureJira | null> {
  const r = await api.subtasksForPrs(f.id, repos.map((x) => x.name));
  if (!r.ok) {
    void tell(r.error);
    return null;
  }
  tellAlignment(r.value);
  return api.featureJira(f.id);
}

/**
 * The key to link as a feature's task, given the one the user typed. An epic is checked first: its
 * repos' subtasks would go straight under it, so a story under it is offered (made in Jira, `summary`
 * suggested) and linked instead; the epic itself stays one click away. null: cancelled. When Jira cannot
 * be asked, the key as it was.
 */
export async function taskKeyFor(key: string, summary: string, line?: string, concert?: string): Promise<string | null> {
  const issue = await api.jiraIssue(key, line);
  if (!issue.ok || !issue.value.epic) return key;
  const epic = issue.value;
  const c = await askChoice({
    title: `${epic.key} is ${/^[aeiou]/i.test(epic.type) ? "an" : "a"} ${epic.type || "epic"}`,
    body: `"${epic.summary}" is ${/^[aeiou]/i.test(epic.type) ? "an" : "a"} ${(epic.type || "epic").toLowerCase()}, not a story or task. Linked to it, the feature's repos would get their subtasks straight under the ${(epic.type || "epic").toLowerCase()}, which is odd. You probably want a story under ${epic.key} for this feature: create one and link that instead?`,
    input: { label: `Summary of the new story under ${epic.key}`, value: summary, placeholder: "What the feature does" },
    buttons: [
      { id: "cancel", label: "Cancel" },
      { id: "epic", label: `Link ${epic.key} anyway` },
      { id: "story", label: "Create the story", primary: true },
    ],
  });
  if (!c || c.id === "cancel") return null;
  if (c.id === "epic") return key;
  const made = await api.createJiraStory(epic.key, c.value.trim() || summary, line, concert);
  if (!made.ok) {
    void tell(made.error);
    return null;
  }
  if (made.value.warning) void tell(made.value.warning);
  return made.value.key;
}

/** A choice of the orchestra's concerts (or none), for a new task and its subtasks to match. */
export function concertSelect(concerts: JiraConcert[], current?: string) {
  return {
    label: "Concert: the Jira filter or board new tasks and subtasks are made to match",
    value: current && concerts.some((c) => c.name === current) ? current : "",
    options: [{ value: "", label: "None" }, ...concerts.map((c) => ({ value: c.name, label: c.name }))],
  };
}

/** Links a repo's own Jira issue; its key goes into the branch names (what happened is said). */
export async function linkRepoJira(featureId: string, repo: string, key: string) {
  const r = await api.setRepoSubtask(featureId, repo, key);
  if (r.ok) tellAlignment(r.value);
  return r;
}

/** What a Jira change did to branches that were pushed, taken over or refused (unpushed renames go unsaid). */
export function tellAlignment(a: JiraAlignment) {
  const lines = alignmentLines({ ...a, created: [], renamed: [] });
  if (lines.length) void tell(lines.join("\n"));
}
