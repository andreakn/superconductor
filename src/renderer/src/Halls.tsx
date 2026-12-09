// Halls: the concert halls Superconductor works in. A hall is a root folder with its own features, archive,
// Coda, liner notes and app state (core/halls.ts); repos, Jira and the other settings are shared by every hall.
// Every hall runs at once (core/hallstores.ts): switching shows another hall, and the others' agents carry on.
import { useEffect, useState } from "react";
import type { Hall, HallsView } from "../../shared/types.ts";
import { askChoice, askText, DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;
type Row = Hall & { isDefault: boolean };

/** The halls, read again after every change here and whenever another hall's agents start, stop or wait. */
function useHalls() {
  const [view, setView] = useState<HallsView | null>(null);
  useEffect(() => {
    void api.listHalls().then(setView);
    return api.onHallsChanged(setView);
  }, []);
  return [view, setView] as const;
}

/** A hall's agents at work and waiting for you, in words ("" when none). */
const busyText = (b: HallsView["busy"][string] | undefined) =>
  [b?.waiting ? `${b.waiting} waiting for you` : "", b?.working ? `${b.working} working` : ""].filter(Boolean).join(" · ");

/** The activity dot of a hall that is not on screen: waiting for you beats working. */
function BusyDot({ busy }: { busy: HallsView["busy"][string] | undefined }) {
  if (!busy?.waiting && !busy?.working) return null;
  return <span className={`dot ${busy.waiting ? "act-waiting" : "act-running"}`} title={busyText(busy)} />;
}

/** The dropdown under the instance selector: the halls, the active one selected, and "Manage halls…". */
export function HallSwitcher() {
  const [view, setView] = useHalls();
  const [open, setOpen] = useState(false);
  const [manage, setManage] = useState(false);
  const active = view?.halls.find((h) => h.id === view.active);

  // The window's title says which hall it is in (once there is more than one).
  useEffect(() => {
    document.title = active && view && view.halls.length > 1 ? `Superconductor · ${active.name}` : "Superconductor";
  }, [active?.name, view?.halls.length]);

  if (!view || !active) return null;

  // Nothing stops: the window starts again on the other hall while this one's agents carry on.
  const switchTo = async (h: Row) => {
    setOpen(false);
    if (h.id === view.active) return;
    const s = await api.switchHall(h.id);
    if (!s.ok) await askChoice({ title: "Could not switch", body: s.error, buttons: [{ id: "ok", label: "OK", primary: true }] });
  };
  // The other halls' activity, on the button: waiting for you beats working.
  const others = Object.entries(view.busy).filter(([id]) => id !== view.active).map(([, b]) => b);
  const othersBusy = others.length ? { waiting: others.reduce((n, b) => n + b.waiting, 0), working: others.reduce((n, b) => n + b.working, 0) } : undefined;

  return (
    <span className="radio-switch hall-switch">
      <button
        className="radio-switch-button"
        onClick={() => {
          if (!open) void api.listHalls().then(setView);
          setOpen(!open);
        }}
        title={`The hall this window shows: its features, archive, lessons and liner notes. Every hall's agents keep working.${othersBusy ? `\nOther halls: ${busyText(othersBusy)}.` : ""}`}
      >
        <span className="hall-icon">♫</span> <span className="radio-switch-name">{active.name}</span> <BusyDot busy={othersBusy} /> ▾
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover radio-popover">
            {view.halls.map((h) => (
              <button key={h.id} className={`radio-option${h.id === view.active ? " hall-active" : ""}`} onClick={() => void switchTo(h)} title={h.root}>
                <span className="hall-check">{h.id === view.active ? "✓" : ""}</span>
                <span className="radio-option-text">
                  <b>
                    {h.name} {h.id !== view.active && <BusyDot busy={view.busy[h.id]} />}
                  </b>
                  <span className="muted small">{h.id !== view.active && busyText(view.busy[h.id]) ? `${busyText(view.busy[h.id])} · ${h.root}` : h.root}</span>
                </span>
              </button>
            ))}
            <button
              className="radio-option"
              onClick={() => {
                setOpen(false);
                setManage(true);
              }}
            >
              <span className="hall-check" />
              <span className="radio-option-text">
                <b>Manage halls…</b>
              </span>
            </button>
          </div>
        </>
      )}
      {manage && <ManageHalls view={view} onChange={setView} onClose={() => setManage(false)} />}
    </span>
  );
}

