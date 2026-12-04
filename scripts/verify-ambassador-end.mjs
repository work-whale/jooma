/*
 * Ending an ambassador early: admin_end_ambassador_with_notice (clause 3) and
 * admin_end_ambassador_for_breach (clause 9). An end to end check.
 *
 *   node scripts/verify-ambassador-end.mjs
 *
 * Every call goes through the ANON key as a signed-in throwaway user (the
 * service role bypasses the definer guards, so it would prove nothing). The
 * service role only builds the fixtures and reads the result back.
 *
 *   - a signed-in teacher who is not an admin is refused, and nothing changes
 *   - a signed-out caller is refused
 *   - a blank reason is refused
 *   - notice: status ended, agreement end 30 days out (never past the old end),
 *     free Pro capped to it, unpaid commission left alone, codes returned
 *   - notice twice is refused; clause 9 during the notice period is allowed
 *   - clause 9: agreement end is now, unpaid commission reversed with a note,
 *     paid commission untouched, the forfeited total returned
 *   - an agreement that has already run out is refused
 *
 * RUN IT ON STAGING (it reads .env.local). It creates and deletes its rows.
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

const tag = Date.now().toString(36);
const DAY = 86_400_000;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();
const near = (a, b, ms = 120_000) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) <= ms;
const created = { users: [], ambassadors: [] };

async function makeUser(name, patch = {}) {
  const email = `verify-end-${name}-${tag}@jooma.test`;
  const password = `pw-${tag}-${name}-Aa1`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`Could not create ${name}: ${error.message}`);
  created.users.push(data.user.id);
  const { error: pe } = await admin.from("profiles").upsert({
    id: data.user.id,
    first_name: name,
    surname: "Verify",
    username: `ve${name}${tag}`.slice(0, 20),
    ...patch,
  });
  if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
  return { id: data.user.id, email, password };
}

async function signIn(u) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw new Error(`Could not sign in ${u.email}: ${error.message}`);
  return client;
}

async function makeAmbassador(name, over = {}) {
  const { data, error } = await admin
    .from("ambassadors")
    .insert({
      full_name: `ZZ End ${name} ${tag}`,
      email: `zz-end-${name}-${tag}@example.com`,
      approved_at: inDays(-60),
      agreement_ends_at: inDays(300),
      pro_until: inDays(300),
      ...over,
    })
    .select()
    .single();
  if (error) throw new Error(`Could not create ambassador ${name}: ${error.message}`);
  created.ambassadors.push(data.id);
  await admin.from("ambassador_codes").insert({
    ambassador_id: data.id,
    promotion_code_id: `promo_zzend${name}${tag}`,
    code: `ZZEND${name}${tag}`.toUpperCase().slice(0, 40),
  });
  return data;
}

async function addCommission(ambassadorId, invoice, status, amount) {
  const period = new Date().toISOString().slice(0, 7) + "-01";
  const row = {
    ambassador_id: ambassadorId,
    stripe_invoice_id: `in_zzend${invoice}${tag}`,
    period,
    kind: "annual",
    plan: "pro",
    billing_interval: "year",
    amount_pence: amount,
    status,
    paid_at: status === "paid" ? new Date().toISOString() : null,
  };
  const { data, error } = await admin.from("ambassador_commissions").insert(row).select().single();
  if (error) throw new Error(`Could not add commission: ${error.message}`);
  return data;
}

const read = async (id) => (await admin.from("ambassadors").select("*").eq("id", id).single()).data;

async function cleanUp() {
  for (const id of created.ambassadors) await admin.from("ambassadors").delete().eq("id", id);
  for (const id of created.users) await admin.auth.admin.deleteUser(id).catch(() => {});
}

async function run() {
  const boss = await makeUser("boss", { is_admin: true });
  const plain = await makeUser("plain");
  const bossClient = await signIn(boss);
  const plainClient = await signIn(plain);
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });

  console.log("\nThe guard");
  const g = await makeAmbassador("guard");
  for (const fn of ["admin_end_ambassador_with_notice", "admin_end_ambassador_for_breach"]) {
    const { error } = await plainClient.rpc(fn, { p_id: g.id, p_reason: "test" });
    check(`${fn}: a signed-in non-admin is refused`, error !== null);
    const { error: e2 } = await anon.rpc(fn, { p_id: g.id, p_reason: "test" });
    check(`${fn}: a signed-out caller is refused`, e2 !== null);
    const { error: e3 } = await bossClient.rpc(fn, { p_id: g.id, p_reason: "   " });
    check(`${fn}: a blank reason is refused`, e3 !== null);
  }
  const gAfter = await read(g.id);
  check("after all refusals the ambassador is untouched", gAfter.status === "active" && gAfter.ended_at === null);

  console.log("\nWith 30 days' notice (clause 3)");
  const n = await makeAmbassador("notice");
  const nUnpaid = await addCommission(n.id, "n1", "unpaid", 2000);
  const { data: nRes, error: nErr } = await bossClient.rpc("admin_end_ambassador_with_notice", {
    p_id: n.id,
    p_reason: "Closing the programme in your area.",
  });
  check("an admin can give notice", nErr === null, nErr?.message);
  const nAfter = await read(n.id);
  check("status is ended, with ended_at and the reason", nAfter.status === "ended" && nAfter.ended_at && nAfter.end_reason === "Closing the programme in your area.");
  check("the agreement now ends 30 days out", near(nAfter.agreement_ends_at, inDays(30)), nAfter.agreement_ends_at);
  check("free Pro is capped to the notice end", near(nAfter.pro_until, inDays(30)), nAfter.pro_until);
  check("the Stripe code ids come back for the route", Array.isArray(nRes?.promotion_code_ids) && nRes.promotion_code_ids.length === 1);
  const nComm = (await admin.from("ambassador_commissions").select("status").eq("id", nUnpaid.id).single()).data;
  check("unpaid commission is still owed (it is paid during notice)", nComm.status === "unpaid");
  const { error: again } = await bossClient.rpc("admin_end_ambassador_with_notice", { p_id: n.id, p_reason: "again" });
  check("notice cannot be given twice", again !== null);

  const short = await makeAmbassador("short", { agreement_ends_at: inDays(10), pro_until: inDays(10) });
  await bossClient.rpc("admin_end_ambassador_with_notice", { p_id: short.id, p_reason: "Short." });
  const shortAfter = await read(short.id);
  check("notice never runs past the agreement's own end", near(shortAfter.agreement_ends_at, inDays(10)), shortAfter.agreement_ends_at);

  console.log("\nAt once, a broken rule (clause 9)");
  const b = await makeAmbassador("breach");
  const bUnpaid1 = await addCommission(b.id, "b1", "unpaid", 2000);
  const bUnpaid2 = await addCommission(b.id, "b2", "unpaid", 1500);
  const bPaid = await addCommission(b.id, "b3", "paid", 999);
  const { data: bRes, error: bErr } = await bossClient.rpc("admin_end_ambassador_for_breach", {
    p_id: b.id,
    p_reason: "Used own code.",
  });
  check("an admin can end it at once", bErr === null, bErr?.message);
  const bAfter = await read(b.id);
  check("status is ended", bAfter.status === "ended");
  check("the agreement end date is now, so commission stops", near(bAfter.agreement_ends_at, new Date().toISOString()), bAfter.agreement_ends_at);
  check("free Pro ends now", near(bAfter.pro_until, new Date().toISOString()), bAfter.pro_until);
  check("the forfeited total is the unpaid sum", Number(bRes?.forfeited_pence) === 3500, JSON.stringify(bRes));
  const rows = (await admin.from("ambassador_commissions").select("id, status, note").in("id", [bUnpaid1.id, bUnpaid2.id, bPaid.id])).data;
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  check("unpaid commission is reversed, with a note", byId[bUnpaid1.id].status === "reversed" && /clause 9/.test(byId[bUnpaid1.id].note ?? ""));
  check("paid commission is left alone", byId[bPaid.id].status === "paid");
  const { error: bAgain } = await bossClient.rpc("admin_end_ambassador_for_breach", { p_id: b.id, p_reason: "again" });
  check("once ended at once, it cannot be ended again", bAgain !== null);

  console.log("\nClause 9 during a notice period");
  const { error: during } = await bossClient.rpc("admin_end_ambassador_for_breach", { p_id: n.id, p_reason: "Found a breach." });
  check("allowed while the notice period runs", during === null, during?.message);
  const nFinal = await read(n.id);
  check("and the agreement now ends at once", near(nFinal.agreement_ends_at, new Date().toISOString()));
  const nComm2 = (await admin.from("ambassador_commissions").select("status").eq("id", nUnpaid.id).single()).data;
  check("and the unpaid balance is forfeited", nComm2.status === "reversed");

  console.log("\nRun out");
  const old = await makeAmbassador("old", { agreement_ends_at: inDays(-1) });
  const { error: o1 } = await bossClient.rpc("admin_end_ambassador_with_notice", { p_id: old.id, p_reason: "x" });
  const { error: o2 } = await bossClient.rpc("admin_end_ambassador_for_breach", { p_id: old.id, p_reason: "x" });
  check("a run-out agreement cannot be given notice", o1 !== null);
  check("a run-out agreement cannot be ended for a breach", o2 !== null);
}

try {
  await run();
} catch (err) {
  failures.push({ name: "the run itself", detail: err.message });
  console.error(err);
} finally {
  await cleanUp();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
