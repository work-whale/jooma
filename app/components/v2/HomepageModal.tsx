"use client";

import { useEffect, useRef, useState } from "react";
import { setShowcaseConsent, showcaseTarget, type ShowcaseStatus } from "@/app/lib/showcaseShare";
import type { ToolRun } from "@/app/lib/toolRuns";
import { useFocusTrap } from "@/app/lib/useFocusTrap";
import styles from "./HomepageModal.module.css";

/**
 * Offer a resource for the homepage's "Made with Jooma" row, or take it back.
 *
 * The same consent the after-generation prompt asks for, with the same words:
 * what other teachers will see, and that an admin checks it first. Once offered
 * it says where it stands, and withdrawing is always one click, whatever stage
 * it reached. Used by the Library and by every tool's result.
 */
export default function HomepageModal({
  run,
  status,
  onCancel,
  onDone,
}: {
  run: Pick<ToolRun, "id" | "tool_slug" | "input" | "title">;
  status: ShowcaseStatus | null;
  onCancel: () => void;
  onDone: (resourceId: string, status: ShowcaseStatus) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const title = run.title?.trim() || "Untitled";
  const live = status === "pending" || status === "approved";
  const heading =
    status === "approved"
      ? "On the Jooma homepage"
      : status === "pending"
        ? "Waiting for review"
        : "Share on the Jooma homepage?";

  const returnTo = useRef<HTMLElement | null>(null);
  // Tab stays inside while it is open; it only exists while open.
  const trapRef = useRef<HTMLDivElement>(null);
  useFocusTrap(trapRef, true);

  // The latest onCancel, through a ref: parents pass an inline arrow, and
  // re-running the effect on each parent render would steal focus back.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });
  useEffect(() => {
    returnTo.current = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo.current?.focus?.();
    };
  }, []);

  const answer = async (consent: boolean) => {
    const target = showcaseTarget(run);
    if (!target) return;
    setBusy(true);
    setFailed(false);
    try {
      const next = await setShowcaseConsent(target.kind, target.resourceId, consent);
      // The parent may keep this open, now showing where it stands.
      setBusy(false);
      onDone(target.resourceId, next);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <div
      className={styles.scrim}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className={styles.card} ref={trapRef} role="dialog" aria-modal="true" aria-label={heading}>
        <h2 className={styles.title}>{heading}</h2>
        <p className={styles.sub}>{title}</p>
        <p className={styles.body}>
          {status === "approved"
            ? "Other teachers can see this in Made with Jooma on the homepage, with your name. You can take it down at any time."
            : status === "pending"
              ? "We check everything before it goes up. You can withdraw it at any time, before or after it is approved."
              : "Other teachers would see it with your full name, subject, year group and country. We check everything before it goes up."}
        </p>
        {failed && (
          <p className={styles.body} role="status">
            That did not go through. Try again.
          </p>
        )}

        <div className={styles.foot}>
          <button type="button" className={styles.cancel} onClick={onCancel} disabled={busy}>
            {live ? "Close" : "Cancel"}
          </button>
          {live ? (
            <button type="button" className={styles.danger} onClick={() => answer(false)} disabled={busy}>
              {busy ? "Withdrawing..." : status === "approved" ? "Take it down" : "Withdraw"}
            </button>
          ) : (
            <button type="button" className={styles.save} onClick={() => answer(true)} disabled={busy}>
              {busy ? "Sending..." : "Yes, share it"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
