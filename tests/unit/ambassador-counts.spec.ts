import { test, expect } from "@playwright/test";
import { ambassadorCounts, type StateFacts } from "@/app/lib/ambassador-profile";

/*
 * Totals for the admin Ambassadors page: how many are active, how many have
 * ended (by status or by their agreement date passing), and the total.
 */

test.describe("ambassador counts", () => {
  test("is all zero with no rows", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    expect(ambassadorCounts([], now)).toEqual({ active: 0, ended: 0, all: 0 });
  });

  test("counts active and ended, and ended includes an agreement date that has passed", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    expect(
      ambassadorCounts(
        [
          { status: "active", agreement_ends_at: null, review_started_at: null, review_deadline: null }, // live
          { status: "paused", agreement_ends_at: null, review_started_at: null, review_deadline: null }, // paused counts as active
          { status: "ended", agreement_ends_at: null, review_started_at: null, review_deadline: null }, // ended by status
          {
            status: "active",
            agreement_ends_at: "2026-12-01T00:00:00Z",
            review_started_at: null,
            review_deadline: null,
          }, // ended by date
          {
            status: "active",
            agreement_ends_at: "2027-01-01T00:00:00Z",
            review_started_at: null,
            review_deadline: null,
          }, // still running
        ] as StateFacts[],
        now,
      ),
    ).toEqual({ active: 3, ended: 2, all: 5 });
  });
});
