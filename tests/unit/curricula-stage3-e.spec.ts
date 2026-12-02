import { readFileSync } from "node:fs";
import path from "node:path";

import { test, expect } from "@playwright/test";

import {
  CURRICULA_REGISTRY,
  REGIONS,
  curriculumInstruction,
  currentVersion,
  getCurriculum,
  inferCurriculum,
  languageAfterChoosing,
  parseCurriculum,
  pickerGroups,
  visibleCurricula,
} from "@/app/lib/curricula";
import { PROVENANCE } from "@/app/lib/curricula/provenance";
import { TOOL_SCOPE, hiddenToolSlugs, isToolHiddenFor } from "@/app/lib/curricula/tool-scope";
import { languageInstruction } from "@/app/lib/languages";

/*
 * Stage 3 batch E: the rest of Africa (docs/curricula-stage3-build.md, "Batch
 * E"). Five profiles under the Africa heading, which is already on, so the
 * batch E switch alone holds them back. All five default to British English.
 * Profiles only.
 */

const E = {
  ethiopia: { place: "Ethiopia", country: "ET", exam: /\bEAES\b/ },
  rwanda: { place: "Rwanda", country: "RW", exam: /\bNESA\b/ },
  tanzania: { place: "Tanzania", country: "TZ", exam: /\bNECTA\b/ },
  zambia: { place: "Zambia", country: "ZM", exam: /Examinations Council of Zambia/ },
  zimbabwe: { place: "Zimbabwe", country: "ZW", exam: /\bZIMSEC\b/ },
} as const;
type EId = keyof typeof E;
const E_IDS = Object.keys(E) as EId[];
const ALL_REGIONS = REGIONS.map((r) => r.id);
const STAGE2_AFRICA = ["south-africa", "kenya", "nigeria", "ghana", "uganda"];

const years = (prefix: string, from: number, to: number, firstAge: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ label: `${prefix} ${from + i}`, age: firstAge + i }));

const YEARS: Record<EId, { label: string; age: number }[]> = {
  ethiopia: [...years("Pre-primary", 1, 2, 5), ...years("Grade", 1, 12, 7)],
  rwanda: [...years("Nursery", 1, 3, 3), ...years("P", 1, 6, 6).map((y) => ({ ...y, label: y.label.replace(" ", "") })), ...years("S", 1, 6, 12).map((y) => ({ ...y, label: y.label.replace(" ", "") }))],
  tanzania: [{ label: "Pre-primary", age: 5 }, ...years("Standard", 1, 7, 6), ...years("Form", 1, 6, 13)],
  // The 2013-curriculum classes (Grade 7, Grades 10 to 12) sit by age among the new Forms.
  zambia: [
    ...years("ECE Level", 1, 3, 3),
    ...years("Grade", 1, 7, 6),
    ...years("Form", 1, 4, 12),
    { label: "Grade 10", age: 15 },
    { label: "Form 5", age: 16 },
    { label: "Grade 11", age: 16 },
    { label: "Form 6", age: 17 },
    { label: "Grade 12", age: 17 },
  ],
  zimbabwe: [{ label: "ECD A", age: 4 }, { label: "ECD B", age: 5 }, ...years("Grade", 1, 7, 6), ...years("Form", 1, 6, 13)],
};

const ownText = (text: string) => text.split("\n").map((l) => (l.startsWith("- instead of ") ? l.slice(l.indexOf(": ") + 2) : l)).join("\n");

