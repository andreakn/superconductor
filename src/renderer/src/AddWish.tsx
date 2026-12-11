// Add a wish from anywhere (the menu, the "+" by the Wishlist link, the Wishlist itself): an issue
// with the wish label in one of the repos that take wishes (on GitHub, wishes not turned off).
// Two filters stack: first, only the repos whose orchestra works its wishlist unsupervised (where a
// wish gets done by itself) are listed, unless "Show all repos" is ticked; then the orchestra picker
// narrows that list to one orchestra. "Needs" adds sc:on:<tag> labels: only a Superconductor with those
// tags (Configure → System → This instance) takes the wish. "Handled by" picks one at most of: a Mac or
// Windows (sc:on:mac / sc:on:windows), this instance (claimed for it at once) or not this instance
// (sc:not-by:<this instance>: it takes the wish only if no other has within its Take over after).
// Adding doesn't block: Add wish hands the form to the app (`onSubmit`) and closes at once; the issue is
// created in the background (src/shared/wishsubmit.ts). If that fails, the app opens the dialog again with
// the form as it was (`initial`) and the error (`initialError`), to fix and retry or cancel.
import { useEffect, useMemo, useRef, useState } from "react";
import { cleanName } from "../../shared/claims.ts";
import type { WishAgents } from "../../shared/types.ts";
import type { WishForm } from "../../shared/wishsubmit.ts";
import { AgentModel } from "./AgentModel.tsx";
import { repoLabel } from "./labels.ts";
import { linesOf } from "../../shared/lines.ts";
import {
  activeTarget,
  ALL_LINES,
  initialWishPick,
  pickTarget,
  repickWish,
  visibleWishRepos,
  type WishBy,
  wishChoices,
  wishLinesWith,
  type WishOs,
  WISH_OSES,
  WISH_TARGETS,
  type WishTarget,
} from "../../shared/wishpick.ts";
import { WishTargetButton } from "./OsLogos.tsx";
import { DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

/** The repo last added to, and the orchestra shown then (kept across restarts). */
const LAST_REPO = "superconductor-add-wish-repo";
const LAST_LINE = "superconductor-add-wish-line";
/** "Show all repos", not only those worked unsupervised (kept across restarts). */
const SHOW_ALL = "superconductor-add-wish-all";

const DETAILS =
  "The details: what it should do, how to know it is done (acceptance criteria), anything it must not change. The better specified, the more it can do on its own.";

/** `prefer`: the open feature's repos; the first listed is chosen, else the last used, else the first listed.
 *  `all`: the configured repos, for their orchestras (the picker shows when there are any).
 *  `initial`: what the form starts with (a Todo item becoming a wish: its title; a failed wish: all of it,
 *  its repo picked if still listed). `initialError`: why that wish failed. */
export function AddWish({
  prefer,
  repos: all,
  initial,
  initialError,
  onClose,
  onSubmit,
}: {
  prefer?: string[];
  initial?: Partial<WishForm>;
  initialError?: string;
  repos: { name: string; line?: string }[];
  onClose: () => void;
  onSubmit: (w: WishForm) => void;
}) {
  /** Every repo that takes wishes, and whether its orchestra works them unsupervised. */
  const [choices, setChoices] = useState<{ name: string; unsupervised: boolean }[] | null>(null);
  const [showAll, setShowAll] = useState(() => localStorage.getItem(SHOW_ALL) === "1");
  const [repo, setRepo] = useState("");
  /** The orchestra shown: undefined = all, "" = repos in none. */
  const [line, setLine] = useState<string | undefined>(undefined);
  /** The repos listed before the orchestra filter. */
  const visible = useMemo(() => choices && visibleWishRepos(choices, showAll), [choices, showAll]);
  const hidden = choices ? choices.length - visibleWishRepos(choices, false).length : 0;
  const lines = visible ? wishLinesWith(visible, all, linesOf(all)) : [];
  const shown = visible && wishChoices(visible, all, line);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [agents, setAgents] = useState<WishAgents>(initial?.agents ?? {});
  const [needs, setNeeds] = useState<string[]>(initial?.needs ?? []);
  /** Who works it: this instance ("me") or preferably another ("others"); none: whoever takes it first. */
  const [by, setBy] = useState<WishBy | undefined>(initial?.by);
  /** This instance's name and Take over after, for the tooltips. */
  const [self, setSelf] = useState<{ name: string; staleAfterMs: number } | null>(null);
  const [newTag, setNewTag] = useState("");
  /** The tags known here (this instance's, the repos' defaults, the OSes), offered as chips. */
  const [known, setKnown] = useState<string[]>(["mac", "windows", "linux"]);
  const [repoNeeds, setRepoNeeds] = useState<Record<string, string[]>>({});
  useEffect(() => {
    void api.wishMe().then((me) => {
      setRepoNeeds(me.repoNeeds);
      setSelf({ name: me.name, staleAfterMs: me.staleAfterMs });
      setKnown((k) => [...new Set([...k, ...me.tags, ...Object.values(me.repoNeeds).flat()])]);
    });
  }, []);
  const pick = (t: WishTarget) => {
    const next = pickTarget(needs, by, t);
    setNeeds(next.needs);
    setBy(next.by);
  };
  const active = activeTarget(needs, by);
  const name = self?.name ?? "this instance";
  const minutes = self ? Math.round(self.staleAfterMs / 60_000) : undefined;
  const targetTitle: Record<WishTarget, string> = {
    mac: "Needs a Mac (label sc:on:mac)",
    windows: "Needs Windows (label sc:on:windows)",
    me: `Handled by this instance (${name}): claimed for it at once; another takes it only if the claim goes quiet (Take over after)`,
    "not-me": `Preferably handled by another instance: ${name} takes it only if no other has after ${minutes ? `${minutes} min` : "its Take over after"} (label sc:not-by:${self ? cleanName(self.name) : "<this instance>"})`,
  };
  const toggleNeed = (t: string) => setNeeds(needs.includes(t) ? needs.filter((x) => x !== t) : [...needs, t]);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void api.wishRepos().then((r) => {
      if (!r.ok) return (setChoices([]), setError(r.error));
      setChoices(r.value);
      const v = visibleWishRepos(r.value, showAll);
      // A failed wish reopens on its own repo and orchestra while that repo is still listed.
      const again = initial?.repo && v.includes(initial.repo) ? initial.repo : undefined;
      if (again && (initial?.line === undefined || wishChoices(v, all, initial.line).includes(again))) {
        setRepo(again);
        setLine(initial?.line);
      } else {
        const pick = initialWishPick(v, all, { prefer: again ? [again] : prefer, last: localStorage.getItem(LAST_REPO), lastLine: localStorage.getItem(LAST_LINE) });
        setRepo(pick.repo);
        setLine(pick.line);
      }
      requestAnimationFrame(() => titleRef.current?.focus());
    });
  }, []);

  /** Hands the wish to the app, which creates it in the background, and closes at once. */
  const add = () => {
    if (!repo || !title.trim()) return;
    localStorage.setItem(LAST_REPO, repo);
    localStorage.setItem(LAST_LINE, line ?? ALL_LINES);
    const picked = agents.triage || agents.verifier ? agents : undefined;
    onSubmit({ repo, line, title, body, agents: picked, needs: needs.length ? needs : undefined, ...(by ? { by } : {}) });
    onClose();
  };
  const filter = (l: string | undefined) => {
    setLine(l);
    if (visible) setRepo(repickWish(visible, all, l, repo, localStorage.getItem(LAST_REPO)));
  };
  const toggleShowAll = (on: boolean) => {
    setShowAll(on);
    localStorage.setItem(SHOW_ALL, on ? "1" : "0");
    if (!choices) return;
    const v = visibleWishRepos(choices, on);
    // The orchestra shown keeps a listed repo, else back to all.
    const l = line !== undefined && wishChoices(v, all, line).length === 0 ? undefined : line;
    setLine(l);
    setRepo(repickWish(v, all, l, repo, localStorage.getItem(LAST_REPO)));
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog add-wish-dialog" role="dialog" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <DialogTitle onClose={onClose}>Add a wish</DialogTitle>
        <p className="muted small">A GitHub issue with the wish label, in the repo's own GitHub.</p>
        {lines.length > 0 && !!visible?.length && (
          <div className="line-picker add-wish-lines">
            <span className="muted small">Orchestra</span>
            <div className="segmented small">
              <button className={line === undefined ? "active" : ""} onClick={() => filter(undefined)}>
                All
              </button>
              {lines.map((l) => (
                <button key={l} className={line === l ? "active" : ""} onClick={() => filter(l)}>
                  {l}
                </button>
              ))}
              {visible.some((r) => !all.find((a) => a.name === r)?.line?.trim()) && (
                <button className={line === "" ? "active" : ""} onClick={() => filter("")}>
                  in no orchestra
                </button>
              )}
            </div>
          </div>
        )}
        <div className="add-wish-repo-row">
          <label className="add-wish-repo">
            <span className="muted small">Repo</span>
            <select value={repo} disabled={!shown?.length} onChange={(e) => setRepo(e.target.value)}>
              {choices === null && <option>Looking…</option>}
              {shown?.map((r) => (
                <option key={r} value={r}>
                  {repoLabel(r)}
                </option>
              ))}
            </select>
          </label>
          {(hidden > 0 || showAll) && (
            <label className="check" title="Also the repos whose orchestra does not work its wishlist unsupervised">
              <input type="checkbox" checked={showAll} onChange={(e) => toggleShowAll(e.target.checked)} />
              <span className="small">Show all repos</span>
            </label>
          )}
        </div>
        {choices?.length === 0 && !error && <p className="del small">No repo takes wishes: they need to be on GitHub, with wishes on (Configure → Orchestras).</p>}
        {!!choices?.length && visible?.length === 0 && (
          <p className="muted small">No orchestra works its wishes unsupervised: turn it on in Configure → Orchestras → Unsupervised, or show all repos.</p>
        )}
        {!!visible?.length && shown?.length === 0 && (
          <p className="muted small">No repo {line ? `in ${line}` : "in no orchestra"} takes wishes: pick another orchestra.</p>
        )}
        <input
          ref={titleRef}
          value={title}
          maxLength={256}
          placeholder="What you wish for, in a line"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
        />
        <textarea
          rows={6}
          value={body}
          placeholder={DETAILS}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && add()}
        />
        <div className="add-wish-os">
          <span
            className="muted small"
            title={`One at most. Mac or Windows: the wish needs that OS (labels sc:on:mac, sc:on:windows). By me: claimed for ${name} at once, so the others leave it unless the claim goes quiet. Not by me: the others take it as usual; ${name} only if none has after its Take over after. None: any instance.`}
          >
            Handled by
          </span>
          {WISH_TARGETS.map((t) => (
            <WishTargetButton key={t} target={t} active={active === t} title={targetTitle[t]} onPick={() => pick(t)} />
          ))}
        </div>
        <div className="add-wish-needs">
          <span className="muted small" title="Only a Superconductor with every tag picked takes it (labels sc:on:<tag>); none: any instance">
            Needs
          </span>
          {[...new Set([...known, ...needs])].filter((t) => !WISH_OSES.includes(t as WishOs)).map((t) => (
            <button key={t} className={`chip${needs.includes(t) ? " active" : ""}`} onClick={() => toggleNeed(t)}>
              {needs.includes(t) ? "✓ " : ""}
              {t}
            </button>
          ))}
          <input
            className="tags-input"
            value={newTag}
            placeholder="+ tag"
           
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const t = cleanName(newTag);
              if (t && !needs.includes(t)) setNeeds([...needs, t]);
              setNewTag("");
            }}
          />
          {!!repoNeeds[repo]?.length && <span className="muted small">{repoLabel(repo)}'s wishes need {repoNeeds[repo].join(", ")} anyway</span>}
        </div>
        <details className="add-wish-agents">
          <summary className="muted small">Agents{agents.triage || agents.verifier ? " (its own)" : " (the orchestra's or the repo's)"}</summary>
          <div className="unsupervised-agents">
            <label>
              <span>Triage</span>
              <AgentModel value={agents.triage} inherit="Default (orchestra/repo)" onChange={(triage) => setAgents({ ...agents, triage })} />
            </label>
            <label>
              <span>Verification</span>
              <AgentModel value={agents.verifier} inherit="Default (orchestra/repo)" onChange={(verifier) => setAgents({ ...agents, verifier })} />
            </label>
          </div>
        </details>
        {error && <p className="del small">{error}</p>}
        <div className="row">
          <span className="spacer" />
          <button onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!repo || !title.trim()} onClick={() => add()}>
            Add wish
          </button>
        </div>
      </div>
    </div>
  );
}
