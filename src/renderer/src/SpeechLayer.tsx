// The microphone buttons of speech to text (speech.ts): one layer over the window, mounted once in App, instead of a
// button in each of the window's text fields. While it is on (Configure → Look & sound; off by default) it finds the
// free-text fields on screen and draws a button inside each; while it is off nothing of this runs. A field with
// `data-no-speech` on it, or around it, gets none.
import { useEffect, useRef, useState } from "react";
import { insertAt, isDictatable, SPEECH_LANGUAGES } from "../../shared/speech.ts";
import { dispatch, useCommand } from "./commands.ts";
import { useDeckPart } from "./deckReport.ts";
import { tell } from "./Dialog.tsx";
import { MicIcon, StopIcon } from "./Icons.tsx";
import { type MenuAt, MenuPopup } from "./Menu.tsx";
import { setSpeechPrefs, useSpeechPrefs } from "./prefs.ts";
import { cancelDictation, dictationModel, dismissSpeechError, endSpeechWorker, settingsAsked, type SpeechField, speechState, startDictation, stopDictation, tellSpeech, useSpeech } from "./speech.ts";

/** On a field that has a button: styles.css keeps its text clear of it. */
const MARK = "data-dictate";
/** What can change where a field is, or whether it is one. */
const WATCHED = ["class", "style", "hidden", "disabled", "readonly", "type", "rows", "open", "data-no-speech", "data-scheme", "data-theme"];

type Spot = { field: SpeechField; x: number; y: number; size: number };

export function SpeechLayer({ peer }: { peer: boolean }) {
  const { on } = useSpeechPrefs();
  useCommand((c) => {
    if (c === "deckTalk:on" && !on && !window.superconductor.browser) void tell("Talk needs speech to text, which is off: turn it on in Configure → Look & sound.");
  });
  if (!on || window.superconductor.browser) return null;
  return <Layer peer={peer} />;
}

const dictatable = (el: Element): el is SpeechField => {
  const f = el as HTMLInputElement;
  return isDictatable({ tag: f.tagName, type: f.getAttribute("type") ?? "", readOnly: f.readOnly, disabled: f.matches(":disabled"), optOut: Boolean(f.closest("[data-no-speech], .xterm")) });
};

/** Where the field's button goes, inside it; null when that place is not on screen, or something lies over it. */
function spotOf(field: SpeechField, layer: Element | null): Spot | null {
  if (!field.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
  const r = field.getBoundingClientRect();
  if (r.width < 60 || r.height < 16) return null;
  const size = Math.min(22, r.height - 4);
  const style = getComputedStyle(field);
  const border = Number.parseFloat(style.borderRightWidth) || 0;
  const scrollbar = Math.max(0, field.offsetWidth - field.clientWidth - 2 * border);
  const x = r.right - border - scrollbar - size - 3;
  let y = r.top + (r.height - size) / 2;
  if (field.tagName === "TEXTAREA") {
    // Bottom right; above the corner that resizes it, where it has one.
    const below = style.resize === "none" ? Math.min(6, (r.height - size) / 2) : 15;
    y = Math.max(r.top + 2, r.bottom - below - size);
  }
  const seen = (px: number, py: number) => document.elementsFromPoint(px, py).find((el) => !layer?.contains(el)) === field;
  const [left, right, top, bottom] = [x + 2, x + size - 2, y + 2, y + size - 2];
  if (!seen(left, top) || !seen(right, top) || !seen(left, bottom) || !seen(right, bottom)) return null;
  return { field, x: Math.round(x), y: Math.round(y), size };
}

const same = (a: Spot[], b: Spot[]) => a.length === b.length && a.every((s, i) => s.field === b[i].field && s.x === b[i].x && s.y === b[i].y && s.size === b[i].size);

const keys = new WeakMap<Element, number>();
let lastKey = 0;
function keyOf(field: Element): number {
  let k = keys.get(field);
  if (!k) keys.set(field, (k = ++lastKey));
  return k;
}

const isEditable = (el: Element | null) => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

/** Puts the text at the field's cursor, as typing would: React hears it, undo takes it back, nothing is sent. */
function insert(field: SpeechField, text: string): void {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const { value, inserted, cursor } = insertAt(field.value, start, end, text);
  const active = document.activeElement;
  // The user types elsewhere by now: their cursor stays there.
  if (active === field || !isEditable(active)) {
    field.focus();
    field.setSelectionRange(start, end);
    if (document.execCommand("insertText", false, inserted) && field.value === value) return;
  }
  if (field.value === value) return;
  field.setRangeText(inserted, start, end, "end");
  field.setSelectionRange(cursor, cursor);
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: inserted }));
}

