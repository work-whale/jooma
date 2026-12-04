// What the Library draws for a resource before the teacher opens it: a small
// thumbnail on its card, and a read-only preview in the popup.
//
// The choice between a deck, a designed sheet, text or nothing is the one the
// public pages already make (publicRender), so a resource looks the same on a
// share link, on the homepage and here. This adds only what the Library knows
// that they do not: a deck is found by input.presentationId rather than by
// slides already in hand, and a card shows a crop of page one.
//
// Pure, so it is unit tested without a browser (tests/unit/library-preview.spec.ts).
import { publicRender } from "@/app/lib/publicResource";
import { trimMarkdown, trimSheet } from "@/app/lib/landing/showcase-preview";
import type { SheetDoc } from "@/app/lib/sheets/types";

export type LibraryPreview =
  | { kind: "deck"; presentationId: string }
  | { kind: "sheet"; sheet: SheetDoc }
  | { kind: "text"; text: string }
  | { kind: "none" };

/** The saved run, as far as a preview needs it. */
export interface PreviewRun {
  tool_slug: string;
  input: Record<string, unknown> | null | undefined;
  output: string | null | undefined;
}

/** The whole resource, for the popup. */
export function previewKind(run: PreviewRun): LibraryPreview {
  const raw = run.input?.presentationId;
  const presentationId = typeof raw === "string" && raw ? raw : null;

  // The slide count is not known until the deck is fetched; a deck with an id
  // is drawn, and the popup says so itself if the fetch finds nothing.
  const shown = publicRender({
    slug: run.tool_slug,
    output: run.output,
    input: run.input,
    slideCount: presentationId ? 1 : 0,
  });

  if (shown.kind === "deck") return presentationId ? { kind: "deck", presentationId } : { kind: "none" };
  if (shown.kind === "sheet") return shown;
  if (shown.kind === "text") return shown.text.trim() ? shown : { kind: "none" };
  return { kind: "none" };
}

/** The same, cut down to the top of page one, for a card. */
export function thumbPreview(preview: LibraryPreview): LibraryPreview {
  if (preview.kind === "sheet") return { kind: "sheet", sheet: trimSheet(preview.sheet) };
  if (preview.kind === "text") return { kind: "text", text: trimMarkdown(preview.text) };
  return preview;
}
