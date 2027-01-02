// What a peer on the radio station may call, and which version of that protocol this build speaks.
// A peer is shown with "update needed" when its version differs (the calls would not match).

/** Version of the radio protocol's calls and events (stage 2: generic invoke, events, version). */
export const REMOTE_API_VERSION = 2;

/**
 * The ONLY channels a remote caller (a radio peer, Offstage's phone and desktop layouts) may invoke: an allow-list.
 * Everything else is refused, so a channel added to the window later is local until it is listed here (and given a
 * schema in remote-schemas.ts). Left out on purpose: terminals (term:*), opening things on this machine (shell:*,
 * apps:*, artifacts:open, pickers, linernotes:openFolder), this instance's own controls (radio:*, remote:*,
 * spotify:*, halls:*, speech:* (its microphone and models), app:update, app:updateWhenIdle, azure:login), reading or probing this machine's disk
 * (config:checkRepo, config:scanRepos, config:previewLocalFiles, config:repoRules, conductor:import) and settings
 * (config:save sets the bash path and repo scripts: remote code execution; config:setJiraToken; localLlm:test sends
 * a key to any URL; acp:test starts a program). See docs/DECISIONS.md.
 */
const REMOTE_ALLOWED_LIST = [
  "state:get",
  "state:archivedVisits",
  "sidebar:save",
  "todolist:get", "todolist:save", "todolist:toChat",
  "worklog:get",
  "config:get", "config:setFavouriteYear",
  "song:trivia", "song:extract", "song:preview", "song:spotify",
  "jira:test", "jira:issue", "jira:mine", "jira:feature", "jira:transitions", "jira:setStatus", "jira:giveBack", "jira:setTask", "jira:planTaskChange", "jira:applyTaskChange", "jira:previewRekey", "jira:planning", "jira:planningCurrent", "jira:setSubtask", "jira:createStory", "jira:createTask", "jira:setConcert", "jira:align", "jira:subtasksForPrs", "jira:createSubtask",
  "feature:details", "feature:updateBlurb", "feature:components", "feature:addable", "feature:scripts", "feature:create", "feature:link", "feature:unlink", "feature:setRepoModel", "feature:addRepo", "feature:dropRepo", "feature:setRevisions", "feature:setQuotaResumes", "feature:snooze", "feature:resumeQuotaNow", "feature:startAutopilot", "feature:bless", "feature:stopAutopilot", "feature:greenlightAutopilot", "feature:setAutoSteps", "feature:archive", "feature:retirePlan", "feature:retire", "feature:restore", "feature:fork", "feature:setupLog", "feature:overview", "feature:copyLocalFiles", "feature:syncLocalFiles", "feature:localFilePair",
  "overlaps:get",
  "standalone:create", "standalone:promote",
  "release:plan", "release:tag",
  "github:approval", "github:copilotReview", "github:reviewerSuggestions", "github:searchReviewers", "github:requestReviewers", "github:status", "github:push", "github:pull", "github:syncBase", "github:merge", "github:rename",
  "slack:reviewInfo", "slack:searchPeople", "slack:linkPerson", "slack:send", "slack:nudge",
  "wishes:list", "wishes:me", "wishes:repos", "wishes:create",
  "tuning:overview", "tuning:tuneUp", "tuning:mute",
  "auditions:overview", "auditions:autopilot", "auditions:postpone", "auditions:start", "auditions:edit", "auditions:post", "auditions:discard",
  "automations:overview", "automations:save", "automations:remove", "automations:run", "automations:dismissError", "automations:approve", "automations:revise", "automations:discard", "automations:archive",
  "commissions:status",
  "supervisor:runs", "supervisor:takeOver", "supervisor:release", "supervisor:answer", "supervisor:answerFromChat", "supervisor:acceptRisk", "supervisor:rejectShadow", "supervisor:verdictStats", "supervisor:pauseAll", "supervisor:setEnabled",
  "features:usage", "usage:summary",
  "repo:starts",
  "linernotes:rebuild", "linernotes:info", "linernotes:ofArchived",
  "archived:list", "archived:chat", "archived:docs", "archived:continue",
  "platform:next", "platform:supersede",
  "app:logPath", "app:doctor", "app:checkForUpdate", "app:updateStart", "app:updateStatus", "app:agentsWorking", "app:agentsWorkingList", "app:agentsOverview", "app:stopSubagent",
  "chat:create", "chat:startRepo", "chat:answerProposal", "chat:models", "chat:commands", "chat:remove", "chat:events", "chat:turns", "chat:rewind", "chat:undoRewind", "chat:continueWith", "chat:usage", "chat:activity", "chat:send", "chat:sendUser", "chat:attach", "chat:interrupt", "chat:cancelQueued", "chat:steerQueued", "chat:answerPermission", "chat:answerQuestion", "chat:mcpSignIn", "chat:configure",
  "docs:get", "docs:write", "docs:writeRepoBrief", "docs:tick", "docs:todo", "docs:addTodo", "docs:note", "docs:status",
  "scratch:list", "scratch:read", "scratch:write", "scratch:create", "scratch:delete", "scratch:noteToSelf",
  "attachments:list",
  "artifacts:list", "artifacts:read",
  "lessons:list", "lessons:chat", "lessons:retire", "lessons:laws", "lessons:makeLaw", "lessons:unmakeLaw",
  "coda:run", "coda:runArchived", "coda:overview", "coda:learn", "coda:forget", "coda:dismissRun",
  "playbill:repo", "playbill:releasePlan", "playbill:tagRelease",
  "files:list", "files:dir", "files:read", "files:readBase", "files:write",
  "diff:changes", "diff:patch", "diff:discardHunk",
  "commits:list", "commits:files", "commits:patch",
  "comments:add", "comments:remove", "comments:resolve", "comments:send", "prthreads:send", "checks:fix",
  "sites:list",
  "run:overview", "run:summary", "run:start", "run:startAll", "run:stop", "run:stopAll", "run:stopHolder",
  "azure:status", "azure:subscribe",
  "pause:status", "pause:set", "pause:resume",
] as const;
export const REMOTE_ALLOWED: ReadonlySet<string> = new Set<string>(REMOTE_ALLOWED_LIST);

