// Configure → Slack: every Slack setting in one place (Commissions app, each orchestra's user token, each repo's channel).
import { useState } from "react";
import { DEFAULT_NUDGE } from "../../shared/slack.ts";
import type { ConfigInfo, ConfigInput, LineInput, RepoEntry } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;

type Props = {
  orchestras: string[];
  form: ConfigInput;
  setForm: (f: ConfigInput) => void;
  info: ConfigInfo;
  /** Saves the form; false when it did not. */
  save: () => Promise<boolean>;
  botToken: string | undefined;
  setBotToken: (v: string) => void;
  appToken: string | undefined;
  setAppToken: (v: string) => void;
  peopleText: string;
  setPeopleText: (v: string) => void;
  commissionsCheck: string | null;
  setCommissionsCheck: (v: string | null) => void;
};

export function SlackTab(props: Props) {
  const { orchestras, form, setForm, info, save } = props;
  const setLine = (name: string, patch: Partial<LineInput>) => {
    const next = { ...(form.lines?.[name] ?? {}), ...patch };
    for (const k of Object.keys(next) as (keyof LineInput)[]) if (next[k] === undefined) delete next[k];
    setForm({ ...form, lines: { ...form.lines, [name]: next } });
  };
  const setRepoChannel = (path: string, channel: string | undefined) =>
    setForm({ ...form, repos: (form.repos ?? []).map((r) => (r.path === path ? { ...r, wishes: { ...r.wishes, channel } } : r)) });
  const repos = form.repos ?? [];
  const groups: { line: string | undefined; repos: RepoEntry[] }[] = [...orchestras, undefined]
    .map((line) => ({ line, repos: repos.filter((r) => (r.line || undefined) === line) }))
    .filter((g) => g.repos.length);

  return (
    <>
      <section>
        <h2>Commissions</h2>
        <p className="muted">
          Wishes carried by Slack: a message in a repo's Commissions channel is triaged, built, verified and merged as a wish is, and everything about it is said in its
          thread (answer a question there with a reply; ❌ on your message cancels it). Set each repo's channel below. Making the Slack app: <code>docs/slack-commissions.md</code>.
        </p>
        <div className="form">
          <label>
            <span>Bot token</span>
            <input
              type="password"
              value={props.botToken ?? ""}
              placeholder={info.config.commissions?.hasBotToken ? "•••••••• (saved; type to replace)" : "xoxb-…"}
              onChange={(e) => props.setBotToken(e.target.value)}
            />
            <small className="muted">The app's OAuth & Permissions → Bot User OAuth Token.</small>
          </label>
          <label>
            <span>App-level token</span>
            <input
              type="password"
              value={props.appToken ?? ""}
              placeholder={info.config.commissions?.hasAppToken ? "•••••••• (saved; type to replace)" : "xapp-…"}
              onChange={(e) => props.setAppToken(e.target.value)}
            />
            <small className="muted">
              Basic Information → App-Level Tokens (scope connections:write): Slack tells this machine at once when you write (Socket Mode), instead of within half a minute.{" "}
              {info.canEncrypt ? "Both are stored encrypted with this machine's keychain." : "This machine has no keychain Superconductor can use, so they are stored in plain text in the config file."}
            </small>
          </label>
          <label>
            <span>Who may commission</span>
            <input value={props.peopleText} placeholder="U0123ABCD, U0456EFGH" onChange={(e) => props.setPeopleText(e.target.value)} />
            <small className="muted">Slack member ids (your profile → ⋮ → Copy member ID). Only their messages are Commissions, answers or cancels; anyone else's are ignored.</small>
          </label>
          <div className="row">
            <button
              onClick={async () => {
                if (!(await save())) return;
                props.setCommissionsCheck("Connecting…");
                // Socket Mode needs a moment to say hello.
                for (let i = 0; i < 10; i++) {
                  const s = await api.commissionsStatus();
                  if (!s.configured) return props.setCommissionsCheck(`✗ ${s.error ?? "Needs the bot token and at least one member id."}`);
                  if (s.connected) return props.setCommissionsCheck(`✓ Connected${s.team ? ` to ${s.team}.slack.com` : ""}`);
                  if (s.error && /No app-level token/.test(s.error)) return props.setCommissionsCheck(`✓ ${s.error}`);
                  if (s.error || i === 9) return props.setCommissionsCheck(`✗ ${s.error ?? "Not connected yet."}`);
                  await new Promise((r) => setTimeout(r, 1000));
                }
              }}
            >
              Save and check
            </button>
            {props.commissionsCheck && (
              <span className={props.commissionsCheck.startsWith("✓") ? "add" : props.commissionsCheck.startsWith("✗") ? "del" : "muted"}>{props.commissionsCheck}</span>
            )}
          </div>
        </div>
      </section>

      <section>
        <h2>Review nudges, per orchestra</h2>
        <p className="muted small">
          Tell reviewers on Slack when you ask them to review (the 👤 beside a PR): in a DM, or in a channel; and nudge the ones still asked (the Slack icon beside it). Messages go out as you, from a
          Slack app you make in the orchestra's workspace with the user scopes <code>chat:write</code>, <code>im:write</code> and <code>users:read</code>; paste its User OAuth Token (xoxp-…) here.
          docs/slack.md has a manifest that makes the app in one go.
        </p>
        {!orchestras.length && <p className="muted">No orchestras yet: make one under Orchestras.</p>}
        {orchestras.map((name) => (
          <LineSlack
            key={name}
            name={name}
            line={form.lines?.[name] ?? {}}
            saved={Boolean(info.config.lines?.[form.lines?.[name]?.renamedFrom ?? name]?.slack?.hasToken)}
            onChange={(patch) => setLine(name, patch)}
            save={save}
          />
        ))}
      </section>

      <section>
        <h2>Commissions channel, per repo</h2>
        <p className="muted small">The Slack channel (its ID, C…, from the channel's About tab) where a message is a wish for that repo. Needs the Commissions app above.</p>
        {!groups.length && <p className="muted">No repositories yet.</p>}
        {groups.map((g) => (
          <div key={g.line ?? ""} className="form">
            <h3>{g.line ?? "No orchestra"}</h3>
            {g.repos.map((r) => (
              <label key={r.path}>
                <span>{repoLabel(r.label ?? r.name)}</span>
                <input className="slack-channel" value={r.wishes?.channel ?? ""} placeholder="C…" size={12} onChange={(e) => setRepoChannel(r.path, e.target.value.trim() || undefined)} />
              </label>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}

function LineSlack(props: { name: string; line: LineInput; saved: boolean; onChange: (patch: Partial<LineInput>) => void; save: () => Promise<boolean> }) {
  const { name, line } = props;
  const [test, setTest] = useState<string | null>(null);
  const slack = line.slack;
  const setSlack = (patch: Partial<NonNullable<LineInput["slack"]>>) => props.onChange({ slack: { ...slack, ...patch } });
  return (
    <div className="form">
      <h3>{name}</h3>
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
            placeholder={props.saved ? "•••••••• (saved; type to replace)" : "xoxp-…"}
            onChange={(e) => setSlack({ token: e.target.value || undefined })}
          />
          {props.saved && (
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
          The DM the Slack icon beside the 👤 sends a requested reviewer. <code>{"{pr}"}</code> is the PR's link; also <code>{"{title}"}</code>, <code>{"{repo}"}</code>, <code>{"{number}"}</code>.
          Empty: <code>{DEFAULT_NUDGE}</code>.
        </small>
      </label>
      <div className="row">
        <button
          disabled={!props.saved && !slack?.token}
          onClick={async () => {
            if (!(await props.save())) return;
            setTest("Testing…");
            const r = await api.slackTest(name);
            setTest(r.ok ? `✓ Connected as ${r.value}` : `✗ ${r.error}`);
          }}
        >
          Save and test
        </button>
        {test && <span className={test.startsWith("✓") ? "add" : test.startsWith("✗") ? "del" : "muted"}>{test}</span>}
      </div>
    </div>
  );
}
