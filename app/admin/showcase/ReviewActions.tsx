"use client";

import { Btn, C } from "../ui";

/**
 * The position box and the status-appropriate review buttons: Approve/Turn
 * down for pending, Save position/Take down for approved, Reconsider for
 * rejected, nothing for withdrawn (consent was taken back, so there is
 * nothing left to position or decide on).
 *
 * Used by both the row in the queue and the preview drawer's footer, so the
 * two sets of controls can never say something different. `leading` is the
 * row's own Preview button, kept in the same line as the status buttons
 * exactly as it was before this was pulled out; the drawer has nothing to
 * pass there, since Close lives outside this component.
 */
export default function ReviewActions({
  status,
  position,
  onPositionChange,
  busy,
  onReview,
  leading,
}: {
  status: string;
  position: string;
  onPositionChange: (value: string) => void;
  busy: boolean;
  onReview: (next: "approved" | "rejected" | "pending") => void;
  leading?: React.ReactNode;
}) {
  return (
    <>
      {status !== "withdrawn" && (
        <label className="text-xs flex items-center gap-2" style={{ color: C.muted }}>
          Position
          <input
            type="number"
            min={1}
            className="w-16 text-sm rounded-lg border px-2 py-1"
            style={{ borderColor: C.border }}
            value={position}
            onChange={(e) => onPositionChange(e.target.value)}
          />
        </label>
      )}
      <div className="flex gap-2">
        {leading}
        {status === "pending" && (
          <>
            <Btn variant="primary" disabled={busy} onClick={() => onReview("approved")}>
              Approve
            </Btn>
            <Btn variant="ghost" disabled={busy} onClick={() => onReview("rejected")}>
              Turn down
            </Btn>
          </>
        )}
        {status === "approved" && (
          <>
            <Btn disabled={busy} onClick={() => onReview("approved")}>
              Save position
            </Btn>
            <Btn variant="danger" disabled={busy} onClick={() => onReview("rejected")}>
              Take down
            </Btn>
          </>
        )}
        {status === "rejected" && (
          <Btn disabled={busy} onClick={() => onReview("pending")}>
            Reconsider
          </Btn>
        )}
      </div>
    </>
  );
}
