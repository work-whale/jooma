"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import MarkdownResult from "@/app/components/MarkdownResult";
import MiniSlide from "@/app/components/editor/MiniSlide";
import SheetDocument from "@/app/components/sheets/SheetDocument";
import type { SlideJSON } from "@/app/lib/presentations";
import type { SheetDoc } from "@/app/lib/sheets/types";
import styles from "./ResourceThumb.module.css";

/** What a thumbnail draws: a slide, a sheet, or the top of some text. */
export type ThumbContent =
  | { slide: SlideJSON }
  | { sheet: SheetDoc }
  | { markdown: string };

/**
 * The real resource, small. Decorative: the card around it is named by its own
 * heading, and a whole page of text would drown that, so it is hidden from
 * assistive tech and inert.
 *
 * Shared by the homepage's Made with Jooma row and the Library. It fills its
 * container (see ResourceThumb.module.css). `placeholder` is drawn under a
 * sheet while it measures itself in the browser, and is what shows for a
 * `content` of null.
 */
export default function ResourceThumb({
  content,
  placeholder,
  slideWidth,
  testId,
}: {
  content: ThumbContent | null;
  placeholder?: ReactNode;
  /** A slide's width in px. Omit to fill the container, cropped to its shape. */
  slideWidth?: number;
  testId?: string;
}) {
  if (content && "slide" in content) {
    return (
      <div className={styles.slide} aria-hidden="true" inert data-testid={testId}>
        {slideWidth ? (
          <MiniSlide slide={content.slide} width={slideWidth} themeId={content.slide.themeId} thumbnailMode />
        ) : (
          <FitSlide slide={content.slide} />
        )}
      </div>
    );
  }
  if (content && "sheet" in content) {
    return (
      <>
        {placeholder}
        <div className={styles.sheet} aria-hidden="true" inert data-testid={testId}>
          <SheetDocument doc={content.sheet} anchors={false} />
        </div>
      </>
    );
  }
  if (content && "markdown" in content) {
    return (
      <div className={styles.doc} aria-hidden="true" inert data-testid={testId}>
        <div className={styles.docIn}>
          <MarkdownResult text={content.markdown} />
        </div>
      </div>
    );
  }
  return <>{placeholder}</>;
}

/** A slide as wide as its container, or wider when the container is a shorter
 *  shape than 16:9, so it covers it and the sides are cropped. */
function FitSlide({ slide }: { slide: SlideJSON }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.ceil(Math.max(el.clientWidth, (el.clientHeight * 16) / 9)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "center" }}>
      {width > 0 && <MiniSlide slide={slide} width={width} themeId={slide.themeId} thumbnailMode />}
    </div>
  );
}
