"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ToolTile } from "@/app/components/v2/Squircle";
import type { ThumbContent } from "@/app/components/v2/ResourceThumb";
import { loadDeckFirstSlide } from "@/app/lib/deckFirstSlides";
import { previewKind, thumbPreview } from "@/app/lib/library-preview";
import type { SlideJSON } from "@/app/lib/presentations";
import type { ToolRun } from "@/app/lib/toolRuns";
import styles from "./folders.module.css";

// The renderers (slides, sheets, markdown) are heavy and only some cards need
// them, so they load after the page, once a card is on screen.
const ResourceThumb = dynamic(() => import("@/app/components/v2/ResourceThumb"), { ssr: false });

/** True once the element has come near the screen, and stays true. A thousand
 *  cards must not each draw a page, so a card draws its thumbnail only after
 *  it is about to be seen. */
function useNearScreen(ref: React.RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    // Without IntersectionObserver the card keeps its tile, which is fine.
    if (!el || near || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

/**
 * The thumbnail at the top of a Library card: the top of the first slide, page
 * or text. A resource with nothing to draw, and any card still waiting to be
 * seen, shows its tool's tile large and centred, as the card did before.
 */
export default function LibraryThumb({
  run,
  icon,
  solid,
}: {
  run: Pick<ToolRun, "tool_slug" | "input" | "output">;
  icon: string;
  solid: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const near = useNearScreen(ref);

  // Worked out only for a card on screen: reading a designed sheet parses JSON.
  const shown = useMemo(() => (near ? thumbPreview(previewKind(run)) : null), [near, run]);

  const deckId = shown?.kind === "deck" ? shown.presentationId : null;
  const [deckSlide, setDeckSlide] = useState<{ id: string; slide: SlideJSON } | null>(null);
  useEffect(() => {
    if (!deckId) return;
    let cancelled = false;
    loadDeckFirstSlide(deckId).then((s) => {
      if (!cancelled && s) setDeckSlide({ id: deckId, slide: s });
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  let content: ThumbContent | null = null;
  if (shown?.kind === "sheet") content = { sheet: shown.sheet };
  else if (shown?.kind === "text") content = { markdown: shown.text };
  else if (shown?.kind === "deck" && deckSlide?.id === deckId) content = { slide: deckSlide.slide };

  return (
    <span ref={ref} className={styles.libThumb} data-testid="library-thumb" data-shown={content ? "preview" : "tile"}>
      {/* Always drawn: it is what shows while the renderers load, under a sheet
          that is still measuring, and for a resource with nothing to draw. A
          slide or text covers it. */}
      <span className={styles.thumbTile}>
        <ToolTile icon={icon} solid={solid} size="lg" />
      </span>
      {content && <ResourceThumb content={content} />}
    </span>
  );
}
