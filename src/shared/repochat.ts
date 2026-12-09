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
