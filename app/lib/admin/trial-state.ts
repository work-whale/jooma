/**
 * Trial state for the admin Teachers page, and the pure filter behind it.
 *
 * Two shapes of "trial" exist in the profiles table:
 *
 *   - Today's 10 day Pro trial: plan 'pro_trial', subscription_status null,
 *     trial_ends_at set. No card, no Stripe. Nothing flips the plan to 'free'
 *     when it runs out until that teacher next calls my_resources(), so an
 *     expired trial can still read 'pro_trial'.
 *   - The older Stripe trial: a paid plan with subscription_status 'trialing'
 *     and current_period_end set to the trial's end. admin_users() folds that
 *     date into the same trial_ends_at column, so one field answers both.
 *
 * live   = (pro_trial or trialing) with an end in the future. A 'trialing' row
 *          with no known end is live (Stripe says it is a trial).
 * ended  = pro_trial whose end has passed, or is missing (my_resources() also
 *          treats a missing end as expired). Only pro_trial can be "ended":
 *          a paid plan is not a trial that ran out.
 * null   = everyone else, including a stale 'trialing' whose end has passed.
 */

export type TrialState = "live" | "ended" | null;

export interface TrialFields {
  plan: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  stripe_subscription_id?: string | null;
}

export function trialState(row: TrialFields, now: Date): TrialState {
  const isProTrial = row.plan === "pro_trial";
  const isLegacyTrialing = row.subscription_status === "trialing";
  const end = row.trial_ends_at ? new Date(row.trial_ends_at).getTime() : NaN;
  const hasEnd = Number.isFinite(end);

  // An expired trial already moved to Free by my_resources() keeps its
  // trial_ends_at: still a lapsed trial worth chasing.
  if (!isProTrial && !isLegacyTrialing) {
    const isFree = (row.plan ?? "free") === "free";
    // A status of any kind means they had a subscription at some point.
    return isFree && !row.subscription_status && hasEnd && end <= now.getTime() ? "ended" : null;
  }

  if (isProTrial) return hasEnd && end > now.getTime() ? "live" : "ended";
  // Legacy Stripe trial.
  if (!hasEnd) return "live";
  return end > now.getTime() ? "live" : null;
}

/** The columns the Teachers table filters on. */
export interface FilterableTeacher extends TrialFields {
  id: string;
  email: string;
  first_name: string | null;
  surname: string | null;
  suspended_at: string | null;
  school_id: string | null;
}

export interface TeacherFilters {
  q: string;
  plan: string;
  status: string;
  school: string;
}

/** Status filter values that are computed rather than read from a column. */
export const TRIAL_LIVE = "trial_live";
export const TRIAL_ENDED = "trial_ended";

const DAY_MS = 86_400_000;

/**
 * The Plan column's text for a teacher. A pro_trial account reads as "free"
 * here — the owner wants the Plan column to say what they're actually paying
 * (nothing), with the trial itself shown as a separate status badge. Nothing
 * else changes: the raw 'pro_trial' value stays in the `plan` column and the
 * "Pro trial" plan filter keeps matching it exactly (see matchesTeacherFilter,
 * unchanged).
 */
export function displayPlan(row: Pick<TrialFields, "plan">): string {
  return row.plan === "pro_trial" ? "free" : row.plan ?? "free";
}

/**
 * The trial status badge for the Teachers table, replacing the plain
 * subscription-status pill wherever a row is a live or ended trial.
 *
 *   live  -> "Trialing" (+ days left, when the end date is known)
 *   ended -> "Trial ended"
 *   null  -> not a trial at all (including a stale trial_ends_at left on a
 *            converted paid account — trialState already returns null there).
 */
export interface TrialBadge {
  state: "live" | "ended";
  label: string;
}

export function trialBadge(row: TrialFields, now: Date): TrialBadge | null {
  const state = trialState(row, now);
  if (state === "ended") return { state: "ended", label: "Trial ended" };
  if (state !== "live") return null;

  if (!row.trial_ends_at) return { state: "live", label: "Trialing" };
  const end = new Date(row.trial_ends_at).getTime();
  if (!Number.isFinite(end)) return { state: "live", label: "Trialing" };

  const remain = end - now.getTime();
  if (remain < DAY_MS) return { state: "live", label: "Trialing, ends today" };
  const days = Math.ceil(remain / DAY_MS);
  return { state: "live", label: `Trialing, ${days} day${days === 1 ? "" : "s"} left` };
}

