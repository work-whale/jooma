import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe, planForPriceId, isPaidPlanId } from "@/app/lib/stripe";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import { DEFAULT_PLAN, TOPUP_PENCE, type BillingInterval } from "@/app/lib/plans";
import { planInForce } from "@/app/lib/account-plan";
import { planAfterStripeEvent, planChangeKind } from "@/app/lib/billing-rules";
import { recordAppEvent } from "@/app/lib/app-events";
import { topUpGrant } from "@/app/lib/topups-v45";
import { topUpGrantToReverse } from "@/app/lib/refund-policy";
import type { AccountPlan } from "@/app/lib/plan-config";
import { commissionForInvoice, periodOf } from "@/app/lib/ambassador-commission";
import { discountsForInterval } from "@/app/lib/ambassador-discount";
import { adsConsented, isReportablePurchase, metaIdentity, metaNameForInvoice, sendMetaEvent, sendPurchase, sendStartTrialEvent } from "@/app/lib/meta-capi";
import { annualTrialEmailParams, isTrialInvoice, startsAnnualTrial, startsTrial } from "@/app/lib/trial";
import { sendTemplate } from "@/app/lib/email";
import { claimGuestWork } from "@/app/lib/claimGuestWork";
import { failureReasonFor, type DeclineLike } from "@/app/lib/billing/decline-reason";

// Stripe → app sync. This is the ONLY place a user's plan is upgraded/downgraded
// from payment state. It runs with the service-role key (no user session) and
// must verify the signature on the raw body, so the request is never trusted
// blindly. This route is exempted from auth in proxy.ts.

// Statuses of a subscription in good standing, used to decide whether a plan
// being set to end is worth logging (E13). `trialing` is a Stripe trial, which
// new checkouts only start for an ambassador's free year.
// WHICH PLAN TO STORE is decided by planAfterStripeEvent (billing-rules.ts):
// past_due keeps the plan while Stripe retries; canceled, unpaid and
// incomplete_expired move the account to Free.
const ACTIVE_STATUSES: ReadonlySet<Stripe.Subscription.Status> = new Set([
  "active",
  "trialing",
]);

function periodEnd(sub: Stripe.Subscription): string | null {
  // `current_period_end` lives on the subscription in older API versions and on
  // each item in newer ones — check both.
  const unix =
    (sub as unknown as { current_period_end?: number }).current_period_end ??
    sub.items.data[0]?.current_period_end ??
    null;
  return unix ? new Date(unix * 1000).toISOString() : null;
}

/**
 * Is this subscription scheduled to stop at the end of the paid period?
 *
 * Two representations, and BOTH must be checked. The long-standing
 * `cancel_at_period_end` boolean is not set under Stripe's flexible billing
 * mode, which instead records the scheduled stop as a concrete `cancel_at`
 * timestamp — a subscription cancelled through the portal can therefore report
 * `cancel_at_period_end: false` while genuinely ending. Reading only the
 * boolean left the billing page announcing "Renews on …" to someone who had
 * just cancelled.
 *
 * `canceled_at` is deliberately NOT used: it records when the cancellation was
 * requested, and is set even on a subscription that has already fully ended.
 */
function endsAtPeriodEnd(sub: Stripe.Subscription): boolean {
  if (sub.cancel_at_period_end) return true;
  // A cancel_at in the past belongs to a subscription that has already ended;
  // that is the "canceled" status's business, not this flag's.
  return typeof sub.cancel_at === "number" && sub.cancel_at * 1000 > Date.now();
}

/** Apply a subscription's current state to the owning profile. */
async function syncSubscription(sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;

  // Resolve the profile: prefer the userId we stamped at checkout, else fall
  // back to the customer id we stored on a previous event.
  let userId = sub.metadata?.userId ?? null;
  if (!userId) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    userId = data?.id ?? null;
  }
  if (!userId) {
    console.warn("[stripe/webhook] no profile for customer", customerId);
    return;
  }

  const priceId = sub.items.data[0]?.price?.id;
  // Resolves superseded prices too, via plan_price_history — a subscriber who
  // signed up on an older price must not be read as "no subscription" and
  // dropped to Free just because the plan's price has since changed.
  const paidPlan = await planForPriceId(priceId);
  const isActive = ACTIVE_STATUSES.has(sub.status);
  // Jooma 4.5 (Step 4): past_due keeps the paid plan while Stripe retries
  // (P12 and E14 run in that window); only a subscription Stripe has given up
  // on (canceled, unpaid, incomplete_expired) moves the account to Free.
  const plan = paidPlan
    ? planAfterStripeEvent({ type: "customer.subscription.updated", plan: paidPlan, status: sub.status })
    : DEFAULT_PLAN;

  // Jooma 4.5: what the plan was, so the resources balance can follow the
  // change (upgrade adds the difference now, downgrade waits for the refill,
  // a move to Free gives a fresh 50) and the change is recorded as an event.
  const { data: before } = await supabaseAdmin
    .from("profiles")
    .select("plan, trial_ends_at, subscription_status, stripe_subscription_id, current_period_end, cancel_at_period_end")
    .eq("id", userId)
    .maybeSingle();
  const fromPlan = planInForce(before ?? null, new Date());
  // E13: the moment a paid plan is set to end (cancel in the portal or the
  // cancel flow). Logged once per flip, not on every later update.
  const nowEnding = isActive && Boolean(paidPlan) && endsAtPeriodEnd(sub);
  // Claimed atomically: Stripe can deliver the same change twice at once, and
  // reading the old flag first let both deliveries log it (two E13s). Only the
  // delivery that actually flips the flag logs the event.
  let flippedToEnding = false;
  if (nowEnding) {
    const { data: flipped } = await supabaseAdmin
      .from("profiles")
      .update({ cancel_at_period_end: true })
      .eq("id", userId)
      .or("cancel_at_period_end.is.null,cancel_at_period_end.eq.false")
      .select("id");
    flippedToEnding = (flipped ?? []).length > 0;
  }

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      plan,
      // Paying during the Pro trial ends it: the paid plan starts now.
      ...(plan !== DEFAULT_PLAN ? { trial_ends_at: null } : {}),
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      subscription_status: sub.status,
      // Cancelling via the portal is scheduled, not immediate: the status stays
      // "active" and only this flag marks the subscription as ending. Without it
      // the billing page cannot tell "renewing" from "ending" — see the
      // migration that adds the column. Deliberately NOT part of the `plan`
      // decision above: a subscription set to cancel is still paid for, and the
      // teacher keeps Pro until the period actually ends.
      cancel_at_period_end: endsAtPeriodEnd(sub),
      current_period_end: periodEnd(sub),
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);

  if (error) {
    console.error("[stripe/webhook] profile update failed", error);
    return;
  }
  await followPlanChange(userId, fromPlan, plan as AccountPlan, sub);
  if (nowEnding && flippedToEnding) {
    await recordAppEvent(userId, "cancelled", { plan, ends_at: periodEnd(sub) });
  }
}

/** Jooma 4.5: move the resources balance and log the event for a plan change.
 *  Never throws; before the plans engine migration the RPC is simply missing. */
async function followPlanChange(userId: string, from: AccountPlan, to: AccountPlan, sub: Stripe.Subscription) {
  const kind = planChangeKind(from, to);
  if (kind === "same") return;
  try {
    const { error } = await supabaseAdmin.rpc("resources_change_plan", { p_uid: userId, p_from: from, p_to: to });
    if (error && error.code !== "PGRST202") console.error("[stripe/webhook] resources_change_plan", error);
  } catch (err) {
    console.error("[stripe/webhook] resources_change_plan", err);
  }
  const interval = sub.items.data[0]?.price?.recurring?.interval ?? null;
  if (kind === "to_free") {
    const why = sub.status === "unpaid" || sub.status === "incomplete_expired" ? "failed_payment" : "cancel";
    await recordAppEvent(userId, "moved_to_free", { from: why, plan: from });
  } else if (kind === "start") {
    await recordAppEvent(userId, "subscribed", { plan: to, interval, from });
  } else {
    await recordAppEvent(userId, "plan_changed", { from, to });
  }
}

