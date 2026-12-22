// The Agents overview: which agents are at work, in which feature, on which model and effort, in every hall.
// A chat's model and effort can be lowered right here (as under its message box), so a feature left on
// "critical" is caught before it uses up the plan.
import { Fragment, useEffect, useState } from "react";
import { type AgentRow, agentTally, isHeavy, subagentTally } from "../../shared/agentsview.ts";
import { agentShortName, EFFORTS, type Effort } from "../../shared/chat.ts";
import { elapsedShort, isBigContext, modelShort, type Subagent, tokensShort } from "../../shared/subagents.ts";
import { useActivityVersion } from "./activity.ts";
import { useLocalLlms } from "./agents.ts";
import { ModelOptions, useAgentModels } from "./Profiles.tsx";
import { repoLabel } from "./labels.ts";
import { share } from "./store.ts";

const api = window.superconductor;

const CONCEPT: Record<AgentRow["concept"], string> = { music: "Music", wish: "Wish", chat: "Chat", coda: "Coda" };

/** The working chats in every hall, kept fresh: on activity here, and every few seconds for the other halls. */
export function useAgentsOverview(): AgentRow[] | null {
  const [rows, setRows] = useState<AgentRow[] | null>(null);
  const version = useActivityVersion();
  // The same rows stay the same objects (store.ts share): a poll that finds nothing new renders nothing.
  const load = () => void api.agentsOverview().then((next) => setRows((was) => share(was, next)), () => {});
  useEffect(load, [version]);
  useEffect(() => {
    const t = setInterval(load, 5000);
    const off = api.onHallsChanged(load);
    return () => {
      clearInterval(t);
      off();
    };
  }, []);
  return rows;
}

