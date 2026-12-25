// The sidebar foot's new-version hint, and the list of working chats an update when idle waits on.
import { useEffect, useRef, useState } from "react";
import { updateBlockedHint, updateCount, updateHintMode } from "../../shared/update.ts";
import { type UpdateInfo, type UpdateRun } from "../../shared/types.ts";
import { useActivityVersion } from "./activity.ts";
import { askConfirm, tell } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";
import { WORKING_CONCEPTS, type WorkingChat } from "../../shared/working.ts";

const api = window.superconductor;

/** In a browser: Offstage's desktop layout on a tablet (webapi.ts). */
const inBrowser = Boolean(api.browser);

/**
 * A quiet "new version" hint: the checkout is newer than what runs, or GitHub has more (updateCount). One button:
 * restart (now, after a confirm) while no agent is working, restart when idle while one is (running or queued, as
 * main counts them: the main process waits for none for 10 s, see startUpdate). While it waits, it says how many
 * are working and can be cancelled. While a peer on the radio is shown, it is the peer's: its version, and its
 * update and restart now (the window stays on it).
 */
export function UpdateHint({ peer, onOpen }: { peer: boolean; onOpen: (w: WorkingChat) => void }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<UpdateRun | null>(null);
  // Chats at work here (main's count, the one the idle wait goes by): restart, or restart when idle.
  const [agents, setAgents] = useState(0);
  const activityVersion = useActivityVersion();
  const countAgents = () => {
    if (!peer) void api.agentsWorking().then(setAgents);
  };
  useEffect(countAgents, [activityVersion, run?.state]);
  // While it waits: which chats are working (main's list, Coda runs and lessons chats too), for the label's popover.
  const [list, setList] = useState<WorkingChat[] | null>(null);
  const [listOpen, setListOpen] = useState(false);
  // Fixed above the hint (the sidebar scrolls and clips): from the hint's place when it opened.
  const [listAt, setListAt] = useState<{ left: number; bottom: number }>({ left: 12, bottom: 80 });
  const wanted = !peer && (run?.state === "waiting" || agents > 0);
  useEffect(() => {
    if (wanted) void api.agentsWorkingList().then(setList);
  }, [wanted, listOpen, activityVersion, run?.working, agents]);
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setListOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listOpen]);
  // A failed check keeps what was known (a fetch that could not reach upstream answers ok, with a note).
  const lastFetch = useRef(0);
  const check = (fetch: boolean) => {
    if (fetch) lastFetch.current = Date.now();
    void api.checkForUpdate(fetch).then((r) => r.ok && setInfo(r.value));
  };
  useEffect(() => {
    check(true);
    // Coming back to the app (after sleep, say): ask upstream again once its answer is 5 minutes old.
    const onFocus = () => {
      check(Date.now() - lastFetch.current > 5 * 60_000);
      countAgents();
    };
    window.addEventListener("focus", onFocus);
    const t = setInterval(() => check(true), 30 * 60_000);
    // The peer shown came back (after its restart, say): its version again.
    const off = api.onRemoteReset(() => check(false));
    // An update when idle goes on in the main process: this hint follows it (and finds it again after a reload).
    if (!peer)
      void api.updateStatus().then((r) => {
        setRun(r);
        // The old version, started again after the swap failed (Windows): nobody saw that happen.
        if (r?.state === "failed" && r.afterRestart) void tell(r.error);
      });
    const offRun = peer
      ? () => {}
      : api.onUpdateRun((r) => {
          setRun(r);
          if (r?.state === "failed" && r.whenIdle) void tell(r.error);
        });
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(t);
      off();
      offRun();
    };
  }, []);
  if (!info) return null;
  const n = updateCount(info);
  const blocked = peer ? undefined : updateBlockedHint(info);
  if (blocked)
    return (
      <div className="update-hint update-blocked" title={[blocked.reason, "", ...info.commits.slice(0, 15)].join("\n")}>
        {blocked.label}
      </div>
    );
  if (n === 0) return null;
  // In a browser (Offstage's desktop layout) it is the instance itself, updated as a peer is: restarted at once.
  const away = peer && !inBrowser;
  const what = away ? "the peer shown" : "Superconductor";
  const commits = (n: number) => `${n} commit${n === 1 ? "" : "s"}`;
  const now = async () => {
    if (!(await askConfirm(`Update ${what} and restart it into the new version (${commits(n)})? Its running chats and programs are stopped.`))) return;
    setBusy(true);
    const r = await api.update(); // here: ok just before the restart; a peer: ok once it has restarted
    setBusy(false);
    if (!r.ok) void tell(r.error);
    else if (peer) check(false);
  };
  const title = [...(away ? ["On the peer shown:"] : []), ...[...info.commits, ...info.newer].slice(0, 15)].join("\n");
  if (peer || busy || run?.state === "running" || run?.state === "restarting")
    return (
      <button className="update-hint" disabled={busy || Boolean(run)} title={title} onClick={now}>
        {run?.state === "restarting" ? "Restarting…" : busy || run ? (away ? "Updating the peer…" : "Updating…") : `⬆ New version (${n}) · restart${away ? " the peer" : ""}`}
      </button>
    );
  const mode = updateHintMode(run, agents);
  if (mode === "restart")
    return (
      <button className="update-hint" title={title} onClick={now}>
        {`⬆ New version (${n}) · restart`}
      </button>
    );
  if (mode === "whenIdle")
    return (
      <button
        className="update-hint"
        title={`Update and restart once no agent has worked for 10 seconds (${agents} working now). Programs are stopped then.${list?.length ? `\n\n${workingListTitle(list)}` : ""}\n\n${title}`}
        onClick={() => void api.updateWhenIdle(true).then(setRun)}
      >
        {`⬆ New version (${n}) · restart when idle`}
      </button>
    );
  const working = run?.working ?? 0;
  const label = `⏳ Restarts when idle${working ? ` · ${working} agent${working === 1 ? "" : "s"} working` : ""}`;
  return (
    <div className="update-hint update-modes" title={title}>
      <button
        className="update-what"
        aria-expanded={listOpen}
        title={list?.length ? `${workingListTitle(list)}\n\nClick: which chats` : "Which chats are working"}
        onClick={(e) => {
          const r = (e.currentTarget.parentElement ?? e.currentTarget).getBoundingClientRect();
          setListAt({ left: r.left, bottom: window.innerHeight - r.top + 6 });
          setListOpen(!listOpen);
        }}
      >
        {label}
      </button>
      <button onClick={() => void api.updateWhenIdle(false).then(setRun)} title="Do not restart when idle after all">
        cancel
      </button>
      {listOpen && (
        <>
          <div className="popover-backdrop" onClick={() => setListOpen(false)} />
          <WorkingList
            list={list ?? []}
            at={listAt}
            onOpen={(w) => {
              setListOpen(false);
              onOpen(w);
            }}
          />
        </>
      )}
    </div>
  );
}

