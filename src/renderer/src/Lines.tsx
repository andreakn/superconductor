// Configure → Orchestras: a tab per orchestra (and "+" for a new one) with its repos and own settings
// (a customer's Jira, folders, branch prefix, PR style, release tags).
// Everything left empty is the general setting, which the placeholders show.
import { useState } from "react";
import { DEFAULT_NUDGE } from "../../shared/slack.ts";
import { formatStages } from "../../shared/stages.ts";
import { type AzureTenant, type ConfigInfo, type ConfigInput, JIRA_LEVELS, type JiraInput, type LineInput, RELEASE_STRATEGIES, type RepoEntry } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";
import { AddRepo } from "./RepoPicker.tsx";
import { UnsupervisedSection } from "./Unsupervised.tsx";
import { CustomersEditor, StagesEditor } from "./Configure.tsx";
import { askText, tell } from "./Dialog.tsx";
import { ConcertsEditor } from "./Concerts.tsx";

const api = window.superconductor;

/** The orchestra tab last open (kept while the app runs). */
let keptActive = "";

type Props = {
  /** Every orchestra: those repos are in, and those with settings but no repo yet. */
  lines: string[];
  form: ConfigInput;
  setForm: (f: ConfigInput) => void;
  info: ConfigInfo;
  /** Saves the form; false when it did not. */
  save: () => Promise<boolean>;
};

