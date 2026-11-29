import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/auth/server";
import { loadPlanState } from "@/app/account/billing/loadPlanState";
import {
  CYBER_MONDAY,
  cyberMondayActive,
  cyberMondayAudience,
  cyberMondayYearly,
} from "@/app/lib/cyber-monday";

/*
 * Who the Cyber Monday card and sidebar nudge are for, decided on the server.
 *
 * The browser never decides eligibility: it shows what this returns. The plan
 * and billing interval come from loadPlanState, the same read the billing page
 * uses (one Stripe call, only for someone with a live subscription, since the
 * interval is not stored on profiles). Signed-in only, which proxy.ts enforces
 * for every /api path not on its public list.
 *
 * After the deadline this answers { active: false } without reading anything.
 */
export async function GET() {
  if (!cyberMondayActive()) {
    return NextResponse.json({ active: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  try {
    const state = await loadPlanState(supabase, user.id);
    const { audience, plan } = cyberMondayAudience({
      plan: state.plan,
      hasSubscription: state.hasSubscription,
      interval: state.interval,
      ending: state.ending,
      comped: state.ambassadorPro || Boolean(state.reviewTrialUntil),
    });
    return NextResponse.json(
      {
        active: true,
        endsAt: CYBER_MONDAY.endsAt,
        code: CYBER_MONDAY.code,
        audience,
        plan,
        figures: cyberMondayYearly(plan),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[offers/cyber-monday]", err);
    // Showing nothing is the safe failure: never pitch someone the wrong thing.
    return NextResponse.json({ active: false }, { headers: { "Cache-Control": "no-store" } });
  }
}
