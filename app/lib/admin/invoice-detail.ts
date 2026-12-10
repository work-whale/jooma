/**
 * The Payments & Invoices drawer (admin Revenue page): everything we know about
 * one payment, from our `invoices` mirror plus a live read of Stripe.
 *
 * Our row is always there; Stripe is best effort. A school BACS invoice has no
 * Stripe side at all, a top up has a charge but no invoice, and a subscription
 * payment has both. When Stripe cannot be read the drawer still shows our row
 * and says why the rest is missing, so this function never throws.
 *
 * Stripe amounts are pence; everything returned is pounds. Pure.
 */

import { writeOffReasonLabel } from "./invoice-actions";

export interface InvoiceDetailRow {
  id: string;
  reference: string;
  type: string;
  status: string;
  amount_gbp: number;
  due_at: string | null;
  paid_at: string | null;
  method: string | null;
  po_number: string | null;
  attempt_count: number;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  stripe_invoice_id: string | null;
  stripe_charge_id: string | null;
  school_name: string | null;
  email: string | null;
  /** Set when an admin wrote the payment off (migration 20261210000000). */
  written_off_at?: string | null;
  written_off_reason?: string | null;
}

/** The slice of Stripe.Invoice the drawer reads, flattened by the route. */
export interface StripeInvoiceLike {
  id: string;
  number: string | null;
  livemode: boolean;
  currency: string;
  created: number;
  due_date: number | null;
  period_start: number;
  period_end: number;
  subtotal: number;
  total: number;
  amount_paid: number;
  amount_due: number;
  attempt_count: number;
  next_payment_attempt: number | null;
  billing_reason: string | null;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
  status_transitions: {
    finalized_at: number | null;
    paid_at: number | null;
    voided_at: number | null;
    marked_uncollectible_at: number | null;
  };
  lines: { description: string | null; amount: number }[];
  total_discount_amounts: { amount: number }[] | null;
  total_taxes: { amount: number }[] | null;
}

/** The slice of Stripe.Charge the drawer reads, flattened by the route. */
export interface StripeChargeLike {
  id: string;
  livemode: boolean;
  created: number;
  amount: number;
  amount_refunded: number;
  receipt_url: string | null;
  card: { brand: string; last4: string } | null;
  refunds: { amount: number; created: number; reason: string | null; status: string | null }[];
}

export interface InvoiceDetail {
  id: string;
  reference: string;
  stripeNumber: string | null;
  type: string;
  status: string;
  payer: string;
  amountGbp: number;
  method: string | null;
  poNumber: string | null;
  billingReason: string | null;
  /** Oldest first. Only dates we actually know. */
  dates: { label: string; at: string }[];
  period: { start: string; end: string } | null;
  lines: { description: string; amountGbp: number }[];
  money: {
    subtotalGbp: number;
    discountGbp: number;
    taxGbp: number;
    totalGbp: number;
    paidGbp: number;
    dueGbp: number;
  } | null;
  card: { brand: string; last4: string } | null;
  refunds: { amountGbp: number; at: string; reason: string | null; status: string | null }[];
  refundedGbp: number;
  fullyRefunded: boolean;
  attempts: number;
  nextAttemptAt: string | null;
  failureReason: string | null;
  /** Written off here, with the reason the admin picked. */
  writtenOff: { reason: string } | null;
  links: {
    hostedInvoice: string | null;
    pdf: string | null;
    receipt: string | null;
    stripeDashboard: string | null;
  };
  stripeError: string | null;
}

const pounds = (pence: number) => Math.round(pence) / 100;
const iso = (s: string) => new Date(s).toISOString();
const fromUnix = (n: number) => new Date(n * 1000).toISOString();
const sum = (xs: { amount: number }[] | null) => (xs ?? []).reduce((a, x) => a + x.amount, 0);

const REASONS: Record<string, string> = {
  subscription_create: "First payment",
  subscription_cycle: "Renewal",
  subscription_update: "Plan change",
  subscription_threshold: "Usage threshold",
  manual: "Manual invoice",
  upcoming: "Upcoming",
};

