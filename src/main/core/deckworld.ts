// What the Stream Deck knows of every live feature and chat, in every hall (shared/deck.ts DeckFeature), worked out
// from what the main process holds: the chats' states, their open questions, the last overviews of the PRs, the
// programs, and which chats finished while nobody looked.
import { snoozedNow } from "../../shared/snooze.ts";
import type { AttentionLine } from "../../shared/attention.ts";
import { chatAttention, featureAttention } from "../../shared/attention.ts";
import { type Chat, type ChatItem } from "../../shared/chat.ts";
import { describeAsk } from "../../shared/asks.ts";
import { type DeckAsk, type DeckFeature, type DeckProgram, type DeckRepo, deckLabel } from "../../shared/deck.ts";
import type { PauseStatus } from "../../shared/pause.ts";
import { shownPicture } from "../../shared/pictures.ts";
import { nameLabel } from "../../shared/songs.ts";
import { deployProgress, stageKind } from "../../shared/stages.ts";
import { type Feature, type FeatureOverview, isChat, type RunSummary } from "../../shared/types.ts";

/** The command is all a shell is asked to do: anything else it was given (to run it outside the sandbox, say) must be read in the window. */
const isWhole = (tool: string, input: Record<string, unknown>, text: string | undefined): boolean => tool === "Bash" && text !== undefined && text === input.command && Object.keys(input).every((k) => k === "command" || k === "description");

/** The newest thing a chat waits for you on, as a deck can answer it. */
export function deckAsk(chat: string, items: ChatItem[]): DeckAsk | undefined {
  for (const i of [...items].reverse()) {
    if (i.kind === "question" && !i.answered) return { chat, id: i.id, kind: "question", questions: i.questions.map((q) => ({ question: q.question, options: q.options.map((o) => o.label), multi: q.multiSelect })) };
    if (i.kind === "permission" && i.answer === undefined) {
      const o = (i.input && typeof i.input === "object" ? i.input : {}) as Record<string, unknown>;
      const what = [o.command, o.file_path, o.url, o.description].find((x): x is string => typeof x === "string" && x.trim() !== "");
      return { chat, id: i.id, kind: "permission", tool: i.tool, text: what ?? describeAsk(i).short, ...(isWhole(i.tool, o, what) ? { whole: true as const } : {}) };
    }
    if (i.kind === "site_ask" && !i.answered) return { chat, id: i.id, kind: "window", text: `May it open ${i.site}?` };
    if (i.kind === "proposal" && !i.answer) return { chat, id: i.id, kind: "window", text: `Add ${i.repos.map((r) => r.name).join(", ")}?` };
  }
  return undefined;
}

/** How far a feature has come: 0 no PR, 1 PR open, 2 merged, 3 in test, 4 in prod. */
export function deckStage(ov: Pick<FeatureOverview, "repos"> | undefined): number {
  const prs = (ov?.repos ?? []).filter((r) => r.pr && r.pr.state !== "CLOSED");
  if (!ov || !prs.length) return 0;
  if (!prs.every((r) => r.pr?.state === "MERGED")) return 1;
  const there = deployProgress(ov.repos).filter((p) => p.total > 0 && p.done === p.total);
  return there.some((p) => stageKind(p.stage) === "prod") ? 4 : there.some((p) => stageKind(p.stage) === "test") ? 3 : 2;
}

const reposOf = (f: Feature, ov: FeatureOverview | undefined): DeckRepo[] =>
  f.repos.map((r) => {
    const pr = ov?.repos.find((x) => x.name === r.name)?.pr;
    return { name: r.name, ...(pr ? { pr: { number: pr.number, url: pr.url, state: pr.state, checks: pr.checks.state, ...(pr.reviewDecision === "APPROVED" ? { approved: true } : {}) } } : {}) };
  });

export type DeckSources = {
  /** Every hall's features and chats, oldest first. */
  features: Feature[];
  chats: Chat[];
  chat(id: string): { running: boolean; waiting: boolean };
  /** What a waiting chat waits for. */
  ask(id: string): DeckAsk | undefined;
  /** Chats that finished or stopped while the user looked elsewhere: how. */
  unread: ReadonlyMap<string, { ok: boolean; text?: string }>;
  /** What a pause holds back (core/pause.ts), by feature. */
  held?: PauseStatus["held"];
  overview(id: string): FeatureOverview | undefined;
  runs: Record<string, RunSummary>;
  programs: Record<string, DeckProgram[]>;
};

