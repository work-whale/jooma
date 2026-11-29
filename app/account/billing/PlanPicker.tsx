"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import PlanCard, { PlanCardGrid, type PlanCardAction } from "@/app/components/plans/PlanCard";
import BillingToggle from "@/app/components/plans/BillingToggle";
import {
  maxYearlySavingPercent,
  planCardCta,
  planCardName,
  planCardPricing,
  planChargeLine,
  planFeatures,
} from "@/app/lib/plan-copy";
import { DEFAULT_INTERVAL, PLANS, type BillingInterval, type PlanId } from "@/app/lib/plans";
import type { Discount } from "@/app/lib/ambassador-discount";
import { TRIAL_OFFER_DISCOUNT, betterFirstMonthDiscount } from "@/app/lib/trial-offer";
import OfferCountdown from "@/app/components/v2/OfferCountdown";
import offerStyles from "@/app/components/v2/TrialOffer.module.css";
import DowngradeButton from "./DowngradeButton";
import UpgradeButton from "./UpgradeButton";
import CancelDowngradeButton from "./CancelDowngradeButton";
import BillingChangePanel from "./BillingChangePanel";
import { pickerDiffLine } from "@/app/lib/pricing-view";
import { CYBER_MONDAY, cyberMondayMaxSavingPercent } from "@/app/lib/cyber-monday";
import type { AccountPlan } from "@/app/lib/plan-config";

/*
 * Every plan a teacher can be on, and the way to get to each one.
 *
 * WHY ALL OF THEM, ALWAYS
 * This used to render only for people with NO subscription, and only the plans
 * above them — so a subscriber saw a single "Upgrade" button and a Max
 * subscriber saw nothing at all. Moving down was invisible: the only route off
 * Max was the red Cancel button, which reads as quitting rather than switching.
 * Showing the full ladder with the current rung marked makes every move
 * available in the same place, in both directions.
 *
 * The figures are derived — PLANS for the price, planCredits() via
 * planFeatures() for the allowance — so a card cannot advertise something the
 * ceiling will not honour. See the note above PENCE_PER_CREDIT in lib/plans.ts.
 *
 * The ACTIONS are all existing components. This decides which one belongs on
 * which card; each still owns its own confirmation and its own request.
 */

/** The plan most people should buy. Carries the badge, and the purple card. */
const FEATURED: PlanId = "pro";

