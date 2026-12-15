// The PRs autopilot holds for their merge risk (AutopilotState.holds, core/autopilot.ts verifyGate), in its bar in the
// feature's header: the risk and the PR on a button, so a hold is never only a bell. The button opens what the verifier
// said (risk, reason, summary, rubric) and Greenlight, which merges that verified head anyway (core/autopilot.ts greenlight).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RISKS, type AutopilotHold } from "../../shared/types.ts";
import { RISK_MARK } from "../../shared/verdict.ts";
import { tell } from "./Dialog.tsx";
import { RubricList } from "./WishFacts.tsx";

const api = window.superconductor;

export function AutopilotHolds({ featureId, holds }: { featureId: string; holds: AutopilotHold[] }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!at) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAt(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [at]);
  if (!holds.length) return null;
  // The highest risk held decides the button's colour.
  const worst = holds.reduce((w, h) => (RISKS.indexOf(h.risk) > RISKS.indexOf(w) ? h.risk : w), holds[0].risk);
  const prs = holds.map((h) => `${h.repo} #${h.pr}`).join(", ");
  const go = async (h: AutopilotHold) => {
    setBusy(h.repo);
    const r = await api.greenlightAutopilot(featureId, h.repo).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setBusy(null);
    if (!r.ok) return void tell(r.error);
    if (holds.length === 1) setAt(null);
  };
  return (
    <>
      <button
        ref={button}
        className={`autopilot-hold risk-${worst}`}
        aria-expanded={Boolean(at)}
        title={`The verifier approved ${prs}, but at a merge risk above what this orchestra merges by itself: autopilot waits for you. Click to read why, and greenlight it`}
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { x: Math.max(8, Math.min(b.left, window.innerWidth - 420)), y: b.bottom + 4 });
        }}
      >
        {RISK_MARK[worst]} risk · {prs} · Greenlight…
      </button>
      {at &&
        createPortal(
          <div ref={ref} className="menu autopilot-holds" style={{ left: at.x, top: at.y }} onClick={(e) => e.stopPropagation()}>
            <div className="autopilot-holds-head">✈️ Held for its merge risk</div>
            {holds.map((h) => (
              <div key={h.repo} className={`autopilot-held risk-${h.risk}`}>
                <div className="autopilot-held-title">
                  <strong>
                    {h.repo} #{h.pr}
                  </strong>{" "}
                  <span className="autopilot-held-risk">{RISK_MARK[h.risk]} merge risk</span>
                </div>
                {h.riskReason && <div className="autopilot-held-reason">{h.riskReason}</div>}
                <div className="muted autopilot-held-summary">{h.summary}</div>
                {h.rubric && (
                  <details className="wish-rubric">
                    <summary>The verifier's rubric</summary>
                    <RubricList rubric={h.rubric} />
                  </details>
                )}
                <small className="muted">
                  Only {RISK_MARK[h.max]} risk or below is merged without you (the orchestra's setting). Greenlight merges commit {h.head.slice(0, 8)} once
                  everything else is cleared; a later push is verified afresh.
                </small>
                <button className="primary autopilot-greenlight" disabled={busy !== null} onClick={() => void go(h)}>
                  {busy === h.repo ? "Greenlighting…" : `Greenlight ${h.repo} #${h.pr}`}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
