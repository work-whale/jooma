/*
 * "Share with Jooma" for any classroom tool: an end to end check against staging.
 *
 *   node scripts/verify-showcase-resource.mjs
 *
 * Asserts the behaviour supabase/migrations/20261204000200_showcase_any_
 * classroom_tool.sql claims, above all the parts that would be a privacy bug:
 *
 *   - a teacher can offer their own classroom resource (kind 'resource')
 *   - a tool that can hold pupil or staff details is refused, so is someone
 *     else's resource, so is signed out
 *   - the three older kinds still work, and cannot be offered a second way
 *   - the public read, after an admin approves, names the tool and leaks no
 *     owner id, email or private input
 *   - withdrawing works, and a suspended owner drops off the page
 *
 * Throwaway users are made with the service role; every assertion runs through
 * the ANON key as one of them, since the service role bypasses RLS. Cleans up
 * after itself, failures included. STAGING ONLY: it refuses any other project.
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
  console.error(`Refusing: ${URL} is not staging.`);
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
  alice: { email: `verify-showcase-a-${stamp}@jooma.test`, password: `pw-${stamp}-aaa` },
  bob: { email: `verify-showcase-b-${stamp}@jooma.test`, password: `pw-${stamp}-bbb` },
};

async function signIn(person) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  if (error) throw new Error(`Could not sign in ${person.email}: ${error.message}`);
  return client;
}

async function createPeople() {
  for (const [name, person] of Object.entries(PEOPLE)) {
    const { data, error } = await admin.auth.admin.createUser({
      email: person.email,
      password: person.password,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create ${name}: ${error.message}`);
    person.id = data.user.id;
    const { error: pe } = await admin.from("profiles").upsert({
      id: person.id,
      first_name: name[0].toUpperCase() + name.slice(1),
      surname: "Showcaser",
      country: "GB",
    });
    if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
  }
}

async function cleanUp() {
  for (const person of Object.values(PEOPLE)) {
    if (person.id) await admin.auth.admin.deleteUser(person.id).catch(() => {});
  }
}

async function insertRun(client, row) {
  const { data, error } = await client.from("tool_runs").insert(row).select("id").single();
  if (error) throw new Error(`Could not insert run: ${error.message}`);
  return data.id;
}

const offer = (client, kind, id, consent = true) =>
  client.rpc("set_showcase_consent", { p_kind: kind, p_resource_id: id, p_consent: consent });

async function run() {
  await createPeople();
  const alice = await signIn(PEOPLE.alice);
  const bob = await signIn(PEOPLE.bob);
  const A = PEOPLE.alice.id;

  const SECRET = `private-note-${stamp}`;
  const plan = await insertRun(alice, {
    tool_slug: "lesson-planner",
    title: `Verify plan ${stamp}`,
    input: { topic: "Fractions", yearGroup: "Year 5", subject: "Maths", notes: SECRET },
    output: "# Lesson\n\nStarter, main, plenary.",
  });
  const report = await insertRun(alice, {
    tool_slug: "report-writer",
    title: "Class reports",
    input: { topic: "Reports" },
    output: "Pupil names live here.",
  });
  const worksheet = await insertRun(alice, {
    tool_slug: "worksheet-generator",
    title: `Verify worksheet ${stamp}`,
    input: { topic: "Fractions", yearGroup: "Year 5", subject: "Maths" },
    output: "# Worksheet\n\nQuestion one.",
  });
  const deckRun = await insertRun(alice, {
    tool_slug: "slideshow",
    title: "A deck",
    input: {},
    output: "Generated a 2-slide deck.",
  });

  /* ── Offering ───────────────────────────────────────────────────────── */
  section("Offering");
  {
    const { data, error } = await offer(alice, "resource", plan);
    check("a teacher offers their own lesson plan as a resource", !error && data === "pending", error?.message);

    const { data: row } = await admin.from("showcase_items").select("*").eq("tool_run_id", plan).maybeSingle();
    check(
      "the card is read from the run, not from the client",
      row?.kind === "resource" && row.title === `Verify plan ${stamp}` && row.subject === "Maths" && row.year_label === "Year 5" && row.user_id === A,
      JSON.stringify(row),
    );

    const again = await offer(alice, "resource", plan);
    check("offering twice is the same pending item", !again.error && again.data === "pending", again.error?.message);
    const { count } = await admin.from("showcase_items").select("id", { count: "exact", head: true }).eq("tool_run_id", plan);
    check("and still one row", count === 1, String(count));

    const r1 = await offer(alice, "resource", report);
    check("a report (pupil details) is refused", r1.error !== null);
    const { count: reportRows } = await admin.from("showcase_items").select("id", { count: "exact", head: true }).eq("tool_run_id", report);
    check("and leaves no row behind", reportRows === 0);

    const r2 = await offer(bob, "resource", plan);
    check("someone else's resource is refused", r2.error !== null);
    const r2b = await offer(bob, "resource", plan, false);
    check("and so is withdrawing it", r2b.error !== null);

    const r3 = await offer(anon, "resource", plan);
    check("signed out is refused", r3.error !== null);

    const r4 = await offer(alice, "resource", "00000000-0000-0000-0000-000000000000");
    check("a run that does not exist is refused", r4.error !== null);

    const r5 = await offer(alice, "poster", plan);
    check("an unknown kind is refused", r5.error !== null);

    // The three older kinds keep their own way in, and only that way.
    const r6 = await offer(alice, "worksheet", worksheet);
    check("a worksheet still goes through its own kind", !r6.error && r6.data === "pending", r6.error?.message);
    const r7 = await offer(alice, "resource", deckRun);
    check("a deck run is refused as a resource", r7.error !== null);
    const r8 = await offer(alice, "resource", worksheet);
    check("a worksheet run is refused as a resource", r8.error !== null);
    const r9 = await offer(alice, "comprehension", plan);
    check("a lesson plan is still refused as a comprehension", r9.error !== null);
  }

  /* ── The public read ────────────────────────────────────────────────── */
  section("The public read");
  let slug = null;
  {
    const { data: row } = await admin.from("showcase_items").select("id, slug").eq("tool_run_id", plan).single();
    slug = row.slug;

    const { data: before } = await anon.rpc("public_showcase_item", { p_slug: slug });
    check("pending reads as nothing", (before ?? []).length === 0);

    const { error: ae } = await admin
      .from("showcase_items")
      .update({ status: "approved", reviewed_at: new Date().toISOString(), position: 1 })
      .eq("id", row.id);
    if (ae) throw new Error(`Could not approve: ${ae.message}`);

    const { data, error } = await anon.rpc("public_showcase_item", { p_slug: slug });
    const item = data?.[0];
    check("approved reads through the public function", !error && item?.slug === slug, error?.message);
    check("it names the tool", item?.tool_slug === "lesson-planner" && item?.kind === "resource");
    check("it carries the output", typeof item?.output === "string" && item.output.includes("Starter"));
    const json = JSON.stringify(item ?? {});
    check("it leaks no owner id and no email", !json.includes(A) && !json.includes(PEOPLE.alice.email));
    check("it leaks no private input", !json.includes(SECRET));
    check(
      "the input is only the keys a quiz needs",
      item && Object.keys(item.input ?? {}).every((k) => ["topic", "subject", "yearGroup", "mixed", "timeLimit"].includes(k)) && item.input.topic === "Fractions",
      json,
    );

    const { data: list, error: le } = await anon.rpc("public_showcase", { p_limit: 24 });
    const card = (list ?? []).find((c) => c.slug === slug);
    check("the landing list carries it, with the tool", !le && card?.tool_slug === "lesson-planner" && card?.kind === "resource", le?.message);
    check("and no owner id or email either", card && !JSON.stringify(card).includes(A) && !JSON.stringify(card).includes(PEOPLE.alice.email));

    const { error: adminErr } = await alice.rpc("admin_list_showcase", { p_status: "approved" });
    check("a teacher cannot read the admin queue", adminErr !== null);
    const { error: anonAdminErr } = await anon.rpc("admin_list_showcase", { p_status: "approved" });
    check("signed out cannot either", anonAdminErr !== null);

    await admin.from("profiles").update({ suspended_at: new Date().toISOString(), suspended_reason: "verify" }).eq("id", A);
    const { data: susp } = await anon.rpc("public_showcase_item", { p_slug: slug });
    check("a suspended owner reads as nothing", (susp ?? []).length === 0);
    await admin.from("profiles").update({ suspended_at: null, suspended_reason: null }).eq("id", A);
  }

  /* ── Withdrawing ────────────────────────────────────────────────────── */
  section("Withdrawing");
  {
    const bobTry = await offer(bob, "resource", plan, false);
    check("another teacher cannot withdraw it", bobTry.error !== null);
    const { data: still } = await anon.rpc("public_showcase_item", { p_slug: slug });
    check("so it is still up", (still ?? []).length === 1);

    const { data, error } = await offer(alice, "resource", plan, false);
    check("the owner withdraws it", !error && data === "withdrawn", error?.message);
    const { data: gone } = await anon.rpc("public_showcase_item", { p_slug: slug });
    check("a withdrawn item reads as nothing", (gone ?? []).length === 0);

    const { data: back } = await offer(alice, "resource", plan);
    check("it can be offered again", back === "pending");

    const { error: de } = await alice.from("tool_runs").delete().eq("id", plan);
    check("deleting the run is allowed", !de, de?.message);
    const { count } = await admin.from("showcase_items").select("id", { count: "exact", head: true }).eq("tool_run_id", plan);
    check("and takes the showcase row with it", count === 0, String(count));
  }
}

console.log(`Verifying showcase for any classroom tool against ${URL}\n`);
try {
  await run();
} catch (error) {
  console.error(`\nThe run stopped early: ${error.message}`);
  failures.push({ name: "the script itself", detail: error.message });
} finally {
  await cleanUp();
}

console.log(`\n${"=".repeat(60)}`);
if (failures.length === 0) {
  console.log(`All ${passed} checks passed. Test users removed.`);
  process.exit(0);
} else {
  console.log(`${passed} passed, ${failures.length} FAILED. Test users removed.\n`);
  for (const f of failures) console.log(`  - ${f.name}${f.detail ? `\n    ${f.detail}` : ""}`);
  process.exit(1);
}
