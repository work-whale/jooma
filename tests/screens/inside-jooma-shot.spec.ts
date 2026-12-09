import { test, expect } from "@playwright/test";
import { admin, createTeacher, deleteTeacher, setPlan, signIn, type TestTeacher } from "../support/users";

/*
 * Recreates the Today page the landing page's "Inside Jooma" band screenshots,
 * and takes the shot itself.
 *
 *   SHOT=1 npx playwright test tests/screens/inside-jooma-shot.spec.ts
 *
 * Skipped otherwise: this writes public/landing/inside-jooma.png, which is a
 * checked-in asset, so it must never run as part of the ordinary suite.
 *
 * The displayed box is about 1180 CSS px wide (the 1200px shell minus the
 * frame's 10px padding each side), so the capture viewport is 1180 x 738 (the
 * same 1.6 shape) at deviceScaleFactor 2, giving a 2360 x 1476 file, twice the
 * pixels the box actually needs, which is the whole fix: the old picture was a
 * 1440-wide shot squeezed into that narrower box, so it read as soft.
 *
 * The fixture: a throwaway Pro teacher named Ash (surname Testcase, from
 * createTeacher, which is also where the "AT" avatar comes from), a confirmed
 * curriculum (so the one-time "is this yours?" strip never shows), and six
 * library resources, one per starter tool, newest first, so "Make something"
 * ranks them Lesson Plan, Comprehension, Worksheets, Cover Lesson, Quizzes,
 * Slides, exactly as the current picture shows. Favourites are left alone:
 * Slides, Worksheets, Comprehension are the product's own defaults for a
 * teacher who has never starred anything (app/lib/favourites.ts).
 *
 * No live notification: AnnouncementBanner shows whichever one is live
 * unconditionally (not only once it is unread), so seeding one here would
 * push the whole page down and crop the picture well before the "Pick up
 * where you left off" row the current picture shows ("Fractions of amounts",
 * "Just now"). This teacher is given every announcement already live on
 * staging pre-dismissed instead, so the page opens exactly as the picture
 * shows it, with a quiet bell.
 *
 * The browser clock is frozen to a Friday morning so the greeting and date
 * match the picture ("Morning, Ash." / "Friday 4 December"); Europe/London in
 * December is UTC+0, so the UTC instant below is also the local hour.
 */

const FRAME = { width: 1180, height: 738 };
const FROZEN = "2026-12-04T09:10:00Z";

// Newest first: this is also the order tool_runs are fetched in (created_at
// descending), which is what "Make something" ranks by when every tool here
// has exactly one run in the last 30 days, a tie the sort leaves in the
// order it met them.
const RESOURCES: Array<{ slug: string; title: string }> = [
  { slug: "lesson-planner", title: "Fractions of amounts" },
  { slug: "comprehension-generator", title: "The Highwayman" },
  { slug: "worksheet-generator", title: "Column addition" },
  { slug: "cover-lesson", title: "Year 6 science cover" },
  { slug: "quiz-generator", title: "Times tables retrieval" },
  { slug: "slideshow", title: "Plants and photosynthesis" },
];

test.skip(process.env.SHOT !== "1", "capture script, not part of the ordinary suite");

test.use({ viewport: FRAME, deviceScaleFactor: 2, timezoneId: "Europe/London" });

test.describe.configure({ mode: "serial" });

test("dashboard picture, retaken at the box's real width", async ({ page }) => {
  const teacher: TestTeacher = await createTeacher("Ash");

  try {
    await setPlan(teacher, "pro", "paying");

    // A curriculum is already confirmed, so CurriculumBanner's one-time
    // "is this your curriculum?" strip never shows: the picture is of the
    // dashboard a teacher settles into, not the one they open once.
    {
      const { error } = await admin
        .from("profiles")
        .update({ curriculum_id: "england", curriculum_confirmed_at: new Date().toISOString() })
        .eq("id", teacher.id);
      if (error) throw new Error(`Could not confirm the curriculum: ${error.message}`);
    }

    // created_at spaced five minutes apart, oldest last; the newest one sits
    // exactly on the frozen clock so whenLabel reads "Just now".
    const frozenMs = Date.parse(FROZEN);
    for (const [i, r] of RESOURCES.entries()) {
      const { error } = await admin.from("tool_runs").insert({
        user_id: teacher.id,
        tool_slug: r.slug,
        title: r.title,
        input: {},
        output: "Seeded for the landing page screenshot.",
        created_at: new Date(frozenMs - i * 5 * 60_000).toISOString(),
      });
      if (error) throw new Error(`Could not seed ${r.title}: ${error.message}`);
    }

    // Staging already carries its own live, everyone-audience announcements
    // (from other work entirely), which would otherwise bump this teacher
    // into the exact state this test is avoiding: a banner, and the page
    // pushed down. Pre-dismissed, so the dashboard opens quiet.
    {
      const { data: live, error } = await admin.from("announcements").select("id").eq("live", true);
      if (error) throw new Error(`Could not read live announcements: ${error.message}`);
      if (live && live.length > 0) {
        const { error: dismissError } = await admin
          .from("announcement_dismissals")
          .insert(live.map((a) => ({ announcement_id: a.id as string, user_id: teacher.id })));
        if (dismissError) throw new Error(`Could not pre-dismiss existing announcements: ${dismissError.message}`);
      }
    }

    await page.clock.install({ time: FROZEN });
    await signIn(page, teacher);

    await page.goto("/dashboard");

    /*
     * The page paints at once from nothing, then each of several independent
     * fetches (the profile name, the run history, the sidebar's resource
     * count, the notification list) lands separately and redraws its own
     * corner. A screenshot taken on the first paint catches the greeting
     * reading "Morning." with no name, the tools in their no-history default
     * order, and no badges at all, all true, all wrong for this picture.
     * Waiting on one of them is not enough, because they are genuinely
     * independent: each gets its own explicit wait.
     */
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ash", { timeout: 15_000 });
    await expect(page.getByTestId("today-subline")).toContainText("What next", { timeout: 15_000 });
    await expect(page.getByTestId("today-saved")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "Library 6" })).toBeVisible({ timeout: 15_000 });
    // The run history lands last and reorders "Make something": wait for the
    // real ranking (Lesson Plan first) rather than the no-history default
    // (Slides first, the STARTER_SLUGS order).
    await expect(page.locator("h3").first()).toHaveText("Lesson Plan", { timeout: 15_000 });

    // Let the redraw from that last change settle before the shot.
    await page.waitForTimeout(400);

    await page.screenshot({ path: "public/landing/inside-jooma.png" });
  } finally {
    await deleteTeacher(teacher);
  }
});
