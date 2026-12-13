/** True on a touch-only device (a tablet in the browser layout): no hover, so focusing a textarea raises the on-screen keyboard.
 * The same `(hover: none)` query styles.css uses for the tablet layout. */
export const isTouchOnly = (): boolean => window.matchMedia("(hover: none)").matches;
