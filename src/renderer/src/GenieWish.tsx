// The New feature dialog's wish: instead of a feature, a wish in one repo whose orchestra works its
// wishlist unsupervised (so it gets done by itself). First a lamp to rub (back and forth, clicks, or
// Enter/Space); rubbed, the genie rises and the wish is written into its thought bubble: the first
// line is the wish's title, the rest its details. Added as the Add-a-wish dialog adds one (an issue
// with the orchestra's wish label), with no needs or agents of its own: those stay in Add a wish.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { isRubbed, RUB_START, type RubEvent, rubProgress, rubStep } from "../../shared/lamprub.ts";
import { initialWishPick, splitWish, visibleWishRepos } from "../../shared/wishpick.ts";
import { GenieArt, LampArt, SparkleArt } from "./GenieArt.tsx";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;
/** The repo last wished in: shared with the Add-a-wish dialog. */
const LAST_REPO = "superconductor-add-wish-repo";

export const WISH_HINT = "Not a feature: a wish for a repo whose orchestra works its wishlist unsupervised, so it gets done by itself.";

/** `prefer`: the repos picked for the feature so far; the first that takes wishes is rubbed first. */
export function GenieWish({
  text,
  onText,
  prefer,
  onGranted,
  onCancel,
}: {
  text: string;
  onText: (t: string) => void;
  prefer: string[];
  onGranted: () => void;
  onCancel: () => void;
}) {
  const [repos, setRepos] = useState<string[] | null>(null);
  const [repo, setRepo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [granted, setGranted] = useState<{
    repo: string;
    number: number;
    url: string;
  } | null>(null);
  // The lamp is rubbed once each time wish mode opens; "Another wish" finds the genie still out.
  const [rub, setRub] = useState(RUB_START);
  const out = isRubbed(rub);
  const rubWith = (e: RubEvent) => setRub((s) => (isRubbed(s) ? s : rubStep(s, e)));
  const input = useRef<HTMLTextAreaElement>(null);
  // The bubble, once there (rubbed, or back from a granted wish): the cursor goes to the end of the
  // wish. In an effect, after it is rendered, not in a frame callback, which a hidden window never runs.
  useEffect(() => {
    if (!out || granted) return;
    const el = input.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [out, granted]);

  useEffect(() => {
    void api.wishRepos().then((r) => {
      if (!r.ok) return (setRepos([]), setError(r.error));
      const list = visibleWishRepos(r.value, false);
      setRepos(list);
      setRepo(
        initialWishPick(list, [], {
          prefer,
          last: localStorage.getItem(LAST_REPO),
        }).repo,
      );
    });
  }, []);

  const { title, body } = splitWish(text);
  const wish = async () => {
    if (!repo || !title || busy) return;
    if (title.length > 256) return setError("The first line is the wish's title: keep it under 256 characters, and the details on the lines after it.");
    setBusy(true);
    setError(null);
    const r = await api.createWish(repo, title, body);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    localStorage.setItem(LAST_REPO, repo);
    setGranted({ repo, ...r.value });
    onGranted();
  };

  if (granted)
    return (
      <div className="genie-granted" onKeyDown={(e) => e.key === "Escape" && onCancel()}>
        <div className="genie-poof" aria-hidden>
          <SparkleArt className="genie-sparkle" />
          <GenieArt className="genie-figure" />
          <SparkleArt className="genie-sparkle" />
        </div>
        <p>
          Your wish is granted… well, on its way:{" "}
          <button className="link" onClick={() => void api.openUrl(granted.url)}>
            #{granted.number}
          </button>{" "}
          in {repoLabel(granted.repo)}. Its orchestra picks it up by itself.
        </p>
        <div className="row">
          <span className="spacer" />
          <button onClick={() => setGranted(null)}>Another wish</button>
          <button className="primary" autoFocus onClick={onCancel}>
            Done
          </button>
        </div>
      </div>
    );

  const progress = rubProgress(rub);
  return (
    <div className={`genie ${out ? "out" : "in-lamp"}`} onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      {out ? (
        <>
          <div className="genie-bubble">
            <textarea
              ref={input}
              rows={Math.min(10, Math.max(4, text.split("\n").length + 1))}
              value={text}
              disabled={busy}
              placeholder="I wish…"
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void wish();
                }
              }}
            />
          </div>
          <div className="genie-puffs" aria-hidden>
            <span />
            <span />
            <span />
          </div>
        </>
      ) : (
        <div className="genie-lampstage" style={{ "--rub": progress } as CSSProperties}>
          <span className="genie-glow" aria-hidden />
          <button
            className="genie-rub"
            aria-label="Rub the lamp"
            autoFocus
            onPointerMove={(e) => rubWith({ type: "move", x: e.clientX })}
            onPointerLeave={() => rubWith({ type: "leave" })}
            onClick={() => rubWith({ type: "press" })}
          >
            {/* Re-made each stroke, so the lamp jiggles each time. */}
            <span key={rub.strokes} className={rub.strokes ? "jiggle" : undefined}>
              <LampArt className="genie-biglamp" smoke />
            </span>
          </button>
          <span className="genie-rub-hint" aria-live="polite">
            {rub.strokes === 0 ? "Rub the lamp…" : progress < 0.75 ? "Keep rubbing…" : "Almost…"}
          </span>
        </div>
      )}
      <div className="genie-row">
        {out && (
          <div className="genie-stage" aria-hidden>
            <GenieArt className={`genie-figure${busy ? " granting" : ""}`} />
            <span className="genie-burst" />
            <LampArt className="genie-smalllamp" />
          </div>
        )}
        <label className="genie-repo">
          <span className="muted small">Which lamp to rub</span>
          <select value={repo} disabled={!repos?.length || busy} onChange={(e) => setRepo(e.target.value)}>
            {repos === null && <option>Looking…</option>}
            {repos?.map((r) => (
              <option key={r} value={r}>
                {repoLabel(r)}
              </option>
            ))}
          </select>
        </label>
        <span className="spacer" />
        <button onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {out && (
          <button className="primary" disabled={!repo || !title || busy} onClick={() => void wish()}>
            {busy ? "Granting…" : "Make the wish"}
          </button>
        )}
      </div>
      {repos?.length === 0 && !error && (
        <p className="muted small">
          No lamp to rub: no orchestra works its wishlist unsupervised. Turn it on in Configure → Orchestras → Unsupervised (the repo must be on GitHub, with wishes on).
        </p>
      )}
      {error && <p className="del small">{error}</p>}
      {!out && <span className="muted small">Rub it back and forth, click it, or press Enter or Space</span>}
    </div>
  );
}
