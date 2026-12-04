// What a public page draws for a resource a teacher chose to put out: a deck,
// a designed sheet, text, or a short notice.
//
// Shared by /share/<token> (a link sent to a colleague) and /made/<slug> (the
// homepage showcase), which used to each carry their own copy of this choice.
// Pure, so it is unit tested without a browser (tests/unit/public-resource.spec.ts).
import { printableSheet, readableOutput } from "@/app/lib/printable";
import { isStructuredOutput } from "@/app/lib/toolRunDisplay";
import type { SheetDoc } from "@/app/lib/sheets/types";

export type PublicRender =
  | { kind: "deck" }
  | { kind: "sheet"; sheet: SheetDoc }
  | { kind: "text"; text: string }
  | { kind: "none" };

export function publicRender(opts: {
  slug: string;
  output: string | null | undefined;
  input?: Record<string, unknown> | null;
  /** How many slides the deck has, for a slideshow. */
  slideCount?: number | null;
}): PublicRender {
  const { slug, output } = opts;

  // A deck is its slides. Its output is only "Generated a 5-slide deck.", which
  // is never worth showing as a document.
  if (slug === "slideshow") return opts.slideCount && opts.slideCount > 0 ? { kind: "deck" } : { kind: "none" };

  // Of a set of differentiated versions, the first; a quiz as its printable
  // version; a designed sheet as its pages; otherwise the text.
  const sheet = printableSheet(slug, output, opts.input ?? undefined);
  if (sheet) return { kind: "sheet", sheet };

  if (output && !isStructuredOutput(slug, output)) return { kind: "text", text: readableOutput(output) };
  return { kind: "none" };
}
