import { useState } from "react";
import { createPortal } from "react-dom";
import { type Feature, isChat } from "../../shared/types.ts";
import { askChoice, DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

type Scope = "hall" | "feature" | "repo";

/** Asks an open scratchpad to save what is typed (it pushes the save's promise to `detail.wait`). */
export const SCRATCH_FLUSH = "superconductor-scratch-flush";
/** Tells an open scratchpad that a note changed under it (`detail.featureId`: the feature noted in); it reads its notes again. */
export const SCRATCH_CHANGED = "superconductor-scratch-changed";

/**
 * "Note to self…" from a sidebar row's menu: a note appended (dated) to the feature's note-to-self, one of its
 * repos' shared notes, or the hall's note to self (core/scratchpad.ts appendNote).
 */
export function NoteToSelf({ f, hallName, onClose }: { f: Feature; hallName?: string; onClose: () => void }) {
  const [scope, setScope] = useState<Scope>("feature");
  const [repo, setRepo] = useState(f.repos[0]?.name ?? "");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const what = isChat(f) ? "Chat" : "Feature";
  const canSave = !!text.trim() && !saving && (scope !== "repo" || !!repo);

  async function save() {
    if (!canSave) return;
    setSaving(true);
    const wait: Promise<void>[] = [];
    window.dispatchEvent(new CustomEvent(SCRATCH_FLUSH, { detail: { wait } }));
    await Promise.all(wait);
    const r = await api.noteToSelf(f.id, scope, text, scope === "repo" ? repo : undefined);
    setSaving(false);
    if (!r.ok) return void (await askChoice({ title: "Could not save the note", body: r.error, buttons: [{ id: "ok", label: "OK", primary: true }] }));
    window.dispatchEvent(new CustomEvent(SCRATCH_CHANGED, { detail: { featureId: f.id } }));
    onClose();
  }

  const option = (value: Scope, label: string, title: string) => (
    <label className="note-scope" title={title}>
      <input type="radio" name="note-scope" checked={scope === value} onChange={() => setScope(value)} /> {label}
    </label>
  );
  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog note-to-self" role="dialog" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <DialogTitle onClose={onClose}>Note to self</DialogTitle>
        <div className="row">
          {option("hall", hallName ? `Concert hall (${hallName})` : "Concert hall", "The hall's note to self (⌂ note-to-self), in the scratchpad of every feature in this hall")}
          {option("feature", what, `note-to-self in this ${what.toLowerCase()}'s scratchpad`)}
          {f.repos.length > 0 && option("repo", "Repo", "The repo's note, shared by every feature with the repo")}
          {scope === "repo" &&
            (f.repos.length > 1 ? (
              <select className="note-repo" value={repo} onChange={(e) => setRepo(e.target.value)}>
                {f.repos.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}/
                  </option>
                ))}
              </select>
            ) : (
              <span className="muted">{repo}/</span>
            ))}
        </div>
        <textarea
          autoFocus
          rows={6}
          value={text}
          placeholder="Write it down… (⌘/Ctrl+Enter saves)"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void save();
            }
          }}
        />
        <div className="row">
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!canSave} onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
