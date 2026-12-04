import { test, expect } from "@playwright/test";
import { previewKind, thumbPreview } from "@/app/lib/library-preview";
import { PREVIEW_BLOCKS, PREVIEW_CHARS } from "@/app/lib/landing/showcase-preview";
import { serializeBandSet } from "@/app/lib/bands";
import { makeQuiz, serializeQuiz } from "@/app/lib/quiz/quiz";
import { normalizeDraft, serializeSheet } from "@/app/lib/sheets/normalize";
import { sheetContext } from "@/app/lib/sheets/context";
import type { SheetBlock, SheetDoc, SheetSection } from "@/app/lib/sheets/types";

/*
 * What the Library draws on a card and in its preview popup, from the saved
 * run alone: deck, designed sheet, text, or nothing.
 *
 * Edge cases: a deck is known by input.presentationId (its output is only
 * "Generated a 5-slide deck." and must never become text); a deck with no id
 * is nothing; a designed sheet wins over text; of differentiated versions the
 * first is used; a quiz is its printable sheet; a quiz that will not parse is
 * nothing (never raw JSON); empty, whitespace and null are nothing; null input
 * is fine. The card's crop is applied to the thumbnail only, never the popup.
 */

const sheetJson = (title: string) =>
  serializeSheet(normalizeDraft({ title, sections: [] }, sheetContext("worksheet", { yearGroup: "Year 4", subject: "Maths" })));

const block = (id: string): SheetBlock => ({ id, type: "text", text: `Block ${id}` });
const section = (blocks: SheetBlock[]): SheetSection => ({ id: "s1", title: "S", emoji: "", instructions: "", blocks });

test("a slideshow run with a presentation id is a deck, and names which", () => {
  const p = previewKind({ tool_slug: "slideshow", input: { presentationId: "abc-123" }, output: "Generated a 5-slide deck." });
  expect(p).toEqual({ kind: "deck", presentationId: "abc-123" });
});

test("a slideshow run without a usable presentation id is nothing, never its output text", () => {
  for (const input of [{}, { presentationId: "" }, { presentationId: 7 }, null]) {
    const p = previewKind({ tool_slug: "slideshow", input: input as Record<string, unknown> | null, output: "Generated a 5-slide deck." });
    expect(p.kind, JSON.stringify(input)).toBe("none");
  }
});

test("a presentation id on another tool does not make it a deck", () => {
  const p = previewKind({ tool_slug: "lesson-planner", input: { presentationId: "abc" }, output: "# Plan" });
  expect(p.kind).toBe("text");
});

test("a worksheet with a designed sheet is that sheet", () => {
  const p = previewKind({ tool_slug: "worksheet-generator", input: {}, output: sheetJson("Fractions") });
  expect(p.kind).toBe("sheet");
  expect(p.kind === "sheet" && p.sheet.title).toBe("Fractions");
});

test("of differentiated versions, the first is used", () => {
  const output = serializeBandSet({
    bands: [
      { band: "WBS", output: sheetJson("Working towards") },
      { band: "GDS", output: sheetJson("Greater depth") },
    ],
  });
  const p = previewKind({ tool_slug: "worksheet-generator", input: {}, output });
  expect(p.kind === "sheet" && p.sheet.title).toBe("Working towards");

  const textBands = serializeBandSet({
    bands: [
      { band: "WBS", output: "First version" },
      { band: "GDS", output: "Second version" },
    ],
  });
  expect(previewKind({ tool_slug: "model-text-generator", input: {}, output: textBands })).toEqual({
    kind: "text",
    text: "First version",
  });
});

test("a plain markdown lesson plan is text, whole", () => {
  const long = "# Plan\n\n" + "A line of the plan.\n".repeat(400);
  const p = previewKind({ tool_slug: "lesson-planner", input: {}, output: long });
  expect(p.kind).toBe("text");
  // The popup reads all of it.
  expect(p.kind === "text" && p.text.length).toBe(long.length);
});

test("a quiz is its printable sheet, and one that will not parse is nothing", () => {
  const output = serializeQuiz(
    makeQuiz({
      title: "Fractions",
      subtitle: "Year 5 · Maths",
      timeLimit: 30,
      questions: [{ question: "1/2 + 1/2?", type: "single", options: ["1", "2"], answers: [0], explanation: "" }],
    }),
  );
  expect(previewKind({ tool_slug: "quiz-generator", input: {}, output }).kind).toBe("sheet");
  expect(previewKind({ tool_slug: "quiz-generator", input: {}, output: "{not json" }).kind).toBe("none");
  expect(previewKind({ tool_slug: "quiz-generator", input: {}, output: "[]" }).kind).toBe("none");
});

test("empty, whitespace and null output are nothing", () => {
  for (const output of ["", "   \n ", null, undefined]) {
    expect(previewKind({ tool_slug: "lesson-planner", input: {}, output: output as string }).kind, String(output)).toBe("none");
  }
});

test("null input does not throw", () => {
  expect(previewKind({ tool_slug: "lesson-planner", input: null, output: "Hello" })).toEqual({ kind: "text", text: "Hello" });
});

test("a JSON array is never text", () => {
  expect(previewKind({ tool_slug: "lesson-planner", input: {}, output: '[{"a":1}]' }).kind).toBe("none");
});

test("the thumbnail crop cuts a long text at a line and leaves a short one alone", () => {
  const long = "# Plan\n\n" + "A line of the plan.\n".repeat(400);
  const cut = thumbPreview({ kind: "text", text: long });
  expect(cut.kind === "text" && cut.text.length).toBeLessThanOrEqual(PREVIEW_CHARS);
  expect(cut.kind === "text" && cut.text.length).toBeGreaterThan(0);
  expect(thumbPreview({ kind: "text", text: "Short" })).toEqual({ kind: "text", text: "Short" });
});

test("the thumbnail crop keeps the first section only, capped, without notes or answers", () => {
  const base = normalizeDraft({ title: "T", sections: [] }, sheetContext("worksheet", { yearGroup: "Year 4", subject: "Maths" }));
  const doc: SheetDoc = {
    ...base,
    sections: [section(Array.from({ length: 9 }, (_, i) => block(String(i)))), { ...section([block("x")]), id: "s2" }],
    teacherNotes: [{ title: "Notes", points: ["One"] }],
  };
  const cut = thumbPreview({ kind: "sheet", sheet: doc });
  expect(cut.kind).toBe("sheet");
  if (cut.kind !== "sheet") return;
  expect(cut.sheet.sections).toHaveLength(1);
  expect(cut.sheet.sections[0].blocks).toHaveLength(PREVIEW_BLOCKS);
  expect(cut.sheet.teacherNotes).toEqual([]);
  expect(cut.sheet.design.answers).toBe(false);
  // The popup's copy is untouched.
  expect(doc.sections).toHaveLength(2);
});

test("the crop passes a deck and nothing through unchanged", () => {
  expect(thumbPreview({ kind: "deck", presentationId: "p" })).toEqual({ kind: "deck", presentationId: "p" });
  expect(thumbPreview({ kind: "none" })).toEqual({ kind: "none" });
});
