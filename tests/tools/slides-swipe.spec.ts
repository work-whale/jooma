import { test, expect, type Locator } from "@playwright/test";
import { admin, asTeacher, createTeacher, deleteTeacher, type TestTeacher } from "../support/users";

/*
 * Swipe between slides on a phone.
 *
 * The page is a shared deck (/share/<token>), which is MadeDeck, the same
 * component /made shows, and Present opens the same PresentationViewer the
 * editor, Staff Slides and Assembly use.
 *
 * Main path: swipe left goes to slide 2, swipe right goes back to 1, in the
 * page and in present mode.
 *
 * Must never happen: a swipe past either end wraps or moves; a mostly vertical
 * drag (a scroll) or a mouse drag changes slide.
 *
 * The thresholds are unit tested in tests/unit/swipe.spec.ts. Swipes are sent
 * as pointer events with pointerType "touch", which is what the hook listens
 * to; a real finger on a real phone is left to a hand check.
 *
 * localhost, never 127.0.0.1: React never hydrates on the latter here.
 */

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
const NAV = { timeout: 90_000 };

const slide = (text: string) => ({
  shapes: [],
  images: [],
  background: "#ffffff",
  texts: [
    {
      id: "t1",
      x: 80,
      y: 80,
      width: 800,
      text,
      fontSize: 40,
      fontWeight: "800",
      fontStyle: "normal",
      underline: false,
      fontFamily: "Inter, sans-serif",
      color: "#1a1a1a",
      textAlign: "left",
    },
  ],
});

let owner: TestTeacher | null = null;
let shareUrl = "";

test.beforeAll(async () => {
  owner = await createTeacher("Swiper");
  const { data: deck, error } = await admin
    .from("presentations")
    .insert({
      user_id: owner.id,
      title: "Swipe deck",
      slides: [slide("Slide one"), slide("Slide two"), slide("Slide three")],
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const { data: run, error: runErr } = await admin
    .from("tool_runs")
    .insert({
      user_id: owner.id,
      tool_slug: "slideshow",
      title: "Swipe deck",
      input: { presentationId: deck.id },
      output: "",
    })
    .select("id")
    .single();
  if (runErr) throw new Error(runErr.message);
  const asOwner = await asTeacher(owner);
  const { data: token, error: linkErr } = await asOwner.rpc("create_resource_link", { p_run_id: run.id });
  if (linkErr) throw new Error(linkErr.message);
  shareUrl = `/share/${token}`;
});

test.afterAll(async () => {
  await deleteTeacher(owner);
});

/** One swipe: pointer down, a few moves, pointer up, all in a quick burst. */
async function swipe(target: Locator, dx: number, dy = 0, pointerType: "touch" | "mouse" = "touch") {
  await target.evaluate(
    (el, a) => {
      const r = el.getBoundingClientRect();
      const x0 = r.left + r.width / 2;
      const y0 = r.top + r.height / 2;
      const base = { pointerId: 7, pointerType: a.pointerType, isPrimary: true, bubbles: true, cancelable: true };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...base, clientX: x0, clientY: y0 }));
      el.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: x0 + a.dx / 2, clientY: y0 + a.dy / 2 }));
      el.dispatchEvent(new PointerEvent("pointerup", { ...base, clientX: x0 + a.dx, clientY: y0 + a.dy }));
    },
    { dx, dy, pointerType },
  );
}

const active = (page: import("@playwright/test").Page) => page.locator('button[aria-current="true"][aria-label^="Slide"]');

test("swipe left goes to slide 2, swipe right goes back, and the ends hold", async ({ page }) => {
  await page.goto(shareUrl, NAV);
  const stage = page.getByTestId("deck-stage");
  await expect(stage).toBeVisible(NAV);
  await expect(stage).toHaveAttribute("data-active", "0");

  // Before the first slide: nothing.
  await swipe(stage, 150);
  await expect(stage).toHaveAttribute("data-active", "0");

  await swipe(stage, -150);
  await expect(stage).toHaveAttribute("data-active", "1");
  await expect(active(page)).toHaveAttribute("aria-label", "Slide 2");

  await swipe(stage, 150);
  await expect(stage).toHaveAttribute("data-active", "0");
  await expect(active(page)).toHaveAttribute("aria-label", "Slide 1");

  // Past the last slide: nothing, and no wrap to the first.
  await swipe(stage, -150);
  await swipe(stage, -150);
  await expect(stage).toHaveAttribute("data-active", "2");
  await swipe(stage, -150);
  await expect(stage).toHaveAttribute("data-active", "2");
});

test("a scroll or a mouse drag does not change slide", async ({ page }) => {
  await page.goto(shareUrl, NAV);
  const stage = page.getByTestId("deck-stage");
  await expect(stage).toBeVisible(NAV);

  // Mostly vertical, even though it drifts sideways.
  await swipe(stage, -60, 200);
  await expect(stage).toHaveAttribute("data-active", "0");

  // A mouse drag keeps meaning what it did before: nothing.
  await swipe(stage, -150, 0, "mouse");
  await expect(stage).toHaveAttribute("data-active", "0");
});

test("swiping in present mode turns the slides", async ({ page }) => {
  await page.goto(shareUrl, NAV);
  await page.getByRole("button", { name: "Present" }).click(NAV);
  const counter = page.getByText(/^\d \/ 3$/);
  await expect(counter).toHaveText("1 / 3", NAV);

  const viewer = page.getByRole("button", { name: "Exit presentation" }).locator("..");
  await swipe(viewer, -150);
  await expect(counter).toHaveText("2 / 3");
  await swipe(viewer, 150);
  await expect(counter).toHaveText("1 / 3");

  // Before the first slide: nothing.
  await swipe(viewer, 150);
  await expect(counter).toHaveText("1 / 3");
});
