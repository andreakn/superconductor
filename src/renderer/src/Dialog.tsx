import { useEffect, useRef, useState, type ReactNode } from "react";

// Electron has no window.prompt(), so Superconductor asks for text with its own dialog. The browser's confirm and alert would
// open the OS's own sheet, which breaks the window's look (the Windows 3.11 scheme most of all): askConfirm() and
// tell() show the same in-app dialog instead.

/**
 * A dialog's title, with the close X at its right end. The X is shown only where the scheme draws one (the Windows
 * 3.11 title bar, styles.css); it does what dismissing the dialog does (backdrop click, Escape, Cancel).
 */
export function DialogTitle({ children, onClose, disabled }: { children: ReactNode; onClose: () => void; disabled?: boolean }) {
  return (
    <h2 className="dialog-title">
      <span className="dialog-title-text">{children}</span>
      <CloseX onClose={onClose} disabled={disabled} />
    </h2>
  );
}

/** The close X alone, for a dialog whose title shares a row with other controls: it goes at the row's end. */
export function CloseX({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="dialog-close" aria-label="Close" title="Close" disabled={disabled} onClick={onClose}>
      ×
    </button>
  );
}

/** A message to answer with OK or Cancel, or to read and close with OK. */
type Message = {
  kind: "confirm" | "tell";
  title: string;
  message: string;
  ok: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
};
let showMessage: ((m: Message) => void) | null = null;

function message(m: Omit<Message, "resolve">): Promise<boolean> {
  return new Promise((resolve) => {
    if (!showMessage) {
      console.warn(`${m.title}: ${m.message}`);
      return resolve(false);
    }
    showMessage({ ...m, resolve });
  });
}

