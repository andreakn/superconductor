// Electron glue: window, IPC and state wiring. The real work is in ./core.
import { initLog, log as appLog, logPath } from "./core/log.ts";
import { guardPreviewSession, PageWindow, PREVIEW_PARTITION } from "./pagebrowser.ts";
import { type SiteScope, guardWebview, isAllowedPage } from "../shared/pageurls.ts";
import { AgentPush } from "./core/agentpush.ts";
import { Sites } from "./core/sites.ts";
import { type HookCallback, query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { homedir, hostname } from "node:os";
import { app, BrowserWindow, dialog, ipcMain, nativeImage, nativeTheme, powerMonitor, protocol, safeStorage, screen, shell, systemPreferences } from "electron";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import type { Agent, Chat, ChatEvent, Effort, LastingEvent, Mode, Model } from "../shared/chat.ts";
import { allCanMerge, awaitingBless, checksSummary, createPrsMessage, fixCheckMessage, pickMergeMethod, prsToCreate, pushRecentReviewer, threadTrust } from "../shared/github.ts";
import { commentsMessage } from "../shared/diff.ts";
import { describeWorking } from "../shared/working.ts";
import { describeAgents } from "../shared/agentsview.ts";
import type { MergeMethod, PrDetails, ReviewerEntity, SyncWay } from "../shared/github.ts";
import { bumpNudge, channelLabel, DEFAULT_NUDGE, loginKey, matchPeople, pruneNudges, pushRecentChannel, type SlackPerson, type SlackReviewInfo, type SlackSend } from "../shared/slack.ts";
import { dockActivation, hidesBackgroundWindow, raisesForSecondStart, type SecondStart, startsInBackground } from "./core/background.ts";
import { Slack, type SlackDirectoryPerson } from "./core/slack.ts";
import { reposFor } from "../shared/lines.ts";
import { copilotPending, type CopilotRequestOutcome, copilotWanted } from "../shared/types.ts";
import type { AcpAgentConfig, AppId, CommissionsStatus, WishCarrier, ArchivedFeature, AuditionsOverview, AzureTenant, BranchChoice, HallsView, LocalConfig, RadioStatus, RemoteStatus, UpdateRun, RepoEntry, Result, Wish, WishAgents, WishList, WishRun, WishVerdict, CheckedOut, ConfigInput, Feature, FeatureRepo, FeatureLink, PrChoice, RepoStarts, StartFrom, FeatureOverview, NextPlatform, RepoComponents, FeatureDetails, FeatureSize, Hall, NewFeature, RetireMode, Sidebar, SpotifyStatus, State, Theme } from "../shared/types.ts";
import { anyAutoHandled, paneOf } from "../shared/panes.ts";
import { rubricLine } from "../shared/verdict.ts";
import { WISH_FILE } from "../shared/wishfile.ts";
import { WISH_CHAT_TITLE } from "../shared/wishchat.ts";
import { wishPrLine } from "../shared/wishes.ts";
import { AUTO_STEPS, type AutoSteps, isChat, type MergeShadow, type Risk, sizeOf, UNSUPERVISED_DEFAULTS } from "../shared/types.ts";
import { freshRevisions, reviewThreadsMessage } from "./core/revise.ts";
import { sendableThread, threadsToSend } from "../shared/prthreads.ts";
import { greenlight } from "./core/autopilot.ts";
import { AutopilotRun } from "./core/autopilot-run.ts";
import { Reviser } from "./core/revise-run.ts";
import { auditionAutopilotAllowed, autopilotAllowed, autopilotOffer, autopilotStage, featureAutopilotAllowed, fightOffered } from "../shared/autopilot.ts";
import { nameLabel } from "../shared/songs.ts";
import { normalize as normalizeSidebar, statusOf } from "../shared/sidebar.ts";
import { acpIdOf, agentChoices, agentShortName, applyEvent, DEFAULT_PROFILES, defaultProfileName, emptyView, localIdOf, type ModelChoice, profileModel, toolFlavor } from "../shared/chat.ts";
import { type Ask, describeAsk, openAsk } from "../shared/asks.ts";
import { type AttentionLine, chatAttention, featureAttention } from "../shared/attention.ts";
import { Decks } from "./core/deck.ts";
import { InfoScripts } from "./core/deckinfo.ts";
import { findBash } from "./core/scripts.ts";
import { deckAsk, DeckWatch, overviewDue } from "./core/deckworld.ts";
import { PlanWatch } from "./core/planusage.ts";
import { DeckWindows } from "./deckwindows.ts";
import type { DeckSetups } from "../shared/decksetup.ts";
import type { DeckAsk, DeckDo, DeckModelId, DeckReport, DeckSettings, DeckStatus, DeckWorld } from "../shared/deck.ts";
import { CopilotClient } from "@github/copilot-sdk";
import { AT_DESK_SECONDS, inQuietHours, liftsSnooze, SNOOZE_FOR, snoozedNow, snoozeFor, type SnoozeFor } from "../shared/snooze.ts";
import { ClaudeProvider, type ExtraOptions, Inbox } from "./core/agents/claude.ts";
import { AcpProvider, probeAcp } from "./core/agents/acp.ts";
import { anthropicBase, listLocalModels, localTarget } from "./core/agents/local.ts";
import { addresses as remoteAddresses, cleanLook, type RemoteFeatureActions, remotePane, type RemotePrSummary, RemoteServer, type RemoteWaitingWish, withoutMuted } from "./core/remote.ts";
import { parsePeerAddress, RadioPeers } from "./core/radio-peers.ts";
import { type EtherIdentity, etherKeyFile, etherUrl, loadIdentity, parseEtherAddress, parseRelayUrl } from "./core/ether.ts";
import { stationScalars } from "./core/radio.ts";
import { Pager, pagerInstanceId, parsePagerUrl } from "./core/pager.ts";
import { normalizeStation } from "../shared/radio.ts";
import { remoteDenied, runsHere } from "../shared/remote-api.ts";
import { dispatchGuarded, type HandlerEntry, handlerEntry, refuseRemote } from "./core/remote-guard.ts";
import { TrustedLogin } from "./core/trust.ts";
import { cleanWishAgents, listedWishRepos, Wishes, wishRepoChoices } from "./core/wishes.ts";
import { Tuning } from "./core/tuning.ts";
import { auditionReadRefusal, Auditions, AutoAuditions, readDraft, writeDraft } from "./core/auditions.ts";
import {
  AUDITION_RESUME,
  type AuditionAutopilot,
  auditionAutopilotPrompt,
  auditionAutopilotTitle,
  type AuditionDraft,
  auditionKey,
  auditionTallies,
  type AuditionList,
  auditionMessage,
  type AuditionRun,
  type AuditionVerdict,
  type PostedAudition,
  postedOf,
  postingOf,
  prOver,
  reviewInstructions,
  signalsTracked,
  startsItself,
  withPrStates,
} from "../shared/auditions.ts";
import { type AutomationInput, type AutomationOutcome, runAsk } from "../shared/automations.ts";
import { Automations, type RunChats, worktreeChanges } from "./core/automations.ts";
import { muteFor, muteInForce, packageKey, type TuningOverview, tuneUpPrompt, tuneUpTitle } from "../shared/tuning.ts";
import { identity } from "../shared/claims.ts";
import { Pause } from "./core/pause.ts";
import { agentsFor, FROM_CHAT, isActive, isHeld, Supervisor } from "./core/supervisor.ts";
import { runnables } from "./core/runscripts.ts";
import { appendVerdict, nextShadow, readVerdicts, verdictStats } from "./core/verdictlog.ts";
import { type ComposerMessage, sendFromComposer } from "./core/wishreply.ts";
import { remoteBranch } from "./core/github.ts";
import QRCode from "qrcode";
import type { AgentProvider } from "./core/agents/types.ts";
import { copilotEnv, CopilotProvider } from "./core/agents/copilot.ts";
import { Chats, type SentBy } from "./core/chats.ts";
import { QuotaResumer } from "./core/quotaresume.ts";
import { Coordinator } from "./core/coordination.ts";
import { handoverNotice, Handovers, outcomeOf } from "./core/handovers.ts";
import { addTodo, appendLog, readDocs, setTask, setTodo, writeDoc, writeRepoBrief } from "./core/docs.ts";
import { appendNote, cleanName, createNote, deleteNote, listNotes, NOTE_TO_SELF, readNote, writeNote } from "./core/scratchpad.ts";
import { Coda, makeLaw, unmakeLaw } from "./core/coda.ts";
import { activate, activeHall, addHall, allHalls, DEFAULT_HALL_ID, ensureHall, hallPaths, type HallPaths, hallsFile, moveHall, readHalls, removeHall, renameHall, writeHalls } from "./core/halls.ts";
import { TodoListStore } from "./core/todolist.ts";
import { workedMusic } from "./core/worklog.ts";
import { normalize as normalizeTodoList, type TodoList } from "../shared/todolist.ts";
import { activeLessons, LAWS_KEY, type CodaOverview, type CodaRun, isProposal, rankLessons } from "../shared/coda.ts";
import { CODA_RESUME, type CodaPr, type CodaSource, codaDue, codaMessage, gatherCoda, mergedPrs, parsePrs, PR_THREADS_QUERY, runOutcome } from "./core/codarun.ts";
import { Comments } from "./core/comments.ts";
import {
  applyConfigInput,
  configExists,
  configFile,
  configView,
  defaultArchiveRoot,
  defaultCodaRoot,
  defaultFeaturesRoot,
  featureRoots,
  forLine,
  jiraToken,
  setJiraSecret,
  setSpotify,
  spotifyRefreshToken,
  slackToken,
  localLlmKey,
  acpAgentsOf,
  linerNotesRootOf,
  loadLocalConfig,
  applyHall,
  loadRepoConfig,
  readLocalConfig,
  saveLocalConfig,
  seal,
  resealIn,
  sealedSecrets,
  type SecretCodec,
  unseal,
  DEFAULT_BRANCH_PREFIX,
  commissionsTokens,
} from "./core/config.ts";
import { Commissions } from "./core/commissions.ts";
import { SlackBot } from "./core/slackbot.ts";
import { SlackSocket, type SlackSocketEvent } from "./core/slacksocket.ts";
import { KeychainCodec } from "./core/keychain.ts";
import { appIconPath, availableApps, openIn, openVsCodeAt, realMachine } from "./core/apps.ts";
import { conductorImport, conductorRules } from "./core/conductor.ts";
import { commitFiles, commitPatch, listCommits } from "./core/commits.ts";
import { changes, discardHunk, filePatch, mergeBase } from "./core/diff.ts";
import { Overlaps } from "./core/overlaps.ts";
import { cueText, overlapCues, stillTold } from "../shared/overlapcues.ts";
import { listDir, listFiles, readFileAt, readRepoFile, writeRepoFile } from "./core/files.ts";
import { ARTIFACTS_DIR, type AttachmentInput, artifactPath, listArtifacts, listAttachments, saveAttachments } from "./core/artifacts.ts";
import { doctor } from "./core/doctor.ts";
import { checkRepo, Features, movePath, type RekeyOptions, scanRepos } from "./core/features.ts";
import { blurbPicture, blurbPrompt, cleanBlurb, promptsOf } from "./core/blurb.ts";
import { GitHub } from "./core/github.ts";
import { Jira } from "./core/jira.ts";
import { archivedFeature, closeSubtasks, findEmptySubtasks, liveFeature as cleanupFeature, mentionsKey, prSearchArgs } from "./core/subtaskcleanup.ts";
import { RunningCache } from "./core/running.ts";
import { Playbill } from "./core/playbill.ts";
import { mainLineRef } from "./core/mainline.ts";
import { pickTagRun, type PlaybillChange, type PlaybillFeature } from "../shared/playbill.ts";
import { Components, deployedVersions, withDeployments } from "./core/components.ts";
import { readIgnoreFile, strategyOf, tagNextRelease, tagPlan } from "./core/tagging.ts";
import { archivedChatEvents, archivedDocs, listArchived } from "./core/archived.ts";
import { DEFAULT_LOCAL_FILES, scanLocalFiles } from "./core/localfiles.ts";
import { LocalSync } from "./core/localsync.ts";
import { auditionInstructionsFile, type LinkedContext, type StartFeatureInput, superconductorCopilotTools, superconductorInstructions, superconductorMcp, toolName } from "./core/mcp.ts";
import { featureOverview, jiraMoved } from "./core/overview.ts";
import { Blessings } from "./core/blessings.ts";
import { PrDetailsCache, slugOf } from "./core/prdetails.ts";
import { HallStores } from "./core/hallstores.ts";
import { StateCorruptError, Store } from "./core/store.ts";
import { recoverCorrupt, type RecoverUi } from "./core/statefile.ts";
import { ReleaseWatch, visitReleases } from "./core/releasewatch.ts";
import { PlanningWatch, type PlanningSetup } from "./core/planning.ts";
import { retire, retirePlan, transcriptMarkdown } from "./core/retire.ts";
import { git, run } from "./core/run.ts";
import { branchesLike, defaultBaseRef, fetchOrigin, fetchTags, isAncestor, repoRoot, tagsLike, worktrees } from "./core/git.ts";
import { Runner } from "./core/runner.ts";
import { AzureSignIns, azureEnv } from "./core/azure.ts";
import { countedPlatforms } from "./core/platforms.ts";
import { favouriteYear } from "../shared/songs.ts";
import { songExtract, songTrivia, spotifyQuery, spotifySearchUrl } from "./core/trivia.ts";
import { connect as spotifyConnect, Spotify } from "./core/spotify.ts";
import { playlistSongs, playlistUrl, SPOTIFY_REDIRECT_URI } from "../shared/spotify.ts";
import { songPreview } from "./core/preview.ts";
import { autoArchiveReason } from "./core/autoarchive.ts";
import { Terminals } from "./core/terminals.ts";
import { afterUpdate, checkForUpdate, startedAfterUpdate, swapAfterQuit, update } from "./core/updater.ts";
import { installMenu } from "./menu.ts";
import { addUsage, autoStatus, type NoteRecord, type TurnUsage, usageText } from "../shared/linernotes.ts";
import { liveRows, noteRows, type UsageRow } from "../shared/usage.ts";
import { ghNotes, type NoteSource, noteFile, noteOfArchive, notesForArchive, rebuildAll, summarizeNote, writeIndexes, writeNote as writeLinerNote } from "./core/linernotes.ts";
import { Watching } from "./core/watching.ts";
import { SpeechModels } from "./core/speechmodels.ts";
import { SPEECH_SCHEME } from "../shared/speech.ts";

app.setName("Superconductor");
// After a crash macOS asks, at the next start, whether to reopen the app's
// windows, and waits for an answer before the app can open any: Superconductor
// restores nothing that way, so it never asks.
if (process.platform === "darwin") systemPreferences.setUserDefault("ApplePersistenceIgnoreState", "boolean", true);
// SUPERCONDUCTOR_DATA points the app at another state folder (screenshots, experiments).
if (process.env.SUPERCONDUCTOR_DATA) app.setPath("userData", process.env.SUPERCONDUCTOR_DATA);
// The liner notes' site, shown in the window's Liner notes screen (linernotes://notes/…); registered before the app is ready.
// Speech to text's models, read by its worker (speechmodel://models/<id>/…; core/speechmodels.ts). Both in the one call Electron allows.
protocol.registerSchemesAsPrivileged([
  { scheme: "linernotes", privileges: { standard: true, secure: true } },
  { scheme: SPEECH_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);
/** A throwaway/test/agent start (core/background.ts): the window appears without taking focus from the frontmost app. */
const inBackground = startsInBackground(process.env, process.argv);
// One Superconductor per state folder: a second start (e.g. typing `superconductor` again) shows the open window instead,
// unless that start was a background one (an agent's `npm start`): then the open window stays where it is.
if (!app.requestSingleInstanceLock({ background: inBackground } satisfies SecondStart)) process.exit(0);
app.on("second-instance", (_e, _argv, _cwd, data) => {
  if (!raisesForSecondStart(data)) return;
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
});

const dataDir = app.getPath("userData");
initLog(dataDir);
/** The commit this copy of Superconductor was started from (the checkout may move on while it runs). */
const failedSwap = afterUpdate(app.getAppPath());
const runningCommit: Promise<string | undefined> = failedSwap ? Promise.resolve(failedSwap.running) : git(app.getAppPath(), "rev-parse", "HEAD").catch(() => undefined);
/** The personal Todo list (core/todolist.ts): this machine only, in the data folder. */
const todoList = new TodoListStore(join(dataDir, "todolist.json"));
/** Speech to text's Whisper models (core/speechmodels.ts): this machine only, downloaded when the user asks for one. */
const speechModels = new SpeechModels({
  dir: join(dataDir, "speech-models"),
  fetch: (url, init) => fetch(url, init),
  onProgress: (status) => win && !win.isDestroyed() && win.webContents.send("speech:progress", status),
});
// The Superconductor checkout itself holds this machine's gitignored superconductor.local.json.
// SUPERCONDUCTOR_CONFIG_DIR points elsewhere (tests, screenshots).
const configDir = process.env.SUPERCONDUCTOR_CONFIG_DIR ?? app.getAppPath();
/** The settings' folders and state: the default hall (core/halls.ts); each hall's are laid over them (`configOf`). */
const settingsConfig = () => loadLocalConfig(configDir);
let settings = settingsConfig();
const hallsPath = hallsFile(dataDir);
const hallsAtStart = readHalls(hallsPath);
/**
 * Every hall's state at once (core/hallstores.ts): features, chats and comments of all halls run side by side,
 * each kept in its own hall's state file (the default hall's is <userData>/state.json, as it always was).
 * The window shows one hall, `store.active`; switching changes only that.
 */
/**
 * State files that are there but do not parse (core/store.ts): each stands in as an empty state that is never
 * written, nothing in the background starts (`stateOk`), and at ready the user is asked what to do instead of
 * the window opening (core/statefile.ts).
 */
const corruptStates: StateCorruptError[] = [];
const store = new HallStores(
  allHalls(hallsAtStart, settings).map((hall) => {
    const paths = hallPaths(hall, settings, dataDir);
    ensureHall(paths);
    return { hall, paths };
  }),
  activeHall(hallsAtStart, settings).id,
  (file) => {
    try {
      return new Store(file);
    } catch (e) {
      if (!(e instanceof StateCorruptError)) throw e;
      appLog.error("main.state", `corrupt state file ${file}; not loaded, not written`, e);
      corruptStates.push(e);
      return Store.readOnly(file);
    }
  },
);
/** Every state file loaded: what runs in the background may start. */
const stateOk = corruptStates.length === 0;
/** The corrupt-state dialog, Electron's own (no renderer). */
const recoverUi = (): RecoverUi => ({
  showMessageBox: (o) => (win && !win.isDestroyed() ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o)),
  relaunch: () => app.relaunch(),
  exit: (code) => app.exit(code),
  showItemInFolder: (p) => shell.showItemInFolder(p),
});
/** A hall's state read while running (halls:add, halls:move): a corrupt file is offered for restore, else the error reaches the caller and nothing is written. */
async function putHall(hall: Hall, paths: HallPaths): Promise<void> {
  try {
    store.put(hall, paths);
  } catch (e) {
    if (!(e instanceof StateCorruptError)) throw e;
    appLog.error("main.state", `corrupt state file ${e.file} in hall ${hall.name}; not loaded, not written`, e);
    if ((await recoverCorrupt([e], recoverUi(), { atStart: false })) !== "restored") throw e;
    store.put(hall, paths);
  }
}
/** A hall's settings: the machine-wide ones with its folders laid over them. */
const configOf = (hall: string) => applyHall(settings, store.paths(hall));
/** The settings of the hall a feature is in (its archive, Coda, liner notes). */
const configOfFeature = (f: Feature) => configOf(store.hallOf(f.id));
/** The settings with the folders of the hall on screen. */
let localConfig = configOf(store.active);
/** The config again from its file, with the shown hall's folders over it. */
const reloadConfig = () => {
  settings = settingsConfig();
  return (localConfig = configOf(store.active));
};

/** Secrets in the config are encrypted with the OS keychain (safeStorage's async API, core/keychain.ts); read after app start. */
const keychain = new KeychainCodec({
  available: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: async (s) => (await safeStorage.encryptStringAsync(s)).toString("base64"),
  decrypt: async (s) => {
    const r = await safeStorage.decryptStringAsync(Buffer.from(s, "base64"));
    return { text: r.result, shouldReEncrypt: r.shouldReEncrypt };
  },
});
const codec: SecretCodec = keychain;
/** Every sealed secret saved on this machine: the config's and the ether key's. */
function savedSecrets(): string[] {
  const of = (read: () => unknown) => {
    try {
      return sealedSecrets(read());
    } catch (e) {
      appLog.debug("main.savedSecrets", "failed (ignored)", e);
      return []; // not valid JSON: said where the file is read
    }
  };
  const ether = etherKeyFile(dataDir);
  return [...of(() => readLocalConfig(configDir)), ...of(() => (existsSync(ether) ? JSON.parse(readFileSync(ether, "utf8")) : undefined))];
}
/** Resolves once the keychain is open and the saved secrets are read. */
const keychainReady = app.whenReady().then(() => keychain.start(savedSecrets()));
/**
 * The secrets the keychain asked to be sealed again (its key changed) are, once it is read, and the config and the
 * ether key are rewritten with the new ciphertexts. After keychainReady, not part of it: the window does not wait.
 */
void keychainReady.then(async () => {
  try {
    const map = await keychain.reseal();
    if (map.size === 0) return;
    const config = readLocalConfig(configDir);
    const resealed = resealIn(config, map);
    if (resealed !== config) {
      saveLocalConfig(configDir, resealed);
      reloadConfig();
      features.setConfig(localConfig);
    }
    const ether = etherKeyFile(dataDir);
    if (existsSync(ether)) {
      const key = JSON.parse(readFileSync(ether, "utf8")) as unknown;
      const next = resealIn(key, map);
      if (next !== key) writeFileSync(ether, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    }
    appLog.info("main.keychain", `re-sealed ${map.size} secret${map.size === 1 ? "" : "s"} the keychain asked for`);
  } catch (e) {
    appLog.error("main.keychain", "re-sealing secrets failed", e);
  }
});
/** A Jira client for a line (its own Jira, or the general one) when that is on and has site, email and token. */
function jira(line?: string): Jira | null {
  const j = forLine(localConfig, line).jira;
  if (j.level === "off" || !j.site || !j.email) return null;
  const token = jiraToken(j, codec);
  return token ? new Jira({ site: j.site, email: j.email, token }) : null;
}
const needJira = (line?: string) => {
  const j = jira(line);
  if (!j) throw new Error("Jira is not set up: add the site, email and API token in Configure.");
  return j;
};

const github = new GitHub();
const features = new Features(store, localConfig, store.paths(store.active).logsDir, jira, github);
features.onJiraMoved = jiraMoved;
features.useHalls({ active: () => store.active, config: configOf, logDir: (hall) => store.paths(hall).logsDir, hallOf: (id) => store.hallOf(id), has: (id) => store.has(id), move: (id, hall) => store.move(id, hall) });
if (stateOk) features.paintAll();
// Worktrees and features thrown away while Superconductor was quitting (in any hall): finish deleting them.
for (const root of new Set(store.ids().flatMap((h) => featureRoots(configOf(h))))) void rm(join(root, ".superconductor-trash"), { recursive: true, force: true }).catch((e) => appLog.debug("main.rm", "failed (ignored)", e));
/** The app's icon (assets/icon.svg, rendered by scripts/make-icon.mjs). */
const APP_ICON = join(app.getAppPath(), "assets", "icon.png");
const featureById = (id: string) => store.get().features.find((f) => f.id === id);

let win: BrowserWindow | null = null;
/** The hall dropdown's pending refresh (hallsChanged); declared early, since a chat can report before the halls' section loads. */
let hallsTimer: NodeJS.Timeout | undefined;
/** Chats that finished or stopped while the user looked elsewhere, in every hall (the window knows its own hall's only, activity.ts): for the Stream Deck. */
const unreadChats = new Map<string, { ok: boolean; text?: string }>();
/** What each waiting chat waits for, for the deck: read from its transcript once per change. */
const deckAsks = new Map<string, DeckAsk | undefined>();
/** The chat on screen in the window (it says so). */
let seenChat: string | null = null;
const comments = new Comments(store);

// Terminal output is batched per frame: a busy dev server can print thousands of chunks a second.
const pendingOutput = new Map<string, string>();
let flushTimer: NodeJS.Timeout | null = null;
const terminals = new Terminals({
  bashPath: localConfig.bashPath,
  shellPath: localConfig.shellPath,
  onData: (id, data) => {
    pendingOutput.set(id, (pendingOutput.get(id) ?? "") + data);
    flushTimer ??= setTimeout(() => {
      flushTimer = null;
      for (const [tid, d] of pendingOutput) win?.webContents.send("term:data", tid, d);
      pendingOutput.clear();
    }, 16);
  },
  onChange: () => {
    win?.webContents.send("term:list", terminals.list());
    // A program started or ended: its key on a deck says so at once.
    deckRuns = undefined;
    decks.soon();
  },
});
const azure = new AzureSignIns();
/** The Azure tenants a feature's programs can sign in to: its line's. */
const azureTenantsOf = (f: Feature): AzureTenant[] => (f.line && localConfig.lines[f.line]?.azureTenants) || [];
/** The tenant a repo's program signs in with, if it is one of the feature's line's. */
const azureTenantFor = (f: Feature, repo: string, script: string): AzureTenant | undefined => {
  const name = localConfig.repos.find((r) => r.name === repo)?.azure?.[script];
  return name ? azureTenantsOf(f).find((t) => t.name === name) : undefined;
};
/** A repo's shell signs in like its programs, when they all sign in to the same tenant. */
const repoShellAzure = (f: Feature, repo: string): Record<string, string> => {
  const names = [...new Set(Object.values(localConfig.repos.find((r) => r.name === repo)?.azure ?? {}))];
  const t = names.length === 1 ? azureTenantsOf(f).find((x) => x.name === names[0]) : undefined;
  return t ? azureEnv(t) : {};
};
const runner = new Runner({
  azure: {
    tenants: (f) => azureTenantsOf(f).map((t) => t.name),
    of: (repo, script) => localConfig.repos.find((r) => r.name === repo)?.azure?.[script],
    env: (f, repo, script) => {
      const t = azureTenantFor(f, repo, script);
      return t ? azureEnv(t) : {};
    },
  },
  terminals,
  features: () => store.get().features,
  repos: () => localConfig.repos,
  scriptsFor: (repo, source) => features.scriptsFor(repo, source),
  scriptEnv: (featureId, repo) => features.scriptEnv(featureId, repo),
  monikersFile: () => localConfig.monikersFile,
});
const current = (f: Feature) => () => featureById(f.id) ?? f;
/** Each repo's lessons and review feedback, per hall, on this machine only (core/coda.ts). The Lessons tabs hear of changes. */
const codas = new Map<string, Coda>();
const codaOf = (hall: string): Coda => {
  let c = codas.get(hall);
  if (!c) {
    c = new Coda(
      () => configOf(hall).codaRoot ?? defaultCodaRoot(),
      undefined,
      (repo) => {
        if (hall === store.active) toWindow("lessons:changed", repo);
      },
    );
    codas.set(hall, c);
  }
  return c;
};
/** The Coda of the hall on screen (the Coda view, the Lessons tabs). */
const coda = () => codaOf(store.active);
/** The Coda of the hall a feature is in (its chats' lessons, its review feedback, its Coda run). */
const codaOfFeature = (f: Feature) => codaOf(store.hallOf(f.id));
/** The laws of the land (core/coda.ts makeLaw): lessons told to every chat in every hall; machine-wide, in the data folder, not in any hall. */
const laws = new Coda(
  () => join(dataDir, "laws"),
  undefined,
  () => toWindow("lessons:changed", LAWS_KEY),
);
const lawsInForce = () => activeLessons(laws.lessons(LAWS_KEY));
/** The configured repos a feature can have: those on its line, and those on none. */
const addable = (featureId: string) => reposFor(localConfig.repos, featureById(featureId)?.line);
/** What Superconductor's tools work with, for one chat. `coordinator` is set below (the tools only run later). */
/** A chat's lessons, per repo; a feature's work chats count as being told them (a lessons chat does not). */
const lessonsFor = (f: Feature, chat: Chat) => (repo: string) => (chat.lessons || f.kind === "chat" ? codaOfFeature(f).lessons(repo) : codaOfFeature(f).toldTo(repo, f.name));
/** The agents' hidden page browser (Screenshot, ReadPage), made on first use. */
const pageBrowser = new PageWindow();
/** The external sites agents may open (#180): per feature in its folder, per repo in its hall's state folder; read live. */
const sites = new Sites({
  features: () => store.get().features,
  hallOf: (id) => store.hallOf(id),
  halls: () => store.ids(),
  stateDir: (hall) => dirname(store.paths(hall).stateFile),
});
/** Pushes and PRs for agents whose sandbox stops their own, each approved in the chat (off unless `agentPushes`). */
const agentPush = new AgentPush({
  enabled: () => localConfig.agentPushes === true,
  github,
  ask: (chatId, ask, signal) => chats.askPermission(chatId, ask, signal),
});
const toolContext = (chat: Chat, f: Feature) => ({
  feature: current(f),
  chat: () => store.get().chats.find((c) => c.id === chat.id) ?? chat,
  comments,
  terminals,
  coord: coordinator,
  runner,
  browser: pageBrowser,
  sites,
  pushes: agentPush,
  setComponents: (featureId: string, repo: string, components: string[] | null) => features.setComponents(featureId, repo, components, "agent", trackedNow(featureId, repo)),
  linkJira: (featureId: string, repo: string, key: string | null) => features.setSubtask(featureId, repo, key),
  linkedChats: (featureId: string, name: string) => linkedChats(featureId, name),
  wishVerdict: (featureId: string, chatId: string | undefined, v: WishVerdict) => autopilotRun.verdict(featureId, chatId, v) ?? supervisor.verdict(featureId, chatId, v),
  coda: codaOfFeature(f),
  promoteChat: (featureId: string, size?: FeatureSize) => promoteChat(featureId, size ? { size } : {}, "agent"),
  startFeature: (fromId: string, input: StartFeatureInput) => startFeatureFrom(fromId, input),
  configuredRepos: () => localConfig.repos.map((r) => r.name),
  auditionChanged: () => auditionsChanged(),
  automationReport: (featureId: string, outcome: AutomationOutcome, summary: string) => automations.report(featureId, outcome, summary),
});
/** The features linked to this one for context, where they are now: live, or archived since (deleted ones are left out). */
function linkedContext(f: Feature): LinkedContext[] {
  if (!f.links?.length) return [];
  const archived = listArchived(allArchiveRoots());
  return f.links.flatMap((l): LinkedContext[] => {
    const live = featureById(l.featureId);
    if (live) return [{ name: live.name, ...(live.title ? { title: live.title } : {}), folder: live.folder, archived: false }];
    const a = archived.find((x) => x.id === l.featureId);
    return a ? [{ name: a.name, ...(a.title ? { title: a.title } : {}), folder: a.folder, archived: true }] : [];
  });
}
/** A linked feature's chats as markdown (live: from the chats; archived: its chats/*.md). */
function linkedChats(featureId: string, name: string): string {
  const f = featureById(featureId);
  const link = f?.links?.find((l) => l.name === name || featureById(l.featureId)?.name === name);
  if (!link) return `${name} is not linked to this feature. Linked: ${(f?.links ?? []).map((l) => l.name).join(", ") || "none"}.`;
  const live = featureById(link.featureId);
  if (live) {
    const own = store.get().chats.filter((c) => c.featureId === live.id);
    return own.map((c) => transcriptMarkdown(c, chats.events(c.id).filter((e) => e.t !== "status"))).join("\n\n---\n\n") || `${name} has no chats.`;
  }
  const a = listArchived(allArchiveRoots()).find((x) => x.id === link.featureId);
  if (!a) return `${name} is gone (deleted).`;
  const dir = join(a.folder, "chats");
  const files = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".md")).sort() : [];
  return files.map((n) => readFileSync(join(dir, n), "utf8")).join("\n\n---\n\n") || `${name} has no chats.`;
}
const claudeExtras: ExtraOptions = (chat, f) => {
  const linked = linkedContext(f);
  return {
    // A standalone chat has no feature to work on: toolsFor gives it only SetChatTitle.
    mcpServers: { superconductor: superconductorMcp(toolContext(chat, f)) },
    // An audition never changes code: whatever the user's own Claude settings allow, these tools are not there.
    ...(f.auditionFor || chat.audition
      ? {
          disallowedTools: AUDITION_DISALLOWED,
          // Reads stay inside the run folder: Claude Code lets some reads through without asking, a hook sees them all.
          hooks: {
            PreToolUse: [
              {
                matcher: "Read|NotebookRead|Grep|Glob|LS",
                onFailure: "block" as const,
                hooks: [
                  (async (input) => {
                    const call = input as { tool_name?: string; tool_input?: unknown };
                    const why = auditionReadRefusal(call.tool_name ?? "", call.tool_input, f.folder);
                    return why ? { hookSpecificOutput: { hookEventName: "PreToolUse" as const, permissionDecision: "deny" as const, permissionDecisionReason: why } } : {};
                  }) satisfies HookCallback,
                ],
              },
            ],
          },
        }
      : {}),
    systemPrompt: { type: "preset", preset: "claude_code", append: superconductorInstructions(f, "claude", chat, addable(f.id), linked, forLine(localConfig, f.line).prInstructions, lessonsFor(f, chat), lawsInForce(), agentPush.enabled()) },
    ...(linked.length ? { additionalDirectories: linked.map((l) => l.folder) } : {}),
  };
};
const claude = new ClaudeProvider(query, claudeExtras);
// Local LLM sources: Claude Code on each source's server, made again when its settings change.
const localProviders = new Map<string, { sig: string; provider: ClaudeProvider }>();
// ACP agents (Configure → Agents): one provider each, reading its entry afresh when a session starts.
const acpProviders = new Map<string, AcpProvider>();
/** How an ACP agent starts the stdio bridge to Superconductor's tools: this Electron as plain Node. */
const mcpBridge = { command: process.execPath, args: [join(import.meta.dirname, "mcpbridge.js")], env: { ELECTRON_RUN_AS_NODE: "1" } };
function acpProviderOf(id: string): AcpProvider | undefined {
  if (!localConfig.acpAgents?.some((a) => a.id === id)) return undefined;
  let p = acpProviders.get(id);
  if (!p) {
    p = new AcpProvider(
      () => localConfig.acpAgents?.find((a) => a.id === id),
      (chat, f) => {
        const linked = linkedContext(f);
        return {
          instructions: superconductorInstructions(f, "acp", chat, addable(f.id), linked, forLine(localConfig, f.line).prInstructions, lessonsFor(f, chat), lawsInForce(), agentPush.enabled()),
          tools: () => superconductorMcp(toolContext(chat, f)).instance,
          directories: linked.map((l) => l.folder),
        };
      },
      mcpBridge,
    );
    acpProviders.set(id, p);
  }
  return p;
}
function providerOf(agent: Agent): AgentProvider | undefined {
  if (agent === "claude") return claude;
  if (agent === "copilot") return copilot;
  const acp = acpIdOf(agent);
  if (acp) return acpProviderOf(acp);
  const id = localIdOf(agent);
  const l = id ? localConfig.localLlms?.find((x) => x.id === id) : undefined;
  if (!l) return undefined;
  const sig = JSON.stringify(l);
  const had = localProviders.get(l.id);
  if (had?.sig === sig) return had.provider;
  const provider = new ClaudeProvider(query, claudeExtras, localTarget(l, () => localLlmKey(l, codec)));
  localProviders.set(l.id, { sig, provider });
  return provider;
}
const copilot = new CopilotProvider(
  () => new CopilotClient({ logLevel: "error", env: copilotEnv() }),
  (chat, f) => {
    const linked = linkedContext(f);
    return {
      tools: superconductorCopilotTools(toolContext(chat, f)),
      instructions: superconductorInstructions(f, "copilot", chat, addable(f.id), linked, forLine(localConfig, f.line).prInstructions, lessonsFor(f, chat), lawsInForce(), agentPush.enabled()),
      directories: linked.map((l) => l.folder),
    };
  },
);
const chats = new Chats(
  store,
  // The chats' transcripts are kept beside their hall's state.
  (chatId) => dirname(store.paths(store.hallOfChat(chatId)).stateFile),
  (agent) => providerOf(agent),
  (chatId, e) => {
    // The window hears the chats of the hall it shows; the hall dropdown counts the others' (hallsBusy).
    if (store.hallOfChat(chatId) === store.active) win?.webContents.send("chat:event", chatId, e);
    else if (e.t === "status") hallsChanged();
    notifyRemote(chatId);
    publishRemote({ kind: "chat", chatId, event: e });
    deckHears(chatId, e);
    // A Coda run that stops working is done: its proposals stay, the run itself goes. (Not one that is paused.)
    if (e.t === "status" && !e.running && !e.queued.length && pause.has(chatId)) return;
    if (e.t === "status" && !e.running && !e.queued.length) {
      const host = featureById(store.get().chats.find((c) => c.id === chatId)?.featureId ?? "");
      if (host?.codaFor) setImmediate(() => finishCoda(host.id));
      // An audition's turn ended: its review waits in the view, or is posted now where the repo says so.
      if (host?.auditionFor) setImmediate(() => void auditionTurnEnded(host.id));
      // An automation's run stopped working: it archives itself, or waits in the inbox.
      if (host?.automation) setImmediate(() => void automations.turnEnded(host.id));
      // A repo chat finished work Superconductor handed it on its own: the central chat is told what came of it.
      if (handovers.has(chatId)) setImmediate(() => void handoverFinished(chatId));
    } else if (e.t === "status" && featureById(store.get().chats.find((c) => c.id === chatId)?.featureId ?? "")?.auditionFor) auditionsChanged();
    // A run that starts working, asks something or was answered leaves or enters the inbox.
    if (/^(status|permission|question|proposal|site_ask)/.test(e.t) && featureById(store.get().chats.find((c) => c.id === chatId)?.featureId ?? "")?.automation) automationsChanged();
  },
  () => ({
    agent: localConfig.defaultAgent,
    mode: localConfig.defaultMode,
    // A feature's agent profile decides the model its new chats start on.
    // A repo's own model (chosen when it was added) beats the profile's, for the agent it was chosen for.
    model: (f, agent, repo) => {
      const own = repo ? f.repoModels?.[repo] : undefined;
      if (own && own.agent === agent) return { model: own.model, ...(own.effort ? { effort: own.effort } : {}) };
      // "custom": the feature's own models (for an agent it named none for: as the last chat).
      if (f.customModels) return f.customModels[agent]?.[repo ? "repo" : "feature"];
      return profileModel(localConfig.agentProfiles ?? DEFAULT_PROFILES, f.profile, agent, repo);
    },
  }),
);
/** "Pause everything" (docs/DECISIONS.md, 413): `chats` asks it before anything reaches an agent. */
const pause = new Pause(join(dataDir, "pause.json"), {
  stopTurns: () => chats.stopTurns(),
  carryOn: (chatId, held, writing) => chats.carryOn(chatId, held, writing),
  has: (chatId) => store.get().chats.some((c) => c.id === chatId),
  changed: () => {
    toWindow("pause:changed", pause.status());
    decks.soon();
    // A limit that reset meanwhile resumes nothing that is held, and what is not held any more.
    quotaResumer.plan();
  },
  // The time a wish may take does not run while it is held.
  waited: (was, ms) =>
    void store.update((s) => ({
      ...s,
      wishRuns: s.wishRuns?.map((r) => (r.featureId && was(r.featureId) && isActive(r) ? { ...r, startedAt: new Date(Date.parse(r.startedAt) + ms).toISOString() } : r)),
    })),
  failed: (what, e) => appLog.error("main.pause", what, e),
});
chats.pause = pause;
const notePause = (featureIds: string[], text: string) => {
  for (const id of featureIds) {
    const f = featureById(id);
    if (f) appendLog(f.folder, { from: "superconductor", text });
  }
};
/** Pauses everything, or resumes all that is still held. */
function setPause(on: boolean): void {
  const before = pause.status().held;
  if (on) pause.pauseAll();
  else pause.resumeAll();
  if (on) notePause(Object.entries(pause.status().held).flatMap(([id, h]) => (h.cut ? [id] : [])), "Everything was paused: its chats were stopped, and carry on when you resume it.");
  else notePause(Object.keys(before), "Everything was resumed: it carries on.");
}
/** A feature carries on while the rest stays paused: the user says so, or does something in it that needs its agents. */
function goOn(featureId: string | undefined): void {
  if (!featureId || !pause.holds(featureId)) return;
  const waited = pause.status().held[featureId];
  pause.resume(featureId);
  if (waited) notePause([featureId], "Resumed while the rest stays paused.");
}
/** A feature the user started just now. */
const goingOn = <T extends { id: string }>(r: Result<T>): Result<T> => {
  if (r.ok) goOn(r.value.id);
  return r;
};
const coordinator = new Coordinator({
  store,
  chats,
  jiraOf: (id) => features.jiraOf(id),
  repos: (featureId) => addable(featureId),
  addRepo: (featureId, repo) => features.addRepo(featureId, repo),
  setTitle: (featureId, title) => features.setDetails(featureId, { title }, "agent"),
  setPicture: (featureId, words) => features.setPicture(featureId, words),
  components: (featureId, repo) => lastComponents.get(`${featureId}\0${repo}`),
  sites,
  facts: async (r) => {
    const b = await github.branchStatus(r.path, r.baseRef);
    const pr = await github.pr(r.path, r.branch).catch(() => null);
    const c = pr && checksSummary(pr.checks);
    return {
      uncommitted: b.uncommitted,
      ahead: b.ahead,
      pushed: Boolean(b.upstream),
      pr: pr && {
        number: pr.number,
        state: pr.isDraft ? "DRAFT" : pr.state,
        checks: !pr.checks.length ? "none" : c!.failed ? "failing" : c!.pending ? "running" : "passing",
        url: pr.url,
      },
    };
  },
});

// The window opens where it was last closed, if that place is still on a screen.
const boundsFile = join(dataDir, "window.json");
function savedBounds(): Electron.Rectangle | undefined {
  try {
    const b = JSON.parse(readFileSync(boundsFile, "utf8")) as Electron.Rectangle;
    const area = screen.getDisplayMatching(b).workArea;
    const visible = b.x < area.x + area.width - 100 && b.x + b.width > area.x + 100 && b.y >= area.y - 20 && b.y < area.y + area.height - 100;
    return visible ? b : undefined;
  } catch (e) {
    appLog.debug("main.loadWindowBounds", "failed (ignored)", e);
    return undefined;
  }
}

function createWindow() {
  win = new BrowserWindow({
    ...(inBackground ? { show: false } : {}),
    width: 1200,
    height: 800,
    ...savedBounds(),
    minWidth: 720,
    minHeight: 480,
    title: "Superconductor",
    // Windows and Linux show the window's icon in the taskbar (macOS uses the Dock icon set at start).
    ...(process.platform !== "darwin" ? { icon: APP_ICON } : {}),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1c1b1a" : "#f7f5f2",
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.mjs"),
      sandbox: false, // ESM preload needs it off; the renderer only ever loads our own files
      contextIsolation: true,
      nodeIntegration: false,
      // The Preview tab's <webview>: guarded in will-attach-webview (localhost only, no preload or Node).
      webviewTag: true,
    },
  });
  // The hidden page browser would keep the app alive (window-all-closed) and the Dock's activate from making a window.
  win.on("closed", () => {
    pageBrowser.destroy();
    deckReport = null;
    // So would the Stream Deck's windows; on macOS the app stays, and so do the decks.
    if (process.platform !== "darwin") deckWindows.closeAll();
    decks.soon();
  });
  for (const e of ["minimize", "restore", "show", "hide"] as const) win.on(e as "show", () => decks.soon());
  // Loaded again (another hall): it says anew what it shows, and hears nothing until then.
  win.webContents.on("did-start-navigation", (d) => {
    if (!d.isMainFrame || d.isSameDocument) return;
    deckReport = null;
    decks.soon();
  });
  // A background start never comes in front of the user's windows: on macOS the window stays hidden (it still renders,
  // and screenshots over the DevTools protocol work; the Dock icon shows it), elsewhere showInactive() shows it without
  // activating the app (core/background.ts). second-instance and window:focus still raise it.
  if (inBackground && !hidesBackgroundWindow(process.platform)) win.once("ready-to-show", () => win?.showInactive());
  // SUPERCONDUCTOR_VIEW=changes opens on the Changes view (for screenshots).
  const hash = process.env.SUPERCONDUCTOR_VIEW ?? "";
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${hash}`);
  else win.loadFile(join(import.meta.dirname, "../renderer/index.html"), { hash });

  // Back from an editor or terminal: local files changed there are offered without waiting for the next look.
  win.on("focus", () => localSync.soon());
  win.on("close", () => {
    if (win && !win.isMaximized() && !win.isFullScreen()) writeFileSync(boundsFile, JSON.stringify(win.getBounds()));
  });

  // Never navigate the app window away; links open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    // The window reloading itself (its error views' Reload, after a rebuild replaced a part of it): its own page again.
    if (url === win?.webContents.getURL()) return;
    e.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  });
  // A reloaded window starts on this instance (its preload knows nothing of a peer): so does the routing.
  win.webContents.on("did-start-loading", () => {
    if (remoteTarget) selectPeerEnd();
  });

  // SUPERCONDUCTOR_SCREENSHOT=file.png: capture the window once it has rendered, then quit.
  const shot = process.env.SUPERCONDUCTOR_SCREENSHOT;
  if (shot) {
    win.webContents.once("did-finish-load", () => {
      setTimeout(async () => {
        try {
          const image = await win!.webContents.capturePage();
          mkdirSync(dirname(shot), { recursive: true });
          writeFileSync(shot, image.toPNG());
        } catch (e) {
          appLog.error("main.screenshot", "failed", e);
          process.exitCode = 1;
        }
        app.quit();
      }, 1500);
    });
  }
}

const attempt = async <T>(fn: () => T | Promise<T>): Promise<Result<T>> => {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};
/** A live (not archived) feature and one of its repos, or an error. */
function liveRepo(featureId: string, repo: string) {
  const f = featureById(featureId);
  if (!f || f.archived) throw new Error("This feature is archived.");
  const r = f.repos.find((x) => x.name === repo);
  if (!r) throw new Error(`No repo "${repo}" in this feature.`);
  return { f, r };
}

// Every IPC channel is registered through handle(): the same handlers serve the window and, for a peer on the
// radio station, its calls (dispatchRemote). While the window looks at a peer (radio:select), the window's calls
// go to that peer instead (routed); the radio's own channels and the remote-access switch always stay here.
// Declared before the first registration below: handle() runs while the module loads. Each handler is stored with
// its channel's argument schema (shared/remote-schemas.ts), which dispatchRemote checks; the window's own ipcMain
// calls are trusted and not checked.
type Handler = (...args: any[]) => unknown;
const handlers = new Map<string, HandlerEntry>();
function handle(channel: string, fn: Handler): void {
  handlers.set(channel, handlerEntry(channel, fn));
  ipcMain.handle(channel, (e, ...args: unknown[]) => routed(channel, () => fn(e, ...args), args));
}
/** The peer the window is looking at (null: this instance). */
let remoteTarget: string | null = null;

// Speech to text is this machine's own (localChannel): its models and microphone, also while a peer is shown.
handle("speech:status", () => speechModels.status());
handle("speech:download", (_e, id: string) => attempt(() => speechModels.download(id)));
handle("speech:cancel", (_e, id: string) => speechModels.cancel(id));
handle("speech:delete", (_e, id: string) => attempt(() => speechModels.delete(id)));
handle("speech:microphone", async () => {
  // macOS asks once and remembers. A background start (an agent's, a throwaway one) never puts its question before the user.
  if (process.platform !== "darwin" || inBackground) return true;
  return systemPreferences.askForMediaAccess("microphone");
});

/** What the window sees of the state: the hall it shows. */
const shownState = () => store.of(store.active);
handle("state:get", () => shownState());
// The shown hall's visits moved out of its state file (state-archive.json), for the timeline.
handle("state:archivedVisits", () => store.archived(store.active).visits);
handle("sidebar:save", (_e, sidebar: Sidebar) => store.update((s) => ({ ...s, sidebar })));
handle("todolist:get", () => todoList.get());
handle("todolist:save", (e, list: TodoList) => {
  todoList.update(() => normalizeTodoList(list));
  // Open phone pages (Offstage's Todo tab) fetch it again.
  notifyRemote();
  // Saved from a browser (Offstage's desktop layout) or a peer (no sender): the window loads it again. Followers
  // hear of every save.
  if (!e) win?.webContents.send("todolist:changed");
  publishRemote({ kind: "window", channel: "todolist:changed", args: [] });
});
handle("worklog:get", (_e, from: string, to: string) => {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const s = shownState();
  return workedMusic({ features: s.features, chats: s.chats }, (id) => chats.file(id), listArchived(archiveRoots()), a, b);
});

// --- config
handle("config:get", () => ({
  config: configView(readLocalConfig(configDir), codec),
  defaults: { featuresRoot: defaultFeaturesRoot(), chatsRoot: localConfig.featuresRoot, archiveRoot: defaultArchiveRoot(), codaRoot: defaultCodaRoot(), linerNotesRoot: linerNotesRootOf({ archiveRoot: localConfig.archiveRoot }), branchPrefix: DEFAULT_BRANCH_PREFIX, localFiles: DEFAULT_LOCAL_FILES },
  firstRun: !configExists(configDir),
  file: configFile(configDir),
  dataDir,
  canEncrypt: codec.canEncrypt,
}));
handle("config:save", (_e, input: ConfigInput) =>
  attempt(async () => {
    const stored = readLocalConfig(configDir);
    // On/off is the switch's (saved when flipped); a Save from an older form must not undo it.
    const withSwitch: ConfigInput = { ...input, ...(input.remote || stored.remote ? { remote: { ...input.remote, enabled: stored.remote?.enabled } } : {}) };
    // Same for each orchestra's unsupervised switch (flipped, and saved, outside the form).
    if (withSwitch.lines)
      withSwitch.lines = Object.fromEntries(
        Object.entries(withSwitch.lines).map(([n, l]) => {
          const was = stored.lines?.[l.renamedFrom ?? n]?.unsupervised?.enabled;
          return [n, l.unsupervised || was !== undefined ? { ...l, unsupervised: { ...l.unsupervised, enabled: was } } : l];
        }),
      );
    // The radio is saved only by its own controls (radio:*): a Save from the form, however old, keeps it as stored.
    // So is Spotify (spotify:*).
    const { radio: _formRadio, ...fromForm } = await keychain.sealing((c) => applyConfigInput(stored, withSwitch, c));
    saveLocalConfig(configDir, { ...fromForm, ...(stored.radio ? { radio: stored.radio } : {}), ...(stored.spotify ? { spotify: stored.spotify } : {}) });
    // A raised "Merges up to" starts its orchestra's shadow trial; lowered to where the trial began, it ends it.
    if (withSwitch.lines) updateShadows(stored, withSwitch.lines);
    const remoteBefore = JSON.stringify(localConfig.remote ?? {});
    reloadConfig();
    if (JSON.stringify(localConfig.remote ?? {}) !== remoteBefore) void applyRemote();
    applyCommissions();
    features.setConfig(localConfig);
    terminals.setPaths(localConfig.bashPath, localConfig.shellPath);
    // A repo whose auditions start by themselves from now on: what waits already is noted.
    if (stateOk) void auditionStarter.tick();
  }),
);
// An ACP agent, tried: started in the home folder, asked what it can do, stopped. Not for Offstage: it starts a program.
handle("acp:test", (_e, spec: AcpAgentConfig) =>
  attempt(() => {
    const [tidy] = acpAgentsOf([{ ...spec, id: spec.id || "test" }]);
    if (!tidy) throw new Error("It needs a command.");
    return probeAcp(tidy, homedir());
  }),
);
// A local LLM source, tried: its models, and whether it speaks Anthropic's Messages API (which Claude Code needs).
// `apiKey` undefined: the saved one (by `id`).
handle("localLlm:test", (_e, input: { id?: string; baseUrl: string; apiKey?: string }) =>
  attempt(async () => {
    const saved = input.id ? localConfig.localLlms?.find((l) => l.id === input.id) : undefined;
    const key = input.apiKey ?? (saved ? localLlmKey(saved, codec) : undefined);
    const models = await listLocalModels({ baseUrl: input.baseUrl.trim() }, key);
    const res = await fetch(`${anthropicBase(input.baseUrl)}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", ...(key ? { authorization: `Bearer ${key}`, "x-api-key": key } : {}) },
      body: "{}",
      signal: AbortSignal.timeout(8_000),
    }).catch((e: Error) => e);
    const anthropic = !(res instanceof Error) && res.status !== 404 && res.status !== 405;
    return { models: models.map((m) => m.value), anthropic };
  }),
);
// One saved secret replaced or removed (Configure → System), e.g. a token sealed by Caboose's key.
handle("config:setJiraToken", (_e, line: string | null, token: string | null) =>
  attempt(async () => {
    if (token?.trim()) await keychain.prepare([token.trim()]);
    saveLocalConfig(configDir, setJiraSecret(readLocalConfig(configDir), line, token, codec));
    reloadConfig();
    features.setConfig(localConfig);
  }),
);
handle("song:trivia", (_e, name: string) => songTrivia(name));
handle("song:extract", (_e, name: string) => songExtract(name));
handle("song:preview", (_e, name: string) => songPreview(name));
// The song on Spotify: its app's search when it is installed (it handles spotify: links), else the web player.
handle("song:spotify", (_e, name: string) =>
  attempt(async () => {
    const query = spotifyQuery(name);
    if (!query) throw new Error(`${name} is not a song Superconductor knows.`);
    const hasApp = Boolean(app.getApplicationNameForProtocol("spotify://"));
    await shell.openExternal(spotifySearchUrl(query, hasApp));
  }),
);
// The Spotify playlist of the live features' songs (core/spotify.ts): saved by its own controls, never by the form.
const spotify = new Spotify({
  fetch: (...a) => fetch(...a),
  account: () => {
    const s = localConfig.spotify;
    return { clientId: s?.clientId, refreshToken: spotifyRefreshToken(s, codec), playlistId: s?.playlistId };
  },
  saveAccount: (patch) => saveSpotify(patch),
  cache: () => store.get().spotify ?? { tracks: {} },
  saveCache: (c) => store.update((s) => ({ ...s, spotify: c })),
});
function saveSpotify(patch: Parameters<typeof setSpotify>[1]): void | Promise<void> {
  const save = () => {
    saveLocalConfig(configDir, setSpotify(readLocalConfig(configDir), patch, codec));
    reloadConfig();
    features.setConfig(localConfig);
  };
  // A new refresh token is sealed first (the keychain's API is async); anything else is saved at once.
  return patch.refreshToken ? keychain.prepare([patch.refreshToken]).then(save) : save();
}
const spotifyStatus = (): SpotifyStatus => {
  const s = localConfig.spotify;
  const last = store.get().spotify?.last;
  return {
    ...(s?.clientId ? { clientId: s.clientId } : {}),
    connected: Boolean(s?.refreshToken),
    ...(s?.playlistId ? { playlistId: s.playlistId } : {}),
    redirectUri: SPOTIFY_REDIRECT_URI,
    syncing: spotify.syncing,
    connecting: spotify.connecting,
    ...(last ? { last } : {}),
  };
};
const syncSpotify = (force = false) => spotify.sync(() => store.get().features, force);
handle("spotify:status", () => spotifyStatus());
handle("spotify:connect", (_e, clientId: string) =>
  attempt(async () => {
    if (!clientId?.trim()) throw new Error("Paste your Spotify app's Client ID first.");
    if (spotify.connecting) throw new Error("Already waiting for Spotify in the browser.");
    saveSpotify({ clientId });
    spotify.connecting = true;
    try {
      await spotifyConnect(spotify, clientId.trim(), (url) => shell.openExternal(url));
    } finally {
      spotify.connecting = false;
    }
    await syncSpotify(true);
    return spotifyStatus();
  }),
);
handle("spotify:disconnect", () =>
  attempt(() => {
    spotify.disconnect();
    return spotifyStatus();
  }),
);
handle("spotify:sync", () =>
  attempt(async () => {
    if (!spotify.connected()) throw new Error("Spotify is not connected.");
    await syncSpotify(true);
    return spotifyStatus();
  }),
);
handle("spotify:open", () =>
  attempt(async () => {
    const id = localConfig.spotify?.playlistId;
    if (!id) throw new Error("There is no playlist yet: Connect, or Sync now, makes it.");
    await shell.openExternal(playlistUrl(id, Boolean(app.getApplicationNameForProtocol("spotify://"))));
  }),
);
// After features and chats come, go or change, a sync about 5 s later (only when their songs changed, and only
// when connected); and one at startup.
const songsKey = () =>
  playlistSongs(store.get().features)
    .map((x) => x.slug)
    .join(",");
