import { test, expect, type Page } from "@playwright/test";
import { admin, createTeacher, deleteTeacher, setPlan, signIn, type TestTeacher } from "../support/users";
import { normalizeDraft, serializeSheet } from "@/app/lib/sheets/normalize";
import { sheetContext } from "@/app/lib/sheets/context";

/*
 * The Library shows what a resource is before it is opened: a thumbnail on
 * every card, and a read-only preview popup when a card is clicked.
 *
 * Main path: each of the three kinds (text lesson plan, designed worksheet,
 * deck) shows a thumbnail; a click opens the popup with the title and the real
 * content, and does NOT navigate; Open goes to the tool with ?run=<id>; Esc
 * closes it and hands focus back to the card. Must never happen: a click on the
 * card's "..." menu opening the preview, or Edit in that menu going through
 * the preview.
 */

let teacher: TestTeacher;
let planId: string;
let deckRunId: string;

const STAMP = Date.now();
const PLAN = `Preview plan ${STAMP}`;
const SHEET = `Preview worksheet ${STAMP}`;
const DECK = `Preview deck ${STAMP}`;
const NAV = { timeout: 90_000 };

test.beforeAll(async () => {
  teacher = await createTeacher("Previewer");
  await setPlan(teacher, "pro", "comped");

  const { data: plan, error: planErr } = await admin
    .from("tool_runs")
    .insert({
      user_id: teacher.id,
      tool_slug: "lesson-planner",
      title: PLAN,
      input: {},
      output: "# Rivers\n\nTHE PLAN BODY\n\n## Erosion\n\nMore of the plan.",
    })
    .select("id")
    .single();
  if (planErr) throw new Error(planErr.message);
  planId = plan.id as string;

  const doc = normalizeDraft(
    {
      title: "Planets quiz",
      sections: [
        {
          title: "Warm up",
          emoji: "",
          instructions: "Circle the right answer.",
          blocks: [{ type: "mcq", prompt: "Which planet is closest to the Sun?", options: ["Mercury", "Venus"], answers: [0], marks: 1 }],
        },
      ],
    },
    sheetContext("worksheet", { yearGroup: "Year 4", subject: "Maths" }),
  );
  const { error: sheetErr } = await admin
    .from("tool_runs")
    .insert({ user_id: teacher.id, tool_slug: "worksheet-generator", title: SHEET, input: {}, output: serializeSheet(doc) });
  if (sheetErr) throw new Error(sheetErr.message);

  const text = (id: string, t: string) => ({
    id,
    x: 80,
    y: 80,
    width: 700,
    text: t,
    fontSize: 48,
    fontWeight: "800",
    fontStyle: "normal",
    underline: false,
    fontFamily: "'Inter', sans-serif",
    color: "#1d1730",
    textAlign: "left",
  });
  const { data: deck, error: deckErr } = await admin
    .from("presentations")
    .insert({
      user_id: teacher.id,
      title: DECK,
      slides: [
        { shapes: [], images: [], background: "#ffffff", texts: [text("t1", "FIRST SLIDE TITLE")] },
        { shapes: [], images: [], background: "#ffffff", texts: [text("t2", "SECOND SLIDE TITLE")] },
      ],
    })
    .select("id")
    .single();
  if (deckErr) throw new Error(deckErr.message);

  const { data: deckRun, error: deckRunErr } = await admin
    .from("tool_runs")
    .insert({
      user_id: teacher.id,
      tool_slug: "slideshow",
      title: DECK,
      input: { presentationId: deck.id },
      output: "Generated a 2-slide deck.",
    })
    .select("id")
    .single();
  if (deckRunErr) throw new Error(deckRunErr.message);
  deckRunId = deckRun.id as string;
});

test.afterAll(async () => {
  await deleteTeacher(teacher);
});

/** The draggable card for a title, not the face and title inside it. */
const cardFor = (page: Page, title: string) => page.locator('div[draggable="true"]', { hasText: title });

async function openLibrary(page: Page) {
  await signIn(page, teacher);
  await page.goto("/folders?folder=all");
  await expect(cardFor(page, PLAN)).toBeVisible(NAV);
}

