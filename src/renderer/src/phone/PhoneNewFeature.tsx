// + New feature on the phone: which repos, what to do, and how big. The desktop's dialog (NewFeature.tsx) has more
// (Jira, taking over a PR, a profile, the orchestra picker): not here yet.
import { useState } from "react";
import { type ConfigView, FEATURE_SIZES, type FeatureSize } from "../../../shared/types.ts";
import { servesLine } from "../../../shared/lines.ts";
import { repoLabel } from "../labels.ts";
import { keep, kept } from "./kept.ts";
import { PhoneBar } from "./parts.tsx";
import { goInstead } from "./phoneNav.ts";

const api = window.superconductor;
const SIZE = "sc-remote-feature-size";

export function PhoneNewFeature({ config }: { config: ConfigView }) {
  const repos = config.repos ?? [];
  const [picked, setPicked] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [text, setText] = useState("");
  const [size, setSize] = useState<FeatureSize>(() => FEATURE_SIZES.find((s) => s.value === kept(SIZE))?.value ?? "piece");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A feature never mixes orchestras: once a repo on one is picked, the repos of the others cannot be.
  const line = repos.find((r) => picked.includes(r.name) && r.line)?.line;
  const q = find.trim().toLowerCase();
  const shown = repos.filter((r) => !q || picked.includes(r.name) || `${repoLabel(r.name)} ${r.name} ${r.line ?? ""}`.toLowerCase().includes(q));
  const start = async () => {
    setBusy(true);
    setError(null);
    const r = await api.createFeature({ repos: picked, text, size });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    keep(SIZE, size);
    // The form's place in the history becomes the feature's page: back goes home.
    goInstead({ at: "feature", id: r.value.id });
  };
  return (
    <>
      <PhoneBar title="New feature" />
      <main className="ph-main ph-form">
        <label>
          <span className="muted small">Repos to start with</span>
          <input type="search" value={find} placeholder="Find a repo" onChange={(e) => setFind(e.target.value)} />
        </label>
        <div className="ph-chips">
          {shown.map((r) => {
            const on = picked.includes(r.name);
            const off = Boolean(line && !servesLine(r, line));
            return (
              <button
                key={r.name}
                className={on ? "on" : ""}
                aria-pressed={on}
                disabled={off}
                title={off ? `Plays in the ${r.line} orchestra: a feature never mixes orchestras` : r.name}
                onClick={() => setPicked(on ? picked.filter((x) => x !== r.name) : [...picked, r.name])}
              >
                {on ? "✓ " : ""}
                {repoLabel(r.name)}
                {r.line ? <span className="muted"> · {r.line}</span> : null}
              </button>
            );
          })}
          {!shown.length && <span className="muted small">{repos.length ? "No repo matches." : "No repos are set up on the desktop yet."}</span>}
        </div>
        <span className="muted small">{picked.length ? `${picked.length} repo${picked.length === 1 ? "" : "s"} picked` : "No repo picked: an empty feature, built out later."}</span>
        <label>
          <span className="muted small">What you want done</span>
          <textarea rows={6} maxLength={20000} value={text} placeholder="In your words (optional). The conductor starts on it, and proposes more repos if it needs them." onChange={(e) => setText(e.target.value)} />
        </label>
        <label>
          <span className="muted small">Size</span>
          <select value={size} onChange={(e) => setSize(e.target.value as FeatureSize)}>
            {FEATURE_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <span className="muted small">{FEATURE_SIZES.find((s) => s.value === size)?.hint}</span>
        </label>
        <button className="primary" disabled={busy} onClick={() => void start()}>
          {busy ? "Starting…" : "Start feature"}
        </button>
        {error && <p className="del">{error}</p>}
      </main>
    </>
  );
}
