// The <html> dataset a look (colour scheme + Light/Dark choice) puts on the page; shared by the window and its tests.
import { COLOR_SCHEMES, type ColorScheme, type Theme } from "./types.ts";

/** Ember and system are the stylesheet's own defaults: they add no attribute (undefined: delete it). Unknown ids fall back to those. */
export function lookDataset(scheme: unknown, theme: unknown): { scheme: ColorScheme | undefined; theme: "light" | "dark" | undefined } {
  const s: ColorScheme = COLOR_SCHEMES.find((x) => x.id === scheme)?.id ?? "ember";
  const t: Theme = theme === "light" || theme === "dark" ? theme : "system";
  return { scheme: s === "ember" ? undefined : s, theme: t === "system" ? undefined : t };
}
