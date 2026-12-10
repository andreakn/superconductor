// What a wish's verifier said and what it cost, on its card (🔁 list, Wishlist): the risk and the rubric
// (a click opens each criterion's note), and what its chats used (decision 337).
import { usageText } from "../../shared/linernotes.ts";
import { RUBRIC_CRITERIA, type WishRun } from "../../shared/types.ts";
import { RUBRIC_TEXT, rubricLine } from "../../shared/verdict.ts";

const MARK = { pass: "✅", fail: "❌", "n/a": "➖" } as const;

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
          {v.rubric && (
            <ul>
              {RUBRIC_CRITERIA.map((c) => (
                <li key={c}>
                  {MARK[v.rubric![c].grade]} {RUBRIC_TEXT[c].label}
                  {v.rubric![c].note ? <span className="muted"> · {v.rubric![c].note}</span> : null}
                </li>
              ))}
            </ul>
          )}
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
