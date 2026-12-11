// The × on a repo's tab: a repo with nothing in it yet (no change against its base, no PR) can be
// removed from the feature in one click (after "are you sure?"). Pure, so it can be tested.
import type { WorkspaceChanges } from "../../shared/diff.ts";

export type QuickDropFacts = {
  /** The repo's changes against its base; undefined until the first load. */
  changes: WorkspaceChanges | undefined;
  /** Why loading its changes failed, if it did. */
  error?: string;
  /** Its PR, if it has one (a PR is a piece of work even with an empty diff). */
  pr?: unknown;
  archived?: boolean;
  /** The repo's overview, and so its PR, has loaded at least once (until then `pr` is unknown, not absent). */
  overviewLoaded: boolean;
  /** One of its chats is working or waiting for the user (the backend refuses the drop then). */
  busyChat: boolean;
};

/**
 * True when the repo has no changes: its diff has loaded without error and has no file (any commit on
 * the branch, uncommitted edit or untracked file counts), its PR state has loaded and it has no PR, the
 * feature is not archived and none of its chats is busy.
 */
export function canQuickDrop(x: QuickDropFacts): boolean {
  return Boolean(x.changes) && !x.error && x.changes!.files.length === 0 && x.overviewLoaded && !x.pr && !x.archived && !x.busyChat;
}
