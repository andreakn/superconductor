// What a wish's verifier said and what it cost, on its card (🔁 list, Wishlist): the risk and the rubric
// (a click opens each criterion's note), and what its chats used (decision 337).
import { usageText } from "../../shared/linernotes.ts";
import { useState } from "react";
import { RUBRIC_CRITERIA, type Rubric, type WishRun } from "../../shared/types.ts";
import { RISK_MARK, RUBRIC_TEXT, rubricEntry, rubricLine } from "../../shared/verdict.ts";
import { askConfirm } from "./Dialog.tsx";

const api = window.superconductor;

const MARK = { pass: "✅", fail: "❌", "n/a": "➖" } as const;

/** Each criterion the verifier graded, with its note. */
export function RubricList({ rubric }: { rubric: Rubric }) {
  return (
    <ul>
      {RUBRIC_CRITERIA.map((c) => {
        const e = rubricEntry(rubric, c);
        return (
          <li key={c}>
            {MARK[e.grade]} {RUBRIC_TEXT[c].label}
            {e.note ? <span className="muted"> · {e.note}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function WishFacts({ run }: { run: Pick<WishRun, "verified" | "usage"> }) {
  const v = run.verified;
  const cost = usageText(run.usage);
  if (!v && !cost) return null;
  return (
    <span className="wish-facts small">
      {v && (
        <details className={`wish-rubric risk-${v.risk}`}>
          <summary title="What the verifier graded when it approved the work, and how risky it is to merge without reading it">{rubricLine(v.rubric, v.risk)}</summary>
          {v.riskReason && <div className="muted">{v.riskReason}</div>}
          {v.rubric && <RubricList rubric={v.rubric} />}
        </details>
      )}
      {cost && (
        <span className="muted" title="What its chats used so far: Claude's cost, or Copilot's tokens (it reports no money)">
          {cost}
        </span>
      )}
    </span>
  );
}

/**
 * A PR held for its 🟠 Medium merge risk: after reading the verifier's warning (asked again in the dialog), mark the wish OK
 * at that risk, so only 🔴 High pauses it from now on. Once marked, a note says so. Held in its orchestra's shadow trial
 * (the raised "Merges up to" would have merged it), also "Would not merge". Nothing for other holds.
 */
export function AcceptRisk({ run }: { run: Pick<WishRun, "key" | "stage" | "verified" | "riskNoted" | "acceptedRisk" | "shadowHeld"> }) {
  const [said, setSaid] = useState<string | null>(null);
  if (run.acceptedRisk) {
    return (
      <span className="muted small" title={`Marked OK by ${run.acceptedRisk.by}, ${run.acceptedRisk.at.slice(0, 16).replace("T", " ")}: only 🔴 High risk pauses it now`}>
        👍 OK up to {RISK_MARK[run.acceptedRisk.risk]}
      </span>
    );
  }
  const risk = run.verified?.risk;
  const shadow = Boolean(run.shadowHeld);
  if (run.stage !== "pr" || !risk || run.riskNoted !== risk || !(risk === "medium" || shadow)) return null;
  const why = run.verified?.riskReason;
  return (
    <>
      <button
        className="small"
        title={
          shadow
            ? "The shadow trial: the orchestra's raised \"Merges up to\" would have merged this. OK counts as one agreement toward the trial, and merges it now"
            : "Read the verifier's warning first. Merges this wish's PR by itself and carries on through later rounds (conflicts, CI fixes, Copilot, re-verifications); only 🔴 High pauses it"
        }
        onClick={async () => {
          const ask = shadow
            ? `Would you merge ${run.key} at ${RISK_MARK[risk]} risk?\n\nThe verifier's warning: ${why ?? "(no reason given)"}\n\nOK merges its PR now, and counts as one agreement in the shadow trial.`
            : `Mark ${run.key} OK at ${RISK_MARK.medium} risk?\n\nThe verifier's warning: ${why ?? "(no reason given)"}\n\nIts PR merges by itself now, and in later rounds too unless one comes back ${RISK_MARK.high}.`;
          if (!(await askConfirm(ask))) return;
          const r = await api.acceptWishRisk(run.key).catch((e: Error) => ({ ok: false as const, error: e.message }));
          setSaid(r.ok ? r.value : r.error);
        }}
      >
        OK at {risk} risk
      </button>
      {shadow && (
        <button
          className="small"
          title="You would not merge this: the shadow trial starts its count again, and the wish waits for you (sc:needs-human) to say what should change"
          onClick={async () => {
            if (!(await askConfirm(`Would not merge ${run.key}?\n\nThe shadow trial starts its count again, and the wish waits for you (sc:needs-human): say on its issue what should change.`))) return;
            const r = await api.rejectWishShadow(run.key).catch((e: Error) => ({ ok: false as const, error: e.message }));
            setSaid(r.ok ? r.value : r.error);
          }}
        >
          Would not merge
        </button>
      )}
      {said && <span className="muted small">{said}</span>}
    </>
  );
}
