import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { admin, createTeacher, deleteTeacher, setPlan, signIn, type TestTeacher } from "../support/users";

/*
 * LIVE: the topic matcher (/api/suggest-subject) is NOT mocked here. A teacher
 * types an English topic, the real model pre-ticks statements written in the
 * curriculum's own language (Brazil's Portuguese, France's lycée French), and a
 * real worksheet is made in English. Skipped unless LIVE_MODEL=1 (a few pence).
 *
 *   LIVE_MODEL=1 npx playwright test tests/tools/curricula-matcher-live --workers=1
 *
 * Checked: the matcher picks the right subject and on-topic statements of the
 * teacher's year, the request carries exactly those, and the worksheet teaches
 * them in English with hardly any Portuguese or French function words.
 *
 * Re-diff tool_settings (staging against production) before trusting a run.
 * Results go to docs/screenshots/2026-11-29-matcher-live/.
 */

const NAV = { timeout: 120_000 };
const LIVE = { timeout: 420_000 };
const OUT = join(process.cwd(), "docs", "screenshots", "2026-11-29-matcher-live");
// Latin America and batch D (Brazil), Europe and batch C (France): put back after.
const KEYS = ["curricula_latin_america", "curricula_s3_d", "curricula_europe", "curricula_s3_c"];
const setSwitch = (key: string, value: unknown) => admin.from("app_settings").update({ value }).eq("key", key);

const before: Record<string, unknown> = {};
const people: TestTeacher[] = [];
const results: Record<string, unknown>[] = [];

test.beforeAll(async () => {
  mkdirSync(OUT, { recursive: true });
  const { data } = await admin.from("app_settings").select("key, value").in("key", KEYS);
  for (const row of data ?? []) before[row.key] = row.value;
});
test.afterAll(async () => {
  for (const key of KEYS) if (key in before) await setSwitch(key, before[key]);
  if (results.length) writeFileSync(join(OUT, `results-${Date.now()}.json`), JSON.stringify(results, null, 2) + "\n");
  for (const p of people) await deleteTeacher(p);
});

async function teacher(page: Page, curriculum: string, name: string) {
  const t = await createTeacher(name);
  people.push(t);
  await setPlan(t, "max", "paying");
  for (const key of KEYS) await setSwitch(key, true);
  await admin.from("profiles").update({ curriculum_id: curriculum, curriculum_confirmed_at: new Date().toISOString() }).eq("id", t.id);
  // The teacher chose English output: the statements must not pull it into their language.
  await page.addInitScript(() => localStorage.setItem("ll:language", JSON.stringify("en-GB")));
  await signIn(page, t);
}

/** Opens the card and waits for the real matcher's pre-ticks; returns their labels. */
async function matcherPicks(page: Page) {
  const card = page.getByTestId("curriculum-alignment");
  await card.getByRole("button", { name: /Align to curriculum/ }).click();
  const ticked = card.getByRole("checkbox", { checked: true });
  await expect.poll(() => ticked.count(), { timeout: 60_000, message: "the matcher ticked nothing" }).toBeGreaterThan(0);
  return { card, labels: (await ticked.allInnerTexts()).map((s) => s.replace(/\s+/g, " ").trim()) };
}

async function generate(page: Page) {
  const sentReq = page.waitForRequest((r) => r.url().includes("/api/worksheet-generator") && r.method() === "POST", NAV);
  await page.locator("[data-jo-generate]").click();
  const body = (await sentReq).postDataJSON();
  await expect(page.getByTestId("sheet-document")).toHaveAttribute("data-ready", "true", LIVE);
  const text = (await page.getByTestId("sheet-document").innerText()).replace(/\s+/g, " ");
  return { ids: body.curriculumAlign.statements.map((s: { id: string }) => s.id) as string[], text };
}

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

