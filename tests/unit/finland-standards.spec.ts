import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

import { getCurriculum } from "@/app/lib/curricula";
import {
  FRAMEWORK_AGES,
  FRAMEWORK_CREDIT,
  FRAMEWORK_LANGUAGE_NOTE,
  FRAMEWORK_PERMITTED,
  alignmentMode,
  alignmentYears,
  frameworkOf,
  frameworksForYear,
  statementsForAge,
  type FrameworkData,
} from "@/app/lib/standards";
import { alignParamFor } from "@/app/lib/standards/align";
import { MAX_CANDIDATES, capCandidates, filterBySubject, matchingSubjects } from "@/app/lib/standards/suggest";
import { curriculumPromptBlock, worksheetCurriculumRules } from "@/app/lib/national-curriculum/prompt";
import fiPops from "@/app/lib/standards/data/fi-pops.json";

/*
 * Finland: the national core curriculum for basic education 2014 (OPH,
 * EDUFI), the objectives of instruction (opetuksen tavoitteet), in OPH's
 * Finnish from ePerusteet. Built by scripts/build-asia-standards.mjs
 * --country=finland from the snapshot scripts/fetch-finland-eperusteet.mjs
 * saved (docs/standards/finland/eperusteet-snapshot.json). OPH's English
 * edition is a paid book of the 2014 text, not the amended text in force, so
 * the statements are Finnish (owner, 2026-11-29: official English where it
 * exists and matches, else Finnish). Statute route: Tekijänoikeuslaki 9 §.
 *
 * No en or em dash is written in this file.
 */

const FI = fiPops as FrameworkData;
type Tavoite = { id: number; tavoite: { fi: string }; kohdealueet?: string[]; sisaltoalueet?: string[] };
type Band = { _vuosiluokkaKokonaisuus: string; tavoitteet: Tavoite[]; sisaltoalueet: { id: number; nimi: { fi: string } }[] };
type Syllabus = { nimi: { fi: string }; kohdealueet?: { id: number; nimi: { fi: string } }[]; vuosiluokkakokonaisuudet: Band[] };
const SNAP = JSON.parse(readFileSync("docs/standards/finland/eperusteet-snapshot.json", "utf8")) as {
  fetched: string;
  peruste: { id: number; diaarinumero: string; voimassaoloLoppuu: number | null };
  bands: { id: number; nimi: { fi: string }; vuosiluokat: string[] }[];
  syllabuses: Record<string, Syllabus>;
};
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");
const plain = (s: string) => s.replace(/\s+/g, " ").trim().replace(DASHES, "-");
const byId = (id: number) => FI.statements.find((s) => s.id === `fi-pops-${id}`);
const bandName = (b: Band) => SNAP.bands.find((x) => String(x.id) === String(b._vuosiluokkaKokonaisuus))!.nimi.fi;

