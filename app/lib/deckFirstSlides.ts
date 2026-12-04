import { createClient } from "@/app/lib/auth/client";
import { createBatchLoader } from "@/app/lib/batchLoader";
import type { SlideJSON } from "@/app/lib/presentations";

/**
 * The first slide of a deck, for a Library card's thumbnail.
 *
 * Only slide 0 is selected (slides->0), not the deck: a deck's slides column
 * can be megabytes, and a card needs one slide. The browser client carries the
 * teacher's session, so RLS limits this to their own decks. Gathered into one
 * query per burst of cards scrolling into view, and kept for the visit.
 */
export const loadDeckFirstSlide = createBatchLoader<SlideJSON>(async (ids) => {
  const { data, error } = await createClient()
    .from("presentations")
    .select("id, first:slides->0")
    .in("id", ids);
  if (error) throw error;
  const out = new Map<string, SlideJSON>();
  for (const row of (data ?? []) as unknown as Array<{ id: string; first: SlideJSON | null }>) {
    if (row.first) out.set(row.id, row.first);
  }
  return out;
}).load;
