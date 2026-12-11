import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/app/lib/auth/admin-route";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import { stripe } from "@/app/lib/stripe";
import { sendBroadcastEmail, sendTemplate } from "@/app/lib/email";
import { lifecycleOutgoing, renderLifecycleEmail } from "@/app/lib/lifecycle-emails";
import { PAYMENT_FAILED_EMAIL_LABEL, paymentFailedEmailKind, type PaymentFailedEmailKind } from "@/app/lib/billing/payment-failed-email";

// "Email teacher" on a failed card payment, Admin, Payments & invoices.
//
// Which email depends on the subscription in Stripe (paymentFailedEmailKind):
// still being retried gets E14 "Update card"; already ended gets "moved to
// Free, come back any time"; active again gets nothing. `dryRun: true`
// answers which one without sending, for the confirm box.
//
// Sent because an admin chose to, so the lifecycle switch in Admin, Emails
// does not apply; the email_templates pause on payment_failed_plan_ended
// does (sendTemplate honours it). Once a day per payment at most, logged by
// admin_log_invoice_email().

const ID = /^[0-9a-f-]{36}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN_NAMES: Record<string, string> = { standard: "Standard", pro: "Pro", max: "Max" };

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The subscription's status, or null when there is none (or no Stripe invoice). */
async function subscriptionStatus(stripeInvoiceId: string | null): Promise<string | null> {
  if (!stripeInvoiceId) return null;
  const inv = await stripe.invoices.retrieve(stripeInvoiceId);
  const sub = inv.parent?.subscription_details?.subscription;
  const subId = typeof sub === "string" ? sub : (sub?.id ?? null);
  if (!subId) return null;
  return (await stripe.subscriptions.retrieve(subId)).status;
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminRoute("see_money");
  if (gate.error) return gate.error;

  const { id } = await ctx.params;
  if (!ID.test(id)) return refuse("No such payment.", 404);
  const body = (await req.json().catch(() => ({}))) as { dryRun?: unknown };
  const dryRun = body?.dryRun === true;

  const { data: row } = await supabaseAdmin
    .from("invoices")
    .select("id, type, status, user_id, stripe_invoice_id, last_emailed_at")
    .eq("id", id)
    .maybeSingle();
  if (!row) return refuse("No such payment.", 404);
  if (row.type !== "card" || row.status !== "failed") {
    return refuse("Only a failed card payment can be emailed about.", 409);
  }
  if (!row.user_id) return refuse("No Jooma account is linked to this payment.", 409);
  if (row.last_emailed_at && Date.now() - new Date(row.last_emailed_at).getTime() < DAY_MS) {
    return refuse("Already emailed today.", 429);
  }

  const { data: auth } = await supabaseAdmin.auth.admin.getUserById(row.user_id);
  const to = auth?.user?.email;
  if (!to) return refuse("No email on file.", 409);

  let kind: PaymentFailedEmailKind | null;
  try {
    kind = paymentFailedEmailKind(await subscriptionStatus(row.stripe_invoice_id));
  } catch (err) {
    console.error("[admin/invoice-email] could not read Stripe", row.stripe_invoice_id, err);
    return refuse("Could not reach Stripe. Nothing was sent.", 502);
  }
  if (!kind) return refuse("This plan is active again, nothing to send.", 409);

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("first_name, plan")
    .eq("id", row.user_id)
    .maybeSingle();
  const firstName = profile?.first_name ?? "";

  const e14 = () =>
    renderLifecycleEmail("E14", {
      firstName,
      trialEnds: "",
      trialEndsDay: "",
      made: 0,
      hours: 0,
      plan: PLAN_NAMES[profile?.plan ?? ""] ?? "your plan",
      resources: 0,
      refill: "",
      planEnds: "",
    });

  const subject = kind === "update_card" ? e14().subject : "Your payment didn't go through";
  if (dryRun) return NextResponse.json({ kind, label: PAYMENT_FAILED_EMAIL_LABEL[kind], subject, to });

  let sent: boolean;
  if (kind === "update_card") {
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://jooma.ai";
    const out = lifecycleOutgoing(e14(), site);
    sent = (await sendBroadcastEmail(to, out.rendered, out.opts)).status === "sent";
  } else {
    sent = await sendTemplate("payment_failed_plan_ended", to, { firstName });
  }
  if (!sent) return refuse("Email not sent. Check Admin, Emails & templates in case it is paused.", 502);

  const { error } = await gate.supabase.rpc("admin_log_invoice_email", { inv_id: id, p_kind: kind });
  if (error) console.error("[admin/invoice-email] sent but could not log", id, error);

  return NextResponse.json({ ok: true, kind });
}
