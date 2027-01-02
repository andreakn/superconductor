// The usage limit in the window: a feature's budget of automatic resumes (a chip by its settings), and a stopped
// chat's banner saying when the limit resets, offering to resume it then or now (core/quotaresume.ts).
import { useEffect, useState } from "react";
import { agentShortName, type Chat } from "../../shared/chat.ts";
import { otherAgent, quotaStopText } from "../../shared/quota.ts";
import { type Feature, isChat } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

const CHIP_TITLE =
  "When the agent's usage limit (Claude's 5-hour window, a weekly limit, a rate limit) stops a chat here, resume it by itself once the limit resets, at most this many times. One reset resumes all its stopped chats and uses one.";

/** How many automatic resumes are left (none by default); set before a stop, or after one. */
export function QuotaResumesChip({ f }: { f: Feature }) {
  const n = f.quotaResumes ?? 0;
  return (
    <select
      className={`profile-chip quota-chip${n ? "" : " none"}`}
      value={n}
      disabled={f.archived}
      title={CHIP_TITLE}
      onChange={async (e) => {
        const r = await api.setQuotaResumes(f.id, Number(e.target.value));
        if (!r.ok) void tell(r.error);
      }}
    >
      <option value={0}>no auto-resume</option>
      {[1, 2, 3, 5, 10, ...(n && ![1, 2, 3, 5, 10].includes(n) ? [n] : [])]
        .sort((a, b) => a - b)
        .map((k) => (
          <option key={k} value={k}>
            auto-resume ≤ {k}×
          </option>
        ))}
    </select>
  );
}

/** A minute clock, so "in 2 h 10 min" counts down. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** Under a chat the usage limit stopped: when it resets, and whether it carries on by itself then. */
export function QuotaBanner({ chat, ws }: { chat: Chat; ws: Feature }) {
  const stop = chat.quotaStop;
  const now = useNow(Boolean(stop));
  const [busy, setBusy] = useState(false);
  if (!stop) return null;
  const left = ws.quotaResumes ?? 0;
  const t = quotaStopText(stop, now);
  const what = isChat(ws) ? "chat" : "feature";
  const other = otherAgent(chat.agent);
  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) void tell(r.error);
  };
  return (
    <div className="quota-banner">
      <div>
        ⏳ <b>Stopped by the usage limit</b>: {t.resets}.{" "}
        {left > 0 ? (
          <>
            It carries on by itself {t.resumes} ({left} automatic resume{left === 1 ? "" : "s"} left for this {what}).
          </>
        ) : (
          <>It waits for you.</>
        )}
      </div>
      {!ws.archived && (
        <div className="row quota-actions">
          {left > 0 ? (
            <button className="link" disabled={busy} onClick={() => void run(() => api.setQuotaResumes(ws.id, 0))} title="Leave it stopped until you resume it">
              Don't resume by itself
            </button>
          ) : (
            <button className="primary" disabled={busy} onClick={() => void run(() => api.setQuotaResumes(ws.id, 1))} title={`Gives this ${what} one automatic resume: its stopped chats carry on once the limit resets`}>
              Resume when it resets
            </button>
          )}
          {left > 0 && left < 20 && (
            <button className="link" disabled={busy} onClick={() => void run(() => api.setQuotaResumes(ws.id, left + 1))} title="One more automatic resume, for the next time the limit stops it">
              +1 resume
            </button>
          )}
          {!chat.coda && !chat.audition && !chat.lessons && (
            <button
              disabled={busy}
              onClick={() => void run(() => api.continueWith(chat.id, other))}
              title={`${agentShortName(other)} carries this chat on now, in the same worktree: a new session that reads the conversation so far. Its turns count under ${agentShortName(other)}.`}
            >
              Continue with {agentShortName(other)}
            </button>
          )}
          <button disabled={busy} onClick={() => void run(() => api.resumeQuotaNow(ws.id))} title={`Tell its stopped chats to carry on now (uses no automatic resume). If the limit still holds, they stop again.`}>
            Resume now
          </button>
        </div>
      )}
    </div>
  );
}
