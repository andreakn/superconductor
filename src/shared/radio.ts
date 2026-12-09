// The radio station: a name typed by hand that instances on the same Tailscale network share. It is never
// published or sent; only a PAKE proof of knowing it crosses the wire (see main/core/radio.ts). This module
// is pure, so the window and the main process normalize and judge a name the same way.

/** How a typed station name is compared: trimmed, Unicode-normalized, lower case, single spaces. */
export function normalizeStation(raw: string): string {
  return raw.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Names shorter than this are easy to guess: the window warns (it does not refuse them). */
export const STATION_MIN_LENGTH = 12;

/** A hint for a weak name (none for an empty one, which means no station). */
export function stationHint(station: string): string | undefined {
  const s = normalizeStation(station);
  if (s && s.length < STATION_MIN_LENGTH) {
    return `Short names are easy to guess. ${STATION_MIN_LENGTH} characters or more (a short phrase) is safer. It still works.`;
  }
  return undefined;
}
