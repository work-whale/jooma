import { test, expect } from "@playwright/test";
import {
  displayPlan,
  liveTrialStats,
  matchesTeacherFilter,
  trialBadge,
  trialStartedAt,
  trialState,
  type FilterableTeacher,
  type TrialFields,
} from "@/app/lib/admin/trial-state";

/*
 * The admin Teachers page "Trial live" / "Trial ended" filters.
 *
 * Today's 10 day Pro trial is plan 'pro_trial', subscription_status null and
 * trial_ends_at set (no card, no Stripe). The old Stripe trial shape is
 * subscription_status 'trialing' on a paid plan, and admin_users() folds that
 * row's current_period_end into trial_ends_at. Rules under test:
 *
 *   live   = (pro_trial or trialing) and an end that is still in the future,
 *            or a 'trialing' row with no known end (Stripe says it is a trial).
 *   ended  = pro_trial whose end has passed OR is missing (my_resources()
 *            treats a missing end as expired too), or a Free account with a
 *            trial end in the past (an expired trial already moved to free).
 *   null   = everyone else: free, paid, canceled, past_due, and a stale
 *            'trialing' whose end has passed.
 */

const NOW = new Date("2026-12-04T12:00:00Z");
const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs).toISOString();

test.describe("trialState", () => {
  test("pro_trial ending tomorrow is live", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(DAY) }, NOW)).toBe("live");
  });

  test("pro_trial that ended yesterday is ended", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(-DAY) }, NOW)).toBe("ended");
  });

  test("exactly now is ended (the end instant is not live)", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(0) }, NOW)).toBe("ended");
  });

  test("one millisecond before the end is still live", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(1) }, NOW)).toBe("live");
  });

  test("pro_trial with no end date is ended, matching my_resources()", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: null }, NOW)).toBe("ended");
  });

  test("pro_trial with an unparseable end date is ended, never live", () => {
    expect(trialState({ plan: "pro_trial", subscription_status: null, trial_ends_at: "not a date" }, NOW)).toBe("ended");
  });

  test("legacy Stripe trialing on a paid plan with a future end is live", () => {
    expect(trialState({ plan: "pro", subscription_status: "trialing", trial_ends_at: at(3 * DAY) }, NOW)).toBe("live");
  });

  test("legacy trialing with no known end is live", () => {
    expect(trialState({ plan: "standard", subscription_status: "trialing", trial_ends_at: null }, NOW)).toBe("live");
  });

  test("legacy trialing whose end has passed is neither live nor ended", () => {
    expect(trialState({ plan: "pro", subscription_status: "trialing", trial_ends_at: at(-DAY) }, NOW)).toBeNull();
  });

  test("a paying pro, a free teacher and a canceled one are not trials", () => {
    expect(trialState({ plan: "pro", subscription_status: "active", trial_ends_at: null }, NOW)).toBeNull();
    expect(trialState({ plan: "free", subscription_status: null, trial_ends_at: null }, NOW)).toBeNull();
    expect(trialState({ plan: null, subscription_status: null, trial_ends_at: null }, NOW)).toBeNull();
    expect(trialState({ plan: "pro", subscription_status: "canceled", trial_ends_at: at(DAY) }, NOW)).toBeNull();
    expect(trialState({ plan: "pro", subscription_status: "past_due", trial_ends_at: at(DAY) }, NOW)).toBeNull();
  });

  test("a trial that ran out and already moved to Free is still ended (they never paid)", () => {
    // my_resources() flips an expired pro_trial to free on their next visit and
    // keeps trial_ends_at, so this is the shape most lapsed trials end up in.
    expect(trialState({ plan: "free", subscription_status: null, trial_ends_at: at(-3 * DAY) }, NOW)).toBe("ended");
    expect(trialState({ plan: null, subscription_status: null, trial_ends_at: at(-3 * DAY) }, NOW)).toBe("ended");
  });

  test("a Free teacher who paid once and cancelled is not a lapsed trial", () => {
    expect(trialState({ plan: "free", subscription_status: "canceled", trial_ends_at: at(-90 * DAY) }, NOW)).toBeNull();
  });

  test("a Free teacher with a future trial end is not live (the plan says free)", () => {
    expect(trialState({ plan: "free", subscription_status: null, trial_ends_at: at(DAY) }, NOW)).toBeNull();
  });

  test("a stale trial date on a paid plan does not make it a trial", () => {
    // Converted from trial to paid: plan is pro, status active, old date lingers.
    expect(trialState({ plan: "pro", subscription_status: "active", trial_ends_at: at(DAY) }, NOW)).toBeNull();
  });
});

