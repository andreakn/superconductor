// Where this renderer runs: in Superconductor's window, or in a browser as one of Offstage's two layouts, which the
// server serves as the same build under two addresses (core/remote.ts): phone/ and desk/. Kept free of imports:
// webapi.ts reads it before anything else loads.

/** The layout a page's address names: its own folder is the last one ("/phone/", "/peer/<id>/phone/"). */
export const layoutAt = (pathname: string): "phone" | "desk" => (/\/phone\/[^/]*$/.test(pathname) ? "phone" : "desk");
/** The other instance on the radio station the address shows ("" for the one this device is paired with). */
export const peerAt = (pathname: string): string => /\/peer\/([0-9a-f]{1,12})\//.exec(pathname)?.[1] ?? "";

/**
 * Another instance's page (null: the one this device is paired with), from a layout's page: `base` is the way from
 * the instance shown to the paired one ("" or "../../", api/peers). The desktop layout keeps itself; the phone goes
 * to that instance's root, which leads to its phone layout (one from before phone/ serves its own page there).
 */
export const instanceAddress = (layout: "phone" | "desk", base: string, id: string | null): string => `../${base}${id ? `peer/${id}/` : ""}${layout === "desk" ? "desk/" : ""}`;

/** Which layout this device chose last (localStorage, shared by both): only "desk" is asked for by name. */
export const LAYOUT_KEY = "sc-remote-layout";
/**
 * Where a phone/ page goes instead, or null to stay: the desktop layout where this device chose it, unless the link is
 * to one chat (a pager's) or asks for the phone layout (?layout=phone, which also forgets the choice: `forget`).
 */
export function layoutChoice(saved: string | null, search: string, hash: string): { go: "../desk/" | null; forget: boolean } {
  const forget = new URLSearchParams(search).get("layout") === "phone";
  return { go: saved === "desk" && !forget && !/[#&]chat=/.test(hash) ? "../desk/" : null, forget };
}
