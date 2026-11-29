import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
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
import { matchingSubjects } from "@/app/lib/standards/suggest";
import { curriculumPromptBlock, worksheetCurriculumRules } from "@/app/lib/national-curriculum/prompt";
import brBncc from "@/app/lib/standards/data/br-bncc.json";

/*
 * Brazil: the Base Nacional Comum Curricular (MEC), in MEC's Portuguese.
 * Built by scripts/build-brazil-standards.mjs from docs/standards/brazil/.
 * Owner, 2026-11-29: built on the statute route (Resolução CNE/CP nº 2/2017
 * makes the BNCC its annex; Lei 9.610/1998, Art. 8, IV excludes official
 * acts); Ensino Fundamental, the core four (Língua Portuguesa, Matemática,
 * Ciências, Língua Inglesa from the 6º ano); Pré-escola only from the
 * Educação Infantil (the EI03 objectives), two campos de experiências: the
 * language one listed as Portuguese, "Espaços, tempos, quantidades, relações
 * e transformações" under its own name. One statement is one habilidade (or
 * objetivo), word for word, its code kept.
 *
 * No en or em dash is written in this file.
 */

const BR = brBncc as FrameworkData & { source: FrameworkData["source"] & { file: string } };
const ALL = BR.statements;
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");
const byCode = (c: string) => ALL.filter((s) => s.code === c);

