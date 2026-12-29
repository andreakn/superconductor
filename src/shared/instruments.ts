// What tells the orchestras apart on a Stream Deck: an instrument each, and a tint the keys' ground gets while the deck
// is on it. Given out by themselves, no two the same while there are enough; the user can choose others.
import { DECK_ICONS } from "./deck-icons.ts";
import type { PictureNode } from "./pictures-data.ts";
import { pictureNodes } from "./pictures.ts";

const drawn = (...paths: string[]): PictureNode[] => paths.map((d) => ["path", { d }]);
/** Lucide has few instruments: the others are drawn here in its manner (24 × 24, strokes). In the order they are given out. */
export const INSTRUMENTS: readonly { id: string; label: string; node: PictureNode[] }[] = [
  { id: "violin", label: "Violin", node: drawn("M12 2v8.2", "M10.6 3.2h2.8", "M9.2 10.3c-1.7.6-1.9 2.6-.8 3.7.6.6.5 1.1-.1 1.7C6.4 17.6 7.7 22 12 22s5.6-4.4 3.7-6.3c-.6-.6-.7-1.1-.1-1.7 1.1-1.1.9-3.1-.8-3.7-1.6-.6-4-.6-5.6 0Z", "M10.3 17.8h3.4", "M20.5 3v18") },
  { id: "trumpet", label: "Trumpet", node: drawn("M2 8.5v3", "M2 10h11.5c4 0 6.3-1.6 8.5-4v8c-2.2-2.4-4.5-4-8.5-4", "M5.5 10v3.5a3.5 3.5 0 0 0 3.5 3.5h4a3.5 3.5 0 0 0 3.5-3.5v-3.2", "M8 10V5.5", "M11 10V5.5", "M14 10V5.5") },
  { id: "drum", label: "Drum", node: DECK_ICONS.drum },
  { id: "piano", label: "Piano", node: DECK_ICONS.piano },
  { id: "saxophone", label: "Saxophone", node: drawn("M3 5.5 5.2 3h3.3a2.5 2.5 0 0 1 2.5 2.5v10a2.2 2.2 0 0 0 4.4 0V13L14 10.5h8L20.4 13v3a6.7 6.7 0 0 1-13.4 0V6.5", "M11 8h2", "M7 11H5", "M7 14.5H5") },
  { id: "guitar", label: "Guitar", node: DECK_ICONS.guitar },
  { id: "harp", label: "Harp", node: drawn("M5 21V3", "M5 3c1.5 3.2 4.6 1.8 7.5 2 3.4.3 4.4 3.4 7.5 2.5L7.5 21", "M3 21h6.5", "M9 5.4v13.2", "M12.5 5v10.4", "M16 6.6v5") },
  { id: "accordion", label: "Accordion", node: drawn("M4 5h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z", "M18 5h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z", "M7 6.5 9.5 8.5 12 6.5l2.5 2L17 6.5", "M7 17.5l2.5-2 2.5 2 2.5-2 2.5 2", "M12 6.5v11") },
  { id: "singer", label: "Singer", node: DECK_ICONS["mic-vocal"] },
  { id: "triangle", label: "Triangle", node: drawn("M12 2.5V5", "M14 20h5.2a1 1 0 0 0 .9-1.5L12.9 5.5a1 1 0 0 0-1.8 0L3.9 18.5a1 1 0 0 0 .9 1.5H9.5", "M22 6l-6.5 9") },
  { id: "keyboard", label: "Keyboard", node: DECK_ICONS["keyboard-music"] },
  { id: "electric-guitar", label: "Electric guitar", node: DECK_ICONS["guitar-electric"] },
];
/** None is the red, orange or bright blue of a key that calls for you once it is mixed into the ground. */
export const TINTS = [
  { id: "teal", label: "Teal", color: "#06b6d4" },
  { id: "violet", label: "Violet", color: "#a855f7" },
  { id: "green", label: "Green", color: "#22c55e" },
  { id: "gold", label: "Gold", color: "#eab308" },
  { id: "pink", label: "Pink", color: "#ec4899" },
  { id: "blue", label: "Blue", color: "#3b82f6" },
  { id: "lime", label: "Lime", color: "#84cc16" },
  { id: "none", label: "No tint", color: "" },
] as const;
export type TintId = (typeof TINTS)[number]["id"];
export type OrchestraLook = { name: string; instrument: string; tint: TintId };

const isInstrument = (x: unknown): x is string => INSTRUMENTS.some((i) => i.id === x);
const isTint = (x: unknown): x is TintId => TINTS.some((t) => t.id === x);
export const LOOKS_MAX = 100;
/** The looks as saved, whatever is there. */
export const readLooks = (raw: unknown): OrchestraLook[] => {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).flatMap((x): OrchestraLook[] => {
    const o = (x && typeof x === "object" ? x : {}) as Partial<OrchestraLook>;
    if (typeof o.name !== "string" || !o.name || seen.has(o.name) || !isInstrument(o.instrument) || !isTint(o.tint)) return [];
    seen.add(o.name);
    return [{ name: o.name, instrument: o.instrument, tint: o.tint }];
  }).slice(-LOOKS_MAX);
};
/** The one fewest have, the first of equals. */
const rarest = <T extends string>(all: readonly T[], used: readonly T[]): T => all.reduce((best, x) => (used.filter((u) => u === x).length < used.filter((u) => u === best).length ? x : best));
/** With a look for every orchestra: those that have one keep it (the same list, when none is new). */
export function withLooks(looks: OrchestraLook[], names: readonly string[]): OrchestraLook[] {
  let out = looks;
  for (const name of names) {
    if (out.some((l) => l.name === name)) continue;
    const instrument = rarest(INSTRUMENTS.map((i) => i.id), out.map((l) => l.instrument));
    const tint = rarest(TINTS.map((t) => t.id).filter((t) => t !== "none"), out.map((l) => l.tint));
    out = [...out, { name, instrument, tint }].slice(-LOOKS_MAX);
  }
  return out;
}
/** One orchestra's look changed; an instrument another has is taken in exchange for its own. */
export function changeLook(looks: OrchestraLook[], name: string, change: Partial<Pick<OrchestraLook, "instrument" | "tint">>): OrchestraLook[] {
  const was = looks.find((l) => l.name === name);
  if (!was) return looks;
  return looks.map((l) => (l === was ? { ...l, ...change } : change.instrument && l.instrument === change.instrument ? { ...l, instrument: was.instrument } : l));
}
export const tintColor = (look: OrchestraLook | undefined): string | undefined => TINTS.find((t) => t.id === look?.tint)?.color || undefined;

/** How a sign on a control key is drawn: one of the deck's own, `p:` a picture, `i:` an instrument. One this version does not have is a check. */
export function signNodes(name: string): PictureNode[] {
  if (name.startsWith("p:")) return pictureNodes(name.slice(2));
  if (name.startsWith("i:")) return INSTRUMENTS.find((i) => i.id === name.slice(2))?.node ?? DECK_ICONS["clef-treble"];
  return DECK_ICONS[(Object.hasOwn(DECK_ICONS, name) ? name : "circle-check") as keyof typeof DECK_ICONS];
}