test.describe("Stage 3 batch E entries", () => {
  test("the five exist, verified, in batch E, under Africa after the Stage 2 five", () => {
    const batch = CURRICULA_REGISTRY.filter((c) => c.release === "s3-e").map((c) => c.id);
    expect([...batch].sort()).toEqual([...E_IDS].sort());
    expect(CURRICULA_REGISTRY.filter((c) => c.region === "africa").map((c) => c.id)).toEqual([...STAGE2_AFRICA, ...E_IDS]);
    for (const id of E_IDS) {
      const c = getCurriculum(id)!;
      expect(c.verifiedOn, id).toBe("2026-11-28");
      expect(c.country, id).toBe(E[id].country);
      expect(c.place, id).toBe(E[id].place);
      expect(c.state, `${id} is one national entry`).toBeUndefined();
      expect(c.alignment, `${id} has no statements yet`).toBeUndefined();
    }
  });

  test("each year list is exactly the one the sources give", () => {
    for (const id of E_IDS) expect(getCurriculum(id)!.years, id).toEqual(YEARS[id]);
  });

  test("all five default to British English, never switch a teacher's language, and carry no language notes", () => {
    for (const id of E_IDS) {
      const c = getCurriculum(id)!;
      expect(c.defaultLanguage, id).toBe("en-GB");
      expect(languageAfterChoosing(id, null), id).toBeNull();
      expect(c.languageNotes, id).toBeUndefined();
      expect(languageInstruction("en-GB", id), id).toBe("");
    }
  });

  test("English-default entries use plain English characters in their terms and context", () => {
    for (const id of E_IDS) {
      const c = getCurriculum(id)!;
      for (const [key, value] of Object.entries(c.terms!)) expect(value, `${id} ${key}`).toMatch(/^[\x20-\x7E]+$/);
      expect(c.context!, id).toMatch(/^[\x20-\x7E]+$/);
    }
  });

  test("every one is on the language gaps list", () => {
    const gaps = readFileSync(path.join(process.cwd(), "docs", "curricula-language-gaps.md"), "utf8");
    for (const id of E_IDS) expect(gaps, id).toContain(E[id].place);
  });

  test("no context line asks for an output language (batch D lesson)", () => {
    for (const id of E_IDS) expect(getCurriculum(id)!.context!, id).not.toMatch(/\bwrite in\b|\bif you write\b/i);
  });

  test("each has a provenance row naming its workbook row and saying what was checked", () => {
    for (const id of E_IDS) {
      const p = PROVENANCE[id];
      expect(p, id).toBeDefined();
      expect(p.sheetRow, id).toEqual({ tab: "Countries", name: E[id].place });
      expect(p.source, id).toMatch(/^https:\/\//);
      expect(p.notes, id).toMatch(/Stage 3 batch E \(2026-11-28\)/);
      expect(p.notes, id).toMatch(/Confirmed/);
      expect(p.notes, id).toMatch(/licen[cs]e/i);
      expect(p.notes, id).toMatch(/Profile only/);
      expect(p.notes, id).not.toMatch(/[–—]/);
    }
  });

  // Terms read from official sources on 2026-12-02 (provenance notes name
  // each). Zimbabwe has a send term only, tested below.
  const OFFICIAL: Record<"ethiopia" | "tanzania" | "zambia", { inspection: RegExp[]; send: RegExp[] }> = {
    ethiopia: {
      inspection: [/General Education Proclamation of 2025/, /federal Education and Training Authority/, /school inspectors/, /regional states/],
      send: [/General Education Proclamation of 2025/, /alongside other students/, /Ministry of Education directives/, /cannot attend an inclusive school/],
    },
    tanzania: {
      inspection: [/School Quality Assurance Department of the Ministry of Education, Science and Technology/, /district quality assurance officers/, /whole-school evaluations/, /special inspections/],
      send: [/Education and Training Policy of 2014 \(2023 edition\)/, /Special Education Unit/, /National Inclusive Education Guideline of 2026/, /early identification/],
    },
    zambia: {
      inspection: [/education standards officers/, /Education Act of 2011/, /inspect schools/, /special inspections the Minister orders/],
      send: [/Education Act of 2011/, /integrated into mainstream/, /exceptional need/, /teacher resource centres at national, regional and district levels/],
    },
  };
  const SEND_UK = "SEND, the SEND Code of Practice, EHCPs and the SENCO";
  const lineFor = (id: EId, uk: string) => curriculumInstruction(id).split("\n").find((l) => l.startsWith(`- instead of ${uk}:`)) ?? "";

  test("Ethiopia, Tanzania and Zambia name their own inspection and special-needs terms, from official sources", () => {
    for (const id of Object.keys(OFFICIAL) as (keyof typeof OFFICIAL)[]) {
      expect(lineFor(id, "Ofsted"), `${id} has an inspection line`).not.toBe("");
      expect(lineFor(id, SEND_UK), `${id} has a SEND line`).not.toBe("");
      for (const re of OFFICIAL[id].inspection) expect(lineFor(id, "Ofsted"), `${id} ${re}`).toMatch(re);
      for (const re of OFFICIAL[id].send) expect(lineFor(id, SEND_UK), `${id} ${re}`).toMatch(re);
      // The note ends with the dated terms sentence, one source and URL per term.
      expect(PROVENANCE[id].notes, id).toMatch(/ Terms \(2026-12-02\): inspection from [^;]+\(https:\/\/[^)\s]+\)[^;]*; send from [^;]+\(https:\/\/[^)\s]+\)[^;]*\.$/);
    }
  });

  test("Rwanda gets a special-needs term only, and its NESA inspection term is unchanged", () => {
    expect(getCurriculum("rwanda")!.terms!.inspection).toBe("school inspection by NESA");
    expect(lineFor("rwanda", "Ofsted")).toContain("school inspection by NESA");
    const send = lineFor("rwanda", SEND_UK);
    expect(send, "rwanda has a SEND line").not.toBe("");
    for (const re of [/Special Needs and Inclusive Education Policy/, /special schools/, /inclusive \(child-friendly\) ordinary schools/, /Special Needs Education Coordinators \(SNECOs\)/, /itinerant teachers/, /resource and assessment centres/]) {
      expect(send, `rwanda ${re}`).toMatch(re);
    }
    expect(PROVENANCE.rwanda.notes).toMatch(/ Terms \(2026-12-02\): send from [^;]+\(https:\/\/[^)\s]+\)[^;]*\.$/);
    expect(PROVENANCE.rwanda.notes).not.toMatch(/Terms \(2026-12-02\): inspection from/);
  });

  test("Zimbabwe gets a special-needs term from the ministry's handbook and an inspection term from the ministry's plan and the Auditor-General", () => {
    const terms = getCurriculum("zimbabwe")!.terms!;
    expect(terms.inspection, "an inspection term is written").toBeTruthy();
    const inspection = lineFor("zimbabwe", "Ofsted");
    expect(inspection, "the prompt names the Zimbabwean inspectors").not.toBe("");
    for (const re of [/Ministry of Primary and Secondary Education's district schools inspectors/, /provincial schools inspectors/, /monitor and supervise schools/]) {
      expect(inspection, `zimbabwe ${re}`).toMatch(re);
    }
    const send = lineFor("zimbabwe", SEND_UK);
    expect(send, "zimbabwe has a SEND line").not.toBe("");
    for (const re of [/Learner Welfare, Psychological Services and Special Needs Education Department/, /resource units/, /remedial tutors and educational psychologists/, /individualised educational plan/]) {
      expect(send, `zimbabwe ${re}`).toMatch(re);
    }
    const note = PROVENANCE.zimbabwe.notes;
    expect(note).toMatch(/ Terms \(2026-12-02\): send from [^;]+\(https:\/\/[^)\s]+\)[^;]*\.$/);
    expect(note).not.toMatch(/Terms \(2026-12-02\): inspection from/);
    for (const re of [/own Practical Inclusive Education Handbook/, /hosted by UNICEF/, /undated/, /draft awaiting Cabinet/, /7 October 2026/]) expect(note, `${re}`).toMatch(re);
    expect(note, "the old 'no inspection term' sentence is gone").not.toMatch(/No inspection term/);
    expect(note, "the old 'suspended' claim is gone").not.toMatch(/ministry site \(mopse\.co\.zw\) is suspended/);
    expect(note).toMatch(/ Facts \(2026-12-02\): .*inspection.*Education Sector Strategic Plan 2021-2025.*\(http:\/\/[^)\s]+\).*Auditor-General.*\(https:\/\/[^)\s]+\)/);
  });

  test("every new term is at most 45 words", () => {
    const NEW: [EId, "inspection" | "send"][] = [
      ["ethiopia", "inspection"], ["ethiopia", "send"], ["tanzania", "inspection"], ["tanzania", "send"],
      ["zambia", "inspection"], ["zambia", "send"], ["rwanda", "send"], ["zimbabwe", "send"], ["zimbabwe", "inspection"],
    ];
    for (const [id, key] of NEW) {
      const text = getCurriculum(id)!.terms![key]!;
      expect(text.trim().split(/\s+/).length, `${id} ${key}`).toBeLessThanOrEqual(45);
    }
  });

  test("the new terms are English only: no non-English letters or words, no dashes", () => {
    const NON_ENGLISH = /[^\x20-\x7E]|\b(shule|elimu|wizara|wathibiti|uthibiti|ubora|jumuishi|maalum|mahitaji|kitengo|idara|sera|mwongozo|kiswahili|walimu|woreda|kebele|kinyarwanda|uburezi|amashuri|abarimu|akarere)\b/i;
    for (const id of ["ethiopia", "tanzania", "zambia", "rwanda", "zimbabwe"] as const) {
      const terms = getCurriculum(id)!.terms!;
      for (const key of ["inspection", "send"] as const) {
        if (key === "inspection" && id === "rwanda" && !terms[key]) continue;
        expect(terms[key], `${id} ${key} is written`).toBeTruthy();
        expect(terms[key], `${id} ${key}`).not.toMatch(NON_ENGLISH);
        expect(terms[key], `${id} ${key}`).not.toMatch(/[–—]/);
      }
    }
  });

  test("Ethiopia's inspection term names the Authority the 2025 law gives the job, not the old Ministry-only wording", () => {
    const t = getCurriculum("ethiopia")!.terms!.inspection!;
    expect(t).toMatch(/Education and Training Authority/);
    expect(t).not.toMatch(/^the Ministry of Education and the regional education bureaus/);
  });

  test("every one hides every UK-only tool and keeps a universal one", () => {
    const ukOnly = Object.entries(TOOL_SCOPE).filter(([, s]) => s === "uk-only").map(([k]) => k);
    for (const id of E_IDS) {
      expect(hiddenToolSlugs(id).sort(), id).toEqual([...ukOnly].sort());
      expect(isToolHiddenFor("worksheet-generator", id), id).toBe(false);
    }
  });
});

