/**
 * Which email "Email teacher" sends for a failed card payment, from the
 * subscription's status in Stripe. Pure; tests in
 * tests/unit/payment-failed-email.spec.ts.
 *
 *   past_due, unpaid        Stripe is still retrying: E14 "Update card".
 *   canceled, incomplete_expired, or no subscription
 *                           the plan has ended: the "moved to Free, come back
 *                           any time" email. Nothing is owed (paying an
 *                           invoice for a cancelled plan would take the money
 *                           and not give the plan back).
 *   anything else           active or trialing means they have paid; a status
 *                           we do not know is not guessed at. Nothing is sent.
 */

export type PaymentFailedEmailKind = "update_card" | "plan_ended";

export function paymentFailedEmailKind(subStatus: string | null): PaymentFailedEmailKind | null {
  if (subStatus === "past_due" || subStatus === "unpaid") return "update_card";
  if (subStatus === null || subStatus === "canceled" || subStatus === "incomplete_expired") return "plan_ended";
  return null;
}

/** What the confirm box calls each email. */
export const PAYMENT_FAILED_EMAIL_LABEL: Record<PaymentFailedEmailKind, string> = {
  update_card: "Update card reminder",
  plan_ended: "Moved to Free, come back any time",
};