/** invoice.payment_failed sets payment_failed_at (P12, E14); invoice.paid
 *  clears it. Keyed on the Stripe customer. */
async function markPaymentFailed(inv: Stripe.Invoice, failed: boolean) {
  const customer = typeof inv.customer === "string" ? inv.customer : (inv.customer?.id ?? null);
  const userId = await userIdForCustomer(customer);
  if (!userId) return;
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ payment_failed_at: failed ? new Date().toISOString() : null })
    .eq("id", userId);
  // 42703: the column arrives with the plans engine migration.
  if (error && error.code !== "42703" && error.code !== "PGRST204") {
    console.error("[stripe/webhook] payment_failed_at", error);
  }
  if (failed) await recordAppEvent(userId, "payment_failed", { invoice: inv.id ?? null });
}

// ── AI credit top-ups ────────────────────────────────────────────────────────

/** End of the current month, UTC — when purchased credit expires. Matches the
 *  convention in admin_grant_allowance(): credit tops up the month it was
 *  bought in and never rolls over. */
function endOfMonthIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
}

/**
 * Grant a credit pack for a completed one-off Checkout session.
 *
 * The pack bought is named in session metadata (see api/stripe/topup), because
 * a checkout.session.completed payload does not carry line_items. What is
 * GRANTED is the pack's unit; what is RECORDED as money is the amount paid.
 * The two differ under a promotion code.
 *
 * IDEMPOTENCY: Stripe retries on any non-2xx, and this handler deliberately
 * returns 500 on failure to invite those retries — so this must not grant twice
 * for one payment. The `topup_purchases` insert is the gate: its
 * `stripe_payment_intent_id` column is UNIQUE, so a retry loses the race and
 * hits 23505, and we return before touching the grant.
 *
 * The write ORDER is therefore load-bearing: purchase row first, then the
 * grant, then the invoice mirror. Do not reorder these — `invoices` has no
 * unique key that would stop a duplicate on its own.
 */
async function grantTopUpCredit(session: Stripe.Checkout.Session) {
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;

  // Without a PaymentIntent there is no idempotency key, so granting could
  // double up on a retry. Skip rather than risk it.
  if (!paymentIntentId) {
    console.warn("[stripe/webhook] top-up session has no payment_intent", session.id);
    return;
  }

  const userId = session.metadata?.userId ?? session.client_reference_id;
  if (!userId) {
    console.warn("[stripe/webhook] top-up session has no userId", session.id);
    return;
  }

  const paidPence = session.amount_total ?? TOPUP_PENCE;

  // Which pack was bought.
  //
  // Stamped into metadata at session creation (see api/stripe/topup) because a
  // checkout.session.completed payload does NOT carry line_items — the
  // purchased price is not otherwise knowable here without another Stripe call.
  //
  // Falls back to the lowest-sort active pack when absent, which is both what
  // this did before packs could be chosen AND what settles a session that was
  // already in flight when this shipped.
  const metaPackId = session.metadata?.packId ?? null;

  let packQuery = supabaseAdmin
    .from("topup_packs")
    .select("id, kind, unit")
    .eq("kind", "credit_gbp");

  packQuery = metaPackId
    ? packQuery.eq("id", metaPackId)
    : packQuery.eq("active", true).order("sort").limit(1);

  const { data: creditPack, error: packErr } = await packQuery.maybeSingle();

  if (packErr) {
    console.error("[stripe/webhook] credit pack lookup failed", packErr);
  }

  // Grant what the PACK promises, not what was paid.
  //
  // These differ under a promotion code: a 50% code on a £5 pack charges £2.50,
  // and granting the amount paid would hand over half the credits the teacher
  // was shown on the button they pressed. A discount makes a pack cheaper, not
  // smaller.
  //
  // Falls back to the amount paid when the pack is unknown — an env-price
  // purchase, or a pack deleted between checkout and this webhook. For the
  // single £1.50 pack the two are identical, since a credit pack's `unit` is
  // required to equal its price in pence (see api/admin/topups/pack).
  const amountPence = creditPack?.unit != null ? Number(creditPack.unit) : paidPence;

  // 1. Idempotency gate.
  const { error: purchaseErr } = await supabaseAdmin.from("topup_purchases").insert({
    user_id: userId,
    pack_id: creditPack?.id ?? null,
    kind: creditPack?.kind ?? "credit_gbp",
    units: amountPence, // pence, matching allowance_grants.amount for this kind
    // What they actually PAID, which is the figure the invoice and the admin
    // revenue column must show — not the pack's face value.
    price_gbp: toMajor(paidPence),
    stripe_payment_intent_id: paymentIntentId,
  });
  if (purchaseErr) {
    if (purchaseErr.code === "23505") return; // already processed — not an error
    throw purchaseErr; // 500 → Stripe retries
  }

  // 2. The credit itself. `amount` is PENCE for kind='credit_gbp'.
  const { error: grantErr } = await supabaseAdmin.from("allowance_grants").insert({
    user_id: userId,
    kind: "credit_gbp",
    amount: amountPence,
    reason: "Purchased top up",
    granted_by: null, // bought, not granted by an admin
    expires_at: endOfMonthIso(),
  });
  if (grantErr) throw grantErr;

  // 3. Local mirror so the charge shows in billing views without a Stripe trip.
  //
  // stripe_charge_id matters as much as the row itself: syncRefund() finds the
  // invoice to mark refunded by charge id, so a mirror without one can never be
  // marked refunded and the admin console goes on showing "paid" after the money
  // has gone back. A Checkout session carries the PaymentIntent, not the charge,
  // so resolve it here.
  const chargeId = await chargeIdForPaymentIntent(paymentIntentId);

  const { error: invoiceErr } = await supabaseAdmin.from("invoices").insert({
    reference: session.id,
    user_id: userId,
    type: "topup",
    // The money that actually moved, not the pack's face value: these differ
    // under a promotion code, and syncRefund() reconciles this row against a
    // real Stripe charge.
    amount_gbp: toMajor(paidPence),
    status: "paid",
    paid_at: new Date().toISOString(),
    method: "Card · top up",
    stripe_charge_id: chargeId,
  });
  if (invoiceErr) {
    // The credit is already granted, which is what the customer paid for.
    // Don't throw: a retry would hit the purchase gate and skip the grant,
    // leaving this row missing anyway. Log it for manual reconciliation.
    console.error("[stripe/webhook] top-up invoice mirror failed", invoiceErr);
  }
}

/**
 * Jooma 4.5: grant a bought resources pack (allowance_grants kind
 * 'resources_topup', never expiring; my_resources() spends it after the
 * allowance).
 *
 * The amount comes from the CONFIG pack named in metadata, never from what
 * was paid. An unknown pack id grants nothing (logged): inventing resources is
 * worse than a support ticket. Same idempotency gate and write order as
 * grantTopUpCredit above: purchase row (unique payment intent) first.
 */
