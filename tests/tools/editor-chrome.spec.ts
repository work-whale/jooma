import { test, expect, type Page } from "@playwright/test";
import { admin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * The slide editor's colours.
 *
 * The brief: dark purple for the top bar and the side bar, light purple behind
 * the slide, and burnt orange behind the mini slides in the tray. They are
 * tokens in globals.css (--j-editor-chrome, --j-editor-canvas, --j-editor-tray)
 * shared by the teacher's editor and the guest one on /create, so this checks
 * the colours the browser actually computed rather than the source.
 *
 * Nothing here generates a deck: the presentation is seeded, so no model call
 * is made and no credits are spent.
 *
 * localhost, never 127.0.0.1: React never hydrates on the latter here.
 */

test.setTimeout(240_000);
const NAV = { timeout: 120_000 };

const DEEP_PURPLE = "rgb(58, 28, 143)"; // --j-deep #3A1C8F
const LIGHT_PURPLE = "rgb(233, 226, 251)"; // --j-tint-2 #E9E2FB
const BURNT_ORANGE = "rgb(194, 85, 31)"; // --j-orange #C2551F

let teacher: TestTeacher;
let deckId = "";

test.beforeAll(async () => {
  teacher = await createTeacher("Chrome");
  const slide = (n: number) => ({
    shapes: [],
    images: [],
    background: "#ffffff",
    texts: [{
      id: `t${n}`, x: 80, y: 80, width: 800, text: `Slide ${n}`, fontSize: 48, fontWeight: "800",
      fontStyle: "normal", underline: false, fontFamily: "'Inter', sans-serif", color: "#1d1730", textAlign: "left",
    }],
  });
  const { data, error } = await admin
    .from("presentations")
    .insert({
      user_id: teacher.id,
      title: "Chrome check",
      slides: [slide(1), slide(2), slide(3)],
      // Saved generation params are what put "Change the brief" in the deck menu.
      generation_params: { topic: "The water cycle", slideCount: 3 },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  deckId = data.id as string;
});

test.afterAll(async () => {
  await deleteTeacher(teacher);
});

const background = (page: Page, part: string) =>
  page.locator(`[data-editor-chrome="${part}"]`).first().evaluate((el) => getComputedStyle(el).backgroundColor);

test("dark purple bars, a light purple stage and a burnt orange slide tray", async ({ page }) => {
  await signIn(page, teacher);
  await page.goto(`/editor/${deckId}`);

  await expect(page.locator('[data-editor-chrome="tray"]')).toBeVisible(NAV);

  expect(await background(page, "top")).toBe(DEEP_PURPLE);
  expect(await background(page, "rail")).toBe(DEEP_PURPLE);
  expect(await background(page, "canvas")).toBe(LIGHT_PURPLE);
  expect(await background(page, "tray")).toBe(BURNT_ORANGE);

  // Kept as the artefact to eyeball against the brief.
  await page.screenshot({ path: "test-results/editor-chrome.png" });
});

test("insert tools sit in a floating dock, named on hover", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, teacher);
  await page.goto(`/editor/${deckId}`);
  const dock = page.locator('[data-editor-chrome="rail"]');
  await expect(dock).toBeVisible(NAV);

  const box = (await dock.boundingBox())!;
  const top = (await page.locator('[data-editor-chrome="top"]').boundingBox())!;
  // A dock, not a full height rail.
  expect(box.height).toBeLessThan(900 / 2);
  // Floats clear of the top bar.
  expect(box.y).toBeGreaterThanOrEqual(top.y + top.height + 8);
  const radius = await dock.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
  expect(radius).toBeGreaterThanOrEqual(12);

  // Icons only: no visible text, but every button still has a name.
  const buttons = dock.getByRole("button");
  const count = await buttons.count();
  expect(count).toBeGreaterThanOrEqual(6);
  for (let i = 0; i < count; i++) {
    const b = buttons.nth(i);
    expect((await b.innerText()).trim()).toBe("");
    expect(((await b.getAttribute("aria-label")) ?? "").length).toBeGreaterThan(0);
  }

  // The name appears beside the icon on hover.
  await dock.getByRole("button", { name: "Pictures" }).hover();
  // The pill is aria-hidden (the button already has its name), so find it by role attribute.
  const tip = page.locator('[role="tooltip"]').filter({ hasText: "Pictures" });
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText("Pictures");
});

test("top bar holds no theme pill and no Edit prompt button", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, teacher);
  await page.goto(`/editor/${deckId}`);
  const bar = page.locator('[data-editor-chrome="top"]');
  await expect(bar).toBeVisible(NAV);
  // The deck menu proves the bar finished rendering with a saved brief.
  await expect(bar.getByRole("button", { name: "Deck options" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Switch theme" })).toHaveCount(0);
  await expect(bar.locator('[title="Switch theme"]')).toHaveCount(0);
  await expect(bar.getByText("Edit prompt")).toHaveCount(0);
});

test("deck menu offers Change the brief and Rename deck", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, teacher);
  await page.goto(`/editor/${deckId}`);
  const bar = page.locator('[data-editor-chrome="top"]');
  await expect(bar).toBeVisible(NAV);

  await bar.getByRole("button", { name: "Deck options" }).click();
  await page.getByRole("menuitem", { name: "Change the brief" }).click();
  await expect(page.getByRole("heading", { name: "Change the brief" })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Change the brief" })).toHaveCount(0);

  await bar.getByRole("button", { name: "Deck options" }).click();
  await page.getByRole("menuitem", { name: "Rename deck" }).click();
  const title = bar.getByPlaceholder("Untitled Slideshow");
  await expect(title).toBeFocused();
  const selected = await title.evaluate((el) => {
    const i = el as HTMLInputElement;
    return i.value.slice(i.selectionStart ?? 0, i.selectionEnd ?? 0);
  });
  expect(selected).toBe("Chrome check");
});

test("Design in the dock changes the theme and keeps it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, teacher);
  await page.goto(`/editor/${deckId}`);
  const dock = page.locator('[data-editor-chrome="rail"]');
  await expect(dock).toBeVisible(NAV);

  const openNightSky = async () => {
    await dock.getByRole("button", { name: "Design" }).click();
    const panel = page.getByTestId("editor-sidebar-panel");
    // Night Sky is a Professional theme; the picker opens on the deck's own family.
    await panel.getByRole("tab", { name: /Professional/ }).click();
    return panel.locator('[data-theme-id="dark"]');
  };

  const night = await openNightSky();
  await expect(night).toContainText("Night Sky");
  await expect(night).toHaveAttribute("aria-pressed", "false");
  await night.click();
  await expect(night).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-editor-chrome="top"]').getByText("Saved")).toBeVisible({ timeout: 30_000 });

  await page.reload();
  await expect(page.locator('[data-editor-chrome="tray"]')).toBeVisible(NAV);
  const again = await openNightSky();
  await expect(again).toHaveAttribute("aria-pressed", "true");
});