/** May a remote caller invoke this channel? */
export function remoteAllowed(channel: string): boolean {
  return !localChannel(channel) && REMOTE_ALLOWED.has(channel);
}

/** Local to this window: the radio station's own controls, the remote-access switch, this machine's halls, Spotify playlist, microphone, speech models and Stream Deck, never sent. */
export function localChannel(channel: string): boolean {
  return channel.startsWith("radio:") || channel.startsWith("remote:") || channel.startsWith("spotify:") || channel.startsWith("halls:") || channel.startsWith("speech:") || channel.startsWith("deck:");
}

/**
 * Channels that run on the window that asks, never on a peer: the radio's own, opening a link (a PR's or an
 * issue's page opens here, wherever the feature is), and picking files to attach (they are sent as their bytes).
 */
export function runsHere(channel: string): boolean {
  return localChannel(channel) || channel === "shell:openUrl" || channel === "chat:pickFiles";
}

/** A channel a peer may not call: every one not in REMOTE_ALLOWED. */
export function remoteDenied(channel: string): boolean {
  return !remoteAllowed(channel);
}

/** Why a remote call was refused (logged by the caller; the remote caller gets a short message). */
export function refusalReason(channel: string): string {
  return `channel "${channel}" is not in the remote allow-list`;
}

/**
 * Offstage driving a peer on the radio: a request to the peer's own page (its phone layout, desktop layout and
 * their API), forwarded by the instance the device is paired with over its radio session. Bodies are base64.
 */
export type PageRequest = { method: string; path: string; headers: Record<string, string>; body?: string };
export type PageResponse = { status: number; headers: Record<string, string>; body: string };
/** The request headers that cross to the peer (no cookie: the peer trusts the radio session, not the device). */
export const PAGE_REQUEST_HEADERS = ["accept", "accept-encoding", "content-type", "x-superconductor"] as const;
/** The response headers that come back (no set-cookie: the device stays paired with its own instance only). */
export const PAGE_RESPONSE_HEADERS = ["cache-control", "content-encoding", "content-security-policy", "content-type", "location", "vary", "x-frame-options"] as const;
/** Pick the allowed headers (lower case names, string values). */
export function pickHeaders(h: Record<string, unknown>, allowed: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    const name = k.toLowerCase();
    if (allowed.includes(name) && v !== undefined && v !== null) out[name] = Array.isArray(v) ? v.join(", ") : String(v);
  }
  return out;
}