function Layer({ peer }: { peer: boolean }) {
  const prefs = useSpeechPrefs();
  const speech = useSpeech();
  const layer = useRef<HTMLDivElement>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  /** Texts whose field was gone when they arrived: offered to copy, never written anywhere else. */
  const [lost, setLost] = useState<string[]>([]);
  const touched = useRef(new WeakSet<Element>());
  const now = useRef({ prefs, peer, menu });
  now.current = { prefs, peer, menu };

  // Where the buttons go: looked at again, at most once a frame, whenever something in the window changed.
  useEffect(() => {
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | undefined;
    const sizes = new ResizeObserver(() => soon());
    let watched = new Set<Element>();
    const place = () => {
      cancelAnimationFrame(frame);
      clearTimeout(late);
      frame = 0;
      const fields = [...document.querySelectorAll("textarea, input")].filter(dictatable);
      const current = new Set<Element>(fields);
      for (const old of watched) {
        if (current.has(old)) continue;
        old.removeAttribute(MARK);
        sizes.unobserve(old);
      }
      for (const f of fields) {
        if (watched.has(f)) continue;
        f.setAttribute(MARK, "");
        sizes.observe(f);
      }
      watched = current;
      const next = fields.flatMap((f) => spotOf(f, layer.current) ?? []);
      setSpots((was) => (same(was, next) ? was : next));
    };
    function soon() {
      if (frame) return;
      frame = requestAnimationFrame(place);
      late = setTimeout(place, 250); // a window in the background gets no frames
    }
    const changes = new MutationObserver((records) => {
      if (records.some((r) => !layer.current?.contains(r.target))) soon();
    });
    changes.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED });
    const focused = (e: FocusEvent) => {
      if (e.target instanceof Element) touched.current.add(e.target);
      soon();
    };
    if (document.activeElement) touched.current.add(document.activeElement);
    window.addEventListener("scroll", soon, true);
    window.addEventListener("resize", soon);
    document.addEventListener("focusin", focused);
    document.addEventListener("transitionend", soon);
    document.addEventListener("animationend", soon);
    place();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(late);
      changes.disconnect();
      sizes.disconnect();
      window.removeEventListener("scroll", soon, true);
      window.removeEventListener("resize", soon);
      document.removeEventListener("focusin", focused);
      document.removeEventListener("transitionend", soon);
      document.removeEventListener("animationend", soon);
      for (const f of watched) f.removeAttribute(MARK);
      // Turned off: nothing records, and the model leaves the memory.
      cancelDictation();
      endSpeechWorker();
    };
  }, []);

  useEffect(() => {
    // Pressing a button moves no focus (some fields save or close when they lose it) and closes no popover around the field.
    const press = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const el = layer.current!;
    el.addEventListener("mousedown", press);
    // Escape cancels the dictation (or closes the menu) and nothing else: in the message box it would stop the agent too.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      const { phase } = speechState();
      if (now.current.menu) setMenu(null);
      else if (phase !== "idle" && phase !== "error") cancelDictation();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", escape, true);
    return () => {
      el.removeEventListener("mousedown", press);
      window.removeEventListener("keydown", escape, true);
    };
  }, []);

  // A problem is told for a while; it can be closed before.
  useEffect(() => {
    if (speech.phase !== "error") return;
    const t = setTimeout(dismissSpeechError, 15_000);
    return () => clearTimeout(t);
  }, [speech]);

  function settings(why: string): void {
    if (now.current.peer) return void tell("Speech to text is set up on this machine: switch back to this instance (top left), then open Configure → Look & sound.");
    // Configure would open behind the dialog: say where it is instead.
    if (document.querySelector(".dialog-backdrop")) return tellSpeech(`${why}Close the dialog, then open Configure → Look & sound → Speech to text.`);
    settingsAsked.at = Date.now();
    dispatch("speechSettings");
  }

  async function press(field: SpeechField): Promise<void> {
    setMenu(null);
    if (speech.phase === "recording" && speech.field === field) return stopDictation();
    if (busy) return;
    await dictate(field);
  }
  async function dictate(field: SpeechField): Promise<void> {
    dismissSpeechError();
    // A field never written in: after what it holds, not before it.
    if (!touched.current.has(field) && document.activeElement !== field) field.setSelectionRange(field.value.length, field.value.length);
    const { model, language } = now.current.prefs;
    const installed = await dictationModel(model);
    if (!installed) return settings("The chosen speech model is not on this machine yet. ");
    await startDictation(field, installed, language, (text, to) => {
      // Gone, or another chat is shown now: the text is not lost, and goes nowhere else.
      if (to.isConnected && dictatable(to) && to.checkVisibility()) insert(to, text);
      else setLost((l) => [...l, text]);
    });
  }

  // The Stream Deck's Talk key, while it is held: into the field the user is in, else the open question's own, else the message box.
  const held = useRef(false);
  useDeckPart("talk", speech.phase === "starting" || speech.phase === "recording" || speech.phase === "transcribing" ? speech.phase : undefined);
  useCommand((c) => {
    if (c === "deckTalk:off") {
      held.current = false;
      const { phase } = speechState();
      if (phase === "recording") stopDictation();
      else if (phase === "starting") cancelDictation();
    }
    if (c !== "deckTalk:on" || held.current || busy) return;
    held.current = true;
    const there = (el: Element | null | undefined): el is SpeechField => Boolean(el && dictatable(el) && el.checkVisibility());
    const target = (): SpeechField | undefined => [document.activeElement, ...[...document.querySelectorAll(".question.open .q-other")].reverse(), document.querySelector(".composer textarea")].find(there);
    void (async () => {
      let field = target();
      if (!field) {
        // Another tab is shown: its chat, where the message box is.
        dispatch("showChat");
        await new Promise((r) => setTimeout(r, 250));
        field = target();
      }
      if (!field || !held.current) return;
      await dictate(field);
      // Let go before the microphone was there.
      if (!held.current && speechState().phase === "recording") stopDictation();
    })();
  });

  const busy = speech.phase === "starting" || speech.phase === "recording" || speech.phase === "transcribing" ? speech : null;
  // The field dictated to is scrolled away or behind something: its controls are still at hand.
  const away = busy && !spots.some((s) => s.field === busy.field);
  return (
    <div ref={layer} className="speech-layer">
      <span role="status" className="speech-status">
        {busy ? PHASES[busy.phase] : ""}
      </span>
      {spots.map((s) => {
        const phase = busy?.field === s.field ? busy.phase : "idle";
        return (
          <button
            key={keyOf(s.field)}
            type="button"
            className={`dictate ${phase}`}
            style={{ left: s.x, top: s.y, width: s.size, height: s.size }}
            aria-label={phase === "idle" ? "Dictate" : phase === "recording" ? "Stop dictating" : PHASES[phase]}
            title={phase === "idle" ? (busy ? "Dictating in another field" : "Dictate (right-click: language and settings)") : phase === "recording" ? "Recording: click to stop and get the text, Esc to cancel" : `${PHASES[phase]} (Esc cancels)`}
            disabled={Boolean(busy) && phase === "idle"}
            onClick={(e) => {
              e.stopPropagation();
              void press(s.field);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ right: Math.max(4, window.innerWidth - r.right), y: Math.max(4, Math.min(r.bottom + 4, window.innerHeight - 130)) });
            }}
          >
            {phase === "idle" ? <MicIcon /> : phase === "recording" ? <StopIcon /> : <span className="dictate-wait" aria-hidden="true" />}
          </button>
        );
      })}
      {menu && (
        <MenuPopup
          at={menu}
          onClose={() => setMenu(null)}
          items={[
            ...SPEECH_LANGUAGES.map((l) => ({ label: `${prefs.language === l.id ? "✓ " : "\u2003"}${l.label}`, title: `Dictate in ${l.label}`, onClick: () => setSpeechPrefs({ language: l.id }) })),
            "separator" as const,
            { label: "Speech settings…", onClick: () => settings("") },
          ]}
        />
      )}
      {(away || speech.phase === "error" || lost.length > 0) && (
        <div className="speech-notices">
          {away && (
            <div className="speech-notice">
              <p>{PHASES[busy.phase]}</p>
              <div className="row">
                <span className="spacer" />
                <button onClick={cancelDictation}>Cancel</button>
                {busy.phase === "recording" && (
                  <button className="primary" onClick={stopDictation}>
                    Stop
                  </button>
                )}
              </div>
            </div>
          )}
          {speech.phase === "error" && (
            <div className="speech-notice error" role="alert">
              <p>{speech.message}</p>
              <div className="row">
                <span className="spacer" />
                <button onClick={dismissSpeechError}>Close</button>
              </div>
            </div>
          )}
          {lost.map((text, i) => (
            <LostText key={i} text={text} onClose={() => setLost((l) => l.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
    </div>
  );
}

const PHASES = { starting: "Asking for the microphone…", recording: "Recording…", transcribing: "Transcribing…" } as const;

function LostText({ text, onClose }: { text: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="speech-notice" role="alert">
      <p className="muted">The field you dictated to is no longer shown. This is what you said:</p>
      <p className="speech-lost">{text}</p>
      <div className="row">
        <span className="spacer" />
        <button onClick={onClose}>Close</button>
        <button className="primary" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => void tell("The text could not be copied: select it and copy it by hand."))}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
