/*
 * admin_users() and its trial_ends_at column: an end to end check.
 *
 *   node scripts/verify-admin-users.mjs
 *
 * Checks, every one through the ANON key as a signed-in throwaway user (the
 * service role bypasses RLS and definer guards, so it would prove nothing):
 *
 *   - a signed-in teacher who is not an admin is refused
 *   - an admin gets rows, and each row carries a trial_ends_at key
 *   - a seeded 10 day Pro trial (pro_trial, null status) returns its end date
 *   - a seeded old Stripe trial ('trialing') returns current_period_end as the end
 *   - a paid account with a stale trial_ends_at returns null, so it never reads
 *     as a trial
 *   - a free teacher returns null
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

const stamp = Date.now();
const DAY = 86_400_000;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();
const trialEnd = inDays(5);
const legacyEnd = inDays(3);
const staleEnd = inDays(2);
const lapsedEnd = inDays(-3);

const PEOPLE = {
  boss: { email: `verify-admin-${stamp}@jooma.test`, password: `pw-${stamp}-aaa`, patch: { is_admin: true } },
  plain: { email: `verify-plain-${stamp}@jooma.test`, password: `pw-${stamp}-bbb`, patch: {} },
  trial: { email: `verify-trial-${stamp}@jooma.test`, password: `pw-${stamp}-ccc`, patch: { plan: "pro_trial", trial_ends_at: trialEnd, subscription_status: null } },
  legacy: {
    email: `verify-legacy-${stamp}@jooma.test`,
    password: `pw-${stamp}-ddd`,
    patch: { plan: "pro", subscription_status: "trialing", current_period_end: legacyEnd },
  },
  lapsed: {
    email: `verify-lapsed-${stamp}@jooma.test`,
    password: `pw-${stamp}-fff`,
    patch: { plan: "free", subscription_status: null, trial_ends_at: lapsedEnd },
  },
  quit: {
    email: `verify-quit-${stamp}@jooma.test`,
    password: `pw-${stamp}-ggg`,
    patch: { plan: "free", subscription_status: "canceled", trial_ends_at: lapsedEnd },
  },
  paid: {
    email: `verify-paid-${stamp}@jooma.test`,
    password: `pw-${stamp}-eee`,
    patch: { plan: "pro", subscription_status: "active", trial_ends_at: staleEnd },
  },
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
      username: `v${name}${stamp}`.slice(0, 20),
      ...p.patch,
    });
    if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
  }
}

async function cleanUp() {
  for (const p of Object.values(PEOPLE)) {
    if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  }
}

async function signIn(p) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: p.email, password: p.password });
  if (error) throw new Error(`Could not sign in ${p.email}: ${error.message}`);
  return client;
}

async function run() {
  await createPeople();

  console.log("\nThe guard");
  const plain = await signIn(PEOPLE.plain);
  {
    const { data, error } = await plain.rpc("admin_users");
    check("a signed-in non-admin is refused", error !== null && (data ?? []).length === 0,
      error ? "" : `Got ${(data ?? []).length} row(s) of every teacher's details.`);
  }
  {
    const { data, error } = await createClient(URL, ANON, { auth: { persistSession: false } }).rpc("admin_users");
    check("a signed-out caller is refused", error !== null && (data ?? []).length === 0);
  }

  console.log("\nWhat an admin sees");
  const boss = await signIn(PEOPLE.boss);
  const { data, error } = await boss.rpc("admin_users");
  check("an admin can call it", error === null && Array.isArray(data), error?.message);
  const rows = data ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  check("every row carries a trial_ends_at key", rows.length > 0 && rows.every((r) => "trial_ends_at" in r));

  const t = byId.get(PEOPLE.trial.id);
  check("the 10 day Pro trial comes back with its end date",
    !!t && t.plan === "pro_trial" && t.trial_ends_at !== null && new Date(t.trial_ends_at).getTime() === new Date(trialEnd).getTime(),
    JSON.stringify(t));

  const l = byId.get(PEOPLE.legacy.id);
  check("an old Stripe trial returns current_period_end as its end",
    !!l && l.trial_ends_at !== null && new Date(l.trial_ends_at).getTime() === new Date(legacyEnd).getTime(),
    JSON.stringify(l));

  const paid = byId.get(PEOPLE.paid.id);
  check("a paid account with a stale trial date returns null", !!paid && paid.trial_ends_at === null, JSON.stringify(paid));

  const lapsed = byId.get(PEOPLE.lapsed.id);
  check("a lapsed trial already moved to free still returns its end date",
    !!lapsed && lapsed.trial_ends_at !== null && new Date(lapsed.trial_ends_at).getTime() === new Date(lapsedEnd).getTime(),
    JSON.stringify(lapsed));

  const quit = byId.get(PEOPLE.quit.id);
  check("a free account that once subscribed (canceled) returns null", !!quit && quit.trial_ends_at === null, JSON.stringify(quit));

  const free = byId.get(PEOPLE.plain.id);
  check("a free teacher returns null", !!free && free.trial_ends_at === null, JSON.stringify(free));
}

try {
  await run();
} catch (e) {
  failures.push({ name: "script error", detail: String(e?.message ?? e) });
  console.log(`  FAIL  script error: ${e?.message ?? e}`);
} finally {
  await cleanUp();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