async function grantResourcesTopUp(session: Stripe.Checkout.Session) {
  const paymentIntentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (!paymentIntentId) {
    console.warn("[stripe/webhook] resources top-up has no payment_intent", session.id);
    return;
  }
  const userId = session.metadata?.userId ?? session.client_reference_id;
  const packKey = session.metadata?.packId ?? null;
  const resources = topUpGrant(packKey);
  if (!userId || resources === null) {
    console.error("[stripe/webhook] resources top-up with no user or unknown pack", session.id, packKey);
    return;
  }
  const paidPence = session.amount_total ?? 0;

  const { data: packRow } = await supabaseAdmin
    .from("topup_packs")
    .select("id")
    .eq("pack_key", packKey)
    .maybeSingle();

  const { error: purchaseErr } = await supabaseAdmin.from("topup_purchases").insert({
    user_id: userId,
    pack_id: packRow?.id ?? null,
    kind: "resources_topup",
    units: resources,
    price_gbp: toMajor(paidPence),
    stripe_payment_intent_id: paymentIntentId,
  });
  if (purchaseErr) {
    if (purchaseErr.code === "23505") return;
    throw purchaseErr;
  }

  const { error: grantErr } = await supabaseAdmin.from("allowance_grants").insert({
    user_id: userId,
    kind: "resources_topup",
    amount: resources,
    reason: `Bought ${resources.toLocaleString("en-GB")} resources`,
    granted_by: null,
    expires_at: null,
  });
  if (grantErr) throw grantErr;

  await recordAppEvent(userId, "topup_bought", { pack: packKey, resources });
  // Meta's Purchase for the top-up (spec Step 7), once per Checkout session:
  // reached only past the topup_purchases insert above, which a retried
  // webhook cannot pass twice. Never throws.
  // Only on the cookie banner's Accept, as saved on the profile.
  if (await adsConsented(userId)) {
    const id = await metaIdentity(userId);
    await sendMetaEvent({
      eventName: "Purchase",
      eventId: session.id,
      email: session.customer_details?.email ?? id.email,
      fbp: id.fbp,
      fbc: id.fbc,
      eventTimeUnix: session.created,
      valueMinor: paidPence,
      currency: session.currency ?? "gbp",
    });
  }

  const chargeId = await chargeIdForPaymentIntent(paymentIntentId);
  const { error: invoiceErr } = await supabaseAdmin.from("invoices").insert({
    reference: session.id,
    user_id: userId,
    type: "topup",
    amount_gbp: toMajor(paidPence),
    status: "paid",
    paid_at: new Date().toISOString(),
    method: `Card · ${resources.toLocaleString("en-GB")} resources`,
    stripe_charge_id: chargeId,
  });
  if (invoiceErr) console.error("[stripe/webhook] resources top-up invoice mirror failed", invoiceErr);
}

// ── Ambassador referrals ─────────────────────────────────────────────────────

/**
 * Record the first month an ambassador referral actually paid.
 *
 * WHY THIS HANGS OFF invoice.paid AND NOT THE SUBSCRIPTION
 *
 * A payout should be owed when money arrives, not when a subscription goes
 * active. Those differ: a card can fail on the first charge, and a subscription
 * can be comped by an admin with no card at all. Hanging this off a paid invoice
 * is the same discipline teacher_mrr() applies to MRR — count what was actually
 * billed, never a plan column that an admin can set by hand.
 *
 * IDEMPOTENT BY CONSTRUCTION. The update is conditioned on `first_paid_at is
 * null`, so a Stripe retry, an out-of-order delivery, or next month's renewal
 * all find nothing to do. The first paid month stays the first one, and a payout
 * already settled is never reopened.
 */
async function markReferralPaid(inv: Stripe.Invoice) {
  const customerId = typeof inv.customer === "string" ? inv.customer : (inv.customer?.id ?? null);
  const userId = await userIdForCustomer(customerId);
  if (!userId) return;

  // A SUBSCRIPTION invoice only. A credit top-up is a one-off payment and must
  // never make an ambassador payable: the offer is for bringing in a subscriber.
  // `parent.type` is how a real invoice identifies itself — verified against the
  // live account, where both subscription invoices read 'subscription_details'.
  const parentType = (inv as unknown as { parent?: { type?: string } }).parent?.type;
  if (parentType !== "subscription_details") return;

  // Nor the GBP 0 invoice a free trial opens with. Nobody has paid yet, and
  // they may cancel before the first charge; the ambassador is owed when the
  // trial converts and the real first invoice is paid. See isTrialInvoice.
  if (isTrialInvoice(inv)) return;

  // WHICH PLAN WAS BOUGHT, read from the INVOICE rather than from the profile.
  //
  // The profile would be the obvious source, but it is only right if
  // syncSubscription has already run for this purchase. Stripe does not promise
  // an order between checkout.session.completed and invoice.paid, so on the
  // wrong ordering the profile still reads 'free' and this would skip the
  // referral permanently — the update is once-only, so there is no second
  // chance at it. The invoice carries the price it charged, which is true
  // whenever this arrives.
  //
  // planForPriceId resolves superseded prices via plan_price_history too, so a
  // subscriber on an older price is not mistaken for a non-subscriber.
  // `price` is an id string unexpanded and a Price object when expanded, so
  // accept either rather than depending on how the event happens to arrive.
  const price = inv.lines?.data?.[0]?.pricing?.price_details?.price;
  const priceId = typeof price === "string" ? price : (price?.id ?? null);
  const plan = priceId ? await planForPriceId(priceId) : null;

  // Self-serve paid plans only. A signup who never subscribes is tracked but
  // never payable, and `school` is invoiced per seat rather than referred.
  if (plan !== "standard" && plan !== "pro" && plan !== "max") return;

  // Note there is deliberately NO check that the amount paid was nonzero. A 100%
  // ambassador code bills GBP 0.00 on the first month, and that subscriber is
  // exactly who the ambassador is owed for. On the live account one such invoice
  // already reads amount_paid 0 against a GBP 7.99 plan.

  const { error } = await supabaseAdmin
    .from("ambassador_referrals")
    .update({
      first_paid_at: new Date().toISOString(),
      first_paid_plan: plan,
      // 'na' becomes 'unpaid': this ambassador is now owed for this teacher.
      payout_status: "unpaid",
    })
    .eq("user_id", userId)
    .is("first_paid_at", null);

  if (error) console.error("[stripe/webhook] referral payout mark failed", error);
}

/**
 * Record what a paid subscription invoice earns the ambassador who referred
 * this teacher: the monthly rate for a monthly payment, or the yearly one-off.
 *
 * The rules (agreement still live, no trials, no prorations, a yearly plan pays
 * once) are decided by commissionForInvoice in app/lib/ambassador-commission.ts
 * and pinned by its unit tests. This only gathers the facts and writes the row.
 *
 * IDEMPOTENT BY CONSTRUCTION, like markReferralPaid. Unique indexes on the
 * ledger allow one row per invoice, one monthly row per teacher per month and
 * one yearly row per teacher ever, so the second of invoice.paid and
 * invoice.payment_succeeded (and every Stripe retry) is refused by the database
 * and read here as "already recorded".
 */
async function recordAmbassadorCommission(inv: Stripe.Invoice) {
  const parentType = (inv as unknown as { parent?: { type?: string } }).parent?.type;
  if (parentType !== "subscription_details") return;
  if (!inv.id) return;

  const customerId = typeof inv.customer === "string" ? inv.customer : (inv.customer?.id ?? null);
  const userId = await userIdForCustomer(customerId);
  if (!userId) return;

  const { data: referral } = await supabaseAdmin
    .from("ambassador_referrals")
    .select("id, ambassador_id, ambassadors(approved_at, agreement_ends_at)")
    .eq("user_id", userId)
    .maybeSingle();
  if (!referral) return;

  const ambassador = referral.ambassadors as unknown as {
    approved_at: string | null;
    agreement_ends_at: string | null;
  } | null;

  // The line that was actually bought. A proration invoice carries a credit
  // line for the unused time and a charge for the new price, so take the
  // largest charge rather than the first line.
  const line = [...(inv.lines?.data ?? [])].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))[0];
  const price = line?.pricing?.price_details?.price;
  const priceId = typeof price === "string" ? price : (price?.id ?? null);
  const plan = priceId ? await planForPriceId(priceId) : null;

  // Monthly or yearly, from the price when Stripe expanded it, otherwise from
  // the length of the period the line covers.
  const recurring = typeof price === "object" && price ? price.recurring?.interval : undefined;
  const periodDays =
    line?.period?.start && line?.period?.end ? (line.period.end - line.period.start) / 86_400 : 0;
  const interval: BillingInterval | null =
    recurring === "year" || recurring === "month"
      ? recurring
      : periodDays > 0
        ? periodDays > 40
          ? "year"
          : "month"
        : null;

  const paidUnix = (inv as unknown as { status_transitions?: { paid_at?: number | null } })
    .status_transitions?.paid_at;
  const paidAt = paidUnix ? new Date(paidUnix * 1000) : new Date();

  let hasAnnualAlready = false;
  if (interval === "year") {
    const { count } = await supabaseAdmin
      .from("ambassador_commissions")
      .select("id", { count: "exact", head: true })
      .eq("referral_id", referral.id)
      .eq("kind", "annual");
    hasAnnualAlready = (count ?? 0) > 0;
  }

  const earned = commissionForInvoice(
    {
      plan,
      interval,
      billingReason: inv.billing_reason ?? null,
      paidAt,
      isTrial: isTrialInvoice(inv),
    },
    {
      approvedAt: ambassador?.approved_at ? new Date(ambassador.approved_at) : null,
      agreementEndsAt: ambassador?.agreement_ends_at ? new Date(ambassador.agreement_ends_at) : null,
      hasAnnualAlready,
    },
  );
  if (!earned) return;

  const { error } = await supabaseAdmin.from("ambassador_commissions").insert({
    ambassador_id: referral.ambassador_id,
    referral_id: referral.id,
    stripe_invoice_id: inv.id,
    period: periodOf(paidAt),
    kind: earned.kind,
    plan: earned.plan,
    billing_interval: earned.interval,
    amount_pence: earned.amountPence,
    invoice_amount_pence: inv.amount_paid ?? null,
  });

  // 23505: already recorded, by the other of the two paid events or a retry.
  if (error && error.code !== "23505") {
    console.error("[stripe/webhook] ambassador commission insert failed", error);
  }
}

