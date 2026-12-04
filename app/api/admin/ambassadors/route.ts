import { NextRequest, NextResponse } from "next/server";
import { requireAdminRoute } from "@/app/lib/auth/admin-route";
import { stripe } from "@/app/lib/stripe";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import { sendTemplate } from "@/app/lib/email";
import { isUndeliverable } from "@/app/lib/email-templates/broadcast";
import { validateAdminNotes } from "@/app/lib/ambassador-profile";

// Record ambassador payouts, pause or resume an ambassador, and end an
// agreement: for inactivity (clauses 5 and 6), early with 30 days' notice
// (clause 3), or at once for a broken rule (clause 9).
//
// Ambassadors are no longer created here. They arrive through the programme's
// link (/ambassador) and an application, approved in
// /api/admin/ambassadors/applications/[id].
//
// The payout state is deliberately manual. Jooma never moves money here; an
// admin records that they have paid someone out of band. Each commission row is
// one month of one teacher (or a yearly one-off), so payouts are recorded month
// by month.

export async function PATCH(req: NextRequest) {
  const gate = await requireAdminRoute("change_plan");
  if (gate.error) return gate.error;

  let body: {
    commissionId?: string;
    status?: string;
    ambassadorId?: string;
    period?: string;
    markAllPaid?: boolean;
    ambassadorStatus?: string;
    endForInactivity?: boolean;
    endWithNotice?: boolean;
    endForBreach?: boolean;
    reason?: string;
    applicationId?: string;
    channel?: string;
    verified?: boolean;
    notes?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // The admin's private note on an ambassador (shown in their profile). Blank
  // clears it. It never touches status, money or the agreement.
  if (body.ambassadorId && "notes" in body) {
    const checked = validateAdminNotes(body.notes);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    // The service role, after the gate: signed-in users hold no grant on
    // ambassadors at all (it is read and written through definer functions),
    // so the admin's own client is refused with "permission denied".
    const { data: saved, error } = await supabaseAdmin
      .from("ambassadors")
      .update({ notes: checked.notes, updated_at: new Date().toISOString() })
      .eq("id", body.ambassadorId)
      .select("id");
    if (error) {
      console.error("[admin/ambassadors] note update failed", error.message);
      return NextResponse.json({ error: "Could not save the note." }, { status: 400 });
    }
    if (!saved || saved.length === 0) {
      return NextResponse.json({ error: "No such ambassador." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, notes: checked.notes });
  }

  // A channel checked by hand, or unchecked. The RPC refuses a channel the
  // applicant never gave.
  if (body.applicationId && body.channel) {
    const { data: verified, error } = await gate.supabase.rpc("admin_set_channel_verified", {
      p_application_id: body.applicationId,
      p_channel: body.channel,
      p_verified: body.verified === true,
    });
    if (error) {
      console.error("[admin/ambassadors] channel verification failed", error);
      return NextResponse.json(
        { error: error.message || "Could not update that channel." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, verified });
  }

  // One commission row paid or unpaid. The RPC refuses a refunded row.
  if (body.commissionId) {
    const { error } = await gate.supabase.rpc("admin_set_commission_status", {
      p_id: body.commissionId,
      p_status: String(body.status ?? ""),
    });
    if (error) {
      console.error("[admin/ambassadors] payout update failed", error);
      return NextResponse.json(
        { error: error.message || "Could not update the payout." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true });
  }

  // Everything owed to one ambassador for one month.
  if (body.ambassadorId && body.markAllPaid) {
    if (!/^\d{4}-\d{2}-01$/.test(String(body.period ?? ""))) {
      return NextResponse.json({ error: "Choose a month." }, { status: 400 });
    }
    const { data: moved, error } = await gate.supabase.rpc("admin_mark_commissions_paid", {
      p_ambassador_id: body.ambassadorId,
      p_period: body.period,
    });
    if (error) {
      console.error("[admin/ambassadors] mark all paid failed", error);
      return NextResponse.json(
        { error: error.message || "Could not record the payout." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, moved });
  }

  // End early: with 30 days' notice (clause 3), or at once because a clause 9
  // rule was broken. Both RPCs set status 'ended' and the agreement end date,
  // which is what stops commission (commissionForInvoice pays nothing after
  // it). Here the codes are switched off in Stripe and the written notice
  // goes out.
  if (body.ambassadorId && (body.endWithNotice || body.endForBreach)) {
    const reason = String(body.reason ?? "").trim();
    if (!reason) {
      return NextResponse.json({ error: "Give the reason. It goes in the written notice." }, { status: 400 });
    }
    const breach = Boolean(body.endForBreach);
    const { data: ended, error } = await gate.supabase.rpc(
      breach ? "admin_end_ambassador_for_breach" : "admin_end_ambassador_with_notice",
      { p_id: body.ambassadorId, p_reason: reason },
    );
    if (error) {
      console.error("[admin/ambassadors] end early failed", error);
      return NextResponse.json({ error: error.message || "Could not end the agreement." }, { status: 400 });
    }
    const result = ended as {
      promotion_code_ids: string[];
      agreement_ends_at?: string;
      forfeited_pence?: number;
    };

    // Already ended in the database, so a Stripe failure is logged, not undone:
    // claim_ambassador_code and the webhook credit nobody on an ended code.
    await setCodesActive(result.promotion_code_ids ?? [], false);

    const emailed = await sendEarlyEndNotice(
      body.ambassadorId,
      reason,
      breach ? null : (result.agreement_ends_at ?? null),
    );
    return NextResponse.json({ ok: true, emailed, forfeitedPence: result.forfeited_pence ?? 0 });
  }

  // End for inactivity, once the review has run out. The RPC refuses anything
  // earlier, ends the status and moves free Pro to the end of the month; here
  // the code is switched off in Stripe and the written notice goes out.
  if (body.ambassadorId && body.endForInactivity) {
    const reason = String(body.reason ?? "").trim();
    if (!reason) {
      return NextResponse.json({ error: "Give the reason. It goes in the written notice." }, { status: 400 });
    }
    const { data: ended, error } = await gate.supabase.rpc("admin_end_ambassador_for_inactivity", {
      p_id: body.ambassadorId,
      p_reason: reason,
    });
    if (error) {
      console.error("[admin/ambassadors] end for inactivity failed", error);
      return NextResponse.json(
        { error: error.message || "Could not end the agreement." },
        { status: 400 },
      );
    }
    const result = ended as { pro_until: string | null; promotion_code_ids: string[] };

    // Already ended in the database, so a Stripe failure is logged, not
    // undone: claim_ambassador_code already refuses an ended code, and the
    // webhook credits nobody for it.
    await setCodesActive(result.promotion_code_ids ?? [], false);

    const emailed = await sendEndedNotice(body.ambassadorId, reason, result.pro_until);
    return NextResponse.json({ ok: true, emailed });
  }

  // Pause or resume. Stops new claims without touching existing referrals, and
  // switches the code off (or back on) in Stripe, so a paused code no longer
  // gives anyone the discount at checkout either.
  if (body.ambassadorId) {
    const status = String(body.ambassadorStatus ?? "");
    if (status !== "active" && status !== "paused") {
      return NextResponse.json({ error: "Unknown status." }, { status: 400 });
    }

    // The service role, after the gate, for the same reason as the notes:
    // through the admin's own client this was refused, so Pause never worked.
    const { data: changed, error } = await supabaseAdmin
      .from("ambassadors")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", body.ambassadorId)
      // An ended agreement is not a pause: it stays ended, and its code off.
      .neq("status", "ended")
      .select("id");

    if (error) {
      console.error("[admin/ambassadors] status update failed", error);
      return NextResponse.json({ error: "Could not update the ambassador." }, { status: 400 });
    }
    if (!changed || changed.length === 0) {
      return NextResponse.json({ error: "This agreement has ended, so its code stays off." }, { status: 400 });
    }

    const { data: codes } = await supabaseAdmin
      .from("ambassador_codes")
      .select("promotion_code_id")
      .eq("ambassador_id", body.ambassadorId);
    const ids = (codes ?? [])
      .map((c) => c.promotion_code_id as string | null)
      .filter((id): id is string => Boolean(id));
    const stripeOk = await setCodesActive(ids, status === "active");
    return NextResponse.json({ ok: true, stripeOk });
  }

  return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
}

const longDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

/** The written notice clause 5 requires, with the reason. False when not sent. */
async function sendEndedNotice(ambassadorId: string, reason: string, proUntil: string | null): Promise<boolean> {
  const { data: a } = await supabaseAdmin
    .from("ambassadors")
    .select("full_name, email, agreement_ends_at, application_id")
    .eq("id", ambassadorId)
    .maybeSingle();
  if (!a) return false;
  const { data: app } = a.application_id
    ? await supabaseAdmin
        .from("ambassador_applications")
        .select("first_name, email")
        .eq("id", a.application_id)
        .maybeSingle()
    : { data: null };

  const email = app?.email ?? a.email;
  if (!email || isUndeliverable(email)) return false;

  // pro_until is the first moment of next month, so the last day of Pro is
  // the day before.
  const proEnds = proUntil ? longDate(new Date(new Date(proUntil).getTime() - 1)) : "the end of this month";
  return sendTemplate("ambassador_ended_inactivity", email, {
    firstName: app?.first_name ?? String(a.full_name).split(" ")[0],
    reason,
    proEnds,
    agreementEnds: a.agreement_ends_at ? longDate(new Date(a.agreement_ends_at)) : "the end of your agreement",
  });
}

/**
 * Switch an ambassador's Stripe promotion codes on or off. True when every
 * code took the change. A failure is logged, not thrown: the database state
 * has already changed, and an ended or paused code credits nobody anyway.
 */
async function setCodesActive(promotionCodeIds: string[], active: boolean): Promise<boolean> {
  let ok = true;
  for (const id of promotionCodeIds) {
    try {
      await stripe.promotionCodes.update(id, { active });
    } catch (err) {
      ok = false;
      console.error(`[admin/ambassadors] could not turn the code ${active ? "on" : "off"} in Stripe`, id, err);
    }
  }
  return ok;
}

/**
 * The written notice for an early end: clause 3 (30 days' notice, with the
 * date it ends) or clause 9 (at once, agreementEndsAt null). False when not sent.
 */
async function sendEarlyEndNotice(
  ambassadorId: string,
  reason: string,
  agreementEndsAt: string | null,
): Promise<boolean> {
  const { data: a } = await supabaseAdmin
    .from("ambassadors")
    .select("full_name, email, application_id")
    .eq("id", ambassadorId)
    .maybeSingle();
  if (!a) return false;
  const { data: app } = a.application_id
    ? await supabaseAdmin
        .from("ambassador_applications")
        .select("first_name, email")
        .eq("id", a.application_id)
        .maybeSingle()
    : { data: null };

  const email = app?.email ?? a.email;
  if (!email || isUndeliverable(email)) return false;
  const firstName = app?.first_name ?? String(a.full_name).split(" ")[0];

  if (agreementEndsAt === null) {
    return sendTemplate("ambassador_ended_breach", email, { firstName, reason });
  }
  return sendTemplate("ambassador_ended_notice", email, {
    firstName,
    reason,
    agreementEnds: longDate(new Date(agreementEndsAt)),
  });
}
