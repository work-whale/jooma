import { test, expect } from "@playwright/test";
import { publicRender } from "@/app/lib/publicResource";
import { makeQuiz, serializeQuiz } from "@/app/lib/quiz/quiz";
import { serializeBandSet } from "@/app/lib/bands";
import { normalizeDraft, serializeSheet } from "@/app/lib/sheets/normalize";
import { sheetContext } from "@/app/lib/sheets/context";

/*
 * What a public page (/share/<token> and /made/<slug>) draws for a resource:
 * a deck, a designed sheet, text, or a short notice.
 *
 * Edge cases: a deck shows only with slides, and never falls through to its
 * "Generated a 5-slide deck." output text; a sheet wins over text; the first
 * of a set of differentiated versions is shown; a quiz, in either stored
 * shape, becomes its printable sheet; a quiz that will not parse is a notice,
 * not a screenful of braces; plain markdown is text; empty and null output is
 * a notice; a JSON array is never text. These are the rules /made used before
 * it shared the renderer, so the three older kinds read exactly as they did.
 */

const sheetJson = (title: string) =>
  serializeSheet(normalizeDraft({ title, sections: [] }, sheetContext("worksheet", { yearGroup: "Year 4", subject: "Maths" })));

const quizJson = serializeQuiz(
  makeQuiz({
    title: "Fractions",
    subtitle: "Year 5 · Maths",
    timeLimit: 30,
    questions: [{ question: "1/2 + 1/2?", type: "single", options: ["1", "2"], answers: [0], explanation: "" }],
  }),
);

test("a deck is a deck only when it has slides", () => {
  expect(publicRender({ slug: "slideshow", output: "Generated a 5-slide deck.", slideCount: 5 })).toEqual({ kind: "deck" });
  expect(publicRender({ slug: "slideshow", output: "Generated a 5-slide deck.", slideCount: 0 })).toEqual({ kind: "none" });
  expect(publicRender({ slug: "slideshow", output: null, slideCount: undefined })).toEqual({ kind: "none" });
});

test("a slideshow's output text is never shown as a document", () => {
  const r = publicRender({ slug: "slideshow", output: "# Some markdown", slideCount: 0 });
  expect(r.kind).toBe("none");
});

test("a designed sheet is a sheet, for any tool that makes one", () => {
  for (const slug of ["worksheet-generator", "comprehension-generator", "lesson-planner", "homework-generator"]) {
    const r = publicRender({ slug, output: sheetJson("Mine"), slideCount: 0 });
    expect(r.kind, slug).toBe("sheet");
    expect(r.kind === "sheet" && r.sheet.title, slug).toBe("Mine");
  }
});

test("of differentiated versions, the first is shown", () => {
  const out = serializeBandSet({
    bands: [
      { band: "WBS", output: sheetJson("Working towards") },
      { band: "GDS", output: sheetJson("Greater depth") },
    ],
  });
  const r = publicRender({ slug: "worksheet-generator", output: out });
  expect(r.kind === "sheet" && r.sheet.title).toBe("Working towards");
});

test("a differentiated set of markdown shows its first version as text", () => {
  const out = serializeBandSet({
    bands: [
      { band: "WBS", output: "First version" },
      { band: "GDS", output: "Second version" },
    ],
  });
  expect(publicRender({ slug: "model-text-generator", output: out })).toEqual({ kind: "text", text: "First version" });
});

test("a quiz becomes its printable sheet, from the new shape and from the old one", () => {
  const now = publicRender({ slug: "quiz-generator", output: quizJson });
  expect(now.kind).toBe("sheet");
  const old = publicRender({
    slug: "quiz-generator",
    output: JSON.stringify([{ question: "2+2?", type: "single", options: ["3", "4"], answers: [1] }]),
    input: { topic: "Sums", subject: "Maths", yearGroup: "Year 3" },
  });
  expect(old.kind).toBe("sheet");
});

test("a quiz that will not parse is a notice, never raw JSON", () => {
  expect(publicRender({ slug: "quiz-generator", output: "{not json" }).kind).toBe("none");
  expect(publicRender({ slug: "quiz-generator", output: "[]" }).kind).toBe("none");
});

test("markdown is text, trimmed of nothing it should keep", () => {
  expect(publicRender({ slug: "model-text-generator", output: "# Title\n\nBody." })).toEqual({
    kind: "text",
    text: "# Title\n\nBody.",
  });
});

test("nothing to show is a notice", () => {
  for (const output of [null, undefined, ""]) {
    expect(publicRender({ slug: "lesson-planner", output }).kind, String(output)).toBe("none");
  }
});

test("a JSON array is not text, whatever the slug says", () => {
  expect(publicRender({ slug: "lesson-planner", output: '[{"a":1}]' }).kind).toBe("none");
});