/**
 * An ambassador code typed into STRIPE'S OWN promo box at checkout.
 *
 * Teachers are meant to enter a code in Jooma first (/welcome, or the billing
 * page), which records the referral and lets checkout attach the coupon that
 * matches the interval. Stripe's box knows nothing of that. Typed there, the
 * code's first-month coupon lands on the subscription as it is, so:
 *
 *   - nobody is credited, because no referral row was written; and
 *   - on a YEARLY plan, a first-month offer would come off the whole first year.
 *
 * This puts both right when the checkout completes. The referral is recorded
 * (first code wins, as claim_ambassador_code does it), and a yearly
 * subscription's discount is swapped for the code's yearly coupon. That swap is
 * only possible while a trial is still running, before the first charge. New
 * checkouts charge at once and have no trial to swap in, so Checkout no longer
 * offers its code box on yearly at all (api/stripe/checkout); what can still
 * reach the swap is a Stripe trial started before the card was dropped.
 */
async function reconcileAmbassadorDiscount(sub: Stripe.Subscription, userId: string | null) {
  if (!userId) return;

  // The discounts on the subscription, with their promotion codes.
  let discounts: Stripe.Discount[] = [];
  try {
    const full = await stripe.subscriptions.retrieve(sub.id, { expand: ["discounts"] });
    discounts = (full.discounts ?? []).filter(
      (d): d is Stripe.Discount => typeof d === "object" && d !== null,
    );
  } catch (err) {
    console.error("[stripe/webhook] could not read subscription discounts", err);
    return;
  }

  const promoIds = discounts
    .map((d) => (typeof d.promotion_code === "string" ? d.promotion_code : d.promotion_code?.id))
    .filter((id): id is string => Boolean(id));
  if (promoIds.length === 0) return;

  const { data: code } = await supabaseAdmin
    .from("ambassador_codes")
    .select("id, ambassador_id, promotion_code_id, yearly_coupon_id, ambassadors(status)")
    .in("promotion_code_id", promoIds)
    .limit(1)
    .maybeSingle();
  if (!code) return; // An ordinary promo code: nothing to do.

  // Credit the ambassador. First code wins: an existing referral is left alone.
  const status = (code.ambassadors as unknown as { status?: string } | null)?.status;
  if (status === "active") {
    const { error } = await supabaseAdmin
      .from("ambassador_referrals")
      .insert({ ambassador_id: code.ambassador_id, code_id: code.id, user_id: userId });
    if (error && error.code !== "23505") {
      console.error("[stripe/webhook] could not record a box-typed ambassador code", error);
    }
  }

  const interval = sub.items.data[0]?.price?.recurring?.interval;
  if (interval !== "year") return;

  if (sub.status !== "trialing") {
    console.warn(
      "[stripe/webhook] ambassador code on a yearly plan was already charged; left as is",
      sub.id,
    );
    return;
  }

  try {
    await stripe.subscriptions.update(sub.id, {
      discounts: discountsForInterval("year", {
        promotionCodeId: code.promotion_code_id,
        yearlyCouponId: code.yearly_coupon_id ?? null,
      }),
    });
  } catch (err) {
    console.error("[stripe/webhook] could not swap to the yearly ambassador coupon", err);
  }
}

/**
 * A refunded subscription payment takes back the commission it earned.
 *
 * Still unpaid: the row is marked reversed and drops out of every total. Already
 * paid out: that money has left, so the row stands and a negative adjustment
 * goes against the ambassador's current month instead, which is how their
 * statement shows it ("Adjustments"). One adjustment per invoice, by index.
 */
async function reverseAmbassadorCommissions(stripeInvoiceIds: string[]) {
  if (stripeInvoiceIds.length === 0) return;

  const { data: rows } = await supabaseAdmin
    .from("ambassador_commissions")
    .select("id, ambassador_id, referral_id, stripe_invoice_id, plan, billing_interval, amount_pence, status")
    .in("stripe_invoice_id", stripeInvoiceIds)
    .neq("kind", "adjustment");

  for (const row of rows ?? []) {
    if (row.status === "unpaid") {
      const { error } = await supabaseAdmin
        .from("ambassador_commissions")
        .update({ status: "reversed", note: "Refunded" })
        .eq("id", row.id)
        .eq("status", "unpaid");
      if (error) console.error("[stripe/webhook] commission reversal failed", error);
    } else if (row.status === "paid") {
      const { error } = await supabaseAdmin.from("ambassador_commissions").insert({
        ambassador_id: row.ambassador_id,
        referral_id: row.referral_id,
        stripe_invoice_id: row.stripe_invoice_id,
        period: periodOf(new Date()),
        kind: "adjustment",
        plan: row.plan,
        billing_interval: row.billing_interval,
        amount_pence: -Math.abs(row.amount_pence),
        note: "Refunded after it was paid out",
      });
      if (error && error.code !== "23505") {
        console.error("[stripe/webhook] commission adjustment failed", error);
      }
    }
  }
}

// ── Meta advertising ─────────────────────────────────────────────────────────

/**
 * Report a confirmed subscription payment to Meta.
 *
 * WHY THIS IS HERE RATHER THAN IN THE BROWSER
 *
 * This is the moment the specification means by "after the payment has been
 * successfully confirmed", and there is no browser at it: the teacher may have
 * closed the tab at the Stripe redirect minutes ago. The success page could not
 * report an honest value either, since it cannot know what was actually charged
 * once promotion codes and proration are applied. The invoice can.
 *
 * SAFE AGAINST RETRIES. The handler below returns 500 on any throw to invite
 * Stripe to retry, and those retries re-run this. sendPurchase uses inv.id as
 * the Meta event_id, and Meta dedupes on it within 48 hours, so a retried
 * invoice collapses into one conversion rather than inflating revenue.
 *
 * NEVER THROWS, for the same reason: a marketing pixel must not be able to
 * trigger a retry storm against subscription syncing. sendPurchase swallows its
 * own failures, and this wrapper swallows everything around it.
 */
/**
 * Report a started free trial to Meta as StartTrial.
 *
 * WHY HERE. The trial starts when Checkout completes with the card on file, and
 * that is only known server-side, in this webhook. It used to fire when the
 * profile form was submitted, which was the right moment while Free was a plan
 * you were on from signup; now a signup who never checks out has started
 * nothing.
 *
 * The advertising cookies were stored on the profile by /api/meta/activation at
 * signup, before checkout, so they are there to read. No IP or user agent: this
 * request is Stripe's, and sending Stripe's would corrupt the match.
 *
 * This is the SERVER half. The browser half fires from app/checkout/complete
 * when the teacher lands back from Checkout, with the same event_id, the user
 * id (see sendStartTrialEvent), so Meta counts the pair once. There is one trial
 * per account (lib/trial.ts), so the id is stable, and a Stripe retry of this
 * event collapses into the same conversion too.
 *
 * NEVER THROWS: a marketing event must not make Stripe retry a subscription
 * sync that already succeeded.
 */
async function reportTrialStart(userId: string | null) {
  if (!userId) return;
  // Only on the cookie banner's Accept, as saved on the profile.
  if (!(await adsConsented(userId))) return;
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("meta_fbp, meta_fbc")
      .eq("id", userId)
      .maybeSingle();

    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);

    await sendStartTrialEvent({
      userId,
      email: authUser?.user?.email ?? null,
      fbp: profile?.meta_fbp ?? null,
      fbc: profile?.meta_fbc ?? null,
    });
  } catch (err) {
    console.error("[stripe/webhook] StartTrial report failed", userId, err);
  }
}

