// ── Plan copy — what a teacher READS about a plan ────────────────────────────
//
// plans.ts owns what a plan IS (prices, limits, ceilings). This owns how those
// facts are worded on a card. The split matters: the same plan is sold on the
// landing page, offered again on /welcome, and shown a third time in the
// profile's subscription section. Those three surfaces used to carry three
// separate copies of the same list, and they drifted — /welcome still had
// "£7.99" typed as a string, so a price change in Stripe would have left it
// advertising the old figure.
//
// Everything here is DERIVED from PLANS and planCredits() wherever a number is
// involved, so a card can never quote an allowance the guard will not honour.
// See the note above PENCE_PER_CREDIT in plans.ts.

import {
  PLANS,
  TRIAL_DAYS,
  planCredits,
  type BillingInterval,
  type PlanId,
  type PlanLimits,
} from "./plans";
import { discountedPence, type Discount } from "./ambassador-discount";
import { CYBER_MONDAY, cyberMondayYearly, type CyberMondayPlan } from "@/app/lib/cyber-monday";
import { PLAN_CONFIG } from "./plan-config";

const isOfferPlan = (plan: PlanId): plan is CyberMondayPlan =>
  plan === "standard" || plan === "pro" || plan === "max";

/** The short name on a card. PLANS holds "Pro Teacher" / "Standard Teacher",
 *  which is right for an admin console and too long for a pricing card. "free"
 *  is the locked state of an account with no subscription, never a card for
 *  sale, so it reads as what it is. */
const CARD_NAME: Record<PlanId, string> = {
  free: "No plan",
  standard: "Standard",
  pro: "Pro",
  max: "Max",
  school: "Schools",
};

/** What sits under the price. */
const CARD_PER: Record<PlanId, string> = {
  free: "",
  standard: "a month",
  pro: "a month",
  max: "a month",
  school: "Priced by size",
};

/** Button label. The card heading already names the plan, so "Choose Pro
 *  Teacher" says it twice. */
const CARD_CTA: Record<PlanId, string> = {
  free: "",
  standard: "Choose Standard",
  pro: "Go Pro",
  max: "Choose Max",
  school: "Talk to us",
};

/**
 * The selling points BEYOND the headline allowance, in card order.
 *
 * The allowance line itself is prepended by planFeatures() from planCredits(),
 * so it is never typed here. These are the qualitative claims, which have no
 * machine-readable source — `watermark: false` is a fact, "Clean exports, no
 * watermark" is a sentence, and only the second one belongs on a card.
 */
const HIGHLIGHTS: Record<PlanId, string[]> = {
  free: [],
  // Jooma 4.5 red notes: Standard exports are clean too, the product word is
  // "the Jooma mark", and Max's "Priority building" was never built.
  standard: ["All 35 tools", "Full curriculum alignment", "Clean exports, no Jooma mark", "Top up any time"],
  pro: [
    "Generated pictures",
    "Full curriculum alignment",
    "Clean exports, no Jooma mark",
    "Refining is always free",
    "Top up any time",
  ],
  max: ["Everything in Pro"],
  school: [
    "Resources pooled across staff",
    "Admin dashboard and usage",
    "One invoice, one renewal",
  ],
};

export function planCardName(plan: PlanId): string {
  return CARD_NAME[plan];
}

/** "a month", or "a year" for a plan that can be bought yearly. */
export function planCardPer(plan: PlanId, interval: BillingInterval = "month"): string {
  if (interval === "year" && PLANS[plan].priceYearly) return "a year";
  return CARD_PER[plan];
}

export function planCardCta(plan: PlanId): string {
  return CARD_CTA[plan];
}

/** The button label for a visitor, who signs up to get the free trial. The plan
 *  name is on the card already. */
export const TRIAL_CTA = "Start free trial";

/**
 * The line that explains the trial on a plan's card for someone who has not
 * signed up: "10 days of Pro free, no card needed. £4.99 a month if you subscribe".
 * Jooma 4.5: the trial is always Pro, whichever card it sits on.
 * Derived from PLANS and TRIAL_DAYS so it can never quote a price Checkout will
 * not charge. Null for a plan with no self-serve price.
 */
export function planTrialLine(
  plan: PlanId,
  interval: BillingInterval = "month",
): string | null {
  const yearly = interval === "year" ? PLANS[plan].priceYearly : null;
  const price = yearly ?? PLANS[plan].priceMonthly;
  if (!price) return null;
  const per = yearly ? "a year" : "a month";
  return `${TRIAL_DAYS} days of Pro free, no card needed. ${gbp(price)} ${per} if you subscribe`;
}

/**
 * What choosing this card costs today, for someone signed in: "You will be
 * charged £4.99 today, then £4.99 a month". Every checkout charges at once, and
 * someone on the free trial may not be expecting that, so the card says so
 * before they reach Stripe. Null for a plan with no self-serve price.
 */
