import { test, expect } from "@playwright/test";
import {
  SWIPE_AXIS_RATIO,
  SWIPE_MAX_MS,
  SWIPE_MIN_DISTANCE,
  clampSlide,
  isSwipePointer,
  swipeDirection,
} from "@/app/lib/swipe";

/*
 * Swiping between slides (and quiz questions) on a phone.
 *
 * A swipe counts only when it is long enough, mostly sideways (so scrolling the
 * page up and down never changes slide) and quick. Left is next, right is
 * previous. The pointer plumbing (touch and pen only, never a mouse drag) is
 * checked by the slides-swipe E2E spec on a phone viewport.
 */

test.describe("swipeDirection", () => {
  test("a fast swipe left is next, a fast swipe right is previous", () => {
    expect(swipeDirection({ dx: -120, dy: 5, ms: 200 })).toBe("next");
    expect(swipeDirection({ dx: 120, dy: -5, ms: 200 })).toBe("prev");
  });

  test("a short drag is not a swipe", () => {
    expect(swipeDirection({ dx: -30, dy: 0, ms: 100 })).toBeNull();
    expect(swipeDirection({ dx: 30, dy: 0, ms: 100 })).toBeNull();
  });

  test("exactly the minimum distance counts, one pixel less does not", () => {
    expect(SWIPE_MIN_DISTANCE).toBe(50);
    expect(swipeDirection({ dx: -50, dy: 0, ms: 100 })).toBe("next");
    expect(swipeDirection({ dx: 50, dy: 0, ms: 100 })).toBe("prev");
    expect(swipeDirection({ dx: -49, dy: 0, ms: 100 })).toBeNull();
    expect(swipeDirection({ dx: 49, dy: 0, ms: 100 })).toBeNull();
  });

  test("a mostly vertical drag is a scroll, not a swipe", () => {
    expect(swipeDirection({ dx: 60, dy: 80, ms: 200 })).toBeNull();
    expect(swipeDirection({ dx: -60, dy: -80, ms: 200 })).toBeNull();
    expect(swipeDirection({ dx: 0, dy: 200, ms: 200 })).toBeNull();
  });

  test("the sideways share must beat the ratio, equal does not", () => {
    expect(SWIPE_AXIS_RATIO).toBe(1.5);
    // dx is exactly 1.5 times dy: not strictly more, so not a swipe.
    expect(swipeDirection({ dx: 90, dy: 60, ms: 200 })).toBeNull();
    expect(swipeDirection({ dx: 91, dy: 60, ms: 200 })).toBe("prev");
    expect(swipeDirection({ dx: -91, dy: 60, ms: 200 })).toBe("next");
  });

  test("a slow drag is not a swipe, the limit itself is", () => {
    expect(SWIPE_MAX_MS).toBe(800);
    expect(swipeDirection({ dx: -120, dy: 0, ms: 1500 })).toBeNull();
    expect(swipeDirection({ dx: -120, dy: 0, ms: 801 })).toBeNull();
    expect(swipeDirection({ dx: -120, dy: 0, ms: 800 })).toBe("next");
  });

  test("no movement at all is nothing", () => {
    expect(swipeDirection({ dx: 0, dy: 0, ms: 50 })).toBeNull();
  });
});

test.describe("clampSlide", () => {
  test("moves by the delta inside the deck", () => {
    expect(clampSlide(1, 1, 5)).toBe(2);
    expect(clampSlide(3, -1, 5)).toBe(2);
  });

  test("does not wrap: before the first and past the last stay put", () => {
    expect(clampSlide(0, -1, 5)).toBe(0);
    expect(clampSlide(4, 1, 5)).toBe(4);
    expect(clampSlide(4, 10, 5)).toBe(4);
    expect(clampSlide(0, -10, 5)).toBe(0);
  });

  test("an empty or one-slide deck stays on 0", () => {
    expect(clampSlide(0, 1, 0)).toBe(0);
    expect(clampSlide(0, -1, 0)).toBe(0);
    expect(clampSlide(0, 1, 1)).toBe(0);
  });

  test("a stale index past the end is pulled back in", () => {
    expect(clampSlide(9, 0, 3)).toBe(2);
  });
});

test.describe("isSwipePointer", () => {
  test("touch and pen swipe, a mouse drag never does", () => {
    expect(isSwipePointer("touch")).toBe(true);
    expect(isSwipePointer("pen")).toBe(true);
    expect(isSwipePointer("mouse")).toBe(false);
    expect(isSwipePointer("")).toBe(false);
  });
});
