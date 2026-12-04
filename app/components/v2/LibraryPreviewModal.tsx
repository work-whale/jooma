"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react/dist/ssr";
import MarkdownResult from "@/app/components/MarkdownResult";
import SheetDocument from "@/app/components/sheets/SheetDocument";
import MadeDeck from "@/app/made/[slug]/MadeDeck";
import { ToolTile } from "@/app/components/v2/Squircle";
import { previewKind } from "@/app/lib/library-preview";
import { getPresentation, type SlideJSON } from "@/app/lib/presentations";
import type { ToolRun } from "@/app/lib/toolRuns";
import { formatDate } from "@/app/lib/toolRunDisplay";
import { toolSolid, v2ToolForSlug } from "@/app/lib/tools";
import { useFocusTrap } from "@/app/lib/useFocusTrap";
import styles from "./LibraryPreviewModal.module.css";

/*
 * Read a resource before opening it, so a teacher knows what they are opening.
 *
 * Read only on purpose, like SharedResourceModal: the editors are the tools,
 * and Open goes there. This draws what the public pages draw (previewKind wraps
 * the same choice), whole, where a card shows a crop. A deck's slides are not
 * in its run (only "Generated a 5-slide deck."), so they are fetched from
 * presentations when the popup opens, own row only by RLS.
 *
 * Lazy: the Library loads this with next/dynamic, so the sheet and deck
 * renderers cost nothing until a card is clicked.
 */
export default function LibraryPreviewModal({
  run,
  onClose,
  onOpen,
  onShare,
  onDownload,
}: {
  run: ToolRun;
  onClose: () => void;
  onOpen: () => void;
  onShare: () => void;
  onDownload: () => void;
}) {
  const tool = v2ToolForSlug(run.tool_slug);
  const title = run.title?.trim() || "Untitled";
  const shown = useMemo(() => previewKind(run), [run]);

  // A deck's slides: undefined while loading, null when it cannot be found.
  const presentationId = shown.kind === "deck" ? shown.presentationId : null;
  const [slides, setSlides] = useState<SlideJSON[] | null | undefined>(undefined);
  useEffect(() => {
    if (!presentationId) return;
    let cancelled = false;
    getPresentation(presentationId)
      .then((p) => {
        if (!cancelled) setSlides(p?.slides?.length ? p.slides : null);
      })
      .catch(() => {
        if (!cancelled) setSlides(null);
      });
    return () => {
      cancelled = true;
    };
  }, [presentationId]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const trapRef = useRef<HTMLDivElement>(null);
  useFocusTrap(trapRef, true);

  // The latest onClose, through a ref: the parent passes an inline arrow, and
  // re-running the effect on each parent render would steal focus back.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    headingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Scroll lock, matching the other modals.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.scrim}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-preview-title"
        className={styles.modal}
        data-testid="library-preview"
      >
        <header className={styles.head}>
          <ToolTile icon={tool?.icon ?? "file-text"} solid={toolSolid(tool)} size="sm" />
          <span className={styles.headText}>
            <h2 id="library-preview-title" className={styles.title} tabIndex={-1} ref={headingRef}>
              {title}
            </h2>
            <p className={styles.sub}>
              {tool?.name ?? run.tool_slug} · {formatDate(run.created_at)}
            </p>
          </span>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close preview">
            <X width={16} height={16} />
          </button>
        </header>

        <div className={styles.body}>
          {shown.kind === "deck" ? (
            slides === undefined ? (
              <p className={styles.quiet} role="status">
                Opening
              </p>
            ) : slides === null ? (
              <p className={styles.quiet}>No preview for this one. Open it to see it.</p>
            ) : (
              <MadeDeck slides={slides} />
            )
          ) : shown.kind === "sheet" ? (
            <SheetDocument doc={shown.sheet} anchors={false} />
          ) : shown.kind === "text" ? (
            <article className={styles.text}>
              <MarkdownResult text={shown.text} />
            </article>
          ) : (
            <p className={styles.quiet}>No preview for this one. Open it to see it.</p>
          )}
        </div>

        <div className={styles.foot}>
          <button type="button" className={styles.ghost} onClick={onShare}>
            Share
          </button>
          <button type="button" className={styles.ghost} onClick={onDownload}>
            Download
          </button>
          <span className={styles.spacer} />
          <button type="button" className={`${styles.open}`} onClick={onOpen}>
            Open
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
