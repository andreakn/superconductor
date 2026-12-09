// The ✈️ / 🧞 menu: which steps autopilot (or a wish worked unsupervised) takes by itself in this feature.
// A step turned off is left to the user; autopilot or the wish waits on it (see core/autopilot.ts, core/supervisor.ts).
// A step the feature is past (shared/autopilot.ts autoStepsPassed) is struck through and cannot be toggled:
// ticked if autopilot (or the wish) took it, unticked if it was done without. `onStart` adds a button that
// puts the feature on autopilot from where it stands.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AUTO_STEPS, autoOn, type AutoStep, type AutoSteps } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

/** `glyph` opens the menu on a click (without selecting the row it sits in). */
export function AutoStepsMenu(props: {
  featureId: string;
  autoSteps?: AutoSteps;
  wish?: boolean;
  glyph: ReactNode;
  className?: string;
  title?: string;
  /** Steps the feature is past, and those of them autopilot took by itself (Feature.autoTaken). */
  passed?: AutoStep[];
  taken?: AutoStep[];
  start?: { label: string; title: string; onClick: () => void };
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  // Toggled here, before the feature's new state comes back.
  const [mine, setMine] = useState<AutoSteps>({});
  const ref = useRef<HTMLDivElement>(null);
  const glyph = useRef<HTMLSpanElement>(null);
  useEffect(() => setMine({}), [props.autoSteps]);
  useEffect(() => {
    if (!at) return;
    const close = (e: MouseEvent) => {
      // Outside the menu closes it (its own glyph toggles it instead).
      if (!ref.current?.contains(e.target as Node) && !glyph.current?.contains(e.target as Node)) setAt(null);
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
  const steps = { ...props.autoSteps, ...mine };
  const passed = (s: AutoStep) => Boolean(props.passed?.includes(s));
  // A wish takes every step it is let take; autopilot records the ones it took.
  const took = (s: AutoStep) => (props.wish ? autoOn({ autoSteps: steps }, s) : Boolean(props.taken?.includes(s)));
  const off = AUTO_STEPS.filter((s) => !passed(s.value) && !autoOn({ autoSteps: steps }, s.value)).length;
  const toggle = (s: AutoStep, on: boolean) => {
    setMine((m) => ({ ...m, [s]: on }));
    void api.setAutoSteps(props.featureId, { [s]: on }).then((r) => {
      if (!r.ok) void tell(r.error);
    });
  };
  const open = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    setAt(at ? null : { x: Math.min(r.left, window.innerWidth - 240), y: r.bottom + 4 });
  };
  return (
    <>
      <span
        ref={glyph}
        role="button"
        tabIndex={0}
        className={`auto-steps-glyph${off ? " some-off" : ""}${props.className ? ` ${props.className}` : ""}`}
        title={`${props.title ? `${props.title}\n` : ""}Click: what ${props.wish ? "the wish" : "autopilot"} does by itself${off ? ` (${off} step${off === 1 ? "" : "s"} left to you)` : ""}`}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") open(e as unknown as React.MouseEvent<HTMLElement>);
        }}
      >
        {props.glyph}
      </span>
      {at &&
        createPortal(
          <div
            ref={ref}
            className={`menu auto-steps${props.wish ? " wish-theme" : ""}`}
            style={{ left: at.x, top: at.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="auto-steps-head">{props.wish ? "🧞 The wish does by itself" : "✈️ Autopilot does by itself"}</div>
            {AUTO_STEPS.map((s) =>
              passed(s.value) ? (
                <label key={s.value} className="check passed" title={took(s.value) ? `Done: ${props.wish ? "the wish" : "autopilot"} took it` : "Done, without autopilot"}>
                  <input type="checkbox" checked={took(s.value)} disabled />
                  <s>{s.label}</s>
                </label>
              ) : (
                <label key={s.value} className="check">
                  <input type="checkbox" checked={autoOn({ autoSteps: steps }, s.value)} onChange={(e) => toggle(s.value, e.target.checked)} />
                  {s.label}
                </label>
              ),
            )}
            <small className="muted">
              Unchecked: left to you; it waits for you there.
              {props.passed?.length ? " Struck through: done (checked if it was done by itself)." : ""}
            </small>
            {props.start && (
              <button
                className="primary autopilot-start"
                title={props.start.title}
                onClick={() => {
                  setAt(null);
                  props.start!.onClick();
                }}
              >
                {props.start.label}
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