const row = (over: Partial<FilterableTeacher>): FilterableTeacher => ({
  id: "11111111-1111-1111-1111-111111111111",
  email: "a@example.com",
  first_name: "Ann",
  surname: "Lee",
  plan: "free",
  subscription_status: null,
  trial_ends_at: null,
  suspended_at: null,
  school_id: null,
  ...over,
});
const none = { q: "", plan: "", status: "", school: "" };

test.describe("matchesTeacherFilter", () => {
  const live = row({ email: "live@example.com", plan: "pro_trial", trial_ends_at: at(2 * DAY) });
  const ended = row({ email: "ended@example.com", plan: "pro_trial", trial_ends_at: at(-DAY) });
  const paid = row({ email: "paid@example.com", plan: "pro", subscription_status: "active" });
  const legacy = row({ email: "legacy@example.com", plan: "pro", subscription_status: "trialing", trial_ends_at: at(DAY) });
  const free = row({ email: "free@example.com" });
  const all = [live, ended, paid, legacy, free];
  const pick = (f: Partial<typeof none>) => all.filter((r) => matchesTeacherFilter(r, { ...none, ...f }, NOW)).map((r) => r.email);

  test("no filters keeps everyone", () => {
    expect(pick({})).toHaveLength(5);
  });

  test("Trial live finds the 10 day trial and the legacy trialing row, not the ended one", () => {
    expect(pick({ status: "trial_live" })).toEqual(["live@example.com", "legacy@example.com"]);
  });

  test("Trial ended finds only the expired pro_trial", () => {
    expect(pick({ status: "trial_ended" })).toEqual(["ended@example.com"]);
  });

  test("the old 'trialing' status value no longer matches the 10 day trial", () => {
    expect(pick({ status: "trialing" })).toEqual(["legacy@example.com"]);
  });

  test("Pro trial plan filter matches pro_trial exactly, live and ended", () => {
    expect(pick({ plan: "pro_trial" })).toEqual(["live@example.com", "ended@example.com"]);
  });

  test("the Pro plan filter does not pull in pro_trial", () => {
    expect(pick({ plan: "pro" })).toEqual(["paid@example.com", "legacy@example.com"]);
  });

  test("the Free plan filter still matches a null plan", () => {
    const nullPlan = row({ email: "null@example.com", plan: null });
    expect(matchesTeacherFilter(nullPlan, { ...none, plan: "free" }, NOW)).toBe(true);
  });

  test("other statuses still work", () => {
    expect(pick({ status: "active" })).toEqual(["paid@example.com"]);
    const s = row({ email: "s@example.com", suspended_at: at(-DAY) });
    expect(matchesTeacherFilter(s, { ...none, status: "suspended" }, NOW)).toBe(true);
    expect(matchesTeacherFilter(free, { ...none, status: "suspended" }, NOW)).toBe(false);
  });

  test("search narrows within a trial filter", () => {
    expect(pick({ status: "trial_live", q: "LIVE@" })).toEqual(["live@example.com"]);
    expect(pick({ status: "trial_ended", q: "live@" })).toEqual([]);
  });

  test("school filters", () => {
    const sch = row({ email: "sch@example.com", school_id: "s1" });
    expect(matchesTeacherFilter(sch, { ...none, school: "s1" }, NOW)).toBe(true);
    expect(matchesTeacherFilter(sch, { ...none, school: "none" }, NOW)).toBe(false);
    expect(matchesTeacherFilter(free, { ...none, school: "none" }, NOW)).toBe(true);
    expect(matchesTeacherFilter(free, { ...none, school: "s1" }, NOW)).toBe(false);
  });
});

