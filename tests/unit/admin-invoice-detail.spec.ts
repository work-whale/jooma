import { test, expect } from "@playwright/test";
import {
  buildInvoiceDetail,
  type InvoiceDetailRow,
  type StripeChargeLike,
  type StripeInvoiceLike,
} from "@/app/lib/admin/invoice-detail";

/*
 * The Payments & Invoices drawer. One pure function turns our invoices row,
 * plus whatever Stripe returned (or nothing), into the facts the drawer shows.
 * Rules under test:
 *   - dates come out oldest first, each only when it is known; one Paid
 *     date, Stripe's when it has one, else our mirror's
 *   - Stripe amounts are pence; the drawer shows pounds
 *   - a row with no Stripe link (school BACS invoice) still shows our dates
 *   - a Stripe failure is reported, never thrown, and our row still shows
 *   - refunds come from the charge; partial and full both shown
 *   - dashboard links use the test path for test mode objects
 */

const S = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const row = (o: Partial<InvoiceDetailRow> = {}): InvoiceDetailRow => ({
  id: "row-1",
  reference: "INV-2026-0001",
  type: "school",
  status: "paid",
  amount_gbp: 120,
  due_at: "2026-11-30",
  paid_at: "2026-11-20T10:00:00Z",
  method: "BACS",
  po_number: "PO-9",
  attempt_count: 0,
  failure_reason: null,
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
  stripe_invoice_id: null,
  stripe_charge_id: null,
  school_name: "Oak Primary",
  email: null,
  ...o,
});

const inv = (o: Partial<StripeInvoiceLike> = {}): StripeInvoiceLike => ({
  id: "in_1",
  number: "ABC-0001",
  livemode: true,
  currency: "gbp",
  created: S("2026-12-01T08:00:00Z"),
  due_date: null,
  period_start: S("2026-12-01T00:00:00Z"),
  period_end: S("2027-01-01T00:00:00Z"),
  subtotal: 1499,
  total: 1199,
  amount_paid: 1199,
  amount_due: 1199,
  attempt_count: 1,
  next_payment_attempt: null,
  billing_reason: "subscription_cycle",
  hosted_invoice_url: "https://invoice.stripe.com/i/abc",
  invoice_pdf: "https://pay.stripe.com/invoice/abc/pdf",
  status_transitions: { finalized_at: S("2026-12-01T09:00:00Z"), paid_at: S("2026-12-01T09:05:00Z"), voided_at: null, marked_uncollectible_at: null },
  lines: [{ description: "1 x Jooma Pro (at £14.99 / month)", amount: 1499 }],
  total_discount_amounts: [{ amount: 300 }],
  total_taxes: [],
  ...o,
});

const charge = (o: Partial<StripeChargeLike> = {}): StripeChargeLike => ({
  id: "ch_1",
  livemode: true,
  created: S("2026-12-01T09:05:00Z"),
  amount: 1199,
  amount_refunded: 0,
  receipt_url: "https://pay.stripe.com/receipts/abc",
  card: { brand: "visa", last4: "4242" },
  refunds: [],
  ...o,
});

