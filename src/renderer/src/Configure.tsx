import { loadQuietHours } from "./quiet.ts";
import { useEffect, useState } from "react";
import { ConcertsEditor, concertsReady } from "./Concerts.tsx";
import {
  type ConfigInfo,
  type ConfigInput,
  type DoctorCheck,
  JIRA_LEVELS,
  RELEASE_STRATEGIES,
  type JiraLevel,
  type JiraView,
  type AgentLogins,
  type ConductorImport,
  type ReleaseStage,
  type RepoEntry,
  type RepoScripts,
  type Theme,
  type UpdateInfo,
  type ColorScheme,
} from "../../shared/types.ts";
import { type Agent, MODES } from "../../shared/chat.ts";
import { useApps } from "./Menu.tsx";
import { applyPsychedelic, notificationsOn, psychedelicOn, setNotifications } from "./prefs.ts";
import { LookPicker } from "./LookPicker.tsx";
import { FIRST_YEAR, LAST_YEAR, SONGS, SPREAD_YEARS } from "../../shared/songs.ts";
import { linesOf } from "../../shared/lines.ts";
import { DEFAULT_REVIEW_INSTRUCTIONS, postingOf, startsItself } from "../../shared/auditions.ts";
import { autopilotCustomers } from "../../shared/autopilot.ts";
import { LinesTab } from "./Lines.tsx";
import { SlackTab } from "./SlackConfig.tsx";
import { forgetLocalModels, ProfilesEditor } from "./Profiles.tsx";
import { LocalLlmsEditor } from "./LocalLlms.tsx";
import { AcpAgentsEditor } from "./AcpAgents.tsx";
import { RemoteAccess } from "./Remote.tsx";
import { RadioStation } from "./Radio.tsx";
import { ThisInstance } from "./Instance.tsx";
import { SpotifyPlaylist } from "./Spotify.tsx";
import { SpeechSettings } from "./SpeechSettings.tsx";
import { DeckSettings } from "./DeckSettings.tsx";
import { useCommand } from "./commands.ts";
import {
  playSound,
  setSoundFor,
  setSoundsInBackgroundOnly,
  setSoundVolume,
  type SoundChoice,
  type SoundKind,
  type SoundName,
  SOUNDS,
  soundFor,
  soundsInBackgroundOnly,
  soundVolume,
} from "./sounds.ts";
import { EXAMPLE_STAGES, formatStages, parseStages } from "../../shared/stages.ts";
import { tell } from "./Dialog.tsx";
import { EmptySubtasks } from "./EmptySubtasks.tsx";

const api = window.superconductor;

/** A few songs from a year, as an example of the names it gives. */
const songsOf = (year: number) =>
  SONGS.filter((s) => s.year === year)
    .slice(0, 3)
    .map((s) => s.title)
    .join(", ");

const TERMINAL_FIELDS: { key: "shellPath" | "bashPath" | "terminalFont" | "monikersFile"; label: string; hint: string }[] = [
  { key: "shellPath", label: "Terminal shell", hint: "$SHELL on macOS/Linux, PowerShell on Windows." },
  { key: "bashPath", label: "bash for scripts", hint: "On Windows: Git for Windows' bash.exe, found automatically." },
  { key: "terminalFont", label: "Terminal font", hint: "E.g. a Nerd Font your prompt needs." },
  {
    key: "monikersFile",
    label: "Moniker file",
    hint: "Optional, e.g. ~/code/monikers.txt: \"moniker path description\" per line. Names repos and describes their run_<moniker>.sh in the Run tab.",
  },
];

/** The orchestras collapsed under Repositories ("" = repos in none). */
const COLLAPSED_GROUPS = "superconductor-repo-groups-collapsed";

type ConfigTab = "agents" | "repos" | "lines" | "slack" | "features" | "tools" | "look" | "deck" | "system";
const CONFIG_TABS: { key: ConfigTab; label: string }[] = [
  { key: "agents", label: "Agents" },
  { key: "repos", label: "Repositories" },
  // Only once a repo is on a line.
  { key: "lines", label: "Orchestras" },
  { key: "slack", label: "Slack" },
  { key: "features", label: "Music & Jira" },
  { key: "tools", label: "Apps" },
  { key: "look", label: "Look & sound" },
  { key: "deck", label: "Deck" },
  { key: "system", label: "System" },
];

/** Folder pickers open on the machine the window runs on: they do not work for a peer's folders. */
const PEER_PICKS = "Folders are picked on the machine itself, not on a peer. Type the path of a folder on the peer instead, or switch back to this instance (top left).";
const PEER_PICKS_REPOS = "Repositories are found with a folder picker on the machine itself, not on a peer: add them on the peer, or switch back to this instance (top left).";

/** The setup screen: shown on first run, and from the Configure button.
 *  `peer`: the window shows a peer on the radio station, so the form is the peer's config. */
