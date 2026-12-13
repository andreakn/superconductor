import { useEffect, useRef, useState } from "react";
import { StartFromPicker } from "./StartFrom.tsx";
import type { StartFrom } from "../../shared/types.ts";
import { type Agent, type AgentProfile, DEFAULT_PROFILES, defaultProfileName } from "../../shared/chat.ts";
import { useAgentChoices } from "./agents.ts";
import { isTouchOnly } from "./touch.ts";
import { leadingKey } from "../../shared/jirakey.ts";
import { taskKeyFor } from "./jiraCheck.ts";
import { type Prefill, prefillDraft } from "../../shared/prefill.ts";
import { lineConfig, linesOf, reposFor } from "../../shared/lines.ts";
import { type ConfigView, FEATURE_SIZES, type Feature, type FeatureSize, type JiraIssue, type RepoEntry } from "../../shared/types.ts";

import { repoLabel } from "./labels.ts";
import { CustomModels, useAgentModels, profileSummary } from "./Profiles.tsx";
import { LampIcon } from "./GenieArt.tsx";
import { GenieWish, WISH_HINT } from "./GenieWish.tsx";
import { AddRepo } from "./RepoPicker.tsx";
import { askConfirm, CloseX } from "./Dialog.tsx";

const api = window.superconductor;
const LAST_LINE = "superconductor-new-feature-line";
const LAST_SETUP = "superconductor-new-feature-last-setup";
const DRAFT = "superconductor-new-feature-draft";

/** The sizes, and a wish: picked like a size, but it adds a wish to a repo instead of making a feature. */
type Kind = FeatureSize | "wish";

/** What is half-written in the dialog: kept when it is closed without creating, until created or cleared. */
type Draft = {
  text: string;
  key: string;
  agent: Agent;
  line: string;
  size: Kind;
  profile: string;
  customModels: AgentProfile["models"];
  picked: string[];
  from: Record<string, StartFrom>;
};
function readDraft(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as Draft | null;
    return d && typeof d.text === "string" && Array.isArray(d.picked) ? d : null;
  } catch {
    return null;
  }
}

/** How the last feature was started here: "Same setup as last" picks it all again (not its text, task or branches). */
type Setup = { agent: Agent; line: string; size: FeatureSize; profile: string; repos: string[]; customModels?: AgentProfile["models"] };
/** The profile choice that means "pick the models myself". */
const CUSTOM = "\u0000custom";
function lastSetup(): Setup | null {
  try {
    const s = JSON.parse(localStorage.getItem(LAST_SETUP) ?? "null") as Setup | null;
    return s && Array.isArray(s.repos) ? s : null;
  } catch {
    return null;
  }
}

/**
 * Like Conductor's: one optional text box, plus the repos to start with.
 * Repos picked here get their worktrees right away, with no prompt needed;
 * with a description too, the conductor (the central chat) starts on it
 * (and proposes more repos if it needs them). Nothing at all makes an empty
 * feature to build out.
 */
