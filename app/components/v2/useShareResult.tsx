"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { myShowcaseStatuses, showcaseTarget, type ShowcaseStatus } from "@/app/lib/showcaseShare";

// Loaded when first opened, so a tool page does not carry either dialog (the
// share dialog pulls in the colleague list and the link panel).
const ShareModal = dynamic(() => import("./ShareModal"));
const HomepageModal = dynamic(() => import("./HomepageModal"));

/** The saved result on screen, as the share buttons need to know it. */
export interface ShareSource {
  /** The saved run's id. Null until the result is saved: the buttons wait. */
  runId: string | null;
  toolSlug: string;
  title?: string | null;
  /** The run's input. Only a deck needs it, for its presentation id. */
  input?: Record<string, unknown>;
}

/**
 * Share a tool's result: with colleagues (and by link, for a classroom tool),
 * or with the Jooma homepage.
 *
 * It only opens the dialogs that already exist. Nothing about the result, and
 * nothing about a pupil, is sent anywhere new from here.
 *
 * `resolveRunId` is for a result whose own id is not the run's: a deck is
 * edited by its presentation id, and its Library row is found from that, once,
 * when the teacher presses Share.
 */
export function useShareResult(source: ShareSource, opts: { resolveRunId?: () => Promise<string | null> } = {}) {
  const { runId, toolSlug, title, input } = source;
  const [sharing, setSharing] = useState<{ id: string; title: string; toolSlug: string } | null>(null);
  const [offering, setOffering] = useState<{ status: ShowcaseStatus | null; title: string | null; id: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const homepageRun = { id: runId ?? "", tool_slug: toolSlug, title: title ?? null, input: input ?? {} };
  // Whether the homepage can take this at all: a function of the tool (and a
  // deck's presentation), so it is known before the result is saved.
  const canHomepage = showcaseTarget({ ...homepageRun, id: runId ?? "unsaved" }) !== null;
  const ready = !!runId;

  const openShare = async () => {
    if (!runId) return;
    let id: string | null = runId;
    if (opts.resolveRunId) {
      try {
        id = await opts.resolveRunId();
      } catch {
        id = null;
      }
    }
    if (!id) {
      setNotice("This is not in your Library yet. Try again in a moment.");
      return;
    }
    setSharing({ id, title: title?.trim() || "Untitled", toolSlug });
  };

  const openHomepage = async () => {
    if (!runId || !canHomepage) return;
    let status: ShowcaseStatus | null = null;
    try {
      const target = showcaseTarget(homepageRun);
      if (target) status = (await myShowcaseStatuses()).get(target.resourceId) ?? null;
    } catch {
      // Cannot tell where it stands: offer it. The database decides.
    }
    setOffering({ status, title: title ?? null, id: runId });
  };

  const dialogs: ReactNode = (
    <>
      {sharing && (
        <ShareModal
          open
          onClose={() => setSharing(null)}
          runId={sharing.id}
          runTitle={sharing.title}
          toolSlug={sharing.toolSlug}
        />
      )}
      {offering && (
        <HomepageModal
          run={{ ...homepageRun, id: offering.id, title: offering.title }}
          status={offering.status}
          onCancel={() => setOffering(null)}
          // Offered: stay open, now saying where it stands (and how to withdraw).
          // Taken back: done.
          onDone={(_resourceId, status) =>
            setOffering(status === "pending" || status === "approved" ? { ...offering, status } : null)
          }
        />
      )}
      {notice && (
        <p
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-90 rounded-lg bg-gray-900 px-4 py-2 text-sm text-white shadow-lg"
        >
          {notice}
        </p>
      )}
    </>
  );

  return { ready, canHomepage, openShare, openHomepage, dialogs };
}
