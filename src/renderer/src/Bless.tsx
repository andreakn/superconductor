import { useState } from "react";
import { type BlessItem, awaitingBless, type PrDetails } from "../../shared/github.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

/** Where a comment was written, in words. */
function whereOf(b: BlessItem): string {
  if (b.kind === "thread") return `${b.path}${b.line ? `:${b.line}` : ""}`;
  if (b.kind === "review") return b.state === "CHANGES_REQUESTED" ? "a review asking for changes" : "a review";
  return "a comment on the PR";
}

/**
 * Comments of anyone but Copilot and the user on a PR (shared/github.ts awaitingBless): no agent reads one until the
 * user blesses it here; a dismissed one never. A comment edited after being shown has to be looked at again.
 */
export function BlessList({ pr, featureId, onDone }: { pr: PrDetails; featureId: string; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const items = awaitingBless(pr);
  async function decide(b: BlessItem, decision: "bless" | "dismiss") {
    setBusy(b.key);
    const r = await api.blessComment(featureId, b.url, b.hash, decision);
    setBusy(null);
    if (!r.ok) void tell(r.error);
    onDone();
  }
  if (!items.length) return null;
  return (
    <div className="bless-list">
      <div className="muted small">Written by others, so no agent reads {items.length === 1 ? "it" : "them"} unless you bless {items.length === 1 ? "it" : "them"}. Dismissed, never.</div>
      {items.map((b) => (
        <div key={`${b.key}#${b.hash}`} className="bless-item">
          <div className="muted small">
            <b>{b.author || "someone"}</b>
            {b.bot ? " (bot)" : ""} · {whereOf(b)}
            {b.editedBy ? ` · edited by ${b.editedBy}` : ""}{" "}
            <a href="#" onClick={(e) => (e.preventDefault(), void api.openUrl(b.url))}>
              open ↗
            </a>
          </div>
          <pre className="bless-body">{b.body}</pre>
          <div className="row">
            <button className="primary" disabled={busy === b.key} onClick={() => void decide(b, "bless")} title="Hand this to the agents like your own comments">
              Bless
            </button>
            <button disabled={busy === b.key} onClick={() => void decide(b, "dismiss")} title="No agent will ever read this one">
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** ✋ n beside a PR: comments waiting for the user's blessing; a click lists them. */
export function BlessChip({ pr, featureId, onDone }: { pr: PrDetails; featureId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const n = awaitingBless(pr).length;
  if (!n) return null;
  return (
    <span className="info-wrap">
      <button className="bless-chip link" title={`${n} comment${n === 1 ? "" : "s"} by others wait for you to bless or dismiss ${n === 1 ? "it" : "them"}`} onClick={() => setOpen(!open)}>
        ✋ {n}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover bless-popover">
            <b>
              {n} comment{n === 1 ? "" : "s"} to bless
            </b>
            <BlessList pr={pr} featureId={featureId} onDone={onDone} />
          </div>
        </>
      )}
    </span>
  );
}
