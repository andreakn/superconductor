// The Stream Deck's windows (src/main/deckwindows.ts): the hidden one that drives the decks on USB, or the one on screen.
import type { DeckApi } from "../../../shared/deck.ts";

const api = (window as unknown as { deck: DeckApi }).deck;
if (location.hash === "#usb") void import("./usb.ts").then((m) => m.startUsb(api));
else void import("./screen.ts").then((m) => m.startScreen(api));