let spotifySongs = songsKey();
let spotifyTimer: NodeJS.Timeout | undefined;
const scheduleSpotify = (ms = 5_000) => {
  // Only whether a login is saved (reading it needs the keychain, and a store listener must not throw).
  if (!localConfig.spotify?.refreshToken) return;
  clearTimeout(spotifyTimer);
  spotifyTimer = setTimeout(() => void syncSpotify(), ms);
};
store.subscribe(() => {
  const key = songsKey();
  if (key === spotifySongs) return;
  spotifySongs = key;
  scheduleSpotify();
});
if (stateOk) void app.whenReady().then(() => scheduleSpotify());
handle("config:setFavouriteYear", (_e, year: number | null) =>
  attempt(() => {
    const stored = readLocalConfig(configDir);
    const { favouriteYear: _old, home: _home, ...rest } = stored as typeof stored & { home?: unknown };
    const next = favouriteYear(year);
    saveLocalConfig(configDir, next ? { ...rest, favouriteYear: next } : rest);
    reloadConfig();
    features.setConfig(localConfig);
  }),
);
handle("config:pickFolder", async (_e, title: string) => {
  const r = await dialog.showOpenDialog(win!, { title, properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : (r.filePaths[0] ?? null);
});
// --- halls: the roots of features, archive, coda and state (core/halls.ts). Every hall runs at once (core/hallstores.ts);
// the window shows one, and switching only changes which.
/** Per hall: its chats at work and those waiting for the user (the dropdown's badges for the halls not on screen). */
function hallsBusy(): HallsView["busy"] {
  const out: HallsView["busy"] = {};
  for (const { chatId } of chats.workingIds()) {
    const c = store.get().chats.find((x) => x.id === chatId);
    if (!c) continue;
    const b = (out[store.hallOf(c.featureId)] ??= { working: 0, waiting: 0 });
    if (chats.state(chatId).waiting) b.waiting++;
    else b.working++;
  }
  return out;
}
const hallsView = (): HallsView => {
  const v = readHalls(hallsPath);
  return { halls: allHalls(v, settings).map((h) => ({ ...h, isDefault: h.id === DEFAULT_HALL_ID })), active: store.active, busy: hallsBusy() };
};
/** Another hall's chats started, stopped or began to wait: the dropdown hears of it (at most twice a second). */
function hallsChanged(): void {
  hallsTimer ??= setTimeout(() => {
    hallsTimer = undefined;
    win?.webContents.send("halls:changed", hallsView());
  }, 500);
}
/** Throws while a hall has anything running (chats at work, programs, terminals): it cannot leave the app then. */
function hallIdle(id: string, name: string): void {
  const own = store.of(id).features;
  const ids = new Set(own.map((f) => f.id));
  if (hallsBusy()[id]) throw new Error(`${name} has agents working: stop them first (switch to it to see which).`);
  if (own.some((f) => terminals.list(f.id).length)) throw new Error(`${name} has programs or terminals open: close them first.`);
  // Idle sessions end, so nothing of the hall stays live once it is gone.
  for (const c of store.get().chats) if (ids.has(c.featureId)) chats.stop(c.id);
}
handle("halls:list", () => hallsView());
handle("halls:add", (_e, name: string, root: string) =>
  attempt(async () => {
    const r = addHall(readHalls(hallsPath), settings, name, root);
    const paths = hallPaths(r.hall, settings, dataDir);
    ensureHall(paths);
    // Its state first: a corrupt one stops the hall being added (halls.json is not written).
    await putHall(r.hall, paths);
    writeHalls(hallsPath, r.halls);
    return hallsView();
  }),
);
handle("halls:rename", (_e, id: string, name: string) =>
  attempt(() => {
    const v = renameHall(readHalls(hallsPath), id, name);
    writeHalls(hallsPath, v);
    const h = v.halls.find((x) => x.id === id);
    if (h) store.rename(h);
    return hallsView();
  }),
);
handle("halls:move", (_e, id: string, root: string) =>
  attempt(async () => {
    const v = moveHall(activate(readHalls(hallsPath), store.active), settings, id, root);
    const h = v.halls.find((x) => x.id === id)!;
    hallIdle(id, h.name);
    const paths = hallPaths(h, settings, dataDir);
    ensureHall(paths);
    // Its state is read again from the new folder (what was in the old one stays there); a corrupt one stops the move.
    await putHall(h, paths);
    writeHalls(hallsPath, v);
    return hallsView();
  }),
);
handle("halls:remove", (_e, id: string) =>
  attempt(() => {
    const v = removeHall(activate(readHalls(hallsPath), store.active), id);
    hallIdle(id, readHalls(hallsPath).halls.find((x) => x.id === id)?.name ?? "That hall");
    writeHalls(hallsPath, v);
    store.drop(id);
    return hallsView();
  }),
);
handle("halls:switch", (_e, id: string) => switchHall(id));
const switchHall = (id: string) =>
  attempt(() => {
    if (store.active === id) return;
    if (!store.has(id)) throw new Error("That hall is gone.");
    // Remembered, so the next start opens in it too.
    writeHalls(hallsPath, activate(readHalls(hallsPath), id));
    store.show(id);
    reloadConfig();
    features.setConfig(localConfig);
    // Nothing stops: the other hall's chats, programs and terminals carry on. The window starts again on the new
    // hall, so every view reads its features, archive, Coda and liner notes afresh.
    watching.report(null);
    setTimeout(() => win?.webContents.reload(), 100);
  });
/**
 * Moves a feature or standalone chat to another hall (features.moveToHall: its folder with its worktrees, its setup
 * logs and its record in the hall's state), with its chats' transcripts and its looking time. Refused while any of its
 * chats works or has messages queued, or a program or terminal of it is open, as hallIdle refuses. Its agents'
 * sessions are bound to the old folder: the idle ones end before the move and their ids are forgotten after it, so the
 * next message starts a fresh session; the transcripts stay. Like the other halls:* channels, local to the window.
 */
handle("halls:moveFeature", (_e, featureId: string, hallId: string) =>
  attempt(async () => {
    const f = featureOrThrow(featureId);
    if (!store.has(hallId)) throw new Error("That hall is gone.");
    const own = store.get().chats.filter((c) => c.featureId === f.id);
    const ids = new Set(own.map((c) => c.id));
    if (chats.workingIds().some((w) => ids.has(w.chatId))) throw new Error("Its agents are working or have messages queued: stop them first.");
    if (terminals.list(f.id).length) throw new Error("It has programs or terminals open: close them first.");
    // Where its transcripts and looking time are now: after the move the same calls name the new hall's places.
    const transcripts = own.map((c) => [c.id, chats.file(c.id)] as const);
    watching.flush();
    const watchFrom = watching.file(f.id);
    chats.stopFeature(f.id);
    const moved = await features.moveToHall(f.id, hallId);
    if (!moved.ok) throw new Error(moved.error);
    chats.forgetSessions(f.id);
    const follow = (from: string, to: string) => {
      if (!existsSync(from)) return;
      try {
        mkdirSync(dirname(to), { recursive: true });
        movePath(from, to);
      } catch (e) {
        appLog.error("main.movePath", `moving ${from} to ${to}`, e);
      }
    };
    for (const [id, from] of transcripts) follow(from, chats.file(id));
    follow(watchFrom, watching.file(f.id));
    hallsChanged();
  }),
);
handle("config:checkRepo", (_e, path: string) => checkRepo(path));
handle("config:scanRepos", (_e, folder: string) => scanRepos(folder));
handle("config:previewLocalFiles", (_e, repoPath: string, patterns: string[]) =>
  attempt(() => scanLocalFiles(repoPath, patterns)),
);
handle("config:terminalFont", () => localConfig.terminalFont);

// --- jira
// `line`: that line's Jira (its own, or the general one); none: the general one.
handle("jira:test", (_e, line?: string) => attempt(() => needJira(line).myself()));
/**
 * Clean up empty subtasks (Configure → Jira, core/subtaskcleanup.ts): the subtasks in every hall's live and archived
 * features' jira.txt that never got a PR. Local to the window (not on the radio's allow-list): it closes Jira issues.
 */
const cleanupFeatures = () => [
  ...store.get().features.filter((f) => !f.archived && f.kind !== "chat").map(cleanupFeature),
  ...listArchived(allArchiveRoots()).flatMap((a) => archivedFeature(a.folder) ?? []),
];
handle("jira:emptySubtasks", () =>
  attempt(() =>
    findEmptySubtasks({
      features: cleanupFeatures,
      checkout: (repo) => localConfig.repos.find((r) => r.name === repo)?.path,
      jira,
      hasPr: async (cwd, branch, key) => {
        if (!(await slugOf(cwd))) throw new Error("its origin is not on GitHub");
        if (branch && (await github.pr(cwd, branch))) return true;
        return mentionsKey(JSON.parse(await run("gh", prSearchArgs(key), cwd)), key);
      },
    }),
  ),
);
handle("jira:closeSubtasks", (_e, keys: string[]) => attempt(() => closeSubtasks(Array.isArray(keys) ? keys.map(String) : [], { features: cleanupFeatures, jira })));
handle("jira:issue", (_e, key: string, line?: string) => attempt(() => needJira(line).issue(key)));
handle("jira:mine", (_e, line?: string) => attempt(() => needJira(line).myIssues()));
handle("jira:feature", (_e, featureId: string) => features.jiraOf(featureId));
handle("jira:transitions", (_e, featureId: string, key: string) => features.jiraMoves(featureId, key));
handle("jira:setStatus", (_e, featureId: string, key: string, moveId: string) => features.setJiraStatus(featureId, key, moveId));
/** Given back: it catches up with the work right away. */
handle("jira:giveBack", async (_e, featureId: string, key: string) => {
  const r = await features.giveBackJira(featureId, key);
  if (r.ok) await overviewOf(featureId).then((ov) => features.followJira(featureId, ov, true), (e) => appLog.debug("main.giveBackJira", "no overview (it follows with the next one)", e));
  return r;
});
handle("jira:setTask", (_e, featureId: string, key: string | null, opts?: RekeyOptions) => features.setTask(featureId, key, opts));
handle("jira:planTaskChange", (_e, featureId: string, key: string) => features.planTaskChange(featureId, key));
handle("jira:applyTaskChange", (_e, featureId: string, key: string, choices: Record<string, string>, opts?: RekeyOptions) =>
  features.applyTaskChange(featureId, key, choices, opts),
);
handle("jira:previewRekey", (_e, featureId: string, repo: string, key: string | null) => features.previewRekey(featureId, repo, key));
handle("feature:details", (_e, featureId: string, details: FeatureDetails) => {
  const wasPaused = featureById(featureId)?.status === "paused";
  const out = features.setDetails(featureId, details);
  // Un-pausing a feature whose wish waits for the user is the same as Carry on in 🔁.
  const run = wasPaused && details.status && details.status !== "paused" ? (store.get().wishRuns ?? []).find((r) => r.featureId === featureId && r.stage === "needs-human" && !r.handedOff) : undefined;
  if (run) goOnWish(run.key);
  if (run) void supervisor.answer(run.key, [], true, "Superconductor (the feature un-paused)").catch((e) => appLog.debug("main.answer", "failed (ignored)", e));
  return out;
});
/**
 * Update blurb (a left-pane row's right-click): every prompt the user gave in the feature's chats, oldest first,
 * goes to its conductor's agent (the setting's, without one) as one question; the answer becomes its title.
 */
handle("feature:updateBlurb", (_e, featureId: string) =>
  attempt(async () => {
    const f = featureById(featureId);
    if (!f || f.archived) throw new Error("Unknown or archived feature.");
    const mine = store.get().chats.filter((c) => c.featureId === featureId);
    const said = mine
      .flatMap((c) => chats.events(c.id).filter((e) => e.t === "user"))
      .sort((a, b) => a.at.localeCompare(b.at));
    const prompts = promptsOf(said);
    if (!prompts.length) throw new Error("Nothing was said in it yet: there is nothing to make a blurb of.");
    const conductor = mine.find((c) => !c.repo && !c.lessons && !c.coda);
    const provider = providerOf(conductor ? (conductor.agent ?? "claude") : localConfig.defaultAgent);
    if (!provider?.ask) throw new Error("Its agent cannot be asked for a blurb.");
    const answer = await provider.ask(blurbPrompt(f, prompts), f.folder);
    const title = cleanBlurb(answer);
    if (!title) throw new Error("The agent gave no blurb.");
    const r = features.setDetails(featureId, { title }, "refresh");
    if (!r.ok) throw new Error(r.error);
    // Its picture too, unless the user chose one (or nothing fits: then its title's words choose).
    const picture = blurbPicture(answer);
    if (picture) features.setPicture(featureId, picture);
    return title;
  }),
);
handle("feature:components", (_e, featureId: string, repo: string, components: string[] | null | "suggest") =>
  components === "suggest" ? features.setComponents(featureId, repo, null, null, trackedNow(featureId, repo)) : features.setComponents(featureId, repo, components, "user", trackedNow(featureId, repo)),
);
// --- cutting the next release tag (repos whose strategy is "tag")
/** A repo's release strategy and ignored tags: this machine's config first, then the repo's own. */
const repoOwn = (source: string) => {
  try {
    return loadRepoConfig(source);
  } catch (e) {
    appLog.debug("main.repoOwn", "failed (ignored)", e);
    return {};
  }
};
const releaseStrategy = (repo: string, source: string) => {
  const entry = localConfig.repos.find((r) => r.name === repo);
  return strategyOf(entry, repoOwn(source), entry?.line ? localConfig.lines[entry.line]?.releaseStrategy : undefined);
};
/** Ignored tags: listed in this machine's config or the repo's own, plus those in the files either points to. */
const ignoredTags = (repo: string, source: string) => {
  const sources = [localConfig.repos.find((r) => r.name === repo), repoOwn(source)];
  return sources.flatMap((c) => [...(c?.ignoreTags ?? []), ...(c?.ignoreTagsFile ? readIgnoreFile(c.ignoreTagsFile, source) : [])]);
};
handle("release:plan", (_e, featureId: string, repo: string) =>
  attempt(() => {
    const r = liveRepo(featureId, repo).r;
    return tagPlan(r.source, r.baseRef, ignoredTags(r.name, r.source));
  }),
);
handle("release:tag", (_e, featureId: string, repo: string, prefix: string) =>
  attempt(async () => {
    const r = liveRepo(featureId, repo).r;
    if (releaseStrategy(r.name, r.source) !== "tag") throw new Error(`${repo}'s releases are not made by tagging (see its release strategy in Configure).`);
    const out = await tagNextRelease(r.source, r.baseRef, prefix, ignoredTags(r.name, r.source));
    appendLog(featureOrThrow(featureId).folder, { from: "user", text: `Tagged ${out.tag} on ${r.baseRef} (${out.commit.slice(0, 8)}) in ${r.name}, after ${out.previous}.` });
    prDetails.forget();
    return out;
  }),
);
handle("github:approval", (_e, featureId: string, repo: string, tags: string[]) =>
  attempt(async () => {
    const r = liveRepo(featureId, repo).r;
    const slug = await slugOf(r.source);
    if (!slug) throw new Error(`${repo}'s origin is not on GitHub.`);
    const url = await github.approvalUrl(r.source, slug, tags);
    await shell.openExternal(url);
    return url;
  }),
);
/** Asks Copilot to review the feature's open PRs (one repo's, or all): the desktop's Copilot icon, and the phone's. */
async function askCopilot(featureId: string, repo?: string): Promise<CopilotRequestOutcome> {
  const f = featureOrThrow(featureId);
  const ov = await overviewOf(featureId, true);
  const out: CopilotRequestOutcome = { requested: [], skipped: [], failed: [] };
  await Promise.all(
    f.repos
      .filter((r) => !repo || r.name === repo)
      .map(async (r) => {
        const pr = ov.repos.find((x) => x.name === r.name)?.pr;
        if (!pr) return void out.skipped.push({ repo: r.name, why: "no PR" });
        if (pr.state !== "OPEN" && pr.state !== "DRAFT") return void out.skipped.push({ repo: r.name, why: `PR #${pr.number} is ${pr.state.toLowerCase()}` });
        if (copilotPending(pr)) return void out.skipped.push({ repo: r.name, why: "a Copilot review is already pending" });
        if (pr.copilot?.current) return void out.skipped.push({ repo: r.name, why: `Copilot already reviewed the latest commit (${pr.copilot.summary})` });
        try {
          await github.requestCopilotReview(r.path, pr.number);
          out.requested.push(r.name);
        } catch (e) {
          out.failed.push({ repo: r.name, error: (e as Error).message });
        }
      }),
  );
  prDetails.forget();
  return out;
}
handle("github:copilotReview", (_e, featureId: string, repo?: string) => attempt(() => askCopilot(featureId, repo)));
// People reviewing a PR: whom to ask (this repo's recent ones, GitHub's suggestions), search, ask.
const repoSlug = async (featureId: string, repo: string) => {
  const r = liveRepo(featureId, repo).r;
  const slug = await slugOf(r.source);
  if (!slug) throw new Error(`${repo}'s origin is not on GitHub.`);
  return { r, slug };
};
handle("github:reviewerSuggestions", (_e, featureId: string, repo: string, pr: number) =>
  attempt(async () => {
    const { r, slug } = await repoSlug(featureId, repo);
    const { suggested, requested } = await github.suggestedReviewers(r.path, slug, pr);
    return { recent: store.get().recentReviewers?.[slug] ?? [], suggested, requested };
  }),
);
handle("github:searchReviewers", (_e, featureId: string, repo: string, text: string) =>
  attempt(async () => {
    const { r, slug } = await repoSlug(featureId, repo);
    return github.searchReviewers(r.path, slug, text);
  }),
);
handle("github:requestReviewers", (_e, featureId: string, repo: string, pr: number, who: ReviewerEntity[]) =>
  attempt(async () => {
    const { r, slug } = await repoSlug(featureId, repo);
    await github.requestReviewers(r.path, pr, slug.split("/")[0], who);
    store.update((s) => ({
      ...s,
      recentReviewers: { ...s.recentReviewers, [slug]: [...who].reverse().reduce((list, e) => pushRecentReviewer(list, e), s.recentReviewers?.[slug] ?? []) },
    }));
    const names = who.map((e) => (e.kind === "user" ? `@${e.login}` : `team ${e.slug}`)).join(", ");
    appendLog(featureOrThrow(featureId).folder, { from: "user", text: `Asked ${names} to review PR #${pr} of ${repo}.` });
    prDetails.forget();
  }),
);
// Telling reviewers on Slack, in the feature's orchestra's own workspace, as the user (see shared/slack.ts).
const slackPeopleMemo = new Map<string, { at: number; people: Promise<SlackDirectoryPerson[]> }>();
function slackOf(line: string | undefined): { line: string; slack: Slack; domain?: string } | null {
  const own = line ? localConfig.lines[line]?.slack : undefined;
  const token = slackToken(own, codec);
  return line && token ? { line, slack: new Slack(token), ...(own?.domain ? { domain: own.domain } : {}) } : null;
}
const needSlack = (featureId: string) => {
  const f = featureOrThrow(featureId);
  const s = slackOf(f.line);
  if (!s) throw new Error(f.line ? `The ${f.line} orchestra has no Slack token: add one in Configure → Slack.` : "The feature is in no orchestra, so it has no Slack.");
  return s;
};
handle("slack:reviewInfo", (_e, featureId: string, prUrl?: string) =>
  attempt((): SlackReviewInfo | null => {
    const s = slackOf(featureOrThrow(featureId).line);
    if (!s) return null;
    const st = store.get();
    return {
      line: s.line,
      ...(s.domain ? { domain: s.domain } : {}),
      people: st.slackPeople?.[s.line] ?? {},
      channels: st.slackChannels?.[s.line] ?? [],
      nudgeTemplate: localConfig.lines[s.line]?.slack?.nudgeTemplate || DEFAULT_NUDGE,
      nudges: (prUrl && st.slackNudges?.[prUrl]) || {},
    };
  }),
);
// A nudge: a DM to a requested reviewer linked to a Slack person, counted per PR (old PRs' counts are forgotten).
handle("slack:nudge", (_e, featureId: string, prUrl: string, login: string, text: string) =>
  attempt(async () => {
    const { line, slack } = needSlack(featureId);
    const person = store.get().slackPeople?.[line]?.[loginKey(login)];
    if (!person) throw new Error(`@${login} is not linked to a Slack person yet: link them first.`);
    const sent = await slack.send({ to: { kind: "dm", person }, text });
    if (!sent.ok) throw new Error(sent.error ?? "Slack did not take the message.");
    const now = Date.now();
    const nudge = bumpNudge(store.get().slackNudges?.[prUrl]?.[loginKey(login)], new Date(now).toISOString());
    store.update((s) => ({ ...s, slackNudges: pruneNudges({ ...s.slackNudges, [prUrl]: { ...s.slackNudges?.[prUrl], [loginKey(login)]: nudge } }, now) }));
    appendLog(featureOrThrow(featureId).folder, { from: "user", text: `Nudged ${person.name} (@${login}) on Slack about ${prUrl} (${nudge.count}×).` });
    return nudge;
  }),
);
handle("slack:searchPeople", (_e, featureId: string, text: string) =>
  attempt(async () => {
    const { line, slack } = needSlack(featureId);
    // The workspace's people, read once in a while (a big workspace takes a few pages).
    let memo = slackPeopleMemo.get(line);
    if (!memo || Date.now() - memo.at > 10 * 60_000) {
      memo = { at: Date.now(), people: slack.people() };
      slackPeopleMemo.set(line, memo);
      memo.people.catch(() => slackPeopleMemo.delete(line));
    }
    return matchPeople(await memo.people, text).map(({ display: _d, ...p }) => p);
  }),
);
handle("slack:linkPerson", (_e, featureId: string, login: string, person: SlackPerson | null) =>
  attempt(() => {
    const { line } = needSlack(featureId);
    store.update((s) => {
      const { [loginKey(login)]: _old, ...rest } = s.slackPeople?.[line] ?? {};
      return { ...s, slackPeople: { ...s.slackPeople, [line]: person ? { ...rest, [loginKey(login)]: person } : rest } };
    });
  }),
);
handle("slack:send", (_e, featureId: string, sends: SlackSend[]) =>
  attempt(async () => {
    const { line, slack } = needSlack(featureId);
    const sent = await Promise.all(sends.map((x) => slack.send(x)));
    const channels = sent.flatMap((x) => (x.ok && x.to.kind === "channel" ? [x.to.channel] : []));
    if (channels.length) store.update((s) => ({ ...s, slackChannels: { ...s.slackChannels, [line]: channels.reduce((list, c) => pushRecentChannel(list, c), s.slackChannels?.[line] ?? []) } }));
    const told = sent.filter((x) => x.ok).map((x) => (x.to.kind === "dm" ? x.to.person.name : channelLabel(x.to.channel)));
    if (told.length) appendLog(featureOrThrow(featureId).folder, { from: "user", text: `Told ${told.join(", ")} on Slack.` });
    return sent;
  }),
);
handle("slack:test", (_e, line: string) =>
  attempt(async () => {
    const s = slackOf(line);
    if (!s) throw new Error(`The ${line} orchestra has no Slack token yet.`);
    const me = await s.slack.whoAmI();
    if (s.domain && me.domain && s.domain !== me.domain) throw new Error(`The token is for ${me.domain}.slack.com, not ${s.domain}.slack.com.`);
    return `${me.user} in ${me.team} (${me.domain}.slack.com)`;
  }),
);
handle("feature:addable", (_e, featureId: string) => addable(featureId).map((r) => r.name));
handle("feature:scripts", (_e, featureId: string, repo: string) => {
  const r = featureById(featureId)?.repos.find((x) => x.name === repo);
  return r ? features.scriptsFor(r.name, r.source) : {};
});
handle("conductor:import", () => attempt(() => conductorImport(new Set(localConfig.repos.map((r) => r.path)))));
handle("config:repoRules", (_e, path: string) => conductorRules(path));
handle("apps:list", async () => {
  const m = realMachine();
  return Promise.all(
    availableApps(m, localConfig.openWith).map(async (a) => {
      const path = appIconPath(a.id, m);
      // On macOS getFileIcon gives a generic icon for .app bundles; Quick Look's thumbnail is the real one.
      const icon = !path
        ? null
        : process.platform === "darwin"
          ? await nativeImage.createThumbnailFromPath(path, { width: 64, height: 64 }).catch(() => null)
          : await app.getFileIcon(path, { size: "normal" }).catch(() => null);
      return icon && !icon.isEmpty() ? { ...a, icon: icon.toDataURL() } : a;
    }),
  );
});
handle("apps:open", (_e, app: AppId, path: string) =>
  attempt(() => {
    // Only folders Superconductor knows: features, their worktrees, configured repos.
    const known =
      store.get().features.some((f) => f.folder === path || f.repos.some((r) => r.path === path)) ||
      localConfig.repos.some((r) => r.path === path);
    if (!known) throw new Error(`Not a folder Superconductor knows: ${path}`);
    openIn(app, path, realMachine(), localConfig.openWith?.[app]);
  }),
);
handle("jira:setSubtask", (_e, featureId: string, repo: string, key: string | null, opts?: RekeyOptions) =>
  features.setSubtask(featureId, repo, key, opts),
);
handle("jira:createStory", (_e, epic: string, summary: string, line?: string, concert?: string) => features.createStory(epic, summary, line, concert));
handle("jira:createTask", (_e, featureId: string, summary: string, link?: boolean) => features.createTask(featureId, summary, link ?? true));
handle("jira:setConcert", (_e, featureId: string, name: string | null) => features.setConcert(featureId, name));
handle("jira:align", (_e, featureId: string) => features.alignWithJira(featureId));
handle("jira:subtasksForPrs", (_e, featureId: string, repos: string[]) => features.subtasksForPrs(featureId, repos));
handle("jira:createSubtask", (_e, featureId: string, repo: string, opts?: RekeyOptions) => features.createSubtask(featureId, repo, opts));

// --- features
handle("feature:create", (_e, input: NewFeature) => createFeature(input));
/**
 * A new feature with its central chat; with a description, the chat starts on it right away. `prepare` runs on the
 * new feature before its chat starts (StartFeature links it there, so the chat's first instructions name the link).
 */
async function createFeature(input: NewFeature, opts: { by?: SentBy; prepare?: (f: Feature) => void } = {}): Promise<Result<Feature>> {
  const text = input.text?.trim();
  const firstLine = text?.split("\n")[0] ?? "";
  const r = await features.create({ ...input, title: input.title ?? (firstLine.length > 60 ? `${firstLine.slice(0, 59)}…` : firstLine || undefined) });
  // The central chat, with the chosen agent; with a description it starts on it right away (and proposes the repos).
  if (r.ok) {
    opts.prepare?.(r.value);
    const chat = chats.create(r.value.id, input.agent);
    if (chat.ok && text) chats.send(chat.value.id, text, opts.by ?? "you");
  }
  return r.ok ? { ok: true, value: featureById(r.value.id) ?? r.value } : r;
}
/**
 * A new, separate feature started by the agent of a feature or standalone chat when the user asked or agreed (the
 * StartFeature tool): in the same hall, linked back to the feature or chat that started it, and noted in both logs.
 */
async function startFeatureFrom(fromId: string, input: StartFeatureInput): Promise<Result<Feature>> {
  const from = featureById(fromId);
  if (!from) return { ok: false, error: "Unknown feature." };
  const origin = `${isChat(from) ? "chat" : "feature"} ${from.name}${from.title ? ` (${from.title})` : ""}`;
  const r = await createFeature(
    { text: input.text, ...(input.repos?.length ? { repos: input.repos } : {}), ...(input.size ? { size: input.size } : {}), ...(input.title ? { title: input.title } : {}), ...(input.agent ? { agent: input.agent } : {}), hall: store.hallOf(from.id) },
    {
      by: "superconductor",
      prepare: (f) => {
        appendLog(f.folder, { from: "superconductor", text: `Started by the ${origin}, whose agent started it as you asked.` });
        features.setLink(f.id, { featureId: from.id, name: from.name, ...(from.title ? { title: from.title } : {}) }, true);
      },
    },
  );
  goingOn(r);
  if (r.ok) appendLog(from.folder, { from: "superconductor", text: `Started the feature ${r.value.name}${r.value.title ? ` (${r.value.title})` : ""} from this one, as you asked; it is linked to this one.` });
  return r;
}
// --- standalone chats: features of kind "chat" until promoted
/** A standalone chat with its chat; the feature is forgotten again when the chat cannot be made. */
const createStandalone = (agent?: Agent, hall?: string) => {
  const r = features.createChat(hall ? { hall } : {});
  if (!r.ok) return r;
  const chat = chats.create(r.value.id, agent);
  if (!chat.ok) {
    features.forget(r.value.id);
    return chat;
  }
  return r;
};
handle("standalone:create", (_e, agent?: Agent) => createStandalone(agent));
/** A Todo item becomes a chat: a new standalone chat, started with the item's text. */
handle("todolist:toChat", (_e, text: string): Result<Feature> => {
  const r = features.createChat();
  if (!r.ok) return r;
  const chat = chats.create(r.value.id);
  if (!chat.ok) {
    features.forget(r.value.id);
    return chat;
  }
  const sent = chats.send(chat.value.id, text, "you");
  return sent.ok ? r : { ok: false, error: `The chat was made, but sending the text failed: ${sent.error}` };
});
/**
 * A standalone chat becomes a feature, from the window ("you") or by its own agent when the user asked ("agent", the
 * PromoteChat tool). Its sessions end once their turns are over, so the next message resumes each as the feature's
 * central chat, with the feature's instructions and tools.
 */
function promoteChat(id: string, opts: { size?: FeatureSize; title?: string }, by: "you" | "agent"): Result<Feature> {
  const r = features.promote(id, opts);
  if (!r.ok) return r;
  appendLog(r.value.folder, { from: by, text: by === "you" ? "Promoted this chat to a feature." : "Promoted this chat to a feature, as you asked." });
  for (const c of store.get().chats) if (c.featureId === id) chats.restartAfterTurn(c.id);
  return r;
}
handle("standalone:promote", (_e, id: string, opts: { size?: FeatureSize; title?: string }) => promoteChat(id, opts, "you"));
// --- archived features (read from the archive folders) and continuing them
const archiveRootsOf = (c: typeof localConfig) => [c.archiveRoot, ...Object.values(c.lines).flatMap((l) => (l.archiveRoot ? [l.archiveRoot] : []))];
/** The archive folders of the hall on screen (the window's Repertoire). */
const archiveRoots = () => archiveRootsOf(localConfig);
/** Every hall's archive folders (a linked feature may have ended in another hall). */
const allArchiveRoots = () => [...new Set(store.ids().flatMap((h) => archiveRootsOf(configOf(h))))];
/** An archive folder the window names, but only one of the archived features Superconductor lists. */
const archivedAt = (folder: string) => {
  const a = listArchived(archiveRoots()).find((x) => x.folder === folder);
  if (!a) throw new Error("That is not an archived feature (moved or deleted?).");
  return a;
};
handle("archived:list", () => listArchived(archiveRoots()));
handle("archived:chat", (_e, folder: string, chatId: string) => archivedChatEvents(archivedAt(folder), chatId));
handle("archived:docs", (_e, folder: string) => archivedDocs(archivedAt(folder)));
handle("archived:continue", (_e, folder: string, opts: { repos: string[]; title?: string }) =>
  attempt(async () => {
    const a = archivedAt(folder);
    const r = await features.continueFrom(a, opts);
    if (!r.ok) throw new Error(r.error);
    const f = r.value;
    // The central chat first (so it is the one that opens), then the repo chats whose repo came along.
    // Chats that were never used are left behind.
    const used = a.chats.filter((c) => c.messages > 0);
    const ordered = [...used.filter((c) => !c.repo), ...used.filter((c) => c.repo)];
    let central = false;
    for (const c of ordered) {
      if (c.repo && !f.repos.some((x) => x.name === c.repo)) continue;
      const made = chats.create(f.id, c.agent, c.repo);
      const chat = made.ok ? made : chats.create(f.id, undefined, c.repo); // that agent is not available here
      if (!chat.ok) continue;
      if (c.title && c.title !== "New chat" && c.title !== c.repo) chats.rename(chat.value.id, c.title);
      chats.importHistory(chat.value.id, archivedChatEvents(a, c.id), { name: a.name, archivedAt: a.archivedAt, history: `history/${basename(c.file, ".jsonl")}.md` });
      if (!c.repo) central = true;
    }
    if (!central) chats.create(f.id);
    return featureById(f.id) ?? f;
  }),
);
// Fork… (the feature header): Encore applied to a live feature at a turn of one of its chats (Features.forkAt).
handle("feature:fork", (_e, featureId: string, chatId: string, n: number, opts: { repos: string[]; title?: string }) =>
  attempt(async () => {
    const src = featureOrThrow(featureId);
    if (store.get().chats.find((c) => c.id === chatId)?.featureId !== src.id) throw new Error("That chat is not this feature's.");
    if (!chats.eventsUpTo(chatId, n)) throw new Error(`That chat has no checkpoint of turn ${n}.`);
    await chats.settled(chatId);
    const r = await features.forkAt(featureId, chatId, n, opts);
    if (!r.ok) throw new Error(r.error);
    const carried = await chats.importFork(src, chatId, n, r.value);
    if (!carried.ok) appendLog(r.value.folder, { from: "superconductor", text: `The chats were not carried over: ${carried.error}` });
    return featureById(r.value.id) ?? r.value;
  }),
);
handle("feature:link", (_e, featureId: string, other: FeatureLink) => features.setLink(featureId, other, true));
handle("feature:unlink", (_e, featureId: string, otherId: string) => {
  const other = featureById(featureId)?.links?.find((l) => l.featureId === otherId);
  return other ? features.setLink(featureId, other, false) : { ok: true, value: undefined };
});
handle("feature:setRepoModel", (_e, featureId: string, repo: string, choice: (ModelChoice & { agent: Agent }) | null) =>
  features.setRepoModel(featureId, repo, choice),
);
handle("feature:addRepo", (_e, featureId: string, repo: string, from?: StartFrom) => features.addRepo(featureId, repo, from));
// Dropping a repo from a feature (see Features.dropRepo): not while its chat works or waits; its
// programs and terminals are stopped; on delete its open PR is closed first and its chats go with it.
handle("feature:dropRepo", (_e, featureId: string, repo: string, mode: "archive" | "delete") =>
  attempt(async () => {
    const f = featureOrThrow(featureId);
    const r = f.repos.find((x) => x.name === repo);
    if (!r) throw new Error(`${repo} is not in this feature.`);
    const repoChats = store.get().chats.filter((c) => c.featureId === featureId && c.repo === repo);
    if (repoChats.some((c) => chats.state(c.id).running || chats.state(c.id).waiting)) throw new Error(`${repo}'s chat is working or waiting for you: stop it first.`);
    const pr = existsSync(r.path) ? await github.pr(r.path, r.branch).catch(() => null) : null;
    // Someone else's PR taken over is theirs to close.
    if (mode === "delete" && pr?.state === "OPEN" && !r.adopted?.byOther) await github.closePr(r.path, pr.number);
    for (const t of terminals.list(featureId).filter((t) => t.repo === repo)) await terminals.stop(t.id, 3000).catch((e) => appLog.debug("main.list", "failed (ignored)", e));
    const out = await features.dropRepo(featureId, repo, mode, pr?.number);
    if (!out.ok) throw new Error(out.error);
    if (mode === "delete") for (const c of repoChats) chats.remove(c.id);
    prDetails.forget();
    return out.value;
  }),
);
// Wishlists: each repo's own GitHub issues with its orchestra's wish label (core/wishes.ts).
// Trusted: the login gh is logged in as on this machine, and no one else (core/trust.ts).
const trustedLogin = new TrustedLogin();
const wishes = new Wishes(undefined, () => trustedLogin.login());
const wishLabel = (repo: RepoEntry) => (repo.line ? localConfig.lines[repo.line]?.unsupervised?.label : undefined) || UNSUPERVISED_DEFAULTS.label;
const onGitHubCache = new Map<string, boolean>();
async function repoOnGitHub(path: string): Promise<boolean> {
  if (!onGitHubCache.has(path)) onGitHubCache.set(path, await git(path, "remote", "get-url", "origin").then((u) => /github\.com[:/]/.test(u), () => false));
  return onGitHubCache.get(path)!;
}
/** The repos whose wishlists count (on GitHub, not left out), in an orchestra or all. */
async function wishRepos(line?: string): Promise<RepoEntry[]> {
  const list = localConfig.repos.filter((r) => !r.wishes?.off && (line === undefined || (r.line ?? "") === line));
  const ok = await Promise.all(list.map((r) => repoOnGitHub(r.path)));
  return list.filter((_, i) => ok[i]);
}
/** Whether each configured repo can take wishes at all (on GitHub, not left out), in config order. */
const wishOnGitHub = () => Promise.all(localConfig.repos.map((r) => (r.wishes?.off ? false : repoOnGitHub(r.path))));
/** The open wishes of the repos (in an orchestra, or all), a few repos at a time (each is a gh call). */
async function listWishes(line?: string): Promise<WishList> {
  const repos = await wishRepos(line);
  // Each repo's takeover cap, its orchestra's (the Wishlist's Take over button and its tooltip).
  const maxTakeovers = Object.fromEntries(repos.map((r) => [r.name, (r.line ? localConfig.lines[r.line]?.unsupervised?.maxTakeovers : undefined) || UNSUPERVISED_DEFAULTS.maxTakeovers]));
  const out: WishList = { wishes: [], errors: [], repos: repos.map((r) => r.name), maxTakeovers };
  // A few at a time: each is a gh call.
  for (let i = 0; i < repos.length; i += 6) {
    await Promise.all(
      repos.slice(i, i + 6).map((r) =>
        Promise.all([
          wishes.list(r.name, r.path, wishLabel(r)).then(
            (w) => void out.wishes.push(...w),
            (e: Error) => void out.errors.push({ repo: r.name, error: e.message.split("\n")[0] }),
          ),
          // Its Commissions (core/commissions.ts), beside its issues.
          commissions?.list(r).then(
            (w) => void out.wishes.push(...w),
            (e: Error) => void out.errors.push({ repo: r.name, error: `Slack: ${e.message.split("\n")[0]}` }),
          ),
        ]),
      ),
    );
  }
  return out;
}
handle("wishes:list", (_e, line?: string) => attempt(() => listWishes(line)));
/** A new wish in a repo: an issue with its orchestra's wish label (the Wishlist, the Add-a-wish dialog, the remote page). */
// `by`: "me" claims it for this instance at once (it then starts it as its own; the others leave it until the
// claim goes quiet), "others" labels it sc:not-by:<this instance> (shared/claims.ts).
async function addWish(repo: string, title: string, body: string, agents?: WishAgents, needs?: string[], by?: unknown): Promise<{ number: number; url: string }> {
  const r = localConfig.repos.find((x) => x.name === repo);
  if (!r) throw new Error(`No repository called "${repo}".`);
  if (by !== undefined && by !== "me" && by !== "others") throw new Error(`Unknown pick for who handles the wish: ${String(by)}.`);
  if (!(await repoOnGitHub(r.path))) throw new Error(`${repo} is not on GitHub: its wishlist is its GitHub issues.`);
  const name = me().name;
  const made = await wishes.create(r.path, wishLabel(r), title, body, agents, Array.isArray(needs) ? needs.filter((t) => typeof t === "string") : [], by === "others" ? name : undefined);
  if (by === "me") {
    // Best effort: the wish is added either way (reopening the dialog would add it twice).
    const at = new Date().toISOString();
    try {
      await wishes.claim(r.path, made.number, { by: name, at, beat: at });
      await wishes.setHolder(r.path, made.number, name, []);
    } catch (e) {
      appLog.error("main.claimWish", `wish ${repo}#${made.number}: could not claim it for ${name}`, e);
    }
  }
  return made;
}
/** This instance as other Superconductors working the same wishlists see it (shared/claims.ts). */
const me = () => identity(localConfig.instance, hostname(), process.platform);
const repoNeeds = (repo: string) => localConfig.repos.find((r) => r.name === repo)?.wishes?.on ?? [];
const wishMe = () => ({ ...me(), repoNeeds: Object.fromEntries(localConfig.repos.filter((r) => r.wishes?.on?.length).map((r) => [r.name, r.wishes!.on!])) });
handle("wishes:me", () => wishMe());
// For the Add-a-wish dialog: which of them an orchestra works unsupervised (it lists those first).
handle("wishes:repos", () =>
  attempt(async () => wishRepoChoices(localConfig.repos, localConfig.lines, await wishOnGitHub())),
);
handle("wishes:create", (_e, repo: string, title: string, body: string, agents?: WishAgents, needs?: string[], by?: unknown) =>
  attempt(() => addWish(repo, title, body, cleanWishAgents(agents), needs, by)),
);
// Tuning: the repos' open Dependabot alerts (core/tuning.ts), and tuning a repo up (a sketch on autopilot).
const tuning = new Tuning();
/** The repos' alerts (an orchestra's, "" for those in none, undefined for all), a few repos at a time. */
async function tuningOverview(line?: string, force = false): Promise<TuningOverview> {
  const list = localConfig.repos.filter((r) => line === undefined || (r.line ?? "") === line);
  const onGitHub = await Promise.all(list.map((r) => repoOnGitHub(r.path)));
  const repos = list.filter((_, i) => onGitHub[i]);
  const out: TuningOverview = { repos: [], notOnGitHub: list.filter((_, i) => !onGitHub[i]).map((r) => r.name) };
  let read = false;
  for (let i = 0; i < repos.length; i += 6) {
    const batch = repos.slice(i, i + 6);
    out.repos.push(
      ...(await Promise.all(
        batch.map((r) => {
          const before = tuning.kept(r.name);
          return tuning.repo(r, force).then((t) => {
            read ||= t !== before;
            const muted = muteInForce(r.tuningMute, Date.now());
            return muted ? { ...t, muted } : t;
          });
        }),
      )),
    );
  }
  if (read) toWindow("tuning:changed");
  return out;
}
handle("tuning:overview", (_e, line?: string, force?: boolean) => attempt(() => tuningOverview(line, Boolean(force))));
/**
 * Tunes a repo up: a sketch with the repo whose conductor is told the alerts to fix (those of `packages`, else all
 * not already being tuned by a live feature), then on autopilot where the repo allows it, else 🥊 fighting.
 */
async function tuneUp(repoName: string, packages?: string[]): Promise<{ feature: Feature; goal: "merge" | "review" }> {
  const repo = localConfig.repos.find((r) => r.name === repoName);
  if (!repo) throw new Error(`No repository called "${repoName}".`);
  const t = await tuning.repo(repo, true);
  toWindow("tuning:changed");
  if (t.error) throw new Error(`${repoName}: ${t.error}`);
  const busy = new Set(store.get().features.filter((f) => !f.archived && f.tuneUp?.repo === repoName).flatMap((f) => f.tuneUp!.alerts));
  const free = t.alerts.filter((a) => !busy.has(a.number));
  const alerts = packages?.length ? free.filter((a) => packages.includes(packageKey(a))) : free;
  if (!alerts.length) throw new Error(t.alerts.length ? `Every open alert in ${repoName} is being tuned already.` : `${repoName} has no open alerts: it is in tune.`);
  const goal = autopilotAllowed([{ name: repoName }], localConfig.repos, localConfig.lines, repo.line) ? "merge" : "review";
  const names = [...new Set(alerts.map((a) => a.package))];
  const r = await createFeature({
    repos: [repoName],
    ...(repo.line ? { line: repo.line } : {}),
    size: "sketch",
    title: tuneUpTitle(repoName, names, alerts.length === free.length),
    text: tuneUpPrompt(repoName, alerts, goal),
    tuneUp: { repo: repoName, alerts: alerts.map((a) => a.number) },
  });
  if (!r.ok) throw new Error(r.error);
  const on = startAutopilot(r.value.id, undefined, goal === "review" ? { fight: true } : undefined);
  if (!on.ok) appendLog(r.value.folder, { from: "superconductor", text: `Tune up: ${on.error}` });
  return { feature: featureById(r.value.id) ?? r.value, goal };
}
handle("tuning:tuneUp", (_e, repo: string, packages?: string[]) => attempt(() => tuneUp(repo, Array.isArray(packages) ? packages : undefined)));
// Muting a repo in Tuning (not the user's to tune): for `days` days, for good (null), or unmuting ("off").
handle("tuning:mute", (_e, repo: string, days: number | null | "off") =>
  attempt(() => {
    if (days !== null && days !== "off" && !(typeof days === "number" && days > 0)) throw new Error("Mute for a number of days, for good, or unmute.");
    const stored = readLocalConfig(configDir);
    if (!stored.repos?.some((r) => r.name === repo)) throw new Error(`${repo} is not a configured repo.`);
    stored.repos = stored.repos.map((r) => {
      if (r.name !== repo) return r;
      const { tuningMute: _old, ...rest } = r;
      return days === "off" ? rest : { ...rest, tuningMute: muteFor(days, Date.now()) };
    });
    saveLocalConfig(configDir, stored);
    reloadConfig();
    features.setConfig(localConfig);
    toWindow("tuning:changed");
  }),
);
// --- Auditions (core/auditions.ts): agent reviews of the PRs requested of the user or their teams. A hidden
// standalone chat per PR, read-only, in a run folder with a detached checkout of the PR's head; its draft is posted as
// the user's review, by itself or from the Auditions view (per repo), then the run goes.
/** What Claude Code may not use in an audition (the permission answers deny the rest; this holds whatever the user's settings allow). */
const AUDITION_DISALLOWED = ["Edit", "MultiEdit", "Write", "NotebookEdit", "Bash", "BashOutput", "KillShell", "WebFetch", "WebSearch", "Agent", "Task"];
const auditions = new Auditions(join(dataDir, "auditions-posted.json"));
/** Auditions being posted now (their stage in the view). */
const auditionsPosting = new Set<string>();
/** The Auditions view changed: the window reads it again, and so do open Offstage pages (see remote: the stream). */
const auditionsChanged = () => {
  toWindow("auditions:changed");
  remoteAuditionsChanged();
};
/** Each configured repo's GitHub slug, by its main checkout (kept: origins rarely move). */
const repoSlugs = new Map<string, string | null>();
async function auditionRepoOf(): Promise<(slug: string) => string | undefined> {
  const pairs = await Promise.all(
    localConfig.repos.map(async (r) => {
      if (!repoSlugs.has(r.path)) repoSlugs.set(r.path, await slugOf(r.path).catch(() => null));
      return [repoSlugs.get(r.path)?.toLowerCase(), r.name] as const;
    }),
  );
  const bySlug = new Map(pairs.filter((p): p is readonly [string, string] => Boolean(p[0])));
  return (slug) => bySlug.get(slug.toLowerCase());
}
const auditionHosts = () => store.get().features.filter((f) => f.auditionFor && !f.archived);
const auditionChat = (hostId: string) => store.get().chats.find((c) => c.featureId === hostId);
/** Where a hall's audition runs go: auditions/ beside its features folder. */
const auditionsRoot = (hall: string) => join(dirname(store.paths(hall).featuresRoot), "auditions");
function auditionRun(f: Feature): AuditionRun {
  const a = f.auditionFor!;
  const chat = auditionChat(f.id);
  const draft = readDraft(f.folder);
  const outcome = chat ? runOutcome(chats.events(chat.id)) : ({ ended: true, error: "Its chat is gone." } as const);
  const stage: AuditionRun["stage"] = auditionsPosting.has(f.id) ? "posting" : !outcome.ended ? "auditioning" : draft.verdict ? "ready" : "failed";
  const error = a.postError ?? ("error" in outcome && outcome.error ? outcome.error : stage === "failed" ? "It ended without a verdict." : undefined);
  return {
    id: f.id,
    ...(chat ? { chatId: chat.id } : {}),
    repo: a.repo,
    slug: a.slug,
    number: a.number,
    title: a.title,
    url: a.url,
    author: a.author,
    headSha: a.headSha,
    startedAt: a.startedAt,
    post: a.post,
    stage,
    draft,
    ...(error ? { error } : {}),
    instructionsFrom: a.instructionsFrom,
  };
}
/** The review requests (kept 5 minutes unless `force`); the view reads itself again when they were read afresh here. */
async function auditionRequests(force: boolean): Promise<AuditionList> {
  const before = auditions.last();
  const list = await auditions.list(await auditionRepoOf(), localConfig.repos[0]?.path ?? homedir(), force);
  if (list !== before && !force) auditionsChanged();
  return list;
}
/** The Auditions view's overview (the window's and the phone's): the requests (kept 5 minutes unless `force`), runs, posted and postponed. */
async function auditionsOverview(force: boolean): Promise<AuditionsOverview> {
  const cwd = localConfig.repos[0]?.path ?? homedir();
  const list = await auditionRequests(force);
  // A PR merged or closed needs no review: the reviews waiting on it are discarded; posted ones stay, shown with the PR's state.
  let runs = auditionHosts().map(auditionRun);
  const stored = auditions.posted();
  // The state of the PRs of waiting reviews and of the posted ones shown (requested ones are open): read first so ✈ Autopilot's question below is answered from the same cache.
  const requestedKeys = new Set(list.requests.map((r) => auditionKey(r)));
  const asked = new Map<string, { slug: string; number: number }>();
  // The posted reviews whose lesson comments are still read are asked too: a PR closed is read 7 days more, then no longer.
  const tracked = stored.filter((p) => signalsTracked(p, Date.now()));
  for (const r of [...runs.filter((r) => r.stage === "ready" || r.stage === "failed"), ...stored.slice(0, 10), ...tracked]) if (!requestedKeys.has(auditionKey(r))) asked.set(auditionKey(r), { slug: r.slug, number: r.number });
  const states = await auditions.prStates([...asked.values()], cwd, force).catch(() => ({}) as Record<string, string>);
  // How the comments that applied a lesson were received (in the background: the view does not wait), counted in the Lessons tabs.
  if (tracked.length)
    void auditions
      .readSignals(cwd, { ...states, ...Object.fromEntries([...requestedKeys].map((k) => [k, "OPEN"])) }, force)
      .then((repos) => repos.forEach((r) => toWindow("lessons:changed", r)))
      .catch((e) => appLog.debug("main.auditionSignals", "failed (ignored)", e));
  const over = runs.filter((r) => (r.stage === "ready" || r.stage === "failed") && prOver(states, r));
  for (const r of over) await endAudition(auditionHost(r.id), false).catch((e) => appLog.debug("main.endAudition", "failed (ignored)", e));
  if (over.length) runs = runs.filter((r) => !over.includes(r));
  const posted = withPrStates(stored, { ...states, ...Object.fromEntries([...requestedKeys].map((k) => [k, "OPEN"])) });
  const autopilot = await auditionAutopilots(list, posted, cwd, force).catch(() => ({}));
  return { list, runs, posted, postponed: auditions.postponed(), autopilot };
}
handle("auditions:overview", (_e, force?: boolean) => attempt(() => auditionsOverview(Boolean(force))));
/** Whether a live feature took over PR #number of the repo already (its branch is in that feature). */
const prTakenOver = (repoName: string, number: number) => store.get().features.some((f) => !f.archived && f.repos.some((r) => r.name === repoName && r.adopted?.pr === number));
/**
 * The approved PRs ✈ Autopilot is offered for, by auditionKey, and why: the latest review posted of each is an
 * approval, its repo allows autopilot or its author is an autopilot customer (shared/autopilot.ts), it is still open
 * (requested PRs are; the others are asked of GitHub) and no live feature took it over.
 */
async function auditionAutopilots(list: AuditionList, posted: PostedAudition[], cwd: string, force: boolean): Promise<Record<string, AuditionAutopilot>> {
  const requested = new Map(list.requests.map((r) => [auditionKey(r), r]));
  const repoOf = await auditionRepoOf();
  const latest = new Map<string, PostedAudition>();
  for (const p of posted) if (!latest.has(auditionKey(p))) latest.set(auditionKey(p), p); // newest first
  const offers: { k: string; slug: string; number: number; offer: AuditionAutopilot }[] = [];
  for (const [k, p] of latest) {
    if (p.verdict !== "approve") continue;
    const repoName = p.repo ?? repoOf(p.slug);
    const repo = repoName ? localConfig.repos.find((r) => r.name === repoName) : undefined;
    if (!repo || prTakenOver(repo.name, p.number)) continue;
    const author = p.author ?? requested.get(k)?.author;
    const why = autopilotOffer(author, repo, localConfig.repos, localConfig.lines, localConfig.autopilotCustomers);
    if (why) offers.push({ k, slug: p.slug, number: p.number, offer: { why, ...(author ? { author } : {}) } });
  }
  const ask = offers.filter((o) => !requested.has(o.k));
  const states = await auditions.prStates(ask, cwd, force);
  return Object.fromEntries(offers.filter((o) => requested.has(o.k) || states[o.k] === "OPEN").map((o) => [o.k, o.offer]));
}
/**
 * ✈ Autopilot for a PR approved in an audition: a sketch in its repo that takes over the PR's branch (someone else's:
 * never deleted from origin), on autopilot to merge. Refused unless the latest review posted of it is an approval and
 * its repo allows autopilot or its author is an autopilot customer; also for forks (autopilot cannot push there), PRs
 * no longer open, and PRs a live feature took over already.
 */
async function autopilotAudition(slug: string, number: number): Promise<Feature> {
  if (typeof slug !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(slug)) throw new Error("Not a GitHub repo (owner/name).");
  if (!Number.isInteger(number) || number <= 0) throw new Error("Not a PR number.");
  const repoName = (await auditionRepoOf())(slug);
  const repo = repoName ? localConfig.repos.find((r) => r.name === repoName) : undefined;
  if (!repo) throw new Error(`${slug} is not a repo set up here.`);
  const k = auditionKey({ slug, number });
  const post = auditions.posted().find((p) => auditionKey(p) === k);
  if (post?.verdict !== "approve") throw new Error(`#${number} in ${repo.name} has no approval posted from an audition.`);
  if (prTakenOver(repo.name, number)) throw new Error(`#${number} in ${repo.name} is taken over by a feature already.`);
  const pr = JSON.parse(await run("gh", ["pr", "view", String(number), "--repo", slug, "--json", "title,url,author,headRefName,baseRefName,state,isCrossRepository"], repo.path)) as {
    title: string;
    url: string;
    author?: { login?: string };
    headRefName: string;
    baseRefName: string;
    state: string;
    isCrossRepository?: boolean;
  };
  if (pr.state !== "OPEN") throw new Error(`#${number} in ${repo.name} is ${pr.state.toLowerCase()}: nothing to take to merge.`);
  if (pr.isCrossRepository) throw new Error(`#${number} in ${repo.name} comes from a fork: autopilot cannot push to its branch.`);
  const author = pr.author?.login ?? "ghost";
  if (!auditionAutopilotAllowed({ verdict: post.verdict, author }, repo, localConfig.repos, localConfig.lines, localConfig.autopilotCustomers))
    throw new Error(`Autopilot is not allowed for #${number} in ${repo.name}: the repo does not allow autopilot and ${author} is not one of its autopilot customers (Configure).`);
  const r = await createFeature({
    repos: [repo.name],
    ...(repo.line ? { line: repo.line } : {}),
    size: "sketch",
    title: auditionAutopilotTitle({ number, repo: repo.name, title: pr.title }),
    text: auditionAutopilotPrompt({ repo: repo.name, number, title: pr.title, author, url: pr.url }),
    from: { [repo.name]: { branch: pr.headRefName, pr: { number, title: pr.title, author, base: pr.baseRefName, fork: false, url: pr.url, mine: false } } },
  });
  if (!r.ok) throw new Error(`#${number} in ${repo.name}: ${r.error}`);
  const on = startAutopilot(r.value.id);
  if (!on.ok) appendLog(r.value.folder, { from: "superconductor", text: `Autopilot from an audition: ${on.error}` });
  auditionsChanged();
  return featureById(r.value.id) ?? r.value;
}
handle("auditions:autopilot", (_e, slug: string, number: number) => attempt(() => autopilotAudition(slug, Number(number))));
/** Postpones a review request (owner/name#number): for `days` days, indefinitely (null), or brings it back ("off"). */
function postponeAudition(slug: string, number: number, days: number | null | "off"): void {
  if (days !== null && days !== "off" && !(typeof days === "number" && days > 0)) throw new Error("Postpone for a number of days, indefinitely, or bring it back.");
  if (typeof slug !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(slug)) throw new Error("Not a GitHub repo (owner/name).");
  if (!Number.isInteger(number) || number <= 0) throw new Error("Not a PR number.");
  const title = auditions.last()?.requests.find((r) => r.slug.toLowerCase() === slug.toLowerCase() && r.number === number)?.title;
  auditions.postpone(slug, number, days, title);
  auditionsChanged();
}
handle("auditions:postpone", (_e, slug: string, number: number, days: number | null | "off") => attempt(() => postponeAudition(slug, number, days)));
/** The PRs an audition is being made of now ("repo#number"): it is not live before its checkout is there. */
const auditionsStarting = new Set<string>();
/** Starts an audition of a PR, by a click or by itself (auditionStarter): one at a time per PR. `hall`: where its run lives. */
async function startAudition(repoName: string, number: number, hall: string = store.active): Promise<AuditionRun> {
  const k = `${repoName}#${number}`;
  if (auditionsStarting.has(k)) throw new Error(`#${number} in ${repoName} is auditioning already.`);
  auditionsStarting.add(k);
  try {
    const made = await makeAudition(repoName, number, hall);
    try {
      auditionStarter.note(repoName, made);
    } catch (e) {
      appLog.warn("main.autoAuditions", "a started audition could not be noted", e);
    }
    return made;
  } finally {
    auditionsStarting.delete(k);
  }
}
/** Its run folder and checkout, its instructions, then its hidden chat on the first message. */
async function makeAudition(repoName: string, number: number, hall: string): Promise<AuditionRun> {
  const repo = localConfig.repos.find((r) => r.name === repoName);
  if (!repo) throw new Error(`No repository called "${repoName}".`);
  if (!Number.isInteger(number) || number <= 0) throw new Error("Which PR? Give its number.");
  const live = auditionHosts().find((f) => f.auditionFor!.repo === repoName && f.auditionFor!.number === number);
  if (live) throw new Error(`#${number} in ${repoName} is auditioning already.`);
  const slug = await slugOf(repo.path);
  if (!slug) throw new Error(`${repoName}'s origin is not on GitHub.`);
  // The PR as it is now: the audition reviews its latest commit.
  const pr = JSON.parse(await run("gh", ["pr", "view", String(number), "--repo", slug, "--json", "title,url,author,headRefOid,baseRefName,state"], repo.path)) as {
    title: string;
    url: string;
    author?: { login?: string };
    headRefOid: string;
    baseRefName: string;
    state: string;
  };
  if (pr.state !== "OPEN") throw new Error(`#${number} in ${repoName} is ${pr.state.toLowerCase()}: nothing to review.`);
  const startedAt = new Date();
  const folder = join(auditionsRoot(hall), `${repoName}-${number}-${startedAt.toISOString().slice(0, 19).replace(/[:T]/g, "-")}`);
  mkdirSync(folder, { recursive: true });
  let checkout = join(folder, repoName);
  try {
    const prep = await auditions.prepare({ slug, number, headSha: pr.headRefOid, base: pr.baseRefName, repo: repoName }, repo.path, folder);
    checkout = prep.checkout;
    const ins = reviewInstructions({ global: localConfig.reviewInstructions, ...(prep.repoFile ? { repoFile: prep.repoFile } : {}), ...(repo.auditions ? { repo: repo.auditions } : {}) });
    writeFileSync(auditionInstructionsFile(folder), ins.text);
    const made = features.createChat({
      hall,
      title: `Audition #${number} ${repoName}`,
      folder,
      auditionFor: {
        repo: repoName,
        slug,
        number,
        url: pr.url,
        title: pr.title,
        author: pr.author?.login ?? "ghost",
        headSha: pr.headRefOid,
        base: pr.baseRefName,
        source: repo.path,
        checkout,
        post: postingOf(repo),
        startedAt: startedAt.toISOString(),
        instructionsFrom: ins.from,
      },
    });
    if (!made.ok) throw new Error(made.error);
    const host = made.value;
    const chat = chats.create(host.id, undefined, undefined, { audition: true });
    if (!chat.ok) {
      features.forget(host.id);
      throw new Error(chat.error);
    }
    const sent = chats.send(chat.value.id, auditionMessage({ repo: repoName, number, title: pr.title, author: pr.author?.login ?? "ghost", url: pr.url }, { pr: prep.prFile, diff: prep.diffFile, checkout }));
    if (!sent.ok) {
      chats.forgetFeature(host.id);
      features.forget(host.id);
      throw new Error(sent.error);
    }
    auditionsChanged();
    return auditionRun(featureById(host.id) ?? host);
  } catch (e) {
    await auditions.cleanup(repo.path, checkout, folder).catch((e) => appLog.debug("main.cleanup", "failed (ignored)", e));
    throw new Error(`Audition of #${number} in ${repoName}: ${(e as Error).message}`);
  }
}
handle("auditions:start", (_e, repo: string, number: number) => attempt(() => startAuditionNow(repo, Number(number))));
/** By a click: also while everything is paused. */
async function startAuditionNow(repo: string, number: number): Promise<AuditionRun> {
  const made = await startAudition(repo, number);
  goOn(auditionHosts().find((f) => f.auditionFor!.repo === made.repo && f.auditionFor!.number === made.number)?.id);
  return made;
}
/** Auditions that start by themselves where the repo says so (RepoAuditions.start), window or not. */
const auditionStarter = new AutoAuditions(join(dataDir, "auditions-auto.json"), {
  now: () => Date.now(),
  on: () => localConfig.repos.filter(startsItself).map((r) => r.name),
  paused: () => pause.on,
  found: async (names) => {
    await auditionRepoOf();
    return localConfig.repos.filter((r) => names.includes(r.name) && repoSlugs.get(r.path)).map((r) => r.name);
  },
  list: () => auditionRequests(false),
  live: () => [...auditionHosts().map((f) => f.auditionFor!), ...(auditions.last()?.requests ?? []).filter((r) => auditionsStarting.has(`${r.repo}#${r.number}`))],
  working: () => auditionsStarting.size + auditionHosts().filter((f) => auditionRun(f).stage === "auditioning").length,
  posted: () => auditions.posted(),
  postponed: () => auditions.postponed(),
  start: (repo, number) => startAudition(repo, number, DEFAULT_HALL_ID),
  warn: (text, e) => appLog.warn("main.autoAuditions", text, e),
});
if (stateOk) {
  // After resumeAuditions, so those under way count.
  setTimeout(() => void auditionStarter.tick(), 20_000);
  setInterval(() => void auditionStarter.tick(), 60_000);
}
const auditionHost = (id: string): Feature => {
  const f = featureById(id);
  if (!f?.auditionFor) throw new Error("That audition is over.");
  return f;
};
/** Changes an audition's draft as the user does in the view: its verdict, its general comment, line comments dropped. */
function editAudition(id: string, patch: { verdict?: AuditionVerdict; body?: string; drop?: string[] }): AuditionDraft {
  const f = auditionHost(id);
  const d = readDraft(f.folder);
  const next = {
    ...d,
    ...(patch.verdict === "approve" || patch.verdict === "comment" ? { verdict: patch.verdict } : {}),
    ...(typeof patch.body === "string" ? { body: patch.body } : {}),
    comments: Array.isArray(patch.drop) ? d.comments.filter((c) => !patch.drop!.includes(c.id)) : d.comments,
  };
  writeDraft(f.folder, next);
  auditionsChanged();
  return next;
}
handle("auditions:edit", (_e, id: string, patch: { verdict?: AuditionVerdict; body?: string; drop?: string[] }) => attempt(() => editAudition(id, patch)));
/** The run is over: its chat stops, its transcript is kept in its folder (posted) or the folder goes (discarded), its checkout goes. */
async function endAudition(f: Feature, keep: boolean): Promise<void> {
  const a = f.auditionFor!;
  const chat = auditionChat(f.id);
  chats.stopFeature(f.id);
  if (keep && chat) {
    try {
      writeFileSync(join(f.folder, "run.md"), transcriptMarkdown(chat, chats.events(chat.id).filter((e) => e.t !== "status")));
    } catch (e) {
      appLog.debug("main.endAudition.writeTranscript", "failed (ignored)", e);
      // The transcript is a courtesy.
    }
  }
  await auditions.cleanup(a.source, a.checkout, keep ? undefined : f.folder).catch((e) => appLog.debug("main.cleanup", "failed (ignored)", e));
  chats.forgetFeature(f.id);
  features.forget(f.id);
}
/** Posts an audition's review as the user's, then ends it. `by`: the user (Post) or by itself (the repo posts by itself). */
async function postAudition(id: string, by: PostedAudition["by"]): Promise<PostedAudition> {
  const f = auditionHost(id);
  const a = f.auditionFor!;
  const draft = readDraft(f.folder);
  if (!draft.verdict) throw new Error("It has no verdict yet.");
  if (auditionsPosting.has(id)) throw new Error("It is being posted.");
  auditionsPosting.add(id);
  features.patchAudition(id, { postError: undefined });
  auditionsChanged();
  let review: { id?: number; node_id?: string } = {};
  try {
    review = await auditions.post(f.folder, a, draft, a.source);
  } catch (e) {
    const msg = ((e as { stderr?: string }).stderr?.trim() || (e as Error).message).split("\n")[0];
    features.patchAudition(id, { postError: `GitHub refused the review: ${msg}` });
    throw new Error(`#${a.number} in ${a.repo}: GitHub refused the review: ${msg}`);
  } finally {
    auditionsPosting.delete(id);
    auditionsChanged();
  }
  const posted: PostedAudition = { ...postedOf(a, draft, by), ...(review.node_id ? { reviewId: review.node_id } : {}) };
  auditions.notePosted(posted);
  // The node ids of the comments that applied a lesson, to read their reactions and replies later (else matched in the threads then).
  if (posted.lessonComments?.length && review.id !== undefined)
    await auditions
      .commentIds(a, review.id, posted.lessonComments, a.source)
      .then((lessonComments) => auditions.updatePosted(posted, lessonComments))
      .catch((e) => appLog.debug("main.postAudition", "comment ids not read (ignored)", e));
  auditions.stale();
  await endAudition(f, true);
  auditionsChanged();
  return posted;
}
handle("auditions:post", (_e, id: string) => attempt(() => postAudition(id, "you")));
/** Discards an audition: nothing is posted; its chat, checkout and run folder go. */
async function discardAudition(id: string): Promise<void> {
  await endAudition(auditionHost(id), false);
  auditionsChanged();
}
handle("auditions:discard", (_e, id: string) => attempt(() => discardAudition(id)));
/** An audition's turn ended: posted now where its repo posts by itself (once it has a verdict), else it waits in the view. */
async function auditionTurnEnded(id: string): Promise<void> {
  const f = featureById(id);
  if (!f?.auditionFor) return;
  auditionsChanged();
  const r = auditionRun(f);
  if (r.stage !== "ready" || f.auditionFor.post !== "auto" || f.auditionFor.postError) return;
  const done = await attempt(() => postAudition(id, "itself"));
  if (!done.ok) appLog.error("main.done", done.error);
}
/** Auditions under way when Superconductor last quit carry on; those that ended wait in the view (or post, where they would have). */
function resumeAuditions(): void {
  for (const host of auditionHosts()) {
    const chat = auditionChat(host.id);
    if (chat && pause.has(chat.id)) continue;
    if (chat && !runOutcome(chats.events(chat.id)).ended && chats.send(chat.id, AUDITION_RESUME).ok) continue;
    void auditionTurnEnded(host.id);
  }
}

/** What all of a feature's chats used (each chat's usage is kept by Chats, so this is cheap to ask often). */
const featureUsage = (featureId: string, list: Chat[] = store.get().chats): TurnUsage => list.filter((c) => c.featureId === featureId).reduce((u, c) => addUsage(u, chats.usageOf(c.id)), {} as TurnUsage);
/** The agent turns all of a feature's chats took (a wish's Max turns). */
const featureTurns = (featureId: string): number => store.get().chats.filter((c) => c.featureId === featureId).reduce((n, c) => n + chats.agentTurnsOf(c.id), 0);
/** `{ cost }` for a feature that has used something, for the phone's overview. */
const costOf = (featureId: string, list: Chat[]): { cost?: string } => {
  const text = usageText(featureUsage(featureId, list));
  return text ? { cost: text } : {};
};
/** A wish's QA review skill (qa-code-review): the one in its worktree (committed in the repo), else the user's own. */
const qaSkillOf = (f: Feature, repo: string): string | undefined =>
  [f.repos.find((r) => r.name === repo)?.path, homedir()]
    .filter((d): d is string => Boolean(d))
    .map((d) => join(d, ".claude", "skills", "qa-code-review", "SKILL.md"))
    .find((p) => existsSync(p));
// Commissions: wishes carried by Slack (core/commissions.ts, decisions 349-350). Built from the config (the
// Commissions app's tokens and who may commission) once the keychain is open, and again whenever the config
// changes. Socket Mode only nudges: the Supervisor reads the channels every 30 s either way.
let commissions: Commissions | undefined;
let slackSocket: SlackSocket | undefined;
let commissionsKey: string | undefined;
/** What Configure is told, pieced together: the setup, Slack's word on the bot token, the socket. */
const commissionsNow: { generation: number; configured: boolean; connected: boolean; team?: string; setupError?: string; botError?: string; socketError?: string; noApp?: boolean } = { generation: 0, configured: false, connected: false };
const commissionsStatus = (): CommissionsStatus => {
  const s = commissionsNow;
  const error = s.setupError ?? s.botError ?? s.socketError ?? (s.noApp ? "No app-level token: Commissions are read every 30 s, without Slack's nudges." : undefined);
  return { configured: s.configured && !s.botError, connected: s.connected, ...(error ? { error } : {}), ...(s.team ? { team: s.team } : {}) };
};
/** Slack saying who the bot token is (or that it does not take it): what a check waits for. */
let commissionsAuth: Promise<unknown> = Promise.resolve();
const commissionPeople = () => localConfig.commissions?.people ?? [];
/** What is worth a nudge: something one of your people wrote or reacted with (not the bot's own posts). */
const nudges = (e: SlackSocketEvent): boolean =>
  e.kind !== "event" || (!e.payload.bot_id && commissionPeople().includes(String(e.payload.user ?? "")));
function applyCommissions(): void {
  const c = localConfig.commissions;
  const t = commissionsTokens(c, codec);
  const key = JSON.stringify([t.bot ?? "", t.app ?? "", c?.people ?? []]);
  if (key === commissionsKey) return;
  commissionsKey = key;
  slackSocket?.stop();
  slackSocket = undefined;
  commissions = undefined;
  // A newer setup: what the old one's bot and socket say later is not news.
  const generation = ++commissionsNow.generation;
  const now = (patch: Partial<typeof commissionsNow>) => void (generation === commissionsNow.generation && Object.assign(commissionsNow, patch));
  Object.assign(commissionsNow, { configured: false, connected: false, team: undefined, setupError: undefined, botError: undefined, socketError: undefined, noApp: false });
  if (!t.bot || !c?.people?.length) {
    now({ setupError: t.error ?? (t.bot ? "Add at least one Slack member id under Who may commission." : "Paste the bot token (xoxb-…).") });
    commissionsAuth = Promise.resolve();
    return;
  }
  const bot = new SlackBot(t.bot);
  commissions = new Commissions({
    slack: bot,
    channelOf: (path) => localConfig.repos.find((r) => r.path === path)?.wishes?.channel?.trim() || undefined,
    people: commissionPeople,
    run,
    now: () => Date.now(),
  });
  now({ configured: true, noApp: !t.app, ...(t.error ? { setupError: t.error } : {}) });
  commissionsAuth = bot.whoAmI().then(
    (me) => now({ team: me.domain }),
    (e: Error) => now({ botError: e.message }),
  );
  if (t.app) {
    slackSocket = new SlackSocket({
      appToken: t.app,
      onEvent: (e) => void (nudges(e) && supervisor.tick()),
      onState: (s) => now({ connected: s.connected, socketError: s.error }),
    });
    slackSocket.start();
  }
}
if (stateOk) void keychainReady.then(applyCommissions);
handle("commissions:status", async () => {
  await Promise.race([commissionsAuth, new Promise((r) => setTimeout(r, 5_000))]);
  return commissionsStatus();
});

// The verdict log (core/verdictlog.ts): one file for every hall, in the app's data folder.
const verdictsFile = join(dataDir, "verdicts.jsonl");
const setMergeShadow = (line: string, sh: MergeShadow | undefined) =>
  store.update((s) => {
    const { [line]: _was, ...rest } = s.mergeShadows ?? {};
    return { ...s, mergeShadows: sh ? { ...rest, [line]: sh } : rest };
  });
/** Each orchestra's shadow trial after a save of the settings (`stored`: before it; `lines`: the form's, by new name). */
function updateShadows(stored: LocalConfig, lines: NonNullable<ConfigInput["lines"]>): void {
  const now = new Date().toISOString();
  for (const [name, l] of Object.entries(lines)) {
    const old = l.renamedFrom ?? name;
    const prev: Risk = stored.lines?.[old]?.unsupervised?.maxMergeRisk ?? UNSUPERVISED_DEFAULTS.maxMergeRisk;
    const next: Risk = l.unsupervised?.maxMergeRisk ?? UNSUPERVISED_DEFAULTS.maxMergeRisk;
    const needed = l.unsupervised?.shadowMerges ?? UNSUPERVISED_DEFAULTS.shadowMerges;
    const was = store.get().mergeShadows?.[old];
    const sh = nextShadow(was, prev, next, needed, now);
    if (old !== name && was) setMergeShadow(old, undefined);
    if (JSON.stringify(sh) !== JSON.stringify(store.get().mergeShadows?.[name])) setMergeShadow(name, sh);
  }
}

// Unsupervised work on the wishlists (core/supervisor.ts): every 30 s, for the orchestras that have it on.
const wishChatTitle = WISH_CHAT_TITLE;
/** A feature Superconductor starts by itself (a wish's, an automation's run): in the Home hall, on the default profile unless it names its own, never on whatever model the last chat anywhere used. */
const createAtHome = (input: NewFeature) =>
  features.create({ ...input, ...(input.profile || input.customModels ? {} : { profile: defaultProfileName(localConfig.agentProfiles ?? DEFAULT_PROFILES, localConfig.defaultProfile) }), hall: DEFAULT_HALL_ID });
/** The PR of a feature's repo, looked up afresh; null when there is none. Throws when GitHub cannot say. */
async function repoPr(r: FeatureRepo): Promise<PrDetails | null> {
  const slug = await slugOf(r.source);
  if (!slug) throw new Error(`${r.name} is not on GitHub.`);
  const b = await github.branchStatus(r.path, r.baseRef, false);
  const branch = remoteBranch(b.upstream) ?? b.head ?? r.branch;
  const res = await prDetails.get([{ repo: r.name, slug, branch }], true);
  if (res.error) throw new Error(`GitHub: ${res.error}`);
  return res.prs[r.name] ?? null;
}
const supervisor = new Supervisor({
  now: () => Date.now(),
  held: (featureId) => (featureId ? pause.holds(featureId) : pause.on),
  me,
  repoNeeds,
  runs: () => store.get().wishRuns ?? [],
  saveRuns: (fn) => store.update((s) => ({ ...s, wishRuns: fn(s.wishRuns ?? []) })),
  orchestras: () =>
    Object.entries(localConfig.lines)
      .filter(([, l]) => l.unsupervised?.enabled)
      .map(([line, l]) => ({
        line,
        settings: l.unsupervised!,
        repos: localConfig.repos.filter((r) => r.line === line && !r.wishes?.off).map((r) => ({ name: r.name, path: r.path, ...(r.wishes?.parallel ? { parallel: r.wishes.parallel } : {}) })),
      })),
  settingsOf: (line) => localConfig.lines[line]?.unsupervised ?? {},
  machineParallel: () => localConfig.unsupervisedParallel,
  repoPath: (repo) => localConfig.repos.find((r) => r.name === repo)?.path,
  repoAgents: (repo) => {
    const w = localConfig.repos.find((r) => r.name === repo)?.wishes;
    return w ? { ...(w.triage ? { triage: w.triage } : {}), ...(w.verifier ? { verifier: w.verifier } : {}) } : undefined;
  },
  // Only the trusted login's own wishes ever reach the Supervisor (others' stay in the Wishlist, marked).
  // The repo's issues and its Commissions (PRs are on GitHub either way): each listed on its own, so one failing keeps the other.
  listWishes: async (r, label) => {
    if (!(await repoOnGitHub(r.path))) return [];
    const [issues, slack] = await Promise.allSettled([wishes.list(r.name, r.path, label), commissions ? commissions.list(r) : Promise.resolve([])]);
    if (issues.status === "rejected" && (slack.status === "rejected" || !commissions)) throw issues.reason;
    return [...(issues.status === "fulfilled" ? issues.value : []), ...(slack.status === "fulfilled" ? slack.value : [])].filter((w) => w.trusted);
  },
  get carriers() {
    return commissions ? { slack: commissions } : undefined;
  },
  issue: {
    comment: (path, n, body) => wishes.comment(path, n, body),
    setStage: async (path, n, stage) => wishes.setStage(path, n, stage, await wishes.labels(path, n)),
    labels: (path, n) => wishes.labels(path, n),
    open: (path, n) => wishes.isOpen(path, n),
    view: (path, n) => wishes.view(path, n),
    claims: (path, n) => wishes.claims(path, n),
    audit: (path, n, branches) => wishes.evidence(path, n, branches),
    claim: (path, n, c) => wishes.claim(path, n, c),
    beat: (path, id, c) => wishes.beat(path, id, c),
    unclaim: (path, id) => wishes.unclaim(path, id),
    setHolder: async (path, n, by) => wishes.setHolder(path, n, by, await wishes.labels(path, n)),
    addNeeds: (path, n, tags) => wishes.addNeeds(path, n, tags),
  },
  // Settings are machine-wide, so the wishlists' work has one home: the Home hall, whichever hall is on screen.
  createFeature: (input) => createAtHome(input),
  feature: (id) => featureById(id),
  chat: {
    create: (featureId, agent) => chats.create(featureId, agent),
    configure: (chatId, patch) => chats.configure(chatId, patch as { model?: string; effort?: Effort }),
    send: (chatId, text) => chats.send(chatId, text),
    rename: (chatId, title) => chats.rename(chatId, title),
    state: (chatId) => chats.state(chatId),
    waitingOn: (chatId) => {
      const ask = waitingAsk(chatId);
      const c = store.get().chats.find((x) => x.id === chatId);
      return ask && { ...ask, ...(c ? { title: c.repo ? `${c.repo} · ${c.title}` : c.title } : {}) };
    },
    main: (featureId) => store.get().chats.filter((c) => c.featureId === featureId && !c.repo && !wishChatTitle.test(c.title)).at(-1),
    interrupt: (chatId) => chats.interrupt(chatId),
    stop: (chatId) => chats.stop(chatId),
  },
  // Just the PR (not the whole feature status: that also fetches, reads tags and runs scripts).
  pr: (featureId) => repoPr(featureOrThrow(featureId).repos[0]),
  prState: async (path, n) => {
    const slug = await slugOf(path);
    if (!slug) throw new Error("its origin is not on GitHub");
    return (await github.prText(slug, n, path)).state;
  },
  head: (featureId) => git(featureOrThrow(featureId).repos[0].path, "rev-parse", "HEAD"),
  // An unknown ref rejects (git cannot tell), rather than reading as "not merged".
  isAncestor: async (featureId, ref) => {
    const root = featureOrThrow(featureId).repos[0].path;
    await git(root, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
    return isAncestor(root, ref, "HEAD");
  },
  usage: featureUsage,
  turns: featureTurns,
  qaSkill: qaSkillOf,
  // From the base branch (as auditions read .devtools/review.md), never the wish's own branch: it cannot change the rules it is judged by.
  wishFile: async (f, repo, base) => {
    const r = f.repos.find((x) => x.name === repo);
    if (!r) return undefined;
    const ref = base ? `origin/${base}` : r.baseRef;
    return run("git", ["show", `${ref}:${WISH_FILE}`], existsSync(r.path) ? r.path : r.source).catch(() => undefined);
  },
  verifierExamples: (f, repo) => codaOfFeature(f).verifierExamples(repo),
  // The wish's run scripts with a declared URL (the Run tab's 🌐): configured ones carry none, so only run*.sh count.
  programUrls: (f, repo) => {
    const r = f.repos.find((x) => x.name === repo);
    if (!r) return [];
    return runnables(r.path, features.scriptsFor(r.name, r.source).run).flatMap((s) => s.urls.map((u) => ({ program: s.moniker ?? s.label, url: u.url })));
  },
  writePlan: (f, text) => writeDoc(f.folder, "plan", text),
  merge: (path, pr, method) => github.merge(path, pr, method),
  prMessage: (f) => {
    const r = f.repos[0];
    return `${createPrsMessage([{ repo: r.name, branch: r.branch, baseRef: r.baseRef }], false, forLine(localConfig, f.line).prInstructions)}${f.wish ? `\n\n${wishPrLine(f.wish)}` : ""}`;
  },
  pause: (featureId) => void features.setStatus(featureId, "paused"),
  resume: (featureId) => {
    if (featureById(featureId)?.status === "paused") void features.setStatus(featureId, "active");
  },
  stageChanged: (featureId, stage) => {
    const f = featureById(featureId);
    const to = f && autoStatus(f, null, stage);
    if (to) features.setStatus(featureId, to);
  },
  log: (featureId, text) => {
    const f = featureById(featureId);
    if (f) appendLog(f.folder, { from: "superconductor", text });
  },
  notify: (text) => toWindow("supervisor:news", text),
  shadow: (line) => store.get().mergeShadows?.[line],
  setShadow: setMergeShadow,
  logVerdict: (rec) => void appendVerdict(verdictsFile, rec).catch((e) => appLog.warn("main.logVerdict", "could not append to verdicts.jsonl", e)),
});
// Wish features whose runs were lost (kept across restarts only since decision 243): paused for the user.
supervisor.restore(store.get().features, (featureId) => store.get().chats.find((c) => c.featureId === featureId && c.title === "Triage")?.id);
if (stateOk) {
  setTimeout(() => void supervisor.tick(), 20_000);
  setInterval(() => void supervisor.tick(), 30_000);
}
// The Unsupervised history: the live runs, then the ones moved to the archive (state-archive.json).
handle("supervisor:runs", () => [...(store.get().wishRuns ?? []), ...store.archived().wishRuns]);
handle("features:usage", (_e, featureId: string) => featureUsage(featureId));
// The Usage view (shared/usage.ts): the shown hall's liner notes (notes.json; none yet: nothing) and its live features' turns.
handle("usage:summary", (): UsageRow[] => {
  let notes: NoteRecord[] = [];
  try {
    const read = JSON.parse(readFileSync(join(linerNotesRoot(), "notes.json"), "utf8")) as unknown;
    if (Array.isArray(read)) notes = read as NoteRecord[];
  } catch {
    // No liner notes yet.
  }
  const { features: live, chats: all } = shownState();
  const lasting = (e: ChatEvent): e is LastingEvent => e.t !== "status" && e.t !== "draft" && e.t !== "draft_clear" && e.t !== "mcp_auth";
  return [
    ...noteRows(notes),
    ...live
      .filter((f) => !f.archived && f.kind !== "chat" && !f.codaFor)
      .flatMap((f) =>
        liveRows(
          { id: f.id, name: f.name, ...(f.title ? { title: f.title } : {}), ...(f.line ? { line: f.line } : {}), repos: f.repos.map((r) => r.name), createdAt: f.createdAt },
          all.filter((c) => c.featureId === f.id).map((c) => ({ ...(c.repo ? { repo: c.repo } : {}), createdAt: c.createdAt, events: chats.events(c.id).filter(lasting) })),
        ),
      ),
  ];
});
// Automations (core/automations.ts, shared/automations.ts): prompts run on a schedule, each run a sketch in the Home hall, and their inbox.
/** What a run's chats say. A chat the usage limit stopped counts as working: it carries on once that resets. */
function automationChats(featureId: string): RunChats {
  const list = store.get().chats.filter((c) => c.featureId === featureId);
  const busy = new Set(chats.busyIds().map((b) => b.chatId));
  const working = list.some((c) => {
    const st = chats.state(c.id);
    return busy.has(c.id) || st.running || st.quota;
  });
  const asks = list.map((c) => runAsk(chats.events(c.id).reduce(applyEvent, emptyView()).items)).find(Boolean);
  const main = centralChat(featureId);
  const said = (c: Chat) => chats.events(c.id).filter((e) => e.t === "user");
  let error: string | undefined;
  if (!working)
    for (const c of list) {
      if (c.id !== main?.id && !said(c).length) continue;
      const o = runOutcome(chats.events(c.id));
      error ??= !o.ended ? "Its agent stopped before its turn was done." : o.error;
    }
  return {
    chat: Boolean(main),
    working,
    ...(asks ? { asks } : {}),
    ...(error ? { error } : {}),
    talked: list.some((c) => said(c).some((e) => e.t === "user" && e.by === "you")),
    program: terminals.list(featureId).some((t) => t.kind === "run" && t.exitCode === undefined),
  };
}
let automationsTimer: NodeJS.Timeout | undefined;
/** The Automations screen reads its overview again (many changes at once are one). */
function automationsChanged(): void {
  automationsTimer ??= setTimeout(() => {
    automationsTimer = undefined;
    toWindow("automations:changed");
  }, 300);
}
const automations = new Automations({
  now: () => Date.now(),
  automations: () => store.get().automations ?? [],
  setAutomations: (fn) => void store.update((s) => ({ ...s, automations: fn(s.automations ?? []) })),
  known: () => ({ repos: localConfig.repos.map((r) => r.name), profiles: (localConfig.agentProfiles ?? DEFAULT_PROFILES).map((p) => p.name) }),
  runs: () => store.get().features.filter((f) => f.automation && !f.archived),
  patchRun: (id, patch) => features.patchAutomation(id, patch),
  hallOf: (id) => store.hallOf(id),
  create: (a, run) => {
    const profile = (localConfig.agentProfiles ?? DEFAULT_PROFILES).find((p) => p.name === a.profile)?.name;
    return createAtHome({ repos: [a.repo], title: a.name, size: "sketch", automation: run, ...(profile ? { profile } : {}) });
  },
  chat: {
    create: (featureId) => {
      const c = chats.create(featureId);
      return c.ok ? { ok: true, value: { id: c.value.id, reportTool: toolName(toolFlavor(c.value.agent ?? "claude"), "AutomationReport") } } : c;
    },
    send: (chatId, text, by) => chats.send(chatId, text, by),
    central: (featureId) => centralChat(featureId)?.id,
    facts: automationChats,
    endSession: (chatId) => chats.stop(chatId),
  },
  changes: worktreeChanges,
  costUsd: (featureId) => featureUsage(featureId).costUsd ?? 0,
  createPrs: (featureId) => createPrsNow(featureId, false),
  pr: async (featureId) => {
    for (const r of featureOrThrow(featureId).repos) {
      const pr = await repoPr(r);
      if (pr) return pr.url;
    }
    return null;
  },
  retire: (featureId, mode) => retireFeature(featureId, mode),
  log: (featureId, text) => {
    const f = featureById(featureId);
    if (f) appendLog(f.folder, { from: "superconductor", text });
  },
  warn: (text, e) => appLog.warn("main.automations", text, e),
  others: () => {
    const { wishRuns = [], features: all } = store.get();
    return {
      wishes: wishRuns.map((r) => ({ ...r, ...(r.featureId && featureById(r.featureId) ? { hall: store.hallOf(r.featureId) } : { featureId: undefined }) })),
      auditions: auditionHosts().map(auditionRun),
      // The alerts as last read (the sidebar's Tuning count reads them): nothing is asked of GitHub here.
      tuning: localConfig.repos.flatMap((r) => {
        const t = tuning.kept(r.name);
        return t ? [{ ...t, muted: muteInForce(r.tuningMute, Date.now()) }] : [];
      }),
      tuneUps: all.flatMap((f) => (f.tuneUp && !f.archived ? [f.tuneUp] : [])),
    };
  },
  changed: automationsChanged,
  paused: () => pause.on,
});
if (stateOk) {
  setTimeout(() => void automations.tick(), 15_000);
  setInterval(() => void automations.tick(), 30_000);
}
/** What the inbox lists from the state: a wish that pauses, a run or a tune-up that comes or goes. */
const inboxKey = () => {
  const { wishRuns = [], features: all } = store.get();
  return JSON.stringify([
    wishRuns.map((r) => [r.key, r.stage, r.askingChatId, r.waitingFor, r.note, Boolean(r.handedOff)]),
    all.filter((f) => f.automation || f.tuneUp || f.auditionFor).map((f) => [f.id, f.archived, f.automation]),
  ]);
};
let inboxWas = inboxKey();
store.subscribe(() => {
  const key = inboxKey();
  if (key === inboxWas) return;
  inboxWas = key;
  automationsChanged();
});
handle("automations:overview", () => attempt(() => automations.overview()));
handle("automations:save", (_e, input: AutomationInput) => automations.save(input));
handle("automations:remove", (_e, id: string) => automations.remove(id));
handle("automations:run", async (_e, id: string) => {
  const r = await automations.runNow(id);
  if (r.ok) goOn(r.value);
  return r;
});
handle("automations:dismissError", (_e, id: string) => automations.dismissError(id));
handle("automations:approve", (_e, featureId: string) => automations.approve(featureId));
handle("automations:revise", (_e, featureId: string, text: string) => automations.revise(featureId, text));
handle("automations:discard", (_e, featureId: string) => automations.discard(featureId));
handle("automations:archive", (_e, featureId: string) => automations.archive(featureId));
// A wish or an automation's run with a budget: its chats stop (the SDK's maxBudgetUsd) at what is left of it when a session starts.
chats.budgetFor = (featureId) => {
  const mine = featureById(featureId)?.automation;
  if (mine) return automations.budgetLeft(mine, featureUsage(featureId).costUsd ?? 0);
  const run = (store.get().wishRuns ?? []).find((r) => r.featureId === featureId && !r.handedOff && r.stage !== "merged");
  const cap = run && localConfig.lines[run.line]?.unsupervised?.maxUsd;
  return run && cap ? Math.max(0, cap - ((featureUsage(featureId).costUsd ?? 0) - (run.budgetBase ?? 0))) : undefined;
};
// Chats the usage limit stopped carry on once it resets, while their feature has automatic resumes left (DECISIONS.md, "Automatic resumes after the usage limit").
const quotaResumer = new QuotaResumer({
  state: () => store.get(),
  send: (chatId, text) => chats.send(chatId, text),
  held: (featureId) => pause.holds(featureId),
  setBudget: (featureId, n) => void features.setQuotaResumes(featureId, n),
  log: (featureId, text) => {
    const f = featureById(featureId);
    if (f) appendLog(f.folder, { from: "superconductor", text });
  },
});
chats.onQuotaStop = (chatId) => {
  quotaResumer.plan();
  const c = store.get().chats.find((x) => x.id === chatId);
  const f = c && featureById(c.featureId);
  if (c?.quotaStop && f && !f.codaFor && !f.auditionFor) {
    const left = f.quotaResumes ?? 0;
    const when = c.quotaStop.resetsAt ? `; it resets ${new Date(c.quotaStop.resetsAt).toLocaleString()}` : "";
    appendLog(f.folder, { from: "superconductor", text: `“${c.title}” was stopped by the usage limit${when}. ${left ? `It resumes by itself then (${left} automatic resume${left === 1 ? "" : "s"} left).` : "No automatic resumes are left: it waits for you."}` });
  }
};
setTimeout(() => quotaResumer.plan(), 5_000);
// Snooze (shared/snooze.ts): kept on the feature; the window, the pager and the Stream Deck read it from the state.
handle("feature:snooze", (_e, featureId: string, kind: SnoozeFor | null) => {
  const r = features.setSnooze(featureId, kind && SNOOZE_FOR.includes(kind) ? snoozeFor(kind, new Date()) : undefined);
  if (r.ok) {
    decks.soon();
    pager.changed();
  }
  return r;
});
// A snooze that has run out is taken off, so the row, the 🔔 and the deck call for the feature again.
setInterval(() => {
  const now = Date.now();
  const woke = store.get().features.filter((f) => f.snooze && !snoozedNow(f.snooze, now));
  for (const f of woke) features.setSnooze(f.id, undefined);
  if (woke.length) {
    decks.soon();
    pager.changed();
  }
}, 60_000);
handle("feature:setQuotaResumes", (_e, featureId: string, n: number) => {
  const r = features.setQuotaResumes(featureId, n);
  if (r.ok) quotaResumer.plan();
  return r;
});
handle("feature:resumeQuotaNow", (_e, featureId: string) => {
  goOn(featureId);
  return quotaResumer.resumeNow(featureId);
});
// A chat's request answered (in the window or on the remote page): a wish it paused carries on where it was.
function answerPermission(chatId: string, id: string, answer: "allow" | "always" | "deny"): void {
  chats.answerPermission(chatId, id, answer);
  void supervisor.chatAnswered(chatId).catch((e) => appLog.debug("main.chatAnswered", "failed (ignored)", e));
}
function answerQuestion(chatId: string, id: string, answers: Record<string, string> | null): void {
  chats.answerQuestion(chatId, id, answers);
  void supervisor.chatAnswered(chatId).catch((e) => appLog.debug("main.chatAnswered", "failed (ignored)", e));
}
// Another instance's wish (or one nobody is on) taken by this one, by hand; one of this instance's let go.
async function takeOverWish(repo: string, number: number, carrier?: WishCarrier): Promise<Result<string>> {
  const r = await supervisor.takeOver(repo, number, carrier === "slack" ? "slack" : undefined).catch((e: Error) => ({ ok: false as const, error: e.message }));
  for (const run of store.get().wishRuns ?? []) if (run.repo === repo && run.number === number) goOn(run.featureId);
  void supervisor.tick();
  return r;
}
const releaseWish = (key: string): Promise<Result<void>> => supervisor.release(key).catch((e: Error) => ({ ok: false as const, error: e.message }));
handle("supervisor:takeOver", (_e, repo: string, number: number, carrier?: WishCarrier) => takeOverWish(repo, number, carrier));
handle("supervisor:release", (_e, key: string) => releaseWish(key));
const goOnWish = (key: string) => goOn((store.get().wishRuns ?? []).find((r) => r.key === String(key))?.featureId);
// A paused wish answered (or carried on) from the desktop, as the remote page does.
handle("supervisor:answer", (_e, key: string, answers: string[], fullyAnswered: boolean) => {
  goOnWish(key);
  return supervisor.answer(String(key), Array.isArray(answers) ? answers.map(String) : [], Boolean(fullyAnswered), "Superconductor").catch((e: Error) => ({ ok: false as const, error: e.message }));
});
handle("supervisor:acceptRisk", async (_e, key: string) => {
  goOnWish(key);
  const r = await supervisor.acceptRisk(String(key), "you (Superconductor)").catch((e: Error) => ({ ok: false as const, error: e.message }));
  void supervisor.tick();
  return r;
});
// "Would not merge" on a PR held in its orchestra's shadow trial.
handle("supervisor:rejectShadow", async (_e, key: string) => {
  goOnWish(key);
  const r = await supervisor.rejectShadow(String(key), "you (Superconductor)").catch((e: Error) => ({ ok: false as const, error: e.message }));
  void supervisor.tick();
  return r;
});
// The Unsupervised view's agreement rate and shadow trial, from verdicts.jsonl and the app's state.
handle("supervisor:verdictStats", async (_e, line: string) => {
  const needed = localConfig.lines[line]?.unsupervised?.shadowMerges ?? UNSUPERVISED_DEFAULTS.shadowMerges;
  return verdictStats(await readVerdicts(verdictsFile), String(line), store.get().mergeShadows?.[line], needed);
});
handle("supervisor:pauseAll", async () => {
  // Off in every orchestra (saved), and every wish in flight paused.
  const c = readLocalConfig(configDir);
  const lines = Object.fromEntries(Object.entries(c.lines ?? {}).map(([n, l]) => [n, l.unsupervised ? { ...l, unsupervised: { ...l.unsupervised, enabled: false } } : l]));
  saveLocalConfig(configDir, { ...c, lines });
  reloadConfig();
  features.setConfig(localConfig);
  await supervisor.pauseAll();
});
handle("supervisor:setEnabled", (_e, line: string, enabled: boolean) => {
  const c = readLocalConfig(configDir);
  const l = c.lines?.[line] ?? {};
  saveLocalConfig(configDir, { ...c, lines: { ...c.lines, [line]: { ...l, unsupervised: { ...l.unsupervised, enabled } } } });
  reloadConfig();
  features.setConfig(localConfig);
  if (enabled) void supervisor.tick();
});
// What a repo can start from: its base, branches (local and origin's) and open PRs matching the search.
const startsFetched = new Map<string, number>();
let githubLogin: Promise<string> | null = null;
handle("repo:starts", (_e, repoName: string, query: string) =>
  attempt(async (): Promise<RepoStarts> => {
    const entry = localConfig.repos.find((r) => r.name === repoName);
    if (!entry) throw new Error(`No repository called "${repoName}".`);
    const root = await repoRoot(entry.path);
    if (!root) throw new Error(`${entry.path} is not a git repository.`);
    if (Date.now() - (startsFetched.get(root) ?? 0) > 60_000) {
      startsFetched.set(root, Date.now());
      await Promise.race([fetchOrigin(root).then(() => fetchTags(root)).catch((e) => appLog.debug("main.fetchOrigin", "failed (ignored)", e)), new Promise((r) => setTimeout(r, 8_000))]);
    }
    const [base, list, trees, tags] = await Promise.all([defaultBaseRef(root), branchesLike(root, query), worktrees(root).catch(() => []), tagsLike(root, query).catch(() => [])]);
    const inFeature = (branch: string) => store.get().features.find((f) => !f.archived && f.repos.some((r) => r.source === root && r.branch === branch));
    const checkedOut = (branch: string): CheckedOut | undefined => {
      const f = inFeature(branch);
      const w = trees.find((t) => t.branch === branch);
      if (!w && !f) return undefined;
      return { path: w?.path ?? "", main: Boolean(w?.main), ...(f ? { feature: f.title || f.name } : {}) };
    };
    const baseName = base.replace(/^origin\//, "");
    const branches: BranchChoice[] = list
      .filter((b) => b.branch !== baseName)
      .map((b) => {
        const c = checkedOut(b.branch);
        return { ...b, ...(c ? { checkedOut: c } : {}) };
      });
    // PRs: by number (or URL), else open ones matching the words (the newest when there are none).
    let prs: PrChoice[] = [];
    let prError: string | undefined;
    try {
      githubLogin ??= run("gh", ["api", "user", "--jq", ".login"], root).catch(() => "");
      const me = await githubLogin;
      const fields = "number,title,headRefName,baseRefName,author,url,isCrossRepository,isDraft";
      const n = /^#?(\d+)$/.exec(query.trim())?.[1] ?? /\/pull\/(\d+)/.exec(query)?.[1];
      type Raw = { number: number; title: string; headRefName: string; baseRefName: string; author: { login: string }; url: string; isCrossRepository: boolean; isDraft: boolean };
      const raw: Raw[] = n
        ? [JSON.parse(await run("gh", ["pr", "view", n, "--json", fields], root)) as Raw]
        : (JSON.parse(await run("gh", ["pr", "list", "--state", "open", "--limit", "15", ...(query.trim() ? ["--search", query.trim()] : []), "--json", fields], root)) as Raw[]);
      prs = raw.map((p) => {
        const c = p.isCrossRepository ? undefined : checkedOut(p.headRefName);
        return {
          number: p.number,
          title: p.title,
          branch: p.headRefName,
          base: p.baseRefName,
          author: p.author.login,
          url: p.url,
          fork: p.isCrossRepository,
          draft: p.isDraft,
          mine: Boolean(me) && p.author.login === me,
          ...(c ? { checkedOut: c } : {}),
        };
      });
    } catch (e) {
      const m = (e as Error).message.split("\n")[0].replace(/^gh [^:]*: /, "");
      prError = /known GitHub host|not a git repository/.test(m) ? "this repo is not on GitHub" : m;
    }
    return { base, branches, prs, tags, ...(prError ? { prError } : {}) };
  }),
);
handle("feature:archive", async (_e, id: string) => {
  chats.stopFeature(id);
  await runner.stopAll(id); // Ctrl-C first, so programs shut down cleanly
  void terminals.closeFeature(id);
  return features.archive(id);
});
handle("feature:retirePlan", (_e, id: string) =>
  attempt(() => {
    const f = featureOrThrow(id);
    return retirePlan(f, { github, archiveRoot: forLine(configOfFeature(f), f.line).archiveRoot });
  }),
);
/** Archives or deletes a feature (from its Archive… button, or by itself once done: see autoarchive.ts). */
async function retireFeature(id: string, mode: RetireMode) {
  const f = featureOrThrow(id);
  // Its merge commits, so its releases can still be followed after it ends (a sketch's are not followed).
  const ov = await overviewOf(f.id).catch(() => null);
  // Its Jira issues reach where the work ended first: nobody follows them once it is gone.
  if (ov) await features.followJira(f.id, ov, true);
  // Archived by hand before its Coda ran: run it now, while its chats and files are still here.
  if (mode === "archive" && ov && codaDue(f, ov, false)) await codaForFeature(f, ov, true);
  // Earlier platforms' (not superseded) too: they are still on their way.
  const releases =
    sizeOf(f) === "sketch"
      ? []
      : [...countedPlatforms(f).flatMap((p) => p.releases ?? []), ...(ov ? visitReleases(ov, Object.fromEntries(f.repos.map((r) => [r.name, r.source])), stagesFor) : [])];
  watching.spans(f.id); // written out, so archiving takes them along
  // Its hall's archive and liner notes, whichever hall is on screen now.
  const cfg = configOfFeature(f);
  const out = await retire(f, mode, {
    github,
    archiveRoot: forLine(cfg, f.line).archiveRoot,
    watchFile: watching.file(f.id),
    chats: store.get().chats,
    transcript: (chatId) => chats.events(chatId).filter((e) => e.t !== "status"),
    logs: features.logs(f.id),
    archiveScript: (r) => features.runArchiveScript(f.id, r),
    stop: async () => {
      chats.stopFeature(f.id);
      await runner.stopAll(f.id); // Ctrl-C first, so programs shut down cleanly
      void terminals.closeFeature(f.id);
    },
  });
  chats.forgetFeature(f.id);
  features.forget(f.id);
  watching.forget(f.id);
  // Its liner notes, in the background: never in the way of archiving.
  if (mode === "archive" && out.archivedTo) void archiveNote(out.archivedTo, linerNotesRootOf(cfg));
  // The timeline remembers it: its name, and how it ended.
  store.update((s) => ({
    ...s,
    visits: [
      ...s.visits,
      {
        station: f.name,
        featureId: f.id,
        ...(f.title ? { title: f.title } : {}),
        repos: f.repos.map((r) => r.name),
        createdAt: f.createdAt,
        endedAt: new Date().toISOString(),
        ended: mode === "archive" ? "archived" : "deleted",
        merged: out.merged,
        ...(releases.length ? { releases } : {}),
      },
    ],
  }));
  return out;
}
handle("feature:retire", (_e, id: string, mode: RetireMode) => attempt(() => retireFeature(id, mode)));

// --- liner notes (core/linernotes.ts): a static site of summaries of archived features and finished movements
/** The liner notes of the hall on screen. */
const linerNotesRoot = () => linerNotesRootOf(localConfig);
const notesGitHub = ghNotes(
  (slug, n) => github.prText(slug, n, homedir()),
  (slug, n) => github.issueBody(slug, n, homedir()),
);
const notesLog = (msg: string) => appLog.warn("main.linerNotes", msg);
async function archiveNote(folder: string, root: string): Promise<void> {
  try {
    const note = await notesForArchive(root, folder, { github: notesGitHub, log: notesLog });
    toWindow("linernotes:changed");
    // Opt-in: the plain note is there; the main agent adds a paragraph to it. The only place notes ask a model.
    if (!note || !localConfig.linerNotesSummary) return;
    const provider = providerOf(localConfig.defaultAgent);
    if (!provider?.ask) return notesLog(`${note.song}: the summary: the main agent (${localConfig.defaultAgent}) cannot be asked for one`);
    // Not in the archive folder: restoring the feature moves it, which Windows refuses while a process runs there.
    if (await summarizeNote(root, note, folder, (prompt, onUsage) => provider.ask!(prompt, homedir(), onUsage), notesLog)) toWindow("linernotes:changed");
  } catch (e) {
    notesLog(`${folder}: ${(e as Error).message}`);
  }
}
/** A movement ended: a note for it (its PRs and its time), while the feature goes on. */
async function movementNote(featureId: string): Promise<void> {
  const f = featureById(featureId);
  const m = f?.platforms?.at(-1);
  if (!f || !m) return;
  try {
    const src: NoteSource = {
      feature: f,
      endedAt: m.endedAt,
      folder: f.folder,
      chats: store
        .get()
        .chats.filter((c) => c.featureId === f.id)
        .map((chat) => ({ chat, events: chats.events(chat.id).filter((e): e is LastingEvent => e.t !== "status" && e.t !== "draft" && e.t !== "draft_clear" && e.t !== "mcp_auth") })),
      watch: watching.spans(f.id),
    };
    const root = linerNotesRootOf(configOfFeature(f));
    await writeLinerNote(root, src, { github: notesGitHub, movement: m, log: notesLog });
    writeIndexes(root);
    toWindow("linernotes:changed");
  } catch (e) {
    notesLog(`${f.name}, movement ${m.n}: ${(e as Error).message}`);
  }
}
let rebuilding: Promise<Result<{ notes: number; errors: string[] }>> | null = null;
handle("linernotes:rebuild", () => {
  rebuilding ??= attempt(() =>
    rebuildAll(linerNotesRoot(), archiveRoots(), {
      github: notesGitHub,
      log: notesLog,
      progress: (done, total) => win?.webContents.send("linernotes:progress", { done, total }),
    }),
  ).finally(() => {
    rebuilding = null;
    toWindow("linernotes:changed");
  });
  return rebuilding;
});
handle("linernotes:info", () => ({ root: linerNotesRoot(), exists: existsSync(join(linerNotesRoot(), "index.html")) }));
/** The note of each archived feature that has one: archive folder → its path in the site. */
handle("linernotes:ofArchived", (_e, folders: string[]) =>
  Object.fromEntries(folders.flatMap((folder) => {
    const path = noteOfArchive(linerNotesRoot(), basename(folder));
    return path ? [[folder, path]] : [];
  })),
);
handle("linernotes:openFolder", () => {
  if (existsSync(linerNotesRoot())) return shell.openPath(linerNotesRoot());
});

// Looking time: the feature on screen while the user is there (core/watching.ts).
const watching = new Watching({ dir: (featureId) => store.paths(store.hallOf(featureId)).watchDir, idleSeconds: () => powerMonitor.getSystemIdleTime() });
// The window says which feature it shows (null: none, or it is hidden or not focused); a peer's features are not this instance's.
ipcMain.on("watch:report", (_e, featureId: string | null) => watching.report(remoteTarget ? null : featureId));
if (stateOk) setInterval(() => watching.tick(), 60_000);

/** A sketch once merged, a piece once in prod: archived, when nobody is working on it (see autoarchive.ts). */
async function archiveIfDone(f: Feature, ov: FeatureOverview): Promise<void> {
  const busy =
    store.get().chats.some((c) => c.featureId === f.id && (() => {
      const st = chats.state(c.id);
      return st.running || st.waiting;
    })()) || terminals.list(f.id).some((t) => t.kind === "run" && t.exitCode === undefined);
  // Coda first: it gathers what the feature went through into a chat of its own, so archiving can follow.
  if (!pause.holds(f.id) && codaDue(f, ov, busy)) await codaForFeature(f, ov, true);
  const reason = autoArchiveReason(f, ov, busy);
  if (!reason) return;
  appendLog(f.folder, { from: "superconductor", text: `Archived by itself: the ${sizeOf(f)} is ${reason}.` });
  const r = await attempt(() => retireFeature(f.id, "archive"));
  if (r.ok && store.hallOf(f.id) === store.active) toWindow("feature:autoArchived", { featureId: f.id, station: f.name, ...(f.title ? { title: f.title } : {}), size: sizeOf(f), reason, folder: r.value?.archivedTo });
}
handle("feature:copyLocalFiles", (_e, featureId: string, repo: string) => features.copyLocalFilesAgain(featureId, repo));
// Local files out of step with the main checkouts, both ways: offered in the feature (core/localsync.ts).
const localSync = new LocalSync({ store, patterns: (repo, root) => features.localFilePatterns(repo, root) });
if (stateOk) localSync.start();
handle("feature:syncLocalFiles", (_e, featureId: string, repo: string, paths: string[], how: "take" | "send" | "keep") =>
  localSync.sync(featureId, repo, paths, how),
);
handle("feature:localFilePair", (_e, featureId: string, repo: string, path: string) => localSync.pair(featureId, repo, path));
handle("feature:restore", (_e, id: string) => features.restore(id));
handle("feature:setupLog", (_e, id: string, repo: string) => features.setupLog(id, repo));
handle("app:logPath", () => logPath(dataDir));
handle("shell:openPath", (_e, path: string) => {
  // Only folders Superconductor knows about.
  if (path === logPath(dataDir)) return shell.openPath(path); // the app log, exactly
  const known = store.get().features.some((f) => f.folder === path || f.repos.some((r) => r.path === path) || resolve(path).startsWith(f.folder + sep));
  if (known) return shell.openPath(path);
});
handle("shell:openUrl", (_e, url: string) => {
  if (/^https:\/\//.test(url)) return shell.openExternal(url);
});

// --- chats
handle("chat:create", (_e, featureId: string, agent?: Agent, repo?: string) => chats.create(featureId, agent, repo));
handle("chat:answerProposal", (_e, featureId: string, chatId: string, id: string, repos: string[]) =>
  coordinator.answerProposal(featureId, chatId, id, repos),
);
handle("chat:answerSiteAsk", (_e, featureId: string, chatId: string, id: string, scope: SiteScope | null) => coordinator.answerSiteAsk(featureId, chatId, id, scope));
handle("sites:list", (_e, featureId: string) => sites.list(featureId));
handle("sites:revoke", (_e, featureId: string, site: string, scope: SiteScope) => {
  const r = sites.revoke(featureId, site, scope);
  const f = featureById(featureId);
  if (r.ok && f) appendLog(f.folder, { from: "you", text: `Took back agents' permission to open ${site} (${scope === "feature" ? "this feature" : `repo ${scope.repo}, every feature`}).` });
  return r;
});
handle("chat:startRepo", (_e, featureId: string, repo: string, message: string, agent?: Agent) =>
  coordinator.startRepoChat(featureId, repo, message, { agent, from: "you" }),
);

// --- Coda runs: what a finished feature went through, gathered into a standalone chat that records lessons
/** A repo's PRs on a branch, with their reviews and review threads (for a Coda run). */
async function codaPrs(repo: string, branch: string): Promise<CodaPr[] | string> {
  const entry = localConfig.repos.find((r) => r.name === repo);
  if (!entry) return `${repo} is not among the configured repos.`;
  const slug = await slugOf(entry.path);
  if (!slug) return `${repo}'s origin is not on GitHub.`;
  const [owner, name] = slug.split("/");
  const out = await run("gh", ["api", "graphql", "-f", `query=${PR_THREADS_QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-f", `branch=${branch}`], entry.path);
  return parsePrs(out, { me: await trustedLogin.login(), blessing: (u, h) => blessings.stateOf(u, h) });
}
const liveCodaSource = (f: Feature): CodaSource => ({
  name: f.name,
  ...(f.title ? { title: f.title } : {}),
  folder: f.folder,
  archived: false,
  repos: f.repos.map((r) => ({ name: r.name, branch: r.branch })),
  chats: store
    .get()
    .chats.filter((c) => c.featureId === f.id && !c.lessons)
    .map((c) => ({ chat: c, events: chats.events(c.id) })),
});
const archivedCodaSource = (a: ArchivedFeature): CodaSource => ({
  name: a.name,
  ...(a.title ? { title: a.title } : {}),
  folder: a.folder,
  archived: true,
  repos: a.repos.map((r) => ({ name: r.name, branch: r.branch })),
  chats: a.chats
    .filter((c) => c.messages > 0)
    .map((c) => ({ chat: { title: c.title, ...(c.repo ? { repo: c.repo } : {}), agent: c.agent, createdAt: a.createdAt }, events: archivedChatEvents(a, c.id) as ChatEvent[] })),
});
/**
 * Starts a Coda run: a standalone chat kept out of the window's lists (`Feature.codaFor`), working in a run
 * folder under the Coda folder, its input gathered there first. Its proposals show in the Coda view.
 */
async function startCoda(src: CodaSource, hall: string): Promise<Result<Feature>> {
  const startedAt = new Date();
  const made = features.createChat({
    hall,
    title: `Coda: ${src.name}`,
    folder: codaOf(hall).runFolder(src.name, startedAt),
    codaFor: {
      name: src.name,
      ...(src.title ? { title: src.title } : {}),
      folder: src.folder,
      archived: src.archived,
      repos: src.repos.map((r) => r.name),
      startedAt: startedAt.toISOString(),
    },
  });
  if (!made.ok) return made;
  const host = made.value;
  try {
    const input = await gatherCoda(src, host.folder, codaPrs);
    const chat = chats.create(host.id, undefined, undefined, { coda: true });
    if (!chat.ok) throw new Error(chat.error);
    const sent = chats.send(chat.value.id, codaMessage(src, input));
    if (!sent.ok) throw new Error(sent.error);
    return { ok: true, value: featureById(host.id) ?? host };
  } catch (e) {
    const error = `Coda for ${src.name}: ${(e as Error).message}`;
    chats.forgetFeature(host.id);
    features.forget(host.id);
    codaOf(hall).noteFailed({ id: host.id, name: src.name, ...(src.title ? { title: src.title } : {}), repos: src.repos.map((r) => r.name), startedAt: startedAt.toISOString(), error, endedAt: new Date().toISOString() });
    return { ok: false, error };
  }
}
/**
 * A Coda run that ended: its transcript is kept in its folder (run.md), a failure is noted for the Coda
 * view, and the run's chat is forgotten. Its proposals stay in the lessons; a run that proposed nothing
 * leaves nothing to see. The feature it learnt from (if still live) gets a line in its log.
 */
function finishCoda(hostId: string): void {
  const host = featureById(hostId);
  const c = host?.codaFor;
  if (!host || !c) return;
  const chat = store.get().chats.find((x) => x.featureId === host.id);
  const events = chat ? chats.events(chat.id) : [];
  // Runs from before the Coda view were visible chats: they are done with, whatever their state.
  const outcome = c.startedAt ? runOutcome(events) : { ended: true as const };
  if (!outcome.ended) return;
  try {
    if (chat) writeFileSync(join(host.folder, "run.md"), transcriptMarkdown(chat, events.filter((e) => e.t !== "status")));
  } catch (e) {
    appLog.debug("main.codaFinished.writeTranscript", "failed (ignored)", e);
    // The transcript is a courtesy.
  }
  const hostCoda = codaOfFeature(host);
  const proposals = hostCoda.proposalsOf(host.id, c.repos);
  if ("error" in outcome && outcome.error) {
    hostCoda.noteFailed({ id: host.id, name: c.name, ...(c.title ? { title: c.title } : {}), repos: c.repos, startedAt: c.startedAt ?? host.createdAt, error: outcome.error, endedAt: new Date().toISOString() });
  } else if (c.startedAt) {
    // A run that ended well is when a recurrence would have been seen: the lessons on trial told in its feature pass it.
    for (const repo of c.repos) {
      try {
        hostCoda.trialRunEnded(repo, c.name);
      } catch (e) {
        appLog.debug("main.codaFinished.trial", "failed (ignored)", e);
      }
    }
  }
  const hall = store.hallOf(host.id);
  chats.forgetFeature(host.id);
  features.forget(host.id);
  if (hall === store.active) toWindow("lessons:changed", "");
  if (!c.startedAt) return;
  const from = store.of(hall).features.find((f) => f.name === c.name && !f.archived && !isChat(f));
  if (from) {
    const per = c.repos.flatMap((r) => {
      const n = proposals.filter((p) => p.repo === r).length;
      return n ? [`${n} for ${r}`] : [];
    });
    appendLog(from.folder, { from: "superconductor", text: per.length ? `Coda: proposed ${per.join(", ")}; learn or forget them in the Coda view.` : "Coda: nothing worth keeping as a lesson." });
  }
  if (proposals.length && hall === store.active) toWindow("coda:finished", { station: c.name, ...(c.title ? { title: c.title } : {}), proposed: proposals.length });
}
/** Runs under way when Superconductor last quit carry on; ended ones (and the old visible Coda chats) are finished. */
function resumeCodaRuns(): void {
  for (const host of store.get().features.filter((f) => f.codaFor && !f.archived)) {
    const chat = store.get().chats.find((x) => x.featureId === host.id);
    if (chat && pause.has(chat.id)) continue;
    if (host.codaFor?.startedAt && chat && !runOutcome(chats.events(chat.id)).ended) {
      const sent = chats.send(chat.id, CODA_RESUME);
      if (sent.ok) continue;
    }
    finishCoda(host.id);
  }
}
/** A live feature's Coda run: remembered first (so it starts once), then started; its log says so. `auto`: by itself (its ✈️ menu ticks it). */
async function codaForFeature(f: Feature, ov: FeatureOverview, auto = false): Promise<Result<Feature>> {
  const prs = [...new Set([...(f.coda?.prs ?? []), ...mergedPrs(ov)])];
  features.setCoda(f.id, { prs, at: new Date().toISOString() });
  const r = await startCoda(liveCodaSource(featureById(f.id) ?? f), store.hallOf(f.id));
  if (r.ok) {
    features.setCoda(f.id, { prs, at: new Date().toISOString(), chatId: r.value.id });
    if (auto) features.markAutoTaken(f.id, ["coda"]);
    appendLog(f.folder, { from: "superconductor", text: `Coda: looking back over this feature's reviews, CI and chats for lessons for ${f.repos.map((x) => x.name).join(", ")}, in the background. Any worth keeping wait in the Coda view.` });
  } else appendLog(f.folder, { from: "superconductor", text: r.error });
  return r;
}
handle("coda:run", async (_e, featureId: string): Promise<Result<Feature>> => {
  const f = featureOrThrow(featureId);
  const ov = await overviewOf(f.id).catch(() => null);
  return goingOn(await (ov ? codaForFeature(f, ov) : startCoda(liveCodaSource(f), store.hallOf(f.id))));
});
handle("coda:runArchived", (_e, folder: string): Promise<Result<Feature>> => {
  const a = listArchived(archiveRoots()).find((x) => x.folder === folder);
  return a ? startCoda(archivedCodaSource(a), store.active).then(goingOn) : Promise.resolve({ ok: false, error: "That archived feature is gone." });
});

// --- Coda: a repo's lessons (its Lessons tab), and the chat that tweaks them
handle("lessons:list", (_e, repo: string) => {
  const c = coda();
  const feedback = c.feedback(repo);
  return { lessons: c.lessons(repo), feedback: feedback.length, people: feedback.filter((x) => x.people).length, folder: c.folder(repo), laws: lawsInForce(), auditions: auditionTallies(auditions.posted(), repo) };
});
// Laws of the land: a lesson in force made law (told to every chat in every hall), or unmade.
handle("lessons:laws", () => lawsInForce());
handle("lessons:makeLaw", (_e, repo: string, id: string) => attempt(async () => void makeLaw(coda(), laws, repo, id)));
handle("lessons:unmakeLaw", (_e, id: string) => attempt(async () => void unmakeLaw(laws, id)));
/** The feature's lessons chat for a repo: the one it has, else a new one. */
handle("lessons:chat", (_e, featureId: string, repo: string): Result<Chat> => {
  const had = store.get().chats.find((c) => c.featureId === featureId && c.repo === repo && c.lessons);
  return had ? { ok: true, value: had } : chats.create(featureId, undefined, repo, { lessons: true });
});
handle("lessons:retire", (_e, repo: string, id: string, retire: boolean) => attempt(async () => void (retire ? coda().retire(repo, id, "retired in the Lessons tab") : coda().revive(repo, id))));

// --- the Coda view: runs under way or failed, proposals to learn or forget, and the lessons in force
handle("coda:overview", (): CodaOverview => {
  const hosts = shownState().features.filter((f) => f.codaFor?.startedAt && !f.archived);
  const repos = [...new Set([...localConfig.repos.map((r) => r.name), ...hosts.flatMap((h) => h.codaFor!.repos)])];
  const lessons = repos.map((repo) => ({ repo, lessons: coda().lessons(repo) }));
  return {
    runs: [
      ...hosts.map((h): CodaRun => ({ id: h.id, name: h.codaFor!.name, ...(h.codaFor!.title ? { title: h.codaFor!.title } : {}), repos: h.codaFor!.repos, startedAt: h.codaFor!.startedAt! })),
      ...coda().failedRuns(),
    ],
    laws: lawsInForce(),
    proposals: lessons.flatMap(({ repo, lessons }) => lessons.filter(isProposal).map((lesson) => ({ repo, lesson }))),
    learnt: lessons.flatMap(({ repo, lessons }) => {
      const active = rankLessons(activeLessons(lessons));
      return active.length ? [{ repo, lessons: active }] : [];
    }),
  };
});
handle("coda:learn", (_e, repo: string, id: string) => attempt(async () => void coda().learn(repo, id)));
handle("coda:forget", (_e, repo: string, id: string) => attempt(async () => void coda().forget(repo, id)));
handle("coda:dismissRun", (_e, id: string) => attempt(async () => coda().dismissRun(id)));

// --- feature documents (plain files in the feature folder)
const featureOrThrow = (id: string) => {
  const f = featureById(id);
  if (!f) throw new Error("Unknown feature.");
  return f;
};
handle("docs:get", (_e, featureId: string) => {
  const f = featureOrThrow(featureId);
  return readDocs(f.folder, f.repos.map((r) => r.name));
});
handle("docs:write", (_e, featureId: string, doc: "brief" | "plan", text: string) =>
  attempt(() => writeDoc(featureOrThrow(featureId).folder, doc, text)),
);
handle("docs:writeRepoBrief", (_e, featureId: string, repo: string, text: string) =>
  attempt(() => writeRepoBrief(featureOrThrow(featureId).folder, repo, text)),
);
handle("docs:tick", (_e, featureId: string, line: number, done: boolean) =>
  attempt(() => setTask(featureOrThrow(featureId).folder, line, done)),
);
// The user's to-do list: ticking one is logged, so the agents see it in the log and in GetFeatureStatus.
handle("docs:todo", (_e, featureId: string, line: number, done: boolean) =>
  attempt(() => {
    const f = featureOrThrow(featureId);
    const t = setTodo(f.folder, line, done);
    appendLog(f.folder, { from: "user", text: `${done ? "Done" : "Not done after all"}: ${t.repo ? `[${t.repo}] ` : ""}${t.title}` });
  }),
);
handle("docs:addTodo", (_e, featureId: string, t: { title: string; details?: string; repo?: string }) =>
  attempt(() => void addTodo(featureOrThrow(featureId).folder, { ...t, from: "user" })),
);
handle("docs:note", (_e, featureId: string, to: string | undefined, text: string) =>
  coordinator.noteFromUser(featureId, to, text),
);
handle("docs:status", (_e, featureId: string) => coordinator.status(featureId));
// --- the scratchpad beside the terminals: feature notes in the folder, repo notes in the data folder,
// the hall's note to self in its state folder (the data folder for Home, <root>/.hall for the others)
/** The state folder of the feature's own hall (never the shown one's). */
const hallDirOf = (f: Feature) => dirname(store.paths(store.hallOf(f.id)).stateFile);
/** A feature's or chat's folder and its hall's folder, and the note id checked against its repos. */
const scratchOf = (featureId: string, id?: string) => {
  const f = featureOrThrow(featureId);
  if (id?.startsWith("repo:") && !f.repos.some((r) => `repo:${cleanName(r.name)}` === id)) throw new Error("That repo is not in this feature.");
  return { folder: f.folder, hallDir: hallDirOf(f) };
};
handle("scratch:list", (_e, featureId: string) =>
  attempt(() => {
    const f = featureOrThrow(featureId);
    return listNotes(f.folder, f.repos.map((r) => r.name), dataDir, hallDirOf(f));
  }),
);
handle("scratch:read", (_e, featureId: string, id: string) =>
  attempt(() => {
    const s = scratchOf(featureId, id);
    return readNote(s.folder, dataDir, id, s.hallDir);
  }),
);
handle("scratch:write", (_e, featureId: string, id: string, text: string) =>
  attempt(() => {
    const s = scratchOf(featureId, id);
    writeNote(s.folder, dataDir, id, text, s.hallDir);
  }),
);
handle("scratch:create", (_e, featureId: string, repo?: string) =>
  attempt(() => {
    const f = featureOrThrow(featureId);
    if (repo !== undefined && !f.repos.some((r) => r.name === repo)) throw new Error("That repo is not in this feature.");
    return createNote(f.folder, dataDir, repo);
  }),
);
handle("scratch:delete", (_e, featureId: string, id: string) =>
  attempt(() => {
    const s = scratchOf(featureId, id);
    deleteNote(s.folder, dataDir, id, s.hallDir);
  }),
);
handle("scratch:noteToSelf", (_e, featureId: string, scope: "hall" | "feature" | "repo", text: string, repo?: string) =>
  attempt(() => {
    const f = featureOrThrow(featureId);
    let id: string;
    if (scope === "feature") id = `feature:${NOTE_TO_SELF}`;
    else if (scope === "hall") id = `hall:${NOTE_TO_SELF}`;
    else if (scope === "repo") {
      if (repo === undefined || !f.repos.some((r) => r.name === repo)) throw new Error("That repo is not in this feature.");
      id = `repo:${cleanName(repo)}`;
    } else throw new Error(`Not a scope: ${String(scope)}`);
    appendNote(f.folder, dataDir, id, text, new Date(), hallDirOf(f));
    return listNotes(f.folder, f.repos.map((r) => r.name), dataDir, hallDirOf(f)).find((n) => n.id === id)!;
  }),
);
/** The user's blessings of comments by others (core/blessings.ts): kept here, never in a repo. */
const blessings = new Blessings(join(dataDir, "blessings.json"));
const prDetails = new PrDetailsCache(undefined, { trusted: () => trustedLogin.login(), blessing: (url, hash) => blessings.stateOf(url, hash) });
const runningCache = new RunningCache(() => localConfig.bashPath);
const componentsOf = new Components((args, cwd) => run("gh", args, cwd));
/** Per feature and repo, the components the last overview counted (the choice, else the suggestion; [] = all) and who chose. */
const lastComponents = new Map<string, RepoComponents>();
const trackedNow = (featureId: string, repo: string) => lastComponents.get(`${featureId}\0${repo}`)?.tracked;
/** Per feature, its PRs as the last overview saw them: the phone's home list shows them without asking GitHub. */
const lastPrs = new Map<string, RemotePrSummary[]>();
/** Per feature, what its repos' PRs and reports say (shared/attention.ts), as overviews saw them: the phone's state for it. */
const lastRepoAttention = new Map<string, AttentionLine>();
/** Per feature, its last overview and when it was made: the Stream Deck shows every feature's, not only the open one's. */
const lastOverviews = new Map<string, FeatureOverview>();
const overviewsAt = new Map<string, number>();
/** Per repo and PR number ("repo#12"), the live feature whose PR it is, as overviews saw them (the Playbill names a change's feature). */
const prFeature = new Map<string, string>();
/** A repo's release stages: its own, else its line's, else everyone's. */
const stagesFor = (repo: string) => {
  const r = localConfig.repos.find((x) => x.name === repo);
  return r?.releaseStages ?? forLine(localConfig, r?.line).releaseStages ?? [];
};
const overviewOf = (featureId: string, fresh = false) =>
  featureOverviewOnly(featureId, fresh).then((ov) => {
    keepFeedback(featureId, ov);
    for (const r of ov.repos) if (r.componentInfo) lastComponents.set(`${featureId}\0${r.name}`, r.componentInfo);
    lastPrs.set(featureId, ov.repos.flatMap((r) => (r.pr ? [{ repo: r.name, state: r.pr.state, checks: r.pr.checks.state }] : [])));
    lastRepoAttention.set(featureId, featureAttention({ chats: [], repos: ov.repos }));
    lastOverviews.set(featureId, ov);
    overviewsAt.set(featureId, Date.now());
    decks.soon();
    for (const r of ov.repos) if (r.pr) prFeature.set(`${r.name}#${r.pr.number}`, featureId);
    // The sidebar knows the feature by its Jira task: keep its key and summary current.
    features.noteTask(featureId, ov.task ? { key: ov.task.key, ...("summary" in ov.task ? { summary: ov.task.summary } : {}) } : null);
    // Its status follows its work: changes → active, a PR open → review, merged → done (never back; wishes follow their stage).
    const f = featureById(featureId);
    const to = f && !f.wish ? autoStatus(f, ov) : null;
    if (to) features.setStatus(featureId, to);
    // And so do its Jira issues, in an orchestra with manual Jira status (in the background: an overview does not wait for Jira).
    void features.followJira(featureId, ov);
    return ov;
  });
const featureOverviewOnly = (featureId: string, fresh = false) =>
  featureOverview(
    featureOrThrow(featureId),
    {
      github,
      prs: prDetails,
      jira,
      jiraOf: (id) => features.jiraOf(id),
      onBranch: (id, repo, branch) => features.setBranch(id, repo, branch),
      stagesFor,
      strategyFor: (r) => releaseStrategy(r.name, r.source),
      running: (source, fresh, feature) => runningCache.get(source, fresh, feature),
      components: componentsOf,
    },
    fresh,
  );
/** Coda keeps every review comment seen on a feature's PRs, per repo, to spot feedback that keeps coming back. */
function keepFeedback(featureId: string, ov: FeatureOverview): void {
  const f = featureById(featureId);
  if (!f) return;
  for (const r of ov.repos) {
    // Only what an agent may read (the user's, Copilot's, blessed): Coda's feedback is read by the agents of its runs.
    const readable = r.pr?.threads.filter((t) => threadTrust(t) !== "other" && threadTrust(t) !== "dismissed");
    if (!r.pr || !readable?.length) continue;
    try {
      codaOfFeature(f).recordThreads(r.name, f.name, r.pr.number, readable);
    } catch (e) {
      appLog.error("main.coda", `could not keep ${r.name}'s review feedback`, e);
    }
  }
}
handle("feature:overview", (_e, featureId: string, fresh?: boolean) => overviewOf(featureId, Boolean(fresh)));
// Overlaps (core/overlaps.ts): live features, in every hall, that change the same files in the same repo; the Board,
// the feature header and autopilot's resolve message name them. Its own pass, since the window only reads the open feature.
const overlaps = new Overlaps();
handle("overlaps:get", () => overlaps.all());
async function refreshOverlaps(): Promise<void> {
  try {
    if (await overlaps.refresh(store.get().features)) toWindow("overlaps:changed", overlaps.all());
    cueOverlaps();
  } catch (e) {
    appLog.debug("main.overlaps", "refresh failed (ignored)", e);
  }
}
// And the agents (shared/overlapcues.ts): each side's working chat is told once of the files it shares with another
// feature; a chat that is not working is told on a later pass, once it works. What was told is kept across restarts.
const toldFile = join(dataDir, "overlap-cues.json");
let told = new Set<string>(((): string[] => {
  try {
    const v = JSON.parse(readFileSync(toldFile, "utf8")) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
})());
function cueOverlaps(): void {
  const all = overlaps.all();
  const before = told.size;
  const kept = stillTold(all, told);
  let changed = kept.size !== before;
  told = kept;
  const paused = (id: string) => featureById(id)?.status === "paused";
  for (const c of overlapCues(all, paused, told)) {
    const f = featureById(c.featureId);
    if (!f || f.archived) continue;
    const chat = [chats.latest(c.featureId, c.repo), chats.latest(c.featureId)].find((x) => x && chats.cue(x.id, cueText(c)));
    if (!chat) continue;
    for (const k of c.keys) told.add(k);
    changed = true;
    const other = c.other.title || c.other.song;
    appendLog(f.folder, { from: "superconductor", to: c.repo, text: `Told ${chat.repo ?? "the central"} chat that “${other}” also changes ${c.files.length} file(s) in ${c.repo}: ${c.files.slice(0, 5).join(", ")}${c.files.length > 5 ? ", …" : ""}.` });
  }
  if (changed) {
    try {
      writeFileSync(toldFile, JSON.stringify([...told]));
    } catch (e) {
      appLog.debug("main.overlaps", "could not keep what was told (ignored)", e);
    }
  }
}
if (stateOk) {
  setTimeout(() => void refreshOverlaps(), 30_000);
  setInterval(() => void refreshOverlaps(), 90_000);
}
/**
 * Blesses or dismisses a comment of someone else's on one of the feature's PRs, as it reads now (`hash`: of its whole text,
 * from what the user was shown). A comment edited since has another hash and is not found: it has to be looked at again.
 */
async function blessComment(featureId: string, url: string, hash: string, decision: "bless" | "dismiss"): Promise<void> {
  if (decision !== "bless" && decision !== "dismiss") throw new Error("Bless or dismiss it.");
  if (typeof url !== "string" || !/^https:\/\/github\.com\//.test(url) || typeof hash !== "string" || !/^[0-9a-f]{16}$/.test(hash)) throw new Error("That is not a comment on GitHub.");
  const ov = await overviewOf(featureId, true);
  const found = ov.repos.some((r) => r.pr && awaitingBless(r.pr).some((b) => b.key === url && b.hash === hash));
  if (!found) throw new Error("That comment is not waiting for a blessing any more (it was edited, answered or decided): look at it again.");
  blessings.set(url, hash, decision === "bless" ? "blessed" : "dismissed");
  prDetails.forget();
}
handle("feature:bless", (_e, featureId: string, url: string, hash: string, decision: "bless" | "dismiss") => attempt(() => blessComment(featureId, url, hash, decision)));
// Features reaching a release stage (also after they have ended) are announced in the window.
const releaseWatch = new ReleaseWatch({
  store,
  overview: (id) => overviewOf(id),
  afterOverview: (f, ov) => archiveIfDone(f, ov),
  stagesFor,
  // Each hall's news is told while it is on screen (the others' features are not in the window).
  announce: (news) => {
    if (store.hallOf(news.featureId) === store.active) toWindow("release:news", news);
  },
  // Ended features too: running.sh, else the newest successful GitHub deployments.
  running: async (source) => {
    const [report, deployments] = await Promise.all([runningCache.get(source), componentsOf.deployments(source)]);
    return withDeployments(report, deployedVersions(deployments));
  },
});
if (stateOk) releaseWatch.start();

// The Playbill (core/playbill.ts): per repo, the version in each environment and the changes still on their way there.
/** The feature a main-line change came from: by its PR (as overviews saw it), its merge commit (ended features, earlier platforms) or its branch. */
function playbillFeature(repo: string, c: PlaybillChange): PlaybillFeature | undefined {
  const s = store.get();
  const live = (f: Feature): PlaybillFeature => ({ id: f.id, name: f.name, ...(f.title ? { title: f.title } : {}), ...(f.archived ? { ended: true } : {}) });
  const byPr = c.pr !== undefined ? prFeature.get(`${repo}#${c.pr}`) : undefined;
  const f =
    (byPr ? s.features.find((x) => x.id === byPr) : undefined) ??
    s.features.find(
      (x) =>
        x.repos.some((r) => r.name === repo && ((c.branch && r.branch === c.branch) || (c.pr !== undefined && r.adopted?.pr === c.pr))) ||
        x.platforms?.some((p) => p.releases?.some((r) => r.repo === repo && r.mergeCommit === c.sha)),
    );
  if (f) return live(f);
  const v = s.visits.find((x) => x.releases?.some((r) => r.repo === repo && r.mergeCommit === c.sha));
  return v ? { id: v.featureId, name: v.station, ...(v.title ? { title: v.title } : {}), ended: true } : undefined;
}
const playbill = new Playbill({
  stagesFor,
  running: async (source) => {
    const [report, deployments] = await Promise.all([runningCache.get(source), componentsOf.deployments(source)]);
    return withDeployments(report, deployedVersions(deployments));
  },
  ignored: ignoredTags,
  featureOf: playbillFeature,
  // A tag-triggered run records the tag as its branch.
  tagRun: async (slug, tag) =>
    pickTagRun((JSON.parse(await run("gh", ["api", `repos/${slug}/actions/runs?branch=${encodeURIComponent(tag)}&per_page=20`], undefined, undefined, 20_000)) as { workflow_runs?: [] }).workflow_runs ?? []),
});
const playbillEntry = (repo: string) => {
  const entry = localConfig.repos.find((r) => r.name === repo);
  if (!entry) throw new Error(`There is no repo ${repo}.`);
  return entry;
};
handle("playbill:repo", (_e, repo: string, fresh?: boolean) =>
  attempt(async () => {
    const entry = playbillEntry(repo);
    const bill = await playbill.repo(entry, Boolean(fresh));
    return releaseStrategy(entry.name, entry.path) === "tag" ? { ...bill, tagging: true } : bill;
  }),
);
// Tagging the next release from the Playbill: on origin's main line in the repo's main checkout, as from a feature.
const playbillTagSource = (repo: string) => {
  const entry = playbillEntry(repo);
  const baseRef = mainLineRef(entry.path);
  if (!baseRef) throw new Error(`${repo} has no main line on origin (origin/HEAD, main or master).`);
  return { entry, baseRef };
};
handle("playbill:releasePlan", (_e, repo: string) =>
  attempt(() => {
    const { entry, baseRef } = playbillTagSource(repo);
    return tagPlan(entry.path, baseRef, ignoredTags(entry.name, entry.path));
  }),
);
handle("playbill:tagRelease", (_e, repo: string, prefix: string) =>
  attempt(async () => {
    const { entry, baseRef } = playbillTagSource(repo);
    if (releaseStrategy(entry.name, entry.path) !== "tag") throw new Error(`${repo}'s releases are not made by tagging (see its release strategy in Configure).`);
    const out = await tagNextRelease(entry.path, baseRef, prefix, ignoredTags(entry.name, entry.path));
    prDetails.forget();
    return out;
  }),
);

// Planning: the user's open Jira issues (assigned, and as tester) in every Jira setup; newly assigned ones announced.
function planningSetups(): PlanningSetup[] {
  const own = Object.entries(localConfig.lines).flatMap(([line, l]) => (l.jira && l.jira.level !== "off" ? [{ line, j: l.jira }] : []));
  const all = [...(localConfig.jira.level !== "off" ? [{ line: undefined, j: localConfig.jira }] : []), ...own];
  return all.map(({ line, j }) => {
    let client: Jira | { error: string };
    try {
      client = jira(line) ?? { error: "it is not set up: add the site, email and API token in Configure." };
    } catch (e) {
      client = { error: (e as Error).message };
    }
    return { id: `${line ?? ""}|${j.site ?? ""}`, ...(line ? { line } : {}), jira: client, concerts: j.concerts, testerField: j.testerField };
  });
}
const planningWatch = new PlanningWatch({ store, setups: planningSetups, notify: (news) => toWindow("planning:new", news) });
if (stateOk) planningWatch.start();
handle("jira:planning", () => planningWatch.load());
handle("jira:planningCurrent", (_e, url: string, on: boolean) => planningWatch.setCurrent(url, on));
// Taken-over branches named locally otherwise than on origin get origin's name (see Features.matchAdoptedNames).
if (stateOk) void features.matchAdoptedNames().catch((e) => appLog.debug("main.matchAdoptedNames", "failed (ignored)", e));

// Revisions (core/revise.ts decides, core/revise-run.ts carries out): Copilot's unanswered comments and failing CI
// handed to the repo's chat by itself, in the repos that allow it, at most `revisions` rounds each; and autopilot's pass.
const reviser = new Reviser({
  // Nothing is handed over in what is paused, nor taken on by its autopilot.
  features: () => store.get().features.filter((f) => !pause.holds(f.id)),
  overviewOf: (id, fresh) => overviewOf(id, fresh),
  revisionAllowed: (repo) => {
    const e = localConfig.repos.find((r) => r.name === repo);
    return { copilot: Boolean(e?.autoCopilot), ci: Boolean(e?.autoCi) };
  },
  setRevisionState: (id, state) => features.setRevisionState(id, state),
  chats: { latest: (id, repo) => chats.latest(id, repo), create: (id, agent, repo) => chats.create(id, agent, repo), state: (id) => chats.state(id) },
  github: { requestCopilotReview: (path, pr) => github.requestCopilotReview(path, pr) },
  forgetPrs: () => prDetails.forget(),
  handOver: (f, r, chatId, what, message) => handOver(f, r, chatId, what, message),
  log: (folder, text) => appendLog(folder, { from: "superconductor", text }),
  notify: (channel, payload) => toWindow(channel, payload),
  autopilot: (id, ov) => autopilotRun.run(id, ov),
});
const revise = () => reviser.tick();
/** Repo chats that were handed work by Superconductor itself (core/handovers.ts): when they finish, the central chat is told. */
const handovers = new Handovers((open) => chats.saveHandovers(open));
async function handOver(f: Feature, r: FeatureRepo, chatId: string, what: string, message: string): Promise<Result<void>> {
  await handovers.track({ chatId, featureId: f.id, repo: r.name, path: r.path, branch: r.branch, what });
  const sent = chats.send(chatId, message);
  if (!sent.ok) handovers.finish(chatId);
  return sent;
}
/** `cutShort`: its turn ended because Superconductor quit (told after the restart, restorePending). */
async function handoverFinished(chatId: string, opts: { cutShort?: boolean } = {}): Promise<void> {
  const h = handovers.finish(chatId);
  const f = h && featureById(h.featureId);
  const central = f && centralChat(f.id);
  if (!h || !f || !central) return;
  try {
    const o = await outcomeOf(h, chats.state(chatId).lastText);
    const agent = toolFlavor(central.agent ?? "claude");
    const notice = handoverNotice(h, o, { getRepoChat: toolName(agent, "GetRepoChat"), messageRepoChat: toolName(agent, "MessageRepoChat") }, opts);
    chats.send(central.id, notice);
    appendLog(f.folder, { from: "superconductor", text: `${h.repo}: its chat ${opts.cutShort ? "had its turn on" : "finished"} ${h.what}${opts.cutShort ? " cut short when Superconductor quit" : ""}; the central chat was told (${o.commits.length ? `${o.commits.length} new commit(s)${o.unpushed ? `, ${o.unpushed} not pushed` : ", pushed"}` : "no new commits"}).` });
  } catch (e) {
    appendLog(f.folder, { from: "superconductor", text: `${h.repo}: could not tell the central chat what its chat did: ${(e as Error).message.split("\n")[0]}` });
  }
}
/**
 * On start: messages queued when Superconductor quit are sent (Chats.restorePending), and hand-overs whose repo
 * chat's turn the quit cut short are reported to the central chat now. One whose chat got a queued message again is
 * reported when that turn ends, as usual.
 */
function restorePending(): void {
  try {
    const { handovers: open } = chats.restorePending(store.ids().map((id) => dirname(store.paths(id).stateFile)));
    handovers.load(open);
    for (const h of open) if (!chats.state(h.chatId).running && !pause.has(h.chatId)) void handoverFinished(h.chatId, { cutShort: true });
  } catch (e) {
    appLog.warn("main.restorePending", `failed: ${(e as Error).message}`);
  }
}
if (stateOk) {
  setTimeout(() => void revise(), 45_000);
  setInterval(() => void revise(), 90_000);
}

// Autopilot (core/autopilot.ts decides, core/autopilot-run.ts carries out): a feature's PRs opened, kept up to date, revised and merged by themselves.
/** The feature's own chat (no repo; a wish's triage and verify chats aside). */
const centralChat = (featureId: string) => store.get().chats.filter((c) => c.featureId === featureId && !c.repo && !wishChatTitle.test(c.title)).at(-1);
const orCreate = (made: () => Result<Chat>): Chat | undefined => {
  const m = made();
  return m.ok ? m.value : undefined;
};
const autopilotRun = new AutopilotRun({
  now: () => Date.now(),
  featureById,
  allChats: () => store.get().chats,
  overviewOf: (id, fresh) => overviewOf(id, fresh),
  chats: {
    latest: (id, repo) => chats.latest(id, repo),
    create: (id, agent, repo) => chats.create(id, agent, repo),
    send: (id, text) => chats.send(id, text),
    state: (id) => chats.state(id),
    rename: (id, title) => chats.rename(id, title),
    configure: (id, patch) => chats.configure(id, patch),
    waitingOn: (id) => waitingOn(id),
  },
  github: {
    markReady: (path, pr) => github.markReady(path, pr),
    resolveThread: (path, id) => github.resolveThread(path, id),
    requestCopilotReview: (path, pr) => github.requestCopilotReview(path, pr),
    merge: (path, pr, method) => github.merge(path, pr, method),
  },
  forgetPrs: () => prDetails.forget(),
  features: {
    setAutopilot: (id, a) => features.setAutopilot(id, a),
    markAutoTaken: (id, steps) => features.markAutoTaken(id, steps),
    jiraOf: (id) => features.jiraOf(id),
  },
  subtasksBeforePrs: (f, names) => subtasksBeforePrs(f, names),
  handOver: (f, r, chatId, what, message) => handOver(f, r, chatId, what, message),
  centralChat,
  overlapsOf: (id, repo) => overlaps.of(id, repo),
  maxMergeRisk: (line) => (line ? localConfig.lines[line]?.unsupervised : undefined)?.maxMergeRisk ?? UNSUPERVISED_DEFAULTS.maxMergeRisk,
  prInstructions: (line) => forLine(localConfig, line).prInstructions,
  verifierPick: (f, repo) => agentsFor(f.line ? localConfig.lines[f.line]?.unsupervised : undefined, localConfig.repos.find((y) => y.name === repo)?.wishes, undefined).verifier,
  qaSkill: qaSkillOf,
  log: (folder, text) => appendLog(folder, { from: "superconductor", text }),
  notify: (channel, payload) => toWindow(channel, payload),
});
/**
 * ✈ Autopilot, from the window or the phone. With `message` (Create PRs' request), the feature's chat is asked to
 * open the PRs now; its id comes back. Without, it takes the feature on from where it is (shared/autopilot.ts
 * autopilotStage): its open PRs, or, while the work goes on, the PRs once every chat is done.
 */
function startAutopilot(featureId: string, message?: string, opts?: { fight?: boolean }): Result<string | null> {
  const f = featureById(featureId);
  if (!f) return { ok: false, error: "Unknown feature." };
  goOn(f.id);
  // 🥊 Fight never merges: allowed in every repo, whatever its autopilot setting.
  const fight = Boolean(opts?.fight);
  if (!fight && !featureAutopilotAllowed(f.repos, localConfig.repos, localConfig.lines, f.line, localConfig.autopilotCustomers))
    return { ok: false, error: "Autopilot is not allowed for every repo in this feature (Configure → Orchestras, or the repo's own setting)." };
  const since = new Date().toISOString();
  const goal = fight ? { goal: "review" as const } : {};
  // Every start (each click of 🥊 or ✈) gives each repo its full revisions again, from here on.
  if (f.revision) features.setRevisionState(f.id, freshRevisions(f.revision));
  const fightOn = "Fight on: the PRs are kept free of conflicts, CI is fixed and Copilot's comments are answered until a human can review them; drafts are then marked ready, never merged. Control comes back to you only if it gets stuck.";
  if (message === undefined) {
    features.setAutopilot(f.id, { since, ...goal, waitingFor: "a first look at where the feature stands", waitingKind: "github", waitingSince: since });
    appendLog(f.folder, {
      from: "superconductor",
      text: fight ? fightOn : "Autopilot on, from where the feature stands: PRs opened once the chats are done, then kept up to date, revised and merged by themselves; control comes back to you only if it gets stuck.",
    });
    setTimeout(() => void revise(), 5_000);
    return { ok: true, value: null };
  }
  const c = centralChat(f.id) ?? orCreate(() => chats.create(f.id));
  if (!c) return { ok: false, error: "Could not start the feature's chat." };
  const turns = chats.state(c.id).turns;
  const sent = chats.send(c.id, message);
  if (!sent.ok) return sent;
  features.setAutopilot(f.id, { since, ...goal, prsChat: c.id, prsTurns: turns, waitingFor: "the PRs to be opened", waitingKind: "chat", waitingSince: since });
  appendLog(f.folder, { from: "superconductor", text: fight ? fightOn : "Autopilot on: the PRs are opened, kept up to date, revised and merged by themselves; control comes back to you only if it gets stuck." });
  setTimeout(() => void revise(), 60_000);
  return { ok: true, value: c.id };
}
/** Manual control: autopilot off (the window's or the phone's). */
function stopAutopilot(featureId: string): Result<void> {
  const f = featureById(featureId);
  if (!f) return { ok: false, error: "Unknown feature." };
  if (f.autopilot) appendLog(f.folder, { from: "superconductor", text: `Manual control: ${f.autopilot.goal === "review" ? "fight" : "autopilot"} off.` });
  return features.setAutopilot(featureId, undefined);
}
handle("feature:startAutopilot", (_e, featureId: string, message?: string, opts?: { fight?: boolean }) => startAutopilot(featureId, message, opts));
handle("feature:stopAutopilot", (_e, featureId: string) => stopAutopilot(featureId));
/** Greenlight: merge a PR autopilot holds for its merge risk anyway (the window's), then take a pass at once. */
function greenlightAutopilot(featureId: string, repo: string, by: string): Result<string> {
  const f = featureById(featureId);
  if (!f?.autopilot) return { ok: false, error: "This feature is not on autopilot." };
  const r = greenlight(f.autopilot, String(repo), by, Date.now());
  if (!r.ok) return r;
  goOn(f.id);
  const set = features.setAutopilot(f.id, r.state);
  if (!set.ok) return set;
  appendLog(f.folder, { from: "superconductor", text: `Autopilot: ${r.text}` });
  setTimeout(() => void revise(), 1_000);
  return { ok: true, value: r.text };
}
handle("feature:greenlightAutopilot", (_e, featureId: string, repo: string) => greenlightAutopilot(featureId, repo, "you"));
handle("feature:setAutoSteps", (_e, featureId: string, steps: AutoSteps) => {
  const r = features.setAutoSteps(featureId, steps);
  const f = featureById(featureId);
  if (r.ok && f) {
    const said = Object.entries(steps).map(([k, v]) => `${AUTO_STEPS.find((s) => s.value === k)?.label ?? k} ${v ? "on" : "off"}`);
    if (said.length) appendLog(f.folder, { from: "superconductor", text: `Auto steps: ${said.join(", ")}.` });
  }
  return r;
});
handle("feature:setRevisions", (_e, featureId: string, n: number | null) => features.setRevisions(featureId, n));
handle("chat:models", (_e, agent: Agent) => attempt(() => chats.models(agent)));
handle("chat:commands", (_e, chatId: string) => chats.commands(chatId));
handle("chat:remove", (_e, chatId: string) => chats.remove(chatId));
// Synchronous on purpose: chat events sent after this reply are newer than the file it read.
handle("chat:events", (_e, chatId: string) => chats.events(chatId));
handle("chat:turns", (_e, chatId: string) => chats.turns(chatId));
handle("chat:rewind", (_e, chatId: string, n: number) => chats.rewind(chatId, n));
handle("chat:undoRewind", (_e, chatId: string) => chats.undoRewind(chatId));
// A chat the usage limit stopped, carried on by another agent (only by the user's hand; Chats.continueWith).
handle("chat:continueWith", (_e, chatId: string, agent: Agent) => {
  const r = chats.continueWith(chatId, agent);
  if (r.ok) quotaResumer.plan();
  return r;
});
handle("chat:usage", (_e, chatId: string) => chats.usageOf(chatId));
// What the shown hall's chats are doing now, for a window that (re)loads while they work (a hall switch reloads it):
// it hears only the events after this. Synchronous for the same reason as chat:events.
handle("chat:activity", () =>
  chats
    .workingIds()
    .filter(({ chatId }) => store.hallOfChat(chatId) === store.active)
    .map(({ chatId, queued }) => ({ chatId, running: !queued, waiting: openAskIds(chatId) })),
);
/** The questions and permissions a chat's transcript leaves open. */
function openAskIds(chatId: string): string[] {
  return chats
    .events(chatId)
    .reduce(applyEvent, emptyView())
    .items.flatMap((i) => ((i.kind === "permission" && i.answer === undefined) || (i.kind === "question" && !i.answered) || (i.kind === "site_ask" && !i.answered) ? [i.id] : []));
}
// The window's buttons that send a message they built (Fix CI, a to-do done, PR messages): cues, not the user's prompts.
handle("chat:send", (_e, chatId: string, text: string) => {
  goOn(store.get().chats.find((c) => c.id === chatId)?.featureId);
  return chats.send(chatId, text);
});
// The composer's own sends (never the programmatic ones above): in a wish feature whose wish waits for
// the user, "Answer wish" posts on the issue first (core/wishreply.ts, decision 280).
handle("chat:sendUser", (_e, chatId: string, m: ComposerMessage) =>
  sendFromComposer(
    {
      featureOfChat: (id) => {
        const c = store.get().chats.find((x) => x.id === id);
        return c && featureById(c.featureId);
      },
      runs: () => store.get().wishRuns ?? [],
      send: (id, text) => chats.send(id, text, "you"),
      note: (id, text) => chats.note(id, text),
      answer: (key, text, fully) => {
        goOnWish(key);
        return supervisor.answer(key, [text], fully, FROM_CHAT);
      },
      sentToChat: (id) => void supervisor.chatAnswered(id).catch((e) => appLog.debug("main.chatAnswered", "failed (ignored)", e)),
    },
    chatId,
    m,
  ),
);
// A reply given in a wish's chat before it was posted (or anything else), posted now with Fully answered.
handle("supervisor:answerFromChat", (_e, key: string, text: string) => {
  goOnWish(key);
  return supervisor.answer(key, [text], true, FROM_CHAT).catch((e: Error) => ({ ok: false as const, error: e.message }));
});
// Attachments: copied into the feature (.context/attachments/), so the agents can read them; their paths.
handle("chat:attach", (_e, chatId: string, files: AttachmentInput[]) =>
  attempt(() => {
    const chat = store.get().chats.find((c) => c.id === chatId);
    const f = chat && featureById(chat.featureId);
    if (!f || f.archived) throw new Error("This chat's feature is not live.");
    return saveAttachments(f.folder, files);
  }),
);
// Every file attached in the feature's chats (a standalone chat's Attachments tab).
handle("attachments:list", (_e, featureId: string) => {
  const f = featureById(featureId);
  return f ? listAttachments(f.folder) : [];
});
handle("chat:pickFiles", async () => {
  const r = await dialog.showOpenDialog(win!, { title: "Attach files", properties: ["openFile", "multiSelections"] });
  return r.canceled ? [] : r.filePaths;
});
// Artifacts: what the agents make besides code, in the feature's artifacts/ folder.
handle("artifacts:list", (_e, featureId: string) => {
  const f = featureById(featureId);
  return f ? listArtifacts(f.folder) : [];
});
handle("artifacts:read", (_e, featureId: string, rel: string) =>
  attempt(() => {
    const f = featureOrThrow(featureId);
    artifactPath(f.folder, rel);
    return readRepoFile(join(f.folder, ARTIFACTS_DIR), rel);
  }),
);
handle("artifacts:open", (_e, featureId: string, rel: string | null) =>
  attempt(async () => {
    const f = featureOrThrow(featureId);
    const dir = join(f.folder, ARTIFACTS_DIR);
    mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(rel ? artifactPath(f.folder, rel) : dir);
    if (err) throw new Error(err);
  }),
);
handle("chat:interrupt", (_e, chatId: string) => chats.interrupt(chatId));
handle("chat:cancelQueued", (_e, chatId: string, index: number, text: string) => chats.cancelQueued(chatId, index, text));
handle("chat:steerQueued", (_e, chatId: string, index: number, text: string) => chats.steerQueued(chatId, index, text));
handle("chat:answerPermission", (_e, chatId: string, id: string, answer: "allow" | "always" | "deny") => answerPermission(chatId, id, answer));
handle("chat:answerQuestion", (_e, chatId: string, id: string, answers: Record<string, string> | null) => answerQuestion(chatId, id, answers));
handle("chat:mcpSignIn", (_e, chatId: string, server: string) => chats.mcpSignIn(chatId, server));
handle("chat:configure", (_e, chatId: string, patch: { model?: Model; effort?: Effort; mode?: Mode }) =>
  chats.configure(chatId, patch),
);

// --- changes and comments
handle("files:list", (_e, featureId: string, repo: string) => attempt(() => listFiles(liveRepo(featureId, repo).r.path)));
handle("files:dir", (_e, featureId: string, repo: string, dir: string) => attempt(() => listDir(liveRepo(featureId, repo).r.path, dir)));
handle("files:read", (_e, featureId: string, repo: string, path: string) =>
  attempt(() => readRepoFile(liveRepo(featureId, repo).r.path, path)),
);
handle("files:write", (_e, featureId: string, repo: string, path: string, text: string, expected: string) =>
  attempt(() => writeRepoFile(liveRepo(featureId, repo).r.path, path, text, expected)),
);
handle("files:readBase", (_e, featureId: string, repo: string, path: string) =>
  attempt(async () => {
    const { r } = liveRepo(featureId, repo);
    return readFileAt(r.path, await mergeBase(r.path, r.baseRef), path);
  }),
);
handle("apps:vscodeAt", (_e, featureId: string, repo: string, path: string, line = 1) =>
  attempt(() => {
    const { f, r } = liveRepo(featureId, repo);
    if (isAbsolute(path) || path.split(/[\\/]/).includes("..")) throw new Error(`Not a path inside ${repo}: ${path}`);
    openVsCodeAt(f.folder, join(r.path, path), line, realMachine(), localConfig.openWith?.vscode);
  }),
);
handle("diff:changes", (_e, featureId: string, repo: string) =>
  attempt(() => {
    const { r } = liveRepo(featureId, repo);
    return changes(r.path, r.baseRef);
  }),
);
handle("diff:patch", (_e, featureId: string, repo: string, path: string) =>
  attempt(async () => {
    const { r } = liveRepo(featureId, repo);
    const c = await changes(r.path, r.baseRef);
    const file = c.files.find((f) => f.path === path);
    return file ? filePatch(r.path, c.base, file) : "";
  }),
);
handle("diff:discardHunk", (_e, featureId: string, repo: string, path: string, hunkIndex: number, header: string) =>
  attempt(async () => {
    const { r } = liveRepo(featureId, repo);
    const c = await changes(r.path, r.baseRef);
    const file = c.files.find((f) => f.path === path);
    if (!file) throw new Error("The diff has changed; look again.");
    await discardHunk(r.path, c.base, file, header, hunkIndex);
  }),
);
handle("commits:list", (_e, featureId: string, repo: string) =>
  attempt(async () => {
    const { r } = liveRepo(featureId, repo);
    const [commits, slug] = await Promise.all([listCommits(r.path, r.baseRef), slugOf(r.source)]);
    return { baseRef: r.baseRef, commits, github: slug ? `https://github.com/${slug}` : undefined };
  }),
);
handle("commits:files", (_e, featureId: string, repo: string, sha: string) =>
  attempt(() => commitFiles(liveRepo(featureId, repo).r.path, sha)),
);
handle("commits:patch", (_e, featureId: string, repo: string, sha: string, path: string) =>
  attempt(() => commitPatch(liveRepo(featureId, repo).r.path, sha, path)),
);
handle(
  "comments:add",
  (_e, c: { featureId: string; repo: string; file: string; line: number; side: "new" | "old"; lineText: string; body: string }) =>
    void comments.add({ ...c, author: "user" }),
);
handle("comments:remove", (_e, id: string) => comments.remove(id));
handle("comments:resolve", (_e, id: string, resolved: boolean) => comments.setResolved(id, resolved));
handle("comments:send", (_e, featureId: string, chatId: string) => {
  const unsent = comments.unsent(featureId);
  if (!unsent.length) return { ok: false, error: "No unsent comments." };
  // The user's own review comments: their prompt, in Superconductor's wrapping.
  const r = chats.send(chatId, commentsMessage(unsent), "you");
  if (r.ok) comments.markSent(unsent.map((c) => c.id));
  return r;
});
/** A repo's PR as GitHub has it now (never the window's copy), with the repo's slug; for sending what is on it to a chat. */
async function freshPrOf(featureId: string, repo: string, chatId: string) {
  const { r } = liveRepo(featureId, repo);
  const chat = store.get().chats.find((c) => c.id === chatId);
  if (!chat || chat.featureId !== featureId) throw new Error("That chat is not this feature's.");
  const slug = await slugOf(r.source);
  if (!slug) throw new Error(`${r.name} is not on GitHub.`);
  const b = await github.branchStatus(r.path, r.baseRef, false);
  const branch = remoteBranch(b.upstream) ?? b.head ?? r.branch;
  const res = await prDetails.get([{ repo: r.name, slug, branch }], true);
  if (res.error) throw new Error(`GitHub: ${res.error}`);
  const pr = res.prs[r.name];
  if (!pr) throw new Error(`${r.name} has no PR.`);
  return { r, slug, pr };
}
/** Sends a PR's open review threads (those with the URLs, else all) to a chat: only Copilot's, the user's own and blessed ones (shared/prthreads.ts). */
async function sendPrThreads(featureId: string, repo: string, chatId: string, urls?: string[]): Promise<void> {
  const { pr } = await freshPrOf(featureId, repo, chatId);
  const picked = threadsToSend(pr, urls);
  if (!picked.ok) throw new Error(picked.error);
  const sent = chats.send(chatId, reviewThreadsMessage(pr.number, picked.value, pr.me), "you");
  if (!sent.ok) throw new Error(sent.error);
}
/** Fix this beside a failing check: the check (still failing, as GitHub says now) and the end of its failed log, to a chat. */
async function fixCheck(featureId: string, repo: string, chatId: string, checkName: string): Promise<void> {
  const { r, slug, pr } = await freshPrOf(featureId, repo, chatId);
  if (pr.state !== "OPEN" && pr.state !== "DRAFT") throw new Error(`${r.name}'s PR is ${pr.state.toLowerCase()}.`);
  const check = pr.checks.failed.find((c) => c.name === checkName);
  if (!check) throw new Error(`"${checkName}" does not fail on ${r.name}'s PR any more.`);
  const log = await github.failedCheckLog(slug, check.url, r.path);
  const sent = chats.send(chatId, fixCheckMessage({ repo: r.name, pr: pr.number, check, ...(log ? { log } : {}) }), "you");
  if (!sent.ok) throw new Error(sent.error);
}
/** The chat Fix this goes to when the caller does not pick one (the phone): the repo's latest chat, else the feature's own. */
function fixChatOf(featureId: string, repo: string): Chat {
  const c = store.get().chats.filter((c) => c.featureId === featureId && c.repo === repo).at(-1) ?? centralChat(featureId) ?? orCreate(() => chats.create(featureId));
  if (!c) throw new Error("Could not start the feature's chat.");
  return c;
}
// The PR's open review threads, sent to a chat from the Changes view: read again from GitHub (never the window's text),
// and only Copilot's, the user's own and blessed ones (shared/prthreads.ts).
handle("prthreads:send", (_e, featureId: string, repo: string, chatId: string, urls?: string[] | null) =>
  attempt(() => sendPrThreads(featureId, repo, chatId, urls ?? undefined)),
);
// Fix this beside a failing check (the Musicians tab's PR details).
handle("checks:fix", (_e, featureId: string, repo: string, chatId: string, checkName: string) => attempt(() => fixCheck(featureId, repo, chatId, checkName)));

// --- github
handle("github:status", (_e, featureId: string, repo: string) =>
  attempt(async () => {
    const { f, r } = liveRepo(featureId, repo);
    const s = await github.status(r.path, r.branch, r.baseRef);
    // Follow the branch the worktree is on now (an agent may have made one with the Jira key in it).
    if (s.branch.head && s.branch.head !== r.branch) features.setBranch(f.id, r.name, s.branch.head);
    return s;
  }),
);
handle("github:push", (_e, featureId: string, repo: string) =>
  attempt(() => {
    const { r } = liveRepo(featureId, repo);
    return github.push(r.path, r.branch);
  }),
);
handle("github:pull", (_e, featureId: string, repo: string) => attempt(() => github.pull(liveRepo(featureId, repo).r.path)));
handle("github:syncBase", (_e, featureId: string, repo: string, how: SyncWay, forcePush?: boolean) =>
  attempt(async () => {
    const { f, r } = liveRepo(featureId, repo);
    const out = await github.syncBase(r.path, r.baseRef, how, Boolean(forcePush));
    if (!out.conflicts.length) {
      const what = { ff: "Fast-forwarded", rebase: "Rebased", merge: "Merged" }[how];
      appendLog(f.folder, {
        from: "user",
        text: `${what} ${r.name} ${how === "merge" ? `with ${r.baseRef}` : `to ${r.baseRef}`}${how === "rebase" && forcePush ? " (force-pushed with lease)" : ""}.${
          how === "merge"
            ? ` The branch now has ${r.baseRef}'s newer commits through that merge: pushing them is right (as GitHub's "Update branch"); the PR's diff stays only this branch's own changes. Do not cherry-pick around it.`
            : ""
        }`,
      });
    }
    return out;
  }),
);
handle("github:merge", (_e, featureId: string, repo: string, method: MergeMethod) =>
  attempt(async () => {
    const { r } = liveRepo(featureId, repo);
    const pr = await github.pr(r.path, r.branch);
    if (!pr || pr.state !== "OPEN") throw new Error("There is no open PR for this branch.");
    await github.merge(r.path, pr.number, method);
  }),
);
handle("github:rename", (_e, featureId: string, repo: string, name: string) =>
  attempt(async () => {
    const { f, r } = liveRepo(featureId, repo);
    const status = await github.branchStatus(r.path, r.baseRef);
    if (status.upstream) throw new Error("The branch is already pushed; renaming it would cut it off from GitHub.");
    await github.renameBranch(r.path, r.branch, name.trim());
    features.setBranch(f.id, r.name, name.trim());
  }),
);

// --- app
handle("app:doctor", () =>
  doctor({
    bashPath: localConfig.bashPath,
    mainAgent: localConfig.defaultAgent,
    jiras: [
      ...(localConfig.jira.level !== "off" ? [{ connect: () => needJira().myself() }] : []),
      ...Object.entries(localConfig.lines)
        .filter(([, l]) => l.jira && l.jira.level !== "off")
        .map(([line]) => ({ line, connect: () => needJira(line).myself() })),
    ],
    claudeAccount,
    copilotAccount: async () => {
      const a = await copilot.auth();
      if (!a.ok) throw new Error(a.detail);
      return a.detail;
    },
  }),
);
/** Whether each agent is logged in here (for picking the main agent). */
handle("agents:logins", async () => {
  const settle = async (fn: () => Promise<string>) => {
    try {
      return { ok: true, detail: await fn() };
    } catch (e) {
      return { ok: false, detail: (e as Error).message.split("\n")[0] };
    }
  };
  const [c, p] = await Promise.all([
    settle(claudeAccount),
    settle(async () => {
      const a = await copilot.auth();
      if (!a.ok) throw new Error(a.detail);
      return a.detail;
    }),
  ]);
  return { claude: c, copilot: p };
});
handle("app:checkForUpdate", (_e, fetch = true) =>
  attempt(async () => checkForUpdate(app.getAppPath(), fetch, await runningCommit)),
);

// The app's own update, wherever it is started: this window, a peer on the radio, or a paired phone. One at a
// time; its state and log are kept for whoever asks (app:updateStatus), the log lines also go to this window and
// to the peers following this instance, and the restart waits a moment so the answers get out first.
// "When idle" (this window only) waits for no agent to be working before it pulls and builds, and again before
// the restart: a turn started during the build finishes first. An update "now" takes over one that waits.
// On Windows an update with new dependencies ends in a helper that swaps them in once the app has quit; when that
// failed, this process is the old version again and starts with the failed run, for whoever follows it.
let updateRun: UpdateRun | undefined = failedSwap?.run;
let updateDone: Promise<void> | undefined;
/** How long no agent must have been working before an update "when idle" goes on (the next turn may follow one). */
const IDLE_QUIET_MS = 10_000;
function announceUpdate(run: UpdateRun | null): void {
  toWindow("app:updateRun", run);
  if (run) publishRemote({ kind: "update", run });
}
/** True once no agent has worked for quietMs, or the run no longer waits for that; false: it was cancelled. */
async function untilIdle(run: UpdateRun, quietMs: number): Promise<boolean> {
  let quietSince = 0;
  while (updateRun === run) {
    if (!run.whenIdle) return true;
    const n = chats.working();
    if (n) quietSince = 0;
    else quietSince ||= Date.now();
    if (!n && Date.now() - quietSince >= quietMs) return true;
    if (n !== run.working || run.state !== "waiting") {
      run.state = "waiting";
      run.working = n;
      announceUpdate(run);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}
function startUpdate(whenIdle = false): Promise<void> {
  if (updateDone && updateRun && updateRun.state !== "failed") {
    // An update "now" joins the one under way, and no longer waits for the agents.
    if (!whenIdle && updateRun.whenIdle) {
      updateRun.whenIdle = false;
      announceUpdate(updateRun);
    }
    return updateDone;
  }
  const run: UpdateRun = { state: whenIdle ? "waiting" : "running", startedAt: new Date().toISOString(), log: [], ...(whenIdle ? { whenIdle } : {}) };
  updateRun = run;
  announceUpdate(run);
  const line = (l: string) => {
    run.log = [...run.log, l].slice(-200);
    win?.webContents.send("app:updateLog", l);
    publishRemote({ kind: "updateLog", line: l });
  };
  updateDone = (async () => {
    if (!(await untilIdle(run, IDLE_QUIET_MS))) return;
    run.state = "running";
    announceUpdate(run);
    const fail = (e: unknown): never => {
      run.state = "failed";
      run.error = (e as Error).message;
      announceUpdate(run);
      throw e;
    };
    const { staged } = await update(app.getAppPath(), line, await runningCommit).catch(fail);
    // Cancelled while it waits after the build: the checkout is built, "New version" restarts into it later.
    if (!(await untilIdle(run, 0))) return;
    if (staged) await swapAfterQuit(app.getAppPath(), { pid: process.pid, command: [process.execPath, ...process.argv.slice(1)], running: await runningCommit }).catch(fail);
    run.state = "restarting";
    announceUpdate(run);
    setTimeout(() => {
      // Let the new copy take the single-instance lock while this one shuts down.
      app.releaseSingleInstanceLock();
      if (!staged) app.relaunch(); // else the helper starts it
      app.quit();
      // Something holding the quit up must not leave the old version running.
      setTimeout(() => app.exit(0), 8000).unref();
    }, 1500);
  })();
  return updateDone;
}
// This window: waits for the update (ok: the restart follows in a moment).
handle("app:update", () => attempt(() => startUpdate()));
// This window: the update once no agent is working (on), or not (off: only an update that still waits).
handle("app:updateWhenIdle", (_e, on: boolean) => {
  if (on) {
    startUpdate(true).catch(() => {
      // Kept in updateRun (failed, with the error); this window hears of it through app:updateRun.
    });
  } else if (updateRun?.state === "waiting") {
    updateRun = undefined;
    updateDone = undefined;
    announceUpdate(null);
  }
  return updateRun ?? null;
});
// A peer or a phone: starts it (or joins the one under way) and answers at once; app:updateStatus follows it.
handle("app:updateStart", () => {
  startUpdate().catch(() => {
    // Kept in updateRun (failed, with the error) for whoever follows it.
  });
  return updateRun;
});
handle("app:updateStatus", () => updateRun ?? null);
// The count the idle wait goes by (running or queued chats): the "New version" button picks restart or restart when idle from it.
handle("app:agentsWorking", () => chats.working());
// Which chats those are (Coda runs and lessons chats too): "⏳ Restarts when idle · N agents working" lists them.
handle("app:agentsWorkingList", () => describeWorking(chats.workingIds(), store.get()));
// The Agents overview: those chats in every hall, with the agent, model and effort each runs on.
handle("app:agentsOverview", () => {
  const halls = hallsView().halls;
  return describeAgents(
    chats.busyIds(),
    store.get(),
    (featureId) => {
      const id = store.hallOf(featureId);
      return { id, name: halls.find((h) => h.id === id)?.name ?? id, shown: id === store.active };
    },
    (chatId) => chats.subagentsOf(chatId),
  );
});
// Stops one subagent of a chat's session, leaving the chat's own turn going.
handle("app:stopSubagent", (_e, chatId: string, id: string) => chats.stopSubagent(chatId, id));
/** A peer's update, for this window while it shows the peer: started there, followed until it restarts. */
async function updatePeer(peer: string): Promise<{ ok: true; value: undefined } | { ok: false; error: string }> {
  radioPeers.expectRestart(peer);
  await radioPeers.invoke(peer, "app:updateStart", []);
  const until = Date.now() + 20 * 60_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000));
    let run: UpdateRun | null;
    try {
      run = (await radioPeers.invoke(peer, "app:updateStatus", [])) as UpdateRun | null;
    } catch (e) {
      appLog.debug("main.updatePeer.poll", "failed (ignored)", e);
      continue; // restarting: not answering for a moment
    }
    // A run that is gone means a new process: the peer restarted into the new version. "restarting" is not yet
    // that: on Windows the last step runs while the peer is gone, and the old version comes back when it fails.
    if (!run) return { ok: true, value: undefined };
    if (run.state === "failed") return { ok: false, error: run.error ?? "The update failed." };
  }
  return { ok: false, error: "The peer's update has not finished in 20 minutes: look at the peer itself." };
}
/** The window's look (Settings → Look), as the renderer reports it at start and on every change: Offstage wears it too. */
let look = cleanLook("ember", "system");
function setLook(scheme: unknown, theme: unknown): void {
  const next = cleanLook(scheme, theme);
  if (next.scheme === look.scheme && next.theme === look.theme) return;
  look = next;
  remote.lookChanged();
}
ipcMain.on("app:theme", (_e, theme: Theme) => {
  nativeTheme.themeSource = theme;
  setLook(look.scheme, theme);
});
ipcMain.on("app:color-scheme", (_e, scheme: unknown) => setLook(scheme, look.theme));
/**
 * Offstage changed the look (POST api/look): main's look at once (so every open Offstage page repaints), the native
 * theme, and the window, which saves it (the renderer's localStorage stays the record) and repaints. To the native
 * window only, never toWindow: a tablet's desktop layout and the radio's peers keep their own look.
 */
function setLookFromRemote(scheme: unknown, theme: unknown): void {
  const next = cleanLook(scheme, theme);
  setLook(next.scheme, next.theme);
  nativeTheme.themeSource = next.theme;
  win?.webContents.send("app:look", next);
}
ipcMain.on("app:rendererError", (_e, text: string) => appLog.error("renderer", String(text).slice(0, 4000)));
ipcMain.on("window:focus", () => {
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
});
ipcMain.on("app:badge", (_e, count: number) => app.setBadgeCount(count));

/** Who Claude Code is logged in as: starts a session, asks, and ends it without sending anything. */
async function claudeAccount(): Promise<string> {
  const inbox = new Inbox<SDKUserMessage>();
  const q = query({ prompt: inbox, options: { cwd: app.getPath("home") } });
  try {
    const a = await Promise.race([
      q.accountInfo(),
      new Promise<never>((_r, reject) => setTimeout(() => reject(new Error("Claude Code did not answer in 30 s")), 30_000)),
    ]);
    if (a.subscriptionType) return `logged in, ${a.subscriptionType}`;
    if (a.apiKeySource && a.apiKeySource !== "none") return `using an API key (${a.apiKeySource})`;
    if (a.apiProvider && a.apiProvider !== "firstParty") return `using ${a.apiProvider}`;
    if (a.email) return "logged in";
    throw new Error("Not logged in");
  } finally {
    inbox.end();
    q.close();
  }
}

// --- terminals
handle("term:list", () => terminals.list());
handle("term:openShell", (_e, featureId: string, repo?: string) =>
  attempt(() => {
    const f = featureById(featureId);
    if (!f || f.archived) throw new Error("This feature is archived.");
    const cwd = repo ? liveRepo(featureId, repo).r.path : f.folder;
    return terminals.openShell(f.id, { cwd, env: { ...features.scriptEnv(f.id, repo), ...(repo ? repoShellAzure(f, repo) : {}) } }, repo, isChat(f) ? "chat" : undefined);
  }),
);
handle("term:stop", (_e, id: string) => terminals.stop(id));
handle("term:close", (_e, id: string) => void terminals.close(id));
handle("term:buffer", (_e, id: string) => terminals.buffer(id));
ipcMain.on("term:write", (_e, id: string, data: string) => terminals.write(id, data));
ipcMain.on("term:resize", (_e, id: string, cols: number, rows: number) => terminals.resize(id, cols, rows));

// --- the Run tab
// --- platforms: a feature delivered in waves
handle("platform:next", async (_e, featureId: string, input: NextPlatform) => {
  const ov = await overviewOf(featureId, true).catch(() => null);
  if (!ov) return { ok: false, error: "Could not read the feature's PRs and branches; try again." };
  const r = await features.nextPlatform(featureId, input, ov, stagesFor);
  // The movement that ended gets its liner notes (in the background).
  if (r.ok) void movementNote(featureId);
  return r;
});
handle("platform:supersede", (_e, featureId: string, n: number, superseded: boolean) => features.setPlatformSuperseded(featureId, n, superseded));

// --- Azure sign-ins (the feature's line's tenants)
handle("azure:status", async (_e, featureId: string, fresh?: boolean) => {
  const f = featureById(featureId);
  return f ? Promise.all(azureTenantsOf(f).map((t) => azure.status(t, fresh))) : [];
});
handle("azure:login", (_e, featureId: string, tenant: string) =>
  attempt(() => {
    const f = featureById(featureId);
    const t = f && azureTenantsOf(f).find((x) => x.name === tenant);
    if (!t) throw new Error(`${tenant} is not an Azure tenant of this feature's orchestra.`);
    return azure.login(t);
  }),
);
handle("azure:subscribe", (_e, featureId: string, repo: string, script: string, tenant: string | null) =>
  attempt(() => {
    const f = featureById(featureId);
    if (!f) throw new Error("Unknown feature.");
    if (tenant !== null && !azureTenantsOf(f).some((t) => t.name === tenant)) throw new Error(`${tenant} is not an Azure tenant of this feature's orchestra.`);
    const stored = readLocalConfig(configDir);
    if (!stored.repos?.some((r) => r.name === repo)) throw new Error(`${repo} is not a configured repo.`);
    stored.repos = stored.repos.map((r) => {
      if (r.name !== repo) return r;
      const { [script]: _old, ...others } = r.azure ?? {};
      const azure = tenant ? { ...others, [script]: tenant } : others;
      const { azure: _a, ...rest } = r;
      return Object.keys(azure).length ? { ...rest, azure } : rest;
    });
    saveLocalConfig(configDir, stored);
    reloadConfig();
    features.setConfig(localConfig);
  }),
);
handle("run:overview", (_e, featureId: string) => runner.overview(featureId));
handle("run:summary", () => runner.summary());
handle("run:start", (_e, featureId: string, repo: string, script?: string) => attempt(() => runner.start(featureId, repo, script)));
handle("run:startAll", (_e, featureId: string, repo?: string) => attempt(() => runner.startAll(featureId, repo)));
handle("run:stop", (_e, terminalId: string) => runner.stop(terminalId));
handle("run:stopAll", (_e, featureId: string) => runner.stopAll(featureId));
handle("run:stopHolder", (_e, featureId: string, pid: number) => attempt(() => runner.stopHolder(featureId, pid)));
handle("run:browse", (_e, featureId: string, repo: string, script: string, url: string) =>
  attempt(() => shell.openExternal(runner.browseUrl(featureId, repo, script, url))),
);

store.subscribe(() => win?.webContents.send("state:changed", shownState()));

// --- the Stream Deck (docs/DECISIONS.md, 406): core/deck.ts holds the keys and what a press does, deckwindows.ts the
// windows that draw them. What the open feature offers (Create PRs, Merge…) comes from the window, whose own buttons a
// press then uses.
/** What the window last said it shows; null while it is closed or loading. */
let deckReport: DeckReport | null = null;
/** Commands for a window that is not up yet: sent once it says what it shows. */
let forWindow: string[] = [];
const deckWatch = new DeckWatch();
let deckRuns: ({ at: number } & ReturnType<typeof runner.glance>) | undefined;
const deckFeatures = () => {
  // Reads each repo's scripts: not at every change.
  if (!deckRuns || Date.now() - deckRuns.at > 5_000) deckRuns = { at: Date.now(), ...runner.glance() };
  const s = store.get();
  // As the window counts them (chat:activity): a question a crash left open has no agent behind it to hear the answer.
  const live = new Set(chats.workingIds().map((x) => x.chatId));
  return deckWatch.features({
    features: [...s.features].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    chats: s.chats,
    chat: (id) => {
      const st = chats.state(id);
      return { running: st.running, waiting: st.waiting && live.has(id) };
    },
    ask: (id) => {
      if (!deckAsks.has(id)) deckAsks.set(id, deckAsk(id, chats.events(id).reduce(applyEvent, emptyView()).items));
      return deckAsks.get(id);
    },
    unread: unreadChats,
    held: pause.status().held,
    overview: (id) => lastOverviews.get(id),
    runs: deckRuns.runs,
    programs: deckRuns.programs,
  });
};
/** The user's own scripts, for the deck's touch-screen (docs/DECISIONS.md, 408). */
const infoScripts = new InfoScripts(join(dataDir, "info"), {
  bash: () => findBash(localConfig.bashPath),
  changed: (blocks) => {
    if (blocks) decks.soon();
    deckChanged();
  },
});
const planWatch = new PlanWatch(
  { claude: () => claude.planUsage(), copilot: () => copilot.planUsage() },
  () => decks.soon(),
  (agent, e) => appLog.debug("main.deck", `the plan of ${agent} could not be asked about`, e),
);
claude.onLimit = (l) => planWatch.heard(l);
const decks = new Decks(join(dataDir, "deck.json"), {
  world: (): DeckWorld => {
    const halls = hallsView();
    return {
      features: deckFeatures(),
      report: deckReport,
      // A check's window is never shown on macOS (core/background.ts), but its page is there to read.
      windowShown: Boolean(win && !win.isDestroyed() && (inBackground || (win.isVisible() && !win.isMinimized()))),
      hall: halls.halls.find((h) => h.id === halls.active)?.name,
      halls: halls.halls.length,
      agents: chats.workingIds().filter((x) => !x.queued && !chats.state(x.chatId).waiting).length,
      ...(pause.on ? { pause: { stopped: Object.keys(pause.status().held).length, going: pause.status().going.filter((id) => featureById(id)).length } } : {}),
      info: infoScripts.blocks,
      usage: (agent) => planWatch.get(agent),
    };
  },
  run: (d) => runDeck(d),
  changed: () => deckChanged(),
  failed: (what, e) => appLog.error("main.deck", what, e),
});
const deckWindows = new DeckWindows(decks, {
  background: inBackground,
  hidden: inBackground && hidesBackgroundWindow(process.platform),
  ...(process.platform !== "darwin" ? { icon: APP_ICON } : {}),
  changed: () => deckChanged(),
  log: (what, e) => appLog.warn("main.deck", what, e),
});
const deckStatus = (): DeckStatus => ({ ...decks.settings, ...(decks.orchestra === undefined ? {} : { orchestra: decks.orchestra }), decks: deckWindows.list, onKeys: decks.slots.filter(Boolean).length, shown: deckWindows.shown, linux: process.platform === "linux" });
function deckChanged(): void {
  infoScripts.setActive(decks.awake);
  if (win && !win.isDestroyed()) win.webContents.send("deck:changed", deckStatus());
}
/** A chat's event: what it waits for changed, or it finished while nobody looked. */
function deckHears(chatId: string, e: ChatEvent): void {
  // A new question (or, snoozed until it changes, its end) wakes a snoozed feature: it calls for you again.
  const snoozed = featureById(store.get().chats.find((c) => c.id === chatId)?.featureId ?? "");
  if (snoozed?.snooze && (liftsSnooze(snoozed.snooze, e.t) || !snoozedNow(snoozed.snooze, Date.now()))) features.setSnooze(snoozed.id, undefined);
  if (e.t === "result" && e.paused) {
    // An answer from before it is old by now: the one to read comes when it is resumed.
    unreadChats.delete(chatId);
    return decks.soon();
  }
  if (!/^(status|permission|question|proposal|site|result)/.test(e.t)) return;
  deckAsks.delete(chatId);
  if (e.t === "result" && !(seenChat === chatId && win && !win.isDestroyed() && win.isFocused())) {
    const text = e.ok ? chats.state(chatId).lastText?.split("\n").find((l) => l.trim())?.trim() : (e.error ?? "it failed");
    unreadChats.set(chatId, { ok: e.ok, ...(text ? { text } : {}) });
  }
  decks.soon();
}
/** The window comes to the front, made again when it was closed. Never in a background start (core/background.ts). */
function raiseWindow(): void {
  if (!win || win.isDestroyed()) return createWindow();
  if (inBackground) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  if (win.isFocused()) return;
  if (process.platform === "darwin") app.focus({ steal: true });
  win.focus();
}
/** A command for the window from the deck; kept while the window loads. `show`: it comes to the front. */
function tellWindow(command: string, show = false): void {
  if (show || !win || win.isDestroyed()) raiseWindow();
  if (deckReport) win?.webContents.send("menu:command", command);
  else forWindow = [...forWindow, command].slice(-5);
}
const deckFailed = (e: unknown) => tellWindow(`deckSay:${e instanceof Error ? e.message : String(e)}`);
/** Does what a press asks for that is not the deck's own (shared/deck.ts DeckDo). */
function runDeck(d: DeckDo): void {
  switch (d.do) {
    case "open": {
      if (!featureById(d.id)) return;
      const hall = store.hallOf(d.id);
      return tellWindow(`deckOpen:${d.id}|${hall}|${d.chat ?? ""}`, true);
    }
    case "window":
      return tellWindow(d.command, d.show);
    case "talk":
      return tellWindow(d.on ? "deckTalk:on" : "deckTalk:off");
    case "allow":
      return answerPermission(d.chat, d.ask, d.allow ? "allow" : "deny");
    case "answer":
      return answerQuestion(d.chat, d.ask, d.answers);
    case "program":
      void runner
        .turn(d.id, d.repo, d.script, d.on)
        .catch(deckFailed)
        .finally(() => ((deckRuns = undefined), decks.soon()));
      deckRuns = undefined;
      return decks.soon();
    case "run":
      deckRuns = undefined;
      return void Promise.resolve(d.on ? runner.startAll(d.id) : runner.stopAll(d.id))
        .catch(deckFailed)
        .finally(() => ((deckRuns = undefined), decks.soon()));
    case "stop":
      for (const c of store.get().chats) if (c.featureId === d.id && chats.state(c.id).running) void chats.interrupt(c.id);
      return;
    case "pause":
      return setPause(d.on);
    case "resume":
      return goOn(d.id);
    case "url":
      // Plain http for what a script names: a dashboard on the user's own network.
      if (/^https?:\/\//.test(d.url)) void shell.openExternal(d.url);
      return;
    case "info":
      return void infoScripts.run(d.script);
    case "hall": {
      const ids = hallsView().halls.map((h) => h.id);
      const next = ids[(ids.indexOf(store.active) + 1) % ids.length];
      if (next) void switchHall(next).then((r) => !r.ok && deckFailed(r.error));
    }
  }
}
store.subscribe(() => decks.soon());
// The keys show every feature's PRs; the window asks for the open one's only, and only while it is on screen.
let lookingAt: string | undefined;
setInterval(() => {
  if (!decks.active || lookingAt) return;
  // Also what changes without a word: a program that ended, a pulse that is over.
  decks.soon();
  infoScripts.setActive(decks.awake);
  const id = overviewDue(deckFeatures(), new Set(decks.slots.filter((x) => x !== null)), (x) => overviewsAt.get(x));
  if (!id) return;
  lookingAt = id;
  // Also when it fails: its turn comes again with the others'.
  overviewsAt.set(id, Date.now());
  void overviewOf(id)
    .catch((e) => appLog.debug("main.deck", `no overview of ${id}`, e))
    .finally(() => (lookingAt = undefined));
}, 5_000).unref();
ipcMain.on("deck:report", (_e, r: DeckReport) => {
  deckReport = r;
  const waiting = forWindow;
  forWindow = [];
  for (const c of waiting) win?.webContents.send("menu:command", c);
  decks.soon();
});
ipcMain.on("deck:seen", (_e, visible: string | null, read: string[]) => {
  seenChat = remoteTarget ? null : visible;
  let changed = false;
  for (const id of read) changed = unreadChats.delete(id) || changed;
  if (changed) decks.soon();
});
handle("pause:status", () => pause.status());
handle("pause:set", (_e, on: boolean) => {
  setPause(on === true);
  return pause.status();
});
handle("pause:resume", (_e, featureId: string) => {
  goOn(featureId);
  return pause.status();
});
handle("deck:status", () => deckStatus());
handle("deck:set", async (_e, change: Partial<DeckSettings>) => {
  decks.set(change);
  if (change.usb !== undefined) await deckWindows.setUsb(decks.settings.usb);
  deckWindows.settings();
  return deckStatus();
});
// The left pane's dropdown and the deck's Orchestra key are one choice (docs/DECISIONS.md, 419).
handle("deck:orchestra", (_e, name: string | null) => {
  decks.setOrchestra(typeof name === "string" ? name : undefined);
  return deckStatus();
});
handle("deck:show", () => deckWindows.show());
handle("deck:deal", () => decks.dealAgain());
handle("deck:setups", () => decks.setups);
handle("deck:saveSetups", (_e, setups: DeckSetups) => {
  decks.setSetups(setups);
  return decks.setups;
});
handle("deck:page", (_e, model: DeckModelId, page: string, strip?: string) => decks.showPage(model, page, strip));
handle("deck:info", () => infoScripts.status());
handle("deck:infoRun", async (_e, file: string) => {
  await infoScripts.run(file);
  return infoScripts.status();
});
handle("deck:infoOpen", async () => {
  infoScripts.make();
  const failed = await shell.openPath(infoScripts.dir);
  if (failed) throw new Error(failed);
  return infoScripts.status();
});

// (The registry, handle() and remoteTarget are declared above the first registration: see "Every IPC channel".)
function routed(channel: string, local: () => unknown, args: unknown[]): unknown {
  const target = remoteTarget;
  if (!target || runsHere(channel)) return local();
  // "New version" while a peer is shown: the peer's update (started there, followed through its restart).
  if (channel === "app:update") return updatePeer(target);
  if (remoteDenied(channel)) {
    refuseRemote(channel, "not in the remote allow-list", "window-to-peer");
    throw new Error("That stays on the instance it runs on (terminals, opening files, pickers and previews do not work on a peer yet).");
  }
  // Attachments picked or dropped here are files on this machine: they go to the peer as their bytes.
  if (channel === "chat:attach") {
    let files: AttachmentInput[];
    try {
      files = filesAsBytes(args[1] as AttachmentInput[]);
    } catch (e) {
      // As chat:attach reports its own problems: a result the chat shows, not a thrown error.
      return { ok: false, error: (e as Error).message };
    }
    return radioPeers.invoke(target, channel, [args[0], files]);
  }
  return radioPeers.invoke(target, channel, args);
}
/** Attachments by their bytes, read here, for a peer (a path on this machine means nothing there). */
const ATTACH_MAX = 25 * 1024 * 1024;
function filesAsBytes(files: AttachmentInput[]): AttachmentInput[] {
  return (files ?? []).map((f) => {
    if (f.data || !f.path) return f;
    if (!existsSync(f.path) || !statSync(f.path).isFile()) throw new Error(`${f.name} is not a file.`);
    if (statSync(f.path).size > ATTACH_MAX) throw new Error(`${f.name} is too big to send to a peer (at most 25 MB).`);
    return { name: f.name, data: new Uint8Array(readFileSync(f.path)) };
  });
}
/** A peer's call: the channel's own handler, run here (never sent on to another peer). */
function dispatchRemote(channel: string, args: unknown[]): Promise<unknown> {
  // Remote calls are gated here (allow-list + zod schema, core/remote-guard.ts); the window's own ipcMain calls are trusted and not checked.
  return dispatchGuarded(handlers, channel, args);
}

/** A wish waiting for the user, as the remote page shows it (its feature only while live). */
function waitingWishOf(r: WishRun): RemoteWaitingWish {
  const f = r.featureId ? featureById(r.featureId) : undefined;
  return {
    key: r.key,
    repo: r.repo,
    number: r.number,
    title: r.title,
    url: r.url,
    ...(f && !f.archived ? { featureId: f.id } : {}),
    ...(r.note ? { note: r.note } : {}),
    ...(r.questions?.length ? { questions: r.questions } : {}),
    ...(r.stage === "pr" && r.riskNoted && r.waitingFor ? { holds: r.waitingFor } : {}),
    ...(r.stage === "pr" && r.riskNoted && r.verified?.risk === r.riskNoted && (r.riskNoted === "medium" || r.shadowHeld) && !r.acceptedRisk ? { canAcceptRisk: true } : {}),
    ...(r.verified?.riskReason ? { riskReason: r.verified.riskReason } : {}),
    ...(r.verified ? { risk: rubricLine(r.verified.rubric, r.verified.risk) } : {}),
    ...(usageText(r.usage) ? { cost: usageText(r.usage) } : {}),
  };
}
/** A live feature's repos as its header's PR buttons see them (shared/github.ts), from its overview. */
const prReposOf = (f: Feature, ov: FeatureOverview) =>
  f.repos.map((r) => {
    const o = ov.repos.find((x) => x.name === r.name);
    return { name: r.name, pr: o?.pr, ...(o?.local ? { local: o.local } : {}), ...(o?.reported?.status ? { reported: o.reported.status } : {}) };
  });
const liveFeature = (id: string) => {
  const f = featureById(id);
  if (!f || f.archived) throw new Error("Unknown feature.");
  return f;
};
/**
 * Before PRs are opened for these repos without the window (autopilot, the phone): their Jira
 * subtasks, which are made only now. A subtask that cannot be made is logged; the PR uses the task.
 */
async function subtasksBeforePrs(f: Feature, names: string[]): Promise<void> {
  const r = await features.subtasksForPrs(f.id, names);
  const lines = r.ok
    ? [...r.value.created.map((k) => `Jira subtask ${k} created for its PR.`), ...r.value.refused.map((x) => `${x.repo}: no Jira subtask, ${x.why}.`)]
    : [`no Jira subtasks for ${names.join(", ")}: ${r.error}.`];
  if (lines.length) appendLog(f.folder, { from: "superconductor", text: lines.join(" ") });
}

/**
 * The phone's "Create PRs": the desktop's message to the feature's chat, with the Jira keys the feature has
 * (its subtasks made first by subtasksBeforePrs). The phone does not create a Jira task.
 */
function phonePrsMessage(f: Feature, names: string[], draft: boolean): string {
  f = featureById(f.id) ?? f;
  const own = forLine(localConfig, f.line);
  const jira = features.jiraOf(f.id);
  const key = (repo: string) => jira.subtasks[repo] ?? jira.task;
  const repos = f.repos.filter((r) => names.includes(r.name));
  if (own.jira?.level === "required" && own.jira.site && repos.some((r) => !key(r.name)))
    throw new Error("Jira is required and not every repo has its issue yet: create the PRs on the desktop, which creates them first.");
  return createPrsMessage(
    repos.map((r) => ({ repo: r.name, branch: r.branch, baseRef: r.baseRef, ...(key(r.name) ? { jiraKey: key(r.name) } : {}) })),
    draft,
    own.prInstructions,
  );
}
/** Create PRs without the window (the phone's button, an approved automation run): the feature's chat is asked to open them. */
async function createPrsNow(id: string, draft: boolean): Promise<void> {
  const f = liveFeature(id);
  goOn(f.id);
  const names = prsToCreate(prReposOf(f, await overviewOf(id)));
  if (!names) throw new Error("There are no PRs to create now.");
  await subtasksBeforePrs(f, names);
  const c = centralChat(f.id) ?? orCreate(() => chats.create(f.id));
  if (!c) throw new Error("Could not start the feature's chat.");
  const r = chats.send(c.id, phonePrsMessage(f, names, draft));
  if (!r.ok) throw new Error(r.error);
}
/** A chat of the feature is at work. */
const featureWorking = (featureId: string) => store.get().chats.some((c) => c.featureId === featureId && chats.state(c.id).running);
/** The feature header's actions for the phone (core/remote.ts), decided as the desktop decides them. */
const phoneFeatures: RemoteFeatureActions = {
  state: async (id) => {
    const f = featureById(id);
    if (!f || f.archived) return undefined;
    const ov = await overviewOf(id);
    const repos = prReposOf(f, ov);
    const merge = allCanMerge(repos);
    return {
      id,
      // The phone shows it in words: CI's progress joins them.
      ...(f.autopilot
        ? { autopilot: { since: f.autopilot.since, ...(f.autopilot.waitingFor ? { waitingFor: f.autopilot.waitingFor + (f.autopilot.ci ? ` (${f.autopilot.ci.done}/${f.autopilot.ci.total} checks done)` : "") } : {}) } }
        : {}),
      canAutopilot: featureAutopilotAllowed(f.repos, localConfig.repos, localConfig.lines, f.line, localConfig.autopilotCustomers),
      prs: ov.repos.flatMap((r) => {
        const pr = r.pr;
        if (!pr) return [];
        const open = pr.state === "OPEN" || pr.state === "DRAFT";
        const copilot = !open ? undefined : copilotPending(pr) ? ("pending" as const) : copilotWanted(pr) ? ("wanted" as const) : undefined;
        // Fix this, per failing check and per open thread (not dismissed ones; others' only once blessed).
        const fix = open
          ? {
              failed: pr.checks.failed.map((c) => ({ name: c.name })),
              threads: pr.threads
                .filter((t) => threadTrust(t) !== "dismissed")
                .map((t) => ({ url: t.url, path: t.path, ...(t.line ? { line: t.line } : {}), author: t.author, sendable: sendableThread(t) })),
            }
          : { failed: [], threads: [] };
        return [{ repo: r.name, number: pr.number, state: pr.state, url: pr.url, checks: pr.checks.state, ...(copilot ? { copilot } : {}), ...fix }];
      }),
      ...(ov.repos.some((r) => r.pr && fightOffered(r.pr, f)) ? { fight: true } : {}),
      create: f.autopilot ? null : prsToCreate(repos),
      takeOff: f.autopilot || prsToCreate(repos) ? null : autopilotStage(repos, featureWorking(f.id)),
      merge: merge && merge.map((n) => {
        const pr = repos.find((r) => r.name === n)!.pr!;
        return { repo: n, pr: pr.number, method: pickMergeMethod(null, pr.mergeMethods) };
      }),
      merged: ov.repos.length > 0 && ov.repos.every((r) => r.pr?.state === "MERGED"),
      bless: ov.repos.flatMap((r) => (r.pr ? awaitingBless(r.pr).map((b) => ({ ...b, repo: r.name, pr: r.pr!.number })) : [])),
    };
  },
  bless: (id, url, hash, decision) => attempt(() => blessComment(id, url, hash, decision)),
  // Saved in its hall's store: open pages hear of it from the store's change (notifyRemote).
  mute: (id, on) =>
    attempt(() => {
      const r = features.setOffstageMuted(liveFeature(id).id, on);
      if (!r.ok) throw new Error(r.error);
    }),
  autopilot: (id, on) =>
    attempt(async () => {
      const f = liveFeature(id);
      if (!on) {
        const r = stopAutopilot(id);
        if (!r.ok) throw new Error(r.error);
        return;
      }
      if (f.autopilot) return;
      const repos = prReposOf(f, await overviewOf(id));
      const names = prsToCreate(repos);
      if (!names && !autopilotStage(repos, featureWorking(f.id))) throw new Error("Nothing left for autopilot to take on: no work, and no open PRs.");
      if (names) await subtasksBeforePrs(f, names);
      const r = startAutopilot(id, names ? phonePrsMessage(f, names, false) : undefined);
      if (!r.ok) throw new Error(r.error);
    }),
  createPrs: (id, draft) => attempt(() => createPrsNow(id, draft)),
  merge: (id) =>
    attempt(async () => {
      const f = liveFeature(id);
      // Never on cached PRs: looked at afresh, as autopilot does.
      const repos = prReposOf(f, await overviewOf(id, true));
      const names = allCanMerge(repos);
      if (!names) throw new Error("Not every PR still to merge is cleared (checks, reviews, conflicts).");
      const done: string[] = [];
      try {
        for (const n of names) {
          const pr = repos.find((r) => r.name === n)!.pr!;
          const method = pickMergeMethod(null, pr.mergeMethods);
          await github.merge(f.repos.find((r) => r.name === n)!.path, pr.number, method);
          done.push(`${n} #${pr.number}`);
        }
      } catch (e) {
        throw new Error(`${done.length ? `Merged ${done.join(", ")}, but ` : ""}${(e as Error).message.split("\n")[0]}`);
      } finally {
        prDetails.forget();
      }
      return `Merged ${done.join(", ")}.`;
    }),
  retirePlan: (id) =>
    attempt(async () => {
      const f = liveFeature(id);
      const p = await retirePlan(f, { github, archiveRoot: forLine(localConfig, f.line).archiveRoot });
      return {
        archiveTo: p.archiveTo,
        closing: p.repos.flatMap((r) => (r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") ? [{ repo: r.repo, pr: r.pr.number }] : [])),
        losing: p.repos.filter((r) => r.uncommitted || r.unpushed).map((r) => ({ repo: r.repo, uncommitted: r.uncommitted, unpushed: r.unpushed })),
      };
    }),
  fight: (id) =>
    attempt(async () => {
      const f = liveFeature(id);
      if (f.autopilot) throw new Error(f.autopilot.goal === "review" ? "A fight is already on." : "Autopilot is on: it already takes the PRs on.");
      const ov = await overviewOf(id);
      if (!ov.repos.some((r) => r.pr && fightOffered(r.pr, f))) throw new Error("Nothing to fight: no open PR has Copilot's comments to answer.");
      const r = startAutopilot(id, undefined, { fight: true });
      if (!r.ok) throw new Error(r.error);
    }),
  copilot: (id, repo) =>
    attempt(async () => {
      const f = liveFeature(id);
      if (!f.repos.some((r) => r.name === repo)) throw new Error(`${repo} is not in this feature.`);
      const { requested, skipped, failed } = await askCopilot(id, repo);
      if (failed.length) throw new Error(failed.map((x) => `${x.repo}: ${x.error}`).join("\n"));
      if (!requested.length) throw new Error(`Not asked: ${skipped.map((x) => x.why).join(", ") || "no PR"}.`);
      return `Copilot was asked to review ${repo}'s PR.`;
    }),
  fixCheck: (id, repo, name) =>
    attempt(async () => {
      await fixCheck(id, repo, fixChatOf(id, repo).id, name);
      return `Sent "${name}" to ${repo}'s chat.`;
    }),
  fixThread: (id, repo, url) =>
    attempt(async () => {
      await sendPrThreads(id, repo, fixChatOf(id, repo).id, [url]);
      return `Sent the comment to ${repo}'s chat.`;
    }),
  retire: (id, mode) =>
    attempt(async () => {
      const f = liveFeature(id);
      const out = await retireFeature(id, mode);
      const what = mode === "archive" ? `Archived ${nameLabel(f.name)}` : `Deleted ${nameLabel(f.name)}`;
      const prs = out.closedPrs.length ? `, closed PR ${out.closedPrs.map((n) => `#${n}`).join(", ")}` : "";
      return `${what}${prs}.${out.warnings.length ? `\n${out.warnings.join("\n")}` : ""}`;
    }),
};
// Remote access (see core/remote.ts): started and stopped with the config.
const instanceLabel = `Superconductor on ${hostname().replace(/\.local$/, "")}`;
const shownHalls = () => allHalls(readHalls(hallsPath), settings).filter((h) => store.has(h.id)).map((h) => ({ id: h.id, name: h.name }));
const remote = new RemoteServer({
  dataDir,
  look: () => look,
  setLook: (l) => setLookFromRemote(l.scheme, l.theme),
  notesRoot: () => linerNotesRoot(),
  // The window's own built UI, served as Offstage's phone and desktop layouts (absent until built).
  deskRoot: () => {
    const dir = join(import.meta.dirname, "../renderer");
    return existsSync(join(dir, "index.html")) ? dir : undefined;
  },
  label: instanceLabel,
  features: phoneFeatures,
  station: () => radioStation(),
  invoke: (channel, args) => dispatchRemote(channel, args),
  // Offstage drives the other instances on the radio station: their own pages, forwarded over the radio.
  peers: {
    list: () => (radioStation() ? radioPeers.peers().map((p) => ({ id: p.id, label: p.label ?? p.name, state: p.state })) : []),
    page: (id, req) => radioPeers.page(id, req),
    invoke: (id, ch, args) => radioPeers.invoke(id, ch, args),
    follow: (id, onBatch, onLost) => radioPeers.follow(id, onBatch, onLost),
  },
  overview: (hallId) => {
    // Coda runs work in the background: never listed. The page shows the hall it picked (every hall runs at
    // once), else the one the desktop shows; picking one there never changes the desktop's.
    const hall = hallId && store.has(hallId) ? hallId : store.active;
    const shown = store.of(hall);
    const cfg = hall === store.active ? localConfig : configOf(hall);
    const live = shown.features.filter((f) => !f.archived && !f.codaFor && !f.auditionFor);
    const locals = (cfg.localLlms ?? []).map((l) => ({ id: l.id, name: l.name }));
    const acps = (cfg.acpAgents ?? []).map((a) => ({ id: a.id, name: a.name }));
    const wishesTab = anyAutoHandled(cfg.repos, cfg.lines);
    // What each chat waits for (shared/attention.ts, the same as the window's): the question it asks, else working or nothing.
    const chatLines = new Map(
      shown.chats.map((c) => {
        const st = chats.state(c.id);
        return [c.id, chatAttention({ running: st.running, unread: false, ...(st.waiting ? { ask: waitingAsk(c.id)?.short ?? "a question or permission request" } : {}) })] as const;
      }),
    );
    // Features muted in Offstage: only its Muted section lists them (remote.ts withoutMuted).
    return withoutMuted({
      features: live.map((f) => ({
        id: f.id,
        name: nameLabel(f.name),
        ...(f.offstageMuted ? { muted: true } : {}),
        ...(f.title ? { title: f.title } : {}),
        ...(f.jiraTask ? { task: f.jiraTask.key } : {}),
        ...(f.autopilot ? { autopilot: true } : {}),
        ...(f.autopilot?.blessing ? { blessing: f.autopilot.blessing } : {}),
        ...featureLineOf(f.id, f.autopilot?.blessing, shown.chats, chatLines),
        ...costOf(f.id, shown.chats),
        status: statusOf(f),
        ...(lastPrs.has(f.id) ? { prs: lastPrs.get(f.id) } : {}),
        // Its tab as the window lists it: the page does not repeat the rule.
        ...remotePane(f, wishesTab),
      })),
      wishesTab,
      // The sidebar's folders, as the desktop shows them (the page only reads them): Music's features only,
      // since standalone chats and wish features (with a Wishes tab) are listed in their own tabs.
      tree: normalizeSidebar(shown.sidebar, live.filter((f) => paneOf(f, wishesTab) === "features")),
      chats: shown.chats.filter((c) => live.some((f) => f.id === c.featureId))
        .map((c) => {
          const st = chats.state(c.id);
          const waitingFor = chatLines.get(c.id)?.waitingFor;
          return { id: c.id, featureId: c.featureId, title: c.title, ...(c.repo ? { repo: c.repo } : {}), agent: agentShortName(c.agent, locals, acps), running: st.running, waiting: st.waiting, ...(waitingFor ? { waitingFor } : {}) };
        }),
      // Waiting for you: with a question, or to merge a PR the verifier called riskier than this orchestra merges by itself.
      wishes: (store.get().wishRuns ?? []).filter((r) => isHeld(r) && (r.stage === "needs-human" || (r.stage === "pr" && r.riskNoted))).map(waitingWishOf),
      halls: shownHalls(),
      hall,
    });
  },
  // The phone layout's hall, as the window would have it: its state, and its chats that work or wait (a chat left
  // waiting by a restart too, as `overview` says).
  state: (hallId) => {
    const hall = hallId && store.has(hallId) ? hallId : store.active;
    const own = store.of(hall);
    // An audition's chat is shown beside its draft whichever hall it was started in (the lists never show it).
    const hosts = auditionHosts().filter((f) => store.hallOf(f.id) !== hall);
    const hostIds = new Set(hosts.map((f) => f.id));
    const state = hosts.length ? { ...own, features: [...own.features, ...hosts], chats: [...own.chats, ...store.get().chats.filter((c) => hostIds.has(c.featureId))] } : own;
    return {
      hall,
      halls: shownHalls(),
      state,
      activity: state.chats.flatMap((c) => {
        const st = chats.state(c.id);
        return st.running || st.waiting ? [{ chatId: c.id, running: st.running, waiting: st.waiting ? openAskIds(c.id) : [] }] : [];
      }),
    };
  },
  // The Auditions view on the phone: the desktop's own functions (and their checks), nothing of its own.
  auditions: {
    overview: (force) => auditionsOverview(force),
    start: (repo, number) => startAuditionNow(repo, number),
    edit: (id, patch) => editAudition(id, patch),
    post: (id) => postAudition(id, "you"),
    discard: (id) => discardAudition(id),
    postpone: async (slug, number, days) => postponeAudition(slug, number, days),
    chat: (chatId) => auditionHosts().some((f) => auditionChat(f.id)?.id === chatId),
  },
  todos: {
    get: () => todoList.get(),
    update: (fn) => {
      const l = todoList.update(fn);
      // The window's Todo view loads it again, as it does nothing else on its own.
      toWindow("todolist:changed");
      notifyRemote();
      return l;
    },
  },
  waitingWish: async (key) => {
    const w = await supervisor.waitingWish(key);
    return w && { wish: waitingWishOf(w.run), answers: w.answers };
  },
  answerWish: (key, answers, fullyAnswered) => {
    goOnWish(key);
    return supervisor.answer(key, answers, fullyAnswered, "the remote page");
  },
  acceptWishRisk: async (key) => {
    goOnWish(key);
    const r = await supervisor.acceptRisk(key, "you (Offstage)");
    void supervisor.tick();
    return r;
  },
  view: (chatId) => chats.events(chatId).reduce(applyEvent, emptyView()),
  send: (chatId, text) => chats.send(chatId, text, "you"),
  answerPermission: (chatId, id, answer) => answerPermission(chatId, id, answer),
  answerQuestion: (chatId, id, answers) => answerQuestion(chatId, id, answers),
  interrupt: (chatId) => chats.interrupt(chatId),
  // Same rule as the desktop Add-a-wish dialog without "Show all repos": GitHub, not left out, orchestra works wishes unsupervised.
  wishRepos: async () => listedWishRepos(localConfig.repos, localConfig.lines, await wishOnGitHub()),
  wishAgents: async () => {
    const choices = agentChoices((localConfig.localLlms ?? []).map((l) => ({ id: l.id, name: l.name })), (localConfig.acpAgents ?? []).map((a) => ({ id: a.id, name: a.name })));
    const models = await Promise.all(choices.map((c) => chats.models(c.value).catch(() => [])));
    return { agents: choices.map((c, i) => ({ ...c, models: models[i].map((m) => ({ value: m.value, label: m.label })) })) };
  },
  newChat: (hall) => {
    // In the hall the phone shows (its own pick), so it can open the chat; unknown: the desktop's.
    const r = createStandalone(undefined, hall && store.has(hall) ? hall : undefined);
    if (!r.ok) return r;
    const chat = store.get().chats.find((c) => c.featureId === r.value.id);
    return chat ? { ok: true, value: { chatId: chat.id } } : { ok: false, error: "The chat was not made." };
  },
  featureRepos: () => localConfig.repos.map((r) => ({ name: r.name, ...(r.label ? { label: r.label } : {}), ...(r.line ? { line: r.line } : {}) })),
  newFeature: async ({ repos, text, size, hall }) => {
    // In the hall the phone shows (its own pick); unknown: the desktop's.
    const r = await createFeature({ repos, ...(text ? { text } : {}), ...(size ? { size } : {}), ...(hall && store.has(hall) ? { hall } : {}) });
    return r.ok ? { ok: true, value: { featureId: r.value.id } } : r;
  },
  wishMe,
  wishList: () => listWishes(),
  takeOverWish: (repo, number, carrier) => takeOverWish(repo, number, carrier),
  releaseWish: (key) => releaseWish(key),
  addWish: (repo, title, body, agents, needs) =>
    addWish(repo, title, body, agents, needs).then(
      (value) => ({ ok: true, value }),
      (e: Error) => ({ ok: false, error: e.message }),
    ),
  // The app's own update from a phone (see startUpdate): GitHub is asked at most once a minute for the pages.
  update: {
    info: async (fetch) => {
      const ask = fetch && Date.now() - lastPageFetch > 60_000;
      if (ask) lastPageFetch = Date.now();
      return checkForUpdate(app.getAppPath(), ask, await runningCommit);
    },
    start: () => {
      startUpdate().catch(() => {
        // Kept in updateRun (failed, with the error): the page shows it.
      });
      return updateRun;
    },
    status: () => updateRun ?? null,
  },
});
// At the desk: input within AT_DESK_SECONDS. Where the OS gives no idle time (Electron reads 0 then, as on Linux without
// an idle source) it never counts, or the pager would be held for good: only once the idle time has been seen to run.
let idleRuns = false;
const atDesk = (): boolean => {
  const idle = powerMonitor.getSystemIdleTime();
  idleRuns ||= idle > 0;
  return idleRuns && idle < AT_DESK_SECONDS;
};
// Made before anything that tells it of changes (notifyRemote): see core/pager.ts.
const pager = new Pager({
  url: () => localConfig.radio?.pagerUrl,
  station: radioStation,
  instance: () => ({ id: pagerInstanceId(dataDir), label: instanceLabel, url: remote.url ?? null }),
  // Held in quiet hours, and while the desktop is in use: the phone gets nothing new meanwhile (see Pager.send).
  hold: () => inQuietHours(localConfig.quietHours, new Date()) || atDesk(),
  waiting: () => {
    // A snoozed feature's questions wait with it.
    const live = store.get().features.filter((f) => !f.archived && !snoozedNow(f.snooze, Date.now()));
    return store.get().chats.flatMap((c) => {
      const f = live.find((x) => x.id === c.featureId);
      if (!f || !chats.state(c.id).waiting) return [];
      const ask = waitingOn(c.id);
      return ask ? [{ chat: c.id, feature: f.title ? `${nameLabel(f.name)} · ${f.title}` : nameLabel(f.name), title: c.repo ? `${c.repo} · ${c.title}` : c.title, ask }] : [];
    });
  },
});
if (stateOk) pager.start();
let lastPageFetch = 0;
let remoteError: string | undefined;
let remoteNotify: ReturnType<typeof setTimeout> | undefined;
const notifyRemote = (chatId?: string) => {
  pager.changed();
  // Streaming text comes many times a second: open pages fetch at most every 400 ms.
  if (remoteNotify) return;
  remoteNotify = setTimeout(() => {
    remoteNotify = undefined;
    remote.notify(chatId ? { chatId } : {});
  }, 400);
};
store.subscribe(() => {
  notifyRemote();
  publishRemote({ kind: "state" });
});
/** The Auditions view changed: open pages read it again (an Auditions tab, an audition's page, the tab's count). */
function remoteAuditionsChanged(): void {
  remote.notify({ auditions: true });
}
/** An event for the peers that follow this instance (see RemoteServer.publish). */
function publishRemote(ev: unknown): void {
  remote.publish(ev);
}
/**
 * A notice for the window (the Todo list changed, autopilot's news…) that the desktop layout in a browser (Offstage
 * on a tablet, renderer/src/webapi.ts) hears too, through the same feed, so its views refresh as the window's do.
 */
function toWindow(channel: string, ...args: unknown[]): void {
  win?.webContents.send(channel, ...args);
  publishRemote({ kind: "window", channel, args });
  // The Automations inbox lists the auditions that are ready and the repos out of tune too.
  if (channel === "auditions:changed" || channel === "tuning:changed") automationsChanged();
}
// Ether (core/ether.ts): this instance's key, made the first time it is needed; the relay is the one set in
// `remote.etherUrl` (your own deploy of ether/: https, or http on this machine under `wrangler dev`). There is no default.
let etherIdentityMemo: EtherIdentity | undefined;
let etherIdentityLoading: Promise<EtherIdentity> | undefined;
/** The key, read (or made) once the keychain is: a key not read yet must never be taken for an unreadable one. */
const etherIdentity = (): Promise<EtherIdentity> =>
  (etherIdentityLoading ??= keychainReady
    .then(() => loadIdentity(dataDir, codec))
    .then(
      (id) => (etherIdentityMemo = id),
      (e: unknown) => {
        etherIdentityLoading = undefined;
        throw e;
      },
    ));
const etherRelay = (): string | null => (localConfig.remote?.etherUrl ? parseRelayUrl(localConfig.remote.etherUrl) : null);
/** This instance's ether address, while remote access runs on ether (the radio never dials it). */
const ownEtherUrl = (): string | undefined => (localConfig.remote?.enabled && localConfig.remote.bind === "ether" && remote.url ? remote.url : undefined);
async function applyRemote(): Promise<void> {
  const r = localConfig.remote;
  remoteError = undefined;
  // On ether the address is shown even while off (remoteStatus): the key is read (or made) first.
  if (r?.bind === "ether" && etherRelay()) await etherIdentity().catch(() => undefined);
  if (!r?.enabled) return remote.stop();
  try {
    if (r.bind === "ether") {
      const relay = etherRelay();
      if (!relay)
        throw new Error(
          localConfig.remote?.etherUrl
            ? "The relay address must be https:// (or http:// on this machine)."
            : "Set the relay's address first: deploy your own ether (ether/README.md) and enter its URL.",
        );
      await remote.start("ether", 0, undefined, { relay, identity: await etherIdentity() });
    } else await remote.start(r.bind ?? "tailscale", r.port ?? 7744);
  } catch (e) {
    remoteError = (e as Error).message;
  }
}
if (stateOk) void applyRemote();
const remoteStatus = (): RemoteStatus => {
  const relay = etherRelay();
  // The ether address is shown once a key is read (applyRemote reads it while on ether): looking at the settings makes none.
  const ether = relay && etherIdentityMemo ? etherUrl(relay, etherIdentityMemo.channel) : undefined;
  return {
    enabled: Boolean(localConfig.remote?.enabled),
    bind: localConfig.remote?.bind ?? "tailscale",
    open: remote.open,
    ...(remote.url ? { url: remote.url } : {}),
    ...(remoteError ? { error: remoteError } : {}),
    addresses: { ...remoteAddresses(), ...(ether ? { ether } : {}) },
    ...(remote.etherStatus ? { ether: remote.etherStatus } : {}),
    ...(localConfig.remote?.etherUrl ? { etherUrl: localConfig.remote.etherUrl } : {}),
    devices: remote.devices().map(({ hash: _h, ...d }) => d),
  };
};
handle("remote:status", () => remoteStatus());
// On or off from the sidebar's switch (or Configure's), saved at once.
handle("remote:setEnabled", async (_e, enabled: boolean) => {
  const c = readLocalConfig(configDir);
  saveLocalConfig(configDir, { ...c, remote: { ...c.remote, enabled: enabled || undefined } });
  reloadConfig();
  features.setConfig(localConfig);
  await applyRemote();
  return remoteStatus();
});
handle("remote:pair", () => remote.newPairingCode());
// QR codes for the phone: the page's address, or (pairing) the address with a one-time code that pairs
// on opening. The code rides in the #fragment, which browsers never send to a server.
const qrOf = (link: string) => QRCode.toDataURL(link, { margin: 1, width: 240, errorCorrectionLevel: "M" });
handle("remote:qr", async () => (remote.url ? { link: remote.url, qr: await qrOf(remote.url) } : null));
handle("remote:pairQr", async () => {
  if (!remote.url) return null;
  const p = remote.newPairingCode();
  const link = `${remote.url}#pair=${p.code}`;
  return { ...p, link, qr: await qrOf(link) };
});
handle("remote:revoke", (_e, id: string) => remote.revoke(id));

// Radio station (see core/radio.ts): the name is kept encrypted in the config and never leaves this machine
// but as a handshake proof. Peers: the tailnet's, and addresses typed in (core/radio-peers.ts).
let radioNameMemo: { stored: string; name: string } | undefined;
/** The stored name, read (sealed like other secrets); null when it cannot be read here (another keychain, or not ready yet). */
function storedStation(): string | null | undefined {
  const s = localConfig.radio?.station;
  if (!s) return undefined;
  const key = JSON.stringify(s);
  if (radioNameMemo?.stored !== key) {
    try {
      // A bare string is an early build's: encrypted without the { enc } wrapper.
      radioNameMemo = { stored: key, name: normalizeStation(typeof s === "string" ? codec.decrypt(s) : unseal(s, codec)) };
    } catch (e) {
      appLog.debug("main.radioName.decrypt", "failed (ignored)", e);
      return null;
    }
  }
  return radioNameMemo.name || undefined;
}
/** The normalized station in use: only when radio is on and a readable name is set; undefined otherwise. */
function radioStation(): string | undefined {
  if (!localConfig.radio?.enabled) return undefined;
  return storedStation() ?? undefined;
}
/** The station's scalars are computed now (scrypt, ~0.1 s): a probe must not take longer when a station is set. */
function warmStation(): void {
  const s = radioStation();
  if (s) stationScalars(s);
}
const radioPeers = new RadioPeers({
  station: radioStation,
  port: () => localConfig.remote?.port ?? 7744,
  self: () => remoteAddresses().tailscale,
  selfUrl: ownEtherUrl,
  label: () => instanceLabel,
  manual: () => localConfig.radio?.peers ?? [],
});
if (stateOk) radioPeers.start();
const radioStatus = (): RadioStatus => {
  const r = localConfig.radio;
  const stored = storedStation();
  return {
    enabled: Boolean(r?.enabled),
    hasStation: Boolean(r?.station),
    ...(stored === null && app.isReady() ? { unreadable: true } : {}),
    on: Boolean(radioStation()),
    label: instanceLabel,
    listening: Boolean(remote.url),
    ...(ownEtherUrl() ? { ether: ownEtherUrl() } : {}),
    selected: remoteTarget,
    peers: radioPeers.peers(),
    failures: remote.radio.failures(),
    connections: remote.radio.connections(),
    ...(radioPeers.problem ? { tailnetError: radioPeers.problem } : {}),
    ...(r?.pagerUrl ? { pager: { url: r.pagerUrl, ...pager.status } } : {}),
  };
};
/** Saves the radio settings (the config is read again, so nothing else in it changes). */
function saveRadio(change: NonNullable<LocalConfig["radio"]>): void {
  const c = readLocalConfig(configDir);
  saveLocalConfig(configDir, { ...c, radio: { ...c.radio, ...change } });
  reloadConfig();
  features.setConfig(localConfig);
  void radioPeers.tick();
}
// The pager (core/pager.ts): what this instance waits for you on, sent to an address of your choosing while the radio is on.
/** A feature's state and "waiting for" for the phone: its chats' and its repos' last known (shared/attention.ts). */
function featureLineOf(featureId: string, blessing: number | undefined, all: Chat[], chatLines: Map<string, AttentionLine>) {
  const repo = lastRepoAttention.get(featureId);
  const line = featureAttention({
    chats: [...all.filter((c) => c.featureId === featureId).flatMap((c) => chatLines.get(c.id) ?? []), ...(repo ? [repo] : [])],
    repos: [],
    ...(blessing ? { blessing } : {}),
  });
  return { attention: line.state, ...(line.waitingFor ? { waitingFor: line.waitingFor } : {}) };
}
/** What a chat waits for you on (its newest open question or permission request), or undefined. */
function waitingAsk(chatId: string): Ask | undefined {
  const open = openAsk(chats.events(chatId).reduce(applyEvent, emptyView()).items);
  return open && describeAsk(open);
}
/** The one-line form (the pager, autopilot). */
function waitingOn(chatId: string): string | undefined {
  return waitingAsk(chatId)?.short;
}
handle("radio:setPager", (_e, raw: string) => {
  const text = String(raw ?? "").trim();
  const url = text ? parsePagerUrl(text) : undefined;
  if (text && !url) return { ok: false, error: "That is not a pager address: it must start with https:// (http only to this machine)." };
  saveRadio({ pagerUrl: url ?? undefined });
  pager.reset();
  return { ok: true, value: radioStatus() };
});
handle("radio:status", () => radioStatus());
// The name is kept when `station` is null (the on/off switch alone); "" clears it.
handle("radio:setStation", async (_e, enabled: boolean, station: string | null) => {
  const change: NonNullable<LocalConfig["radio"]> = { enabled: enabled || undefined };
  if (station !== null) {
    const name = normalizeStation(String(station ?? ""));
    if (name) await keychain.prepare([name]);
    change.station = name ? seal(name, codec) : undefined;
  } else {
    change.station = localConfig.radio?.station;
  }
  // Rotation: any change of the radio ends every open channel, here and ours to the peers (they handshake again
  // with the new name), and the window goes back to this instance, whatever it was looking at.
  if (remoteTarget) selectPeerEnd();
  saveRadio(change);
  warmStation();
  remote.resetRadio();
  radioPeers.reset();
  pager.reset();
  void radioPeers.tick();
  return radioStatus();
});
handle("radio:addPeer", (_e, address: string) => {
  const raw = String(address ?? "").trim();
  const list = localConfig.radio?.peers ?? [];
  if (/^[a-z]+:\/\//i.test(raw)) {
    const url = parseEtherAddress(raw);
    if (!url) return { ok: false, error: "That is not an ether address: paste the other instance's https://…/c/<channel>/ address (Configure → System → Remote access)." };
    if (url === ownEtherUrl()) return { ok: false, error: "That is this instance's own ether address." };
    if (!list.some((x) => "url" in x && x.url === url)) saveRadio({ peers: [...list, { url }] });
    return { ok: true, value: radioStatus() };
  }
  const p = parsePeerAddress(raw);
  if (!p) return { ok: false, error: "That is not an address: type a Tailscale name or IP (optionally with :port), or another instance's ether address (https://…/c/<channel>/)." };
  if (!list.some((x) => "address" in x && x.address === p.address && (x.port ?? 0) === (p.port ?? 0))) saveRadio({ peers: [...list, p] });
  return { ok: true, value: radioStatus() };
});
handle("radio:removePeer", (_e, id: string) => {
  const port = localConfig.remote?.port ?? 7744;
  saveRadio({ peers: (localConfig.radio?.peers ?? []).filter((p) => ("url" in p ? p.url : `${p.address}:${p.port ?? port}`) !== id) });
  return radioStatus();
});
// The window's view of a peer: while one is selected, every channel call goes to it (routed), its events come
// back as remote:chat / remote:state, and the window's own events are not shown (preload filters by mode).
let stopFollowing: (() => void) | undefined;
async function sendRemoteState(peer: string): Promise<void> {
  try {
    const s = await radioPeers.invoke(peer, "state:get", []);
    if (remoteTarget === peer) win?.webContents.send("remote:state", s);
  } catch (e) {
    appLog.debug("main.sendRemoteState", "failed (ignored)", e);
    // The peer is unreachable for now: the follow loop tries again.
  }
}
/** Back to this instance: the window's calls and events are its own again. */
function selectPeerEnd(): void {
  stopFollowing?.();
  stopFollowing = undefined;
  remoteTarget = null;
  win?.webContents.send("remote:mode", false);
  win?.webContents.send("state:changed", shownState());
}
handle("radio:peerLook", async () => {
  const peer = remoteTarget;
  if (!peer) return null;
  try {
    const o = await radioPeers.overview(peer);
    const l = o.look as { scheme?: unknown; theme?: unknown } | undefined;
    // An older peer does not tell its look: the window keeps its own.
    return l && typeof l === "object" ? cleanLook(l.scheme, l.theme) : null;
  } catch (e) {
    appLog.debug("main.peerLook", "failed (ignored)", e);
    return null;
  }
});
handle("radio:select", async (_e, peer: string | null) => {
  if (!peer) {
    selectPeerEnd();
    return radioStatus();
  }
  // Checked first: a peer that cannot be shown leaves the window following the one it shows.
  if (!radioPeers.peers().some((p) => p.id === peer && p.state === "live")) throw new Error("That peer is not on this radio station right now.");
  stopFollowing?.();
  stopFollowing = undefined;
  remoteTarget = peer;
  win?.webContents.send("remote:mode", true);
  await sendRemoteState(peer);
  stopFollowing = radioPeers.follow(peer, ({ events, reset }) => {
    let state = reset;
    for (const ev of events as { kind?: string; chatId?: string; event?: unknown; line?: unknown }[]) {
      if (ev.kind === "chat" && typeof ev.chatId === "string") win?.webContents.send("remote:chat", ev.chatId, ev.event);
      else if (ev.kind === "state") state = true;
      // The peer's update, as it goes (this window shows the peer's, as it would its own).
      else if (ev.kind === "updateLog" && typeof ev.line === "string") win?.webContents.send("app:updateLog", ev.line);
    }
    if (state) void sendRemoteState(peer);
    // Events were missed (the first poll, a peer's restart, or too many at once): open chats reload theirs.
    if (reset) win?.webContents.send("remote:reset");
  }, (why) => {
    // The peer is lost (another station, version, refusing, or gone): the window goes back to this instance.
    if (remoteTarget !== peer) return;
    selectPeerEnd();
    win?.webContents.send("remote:lost", why);
  });
  return radioStatus();
});

app.whenReady().then(async () => {
  startedAfterUpdate(app.getAppPath());
  // The window waits for the saved secrets to be read (a moment), but not for a keychain that does not answer.
  await Promise.race([keychainReady, new Promise((r) => setTimeout(r, 3_000))]);
  void keychainReady.then(warmStation); // the name is decrypted now that the keychain is read
  // The liner notes' files, for the window's Liner notes screen: the root only, its own file types only.
  protocol.handle("linernotes", (req) => {
    const hit = noteFile(linerNotesRoot(), new URL(req.url).pathname);
    if (!hit) return new Response("Not found.", { status: 404, headers: { "content-type": "text/plain" } });
    return new Response(readFileSync(hit.file), {
      headers: { "content-type": hit.type, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src linernotes: data:", "x-content-type-options": "nosniff" },
    });
  });
  protocol.handle(SPEECH_SCHEME, (req) => speechModels.respond(req.url));
  // Run from a clone, Superconductor is Electron itself: give it its own icon in the Dock.
  if (process.platform === "darwin" && existsSync(APP_ICON)) app.dock?.setIcon(nativeImage.createFromPath(APP_ICON));
  // A corrupt state file: the user decides (restore and relaunch, or quit) before anything opens.
  if (!stateOk) {
    await recoverCorrupt(corruptStates, recoverUi());
    return;
  }
  installMenu(() => win);
  guardPreviewSession(() => sites.allAllowed());
  createWindow();
  if (decks.settings.usb) void deckWindows.setUsb(true);
  // A locked screen: the keys say nothing and do nothing (no such event on Linux). After sleep they are drawn afresh.
  powerMonitor.on("lock-screen", () => decks.lock(true));
  powerMonitor.on("unlock-screen", () => decks.lock(false));
  powerMonitor.on("resume", () => decks.redraw());
  // Coda runs under way when Superconductor quit carry on in the background.
  setTimeout(resumeCodaRuns, 5000);
  setTimeout(resumeAuditions, 5000);
  // Messages queued and hand-overs open when Superconductor quit (each hall's chats/pending.json) carry on.
  setTimeout(restorePending, 5000);
  app.on("activate", () => {
    // By the main window itself: the agents' hidden page browser may be open while it is closed (macOS keeps the app).
    const step = dockActivation(win);
    if (step === "create") createWindow();
    // A background start's hidden window (core/background.ts): clicking the Dock icon shows it.
    else if (step === "show") win?.show();
  });
});

// The Preview tab's <webview> (docs/DECISIONS.md): it attaches only to a page on this machine, without preload or
// Node, in the preview partition; once attached it goes only to pages on this machine or on a site allowed for
// agents (#180, any feature's: the partition is shared), and its links to other sites and popups open in the user's
// browser instead. Its session loads no page or frame anywhere else (guardPreviewSession), however the navigation starts.
app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (e, prefs, params) => {
    if (!guardWebview(prefs as Record<string, unknown>, params as Record<string, unknown>, PREVIEW_PARTITION)) e.preventDefault();
  });
  if (contents.getType() !== "webview") return;
  // Read on every navigation: a site allowed or revoked counts at once.
  const allowed = (url: string) => isAllowedPage(url, sites.allAllowed());
  contents.setWindowOpenHandler(({ url }) => {
    if (allowed(url)) contents.loadURL(url).catch(() => undefined);
    else if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (e, url) => {
    if (allowed(url)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  });
  contents.on("will-redirect", (e, url) => {
    if (!allowed(url)) e.preventDefault();
  });
});

let terminalsClosed = false;
app.on("before-quit", (e) => {
  pageBrowser.destroy();
  watching.stop();
  void copilot.stop();
  // Turns under way are marked cut short; queued messages and open hand-overs are kept for the next start.
  chats.quitAll();
  quotaResumer.stop();
  infoScripts.stop();
  if (terminalsClosed || (!terminals.anyRunning() && !deckWindows.drivesUsb)) return;
  // Let the terminals' processes end first (a ConPTY closing during exit can hang it on Windows), and the Stream Deck
  // show its own logo again, not the features as they last were.
  e.preventDefault();
  terminalsClosed = true;
  void Promise.allSettled([terminals.anyRunning() ? terminals.closeAll() : undefined, deckWindows.dark()]).then(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
