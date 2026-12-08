import { test, expect } from "@playwright/test";
import { admin, createAdmin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * Admin Teachers page: the status filter's "Trial live" and "Trial ended".
 * The rules are unit tested (tests/unit/admin-trial-state.spec.ts); this proves
 * the page gets trial_ends_at from admin_users() and filters on it.
 *
 * Today's 10 day trial is plan pro_trial with a null subscription_status, which
 * the old "trialing" option never matched. An expired one still reads pro_trial
 * until the teacher next opens the app, so it must show under "Trial ended" and
 * never under "Trial live". The Plan column says Free; the trial is the Status
 * badge, never the raw "pro_trial".
 *
 * Each check searches for one teacher's email, so other rows never interfere.
 */

const DAY = 86_400_000;
let boss: TestTeacher | null = null;
let live: TestTeacher | null = null;
let ended: TestTeacher | null = null;
let free: TestTeacher | null = null;

async function seedTrial(t: TestTeacher, endsAt: Date) {
  const { error } = await admin
    .from("profiles")
    .update({ plan: "pro_trial", subscription_status: null, trial_ends_at: endsAt.toISOString() })
    .eq("id", t.id);
  if (error) throw new Error(error.message);
}

test.beforeAll(async () => {
  boss = await createAdmin("Bea");
  live = await createTeacher("Livia");
  ended = await createTeacher("Enid");
  free = await createTeacher("Fred");
  await seedTrial(live, new Date(Date.now() + 5 * DAY));
  await seedTrial(ended, new Date(Date.now() - DAY));
});

test.afterAll(async () => {
  await deleteTeacher(boss);
  await deleteTeacher(live);
  await deleteTeacher(ended);
  await deleteTeacher(free);
});

test("Trial live and Trial ended split today's 10 day trials correctly", async ({ page }) => {
  await signIn(page, boss!);
  await page.goto("/admin/users");

  const search = page.getByPlaceholder("Name, email or user ID");
  const status = page.locator("select", { has: page.locator("option", { hasText: "Trial live" }) });
  const plan = page.locator("select", { has: page.locator("option", { hasText: "Pro trial" }) }).first();
  const rowFor = (t: TestTeacher) => page.locator("tr", { hasText: t.email });
  // The table filters in the browser, so each check searches for one email.
  const find = async (t: TestTeacher) => {
    await search.fill(t.email);
    return rowFor(t);
  };

  await status.selectOption("trial_live");
  await expect(await find(live!)).toBeVisible();
  await expect(await find(ended!)).toHaveCount(0);
  await expect(await find(free!)).toHaveCount(0);

  await status.selectOption("trial_ended");
  await expect(await find(ended!)).toBeVisible();
  await expect(await find(live!)).toHaveCount(0);
  await expect(await find(free!)).toHaveCount(0);

  // The plan filter has a Pro trial option (live and ended both hold it, so
  // they are not lost from every plan filter).
  await status.selectOption("");
  await plan.selectOption("pro_trial");
  await expect(await find(live!)).toBeVisible();
  await expect(await find(ended!)).toBeVisible();
  await expect(await find(free!)).toHaveCount(0);
  // Plan column says what they pay (Free); the trial shows as the status
  // badge, never as the raw value.
  await search.fill(live!.email);
  await expect(rowFor(live!).getByText(/^free$/i)).toBeVisible();
  await expect(rowFor(live!).getByText(/^Trialing/)).toBeVisible();
  await expect(rowFor(live!).getByText("Pro trial", { exact: true })).toHaveCount(0);
  await expect(page.getByText("pro_trial", { exact: true })).toHaveCount(0);
  await search.fill(ended!.email);
  await expect(rowFor(ended!).getByText("Trial ended", { exact: true })).toBeVisible();
});
