// A repo's Lessons tab (Coda): the lessons its earlier work left behind, kept on this machine only and
// told to every new chat in the repo, beside the repo's lessons chat, where the user tweaks them.
import { useEffect, useState } from "react";
import { type AuditionTally, tallyLine } from "../../shared/auditions.ts";
import type { Chat } from "../../shared/chat.ts";
import { activeLessons, isProposal, LAWS_KEY, type Lesson, LESSON_SOURCES, lessonsReport, lessonVerdict, onTrial, rankLessons, stageLabel, TRIAL_FEATURES } from "../../shared/coda.ts";
import { dispatch } from "./commands.ts";
import type { Feature } from "../../shared/types.ts";
import { SingleChat } from "./Chat.tsx";
import { LawsOfTheLand } from "./Laws.tsx";

const api = window.superconductor;

type Listing = { lessons: Lesson[]; feedback: number; people: number; folder: string; laws: Lesson[]; auditions: Record<string, AuditionTally> };

/** A repo's lessons, read again whenever they change. */
export function useLessons(repo: string) {
  const [list, setList] = useState<Listing | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void api.listLessons(repo).then((l) => alive && setList(l));
    load();
    const off = api.onLessonsChanged((r) => (r === repo || r === LAWS_KEY) && load());
    return () => {
      alive = false;
      off();
    };
  }, [repo]);
  return list;
}

