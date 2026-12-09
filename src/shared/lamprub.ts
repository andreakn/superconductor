// Rubbing the genie's lamp (GenieWish.tsx): pointer moves over the lamp count as strokes each time the
// horizontal direction flips after travelling far enough, so a rub is back and forth, not one long drag
// and not a jitter. A press (a click, or Enter/Space on the focused lamp) is one stroke too.

/** Strokes that rub the lamp. */
export const RUB_STROKES = 4;
/** How far (px) a stroke must travel one way before turning back counts it. */
export const RUB_MIN_TRAVEL = 12;
/** How far (px) the pointer must come back before it counts as a turn, not a wobble. */
export const RUB_JITTER = 3;

export type RubState = {
  strokes: number;
  /** Where the stroke under way began; null before the first move (or after the pointer left). */
  start: number | null;
  /** The furthest the stroke under way has got. */
  peak: number;
  /** The way it travels: 1 right, -1 left, 0 not yet known. */
  dir: -1 | 0 | 1;
};

export type RubEvent = { type: "move"; x: number } | { type: "press" } | { type: "leave" };

export const RUB_START: RubState = { strokes: 0, start: null, peak: 0, dir: 0 };

export function rubStep(state: RubState, event: RubEvent): RubState {
  if (event.type === "press") return { ...state, strokes: state.strokes + 1 };
  if (event.type === "leave") return { ...RUB_START, strokes: state.strokes };
  const { x } = event;
  if (state.start === null) return { ...state, start: x, peak: x, dir: 0 };
  if (state.dir === 0) return Math.abs(x - state.start) >= RUB_JITTER ? { ...state, dir: x > state.start ? 1 : -1, peak: x } : state;
  // Still going the same way (or back only a wobble): the stroke goes on.
  if ((x - state.peak) * state.dir >= 0) return { ...state, peak: x };
  if ((state.peak - x) * state.dir < RUB_JITTER) return state;
  // A turn: the stroke just made counts when it went far enough.
  const far = Math.abs(state.peak - state.start) >= RUB_MIN_TRAVEL;
  return { strokes: state.strokes + (far ? 1 : 0), start: state.peak, peak: x, dir: state.dir === 1 ? -1 : 1 };
}

/** From 0 (not rubbed) to 1 (rubbed). */
export const rubProgress = (state: RubState) => Math.max(0, Math.min(1, state.strokes / RUB_STROKES));
export const isRubbed = (state: RubState) => state.strokes >= RUB_STROKES;