test("every card has a thumbnail, drawn from the real resource", async ({ page }) => {
  await openLibrary(page);

  for (const title of [PLAN, SHEET, DECK]) {
    await expect(cardFor(page, title).getByTestId("library-thumb")).toBeVisible();
  }
  // Drawn, not left as the tool's tile: the sheet and the deck load their
  // content once the card is on screen.
  await expect(cardFor(page, PLAN).getByTestId("library-thumb")).toContainText("THE PLAN BODY", NAV);
  await expect(cardFor(page, SHEET).getByTestId("library-thumb")).toHaveAttribute("data-shown", "preview", NAV);
  await expect(cardFor(page, DECK).getByTestId("library-thumb")).toContainText("FIRST SLIDE TITLE", NAV);
  // Decorative: not part of the card's accessible name.
  await expect(cardFor(page, PLAN).getByRole("button", { name: new RegExp(`^${PLAN} Lesson`) })).toBeVisible();
});

test("a click opens the preview, Open goes to the tool, Esc closes and returns focus", async ({ page }) => {
  await openLibrary(page);

  const face = cardFor(page, PLAN).getByRole("button", { name: new RegExp(`^${PLAN} Lesson`) });
  await face.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: PLAN })).toBeVisible();
  // The whole resource, not the card's crop.
  await expect(dialog.getByText("THE PLAN BODY")).toBeVisible();
  await expect(dialog.getByText("More of the plan.")).toBeVisible();
  // A look, not a navigation.
  await expect(page).toHaveURL(/\/folders/);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(face).toBeFocused();

  // Enter on the focused card opens it again.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Open", exact: true }).click();
  await page.waitForURL(`**/tools/lesson-planner?run=${planId}`);
});

test("the backdrop closes it, and Share leaves the preview for the share dialog", async ({ page }) => {
  await openLibrary(page);

  await cardFor(page, PLAN).getByRole("button", { name: new RegExp(`^${PLAN} Lesson`) }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();

  await cardFor(page, PLAN).getByRole("button", { name: new RegExp(`^${PLAN} Lesson`) }).click();
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  // One dialog at a time: the share dialog, not the preview behind it.
  await expect(page.getByTestId("library-preview")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("a worksheet previews as its real pages and a deck as its slides", async ({ page }) => {
  await openLibrary(page);

  await cardFor(page, SHEET).getByRole("button", { name: new RegExp(`^${SHEET} (?!menu$)`) }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Which planet is closest to the Sun?").first()).toBeVisible(NAV);
  await sheet.getByRole("button", { name: "Close preview" }).click();
  await expect(sheet).toBeHidden();

  await cardFor(page, DECK).getByRole("button", { name: new RegExp(`^${DECK} (?!menu$)`) }).click();
  const deck = page.getByRole("dialog");
  await expect(deck.getByTestId("deck-stage")).toBeVisible(NAV);
  await expect(deck.getByRole("button", { name: "Slide 2" })).toBeVisible();
  await deck.getByRole("button", { name: "Open", exact: true }).click();
  await page.waitForURL(`**/tools/slideshow?run=${deckRunId}`);
});

test("the menu's Edit skips the preview, and the menu itself never opens it", async ({ page }) => {
  await openLibrary(page);

  await page.getByRole("button", { name: `${PLAN} menu` }).click();
  await expect(page.locator('[role="menu"]')).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await page.waitForURL(`**/tools/lesson-planner?run=${planId}`);
  await expect(page.getByTestId("library-preview")).toHaveCount(0);
});

test("a resource with nothing to draw says so, and still opens", async ({ page }) => {
  const { data, error } = await admin
    .from("tool_runs")
    .insert({ user_id: teacher.id, tool_slug: "lesson-planner", title: `Empty ${STAMP}`, input: {}, output: "" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await openLibrary(page);
  const card = cardFor(page, `Empty ${STAMP}`);
  await expect(card.getByTestId("library-thumb")).toHaveAttribute("data-shown", "tile");
  await card.getByRole("button", { name: new RegExp(`^Empty ${STAMP} (?!menu$)`) }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("No preview for this one. Open it to see it.")).toBeVisible();
  await dialog.getByRole("button", { name: "Open", exact: true }).click();
  await page.waitForURL(`**/tools/lesson-planner?run=${data.id}`);
});