test.describe("Brazil: the source and the data", () => {
  test("the BNCC copy is the one read", () => {
    expect(BR.source.file).toBe("docs/standards/brazil/bncc-ei-ef.pdf");
    expect(createHash("sha256").update(readFileSync(BR.source.file)).digest("hex")).toBe("ad623d7b33986a4e87e1441a4e675064cd30db3650b86a75caefa476e802272b");
    // The Resolution that makes it an official act is kept beside it.
    expect(createHash("sha256").update(readFileSync("docs/standards/brazil/resolucao-cne-cp-2-2017.pdf")).digest("hex")).toBe("c8f9bdb8fdaab36d0737e70daec6fb018ad80a7ca98bf7850f1c59a1d50882d0");
  });

  test("ids are the code, unique, and name their framework", () => {
    const ids = ALL.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of ALL) {
      expect(s.id).toBe(`br-bncc-${s.code.toLowerCase()}`);
      expect(s.code).toMatch(/^(EF\d{2}(LP|MA|CI|LI)\d{2}|EI03(EF|ET)\d{2})$/);
      expect(frameworkOf(s.id)).toBe("br-bncc");
    }
  });

  test("every statement has its subject, strand, ages and clean text", () => {
    for (const s of ALL) {
      expect(["Portuguese", "Mathematics", "Science", "English", "Spaces, times, quantities"], s.id).toContain(s.subject);
      expect(s.strand.length, s.id).toBeGreaterThan(3);
      for (const a of s.ages) expect(FRAMEWORK_AGES["br-bncc"], s.id).toContain(a);
      expect(s.text, s.id).toBe(s.text.trim());
      expect(s.text, s.id).not.toMatch(/\s{2}|[\u0000-\u001f­]|^\(E[FI]\d/);
      expect(s.text, s.id).not.toMatch(DASHES);
      // A repeated line-break hyphen is joined; a slash keeps no space.
      expect(s.text, s.id).not.toMatch(/- -|\p{L}\/ \p{L}/u);
      expect(s.text, s.id).toMatch(/^[\p{Lu}(]/u);
    }
  });

  test("every coded skill of the core four is there, and nothing else", () => {
    // The codes the PDF prints, counted in the source: 391 LP, 247 MA, 111
    // CI, 88 LI habilidades; 9 + 8 EI03 objectives in the two campos.
    const count = (re: RegExp) => ALL.filter((s) => re.test(s.code)).length;
    expect(count(/LP/)).toBe(391);
    expect(count(/MA/)).toBe(247);
    expect(count(/CI/)).toBe(111);
    expect(count(/LI/)).toBe(88);
    expect(count(/^EI03EF/)).toBe(9);
    expect(count(/^EI03ET/)).toBe(8);
    expect(ALL.length).toBe(854);
    // Other components and campos are not built.
    for (const s of ALL) expect(s.code, s.id).not.toMatch(/AR|EF\d\d(EF|ER|GE|HI)|EI0[12]|EI03(EO|CG|TS)/);
  });

  test("ages come from the code: 1º ano is 6, a two-digit span covers its years, Pré-escola is 4 and 5", () => {
    expect(byCode("EF01MA01")[0].ages).toEqual([6]);
    expect(byCode("EF15LP01")[0].ages).toEqual([6, 7, 8, 9, 10]);
    expect(byCode("EF69LP28")[0].ages).toEqual([11, 12, 13, 14]);
    expect(byCode("EF89LP02")[0].ages).toEqual([13, 14]);
    expect(byCode("EI03ET01")[0].ages).toEqual([4, 5]);
    expect(FRAMEWORK_AGES["br-bncc"]).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    // English from the 6º ano only.
    expect(Math.min(...ALL.filter((s) => s.subject === "English").flatMap((s) => s.ages))).toBe(11);
  });

  test("known habilidades, word for word, with strand", () => {
    const pin = (code: string, subject: string, strand: string, text: string) => expect(byCode(code)[0]).toMatchObject({ subject, strand, text });
    pin("EF01MA01", "Mathematics", "Números", "Utilizar números naturais como indicador de quantidade ou de ordem em diferentes situações cotidianas e reconhecer situações em que os números não indicam contagem nem ordem, mas sim código de identificação.");
    pin("EF01CI01", "Science", "Matéria e energia", "Comparar características de diferentes materiais presentes em objetos de uso cotidiano, discutindo sua origem, os modos como são descartados e como podem ser usados de forma mais consciente.");
    pin("EF06LI01", "English", "EIXO ORALIDADE : Interação discursiva", "Interagir em situações de intercâmbio oral, demonstrando iniciativa para utilizar a língua inglesa.");
    pin(
      "EF15LP01",
      "Portuguese",
      "TODOS OS CAMPOS DE ATUAÇÃO : Leitura/escuta (compartilhada e autônoma)",
      "Identificar a função social de textos que circulam em campos da vida social dos quais participa cotidianamente (a casa, a rua, a comunidade, a escola) e nas mídias impressa, de massa e digital, reconhecendo para que foram produzidos, onde circulam, quem os produziu e a quem se destinam.",
    );
    // A full-width habilidade right after a two-column (8º | 9º) row keeps its right half.
    pin(
      "EF89LP02",
      "Portuguese",
      "CAMPO JORNALÍSTICO-MIDIÁTICO : Leitura",
      "Analisar diferentes práticas (curtir, compartilhar, comentar, curar etc.) e textos pertencentes a diferentes gêneros da cultura digital (meme, gif, comentário, charge digital etc.) envolvidos no trato com a informação e opinião, de forma a possibilitar uma presença mais crítica e ética nas redes.",
    );
    // The 9º ano column of that row, without the next habilidade's words.
    expect(byCode("EF09LP01")[0].text).toMatch(/denunciam boatos etc\.$/);
    // The 5º ano column of a three-column (3º | 4º | 5º) row; the repeated hyphen joined.
    pin("EF05LP01", "Portuguese", "TODOS OS CAMPOS DE ATUAÇÃO : Análise linguística/semiótica (Ortografização)", "Grafar palavras utilizando regras de correspondência fonema-grafema regulares, contextuais e morfológicas e palavras de uso frequente com correspondências irregulares.");
    // Printed without a final full stop.
    expect(byCode("EF67LP27")[0].text).toMatch(/recursos literários e semióticos$/);
    // Early years: the EI03 column of each row.
    pin("EI03ET01", "Spaces, times, quantities", "Campo de experiências : Espaços, tempos, quantidades, relações e transformações", "Estabelecer relações de comparação entre objetos, observando suas propriedades.");
    pin("EI03EF06", "Portuguese", "Campo de experiências : Escuta, fala, pensamento e imaginação", "Produzir suas próprias histórias orais e escritas (escrita espontânea), em situações com função social significativa.");
  });

  test("strands: no footnote, no field carried into another component, no running header in a text", () => {
    for (const s of ALL) {
      expect(s.strand, s.id).not.toMatch(/^\*|Considerar todas/);
      if (s.subject === "Mathematics" || s.subject === "Science") expect(s.strand, s.id).not.toMatch(/EIXO|CAMPO/);
      if (s.subject === "English") expect(s.strand, s.id).toMatch(/^EIXO /);
      expect(s.text, s.id).not.toMatch(/LINGUAGENS|ENSINO FUNDAMENTAL|\d+º ANO/);
    }
  });

  test("the file carries the credit: MEC, the Resolution, the statute, edited", () => {
    expect(BR.source.credit).toBe(FRAMEWORK_CREDIT["br-bncc"]);
    const c = FRAMEWORK_CREDIT["br-bncc"];
    expect(c).toContain("Ministry of Education (MEC)");
    expect(c).toContain("Resolução CNE/CP nº 2 of 22 December 2017");
    expect(c).toContain("Lei 9.610/1998, Art. 8, IV");
    expect(c).toContain("edited");
    expect(c).not.toMatch(DASHES);
  });
});

test.describe("Brazil: every statement is in its PDF", () => {
  // pdf.js reading order, whitespace dropped; pieces in order (columns set
  // side by side interleave), every piece but the last 12 characters or more,
  // each within 8,000 characters of the one before. The line-break hyphen
  // repeat ("fonema- -grafema") is one hyphen on both sides.
  const norm = (s: string) => s.normalize("NFC").replace(DASHES, "-").replace(/[\s­]/g, "").replace(/--/g, "-");
  function missing(t: string, page: string): string | null {
    let rest = t;
    let pos = 0;
    while (rest.length) {
      const at = (k: number) => {
        const i = page.indexOf(rest.slice(0, k), pos);
        return i >= 0 && (pos === 0 || i - pos < 8000) ? i : -1;
      };
      let n = rest.length;
      while (n > 0 && at(n) < 0) n--;
      if (n < rest.length && n < 12) return rest;
      if (n === 0) return rest;
      pos = at(n) + n;
      rest = rest.slice(n);
    }
    return null;
  }
  let page = "";
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const { getDocumentProxy, extractText } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(readFileSync(BR.source.file)));
    page = norm((await extractText(pdf, { mergePages: true })).text as string);
  });

  test("word for word", () => {
    const bad = ALL.filter((s) => missing(norm(s.text), page) !== null).map((s) => `${s.code} ${s.text}`);
    expect(bad).toEqual([]);
  });

  test("a changed character is caught", () => {
    const s = byCode("EF01MA01")[0].text;
    expect(missing(norm(s), page)).toBeNull();
    expect(missing(norm(s.replace("cotidianas", "cotidianos")), page)).not.toBeNull();
  });
});

