// The card of a wish that waits for the user: the 🔁 list's (Unsupervised.tsx) and Offstage's phone layout's.
import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { WishRun } from "../../shared/types.ts";
import { wishName } from "../../shared/wishes.ts";
import { askConfirm } from "./Dialog.tsx";
import { WishFacts } from "./WishFacts.tsx";

const api = window.superconductor;

/**
 * A wish waiting for the user, in full: what it asks (the chat, the tool, the command), a way to the chat
 * that asks, and "carry on" (with answers to its questions, or a comment). On Offstage's phone layout (`phone`) it also
 * lists what was said on the issue since it asked, and an answer need not be the last one ("Fully answered" off).
 */
export function WishNeedsYou({ r, phone, onOpenFeature, onOpenChat, close }: { r: WishRun; phone?: { said: { author: string; body: string }[] }; onOpenFeature: (id: string) => void; onOpenChat: (featureId: string, chatId: string) => void; close: () => void }) {
  const questions = r.questions ?? [];
  const [answers, setAnswers] = useState<string[]>([]);
  const [fully, setFully] = useState(true);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const carryOn = async () => {
    setBusy(true);
    setSaid(null);
    const res = await api.answerWish(r.key, questions.length ? questions.map((_, i) => answers[i] ?? "") : [answers[0] ?? ""], fully).catch((e: Error) => ({ ok: false as const, error: e.message }));
    setBusy(false);
    setSaid(res.ok ? { ok: true, text: res.value } : { ok: false, text: res.error });
  };
  const field = (i: number, label: string) => (
    <label key={i} className="needs-answer">
      <span className="muted small">{label}</span>
      <textarea rows={2} value={answers[i] ?? ""} onChange={(e) => setAnswers((a) => Object.assign([...a], { [i]: e.target.value }))} />
    </label>
  );
  const written = answers.some((a) => a?.trim());
  return (
    <div className="unsup-needs">
      <div className="unsup-run">
        <span className="wish-stage stage-needs-human">⏸ needs you</span>
        <button
          className="link"
          title={r.url}
          onClick={() => {
            close();
            if (r.featureId) onOpenFeature(r.featureId);
          }}
        >
          {wishName(r)} {r.title}
        </button>
      </div>
      <WishFacts run={r} />
      {r.note && (
        <div className="unsup-note">
          <Markdown remarkPlugins={[remarkGfm]}>{r.note}</Markdown>
        </div>
      )}
      {questions.length > 0 ? questions.map((q, i) => field(i, q)) : field(0, "A comment on the issue (optional)")}
      {phone && phone.said.length > 0 && (
        <div className="unsup-note">
          <span className="muted small">On the issue since it asked:</span>
          {phone.said.map((c, i) => (
            <div key={i}>
              <b className="small">{c.author}</b>
              <Markdown remarkPlugins={[remarkGfm]}>{c.body}</Markdown>
            </div>
          ))}
        </div>
      )}
      {phone && (
        <label className="check">
          <input type="checkbox" checked={fully} onChange={(e) => setFully(e.target.checked)} />
          Fully answered: it carries on (removes sc:needs-human)
        </label>
      )}
      <div className="row unsup-actions">
        {r.featureId && r.askingChatId && (
          <button
            title="Open the chat that asks, to answer it there"
            onClick={() => {
              close();
              onOpenChat(r.featureId!, r.askingChatId!);
            }}
          >
            Go to the chat
          </button>
        )}
        <button
          className="primary"
          disabled={busy || (!fully && !written)}
          title={r.askingChatId ? "Once you have answered its chat, it carries on where it was; otherwise it removes sc:needs-human (posting your answers on the issue first) and carries on from triage" : "Removes sc:needs-human (posting your answers on the issue first) and the wish carries on from triage"}
          onClick={() => void carryOn()}
        >
          {busy ? (fully ? "Carrying on…" : "Sending…") : fully ? "Carry on" : "Send answer"}
        </button>
        <button className="link small" onClick={() => void api.openUrl(r.url)}>
          issue
        </button>
        <button
          className="link small"
          title="Stop working on it here and give it back: another Superconductor may take it (this one will not, unless you take it over)"
          onClick={() => void askConfirm(`Let go of ${wishName(r)}? Its chats stop here, its feature is kept, and the wish is new again for the other instances.`).then((ok) => void (ok && api.releaseWish(r.key)))}
        >
          let go
        </button>
      </div>
      {said && <span className={said.ok ? "muted small" : "del small"}>{said.text}</span>}
    </div>
  );
}
