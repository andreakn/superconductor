// The phone layout's rows: a feature's heading, a chat, a wish that waits for the user, and the bar atop a screen.
// What they say comes from the same places as the desktop's (attentionUi.tsx, activity.ts, AutopilotWaiting.tsx).
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Chat } from "../../../shared/chat.ts";
import { nameLabel } from "../../../shared/songs.ts";
import type { Feature, FeatureOverview, WishRun } from "../../../shared/types.ts";
import { wishName } from "../../../shared/wishes.ts";
import { activityOf, chatLine, useActivityVersion } from "../activity.ts";
import { featureLine, WaitingLine } from "../attentionUi.tsx";
import { AutopilotWaiting } from "../AutopilotWaiting.tsx";
import { agentName } from "../Chat.tsx";
import { FeatureCost } from "../FeatureCost.tsx";
import { repoLabel } from "../labels.ts";
import { PrChip } from "../Overview.tsx";
import { statusLabel } from "../SidebarRows.tsx";
import { AcceptRisk, WishFacts } from "../WishFacts.tsx";
import { back, go } from "./phoneNav.ts";

const api = window.superconductor;

/** What a feature or chat is called here: its Jira key and title, else its song. */
export const labelOf = (f: Feature): string => [f.jiraTask?.key, f.title || f.jiraTask?.summary || nameLabel(f.name)].filter(Boolean).join(" · ");

/** The bar atop a screen: ‹, what it is, and what belongs beside it. */
export function PhoneBar({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="ph-bar">
      <button className="ph-back" onClick={back} aria-label="Back">
        ‹
      </button>
      <div className="ph-title">
        <h1>{title}</h1>
        {sub && <span className="muted small">{sub}</span>}
      </div>
      {children}
    </header>
  );
}

/** Whether `ref` has come into view (it stays true): what a row asks GitHub for waits for it. */
export function useSeen() {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !ref.current) return;
    const o = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true));
    o.observe(ref.current);
    return () => o.disconnect();
  }, [seen]);
  return { ref, seen };
}

/** What a dot says: a chat needs the user, or works. */
export function ChatDot({ chats, wants }: { chats: Chat[]; wants?: boolean }) {
  const a = activityOf(chats.map((c) => c.id));
  const [cls, title] = a.waiting || wants ? ["act-waiting", "Needs you"] : a.running ? ["act-running", "Working"] : ["setup-ok", "Idle"];
  return <span className={`dot ${cls}`} title={title} />;
}

/** A feature's heading: its state, name, what it waits for, cost and PRs; opens its page. `cost`: once it is in view. */
export function FeatureHeading({ f, chats, ov, cost }: { f: Feature; chats: Chat[]; ov: FeatureOverview | null | undefined; cost: boolean }) {
  useActivityVersion();
  const prs = (ov?.repos ?? []).filter((r) => r.pr);
  const blessing = f.autopilot?.blessing;
  return (
    <button className="ph-feature" onClick={() => go({ at: "feature", id: f.id })}>
      <span className="ph-line">
        <ChatDot chats={chats} wants={Boolean(blessing)} />
        <b className="ph-name">{labelOf(f)}</b>
        {f.autopilot && <span title={f.autopilot.goal === "review" ? "Fighting Copilot and CI" : "On autopilot"}>{f.autopilot.goal === "review" ? "🥊" : "✈️"}</span>}
        {f.autopilot && <AutopilotWaiting a={f.autopilot} compact />}
        {f.status && f.status !== "active" && <span className={`status-mini st-${f.status}`}>{statusLabel(f.status)}</span>}
        {blessing ? (
          <span className="ph-wants" title={`${blessing} comment${blessing === 1 ? "" : "s"} by others to bless`}>
            ✋ {blessing}
          </span>
        ) : null}
        <span className="ph-go">›</span>
      </span>
      <WaitingLine line={featureLine(f, chats, ov)} />
      {(prs.length > 0 || cost) && (
        <span className="ph-line ph-prs">
          {prs.map((r) => (
            <span key={r.name} className="ph-pr">
              <span className="muted small">{repoLabel(r.name)}</span> <PrChip pr={r.pr!} still />
            </span>
          ))}
          {cost && <FeatureCost featureId={f.id} />}
        </span>
      )}
    </button>
  );
}

/** A chat: under its feature its own title, in Needs you (`f`) the feature's too. */
export function ChatLine({ c, f }: { c: Chat; f?: Feature }) {
  useActivityVersion();
  const line = chatLine(c.id);
  const a = activityOf([c.id]);
  return (
    <button className="ph-row" onClick={() => go({ at: "chat", id: c.id })}>
      <ChatDot chats={[c]} />
      <span className="ph-text">
        <b>{[f ? labelOf(f) : c.title, c.repo && repoLabel(c.repo)].filter(Boolean).join(" · ")}</b>
        <span className="muted small">{[a.waiting ? "needs you" : a.running ? "working" : "", f && c.title !== f.title && c.title, agentName(c)].filter(Boolean).join(" · ")}</span>
        <WaitingLine line={line} />
      </span>
      <span className="ph-go">›</span>
    </button>
  );
}

/** A wish that waits for the user: opens its answer form, or (its PR waits to be merged) its issue. */
export function WishLine({ r, short }: { r: WishRun; short?: boolean }) {
  const holds = r.stage === "pr";
  const n = r.questions?.length ?? 0;
  const what = holds ? `waits for you to merge${r.waitingFor ? `: ${r.waitingFor}` : ""}` : n ? `${n} question${n === 1 ? "" : "s"} for you` : r.note || "needs you";
  return (
    <div className="ph-wish">
      <button className="ph-row" onClick={() => (holds ? void api.openUrl(r.url) : go({ at: "wish", key: r.key }))}>
        <span className="dot act-waiting" title="Needs you" />
        <span className="ph-text">
          <b>{short ? `Wish #${r.number}` : `${wishName(r)} ${r.title}`}</b>
          <span className="muted small ph-clamp">wish · {what}</span>
        </span>
        <span className="ph-go">{holds ? "↗" : "›"}</span>
      </button>
      {holds && (
        <div className="ph-wish-facts">
          <WishFacts run={r} />
          {r.verified?.riskReason && <span className="muted small">Verifier: {r.verified.riskReason}</span>}
          <AcceptRisk run={r} />
        </div>
      )}
    </div>
  );
}
