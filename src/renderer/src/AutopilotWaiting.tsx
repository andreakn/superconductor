// What autopilot (or 🥊 Fight) waits for, as an icon: a blinking control tower with "done/all" checks while CI
// runs, other icons for chats at work, Copilot, people, GitHub and merging (they pulse: it is still going), and a
// steady bell when a step is left to the user. The words are on hover (AutopilotState.waitingFor, core/autopilot.ts).
import type { ReactNode } from "react";
import type { AutopilotState, AutopilotWait } from "../../shared/types.ts";
import { BellIcon, BotIcon, ChatWorkIcon, HourglassIcon, MergeIcon, PersonIcon, TowerIcon, WrenchIcon } from "./Icons.tsx";

const KINDS: Record<AutopilotWait, { icon: () => ReactNode; label: string }> = {
  ci: { icon: TowerIcon, label: "Waiting for CI" },
  fix: { icon: WrenchIcon, label: "A chat is fixing what it was handed" },
  chat: { icon: ChatWorkIcon, label: "A chat is at its work" },
  copilot: { icon: BotIcon, label: "Waiting for Copilot's review" },
  people: { icon: PersonIcon, label: "Waiting for people" },
  github: { icon: HourglassIcon, label: "Waiting for GitHub" },
  you: { icon: BellIcon, label: "Waiting for you" },
  merge: { icon: MergeIcon, label: "Merging" },
};

/** "3 min", "1 h 5 min": how long it has waited. */
function waited(since: string | undefined, now: number): string | undefined {
  if (!since) return undefined;
  const min = Math.floor((now - Date.parse(since)) / 60_000);
  if (!(min >= 1)) return "under a minute";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}

export function autopilotWaitingTitle(a: AutopilotState, now = Date.now()): string {
  const k = a.waitingKind ? KINDS[a.waitingKind] : undefined;
  const ci = a.ci ? ` (${a.ci.done}/${a.ci.total} checks done)` : "";
  const long = waited(a.waitingSince, now);
  return [k?.label, a.waitingFor && `Waiting for ${a.waitingFor}${ci}`, long && `for ${long}`].filter(Boolean).join("\n");
}

/** Nothing when it is not known what it waits for (a state from before kinds). */
export function AutopilotWaiting({ a, compact }: { a: AutopilotState; compact?: boolean }) {
  if (!a.waitingKind) return null;
  const k = KINDS[a.waitingKind];
  return (
    <span className={`autopilot-wait wait-${a.waitingKind}${compact ? " compact" : ""}`} title={autopilotWaitingTitle(a)} aria-label={k.label}>
      <k.icon />
      {a.waitingKind === "ci" && a.ci && (
        <span className="autopilot-ci">
          {a.ci.done}/{a.ci.total}
        </span>
      )}
    </span>
  );
}
