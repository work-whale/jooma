"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/app/lib/auth/client";
import PublicResource from "@/app/components/public/PublicResource";
import type { SlideJSON } from "@/app/lib/presentations";
import { showcaseToolSlug } from "@/app/lib/showcaseKind";
import { Btn, C, Drawer, DrawerBody, DrawerFooter, DrawerHeader } from "../ui";
import ReviewActions from "./ReviewActions";
import type { ShowcaseRow } from "./ShowcaseView";

/** admin_showcase_item()'s row: the whole resource, no trimming. */
interface ShowcaseItemDetail {
  kind: ShowcaseRow["kind"];
  tool_slug: string | null;
  title: string;
  input: Record<string, unknown> | null;
  output: string | null;
  slides: SlideJSON[] | null;
}

/**
 * The whole resource, read only, before an admin decides.
 *
 * admin_list_showcase() gives the queue card a 600 character excerpt and the
 * first slide, which is enough to recognise a card but not enough to read it.
 * This calls admin_showcase_item(row.id) instead, the same renderer the
 * public page uses (PublicResource), so what the admin sees here is exactly
 * what would go live.
 *
 * Zero rows back (an unknown id, or one the teacher has withdrawn or an admin
 * declined, or a resource that was deleted from under an already-loaded
 * queue page) all look the same from here: nothing to draw, so the empty
 * notice, never an error.
 */
export default function ShowcasePreview({
  row,
  position,
  onPositionChange,
  onClose,
  onReview,
  busy,
}: {
  row: ShowcaseRow;
  /** The position box's current text, lifted to the parent so Approve from
   *  either the drawer or the row's own input sees the same value. */
  position: string;
  onPositionChange: (value: string) => void;
  onClose: () => void;
  onReview: (next: "approved" | "rejected" | "pending") => Promise<void>;
  busy: boolean;
}) {
  const [item, setItem] = useState<ShowcaseItemDetail | null>(null);
  const [loaded, setLoaded] = useState(false);

  // No synchronous reset here: ShowcaseView mounts this with key={row.id}, so
  // a different row is a fresh instance and loaded/item already start at
  // their initial values. This effect only ever sets state from the async
  // response.
  useEffect(() => {
    let live = true;
    const supabase = createClient();
    supabase
      .rpc("admin_showcase_item", { p_id: row.id })
      .then(({ data, error }) => {
        if (!live) return;
        if (error) console.error("[admin/showcase] could not load the resource", error);
        setItem((data?.[0] ?? null) as ShowcaseItemDetail | null);
        setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [row.id]);

  return (
    <Drawer onClose={onClose} width="max-w-4xl">
      {(close) => (
        <>
          <DrawerHeader title={row.title} sub={row.teacher_name ?? undefined} onClose={close} />
          <DrawerBody>
            {!loaded ? (
              <p className="text-sm" style={{ color: C.muted }}>
                Loading…
              </p>
            ) : (
              <PublicResource
                slug={showcaseToolSlug(row.kind, item?.tool_slug ?? row.tool_slug ?? null)}
                output={item?.output ?? null}
                input={item?.input ?? null}
                slides={item?.slides ?? null}
                emptyNotice="This resource has been deleted, so there is nothing to preview."
              />
            )}
          </DrawerBody>
          <DrawerFooter>
            <Btn onClick={close}>Close</Btn>
            <div className="flex-1" />
            <ReviewActions
              status={row.status}
              position={position}
              onPositionChange={onPositionChange}
              busy={busy}
              onReview={(next) => {
                void onReview(next);
              }}
            />
          </DrawerFooter>
        </>
      )}
    </Drawer>
  );
}
