import MarkdownResult from "@/app/components/MarkdownResult";
import SheetDocument from "@/app/components/sheets/SheetDocument";
import MadeDeck from "@/app/made/[slug]/MadeDeck";
import made from "@/app/made/[slug]/made.module.css";
import { publicRender } from "@/app/lib/publicResource";
import type { SlideJSON } from "@/app/lib/presentations";

/**
 * A resource on a public page, read only: a deck, a designed sheet or text, or
 * a short notice when there is nothing to draw. One renderer for /share/<token>
 * and /made/<slug>; which of the four is chosen is publicRender().
 */
export default function PublicResource({
  slug,
  output,
  input,
  slides,
  emptyNotice,
}: {
  slug: string;
  output: string | null;
  input?: Record<string, unknown> | null;
  slides?: SlideJSON[] | null;
  /** What to say when there is nothing to draw. */
  emptyNotice: string;
}) {
  const shown = publicRender({ slug, output, input, slideCount: slides?.length ?? 0 });

  if (shown.kind === "deck") return <MadeDeck slides={slides ?? []} />;
  if (shown.kind === "sheet") return <SheetDocument doc={shown.sheet} anchors={false} />;
  if (shown.kind === "text") {
    return (
      <article className={made.doc}>
        <MarkdownResult text={shown.text} />
      </article>
    );
  }
  return <p className={made.by}>{emptyNotice}</p>;
}