test.describe("displayPlan", () => {
  test("pro_trial reads as free, live or ended", () => {
    expect(displayPlan({ plan: "pro_trial" })).toBe("free");
  });
  test("every other plan passes through unchanged", () => {
    expect(displayPlan({ plan: "pro" })).toBe("pro");
    expect(displayPlan({ plan: "standard" })).toBe("standard");
  });
  test("a null plan reads as free, same as everywhere else", () => {
    expect(displayPlan({ plan: null })).toBe("free");
  });
});

test.describe("trialBadge", () => {
  test("4 days left", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(4 * DAY) }, NOW),
    ).toEqual({ state: "live", label: "Trialing, 4 days left" });
  });

  test("23h left reads as ending today, not 1 day left", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(23 * 60 * 60 * 1000) }, NOW),
    ).toEqual({ state: "live", label: "Trialing, ends today" });
  });

  test("exactly 24h left is '1 day left', not 'ends today'", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(DAY) }, NOW),
    ).toEqual({ state: "live", label: "Trialing, 1 day left" });
  });

  test("1 millisecond before the end still reads as ending today", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(1) }, NOW),
    ).toEqual({ state: "live", label: "Trialing, ends today" });
  });

  test("exactly at the end instant is Trial ended, not live", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(0) }, NOW),
    ).toEqual({ state: "ended", label: "Trial ended" });
  });

  test("ended pro_trial, and a lapsed trial already flipped to free, both read Trial ended", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: at(-DAY) }, NOW),
    ).toEqual({ state: "ended", label: "Trial ended" });
    expect(
      trialBadge({ plan: "free", subscription_status: null, trial_ends_at: at(-3 * DAY) }, NOW),
    ).toEqual({ state: "ended", label: "Trial ended" });
  });

  test("legacy trialing with a future end gets a days-left label too", () => {
    expect(
      trialBadge({ plan: "pro", subscription_status: "trialing", trial_ends_at: at(2 * DAY) }, NOW),
    ).toEqual({ state: "live", label: "Trialing, 2 days left" });
  });

  test("legacy trialing with no known end just reads Trialing", () => {
    expect(
      trialBadge({ plan: "standard", subscription_status: "trialing", trial_ends_at: null }, NOW),
    ).toEqual({ state: "live", label: "Trialing" });
  });

  test("a pro_trial with no end date is ended (matches my_resources()), never live", () => {
    expect(
      trialBadge({ plan: "pro_trial", subscription_status: null, trial_ends_at: null }, NOW),
    ).toEqual({ state: "ended", label: "Trial ended" });
  });

  test("no badge for a paying, free, canceled or converted account", () => {
    expect(trialBadge({ plan: "pro", subscription_status: "active", trial_ends_at: null }, NOW)).toBeNull();
    expect(trialBadge({ plan: "free", subscription_status: null, trial_ends_at: null }, NOW)).toBeNull();
    expect(trialBadge({ plan: "pro", subscription_status: "canceled", trial_ends_at: at(DAY) }, NOW)).toBeNull();
    // Converted from trial to paid: plan pro, status active, the old trial
    // date is still sitting on the row. Must not resurrect a badge.
    expect(trialBadge({ plan: "pro", subscription_status: "active", trial_ends_at: at(DAY) }, NOW)).toBeNull();
  });
});

const trialRow = (over: Partial<TrialFields>): TrialFields => ({
  plan: "pro_trial",
  subscription_status: null,
  trial_ends_at: at(2 * DAY),
  ...over,
});

