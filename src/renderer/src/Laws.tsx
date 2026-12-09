// Laws of the land: lessons made law for all the user's work. Told to every chat in every hall, whatever
// the repo; kept on this machine (the data folder), in no hall. Listed in the Lessons tab and the Coda view.
import { type Lesson, LESSON_SOURCES } from "../../shared/coda.ts";

const api = window.superconductor;
const sourceLabel = (s: Lesson["source"]) => LESSON_SOURCES.find((x) => x.value === s)?.label ?? s;

/** The laws in force, each with an Unmake button. Nothing when there are none. */
export function LawsOfTheLand({ laws, onError }: { laws: Lesson[]; onError: (message: string) => void }) {
  if (!laws.length) return null;
  const unmake = async (l: Lesson) => {
    const r = await api.unmakeLaw(l.id);
    if (!r.ok) onError(r.error);
  };
  return (
    <section className="laws">
      <h3>Laws of the land</h3>
      <p className="muted small">Told to every chat in every hall, whatever the repo.</p>
      {laws.map((l) => (
        <div key={l.id} className="lesson law">
          <div className="lesson-rule">{l.rule}</div>
          {l.why && <div className="muted small">{l.why}</div>}
          <div className="lesson-meta muted small">
            <span className={`lesson-source src-${l.source}`}>{sourceLabel(l.source)}</span>
            {l.feature && <span>from {l.feature}</span>}
            <span className="spacer" />
            <button className="link small" onClick={() => void unmake(l)} title="Stop telling every chat this law (kept for the record)">
              Unmake
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