test("LIVE brazil: an English maths topic in the 3º ano is matched to BNCC habilidades in Portuguese, and the worksheet is in English", async ({ page }) => {
  test.skip(process.env.LIVE_MODEL !== "1", "Live model run: set LIVE_MODEL=1 (spends real money on staging).");
  test.setTimeout(600_000);
  await teacher(page, "brazil", "LvBrMatch");

  await page.goto("/tools/worksheet-generator", NAV);
  await expect(page.getByLabel("Curriculum", { exact: true })).toHaveValue("Brazilian Curriculum (BNCC)", NAV);
  await page.getByLabel("Year group", { exact: true }).selectOption("3º ano");
  await page.getByLabel("Subject", { exact: true }).fill("Maths");
  await page.getByLabel("Learning objective", { exact: true }).fill("Reading, writing and comparing numbers up to 1000");

  const { card, labels } = await matcherPicks(page);
  await expect(card.getByLabel("Subject")).toHaveValue("Mathematics");
  const { ids, text } = await generate(page);
  await page.screenshot({ path: join(OUT, "brazil-3ano-numbers.png"), fullPage: true });
  results.push({ case: "brazil-3ano-numbers", ids, labels, chars: text.length, excerpt: text.slice(0, 1200) });

  // Picks: 3º ano maths habilidades only, at least one about numbers to the thousands.
  expect(ids.length).toBe(labels.length);
  for (const id of ids) expect(id).toMatch(/^br-bncc-ef03ma\d\d$/);
  expect(labels.join(" ")).toMatch(/números naturais|unidade de milhar|ordem/i);
  // The worksheet teaches it, in English.
  expect(text.length).toBeGreaterThan(300);
  expect(text).toMatch(/\b(1[ ,.]?000|thousand|hundreds?|compare|greater|less)\b/i);
  expect(count(text, /\b(the|and|of|to|is)\b/gi)).toBeGreaterThan(20);
  expect(count(text, /(?<!\p{L})(que|uma|para|com|dos|das|não|números)(?!\p{L})/giu), "Portuguese function words").toBeLessThan(3);
  expect(text).not.toMatch(/Key Stage|\bKS[1-4]\b|\bYear [0-9]/);
});

test("LIVE france: an English physics topic in terminale is matched to lycée objectives in French, and the worksheet is in English", async ({ page }) => {
  test.skip(process.env.LIVE_MODEL !== "1", "Live model run: set LIVE_MODEL=1 (spends real money on staging).");
  test.setTimeout(600_000);
  await teacher(page, "france", "LvFrMatch");

  await page.goto("/tools/worksheet-generator", NAV);
  await expect(page.getByLabel("Curriculum", { exact: true })).toHaveValue("French National Curriculum (programmes scolaires)", NAV);
  await page.getByLabel("Year group", { exact: true }).selectOption("Terminale");
  await page.getByLabel("Subject", { exact: true }).fill("Physics");
  await page.getByLabel("Learning objective", { exact: true }).fill("Radioactive decay and half-life");

  const { card, labels } = await matcherPicks(page);
  await expect(card.getByLabel("Subject")).toHaveValue("Science");
  const { ids, text } = await generate(page);
  await page.screenshot({ path: join(OUT, "france-terminale-radioactivity.png"), fullPage: true });
  results.push({ case: "france-terminale-radioactivity", ids, labels, chars: text.length, excerpt: text.slice(0, 1200) });

  expect(ids.length).toBe(labels.length);
  for (const id of ids) expect(id).toMatch(/^fr-prog-[0-9a-f]{10}$/);
  expect(labels.join(" ")).toMatch(/radioacti|demi-vie|désintégration/i);
  // "Physics" is physique-chimie, not the SVT rock-dating objectives (first run, 2026-11-29).
  for (const label of labels) expect(label).toMatch(/SPÉCIALITÉ PHYSIQUE-CHIMIE/i);
  expect(text.length).toBeGreaterThan(300);
  expect(text).toMatch(/half-life|radioactiv/i);
  expect(count(text, /\b(the|and|of|to|is)\b/gi)).toBeGreaterThan(20);
  expect(count(text, /(?<!\p{L})(les|des|est|une|pour|avec|dans)(?!\p{L})/giu), "French function words").toBeLessThan(3);
  expect(text).not.toMatch(/Key Stage|\bKS[1-4]\b|\bYear [0-9]/);
});
