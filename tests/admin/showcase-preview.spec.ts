import { test, expect } from "@playwright/test";
import { admin, createAdmin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * The "Made with Jooma" queue: a sidebar badge for waiting entries, and a
 * drawer that shows a whole resource before an admin approves it.
 *
 * admin_list_showcase() already gives the queue card a 600 character excerpt
 * and the first slide, which is enough to recognise a card but not enough to
 * actually read it. The drawer reads admin_showcase_item(id) instead, which
 * has no trimming.
 *
 * One story told in order: the badge, open a resource and read it in full,
 * approve it from the drawer, then the drawer on a resource that is no
 * longer there. Serial so each step can rely on the one before it rather than
 * re-deriving fixtures.
 *
 * Note on the "deleted resource" fixture: showcase_items.tool_run_id is
 * `references tool_runs(id) on delete cascade`, so deleting a teacher's tool
 * run deletes their showcase row with it (confirmed by
 * scripts/verify-showcase-resource.mjs — "and takes the showcase row with
 * it"). There is no way for a pending showcase row to outlive its resource.
 * What IS real is the race: the admin's queue page has already loaded the
 * row when the teacher deletes the resource underneath it, and only then does
 * the admin click Preview. That is what this fixture reproduces: load the
 * queue first, delete the tool run after, click Preview on the now-stale row.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const NAV = { timeout: 120_000 };
const stamp = Date.now();

let teacher: TestTeacher;
let reviewer: TestTeacher;
let runA: string;
let runB: string;
let itemAId: string;
let itemBId: string;

const TITLE_A = `Preview spec resource A ${stamp}`;
const TITLE_B = `Preview spec resource B ${stamp}`;
// Over 700 characters of filler before the question, so a test that reads it
// back proves the drawer shows the whole output, not the queue card's 600
// character excerpt.
const PASSAGE = "A worksheet passage sentence about fractions for the test fixture. ".repeat(12);
const QUESTION = `Question ${stamp}: what is two fifths of ten?`;
const OUTPUT_A = `${PASSAGE}\n\n${QUESTION}`;

test.beforeAll(async () => {
  teacher = await createTeacher("Showcased");
  reviewer = await createAdmin("ShowcaseReviewer");

  const { data: ra, error: raErr } = await admin
    .from("tool_runs")
    .insert({ user_id: teacher.id, tool_slug: "lesson-planner", title: TITLE_A, input: { topic: "Fractions", yearGroup: "Year 5", subject: "Maths" }, output: OUTPUT_A })
    .select("id")
    .single();
  if (raErr) throw new Error(raErr.message);
  runA = ra.id as string;

  const { data: ia, error: iaErr } = await admin
    .from("showcase_items")
    .insert({ user_id: teacher.id, kind: "resource", tool_run_id: runA, slug: `preview-spec-a-${stamp}`, title: TITLE_A, consent: true, status: "pending" })
    .select("id")
    .single();
  if (iaErr) throw new Error(iaErr.message);
  itemAId = ia.id as string;

  const { data: rb, error: rbErr } = await admin
    .from("tool_runs")
    .insert({ user_id: teacher.id, tool_slug: "lesson-planner", title: TITLE_B, input: { topic: "Decimals" }, output: `Output for B ${stamp}` })
    .select("id")
    .single();
  if (rbErr) throw new Error(rbErr.message);
  runB = rb.id as string;

  const { data: ib, error: ibErr } = await admin
    .from("showcase_items")
    .insert({ user_id: teacher.id, kind: "resource", tool_run_id: runB, slug: `preview-spec-b-${stamp}`, title: TITLE_B, consent: true, status: "pending" })
    .select("id")
    .single();
  if (ibErr) throw new Error(ibErr.message);
  itemBId = ib.id as string;
});

test.afterAll(async () => {
  await admin.from("showcase_items").delete().in("id", [itemAId, itemBId].filter(Boolean));
  await admin.from("tool_runs").delete().in("id", [runA, runB].filter(Boolean));
  await deleteTeacher(teacher);
  await deleteTeacher(reviewer);
});

test("sidebar shows the waiting count", async ({ page }) => {
  const { count, error } = await admin
    .from("showcase_items")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  expect(error).toBeNull();
  expect(count ?? 0).toBeGreaterThan(0);

  await signIn(page, reviewer);
  await page.goto("/admin/showcase?status=pending");
  const link = page.locator('a[href="/admin/showcase"]');
  await expect(link).toContainText(String(count), NAV);
});

test("preview shows the whole resource", async ({ page }) => {
  await signIn(page, reviewer);
  await page.goto("/admin/showcase?status=pending");

  const row = page.locator("li", { hasText: TITLE_A });
  await expect(row).toBeVisible(NAV);
  await row.getByRole("button", { name: "Preview", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible(NAV);
  await expect(drawer).toContainText(QUESTION, NAV);
});

test("approve from the drawer", async ({ page }) => {
  await signIn(page, reviewer);
  await page.goto("/admin/showcase?status=pending");

  const row = page.locator("li", { hasText: TITLE_A });
  await expect(row).toBeVisible(NAV);
  await row.getByRole("button", { name: "Preview", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible(NAV);
  await drawer.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("On the homepage.")).toBeVisible(NAV);

  const { data } = await admin.from("showcase_items").select("status").eq("id", itemAId).single();
  expect(data?.status).toBe("approved");
});

test("a deleted resource shows a notice", async ({ page }) => {
  await signIn(page, reviewer);
  await page.goto("/admin/showcase?status=pending");

  const row = page.locator("li", { hasText: TITLE_B });
  await expect(row).toBeVisible(NAV);

  // The resource disappears from under the already-loaded queue page, the
  // same race an admin can hit in the real console.
  const { error: delErr } = await admin.from("tool_runs").delete().eq("id", runB);
  expect(delErr).toBeNull();
  const { count: stillThere } = await admin
    .from("showcase_items")
    .select("id", { count: "exact", head: true })
    .eq("id", itemBId);
  expect(stillThere).toBe(0);

  await row.getByRole("button", { name: "Preview", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible(NAV);
  await expect(drawer).toContainText("This resource has been deleted, so there is nothing to preview.", NAV);
  // Scoped to the drawer: the page itself always carries one role="alert",
  // Next.js's own visually-hidden route announcer, which is not an error.
  await expect(drawer.getByRole("alert")).toHaveCount(0);
});
