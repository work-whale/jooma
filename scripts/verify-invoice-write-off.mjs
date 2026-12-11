/*
 * Writing off a failed card payment, and the database half of the money
 * guards on Payments & invoices.
 *
 *   node scripts/verify-invoice-write-off.mjs
 *
 * Checks, every assertion through the ANON key as a signed-in user (the
 * service role bypasses definer guards, so it would prove nothing):
 *
 *   admin_write_off_invoice(inv_id, p_reason)
 *     - a finance admin writes off a failed card payment: status written_off,
 *       written_off_at and the reason set, one audit row
 *     - the same call again is refused (only a failed payment)
 *     - a paid invoice is refused
 *     - an unknown or empty reason is refused
 *     - a support admin (no issue_refunds) is refused
 *     - signed out is refused
 *   admin_set_invoice_status
 *     - 'paid' on a failed card payment is refused (Stripe marks cards paid)
 *     - 'paid' on a sent school invoice still works
 *     - 'written_off' is not reachable through it (only the write-off RPC)
 *   admin_log_invoice_email(inv_id, p_kind)
 *     - sets last_emailed_at and writes an audit row
 *     - a support admin (no see_money) is refused
 *     - an unknown kind is refused
 *
 * RUN IT ON STAGING (it reads .env.local). It creates and deletes users and
 * invoices.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

for (const raw of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (line === "" || line.startsWith("#")) continue;
  const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICE) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (!URL.includes("tkvzsqtgsesodifcakko")) {
  console.error(`Refusing to run: ${URL} is not the staging project.`);
  process.exit(1);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

let passed = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push({ name, detail });
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`);
  }
}
function section(title) {
  console.log(`\n${title}`);
}

const stamp = Date.now();
const PEOPLE = {
  finance: { email: `verify-writeoff-f-${stamp}@jooma.test`, password: `pw-${stamp}-fff`, admin: "finance" },
  support: { email: `verify-writeoff-s-${stamp}@jooma.test`, password: `pw-${stamp}-sss`, admin: "support" },
  teacher: { email: `verify-writeoff-t-${stamp}@jooma.test`, password: `pw-${stamp}-ttt`, admin: null },
};

async function createPeople() {
  for (const [name, p] of Object.entries(PEOPLE)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, password: p.password, email_confirm: true });
    if (error) throw new Error(`Could not create ${name}: ${error.message}`);
    p.id = data.user.id;
    const { error: pe } = await admin.from("profiles").upsert({
      id: p.id,
      first_name: name,
      surname: "Verify",
      username: `vwo${name}${stamp}`.slice(0, 20),
      is_admin: !!p.admin,
    });
    if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
    if (p.admin) {
      const { error: te } = await admin.from("admin_team").upsert({ user_id: p.id, role: p.admin });
      if (te) throw new Error(`Could not give ${name} the ${p.admin} role: ${te.message}`);
    }
  }
}

async function signIn(person) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  if (error) throw new Error(`Could not sign in ${person.email}: ${error.message}`);
  return client;
}

const invoiceIds = [];
async function invoice(fields) {
  const { data, error } = await admin
    .from("invoices")
    .insert({ reference: `VWO-${stamp}-${invoiceIds.length}`, user_id: PEOPLE.teacher.id, amount_gbp: 7.99, ...fields })
    .select("id, reference")
    .single();
  if (error) throw new Error(`Could not insert invoice: ${error.message}`);
  invoiceIds.push(data.id);
  return data;
}
async function row(id) {
  const { data } = await admin.from("invoices").select("*").eq("id", id).single();
  return data;
}
async function auditRows(id, action) {
  const { data } = await admin.from("admin_audit_log").select("action, detail").eq("object_id", id).eq("action", action);
  return data ?? [];
}

async function cleanUp() {
  if (invoiceIds.length) {
    await admin.from("admin_audit_log").delete().in("object_id", invoiceIds);
    await admin.from("invoices").delete().in("id", invoiceIds);
  }
  for (const p of Object.values(PEOPLE)) {
    if (p.id) {
      await admin.from("admin_team").delete().eq("user_id", p.id);
      await admin.auth.admin.deleteUser(p.id).catch(() => {});
    }
  }
}

async function run() {
  await createPeople();
  const finance = await signIn(PEOPLE.finance);
  const support = await signIn(PEOPLE.support);

  const failedCard = await invoice({ type: "card", status: "failed", failure_reason: "Insufficient funds." });
  const failedCard2 = await invoice({ type: "card", status: "failed" });
  const failedTopup = await invoice({ type: "topup", status: "failed" });
  const paidCard = await invoice({ type: "card", status: "paid", paid_at: new Date().toISOString() });
  const sentSchool = await invoice({ type: "school", status: "sent", user_id: null });

  try {
    section("admin_write_off_invoice");
    {
      const { error } = await finance.rpc("admin_write_off_invoice", { inv_id: failedCard.id, p_reason: "plan_ended" });
      check("finance writes off a failed card payment", !error, error?.message);
      const r = await row(failedCard.id);
      check("status is written_off", r?.status === "written_off", r?.status);
      check("written_off_at is set", !!r?.written_off_at);
      check("reason is stored", r?.written_off_reason === "plan_ended", r?.written_off_reason);
      check("the decline reason is kept", r?.failure_reason === "Insufficient funds.", r?.failure_reason);
      const audit = await auditRows(failedCard.id, "Wrote off invoice");
      check("one audit row with the reason", audit.length === 1 && audit[0].detail?.reason === "plan_ended", JSON.stringify(audit));
    }
    {
      const { error } = await finance.rpc("admin_write_off_invoice", { inv_id: failedCard.id, p_reason: "plan_ended" });
      check("writing it off twice is refused", /only a failed payment/.test(error?.message ?? ""), error?.message);
    }
    {
      const { error } = await finance.rpc("admin_write_off_invoice", { inv_id: paidCard.id, p_reason: "other" });
      check("a paid invoice is refused", /only a failed payment/.test(error?.message ?? ""), error?.message);
      check("the paid invoice is untouched", (await row(paidCard.id))?.status === "paid");
    }
    for (const reason of ["nonsense", "", null]) {
      const { error } = await finance.rpc("admin_write_off_invoice", { inv_id: failedCard2.id, p_reason: reason });
      check(`reason ${JSON.stringify(reason)} is refused`, /invalid reason/.test(error?.message ?? ""), error?.message);
    }
    {
      const { error } = await support.rpc("admin_write_off_invoice", { inv_id: failedCard2.id, p_reason: "other" });
      check("support (no issue_refunds) is refused", /issue_refunds|not authorized/.test(error?.message ?? ""), error?.message);
    }
    {
      const { error } = await anon.rpc("admin_write_off_invoice", { inv_id: failedCard2.id, p_reason: "other" });
      check("signed out is refused", !!error, "no error");
      check("the second failed payment is untouched", (await row(failedCard2.id))?.status === "failed");
    }
    {
      const { error } = await finance.rpc("admin_write_off_invoice", { inv_id: failedTopup.id, p_reason: "duplicate" });
      check("a failed top-up can be written off", !error, error?.message);
    }
    {
      const { error } = await finance.rpc("admin_write_off_invoice", {
        inv_id: "00000000-0000-0000-0000-000000000000",
        p_reason: "other",
      });
      check("an unknown invoice is refused", /no such invoice/.test(error?.message ?? ""), error?.message);
    }

    section("admin_set_invoice_status");
    {
      const { error } = await finance.rpc("admin_set_invoice_status", { inv_id: failedCard2.id, p_status: "paid" });
      check("'paid' on a card payment is refused", /marked paid by Stripe/.test(error?.message ?? ""), error?.message);
      check("the card payment stays failed", (await row(failedCard2.id))?.status === "failed");
    }
    {
      const { error } = await finance.rpc("admin_set_invoice_status", { inv_id: sentSchool.id, p_status: "paid" });
      check("'paid' on a school invoice still works", !error, error?.message);
      check("the school invoice is paid", (await row(sentSchool.id))?.status === "paid");
    }
    {
      const { error } = await finance.rpc("admin_set_invoice_status", { inv_id: failedCard2.id, p_status: "written_off" });
      check("written_off only through the write-off RPC", /invalid status/.test(error?.message ?? ""), error?.message);
    }

    section("admin_log_invoice_email");
    {
      const { error } = await finance.rpc("admin_log_invoice_email", { inv_id: failedCard2.id, p_kind: "plan_ended" });
      check("finance logs an email", !error, error?.message);
      check("last_emailed_at is set", !!(await row(failedCard2.id))?.last_emailed_at);
      const audit = await auditRows(failedCard2.id, "Emailed teacher about failed payment");
      check("one audit row with the kind", audit.length === 1 && audit[0].detail?.kind === "plan_ended", JSON.stringify(audit));
    }
    {
      const { error } = await finance.rpc("admin_log_invoice_email", { inv_id: failedCard2.id, p_kind: "hello" });
      check("an unknown kind is refused", /invalid kind/.test(error?.message ?? ""), error?.message);
    }
    {
      const { error } = await support.rpc("admin_log_invoice_email", { inv_id: failedCard2.id, p_kind: "update_card" });
      check("support (no see_money) is refused", /see_money|not authorized/.test(error?.message ?? ""), error?.message);
    }
  } finally {
    await cleanUp();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(failures.length ? 1 : 0);
}

run().catch(async (err) => {
  console.error(err);
  await cleanUp();
  process.exit(1);
});
