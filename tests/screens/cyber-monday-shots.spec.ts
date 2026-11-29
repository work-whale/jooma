import { test, type Page } from "@playwright/test";
import { createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";
import { CYBER_MONDAY } from "@/app/lib/cyber-monday";

/*
 * Before/after screenshots for the Cyber Monday offer (not an assertion suite).
 * Before = production as it is today (read only) and the dashboard with the
 * offer endpoint answering inactive; after = this build.
 *   npx playwright test tests/screens/cyber-monday-shots.spec.ts
 * Output: docs/screenshots/2026-11-30-cyber-monday/ (gitignored).
 */
const OUT = "docs/screenshots/2026-11-30-cyber-monday";
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

async function shot(page: Page, name: string, full = false) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
}

test.describe.configure({ mode: "serial" });

test("landing, before (production) and after", async ({ page }) => {
  for (const [label, vp] of [["desktop", DESK], ["phone", PHONE]] as const) {
    await page.setViewportSize(vp);
    await page.goto("https://www.jooma.ai/");
    await shot(page, `landing-${label}-before`);
    await page.goto("https://www.jooma.ai/");
    await page.locator("#pricing").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.locator("#pricing").screenshot({ path: `${OUT}/pricing-${label}-before.png` });
    await page.goto("/");
    await page.getByTestId("cm-bar").waitFor();
    await shot(page, `landing-${label}-after`);
    await page.goto("/");
    await page.locator("#pricing").scrollIntoViewIfNeeded();
    await page.getByTestId("pricing-pro-was").waitFor();
    await page.waitForTimeout(1500);
    await page.locator("#pricing").screenshot({ path: `${OUT}/pricing-${label}-after.png` });
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (scroll > 0) throw new Error(`horizontal scroll ${scroll}px on ${label}`);
  }
});

test.describe("dashboard", () => {
  let teacher: TestTeacher;
  test.beforeAll(async () => {
    teacher = await createTeacher("Shot");
  });
  test.afterAll(async () => {
    await deleteTeacher(teacher);
  });

  const figures = { normal: 71.99, now: 35.99, perMonth: 2.99, monthly: 7.99, twelveMonthly: 95.88, saveVsYear: 36, saveVsMonthly: 59.89 };
  const mock = (page: Page, body: object) =>
    page.route("**/api/offers/cyber-monday", (r) => r.fulfill({ json: body }));

  test("before and per audience", async ({ page }) => {
    await signIn(page, teacher);
    for (const [label, vp] of [["desktop", DESK], ["phone", PHONE]] as const) {
      await page.setViewportSize(vp);
      await page.unrouteAll();
      await mock(page, { active: false });
      await page.goto("/dashboard");
      await page.getByTestId("today-subline").waitFor();
      await shot(page, `dashboard-${label}-before`);
      for (const audience of ["buyer", "monthly", "annual"]) {
        await page.unrouteAll();
        await mock(page, { active: true, endsAt: CYBER_MONDAY.endsAt, code: "CYBERMONDAY", audience, plan: "pro", figures });
        await page.goto("/dashboard");
        await page.getByTestId(audience === "annual" ? "cm-card-annual" : "cm-card").waitFor();
        await shot(page, `dashboard-${label}-after-${audience}`);
      }
    }
    await page.unrouteAll();
    await page.setViewportSize(DESK);
    await page.goto("/pricing?plan=pro&interval=year&from=cyber-monday");
    await page.getByTestId("cm-picker-note").waitFor();
    await shot(page, "picker-desktop-after", true);
  });
});
