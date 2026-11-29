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
import { MAX_CANDIDATES, capCandidates, filterBySubject, matchingSubjects } from "@/app/lib/standards/suggest";
import { curriculumPromptBlock, worksheetCurriculumRules } from "@/app/lib/national-curriculum/prompt";
import frProg from "@/app/lib/standards/data/fr-prog.json";

/*
 * France: the Ministry of National Education's programmes, the learning
 * objectives (Objectifs d'apprentissage) in the Ministry's French. Built by
 * scripts/build-france-standards.mjs from the 13 PDFs in docs/standards/
 * france/. Scope (owner, 2026-11-28): the new 2024 to 2026 programmes, for
 * the years each is in force in 2026-27; one statement is one objective,
 * without its examples; the modern language programme is listed as English.
 *
 * Checked here: the sources are the ones read; ids; every statement is in
 * its PDF word for word, read a second way (pdf.js reading order); what is
 * never a statement (examples, rubrics, years not yet in force); ages;
 * counts; strands; and how the curriculum, the card, the matcher and the
 * prompt use it.
 *
 * No en or em dash is written in this file.
 */

const FR = frProg as FrameworkData & { source: FrameworkData["source"] & { files: string[] } };
const ALL = FR.statements;
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");
const byText = (t: string) => ALL.filter((s) => s.text === t);

const SHA256: Record<string, string> = {
  "men-c1-full.pdf": "d4ef177c83542c287cd61b1be35b8cec2416b4a21e9396361623482e42905237",
  "men-c1-lang.pdf": "83321493e74b07cc4827aba17a1cd213e2de09fa3955ebea87148b7ae8aafa09",
  "men-c1-maths.pdf": "d1473025200ad2f5380d8c196b3099bf9d851f3d0eddaee1c0b2344a708c48fa",
  "men-c2-fr.pdf": "4a15d1446a0b46866a7b672b9c12fbd86ccaf6ad92ac878ded677d92ab8b102a",
  "men-c2-lv.pdf": "b3257eda417467b1788ea21e41c06211a7c0f6f9493e2eb8330691ed08f63cb9",
  "men-c2-maths.pdf": "0fe8dfba39f78215e4d44f0dc871df80d7c9530267d6de40b49d205d3506caed",
  "men-c2-sci.pdf": "185733129faac109eda69646e4393c29e929183c16dfb8ea7e5a474cda623de8",
  "men-c3-fr.pdf": "e7c27f55c212b5ebb92ba8b60b6b1b0761a2301e7c0d0d780171c4cfb6e121ae",
  "men-c3-maths.pdf": "f3f79a75ca8be7f54409b8b7cee3eafd769c23d12e6c822a253454e2c703b508",
  "men-c3-sci.pdf": "1aff166de213f84ef963d1ae478d8deeb119440c2ec9dd52be55774be71152cc",
  "men-c4-fr.pdf": "19359a2d376f73f4d41ceb1098bff9ea4f69ab2abb63dc486e67ea30cd338187",
  "men-c4-maths.pdf": "e20a05da6c68a08c4487fc63a3345c902f5249b4bf6e950765bfb9c2da0aadb9",
  "men-cm-lv.pdf": "5a2a35ac1ce93df468c52c3b335861a48f5b42c4c49c958dae3fb9b2b5cb4006",
  // Phase 2: the 2020 programmes (BO n° 31, 30-7-2020, MENE2018714A).
  "men2020-c2.pdf": "a4c0900b4d9127391f2c096bfc3c2d6460d9432b8f0cdce87b2bae16bcd5f881",
  "men2020-c3.pdf": "c6d88055f924c65d5d2efcdaff2a3c65b4bfaa4d885b00f6c34bf6d8c3ed32a3",
  "men2020-c4.pdf": "16efa795f59f25f726e3f443934198e22c01fad04e1ba78a01ed10a11a3a14eb",
};

