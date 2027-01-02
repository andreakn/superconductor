// This machine's config (superconductor.local.json in the Superconductor checkout,
// gitignored) and each repo's .devtools/config.json.
import { type QuietHours, quietHoursOf } from "../../shared/snooze.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { type Agent, type AgentProfile, DEFAULT_PROFILES } from "../../shared/chat.ts";
import { favouriteYear } from "../../shared/songs.ts";
import type { HallPaths } from "./halls.ts";
import { mainLineFile } from "./mainline.ts";
import { slackDomain } from "../../shared/slack.ts";
import type { AcpAgentConfig, AzureTenant, CommissionsConfig, CommissionsInput, CommissionsView, ConfigInput, ConfigView, JiraConcert, JiraConfig, JiraInput, JiraView, LineSettings, LineView, LocalConfig, LocalLlm, LocalLlmInput, RepoConfig, RepoEntry, Secret, SlackConfig, SlackInput, SpotifyConfig, SpotifyView } from "../../shared/types.ts";

/**
 * Encrypts secrets for the config file (the OS keychain in the app: core/keychain.ts). `prepare` makes
 * encrypt() ready for these secrets (the keychain's API is async); absent, encrypt() is always ready.
 */
export type SecretCodec = { canEncrypt: boolean; encrypt(s: string): string; decrypt(s: string): string; prepare?(plain: string[]): Promise<void> };
export const plainCodec: SecretCodec = { canEncrypt: false, encrypt: (s) => s, decrypt: (s) => s };

/** A sealed secret not read from the keychain yet (just after start): it may well be readable, so not "unreadable". */
export class SecretPending extends Error {
  constructor() {
    super("The keychain is still being read: try again in a moment.");
  }
}
/** Rethrows a SecretPending as it is; any other error becomes `unreadable`. */
const unreadableUnlessPending = (e: unknown, unreadable: string): never => {
  throw e instanceof SecretPending ? e : new Error(unreadable);
};

/** Every sealed secret's ciphertext in a config (or any JSON): each { enc }, and an early build's bare radio station. */
export function sealedSecrets(c: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    for (const [k, x] of Object.entries(v)) {
      if (k === "enc" && typeof x === "string") out.push(x);
      else walk(x);
    }
  };
  walk(c);
  const station = (c as LocalConfig | undefined)?.radio?.station as unknown;
  if (typeof station === "string") out.push(station);
  return out;
}

/**
 * A copy of `json` (the config, or the ether key) with each sealed secret in `map` (old ciphertext → new) replaced:
 * every { enc }, and an early build's bare radio station (where sealedSecrets looks). The input is not changed;
 * when nothing matches, it is returned as it is.
 */
export function resealIn<T>(json: T, map: ReadonlyMap<string, string>): T {
  if (map.size === 0) return json;
  const walk = (v: unknown): unknown => {
    if (!v || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      const a = v.map(walk);
      return a.some((x, i) => x !== v[i]) ? a : v;
    }
    let out: Record<string, unknown> | undefined;
    for (const [k, x] of Object.entries(v)) {
      const y = k === "enc" && typeof x === "string" ? (map.get(x) ?? x) : walk(x);
      if (y !== x) (out ??= { ...v })[k] = y;
    }
    return out ?? v;
  };
  let out = walk(json) as T;
  const station = (out as LocalConfig | undefined)?.radio?.station as unknown;
  const next = typeof station === "string" ? map.get(station) : undefined;
  if (next !== undefined) {
    const c = out as LocalConfig;
    out = { ...c, radio: { ...c.radio, station: next as never } } as T;
  }
  return out;
}

const FILE = "superconductor.local.json";

