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