test.describe("Finland: the data", () => {
  test("ids are unique and name their framework", () => {
    const ids = FI.statements.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(frameworkOf(id)).toBe("fi-pops");
      expect(id).toMatch(/^fi-pops-\d+$/);
    }
  });

  test("the snapshot is the 2014 basic education core curriculum, still in force, with the eight syllabuses", () => {
    expect(SNAP.peruste.id).toBe(419550);
    expect(SNAP.peruste.diaarinumero).toBe("104/011/2014");
    expect(SNAP.peruste.voimassaoloLoppuu).toBeNull();
    expect(Object.values(SNAP.syllabuses).map((s) => s.nimi.fi).sort()).toEqual(
      ["Biologia", "Englanti, A-oppimäärä", "Fysiikka", "Kemia", "Matematiikka", "Suomen kieli ja kirjallisuus", "Vieras kieli, A1-oppimäärä", "Ympäristöoppi"].sort(),
    );
  });

  test("every objective of every band is a statement, code and text word for word, and nothing else is", () => {
    const want: string[] = [];
    for (const s of Object.values(SNAP.syllabuses)) for (const b of s.vuosiluokkakokonaisuudet) for (const t of b.tavoitteet) want.push(`${t.id}|${plain(t.tavoite.fi)}`);
    const got = FI.statements.map((s) => `${s.id.slice("fi-pops-".length)}|${s.code} ${s.text}`);
    expect(got.sort()).toEqual(want.sort());
  });

  test("every statement is a core subject, a T code, Finnish text, tidy, ages the framework covers", () => {
    for (const s of FI.statements) {
      expect(["Finnish", "Mathematics", "Science", "English"]).toContain(s.subject);
      expect(s.code, s.id).toMatch(/^T\d{1,2}$/);
      expect(s.text.length).toBeGreaterThan(10);
      expect(s.strand).not.toBe("");
      for (const a of s.ages) expect(FRAMEWORK_AGES["fi-pops"]).toContain(a);
      expect(s.text, s.id).not.toMatch(DASHES);
      expect(s.text, s.id).not.toMatch(/<|>|&[a-z]+;|\s{2,}|^\s|\s$|^T\d/);
    }
  });

  test("ages by grade: Grade N is age N + 6; bands 1 and 2 = 7 and 8, 3 to 6 = 9 to 12, 7 to 9 = 13 to 15", () => {
    const ages = (sylId: number, band: string) =>
      [...new Set(SNAP.syllabuses[sylId].vuosiluokkakokonaisuudet.filter((b) => bandName(b) === band).flatMap((b) => b.tavoitteet.map((t) => byId(t.id)!.ages.join(","))))];
    expect(ages(466344, "Vuosiluokat 1-2")).toEqual(["7,8"]);
    expect(ages(466344, "Vuosiluokat 3-6")).toEqual(["9,10,11,12"]);
    expect(ages(466344, "Vuosiluokat 7-9")).toEqual(["13,14,15"]);
    expect(ages(428820, "Vuosiluokat 3-6")).toEqual(["9,10,11,12"]);
    expect(ages(466346, "Vuosiluokat 7-9")).toEqual(["13,14,15"]);
    expect(ages(6800072, "Vuosiluokat 1-2")).toEqual(["7,8"]);
    // A shifted band would fail: the place-value objective is Grades 1 and 2.
    expect(FI.statements.find((s) => s.text.startsWith("tukea oppilasta lukukäsitteen kehittymisessä"))!.ages).toEqual([7, 8]);
  });

  test("counts per subject and age are pinned to the snapshot", () => {
    const c: Record<string, Record<number, number>> = {};
    for (const s of FI.statements) for (const a of s.ages) ((c[s.subject] ??= {})[a] = (c[s.subject][a] ?? 0) + 1);
    const band = (a: number, b: number, d: number) => ({ 7: a, 8: a, 9: b, 10: b, 11: b, 12: b, 13: d, 14: d, 15: d });
    expect(FI.statements.length).toBe(201);
    expect(c).toEqual({ Finnish: band(14, 15, 17), Mathematics: band(12, 14, 20), Science: band(15, 19, 44), English: band(10, 11, 10) });
  });

  test("strands: the syllabus's objective areas, the science subject before them in Grades 7 to 9", () => {
    const strands = (subject: string, age: number) => [...new Set(statementsForAge([FI], age).filter((s) => s.subject === subject).map((s) => s.strand))];
    expect(strands("Mathematics", 10).sort()).toEqual(["Käsitteelliset ja tiedonalakohtaiset tavoitteet", "Merkitys, arvot, asenteet", "Työskentelyn taidot"]);
    expect(strands("Finnish", 8).sort()).toEqual(["Kielen, kirjallisuuden ja kulttuurin ymmärtäminen", "Tekstien tulkitseminen", "Tekstien tuottaminen", "Vuorovaikutustilanteissa toimiminen"]);
    expect(strands("Science", 10).sort()).toEqual(["Merkitys, arvot ja asenteet", "Tiedot ja ymmärrys", "Tutkimisen ja toimimisen taidot"]);
    const upper = strands("Science", 14);
    expect(upper).toContain("Fysiikka: Fysiikan tiedot ja niiden käyttäminen");
    expect(upper).toContain("Biologia: Biologiset taidot");
    expect(upper).toContain("Kemia: Tutkimisen taidot");
    expect(upper.every((s) => /^(Biologia|Fysiikka|Kemia): /.test(s))).toBe(true);
    // Grades 1 and 2 English: the content area each objective links to (the
    // A1 syllabus names no objective areas), the same five areas as Grades 3 to 9.
    expect(strands("English", 7).sort()).toEqual(strands("English", 10).sort());
  });

  test("the file carries the credit, which names OPH, the regulation, the statute and says the items are edited", () => {
    expect(FI.source.credit).toBe(FRAMEWORK_CREDIT["fi-pops"]);
    for (const w of ["Finnish National Agency for Education", "104/011/2014", "9 §", "edited"]) expect(FRAMEWORK_CREDIT["fi-pops"]).toContain(w);
    expect(FRAMEWORK_CREDIT["fi-pops"]).not.toMatch(DASHES);
  });
});