/** snake_case to "Sentence case". */
function readable(s: string): string {
  const t = s.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function dashboardUrl(path: "invoices" | "payments", id: string, live: boolean): string {
  return `https://dashboard.stripe.com/${live ? "" : "test/"}${path}/${id}`;
}

/**
 * @param keyIsLive whether the server's Stripe key is live; used for the
 *   dashboard link only when Stripe could not be read to tell us.
 */
export function buildInvoiceDetail(
  row: InvoiceDetailRow,
  invoice: StripeInvoiceLike | null,
  charge: StripeChargeLike | null,
  stripeError: string | null,
  keyIsLive = true,
): InvoiceDetail {
  const dates: { label: string; at: string }[] = [{ label: "Raised", at: iso(row.created_at) }];
  const st = invoice?.status_transitions;
  if (st?.finalized_at) dates.push({ label: "Finalised", at: fromUnix(st.finalized_at) });

  // One Paid date: Stripe's own when it has one, else our mirror's.
  const paidAt = st?.paid_at ? fromUnix(st.paid_at) : row.paid_at ? iso(row.paid_at) : null;
  if (paidAt) dates.push({ label: "Paid", at: paidAt });

  // Our write-off and Stripe's "uncollectible" are the same event (the route
  // does both), so show ours when we have it and Stripe's only when our row
  // is behind (written off in the Stripe dashboard, webhook not ticked).
  if (row.written_off_at) dates.push({ label: "Written off", at: iso(row.written_off_at) });
  else if (st?.marked_uncollectible_at) dates.push({ label: "Marked uncollectible", at: fromUnix(st.marked_uncollectible_at) });
  if (st?.voided_at) dates.push({ label: "Voided", at: fromUnix(st.voided_at) });

  const refunds = (charge?.refunds ?? []).map((r) => ({
    amountGbp: pounds(r.amount),
    at: fromUnix(r.created),
    reason: r.reason ? readable(r.reason) : null,
    status: r.status,
  }));
  for (const r of refunds) dates.push({ label: "Refunded", at: r.at });

  // due_at is a plain date; read it as the start of that day UTC.
  const due = invoice?.due_date ? fromUnix(invoice.due_date) : row.due_at ? iso(`${row.due_at.slice(0, 10)}T00:00:00Z`) : null;
  if (due) dates.push({ label: "Due", at: due });

  // Stable sort keeps the insertion order for equal times.
  dates.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const live = invoice?.livemode ?? charge?.livemode ?? keyIsLive;
  const invoiceId = invoice?.id ?? row.stripe_invoice_id;
  const chargeId = charge?.id ?? row.stripe_charge_id;
  const stripeDashboard = invoiceId
    ? dashboardUrl("invoices", invoiceId, live)
    : chargeId
      ? dashboardUrl("payments", chargeId, live)
      : null;

  return {
    id: row.id,
    reference: row.reference,
    stripeNumber: invoice?.number ?? null,
    type: row.type,
    status: row.status,
    payer: row.school_name ?? row.email ?? "Unknown",
    amountGbp: Number(row.amount_gbp),
    method: row.method,
    poNumber: row.po_number,
    billingReason: invoice?.billing_reason ? (REASONS[invoice.billing_reason] ?? readable(invoice.billing_reason)) : null,
    dates,
    period: invoice ? { start: fromUnix(invoice.period_start), end: fromUnix(invoice.period_end) } : null,
    lines: (invoice?.lines ?? []).map((l) => ({ description: l.description ?? "Item", amountGbp: pounds(l.amount) })),
    money: invoice
      ? {
          subtotalGbp: pounds(invoice.subtotal),
          discountGbp: pounds(sum(invoice.total_discount_amounts)),
          taxGbp: pounds(sum(invoice.total_taxes)),
          totalGbp: pounds(invoice.total),
          paidGbp: pounds(invoice.amount_paid),
          dueGbp: pounds(invoice.amount_due),
        }
      : null,
    card: charge?.card ?? null,
    refunds,
    refundedGbp: pounds(charge?.amount_refunded ?? 0),
    fullyRefunded: Boolean(charge && charge.amount > 0 && charge.amount_refunded >= charge.amount),
    attempts: Math.max(invoice?.attempt_count ?? 0, row.attempt_count ?? 0),
    nextAttemptAt: invoice?.next_payment_attempt ? fromUnix(invoice.next_payment_attempt) : null,
    failureReason: row.failure_reason,
    writtenOff: row.written_off_at ? { reason: writeOffReasonLabel(row.written_off_reason) } : null,
    links: {
      hostedInvoice: invoice?.hosted_invoice_url ?? null,
      pdf: invoice?.invoice_pdf ?? null,
      receipt: charge?.receipt_url ?? null,
      stripeDashboard,
    },
    stripeError,
  };
}