test.describe("France: the sources", () => {
  test("the data names the 16 PDFs, and each is the copy that was read", () => {
    expect(FR.source.files.map((f) => f.replace("docs/standards/france/", "")).sort()).toEqual(Object.keys(SHA256).sort());
    for (const f of FR.source.files) {
      const sum = createHash("sha256").update(readFileSync(f)).digest("hex");
      expect(sum, f).toBe(SHA256[f.replace("docs/standards/france/", "")]);
    }
  });
});

test.describe("France: the data", () => {
  test("ids are unique and name their framework", () => {
    const ids = ALL.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of ALL) {
      expect(s.id).toMatch(/^fr-prog-[0-9a-f]{10}$/);
      expect(frameworkOf(s.id)).toBe("fr-prog");
    }
  });

  test("every statement has its subject, strand, ages and clean text", () => {
    for (const s of ALL) {
      expect(["French", "Mathematics", "Science", "English"], s.id).toContain(s.subject);
      expect(s.strand.length, s.id).toBeGreaterThan(3);
      expect(s.ages.length, s.id).toBeGreaterThan(0);
      for (const a of s.ages) expect(FRAMEWORK_AGES["fr-prog"], s.id).toContain(a);
      expect(s.ages, s.id).toEqual([...s.ages].sort((a, b) => a - b));
      expect(s.text, s.id).toBe(s.text.trim());
      expect(s.text, s.id).not.toMatch(/\s{2}|\[\?\]|[\u0000-\u001f­]/);
      expect(s.text, s.id).not.toMatch(DASHES);
      expect(s.text, s.id).toMatch(/^[\p{Lu}(«]/u);
      expect(s.code, s.id).toBe("");
    }
  });

  test("known statements, word for word, with strand and ages", () => {
    const pin = (text: string, subject: string, strand: string, ages: number[]) => {
      const found = byText(text);
      expect(found, text).toHaveLength(1);
      expect(found[0]).toMatchObject({ subject, strand, ages });
    };
    // CE1: the stacked fractions written in.
    pin("Savoir interpréter, représenter, écrire et lire les fractions 1/2, 1/3, 1/4, 1/5, 1/6, 1/8 et 1/10.", "Mathematics", "Nombres, calcul et résolution de problèmes : Les fractions", [7]);
    // 6e: a letter fraction.
    pin("Savoir que la fraction a/b peut représenter un nombre entier, un nombre décimal non entier ou un nombre non décimal", "Mathematics", "Nombres, calcul et résolution de problèmes : Les fractions : Le sens quotient d’une fraction", [11]);
    // 5e: an objective with its parts.
    pin("Sur une droite graduée : lire l’abscisse d’un point donné ; placer un point d’abscisse donnée.", "Mathematics", "Espace et géométrie : Repérage sur une droite et dans le plan", [12]);
    // PS: sub-bullets joined into the objective.
    pin(
      "Comprendre que : si on ajoute un objet à une collection, le nombre qui désigne sa quantité est le suivant dans la suite orale des noms des nombres ; dans la suite orale des noms des nombres, chaque nombre s’obtient en ajoutant un au nombre précédent.",
      "Mathematics",
      "Premiers outils mathématiques : Découvrir les nombres : Exprimer une quantité par un nombre",
      [3],
    );
    // The same objective at three ages is one statement.
    pin("Comparer des quantités.", "Mathematics", "Premiers outils mathématiques : Découvrir les nombres : Exprimer une quantité par un nombre", [3, 4, 5]);
    // CM1: a line of italic examples is the end of the objective, not a heading.
    pin(
      "Conjugaisons à mémoriser et à maîtriser : présent de l’indicatif, imparfait, futur, passé composé des verbes être et avoir, des verbes du premier et du deuxième groupe et des verbes irréguliers du troisième groupe (faire, aller, dire, venir, pouvoir, voir, vouloir, prendre)",
      "French",
      "Grammaire et orthographe grammaticale : Approfondir sa maîtrise de la conjugaison",
      [9],
    );
    // CP: a period label joins the strand; a compound split by the page joined.
    pin(
      "Décoder et encoder 12 à 15 correspondances grapho-phonémiques (CGP) régulières, fréquentes et aisément prononçables.",
      "French",
      "Lecture : Identifier les mots de manière de plus en plus aisée : En fin de période 1",
      [6],
    );
    // CM1 science: a row label joins the strand.
    pin("Observer et classer des matériaux selon qu’ils sont transparents, opaques à la lumière ou translucides.", "Science", "La matière, les mouvements et les signaux : Signaux : Lumière", [9]);
    // Cycle 1 science, from the 2026 maternelle programme.
    pin(
      "Repérer et nommer les caractéristiques morphologiques générales des plantes et des animaux observés avec la classe.",
      "Science",
      "Découvrir le monde du vivant, de la matière et des objets : Découvrir le monde du vivant : Découvrir les animaux et les végétaux",
      [3],
    );
    // CM1 languages: the reinforced pathway's (A1+) kept as printed.
    pin("(A1+) Repérer les marques du pluriel en s’appuyant sur la phonologie.", "English", "Compréhension de l’oral : écouter et comprendre : Suivre le fil d’une histoire simple (CO-CM1)", [9]);
    // CE1: the « » of an objective kept whole (the column edge is not cut short).
    pin(
      "Comprendre et savoir utiliser les expressions « égal à », « supérieur à », « inférieur à », « compris entre … et … ».",
      "Mathematics",
      "Nombres, calcul et résolution de problèmes : Les nombres entiers",
      [7],
    );
    // "demi" runs joined, "en -yer" left as printed.
    expect(ALL.some((s) => s.text.includes("demi-droite graduée"))).toBe(true);
    expect(ALL.some((s) => /\bdemi -|demi - /.test(s.text))).toBe(false);
    expect(ALL.some((s) => s.text.includes("les verbes en -yer, en -eler et -eter"))).toBe(true);
  });

  test("never a statement: the examples column, rubrics, end-of-year expectations, other domains, years not in force", () => {
    for (const s of ALL) {
      // The examples column always speaks of the pupil.
      expect(s.text, s.id).not.toMatch(/^(L’élève|Il |Elle |Par exemple)/);
      expect(s.text, s.id).not.toMatch(/^l’élève peut/);
    }
    const never = [
      // Right column (CP maths examples).
      "L’élève sait compter, à l’oral comme à l’écrit, à rebours, de un en un en partant de n’importe quel nombre.",
      // 5e maths automatismes and prolongements.
      "Additionner, soustraire, multiplier des nombres décimaux à une ou deux décimales.",
      "Notion de nombre premier et développements sur ce thème (existence d’un nombre infini de nombres premiers, crible d’Ératosthène, etc.).",
      // Quatrième (in force from 2027-28 only).
      "Écrire un texte d’une dizaine de lignes pour s’approprier sa lecture.",
      // CE1 science (2027-28 only).
      "Mesurer les masses des objets avec une balance, comparer et classer les masses grâce à la mesure.",
      // CM2 science (2027-28 only).
      "Mesurer le volume d’un liquide et mesurer celui d’un solide (plein non soluble) par déplacement de liquide.",
    ];
    for (const t of never) expect(byText(t), t).toHaveLength(0);
    // Nothing from the maternelle physical or artistic activities.
    expect(ALL.some((s) => /Agir, s’exprimer, comprendre/.test(s.strand))).toBe(false);
    // No rubric heading in a strand.
    for (const s of ALL) expect(s.strand, s.id).not.toMatch(/Objectifs d|Exemples de réussite|Automatismes|Connaissances et capacités attendues|^Programme d|^Annexe/);
  });

  test("ages: PS = 3 to 3e = 14; English everywhere but 6e and 5e (the 2025 collège text, not built)", () => {
    expect(FRAMEWORK_AGES["fr-prog"]).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const agesOf = (subject: string) => [...new Set(ALL.filter((s) => s.subject === subject).flatMap((s) => s.ages))].sort((a, b) => a - b);
    expect(agesOf("French")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(agesOf("Mathematics")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(agesOf("Science")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(agesOf("English")).toEqual([6, 7, 8, 9, 10, 13, 14]);
    // A shifted band would move these.
    expect(byText("Comparer les masses de différents objets.")[0]?.ages).toEqual([6]);
  });

  test("counts are pinned", () => {
    const count: Record<string, Record<number, number>> = {};
    for (const s of ALL) for (const a of s.ages) (count[s.subject] ??= {})[a] = (count[s.subject][a] ?? 0) + 1;
    // Phase 1: 1,410 (the 2024 to 2026 texts); phase 2: 440 (the 2020 texts).
    expect(ALL.length).toBe(1850);
    expect(count).toEqual({
      French: { 3: 27, 4: 37, 5: 39, 6: 59, 7: 56, 8: 52, 9: 94, 10: 83, 11: 85, 12: 83, 13: 89, 14: 89 },
      Mathematics: { 3: 17, 4: 28, 5: 35, 6: 66, 7: 65, 8: 51, 9: 129, 10: 115, 11: 101, 12: 104, 13: 70, 14: 70 },
      Science: { 3: 14, 4: 15, 5: 18, 6: 18, 7: 23, 8: 23, 9: 38, 10: 49, 11: 49, 12: 119, 13: 119, 14: 119 },
      English: { 6: 35, 7: 18, 8: 18, 9: 69, 10: 35, 13: 37, 14: 37 },
    });
  });

  test("the file carries the credit, which names the Ministry, the BO and the mention, and says the items are edited", () => {
    expect(FR.source.credit).toBe(FRAMEWORK_CREDIT["fr-prog"]);
    const c = FRAMEWORK_CREDIT["fr-prog"];
    expect(c).toContain("Ministry of National Education");
    expect(c).toContain("Bulletin officiel");
    expect(c).toContain("© www.education.gouv.fr - MEN");
    expect(c).toContain("edited");
    expect(c).toContain("n° 31 of 30 July 2020");
    expect(c).not.toMatch(DASHES);
  });
});

test.describe("France phase 2: the 2020 programmes", () => {
  /*
   * Owner, 2026-11-29: from the 2020 texts still in force in 2026-27, a
   * statement is an "Attendu de fin de cycle" or a "Compétence associée", word
   * for word; "Connaissances" (noun lists), examples, repères and commentary
   * are not statements. Each holds for every year of its cycle still on the
   * 2020 text. Cycle 4 science is SVT, physique-chimie and technologie, all
   * under Science, the strand naming which.
   */
  const pin = (text: string, subject: string, strand: string, ages: number[]) => {
    const found = byText(text);
    expect(found, text).toHaveLength(1);
    expect(found[0]).toMatchObject({ subject, strand, ages });
  };

  test("the 2020 annexes are sources", () => {
    const files = FR.source.files.filter((f) => f.includes("men2020-")).sort();
    expect(files).toEqual(["men2020-c2.pdf", "men2020-c3.pdf", "men2020-c4.pdf"].map((f) => `docs/standards/france/${f}`));
  });

  test("attendus de fin de cycle, word for word, under their topic", () => {
    // Cycle 4 maths (4e, 3e; 5e is on the 2026 text).
    pin("Utiliser le calcul littéral.", "Mathematics", "Thème A - Nombres et calculs", [13, 14]);
    // Cycle 3 science (CM2, 6e; CM1 is on the 2026 text).
    pin("Identifier un signal et une information.", "Science", "Matière, mouvement, énergie, information", [10, 11]);
    // Cycle 4 SVT (5e, 4e, 3e: no new science text for cycle 4).
    pin("Explorer et expliquer certains éléments de météorologie et de climatologie.", "Science", "SVT : La planète Terre, l’environnement et l’action humaine", [12, 13, 14]);
  });

  test("compétences associées, word for word, under their attendu", () => {
    pin("Déterminer les nombres premiers inférieurs ou égaux à 100.", "Mathematics", "Thème A - Nombres et calculs : Comprendre et utiliser les notions de divisibilité et de nombres premiers", [13, 14]);
    // A compétence wrapped over three lines of the table's left column.
    pin(
      "Mettre en œuvre des observations et des expériences pour caractériser un échantillon de matière.",
      "Science",
      "Matière, mouvement, énergie, information : Décrire les états et la constitution de la matière à l’échelle macroscopique",
      [10, 11],
    );
    pin("Caractériser les différents états de la matière (solide, liquide et gaz).", "Science", "Physique-chimie : Organisation et transformations de la matière. : Décrire la constitution et les états de la matière", [12, 13, 14]);
  });

  test("the layouts the reader had to learn, one statement each", () => {
    // Cycle 2 languages: a one-word compétence, under a heading set inside a Repères block.
    pin("Saluer.", "English", "Activités langagières : Prendre part à une conversation", [7, 8]);
    // Cycle 4 languages: an attendu under its CECRL level.
    pin("Peut comprendre des mots familiers et des expressions courantes sur lui-même, sa famille et son environnement.", "English", "Écouter et comprendre : Niveau A1", [13, 14]);
    // Cycle 4 languages: a compétence ending in ":" with its "-" parts.
    pin(
      "Comprendre des textes oraux de genres différents : message en continu sur un point d’intérêt personnel ; grandes lignes d’un débat contradictoire ; déroulement et intrigue d’un récit de fiction simple.",
      "English",
      "Écouter et comprendre",
      [13, 14],
    );
    // Cycle 4 French: a bold "-" item wrapped onto a bold line, under the row heading set above the table.
    pin("Comprendre le rôle historique et social de l’écriture.", "French", "Écriture : Exploiter les principales fonctions de l’écrit", [13, 14]);
    // Cycle 4 French: a row heading that starts where a wrapped line would, kept as a heading.
    expect(ALL.some((s) => s.strand === "Lecture et compréhension de l’écrit et de l’image : Lire des textes non littéraires, des images et des documents composites (y compris numériques)")).toBe(true);
    // Questionner le monde: a sub-heading over two lines, and its two attendus restated one above the other.
    pin("Identifier les trois états de la matière et observer des changements d’états.", "Science", "Questionner le monde du vivant, de la matière et des objets : Qu’est-ce que la matière ?", [7, 8]);
    expect(ALL.some((s) => s.strand.endsWith("Qu’est-ce que la matière ? : Identifier les trois états de la matière et observer des changements d’états ; Identifier un changement d’état de l’eau dans un phénomène de la vie quotidienne"))).toBe(true);
    // Cycle 3 science: a bold label inside the cell, set on two lines.
    pin(
      "Décrire un milieu de vie dans ses diverses composantes.",
      "Science",
      "La planète Terre. Les êtres vivants dans leur environnement : Identifier des enjeux liés à l’environnement : Répartition des êtres vivants et peuplement des milieux",
      [10, 11],
    );
  });

  test("never a statement: connaissances, examples, commentary, the other domain of Questionner le monde", () => {
    const never = [
      // Connaissances (cycle 4 maths, cycle 3 science).
      "Multiples et diviseurs.",
      "Critères de divisibilité par 2, 3, 5, 9.",
      "Diversité de la matière : métaux, minéraux, verres, plastiques, matière issue du vivant.",
      // Examples column (cycle 3 science).
      "Séparer des constituants par décantation, filtration, évaporation.",
      // Commentary under a table (cycle 4 maths).
      "Il est attendu de démontrer au moins une propriété du calcul fractionnaire en utilisant le calcul littéral et la définition du quotient.",
      // Repères de progressivité (cycle 4 languages).
      "Repérer des indices sonores simples.",
      // Terminologie utilisée (cycle 4 French).
      "Nature (ou classe grammaticale) / fonction",
      // Compétences travaillées, the box before each subject (cycle 4 French).
      "Contrôler sa compréhension, devenir un lecteur autonome.",
    ];
    // No strand carries prose from an introduction.
    for (const s of ALL) expect(s.strand, s.id).not.toMatch(/La grammaire est au service|pour s'approprier/);
    for (const t of never) expect(byText(t), t).toHaveLength(0);
    for (const s of ALL) expect(s.text, s.id).not.toMatch(/^- /);
    // Questionner l'espace et le temps is history and geography.
    expect(ALL.some((s) => /Questionner l’espace et le temps/.test(s.strand))).toBe(false);
    // Neither other subjects nor rubric headings.
    for (const s of ALL) expect(s.strand, s.id).not.toMatch(/Croisements entre enseignements|Repères de progressivité|Compétences travaillées|Histoire|Géographie|Éducation physique|Arts plastiques/);
  });

  test("cycle 4 science names its subject in the strand", () => {
    const c4sci = ALL.filter((s) => s.subject === "Science" && s.ages.includes(13));
    expect(c4sci.length).toBeGreaterThan(0);
    for (const s of c4sci) expect(s.strand, s.id).toMatch(/^(SVT|Physique-chimie|Technologie) : /);
    for (const p of ["SVT", "Physique-chimie", "Technologie"]) expect(c4sci.some((s) => s.strand.startsWith(`${p} : `)), p).toBe(true);
  });
});

test.describe("France: every statement is in its PDF", () => {
  // Read a second way: pdf.js reading order, whitespace dropped. A two-column
  // table puts the other column's text between the lines of an objective, so
  // the statement must be found as pieces in order, each within 8,000
  // characters of the one before, every piece but the last 12 characters or
  // more. Stacked fractions are
  // read apart in this order, so they are left out of the comparison; the
  // fraction statements are pinned word for word above.
  const norm = (s: string) => s.normalize("NFC").replace(DASHES, "-").replace(/[\s­]/g, "");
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
      // Only the last piece may be short: short middle pieces could stitch a
      // wrong statement together from nearby words.
      if (n < rest.length && n < 12) return rest;
      if (n === 0) return rest;
      pos = at(n) + n;
      rest = rest.slice(n);
    }
    return null;
  }
  let pages: string[] = [];
  test.beforeAll(async () => {
    // 16 PDFs (the three 2020 annexes are 64 to 138 pages): past the unit
    // default of 10 s when the whole suite runs in parallel.
    test.setTimeout(60_000);
    const { getDocumentProxy, extractText } = await import("unpdf");
    pages = [];
    for (const f of FR.source.files) {
      const pdf = await getDocumentProxy(new Uint8Array(readFileSync(f)));
      pages.push(norm((await extractText(pdf, { mergePages: true })).text as string));
    }
  });
  const comparable = (text: string) => norm(text).replace(/[0-9]+\/[0-9]+/g, "").replace("fractiona/b", "fraction");
  const inSomePdf = (text: string) => pages.some((p) => missing(comparable(text), p) === null);

  // Phase 2: small print written in by hand (FR_FIX: a superscript, a
  // subscript, ion charges), and the one statement whose parts follow "o"
  // bullets ("pour : o lire ; o dire ..."), so its parts are under 12
  // characters in this reading. Each is pinned here, word for word, instead.
  const HAND_CHECKED = [
    "Résoudre algébriquement des équations du premier degré ou s’y ramenant (équations produits), en particulier des équations du type x² = a.",
    "Relier les besoins des cellules d’une plante chlorophyllienne (CO₂, eau, sels minéraux et énergie lumineuse), les lieux de production ou de prélèvement de matière et de stockage et les systèmes de transport au sein de la plante.",
    "Associer le caractère acide ou basique à la présence d’ions H⁺ et OH⁻.",
    "Savoir utiliser les ressources de la voix, de la respiration, du regard, de la gestuelle, pour : lire ; dire de mémoire ; interpréter une scène de théâtre, un poème, etc. ; donner du relief à sa propre parole lors d’une prestation orale.",
  ];

  test("word for word", () => {
    const fractions = ALL.filter((s) => /[0-9]+\/[0-9]+/.test(s.text) && /,\s*[0-9]+\/[0-9]+,/.test(s.text));
    const bad = ALL.filter((s) => !fractions.includes(s) && !HAND_CHECKED.includes(s.text) && !inSomePdf(s.text)).map((s) => `${s.id} ${s.text}`);
    expect(bad).toEqual([]);
  });

  test("the hand-checked statements are there, each once, and nothing else needed it", () => {
    for (const t of HAND_CHECKED) expect(byText(t), t).toHaveLength(1);
    // Their text outside the hand-filled part is still in the PDF.
    expect(inSomePdf("Associer le caractère acide ou basique à la présence d’ions")).toBe(true);
    expect(inSomePdf("Résoudre algébriquement des équations du premier degré ou s’y ramenant (équations produits), en particulier des équations du type")).toBe(true);
  });

  test("a changed character is caught", () => {
    const s = byText("Comparer des quantités.")[0];
    expect(inSomePdf(s.text)).toBe(true);
    expect(inSomePdf("Comparer des quantitès.")).toBe(false);
    // A short objective cannot be stitched from nearby words ("Ajouter 8, 9,
    // 18 ..." and "... à un nombre" are both on that page).
    expect(inSomePdf("Ajouter 9 à un nombre.")).toBe(true);
    expect(inSomePdf("Ajouter 8 à un nombre.")).toBe(false);
    expect(inSomePdf("Observer et classer des matériaux selon qu’ils sont transparents, opaques à la chaleur ou translucides.")).toBe(false);
  });
});

test.describe("France: the curriculum uses it", () => {
  test("France aligns to it, permitted, from PS to 3e", () => {
    const c = getCurriculum("france")!;
    expect(c.alignment).toEqual({ frameworks: ["fr-prog"], adapted: false });
    expect(FRAMEWORK_PERMITTED["fr-prog"]).toBe(true);
    expect(alignmentMode("france")).toBe("standards");
    expect(alignmentYears(c).map((y) => y.label)).toEqual(["PS", "MS", "GS", "CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e"]);
    expect(frameworksForYear(c, "PS")).toEqual(["fr-prog"]);
    expect(frameworksForYear(c, "3e")).toEqual(["fr-prog"]);
    expect(frameworksForYear(c, "2de")).toEqual([]);
    expect(frameworksForYear(c, "Terminale")).toEqual([]);
  });

  test("the subjects each year has", () => {
    const c = getCurriculum("france")!;
    const subjects = (label: string) => [...new Set(statementsForAge([FR], c.years.find((y) => y.label === label)!.age).map((s) => s.subject))].sort();
    for (const y of ["PS", "MS", "GS"]) expect(subjects(y), y).toEqual(["French", "Mathematics", "Science"]);
    for (const y of ["CP", "CE1", "CE2", "CM1", "CM2", "4e", "3e"]) expect(subjects(y), y).toEqual(["English", "French", "Mathematics", "Science"]);
    for (const y of ["6e", "5e"]) expect(subjects(y), y).toEqual(["French", "Mathematics", "Science"]);
    // The card lists them as the data first names them: French, maths, science, English, every year.
    const order = ["French", "Mathematics", "Science", "English"];
    for (const y of c.years.filter((x) => x.age <= 14)) {
      const seen = [...new Set(statementsForAge([FR], y.age).map((s) => s.subject))];
      expect(seen, y.label).toEqual(order.filter((s) => seen.includes(s)));
    }
  });

  test("the card sends the ticked statements and names the programmes", () => {
    const picked = statementsForAge([FR], 9).filter((s) => s.subject === "Mathematics").slice(0, 2);
    const p = alignParamFor("france", true, "CM1", { subject: "", strand: "" }, picked)!;
    expect(p).toMatchObject({ countryName: "France", year: "CM1", subject: "Mathematics" });
    expect(p.curriculumName).toBe("Programmes scolaires (Éducation nationale)");
    expect(p.statements.map((s) => s.id)).toEqual(picked.map((s) => s.id));
    expect(p.statements.map((s) => s.text)).toEqual(picked.map((s) => s.text));
  });

  test("with permission off, nothing is listed or sent", () => {
    const perm = FRAMEWORK_PERMITTED as Record<string, boolean>;
    const saved = perm["fr-prog"];
    perm["fr-prog"] = false;
    try {
      expect(alignmentMode("france")).toBe("none");
      expect(alignParamFor("france", true, "CM1", { subject: "", strand: "" }, statementsForAge([FR], 9).slice(0, 1))).toBeUndefined();
    } finally {
      perm["fr-prog"] = saved;
    }
  });

  test("the card says the statements are in French and the resource follows the chosen language", () => {
    const note = FRAMEWORK_LANGUAGE_NOTE["fr-prog"]!;
    expect(note).toContain("French");
    expect(note).toContain("Ministry of National Education");
    expect(note).toContain("still written in the language you choose");
    expect(note).not.toMatch(DASHES);
  });

  test("the terms page credits it", () => {
    expect(readFileSync("app/terms/page.tsx", "utf8")).toMatch(/FRAMEWORK_CREDIT\["fr-prog"\]/);
  });
});

test.describe("France: the topic matcher and the prompt", () => {
  const cp = statementsForAge([FR], 6);
  const subjects = [...new Set(cp.map((s) => s.subject))];

  test("a typed subject picks its subject, in English or in French", () => {
    expect(matchingSubjects("Maths", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("Mathématiques", subjects)).toEqual(["Mathematics"]);
    expect(matchingSubjects("French", subjects)).toEqual(["French"]);
    expect(matchingSubjects("Français", subjects)).toEqual(["French"]);
    expect(matchingSubjects("grammaire", subjects)).toEqual(["French"]);
    expect(matchingSubjects("Science", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("Sciences et technologie", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("Questionner le monde", subjects)).toEqual(["Science"]);
    expect(matchingSubjects("English", subjects)).toEqual(["English"]);
    expect(matchingSubjects("Anglais", subjects)).toEqual(["English"]);
    expect(matchingSubjects("langues vivantes", subjects)).toEqual(["English"]);
  });

  test("elsewhere, French stays a modern language", () => {
    expect(matchingSubjects("French", ["Languages", "Mathematics"])).toEqual(["Languages"]);
    expect(matchingSubjects("Français", ["English", "Mathematics"])).toEqual([]);
  });

  test("an English topic shares no words with French statements and still gets a capped list of the subject", () => {
    const list = capCandidates(filterBySubject(statementsForAge([FR], 9), "Maths", "adding fractions"), "adding fractions");
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(MAX_CANDIDATES);
    expect(list.every((s) => s.subject === "Mathematics")).toBe(true);
  });

  test("French statements add the own-language line, known by their framework", () => {
    const s = ALL.find((x) => x.subject === "Mathematics")!;
    const block = (statements: { id?: string; text: string }[]) =>
      curriculumPromptBlock({ curriculumName: "Programmes scolaires (Éducation nationale)", subject: "Mathematics", statements }, "CM1", "worksheet", worksheetCurriculumRules("CM1"));
    expect(block([{ id: s.id, text: s.text }])).toContain("The statements above are quoted in the curriculum's own language.");
    expect(block([{ text: s.text }])).not.toContain("own language");
    expect(block([{ id: "fr-progx-1", text: s.text }])).not.toContain("own language");
  });
});
