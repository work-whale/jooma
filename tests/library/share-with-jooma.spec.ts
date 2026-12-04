import { test, expect } from "@playwright/test";
import { admin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * Share, and Share with Jooma, on a tool's result page.
 *
 * Main path: a teacher opens a saved lesson plan and sees both buttons. Share
 * opens the share dialog for that run. Share with Jooma asks for consent with
 * the same wording as the Library, and Yes queues it ("Waiting for review"),
 * which is saved as a pending showcase row of the new kind.
 *
 * Must never happen: a report (it can hold a pupil's details) offering Share
 * with Jooma at all. It still gets Share, for colleagues.
 *
 * Which tools qualify is unit tested (tests/unit/showcase-target.spec.ts) and
 * the database rules are scripts/verify-showcase-resource.mjs. No model route
 * is called: the results are seeded runs, reopened with ?run=.
 *
 * Needs the showcase tables and the 20261204000200 migration on the database
 * these tests hit.
 *
 * localhost, never 127.0.0.1: React never hydrates on the latter here.
 */

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);
const NAV = { timeout: 90_000 };

const stamp = Date.now().toString(36);
const PLAN = `Share plan ${stamp}`;
const REPORT = `Share report ${stamp}`;

let migrated = false;
let teacher: TestTeacher;
let planId: string;
let reportId: string;

test.beforeAll(async () => {
  // The showcase table is there. (The new kind needs the 20261204000200
  // migration as well; without it the Yes test fails loudly, which is right.)
  const { error } = await admin.from("showcase_items").select("id").limit(1);
  if (error) return;
  teacher = await createTeacher("Sharejoo");
  const plan = await admin
    .from("tool_runs")
    .insert({
      user_id: teacher.id,
      tool_slug: "lesson-planner",
      title: PLAN,
      input: { topic: PLAN, yearGroup: "Year 5", subject: "Maths" },
      output: `# ${PLAN}\n\nStarter, main task and plenary.`,
    })
    .select("id")
    .single();
  if (plan.error) throw new Error(plan.error.message);
  planId = plan.data.id as string;
  const report = await admin
    .from("tool_runs")
    .insert({
      user_id: teacher.id,
      tool_slug: "report-writer",
      title: REPORT,
      input: { topic: REPORT },
      output: "Pupil details would be here.",
    })
    .select("id")
    .single();
  if (report.error) throw new Error(report.error.message);
  reportId = report.data.id as string;

  migrated = true;
});

test.afterAll(async () => {
  if (teacher) await deleteTeacher(teacher);
});

test("a lesson plan result has Share and Share with Jooma", async ({ page }) => {
  test.skip(!migrated, "showcase migration not pushed yet");
  await signIn(page, teacher);
  await page.goto(`/tools/lesson-planner?run=${planId}`, NAV);
  await expect(page.getByRole("heading", { name: "My results" })).toBeVisible(NAV);

  const share = page.getByTestId("share-result");
  const jooma = page.getByTestId("share-with-jooma");
  await expect(share).toBeVisible();
  await expect(jooma).toBeVisible();
  await expect(share).toBeEnabled(NAV);
  await expect(jooma).toBeEnabled(NAV);

  // Share opens the share dialog, which has the Link side for a classroom tool.
  await share.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(PLAN);
  await expect(dialog.getByRole("tab", { name: /link/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("Share with Jooma asks first, and Yes queues it for review", async ({ page }) => {
  test.skip(!migrated, "showcase migration not pushed yet");
  await signIn(page, teacher);
  await page.goto(`/tools/lesson-planner?run=${planId}`, NAV);
  await expect(page.getByTestId("share-with-jooma")).toBeEnabled(NAV);
  await page.getByTestId("share-with-jooma").click();

  const dialog = page.getByRole("dialog", { name: "Share on the Jooma homepage?" });
  await expect(dialog).toBeVisible();
  // Nothing is saved until Yes, and the wording says what goes public.
  await expect(dialog).toContainText("full name, subject, year group and country");
  const before = await admin.from("showcase_items").select("id").eq("tool_run_id", planId);
  expect(before.data ?? []).toHaveLength(0);

  await dialog.getByRole("button", { name: "Yes, share it" }).click();
  const waiting = page.getByRole("dialog", { name: "Waiting for review" });
  await expect(waiting).toBeVisible();

  const { data } = await admin
    .from("showcase_items")
    .select("kind, status, consent, title, user_id")
    .eq("tool_run_id", planId)
    .single();
  expect(data).toMatchObject({ kind: "resource", status: "pending", consent: true, title: PLAN, user_id: teacher.id });

  // Withdrawing is one click, and it is one row either way.
  await waiting.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => (await admin.from("showcase_items").select("status").eq("tool_run_id", planId).single()).data?.status)
    .toBe("withdrawn");
});

test("a report can be shared with colleagues but never offered to the homepage", async ({ page }) => {
  test.skip(!migrated, "showcase migration not pushed yet");
  await signIn(page, teacher);
  await page.goto(`/tools/report-writer?run=${reportId}`, NAV);
  await expect(page.getByTestId("share-result")).toBeVisible(NAV);
  await expect(page.getByTestId("share-with-jooma")).toHaveCount(0);

  // And the database agrees, whatever the page shows.
  const { count } = await admin
    .from("showcase_items")
    .select("id", { count: "exact", head: true })
    .eq("tool_run_id", reportId);
  expect(count).toBe(0);
});
