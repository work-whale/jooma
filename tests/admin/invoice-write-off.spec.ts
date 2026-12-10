import { test, expect, type Page } from "@playwright/test";
import { admin, createAdminWithRole, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * Payments & invoices: what a failed card payment offers, and writing one off.
 *
 * The seeded payments have no Stripe invoice, so the write-off route takes
 * its "our row only" branch and the test costs nothing in Stripe; what it
 * does for each Stripe state is unit tested (writeOffStep in
 * tests/unit/invoice-actions.spec.ts), and the database half by
 * scripts/verify-invoice-write-off.mjs.
 *
 * Edge cases here: Mark paid never on a card payment, still on a school
 * invoice; the write-off needs a reason; the row leaves the act-on-these
 * list and the Failed payments count; the route refuses an admin without
 * issue_refunds (support) and a teacher.
 */

test.setTimeout(180_000);
const NAV = { timeout: 60_000 };

let finance: TestTeacher;
let support: TestTeacher;
let teacher: TestTeacher;
const stamp = Date.now();
const CARD = `E2E-WO-${stamp}-CARD`;
const SCHOOL = `E2E-WO-${stamp}-SCHOOL`;
const ids: Record<string, string> = {};

test.beforeAll(async () => {
  finance = await createAdminWithRole("Fiona", "finance");
  support = await createAdminWithRole("Sam", "support");
  teacher = await createTeacher("Wendy");
  const { data, error } = await admin
    .from("invoices")
    .insert([
      { reference: CARD, user_id: teacher.id, type: "card", amount_gbp: 71.99, status: "failed", attempt_count: 9, failure_reason: "Insufficient funds. The bank says try again later." },
      { reference: SCHOOL, user_id: null, type: "school", amount_gbp: 300, status: "overdue", due_at: "2026-11-01", attempt_count: 0, failure_reason: null },
    ])
    .select("id, reference");
  if (error) throw error;
  for (const r of data) ids[r.reference as string] = r.id as string;
});

test.afterAll(async () => {
  const all = Object.values(ids);
  if (all.length) {
    await admin.from("admin_audit_log").delete().in("object_id", all);
    await admin.from("invoices").delete().in("id", all);
  }
  await deleteTeacher(finance);
  await deleteTeacher(support);
  await deleteTeacher(teacher);
});

const failedCount = async (page: Page) => {
  const card = page.locator("div", { has: page.getByText("Failed payments", { exact: true }) }).last();
  return Number((await card.locator("p.text-2xl").innerText()).replace(/[^0-9]/g, ""));
};

test("a failed card payment offers Write off, never Mark paid; a school invoice keeps Mark paid", async ({ page }) => {
  await signIn(page, finance);
  await page.goto("/admin/revenue");
  const card = page.getByTestId(`actions-${CARD}`);
  await expect(card).toBeVisible(NAV);
  await expect(card.getByRole("button", { name: "Write off" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Mark paid" })).toHaveCount(0);
  await expect(page.getByText("Insufficient funds. The bank says try again later.").first()).toBeVisible();

  const school = page.getByTestId(`actions-${SCHOOL}`);
  await expect(school.getByRole("button", { name: "Mark paid" })).toBeVisible();
  await expect(school.getByRole("button", { name: "Write off" })).toHaveCount(0);
});

test("writing off needs a reason, then the payment leaves the list and the count", async ({ page }) => {
  await signIn(page, finance);
  await page.goto("/admin/revenue");
  await expect(page.getByTestId(`actions-${CARD}`)).toBeVisible(NAV);
  const before = await failedCount(page);

  await page.getByTestId(`actions-${CARD}`).getByRole("button", { name: "Write off" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Write off" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Plan already ended").check();
  await confirm.click();

  await expect(page.getByText(`${CARD} written off.`)).toBeVisible(NAV);
  await expect(page.getByTestId(`actions-${CARD}`)).toHaveCount(0, NAV);
  expect(await failedCount(page)).toBe(before - 1);

  const { data } = await admin.from("invoices").select("status, written_off_reason").eq("id", ids[CARD]).single();
  expect(data).toEqual({ status: "written_off", written_off_reason: "plan_ended" });
});

test("the write-off route refuses support and teachers, and a payment that is not failed", async ({ page }) => {
  const { data: fresh } = await admin
    .from("invoices")
    .insert({ reference: `${CARD}-2`, user_id: teacher.id, type: "card", amount_gbp: 7.99, status: "failed" })
    .select("id")
    .single();
  ids[`${CARD}-2`] = fresh!.id as string;
  const url = `/api/admin/invoices/${fresh!.id}/write-off`;

  await signIn(page, support);
  expect((await page.request.post(url, { data: { reason: "other" } })).status()).toBe(403);

  await page.context().clearCookies();
  await signIn(page, teacher);
  expect((await page.request.post(url, { data: { reason: "other" } })).status()).toBe(403);

  await page.context().clearCookies();
  await signIn(page, finance);
  expect((await page.request.post(url, { data: { reason: "made up" } })).status()).toBe(400);
  expect((await page.request.post(`/api/admin/invoices/${ids[SCHOOL]}/write-off`, { data: { reason: "other" } })).status()).toBe(409);

  const { data } = await admin.from("invoices").select("status").eq("id", fresh!.id).single();
  expect(data?.status).toBe("failed");
});

/*
 * Email teacher. No real email leaves: the first test cancels at the
 * confirm box, the others are refused before sending. The send itself was
 * checked once by hand on staging (handover).
 */
async function seedFailed(suffix: string, extra: Record<string, unknown> = {}) {
  const reference = `${CARD}-${suffix}`;
  const { data, error } = await admin
    .from("invoices")
    .insert({ reference, user_id: teacher.id, type: "card", amount_gbp: 7.99, status: "failed", attempt_count: 4, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  ids[reference] = data.id as string;
  return reference;
}

test("Email teacher names the come-back email when the plan has ended, and Cancel sends nothing", async ({ page }) => {
  const ref = await seedFailed("MAIL");
  await signIn(page, finance);
  await page.goto("/admin/revenue");
  await page.getByTestId(`actions-${ref}`).getByRole("button", { name: "Email teacher" }).click(NAV);

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Moved to Free, come back any time", NAV);
  await expect(dialog).toContainText("Your payment didn't go through");
  await expect(dialog).toContainText(teacher.email);
  await dialog.getByRole("button", { name: "Cancel" }).click();

  const { data } = await admin.from("invoices").select("last_emailed_at").eq("id", ids[ref]).single();
  expect(data?.last_emailed_at).toBeNull();
});

test("Email teacher refuses a payment with no account, and a second email the same day", async ({ page }) => {
  const orphan = await seedFailed("ORPHAN", { user_id: null });
  const recent = await seedFailed("RECENT", { last_emailed_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
  await signIn(page, finance);
  await page.goto("/admin/revenue");

  await page.getByTestId(`actions-${orphan}`).getByRole("button", { name: "Email teacher" }).click(NAV);
  await expect(page.getByText("No Jooma account is linked to this payment.")).toBeVisible(NAV);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId(`actions-${recent}`).getByRole("button", { name: "Email teacher" }).click();
  await expect(page.getByText("Already emailed today.")).toBeVisible(NAV);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the email route refuses support and teachers", async ({ page }) => {
  const ref = await seedFailed("MAIL2");
  const url = `/api/admin/invoices/${ids[ref]}/email`;
  await signIn(page, support);
  expect((await page.request.post(url, { data: { dryRun: true } })).status()).toBe(403);
  await page.context().clearCookies();
  await signIn(page, teacher);
  expect((await page.request.post(url, { data: { dryRun: true } })).status()).toBe(403);
});
