import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { admin, createTeacher, deleteTeacher, setPlan, signIn, type TestTeacher } from "../support/users";

/*
 * LIVE: SMART targets on STAGING for the 12 curricula that gained inspection
 * and SEN terms on 2026-12-02. A mocked test cannot show whether the model now
 * writes in the local terms and stays in English. Skipped unless LIVE_MODEL=1
 * (a few pence per run).
 *
 *   LIVE_MODEL=1 npx playwright test tests/tools/curricula-terms-live --workers=1
 *
 * Hard checks: a real document, no UK SEN or inspection terms, and English.
 * Soft (recorded in the results JSON, not asserted): which local terms from the
 * curriculum's `terms.send` the output used.
 *
 * The region and release switches are turned on for the test and put back in
 * `afterAll`. Results go to docs/screenshots/2026-12-02-curricula-terms-live/.
 */

const NAV = { timeout: 120_000 };
const LIVE = { timeout: 420_000 };
const OUT = join(process.cwd(), "docs", "screenshots", "2026-12-02-curricula-terms-live");

type Lang = "spanish" | "kiswahili" | "belgium" | "none";

const CASES: { id: string; label: string; year: string; keys: string[]; lang: Lang; local: RegExp }[] = [
  { id: "mexico", label: "Mexican Curriculum (Nueva Escuela Mexicana)", year: "Primaria 4", keys: ["curricula_latin_america", "curricula_s3_d"], lang: "spanish", local: /\b(USAER|CAM|CAPEP)\b/g },
  { id: "argentina", label: "Argentine Curriculum (NAP)", year: "Primaria 4", keys: ["curricula_latin_america", "curricula_s3_d"], lang: "spanish", local: /\bPPI\b|individual pedagogical project/gi },
  { id: "chile", label: "Chilean Curriculum (Bases Curriculares)", year: "4º básico", keys: ["curricula_latin_america", "curricula_s3_d"], lang: "spanish", local: /\b(PIE|PACI)\b|School Integration Programme/g },
  { id: "colombia", label: "Colombian Curriculum (Estándares Básicos and DBA)", year: "Grado 4", keys: ["curricula_latin_america", "curricula_s3_d"], lang: "spanish", local: /\bPIAR\b|Decree 1421|reasonable adjustments plan/gi },
  { id: "peru", label: "Peruvian Curriculum (CNEB)", year: "Primaria 4", keys: ["curricula_latin_america", "curricula_s3_d"], lang: "spanish", local: /\b(SAANEE|CEBE|PEP)\b|educational support service/g },
  { id: "ethiopia", label: "Ethiopian General Education Curriculum", year: "Grade 4", keys: ["curricula_africa", "curricula_s3_e"], lang: "none", local: /inclusive education|General Education Proclamation|adapted curriculum/gi },
  { id: "tanzania", label: "Tanzanian Curriculum (Tanzania Institute of Education)", year: "Standard 4", keys: ["curricula_africa", "curricula_s3_e"], lang: "kiswahili", local: /inclusive education|Special Education Unit|Education and Training Policy/gi },
  { id: "zambia", label: "Zambian Competence-Based Curriculum", year: "Grade 4", keys: ["curricula_africa", "curricula_s3_e"], lang: "none", local: /inclusive|Education Act|resource cent(?:re|er)|special education/gi },
  { id: "rwanda", label: "Rwandan Competence-Based Curriculum (REB)", year: "P4", keys: ["curricula_africa", "curricula_s3_e"], lang: "none", local: /\bSNECOs?\b|itinerant|resource room/gi },
  { id: "zimbabwe", label: "Zimbabwean Heritage-Based Curriculum", year: "Grade 4", keys: ["curricula_africa", "curricula_s3_e"], lang: "none", local: /individuali[sz]ed educational plan|remedial|Learner Welfare|resource unit/gi },
  { id: "belgium", label: "Belgian Curriculum (community goals)", year: "Primary 4", keys: ["curricula_europe", "curricula_s3_c"], lang: "belgium", local: /\b(PMS|CLB|ZFP)\b|leersteun|Kaleido|reasonable accommodation/g },
  { id: "nepal", label: "Nepali National Curriculum", year: "Grade 4", keys: ["curricula_asia", "curricula_s3_b"], lang: "none", local: /resource class|special school|inclusive/gi },
];

