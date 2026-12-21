// Configure → Orchestras → <orchestra> → Unsupervised: how the orchestra works its wishlist by itself
// (core/supervisor.ts). The on/off switch saves at once; the rest with Save.
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { wishName } from "../../shared/wishes.ts";
import { RISKS, type Risk, type RepoEntry, UNSUPERVISED_DEFAULTS, type UnsupervisedSettings, type VerdictStats, type WishRun } from "../../shared/types.ts";
import { RISK_MARK } from "../../shared/verdict.ts";
import { AgentModel } from "./AgentModel.tsx";
import { repoLabel } from "./labels.ts";
import { tagsFrom } from "./Instance.tsx";
import { askConfirm } from "./Dialog.tsx";
import { AcceptRisk, WishFacts } from "./WishFacts.tsx";

/** Tags typed as a list, kept when the field is left. */
function TagsInput({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  useEffect(() => setText(value.join(", ")), [value.join(",")]);
  return <input className="tags-input" value={text} placeholder="–" onChange={(e) => setText(e.target.value)} onBlur={() => onChange(tagsFrom(text))} />;
}

const api = window.superconductor;

/** The orchestra's verdict log in a line or two: its shadow trial (while one runs), and how often you agreed. */
function VerdictLine({ line, saved }: { line: string; saved: unknown }) {
  const [stats, setStats] = useState<VerdictStats | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void api.verdictStats(line).then((s) => live && setStats(s)).catch(() => undefined);
    load();
    const t = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [line, JSON.stringify(saved)]);
  if (!stats) return null;
  const sh = stats.shadow;
  return (
    <div className="unsupervised-verdicts muted small">
      {sh && (
        <div title={`"Merges up to" was raised from ${sh.from} to ${sh.to}: until the trial is passed, each verdict above ${sh.from} comments "Would have merged" on its issue and waits for your OK or "Would not merge" (which starts the count again)`}>
          🧪 Shadow trial: {RISK_MARK[sh.to]} merges by itself after {sh.needed} agreement{sh.needed === 1 ? "" : "s"} ({sh.agreed} so far); until then each one waits for you.
        </div>
      )}
      <div title="Where the setting would have merged a wish and you decided: how often you agreed (merged it, or marked it OK). Every wish's end is a line in verdicts.jsonl, in the app's data folder">
        Agreement:{" "}
        {stats.decided ? `${stats.agreed} of ${stats.decided} decided verdict${stats.decided === 1 ? "" : "s"} (${Math.round((stats.rate ?? 0) * 100)}%)` : "no decided verdicts yet"} · <code>verdicts.jsonl</code>
      </div>
    </div>
  );
}