/** Whether a feature may be on a deck: a live one of the user's, not one the app works in behind the scenes. */
export const onDeck = (f: Feature): boolean => !f.archived && !f.codaFor && !f.auditionFor && !f.automation;

/** Builds the features' states, remembering since when each is in its own. */
export class DeckWatch {
  private since = new Map<string, { key: string; at: number }>();

  features(s: DeckSources, now = Date.now()): DeckFeature[] {
    const live = s.features.filter(onDeck);
    const ids = new Set(live.map((f) => f.id));
    for (const id of this.since.keys()) if (!ids.has(id)) this.since.delete(id);
    return live.map((f) => {
      const chats = s.chats.filter((c) => c.featureId === f.id);
      let asking: DeckAsk | undefined;
      let busy = false;
      const lines = chats.map((c): AttentionLine => {
        const st = s.chat(c.id);
        const ask = st.waiting ? s.ask(c.id) : undefined;
        // The central chat's question before a repo chat's.
        if (ask && (!asking || !c.repo)) asking = ask;
        busy ||= st.running && !st.waiting;
        const ended = s.unread.get(c.id);
        return chatAttention({ running: st.running, unread: Boolean(ended), ...(st.waiting ? { ask: ask ? askText(ask) : "a question or permission request" } : {}), ...(ended ? { ended } : {}) });
      });
      const ov = s.overview(f.id);
      const line = featureAttention({ chats: lines, repos: ov?.repos ?? [], ...(f.autopilot?.blessing ? { blessing: f.autopilot.blessing } : {}) });
      // Snoozed (shared/snooze.ts): asleep, whatever it would say, until the snooze ends or it asks again.
      const snoozed = snoozedNow(f.snooze, now);
      const quiet = snoozed || (line.state === "done" && (f.status === "paused" || f.status === "waiting"));
      const state = quiet ? ("asleep" as const) : line.state;
      const key = `${state}:${asking?.id ?? ""}`;
      if (this.since.get(f.id)?.key !== key) this.since.set(f.id, { key, at: now });
      const unread = chats.find((c) => s.unread.has(c.id));
      const wants = !snoozed && (state === "needs" || Boolean(unread) || (state === "failing" && !busy));
      const title = f.title || f.jiraTask?.summary || nameLabel(f.name);
      const picture = shownPicture(f);
      const run = s.runs[f.id];
      return {
        id: f.id,
        title,
        label: deckLabel(title),
        icon: picture.icon,
        hue: picture.hue,
        ...(isChat(f) ? { chat: true as const } : {}),
        ...(f.line ? { line: f.line } : {}),
        ...(f.wish ? { wish: true as const } : {}),
        state,
        ...(busy ? { busy: true as const } : {}),
        ...(s.held?.[f.id] ? { held: true as const } : {}),
        ...(line.waitingFor ? { waitingFor: line.waitingFor } : {}),
        since: this.since.get(f.id)?.at ?? now,
        ...(wants ? { wants: true as const } : {}),
        ...(asking ? { wantsChat: asking.chat } : wants && unread ? { wantsChat: unread.id } : {}),
        ...(asking ? { ask: asking } : {}),
        ...(isChat(f) ? {} : { stage: deckStage(ov) }),
        repos: reposOf(f, ov),
        ...(run ? { run: { running: run.running, total: run.total } } : {}),
        ...(s.programs[f.id]?.length ? { programs: s.programs[f.id] } : {}),
      };
    });
  }
}

const askText = (a: DeckAsk): string => (a.kind === "question" ? a.questions.map((q) => q.question).join(" / ") : a.kind === "permission" ? `may it use ${a.tool}?` : a.text);

/**
 * Whose PRs to look at next: the one not looked at for the longest, of those due. The window looks at the open feature
 * only, and only while it is on screen; the keys show them all. A quiet one (paused, or its work is in prod) is looked at rarely.
 */
export function overviewDue(features: DeckFeature[], shown: ReadonlySet<string>, at: (id: string) => number | undefined, now = Date.now(), everyMs = 180_000): string | undefined {
  return features
    .filter((f) => shown.has(f.id) && f.repos.length > 0)
    .map((f) => ({ id: f.id, at: at(f.id) ?? 0, every: f.state === "asleep" || f.stage === 4 ? everyMs * 5 : everyMs }))
    .filter((f) => now - f.at >= f.every)
    .sort((a, b) => a.at - b.at)[0]?.id;
}
