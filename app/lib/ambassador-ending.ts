// Ending an ambassador from the admin console. Pure, so it is unit tested
// (tests/unit/ambassador-ending.spec.ts); the database side is
// supabase/migrations/20261204000300_ambassador_end_early.sql, which applies
// the same rules.
//
// Agreement clause 3: either side may end early with 30 days' written notice.
// The agreement stays live to the notice end, so existing subscribers keep
// earning commission until then.
// Agreement clause 9: a broken rule ends it at once and forfeits any unpaid
// balance. The agreement end date becomes the moment it ended.
//
// Commission itself needs no change: commissionForInvoice already pays nothing
// on a payment made after agreement_ends_at.

export const NOTICE_DAYS = 30;
const DAY = 86_400_000;
/** Seconds of slack when comparing ended_at with agreement_ends_at. */
const SAME_MOMENT_MS = 60_000;

export interface EndFacts {
  status: string;
  agreement_ends_at: string | null;
  ended_at: string | null;
}

/** When a 30 day notice given now runs out, never later than the agreement's own end. */
export function noticeEndsAt(now: Date, agreementEndsAt: Date | null): Date {
  const notice = new Date(now.getTime() + NOTICE_DAYS * DAY);
  if (!agreementEndsAt) return notice;
  return agreementEndsAt.getTime() < notice.getTime() ? agreementEndsAt : notice;
}

/** Ended at once (clause 9): the agreement ended the moment the status did. */
export function endedImmediately(a: EndFacts): boolean {
  if (a.status !== "ended" || !a.ended_at || !a.agreement_ends_at) return false;
  return new Date(a.agreement_ends_at).getTime() - new Date(a.ended_at).getTime() <= SAME_MOMENT_MS;
}

/**
 * Which endings an admin may choose now. Notice only while not already ended;
 * a broken rule while the agreement is still running (which includes a notice
 * period, and an ending for inactivity, where commission still runs).
 */
export function endOptions(a: EndFacts, now: Date): { notice: boolean; breach: boolean } {
  const ends = a.agreement_ends_at ? new Date(a.agreement_ends_at).getTime() : null;
  const running = ends === null || ends > now.getTime();
  if (!running || endedImmediately(a)) return { notice: false, breach: false };
  return { notice: a.status !== "ended", breach: true };
}