export function UnsupervisedSection(props: {
  line: string;
  value: UnsupervisedSettings | undefined;
  onChange: (v: UnsupervisedSettings) => void;
  members: RepoEntry[];
  onRepo: (path: string, wishes: RepoEntry["wishes"]) => void;
  /** This machine's cap on wishes at once, across every orchestra (a machine-wide setting, saved with the form). */
  machineParallel: number | undefined;
  onMachineParallel: (n: number | undefined) => void;
}) {
  const v = props.value ?? {};
  const set = (patch: Partial<UnsupervisedSettings>) => props.onChange({ ...v, ...patch });
  const [enabled, setEnabled] = useState(Boolean(v.enabled));
  useEffect(() => setEnabled(Boolean(props.value?.enabled)), [props.value?.enabled]);
  const num = (key: "parallel" | "maxRounds" | "maxHours" | "maxTakeovers", label: string, hint: string) => (
    <label>
      <span className="muted small">{label}</span>
      <input type="number" min={1} max={50} value={v[key] ?? ""} placeholder={String(UNSUPERVISED_DEFAULTS[key])} title={hint} onChange={(e) => set({ [key]: Number(e.target.value) || undefined })} />
    </label>
  );
  return (
    <div className="unsupervised">
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            set({ enabled: e.target.checked });
            void api.setUnsupervised(props.line, e.target.checked);
          }}
        />
        <b>Work the wishlist unsupervised</b> <span className="muted small">(at once; the rest applies when you save)</span>
      </label>
      <p className="muted small">
        Picks wishes (its repos' GitHub issues labelled <code>{v.label || UNSUPERVISED_DEFAULTS.label}</code>), one feature each: triage (specified
        well enough? its plan, or questions, on the issue), implement, verify in a fresh chat, up to the rounds below; then a PR, Copilot's
        comments and failing CI handled, and a merge once CI has passed. Anything it cannot decide pauses the wish with a comment and{" "}
        <code>sc:needs-human</code>: answer, remove the label, and it carries on. A repo with a Commissions channel (Configure → Slack) also takes Commissions: your
        messages there, worked the same way, everything said in the message's thread (a reply answers; ❌ cancels).
      </p>
      <div className="row unsupervised-numbers">
        <label>
          <span className="muted small">Wish label</span>
          <input value={v.label ?? ""} placeholder={UNSUPERVISED_DEFAULTS.label} onChange={(e) => set({ label: e.target.value.trim() || undefined })} />
        </label>
        {num("parallel", "At once", "How many wishes at once in this orchestra")}
        <label>
          <span className="muted small">At once on this machine</span>
          <input
            type="number"
            min={1}
            max={50}
            value={props.machineParallel ?? ""}
            placeholder="no cap"
            title="How many wishes at once on this machine, across every orchestra (empty: no cap of its own). A machine-wide setting: the same in every orchestra."
            onChange={(e) => props.onMachineParallel(Number(e.target.value) > 0 ? Math.floor(Number(e.target.value)) : undefined)}
          />
        </label>
        {num("maxRounds", "Rounds", "Implement ⇄ verify rounds before it asks you")}
        {num("maxHours", "Hours", "Hours on one wish before it asks you")}
        {num("maxTakeovers", "Takeovers", "How many times a wish may be taken over (by hand or from a quiet holder) before it needs a person")}
        <label>
          <span className="muted small">Budget $</span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={v.maxUsd ?? ""}
            placeholder="no cap"
            title="The most Claude usage one wish may cost, in US dollars, before it asks you (empty: no cap). Copilot reports tokens only, so its chats are not counted."
            onChange={(e) => set({ maxUsd: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })}
          />
        </label>
        <label>
          <span className="muted small">Max turns</span>
          <input
            type="number"
            min={0}
            step={10}
            value={v.maxTurns ?? ""}
            placeholder="no cap"
            title="The most agent turns one wish may take, all its chats together, before it asks you (empty: no cap). Claude counts its own turns; an agent that does not counts one per reply."
            onChange={(e) => set({ maxTurns: Number(e.target.value) > 0 ? Math.floor(Number(e.target.value)) : undefined })}
          />
        </label>
        <label>
          <span className="muted small">Merges up to</span>
          <select
            value={v.maxMergeRisk ?? UNSUPERVISED_DEFAULTS.maxMergeRisk}
            title="The highest risk the verifier may give a wish's work for it to be merged by itself. Above it, the PR waits for you to merge it, with the reason on the issue."
            onChange={(e) => set({ maxMergeRisk: e.target.value === UNSUPERVISED_DEFAULTS.maxMergeRisk ? undefined : (e.target.value as Risk) })}
          >
            {RISKS.map((r) => (
              <option key={r} value={r}>
                {r} risk
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="muted small">Trial merges</span>
          <input
            type="number"
            min={0}
            max={50}
            value={v.shadowMerges ?? ""}
            placeholder={String(UNSUPERVISED_DEFAULTS.shadowMerges)}
            title={'When you raise "Merges up to", this many verdicts at the new level first wait for you ("Would have merged") before it merges by itself; a "Would not merge" starts the count again. 0: the new level applies at once.'}
            onChange={(e) => set({ shadowMerges: e.target.value === "" ? undefined : Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={v.merge !== false} onChange={(e) => set({ merge: e.target.checked ? undefined : false })} />
          Merge when CI passes
        </label>
      </div>
      <VerdictLine line={props.line} saved={props.value?.maxMergeRisk} />
      <div className="unsupervised-agents">
        <label>
          <span>Triage</span>
          <AgentModel value={v.triage} onChange={(triage) => set({ triage })} />
        </label>
        <label>
          <span>Verification</span>
          <AgentModel value={v.verifier} onChange={(verifier) => set({ verifier })} />
        </label>
        <small className="muted">
          The implementer is the feature's own chat (the default profile's models). A verifier on another agent or model is less likely to share the implementer's blind spots. A repo
          (below) and a wish (when it is added) can name their own.
        </small>
      </div>
      {props.members.length > 0 && (
        <table className="running-table unsupervised-repos">
          <thead>
            <tr>
              <th>repo</th>
              <th>its wishes</th>
              <th title="At most this many of its wishes at once (empty: no limit of its own)">at once</th>
              <th title="Tags every wish in this repo needs, as if each had sc:on:<tag> (e.g. mac for an iOS app): only an instance with them takes its wishes">needs</th>
              <th title="Who triages its wishes (a wish can still name its own)">triage</th>
              <th title="Who verifies its wishes (a wish can still name its own)">verifier</th>
            </tr>
          </thead>
          <tbody>
            {props.members.map((r) => (
              <tr key={r.path}>
                <th>{repoLabel(r.name)}</th>
                <td>
                  <label className="check">
                    <input type="checkbox" checked={!r.wishes?.off} onChange={(e) => props.onRepo(r.path, { ...r.wishes, off: e.target.checked ? undefined : true })} />
                    worked
                  </label>
                </td>
                <td>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={r.wishes?.parallel ?? ""}
                    placeholder="–"
                    onChange={(e) => props.onRepo(r.path, { ...r.wishes, parallel: Number(e.target.value) || undefined })}
                  />
                </td>
                <td>
                  <TagsInput value={r.wishes?.on ?? []} onChange={(on) => props.onRepo(r.path, { ...r.wishes, on: on.length ? on : undefined })} />
                </td>
                <td>
                  <AgentModel value={r.wishes?.triage} inherit="orchestra's" onChange={(triage) => props.onRepo(r.path, { ...r.wishes, triage })} />
                </td>
                <td>
                  <AgentModel value={r.wishes?.verifier} inherit="orchestra's" onChange={(verifier) => props.onRepo(r.path, { ...r.wishes, verifier })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const STAGE: Record<string, string> = { triaging: "reading", implementing: "implementing", verifying: "verifying", pr: "PR", "needs-human": "needs you", merged: "merged" };

/**
 * A wish waiting for the user, in full: what it asks (the chat, the tool, the command), a way to the chat
 * that asks, and "carry on" (with answers to its questions, or a comment), as the remote page does.
 */
function NeedsYou({ r, onOpenFeature, onOpenChat, close }: { r: WishRun; onOpenFeature: (id: string) => void; onOpenChat: (featureId: string, chatId: string) => void; close: () => void }) {
  const questions = r.questions ?? [];
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const carryOn = async () => {
    setBusy(true);
    setSaid(null);
    const res = await api.answerWish(r.key, questions.length ? questions.map((_, i) => answers[i] ?? "") : [answers[0] ?? ""], true).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setBusy(false);
    setSaid(res.ok ? { ok: true, text: res.value } : { ok: false, text: res.error });
  };
  const field = (i: number, label: string) => (
    <label key={i} className="needs-answer">
      <span className="muted small">{label}</span>
      <textarea rows={2} value={answers[i] ?? ""} onChange={(e) => setAnswers((a) => Object.assign([...a], { [i]: e.target.value }))} />
    </label>
  );
  return (
    <div className="unsup-needs">
      <div className="unsup-run">
        <span className="wish-stage stage-needs-human">⏸ {STAGE["needs-human"]}</span>
        <button
          className="link"
          title={r.url}
          onClick={() => {
            close();
            if (r.featureId) onOpenFeature(r.featureId);
          }}
        >
          {wishName(r)} {r.title}
        </button>
      </div>
      <WishFacts run={r} />
      {r.note && (
        <div className="unsup-note">
          <Markdown remarkPlugins={[remarkGfm]}>{r.note}</Markdown>
        </div>
      )}
      {questions.length > 0 ? questions.map((q, i) => field(i, q)) : field(0, "A comment on the issue (optional)")}
      <div className="row unsup-actions">
        {r.featureId && r.askingChatId && (
          <button
            title="Open the chat that asks, to answer it there"
            onClick={() => {
              close();
              onOpenChat(r.featureId!, r.askingChatId!);
            }}
          >
            Go to the chat
          </button>
        )}
        <button
          className="primary"
          disabled={busy}
          title={r.askingChatId ? "Once you have answered its chat, it carries on where it was; otherwise it removes sc:needs-human (posting your answers on the issue first) and carries on from triage" : "Removes sc:needs-human (posting your answers on the issue first) and the wish carries on from triage"}
          onClick={() => void carryOn()}
        >
          {busy ? "Carrying on…" : "Carry on"}
        </button>
        <button className="link small" onClick={() => void api.openUrl(r.url)}>
          issue
        </button>
        <button
          className="link small"
          title="Stop working on it here and give it back: another Superconductor may take it (this one will not, unless you take it over)"
          onClick={() => void askConfirm(`Let go of ${wishName(r)}? Its chats stop here, its feature is kept, and the wish is new again for the other instances.`).then((ok) => void (ok && api.releaseWish(r.key)))}
        >
          let go
        </button>
      </div>
      {said && <span className={said.ok ? "muted small" : "del small"}>{said.text}</span>}
    </div>
  );
}

/**
 * The sidebar's unsupervised indicator: how many wishes are being worked (and how many need you); a click
 * lists them, those that need you first and in full, with the stop switch.
 */
export function UnsupervisedIndicator({
  runs,
  onOpenFeature,
  onOpenChat,
}: {
  runs: WishRun[];
  onOpenFeature: (id: string) => void;
  onOpenChat: (featureId: string, chatId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const mine = runs.filter((r) => !r.handedOff);
  const active = mine.filter((r) => ["triaging", "implementing", "verifying", "pr"].includes(r.stage));
  const human = mine.filter((r) => r.stage === "needs-human");
  if (!active.length && !human.length) return null;
  return (
    <span className="info-wrap remote-indicator unsupervised-indicator">
      <button className={`link${human.length ? " needs" : ""}`} title={`Unsupervised: ${active.length} being worked${human.length ? `, ${human.length} need you` : ""}`} onClick={() => setOpen(!open)}>
        🔁 {active.length}
        {human.length ? <span className="del"> · ⏸ {human.length}</span> : null}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover remote-popover">
            <b>Unsupervised</b>
            {human.map((r) => (
              <NeedsYou key={r.key} r={r} onOpenFeature={onOpenFeature} onOpenChat={onOpenChat} close={() => setOpen(false)} />
            ))}
            {active.map((r) => (
              <div key={r.key} className="unsup-run">
                <span className={`wish-stage stage-${r.stage}`}>{STAGE[r.stage] ?? r.stage}</span>
                <button
                  className="link"
                  title={r.url}
                  onClick={() => {
                    setOpen(false);
                    if (r.featureId) onOpenFeature(r.featureId);
                  }}
                >
                  {wishName(r)} {r.title}
                </button>
                <WishFacts run={r} />
                <AcceptRisk run={r} />
                {r.waitingFor && (
                  <span className={r.waitingFor.startsWith("trouble:") ? "del small" : "muted small"}>
                    {r.waitingFor.startsWith("trouble:") ? r.waitingFor : `waiting for ${r.waitingFor}`}
                  </span>
                )}
                <button className="link small" onClick={() => void api.openUrl(r.url)}>
                  issue
                </button>
                <button
                  className="link small"
                  title="Stop working on it here and give it back: another Superconductor may take it (this one will not, unless you take it over)"
                  onClick={() => void askConfirm(`Let go of ${wishName(r)}? Its chats stop here, its feature is kept, and the wish is new again for the other instances.`).then((ok) => void (ok && api.releaseWish(r.key)))}
                >
                  let go
                </button>
              </div>
            ))}
            {active.length > 0 && (
              <button className="danger" onClick={() => void askConfirm("Stop all unsupervised work? It is switched off in every orchestra, and every wish in flight is paused (its chats stopped).").then((ok) => void (ok && api.pauseUnsupervised()))}>
                ■ Stop all
              </button>
            )}
          </div>
        </>
      )}
    </span>
  );
}