test.describe("Finland: the curriculum uses it", () => {
  test("Finland aligns to it, permitted, Grades 1 to 9 only", () => {
    const c = getCurriculum("finland")!;
    expect(c.alignment).toEqual({ frameworks: ["fi-pops"], adapted: false });
    expect(FRAMEWORK_PERMITTED["fi-pops"]).toBe(true);
    expect(alignmentMode("finland")).toBe("standards");
    expect(alignmentYears(c).map((y) => y.label)).toEqual(Array.from({ length: 9 }, (_, i) => `Grade ${i + 1}`));
    expect(frameworksForYear(c, "Pre-primary")).toEqual([]);
    expect(frameworksForYear(c, "Grade 1")).toEqual(["fi-pops"]);
    expect(frameworksForYear(c, "Upper Secondary 1")).toEqual([]);
  });

  test("each grade has all four subjects", () => {
    const c = getCurriculum("finland")!;
    for (const y of alignmentYears(c)) {
      expect([...new Set(statementsForAge([FI], y.age).map((s) => s.subject))].sort(), y.label).toEqual(["English", "Finnish", "Mathematics", "Science"]);
    }
  });

  test("the card sends the ticked statements and names the curriculum", () => {
    const picked = statementsForAge([FI], 10).filter((s) => s.subject === "Mathematics").slice(0, 2);
    const p = alignParamFor("finland", true, "Grade 4", { subject: "", strand: "" }, picked)!;
    expect(p).toMatchObject({ countryName: "Finland", year: "Grade 4", subject: "Mathematics", curriculumName: "National core curriculum for basic education (EDUFI)" });
    expect(p.statements.map((s) => s.id)).toEqual(picked.map((s) => s.id));
  });

  test("with permission off, nothing is listed or sent", () => {
    const perm = FRAMEWORK_PERMITTED as Record<string, boolean>;
    perm["fi-pops"] = false;
    try {
      expect(alignmentMode("finland")).toBe("none");
      expect(alignParamFor("finland", true, "Grade 4", { subject: "", strand: "" }, statementsForAge([FI], 10).slice(0, 1))).toBeUndefined();
    } finally {
      perm["fi-pops"] = true;
    }
  });

  test("the card says the statements are in Finnish and the resource is not; the terms page credits it", () => {
    const note = FRAMEWORK_LANGUAGE_NOTE["fi-pops"]!;
    expect(note).toContain("Finnish");
    expect(note).toContain("still written in the language you choose");
    expect(note).not.toMatch(DASHES);
    expect(readFileSync("app/terms/page.tsx", "utf8")).toMatch(/FRAMEWORK_CREDIT\["fi-pops"\]/);
  });
});

test.describe("Finland: the topic matcher and the prompt", () => {
  const g4 = statementsForAge([FI], 10);
  const subjects = [...new Set(g4.map((s) => s.subject))];

  test("a typed subject picks its subject, in English or in Finnish", () => {
    expect(matchingSubjects("Maths", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("matematiikka", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("Finnish", subjects)).toEqual(["Finnish"]);
    expect(matchingSubjects("äidinkieli ja kirjallisuus", subjects)).toEqual(["Finnish"]);
    expect(matchingSubjects("suomen kieli", subjects)).toEqual(["Finnish"]);
    expect(matchingSubjects("ympäristöoppi", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("Science", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("englanti", subjects)).toEqual(["English"]);
    expect(matchingSubjects("English", subjects)).toEqual(["English"]);
  });

  test("in Grades 7 to 9 a typed discipline keeps its own strands; in Grades 1 to 6 it keeps all of Science", () => {
    const g8 = statementsForAge([FI], 14);
    const heads = (typed: string) => [...new Set(filterBySubject(g8, typed).map((s) => s.strand.split(":")[0]))].sort();
    expect(heads("Physics")).toEqual(["Fysiikka"]);
    expect(heads("fysiikka")).toEqual(["Fysiikka"]);
    expect(heads("Chemistry")).toEqual(["Kemia"]);
    expect(heads("kemia")).toEqual(["Kemia"]);
    expect(heads("Biology")).toEqual(["Biologia"]);
    expect(heads("biologia")).toEqual(["Biologia"]);
    expect(heads("Science")).toEqual(["Biologia", "Fysiikka", "Kemia"]);
    expect(filterBySubject(g4, "Physics")).toEqual(g4.filter((s) => s.subject === "Science"));
  });

  test("elsewhere, Finnish finds no Finnish subject", () => {
    expect(matchingSubjects("Finnish", ["Languages", "Mathematics"])).toEqual([]);
  });

  test("an English topic still gets a capped list of the subject", () => {
    const list = capCandidates(filterBySubject(statementsForAge([FI], 14), "Maths", "linear equations"), "linear equations");
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(MAX_CANDIDATES);
    expect(list.every((s) => s.subject === "Mathematics")).toBe(true);
  });

  test("Finnish statements add the own-language line, known by their framework", () => {
    const s = FI.statements[0];
    const block = (statements: { id?: string; text: string }[]) =>
      curriculumPromptBlock({ curriculumName: "National core curriculum for basic education (EDUFI)", subject: s.subject, statements }, "Grade 4", "worksheet", worksheetCurriculumRules("Grade 4"));
    expect(block([{ id: s.id, text: s.text }])).toContain("The statements above are quoted in the curriculum's own language.");
    expect(block([{ text: s.text }])).not.toContain("own language");
    expect(block([{ id: "fi-popsx-1", text: s.text }])).not.toContain("own language");
  });
});