test.describe("Brazil: the curriculum uses it", () => {
  test("Brazil aligns to it, permitted, from Pré-escola 1 to the 9º ano", () => {
    const c = getCurriculum("brazil")!;
    expect(c.alignment).toEqual({ frameworks: ["br-bncc"], adapted: false });
    expect(FRAMEWORK_PERMITTED["br-bncc"]).toBe(true);
    expect(alignmentMode("brazil")).toBe("standards");
    expect(alignmentYears(c).map((y) => y.label)).toEqual(["Pré-escola 1", "Pré-escola 2", "1º ano", "2º ano", "3º ano", "4º ano", "5º ano", "6º ano", "7º ano", "8º ano", "9º ano"]);
    expect(frameworksForYear(c, "1ª série")).toEqual([]);
  });

  test("the subjects each year has, Portuguese first", () => {
    const c = getCurriculum("brazil")!;
    const seen = (label: string) => [...new Set(statementsForAge([BR], c.years.find((y) => y.label === label)!.age).map((s) => s.subject))];
    expect(seen("Pré-escola 1")).toEqual(["Portuguese", "Spaces, times, quantities"]);
    expect(seen("1º ano")).toEqual(["Portuguese", "Mathematics", "Science"]);
    expect(seen("6º ano")).toEqual(["Portuguese", "Mathematics", "Science", "English"]);
  });

  test("the card sends the ticked statements with their codes and names the BNCC", () => {
    const picked = statementsForAge([BR], 8).filter((s) => s.subject === "Mathematics").slice(0, 2);
    const p = alignParamFor("brazil", true, "3º ano", { subject: "", strand: "" }, picked)!;
    expect(p).toMatchObject({ countryName: "Brazil", year: "3º ano", subject: "Mathematics" });
    expect(p.curriculumName).toBe("Base Nacional Comum Curricular (MEC)");
    expect(p.statements.map((s) => s.id)).toEqual(picked.map((s) => s.id));
  });

  test("with permission off, nothing is listed or sent", () => {
    const perm = FRAMEWORK_PERMITTED as Record<string, boolean>;
    const saved = perm["br-bncc"];
    perm["br-bncc"] = false;
    try {
      expect(alignmentMode("brazil")).toBe("none");
      expect(alignParamFor("brazil", true, "3º ano", { subject: "", strand: "" }, statementsForAge([BR], 8).slice(0, 1))).toBeUndefined();
    } finally {
      perm["br-bncc"] = saved;
    }
  });

  test("the card says the statements are in Portuguese, and the terms page credits it", () => {
    const note = FRAMEWORK_LANGUAGE_NOTE["br-bncc"]!;
    expect(note).toContain("Portuguese");
    expect(note).toContain("still written in the language you choose");
    expect(note).not.toMatch(DASHES);
    expect(readFileSync("app/terms/page.tsx", "utf8")).toMatch(/FRAMEWORK_CREDIT\["br-bncc"\]/);
  });
});

test.describe("Brazil: the topic matcher and the prompt", () => {
  const subjects = ["Portuguese", "Mathematics", "Science", "English"];
  test("a typed subject picks its subject, in English or in Portuguese", () => {
    expect(matchingSubjects("Matemática", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("Maths", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("Língua Portuguesa", subjects)).toEqual(["Portuguese"]);
    expect(matchingSubjects("Português", subjects)).toEqual(["Portuguese"]);
    expect(matchingSubjects("Ciências", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("Inglês", subjects)).toEqual(["English"]);
    expect(matchingSubjects("Língua Inglesa", subjects)).toEqual(["English"]);
  });

  test("Portuguese statements add the own-language line, known by their framework", () => {
    const s = byCode("EF01MA01")[0];
    const block = (statements: { id?: string; text: string }[]) =>
      curriculumPromptBlock({ curriculumName: "Base Nacional Comum Curricular (MEC)", subject: "Mathematics", statements }, "1º ano", "worksheet", worksheetCurriculumRules("1º ano"));
    expect(block([{ id: s.id, text: s.text }])).toContain("The statements above are quoted in the curriculum's own language.");
    expect(block([{ id: "br-bnccx-1", text: s.text }])).not.toContain("own language");
  });
});
