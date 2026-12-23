// How many of the sidebar's view icons fit beside each other (BrandIcons.tsx).

/** An icon's width and the gap between icons (styles.css .brand-icons). */
export const ICON = 26;
export const GAP = 0;

/**
 * How many of `n` icons show in `width` px: all when they fit, else as many as fit beside the "…" button.
 * `alwaysMore`: some views live behind "…" anyway, so the button is there and takes a place.
 */
export function iconsShown(n: number, width: number, alwaysMore = false): number {
  const fit = Math.max(0, Math.floor((width + GAP) / (ICON + GAP)));
  return n <= fit && !(alwaysMore && n >= fit) ? n : Math.max(0, fit - 1);
}