test.describe("Stage 3 batch E prompts", () => {
  test("each names its own system, place and exam body, and says the output language is unchanged", () => {
    for (const id of E_IDS) {
      const c = getCurriculum(id)!;
      const text = curriculumInstruction(id);
      expect(text, id).toContain(`SCHOOL SYSTEM: ${c.name}`);
      expect(text, id).toContain(`in ${E[id].place} `);
      expect(text, id).toMatch(E[id].exam);
      expect(text, id).toContain(c.context!);
      expect(text, id).toContain("does not change the output language");
    }
  });

  test("no prompt names another batch E country's exam body", () => {
    for (const id of E_IDS) {
      const text = curriculumInstruction(id);
      for (const other of E_IDS) if (other !== id) expect(text, `${id} names ${other}'s exam`).not.toMatch(E[other].exam);
    }
  });

  test("no prompt keeps England framing or names another African country", () => {
    const places = [...E_IDS.map((id) => E[id].place), "Kenya", "Uganda", "South Africa", "Nigeria", "Ghana"];
    for (const id of E_IDS) {
      const text = ownText(curriculumInstruction(id));
      for (const re of [/Ofsted/, /GCSE/, /Key Stage/, /EYFS/, /\bSENCO\b/, /\bSATs\b/]) expect(text, `${id} ${re}`).not.toMatch(re);
      for (const place of places) if (place !== E[id].place) expect(text, `${id} names ${place}`).not.toContain(place);
    }
  });
});

