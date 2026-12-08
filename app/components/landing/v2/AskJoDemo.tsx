"use client";

import { useEffect, useRef, useState } from "react";
import { ChatTeardropDots } from "@phosphor-icons/react/dist/ssr";
import styles from "./AskJoDemo.module.css";

const BEFORE_Q3 = "Find 3/8 of 96, then explain your method.";
const AFTER_Q3 = "Find 1/4 of 20.";
const YOU_MESSAGE = "Make question 3 easier";
const JO_MESSAGE = "Done. Question 3 now uses a unit fraction.";

/**
 * The Ask Jo moment: a worksheet with Jo's panel overlapping its corner.
 *
 * A teacher asks for question 3 to be easier, Jo answers, and the question
 * changes on the sheet, once, about six seconds after it scrolls into view.
 * It does not loop. `prefers-reduced-motion` skips straight to the end state,
 * since there is nothing here worth sitting through twice and nothing a
 * reduced-motion visitor should be made to wait for.
 *
 * Every piece of text is real markup, present from the first render, so a
 * screen reader or a visitor with JavaScript off reads the worksheet as it
 * is before any edit. The "after" wording for question 3 is only added to
 * the page once the edit plays, and the "before" wording is then marked
 * `aria-hidden`, so nobody is ever told to read two different answers to the
 * same question.
 */
export default function AskJoDemo() {
  const ref = useRef<HTMLDivElement>(null);
  // 0 = sheet only, 1 = teacher's message, 2 = Jo's reply, 3 = question 3 edited.
  const [step, setStep] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timers: ReturnType<typeof setTimeout>[] = [];

    const play = () => {
      if (reduced) {
        setStep(3);
        return;
      }
      timers = [
        setTimeout(() => setStep(1), 900),
        setTimeout(() => setStep(2), 2500),
        setTimeout(() => setStep(3), 4300),
      ];
    };

    // An old browser or a test environment without the API: play straight
    // away rather than leaving the demo stuck on the before state.
    if (typeof IntersectionObserver === "undefined") {
      play();
      return () => timers.forEach(clearTimeout);
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            play();
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);

    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  const edited = step >= 3;

  return (
    <div ref={ref} className={styles.wrap}>
      <div className={styles.sheet}>
        <h3 className={styles.sheetTitle}>Fractions of amounts, Year 4</h3>
        <span className={styles.sheetRule} aria-hidden="true" />
        <ol className={styles.questions}>
          <li className={styles.q}>
            <span className={styles.qNum} aria-hidden="true">
              1.
            </span>
            <span className={styles.qBody}>Find 1/2 of 48.</span>
          </li>
          <li className={styles.q}>
            <span className={styles.qNum} aria-hidden="true">
              2.
            </span>
            <span className={styles.qBody}>Find 2/5 of 60.</span>
          </li>
          <li className={styles.q}>
            <span className={styles.qNum} aria-hidden="true">
              3.
            </span>
            <span className={styles.qBody}>
              <span className={`${styles.qSwap} ${edited ? styles.editing : ""}`}>
                <span className={styles.qBefore} aria-hidden={edited}>
                  {BEFORE_Q3}
                </span>
                {edited && <span className={styles.qAfter}>{AFTER_Q3}</span>}
              </span>
            </span>
          </li>
        </ol>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <span className={styles.panelGlyph} aria-hidden="true">
            <ChatTeardropDots weight="fill" />
          </span>
          <span className={styles.panelName}>Jo</span>
        </div>
        <div className={styles.log}>
          <p className={`${styles.bubble} ${styles.bubbleYou} ${step >= 1 ? styles.shown : ""}`}>
            {YOU_MESSAGE}
          </p>
          <p className={`${styles.bubble} ${styles.bubbleJo} ${step >= 2 ? styles.shown : ""}`}>
            {JO_MESSAGE}
          </p>
        </div>
      </div>
    </div>
  );
}
