/**
 * Why a card payment failed, in words an admin can act on.
 *
 * Stripe keeps the reason on the payment intent's `last_payment_error`: a
 * `decline_code` from the bank, sometimes an `advice_code` saying whether a
 * retry can work, and for some failures only a top level `code`. Until
 * December 2026 the webhook read `last_finalization_error` (which is about
 * finalising the invoice, not paying it) and stored "Payment failed" for
 * every row.
 *
 * Deliberately import free and plain TypeScript: the backfill script
 * (`scripts/backfill-decline-reasons.mjs`) imports this file directly under
 * Node's type stripping, with no bundler to resolve `@/` paths.
 */

export type DeclineLike = {
  code?: string | null;
  decline_code?: string | null;
  advice_code?: string | null;
  message?: string | null;
};

const NO_REASON = "Declined by the bank, no reason given.";
const SECURITY_CHECK = "The bank asked for a security check the teacher did not complete.";
const LOST = "Card reported lost or stolen.";

/** Keyed on decline_code first, then the top level code. */
const REASONS: Record<string, string> = {
  insufficient_funds: "Insufficient funds.",
  expired_card: "Card expired.",
  lost_card: LOST,
  stolen_card: LOST,
  pickup_card: LOST,
  authentication_required: SECURITY_CHECK,
  incorrect_cvc: "Wrong security code.",
  invalid_cvc: "Wrong security code.",
  incorrect_number: "Wrong card number.",
  invalid_expiry_month: "Wrong expiry date.",
  invalid_expiry_year: "Wrong expiry date.",
  card_velocity_exceeded: "Card limit reached.",
  withdrawal_count_limit_exceeded: "Card limit reached.",
  card_not_supported: "This card does not accept this kind of payment.",
  currency_not_supported: "This card does not accept payments in pounds.",
  processing_error: "A processing error at the bank.",
  fraudulent: "Blocked as possible fraud.",
  do_not_honor: NO_REASON,
  generic_decline: NO_REASON,
  card_declined: NO_REASON,
};

const ADVICE: Record<string, string> = {
  try_again_later: "The bank says try again later.",
  do_not_try_again: "The bank says do not retry.",
  confirm_card_data: "The teacher needs to re-enter their card details.",
};

export function describeDecline(err: DeclineLike | null | undefined): string {
  if (!err) return "Payment failed";
  const reason =
    (err.decline_code ? REASONS[err.decline_code] : undefined) ??
    (err.code ? REASONS[err.code] : undefined) ??
    (err.message?.trim() || null);
  if (!reason) return "Payment failed";
  const advice = err.advice_code ? ADVICE[err.advice_code] : undefined;
  return advice ? `${reason} ${advice}` : reason;
}

/**
 * The `failure_reason` to store for an invoice in `status`.
 * `undefined` means leave whatever is stored: a write-off keeps the reason the
 * payment failed for.
 */
export function failureReasonFor(status: string, decline: DeclineLike | null): string | null | undefined {
  if (status === "written_off") return undefined;
  if (status === "failed") return describeDecline(decline);
  return null;
}