test.describe("rollouts", () => {
  const at = (id: string, iso: string) => currentVersion(getCurriculum(id)!, new Date(`${iso}T12:00:00Z`)).label;

  test("Tanzania's six-year primary is complete from 2028, after the last Standard VII finishes in 2027", () => {
    expect(at("tanzania", "2026-11-28")).toMatch(/Standard VII/);
    expect(at("tanzania", "2027-12-31")).toMatch(/Standard VII/);
    expect(at("tanzania", "2028-01-01")).toMatch(/six-year primary/);
    expect(at("tanzania", "2028-01-01")).not.toMatch(/Standard VII/);
  });

  test("Tanzania's prompt names the general and vocational secondary pathways (two reports agree), but not the press-only pilot count or rollout year", () => {
    const text = ownText(curriculumInstruction("tanzania"));
    expect(text).toMatch(/general and vocational/);
    expect(text).not.toMatch(/2028|\b39\b|pilot/);
    expect(PROVENANCE.tanzania.notes).toMatch(/press-sourced/);
  });

  test("Zimbabwe's O level weighting is in (20% school-based projects, 80% ZIMSEC), from the ministry's syllabuses; Grade 7 and A level stay out", () => {
    const exams = getCurriculum("zimbabwe")!.terms!.exams!;
    expect(exams).toMatch(/the ZIMSEC Grade 7, O level and A level examinations/);
    expect(exams).toMatch(/at O level the final mark is 20% school-based projects \(two, from Forms 3 and 4, 10% each\) and 80% ZIMSEC examination/);
    const clause = exams.slice(exams.indexOf(", and at O level"));
    expect(clause.trim().split(/\s+/).length).toBeLessThanOrEqual(45);
    expect(exams).not.toMatch(/[^ -~]/);
    // Exactly one weighting pair is written: nothing for Grade 7 or A level.
    expect(ownText(curriculumInstruction("zimbabwe")).match(/\d+ ?(%|percent)/g)!.sort()).toEqual(["10%", "20%", "80%"]);
    expect(exams).not.toMatch(/30%|40%|50%|60%|70%/);
    const note = PROVENANCE.zimbabwe.notes;
    expect(note).toMatch(/ Facts \(2026-12-02\): .*O level.*20%.*Revised Pure Mathematics Syllabus F3-4 MoPSE 2024-2030.*\(http:\/\/mopse\.gov\.zw\/[^)\s]+\)/);
    expect(note).toMatch(/Still out \(2026-12-02\): [^.]*Grade 7[^.]*A level[^.]*/);
    expect(note, "the old 'left out' sentence is gone").not.toMatch(/The continuous assessment weighting is left out/);
  });

  test("Zambia keeps the 2013 curriculum's last exams until 2028, then runs the new structure in full", () => {
    expect(at("zambia", "2026-11-28")).toMatch(/2013 curriculum/);
    expect(at("zambia", "2028-12-31")).toMatch(/2013 curriculum/);
    expect(at("zambia", "2029-01-01")).toMatch(/in full/);
    expect(at("zambia", "2029-01-01")).not.toMatch(/2013 curriculum/);
  });
});

