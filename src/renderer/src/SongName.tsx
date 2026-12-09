// A feature's name with its song's trivia on hover: who performed and wrote
// it, when, its genre, a line about it, and the start of its Wikipedia
// article (fetched the first time, so it may arrive a moment later).
import { useEffect, useRef, useState } from "react";
import { nameLabel } from "../../shared/songs.ts";
import type { SongTrivia } from "../../shared/types.ts";
import { togglePreview, usePreview } from "./preview.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

export function SongName({ name }: { name: string }) {
  const playing = usePreview();
  const mine = playing.name === name;
  const [open, setOpen] = useState(false);
  const [trivia, setTrivia] = useState<SongTrivia | null | undefined>(undefined);
  const [extract, setExtract] = useState<string | null | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setTrivia(undefined);
    setExtract(undefined);
    setOpen(false);
  }, [name]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Shown after a short rest on the name; kept while the pointer is on the card (for its link).
  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setOpen(true);
      if (trivia === undefined) void api.songTrivia(name).then(setTrivia);
      if (extract === undefined) void api.songExtract(name).then(setExtract);
    }, 350);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), 250);
  };

  return (
    <span className="song-name" onMouseEnter={show} onMouseLeave={hide}>
      {nameLabel(name)}
      {open && (
        <div className="song-card" onMouseEnter={show} onMouseLeave={hide}>
          {trivia === null ? (
            <div className="muted">Named {name}: not a song this app knows.</div>
          ) : !trivia ? (
            <div className="muted">…</div>
          ) : (
            <>
              <div className="song-card-head">
                <b>{trivia.title}</b>
                <span className="muted">{trivia.year}</span>
                {trivia.genre && <span className="song-genre">{trivia.genre}</span>}
              </div>
              {trivia.performers && <div>Performed by {trivia.performers.join(", ")}</div>}
              {trivia.composers && <div>Written by {trivia.composers.join(", ")}</div>}
              {trivia.description && <div className="muted">{trivia.description[0].toUpperCase() + trivia.description.slice(1)}</div>}
              {trivia.wikipedia && extract === undefined && <div className="muted small">Asking Wikipedia…</div>}
              {extract && <p className="song-extract">{extract}</p>}
              <div className="song-card-foot">
                <span className="muted small" title="The feature's folder and branch name">
                  <code>{name}</code>
                </span>
                <span className="spacer" />
                <button
                  className="preview-play"
                  disabled={mine && playing.status === "finding"}
                  title={mine && playing.preview ? `${playing.preview.title} by ${playing.preview.artist} (30 seconds, from ${playing.preview.source})` : "Listen to 30 seconds of it"}
                  onClick={() => void togglePreview(name)}
                >
                  {!mine
                    ? "▶ Preview"
                    : playing.status === "finding"
                      ? "Finding…"
                      : playing.status === "playing"
                        ? "⏸ Pause"
                        : playing.status === "none"
                          ? "No preview found"
                          : "▶ Preview"}
                </button>
                <button
                  className="spotify-play"
                  title={`Find ${trivia.title}${trivia.performers ? ` by ${trivia.performers[0]}` : ""} on Spotify (in its app, if you have it)`}
                  onClick={async () => {
                    const r = await api.playOnSpotify(name);
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  Spotify ↗
                </button>
                {trivia.wikipedia && (
                  <button className="link" onClick={() => void api.openUrl(trivia.wikipedia!)}>
                    Wikipedia ↗
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </span>
  );
}