const KEYS = [...new Set(CASES.flatMap((c) => c.keys))];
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
  // One file per run, so a later run never overwrites an earlier failure.
  if (results.length) writeFileSync(join(OUT, `results-${Date.now()}.json`), JSON.stringify(results, null, 2) + "\n");
  for (const p of people) await deleteTeacher(p);
});

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

// A short description with no pupil name: the need is what pulls in SEN wording.
const TARGETS = "Needs support with reading fluency. Dyslexia: reads slowly, guesses at longer words and avoids reading aloud.";

for (const c of CASES) {
  test(`LIVE ${c.id}: SMART targets use local SEN terms, no UK ones, in English`, async ({ page }) => {
    test.skip(process.env.LIVE_MODEL !== "1", "Live model run: set LIVE_MODEL=1 (spends real money on staging).");
    test.setTimeout(600_000);
    const t = await createTeacher(`Tm${c.id.slice(0, 6)}`);
    people.push(t);
    await setPlan(t, "max", "paying");
    for (const key of c.keys) await setSwitch(key, true);
    await admin.from("profiles").update({ curriculum_id: c.id, curriculum_confirmed_at: new Date().toISOString() }).eq("id", t.id);
    await page.addInitScript(() => localStorage.setItem("ll:language", JSON.stringify("en-GB")));
    await signIn(page, t);
    await page.goto("/tools/smart-targets", NAV);
    await expect(page.getByLabel("Curriculum", { exact: true })).toHaveValue(c.label, NAV);
    await page.getByLabel("Year group", { exact: true }).selectOption(c.year);
    await page.getByLabel("Targets", { exact: true }).fill(TARGETS);

    const sentReq = page.waitForRequest((r) => r.url().includes("/api/smart-targets") && r.method() === "POST", NAV);
    await page.locator("[data-jo-generate]").click();
    const body = (await sentReq).postDataJSON();
    expect(body).toMatchObject({ curriculum: c.label, yearGroup: c.year });

    await expect(page.getByTestId("sheet-document")).toHaveAttribute("data-ready", "true", LIVE);
    const text = (await page.getByTestId("sheet-document").innerText()).replace(/\s+/g, " ");
    await page.screenshot({ path: join(OUT, `${c.id}-targets.png`), fullPage: true });

    const spanish = count(text, /\b(el|los|las|del|para|con|una|que)\b/gi);
    const kiswahili = count(text, /\b(kwa|katika|hii|na)\b/gi);
    const french = count(text, /\b(le|les|des|pour|avec|une|est)\b/gi);
    const dutch = count(text, /\b(het|een|voor|met|zijn)\b/gi);
    const localTerms = [...new Set(text.match(c.local) ?? [])];
    const ukTerms = [...new Set(text.match(/\bEHCP|SENCO|SEND Code of Practice|Ofsted|Education, Health and Care/g) ?? [])];
    results.push({ case: c.id, sentLanguage: body.language, chars: text.length, spanish, kiswahili, french, dutch, ukTerms, localTerms, usedLocalTerm: localTerms.length > 0, text });

    expect(text.length).toBeGreaterThan(200);
    expect(text, "UK SEN or inspection terms").not.toMatch(/\bEHCP|SENCO|SEND Code of Practice|Ofsted|Education, Health and Care/);
    if (c.lang === "spanish") expect(spanish, "Spanish words").toBeLessThan(4);
    if (c.lang === "kiswahili") expect(kiswahili, "Kiswahili words").toBeLessThan(4);
    if (c.lang === "belgium") {
      expect(french, "French words").toBeLessThan(4);
      expect(dutch, "Dutch words").toBeLessThan(4);
    }
  });
}
