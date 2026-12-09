// When a repo gets its own Jira subtask. Subtasks are made as PRs are opened, not when a repo joins
// a feature: a repo that is dropped (or never ships) leaves no empty subtask behind.
import { type CurrentPlatform, type FeatureJira, type FeatureRepo, type FeatureSize, type JiraLevel, sizeOf } from "./types.ts";

type Shape = { repos: readonly unknown[]; size?: FeatureSize; platforms?: unknown[]; platform?: Pick<CurrentPlatform, "ownSubtasks"> };

/** More than one repo, or a movement that asked for subtasks of its own: the task alone is not enough. */
const taskNotEnough = (f: Shape) => f.repos.length > 1 || Boolean(f.platform?.ownSubtasks);

/**
 * Whether the feature's repos get subtasks under its task at all: with a task, Jira on, and more than
 * one repo (with only one, the task is that repo's issue: its branch carries its key), or a movement
 * that asked for its own. A sketch is too small to track unless Jira is required.
 */
export function prsGetSubtasks(f: Shape, jira: FeatureJira, level: JiraLevel): boolean {
  return Boolean(jira.task) && level !== "off" && taskNotEnough(f) && (sizeOf(f) !== "sketch" || level === "required");
}

/**
 * The repos among `repos` without their own Jira key that should get a subtask. A feature with a
 * task and only one repo needs none: the task is that repo's issue (its branch carries its key).
 */
export function reposNeedingSubtasks<R extends Pick<FeatureRepo, "name">>(f: Shape, repos: R[], jira: FeatureJira): R[] {
  if (jira.task && !taskNotEnough(f)) return [];
  return repos.filter((r) => !jira.subtasks[r.name]);
}