export default function PlanPicker({
  /** Plans to show, cheapest first. */
  plans,
  /** The plan they are on. "free" means none. */
  current,
  /** Whether they have a live Stripe subscription to change, as opposed to
   *  needing a fresh checkout. A lapsed subscriber has a customer and an old
   *  subscription id but nothing live, and must go through checkout. */
  hasSubscription = false,
  /** Whether a checkout takes the first payment today, which every one does
   *  except an ambassador's during their free year. Adds the amount to each card,
   *  so nobody reaches Stripe not knowing. */
  chargesToday = false,
  /** On a free trial with no card. Choosing a plan ends it, which they are told
   *  above the cards. */
  onFreeTrial = false,
  /** A scheduled downgrade, read back from Stripe by the server. */
  pendingPlan = null,
  /** The interval that scheduled change bills at, when it moves interval too. */
  pendingInterval = null,
  /** When that scheduled change takes effect, already formatted. */
  pendingAt = null,
  /** The subscription is cancelling or has ended. Plan changes are hidden:
   *  renewing comes first, and swapping a plan that is about to stop would
   *  charge for something disappearing. */
  locked = false,
  /** The interval their live subscription bills at, read from Stripe. The
   *  toggle opens on it for a subscriber, so the cards first show what they
   *  pay now; flipping it shows, and offers, the other interval. */
  subscriptionInterval = "month",
  /** They have claimed an ambassador code that is still unused. It discounts
   *  monthly checkouts only, which the picker says when Yearly is chosen. */
  hasUnusedCode = false,
  /** What that code takes off the first monthly payment. The cards that go to
   *  checkout show the first payment with the full price struck beside it. */
  codeDiscount = null,
  /** When the end-of-trial offer runs out, while it is open (read on the
   *  server). Monthly checkouts get 50% off the first month; the cards show it
   *  and a banner counts down. Checkout re-checks it, so this is display only. */
  trialOfferEndsAt = null,
  /** Jooma 4.5: the plan in force (Free, the trial or a paid plan), for the
   *  one-line diff. Null before the plans engine migration. */
  accountPlan = null,
  /** Jooma 4.5: the card to open selected (?plan=). Pro by default. */
  initialPlan = null,
  /** Jooma 4.5: the interval to open on (?interval=). Monthly by default. */
  initialInterval = null,
  /** Jooma 4.5 Step 7: the prompt that opened the picker (?from=). */
  sourcePrompt = null,
  /** Cyber Monday 2026 is running (checked on the server): yearly cards that
   *  checkout or the switch will discount show the half price first year. */
  cyberMonday = false,
}: {
  plans: PlanId[];
  current: PlanId;
  hasSubscription?: boolean;
  chargesToday?: boolean;
  onFreeTrial?: boolean;
  pendingPlan?: PlanId | null;
  pendingInterval?: BillingInterval | null;
  pendingAt?: string | null;
  locked?: boolean;
  subscriptionInterval?: BillingInterval;
  hasUnusedCode?: boolean;
  codeDiscount?: Discount | null;
  trialOfferEndsAt?: string | null;
  accountPlan?: AccountPlan | null;
  initialPlan?: PlanId | null;
  initialInterval?: BillingInterval | null;
  sourcePrompt?: string | null;
  cyberMonday?: boolean;
}) {
  /*
   * Jooma 4.5 picker (spec Step 4): with no subscription to change, the cards
   * are a choice, Pro selected, and one Continue opens Checkout. A subscriber
   * keeps the per-card switch and its confirmation panel, because moving a
   * live plan needs those consequences spelled out.
   */
  const selecting = accountPlan !== null && !hasSubscription;
  const [selected, setSelected] = useState<PlanId>(
    initialPlan && plans.includes(initialPlan) ? initialPlan : plans.includes("pro") ? "pro" : plans[0],
  );
  /** Open until the countdown reaches zero on this page, then the cards go
   *  back to full price without a reload. */
  const [offerOpen, setOfferOpen] = useState(Boolean(trialOfferEndsAt));
  const closeOffer = useCallback(() => setOfferOpen(false), []);
  const [pending, setPending] = useState<PlanId | null>(null);
  /**
   * The interval the cards show and act at.
   *
   * A subscriber opens on the interval they pay now, so the first thing they
   * see is their own price, marked as theirs. Someone with a code waiting opens
   * on Monthly, where the code takes money off the first payment. Anyone else
   * opens on DEFAULT_INTERVAL (Monthly), as on the landing page. The page keys
   * this component on the code, so applying one remounts it on Monthly.
   */
  const [interval, setIntervalChoice] = useState<BillingInterval>(
    hasSubscription
      ? // A link that names the interval wins (the Cyber Monday card sends a
        // monthly subscriber to ?interval=year, the switch they came for).
        (initialInterval ?? subscriptionInterval)
      : hasUnusedCode
        ? "month"
        : (initialInterval ?? DEFAULT_INTERVAL),
  );
  /** True when the cards show the interval a subscriber is NOT billed at, so
   *  every card there, their own plan's included, is a billing change. */
  const otherInterval = hasSubscription && interval !== subscriptionInterval;
  const [error, setError] = useState<string | null>(null);
  /** The plan whose confirmation panel is open, below the grid. */
  const [changing, setChanging] = useState<PlanId | null>(null);

  /** Flipping the toggle closes any open confirmation: it was for a price the
   *  cards no longer show. */
  function chooseInterval(next: BillingInterval) {
    setIntervalChoice(next);
    setChanging(null);
  }

  /** The discount a checkout would apply to this card. With both the
   *  end-of-trial offer and a claimed code, whichever saves more on this plan,
   *  the same rule /api/stripe/checkout applies. Only monthly is discounted by
   *  the offer, and planCardPricing ignores a discount on yearly. */
  const discountFor = (id: PlanId): Discount | null => {
    if (hasSubscription || moveFor(id) !== "buy") return null;
    const code = hasUnusedCode ? codeDiscount : null;
    const offer = offerOpen && interval === "month";
    const fullPence = Math.round((PLANS[id].priceMonthly ?? 0) * 100);
    const pick = betterFirstMonthDiscount(fullPence, offer, code);
    return pick === "offer" ? TRIAL_OFFER_DISCOUNT : pick === "code" ? code : null;
  };

  /**
   * Whether this card's yearly price gets Cyber Monday's 50% off.
   *
   * A purchase (checkout applies it) or a monthly subscriber's switch to
   * yearly that happens NOW (the switch applies it). A switch to a cheaper
   * plan waits for renewal, after the offer, and a move between yearly plans
   * goes through the upgrade route, so neither shows it.
   */
  const cyberMondayFor = (id: PlanId): boolean => {
    if (!cyberMonday || interval !== "year") return false;
    const move = moveFor(id);
    if (move === "buy") return true;
    return (
      move === "billing" &&
      subscriptionInterval === "month" &&
      (PLANS[id].priceMonthly ?? 0) >= (PLANS[current].priceMonthly ?? 0)
    );
  };

  /** The card for the plan AND interval they already have. */
  const isCurrentCard = (id: PlanId) => id === current && !otherInterval;

  async function subscribe(plan: PlanId) {
    setPending(plan);
    setError(null);
    try {
      // Checkout, not the upgrade route: this path is for teachers with no
      // subscription to swap. Someone who already subscribes gets the
      // Upgrade/Downgrade buttons instead, which change the subscription they
      // have rather than starting a second one.
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sourcePrompt ? { plan, interval, sourcePrompt } : { plan, interval }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (data.url) {
        // assign(), not `location.href =`: a full navigation to Stripe's domain
        // either way, but the React compiler reads the property write as
        // mutating a value from outside the component.
        window.location.assign(data.url);
        return;
      }
      setError(data.error ?? "Could not start checkout.");
    } catch {
      setError("Network error. Please try again.");
    }
    // Only reached if checkout did not open, so the button can be retried.
    setPending(null);
  }

  /**
   * Which plan move a card offers, if any.
   *
   * Kept separate from rendering because a change is CONFIRMED below the grid
   * rather than inside the card: the confirmation panel carries a list of
   * consequences and a pair of buttons, and a card column is roughly 200px
   * wide, which wraps that to two or three words a line. The card starts the
   * move; the panel underneath explains it with room to be read.
   */
  function moveFor(id: PlanId): "buy" | "up" | "down" | "billing" | null {
    if (isCurrentCard(id)) return null;
    // A change is already scheduled. Offering a second one would stack
    // conflicting schedules, so every other card goes quiet until it is either
    // cancelled or lands.
    if (pendingPlan) return null;
    // Cancelling or ended: renewing comes first. Matches the gate the Overview
    // card applies to its own buttons.
    if (locked) return null;

    // No subscription to change — this is a purchase, not a swap.
    if (!hasSubscription) return "buy";

    // The other interval: a billing change, with a plan change if this is not
    // their plan. /api/stripe/switch-interval decides when it happens.
    if (otherInterval) return "billing";

    return (PLANS[id].priceMonthly ?? 0) > (PLANS[current].priceMonthly ?? 0)
      ? "up"
      : "down";
  }

  function actionFor(id: PlanId): PlanCardAction {
    if (isCurrentCard(id)) return { kind: "current" };

    const move = moveFor(id);
    if (!move) return { kind: "none" };

    if (move === "buy" && selecting) {
      return {
        kind: "button",
        label: selected === id ? "Selected" : `Choose ${planCardName(id)}`,
        onClick: () => setSelected(id),
        disabled: pending !== null,
      };
    }

    if (move === "buy") {
      return {
        kind: "button",
        label: pending === id ? "Starting checkout…" : planCardCta(id),
        onClick: () => subscribe(id),
        disabled: pending !== null,
      };
    }

    // Opens the confirmation panel below the grid. Selecting the card a second
    // time closes it again, so the button is a toggle rather than a dead end.
    return {
      kind: "button",
      // Their own plan at the other interval names the interval, since the
      // plan is not what changes.
      label:
        move === "billing" && id === current
          ? `Switch to ${interval === "year" ? "yearly" : "monthly"}`
          : `Switch to ${planCardName(id)}`,
      onClick: () => setChanging(changing === id ? null : id),
      disabled: false,
    };
  }

  return (
    <div className="mt-5">
      <p className="text-sm font-semibold mb-3" style={{ color: "var(--j-ink)" }}>
        {/* "Choose" for someone with nothing yet; "Change" once there is a
            subscription to move, in either direction. */}
        {hasSubscription ? "Change your plan" : "Choose your plan"}
      </p>

      <BillingToggle
        value={interval}
        onChange={chooseInterval}
        savePercent={cyberMonday ? cyberMondayMaxSavingPercent() : maxYearlySavingPercent(plans)}
      />

      {cyberMonday && (!hasSubscription || subscriptionInterval === "month") && (
        <p
          role="status"
          data-testid="cm-picker-note"
          className="rounded-xl px-4 py-3 mb-3 text-sm font-medium"
          style={{ backgroundColor: "var(--j-chrome)", color: "#fff" }}
        >
          <b>Cyber Monday: {CYBER_MONDAY.percentOff}% off your first year on yearly plans.</b>{" "}
          {interval === "year" ? (
            <span style={{ color: "var(--j-lilac)" }}>Applied for you, no code needed. Ends Sunday at midnight.</span>
          ) : (
            <button
              type="button"
              onClick={() => chooseInterval("year")}
              className="underline font-bold"
              style={{ color: "var(--j-lilac)" }}
            >
              See yearly prices
            </button>
          )}
        </p>
      )}

      {onFreeTrial && (
        <p
          role="status"
          data-testid="charge-notice"
          className="rounded-xl px-4 py-3 mb-3 text-sm font-medium"
          style={{ backgroundColor: "var(--j-tint)", color: "var(--j-deep)" }}
        >
          Your subscription starts today and you will be charged now. This ends your free trial.
        </p>
      )}

      {offerOpen && trialOfferEndsAt && !hasSubscription && (
        <div className={offerStyles.banner} data-testid="trial-offer-banner">
          <div>
            <p className={offerStyles.bannerKicker}>Your free trial has ended</p>
            <p className={offerStyles.bannerTitle}>50% off your first month</p>
            <p className={offerStyles.bannerSub}>
              {interval === "year"
                ? "The offer is for monthly plans. Switch to Monthly to use it."
                : "Already applied at checkout, no code needed. Then the usual monthly price."}
            </p>
            {!hasUnusedCode && (
              <p className={offerStyles.bannerSub}>
                Got a code from an ambassador?{" "}
                <a href="#ambassador-code" className={offerStyles.bannerLink}>
                  Add it below
                </a>{" "}
                so they are credited.
              </p>
            )}
          </div>
          <OfferCountdown endsAt={trialOfferEndsAt} onExpire={closeOffer} />
        </div>
      )}

      {!hasSubscription && hasUnusedCode && !offerOpen && interval === "year" && (
        <p className="text-sm mb-3 text-center" style={{ color: "var(--j-faint)" }}>
          Your code applies to monthly plans.
        </p>
      )}

      <PlanCardGrid columns={plans.length}>
        {plans.map((id) => {
          const isCurrent = isCurrentCard(id);
          const isPending = pendingPlan === id;
          // Named only when the scheduled change moves interval as well.
          const pendingBilled =
            pendingInterval && pendingInterval !== subscriptionInterval
              ? `, billed ${pendingInterval === "year" ? "yearly" : "monthly"}`
              : "";

          // Only the two cards involved in a scheduled change say anything.
          const footer =
            isPending && pendingAt ? (
              <>
                Starts on {pendingAt}
                {pendingBilled}. <CancelDowngradeButton keeping={current} />
              </>
            ) : isCurrent && pendingPlan && pendingAt ? (
              <>Yours until {pendingAt}.</>
            ) : chargesToday && moveFor(id) === "buy" ? (
              planChargeLine(id, interval, discountFor(id), { cyberMonday: cyberMondayFor(id) })
            ) : null;

          return (
            <PlanCard
              key={id}
              name={planCardName(id)}
              {...planCardPricing(id, interval, discountFor(id), { cyberMonday: cyberMondayFor(id) })}
              features={planFeatures(id)}
              featured={id === FEATURED}
              badge={id === FEATURED ? (accountPlan !== null ? "Recommended" : "Most popular") : undefined}
              current={isCurrent || (selecting && selected === id && moveFor(id) === "buy")}
              action={actionFor(id)}
              footer={footer}
            />
          );
        })}
      </PlanCardGrid>

      {/* Jooma 4.5: what changes, and the one Continue. */}
      {selecting && moveFor(selected) === "buy" && (
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3" data-testid="picker-continue">
          <p className="text-sm flex-1" style={{ color: "var(--j-body)" }} data-testid="picker-diff">
            {pickerDiffLine(accountPlan, selected as "standard" | "pro" | "max")}
          </p>
          <button
            type="button"
            onClick={() => void subscribe(selected)}
            disabled={pending !== null}
            className="rounded-full px-7 py-3 text-sm font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: "var(--j-res)" }}
          >
            {pending ? "Starting checkout…" : `Continue with ${planCardName(selected)}`}
          </button>
        </div>
      )}

      {/* The confirmation, full width beneath the cards rather than inside the
          one that was clicked. It carries a list of consequences and a pair of
          buttons, and a card column is far too narrow to read that in. */}
      {changing && (
        <div className="mt-4">
          {moveFor(changing) === "billing" ? (
            <BillingChangePanel
              key={`${changing}-${interval}`}
              fromPlan={current}
              toPlan={changing}
              to={interval}
              onClose={() => setChanging(null)}
            />
          ) : moveFor(changing) === "up" ? (
            <UpgradeButton
              to={changing}
              interval={interval}
              onClose={() => setChanging(null)}
            />
          ) : (
            <DowngradeButton
              from={current}
              to={changing}
              interval={interval}
              onClose={() => setChanging(null)}
            />
          )}
        </div>
      )}

      {error && (
        <p className="text-sm mt-3" role="alert" style={{ color: "#c2342b" }}>
          {error}
        </p>
      )}

      {/* Schools are sold hands-on, not self-serve: there is no seat model on
          profiles to bill against, so this is an enquiry, not a card. */}
      <p className="text-sm mt-4" style={{ color: "var(--j-faint)" }}>
        Running a whole school?{" "}
        {/* Already signed in, so this goes to the in-app form rather than the
            public page: the name and email prefill from their profile. */}
        <Link
          href="/help?tab=school"
          className="font-semibold underline transition-opacity hover:opacity-70"
          style={{ color: "var(--j-purple)" }}
        >
          Talk to us
        </Link>{" "}
        about school pricing.
      </p>
    </div>
  );
}
