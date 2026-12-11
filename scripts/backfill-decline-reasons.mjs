/*
 * One off: replace "Payment failed" on failed and written off card payments
 * with the reason Stripe actually gave (insufficient funds, expired card...).
 *
 * The webhook stored "Payment failed" for every failure until December 2026
 * (it read last_finalization_error, which is about finalising the invoice,
 * not paying it). New failures now store the real reason; this fixes the
 * rows from before.
 *
 *   node scripts/backfill-decline-reasons.mjs            # dry run, prints old -> new
 *   node scripts/backfill-decline-reasons.mjs --apply    # writes
 *
 * Uses whatever environment it is given (process env first, then
 * .env.local), and prints the database host first so you can see which one.
 * Run it on production with production's NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY and STRIPE_SECRET_KEY in the environment.
 *
 * Needs Node 22.18 or later: it imports the TypeScript mapper directly.
 */

import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { existsSync, readFileSync } from "node:fs";
import { describeDecline } from "../app/lib/billing/decline-reason.ts";

if (existsSync(".env.local")) {
  for (const raw of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY;
if (!URL || !SERVICE || !STRIPE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or STRIPE_SECRET_KEY.");
  process.exit(1);
}
const apply = process.argv.includes("--apply");

const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
const stripe = new Stripe(STRIPE_KEY);

console.log(`Database: ${new globalThis.URL(URL).host}`);
console.log(`Stripe:   ${STRIPE_KEY.startsWith("sk_live") || STRIPE_KEY.startsWith("rk_live") ? "LIVE" : "test"}`);
console.log(apply ? "Mode:     APPLY (writing)\n" : "Mode:     dry run (nothing written; add --apply to write)\n");

async function declineFor(invoiceId) {
  const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
  const newest = [...payments.data]
    .filter((p) => p.payment?.type === "payment_intent")
    .sort((a, b) => b.created - a.created)[0];
  const pi = newest?.payment?.payment_intent;
  const piId = typeof pi === "string" ? pi : (pi?.id ?? null);
  if (!piId) return null;
  const intent = await stripe.paymentIntents.retrieve(piId);
  return intent.last_payment_error ?? null;
}

const { data: rows, error } = await db
  .from("invoices")
  .select("id, reference, status, failure_reason, stripe_invoice_id")
  .in("status", ["failed", "written_off"])
  .not("stripe_invoice_id", "is", null)
  .or("failure_reason.is.null,failure_reason.eq.Payment failed");
if (error) {
  console.error(error.message);
  process.exit(1);
}

let changed = 0;
let unchanged = 0;
let failed = 0;
for (const r of rows ?? []) {
  try {
    const next = describeDecline(await declineFor(r.stripe_invoice_id));
    if (next === r.failure_reason) {
      unchanged++;
      console.log(`  ${r.reference}: no better reason in Stripe`);
      continue;
    }
    console.log(`  ${r.reference}: ${r.failure_reason ?? "(none)"} -> ${next}`);
    if (apply) {
      const { error: ue } = await db.from("invoices").update({ failure_reason: next }).eq("id", r.id);
      if (ue) throw new Error(ue.message);
    }
    changed++;
  } catch (err) {
    failed++;
    console.log(`  ${r.reference}: could not read Stripe (${err instanceof Error ? err.message : err})`);
  }
}

console.log(`\n${rows?.length ?? 0} rows looked at: ${changed} ${apply ? "updated" : "would change"}, ${unchanged} unchanged, ${failed} errors.`);
process.exit(failed ? 1 : 0);