export function Configure({ onDone, onSaved, peer }: { onDone: () => void; onSaved?: () => void; peer?: boolean }) {
  const [tab, setTabRaw] = useState<ConfigTab>(() => (localStorage.getItem("superconductor-config-tab") as ConfigTab | null) ?? "agents");
  // A microphone button's Speech settings… while this is open on another tab (App opens it when it is not).
  useCommand((c) => {
    if (c === "speechSettings") setTabRaw("look");
  });
  const [info, setInfo] = useState<ConfigInfo | null>(null);
  const [form, setForm] = useState<ConfigInput>({});
  /** A new token typed in; undefined = keep the stored one. */
  const [token, setToken] = useState<string | undefined>(undefined);
  // Commissions: new tokens typed (absent: keep the saved ones), the member ids as typed, the last check.
  const [botToken, setBotToken] = useState<string | undefined>(undefined);
  const [appToken, setAppToken] = useState<string | undefined>(undefined);
  const [peopleText, setPeopleText] = useState("");
  const [commissionsCheck, setCommissionsCheck] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [psychedelic, setPsychedelic] = useState(psychedelicOn);
  const [notify, setNotify] = useState(notificationsOn);
  const [scan, setScan] = useState<{ folder: string; found: RepoEntry[]; picked: Set<string> } | null>(null);
  const [jiraTest, setJiraTest] = useState<string | null>(null);
  const [cleanup, setCleanup] = useState(false);
  const [importing, setImporting] = useState(false);
  const [logins, setLogins] = useState<AgentLogins | null>(null);
  const [repoFilter, setRepoFilter] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(COLLAPSED_GROUPS) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  // Logins are read on the machine the window runs on, so a peer's are not known here.
  useEffect(() => {
    if (!peer) void api.agentLogins().then(setLogins);
  }, [peer]);
  // First run: preselect the agent that is logged in (Claude if both or neither).
  useEffect(() => {
    if (!logins || !info?.firstRun || form.defaultAgent) return;
    setForm((f) => ({ ...f, defaultAgent: !logins.claude.ok && logins.copilot.ok ? "copilot" : "claude" }));
  }, [logins, info?.firstRun]);
  const apps = useApps();

  const load = () =>
    api.config().then((c) => {
      setInfo(c);
      const { jira, localLlms, ...rest } = c.config;
      setForm({
        ...rest,
        jira: jira ? { level: jira.level, site: jira.site, email: jira.email, project: jira.project, testerField: jira.testerField, concerts: jira.concerts } : { level: "off" },
        // Their keys are never sent here: absent keeps the saved one. renamedFrom: so a renamed source keeps it.
        localLlms: (localLlms ?? []).map((l) => ({ ...l, renamedFrom: l.id })),
      });
      setToken(undefined);
      setBotToken(undefined);
      setAppToken(undefined);
      setPeopleText((c.config.commissions?.people ?? []).join(", "));
    });
  useEffect(() => void load(), []);
  if (!info) return null;

  const repos = form.repos ?? [];
  /** The ACP agents in the saved config: their ids stay when renamed (chats name them). */
  const savedAcp = (info.config.acpAgents ?? []).map((x) => x.id);
  const lines = linesOf(repos);
  // The Orchestras tab's: those repos are in, and new ones (or with settings) that have no repo yet.
  const orchestras = [...new Set([...lines, ...Object.keys(form.lines ?? {})])].sort((a, b) => a.localeCompare(b));
  // With lines, the repos are listed per line (those on none last); without, as one list. Grouped by the
  // saved line, so a repo does not jump between groups while its line is being typed.
  const savedLine = (r: RepoEntry) => info.config.repos?.find((x) => x.path === r.path)?.line;
  const savedLines = linesOf(info.config.repos ?? []);
  // The filter: by name, friendly name, path or orchestra; groups without a match are left out.
  const rq = repoFilter.trim().toLowerCase();
  const shown = (r: RepoEntry) => !rq || `${r.name} ${r.label ?? ""} ${r.path} ${r.line ?? ""}`.toLowerCase().includes(rq);
  const repoGroups = (
    savedLines.length
      ? [...savedLines, undefined].map((line) => ({ line, all: repos.filter((r) => savedLine(r) === line) })).filter((g) => g.all.length)
      : [{ line: undefined, all: repos }]
  )
    .map((g) => ({ ...g, repos: g.all.filter(shown) }))
    .filter((g) => !rq || g.repos.length);
  const groupKey = (line?: string) => line ?? "";
  // Collapsed while not filtering (a filter shows every match).
  const isCollapsed = (line?: string) => !rq && collapsedGroups.includes(groupKey(line));
  const setCollapsed = (keys: string[]) => {
    setCollapsedGroups(keys);
    localStorage.setItem(COLLAPSED_GROUPS, JSON.stringify(keys));
  };
  const jira = form.jira ?? { level: "off" as JiraLevel };
  const setJira = (patch: Partial<NonNullable<ConfigInput["jira"]>>) => setForm({ ...form, jira: { ...jira, ...patch } });
  const addRepos = (more: RepoEntry[]) => {
    const names = new Set(repos.map((r) => r.name));
    const paths = new Set(repos.map((r) => r.path));
    const fresh = more.filter((r) => !paths.has(r.path));
    const clash = fresh.find((r) => names.has(r.name));
    if (clash) return void tell(`There is already a repo called "${clash.name}". Repo names must be unique (they are folder names in a feature).`);
    setForm((f) => ({ ...f, repos: [...(f.repos ?? []), ...fresh].sort((a, b) => a.name.localeCompare(b.name)) }));
  };

  async function save(): Promise<boolean> {
    if (jira.level !== "off" && (!jira.site || !jira.email)) {
      setMessage("Jira needs a site and an email (or set Jira to Off).");
      return false;
    }
    const lineWithout = Object.entries(form.lines ?? {}).find(([, l]) => l.jira && l.jira.level !== "off" && (!l.jira.site || !l.jira.email));
    if (lineWithout) {
      setMessage(`The ${lineWithout[0]} orchestra's own Jira needs a site and an email (or choose "As in general" or "No Jira").`);
      return false;
    }
    const done = concertsReady({ ...form, jira });
    if ("error" in done) {
      setMessage(done.error);
      return false;
    }
    const people = peopleText.split(/[\s,;]+/).filter(Boolean);
    const bad = people.find((p) => !/^[UW][A-Z0-9]{6,}$/.test(p));
    if (bad) {
      setMessage(`"${bad}" is not a Slack member id (they look like U0123ABCD: your profile → ⋮ → Copy member ID).`);
      return false;
    }
    const commissions = { ...form.commissions, people, ...(botToken?.trim() ? { botToken } : {}), ...(appToken?.trim() ? { appToken } : {}) };
    const r = await api.saveConfig({ ...done.form, jira: { ...done.form.jira!, ...(token !== undefined ? { token } : {}) }, commissions });
    if (!r.ok) {
      setMessage(r.error);
      return false;
    }
    setMessage("Saved.");
    await load();
    forgetLocalModels();
    loadQuietHours();
    onSaved?.();
    return true;
  }

  const first = info.firstRun;
  // The Lines tab goes away with the last line.
  const shownTab: ConfigTab = tab;
  const setTab = (t: ConfigTab) => {
    setTabRaw(t);
    localStorage.setItem("superconductor-config-tab", t);
  };
  return (
    <div className="settings configure">
      <header className="ws-header">
        <div>
          <h1>{first ? "Welcome to Superconductor 🎼" : "Configure"}</h1>
          <p className="muted">
            {first
              ? "Set up this machine. Everything here is saved in a file that is not in git, so each machine has its own."
              : peer
                ? window.superconductor.browser
                  ? "The setup of the machine Superconductor runs on."
                  : "The setup of the peer shown (top left), on that machine."
                : "This machine's setup."}{" "}
            <code>{info.file}</code>
          </p>
        </div>
        {!first && <button onClick={onDone}>Close</button>}
      </header>

      <div className="config-tabs">
        {CONFIG_TABS.filter((t) => !(first && t.key === "system")).map((t) => (
          <button key={t.key} className={shownTab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key === "system" && unreadableSecrets(info).length > 0 && (
              <span className="del" title="A saved secret cannot be read: see Saved secrets">
                {" "}⚠
              </span>
            )}
          </button>
        ))}
      </div>

      {shownTab === "agents" && (
        <>
          <section>
            <h2>Main agent</h2>
            <p className="muted">Which agent new chats use. You can still pick another per chat (the "+" on the chat tabs).</p>
            <div className="levels">
              {(
                [
                  ["claude", "Claude Code", "With a Claude subscription or API key."],
                  ["copilot", "GitHub Copilot", "With a Copilot plan, through your GitHub login (gh auth login)."],
                  // Saved local sources (a new one is offered once saved).
                  ...(form.localLlms ?? []).filter((l) => l.renamedFrom).map((l) => [`local:${l.renamedFrom}`, l.name || l.renamedFrom!, `On your own server, ${l.baseUrl}.`]),
                  // Saved ACP agents.
                  ...(form.acpAgents ?? []).filter((x) => savedAcp.includes(x.id)).map((x) => [`acp:${x.id}`, x.name || x.id, `An ACP agent: ${[x.command, ...(x.args ?? [])].join(" ")}.`]),
                ] as [Agent, string, string][]
              ).map(([id, label, hint]) => {
                const l = id === "claude" ? logins?.claude : id === "copilot" ? logins?.copilot : { ok: true, detail: id.startsWith("acp:") ? "its own login" : "local" };
                return (
                  <label key={id} className={`level${(form.defaultAgent ?? "claude") === id ? " active" : ""}`}>
                    <input type="radio" name="main-agent" checked={(form.defaultAgent ?? "claude") === id} onChange={() => setForm({ ...form, defaultAgent: id })} />
                    <b>{label}</b>
                    <span className="muted">
                      {!l ? (peer ? "login: check on the peer itself" : "checking the login…") : l.ok ? <span className="add">✓ {l.detail}</span> : <span className="del">✗ not logged in</span>} · {hint}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <section>
            <h2>Local LLMs</h2>
            <p className="muted">
              Models on your own servers (Ollama and the like), each an agent of its own beside Claude Code and Copilot: pick it for a chat,
              a feature or a profile. Claude Code runs it, pointed at the server, so it gets the same tools; the server must speak Anthropic's
              Messages API (Ollama does from 0.14). Kept only in this machine's config file, which is not in git.
            </p>
            <LocalLlmsEditor value={form.localLlms ?? []} onChange={(localLlms) => setForm({ ...form, localLlms })} />
          </section>

          <section>
            <h2>ACP agents</h2>
            <p className="muted">
              Other coding agents, through the Agent Client Protocol: Copilot CLI, OpenCode (free models, or your own through Ollama),
              Gemini CLI, Codex through its adapter. Each is an agent of its own: pick it for a chat, a feature or a profile. It runs as a
              program in the chat's folder, gets Superconductor's tools over MCP, and keeps its own login: sign in with it in a terminal
              once, Superconductor never sees it. Kept only in this machine's config file.
            </p>
            <AcpAgentsEditor value={form.acpAgents ?? []} savedIds={savedAcp} onChange={(acpAgents) => setForm({ ...form, acpAgents })} />
          </section>

          <section>
            <h2>Agent profiles</h2>
            <p className="muted">
              How much model a feature gets. Make music picks a profile ("easy", "hard", "critical"…), and the feature's chats start on its
              models: the conductor (the feature's central chat) on one, repo chats on another, per agent. Make music opens on the default
              profile every time (not the last one picked), and wishes' features run on it too. A chat can still change its model
              under its message box, and a feature's profile can be changed in its header (for the chats it starts after that).
            </p>
            <ProfilesEditor value={form.agentProfiles} defaultProfile={form.defaultProfile} onChange={(agentProfiles, defaultProfile) => setForm({ ...form, agentProfiles, defaultProfile })} />
          </section>

          <section>
            <h2>Permissions for new chats</h2>
            <p className="muted">What the agent may do without asking. Each chat can change it in the picker under its message box.</p>
            <div className="levels">
              {MODES.map((m) => (
                <label key={m.value} className={`level${(form.defaultMode ?? "bypassPermissions") === m.value ? " active" : ""}`}>
                  <input
                    type="radio"
                    name="default-mode"
                    checked={(form.defaultMode ?? "bypassPermissions") === m.value}
                    onChange={() => setForm({ ...form, defaultMode: m.value })}
                  />
                  <b>{m.label}</b>
                  <span className="muted">{m.hint}</span>
                </label>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={Boolean(form.agentPushes)} onChange={(e) => setForm({ ...form, agentPushes: e.target.checked || undefined })} />{" "}
              Let agents push through Superconductor
            </label>
            <p className="muted small">
              For agents whose sandbox stops <code>git push</code> or <code>gh</code>. They get two tools, Push and CreatePr, which run with your
              own logins outside that sandbox. They ask you in the chat first, in every permission mode, and never push to the branch PRs go
              into. If the sandbox is your company's policy, check that this is allowed. Counts for sessions started after you save.
            </p>
          </section>

          <section>
            <h2>Pull requests</h2>
            <p className="muted">
              How you want PRs written. Every chat is told (Claude, Copilot and local agents), so it holds when an agent opens a PR by itself,
              and it goes with every "Create PR" request.
            </p>
            <textarea
              className="wide"
              rows={Math.min(14, Math.max(4, (form.prInstructions ?? "").split("\n").length + 1))}
              value={form.prInstructions ?? ""}
              placeholder="e.g. Imperative title. Open with what changed and why. State build and test status."
              onChange={(e) => setForm({ ...form, prInstructions: e.target.value })}
            />
            <p className="muted small">
              {(() => {
                const own = orchestras.filter((n) => form.lines?.[n]?.prInstructions !== undefined);
                return own.length
                  ? `The default, for features in no orchestra and orchestras without their own. With their own: ${own.join(", ")}. `
                  : "The default: an orchestra (a customer's way) can have its own. ";
              })()}
              <button className="link" onClick={() => setTab("lines")}>
                Orchestras →
              </button>
            </p>
          </section>

          <section>
            <h2>Auditions</h2>
            <p className="muted">
              What an agent looks for when it reviews a PR requested of you or your teams (the Auditions view). Empty: the built-in default below. A repo can
              have its own, instead of this or on top of it (Repositories → auditions), and a repo's committed <code>.devtools/review.md</code> (as on the PR's
              base branch) counts as its own unless you set one here.
            </p>
            <textarea
              className="wide"
              rows={Math.min(14, Math.max(4, (form.reviewInstructions || DEFAULT_REVIEW_INSTRUCTIONS).split("\n").length + 1))}
              value={form.reviewInstructions ?? ""}
              placeholder={DEFAULT_REVIEW_INSTRUCTIONS}
              onChange={(e) => setForm({ ...form, reviewInstructions: e.target.value || undefined })}
            />
          </section>
        </>
      )}

      {shownTab === "repos" && (
        <>
          <section>
            <h2>Repositories</h2>
            <p className="muted">
              The repos you work on. Their name is the folder name inside a feature. For each, choose the gitignored files a new
              feature brings from the repo's main checkout (.env, *.local.* …), so the repo can run there.
            </p>
            {(lines.length > 0 || repos.length >= 5) && (
              <p className="muted">
                {lines.length > 0
                  ? "Orchestras keep repos that belong together apart (a customer's, your own): a feature only ever has repos from one orchestra. A repo in none can join any feature."
                  : "Working for several customers, or on your own projects too? Put repos in an orchestra (a customer's name, or Personal) and features will never mix them. Repos in none stay available everywhere."}
              </p>
            )}
            {repos.length === 0 && <p className="del">No repositories yet.</p>}
            {repos.length > 0 && (
              <div className="repo-filter row">
                <input
                  value={repoFilter}
                  placeholder={`Filter ${repos.length} repo${repos.length === 1 ? "" : "s"} by name, path or orchestra…`}
                  onChange={(e) => setRepoFilter(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setRepoFilter("")}
                />
                {rq && <span className="muted small">{repoGroups.reduce((n, g) => n + g.repos.length, 0)} match</span>}
                {savedLines.length > 0 && !rq && (
                  <>
                    <span className="spacer" />
                    <button className="link" onClick={() => setCollapsed(repoGroups.map((g) => groupKey(g.line)))}>
                      Collapse all
                    </button>
                    <button className="link" onClick={() => setCollapsed([])}>
                      Expand all
                    </button>
                  </>
                )}
              </div>
            )}
            {rq && !repoGroups.length && <p className="muted">No repo matches "{repoFilter}".</p>}
            {repoGroups.map((group) => (
              <div key={group.line ?? ""} className="repo-group">
                {savedLines.length > 0 && (
                  <h3 className="repo-group-title">
                    <button
                      className="link repo-group-toggle"
                      title={isCollapsed(group.line) ? "Show its repos" : "Hide its repos"}
                      onClick={() => {
                        const k = groupKey(group.line);
                        setCollapsed(collapsedGroups.includes(k) ? collapsedGroups.filter((x) => x !== k) : [...collapsedGroups, k]);
                      }}
                    >
                      {isCollapsed(group.line) ? "▸" : "▾"} {group.line ? `${group.line} orchestra` : "In every orchestra"}{" "}
                      <span className="muted small">({rq ? `${group.repos.length} of ${group.all.length}` : group.all.length})</span>
                    </button>
                    {group.line && (
                      <button className="link" onClick={() => setTab("lines")} title="This orchestra's own Jira, folders, branch prefix…">
                        settings
                      </button>
                    )}
                  </h3>
                )}
                <ul className="repo-list" hidden={isCollapsed(group.line)}>
                  {group.repos.map((r) => (
                    <RepoItem
                      key={r.path}
                      repo={r}
                      defaults={info.defaults.localFiles}
                      stages={form.releaseStages}
                    lineStrategy={r.line ? form.lines?.[r.line]?.releaseStrategy : undefined}
                    lineAutopilot={r.line ? Boolean(form.lines?.[r.line]?.autopilot) : false}
                    aboveCustomers={autopilotCustomers({ line: r.line }, form.lines, form.autopilotCustomers)}
                      onChange={(next) => setForm({ ...form, repos: repos.map((x) => (x.path === r.path ? next : x)) })}
                      onRemove={() => setForm({ ...form, repos: repos.filter((x) => x.path !== r.path) })}
                    />
                  ))}
                </ul>
              </div>
            ))}
            <datalist id="repo-lines">
              {lines.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
            <div className="row">
              <button
                disabled={peer}
                title={peer ? PEER_PICKS_REPOS : undefined}
                onClick={async () => {
                  const folder = await api.pickFolder("Add a repository");
                  if (!folder) return;
                  const r = await api.checkRepo(folder);
                  if (!r.ok) return void tell(r.error);
                  // Rules the repo already declares for Conductor (.worktreeinclude, .conductor/*.toml)
                  const rules = await api.repoRules(r.value.path);
                  addRepos([{ ...r.value, ...(rules ? { localFiles: rules.patterns } : {}) }]);
                }}
              >
                Add a repository…
              </button>
              <button
                disabled={peer}
                title={peer ? PEER_PICKS_REPOS : undefined}
                onClick={async () => {
                  const folder = await api.pickFolder("Find repositories in a folder (e.g. ~/code)");
                  if (!folder) return;
                  const found = (await api.scanRepos(folder)).filter((r) => !repos.some((x) => x.path === r.path));
                  setScan({ folder, found, picked: new Set() });
                }}
              >
                Find repositories in a folder…
              </button>
              <button onClick={() => setImporting(!importing)}>Import from Conductor…</button>
            </div>
            {importing && (
              <ImportFromConductor
                onCancel={() => setImporting(false)}
                onImport={(picked, prInstructions) => {
                  addRepos(picked);
                  if (prInstructions) setForm((f) => ({ ...f, prInstructions }));
                  setImporting(false);
                }}
              />
            )}
            {scan && (
              <div className="scan">
                <div className="muted">
                  {scan.found.length ? `Git repositories in ${scan.folder}:` : `No new git repositories directly inside ${scan.folder}.`}
                </div>
                {scan.found.map((r) => (
                  <label key={r.path} className="check">
                    <input
                      type="checkbox"
                      checked={scan.picked.has(r.path)}
                      onChange={(e) => {
                        const picked = new Set(scan.picked);
                        if (e.target.checked) picked.add(r.path);
                        else picked.delete(r.path);
                        setScan({ ...scan, picked });
                      }}
                    />
                    {r.name}
                  </label>
                ))}
                <div className="row">
                  {scan.found.length > 0 && (
                    <button
                      className="primary"
                      disabled={!scan.picked.size}
                      onClick={async () => {
                        const picked = scan.found.filter((r) => scan.picked.has(r.path));
                        const withRules = await Promise.all(
                          picked.map(async (r) => {
                            const rules = await api.repoRules(r.path);
                            return rules ? { ...r, localFiles: rules.patterns } : r;
                          }),
                        );
                        addRepos(withRules);
                        setScan(null);
                      }}
                    >
                      Add {scan.picked.size || ""}
                    </button>
                  )}
                  <button onClick={() => setScan(null)}>Cancel</button>
                </div>
              </div>
            )}
          </section>

            <section>
              <h2>Releases</h2>
              <p className="muted">
                Optional. Which git tags mark that a merged change has shipped, so a feature shows the first version that carries it (per
                repo, once its PR is merged). One stage per line, <code>name = tag pattern</code>; a tag matching several patterns counts
                for the last. Repos can override this (their "releases" link above).
              </p>
              <StagesEditor value={form.releaseStages} onChange={(releaseStages) => setForm({ ...form, releaseStages })} />
            </section>

            <section>
              <h2>Autopilot customers</h2>
              <p className="muted">
                Optional. PR authors (GitHub logins, comma or newline separated; <code>renovate</code> and <code>renovate[bot]</code> are the same) whose PRs, once you
                approve them in an audition, get ✈ Autopilot in Auditions, even in repos where autopilot is not allowed: a sketch takes over the PR's branch and sees it
                through to merge. An orchestra or a repo can have its own list, or none.
              </p>
              <CustomersEditor value={form.autopilotCustomers} onChange={(autopilotCustomers) => setForm({ ...form, autopilotCustomers })} />
            </section>
        </>
      )}

      {shownTab === "lines" && <LinesTab lines={orchestras} form={form} setForm={setForm} info={info} save={save} setTab={() => setTab("slack")} />}
      {shownTab === "slack" && (
        <SlackTab
          orchestras={orchestras}
          form={form}
          setForm={setForm}
          info={info}
          save={save}
          botToken={botToken}
          setBotToken={setBotToken}
          appToken={appToken}
          setAppToken={setAppToken}
          peopleText={peopleText}
          setPeopleText={setPeopleText}
          commissionsCheck={commissionsCheck}
          setCommissionsCheck={setCommissionsCheck}
        />
      )}

      {shownTab === "features" && (
        <>
          <section>
            <h2>Favourite year</h2>
            <p className="muted">
              New features are named after songs from around your favourite year, likelier the nearer: most within {SPREAD_YEARS} years either side
              ({FIRST_YEAR}–{LAST_YEAR}). You can also pick it on the Timeline. Empty: songs from any time.
            </p>
            <div className="row">
              <input
                className="year-input"
                type="number"
                min={FIRST_YEAR}
                max={LAST_YEAR}
                value={form.favouriteYear ?? ""}
                placeholder="e.g. 1959"
                onChange={(e) => setForm({ ...form, favouriteYear: e.target.value ? Number(e.target.value) : undefined })}
              />
              {form.favouriteYear && songsOf(form.favouriteYear) && <span className="muted">e.g. {songsOf(form.favouriteYear)}</span>}
            </div>
          </section>

          {!peer && <SpotifyPlaylist />}

          <section>
            <h2>Music</h2>
            <p className="muted">
              A feature is a folder named after a song, with a git worktree for each repo you work on in it.
            </p>
            <div className="form">
              <label>
                <span>Music folder</span>
                <div className="row">
                  <input
                    value={form.featuresRoot ?? ""}
                    placeholder={info.defaults.featuresRoot}
                    onChange={(e) => setForm({ ...form, featuresRoot: e.target.value })}
                  />
                  <button
                    disabled={peer}
                    title={peer ? PEER_PICKS : undefined}
                    onClick={async () => {
                      const folder = await api.pickFolder("Folder for music");
                      if (folder) setForm({ ...form, featuresRoot: folder });
                    }}
                  >
                    Choose…
                  </button>
                </div>
              </label>
              <label>
                <span>Chats folder</span>
                <div className="row">
                  <input
                    value={form.chatsRoot ?? ""}
                    placeholder={form.featuresRoot || info.defaults.chatsRoot}
                    title="Where standalone chats (not yet features) get their folders. Empty: the features folder"
                    onChange={(e) => setForm({ ...form, chatsRoot: e.target.value })}
                  />
                  <button
                    disabled={peer}
                    title={peer ? PEER_PICKS : undefined}
                    onClick={async () => {
                      const folder = await api.pickFolder("Folder for standalone chats");
                      if (folder) setForm({ ...form, chatsRoot: folder });
                    }}
                  >
                    Choose…
                  </button>
                </div>
              </label>
              <label>
                <span>Archive folder</span>
                <div className="row">
                  <input
                    value={form.archiveRoot ?? ""}
                    placeholder={info.defaults.archiveRoot}
                    onChange={(e) => setForm({ ...form, archiveRoot: e.target.value })}
                  />
                  <button
                    disabled={peer}
                    title={peer ? PEER_PICKS : undefined}
                    onClick={async () => {
                      const folder = await api.pickFolder("Folder for archived features");
                      if (folder) setForm({ ...form, archiveRoot: folder });
                    }}
                  >
                    Choose…
                  </button>
                </div>
                <small className="muted">Archiving a feature moves its folder and chat logs here, as yyyy-mm-dd_hh-mm_&lt;song&gt;.</small>
              </label>
              <label>
                <span>Liner notes folder</span>
                <div className="row">
                  <input
                    value={form.linerNotesRoot ?? ""}
                    placeholder={info.defaults.linerNotesRoot}
                    onChange={(e) => setForm({ ...form, linerNotesRoot: e.target.value })}
                  />
                  <button
                    disabled={peer}
                    title={peer ? PEER_PICKS : undefined}
                    onClick={async () => {
                      const folder = await api.pickFolder("Folder for the liner notes");
                      if (folder) setForm({ ...form, linerNotesRoot: folder });
                    }}
                  >
                    Choose…
                  </button>
                </div>
                <small className="muted">The liner notes (a summary of each archived feature, its PRs and metrics) are written here as a static site: open its index.html in a browser.</small>
              </label>
              <label>
                <span>Liner notes summary</span>
                <span>
                  <input
                    type="checkbox"
                    checked={Boolean(form.linerNotesSummary)}
                    onChange={(e) => setForm({ ...form, linerNotesSummary: e.target.checked || undefined })}
                  />{" "}
                  Have the main agent write a paragraph on each archived feature
                </span>
                <small className="muted">What changed and why, from its PRs and log. Off: no model is called. On: one small model call per archived feature, under your own login; the note shows what it cost.</small>
              </label>
              <label>
                <span>Coda folder</span>
                <div className="row">
                  <input
                    value={form.codaRoot ?? ""}
                    placeholder={info.defaults.codaRoot}
                    onChange={(e) => setForm({ ...form, codaRoot: e.target.value })}
                  />
                  <button
                    disabled={peer}
                    title={peer ? PEER_PICKS : undefined}
                    onClick={async () => {
                      const folder = await api.pickFolder("Folder for Coda's lessons");
                      if (folder) setForm({ ...form, codaRoot: folder });
                    }}
                  >
                    Choose…
                  </button>
                </div>
                <small className="muted">Each repo's lessons (its Lessons tab) and the review comments they come from, on this machine only: never in the repos.</small>
              </label>
              <label>
                <span>Branch prefix</span>
                <input
                  value={form.branchPrefix ?? ""}
                  placeholder={info.defaults.branchPrefix}
                  onChange={(e) => setForm({ ...form, branchPrefix: e.target.value })}
                />
                <small className="muted">Branches are &lt;prefix&gt;/&lt;song&gt;, or &lt;prefix&gt;/&lt;JIRA-KEY&gt;-&lt;song&gt; with Jira.</small>
              </label>
            </div>
          </section>

          <section>
            <h2>Jira</h2>
            {lines.length > 0 && <p className="muted">An orchestra can have its own Jira (a customer's), set under Orchestras; this is the one for the rest.</p>}
            <div className="levels">
              {JIRA_LEVELS.map((l) => (
                <label key={l.value} className={`level${jira.level === l.value ? " active" : ""}`}>
                  <input type="radio" name="jira-level" checked={jira.level === l.value} onChange={() => setJira({ level: l.value })} />
                  <b>{l.label}</b>
                  <span className="muted">{l.hint}</span>
                </label>
              ))}
            </div>
            {jira.level !== "off" && (
              <div className="form">
                <label>
                  <span>Site</span>
                  <input value={jira.site ?? ""} placeholder="https://yourcompany.atlassian.net" onChange={(e) => setJira({ site: e.target.value })} />
                </label>
                <label>
                  <span>Email</span>
                  <input value={jira.email ?? ""} placeholder="you@company.com" onChange={(e) => setJira({ email: e.target.value })} />
                </label>
                <label>
                  <span>API token</span>
                  <input
                    type="password"
                    value={token ?? ""}
                    placeholder={info.config.jira?.tokenUnreadable ? "saved by Caboose, unreadable here: paste it again" : info.config.jira?.hasToken ? "•••••••• (saved; type to replace)" : "paste an API token"}
                    className={info.config.jira?.tokenUnreadable && !token ? "needs-token" : undefined}
                    title={info.config.jira?.tokenUnreadable ? "The saved token was encrypted by another app (a config copied from Caboose); each app has its own keychain key, so paste the token again." : undefined}
                    onChange={(e) => setToken(e.target.value)}
                  />
                  <small className="muted">
                    Make one at id.atlassian.com → Security → API tokens.{" "}
                    {info.canEncrypt
                      ? "Stored encrypted with this machine's keychain."
                      : "This machine has no keychain Superconductor can use, so the token is stored in plain text in the config file."}
                  </small>
                </label>
                <label>
                  <span>Project for new tasks</span>
                  <input value={jira.project ?? ""} placeholder="e.g. ABC" onChange={(e) => setJira({ project: e.target.value.toUpperCase() })} />
                </label>
                <label>
                  <span>Tester field</span>
                  <input value={jira.testerField ?? ""} placeholder="e.g. Tester or customfield_10050" onChange={(e) => setJira({ testerField: e.target.value })} />
                  <small className="muted">The user field that names an issue's tester: Planning lists the open issues it names you in.</small>
                </label>
                <label className="top">
                  <span>Concerts</span>
                  <ConcertsEditor value={jira.concerts ?? []} site={jira.site} onChange={(concerts) => setJira({ concerts })} />
                </label>
                <div className="row">
                  <button
                    onClick={async () => {
                      if (!(await save())) return;
                      setJiraTest("Testing…");
                      const r = await api.jiraTest();
                      setJiraTest(r.ok ? `✓ Connected as ${r.value}` : `✗ ${r.error}`);
                    }}
                  >
                    Save and test the connection
                  </button>
                  {jiraTest && <span className={jiraTest.startsWith("✓") ? "add" : jiraTest.startsWith("✗") ? "del" : "muted"}>{jiraTest}</span>}
                </div>
                <div className="row">
                  <button
                    title="Subtasks Superconductor made for features' repos that never got a PR: list them and close the ones you tick (with the saved Jira settings)"
                    onClick={() => setCleanup(true)}
                  >
                    Clean up empty subtasks…
                  </button>
                </div>
                {cleanup && <EmptySubtasks onClose={() => setCleanup(false)} />}
              </div>
            )}
          </section>
        </>
      )}

      {shownTab === "tools" && (
        <>
          <section>
            <h2>Open in</h2>
            <p className="muted">
              Found on this machine: {apps.map((a) => a.label).join(", ") || "nothing yet"}. To use another app or path, add{" "}
              <code>"openWith": {"{"} "rider": "/path/to/rider {"{path}"}" {"}"}</code> to the config file.
            </p>
          </section>

          <section>
            <h2>Terminals</h2>
            <div className="form">
              {TERMINAL_FIELDS.map((f) => (
                <label key={f.key}>
                  <span>{f.label}</span>
                  <input value={form[f.key] ?? ""} placeholder="default" onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                  <small className="muted">{f.hint}</small>
                </label>
              ))}
            </div>
          </section>
        </>
      )}

      {shownTab === "look" && peer && (
        // Look and sound are each machine's own (kept in the window, never sent to a peer): while a peer is shown the
        // window only wears the peer's look, so offering to change it here would change this machine's instead.
        <section>
          <h2>Look and sound</h2>
          <p className="muted">
            {window.superconductor.browser
              ? "The look and the sounds are the desktop's own and are set on the machine itself."
              : "The look, notifications and sounds belong to each machine and are set there: switch back to this instance (top left) for this one's. The peer's cannot be changed from here."}
          </p>
        </section>
      )}

      {shownTab === "look" && !peer && (
        <>
          <section>
            <h2>Appearance</h2>
            <LookPicker />
            <label className="check">
              <input
                type="checkbox"
                checked={psychedelic}
                onChange={(e) => {
                  setPsychedelic(e.target.checked);
                  applyPsychedelic(e.target.checked);
                }}
              />
              Psychedelic rainbow skin (animated, loud, entirely optional)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => {
                  setNotify(e.target.checked);
                  setNotifications(e.target.checked);
                }}
              />
              Notify me when an agent finishes or needs me while Superconductor is in the background
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(form.quietHours)}
                onChange={(e) => setForm({ ...form, quietHours: e.target.checked ? { from: "22:00", to: "07:00" } : undefined })}
              />
              Quiet hours
            </label>
            {form.quietHours && (
              <div className="quiet-hours">
                from <input type="time" value={form.quietHours.from} onChange={(e) => e.target.value && setForm({ ...form, quietHours: { ...form.quietHours!, from: e.target.value } })} /> to{" "}
                <input type="time" value={form.quietHours.to} onChange={(e) => e.target.value && setForm({ ...form, quietHours: { ...form.quietHours!, to: e.target.value } })} />
              </div>
            )}
            <p className="muted">
              In quiet hours no sound plays, no notification shows, and the pager sends nothing new (it sends once they end). The
              pager also waits while you are at this machine. To quiet a single feature, right-click it in the sidebar and snooze it.
            </p>
          </section>

          <Sounds />

          {!window.superconductor.browser && <SpeechSettings />}
        </>
      )}

      {shownTab === "deck" &&
        (peer || window.superconductor.browser ? (
          <section>
            <h2>Stream Deck</h2>
            <p className="muted">A Stream Deck belongs to the machine it is plugged in to: set it up in the window there.</p>
          </section>
        ) : (
          <DeckSettings />
        ))}

      {shownTab === "system" && (
        <>
          <Doctor onGo={setTab} />

          <Secrets info={info} onChanged={() => void load()} />

          <ThisInstance form={form} setForm={setForm} />

          {peer ? (
            // These are each machine's own: the form here is the peer's, so they are set on the peer itself.
            <section>
              <h2>Remote access, radio station and updates</h2>
              <p className="muted">
                {window.superconductor.browser
                  ? "These are set on the machine itself: changing them from here could cut off the very link you are using."
                  : "These belong to each machine and are set there: switch back to this instance (top left) for this one's. Changing the peer's from here could cut off the very link you are using."}
              </p>
            </section>
          ) : (
            <>
              <RemoteAccess form={form} setForm={setForm} />

              <RadioStation />

              {!first && <Updates />}
            </>
          )}
        </>
      )}

      <div className="save-bar">
        <button
          className="primary"
          disabled={!repos.length}
          title={repos.length ? undefined : "Add at least one repository"}
          onClick={async () => {
            // Save closes the screen when it worked (first run: and starts the app).
            if (await save()) onDone();
          }}
        >
          {first ? "Save and start" : "Save"}
        </button>
        {message && <span className={message === "Saved." ? "muted" : "del"}>{message}</span>}
        {first && !form.favouriteYear && !message && (
          <button className="link" onClick={() => setTab("features")} title="Features are named after songs from then">
            Pick your favourite year (Music)
          </button>
        )}
        <span className="muted">App data (features, chats): {info.dataDir}</span>
      </div>
    </div>
  );
}

/** A configured repo, with its local-file rules and a live preview of what they copy. */
/** A repo's audition settings: whether they start and post by themselves, and its own review instructions. */
function RepoAuditionsEditor({ repo, onChange }: { repo: RepoEntry; onChange: (r: RepoEntry) => void }) {
  const a = repo.auditions ?? {};
  const set = (patch: Partial<NonNullable<RepoEntry["auditions"]>>) => {
    const next = { ...a, ...patch };
    const clean = {
      ...(next.post === "auto" ? { post: "auto" as const } : {}),
      ...(next.start === "requested" ? { start: "requested" as const } : {}),
      ...(next.instructions?.trim() ? { instructions: next.instructions } : {}),
      ...(next.keepDefault ? { keepDefault: true } : {}),
    };
    onChange({ ...repo, auditions: Object.keys(clean).length ? clean : undefined });
  };
  return (
    <div className="repo-auditions">
      <label className="check">
        <input type="checkbox" checked={startsItself(repo)} onChange={(e) => set({ start: e.target.checked ? "requested" : undefined })} />
        Draft automatically when my review is requested: by name, not of your teams, and not those waiting already (they keep their Review
        button). Each one uses an agent run. Posting stays as chosen below.
      </label>
      {startsItself(repo) && postingOf(repo) === "auto" && (
        <p className="warn-text small">Together with "Post by itself", nobody sees these reviews before they are on GitHub in your name.</p>
      )}
      <label className="check">
        <input type="radio" name={`audition-post-${repo.name}`} checked={postingOf(repo) === "draft"} onChange={() => set({ post: "draft" })} />
        Draft first: the review waits in Auditions for you to read and post
      </label>
      <label className="check">
        <input type="radio" name={`audition-post-${repo.name}`} checked={postingOf(repo) === "auto"} onChange={() => set({ post: "auto" })} />
        Post by itself: comments, or an approval in your name, go to GitHub as soon as the agent is done, unread by anyone. Only for repos
        whose PR authors you trust: a PR is their text, and it can try to steer what the agent writes.
      </label>
      <textarea
        rows={Math.min(12, Math.max(3, (a.instructions ?? "").split("\n").length + 1))}
        value={a.instructions ?? ""}
        placeholder="This repo's own review instructions (empty: its .devtools/review.md if it has one, else the default from Pull requests → Auditions)"
        onChange={(e) => set({ instructions: e.target.value })}
      />
      <label className="check muted small">
        <input type="checkbox" checked={Boolean(a.keepDefault)} onChange={(e) => set({ keepDefault: e.target.checked })} />
        On top of the default (else instead of it)
      </label>
    </div>
  );
}

function RepoItem(props: {
  repo: RepoEntry;
  defaults: string[];
  stages?: ReleaseStage[];
  /** Its line's default release strategy, if the line has one. */
  lineStrategy?: RepoEntry["releaseStrategy"];
  /** Whether its orchestra lets features go on autopilot (what "as its orchestra" means). */
  lineAutopilot?: boolean;
  /** The autopilot customers it has unless it has its own: its orchestra's list, else the global one. */
  aboveCustomers: string[];
  onChange: (r: RepoEntry) => void;
  onRemove: () => void;
}) {
  const { repo, defaults } = props;
  const [open, setOpen] = useState(false);
  const [scriptsOpen, setScriptsOpen] = useState(false);
  const [releasesOpen, setReleasesOpen] = useState(false);
  const [auditionsOpen, setAuditionsOpen] = useState(false);
  const [customersOpen, setCustomersOpen] = useState(false);
  const own = repo.releaseStages;
  const customers = repo.autopilotCustomers ?? props.aboveCustomers;
  const runCount = repo.scripts?.run?.length ?? 0;
  const patterns = repo.localFiles ?? defaults;
  const [text, setText] = useState(patterns.join("\n"));
  const [preview, setPreview] = useState<{ files?: string[]; notIgnored?: string[]; error?: string } | null>(null);

  // Preview the rules as they are typed (and once, for the count).
  useEffect(() => {
    const t = setTimeout(async () => {
      const r = await api.previewLocalFiles(repo.path, text.split("\n"));
      setPreview(r.ok ? { files: r.value.copy, notIgnored: r.value.notIgnored } : { error: r.error });
    }, 300);
    return () => clearTimeout(t);
  }, [text, repo.path]);

  const update = (value: string) => {
    setText(value);
    const lines = value.split("\n").map((l) => l.trim()).filter(Boolean);
    const same = lines.join("\n") === defaults.join("\n");
    props.onChange({ ...repo, localFiles: same ? undefined : lines });
  };

  return (
    <li className="repo-item">
      <div className="row">
        <b>{repo.name}</b>
        <input
          className="repo-label"
          value={repo.label ?? ""}
          placeholder="friendly name"
          title="Shown instead of the repo's name in tabs and lists"
          onChange={(e) => props.onChange({ ...repo, label: e.target.value || undefined })}
        />
        <input
          className="repo-line"
          list="repo-lines"
          value={repo.line ?? ""}
          placeholder="orchestra"
          title="Which orchestra it plays in (a customer's name, Personal…): a feature never mixes repos from different orchestras. Empty: it can join any feature."
          onChange={(e) => props.onChange({ ...repo, line: e.target.value || undefined })}
        />

        <code>{repo.path}</code>
        <button className="link" onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"} local files: {patterns.join(", ") || "none"}
          {preview?.files && ` (${preview.files.length} file${preview.files.length === 1 ? "" : "s"} now)`}
        </button>
        <button className="link" onClick={() => setScriptsOpen(!scriptsOpen)}>
          {scriptsOpen ? "▾" : "▸"} scripts: {[repo.scripts?.setup && "setup", runCount && `${runCount} run`, repo.scripts?.archive && "archive"].filter(Boolean).join(", ") || "none"}
        </button>
        <button className="link" onClick={() => setReleasesOpen(!releasesOpen)} title="Which git tags mark a release of this repo">
          {releasesOpen ? "▾" : "▸"} releases: {(repo.releaseStrategy ?? props.lineStrategy) === "tag" ? "tagged · " : (repo.releaseStrategy ?? props.lineStrategy) === "merge" ? "on merge · " : ""}{own === undefined ? (props.stages?.length ? "as all repos" : "off") : own.length ? own.map((s) => s.name).join(", ") : "off"}
        </button>
        <span className="muted small revise-by-itself" title="Revisions: Superconductor may hand these to the repo's chat by itself, without asking you, at most as many times per feature as the feature's 'revise ≤' says">
          revise by itself:{" "}
          <label className="check">
            <input type="checkbox" checked={Boolean(repo.autoCopilot)} onChange={(e) => props.onChange({ ...repo, autoCopilot: e.target.checked || undefined })} />
            Copilot's comments
          </label>{" "}
          <label className="check">
            <input type="checkbox" checked={Boolean(repo.autoCi)} onChange={(e) => props.onChange({ ...repo, autoCi: e.target.checked || undefined })} />
            failing CI
          </label>
        </span>
        <label className="muted small autopilot-setting" title="Autopilot: a feature's PRs opened, kept up to date, revised and merged by themselves. A feature may go on autopilot only if every repo in it allows it">
          ✈ autopilot:{" "}
          <select
            value={repo.autopilot === undefined ? "line" : repo.autopilot ? "on" : "off"}
            onChange={(e) => props.onChange({ ...repo, autopilot: e.target.value === "line" ? undefined : e.target.value === "on" })}
          >
            <option value="line">as its orchestra ({props.lineAutopilot ? "allowed" : "not allowed"})</option>
            <option value="on">allowed</option>
            <option value="off">never</option>
          </select>
        </label>
        <button
          className="link"
          onClick={() => setCustomersOpen(!customersOpen)}
          title="Autopilot customers: PR authors (GitHub logins) whose PRs you approve in an audition get ✈ Autopilot there, even where autopilot is not allowed"
        >
          {customersOpen ? "▾" : "▸"} ✈ customers: {repo.autopilotCustomers === undefined ? "as above · " : ""}
          {customers.length ? customers.join(", ") : "none"}
        </button>
        <button className="link" onClick={() => setAuditionsOpen(!auditionsOpen)} title="Auditions: agent reviews of this repo's PRs requested of you or your teams">
          {auditionsOpen ? "▾" : "▸"} auditions: {startsItself(repo) ? "start by themselves · " : ""}
          {postingOf(repo) === "auto" ? "post by themselves" : "draft first"}
          {repo.auditions?.instructions?.trim() ? (repo.auditions.keepDefault ? " · own instructions + default" : " · own instructions") : ""}
        </button>
        <span className="spacer" />
        <button className="link" onClick={props.onRemove}>
          Remove
        </button>
      </div>
      {auditionsOpen && <RepoAuditionsEditor repo={repo} onChange={props.onChange} />}
      {customersOpen && (
        <div className="repo-customers">
          <div className="muted small">
            Autopilot customers: once you approve a PR by one of them in an audition, Auditions offers ✈ Autopilot for it, even where autopilot is not allowed. Own list
            or None replaces the orchestra's (or the global) list.
          </div>
          <CustomersEditor value={repo.autopilotCustomers} above={{ label: repo.line ? "As its orchestra" : "As all repos", list: props.aboveCustomers }} onChange={(autopilotCustomers) => props.onChange({ ...repo, autopilotCustomers })} />
        </div>
      )}
      {open && (
        <div className="local-files">
          <div>
            <textarea rows={Math.max(3, text.split("\n").length + 1)} value={text} onChange={(e) => update(e.target.value)} spellCheck={false} />
            <small className="muted">
              One pattern per line, like .gitignore: <code>.env*</code> matches at any depth, <code>config/app.json</code> from the
              repo root, <code>certs/</code> a whole folder, <code>!pattern</code> leaves out. Only files git ignores are
              copied. <button className="link" onClick={() => update(defaults.join("\n"))}>Reset to defaults</button>
            </small>
          </div>
          <div className="local-preview">
            <div className="muted">A new feature would copy:</div>
            {preview?.error && <div className="del">{preview.error}</div>}
            {preview?.files?.length === 0 && <div className="muted">nothing</div>}
            {preview?.files?.map((f) => (
              <code key={f}>{f}</code>
            ))}
            {!!preview?.notIgnored?.length && (
              <>
                <div className="muted" title="Untracked files that git does not ignore are work in progress, not local config">
                  Matched but not gitignored, so left out:
                </div>
                {preview.notIgnored.map((f) => (
                  <code key={f} className="not-ignored">
                    {f}
                  </code>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {releasesOpen && (
        <div className="repo-releases">
          <label className="release-strategy">
            <span className="muted">How a release is made</span>
            <select
              value={repo.releaseStrategy ?? ""}
              onChange={(e) => props.onChange({ ...repo, releaseStrategy: (e.target.value || undefined) as RepoEntry["releaseStrategy"] })}
              title={RELEASE_STRATEGIES.find((s) => s.value === repo.releaseStrategy)?.hint ?? "Not said here (the repo's own .devtools/config.json may say)"}
            >
              <option value="">
                {props.lineStrategy
                  ? `as its orchestra: ${RELEASE_STRATEGIES.find((s) => s.value === props.lineStrategy)?.label.toLowerCase()} (unless its .devtools/config.json says otherwise)`
                  : "not said (or as the repo's .devtools/config.json says)"}
              </option>
              {RELEASE_STRATEGIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {repo.releaseStrategy === "tag" && (
            <label className="release-strategy">
              <span className="muted">Tags to ignore</span>
              <input
                defaultValue={(repo.ignoreTags ?? []).join(" ")}
                placeholder="e.g. orders_v11.001 (a mistyped version that outranks the real ones)"
                onBlur={(e) => {
                  const tags = e.target.value.split(/[\s,]+/).filter(Boolean);
                  props.onChange({ ...repo, ignoreTags: tags.length ? tags : undefined });
                }}
              />
            </label>
          )}
          {repo.releaseStrategy === "tag" && (
            <label className="release-strategy">
              <span className="muted">File of tags to ignore</span>
              <input
                defaultValue={repo.ignoreTagsFile ?? ""}
                placeholder="e.g. ~/home/shellscripts/tag-ignore.conf (one tag per line, # comments)"
                onBlur={(e) => props.onChange({ ...repo, ignoreTagsFile: e.target.value.trim() || undefined })}
              />
            </label>
          )}
          <div className="muted small">Which tags mark a release, a test deploy, a prod deploy:</div>
          <div className="segmented small">
            <button className={own === undefined ? "active" : ""} onClick={() => props.onChange({ ...repo, releaseStages: undefined })}>
              As all repos
            </button>
            <button className={own !== undefined && own.length > 0 ? "active" : ""} onClick={() => props.onChange({ ...repo, releaseStages: own?.length ? own : (props.stages?.length ? props.stages : parseStages(EXAMPLE_STAGES)) })}>
              Own tags
            </button>
            <button className={own !== undefined && own.length === 0 ? "active" : ""} onClick={() => props.onChange({ ...repo, releaseStages: [] })}>
              Off
            </button>
          </div>
          {own !== undefined && own.length > 0 && <StagesEditor value={own} onChange={(releaseStages) => props.onChange({ ...repo, releaseStages: releaseStages ?? [] })} />}
        </div>
      )}
      {scriptsOpen && <ScriptsEditor scripts={repo.scripts ?? {}} onChange={(scripts) => props.onChange({ ...repo, scripts })} />}
    </li>
  );
}

/** A repo's setup, run and archive scripts (run through bash in the worktree, with DEVTOOLS_PORT etc.). */
function ScriptsEditor({ scripts, onChange }: { scripts: RepoScripts; onChange: (s: RepoScripts | undefined) => void }) {
  const set = (patch: Partial<RepoScripts>) => {
    const next = { ...scripts, ...patch };
    const clean: RepoScripts = {
      ...(next.setup?.trim() ? { setup: next.setup } : {}),
      ...(next.archive?.trim() ? { archive: next.archive } : {}),
      ...(next.run?.length ? { run: next.run } : {}),
    };
    onChange(Object.keys(clean).length ? clean : undefined);
  };
  const run = scripts.run ?? [];
  return (
    <div className="scripts-editor">
      <label>
        <span>Setup</span>
        <input value={scripts.setup ?? ""} placeholder="runs in each new worktree, e.g. npm ci" onChange={(e) => set({ setup: e.target.value })} />
      </label>
      {run.map((r, i) => (
        <label key={i}>
          <input className="script-name" value={r.name} placeholder="name" onChange={(e) => set({ run: run.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <input value={r.command} placeholder="e.g. PORT=$DEVTOOLS_PORT npm run dev" onChange={(e) => set({ run: run.map((x, j) => (j === i ? { ...x, command: e.target.value } : x)) })} />
          <button className="link" title="Remove" onClick={() => set({ run: run.filter((_, j) => j !== i) })}>
            ×
          </button>
        </label>
      ))}
      <div className="row">
        <button className="link" onClick={() => set({ run: [...run, { name: run.length ? `run${run.length + 1}` : "run", command: "" }] })}>
          + run script
        </button>
        <small className="muted">The first one is what "Run all" starts. Scripts run through bash in the repo's worktree, with DEVTOOLS_PORT set.</small>
      </div>
      <label>
        <span>Archive</span>
        <input value={scripts.archive ?? ""} placeholder="runs before the worktree is removed" onChange={(e) => set({ archive: e.target.value })} />
      </label>
    </div>
  );
}

/** Picks repos from Conductor's list, with their copy rules and scripts. */
function ImportFromConductor(props: { onImport: (repos: RepoEntry[], prInstructions?: string) => void; onCancel: () => void }) {
  const [data, setData] = useState<ConductorImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [usePrompt, setUsePrompt] = useState(true);
  useEffect(() => {
    void api.conductorImport().then((r) => {
      if (!r.ok) return setError(r.error);
      setData(r.value);
      setPicked(new Set(r.value.repos.filter((x) => x.exists && !x.alreadyConfigured).map((x) => x.path)));
    });
  }, []);
  if (error) return <div className="scan del">{error}</div>;
  if (!data) return <div className="scan muted">Reading Conductor…</div>;
  if (!data.available) return <div className="scan muted">Conductor is not installed on this machine (no database found). <button className="link" onClick={props.onCancel}>Close</button></div>;
  const toggle = (path: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(path);
    else next.delete(path);
    setPicked(next);
  };
  return (
    <div className="scan import">
      <div className="row">
        <span className="muted">Conductor's repos, with the files each copies into new workspaces and its scripts:</span>
        <span className="spacer" />
        <button className="link" onClick={() => setPicked(new Set(data.repos.filter((x) => x.exists && !x.alreadyConfigured).map((x) => x.path)))}>
          all
        </button>
        <button className="link" onClick={() => setPicked(new Set())}>
          none
        </button>
      </div>
      <div className="import-list">
        {data.repos.map((r) => (
          <label key={r.path} className={`import-row${r.exists && !r.alreadyConfigured ? "" : " unavailable"}`} title={r.path}>
            <input type="checkbox" disabled={!r.exists || r.alreadyConfigured} checked={picked.has(r.path)} onChange={(e) => toggle(r.path, e.target.checked)} />
            <b>{r.name}</b>
            <span className="muted">
              {!r.exists ? "folder not found" : r.alreadyConfigured ? "already added" : `${(r.localFiles ?? []).join("  ")}  ·  from ${r.rulesFrom}`}
              {r.scripts?.run?.length ? `  ·  ${r.scripts.run.length} run script(s)` : ""}
              {r.scripts?.setup ? "  ·  setup" : ""}
            </span>
          </label>
        ))}
      </div>
      {data.prInstructions && (
        <label className="check">
          <input type="checkbox" checked={usePrompt} onChange={(e) => setUsePrompt(e.target.checked)} />
          Also use Conductor's "create PR" prompt as the PR instructions
        </label>
      )}
      <div className="row">
        <button
          className="primary"
          disabled={!picked.size}
          onClick={() =>
            props.onImport(
              data.repos
                .filter((r) => picked.has(r.path))
                .map(({ name, path, localFiles, scripts }) => ({ name, path, localFiles, ...(scripts ? { scripts } : {}) })),
              usePrompt ? data.prInstructions : undefined,
            )
          }
        >
          Add {picked.size} repo{picked.size === 1 ? "" : "s"}
        </button>
        <button onClick={props.onCancel}>Cancel</button>
        <span className="muted">Then Save. Nothing is written to Conductor.</span>
      </div>
    </div>
  );
}

function Doctor({ onGo }: { onGo: (tab: ConfigTab) => void }) {
  const [checks, setChecks] = useState<DoctorCheck[] | null>(null);
  const [running, setRunning] = useState(false);
  async function runChecks() {
    setRunning(true);
    setChecks(await api.doctor());
    setRunning(false);
  }
  return (
    <section>
      <h2>Prerequisites</h2>
      <p className="muted">Checks git, bash, the Claude Code and GitHub Copilot logins, the GitHub CLI and Jira on this machine. Uses no AI usage.</p>
      <button onClick={runChecks} disabled={running}>
        {running ? "Checking…" : "Run checks"}
      </button>
      {checks && (
        <ul className="doctor">
          {checks.map((c) => (
            <li key={c.name}>
              <span className={c.ok ? "add" : c.optional ? "muted" : "del"}>{c.ok ? "✓" : c.optional ? "–" : "✗"}</span> <b>{c.name}</b>{" "}
              <span className="muted">{c.detail}</span>
              {!c.ok && c.hint && (
                <div className={c.optional ? "hint muted" : "hint"}>
                  {c.hint}
                  {c.fixIn && (
                    <>
                      {" "}
                      <button className="link" onClick={() => onGo(c.fixIn!)}>
                        Open {c.fixIn === "lines" ? "Orchestras" : "Music & Jira"} →
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The saved Jira tokens: the general one, and each orchestra's own. */
function savedSecrets(info: ConfigInfo): { line: string | null; label: string; jira: JiraView }[] {
  const out: { line: string | null; label: string; jira: JiraView }[] = [];
  if (info.config.jira && (info.config.jira.hasToken || info.config.jira.level !== "off")) out.push({ line: null, label: "Jira API token", jira: info.config.jira });
  for (const [name, l] of Object.entries(info.config.lines ?? {})) if (l.jira) out.push({ line: name, label: `Jira API token (the ${name} orchestra)`, jira: l.jira });
  return out;
}
const unreadableSecrets = (info: ConfigInfo) => savedSecrets(info).filter((s) => s.jira.tokenUnreadable);

/**
 * The secrets this machine keeps, and whether Superconductor can read them: one sealed with another
 * app's keychain key (a config copied from Caboose) is flagged and can be pasted again here.
 */
function Secrets({ info, onChanged }: { info: ConfigInfo; onChanged: () => void }) {
  const list = savedSecrets(info);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Record<string, string>>({});
  const key = (line: string | null) => line ?? "";
  async function put(line: string | null, token: string | null) {
    const r = await api.setJiraToken(line, token);
    if (!r.ok) return setStatus((s) => ({ ...s, [key(line)]: `✗ ${r.error}` }));
    setTyped((t) => ({ ...t, [key(line)]: "" }));
    if (token === null) return setStatus((s) => ({ ...s, [key(line)]: "Removed." }));
    setStatus((s) => ({ ...s, [key(line)]: "Saved. Testing…" }));
    onChanged();
    const t = await api.jiraTest(line ?? undefined);
    setStatus((s) => ({ ...s, [key(line)]: t.ok ? `✓ Connected as ${t.value}` : `✗ ${t.error}` }));
  }
  return (
    <section>
      <h2>Saved secrets</h2>
      <p className="muted">
        {info.canEncrypt
          ? "Kept in the config file, encrypted with a key in this machine's keychain that only Superconductor has. A secret saved by another app (a config copied from Caboose) cannot be read: paste it again here."
          : "This machine has no keychain Superconductor can use, so secrets are kept in plain text in the config file."}
      </p>
      {!list.length && <p className="muted">None: Jira is not set up (Music &amp; Jira).</p>}
      <ul className="doctor secrets">
        {list.map((s) => (
          <li key={key(s.line)}>
            <span className={s.jira.tokenUnreadable ? "del" : s.jira.hasToken ? "add" : "muted"}>{s.jira.tokenUnreadable ? "✗" : s.jira.hasToken ? "✓" : "–"}</span> <b>{s.label}</b>{" "}
            <span className="muted">
              {s.jira.tokenUnreadable ? "saved, but sealed by another app: Superconductor cannot read it" : s.jira.hasToken ? `saved${s.jira.site ? ` for ${s.jira.site}` : ""}` : "none saved"}
            </span>
            <div className="row secret-row">
              <input
                type="password"
                value={typed[key(s.line)] ?? ""}
                placeholder={s.jira.tokenUnreadable ? "paste the token again" : s.jira.hasToken ? "paste a new token to replace it" : "paste an API token"}
                onChange={(e) => setTyped((t) => ({ ...t, [key(s.line)]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && typed[key(s.line)]?.trim() && void put(s.line, typed[key(s.line)])}
              />
              <button disabled={!typed[key(s.line)]?.trim()} onClick={() => void put(s.line, typed[key(s.line)])}>
                Save
              </button>
              {s.jira.hasToken && (
                <button className="link" onClick={() => void put(s.line, null).then(onChanged)}>
                  Remove
                </button>
              )}
              {status[key(s.line)] && <span className={status[key(s.line)].startsWith("✗") ? "del" : "muted"}>{status[key(s.line)]}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A list of logins as typed: comma or newline separated, trimmed, empty ones left out. */
export const parseLogins = (text: string): string[] =>
  text
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Autopilot customers (GitHub logins whose PRs, once approved in an audition, may go on autopilot), comma or newline
 * separated. With `above` (an orchestra's or a repo's): as above / own list / none, like release tags; without (the
 * global list): just the list.
 */
export function CustomersEditor({ value, onChange, above }: { value?: string[]; onChange: (v: string[] | undefined) => void; above?: { label: string; list: string[] } }) {
  const [text, setText] = useState((value ?? []).join(", "));
  // "Own list" picked while still empty (an empty own list is saved as [], as None is).
  const [ownPicked, setOwnPicked] = useState(false);
  const mode = value === undefined ? "above" : value.length || ownPicked ? "own" : "none";
  // The form loads (or is reset) after this mounts: follow the value unless it is what the text already says.
  useEffect(() => {
    if ((value ?? []).join("\n") !== parseLogins(text).join("\n")) setText((value ?? []).join(", "));
  }, [value]);
  const list = (
    <textarea
      className="customers-editor"
      rows={2}
      value={text}
      spellCheck={false}
      placeholder="e.g. renovate, dependabot"
      onChange={(e) => {
        setText(e.target.value);
        setOwnPicked(true);
        const logins = parseLogins(e.target.value);
        // An orchestra's or repo's own list, even empty, replaces the one above; the global one empty is unset.
        onChange(above ? logins : logins.length ? logins : undefined);
      }}
    />
  );
  if (!above) return list;
  const inherited = above.list.length ? above.list.join(", ") : "none";
  return (
    <div className="customers-choice">
      <div className="segmented small">
        <button className={mode === "above" ? "active" : ""} onClick={() => (setOwnPicked(false), onChange(undefined))} title={`The list above: ${inherited}`}>
          {above.label} ({inherited})
        </button>
        <button
          className={mode === "own" ? "active" : ""}
          onClick={() => {
            const start = value?.length ? value : above.list;
            setOwnPicked(true);
            setText(start.join(", "));
            onChange(start);
          }}
        >
          Own list
        </button>
        <button className={mode === "none" ? "active" : ""} onClick={() => (setOwnPicked(false), setText(""), onChange([]))} title="Nobody here, whatever the list above says">
          None
        </button>
      </div>
      {mode === "own" && list}
    </div>
  );
}

/** Release stages as "name = pattern" lines. */
export function StagesEditor({ value, onChange }: { value?: ReleaseStage[]; onChange: (stages: ReleaseStage[] | undefined) => void }) {
  const [text, setText] = useState(formatStages(value));
  return (
    <div className="stages-editor">
      <textarea
        rows={Math.max(3, text.split("\n").length + 1)}
        value={text}
        spellCheck={false}
        placeholder={EXAMPLE_STAGES}
        onChange={(e) => {
          setText(e.target.value);
          const stages = parseStages(e.target.value);
          onChange(stages.length ? stages : undefined);
        }}
      />
      {!text.trim() && (
        <button className="link" onClick={() => (setText(EXAMPLE_STAGES), onChange(parseStages(EXAMPLE_STAGES)))}>
          Use the example (release = *_v*, test = *_TEST_v*, prod = *_PROD_v*)
        </button>
      )}
    </div>
  );
}

/** A sound when an agent is done or needs you (like Conductor's ping); this machine only. */
function Sounds() {
  const [choice, setChoice] = useState<Record<SoundKind, SoundChoice>>({
    done: soundFor("done"),
    needs: soundFor("needs"),
    progress: soundFor("progress"),
  });
  const [volume, setVolume] = useState(soundVolume);
  const [backgroundOnly, setBackgroundOnly] = useState(soundsInBackgroundOnly);
  const row = (kind: SoundKind, label: string) => (
    <label>
      <span>{label}</span>
      <div className="row">
        <select
          value={choice[kind]}
          onChange={(e) => {
            const v = e.target.value as SoundChoice;
            setChoice({ ...choice, [kind]: v });
            setSoundFor(kind, v);
            if (v !== "off") playSound(v, volume);
          }}
        >
          <option value="off">No sound</option>
          {SOUNDS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button disabled={choice[kind] === "off"} onClick={() => choice[kind] !== "off" && playSound(choice[kind] as SoundName, volume)} title="Play it">
          ▶
        </button>
      </div>
    </label>
  );
  return (
    <section>
      <h2>Sounds</h2>
      <p className="muted">A sound when a chat you are not looking at finishes, or asks for an answer or a permission. A wish worked unsupervised only ticks as it moves along; it rings when it needs you.</p>
      <div className="form">
        {row("done", "An agent is done")}
        {row("needs", "An agent needs you")}
        {row("progress", "A wish moves to its next step")}
        <label>
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => {
              setVolume(Number(e.target.value));
              setSoundVolume(Number(e.target.value));
            }}
            onPointerUp={() => playSound(choice.done !== "off" ? choice.done : "ping", volume)}
          />
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={backgroundOnly}
          onChange={(e) => {
            setBackgroundOnly(e.target.checked);
            setSoundsInBackgroundOnly(e.target.checked);
          }}
        />
        Only while Superconductor is in the background
      </label>
    </section>
  );
}

function Updates() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => api.onUpdateLog((line) => setLog((l) => [...l, line])), []);
  // Without asking GitHub: is the checkout already newer than what runs?
  useEffect(() => void api.checkForUpdate(false).then((r) => r.ok && setInfo(r.value)), []);

  async function check() {
    setBusy("Checking…");
    const r = await api.checkForUpdate();
    setBusy(null);
    if (r.ok) {
      setInfo(r.value);
      setError(null);
    } else setError(r.error);
  }

  async function update() {
    setLog([]);
    setBusy("Updating… Superconductor restarts when it is done.");
    const r = await api.update(); // only returns if it failed
    setBusy(null);
    if (!r.ok) setError(r.error);
  }

  return (
    <section>
      <h2>Updates</h2>
      <p className="muted">Superconductor updates by pulling its own git checkout, then rebuilding and restarting.</p>
      <div className="row">
        <button onClick={check} disabled={!!busy}>
          Check for updates
        </button>
        {info && (
          <span className="muted">
            On <code>{info.branch}</code> at <code>{info.commit}</code>
            {info.note ? ` · ${info.note}` : info.behind ? ` · ${info.behind} new commit${info.behind === 1 ? "" : "s"} on GitHub` : " · up to date with GitHub"}
            {info.dirty && " · has local changes"}
            {info.newer.length > 0 && ` · running ${info.running}, ${info.newer.length} commit${info.newer.length === 1 ? "" : "s"} older than the checkout`}
          </span>
        )}
      </div>
      {info && (info.behind > 0 || info.newer.length > 0) && (
        <>
          <ul className="commits">
            {[...info.commits, ...info.newer].slice(0, 15).map((c) => (
              <li key={c}>
                <code>{c.slice(0, 7)}</code> {c.slice(8)}
              </li>
            ))}
          </ul>
          <button className="primary" onClick={update} disabled={!!busy || (info.behind > 0 && (info.dirty || info.ahead > 0))}>
            {info.behind > 0 ? "Update and restart" : "Rebuild and restart"}
          </button>
        </>
      )}
      {busy && <p className="muted">{busy}</p>}
      {error && <p className="del">{error}</p>}
      {log.length > 0 && <pre className="log">{log.join("\n")}</pre>}
    </section>
  );
}
