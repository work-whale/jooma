"use client";

import { Globe, Share2 } from "lucide-react";
import { useShareResult, type ShareSource } from "./useShareResult";

/**
 * Share, and Share with Jooma, in the header of a tool's result.
 *
 * Share opens the colleague dialog (with a link tab for the classroom tools).
 * Share with Jooma opens the homepage consent dialog, and only appears for a
 * tool the homepage can show (showcaseTarget). Both wait, disabled, until the
 * result has been saved, because both work on the saved run.
 *
 * `className` is the neighbouring header buttons' own, so these sit with them.
 */
export default function ShareResultButtons({
  source,
  className,
  resolveRunId,
}: {
  source: ShareSource;
  className: string;
  resolveRunId?: () => Promise<string | null>;
}) {
  const { ready, canHomepage, openShare, openHomepage, dialogs } = useShareResult(source, { resolveRunId });
  const wait = ready ? undefined : "Saves first, then you can share";

  return (
    <>
      {/* The title is on a wrapper: a disabled button shows none in every browser. */}
      <span title={wait} className="inline-flex">
        <button
          type="button"
          onClick={openShare}
          disabled={!ready}
          aria-label="Share"
          data-testid="share-result"
          className={className}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share</span>
        </button>
      </span>
      {canHomepage && (
        <span title={wait} className="inline-flex">
          <button
            type="button"
            onClick={openHomepage}
            disabled={!ready}
            aria-label="Share with Jooma"
            data-testid="share-with-jooma"
            className={className}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Share with Jooma</span>
          </button>
        </span>
      )}
      {dialogs}
    </>
  );
}