export function planChargeLine(
  plan: PlanId,
  interval: BillingInterval = "month",
  discount?: Discount | null,
  opts: { cyberMonday?: boolean } = {},
): string | null {
  const yearly = interval === "year" ? PLANS[plan].priceYearly : null;
  if (yearly && opts.cyberMonday && isOfferPlan(plan)) {
    return `You will be charged ${gbp(cyberMondayYearly(plan).now)} today, then ${gbp(yearly)} a year`;
  }
  if (yearly) return `You will be charged ${gbp(yearly)} today, then ${gbp(yearly)} a year`;
  const price = PLANS[plan].priceMonthly;
  if (!price) return null;
  const first = discount ? firstMonthPrice(plan, discount) : null;
  return `You will be charged ${gbp(first ?? price)} today, then ${gbp(price)} a month`;
}

/**
 * The first monthly payment with an ambassador code, in pounds, rounded the
 * way Stripe rounds it (discountedPence). Null when the code takes nothing off
 * or the plan has no monthly price.
 */
export function firstMonthPrice(plan: PlanId, discount: Discount): number | null {
  const price = PLANS[plan].priceMonthly;
  if (!price) return null;
  const full = Math.round(price * 100);
  const first = discountedPence(full, discount);
  return first < full ? first / 100 : null;
}

/**
 * The price as displayed, including the currency.
 *
 * School has no `priceMonthly` (seats are not modelled), so it reads as an
 * enquiry rather than a number — quoting a per teacher figure would be selling
 * something that cannot yet be bought.
 */
export function planCardPrice(plan: PlanId, interval: BillingInterval = "month"): string {
  const yearly = interval === "year" ? PLANS[plan].priceYearly : null;
  if (yearly) return gbp(yearly);
  const price = PLANS[plan].priceMonthly;
  if (price === null) return "Talk to us";
  if (price === 0) return "£0";
  return gbp(price);
}

// ── Yearly: the struck price, the monthly equivalent, the saving ─────────────
//
// A yearly card shows three things beside the price: what twelve monthly
// payments would have cost, struck through; what the yearly price works out at
// each month; and the saving as a percentage. All three are DERIVED from
// priceMonthly and priceYearly, so changing either figure in PLANS moves every
// one of them, and none can claim a saving Stripe does not give.

/** Pounds, always to the penny: "£4.00", never "£4". */
function gbp(amount: number): string {
  return `£${amount.toFixed(2)}`;
}

