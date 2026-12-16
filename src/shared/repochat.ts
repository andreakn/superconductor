// A repo's Chat tab: the feature's central chat (the conductor) beside the repo's own chats.

type RepoChat = { repo?: string };

/** The feature's central chat: its first chat without a repo. */
export const centralChat = <C extends RepoChat>(chats: C[]): C | undefined => chats.find((c) => !c.repo);

/** The tabs of a repo's Chat tab: the central chat first (when there is one), then the repo's own chats. */
export function repoChatTabs<C extends RepoChat>(chats: C[], repo: string): C[] {
  const central = centralChat(chats);
  return [...(central ? [central] : []), ...chats.filter((c) => c.repo === repo)];
}

/** The chat a repo's Chat tab opens on: the repo's own chat when it has one, else the central chat. */
export function defaultRepoChat<C extends RepoChat>(chats: C[], repo: string): C | undefined {
  return chats.find((c) => c.repo === repo) ?? centralChat(chats);
}

/** What "check again" asks a repo's chat when its last report (blocked, needs-input) may be stale: look at the facts, then report afresh. */
export function checkAgainMessage(repo: string, status: string, text: string): string {
  const first = text.split("\n")[0].slice(0, 200);
  return `Your last status report for ${repo} was "${status}": ${first}\nPlease check again whether that still holds (is the package published, the PR open, the CI green?). Then report your current status with ReportStatus (working, ready, in-review, done, or blocked/needs-input with the reason that holds now), whatever it is, so the feature's overview is up to date.`;
}