/** In place of the browser's confirm: true on OK; false on Cancel, Escape, the X or a click beside the dialog. */
/** `danger` marks what cannot be undone (a deletion): the Windows 3.11 dialog shows a ! instead of a ?. */
export function askConfirm(text: string, opts: { title?: string; ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return message({ kind: "confirm", title: opts.title ?? "Superconductor", message: text, ok: opts.ok ?? "OK", danger: opts.danger });
}

/** In place of the browser's alert: resolves once the message is closed. */
export function tell(text: string | undefined, title = "Superconductor"): Promise<void> {
  return message({ kind: "tell", title, message: text ?? "", ok: "OK" }).then(() => undefined);
}

/** Shows the messages one at a time, in the order they came (a second alert waits for the first to be closed). */
function MessageHost() {
  const [queue, setQueue] = useState<Message[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    showMessage = (m) => setQueue((q) => [...q, m]);
    return () => {
      showMessage = null;
    };
  }, []);
  const m = queue[0];
  const done = (ok: boolean) => {
    if (!m) return;
    m.resolve(ok);
    setQueue((q) => q.slice(1));
  };
  // OK has the focus, so Enter answers OK (and a background window, where requestAnimationFrame waits, still gets it).
  useEffect(() => box.current?.querySelector<HTMLButtonElement>("button.message-ok")?.focus(), [m]);
  useEffect(() => {
    if (!m) return;
    // In the capture phase, before the dialog it may sit on (its window-wide Escape would close that one too).
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return done(false);
      const focused = document.activeElement;
      if (focused instanceof HTMLButtonElement && box.current?.contains(focused)) focused.click();
      else done(true);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  if (!m) return null;
  return (
    <div className="dialog-backdrop message-backdrop" onMouseDown={(e) => e.target === e.currentTarget && done(false)}>
      <div ref={box} className={`dialog message-dialog ${m.kind}`} role="alertdialog" aria-modal="true" aria-label={m.title}>
        <DialogTitle onClose={() => done(false)}>{m.title}</DialogTitle>
        <div className="message-body">
          <span className={`message-icon ${m.kind === "tell" ? "info" : m.danger ? "warn" : "question"}`} aria-hidden="true">
            {m.kind === "tell" ? "i" : m.danger ? "!" : "?"}
          </span>
          <p className="message-text">{m.message}</p>
        </div>
        <div className="row message-buttons">
          <span className="spacer" />
          {m.kind === "confirm" && (
            <button className="message-cancel" onClick={() => done(false)}>
              Cancel
            </button>
          )}
          <button className="primary message-ok" onClick={() => done(true)}>
            {m.ok}
          </button>
        </div>
      </div>
    </div>
  );
}

type Ask = {
  title: string;
  label?: string;
  value?: string;
  placeholder?: string;
  multiline?: boolean;
  ok?: string;
  /** OK takes an empty answer too (a title cleared to hand it back to the agent). */
  allowEmpty?: boolean;
  resolve: (v: string | null) => void;
};

let show: ((a: Ask) => void) | null = null;

/** A question with buttons (and maybe a line of text to fill in): which button, and the text. */
type Choice = {
  title: string;
  body: string;
  input?: { label: string; value: string; placeholder?: string };
  /** A choice from a list besides the buttons; what was picked comes back as `picked`. */
  select?: { label: string; value: string; options: { value: string; label: string }[] };
  buttons: { id: string; label: string; primary?: boolean }[];
  resolve: (v: { id: string; value: string; picked?: string } | null) => void;
};
let showChoice: ((c: Choice) => void) | null = null;

/** Asks the user to pick one of the buttons; null when dismissed. */
export function askChoice(opts: Omit<Choice, "resolve">): Promise<{ id: string; value: string; picked?: string } | null> {
  return new Promise((resolve) => {
    if (!showChoice) return resolve(null);
    showChoice({ ...opts, resolve });
  });
}

function ChoiceHost() {
  const [c, setC] = useState<Choice | null>(null);
  const [value, setValue] = useState("");
  const [picked, setPicked] = useState("");
  useEffect(() => {
    showChoice = (x) => {
      setC(x);
      setValue(x.input?.value ?? "");
      setPicked(x.select?.value ?? "");
    };
    return () => {
      showChoice = null;
    };
  }, []);
  if (!c) return null;
  const done = (v: { id: string; value: string; picked?: string } | null) => {
    c.resolve(v);
    setC(null);
  };
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && done(null)}>
      <div className="dialog" role="dialog">
        <DialogTitle onClose={() => done(null)}>{c.title}</DialogTitle>
        <p className="choice-body">{c.body}</p>
        {c.input && (
          <label className="choice-input">
            <span className="muted small">{c.input.label}</span>
            <input autoFocus value={value} placeholder={c.input.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Escape" && done(null)} />
          </label>
        )}
        {c.select && (
          <label className="choice-input">
            <span className="muted small">{c.select.label}</span>
            <select value={picked} onChange={(e) => setPicked(e.target.value)}>
              {c.select.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="row">
          <span className="spacer" />
          {c.buttons.map((b) => (
            <button key={b.id} className={b.primary ? "primary" : ""} disabled={b.primary && !!c.input && !value.trim()} onClick={() => done({ id: b.id, value, ...(c.select ? { picked } : {}) })}>
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Asks for a line (or block) of text; null when cancelled. */
export function askText(opts: Omit<Ask, "resolve">): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) return resolve(null);
    show({ ...opts, resolve });
  });
}

/** Mounted once, in App. */
export function DialogHost() {
  return (
    <>
      <TextHost />
      <ChoiceHost />
      <MessageHost />
    </>
  );
}

function TextHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    show = (a) => {
      setAsk(a);
      setValue(a.value ?? "");
    };
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (ask) requestAnimationFrame(() => input.current?.focus());
  }, [ask]);
  if (!ask) return null;
  const done = (v: string | null) => {
    ask.resolve(v);
    setAsk(null);
  };
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && done(null)}>
      <div className="dialog" role="dialog">
        <DialogTitle onClose={() => done(null)}>{ask.title}</DialogTitle>
        {ask.label && <p className="muted">{ask.label}</p>}
        {ask.multiline ? (
          <textarea
            ref={input}
            rows={6}
            value={value}
            placeholder={ask.placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && (value.trim() || ask.allowEmpty)) done(value);
              if (e.key === "Escape") done(null);
            }}
          />
        ) : (
          <input
            ref={input}
            value={value}
            placeholder={ask.placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (value.trim() || ask.allowEmpty)) done(value);
              if (e.key === "Escape") done(null);
            }}
          />
        )}
        <div className="row">
          <span className="spacer" />
          <button onClick={() => done(null)}>Cancel</button>
          <button className="primary" disabled={!value.trim() && !ask.allowEmpty} onClick={() => done(value)}>
            {ask.ok ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