/**
 * Email a teacher who has just started a free trial on a yearly plan: the first
 * charge, its date, and a one-click switch to monthly (free during the trial).
 *
 * Every annual trial up to 2026-10-26 ended in a declined first charge, and the
 * three day trial is too short for Stripe's own reminder. See
 * app/lib/email-templates/annualTrialStarted.ts.
 *
 * ONCE PER TEACHER, claimed atomically. checkout.session.completed can be
 * delivered more than once, so profiles.annual_trial_email_sent_at is stamped
 * with a conditional update (only where still null) and only the delivery that
 * changed a row sends. Same discipline as reportPurchaseToMeta's claim. If the
 * claim itself errors it sends anyway: a second copy of this email is a mild
 * annoyance, while a missing one is the surprise £71.99 it exists to prevent.
 * If the send fails the claim is released, so the record never says "sent"
 * about an email that did not go.
 *
 * Never throws: a failure here must not fail the webhook and make Stripe replay
 * the whole event.
 */
async function sendAnnualTrialEmail(sub: Stripe.Subscription, userId: string | null) {
  if (!userId || typeof sub.trial_end !== "number") return;
  try {
    const plan = await planForPriceId(sub.items.data[0]?.price?.id);
    if (!plan || !isPaidPlanId(plan)) return;

    const { data: claimed, error: claimError } = await supabaseAdmin
      .from("profiles")
      .update({ annual_trial_email_sent_at: new Date().toISOString() })
      .eq("id", userId)
      .is("annual_trial_email_sent_at", null)
      .select("first_name");

    if (claimError) {
      console.warn("[stripe/webhook] could not claim the annual trial email, sending anyway", userId, claimError.message);
    } else if (!claimed || claimed.length === 0) {
      // Already sent, by an earlier delivery of this event.
      return;
    }

    let firstName: string | null = claimed?.[0]?.first_name ?? null;
    if (claimError) {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("first_name")
        .eq("id", userId)
        .maybeSingle();
      firstName = profile?.first_name ?? null;
    }

    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authUser?.user?.email;

    // Stripe's own preview of the first invoice, so an ambassador code's yearly
    // discount (applied just before this, in reconcileAmbassadorDiscount) is in
    // the figure. Falls back to the list price if the preview fails.
    let chargePence = sub.items.data[0]?.price?.unit_amount ?? 0;
    try {
      const preview = await stripe.invoices.createPreview({ subscription: sub.id });
      chargePence = preview.amount_due;
    } catch (err) {
      console.warn("[stripe/webhook] annual trial preview failed, quoting list price", sub.id, err);
    }

    const sent =
      Boolean(email) &&
      (await sendTemplate(
        "annual_trial_started",
        email!,
        annualTrialEmailParams({ firstName, plan, chargePence, trialEnd: sub.trial_end }),
      ));

    if (!sent && !claimError) {
      await supabaseAdmin
        .from("profiles")
        .update({ annual_trial_email_sent_at: null })
        .eq("id", userId);
    }
  } catch (err) {
    console.error("[stripe/webhook] annual trial email failed", userId, err);
  }
}

/**
 * Undo the claim taken at the top of reportPurchaseToMeta.
 *
 * Called on every path that claims the invoice and then does NOT report it, so
 * the column never says "reported" about a conversion Meta never received. A
 * released invoice is eligible again: the other Stripe event, or a webhook
 * retry, picks it up.
 *
 * Never throws, like everything else on this path.
 */
async function releaseMetaClaim(invoiceId: string | null | undefined) {
  if (!invoiceId) return;

  const { error } = await supabaseAdmin
    .from("invoices")
    .update({ meta_reported_at: null })
    .eq("stripe_invoice_id", invoiceId);

  if (error) {
    // The row now claims a report that did not happen, and nothing will retry
    // it. Rare, since it needs the send AND this write to fail together, but
    // worth shouting about: this line is the only trace it leaves.
    console.error(
      "[meta-capi] could not release the claim, this invoice will not retry",
      invoiceId,
      error.message,
    );
  }
}

async function reportPurchaseToMeta(inv: Stripe.Invoice) {
  try {
    // Subscription invoices only. A one-off credit top-up is not a purchase of
    // a plan, and the same check guards markReferralPaid above. Nor is the
    // GBP 0 invoice a free trial opens with: the Purchase is the first real
    // charge when the trial converts, not the moment a card was put on file.
    if (!isReportablePurchase(inv) || isTrialInvoice(inv)) return;

    // CLAIM THE RIGHT TO REPORT, ATOMICALLY.
    //
    // A read followed by a write is NOT enough here, and that was measured
    // rather than guessed: Stripe delivers invoice.paid and
    // invoice.payment_succeeded within the same second, and the work between
    // them takes seconds (the profile retry below, then the round trip to Meta).
    // So both events read a null column, both decided they were first, and both
    // sent. A live test produced exactly that -- one stamped row, two events at
    // Meta.
    //
    // This is a conditional UPDATE instead: set the timestamp only WHERE it is
    // still null, and ask which rows changed. Postgres serialises the two
    // updates, so exactly one of them matches a row and the other matches none.
    // The winner reports; the loser returns here.
    //
    // Same discipline as the two calls beside this one in the handler --
    // markReferralPaid conditions on `first_paid_at is null`, and
    // grantTopUpCredit leans on a unique constraint. This brings the Meta call
    // in line with its neighbours rather than inventing anything.
    //
    // STAMPED BEFORE THE SEND, not after, which is the deliberate trade: if Meta
    // then refuses the event, the column is set and no retry happens, so that
    // conversion is lost. The alternative loses the race protection entirely.
    // Under-reporting is recoverable and visible (the send logs a rejection, and
    // the column is queryable); double-reporting quietly inflates a client's
    // revenue. The failure is rolled back below if the send does not succeed.
    if (inv.id) {
      const { data: claimed, error } = await supabaseAdmin
        .from("invoices")
        .update({ meta_reported_at: new Date().toISOString() })
        .eq("stripe_invoice_id", inv.id)
        .is("meta_reported_at", null)
        .select("id");

      if (error) {
        // Could not claim, so we do not know whether anyone else is reporting.
        // Send anyway: Meta dedupes on event_id, so a duplicate under a database
        // blip costs nothing, while skipping could lose the conversion for good.
        console.warn("[meta-capi] could not claim the report, sending anyway", inv.id, error.message);
      } else if (!claimed || claimed.length === 0) {
        // No row changed. Either the other event claimed it moments ago, or a
        // Stripe retry is replaying something already reported. Nothing to do.
        return;
      }
    }

    const customerId = typeof inv.customer === "string" ? inv.customer : (inv.customer?.id ?? null);

    // THE FIRST SUBSCRIPTION RACE.
    //
    // profiles.stripe_customer_id is written by syncSubscription, which runs on
    // checkout.session.completed. Stripe promises no ordering between that event
    // and invoice.paid, and in practice all three arrive in the same second: on
    // a first subscription the invoice frequently lands FIRST, so the lookup
    // finds nothing and the conversion is dropped silently.
    //
    // That is the most valuable conversion there is, and it was reproduced on a
    // real test subscription: "no profile for invoice customer cus_VIem7..."
    // logged while the row existed moments later.
    //
    // markReferralPaid dodges the same hazard by reading the plan off the
    // invoice instead of the profile, but that is not available here: the
    // advertising cookies exist only on the profile row.
    //
    // So wait briefly for the write rather than giving up on the first miss.
    // Three attempts over ~1.5s, which is far longer than the gap observed and
    // still nowhere near Stripe's webhook timeout. A renewal months later hits
    // on the first attempt and never sleeps.
    let userId = await userIdForCustomer(customerId);
    for (let attempt = 0; !userId && attempt < 2; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      userId = await userIdForCustomer(customerId);
    }

    if (!userId) {
      // Genuinely unknown, rather than merely early: a customer created outside
      // the app, or test noise. Logged because a real subscriber reaching this
      // means a Purchase was lost and the cause is worth knowing.
      //
      // Release the claim on the way out. We stamped the column above to win the
      // race, and leaving it set here would mark the invoice reported when
      // nothing was sent, so the other event would skip it too. Clearing it lets
      // the second event try, which for the first-subscription race is exactly
      // the retry that succeeds.
      console.warn("[meta-capi] no profile for customer, Purchase not sent", customerId);
      await releaseMetaClaim(inv.id);
      return;
    }

    // Only on the cookie banner's Accept, as saved on the profile (privacy
    // policy section 9). Release the claim: nothing was reported.
    if (!(await adsConsented(userId))) {
      await releaseMetaClaim(inv.id);
      return;
    }

    // The advertising cookies captured at signup, possibly weeks ago. This is
    // what links this payment back to the ad click that started the free trial,
    // and the whole reason those columns exist. Null for an organic signup, or
    // where an ad blocker stopped the pixel: sendPurchase omits what is missing
    // and still matches on the hashed email.
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("meta_fbp, meta_fbc")
      .eq("id", userId)
      .maybeSingle();

    // WHICH EMAIL, and why there are two sources.
    //
    // The invoice's own address is preferred: it is what actually paid, so it is
    // the address Meta is most likely to hold for this person.
    //
    // But it is not guaranteed. A Checkout session started from an existing
    // customer record carries whatever address that record holds, which can be
    // empty for a customer created outside the normal flow, and Stripe does not
    // promise the field at all. A null there would drop our single strongest
    // identifier and leave the event matching on cookies alone, which for an
    // organic signup means matching on nothing.
    //
    // So fall back to the account's own address. Note it lives on auth.users
    // rather than profiles, which has no email column at all -- the same reason
    // /api/invites/accept reads it off the session.
    let email = inv.customer_email ?? null;
    if (!email) {
      const { data: authUser, error } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (error) {
        console.warn("[meta-capi] could not read account email for fallback", userId, error.message);
      }
      email = authUser?.user?.email ?? null;
    }

    const accepted = await sendPurchase({
      // Jooma 4.5 Step 7: the first payment is Subscribe; renewals and
      // upgrades stay Purchase (owner's choice, 19 Nov).
      eventName: metaNameForInvoice(inv.billing_reason),
      eventId: inv.id ?? `invoice-${userId}-${inv.created}`,
      email,
      fbp: profile?.meta_fbp ?? null,
      fbc: profile?.meta_fbc ?? null,
      // What was actually received, not what was billed: a discounted first
      // month is worth what it charged, and toMajor turns pence into pounds.
      valueMinor: inv.amount_paid ?? 0,
      currency: inv.currency ?? "gbp",
      // Stripe reports this in seconds already, which is what Meta wants.
      eventTimeUnix: inv.created,
      // Deliberately absent. Stripe's IP and user agent are Stripe's, not the
      // teacher's, and sending them would corrupt the match rather than help it.
    });

    // RELEASE THE CLAIM IF THE SEND FAILED.
    //
    // The timestamp was written before the send, to win the race against the
    // other event type. If Meta then refused the event or was unreachable, that
    // timestamp is a lie: it says reported when nothing was. Clearing it makes
    // the invoice eligible again, so the second Stripe event or a webhook retry
    // can have another go.
    //
    // sendPurchase returns false for every failure it swallows: a missing token,
    // a payload Meta rejected, the network. It never throws.
    if (!accepted) {
      await releaseMetaClaim(inv.id);
    }
  } catch (err) {
    console.error("[stripe/webhook] Meta purchase report failed", err);
    // An unexpected throw between the claim and the send would otherwise strand
    // the claim, marking the invoice reported when it was not. Releasing here
    // costs nothing when no claim was taken: the update simply matches a row
    // that is already null.
    await releaseMetaClaim(inv.id);
  }
}

