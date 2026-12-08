/*
 * admin_showcase_item(): one "Made with Jooma" entry read in full, for the
 * admin preview drawer.
 *
 *   node scripts/verify-showcase-item.mjs
 *
 * Checks, every assertion through the ANON key (the service role bypasses
 * RLS and definer guards, so it would prove nothing):
 *
 *   - a signed-in admin gets one row; output is the tool run's output;
 *     slides is null for the resource row and an array for the slides row
 *   - a signed-in plain teacher is refused (admin_require_section)
 *   - signed out is refused
 *   - an unknown id returns zero rows
 *   - a withdrawn entry (the teacher took back consent) returns zero rows
 *
 * RUN IT ON STAGING (it reads .env.local). It creates and deletes users.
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
  boss: { email: `verify-showcase-item-a-${stamp}@jooma.test`, password: `pw-${stamp}-aaa`, patch: { is_admin: true } },
  plain: { email: `verify-showcase-item-b-${stamp}@jooma.test`, password: `pw-${stamp}-bbb`, patch: {} },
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
      username: `vsi${name}${stamp}`.slice(0, 20),
      ...p.patch,
    });
    if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
  }
}

async function signIn(person) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  if (error) throw new Error(`Could not sign in ${person.email}: ${error.message}`);
  return client;
}

async function cleanUp() {
  for (const p of Object.values(PEOPLE)) {
    if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  }
}

const RESOURCE_OUTPUT = `# Lesson\n\nStarter, main, plenary. ${stamp}`;

async function run() {
  await createPeople();
  const boss = await signIn(PEOPLE.boss);
  const plain = await signIn(PEOPLE.plain);

  // Fixtures: one showcase item of kind 'resource' with a tool_runs row, one
  // of kind 'slides' with a presentation. Owner is irrelevant to the function
  // (it is an admin read of any entry), so both belong to boss for simplicity.
  const { data: run, error: runErr } = await admin
    .from("tool_runs")
    .insert({
      user_id: PEOPLE.boss.id,
      tool_slug: "lesson-planner",
      title: `Verify showcase item ${stamp}`,
      input: { topic: "Fractions", yearGroup: "Year 5", subject: "Maths" },
      output: RESOURCE_OUTPUT,
    })
    .select("id")
    .single();
  if (runErr) throw new Error(`Could not insert tool run: ${runErr.message}`);

  const { data: presentation, error: presErr } = await admin
    .from("presentations")
    .insert({ user_id: PEOPLE.boss.id, title: `Verify deck ${stamp}`, slides: [{ heading: "One" }, { heading: "Two" }] })
    .select("id")
    .single();
  if (presErr) throw new Error(`Could not insert presentation: ${presErr.message}`);

  const { data: resourceItem, error: riErr } = await admin
    .from("showcase_items")
    .insert({
      user_id: PEOPLE.boss.id,
      kind: "resource",
      tool_run_id: run.id,
      slug: `verify-resource-${stamp}`,
      title: `Verify showcase item ${stamp}`,
      consent: true,
      status: "pending",
    })
    .select("id")
    .single();
  if (riErr) throw new Error(`Could not insert resource showcase item: ${riErr.message}`);

  const { data: slidesItem, error: siErr } = await admin
    .from("showcase_items")
    .insert({
      user_id: PEOPLE.boss.id,
      kind: "slides",
      presentation_id: presentation.id,
      slug: `verify-slides-${stamp}`,
      title: `Verify deck ${stamp}`,
      consent: true,
      status: "pending",
    })
    .select("id")
    .single();
  if (siErr) throw new Error(`Could not insert slides showcase item: ${siErr.message}`);

  // A second worksheet run and showcase item, standing in for a teacher who
  // offered a resource and then changed their mind. Withdrawn means consent
  // was taken back; the admin drawer must not be able to read it either.
  const { data: withdrawnRun, error: wrErr } = await admin
    .from("tool_runs")
    .insert({
      user_id: PEOPLE.boss.id,
      tool_slug: "worksheet-generator",
      title: `Verify withdrawn item ${stamp}`,
      input: { topic: "Decimals" },
      output: `Withdrawn output ${stamp}`,
    })
    .select("id")
    .single();
  if (wrErr) throw new Error(`Could not insert withdrawn tool run: ${wrErr.message}`);

  const { data: withdrawnItem, error: wiErr } = await admin
    .from("showcase_items")
    .insert({
      user_id: PEOPLE.boss.id,
      kind: "resource",
      tool_run_id: withdrawnRun.id,
      slug: `verify-withdrawn-${stamp}`,
      title: `Verify withdrawn item ${stamp}`,
      consent: false,
      status: "withdrawn",
    })
    .select("id")
    .single();
  if (wiErr) throw new Error(`Could not insert withdrawn showcase item: ${wiErr.message}`);

  try {
    section("Admin reads a resource entry in full");
    {
      const { data, error } = await boss.rpc("admin_showcase_item", { p_id: resourceItem.id });
      const row = data?.[0];
      check("one row comes back", !error && (data ?? []).length === 1, error?.message);
      check("kind is resource", row?.kind === "resource");
      check("tool_slug is the run's", row?.tool_slug === "lesson-planner");
      check("output equals the tool run's output", row?.output === RESOURCE_OUTPUT);
      check("input carries the run's input", row?.input?.topic === "Fractions");
      check("slides is null for a resource row", row?.slides === null);
    }

    section("Admin reads a slides entry in full");
    {
      const { data, error } = await boss.rpc("admin_showcase_item", { p_id: slidesItem.id });
      const row = data?.[0];
      check("one row comes back", !error && (data ?? []).length === 1, error?.message);
      check("kind is slides", row?.kind === "slides");
      check("tool_slug falls back to slideshow", row?.tool_slug === "slideshow");
      check("slides is an array", Array.isArray(row?.slides) && row.slides.length === 2);
    }

    section("Refusals");
    {
      const { error } = await plain.rpc("admin_showcase_item", { p_id: resourceItem.id });
      check("a plain teacher is refused", error !== null);

      const { error: anonErr } = await anon.rpc("admin_showcase_item", { p_id: resourceItem.id });
      check("signed out is refused", anonErr !== null);
    }

    section("Unknown id");
    {
      const { data, error } = await boss.rpc("admin_showcase_item", { p_id: "00000000-0000-0000-0000-000000000000" });
      check("an unknown id returns zero rows, no error", !error && (data ?? []).length === 0, error?.message);
    }

    section("Withdrawn consent");
    {
      const { data, error } = await boss.rpc("admin_showcase_item", { p_id: withdrawnItem.id });
      check("a withdrawn entry returns zero rows, no error, even to an admin", !error && (data ?? []).length === 0, error?.message ?? JSON.stringify(data));
    }
  } finally {
    await admin.from("showcase_items").delete().in("id", [resourceItem.id, slidesItem.id, withdrawnItem.id]);
    await admin.from("tool_runs").delete().in("id", [run.id, withdrawnRun.id]);
    await admin.from("presentations").delete().eq("id", presentation.id);
  }
}

console.log(`Verifying admin_showcase_item against ${URL}\n`);
try {
  await run();
} catch (err) {
  failures.push({ name: "unexpected error", detail: String(err?.stack ?? err) });
  console.error(err);
} finally {
  await cleanUp();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