const sourceLabel = (s: Lesson["source"]) => LESSON_SOURCES.find((x) => x.value === s)?.label ?? s;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export function LessonsView({ f, repo, chat }: { f: Feature; repo: string; chat?: Chat }) {
  const list = useLessons(repo);
  const [showRetired, setShowRetired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [copied, setCopied] = useState(false);

  // The lessons chat is made the first time the tab is opened (not for features that never look).
  useEffect(() => {
    if (chat || f.archived || opening) return;
    setOpening(true);
    void api.lessonsChat(f.id, repo).then((r) => {
      setOpening(false);
      if (!r.ok) setError(r.error);
    });
  }, [chat?.id, f.id, repo]);

  const lessons = list?.lessons ?? [];
  const active = rankLessons(activeLessons(lessons));
  const retired = lessons.filter((l) => l.retired && !l.proposed);
  const proposed = lessons.filter(isProposal).length;
  const holding = active.filter((l) => lessonVerdict(l).kind === "holding").length;
  const leaking = active.filter((l) => lessonVerdict(l).kind === "leaking").length;
  const trial = active.filter(onTrial).length;
  const copyReport = async () => {
    if (!list) return;
    await navigator.clipboard.writeText(lessonsReport(repo, lessons, { total: list.feedback, people: list.people }));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggle = async (l: Lesson) => {
    const r = await api.retireLesson(repo, l.id, !l.retired);
    if (!r.ok) setError(r.error);
  };

  const makeLaw = async (l: Lesson) => {
    const r = await api.makeLaw(repo, l.id);
    if (!r.ok) setError(r.error);
  };

  return (
    <div className="lessons">
      <div className="lesson-list">
        <div className="lessons-head">
          <strong>Lessons</strong>
          <span className="muted small">
            {active.length - trial} in force{trial ? ` · ${trial} on trial` : ""}{list ? ` · ${list.feedback} review comment${list.feedback === 1 ? "" : "s"} kept` : ""}
          </span>
          <span className="spacer" />
          {active.length > 0 && (
            <button className="link small" onClick={() => void copyReport()} title="Copy the lessons and their numbers as a markdown table, to show what they are worth">
              {copied ? "Copied" : "Copy report"}
            </button>
          )}
        </div>
        {active.length > 0 && (
          <div className="lessons-score small" title="Holding: told to later features, and the feedback behind it has not come back since. Came back: the same point was made again after the lesson.">
            <span className="verdict-holding">{holding} holding</span>
            <span className="verdict-leaking">{leaking} came back</span>
            <span className="muted">{active.length - holding - leaking} not tested yet</span>
          </div>
        )}
        <p className="muted small">
          Learnt from review comments, CI and your corrections. Kept on this machine only (never in the repo); every new chat in {repo} is told them.
        </p>
        {error && <div className="del small">{error}</div>}
        {proposed > 0 && (
          <button className="link small" onClick={() => dispatch("openCoda")} title="Coda's proposals for this repo: learn or forget them in the Coda view">
            {proposed} proposed lesson{proposed === 1 ? "" : "s"} waiting in Coda
          </button>
        )}
        {list && !active.length && <div className="muted">No lessons yet. Coda proposes them as features finish (learn them in the Coda view), or ask the chat beside to add one.</div>}
        {active.map((l) => (
          <LessonCard key={l.id} l={l} tally={list?.auditions[l.id]} onToggle={() => void toggle(l)} onLaw={() => void makeLaw(l)} />
        ))}
        <LawsOfTheLand laws={list?.laws ?? []} onError={setError} />
        {retired.length > 0 && (
          <button className="link small" onClick={() => setShowRetired(!showRetired)}>
            {showRetired ? "Hide" : "Show"} {retired.length} retired
          </button>
        )}
        {showRetired && retired.map((l) => <LessonCard key={l.id} l={l} tally={list?.auditions[l.id]} onToggle={() => void toggle(l)} />)}
        {list && (
          <span className="muted small lessons-folder" title="Where Coda keeps this repo's lessons and review feedback">
            {list.folder}
          </span>
        )}
      </div>
      <div className="lessons-chat">
        {chat ? <SingleChat chat={chat} ws={f} /> : <div className="chat-empty muted">{f.archived ? "The feature is archived." : "Starting the lessons chat…"}</div>}
      </div>
    </div>
  );
}

function LessonCard({ l, tally, onToggle, onLaw }: { l: Lesson; tally?: AuditionTally; onToggle: () => void; onLaw?: () => void }) {
  const v = lessonVerdict(l);
  return (
    <div className={`lesson${l.retired ? " retired" : ""}`}>
      <div className="lesson-rule">
        {!l.retired && (
          <span
            className={`lesson-stage stage-${l.trial ? "trial" : "force"}`}
            title={
              l.trial
                ? `Learnt from a Coda proposal: told to the agents, and in force once Coda has looked back over ${TRIAL_FEATURES} features it was told in without its feedback coming back. Retired if it comes back first.${l.trial.passed.length ? `\nPassed: ${l.trial.passed.join(", ")}` : ""}`
                : `In force: told to every new chat in the repo${l.promotedAt ? ` (passed its trial ${day(l.promotedAt)})` : ""}.`
            }
          >
            {stageLabel(l)}
          </span>
        )}
        {l.rule}
      </div>
      {l.why && <div className="muted small">{l.why}</div>}
      {!l.retired && (
        <div
          className={`lesson-verdict small verdict-${v.kind}`}
          title={`Told to the chats of ${v.told} feature${v.told === 1 ? "" : "s"}${l.toldIn?.length ? ` (${l.toldIn.join(", ")})` : ""}.${l.since?.length ? `\nMade again since:\n${l.since.join("\n")}` : ""}`}
        >
          {v.label}
        </div>
      )}
      {tally && tally.comments > 0 && (
        <div
          className="lesson-auditions muted small"
          title={`Audition comments that applied this lesson, and how they were received on GitHub (your own reactions and replies not counted; resolved and replied count comments). Kept apart from its trial: it never moves held or came back.\nPRs: ${tally.prs.join(", ")}`}
        >
          {tallyLine(tally)}
        </div>
      )}
      <div className="lesson-meta muted small">
        <span className={`lesson-source src-${l.source}`}>{sourceLabel(l.source)}</span>
        <span>seen {l.seen}×</span>
        <span title={l.updatedAt ? `Updated ${day(l.updatedAt)}` : undefined}>{day(l.createdAt)}</span>
        {l.feature && <span>in {l.feature}</span>}
        {l.evidence.length > 0 && (
          <span title={l.evidence.join("\n")}>
            {l.evidence.length} source{l.evidence.length === 1 ? "" : "s"}
          </span>
        )}
        <span className="spacer" />
        <span className="muted">{l.id}</span>
        {onLaw && !l.retired && !l.trial && (
          <button className="link small" onClick={onLaw} title="Make this a law of the land: every chat in every hall is told it, whatever the repo (the repo's own copy is retired)">
            Make law
          </button>
        )}
        <button className="link small" onClick={onToggle} title={l.retired ? "Tell the agents this lesson again" : "Stop telling the agents this lesson (kept for the record)"}>
          {l.retired ? "Revive" : "Retire"}
        </button>
      </div>
      {l.retired?.reason && <div className="muted small">Retired: {l.retired.reason}</div>}
    </div>
  );
}