/** Round to the penny. 4.99 * 12 is 59.879999… in binary floating point. */
function pence(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/** Twelve monthly payments, the figure the yearly price is compared against.
 *  Null for a plan with no yearly price. */
function twelveMonths(plan: PlanId): number | null {
  const { priceMonthly, priceYearly } = PLANS[plan];
  if (!priceMonthly || !priceYearly) return null;
  return pence(priceMonthly * 12);
}

/** The struck-through price on a yearly card, e.g. "£59.88" for Standard. */
export function planWasPrice(plan: PlanId): string | null {
  const full = twelveMonths(plan);
  return full === null ? null : gbp(full);
}

/** What the yearly price works out at each month, e.g. "£3.99" for Standard.
 *  Rounded down to the penny, so £47.99 a year reads as £3.99 rather than
 *  £4.00, matching the .99 of every other price on the page. */
export function planYearlyPerMonth(plan: PlanId): string | null {
  const yearly = PLANS[plan].priceYearly;
  // The epsilon keeps an exact penny figure (e.g. £48.00 / 12) from flooring a
  // penny low on floating point noise.
  return yearly ? gbp(Math.floor((yearly * 100) / 12 + 1e-9) / 100) : null;
}

/** The line under a yearly price: "Just £3.99 a month, billed yearly". */
export function planYearlyNote(plan: PlanId): string | null {
  const perMonth = planYearlyPerMonth(plan);
  return perMonth ? `Just ${perMonth} a month, billed yearly` : null;
}

/** The saving against paying monthly, as a whole percentage: Standard 20. */
export function yearlySavingPercent(plan: PlanId): number | null {
  const full = twelveMonths(plan);
  const yearly = PLANS[plan].priceYearly;
  if (full === null || !yearly) return null;
  return Math.round((1 - yearly / full) * 100);
}

/** What a year costs less than twelve monthly payments: "£23.89" for Pro. For
 *  the "Switch to yearly and save" button, where pounds land harder than a
 *  percentage. */
export function planYearlySavingAmount(plan: PlanId): string | null {
  const full = twelveMonths(plan);
  const yearly = PLANS[plan].priceYearly;
  if (full === null || !yearly) return null;
  return gbp(pence(full - yearly));
}

/** The pill beside a yearly price: "Save 20%". */
export function planYearlySaving(plan: PlanId): string | null {
  const percent = yearlySavingPercent(plan);
  return percent ? `Save ${percent}%` : null;
}

/** The best saving among the given plans, for the toggle: "Save up to 25%". */
export function maxYearlySavingPercent(plans: readonly PlanId[]): number {
  return Math.max(0, ...plans.map((id) => yearlySavingPercent(id) ?? 0));
}

/** The line under a yearly card's monthly figure: "£47.99 billed yearly". */
export function planYearlyBilledLine(plan: PlanId): string | null {
  const yearly = PLANS[plan].priceYearly;
  return yearly ? `${gbp(yearly)} billed yearly` : null;
}

/**
 * Everything a PlanCard needs to show a plan's price at an interval.
 *
 * Monthly carries no `was`, `saving` or `note`, so the card renders exactly as
 * it always has. Yearly leads with what it works out at each month, the
 * monthly plan's price struck through beside it, so the two intervals compare
 * like for like; the yearly total sits underneath. One helper so the landing
 * page, /welcome and the profile cannot each assemble a slightly different card.
 */
export function planCardPricing(
  plan: PlanId,
  interval: BillingInterval,
  discount?: Discount | null,
  opts: { cyberMonday?: boolean } = {},
): { price: string; per: string; was?: string; saving?: string; note?: string } {
  const monthly = { price: planCardPrice(plan), per: planCardPer(plan) };
  // Cyber Monday 2026: the first year at half price, applied at checkout or on
  // the switch by the server (app/lib/cyber-monday.ts).
  if (interval === "year" && opts.cyberMonday && isOfferPlan(plan)) {
    const cm = cyberMondayYearly(plan);
    return {
      price: gbp(cm.now),
      per: "for your first year",
      was: gbp(cm.normal),
      saving: `${CYBER_MONDAY.percentOff}% off`,
      note: `Then ${gbp(cm.normal)} a year`,
    };
  }
  // An ambassador code on monthly: the first payment, with the full price
  // struck beside it and what follows underneath. Yearly is left as it is:
  // the code's yearly value is a twelfth, and the yearly card already leads
  // with its own saving.
  const first = interval === "month" && discount ? firstMonthPrice(plan, discount) : null;
  if (first !== null) {
    return {
      price: gbp(first),
      per: "for your first month",
      was: monthly.price,
      note: `Then ${monthly.price} ${monthly.per}`,
    };
  }
  const perMonth = interval === "year" ? planYearlyPerMonth(plan) : null;
  if (!perMonth) return { price: planCardPrice(plan, interval), per: planCardPer(plan, interval) };
  return {
    price: perMonth,
    per: monthly.per,
    was: monthly.price,
    saving: planYearlySaving(plan) ?? undefined,
    note: planYearlyBilledLine(plan) ?? undefined,
  };
}

/**
 * The tick list for a plan's card: its allowance first, then its highlights.
 */
export function planFeatures(plan: PlanId): string[] {
  const lines: string[] = [];

  const credits = planCredits(plan);
  if (credits !== null) {
    lines.push(`${credits.toLocaleString("en-GB")} resources a month`);
  }

  return [...lines, ...HIGHLIGHTS[plan]];
}

// ── Losses: what moving DOWN actually costs them ─────────────────────────────

/** A limit worth naming when it gets worse, and how to say it. Order here is
 *  the order a teacher reads them in, so the biggest loss comes first. */
type LossRule = {
  /** Which limit to compare. */
  key: keyof PlanLimits;
  /** Build the sentence, given the two values. Return null for "not a real
   *  loss" — some transitions are technically a change but not a downgrade. */
  say: (from: PlanLimits, to: PlanLimits) => string | null;
};

/** Higher is better, so a drop is a loss. Handles `null` as unlimited. */
function fewer(
  from: number | null,
  to: number | null,
  say: (fromN: number, toN: number) => string,
  unlimitedLost: string,
): string | null {
  // Unlimited to capped is the biggest possible loss of this kind.
  if (from === null && to !== null) return unlimitedLost;
  if (from === null || to === null) return null;
  if (to >= from) return null;
  return say(from, to);
}

const LOSS_RULES: LossRule[] = [
  {
    key: "aiImageSlideshows",
    say: (from, to) =>
      fewer(
        from.aiImageSlideshows,
        to.aiImageSlideshows,
        (f, t) =>
          t === 0
            ? `Image slideshows are not included, you have ${f} a month now`
            : `${t} image slideshows a month instead of ${f}`,
        "Image slideshows become capped",
      ),
  },
  {
    key: "monthlyGenerations",
    say: (from, to) =>
      fewer(
        from.monthlyGenerations,
        to.monthlyGenerations,
        (f, t) => `${t} resources a month instead of ${f}`,
        "Resources a month become capped",
      ),
  },
  {
    key: "dailyGenerations",
    say: (from, to) =>
      fewer(
        from.dailyGenerations,
        to.dailyGenerations,
        (f, t) => `${t} resources a day instead of ${f}`,
        "Resources a day become capped",
      ),
  },
  {
    key: "watermark",
    // Gaining a watermark is the loss here, so the comparison is inverted.
    say: (from, to) => (!from.watermark && to.watermark ? "Exports carry a watermark again" : null),
  },
  {
    key: "assistant",
    say: (from, to) => (from.assistant && !to.assistant ? "No assistant" : null),
  },
  {
    key: "saveLibrary",
    say: (from, to) => (from.saveLibrary && !to.saveLibrary ? "No saved library" : null),
  },
  {
    key: "editableOutputs",
    say: (from, to) =>
      from.editableOutputs && !to.editableOutputs ? "Outputs can no longer be edited" : null,
  },
  {
    key: "curriculumAlignment",
    say: (from, to) =>
      from.curriculumAlignment === "full" && to.curriculumAlignment === "limited"
        ? "Limited curriculum alignment"
        : null,
  },
  {
    key: "prioritySupport",
    say: (from, to) =>
      from.prioritySupport && !to.prioritySupport ? "No priority support" : null,
  },
];

/**
 * What a teacher gives up moving from one plan to another, worst first.
 *
 * DERIVED from PLANS[].limits rather than written out, and that is the whole
 * point: this text is shown at the moment someone is deciding whether to leave,
 * so a stale hand-maintained list would either understate the loss (costing us
 * a save we could have made) or overstate it (telling them they will lose
 * something they keep, which they will notice and resent).
 *
 * Returns [] when nothing gets worse, so a caller can render the panel only
 * when there is something in it.
 *
 * The credit drop is prepended separately because it comes from the spend
 * ceiling rather than from PlanLimits — see AI_SPEND_CEILING_PENCE.
 */
export function planLosses(from: PlanId, to: PlanId, opts: { v45?: boolean } = {}): string[] {
  if (from === to) return [];

  // Jooma 4.5: leaving lands on Free, which is a real plan. Say what it is,
  // allowance first, from PLAN_CONFIG so it cannot drift from what Free gets.
  if (to === "free" && opts.v45 && from in PLAN_CONFIG) {
    const f = PLAN_CONFIG.free;
    const p = PLAN_CONFIG[from as keyof typeof PLAN_CONFIG];
    const lines = [`${f.resources} resources a week instead of ${p.resources.toLocaleString("en-GB")} a month`];
    if (p.pictures && !f.pictures) lines.push("Library photos instead of generated pictures");
    if (!p.exportMark && f.exportMark) lines.push("The Jooma mark on your exports");
    if (p.refinesPerWeek === null && f.refinesPerWeek !== null) lines.push(`${f.refinesPerWeek} refines a week`);
    return lines;
  }

  // Leaving every plan. Without a subscription nothing can be generated at all,
  // which makes every finer loss below beside the point, and listing "no
  // assistant" under "you can't create anything" would read as padding.
  if (to === "free") {
    return ["You won't be able to create new resources"];
  }

  const lines: string[] = [];

  // Resources first: it is the number they actually feel, every month.
  const fromCredits = planCredits(from);
  const toCredits = planCredits(to);
  if (fromCredits !== null && toCredits !== null && toCredits < fromCredits) {
    lines.push(
      `${(fromCredits - toCredits).toLocaleString("en-GB")} fewer resources a month, ` +
        `${fromCredits.toLocaleString("en-GB")} down to ${toCredits.toLocaleString("en-GB")}`,
    );
  }

  const fromLimits = PLANS[from].limits;
  const toLimits = PLANS[to].limits;

  for (const rule of LOSS_RULES) {
    const line = rule.say(fromLimits, toLimits);
    if (line) lines.push(line);
  }

  return lines;
}

/**
 * The trial line on the billing Overview when a discount is waiting on the
 * first payment: "Your free trial ends on 18 October 2026. First payment",
 * then "£4.99" struck, "£2.49", and " with FAMFAMB, then £4.99 a month."
 * Split into parts so the page can strike the full price. The amounts are
 * Stripe's own preview (subscriptionBilling), so the rounding is Stripe's.
 */
export function firstPaymentCopy(input: {
  renews: string;
  fullPence: number;
  nextPence: number;
  interval: BillingInterval;
  code?: string | null;
}): { lead: string; was: string; now: string; tail: string } {
  const full = gbp(input.fullPence / 100);
  const per = input.interval === "year" ? "a year" : "a month";
  return {
    lead: `Your free trial ends on ${input.renews}. First payment`,
    was: full,
    now: gbp(input.nextPence / 100),
    tail: `${input.code ? ` with ${input.code}` : ""}, then ${full} ${per}.`,
  };
}
