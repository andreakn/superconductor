// The song preview playing, at the foot of the sidebar: what it is, how far
// along, pause/resume and stop. It keeps playing while you work elsewhere.
import { nameLabel } from "../../shared/songs.ts";
import { stopPreview, togglePreview, usePreview } from "./preview.ts";

export function NowPlaying() {
  const p = usePreview();
  if (!p.name || p.status === "idle") return null;
  const label = p.preview ? `${p.preview.title} · ${p.preview.artist}` : nameLabel(p.name);
  return (
    <div className="now-playing" title={p.preview ? `30-second preview from ${p.preview.source}` : undefined}>
      <div className="row">
        <span className="now-playing-note">♪</span>
        <span className="now-playing-title">{p.status === "none" ? `No preview found for ${nameLabel(p.name)}` : p.status === "finding" ? `Finding ${nameLabel(p.name)}…` : label}</span>
        {p.preview && (
          <button className="icon" title={p.status === "playing" ? "Pause" : "Play"} onClick={() => void togglePreview(p.name!)}>
            {p.status === "playing" ? "⏸" : "▶"}
          </button>
        )}
        <button className="icon" title="Stop" onClick={stopPreview}>
          ■
        </button>
      </div>
      {p.preview && (
        <div className="now-playing-bar">
          <span style={{ width: `${Math.round(p.progress * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