function readJson<T>(file: string): T {
  if (!existsSync(file)) return {} as T;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${(e as Error).message}`);
  }
}

export type ResolvedLocalConfig = {
  featuresRoot: string;
  /** Where standalone chats go (absent: the features folder). */
  chatsRoot?: string;
  archiveRoot: string;
  /** The liner notes' static site (core/linernotes.ts); absent: liner-notes/ beside the archive folder. */
  linerNotesRoot?: string;
  /** Archived features' notes get a paragraph by the main agent (core/notesummary.ts); absent: off. */
  linerNotesSummary?: true;
  /** Coda's lessons and feedback, per repo (core/coda.ts). */
  codaRoot?: string;
  branchPrefix: string;
  repos: RepoEntry[];
  jira: JiraConfig;
  bashPath?: string;
  shellPath?: string;
  terminalFont?: string;
  prInstructions?: string;
  reviewInstructions?: string;
  monikersFile?: string;
  releaseStages?: LocalConfig["releaseStages"];
  autopilotCustomers?: LocalConfig["autopilotCustomers"];
  openWith?: LocalConfig["openWith"];
  defaultAgent: Agent;
  defaultMode: NonNullable<LocalConfig["defaultMode"]>;
  /** Agents may ask Superconductor to push and open PRs for them (core/agentpush.ts); absent: off. */
  agentPushes?: true;
  /** The agent profiles (the defaults until the user sets their own) and the one New feature picks first. */
  agentProfiles?: AgentProfile[];
  defaultProfile?: string;
  favouriteYear?: number;
  /** Lines' own settings, paths expanded. */
  lines: Record<string, LineSettings>;
  localLlms?: LocalLlm[];
  acpAgents?: AcpAgentConfig[];
  quietHours?: QuietHours;
  remote?: LocalConfig["remote"];
  radio?: LocalConfig["radio"];
  instance?: LocalConfig["instance"];
  spotify?: LocalConfig["spotify"];
  commissions?: LocalConfig["commissions"];
  unsupervisedParallel?: number;
};

/** The settings a feature on `line` works with: the line's own where it has them, else the general ones. */
export type Effective = Pick<ResolvedLocalConfig, "jira" | "featuresRoot" | "archiveRoot" | "branchPrefix" | "prInstructions" | "releaseStages"> & Pick<LineSettings, "jiraStatus">;

export function forLine(c: ResolvedLocalConfig, line?: string): Effective {
  const own = (line && c.lines[line]) || {};
  return {
    jira: own.jira ?? c.jira,
    ...(own.jiraStatus === "manual" ? { jiraStatus: own.jiraStatus } : {}),
    featuresRoot: own.featuresRoot ?? c.featuresRoot,
    archiveRoot: own.archiveRoot ?? c.archiveRoot,
    branchPrefix: own.branchPrefix ?? c.branchPrefix,
    prInstructions: own.prInstructions ?? c.prInstructions,
    releaseStages: own.releaseStages ?? c.releaseStages,
  };
}

/** Every folder features can be in (the general one and the lines'). */
export const featureRoots = (c: ResolvedLocalConfig) => [...new Set([c.featuresRoot, c.chatsRoot ?? c.featuresRoot, ...Object.values(c.lines).flatMap((l) => (l.featuresRoot ? [l.featuresRoot] : []))])];

/** Neutral, like everything else that ends up in repos: branches are pushed for others to see. */
export const DEFAULT_BRANCH_PREFIX = "feature";

export const configFile = (superconductorDir: string) => join(superconductorDir, FILE);
export const configExists = (superconductorDir: string) => existsSync(configFile(superconductorDir));

/** The config as written, without defaults. */
export function readLocalConfig(superconductorDir: string): LocalConfig {
  return readJson<LocalConfig>(configFile(superconductorDir));
}

export function defaultFeaturesRoot(): string {
  return join(homedir(), "superconductor", "features");
}

export function defaultArchiveRoot(): string {
  return join(homedir(), "superconductor", "archive");
}

export function defaultCodaRoot(): string {
  return join(homedir(), "superconductor", "coda");
}

/** Where the liner notes are written: the setting, else liner-notes/ beside the (general) archive folder. */
export const linerNotesRootOf = (c: Pick<ResolvedLocalConfig, "linerNotesRoot" | "archiveRoot">): string => c.linerNotesRoot ?? join(dirname(c.archiveRoot), "liner-notes");

/** The config with defaults filled in. */
export function loadLocalConfig(superconductorDir: string): ResolvedLocalConfig {
  const c = readLocalConfig(superconductorDir);
  return {
    featuresRoot: c.featuresRoot ? expandHome(c.featuresRoot) : defaultFeaturesRoot(),
    chatsRoot: expandHome(c.chatsRoot || c.featuresRoot || defaultFeaturesRoot()),
    archiveRoot: c.archiveRoot ? expandHome(c.archiveRoot) : defaultArchiveRoot(),
    // Beside the archive by default, so a throwaway config with its archive in tmp keeps its notes there too.
    linerNotesRoot: c.linerNotesRoot ? expandHome(c.linerNotesRoot) : join(dirname(c.archiveRoot ? expandHome(c.archiveRoot) : defaultArchiveRoot()), "liner-notes"),
    ...(c.linerNotesSummary === true ? { linerNotesSummary: true } : {}),
    codaRoot: c.codaRoot ? expandHome(c.codaRoot) : defaultCodaRoot(),
    branchPrefix: c.branchPrefix ?? DEFAULT_BRANCH_PREFIX,
    repos: (c.repos ?? []).map((r) => ({ ...r, path: expandHome(r.path) })),
    jira: { level: "off", ...c.jira },
    bashPath: c.bashPath,
    shellPath: c.shellPath,
    terminalFont: c.terminalFont,
    prInstructions: c.prInstructions,
    reviewInstructions: c.reviewInstructions,
    monikersFile: c.monikersFile ? expandHome(c.monikersFile) : undefined,
    releaseStages: c.releaseStages,
    autopilotCustomers: c.autopilotCustomers,
    defaultAgent: c.defaultAgent ?? "claude",
    defaultMode: c.defaultMode ?? "bypassPermissions",
    ...(c.agentPushes === true ? { agentPushes: true } : {}),
    agentProfiles: c.agentProfiles?.length ? c.agentProfiles : DEFAULT_PROFILES,
    defaultProfile: c.defaultProfile,
    openWith: c.openWith,
    favouriteYear: favouriteYear(c.favouriteYear),
    localLlms: c.localLlms ?? [],
    ...(c.acpAgents?.length ? { acpAgents: acpAgentsOf(c.acpAgents) } : {}),
    ...(quietHoursOf(c.quietHours) ? { quietHours: quietHoursOf(c.quietHours) } : {}),
    remote: c.remote,
    radio: c.radio,
    instance: c.instance,
    spotify: c.spotify,
    commissions: c.commissions,
    ...(c.unsupervisedParallel && c.unsupervisedParallel > 0 ? { unsupervisedParallel: Math.floor(c.unsupervisedParallel) } : {}),
    lines: Object.fromEntries(
      Object.entries(c.lines ?? {}).map(([name, l]) => [
        name,
        {
          ...l,
          ...(l.featuresRoot ? { featuresRoot: expandHome(l.featuresRoot) } : {}),
          ...(l.archiveRoot ? { archiveRoot: expandHome(l.archiveRoot) } : {}),
          ...(l.jira ? { jira: { ...l.jira, level: l.jira.level ?? "off" } } : {}),
        },
      ]),
    ),
  };
}

/**
 * The config as the active hall sees it: the hall's folders over the settings' ones. The default hall is
 * the settings' own folders, so nothing changes; another hall also drops the lines' own features and
 * archive folders (they belong to the default hall's way of keeping things).
 */
export function applyHall(c: ResolvedLocalConfig, p: HallPaths): ResolvedLocalConfig {
  if (p.isDefault) return c;
  const lines = Object.fromEntries(Object.entries(c.lines).map(([name, l]) => [name, { ...l, featuresRoot: undefined, archiveRoot: undefined }]));
  return { ...c, featuresRoot: p.featuresRoot, chatsRoot: p.chatsRoot, archiveRoot: p.archiveRoot, codaRoot: p.codaRoot, linerNotesRoot: p.linerNotesRoot, lines };
}

/** What the window may see: never the token itself, and nothing of the radio (it has its own status, without the name). */
export function configView(c: LocalConfig, codec?: SecretCodec): ConfigView {
  const { jira, lines, localLlms, radio: _radio, spotify, commissions, ...rest } = c;
  return {
    ...rest,
    ...(commissions ? { commissions: commissionsView(commissions) } : {}),
    ...(spotify ? { spotify: spotifyView(spotify) } : {}),
    ...(jira ? { jira: jiraView(jira, codec) } : {}),
    ...(lines ? { lines: Object.fromEntries(Object.entries(lines).map(([n, l]) => [n, lineView(l, codec)])) } : {}),
    ...(localLlms ? { localLlms: localLlms.map(({ apiKey, ...l }) => ({ ...l, hasApiKey: Boolean(apiKey) })) } : {}),
  };
}

function jiraView(j: JiraConfig, codec?: SecretCodec): JiraView {
  const { token, ...v } = j;
  return { ...v, hasToken: Boolean(token), ...(tokenReadable(j, codec) ? {} : { tokenUnreadable: true }) };
}

/** An orchestra's settings as the window sees them: no tokens, only whether there are. */
function lineView(l: LineSettings, codec?: SecretCodec): LineView {
  const { jira, slack, ...rest } = l;
  const out: LineView = rest;
  if (jira) out.jira = jiraView(jira, codec);
  if (slack) {
    const { token, ...v } = slack;
    out.slack = { ...v, hasToken: Boolean(token) };
  }
  return out;
}

/** Commissions as the window sees them: who may commission, and only whether there are tokens. */
export function commissionsView(c: CommissionsConfig): CommissionsView {
  const { botToken, appToken, ...v } = c;
  return { ...v, hasBotToken: Boolean(botToken), hasAppToken: Boolean(appToken) };
}

/**
 * Commissions as saved: a new token sealed, an absent one kept, null or "" removes it; member ids trimmed,
 * each once. Nothing left: none.
 */
export function commissionsOf(input: CommissionsInput, stored: CommissionsConfig | undefined, codec: SecretCodec): CommissionsConfig | undefined {
  const token = (t: string | null | undefined, kept: Secret | undefined) => (t === undefined ? kept : t === null || !t.trim() ? undefined : seal(t.trim(), codec));
  const botToken = token(input.botToken, stored?.botToken);
  const appToken = token(input.appToken, stored?.appToken);
  const people = [...new Set((input.people ?? []).map((p) => p.trim()).filter(Boolean))];
  const out: CommissionsConfig = { ...(botToken ? { botToken } : {}), ...(appToken ? { appToken } : {}), ...(people.length ? { people } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** The Commissions tokens, unsealed; one sealed with another app's key reads as missing, with why. */
export function commissionsTokens(c: CommissionsConfig | undefined, codec: SecretCodec): { bot?: string; app?: string; error?: string } {
  const open = (s: Secret | undefined) => {
    if (!s) return undefined;
    try {
      return unseal(s, codec);
    } catch {
      return null;
    }
  };
  const bot = open(c?.botToken);
  const app = open(c?.appToken);
  const unreadable = bot === null || app === null;
  return { ...(bot ? { bot } : {}), ...(app ? { app } : {}), ...(unreadable ? { error: "A saved Commissions token cannot be read here: paste it again in Configure → Slack." } : {}) };
}

/** Spotify as the window sees it: the Client ID and playlist, and only whether there is a login. */
export function spotifyView(s: SpotifyConfig): SpotifyView {
  const { refreshToken, ...v } = s;
  return { ...v, connected: Boolean(refreshToken) };
}

/**
 * The Spotify settings changed (the rest of the config as it is): a Client ID trimmed, a new refresh token
 * sealed, null removes the token or the playlist, absent keeps it.
 */
export function setSpotify(
  stored: LocalConfig,
  patch: { clientId?: string; refreshToken?: string | null; playlistId?: string | null },
  codec: SecretCodec,
): LocalConfig {
  const before = stored.spotify ?? {};
  const clientId = patch.clientId === undefined ? before.clientId : patch.clientId.trim() || undefined;
  const refreshToken = patch.refreshToken === undefined ? before.refreshToken : patch.refreshToken ? seal(patch.refreshToken, codec) : undefined;
  const playlistId = patch.playlistId === undefined ? before.playlistId : patch.playlistId || undefined;
  const spotify: SpotifyConfig = { ...(clientId ? { clientId } : {}), ...(refreshToken ? { refreshToken } : {}), ...(playlistId ? { playlistId } : {}) };
  const { spotify: _old, ...rest } = stored;
  return Object.keys(spotify).length ? { ...rest, spotify } : rest;
}

/** The Spotify refresh token; throws when it was sealed with another keychain. */
export function spotifyRefreshToken(s: SpotifyConfig | undefined, codec: SecretCodec): string | undefined {
  if (!s?.refreshToken) return undefined;
  try {
    return unseal(s.refreshToken, codec);
  } catch (e) {
    return unreadableUnlessPending(e, "The saved Spotify login cannot be read here: click Connect again in Configure → Music & Jira → Spotify.");
  }
}

/** A local LLM source's id: lowercase letters, digits and dashes (it is part of the agent's name). */
export const localLlmId = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The local LLM sources as saved: ids made safe and unique, a new key sealed, no key kept as it was, null or "" removes it. */
/** ACP agents as kept: trimmed, with an id, a name and a command each, ids once, arguments as strings. */
export function acpAgentsOf(list: AcpAgentConfig[]): AcpAgentConfig[] {
  const ids = new Set<string>();
  return list.flatMap((a) => {
    const id = String(a.id ?? "").trim();
    const command = String(a.command ?? "").trim();
    if (!id || !command || ids.has(id)) return [];
    ids.add(id);
    const args = Array.isArray(a.args) ? a.args.map(String).filter((x) => x.length) : [];
    return [{ id, name: String(a.name ?? "").trim() || id, command, ...(args.length ? { args } : {}) }];
  });
}

function localLlmsOf(input: LocalLlmInput[], stored: LocalLlm[] | undefined, codec: SecretCodec): LocalLlm[] {
  const out: LocalLlm[] = [];
  for (const l of input) {
    const id = localLlmId(l.id || l.name);
    const baseUrl = l.baseUrl?.trim().replace(/\/+$/, "");
    if (!id || !baseUrl || out.some((x) => x.id === id)) continue;
    const before = stored?.find((x) => x.id === (l.renamedFrom ?? l.id));
    const key = l.apiKey === undefined ? before?.apiKey : l.apiKey === null || !l.apiKey.trim() ? undefined : seal(l.apiKey.trim(), codec);
    const models = (l.models ?? []).map((m) => m.trim()).filter(Boolean);
    out.push({
      id,
      name: l.name?.trim() || id,
      baseUrl,
      ...(key ? { apiKey: key } : {}),
      ...(l.defaultModel?.trim() ? { defaultModel: l.defaultModel.trim() } : {}),
      ...(models.length ? { models } : {}),
    });
  }
  return out;
}

/** A local LLM source's API key, if it has one; throws when it was sealed with another app's key. */
export function localLlmKey(l: LocalLlm, codec: SecretCodec): string | undefined {
  const t = l.apiKey;
  if (!t) return undefined;
  if (!("enc" in t)) return t.plain;
  try {
    return codec.decrypt(t.enc);
  } catch (e) {
    return unreadableUnlessPending(e, `The saved API key of ${l.name} cannot be read here: paste it again in Configure → Agents.`);
  }
}

/** A Jira setup as saved: a new token sealed, no token kept as it was, null or "" removes it. */
function jiraOf(input: JiraInput, stored: JiraConfig | undefined, codec: SecretCodec): JiraConfig {
  const { token, hasToken: _h, concerts, ...j } = input;
  const kept = token === undefined ? stored?.token : token === null || token.trim() === "" ? undefined : seal(token.trim(), codec);
  const saved = concertsOf(concerts);
  return { ...cleanStrings(j), level: j.level, ...(kept ? { token: kept } : {}), ...(saved.length ? { concerts: saved } : {}) };
}

/** An orchestra's Slack as saved: the domain as "acme", a new token sealed, none kept as it was, null or "" removes it; its nudge template when it has one. */
function slackOf(input: SlackInput, stored: SlackConfig | undefined, codec: SecretCodec): SlackConfig | undefined {
  const kept = input.token === undefined ? stored?.token : input.token === null || input.token.trim() === "" ? undefined : seal(input.token.trim(), codec);
  const domain = slackDomain(input.domain);
  const nudgeTemplate = input.nudgeTemplate?.trim();
  const out: SlackConfig = { ...(domain ? { domain } : {}), ...(kept ? { token: kept } : {}), ...(nudgeTemplate ? { nudgeTemplate } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** An orchestra's Slack token; throws when it was sealed with another app's key. */
export function slackToken(slack: SlackConfig | undefined, codec: SecretCodec): string | undefined {
  if (!slack?.token) return undefined;
  try {
    return unseal(slack.token, codec);
  } catch (e) {
    return unreadableUnlessPending(e, "The saved Slack token cannot be read here: paste it again in Configure → Slack.");
  }
}

/** Concerts as saved: named (each name once), strings trimmed, empty parts left out. */
export function concertsOf(input: JiraConcert[] | undefined): JiraConcert[] {
  const out: JiraConcert[] = [];
  for (const c of input ?? []) {
    const name = c.name?.trim();
    if (!name || out.some((x) => x.name === name)) continue;
    const labels = (c.labels ?? []).map((l) => l.trim()).filter(Boolean);
    const fields = c.fields && typeof c.fields === "object" && !Array.isArray(c.fields) && Object.keys(c.fields).length ? c.fields : undefined;
    const boardId = Number.isInteger(Number(c.boardId)) && Number(c.boardId) > 0 ? Number(c.boardId) : undefined;
    out.push({
      ...cleanStrings({ name, filterId: c.filterId, jql: c.jql, project: c.project?.trim().toUpperCase() }),
      ...(labels.length ? { labels } : {}),
      ...(fields ? { fields } : {}),
      ...(boardId ? { boardId } : {}),
      ...(boardId && c.addToSprint ? { addToSprint: true } : {}),
    });
  }
  return out;
}

/** Merges what the window saved into the stored config, encrypting a new token. */
export function applyConfigInput(stored: LocalConfig, input: ConfigInput, codec: SecretCodec): LocalConfig {
  // Spotify is saved by its own controls (spotify:*), never by the form.
  const { jira, lines, localLlms, spotify: _spotify, commissions, ...rest } = input as ConfigInput & { spotify?: unknown };
  const out: LocalConfig = cleanStrings(rest);
  if (jira) out.jira = jiraOf(jira, stored.jira, codec);
  // A form without Commissions (an older one) keeps them as stored.
  const saved = commissions ? commissionsOf(commissions, stored.commissions, codec) : stored.commissions;
  if (saved) out.commissions = saved;
  if (out.quietHours !== undefined) {
    const q = quietHoursOf(out.quietHours);
    if (q) out.quietHours = q;
    else delete out.quietHours;
  }
  if (out.acpAgents) {
    out.acpAgents = acpAgentsOf(out.acpAgents);
    if (!out.acpAgents.length) delete out.acpAgents;
  }
  if (localLlms) {
    const saved = localLlmsOf(localLlms, stored.localLlms, codec);
    if (saved.length) out.localLlms = saved;
    else delete out.localLlms;
  }
  if (lines) {
    const saved: Record<string, LineSettings> = {};
    for (const [rawName, l] of Object.entries(lines)) {
      const name = rawName.trim();
      if (!name) continue;
      const { jira: lj, jiraStatus, slack: ls, renamedFrom, releaseStages, azureTenants, ...plain } = l;
      const tenants = azureTenantsOf(azureTenants);
      const slack = ls ? slackOf(ls, stored.lines?.[renamedFrom ?? rawName]?.slack, codec) : undefined;
      const settings: LineSettings = {
        ...cleanStrings(plain),
        ...(releaseStages ? { releaseStages } : {}),
        ...(tenants.length ? { azureTenants: tenants } : {}),
        ...(lj ? { jira: jiraOf(lj, stored.lines?.[renamedFrom ?? rawName]?.jira, codec) } : {}),
        ...(jiraStatus === "manual" ? { jiraStatus } : {}),
        ...(slack ? { slack } : {}),
      };
      if (Object.keys(settings).length) saved[name] = settings;
    }
    if (Object.keys(saved).length) out.lines = saved;
    else delete out.lines;
  }
  if (out.agentProfiles) {
    const names = new Set<string>();
    out.agentProfiles = out.agentProfiles.flatMap((p) => {
      const name = p.name?.trim();
      if (!name || names.has(name)) return [];
      names.add(name);
      return [{ name, models: p.models ?? {} }];
    });
    if (!out.agentProfiles.length) delete out.agentProfiles;
  }
  if (out.defaultProfile && !(out.agentProfiles ?? DEFAULT_PROFILES).some((p) => p.name === out.defaultProfile)) delete out.defaultProfile;
  // Caboose's home area (a point on its station map) has no meaning here.
  delete (out as { home?: unknown }).home;
  if (out.linerNotesSummary !== true) delete out.linerNotesSummary;
  if (out.agentPushes !== true) delete out.agentPushes;
  if ("unsupervisedParallel" in out) {
    const n = Math.floor(Number(out.unsupervisedParallel));
    if (n > 0) out.unsupervisedParallel = n;
    else delete out.unsupervisedParallel;
  }
  if ("favouriteYear" in out) {
    const year = favouriteYear(out.favouriteYear);
    if (year) out.favouriteYear = year;
    else delete out.favouriteYear;
  }
  if (out.repos) {
    out.repos = out.repos
      .filter((r) => r.name && r.path)
      .map((r) => {
        // A repo's mute in Tuning is saved by its own control (tuning:mute): a Save from the form, however old, keeps it as stored.
        const { label, line, tuningMute: _formMute, ...rest } = r;
        const mute = stored.repos?.find((s) => s.name === r.name)?.tuningMute;
        const out: RepoEntry = {
          ...rest,
          ...(label?.trim() ? { label: label.trim() } : {}),
          ...(line?.trim() ? { line: line.trim() } : {}),
          ...(mute ? { tuningMute: mute } : {}),
        };
        return out.localFiles ? { ...out, localFiles: out.localFiles.map((p) => p.trim()).filter(Boolean) } : out;
      });
  }
  return out;
}

/** A line's Azure tenants as saved: trimmed, each with a name and a tenant id, names unique. */
export function azureTenantsOf(list: AzureTenant[] | undefined): AzureTenant[] {
  const out: AzureTenant[] = [];
  for (const t of list ?? []) {
    const name = t.name?.trim();
    const tenantId = t.tenantId?.trim();
    if (!name || !tenantId || out.some((x) => x.name === name)) continue;
    out.push({ name, tenantId, ...(t.configDir?.trim() ? { configDir: t.configDir.trim() } : {}) });
  }
  return out;
}

export function saveLocalConfig(superconductorDir: string, c: LocalConfig): void {
  writeFileSync(configFile(superconductorDir), `${JSON.stringify(c, null, 2)}\n`);
}

export const TOKEN_UNREADABLE =
  "The saved Jira API token cannot be read here: it was encrypted by another app (each app has its own key in the keychain, so a token in a config copied from Caboose cannot be read by Superconductor). Paste the token again in Configure.";

/** The Jira token; throws TOKEN_UNREADABLE when it was sealed with another app's key. */
export function jiraToken(jira: JiraConfig, codec: SecretCodec): string | undefined {
  const t = jira.token;
  if (!t) return undefined;
  if (!("enc" in t)) return t.plain;
  try {
    return codec.decrypt(t.enc);
  } catch (e) {
    return unreadableUnlessPending(e, TOKEN_UNREADABLE);
  }
}

/**
 * One Jira token replaced (sealed with this app's key) or removed: the general one (line null) or an
 * orchestra's own. Only where a Jira setup exists; the rest of the config is left as it is.
 */
export function setJiraSecret(stored: LocalConfig, line: string | null, token: string | null, codec: SecretCodec): LocalConfig {
  const put = (j: JiraConfig): JiraConfig => {
    const { token: _old, ...rest } = j;
    return token?.trim() ? { ...rest, token: seal(token.trim(), codec) } : rest;
  };
  if (line === null) {
    if (!stored.jira) throw new Error("There is no Jira setup to keep a token for.");
    return { ...stored, jira: put(stored.jira) };
  }
  const l = stored.lines?.[line];
  if (!l?.jira) throw new Error(`The ${line} orchestra has no Jira of its own.`);
  return { ...stored, lines: { ...stored.lines, [line]: { ...l, jira: put(l.jira) } } };
}

/** Whether a saved token can be read (false: sealed with another app's key, so it must be pasted again; not read yet counts as readable). */
function tokenReadable(j: JiraConfig, codec: SecretCodec | undefined): boolean {
  if (!codec || !j.token || !("enc" in j.token) || !codec.canEncrypt) return true;
  try {
    jiraToken(j, codec);
    return true;
  } catch (e) {
    return e instanceof SecretPending;
  }
}

/** A secret for the config: encrypted with the OS keychain where there is one, else kept as it is. */
export function seal(secret: string, codec: SecretCodec): Secret {
  return codec.canEncrypt ? { enc: codec.encrypt(secret) } : { plain: secret };
}

/** A sealed secret read back; throws when it was encrypted with another keychain. */
export function unseal(secret: Secret, codec: SecretCodec): string {
  return "enc" in secret ? codec.decrypt(secret.enc) : secret.plain;
}

/** Drops empty strings so defaults apply; keeps other values as they are. */
function cleanStrings<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o)
      .filter(([, v]) => !(typeof v === "string" && v.trim() === "") && v !== undefined)
      .map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]),
  ) as T;
}

/** The folder in a repo where Superconductor's files can live, to keep the repo's root tidy. */
export const REPO_DIR = ".devtools";

/**
 * A repo's own config, `.devtools/config.json`, as on the repo's main line
 * (origin's default branch); where origin has none, the main checkout's copy.
 * The folder has a neutral name on purpose: it is committed to repos other
 * people work in, and should not carry this app's name.
 */
export function loadRepoConfig(repoPath: string): RepoConfig {
  const fromMain = mainLineFile(repoPath, `${REPO_DIR}/config.json`);
  if (fromMain !== null) return parseJson<RepoConfig>(fromMain, `${repoPath} (main line)`);
  return readJson<RepoConfig>(join(repoPath, REPO_DIR, "config.json"));
}

function parseJson<T>(text: string, where: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (e) {
    throw new Error(`${where}: not valid JSON: ${(e as Error).message}`);
  }
}

export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") || p.startsWith("~\\") ? join(homedir(), p.slice(1)) : p;
}