/**
 * True when a row's shape matches today's 10 day Pro trial — either still on
 * it, or already flipped to Free by my_resources() after it lapsed (the same
 * "lapsed trial" shape trialState's ended branch recognises). Used only to
 * decide whether an estimated start date (trial_ends_at minus 10 days) makes
 * sense; it does not look at whether the trial is still live.
 */
function looksLikeProTrialShape(row: TrialFields): boolean {
  if (row.plan === "pro_trial") return true;
  const isFree = (row.plan ?? "free") === "free";
  return isFree && !row.subscription_status && row.trial_ends_at != null;
}

export interface TrialStarted {
  at: string;
  /** True when this is inferred (trial_ends_at minus 10 days) rather than a
   *  recorded timestamp. */
  estimated: boolean;
}

export interface TrialStartSources {
  row: TrialFields;
  /** profiles.free_trial_started_at for this user, if set. */
  profileStartedAt: string | null;
  /** Earliest app_events 'trial_started' created_at for this user, if any. */
  earliestEventAt: string | null;
}

/**
 * When a teacher's trial started, in source-of-truth order:
 *
 *   1. profiles.free_trial_started_at (exact) — set by /api/trial/start for
 *      newer trials.
 *   2. The earliest 'trial_started' app_events row for them (exact) — older
 *      trials that predate the profile column.
 *   3. trial_ends_at minus 10 days (estimated) — only when the row looks like
 *      today's 10 day Pro trial; a legacy Stripe trial's length isn't fixed,
 *      so there's nothing to subtract from its end.
 *   4. Otherwise null: a legacy Stripe trial with nothing recorded. Never
 *      inferred from Stripe here.
 */
export function trialStartedAt({ row, profileStartedAt, earliestEventAt }: TrialStartSources): TrialStarted | null {
  if (profileStartedAt) return { at: profileStartedAt, estimated: false };
  if (earliestEventAt) return { at: earliestEventAt, estimated: false };
  if (looksLikeProTrialShape(row) && row.trial_ends_at) {
    const end = new Date(row.trial_ends_at).getTime();
    if (Number.isFinite(end)) {
      return { at: new Date(end - 10 * DAY_MS).toISOString(), estimated: true };
    }
  }
  return null;
}

/** Dashboard "Live trials" stat: how many trials (either shape) are live
 *  right now, and how many of those end within 48 hours. Built on trialState
 *  so the count always matches the Teachers "Trial live" filter exactly. */
export function liveTrialStats(rows: TrialFields[], now: Date): { live: number; endingSoon: number } {
  const SOON_MS = 48 * 60 * 60 * 1000;
  let live = 0;
  let endingSoon = 0;
  for (const row of rows) {
    if (trialState(row, now) !== "live") continue;
    live++;
    if (!row.trial_ends_at) continue;
    const end = new Date(row.trial_ends_at).getTime();
    if (Number.isFinite(end) && end - now.getTime() <= SOON_MS) endingSoon++;
  }
  return { live, endingSoon };
}

/** Search, plan, status and school. (The margin filter needs the price list
 *  and stays in the table component.) */
export function matchesTeacherFilter(u: FilterableTeacher, f: TeacherFilters, now: Date): boolean {
  const needle = f.q.trim().toLowerCase();
  if (needle) {
    const name = [u.first_name, u.surname].filter(Boolean).join(" ");
    const hay = `${name} ${u.email} ${u.id}`.toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (f.plan && (u.plan ?? "free") !== f.plan) return false;
  // Suspension and trials are not a subscription_status value (suspension is
  // its own column; the 10 day trial has a null status), so they get their own
  // branches rather than being compared against one.
  if (f.status === "suspended") {
    if (!u.suspended_at) return false;
  } else if (f.status === TRIAL_LIVE) {
    if (trialState(u, now) !== "live") return false;
  } else if (f.status === TRIAL_ENDED) {
    if (trialState(u, now) !== "ended") return false;
  } else if (f.status && (u.subscription_status ?? "") !== f.status) {
    return false;
  }
  if (f.school === "none" && u.school_id) return false;
  if (f.school && f.school !== "none" && u.school_id !== f.school) return false;
  return true;
}