/**
 * A refunded first payment un-owes the payout.
 *
 * Only while it is still 'unpaid'. A payout already marked 'paid' is real money
 * that has left the building, and silently rewriting it to 'na' would make the
 * admin console disagree with the bank. Those are settled by hand.
 */
async function reverseReferralPayout(userId: string) {
  const { error } = await supabaseAdmin
    .from("ambassador_referrals")
    .update({ first_paid_at: null, first_paid_plan: null, payout_status: "na" })
    .eq("user_id", userId)
    .eq("payout_status", "unpaid");

  if (error) console.error("[stripe/webhook] referral payout reversal failed", error);
}

// ── Invoice mirroring ────────────────────────────────────────────────────────
// Stripe remains the system of record for card payments; these rows are a local
// mirror so the admin console can list card charges and school BACS invoices in
// one place, and so a failed payment is visible without opening the Stripe
// dashboard. Nothing here grants or revokes access — only syncSubscription does
// that.

/** Stripe works in minor units (pence). Everything we store is major (pounds). */
function toMajor(minor: number | null | undefined): number {
  return (minor ?? 0) / 100;
}

/**
 * The charge behind a PaymentIntent.
 *
 * Checkout sessions and PaymentIntents both reference the charge indirectly, but
 * refunds arrive as charge.refunded — so the charge id is what links a payment
 * to its refund. Best-effort: a missing charge id only costs refund tracking,
 * never the credit the customer paid for, so this never throws.
 */
async function chargeIdForPaymentIntent(paymentIntentId: string): Promise<string | null> {
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    const latest = pi.latest_charge;
    return typeof latest === "string" ? latest : (latest?.id ?? null);
  } catch (err) {
    console.error("[stripe/webhook] could not resolve charge for", paymentIntentId, err);
    return null;
  }
}

/**
 * The charge behind an invoice, via its InvoicePayment records.
 *
 * This is where the payment reference lives now that `invoice.charge` and
 * `invoice.payment_intent` have both been removed from the Invoice object. An
 * invoice can have several payments (a retried card, part-payments), so prefer
 * the one Stripe marks `is_default`, then any that actually succeeded.
 *
 * Only `payment_intent` payments resolve to a charge — `payment_record` covers
 * out-of-band money (a bank transfer recorded by hand) which has no Stripe
 * charge to point at, and correctly yields null.
 *
 * Best-effort, like chargeIdForPaymentIntent: a missing charge id costs refund
 * tracking, never the customer's access, so this never throws.
 */
async function chargeIdForInvoice(invoiceId: string | null | undefined): Promise<string | null> {
  if (!invoiceId) return null;
  try {
    const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
    const paid = payments.data.filter((p) => p.status === "paid");
    const best = paid.find((p) => p.is_default) ?? paid[0];

    const payment = best?.payment;
    if (payment?.type !== "payment_intent") return null;

    const pi = payment.payment_intent;
    const piId = typeof pi === "string" ? pi : (pi?.id ?? null);
    return piId ? await chargeIdForPaymentIntent(piId) : null;
  } catch (err) {
    console.error("[stripe/webhook] could not resolve charge for invoice", invoiceId, err);
    return null;
  }
}

/**
 * Why the latest attempt to pay an invoice failed: the newest payment
 * intent's `last_payment_error`. The invoice itself does not carry it, and
 * `last_finalization_error` (read here until December 2026) is about
 * finalising the invoice, not paying it, so every row said "Payment failed".
 * Best effort: null on any error, and the row then says "Payment failed".
 */
async function declineForInvoice(invoiceId: string | null | undefined): Promise<DeclineLike | null> {
  if (!invoiceId) return null;
  try {
    const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
    const newest = [...payments.data]
      .filter((p) => p.payment?.type === "payment_intent")
      .sort((a, b) => b.created - a.created)[0];
    const pi = newest?.payment?.payment_intent;
    const piId = typeof pi === "string" ? pi : (pi?.id ?? null);
    if (!piId) return null;
    const intent = await stripe.paymentIntents.retrieve(piId);
    return (intent.last_payment_error as DeclineLike | null) ?? null;
  } catch (err) {
    console.error("[stripe/webhook] could not read the decline for invoice", invoiceId, err);
    return null;
  }
}

/** Resolve the local profile id for a Stripe customer. */
async function userIdForCustomer(customer: string | null): Promise<string | null> {
  if (!customer) return null;
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("stripe_customer_id", customer)
    .maybeSingle();
  return data?.id ?? null;
}