/** `folder`: the name of the sidebar folder the feature goes into (Make music here, on a folder). */
export function NewFeature({ config, prefill, folder, onCreated, onCancel }: { config: ConfigView; prefill?: Prefill | null; folder?: string; onCreated: (f: Feature) => void; onCancel: () => void }) {
  // Lines appear here once a repo is on one; the last one used is picked again.
  const lines = linesOf(config.repos ?? []);
  const profiles = config.agentProfiles?.length ? config.agentProfiles : DEFAULT_PROFILES;
  /** The dialog as it opens with nothing written: what Clear goes back to. */
  const fresh = (): Draft => {
    const lastLine = localStorage.getItem(LAST_LINE) ?? "";
    return {
      text: "",
      key: "",
      agent: config.defaultAgent ?? "claude",
      line: lines.includes(lastLine) ? lastLine : "",
      size: "piece",
      // The agent profile: always the default one (else the first), never the last one used: a feature that
      // needed "critical" must not make the next ones run on it unnoticed. "Same setup as last" picks it again.
      profile: defaultProfileName(profiles, config.defaultProfile) ?? "",
      customModels: {},
      picked: [],
      from: {},
    };
  };
  /** The concerts of a line's Jira (as the picker below offers them). */
  const concertsOf = (l: string) => {
    const j = lineConfig(config, l || undefined).jira;
    return j && (j.level ?? "off") !== "off" ? (j.concerts ?? []).map((c) => c.name) : [];
  };
  // From a Planning issue: the issue on a fresh dialog, for this opening only (the saved draft stays as it is, unused).
  // Else a draft left by closing the dialog, as far as it still fits the config; else a fresh one.
  const [{ start, startConcert }] = useState(() => {
    const f = fresh();
    if (prefill) {
      const p = prefillDraft(f, prefill, lines, concertsOf);
      return { start: p.draft, startConcert: p.concert };
    }
    return { start: restoreDraft(f), startConcert: "" };
  });
  function restoreDraft(f: Draft): Draft {
    const d = readDraft();
    if (!d) return f;
    return {
      ...f,
      ...d,
      line: !d.line || lines.includes(d.line) ? d.line : f.line,
      profile: d.profile === CUSTOM || profiles.some((p) => p.name === d.profile) ? d.profile : f.profile,
    };
  }
  const [text, setText] = useState(start.text);
  const [agent, setAgent] = useState<Agent>(start.agent);
  const [line, setLine] = useState(start.line);
  // The chosen line's Jira (its own, or the general one).
  const jira = lineConfig(config, line || undefined).jira;
  const level = jira?.level ?? "off";
  const jiraReady = level !== "off" && Boolean(jira?.site && jira?.email && jira?.hasToken) && !jira?.tokenUnreadable;
  const [key, setKey] = useState(start.key);
  // The concert (a Jira filter or board) its new task and subtasks are made to match: one of the line's.
  const concerts = level !== "off" ? (jira?.concerts ?? []) : [];
  const [concertPick, setConcert] = useState(startConcert);
  const concert = concerts.some((c) => c.name === concertPick) ? concertPick : "";
  // The repos to start with: those the orchestra can have (all, with none chosen).
  const [picked, setPicked] = useState<string[]>(start.picked);
  /** Per picked repo: an existing branch or PR to take over instead of a new branch. */
  const [from, setFrom] = useState<Record<string, StartFrom>>(start.from);
  const available = reposFor(config.repos ?? [], line || undefined);
  const toggle = (name: string) => {
    if (picked.includes(name)) return setPicked(picked.filter((p) => p !== name));
    // A repo in an orchestra, with none chosen yet: the feature is that orchestra's.
    const own = (config.repos ?? []).find((r) => r.name === name)?.line;
    if (!line && own) {
      setLine(own);
      setPicked([...picked.filter((p) => reposFor(config.repos ?? [], own).some((r) => r.name === p)), name]);
    } else setPicked([...picked, name]);
  };
  // Another orchestra: only its repos (and those in none) stay picked.
  useEffect(() => setPicked((p) => p.filter((n) => available.some((r) => r.name === n))), [line]);
  const [size, setSize] = useState<Kind>(start.size);
  /** The feature size to go back to from a wish: the one picked before it, else the last feature's, else the default. */
  const featureSize = useRef<FeatureSize>(start.size !== "wish" ? start.size : (lastSetup()?.size ?? "piece"));
  if (size !== "wish") featureSize.current = size;
  /** "custom": this feature's own models (per agent: the conductor's and repo chats'). */
  const [customModels, setCustomModels] = useState<AgentProfile["models"]>(start.customModels);
  const [profile, setProfile] = useState(start.profile);
  // Keep what is written so far (cancelling, Escape or a reload loses nothing); nothing is kept for an untouched dialog.
  // An empty wish is not kept: the dialog opens on a feature again.
  const now: Draft = { text, key, agent, line, size: size === "wish" && !text.trim() ? fresh().size : size, profile, customModels, picked, from: Object.fromEntries(Object.entries(from).filter(([r]) => picked.includes(r))) };
  const dirty = JSON.stringify(now) !== JSON.stringify(fresh());
  // Opened from a Planning issue: the saved draft is left alone until the user changes something here.
  const edited = useRef(!prefill);
  if (JSON.stringify(now) !== JSON.stringify(start) || concert !== startConcert) edited.current = true;
  useEffect(() => {
    if (!edited.current) return;
    if (dirty) localStorage.setItem(DRAFT, JSON.stringify(now));
    else localStorage.removeItem(DRAFT);
  }, [dirty, JSON.stringify(now), concert]);
  const clear = async () => {
    if (!(await askConfirm("Clear the new feature? What you wrote and picked here is lost."))) return;
    const f = fresh();
    setText(f.text);
    setKey(f.key);
    setAgent(f.agent);
    setLine(f.line);
    setSize(f.size);
    setProfile(f.profile);
    setCustomModels(f.customModels);
    setPicked(f.picked);
    setFrom(f.from);
    setError(null);
    localStorage.removeItem(DRAFT);
    input.current?.focus();
  };
  const models = useAgentModels(agent);
  const agents = useAgentChoices();
  const [mine, setMine] = useState<JiraIssue[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // The last setup, as far as it still fits this machine's config (repos and orchestras that still exist).
  const last = (() => {
    const s = lastSetup();
    if (!s) return null;
    const lineOk = !s.line || lines.includes(s.line);
    const repos = s.repos.filter((n) => reposFor(config.repos ?? [], lineOk ? s.line || undefined : undefined).some((r) => r.name === n));
    return { ...s, line: lineOk ? s.line : "", repos, profile: s.profile === CUSTOM || profiles.some((p) => p.name === s.profile) ? s.profile : profile };
  })();
  const sameAsLast = Boolean(last) && last!.agent === agent && last!.line === line && last!.size === size && last!.profile === profile && last!.repos.join() === picked.join();
  const useLast = () => {
    if (!last) return;
    if (agents.some((a) => a.value === last.agent)) setAgent(last.agent);
    setLine(last.line);
    setSize(last.size);
    setProfile(last.profile);
    if (last.customModels) setCustomModels(last.customModels);
    setPicked(last.repos);
    setFrom({});
    input.current?.focus();
  };

  // Back to a draft: the cursor goes where the writing left off.
  useEffect(() => {
    const el = input.current;
    if (isTouchOnly()) return; // focusing would raise the on-screen keyboard
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    setMine([]);
    if (jiraReady) void api.jiraMyIssues(line || undefined).then((r) => r.ok && setMine(r.value));
  }, [jiraReady, line]);

  async function create() {
    if (busy || size === "wish") return;
    // A description that starts with a key ("SHOP-8259 Feature toggle…") gives the task too.
    const task = key.trim() || (level !== "off" ? (leadingKey(text) ?? "") : "");
    if (level === "required" && !task) return setError("Jira is required: give the feature a task (key or URL).");
    // A sketch is too small to track: Jira is only asked for where it is required.
    if (level === "expected" && size !== "sketch" && !task && !(await askConfirm("Create the feature without a Jira task?"))) return;
    setBusy(true);
    setError(null);
    // An epic: a story under it is offered to link instead (named after the description's first line).
    const firstLine = text.trim().split("\n")[0].replace(/^\s*[A-Za-z][A-Za-z0-9_]+-\d+[\s:.-]*/, "").trim().slice(0, 120);
    const linked = task && level !== "off" ? await taskKeyFor(task, firstLine, line || undefined, concert || undefined) : task;
    if (task && !linked) return setBusy(false);
    localStorage.setItem(LAST_LINE, line);
    const r = await api.createFeature({ text: text.trim() || undefined, jira: linked ? { key: linked } : undefined, ...(concert ? { concert } : {}), agent, ...(line ? { line } : {}), ...(size !== "piece" ? { size } : {}), ...(picked.length ? { repos: picked } : {}), ...(Object.keys(from).some((r) => picked.includes(r)) ? { from: Object.fromEntries(Object.entries(from).filter(([r]) => picked.includes(r))) } : {}), ...(profile === CUSTOM ? { customModels } : profile ? { profile } : {}) });
    setBusy(false);
    if (r.ok) {
      localStorage.setItem(LAST_SETUP, JSON.stringify({ agent, line, size, profile, repos: picked, ...(profile === CUSTOM ? { customModels } : {}) } satisfies Setup));
      if (edited.current) localStorage.removeItem(DRAFT);
      onCreated(r.value);
    } else setError(r.error);
  }

  const sizes = (
    <div className="segmented small">
        {FEATURE_SIZES.map((s) => (
          <button key={s.value} className={size === s.value ? "active" : ""} onClick={() => setSize(s.value)} title={s.hint}>
            {s.label}
          </button>
        ))}
        <button className={size === "wish" ? "active" : ""} onClick={() => setSize("wish")} title={WISH_HINT}>
          <LampIcon /> wish
        </button>
    </div>
  );

  // A wish: the genie instead of the feature's setup. What is written carries over both ways; a wish made uses it up.
  if (size === "wish")
    return (
      <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
        <div className="dialog new-feature-dialog wishing" role="dialog">
          <div className="row">
            <h2>Make a wish</h2>
            <span className="spacer" />
            <button className="link" onClick={() => setSize(featureSize.current)} title="Make a feature of what is written instead">
              ← a feature instead
            </button>
            <CloseX onClose={onCancel} />
          </div>
          <GenieWish text={text} onText={setText} prefer={picked} onGranted={() => setText("")} onCancel={onCancel} />
        </div>
      </div>
    );

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog new-feature-dialog" role="dialog">
        <div className="row">
          <h2>Make music</h2>
          {folder && (
            <span className="new-feature-folder" title="It goes into this folder in the sidebar">
              in ▸ {folder}
            </span>
          )}
          {last && (
            <button
              className={`same-setup${sameAsLast ? " active" : ""}`}
              disabled={sameAsLast}
              onClick={useLast}
              title={`Pick the same as last time: ${[FEATURE_SIZES.find((s) => s.value === last.size)?.label.replace(/^\S+\s/, ""), last.profile === CUSTOM ? "custom models" : last.profile, last.line && `${last.line} orchestra`, agents.find((a) => a.value === last.agent)?.label, last.repos.length ? last.repos.map(repoLabel).join(", ") : "no musicians"].filter(Boolean).join(" · ")}`}
            >
              ↺ Same setup as last
            </button>
          )}
          <span className="spacer" />
          <div className="segmented small" title="Which agent plays conductor (the feature's central chat)">
            {agents.map((a) => (
              <button key={a.value} className={agent === a.value ? "active" : ""} onClick={() => setAgent(a.value)}>
                {a.label}
              </button>
            ))}
          </div>
          <CloseX onClose={onCancel} />
        </div>
        <div className="size-picker">
          {sizes}
          <div className="segmented small">
            {profiles.map((p) => (
              <button key={p.name} className={profile === p.name ? "active" : ""} onClick={() => setProfile(p.name)} title={profileSummary(p, agent, models)}>
                {p.name}
              </button>
            ))}
            <button className={profile === CUSTOM ? "active" : ""} onClick={() => setProfile(CUSTOM)} title="Pick this feature's models yourself">
              custom
            </button>
          </div>
        </div>
        {profile === CUSTOM && <CustomModels agent={agent} value={customModels} onChange={setCustomModels} />}
        {(lines.length > 0 || available.length > 0) && (
          <div className="repo-picker">
            {lines.length > 0 && (
              <div className="segmented small" title="The orchestra: which musicians (repos) the feature can have, those in it and those in none. Any: it takes the orchestra of the first musician in one.">
                {["", ...lines].map((l) => (
                  <button key={l || "any"} className={line === l ? "active" : ""} onClick={() => setLine(l)}>
                    {l || "Any"}
                  </button>
                ))}
              </div>
            )}
            {picked.map((name) => (
              <span key={name} className="repo-chip active" title="Gets its worktree right away">
                {repoLabel(name)}
                <StartFromPicker repo={name} compact value={from[name]} onChange={(v) => setFrom(({ [name]: _old, ...rest }) => (v ? { ...rest, [name]: v } : rest))} />
                <button className="link chip-x" title={`Leave ${repoLabel(name)} out`} onClick={() => toggle(name)}>
                  ×
                </button>
              </span>
            ))}
            {picked.length < available.length && (
              <AddRepo repos={available.filter((r) => !picked.includes(r.name))} onAdd={toggle} title="Pick the musicians (repos) to start with, or let the conductor propose them" />
            )}
          </div>
        )}
        {level !== "off" && (
          <div className="jira-row">
            <input
              list="my-issues"
              value={key}
              aria-label="Jira task"
              title="The feature's Jira task: its key or URL. Each musician gets a subtask, and its key goes in the branch name."
              placeholder={leadingKey(text) ? `Jira task: ${leadingKey(text)} (from the description)` : `Jira task${level === "required" ? "" : " (optional)"}: key or URL, e.g. ${jira?.project || "ABC"}-1234`}
              onChange={(e) => setKey(e.target.value)}
            />
            <datalist id="my-issues">
              {mine.map((i) => (
                <option key={i.key} value={i.key}>
                  {i.summary} · {i.status}
                </option>
              ))}
            </datalist>
            {concerts.length > 0 && (
              <select value={concert} aria-label="Concert" title="The concert: the Jira filter or board the feature's new task and subtasks are made to match" onChange={(e) => setConcert(e.target.value)}>
                <option value="">No concert</option>
                {concerts.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <textarea
          ref={input}
          rows={Math.min(12, Math.max(4, text.split("\n").length + 1))}
          value={text}
          placeholder={
            picked.length
              ? `What do you want to do? (optional)\n\n${picked.map(repoLabel).join(", ")} get${picked.length === 1 ? "s" : ""} a worktree right away. Describe the work to start the conductor on it, or leave it empty and start yourself.`
              : "What do you want to do? (optional)\n\nPick the musicians (repos) to start with above, or describe the work and the conductor works out which ones it needs. Neither: an empty feature you build out yourself."
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void create();
            }
            if (e.key === "Escape") onCancel();
          }}
        />
        {level !== "off" && jira?.tokenUnreadable && (
          <div className="del small">The saved Jira API token was encrypted by Caboose and cannot be read here. Paste it again in Configure → Music &amp; Jira.</div>
        )}
        {error && <div className="del">{error}</div>}
        <div className="row">
          <span className="muted small">Enter creates it · Shift+Enter for a new line</span>
          <span className="spacer" />
          {dirty && (
            <button onClick={clear} title="Start over: throw away what is written and picked here">
              Clear
            </button>
          )}
          <button onClick={onCancel} title={dirty && edited.current ? "Close; what is written here is kept for next time" : undefined}>
            Cancel
          </button>
          <button className="primary" disabled={busy} onClick={create}>
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