export function AgentsScreen({ rows, onOpen }: { rows: AgentRow[] | null; onOpen: (r: AgentRow) => void }) {
  const locals = useLocalLlms();
  const tally = agentTally(rows ?? []);
  const heavy = (rows ?? []).filter(isHeavy).length;
  const halls = new Set((rows ?? []).map((r) => r.hall.id)).size;
  const subTally = subagentTally(rows ?? []);
  const subs = subTally.reduce((n, t) => n + t.count, 0);
  // Elapsed times run on between the refreshes.
  const [now, setNow] = useState(Date.now());
  const anySub = (rows ?? []).some((r) => r.subagents.length > 0);
  useEffect(() => {
    if (!anySub) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anySub]);
  return (
    <div className="settings board agents-view">
      <header className="ws-header">
        <h1>Agents</h1>
        <span className="spacer" />
        {rows && rows.length > 0 && (
          <span className="muted small">
            {rows.length} working{subs > 0 && ` · ${subs} subagent${subs === 1 ? "" : "s"} running`}
            {heavy > 0 && <span className="agents-heavy-note"> · {heavy} on xhigh or max</span>}
          </span>
        )}
      </header>
      <p className="muted small">
        Every agent at work now, in every hall: which feature, which chat, and the model and effort it runs on, with the subagents each started below it (their model, the context each request
        re-reads, and a Stop button). Lower a chat's model or effort here and it applies from its next message on. New features start on the default profile (Configure → Agents), wishes too.
      </p>
      {!rows && <p className="muted">Looking…</p>}
      {rows && !rows.length && <p className="muted agents-empty">No agent is working.</p>}
      {(tally.length > 0 || subTally.length > 0) && (
        <div className="agents-tally">
          {tally.map((t) => (
            <span key={`${t.agent}:${t.model}:${t.effort ?? ""}`} className={`agents-chip${t.heavy ? " heavy" : ""}`} title={t.heavy ? "The most costly efforts: is this needed?" : undefined}>
              <b>{t.count}</b> × {agentShortName(t.agent, locals)} · {t.model}
              {t.effort ? ` · ${t.effort}` : ""}
            </span>
          ))}
          {subTally.map((t) => (
            <span key={`sub:${t.model}`} className="agents-chip" title="Running subagents by model; a subagent's context is re-read on every request it makes">
              <b>{t.count}</b> × subagent · {modelShort(t.model || undefined)} · {tokensShort(t.contextTokens)} context
            </span>
          ))}
        </div>
      )}
      {rows && rows.length > 0 && (
        <table className="agents-table">
          <thead>
            <tr>
              <th>Where</th>
              <th>Chat</th>
              <th>Agent</th>
              <th>Model</th>
              <th>Effort</th>
              <th>Profile</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <AgentLine key={r.chatId} r={r} agentName={agentShortName(r.agent, locals)} showHall={halls > 1 || !r.hall.shown} onOpen={() => onOpen(r)} now={now} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AgentLine({ r, agentName, showHall, onOpen, now }: { r: AgentRow; agentName: string; showHall: boolean; onOpen: () => void; now: number }) {
  const models = useAgentModels(r.agent);
  // Shown at once; the next refresh brings the saved value.
  const [model, setModel] = useState(r.model);
  const [effort, setEffort] = useState<Effort | undefined>(r.effort);
  useEffect(() => setModel(r.model), [r.model]);
  useEffect(() => setEffort(r.effort), [r.effort]);
  // A repo chat by its repo; a central one by its own name (a wish's "Triage", "Verify 1"), else as the conductor.
  const chat = r.lessons ? `${repoLabel(r.repo ?? "")} lessons` : r.repo ? repoLabel(r.repo) : (r.chatTitle ?? "conductor");
  return (
    <Fragment>
      <tr className={isHeavy({ effort }) ? "heavy" : ""}>
        <td>
          <span className="agents-concept">{CONCEPT[r.concept]}</span> <b>{r.song}</b>
          {r.title && r.concept !== "chat" && <span className="muted"> · {r.title}</span>}
          {showHall && <span className="muted small"> ({r.hall.name})</span>}
        </td>
        <td>
          {chat}
          {r.queued && <span className="muted small"> · queued</span>}
        </td>
        <td>{agentName}</td>
        <td>
          <select
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              void api.configureChat(r.chatId, { model: e.target.value });
            }}
          >
            <ModelOptions models={models.some((m) => m.value === "default") ? models : [{ value: "default", label: "Default model" }, ...models]} current={model} />
          </select>
        </td>
        <td>
          {effort ? (
            <select
              className="agents-effort"
              value={effort}
              onChange={(e) => {
                const v = e.target.value as Effort;
                setEffort(v);
                void api.configureChat(r.chatId, { effort: v });
              }}
            >
              {EFFORTS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          ) : (
            <span className="muted">—</span>
          )}
        </td>
        <td className="muted">{r.profile ?? "none"}</td>
        <td>
          <button className="link small" onClick={onOpen} title={r.hall.shown ? "Open this chat" : `Switch to the ${r.hall.name} hall`}>
            {r.hall.shown ? "Open" : `Go to ${r.hall.name}`}
          </button>
        </td>
      </tr>
      {r.subagents.map(({ s, depth }) => (
        <SubagentLine key={s.id} s={s} depth={depth} chatId={r.chatId} now={now} />
      ))}
    </Fragment>
  );
}

const STATUS: Record<Subagent["status"], string> = { running: "running", completed: "done", failed: "failed", stopped: "stopped" };

/** A subagent under the chat that started it: what it does, its model, and the context each of its requests re-reads. */
function SubagentLine({ s, depth, chatId, now }: { s: Subagent; depth: number; chatId: string; now: number }) {
  const running = s.status === "running";
  const big = isBigContext(s);
  const [stopping, setStopping] = useState(false);
  return (
    <tr className={`agents-sub${running ? "" : " ended"}${big && running ? " big" : ""}`}>
      <td style={{ paddingLeft: 8 + 18 * (depth + 1) }}>
        <span className="muted">↳ </span>
        {s.description}
        {s.status === "running" && s.doing && <span className="muted"> · {s.doing}</span>}
      </td>
      <td className="muted">
        {STATUS[s.status]} · {elapsedShort((s.endedAt ?? now) - s.startedAt)}
        {s.background && running ? " · background" : ""}
      </td>
      <td className="muted">{s.type ?? "subagent"}</td>
      <td>{modelShort(s.model)}</td>
      <td className="muted">—</td>
      <td className={big && running ? "agents-big" : "muted"} title="The context its latest request carried: every further request re-reads it">
        {s.contextTokens > 0 ? `${tokensShort(s.contextTokens)} context` : "…"} · {s.calls} request{s.calls === 1 ? "" : "s"}
        {s.toolUses !== undefined ? ` · ${s.toolUses} tool${s.toolUses === 1 ? "" : "s"}` : ""}
      </td>
      <td>
        {running && (
          <button
            className="link small"
            disabled={stopping}
            title="Stop this subagent; the chat's own turn goes on"
            onClick={() => {
              setStopping(true);
              void api.stopSubagent(chatId, s.id).finally(() => setStopping(false));
            }}
          >
            Stop
          </button>
        )}
      </td>
    </tr>
  );
}
