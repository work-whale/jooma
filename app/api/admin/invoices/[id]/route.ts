import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { requireAdminRoute } from "@/app/lib/auth/admin-route";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import { stripe } from "@/app/lib/stripe";
import {
  buildInvoiceDetail,
  type InvoiceDetailRow,
  type StripeChargeLike,
  type StripeInvoiceLike,
} from "@/app/lib/admin/invoice-detail";

// The Payments & Invoices drawer: one payment in full.
//
// Read only. Our `invoices` row is read with the service role, so the
// see_money check below is the boundary (the page itself is see_money too).
// Stripe is read live and best effort: a school BACS invoice has nothing
// there, and if Stripe is down the drawer still shows our row and says so.

const ID = /^[0-9a-f-]{36}$/i;

function flattenInvoice(inv: Stripe.Invoice): StripeInvoiceLike {
  return {
    id: inv.id ?? "",
    number: inv.number,
    livemode: inv.livemode,
    currency: inv.currency,
    created: inv.created,
    due_date: inv.due_date,
    period_start: inv.period_start,
    period_end: inv.period_end,
    subtotal: inv.subtotal,
    total: inv.total,
    amount_paid: inv.amount_paid,
    amount_due: inv.amount_due,
    attempt_count: inv.attempt_count,
    next_payment_attempt: inv.next_payment_attempt,
    billing_reason: inv.billing_reason,
    hosted_invoice_url: inv.hosted_invoice_url ?? null,
    invoice_pdf: inv.invoice_pdf ?? null,
    status_transitions: inv.status_transitions,
    lines: inv.lines.data.map((l) => ({ description: l.description, amount: l.amount })),
    total_discount_amounts: inv.total_discount_amounts,
    total_taxes: inv.total_taxes,
  };
}

/** The charge behind an invoice: the default paid payment, else any paid one. */
async function chargeIdForInvoice(invoiceId: string): Promise<string | null> {
  const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
  const paid = payments.data.filter((p) => p.status === "paid");
  const best = paid.find((p) => p.is_default) ?? paid[0];
  if (best?.payment?.type !== "payment_intent") return null;
  const pi = best.payment.payment_intent;
  const piId = typeof pi === "string" ? pi : (pi?.id ?? null);
  if (!piId) return null;
  const intent = await stripe.paymentIntents.retrieve(piId);
  const latest = intent.latest_charge;
  return typeof latest === "string" ? latest : (latest?.id ?? null);
}

async function loadCharge(chargeId: string): Promise<StripeChargeLike> {
  const [ch, refunds] = await Promise.all([
    stripe.charges.retrieve(chargeId),
    stripe.refunds.list({ charge: chargeId, limit: 20 }),
  ]);
  const card = ch.payment_method_details?.card;
  return {
    id: ch.id,
    livemode: ch.livemode,
    created: ch.created,
    amount: ch.amount,
    amount_refunded: ch.amount_refunded,
    receipt_url: ch.receipt_url,
    card: card ? { brand: card.brand ?? "card", last4: card.last4 ?? "" } : null,
    refunds: refunds.data.map((r) => ({ amount: r.amount, created: r.created, reason: r.reason, status: r.status })),
  };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminRoute("see_money");
  if (gate.error) return gate.error;

  const { id } = await ctx.params;
  if (!ID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: inv, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, reference, type, status, amount_gbp, due_at, paid_at, method, po_number, attempt_count, failure_reason, created_at, updated_at, stripe_invoice_id, stripe_charge_id, written_off_at, written_off_reason, user_id, schools(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not read the invoice." }, { status: 500 });
  if (!inv) return NextResponse.json({ error: "Not found." }, { status: 404 });

  let email: string | null = null;
  if (inv.user_id) {
    const { data } = await supabaseAdmin.auth.admin.getUserById(inv.user_id);
    email = data.user?.email ?? null;
  }
  const school = inv.schools as { name: string } | { name: string }[] | null;
  const schoolName = Array.isArray(school) ? (school[0]?.name ?? null) : (school?.name ?? null);

  const row: InvoiceDetailRow = { ...inv, school_name: schoolName, email };

  let stripeInvoice: StripeInvoiceLike | null = null;
  let charge: StripeChargeLike | null = null;
  let stripeError: string | null = null;
  try {
    if (inv.stripe_invoice_id) {
      stripeInvoice = flattenInvoice(await stripe.invoices.retrieve(inv.stripe_invoice_id));
    }
    const chargeId = inv.stripe_charge_id ?? (inv.stripe_invoice_id ? await chargeIdForInvoice(inv.stripe_invoice_id) : null);
    if (chargeId) charge = await loadCharge(chargeId);
  } catch (err) {
    console.error("[admin/invoices] could not read Stripe for invoice", id, err);
    stripeError = err instanceof Error ? err.message : "Could not reach Stripe.";
  }

  const keyIsLive = (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live");
  return NextResponse.json(buildInvoiceDetail(row, stripeInvoice, charge, stripeError, keyIsLive));
}