test.describe("batch E stays hidden until its switch is on", () => {
  test("with Africa on and batch E off, a teacher sees the Stage 2 five only", () => {
    for (const releases of [[], ["s3-a", "s3-b", "s3-c", "s3-d"]]) {
      const africa = pickerGroups(visibleCurricula(ALL_REGIONS, false, releases)).find((g) => g.region === "africa")!;
      expect(africa.curricula.map((c) => c.id), String(releases)).toEqual(STAGE2_AFRICA);
    }
  });

  test("with batch E on, Africa lists the ten; with Africa off, batch E shows nothing", () => {
    const africa = pickerGroups(visibleCurricula(ALL_REGIONS, false, ["s3-e"])).find((g) => g.region === "africa")!;
    expect(africa.curricula.map((c) => c.id)).toEqual([...STAGE2_AFRICA, ...E_IDS]);
    const noRegion = visibleCurricula(ALL_REGIONS.filter((r) => r !== "africa"), false, ["s3-e"]).map((c) => c.id);
    for (const id of E_IDS) expect(noRegion, id).not.toContain(id);
  });

  test("an admin sees the five with every switch off", () => {
    const shown = visibleCurricula([], true).map((c) => c.id);
    for (const id of E_IDS) expect(shown, id).toContain(id);
  });

  test("a teacher in each country starts on its curriculum once offered, and on England while batch E is off", () => {
    const on = visibleCurricula(ALL_REGIONS, false, ["s3-e"]);
    const off = visibleCurricula(ALL_REGIONS, false);
    for (const id of E_IDS) {
      expect(inferCurriculum({ country: E[id].country }, on), id).toBe(id);
      expect(inferCurriculum({ country: E[id].country }, off), id).toBe("england");
    }
  });

  test("ids are accepted exactly, and look-alikes are not", () => {
    for (const id of E_IDS) expect(parseCurriculum(id), id).toBe(id);
    for (const junk of ["Ethiopia", "tanzania ", "zanzibar", "rwanda-reb", "zim", "zambia-ecz"]) expect(parseCurriculum(junk), junk).toBeNull();
  });

  // Attainment scales read from official sources on 2026-12-02 (provenance
  // notes name each). Nigeria's is not in: no official national scale found.
  const ATTAIN_UK = "the WTS, EXS and GDS bands";
  const lineFor = (id: string, uk: string) => curriculumInstruction(id).split("\n").find((l) => l.startsWith(`- instead of ${uk}:`)) ?? "";
  const ATTAINMENT: Record<"ghana" | "uganda", RegExp[]> = {
    ghana: [/Common Core Programme/, /B7 to B9/, /Highly Proficient \(80% and above\)/, /Proficient \(68 to 79%\)/, /Approaching Proficiency \(54 to 67%\)/, /Developing \(40 to 53%\)/, /Emerging \(39% and below\)/],
    uganda: [/UNEB/, /Uganda Certificate of Education/, /A \(exceptional\)/, /B \(outstanding\)/, /C \(satisfactory\)/, /D \(basic\)/, /E \(elementary\)/],
  };

  test("Ghana and Uganda name their own attainment scale, from official sources", () => {
    for (const id of Object.keys(ATTAINMENT) as (keyof typeof ATTAINMENT)[]) {
      const line = lineFor(id, ATTAIN_UK);
      expect(line, `${id} has an attainment line`).not.toBe("");
      for (const re of ATTAINMENT[id]) expect(line, `${id} ${re}`).toMatch(re);
      expect(PROVENANCE[id].notes, id).toMatch(/ Facts \(2026-12-02\): [^;]*attainment[^;]*\(https:\/\/[^)\s]+\)/);
      expect(PROVENANCE[id].notes, id).not.toMatch(/No (teacher standards or )?attainment scale: /);
    }
    expect(PROVENANCE.uganda.notes).toMatch(/Still out \(2026-12-02\): [^.]*school report card/);
  });

  test("Nigeria still has no attainment scale, and says what was tried", () => {
    expect(getCurriculum("nigeria")!.terms!.attainment).toBeUndefined();
    expect(lineFor("nigeria", ATTAIN_UK)).toBe("");
    expect(PROVENANCE.nigeria.notes).toMatch(/Still out \(2026-12-02\): attainment scale/);
    expect(PROVENANCE.nigeria.notes).not.toMatch(/ Facts \(2026-12-02\): /);
  });

  test("the new attainment terms are at most 45 words, English only, no dashes", () => {
    for (const id of ["ghana", "uganda"] as const) {
      const text = getCurriculum(id)!.terms!.attainment!;
      expect(text.trim().split(/\s+/).length, id).toBeLessThanOrEqual(45);
      expect(text, id).not.toMatch(/[^ -~]/);
      expect(text, id).not.toMatch(/[–—]/);
    }
  });

  // Ethiopia's exams, Rwanda's S6 and Tanzania's Amali name, checked on
  // 2026-12-02 (provenance notes name each source).
  test("Ethiopia names who sets the Grade 6 and Grade 8 exams, from Proclamation 1368/2025 article 43", () => {
    const exams = getCurriculum("ethiopia")!.terms!.exams!;
    expect(exams).toMatch(/Grade 12 Secondary School Leaving Certificate Examination/);
    expect(exams).toMatch(/EAES/);
    expect(exams).toMatch(/Grade 6 final exam, run by regional education offices/);
    expect(exams).toMatch(/Grade 8 final exam, whose standards the Ministry of Education sets/);
    expect(exams).toMatch(/regional education offices prepare and run/);
    expect(exams, "the vague line is gone").not.toMatch(/the exams at the end of primary and middle school/);
    const clause = exams.slice(exams.indexOf("the Grade 6 final exam"));
    expect(clause.split(/\s+/).length).toBeLessThanOrEqual(45);
    expect(exams).not.toMatch(/[^ -~]/);
    expect(PROVENANCE.ethiopia.notes).toMatch(/ Facts \(2026-12-02\): [^;]*Grade 6[^;]*article 43[^;]*\(https:\/\/[^)\s]+\)/);
    expect(PROVENANCE.ethiopia.notes).not.toMatch(/sources differ on which are regional or national/);
  });

  test("Rwanda keeps its exams line, and S6 stays out because the sources conflict", () => {
    expect(getCurriculum("rwanda")!.terms!.exams).toBe("the national examinations set by the National Examination and School Inspection Authority (NESA) at the end of P6, S3 and S6");
    expect(PROVENANCE.rwanda.notes).toMatch(/Still out \(2026-12-02\): [^.]*S6[^.]*conflict/);
    expect(PROVENANCE.rwanda.notes).not.toMatch(/ Facts \(2026-12-02\): [^;]*S6/);
  });

  test("Tanzania names the vocational stream Amali, from the Minister's budget speech", () => {
    const text = ownText(curriculumInstruction("tanzania"));
    expect(text).toMatch(/general and vocational \(the vocational stream is called Amali\)/);
    expect(PROVENANCE.tanzania.notes).toMatch(/ Facts \(2026-12-02\): [^;]*Amali[^;]*\(https:\/\/[^)\s]+\)/);
    expect(PROVENANCE.tanzania.notes).not.toMatch(/the Amali name, the 39 pilot schools/);
    expect(PROVENANCE.tanzania.notes).toMatch(/Still out \(2026-12-02\): [^.]*39 pilot schools/);
    expect(PROVENANCE.tanzania.notes).toMatch(/press-sourced/);
  });
});
