import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/app/lib/auth/admin-route";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import { stripe } from "@/app/lib/stripe";
import { isWriteOffReason, writeOffStep } from "@/app/lib/admin/invoice-actions";

// Write off a failed card or top-up payment: Stripe first (mark the invoice
// uncollectible, so it stops counting as owed there too), then our row via
// admin_write_off_invoice(), which checks issue_refunds again, records the
// reason and writes the audit log.
//
// Stripe first because it is the side that can refuse: a teacher who paid
// between page load and click shows as paid there, and we must not write off
// money that came in. If Stripe succeeds and our RPC then fails, the
// invoice.marked_uncollectible webhook brings our row along (once that event
// is ticked on the endpoint), and pressing Write off again carries on from
// "already uncollectible".

const ID = /^[0-9a-f-]{36}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminRoute("issue_refunds");
  if (gate.error) return gate.error;

  const { id } = await ctx.params;
  if (!ID.test(id)) return NextResponse.json({ error: "No such payment." }, { status: 404 });

  const body = (await req.json().catch(() => null)) as { reason?: unknown } | null;
  if (!isWriteOffReason(body?.reason)) {
    return NextResponse.json({ error: "Pick a reason." }, { status: 400 });
  }

  const { data: row } = await supabaseAdmin
    .from("invoices")
    .select("id, status, type, stripe_invoice_id")
    .eq("id", id)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: "No such payment." }, { status: 404 });
  if (row.status !== "failed" || row.type === "school") {
    return NextResponse.json({ error: "Only a failed card payment can be written off." }, { status: 409 });
  }

  if (row.stripe_invoice_id) {
    let stripeStatus: string | null;
    try {
      const inv = await stripe.invoices.retrieve(row.stripe_invoice_id as string);
      stripeStatus = inv.status ?? "draft";
    } catch (err) {
      console.error("[admin/write-off] could not read the Stripe invoice", row.stripe_invoice_id, err);
      return NextResponse.json({ error: "Could not reach Stripe. Nothing was changed." }, { status: 502 });
    }

    const step = writeOffStep(stripeStatus);
    if (step === "refuse_paid") {
      return NextResponse.json({ error: "Stripe shows this as paid. Refresh the page." }, { status: 409 });
    }
    if (step === "refuse_void") {
      return NextResponse.json({ error: "Stripe shows this as cancelled, so there is nothing to write off." }, { status: 409 });
    }
    if (step === "mark_uncollectible") {
      try {
        await stripe.invoices.markUncollectible(row.stripe_invoice_id as string);
      } catch (err) {
        console.error("[admin/write-off] markUncollectible failed", row.stripe_invoice_id, err);
        return NextResponse.json({ error: "Stripe would not write this off. Nothing was changed." }, { status: 502 });
      }
    }
  }

  const { error } = await gate.supabase.rpc("admin_write_off_invoice", { inv_id: id, p_reason: body!.reason });
  if (error) {
    console.error("[admin/write-off] admin_write_off_invoice failed", id, error);
    return NextResponse.json(
      {
        error: row.stripe_invoice_id
          ? "Stripe is updated, but this page could not save it. Try again in a moment."
          : error.message,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
