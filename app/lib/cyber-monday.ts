/*
 * Cyber Monday 2026: 50% off the first year of every yearly plan.
 *
 * EVERY DATE AND FIGURE FOR THE OFFER COMES FROM HERE: the landing bar and
 * price cards, the dashboard card and sidebar nudge, the plan picker, checkout
 * and the monthly to yearly switch. Change `endsAt` and every one of them moves.
 *
 * HOW THE DISCOUNT IS APPLIED
 * Stripe holds a coupon (CYBERMONDAY-2026: 50%, duration once, the three plan
 * products, redeem_by the deadline) and a promotion code CYBERMONDAY on it
 * (expires at the deadline, minimum £40 so it is refused on any monthly price:
 * the dearest monthly is £13.99, the cheapest yearly £47.99).
 *
 *   Yearly checkout   the server applies the promotion code itself. The yearly
 *                     checkout has no code box on purpose (an ambassador code
 *                     typed there would take a first-month coupon off a whole
 *                     year), so nobody has to paste anything.
 *   Monthly checkout  untouched. The box is still there, and CYBERMONDAY typed
 *                     into it is refused by Stripe (the minimum amount).
 *   Switch to yearly  the COUPON, not the code: Stripe refuses a promotion code
 *                     with a minimum amount on a subscription update. The coupon
 *                     is chosen here by the server, so nothing in a request can
 *                     claim it.
 *
 * Measured in the Stripe sandbox on 2026-11-30: Stripe rounds the discount
 * half up, so the charge is the price halved and rounded DOWN to the penny
 * (£47.99 charges £23.99). A Pro monthly payer switching mid-month pays half
 * the year less the unused month (£35.99 - £7.99 = £28.00).
 *
 * Pure: no Stripe, no database. Safe on the landing page and in the browser.
 */

import { PLAN_CONFIG } from "@/app/lib/plan-config";

export const CYBER_MONDAY = {
  code: "CYBERMONDAY",
  couponId: "CYBERMONDAY-2026",
  percentOff: 50,
  // The midnight that ENDS Sunday 6 December, i.e. Monday 00:00. The UK is on
  // GMT in December, so this is also UTC.
  endsAt: "2026-12-07T00:00:00Z",
  campaign: "cyber-monday-2026",
} as const;

const ENDS_MS = Date.parse(CYBER_MONDAY.endsAt);
const ENDS_SEC = Math.floor(ENDS_MS / 1000);

export type CyberMondayPlan = "standard" | "pro" | "max";
type Interval = "month" | "year";

/** Whether the offer is running at `now`. An invalid date reads as over. */
export function cyberMondayActive(now: Date | number = Date.now()): boolean {
  const t = typeof now === "number" ? now : now.getTime();
  return Number.isFinite(t) && t < ENDS_MS;
}

/** The discounted charge in pence, as Stripe computes it: the discount is
 *  rounded half up, so the charge rounds down. */
export function cyberMondayPence(fullPence: number): number {
  return fullPence - Math.round((fullPence * CYBER_MONDAY.percentOff) / 100);
}

const toPence = (pounds: number) => Math.round(pounds * 100);

export interface CyberMondayFigures {
  /** The normal yearly price. */
  normal: number;
  /** The first year at the offer price. */
  now: number;
  /** `now` over twelve months, rounded down to the penny. */
  perMonth: number;
  /** The plan's monthly price. */
  monthly: number;
  /** Twelve monthly payments. */
  twelveMonthly: number;
  /** What the offer takes off the normal yearly price. */
  saveVsYear: number;
  /** What the offer year costs less than twelve monthly payments. */
  saveVsMonthly: number;
}

/** Every figure for a plan's offer year, in pounds. */
export function cyberMondayYearly(plan: CyberMondayPlan): CyberMondayFigures {
  const { monthly, yearly } = PLAN_CONFIG[plan];
  const normalP = toPence(yearly ?? 0);
  const nowP = cyberMondayPence(normalP);
  const twelveP = toPence(monthly) * 12;
  return {
    normal: normalP / 100,
    now: nowP / 100,
    perMonth: Math.floor(nowP / 12) / 100,
    monthly: toPence(monthly) / 100,
    twelveMonthly: twelveP / 100,
    saveVsYear: (normalP - nowP) / 100,
    saveVsMonthly: (twelveP - nowP) / 100,
  };
}

/** The best saving against paying monthly, as a whole percentage. */
export function cyberMondayMaxSavingPercent(): number {
  return Math.max(
    ...(["standard", "pro", "max"] as const).map((id) => {
      const f = cyberMondayYearly(id);
      return Math.round((1 - f.now / f.twelveMonthly) * 100);
    }),
  );
}

export type CyberMondayAudience = "buyer" | "monthly" | "annual" | "none";

/**
 * Who is looking, and which plan to put in front of them.
 *
 *   buyer    no live subscription (no plan, a trial, lapsed, or a comped
 *            ambassador/review trial): pitched a year of Pro.
 *   monthly  a live monthly subscriber: pitched their own plan, yearly. The
 *            strongest pitch, because the saving is real and immediate.
 *   annual   already yearly: never sold what they have.
 *   none     a school account, or a subscription that is ending (the switch
 *            refuses those, so there is nothing to offer).
 */
export function cyberMondayAudience(input: {
  plan: string;
  hasSubscription: boolean;
  interval: Interval;
  ending: boolean;
  /** An ambassador's free year or a no-card review trial: not bought. */
  comped: boolean;
}): { audience: CyberMondayAudience; plan: CyberMondayPlan } {
  if (input.plan === "school") return { audience: "none", plan: "pro" };
  const own: CyberMondayPlan | null =
    input.plan === "standard" || input.plan === "pro" || input.plan === "max" ? input.plan : null;
  if (!input.hasSubscription || input.comped || !own) return { audience: "buyer", plan: "pro" };
  if (input.ending) return { audience: "none", plan: own };
  return { audience: input.interval === "year" ? "annual" : "monthly", plan: own };
}

/** Whether a checkout at this interval gets the offer applied by the server. */
export function cyberMondayCheckoutApplies(interval: Interval, now: Date | number = Date.now()): boolean {
  return interval === "year" && cyberMondayActive(now);
}

/**
 * A Checkout Session's `expires_at`, so a session left open closes with the
 * offer. Stripe allows 30 minutes to 24 hours; more than a day out, its own
 * default is left alone (null).
 */
export function cyberMondaySessionExpiry(nowSec: number): number | null {
  if (ENDS_SEC >= nowSec + 24 * 3600) return null;
  return Math.max(ENDS_SEC, nowSec + 31 * 60);
}

/** The coupon a billing switch attaches: on the way to yearly, in the window. */
export function cyberMondaySwitchCoupon(to: Interval, now: Date | number = Date.now()): string | null {
  return to === "year" && cyberMondayActive(now) ? CYBER_MONDAY.couponId : null;
}

/** Pounds to the penny, for copy: "£35.99". */
export function cmGbp(amount: number): string {
  return `£${amount.toFixed(2)}`;
}