/** Human-readable payment method, e.g. "Visa ••4242 · Pro monthly". */
function describeInvoice(inv: Stripe.Invoice): string {
  const line = inv.lines?.data?.[0];
  const desc = line?.description ?? null;
  const brandLast4 = (
    inv as unknown as {
      payment_method_details?: { card?: { brand?: string; last4?: string } };
    }
  ).payment_method_details?.card;

  const parts: string[] = [];
  if (brandLast4?.brand && brandLast4?.last4) {
    parts.push(`${brandLast4.brand} ••${brandLast4.last4}`);
  }
  if (desc) parts.push(desc);
  return parts.join(" · ") || "Card · Stripe";
}

/**
 * Upsert one Stripe invoice into our table, keyed on stripe_invoice_id so
 * webhook retries and out-of-order delivery converge rather than duplicate.
 */
async function syncInvoice(inv: Stripe.Invoice, status: string) {
  const customerId = typeof inv.customer === "string" ? inv.customer : (inv.customer?.id ?? null);
  const userId = await userIdForCustomer(customerId);

  // A charge with no local profile is almost certainly test noise or a customer
  // created outside the app. Log rather than inventing an orphan row.
  if (!userId) {
    console.warn("[stripe/webhook] no profile for invoice customer", customerId);
    return;
  }

  // Resolving the charge behind an invoice has moved TWICE as the API evolved:
  // `invoice.charge` → `invoice.payment_intent` → the InvoicePayment sub-object.
  // Both of the older fields are now removed outright (they are absent from the
  // payload, not null), so reading only those yielded null on every invoice and
  // left syncRefund() unable to find the row to mark refunded.
  //
  // Try newest first, then the legacy fields, so this keeps working whichever
  // API version an event was created under.
  let chargeId = await chargeIdForInvoice(inv.id);

  if (!chargeId) {
    const invAny = inv as unknown as {
      charge?: string | { id: string };
      payment_intent?: string | { id: string };
    };
    chargeId =
      typeof invAny.charge === "string" ? invAny.charge : (invAny.charge?.id ?? null);
    if (!chargeId) {
      const pi =
        typeof invAny.payment_intent === "string"
          ? invAny.payment_intent
          : (invAny.payment_intent?.id ?? null);
      if (pi) chargeId = await chargeIdForPaymentIntent(pi);
    }
  }

  // A write-off keeps the reason the payment failed for (undefined = leave
  // the stored value alone, so the key is left out of the upsert).
  const reason = failureReasonFor(status, status === "failed" ? await declineForInvoice(inv.id) : null);
  const writtenOffAt = inv.status_transitions?.marked_uncollectible_at;

  const { error } = await supabaseAdmin.from("invoices").upsert(
    {
      ...(reason !== undefined ? { failure_reason: reason } : {}),
      ...(status === "written_off"
        ? { written_off_at: new Date((writtenOffAt ?? Date.now() / 1000) * 1000).toISOString() }
        : {}),
      stripe_invoice_id: inv.id,
      reference: inv.number ?? inv.id ?? "—",
      user_id: userId,
      type: "card",
      amount_gbp: toMajor(inv.amount_due || inv.total),
      status,
      due_at: inv.due_date ? new Date(inv.due_date * 1000).toISOString().slice(0, 10) : null,
      paid_at: status === "paid" ? new Date().toISOString() : null,
      method: describeInvoice(inv),
      stripe_charge_id: chargeId,
      attempt_count: inv.attempt_count ?? 0,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stripe_invoice_id" },
  );

  if (error) console.error("[stripe/webhook] invoice upsert failed", error);
}

/**
 * Mark the originating invoice refunded, and claw back any AI credit the refund
 * paid for.
 *
 * Matching is by charge id first, then by the PaymentIntent via the
 * topup_purchases row. The fallback exists because rows written before the
 * charge id was recorded have a null stripe_charge_id, and without it those
 * invoices would show "paid" forever after the money went back.
 *
 * A PARTIAL refund deliberately does not flip the status: "refunded" on a row
 * whose amount_gbp still reads the full charge would overstate refunded revenue
 * in admin_billing_summary. Partials are left as-is until there is somewhere
 * honest to record the refunded portion.
 */
async function syncRefund(charge: Stripe.Charge) {
  const refunded = charge.amount_refunded ?? 0;
  if (!charge.refunded && refunded === 0) return;

  const isFull = refunded >= charge.amount;
  if (!isFull) {
    console.warn(
      "[stripe/webhook] partial refund not mirrored locally",
      charge.id,
      `${refunded}/${charge.amount}`,
    );
    return;
  }

  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : (charge.payment_intent?.id ?? null);

  // Find the invoice by charge id, or by the session reference recorded against
  // the top-up purchase for the same PaymentIntent.
  let query = supabaseAdmin
    .from("invoices")
    .select("id, stripe_invoice_id")
    .eq("stripe_charge_id", charge.id);
  let { data: rows } = await query;

  if ((!rows || rows.length === 0) && paymentIntentId) {
    const { data: purchase } = await supabaseAdmin
      .from("topup_purchases")
      .select("user_id, created_at")
      .eq("stripe_payment_intent_id", paymentIntentId)
      .maybeSingle();
    if (purchase) {
      query = supabaseAdmin
        .from("invoices")
        .select("id, stripe_invoice_id")
        .eq("user_id", purchase.user_id)
        .eq("type", "topup")
        .eq("amount_gbp", charge.amount / 100)
        .is("stripe_charge_id", null);
      ({ data: rows } = await query);
    }
  }

  if (rows && rows.length > 0) {
    const { error } = await supabaseAdmin
      .from("invoices")
      .update({
        status: "refunded",
        stripe_charge_id: charge.id, // backfill so a repeat event matches directly
        updated_at: new Date().toISOString(),
      })
      .in(
        "id",
        rows.map((r) => r.id),
      );
    if (error) console.error("[stripe/webhook] refund sync failed", error);
  } else {
    console.warn("[stripe/webhook] refund had no matching invoice", charge.id);
  }

  // Take back the credit the refund undid. Without this the customer keeps
  // £1.50 of AI spend they are no longer paying for, until it expires at month
  // end. Only unspent credit is removed — see below.
  if (paymentIntentId) {
    await reverseTopUpCredit(paymentIntentId, charge.amount);
  }

  // A refunded subscription payment un-owes any ambassador payout it created.
  // Only while still 'unpaid' — see reverseReferralPayout.
  const customerId = typeof charge.customer === "string" ? charge.customer : (charge.customer?.id ?? null);
  const refundedUserId = await userIdForCustomer(customerId);
  if (refundedUserId) {
    await reverseReferralPayout(refundedUserId);
  }

  // And the commission that payment earned, if it was a subscription invoice.
  await reverseAmbassadorCommissions(
    (rows ?? [])
      .map((r) => (r as { stripe_invoice_id?: string | null }).stripe_invoice_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );

  // And the 4.5 resources pack, which reverseTopUpCredit cannot see: it only
  // matches the old credit_gbp grants. LAST, because it throws on a database
  // error (so Stripe retries) and must not skip the reversals above.
  if (paymentIntentId) {
    await reverseResourcesTopUp(paymentIntentId);
  }
}

/**
 * Remove the allowance grant created by a refunded top-up.
 *
 * Deleting the grant is right even if some of the credit has already been
 * spent: the ceiling is measured against real provider cost, so a partly-used
 * credit that is then refunded should stop subsidising further spend. We do not
 * claw back spend that already happened — that is a cost of doing business, and
 * billing a refunded customer for it would be worse.
 */
async function reverseTopUpCredit(paymentIntentId: string, amountPence: number) {
  const { data: purchase } = await supabaseAdmin
    .from("topup_purchases")
    .select("user_id, created_at")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();
  if (!purchase) return;

  // Match the specific grant this purchase created: same user, same amount,
  // bought (granted_by is null) rather than granted by an admin, and created in
  // the same moment. Belt and braces so a refund can't delete a goodwill grant.
  const { data: grants } = await supabaseAdmin
    .from("allowance_grants")
    .select("id")
    .eq("user_id", purchase.user_id)
    .eq("kind", "credit_gbp")
    .eq("amount", amountPence)
    .is("granted_by", null)
    .gte("created_at", new Date(new Date(purchase.created_at).getTime() - 60_000).toISOString())
    .lte("created_at", new Date(new Date(purchase.created_at).getTime() + 60_000).toISOString())
    .limit(1);

  if (grants && grants.length > 0) {
    const { error } = await supabaseAdmin
      .from("allowance_grants")
      .delete()
      .eq("id", grants[0].id);
    if (error) console.error("[stripe/webhook] could not reverse top-up credit", error);
  }
}

/**
 * Take back the resources a refunded 4.5 top up gave.
 *
 * The refund policy (clause 5) refunds a top up only while it is unspent, so
 * when the money goes back the resources must go too, or the teacher keeps
 * resources they are no longer paying for. Before this, a refunded
 * `resources_topup` kept its grant, because reverseTopUpCredit only looks for
 * the old `credit_gbp` kind.
 *
 * The grant has no link to the purchase row, so it is found the same way
 * reverseTopUpCredit finds its own: same user, same units, bought rather than
 * granted by an admin, created in the same minute (topUpGrantToReverse). Full
 * refunds only, which is all syncRefund reaches this from; an admin refunding
 * part of a top up leaves the resources alone. Deleting the grant lowers the
 * pool my_resources() reads, so a goodwill grant and spend already made are
 * untouched.
 */
async function reverseResourcesTopUp(paymentIntentId: string) {
  const { data: purchase } = await supabaseAdmin
    .from("topup_purchases")
    .select("user_id, units, created_at")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .eq("kind", "resources_topup")
    .maybeSingle();
  if (!purchase) return;

  const { data: grants, error: readErr } = await supabaseAdmin
    .from("allowance_grants")
    .select("id, user_id, kind, amount, granted_by, created_at")
    .eq("user_id", purchase.user_id)
    .eq("kind", "resources_topup");
  // A database error must not leave the resources with a refunded teacher:
  // throw, the handler answers 500 and Stripe retries. A retry is safe, since
  // a grant already deleted is simply not found the second time.
  if (readErr) throw readErr;

  const grantId = topUpGrantToReverse(
    { user_id: purchase.user_id, units: purchase.units, created_at: purchase.created_at },
    grants ?? [],
  );
  if (!grantId) {
    console.warn("[stripe/webhook] refunded resources top up had no matching grant", paymentIntentId);
    return;
  }
  const { error } = await supabaseAdmin.from("allowance_grants").delete().eq("id", grantId);
  if (error) throw error;
}

export async function POST(req: NextRequest) {
  const signature = req.headers.get("stripe-signature");
  if (!signature || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.error("[stripe/webhook] signature verification failed", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.subscription) {
          const sub = await stripe.subscriptions.retrieve(
            typeof session.subscription === "string"
              ? session.subscription
              : session.subscription.id,
          );
          // Carry the userId from the session in case it wasn't on the sub.
          if (session.client_reference_id && !sub.metadata?.userId) {
            sub.metadata = { ...sub.metadata, userId: session.client_reference_id };
          }
          await syncSubscription(sub);
          // An ambassador code typed into Stripe's own box: credit the
          // ambassador, and on a yearly plan swap to the yearly coupon.
          await reconcileAmbassadorDiscount(sub, sub.metadata?.userId ?? null);
          // What they made on the free tools while locked was waiting for this.
          // Idempotent, and never throws, so a Stripe retry costs nothing.
          if (sub.metadata?.userId) {
            await claimGuestWork(sub.metadata.userId, sub.metadata.userId);
          }
          // Only from this event, not customer.subscription.created: Checkout
          // completing is the single moment the trial began, and hanging it
          // off one event type keeps it to one send per checkout.
          if (startsTrial(sub)) {
            await reportTrialStart(sub.metadata?.userId ?? null);
          }
          // Same moment, same one-per-checkout reasoning: an annual trial is
          // told what it will be charged, when, and the way to monthly.
          if (startsAnnualTrial(sub)) {
            await sendAnnualTrialEmail(sub, sub.metadata?.userId ?? null);
          }
        } else if (session.mode === "payment" && session.metadata?.kind === "resources_topup") {
          // Jooma 4.5: a resources pack, never expiring.
          await grantResourcesTopUp(session);
        } else if (session.mode === "payment" && session.metadata?.kind === "credit_topup") {
          // One-off £1.50 AI credit. No subscription is involved, so this grants
          // an allowance row rather than changing the plan.
          await grantTopUpCredit(session);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        await syncSubscription(event.data.object as Stripe.Subscription);
        break;
      }

      // ── Invoice mirroring ──────────────────────────────────────────────
      // Access is never granted or revoked here — that stays with
      // syncSubscription above. These only keep the local invoice list and the
      // "failed payments" queue in step with Stripe.
      case "invoice.created":
      case "invoice.finalized": {
        await syncInvoice(event.data.object as Stripe.Invoice, "sent");
        break;
      }
      case "invoice.paid":
      case "invoice.payment_succeeded": {
        const inv = event.data.object as Stripe.Invoice;
        await syncInvoice(inv, "paid");
        await markPaymentFailed(inv, false);
        // Money has actually arrived, which is the moment an ambassador becomes
        // owed for this teacher. Idempotent: only ever writes the FIRST payment.
        await markReferralPaid(inv);
        // And what this payment earns them, month by month. Idempotent by the
        // ledger's unique indexes.
        await recordAmbassadorCommission(inv);

        // EXACTLY ONCE, VIA THE DATABASE RATHER THAN VIA THE EVENT TYPE.
        //
        // Stripe fires BOTH invoice.paid and invoice.payment_succeeded for a
        // single subscription payment, and they share this case block, so
        // everything here runs twice. The two calls above are immune by
        // construction: syncInvoice upserts on stripe_invoice_id, and
        // markReferralPaid is conditioned on first_paid_at being null.
        //
        // Reporting to Meta had no such guard, and it showed: one test
        // subscription produced TWO Purchase rows in Events Manager, both
        // carrying the same event_id. Meta is documented to collapse those
        // within 48 hours and probably does, but if it ever did not, every
        // purchase would count twice, reported revenue would double, and Meta's
        // delivery algorithm would bid against a figure that is not real. That
        // is the exact failure the specification's deduplication section exists
        // to prevent, and nobody would notice until they reconciled Meta against
        // Stripe.
        //
        // Gating on `event.type === "invoice.paid"` alone would fix the
        // duplicate and open a quieter hole: Stripe does not promise both events
        // arrive, so an invoice delivered only as invoice.payment_succeeded
        // would never be reported at all.
        //
        // So the guard is invoices.meta_reported_at, checked and stamped inside
        // reportPurchaseToMeta. BOTH event types call it, and whichever arrives
        // first does the work while the other finds the column already set and
        // returns. Exactly one report per invoice, and no dependence on which
        // event Stripe sends or in what order.
        //
        // LAST, and deliberately so: everything above writes to our own
        // database, and a third party being unreachable must not stop any of
        // it. This one never throws, so it cannot.
        await reportPurchaseToMeta(inv);
        break;
      }
      case "invoice.payment_failed": {
        await syncInvoice(event.data.object as Stripe.Invoice, "failed");
        await markPaymentFailed(event.data.object as Stripe.Invoice, true);
        break;
      }
      case "invoice.voided": {
        await syncInvoice(event.data.object as Stripe.Invoice, "void");
        break;
      }
      // Written off: from Admin, Payments & invoices (which marks it here
      // first) or straight in the Stripe dashboard. If the teacher pays it
      // later, invoice.paid above turns it paid.
      case "invoice.marked_uncollectible": {
        await syncInvoice(event.data.object as Stripe.Invoice, "written_off");
        break;
      }
      case "charge.refunded": {
        await syncRefund(event.data.object as Stripe.Charge);
        break;
      }

      default:
        // Ignore the many event types we don't act on.
        break;
    }
  } catch (err) {
    // Return 500 so Stripe retries — the handler is idempotent (it just writes
    // current state), so a retry is safe.
    console.error("[stripe/webhook] handler error", err);
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