test.describe("buildInvoiceDetail", () => {
  test("school invoice with no Stripe link shows our own dates oldest first", () => {
    const d = buildInvoiceDetail(row(), null, null, null);
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Paid", "Due"]);
    expect(d.dates[0].at).toBe("2026-11-01T09:00:00.000Z");
    expect(d.payer).toBe("Oak Primary");
    expect(d.lines).toEqual([]);
    expect(d.links.stripeDashboard).toBeNull();
    expect(d.stripeError).toBeNull();
    expect(d.amountGbp).toBe(120);
  });

  test("an unpaid invoice has no Paid date", () => {
    const d = buildInvoiceDetail(row({ status: "sent", paid_at: null }), null, null, null);
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Due"]);
  });

  test("Stripe invoice adds finalised, paid, period, lines and money in pounds", () => {
    const d = buildInvoiceDetail(
      row({ type: "card", stripe_invoice_id: "in_1", school_name: null, email: "t@x.com", created_at: "2026-12-01T08:00:01Z", due_at: null, paid_at: "2026-12-01T09:05:30Z" }),
      inv(),
      charge(),
      null,
    );
    expect(d.payer).toBe("t@x.com");
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Finalised", "Paid"]);
    // Stripe's paid time wins over our mirror's.
    expect(d.dates[2].at).toBe("2026-12-01T09:05:00.000Z");
    expect(d.period).toEqual({ start: "2026-12-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" });
    expect(d.lines).toEqual([{ description: "1 x Jooma Pro (at £14.99 / month)", amountGbp: 14.99 }]);
    expect(d.money).toEqual({ subtotalGbp: 14.99, discountGbp: 3, taxGbp: 0, totalGbp: 11.99, paidGbp: 11.99, dueGbp: 11.99 });
    expect(d.card).toEqual({ brand: "visa", last4: "4242" });
    expect(d.billingReason).toBe("Renewal");
    expect(d.links.hostedInvoice).toBe("https://invoice.stripe.com/i/abc");
    expect(d.links.pdf).toBe("https://pay.stripe.com/invoice/abc/pdf");
    expect(d.links.receipt).toBe("https://pay.stripe.com/receipts/abc");
    expect(d.links.stripeDashboard).toBe("https://dashboard.stripe.com/invoices/in_1");
  });

  test("test mode objects link to the test dashboard", () => {
    const d = buildInvoiceDetail(row({ stripe_invoice_id: "in_1" }), inv({ livemode: false }), null, null);
    expect(d.links.stripeDashboard).toBe("https://dashboard.stripe.com/test/invoices/in_1");
  });

  test("a top up with only a charge links to the payment, not an invoice", () => {
    const d = buildInvoiceDetail(row({ type: "topup", stripe_charge_id: "ch_1" }), null, charge({ livemode: false }), null);
    expect(d.links.stripeDashboard).toBe("https://dashboard.stripe.com/test/payments/ch_1");
    expect(d.card?.last4).toBe("4242");
  });

  test("refunds come out with dates and pounds, partial refund flagged", () => {
    const d = buildInvoiceDetail(
      row({ stripe_charge_id: "ch_1" }),
      null,
      charge({ amount_refunded: 500, refunds: [{ amount: 500, created: S("2026-12-03T12:00:00Z"), reason: "requested_by_customer", status: "succeeded" }] }),
      null,
    );
    expect(d.refunds).toEqual([{ amountGbp: 5, at: "2026-12-03T12:00:00.000Z", reason: "Requested by customer", status: "succeeded" }]);
    expect(d.refundedGbp).toBe(5);
    expect(d.fullyRefunded).toBe(false);
    expect(d.dates.map((x) => x.label)).toContain("Refunded");
  });

  test("full refund is flagged", () => {
    const d = buildInvoiceDetail(row(), null, charge({ amount_refunded: 1199, refunds: [{ amount: 1199, created: S("2026-12-03T12:00:00Z"), reason: null, status: "succeeded" }] }), null);
    expect(d.fullyRefunded).toBe(true);
    expect(d.refunds[0].reason).toBeNull();
  });

  test("failed payment shows attempts, next retry and our failure reason", () => {
    const d = buildInvoiceDetail(
      row({ status: "failed", paid_at: null, attempt_count: 2, failure_reason: "Card declined", stripe_invoice_id: "in_1" }),
      inv({ amount_paid: 0, attempt_count: 3, next_payment_attempt: S("2026-12-05T09:00:00Z"), status_transitions: { finalized_at: S("2026-12-01T09:00:00Z"), paid_at: null, voided_at: null, marked_uncollectible_at: null } }),
      null,
      null,
    );
    expect(d.attempts).toBe(3);
    expect(d.nextAttemptAt).toBe("2026-12-05T09:00:00.000Z");
    expect(d.failureReason).toBe("Card declined");
    expect(d.dates.map((x) => x.label)).not.toContain("Paid");
  });

  test("a Stripe error is reported and our row still shows", () => {
    const d = buildInvoiceDetail(row({ stripe_invoice_id: "in_1" }), null, null, "Stripe is down");
    expect(d.stripeError).toBe("Stripe is down");
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Paid", "Due"]);
    // Still link to Stripe by id even though we could not read it.
    expect(d.links.stripeDashboard).toBe("https://dashboard.stripe.com/invoices/in_1");
  });

  test("void and uncollectible dates appear when Stripe has them", () => {
    const d = buildInvoiceDetail(
      row({ status: "void", paid_at: null, due_at: null, stripe_invoice_id: "in_1" }),
      inv({ status_transitions: { finalized_at: null, paid_at: null, voided_at: S("2026-12-02T00:00:00Z"), marked_uncollectible_at: S("2026-12-01T12:00:00Z") } }),
      null,
      null,
    );
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Marked uncollectible", "Voided"]);
  });

  test("a written off payment shows when and why, and the date only once", () => {
    const d = buildInvoiceDetail(
      row({ status: "written_off", paid_at: null, due_at: null, stripe_invoice_id: "in_1", failure_reason: "Insufficient funds.", written_off_at: "2026-12-10T10:00:00Z", written_off_reason: "plan_ended" }),
      inv({ status_transitions: { finalized_at: null, paid_at: null, voided_at: null, marked_uncollectible_at: S("2026-12-10T09:59:58Z") } }),
      null,
      null,
    );
    expect(d.writtenOff).toEqual({ reason: "Plan already ended" });
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Written off"]);
    expect(d.failureReason).toBe("Insufficient funds.");
  });

  test("written off in Stripe only (our row behind) still shows Stripe's date", () => {
    const d = buildInvoiceDetail(
      row({ status: "failed", paid_at: null, due_at: null, stripe_invoice_id: "in_1" }),
      inv({ status_transitions: { finalized_at: null, paid_at: null, voided_at: null, marked_uncollectible_at: S("2026-12-10T09:59:58Z") } }),
      null,
      null,
    );
    expect(d.writtenOff).toBeNull();
    expect(d.dates.map((x) => x.label)).toEqual(["Raised", "Marked uncollectible"]);
  });

  test("unknown billing reason passes through readable, missing payer falls back", () => {
    const d = buildInvoiceDetail(row({ school_name: null, email: null }), inv({ billing_reason: "some_new_reason" }), null, null);
    expect(d.billingReason).toBe("Some new reason");
    expect(d.payer).toBe("Unknown");
  });
});
