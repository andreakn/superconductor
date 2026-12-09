// A failure in the window's red banner closes with its ×, or goes by itself: shown for five minutes,
// then it fades for a second and is removed. The clock is here, without React, so a test can drive it.

/** How long a failure stays at full strength. */
export const FAILURE_SHOWN_MS = 5 * 60_000;
/** The fade that ends it. The stylesheet's `.banner.error` transition (`opacity 1s`) must equal this. */
export const FAILURE_FADE_MS = 1_000;

/**
 * Starts the clock on a failure just shown: `onFade` after FAILURE_SHOWN_MS, then `onGone` after another
 * FAILURE_FADE_MS. Returns a cancel that stops whichever of the two is still waiting.
 */
export function expireFailure(onFade: () => void, onGone: () => void): () => void {
  let pending = setTimeout(() => {
    // The next timer first, so a cancel made from inside `onFade` stops it too.
    pending = setTimeout(onGone, FAILURE_FADE_MS);
    onFade();
  }, FAILURE_SHOWN_MS);
  return () => clearTimeout(pending);
}