function ManageHalls({ view, onChange, onClose }: { view: HallsView; onChange: (v: HallsView) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [root, setRoot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (go: () => Promise<{ ok: true; value: HallsView } | { ok: false; error: string }>) => {
    setBusy(true);
    const r = await go();
    setBusy(false);
    if (r.ok) {
      onChange(r.value);
      setError(null);
    } else setError(r.error);
    return r.ok;
  };
  const pick = async (title: string) => api.pickFolder(title);

  const add = async () => {
    if (await run(() => api.addHall(name, root))) {
      setName("");
      setRoot("");
    }
  };
  const rename = async (h: Row) => {
    const n = await askText({ title: "Rename hall", value: h.name, ok: "Rename" });
    if (n?.trim()) await run(() => api.renameHall(h.id, n));
  };
  const move = async (h: Row) => {
    const folder = await pick(`Folder for ${h.name}`);
    if (folder) await run(() => api.moveHall(h.id, folder));
  };
  const remove = async (h: Row) => {
    const r = await askChoice({
      title: `Remove ${h.name}?`,
      body: `Superconductor forgets the hall. Its folder (${h.root}) and everything in it stay where they are; you can add the folder as a hall again.`,
      buttons: [
        { id: "cancel", label: "Cancel" },
        { id: "remove", label: "Remove", primary: true },
      ],
    });
    if (r?.id === "remove") await run(() => api.removeHall(h.id));
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog halls-dialog" role="dialog">
        <DialogTitle onClose={onClose}>Halls</DialogTitle>
        <p className="muted small">
          A hall is a folder with its own features, archive, lessons, liner notes and chats. Every hall runs at once: switching shows another hall while the others' agents keep working. Repos, Jira and the other settings are shared by every hall. Laws of the land are told in every hall.
        </p>
        <div className="halls-list">
          {view.halls.map((h) => {
            const here = h.id === view.active;
            return (
              <div key={h.id} className="hall-row">
                <div className="hall-row-text">
                  <b>{h.name}</b> {here && <span className="muted small">(you are here)</span>}
                  <div className="muted small hall-root">{h.root}</div>
                </div>
                {h.isDefault ? (
                  <span className="muted small" title="The default hall follows the folders in Configure">
                    folders from Configure
                  </span>
                ) : (
                  <>
                    <button className="small" disabled={busy} onClick={() => void rename(h)}>
                      Rename
                    </button>
                    <button className="small" disabled={busy || here} title={here ? "Switch to another hall first" : "Point the hall at another folder (nothing is moved)"} onClick={() => void move(h)}>
                      Change folder
                    </button>
                    <button className="small" disabled={busy || here} title={here ? "Switch to another hall first" : "Forget the hall; its folder stays"} onClick={() => void remove(h)}>
                      Remove
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <h3>Add a hall</h3>
        <div className="row">
          <input value={name} placeholder="Name" onChange={(e) => setName(e.target.value)} />
          <input
            value={root}
            placeholder="Folder (made if missing)"
            title="The hall's folder: features/, archive/, coda/, liner-notes/ and .hall/ are made inside it"
            onChange={(e) => setRoot(e.target.value)}
          />
          <button
            onClick={async () => {
              const folder = await pick("Folder for the new hall");
              if (folder) setRoot(folder);
            }}
          >
            Choose…
          </button>
          <button className="primary" disabled={busy || !name.trim() || !root.trim()} onClick={() => void add()}>
            Add
          </button>
        </div>
        {error && <div className="del small">{error}</div>}
        <div className="row">
          <span className="spacer" />
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
