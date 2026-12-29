// What the window tells the main process for the Stream Deck's keys (shared/deck.ts DeckReport): the place on screen,
// the counts on the screens' icons, what is offered for the open feature, and whether it dictates.
import { useEffect } from "react";
import type { DeckReport } from "../../shared/deck.ts";
import { dispatch } from "./commands.ts";
import { places } from "./viewHistory.ts";

const api = window.superconductor;
let report: Partial<DeckReport> = {};
let sent = "";
let timer: ReturnType<typeof setTimeout> | undefined;

/** Adds to what is told; sent a moment later, so parts that change together go together. */
function tellDeck(part: Partial<DeckReport>): void {
  report = { ...report, ...part };
  timer ??= setTimeout(() => {
    timer = undefined;
    const { screen } = report;
    const next = JSON.stringify(report);
    if (!screen || next === sent) return;
    sent = next;
    api.reportDeck({ ...report, screen });
  }, 30);
}

if (!api.browser)
  places.onPlace((p) => p && tellDeck({ screen: p.screen, feature: p.feature, scope: p.scope, tab: p.tab, chat: p.chat }));

/** Tells the deck this part while the component is there. */
export function useDeckPart<K extends "peer" | "counts" | "tallies" | "offers" | "talk" | "reading">(key: K, value: DeckReport[K]): void {
  const text = JSON.stringify(value);
  useEffect(() => {
    if (!api.browser) tellDeck({ [key]: value });
  }, [text]);
  useEffect(() => () => void (api.browser || tellDeck({ [key]: undefined })), []);
}

/** Once a part of the window that was not there has come. */
const LATER_MS = 250;
/** Words of the user's own from a key: into the message box of the feature's chat, or sent to it. */
export function promptFromDeck(rest: string, open: string | undefined): void {
  const [, how, id, text] = /^(write|send):([^:]*):([\s\S]*)$/.exec(rest) ?? [];
  // Not for whatever is open by now.
  if (!text || id !== open) return;
  dispatch("showChat");
  setTimeout(() => dispatch(`deckWrite:${how}:${text}`), LATER_MS);
}

/** Scrolls what is read on screen (the chat, the changes, a list) by a dial's step: the largest part that can scroll. */
export function scrollShown(by: number): void {
  let best: { el: Element; area: number } | undefined;
  for (const el of document.querySelectorAll("main *")) {
    if (el.scrollHeight <= el.clientHeight + 4 || el.clientHeight < 120) continue;
    const { overflowY } = getComputedStyle(el);
    if (overflowY !== "auto" && overflowY !== "scroll") continue;
    const area = el.clientWidth * el.clientHeight;
    if (!best || area > best.area) best = { el, area };
  }
  best?.el.scrollBy({ top: by * 90 });
}
