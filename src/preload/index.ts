import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { ChatEvent } from "../shared/chat.ts";
import type { SuperconductorApi, MenuCommand, State, Terminal, UpdateRun } from "../shared/types.ts";

const invoke =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);

/** Whether the window shows a peer (the main process says so on radio:select): then its events are the ones shown. */
let remoteMode = false;
ipcRenderer.on("remote:mode", (_e, on: boolean) => {
  remoteMode = on;
});

const api: SuperconductorApi = {
  getState: invoke("state:get"),
  saveSidebar: invoke("sidebar:save"),
  todoList: invoke("todolist:get"),
  saveTodoList: invoke("todolist:save"),
  onTodoListChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("todolist:changed", handler);
    return () => ipcRenderer.removeListener("todolist:changed", handler);
  },
  workLog: invoke("worklog:get"),
  todoToChat: invoke("todolist:toChat"),
  onReleaseNews: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("release:news", handler);
    return () => ipcRenderer.removeListener("release:news", handler);
  },
  onAutoArchived: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("feature:autoArchived", handler);
    return () => ipcRenderer.removeListener("feature:autoArchived", handler);
  },
  onRevision: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("feature:revision", handler);
    return () => ipcRenderer.removeListener("feature:revision", handler);
  },
  onStateChanged: (listener) => {
    // The window's own state, or (while a peer is selected) the peer's: "remote:mode" says which.
    const own = (_e: unknown, s: State) => !remoteMode && listener(s);
    const peer = (_e: unknown, s: State) => remoteMode && listener(s);
    ipcRenderer.on("state:changed", own);
    ipcRenderer.on("remote:state", peer);
    return () => {
      ipcRenderer.removeListener("state:changed", own);
      ipcRenderer.removeListener("remote:state", peer);
    };
  },

  config: invoke("config:get"),
  saveConfig: invoke("config:save"),
  setJiraToken: invoke("config:setJiraToken"),
  testLocalLlm: invoke("localLlm:test"),
  remoteStatus: invoke("remote:status"),
  remotePairingCode: invoke("remote:pair"),
  remoteRevoke: invoke("remote:revoke"),
  remoteSetEnabled: invoke("remote:setEnabled"),
  remoteQr: invoke("remote:qr"),
  remotePairQr: invoke("remote:pairQr"),
  radioStatus: invoke("radio:status"),
  radioSetStation: invoke("radio:setStation"),
  radioSetPager: invoke("radio:setPager"),
  radioAddPeer: invoke("radio:addPeer"),
  radioRemovePeer: invoke("radio:removePeer"),
  radioSelect: invoke("radio:select"),
  wishes: invoke("wishes:list"),
  createWish: invoke("wishes:create"),
  wishRepos: invoke("wishes:repos"),
  wishRuns: invoke("supervisor:runs"),
  featureUsage: invoke("features:usage"),
  wishMe: invoke("wishes:me"),
  takeOverWish: invoke("supervisor:takeOver"),
  releaseWish: invoke("supervisor:release"),
  answerWish: invoke("supervisor:answer"),
  answerWishFromChat: invoke("supervisor:answerFromChat"),
  acceptWishRisk: invoke("supervisor:acceptRisk"),
  pauseUnsupervised: invoke("supervisor:pauseAll"),
  setUnsupervised: invoke("supervisor:setEnabled"),
  onSupervisorNews: (listener) => {
    const handler = (_e: unknown, text: string) => listener(text);
    ipcRenderer.on("supervisor:news", handler);
    return () => ipcRenderer.removeListener("supervisor:news", handler);
  },
  setFavouriteYear: invoke("config:setFavouriteYear"),
  songTrivia: invoke("song:trivia"),
  songExtract: invoke("song:extract"),
  playOnSpotify: invoke("song:spotify"),
  spotifyStatus: invoke("spotify:status"),
  spotifyConnect: invoke("spotify:connect"),
  spotifyDisconnect: invoke("spotify:disconnect"),
  spotifySync: invoke("spotify:sync"),
  spotifyOpen: invoke("spotify:open"),
  songPreview: invoke("song:preview"),
  pickFolder: invoke("config:pickFolder"),
  listHalls: invoke("halls:list"),
  addHall: invoke("halls:add"),
  renameHall: invoke("halls:rename"),
  moveHall: invoke("halls:move"),
  removeHall: invoke("halls:remove"),
  switchHall: invoke("halls:switch"),
  moveToHall: invoke("halls:moveFeature"),
  onHallsChanged: (listener) => {
    const handler = (_e: unknown, view: Parameters<typeof listener>[0]) => listener(view);
    ipcRenderer.on("halls:changed", handler);
    return () => ipcRenderer.removeListener("halls:changed", handler);
  },
  checkRepo: invoke("config:checkRepo"),
  scanRepos: invoke("config:scanRepos"),

  jiraTest: invoke("jira:test"),
  jiraIssue: invoke("jira:issue"),
  jiraMyIssues: invoke("jira:mine"),
  planning: invoke("jira:planning"),
  planningCurrent: invoke("jira:planningCurrent"),
  onPlanningNew: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("planning:new", handler);
    return () => ipcRenderer.removeListener("planning:new", handler);
  },
  featureJira: invoke("jira:feature"),
  setFeatureTask: invoke("jira:setTask"),
  setRepoSubtask: invoke("jira:setSubtask"),
  planTaskChange: invoke("jira:planTaskChange"),
  applyTaskChange: invoke("jira:applyTaskChange"),
  previewRekey: invoke("jira:previewRekey"),
  previewLocalFiles: invoke("config:previewLocalFiles"),
  setFeatureDetails: invoke("feature:details"),
  updateBlurb: invoke("feature:updateBlurb"),
  addableRepos: invoke("feature:addable"),
  releasePlan: invoke("release:plan"),
  tagRelease: invoke("release:tag"),
  requestCopilotReview: invoke("github:copilotReview"),
  reviewerSuggestions: invoke("github:reviewerSuggestions"),
  searchReviewers: invoke("github:searchReviewers"),
  requestReviewers: invoke("github:requestReviewers"),
  slackReviewInfo: invoke("slack:reviewInfo"),
  slackSearchPeople: invoke("slack:searchPeople"),
  slackLinkPerson: invoke("slack:linkPerson"),
  slackSend: invoke("slack:send"),
  slackNudge: invoke("slack:nudge"),
  slackTest: invoke("slack:test"),
  openApproval: invoke("github:approval"),
  archivedFeatures: invoke("archived:list"),
  linerNotesInfo: invoke("linernotes:info"),
  rebuildLinerNotes: invoke("linernotes:rebuild"),
  linerNotesOfArchived: invoke("linernotes:ofArchived"),
  openLinerNotesFolder: invoke("linernotes:openFolder"),
  onLinerNotes: (listener) => {
    const changed = () => listener(null);
    const progress = (_e: unknown, p: { done: number; total: number }) => listener(p);
    ipcRenderer.on("linernotes:changed", changed);
    ipcRenderer.on("linernotes:progress", progress);
    return () => {
      ipcRenderer.removeListener("linernotes:changed", changed);
      ipcRenderer.removeListener("linernotes:progress", progress);
    };
  },
  reportWatching: (featureId) => ipcRenderer.send("watch:report", featureId),
  archivedChat: invoke("archived:chat"),
  archivedDocs: invoke("archived:docs"),
  continueFeature: invoke("archived:continue"),
  setComponents: invoke("feature:components"),
  repoScripts: invoke("feature:scripts"),
  conductorImport: invoke("conductor:import"),
  repoRules: invoke("config:repoRules"),
  apps: invoke("apps:list"),
  openIn: invoke("apps:open"),
  copyLocalFilesAgain: invoke("feature:copyLocalFiles"),
  syncLocalFiles: invoke("feature:syncLocalFiles"),
  localFilePair: invoke("feature:localFilePair"),
  createSubtask: invoke("jira:createSubtask"),
  subtasksForPrs: invoke("jira:subtasksForPrs"),
  createFeatureTask: invoke("jira:createTask"),
  createJiraStory: invoke("jira:createStory"),
  setFeatureConcert: invoke("jira:setConcert"),
  alignJira: invoke("jira:align"),

  createFeature: invoke("feature:create"),
  createStandaloneChat: invoke("standalone:create"),
  promoteChat: invoke("standalone:promote"),
  addRepoToFeature: invoke("feature:addRepo"),
  repoStarts: invoke("repo:starts"),
  dropRepo: invoke("feature:dropRepo"),
  setRepoModel: invoke("feature:setRepoModel"),
  setRevisions: invoke("feature:setRevisions"),
  startAutopilot: invoke("feature:startAutopilot"),
  blessComment: invoke("feature:bless"),
  stopAutopilot: invoke("feature:stopAutopilot"),
  setAutoSteps: invoke("feature:setAutoSteps"),
  onAutopilotNews: (listener) => {
    const handler = (_e: unknown, n: { featureId: string; text: string; landed: boolean; fight?: boolean }) => listener(n);
    ipcRenderer.on("autopilot:news", handler);
    return () => ipcRenderer.removeListener("autopilot:news", handler);
  },
  linkFeature: invoke("feature:link"),
  unlinkFeature: invoke("feature:unlink"),
  archiveFeature: invoke("feature:archive"),
  repoFiles: invoke("files:list"),
  repoDir: invoke("files:dir"),
  readRepoFile: invoke("files:read"),
  readBaseFile: invoke("files:readBase"),
  openInVsCode: invoke("apps:vscodeAt"),
  retirePlan: invoke("feature:retirePlan"),
  retireFeature: invoke("feature:retire"),
  restoreFeature: invoke("feature:restore"),
  nextPlatform: invoke("platform:next"),
  supersedePlatform: invoke("platform:supersede"),
  openPath: invoke("shell:openPath"),
  setupLog: invoke("feature:setupLog"),

  createChat: invoke("chat:create"),
  startRepoChat: invoke("chat:startRepo"),
  answerProposal: invoke("chat:answerProposal"),
  docs: invoke("docs:get"),
  writeDoc: invoke("docs:write"),
  writeRepoBrief: invoke("docs:writeRepoBrief"),
  scratchList: invoke("scratch:list"),
  scratchRead: invoke("scratch:read"),
  scratchWrite: invoke("scratch:write"),
  scratchCreate: invoke("scratch:create"),
  scratchDelete: invoke("scratch:delete"),
  noteToSelf: invoke("scratch:noteToSelf"),
  tickPlan: invoke("docs:tick"),
  tickTodo: invoke("docs:todo"),
  addTodo: invoke("docs:addTodo"),
  note: invoke("docs:note"),
  featureStatus: invoke("docs:status"),
  overview: invoke("feature:overview"),
  models: invoke("chat:models"),
  commands: invoke("chat:commands"),
  removeChat: invoke("chat:remove"),
  chatEvents: invoke("chat:events"),
  chatActivity: invoke("chat:activity"),
  send: invoke("chat:send"),
  sendUser: invoke("chat:sendUser"),
  attachFiles: invoke("chat:attach"),
  pickFiles: invoke("chat:pickFiles"),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  listArtifacts: invoke("artifacts:list"),
  listLessons: invoke("lessons:list"),
  lessonsChat: invoke("lessons:chat"),
  retireLesson: invoke("lessons:retire"),
  listLaws: invoke("lessons:laws"),
  makeLaw: invoke("lessons:makeLaw"),
  unmakeLaw: invoke("lessons:unmakeLaw"),
  runCoda: invoke("coda:run"),
  runCodaArchived: invoke("coda:runArchived"),
  codaOverview: invoke("coda:overview"),
  tuningOverview: invoke("tuning:overview"),
  tuneUp: invoke("tuning:tuneUp"),
  muteTuning: invoke("tuning:mute"),
  auditions: invoke("auditions:overview"),
  startAudition: invoke("auditions:start"),
  editAudition: invoke("auditions:edit"),
  postAudition: invoke("auditions:post"),
  discardAudition: invoke("auditions:discard"),
  postponeAudition: invoke("auditions:postpone"),
  autopilotAudition: invoke("auditions:autopilot"),
  onAuditionsChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("auditions:changed", handler);
    return () => ipcRenderer.removeListener("auditions:changed", handler);
  },
  onTuningChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("tuning:changed", handler);
    return () => ipcRenderer.removeListener("tuning:changed", handler);
  },
  learnLesson: invoke("coda:learn"),
  forgetLesson: invoke("coda:forget"),
  dismissCodaRun: invoke("coda:dismissRun"),
  onCodaFinished: (listener) => {
    const handler = (_e: unknown, news: Parameters<typeof listener>[0]) => listener(news);
    ipcRenderer.on("coda:finished", handler);
    return () => ipcRenderer.removeListener("coda:finished", handler);
  },
  onLessonsChanged: (listener) => {
    const handler = (_e: unknown, repo: string) => listener(repo);
    ipcRenderer.on("lessons:changed", handler);
    return () => ipcRenderer.removeListener("lessons:changed", handler);
  },
  listAttachments: invoke("attachments:list"),
  readArtifact: invoke("artifacts:read"),
  openArtifact: invoke("artifacts:open"),
  interrupt: invoke("chat:interrupt"),
  cancelQueued: invoke("chat:cancelQueued"),
  steerQueued: invoke("chat:steerQueued"),
  answerPermission: invoke("chat:answerPermission"),
  configureChat: invoke("chat:configure"),
  mcpSignIn: invoke("chat:mcpSignIn"),
  answerQuestion: invoke("chat:answerQuestion"),
  onRemoteReset: (listener) => {
    const handler = () => remoteMode && listener();
    ipcRenderer.on("remote:reset", handler);
    return () => ipcRenderer.removeListener("remote:reset", handler);
  },
  onRemoteLost: (listener) => {
    const handler = (_e: unknown, why: string) => listener(why);
    ipcRenderer.on("remote:lost", handler);
    return () => ipcRenderer.removeListener("remote:lost", handler);
  },
  onChatEvent: (listener) => {
    const own = (_e: unknown, chatId: string, event: ChatEvent) => !remoteMode && listener(chatId, event);
    const peer = (_e: unknown, chatId: string, event: ChatEvent) => remoteMode && listener(chatId, event);
    ipcRenderer.on("chat:event", own);
    ipcRenderer.on("remote:chat", peer);
    return () => {
      ipcRenderer.removeListener("chat:event", own);
      ipcRenderer.removeListener("remote:chat", peer);
    };
  },

  changes: invoke("diff:changes"),
  filePatch: invoke("diff:patch"),
  commits: invoke("commits:list"),
  commitFiles: invoke("commits:files"),
  commitPatch: invoke("commits:patch"),
  addComment: invoke("comments:add"),
  removeComment: invoke("comments:remove"),
  resolveComment: invoke("comments:resolve"),
  sendComments: invoke("comments:send"),

  githubStatus: invoke("github:status"),
  push: invoke("github:push"),
  pull: invoke("github:pull"),
  syncBase: invoke("github:syncBase"),
  merge: invoke("github:merge"),
  renameBranch: invoke("github:rename"),
  openUrl: invoke("shell:openUrl"),

  doctor: invoke("app:doctor"),
  agentLogins: invoke("agents:logins"),
  checkForUpdate: invoke("app:checkForUpdate"),
  update: invoke("app:update"),
  updateWhenIdle: invoke("app:updateWhenIdle"),
  updateStatus: invoke("app:updateStatus"),
  agentsWorking: invoke("app:agentsWorking"),
  agentsWorkingList: invoke("app:agentsWorkingList"),
  agentsOverview: invoke("app:agentsOverview"),
  stopSubagent: invoke("app:stopSubagent"),
  onUpdateRun: (listener) => {
    const handler = (_e: unknown, run: UpdateRun | null) => listener(run);
    ipcRenderer.on("app:updateRun", handler);
    return () => ipcRenderer.removeListener("app:updateRun", handler);
  },
  onUpdateLog: (listener) => {
    const handler = (_e: unknown, line: string) => listener(line);
    ipcRenderer.on("app:updateLog", handler);
    return () => ipcRenderer.removeListener("app:updateLog", handler);
  },
  setTheme: (theme) => ipcRenderer.send("app:theme", theme),
  setColorScheme: (scheme) => ipcRenderer.send("app:color-scheme", scheme),
  logRendererError: (text) => ipcRenderer.send("app:rendererError", text),
  focusWindow: () => ipcRenderer.send("window:focus"),
  setBadge: (count) => ipcRenderer.send("app:badge", count),
  onMenuCommand: (listener) => {
    const handler = (_e: unknown, command: MenuCommand) => listener(command);
    ipcRenderer.on("menu:command", handler);
    return () => ipcRenderer.removeListener("menu:command", handler);
  },

  terminalFont: invoke("config:terminalFont"),
  terminals: invoke("term:list"),
  openShell: invoke("term:openShell"),
  runOverview: invoke("run:overview"),
  runSummary: invoke("run:summary"),
  runStart: invoke("run:start"),
  runStartAll: invoke("run:startAll"),
  runStop: invoke("run:stop"),
  runStopAll: invoke("run:stopAll"),
  runStopHolder: invoke("run:stopHolder"),
  runBrowse: invoke("run:browse"),
  azureStatus: invoke("azure:status"),
  azureLogin: invoke("azure:login"),
  azureSubscribe: invoke("azure:subscribe"),
  stopTerminal: invoke("term:stop"),
  closeTerminal: invoke("term:close"),
  termWrite: (id, data) => ipcRenderer.send("term:write", id, data),
  termResize: (id, cols, rows) => ipcRenderer.send("term:resize", id, cols, rows),
  termBuffer: invoke("term:buffer"),
  onTermData: (listener) => {
    // This window's terminals are not a peer's: while a peer is shown, they stay quiet.
    const handler = (_e: unknown, id: string, data: string) => !remoteMode && listener(id, data);
    ipcRenderer.on("term:data", handler);
    return () => ipcRenderer.removeListener("term:data", handler);
  },
  onTerminalsChanged: (listener) => {
    const handler = (_e: unknown, list: Terminal[]) => !remoteMode && listener(list);
    ipcRenderer.on("term:list", handler);
    return () => ipcRenderer.removeListener("term:list", handler);
  },
} as SuperconductorApi;

contextBridge.exposeInMainWorld("superconductor", api);
