/**
 * The buttons a payment gets on Admin, Payments & invoices, and what the
 * write-off route does for each state of the Stripe invoice. Pure, so the
 * rules are unit tested (tests/unit/invoice-actions.spec.ts).
 *
 * Mark paid is for school (BACS) invoices only. On a card or top-up payment
 * it changed our row and left Stripe saying the money was still owed; Stripe
 * marks those paid itself, by webhook. The database refuses it too
 * (admin_set_invoice_status, migration 20261210000000).
 */

export type InvoiceAction = "mark_paid" | "write_off" | "email";

const OPEN_SCHOOL = new Set(["draft", "sent", "overdue", "failed"]);

export function invoiceActions(row: { type: string; status: string }): InvoiceAction[] {
  if (row.type === "school") return OPEN_SCHOOL.has(row.status) ? ["mark_paid"] : [];
  if (row.status !== "failed") return [];
  // A top-up is a one-off purchase: there is no plan to tell the teacher about.
  return row.type === "card" ? ["write_off", "email"] : ["write_off"];
}

export type WriteOffStep = "mark_uncollectible" | "already_uncollectible" | "no_stripe" | "refuse_paid" | "refuse_void";

/** What to do in Stripe before writing a payment off here. */
export function writeOffStep(stripeStatus: string | null): WriteOffStep {
  if (stripeStatus === null) return "no_stripe";
  if (stripeStatus === "open") return "mark_uncollectible";
  if (stripeStatus === "uncollectible") return "already_uncollectible";
  if (stripeStatus === "paid") return "refuse_paid";
  // void, or a draft that never went out: nothing to write off.
  return "refuse_void";
}

export type WriteOffReason = "plan_ended" | "teacher_stopped" | "duplicate" | "other";

/** Same ids as admin_write_off_invoice() accepts. */
export const WRITE_OFF_REASONS: { id: WriteOffReason; label: string }[] = [
  { id: "plan_ended", label: "Plan already ended" },
  { id: "teacher_stopped", label: "Teacher asked to stop" },
  { id: "duplicate", label: "Duplicate or test charge" },
  { id: "other", label: "Other" },
];

export function isWriteOffReason(value: unknown): value is WriteOffReason {
  return WRITE_OFF_REASONS.some((r) => r.id === value);
}

export function writeOffReasonLabel(id: string | null | undefined): string {
  if (!id) return "No reason given";
  return WRITE_OFF_REASONS.find((r) => r.id === id)?.label ?? id;
}
