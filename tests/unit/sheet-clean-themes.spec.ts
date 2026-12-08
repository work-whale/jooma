import { test, expect } from "@playwright/test";
import { getSheetTheme, SHEET_THEMES } from "@/app/lib/sheets/themes";
import { sheetContext } from "@/app/lib/sheets/context";
import { normalizeDraft } from "@/app/lib/sheets/normalize";
import { buildSheetDocx } from "@/app/lib/sheets/docx";

/*
 * Tidy phase 3, Task 5: four Clean sheet designs (navy, forest, charcoal,
 * burgundy) for staff documents, so a head teacher can hand one to an
 * inspector without it reading as a pupil worksheet. Staff tools start on
 * Clean Navy; saved sheets on an older theme must look exactly as they did.
 */

const CLEAN_IDS = ["clean-navy", "clean-forest", "clean-charcoal", "clean-burgundy"] as const;

test.describe("the four Clean themes", () => {
  for (const id of CLEAN_IDS) {
    test(`${id} resolves to itself and reads as a quiet, professional theme`, () => {
      const theme = getSheetTheme(id);
      expect(theme.id).toBe(id);
      expect(theme.family).toBe("professional");
      expect(theme.look.emoji).toBe(false);
      expect(theme.look.shadow).toBe(false);
      expect(theme.look.section).toBe("rule");
    });
  }

  test("there are now seven professional themes: the three already there, plus the four Clean ones", () => {
    expect(SHEET_THEMES.filter((t) => t.family === "professional").length).toBe(7);
  });
});

// Every staff document starts on Clean Navy, whatever year group (if any) is
// on the request: these are not pupil-facing sheets, so the sunny/classic
// year rule must never reach them.
const STAFF_TOOLS = [
  "letter", "behaviourPlan", "targets", "pupilPremium", "eyfsActionPlan",
  "riskAssessment", "ectReport", "appraisal", "lessonObservation",
  "learningWalk", "sip", "inspection", "policy", "meeting", "assembly",
  "pupilProfile", "intervention", "sensory", "topicMap", "termPlan", "eyfsPlan",
] as const;

test.describe("staff documents start on Clean Navy", () => {
  for (const tool of STAFF_TOOLS) {
    test(`${tool} starts on clean-navy with no request info at all`, () => {
      expect(sheetContext(tool, {}).design.themeId).toBe("clean-navy");
    });
  }
});

test.describe("pupil-facing sheets keep the year rule, untouched", () => {
  test("a worksheet still follows the year: sunny below Year 7, classic above", () => {
    expect(sheetContext("worksheet", { yearGroup: "Year 3" }).design.themeId).toBe("sunny");
    expect(sheetContext("worksheet", { yearGroup: "Year 9" }).design.themeId).toBe("classic");
  });

  test("a newsletter for a primary year group still opens on Sunny", () => {
    expect(sheetContext("newsletter", { yearGroup: "Year 2" }).design.themeId).toBe("sunny");
  });
});

test.describe("a saved design keeps its look", () => {
  test("Classic is untouched: Review Focus 4 still shows emoji", () => {
    const classic = getSheetTheme("classic");
    expect(classic.id).toBe("classic");
    expect(classic.look.emoji).toBe(true);
  });

  test("an id that is not a theme falls back to Classic, as before", () => {
    expect(getSheetTheme("not-a-theme").id).toBe("classic");
    expect(getSheetTheme(undefined).id).toBe("classic");
  });
});

test.describe("Clean Navy exports to Word", () => {
  test("the docx builder runs on a clean-navy sheet and returns a real file", async () => {
    const ctx = sheetContext("policy", {});
    const doc = normalizeDraft(
      { title: "Safeguarding policy", sections: [{ title: "1. Our approach", blocks: [{ type: "text", text: "Every member of staff follows this policy." }] }] },
      ctx,
    );
    expect(doc.design.themeId).toBe("clean-navy");
    const blob = await buildSheetDocx(doc);
    const buf = await blob.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(0);
  });
});
