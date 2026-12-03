// The kinds of item the homepage's "Made with Jooma" row holds, and what each
// is called. Pure, so the landing page and /made can use it without pulling in
// the browser's Supabase client (app/lib/showcaseShare.ts).
import { v2ToolForSlug } from "@/app/lib/tools";

/**
 * "resource" is every other classroom tool: the same list as share links
 * (SHAREABLE_SLUGS), and for the same reason. The homepage is public and shows
 * the teacher's full name, so a tool that can hold a pupil's, parent's or
 * colleague's details never goes on it.
 */
export type ShowcaseKind = "slides" | "comprehension" | "worksheet" | "resource";

/** What a card or page calls a showcase item: the tool's own name for a
 *  resource, the original name for the three older kinds. */
export function showcaseKindLabel(kind: ShowcaseKind, toolSlug: string | null | undefined): string {
  if (kind === "slides") return "Slides";
  if (kind === "comprehension") return "Comprehension";
  if (kind === "worksheet") return "Worksheet";
  return (toolSlug && v2ToolForSlug(toolSlug)?.name) || "Resource";
}

/** The tool behind a showcase item. The database says so; a row read before it
 *  did (or a deck, which has no run) is named by its kind. */
export function showcaseToolSlug(kind: ShowcaseKind, toolSlug: string | null | undefined): string {
  if (toolSlug) return toolSlug;
  if (kind === "slides") return "slideshow";
  if (kind === "comprehension") return "comprehension-generator";
  return "worksheet-generator";
}