test.describe("trialStartedAt", () => {
  test("profiles.free_trial_started_at wins outright", () => {
    expect(
      trialStartedAt({
        row: trialRow({}),
        profileStartedAt: "2026-11-24T10:00:00.000Z",
        earliestEventAt: "2026-11-20T10:00:00.000Z",
      }),
    ).toEqual({ at: "2026-11-24T10:00:00.000Z", estimated: false });
  });

  test("falls back to the earliest trial_started event when the profile column is empty", () => {
    expect(
      trialStartedAt({
        row: trialRow({}),
        profileStartedAt: null,
        earliestEventAt: "2026-11-20T10:00:00.000Z",
      }),
    ).toEqual({ at: "2026-11-20T10:00:00.000Z", estimated: false });
  });

  test("falls back to trial_ends_at minus 10 days, marked estimated, for a pro_trial shape", () => {
    const row = trialRow({ trial_ends_at: at(4 * DAY) });
    const result = trialStartedAt({ row, profileStartedAt: null, earliestEventAt: null });
    expect(result?.estimated).toBe(true);
    expect(result?.at).toBe(new Date(new Date(at(4 * DAY)).getTime() - 10 * DAY).toISOString());
  });

  test("the estimate also applies to a lapsed trial already flipped to free", () => {
    const row = trialRow({ plan: "free", subscription_status: null, trial_ends_at: at(-3 * DAY) });
    const result = trialStartedAt({ row, profileStartedAt: null, earliestEventAt: null });
    expect(result?.estimated).toBe(true);
    expect(result?.at).toBe(new Date(new Date(at(-3 * DAY)).getTime() - 10 * DAY).toISOString());
  });

  test("a legacy Stripe trial with nothing recorded is null, not guessed from current_period_end", () => {
    const row = trialRow({ plan: "pro", subscription_status: "trialing", trial_ends_at: at(2 * DAY) });
    expect(trialStartedAt({ row, profileStartedAt: null, earliestEventAt: null })).toBeNull();
  });

  test("a pro_trial with no end date and nothing recorded is null (nothing to subtract from)", () => {
    const row = trialRow({ trial_ends_at: null });
    expect(trialStartedAt({ row, profileStartedAt: null, earliestEventAt: null })).toBeNull();
  });

  test("an account with no trial shape and nothing recorded is null", () => {
    const row = trialRow({ plan: "pro", subscription_status: "active", trial_ends_at: null });
    expect(trialStartedAt({ row, profileStartedAt: null, earliestEventAt: null })).toBeNull();
  });
});

test.describe("liveTrialStats", () => {
  const H = 60 * 60 * 1000;

  test("counts only live trials, both shapes", () => {
    const rows: TrialFields[] = [
      trialRow({ trial_ends_at: at(5 * DAY) }), // live pro_trial
      trialRow({ plan: "pro", subscription_status: "trialing", trial_ends_at: at(5 * DAY) }), // live legacy
      trialRow({ trial_ends_at: at(-DAY) }), // ended pro_trial
      trialRow({ plan: "pro", subscription_status: "active", trial_ends_at: null }), // not a trial
    ];
    expect(liveTrialStats(rows, NOW)).toEqual({ live: 2, endingSoon: 0 });
  });

  test("endingSoon is inclusive of exactly 48 hours left", () => {
    const rows: TrialFields[] = [trialRow({ trial_ends_at: at(48 * H) })];
    expect(liveTrialStats(rows, NOW)).toEqual({ live: 1, endingSoon: 1 });
  });

  test("48 hours and 1 millisecond left is not ending soon", () => {
    const rows: TrialFields[] = [trialRow({ trial_ends_at: at(48 * H + 1) })];
    expect(liveTrialStats(rows, NOW)).toEqual({ live: 1, endingSoon: 0 });
  });

  test("ended trials are never counted, even toward endingSoon", () => {
    const rows: TrialFields[] = [trialRow({ trial_ends_at: at(-1) })];
    expect(liveTrialStats(rows, NOW)).toEqual({ live: 0, endingSoon: 0 });
  });

  test("legacy trialing with no known end counts as live but never endingSoon", () => {
    const rows: TrialFields[] = [
      trialRow({ plan: "standard", subscription_status: "trialing", trial_ends_at: null }),
    ];
    expect(liveTrialStats(rows, NOW)).toEqual({ live: 1, endingSoon: 0 });
  });

  test("an empty list is zero, zero", () => {
    expect(liveTrialStats([], NOW)).toEqual({ live: 0, endingSoon: 0 });
  });
});
