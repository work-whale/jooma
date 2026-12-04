/*
 * Sharing with colleagues, end to end against a real database.
 *
 *   node scripts/verify-shared-copy.mjs
 *
 * Covers two fixes:
 *   1. Sharing with several colleagues when one already has the resource: every
 *      colleague who does not have it gets a row, the one who does is skipped.
 *   2. save_shared_copy: a slideshow shared with a colleague opens for them,
 *      because the function clones the sender's deck for the recipient.
 *
 * Every assertion runs through the ANON key as a signed-in throwaway user (the
 * service role bypasses RLS and would pass whatever the policies said). The
 * service role only creates fixtures and cleans up.
 *
 * RUN IT ON STAGING (.env.local). It creates and deletes users.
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
const section = (t) => console.log(`\n${t}`);

const stamp = Date.now();
const PEOPLE = {
  alice: { email: `verify-sc-a-${stamp}@jooma.test`, password: `pw-${stamp}-aaa`, username: `vsca${stamp}`.slice(0, 20) },
  bob: { email: `verify-sc-b-${stamp}@jooma.test`, password: `pw-${stamp}-bbb`, username: `vscb${stamp}`.slice(0, 20) },
  carol: { email: `verify-sc-c-${stamp}@jooma.test`, password: `pw-${stamp}-ccc`, username: `vscc${stamp}`.slice(0, 20) },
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
      surname: "Testerson",
      username: person.username,
      country: "GB",
    });
    if (pe) throw new Error(`Could not write ${name}'s profile: ${pe.message}`);
  }
}

async function cleanUp() {
  for (const person of Object.values(PEOPLE)) {
    if (person.id) {
      // Deleting the user cascades to their runs, presentations and shares.
      await admin.auth.admin.deleteUser(person.id).catch(() => {});
    }
  }
}

const UPSERT = { onConflict: "sender_id,recipient_id,source_run_id", ignoreDuplicates: true };

function shareRow(recipient, run) {
  return {
    recipient_id: recipient,
    source_run_id: run.id,
    tool_slug: run.tool_slug,
    title: run.title,
    input: run.input ?? {},
    output: run.output,
  };
}

async function run() {
  await createPeople();
  const alice = await signIn(PEOPLE.alice);
  const bob = await signIn(PEOPLE.bob);
  const carol = await signIn(PEOPLE.carol);
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const A = PEOPLE.alice.id;
  const B = PEOPLE.bob.id;
  const C = PEOPLE.carol.id;

  // Alice is connected to Bob and Carol. Edges have no insert policy by design.
  {
    const { error } = await admin.from("colleague_edges").insert([
      { user_id: A, other_id: B },
      { user_id: B, other_id: A },
      { user_id: A, other_id: C },
      { user_id: C, other_id: A },
    ]);
    if (error) throw new Error(`Could not connect the fixtures: ${error.message}`);
  }

  /* ── 1. Several colleagues, one already has it ──────────────────────── */

  section("Sharing with several colleagues");

  const { data: lesson, error: lessonError } = await alice
    .from("tool_runs")
    .insert({ tool_slug: "lesson-planner", title: "Fractions", input: { topic: "x" }, output: "BODY" })
    .select()
    .single();
  if (lessonError) throw new Error(`Could not create a resource: ${lessonError.message}`);

  {
    const { error } = await alice.from("shares").insert(shareRow(B, lesson));
    check("Bob already has the resource (setup)", error === null, error?.message);
  }

  {
    const { data, error } = await alice
      .from("shares")
      .upsert([shareRow(B, lesson), shareRow(C, lesson)], UPSERT)
      .select("recipient_id");
    check("upsert with ignoreDuplicates is allowed by RLS (insert only)", error === null, error?.message);
    check("only the new recipient is returned", data?.length === 1 && data[0].recipient_id === C,
      JSON.stringify(data));
  }

  {
    const { data: rows } = await admin.from("shares").select("recipient_id").eq("source_run_id", lesson.id);
    const byRecipient = (id) => (rows ?? []).filter((r) => r.recipient_id === id).length;
    check("Bob has exactly one share row", byRecipient(B) === 1, `Bob has ${byRecipient(B)}.`);
    check("Carol has exactly one share row", byRecipient(C) === 1, `Carol has ${byRecipient(C)}.`);
  }

  {
    // Repeat: nothing new, nothing doubled.
    const { data, error } = await alice
      .from("shares")
      .upsert([shareRow(B, lesson), shareRow(C, lesson)], UPSERT)
      .select("recipient_id");
    check("sharing again returns nobody new and does not error", error === null && (data ?? []).length === 0,
      error?.message ?? JSON.stringify(data));
  }

  {
    // The forged-share refusal still holds through the upsert path.
    const stranger = PEOPLE.bob.id;
    const { error } = await carol
      .from("shares")
      .upsert(shareRow(stranger, lesson), UPSERT)
      .select("recipient_id");
    check("upsert to a non-colleague is still refused", error !== null,
      error ? "" : "CAROL PUSHED A SHARE AT BOB, WHO IS NOT HER COLLEAGUE.");
  }

  /* ── 2. A slideshow opens for the recipient ─────────────────────────── */

  section("save_shared_copy: a slideshow");

  const slides = [
    { id: "s1", title: "Cover", body: "One" },
    { id: "s2", title: "Second", body: "Two" },
    { id: "s3", title: "Third", body: "Three" },
  ];
  const { data: deck, error: deckError } = await alice
    .from("presentations")
    .insert({ title: "Rivers deck", slides })
    .select()
    .single();
  if (deckError) throw new Error(`Could not create a deck: ${deckError.message}`);

  const { data: deckRun, error: deckRunError } = await alice
    .from("tool_runs")
    .insert({
      tool_slug: "slideshow",
      title: "Rivers deck",
      input: { presentationId: deck.id, slideCount: 3 },
      output: "Generated a 3-slide deck.",
    })
    .select()
    .single();
  if (deckRunError) throw new Error(`Could not create a deck run: ${deckRunError.message}`);

  {
    const { error } = await alice.from("shares").upsert(shareRow(B, deckRun), UPSERT);
    check("Alice shares the slideshow with Bob", error === null, error?.message);
  }
  const { data: deckShare } = await bob.from("shares").select("*").eq("source_run_id", deckRun.id).single();

  {
    // Before saving, Bob cannot read Alice's deck: that is the original bug.
    const { data } = await bob.from("presentations").select("id").eq("id", deck.id);
    check("Bob cannot read Alice's presentation directly", (data ?? []).length === 0);
  }

  // A third person, a stranger and a signed-out caller are all refused.
  {
    const { error } = await carol.rpc("save_shared_copy", { p_share_id: deckShare.id });
    check("a non-recipient cannot save Bob's share", error !== null,
      error ? "" : "CAROL SAVED A COPY OF A SHARE ADDRESSED TO BOB.");
    const { data: carolRuns } = await carol.from("tool_runs").select("id");
    check("and nothing lands in her library", (carolRuns ?? []).length === 0);
  }
  {
    const { error } = await alice.rpc("save_shared_copy", { p_share_id: deckShare.id });
    check("the sender cannot save a share addressed to someone else", error !== null,
      error ? "" : "THE SENDER SAVED INTO HER OWN LIBRARY VIA SOMEONE ELSE'S SHARE.");
  }
  {
    const { error } = await anon.rpc("save_shared_copy", { p_share_id: deckShare.id });
    check("a signed-out call is refused", error !== null,
      error ? "" : "AN ANONYMOUS CALLER RAN save_shared_copy.");
  }
  {
    const { error } = await bob.rpc("save_shared_copy", { p_share_id: "00000000-0000-0000-0000-000000000000" });
    check("an unknown share id is refused", error !== null);
  }

  let copyRunId = null;
  {
    const { data, error } = await bob.rpc("save_shared_copy", { p_share_id: deckShare.id });
    copyRunId = data;
    check("the recipient can save it", error === null && typeof data === "string", error?.message);
  }

  {
    const { data: copyRun } = await bob.from("tool_runs").select("*").eq("id", copyRunId).single();
    check("the copy is Bob's slideshow run", copyRun?.user_id === PEOPLE.bob.id && copyRun?.tool_slug === "slideshow");
    check("it keeps the title and output", copyRun?.title === "Rivers deck" && copyRun?.output === "Generated a 3-slide deck.");
    const newDeckId = copyRun?.input?.presentationId;
    check("it points at a NEW deck, not Alice's", typeof newDeckId === "string" && newDeckId !== deck.id,
      `presentationId is ${newDeckId}`);
    check("other input keys are kept", copyRun?.input?.slideCount === 3);

    const { data: bobDeck, error } = await bob.from("presentations").select("*").eq("id", newDeckId).single();
    check("Bob can read the cloned deck", error === null && bobDeck?.user_id === PEOPLE.bob.id, error?.message);
    // Compared with the stored deck, not the local literal: jsonb reorders keys.
    check("its slides match Alice's", bobDeck?.slides?.length === 3 && JSON.stringify(bobDeck.slides) === JSON.stringify(deck.slides));
    check("its title matches", bobDeck?.title === "Rivers deck");

    // Editing the copy must not touch the original.
    await bob.from("presentations").update({ title: "Bob's edit" }).eq("id", newDeckId);
    const { data: orig } = await admin.from("presentations").select("title").eq("id", deck.id).single();
    check("editing the copy leaves Alice's deck alone", orig?.title === "Rivers deck");
  }

  {
    const { data: share } = await bob.from("shares").select("saved_at, saved_run_id").eq("id", deckShare.id).single();
    check("the share is stamped saved, pointing at the copy",
      share?.saved_at !== null && share?.saved_run_id === copyRunId, JSON.stringify(share));
  }

  {
    // Twice: one deck, the same run.
    const { data, error } = await bob.rpc("save_shared_copy", { p_share_id: deckShare.id });
    check("calling twice returns the same run", error === null && data === copyRunId, error?.message ?? `${data} vs ${copyRunId}`);
    const { data: decks } = await bob.from("presentations").select("id");
    const { data: runs } = await bob.from("tool_runs").select("id").eq("tool_slug", "slideshow");
    check("and makes only one deck and one run", (decks ?? []).length === 1 && (runs ?? []).length === 1,
      `${(decks ?? []).length} decks, ${(runs ?? []).length} runs`);
  }

  /* ── 3. Other tools are copied exactly as before ────────────────────── */

  section("save_shared_copy: a non-deck tool");

  {
    const { data: share } = await bob.from("shares").select("*").eq("source_run_id", lesson.id).single();
    const { data: id, error } = await bob.rpc("save_shared_copy", { p_share_id: share.id });
    check("saves", error === null, error?.message);
    const { data: copy } = await bob.from("tool_runs").select("*").eq("id", id).single();
    check("slug, title, input and output are the snapshot's",
      copy?.tool_slug === "lesson-planner" && copy?.title === "Fractions" && copy?.output === "BODY"
        && JSON.stringify(copy?.input) === JSON.stringify({ topic: "x" }),
      JSON.stringify(copy));
    const { data: after } = await bob.from("shares").select("saved_run_id").eq("id", share.id).single();
    check("the share points at the copy", after?.saved_run_id === id);
  }

  /* ── 4. The sender's deck is gone ───────────────────────────────────── */

  section("save_shared_copy: the sender's deck was deleted");

  {
    const { data: deck2 } = await alice.from("presentations").insert({ title: "Gone", slides }).select().single();
    const { data: run2 } = await alice
      .from("tool_runs")
      .insert({ tool_slug: "slideshow", title: "Gone", input: { presentationId: deck2.id }, output: "Generated a 3-slide deck." })
      .select()
      .single();
    await alice.from("shares").upsert(shareRow(B, run2), UPSERT);
    await alice.from("presentations").delete().eq("id", deck2.id);
    const { data: share } = await bob.from("shares").select("id").eq("source_run_id", run2.id).single();
    const { error } = await bob.rpc("save_shared_copy", { p_share_id: share.id });
    check("a clear error is raised", error !== null && /no longer available/i.test(error.message), error?.message);
    const { data: runs } = await bob.from("tool_runs").select("id").eq("title", "Gone");
    check("and no broken run is left in the library", (runs ?? []).length === 0);
    const { data: after } = await bob.from("shares").select("saved_at").eq("id", share.id).single();
    check("and the share stays unsaved", after?.saved_at === null);
  }
}

try {
  await run();
} catch (err) {
  failures.push({ name: "the script itself", detail: err.message });
  console.error(err);
} finally {
  await cleanUp();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(` - ${f.name}${f.detail ? `: ${f.detail}` : ""}`);
  process.exit(1);
}
