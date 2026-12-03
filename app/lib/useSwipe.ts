"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isSwipePointer, swipeDirection } from "./swipe";

/** How long after a swipe a stray click on the same surface is swallowed. */
const CLICK_GUARD_MS = 350;

/**
 * Swipe left or right on an element: left calls onNext, right calls onPrev.
 *
 * Pointer Events, touch and pen only, so a mouse drag never changes a slide.
 * The surface gets `touch-action: pan-y`, which hands horizontal movement to
 * us and leaves vertical scrolling to the page. The click that can follow a
 * swipe is swallowed so a swipe never also taps whatever was under the finger.
 */
export function useSwipe(
  ref: RefObject<HTMLElement | null>,
  { onNext, onPrev, enabled = true }: { onNext: () => void; onPrev: () => void; enabled?: boolean },
) {
  // Held in a ref so a new callback each render never rebinds the listeners.
  const handlers = useRef({ onNext, onPrev });
  useEffect(() => {
    handlers.current = { onNext, onPrev };
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    const previousTouchAction = el.style.touchAction;
    el.style.touchAction = "pan-y";

    let start: { id: number; x: number; y: number; t: number } | null = null;
    let swallowUntil = 0;

    const onDown = (e: PointerEvent) => {
      if (!isSwipePointer(e.pointerType)) return;
      // A second finger (a pinch) is not a swipe.
      if (!e.isPrimary) {
        start = null;
        return;
      }
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const onUp = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dir = swipeDirection({ dx: e.clientX - start.x, dy: e.clientY - start.y, ms: e.timeStamp - start.t });
      start = null;
      if (!dir) return;
      swallowUntil = performance.now() + CLICK_GUARD_MS;
      if (dir === "next") handlers.current.onNext();
      else handlers.current.onPrev();
    };
    const onCancel = () => {
      start = null;
    };
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() >= swallowUntil) return;
      swallowUntil = 0;
      e.stopPropagation();
      e.preventDefault();
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("click", onClickCapture, true);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("click", onClickCapture, true);
      el.style.touchAction = previousTouchAction;
    };
  }, [ref, enabled]);
}

/**
 * Slide the thumbnail strip sideways so the active thumbnail is in view.
 * Moves only the strip, never the page (scrollIntoView would move both).
 */
export function scrollThumbIntoView(strip: HTMLElement | null, index: number) {
  const thumb = strip?.children[index] as HTMLElement | undefined;
  if (!strip || !thumb) return;
  const s = strip.getBoundingClientRect();
  const t = thumb.getBoundingClientRect();
  const left = strip.scrollLeft + (t.left - s.left) - (s.width - t.width) / 2;
  strip.scrollTo({ left, behavior: "smooth" });
}