const WORKING_HEADINGS: Record<WorkingChat["concept"], string> = { music: "Music", wish: "Wishes", chat: "Chats", coda: "Coda ⌖" };

/** Which chat it is, in words: its repo's (labelled), a repo's lessons, or the central chat. */
const workingChatLabel = (w: WorkingChat) => (w.lessons ? `${w.repo ? repoLabel(w.repo) : ""} lessons`.trim() : w.repo ? `${repoLabel(w.repo)}'s chat` : w.concept === "chat" ? "chat" : "central chat");

/** The working chats as tooltip lines: song — title · which chat. */
function workingListTitle(list: WorkingChat[]): string {
  return list.map((w) => `${w.song}${w.title ? ` — ${w.title}` : ""} · ${workingChatLabel(w)}${w.queued ? " (queued)" : ""}`).join("\n");
}

/** The chats an update when idle waits on, by concept; a click opens one (Coda runs are never listed, so not those). */
function WorkingList({ list, at, onOpen }: { list: WorkingChat[]; at: { left: number; bottom: number }; onOpen: (w: WorkingChat) => void }) {
  return (
    <div className="popover working-popover" style={at}>
      {!list.length && <div className="muted small">No agent is working now.</div>}
      {WORKING_CONCEPTS.filter((c) => list.some((w) => w.concept === c)).map((c) => (
        <div key={c} className="working-group">
          <div className="working-heading">{WORKING_HEADINGS[c]}</div>
          {list
            .filter((w) => w.concept === c)
            .map((w) => {
              const body = (
                <>
                  <b>{w.song}</b>
                  <span>{w.title ?? ""}</span>
                  <span className="muted small">
                    {workingChatLabel(w)}
                    {w.queued ? " · queued" : ""}
                  </span>
                </>
              );
              return c === "coda" ? (
                <div key={w.chatId} className="bell-row working-row">
                  {body}
                </div>
              ) : (
                <button key={w.chatId} className="bell-row working-row" onClick={() => onOpen(w)}>
                  {body}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
