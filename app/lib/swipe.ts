/*
 * Swipe rules, kept free of the DOM so they can be unit tested.
 *
 * A swipe is a quick, mostly sideways drag. Left means "next" (the page is
 * pulled along, the way a book turns) and right means "previous". Anything
 * short, slow or mostly vertical is not a swipe, so scrolling the page and
 * ordinary taps are left alone.
 */

/** The least sideways travel, in px, that counts. */
export const SWIPE_MIN_DISTANCE = 50;
/** Sideways travel must beat vertical travel by this factor. */
export const SWIPE_AXIS_RATIO = 1.5;
/** The longest a swipe may take, in ms. */
export const SWIPE_MAX_MS = 800;

export type SwipeDirection = "next" | "prev";

export function swipeDirection({ dx, dy, ms }: { dx: number; dy: number; ms: number }): SwipeDirection | null {
  const ax = Math.abs(dx);
  if (ax < SWIPE_MIN_DISTANCE) return null;
  if (!(ax > SWIPE_AXIS_RATIO * Math.abs(dy))) return null;
  if (ms > SWIPE_MAX_MS) return null;
  return dx < 0 ? "next" : "prev";
}

/** Move `delta` slides from `index`, stopping at the first and last (no wrap). */
export function clampSlide(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, index + delta));
}

/** Only fingers and pens swipe. A mouse drag keeps meaning what it does today. */
export function isSwipePointer(pointerType: string): boolean {
  return pointerType === "touch" || pointerType === "pen";
}
