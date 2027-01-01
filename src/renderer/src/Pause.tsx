// "Pause everything" in the window (core/pause.ts): the strip in the left pane while it is on, the button on the
// Agents screen, and the banner over a paused feature's message box.
import { useState, useSyncExternalStore } from "react";
import { heldText, NOT_PAUSED, type PauseStatus } from "../../shared/pause.ts";
import { type Feature, isChat } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";
import { onInstanceSwitched } from "./instance.ts";

const api = window.superconductor;

let status: PauseStatus = NOT_PAUSED;
const listeners = new Set<() => void>();
const heard = (s: PauseStatus) => {
  status = s;
  for (const l of listeners) l();
};
api.onPauseChanged(heard);
/** Asked when the window loads, and when it shows another instance (one from before this has no answer). */
const load = () => void api.pauseStatus().then(heard, () => heard(NOT_PAUSED));
load();
onInstanceSwitched(load);
const listen = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const usePause = (): PauseStatus => useSyncExternalStore(listen, () => status);

/** A press at a time, and what went wrong is said. */
function useRun(): [boolean, (fn: () => Promise<PauseStatus>) => void] {
  const [busy, setBusy] = useState(false);
  return [
    busy,
    (fn) => {
      setBusy(true);
      void fn()
        .then(heard, (e: Error) => void tell(e.message))
        .finally(() => setBusy(false));
    },
  ];
}
const stopped = (p: PauseStatus): number => Object.keys(p.held).length;
const RESUME_ALL = "Every feature that is still paused carries on where it was stopped";

/** In the left pane, so that it is not forgotten. */
export function PauseStrip() {
  const p = usePause();
  const [busy, run] = useRun();
  if (!p.on) return null;
  return (
    <div className="pause-strip" role="status">
      <span title={`No agent starts by itself: wishes, automations and autopilot wait too.${p.going.length ? ` ${p.going.length} you resumed carr${p.going.length === 1 ? "ies" : "y"} on.` : ""}`}>
        ⏸ <b>Everything is paused</b>
        {stopped(p) > 0 && ` · ${stopped(p)} stopped`}
      </span>
      <button disabled={busy} onClick={() => run(() => api.setPause(false))} title={RESUME_ALL}>
        Resume all
      </button>
    </div>
  );
}

/** In a feature's row: its work was stopped, so here is something to resume. */
export function PausedLine({ id }: { id: string }) {
  const what = useSyncExternalStore(listen, () => (status.held[id]?.cut ? "paused at work" : status.held[id] ? "a message waits" : undefined));
  return what ? <span className="ws-wait ws-paused">⏸ {what}</span> : null;
}

/** On the Agents screen: pauses everything, resumes it, or pauses again what was resumed. */
export function PauseButton() {
  const p = usePause();
  const [busy, run] = useRun();
  const pauseAll = () => run(() => api.setPause(true));
  if (!p.on)
    return (
      <button disabled={busy} onClick={pauseAll} title="Stops every agent, in every hall, and starts none by itself, to save usage. Resume the features that cannot wait one at a time, and the rest when you like">
        ⏸ Pause everything
      </button>
    );
  return (
    <>
      {p.going.length > 0 && (
        <button className="link" disabled={busy} onClick={pauseAll} title="Pauses what you have resumed since, too">
          Pause the resumed too
        </button>
      )}
      <button className="primary" disabled={busy} onClick={() => run(() => api.setPause(false))} title={RESUME_ALL}>
        ▶ Resume everything
      </button>
    </>
  );
}

/** Over the message box of a feature that is paused. */
export function PauseBanner({ ws }: { ws: Feature }) {
  const p = usePause();
  const [busy, run] = useRun();
  if (!p.on || ws.archived || p.going.includes(ws.id)) return null;
  const h = p.held[ws.id];
  const what = isChat(ws) ? "chat" : "feature";
  return (
    <div className="quota-banner pause-banner">
      <div>
        ⏸ <b>Paused with everything else</b>
        {h && heldText(h) ? `: ${heldText(h)}` : ""}. Write here, or answer it, and this {what} carries on; the rest stays paused.
      </div>
      <div className="row quota-actions">
        <button className="primary" disabled={busy} onClick={() => run(() => api.resumeFeature(ws.id))}>
          Resume this {what}
        </button>
        <button className="link" disabled={busy} onClick={() => run(() => api.setPause(false))} title={RESUME_ALL}>
          Resume everything
        </button>
      </div>
    </div>
  );
}