export function LinesTab({ lines, form, setForm, info, save }: Props) {
  const setLine = (name: string, patch: Partial<LineInput>) => {
    const next = { ...(form.lines?.[name] ?? {}), ...patch };
    for (const k of Object.keys(next) as (keyof LineInput)[]) if (next[k] === undefined) delete next[k];
    setForm({ ...form, lines: { ...form.lines, [name]: next } });
  };

  /** A new name for a line: its repos and settings move with it (and its saved Jira token). */
  const rename = async (name: string) => {
    const to = (await askText({ title: `Rename the ${name} orchestra`, label: "New name", value: name, ok: "Rename" }))?.trim();
    if (!to || to === name) return;
    if (lines.includes(to)) return void tell(`There is already an orchestra called ${to}.`);
    const { [name]: settings, ...others } = form.lines ?? {};
    const renamedFrom = settings?.renamedFrom ?? (info.config.lines?.[name] ? name : undefined);
    setForm({
      ...form,
      repos: (form.repos ?? []).map((r) => (r.line === name ? { ...r, line: to } : r)),
      lines: { ...others, [to]: { ...settings, ...(renamedFrom ? { renamedFrom } : {}) } },
    });
  };

  const [active, setActiveRaw] = useState(() => (lines.includes(keptActive) ? keptActive : (lines[0] ?? "")));
  const setActive = (n: string) => setActiveRaw((keptActive = n));
  const shown = lines.includes(active) ? active : (lines[0] ?? "");
  /** "+": a new orchestra, kept once it has a repo or a setting of its own. */
  const add = async () => {
    const name = (await askText({ title: "New orchestra", label: "Name (a customer's, Personal…)", value: "", ok: "Add" }))?.trim();
    if (!name) return;
    if (lines.includes(name)) return setActive(name);
    setForm({ ...form, lines: { ...form.lines, [name]: {} } });
    setActive(name);
  };
  const setRepoLine = (path: string, line: string | undefined) =>
    setForm({ ...form, repos: (form.repos ?? []).map((r) => (r.path === path ? { ...r, line } : r)) });

  return (
    <>
      <section>
        <p className="muted">
          An orchestra is a group of repos that play together (a customer's, your own), with settings of its own, for example a customer's
          Jira, folders and way of writing PRs. A feature only ever has repos from one orchestra. Anything left empty is the general setting
          (shown faded).
        </p>
        <div className="config-tabs orchestra-tabs">
          {lines.map((n) => (
            <button key={n} className={n === shown ? "active" : ""} onClick={() => setActive(n)}>
              {n}
            </button>
          ))}
          <button className="tab-add" title="A new orchestra" onClick={() => void add()}>
            +
          </button>
        </div>
        {!lines.length && <p className="muted">No orchestras yet: "+" makes one.</p>}
      </section>
      {lines
        .filter((name) => name === shown)
        .map((name) => (
        <LineSection
          key={name}
          name={name}
          repos={(form.repos ?? []).filter((r) => r.line === name).map((r) => r.label ?? r.name)}
          members={(form.repos ?? []).filter((r) => r.line === name)}
          others={(form.repos ?? []).filter((r) => r.line !== name)}
          onAddRepo={(path) => setRepoLine(path, name)}
          onRemoveRepo={(path) => setRepoLine(path, undefined)}
          onRepoWishes={(path, wishes) => setForm({ ...form, repos: (form.repos ?? []).map((r) => (r.path === path ? { ...r, wishes } : r)) })}
          line={form.lines?.[name] ?? {}}
          form={form}
          info={info}
          savedToken={Boolean(info.config.lines?.[form.lines?.[name]?.renamedFrom ?? name]?.jira?.hasToken)}
          unreadableToken={Boolean(info.config.lines?.[form.lines?.[name]?.renamedFrom ?? name]?.jira?.tokenUnreadable)}
          savedSlackToken={Boolean(info.config.lines?.[form.lines?.[name]?.renamedFrom ?? name]?.slack?.hasToken)}
          onChange={(patch) => setLine(name, patch)}
          onRename={() => void rename(name)}
          save={save}
        />
      ))}
    </>
  );
}

function LineSection(props: {
  name: string;
  repos: string[];
  /** Its repos, and the rest (to add). */
  members: RepoEntry[];
  others: RepoEntry[];
  onAddRepo: (path: string) => void;
  onRemoveRepo: (path: string) => void;
  onRepoWishes: (path: string, wishes: RepoEntry["wishes"]) => void;
  line: LineInput;
  form: ConfigInput;
  info: ConfigInfo;
  savedToken: boolean;
  /** Saved, but sealed with another app's key: it must be pasted again. */
  unreadableToken?: boolean;
  savedSlackToken: boolean;
  onChange: (patch: Partial<LineInput>) => void;
  onRename: () => void;
  save: () => Promise<boolean>;
}) {
  const { name, line, form, info } = props;
  const [test, setTest] = useState<string | null>(null);
  const [slackTest, setSlackTest] = useState<string | null>(null);
  const slack = line.slack;
  const setSlack = (patch: Partial<NonNullable<LineInput["slack"]>>) => props.onChange({ slack: { ...slack, ...patch } });
  const jira = line.jira;
  const jiraMode = !jira ? "general" : jira.level === "off" ? "off" : "own";
  const setJira = (patch: Partial<JiraInput>) => props.onChange({ jira: { level: "optional", ...jira, ...patch } });
  const general = form.jira?.level && form.jira.level !== "off" ? `the general Jira (${form.jira.site ?? "not set up"})` : "no Jira (it is off in general)";
  const text = (key: "featuresRoot" | "archiveRoot" | "branchPrefix", label: string, fallback: string, hint?: string) => (
    <label>
      <span>{label}</span>
      <div className="row">
        <input value={line[key] ?? ""} placeholder={form[key] || fallback} onChange={(e) => props.onChange({ [key]: e.target.value || undefined })} />
        {key !== "branchPrefix" && (
          <button
            onClick={async () => {
              const folder = await api.pickFolder(`${label} for the ${name} orchestra`);
              if (folder) props.onChange({ [key]: folder });
            }}
          >
            Choose…
          </button>
        )}
      </div>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );

  return (
    <section className="line-section">
      <div className="row line-head">
        <h2>{name} orchestra</h2>
        <span className="spacer" />
        <button className="link" onClick={props.onRename}>
          Rename…
        </button>
      </div>
      <div className="repo-picker orchestra-repos">
        <span className="muted">Musicians</span>
        {props.members.map((r) => (
          <span key={r.path} className="repo-chip active" title={r.path}>
            {repoLabel(r.name)}
            <button className="link chip-x" title={`Take ${repoLabel(r.name)} out of the ${name} orchestra (it can then join any feature)`} onClick={() => props.onRemoveRepo(r.path)}>
              ×
            </button>
          </span>
        ))}
        {props.others.length > 0 && (
          <AddRepo
            repos={props.others}
            onAdd={(repoName) => {
              const r = props.others.find((x) => x.name === repoName);
              if (r) props.onAddRepo(r.path);
            }}
          />
        )}
        {!props.members.length && <span className="muted small">none yet: an orchestra is kept once it has a repo or a setting of its own</span>}
      </div>
      <div className="form">
        {text("featuresRoot", "Music folder", info.defaults.featuresRoot)}
        {text("archiveRoot", "Archive folder", info.defaults.archiveRoot)}
        {text("branchPrefix", "Branch prefix", info.defaults.branchPrefix, "Some customers want their own branch naming.")}
        <label className="top">
          <span>Pull requests</span>
          <div className="orchestra-pr">
            <div className="segmented small">
              <button className={line.prInstructions === undefined ? "active" : ""} onClick={() => props.onChange({ prInstructions: undefined })}>
                As the default
              </button>
              <button className={line.prInstructions !== undefined ? "active" : ""} onClick={() => line.prInstructions === undefined && props.onChange({ prInstructions: form.prInstructions ?? "" })}>
                Its own
              </button>
            </div>
            {line.prInstructions === undefined ? (
              <pre className="muted pr-default" title="The default, set under Agents → Pull requests">
                {form.prInstructions?.trim() || "No default: agents write PRs their own way."}
              </pre>
            ) : (
              <textarea
                className="wide"
                rows={Math.min(14, Math.max(4, line.prInstructions.split("\n").length + 1))}
                value={line.prInstructions}
                placeholder="How this orchestra wants PRs written"
                onChange={(e) => props.onChange({ prInstructions: e.target.value })}
              />
            )}
            <small className="muted">Every chat in this orchestra's features is told, and it goes with every "Create PR" request.</small>
          </div>
        </label>
        <label>
          <span>Releases are made by</span>
          <div>
            <select value={line.releaseStrategy ?? ""} onChange={(e) => props.onChange({ releaseStrategy: (e.target.value || undefined) as LineInput["releaseStrategy"] })}>
              <option value="">not said (each repo says)</option>
              {RELEASE_STRATEGIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <small className="muted"> The default for this orchestra's repos; a repo can say otherwise (its releases link under Repositories, or its .devtools/config.json).</small>
          </div>
        </label>
        <label>
          <span>Release tags</span>
          <div>
            <StagesEditor key={`${name}-stages`} value={line.releaseStages} onChange={(releaseStages) => props.onChange({ releaseStages })} />
            <small className="muted">
              {line.releaseStages ? "This orchestra's repos use these (unless a repo has its own)." : `Empty: as in general${form.releaseStages?.length ? ` (${formatStages(form.releaseStages).replace(/\n/g, ", ")})` : " (off)"}.`}
            </small>
          </div>
        </label>
      </div>

      <h3>Azure tenants</h3>
      <AzureTenantsEditor value={line.azureTenants ?? []} onChange={(t) => props.onChange({ azureTenants: t.length ? t : undefined })} />

      <h3>Jira</h3>
      <div className="segmented small">
        {(
          [
            ["general", "As in general"],
            ["own", "Its own Jira"],
            ["off", "No Jira"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            className={jiraMode === mode ? "active" : ""}
            onClick={() => props.onChange({ jira: mode === "general" ? undefined : mode === "off" ? { level: "off" } : { level: "optional", ...(jira?.level !== "off" ? jira : {}) } })}
          >
            {label}
          </button>
        ))}
      </div>
      {jiraMode === "general" && <p className="muted small">Features on this line use {general}.</p>}
      {jiraMode === "own" && jira && (
        <>
          <div className="levels">
            {JIRA_LEVELS.filter((l) => l.value !== "off").map((l) => (
              <label key={l.value} className={`level${jira.level === l.value ? " active" : ""}`}>
                <input type="radio" name={`jira-level-${name}`} checked={jira.level === l.value} onChange={() => setJira({ level: l.value })} />
                <b>{l.label}</b>
                <span className="muted">{l.hint}</span>
              </label>
            ))}
          </div>
          <div className="form">
            <label>
              <span>Site</span>
              <input value={jira.site ?? ""} placeholder="https://customer.atlassian.net" onChange={(e) => setJira({ site: e.target.value })} />
            </label>
            <label>
              <span>Email</span>
              <input value={jira.email ?? ""} placeholder="you@customer.com" onChange={(e) => setJira({ email: e.target.value })} />
            </label>
            <label>
              <span>API token</span>
              <input
                type="password"
                value={jira.token ?? ""}
                placeholder={props.unreadableToken ? "saved by Caboose, unreadable here: paste it again" : props.savedToken ? "•••••••• (saved; type to replace)" : "paste an API token for this site"}
                onChange={(e) => setJira({ token: e.target.value || undefined })}
              />
            </label>
            <label>
              <span>Project for new tasks</span>
              <input value={jira.project ?? ""} placeholder="e.g. ABC" onChange={(e) => setJira({ project: e.target.value.toUpperCase() })} />
            </label>
            <label>
              <span>Tester field</span>
              <input value={jira.testerField ?? ""} placeholder="e.g. Tester or customfield_10050" onChange={(e) => setJira({ testerField: e.target.value })} />
            </label>
            <label className="top">
              <span>Concerts</span>
              <ConcertsEditor value={jira.concerts ?? []} site={jira.site} onChange={(concerts) => setJira({ concerts })} />
            </label>
            <div className="row">
              <button
                onClick={async () => {
                  if (!(await props.save())) return;
                  setTest("Testing…");
                  const r = await api.jiraTest(name);
                  setTest(r.ok ? `✓ Connected as ${r.value}` : `✗ ${r.error}`);
                }}
              >
                Save and test the connection
              </button>
              {test && <span className={test.startsWith("✓") ? "add" : test.startsWith("✗") ? "del" : "muted"}>{test}</span>}
            </div>
          </div>
        </>
      )}
      <h3>Slack</h3>
      <p className="muted small">
        Tell reviewers on Slack when you ask them to review (the 👤 beside a PR): in a DM, or in a channel; and nudge the ones still asked (the Slack icon beside it). Messages go out as you, from a
        Slack app you make in this orchestra's workspace with the user scopes <code>chat:write</code>, <code>im:write</code> and{" "}
        <code>users:read</code>; paste its User OAuth Token (xoxp-…) here. docs/slack.md has a manifest that makes the app in one go.
      </p>
      <div className="form">
        <label>
          <span>Workspace</span>
          <input value={slack?.domain ?? ""} placeholder="acme (of acme.slack.com)" onChange={(e) => setSlack({ domain: e.target.value || undefined })} />
        </label>
        <label>
          <span>User token</span>
          <div className="row">
            <input
              type="password"
              value={slack?.token ?? ""}
              placeholder={props.savedSlackToken ? "•••••••• (saved; type to replace)" : "xoxp-…"}
              onChange={(e) => setSlack({ token: e.target.value || undefined })}
            />
            {props.savedSlackToken && (
              <button className="link" title="Forget the saved token (on Save)" onClick={() => setSlack({ token: null })}>
                Remove
              </button>
            )}
          </div>
          {slack?.token === null && <small className="muted">The token is removed on Save.</small>}
        </label>
        <label>
          <span>Nudge template</span>
          <input value={slack?.nudgeTemplate ?? ""} placeholder={DEFAULT_NUDGE} onChange={(e) => setSlack({ nudgeTemplate: e.target.value || undefined })} />
          <small className="muted">
            The DM the Slack icon beside the 👤 sends a requested reviewer. <code>{"{pr}"}</code> is the PR's link; also <code>{"{title}"}</code>, <code>{"{repo}"}</code>,{" "}
            <code>{"{number}"}</code>. Empty: <code>{DEFAULT_NUDGE}</code>.
          </small>
        </label>
        <div className="row">
          <button
            disabled={!props.savedSlackToken && !slack?.token}
            onClick={async () => {
              if (!(await props.save())) return;
              setSlackTest("Testing…");
              const r = await api.slackTest(name);
              setSlackTest(r.ok ? `✓ Connected as ${r.value}` : `✗ ${r.error}`);
            }}
          >
            Save and test
          </button>
          {slackTest && <span className={slackTest.startsWith("✓") ? "add" : slackTest.startsWith("✗") ? "del" : "muted"}>{slackTest}</span>}
        </div>
      </div>
      <div className="unsupervised-block">
        <h3>Autopilot</h3>
        <label className="check">
          <input type="checkbox" checked={Boolean(line.autopilot)} onChange={(e) => props.onChange({ autopilot: e.target.checked || undefined })} />
          Its features may go on autopilot
        </label>
        <small className="muted">
          ✈ Autopilot (beside a feature's Create PRs, or while its work goes on, or once its PRs are open) opens the PRs, resolves their conflicts, answers
          Copilot's and reviewers' comments, fixes CI and merges them once they are cleared, as if the feature were a wish: a fresh verifier checks each PR first, and only up to the risk set under Unsupervised ("Merges up to", low by default) is merged by itself. It hands control back only when it is stuck. A repo can say otherwise (Configure → Repos).
          Clicking a feature's ✈️ (or a wish's 🧞) chooses which of those steps it takes by itself; a step turned off is left to you, and it waits for you there.
          🥊 Fight (beside a PR's 🤖, or Create PRs ▾ → Create draft PRs and fight) does the same only until a human can review the PRs, and never merges: it is allowed in every repo, whatever this setting.
        </small>
        <div className="customers-line">
          <b>Autopilot customers</b>
          <div>
            <CustomersEditor
              key={`${name}-customers`}
              value={line.autopilotCustomers}
              above={{ label: "As in general", list: form.autopilotCustomers ?? [] }}
              onChange={(autopilotCustomers) => props.onChange({ autopilotCustomers })}
            />
            <small className="muted">
              PR authors whose PRs, once approved in an audition, get ✈ Autopilot in Auditions, even where autopilot is not allowed. A repo can have its own list.
            </small>
          </div>
        </div>
      </div>
      <div className="unsupervised-block">
        <h3>Unsupervised</h3>
        <UnsupervisedSection line={name} value={line.unsupervised} onChange={(unsupervised) => props.onChange({ unsupervised })} members={props.members} onRepo={props.onRepoWishes} />
      </div>
    </section>
  );
}

/**
 * The Azure tenants a line's programs sign in to. Each gets its own Azure CLI
 * store (AZURE_CONFIG_DIR); each program picks its tenant in the Run tab,
 * which also shows whether each store is still signed in.
 */
function AzureTenantsEditor({ value, onChange }: { value: AzureTenant[]; onChange: (t: AzureTenant[]) => void }) {
  const set = (i: number, patch: Partial<AzureTenant>) => onChange(value.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "tenant";
  return (
    <div className="azure-tenants">
      <p className="muted small">
        For programs that sign in to Azure (az, AzureCliCredential) in more than one tenant. Each tenant has its own Azure CLI store, so you can be
        signed in to all of them at once; a program started from the Run tab gets its tenant's store as <code>AZURE_CONFIG_DIR</code>. Pick each
        program's tenant in the Run tab, which also shows whether each sign-in still works and signs you in.
      </p>
      {value.map((t, i) => (
        <div className="row azure-tenant" key={i}>
          <input value={t.name} placeholder="name, e.g. ops" onChange={(e) => set(i, { name: e.target.value })} />
          <input className="tenant-id" value={t.tenantId} placeholder="tenant id (GUID) or domain" onChange={(e) => set(i, { tenantId: e.target.value })} />
          <input
            className="tenant-dir"
            value={t.configDir ?? ""}
            placeholder={`~/.azure-tenant-${slug(t.name)}`}
            title="The Azure CLI store for this tenant (AZURE_CONFIG_DIR); empty: the one shown"
            onChange={(e) => set(i, { configDir: e.target.value || undefined })}
          />
          <button className="icon" title="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <button className="link" onClick={() => onChange([...value, { name: "", tenantId: "" }])}>
        + Add a tenant
      </button>
    </div>
  );
}
