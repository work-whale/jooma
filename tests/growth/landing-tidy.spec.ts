import { test, expect } from "@playwright/test";

/*
 * The landing page after the tidy, signed out.
 *
 * No model and no database writes: it only loads the public page. What it
 * guards is what the tidy changed. No invented colleagues, the price stated in
 * Pricing and the FAQ but not repeated in the value band, and the dashboard
 * picture asking the image optimiser for a sharp variant on a retina screen.
 */

test.describe("landing tidy, signed out", () => {
  test("renders the hero, pricing and FAQ, with no invented colleagues", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#pricing")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Questions teachers ask about Jooma" })).toBeVisible();

    const text = await page.locator("body").innerText();
    for (const name of ["Sarah M", "Danny O", "Mark L"]) {
      expect(text, `"${name}" is back on the landing page`).not.toContain(name);
    }
    // The staffroom section stays, describing what happens rather than who.
    await expect(page.getByRole("heading", { name: "Share with colleagues" })).toBeVisible();
  });

  test("the value band quotes no price and no longer says Free to refine", async ({ page }) => {
    await page.goto("/");
    const band = page.locator("section", { has: page.getByRole("heading", { name: "Pro has everything included." }) });
    await expect(band).toBeVisible();
    const text = await band.innerText();
    expect(text).not.toContain("£");
    expect(text).not.toMatch(/free to refine/i);
    expect(text).toMatch(/refining with Jo on every paid plan/i);
  });

  test("the tool count is said in the hero, tools grid and FAQ only", async ({ page }) => {
    await page.goto("/");
    // textContent, not innerText: a closed FAQ answer is still in the page.
    const text = (await page.locator("body").textContent()) ?? "";
    // Hero strip, tools grid eyebrow and the FAQ answers.
    const says = text.match(/thirty five/gi) ?? [];
    expect(says.length).toBeGreaterThanOrEqual(3);
    // Reworded elsewhere: the problem section, inside Jooma and the Ask Jo showcase.
    expect(text).not.toContain("Thirty five tools that do the jobs you take home");
    expect(text).not.toContain("Thirty five tools is a lot to remember");
    expect(text).not.toContain("Thirty five tools, your library");
  });
});

test.describe("the dashboard picture on a retina screen", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1200, height: 900 } });

  test("asks the optimiser for a variant at least 2000px wide, at quality 90", async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/_next/image") && req.url().includes("inside-jooma")) requested.push(req.url());
    });

    await page.goto("/");
    const img = page.locator('img[src*="inside-jooma"]').first();
    await img.scrollIntoViewIfNeeded();
    await expect.poll(async () => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

    const current = await img.evaluate((el: HTMLImageElement) => el.currentSrc);
    const w = Number(new URL(current).searchParams.get("w"));
    const q = Number(new URL(current).searchParams.get("q"));
    expect(w, `currentSrc ${current}`).toBeGreaterThanOrEqual(2000);
    // The allowlist coerces anything else, so 90 here proves the config took.
    expect(q).toBe(90);

    // The optimiser accepted it (a quality off the allowlist is a 400).
    const res = await page.request.get(current);
    expect(res.status()).toBe(200);
    expect(requested.length).toBeGreaterThan(0);
  });

  test("a 1x screen is not sent the big file", async ({ browser }) => {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/");
    const img = page.locator('img[src*="inside-jooma"]').first();
    await img.scrollIntoViewIfNeeded();
    await expect.poll(async () => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    const w = Number(new URL(await img.evaluate((el: HTMLImageElement) => el.currentSrc)).searchParams.get("w"));
    expect(w).toBeLessThan(2000);
    await ctx.close();
  });
});
