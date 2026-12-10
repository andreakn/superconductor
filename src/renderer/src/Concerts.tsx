// Configure → a Jira setup's concerts: saved filters (boards) a feature's new task can be made to show up
// in, each with the project, labels and field values a new issue needs to match it.
import type { ConfigInput, JiraConcert } from "../../shared/types.ts";

const api = window.superconductor;

/** A concert while it is edited: its labels and fields as typed, turned into values on save (concertsReady). */
type Draft = JiraConcert & { labelsText?: string; fieldsText?: string };

const labelsText = (c: Draft) => c.labelsText ?? (c.labels ?? []).join(", ");
const fieldsText = (c: Draft) => c.fieldsText ?? (c.fields && Object.keys(c.fields).length ? JSON.stringify(c.fields, null, 2) : "");

/** Fields typed as JSON: an object, or an error saying what is wrong. */
function parseFields(text: string): { fields?: Record<string, unknown>; error?: string } {
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: 'not a JSON object (e.g. { "customfield_11801": "<team id>" })' };
    return { fields: v as Record<string, unknown> };
  } catch (e) {
    return { error: `not valid JSON (${(e as Error).message})` };
  }
}

/** One concert's edits made final; an error names the concert and what is wrong. */
function ready(c: Draft, where: string): JiraConcert | string {
  const { labelsText: lt, fieldsText: ft, ...rest } = c;
  const parsed = ft === undefined ? { fields: rest.fields } : parseFields(ft);
  if (parsed.error) return `The fields of the concert "${c.name || "(no name)"}"${where} are ${parsed.error}.`;
  const labels = lt === undefined ? rest.labels : lt.split(",").map((l) => l.trim()).filter(Boolean);
  return { ...rest, labels, fields: parsed.fields };
}

/** The form with every concert's typed labels and fields turned into values, or the first error. */
export function concertsReady(form: ConfigInput): { form: ConfigInput } | { error: string } {
  const fix = (cs: JiraConcert[] | undefined, where: string): JiraConcert[] | string | undefined => {
    if (!cs) return undefined;
    const out: JiraConcert[] = [];
    for (const c of cs) {
      const r = ready(c, where);
      if (typeof r === "string") return r;
      out.push(r);
    }
    return out;
  };
  const general = fix(form.jira?.concerts, "");
  if (typeof general === "string") return { error: general };
  const lines = { ...form.lines };
  for (const [name, l] of Object.entries(lines)) {
    const cs = fix(l.jira?.concerts, ` (the ${name} orchestra)`);
    if (typeof cs === "string") return { error: cs };
    if (cs && l.jira) lines[name] = { ...l, jira: { ...l.jira, concerts: cs } };
  }
  return { form: { ...form, ...(form.jira ? { jira: { ...form.jira, concerts: general } } : {}), ...(form.lines ? { lines } : {}) } };
}

export function ConcertsEditor({ value, onChange, site }: { value: JiraConcert[]; onChange: (c: JiraConcert[] | undefined) => void; site?: string }) {
  const list = value as Draft[];
  const set = (i: number, patch: Partial<Draft>) => onChange(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const base = site?.trim().replace(/\/+$/, "");
  return (
    <div className="concerts">
      <p className="muted small">
        Concerts are the saved filters or boards a feature&apos;s new Jira task should show up in. A feature picks one; its new task and subtasks
        get the concert&apos;s project, labels and fields, so they match the filter. The filter&apos;s JQL is only kept for reference.
      </p>
      {list.map((c, i) => {
        const err = parseFields(fieldsText(c)).error;
        return (
          <div className="concert" key={i}>
            <div className="row">
              <input className="concert-name" value={c.name} placeholder="name, e.g. Storefront team" onChange={(e) => set(i, { name: e.target.value })} />
              <input
                className="concert-filter"
                value={c.filterId ?? ""}
                placeholder="filter id"
                title="The saved filter's id (the number in …/issues/?filter=…)"
                onChange={(e) => set(i, { filterId: e.target.value.replace(/\D/g, "") || undefined })}
              />
              {base && c.filterId && (
                <a href="#" className="small" title="Open the filter in Jira" onClick={(e) => (e.preventDefault(), api.openUrl(`${base}/issues/?filter=${c.filterId}`))}>
                  open ↗
                </a>
              )}
              <button className="icon" title="Remove" onClick={() => onChange(list.length > 1 ? list.filter((_, j) => j !== i) : undefined)}>
                ×
              </button>
            </div>
            <input className="concert-jql" value={c.jql ?? ""} placeholder="JQL, for reference (not used to create)" onChange={(e) => set(i, { jql: e.target.value || undefined })} />
            <div className="row">
              <input
                className="concert-project"
                value={c.project ?? ""}
                placeholder="project (empty: the one for new tasks)"
                onChange={(e) => set(i, { project: e.target.value.toUpperCase() || undefined })}
              />
              <input className="concert-labels" value={labelsText(c)} placeholder="labels, comma-separated" onChange={(e) => set(i, { labelsText: e.target.value })} />
            </div>
            <div className="row">
              <input
                className="concert-board"
                value={c.boardId ?? ""}
                placeholder="board id (…/boards/919)"
                title="The Scrum board that shows the filter: its id is the number in …/boards/919"
                onChange={(e) => {
                  const id = Number(e.target.value.replace(/\D/g, ""));
                  set(i, id > 0 ? { boardId: id } : { boardId: undefined, addToSprint: undefined });
                }}
              />
              <label className="small" title="Put a new task in the board's active sprint (looked up each time), so it shows on the board and not only in its backlog. Subtasks follow their task. Kanban boards and boards without an active sprint are left alone, with a warning.">
                <input type="checkbox" checked={!!c.addToSprint} disabled={!c.boardId} onChange={(e) => set(i, { addToSprint: e.target.checked || undefined })} /> add new tasks to the active sprint
              </label>
            </div>
            <textarea
              className={`concert-fields${err ? " invalid" : ""}`}
              rows={2}
              value={fieldsText(c)}
              placeholder='fields as JSON, e.g. { "customfield_11801": "<team id>" }'
              spellCheck={false}
              onChange={(e) => set(i, { fieldsText: e.target.value })}
            />
            {err && <small className="del">These fields are {err}.</small>}
          </div>
        );
      })}
      <button className="link" onClick={() => onChange([...list, { name: "" }])}>
        + Add a concert
      </button>
    </div>
  );
}
