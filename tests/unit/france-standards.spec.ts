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

// Statements per subject and age, pinned (phases 1 to 3).
const COUNT_TOTAL = 3043;
const COUNTS = {
  French: { 3: 27, 4: 37, 5: 39, 6: 59, 7: 56, 8: 52, 9: 94, 10: 83, 11: 85, 12: 83, 13: 89, 14: 89, 15: 9, 16: 12 },
  Mathematics: { 3: 17, 4: 28, 5: 35, 6: 66, 7: 65, 8: 51, 9: 129, 10: 115, 11: 101, 12: 104, 13: 70, 14: 70, 15: 61, 16: 62, 17: 52 },
  Science: { 3: 14, 4: 15, 5: 18, 6: 18, 7: 23, 8: 23, 9: 38, 10: 49, 11: 49, 12: 119, 13: 119, 14: 119, 15: 187, 16: 280, 17: 353 },
  English: { 6: 35, 7: 18, 8: 18, 9: 69, 10: 35, 11: 40, 12: 40, 13: 37, 14: 37, 15: 45, 16: 45, 17: 50 },
};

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
  // Phase 3: the lycée général, and English (2025) in 6e and 5e.
  "men2019-l1-fr.pdf": "b88b5c685ec05d44b0c22d64f491443759fc0f544fe9ad33e626fb6cc29bf65a",
  "men2019-l1-pc.pdf": "db43d342edf55e162d0153028b43287e4ece0ce81b4dc75f0730bf368b98c0f0",
  "men2019-l1-svt.pdf": "8eb0e41f95bf4aca37e6231c06109579faf6bf410d6bd2bc210574e66e2762fa",
  "men2019-l2-fr.pdf": "b54b6422d0eb2fb906e6ad6c79a2e95e6cae00e3fa113da5f7499eee4cc53ae7",
  "men2019-l2-pc.pdf": "ce6d1618110659c87b3ea33d4915295856b5724ced7997f69e34ac88f58f9e0c",
  "men2019-l2-svt.pdf": "ed2784baa49214dea462e177c23132c78866b8d5615e0dcd8cf1a9df7f49a9c5",
  "men2019-lt-es.pdf": "e127df061fa4d41dd9423eb4e00ee63584eb6aa62f86952b5730d1cdc8d1a0c6",
  "men2019-lt-maths-spe.pdf": "eb8369e7c1611e90f51491fecc5a7c2081a9c57f9c7fbb08d0414677b56ce16f",
  "men2019-lt-pc.pdf": "c07f8b2db9d22a6c2b9ab8386cf7ba323bc2c56abacb3f560dd97d02b383de18",
  "men2019-lt-svt.pdf": "d2cbd06f2e8099d9080f17f3abb5b0fc90460b86b3c11f808b99daa01f77f897",
  "men2023-l1-es.pdf": "93c1cec42600166c14634b3714f4298dbd6f5805f1fee1753f33e6631cfa616a",
  "men2025-lv-college.pdf": "2484ed439d3dc22aeba62f266f6de69f84d0ae563e64054e4bba2bb2c4735a6f",
  "men2025-lv-lycee.pdf": "eb42345a501efd6f7ace66b71b28f4a48918a7327c61da6d0fca8929008275d7",
  "men2026-l1-maths-es.pdf": "7e48c40413ca57a5dcf66230648ea69eaef55d40e620736f0c7eff7bbc82069f",
  "men2026-l1-maths-spe.pdf": "5303df0fcf6335f06d00c969a61dcd82cc3fdfd105271ae5c2ef580ff49b6c08",
  "men2026-l2-maths.pdf": "05c5403d45bfc3631fa13b5c334822de09bcd68d850d0611044045cddba270de",
};

test.describe("France: the sources", () => {
  test("the data names the 32 PDFs, and each is the copy that was read", () => {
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
      // The examples column always speaks of the pupil. (The 2025 English
      // programmes' "Ce que sait faire l'élève" paragraphs do too, by design.)
      if (s.strand.includes("Ce que sait faire l’élève")) continue;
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

  test("ages: PS = 3 to terminale = 17; French ends in première (terminale takes philosophy); English from CP", () => {
    expect(FRAMEWORK_AGES["fr-prog"]).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    const agesOf = (subject: string) => [...new Set(ALL.filter((s) => s.subject === subject).flatMap((s) => s.ages))].sort((a, b) => a - b);
    expect(agesOf("French")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(agesOf("Mathematics")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(agesOf("Science")).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(agesOf("English")).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    // A shifted band would move these.
    expect(byText("Comparer les masses de différents objets.")[0]?.ages).toEqual([6]);
  });

  test("counts are pinned", () => {
    const count: Record<string, Record<number, number>> = {};
    for (const s of ALL) for (const a of s.ages) (count[s.subject] ??= {})[a] = (count[s.subject][a] ?? 0) + 1;
    // Phase 1: 1,410 (the 2024 to 2026 texts); phase 2: 440 (the 2020
    // texts); phase 3: 1,193 (the lycée, and English in 6e and 5e).
    expect(ALL.length).toBe(COUNT_TOTAL);
    expect(count).toEqual(COUNTS);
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

test.describe("France phase 3: the lycée, and English in 6e and 5e", () => {
  /*
   * Owner, 2026-11-29: the lycée général (seconde, then the general track's
   * common courses and the maths, SVT and physique-chimie specialities) and
   * the 2025 English programmes (6e and 5e, seconde to terminale). A
   * statement is a "Capacité attendue" (maths), "Capacité" (SVT), "Capacité
   * exigible" (physique-chimie), "Savoir-faire" (enseignement scientifique) or
   * "Capacité, attitude" (terminale SVT); in English, the LVA column only
   * (each "Ce que sait faire l'élève" paragraph at the LVA level and each
   * strategy or language act, without the English examples); in French, the
   * points of "Étude de la langue" and the objets d'étude. The strand names
   * the course.
   */
  const pin = (text: string, subject: string, strand: string, ages: number[]) => {
    const found = byText(text);
    expect(found, text).toHaveLength(1);
    expect(found[0]).toMatchObject({ subject, strand, ages });
  };

  test("the lycée and English annexes are sources", () => {
    const files = FR.source.files.filter((f) => /men20(19|23|25|26)-/.test(f)).map((f) => f.replace("docs/standards/france/", ""));
    expect(files).toHaveLength(16);
    expect(files).toContain("men2025-lv-college.pdf");
    expect(files).toContain("men2026-l2-maths.pdf");
    // Terminale maths stays on the 2019 text in 2026-27 (the 2026 one starts in 2027-28).
    expect(files).toContain("men2019-lt-maths-spe.pdf");
  });

  test("maths: capacités attendues, under domain and topic, the course named", () => {
    pin("Choisir ou déterminer le type d’une variable (entier, flottant ou chaine de caractères).", "Mathematics", "Algorithmique et programmation : Variables et instructions élémentaires", [15]);
    // Parts under an item ending ":" join it.
    pin(
      "Pour une série statistique regroupée en classes : calculer la moyenne à partir de la moyenne et des effectifs de chaque classe (moyenne pondérée) ; cas particulier où la répartition est uniforme dans chaque classe (donc égale au centre de la classe) ; déterminer la classe médiane à partir des effectifs des classes ; estimation de la médiane dans le cas de répartition uniforme dans la classe médiane.",
      "Mathematics",
      "Statistiques et probabilités : Information chiffrée et statistique descriptive",
      [15],
    );
    pin(
      "Dans le cadre de l’étude d’une suite, utiliser le registre de la langue naturelle, le registre algébrique, le registre graphique, et passer de l’un à l’autre.",
      "Mathematics",
      "Spécialité mathématiques : Algèbre : Suites numériques, modèles discrets",
      [16],
    );
    pin("Utiliser un tableur pour représenter des données sous forme de tableau ou de diagramme.", "Mathematics", "Mathématiques de l’enseignement scientifique : Probabilités : Analyse de l'information chiffrée", [16]);
    // Terminale (2019): headings led by a Symbol glyph, part titles in 15 pt.
    pin(
      "Dans le cadre d’un problème de dénombrement, utiliser une représentation adaptée (ensembles, arbres, tableaux, diagrammes) et reconnaître les objets à dénombrer.",
      "Mathematics",
      "Spécialité mathématiques : Algèbre et géométrie : Combinatoire et dénombrement",
      [17],
    );
  });

  test("science: the four layouts, one statement each", () => {
    // SVT list, the centred sub-topic in the strand.
    pin(
      "Observer et analyser des images de microscopie électronique.",
      "Science",
      "SVT : La Terre, la vie et l’organisation du vivant : L’organisation fonctionnelle du vivant : L’organisme pluricellulaire, un ensemble de cellules spécialisées",
      [15],
    );
    pin(
      "Réaliser et observer des préparations au microscope de cellules eucaryotes en cours de division, colorées de manière à faire apparaître les chromosomes.",
      "Science",
      "Spécialité SVT : La Terre, la vie et l’organisation du vivant : Transmission, variation et expression du patrimoine génétique : Les divisions cellulaires des eucaryotes",
      [16],
    );
    // Physique-chimie table: a row "A)" set across the table heads the strand.
    pin(
      "Citer des exemples courants de corps purs et de mélanges homogènes et hétérogènes.",
      "Science",
      "Physique-chimie : Constitution et transformations de la matière : 1. Constitution de la matière de l’échelle macroscopique à l’échelle microscopique : A) Description et caractérisation de la matière à l’échelle macroscopique",
      [15],
    );
    // A wrapped line pushed down by a vector arrow still joins.
    pin(
      "Approcher le vecteur vitesse d'un point à l’aide du vecteur déplacement MM', où M et M’ sont les positions successives à des instants voisins séparés de Δt ; le représenter.",
      "Science",
      "Physique-chimie : Mouvement et interactions : 1. Décrire un mouvement",
      [15],
    );
    pin(
      "Justifier le choix d’un capteur de suivi temporel de l’évolution d’un système.",
      "Science",
      "Spécialité physique-chimie : Constitution et transformations de la matière : 2. Modéliser l’évolution temporelle d’un système, siège d’une transformation",
      [17],
    );
    // Enseignement scientifique: savoir-faire (8.5 pt in première).
    pin("Utiliser une représentation en trois dimensions (3D) informatisée du cristal de chlorure de sodium.", "Science", "Enseignement scientifique : 1.2 - Des édifices ordonnés : les cristaux", [16]);
    pin(
      "Mettre en évidence le rôle des différents paramètres de l’évolution climatique, en exploitant un logiciel de simulation de celle-ci, ou par la lecture de graphiques.",
      "Science",
      "Enseignement scientifique : Thème 1 : Science, climat et société : 1.3 Le climat du futur",
      [17],
    );
    // Terminale SVT: tables under headings with no header row; "- " parts joined.
    pin(
      "Questionner la notion d’espèce en s’appuyant sur les apports modernes du séquençage de l’ADN.",
      "Science",
      "Spécialité SVT : La Terre, la vie et l’organisation du vivant : L’inéluctable évolution des génomes au sein des populations",
      [17],
    );
    pin(
      "Extraire, organiser et exploiter des informations pour : appréhender la notion de phénotype étendu ; appréhender la notion d’évolution culturelle et ses liens avec celle d’évolution biologique.",
      "Science",
      "Spécialité SVT : La Terre, la vie et l’organisation du vivant : D’autres mécanismes contribuent à la diversité du vivant",
      [17],
    );
    // Greek letters set in the Symbol font are written in.
    expect(ALL.some((s) => s.text.includes("λ = c / ν et ΔE = hν"))).toBe(true);
    expect(ALL.some((s) => s.text.includes("β-thalassémie"))).toBe(true);
  });

  test("English: the LVA level and column, without examples", () => {
    pin(
      "S’appuyer sur la source et les éléments périphériques (titre, auteur, date) et sur les images pour identifier la nature du document audio ou vidéo par exemple",
      "English",
      "Compréhension de l’oral et de l’écrit : A1+ : Des stratégies",
      [11],
    );
    pin(
      "Il peut décrire brièvement des personnes ou des personnages, des lieux et des objets de son environnement familier en coordonnant des éléments simples ou en commençant à les organiser en suivant un modèle ou une trame connus.",
      "English",
      "Expression orale et écrite : Ce que sait faire l’élève (A1+)",
      [11],
    );
    // An item ending ":" stops there; its English examples are left out.
    pin("Exprimer simplement ses gouts et préférences :", "English", "Expression orale et écrite : A1+ : Des actes langagiers", [11]);
    pin("Reconnaitre des modes ou temps complexes (passif, subjonctif, etc.).", "English", "Compréhension de l’oral et de l’écrit : B1+ : Des stratégies", [15]);
    // "À l'écrit" heads its sub-bulleted strategies; seconde and première share this one.
    pin("Travailler l’étendue : mobiliser une variété de connecteurs connus à bon escient.", "English", "Expression orale et écrite : B1+ : Des stratégies : À l’écrit", [15, 16]);
    // The LVA level per year: A1+ (6e), A2 (5e), B1+ (seconde, première), B2 (terminale).
    const levels = (age: number) => [...new Set(ALL.filter((s) => s.subject === "English" && s.ages.includes(age)).map((s) => /\b(A1\+?|A2\+?|B1\+?|B2)(?=[ )]|$)/.exec(s.strand)?.[1]))];
    expect(levels(11)).toEqual(["A1+"]);
    expect(levels(12)).toEqual(["A2"]);
    expect(levels(15)).toEqual(["B1+"]);
    expect(levels(16)).toEqual(["B1+"]);
    expect(levels(17)).toEqual(["B2"]);
  });

  test("never a statement: the LVB column, LVC, examples, contenus, notions, savoirs, automatismes", () => {
    const never = [
      // LVB column and level (6e A1).
      "S’aider de l’émotion portée par la voix et des gestes pour identifier l’humeur des interlocuteurs (tristesse, joie, colère, contrition).",
      "Il peut comprendre des expressions isolées dans des histoires, des conversations et des énoncés très simples, courts et concrets à propos de sujets familiers et quotidiens, ainsi que suivre des consignes et des instructions habituelles, à condition, en compréhension de l’oral, que le débit soit lent et que l’information soit claire.",
      // English examples (a sentence; a Wingdings list under an item).
      "Harry Potter is a famous British wizard. He is eleven years old.",
      "connecteurs simples : and, or, but ;",
      // Maths contenus and automatismes.
      "Variables informatiques de type entier, booléen, flottant, chaine de caractères.",
      "Comparer deux nombres directement ou par calcul :",
      // Physique-chimie notions et contenus; enseignement scientifique savoirs; a header.
      "Espèce chimique, corps pur, mélanges d’espèces chimiques, mélanges homogènes et hétérogènes.",
      "Dans le cas des solides amorphes, l’empilement d’entités se fait sans ordre géométrique. C’est le cas du verre.",
      "Activités expérimentales support de la formation",
    ];
    for (const t of never) expect(byText(t), t).toHaveLength(0);
    for (const s of ALL.filter((x) => x.subject === "English")) {
      expect(s.strand, s.id).not.toMatch(/LVC|Outils linguistiques|Lexique|Grammaire|Phonologie/);
      // No English example sentence.
      expect(s.text, s.id).not.toMatch(/\b(the|is|you|are|my)\b/);
    }
    for (const s of ALL) {
      expect(s.strand, s.id).not.toMatch(/Notions (étudiées|abordées)|Prérequis et limites|Histoire, enjeux|Compétences travaillées|^(SVT|Spécialité SVT) : (responsable|scientifiques)/);
      expect(s.text, s.id).not.toMatch(/[-]/);
    }
  });

  test("French: the language points with their years, and the objets d'étude", () => {
    pin("Les relations au sein de la phrase complexe", "French", "Étude de la langue", [15, 16]);
    pin("L’interrogation : syntaxe, sémantique et pragmatique", "French", "Étude de la langue", [16]);
    pin("La poésie du Moyen Âge au XVIIIe siècle", "French", "Littérature : Les objets d’étude", [15]);
    pin("La poésie du XIXe siècle au XXIe siècle", "French", "Littérature : Les objets d’étude", [16]);
    // No French in terminale (philosophy instead).
    expect(ALL.some((s) => s.subject === "French" && s.ages.includes(17))).toBe(false);
    // The class tag is left off.
    for (const s of ALL.filter((x) => x.subject === "French")) expect(s.text, s.id).not.toMatch(/\(classe/);
  });

  test("lycée science and maths name their course", () => {
    const course = /^(SVT|Physique-chimie|Spécialité SVT|Spécialité physique-chimie|Enseignement scientifique) : /;
    const lycee = (x: { ages: number[] }) => x.ages.some((a) => a >= 15);
    for (const s of ALL.filter((x) => x.subject === "Science" && lycee(x))) expect(s.strand, s.id).toMatch(course);
    for (const s of ALL.filter((x) => x.subject === "Mathematics" && x.ages.some((a) => a >= 16))) expect(s.strand, s.id).toMatch(/^(Spécialité mathématiques|Mathématiques de l’enseignement scientifique) : /);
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
  // The Symbol font's Greek letters are private-use code points in pdf.js.
  const GREEK: Record<string, string> = { a: "α", b: "β", d: "δ", D: "Δ", e: "ε", g: "γ", l: "λ", m: "μ", n: "ν", p: "π", q: "θ", r: "ρ", s: "σ", t: "τ", w: "ω" };
  const norm = (s: string) =>
    s
      .normalize("NFC")
      .replace(DASHES, "-")
      .replace(/[\uf000-\uf0ff]/g, (c) => GREEK[String.fromCharCode(c.codePointAt(0)! - 0xf000)] ?? c)
      .replace(/[\s­]/g, "");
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
    // 32 PDFs (the three 2020 annexes are 64 to 138 pages): past the unit
    // default of 10 s when the whole suite runs in parallel.
    test.setTimeout(180_000);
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
    // Phase 3: pdf.js reads the prime of "MM'" before the "MM" it follows
    // (checked on the page: x 325 after x 308).
    "Approcher le vecteur vitesse d'un point à l’aide du vecteur déplacement MM', où M et M’ sont les positions successives à des instants voisins séparés de Δt ; le représenter.",
    // Phase 3: indices, exponents, subscripts and chemical formulas, read off
    // the rendered pages (FR_FIX).
    "Analyser la variation au cours du temps de certaines grandeurs telles que l’augmentation de la teneur atmosphérique en CO₂, la variation de température moyenne, des indicateurs de l’activité économique mondiale.",
    "Analyser l’impact de l’augmentation du CO₂ sur le développement de la végétation.",
    "Associer K_A et K_e aux équations de réactions correspondantes.",
    "Capacité numérique : Tracer, à l’aide d’un langage de programmation, le diagramme de distribution des espèces d’un couple acide-base de pK_A donné.",
    "Citer des solutions aqueuses d’acides et de bases courantes et les formules des espèces dissoutes associées : acide chlorhydrique (H₃O⁺(aq), Cl⁻(aq)), acide nitrique (H₃O⁺(aq), NO₃⁻(aq)), acide éthanoïque (CH₃COOH(aq)), soude ou hydroxyde de sodium (Na⁺(aq), HO⁻(aq)), ammoniac (NH₃(aq)).",
    "Comparer, le cas échéant, le résultat d’une mesure m_mes à une valeur de référence m_ref en utilisant le quotient |m_mes−m_ref|/u(m) où u(m) est l’incertitude-type associée au résultat.",
    "Comprendre et utiliser le concept de thermomètre isotopique (δ¹⁸O dans les glaces arctiques et antarctiques, δ¹⁸O dans les carbonates des sédiments océaniques) pour reconstituer indirectement des variations de températures.",
    "Dans le cas d’un fluide incompressible au repos, utiliser la relation fournie exprimant la loi fondamentale de la statique des fluides : P₂-P₁ = ρg(z₁-z₂). Tester la loi fondamentale de la statique des fluides.",
    "Déterminer, à partir de la valeur de la concentration en ion oxonium H₃O⁺, la valeur du pH de la solution et inversement.",
    "Exploiter les équations chimiques associées aux transformations d’origines géologiques pour modéliser les modifications de la concentration en CO₂ atmosphérique.",
    "Mesurer le pH de solutions d’acide chlorhydrique (H₃O⁺, Cl⁻) obtenues par dilutions successives d’un facteur 10 pour tester la relation entre le pH et la concentration en ion oxonium H₃O⁺ apporté.",
    "Mettre en relation la production de O₂ dans l’atmosphère avec des indices géologiques (oxydes de fer rubanés, stromatolithes ...).",
    "Nommer les ions : H⁺, Na⁺, K⁺, Ca²⁺, Mg²⁺, Cl⁻, F⁻ ; écrire leur formule à partir de leur nom.",
    "Recenser et organiser les informations chronologiques sur les formations magmatiques et métamorphiques, figurant sur une carte de France au 1/10⁶.",
    "Utiliser l’expression du travail W_AB(F⃗) = F⃗.AB⃗ dans le cas de forces constantes.",
    "Établir le schéma de Lewis de molécules et d’ions mono ou polyatomiques, à partir du tableau périodique : O₂, H₂, N₂, H₂O, CO₂, NH₃, CH₄, HCl, H⁺, H₃O⁺, Na⁺, NH₄⁺, Cl⁻, OH⁻, O²⁻.",
    "Associer une parabole à une expression algébrique de degré 2, pour les fonctions de la forme : 𝑥 ↦ a𝑥², 𝑥 ↦ a𝑥² + c, 𝑥 ↦ a (𝑥 - 𝑥₁) (𝑥 - 𝑥₂).",
    "Pour a réel, dérivée de la fonction t ↦ eᵃᵗ.",
    "Pour une valeur numérique strictement positive de k, représenter graphiquement les fonctions t ↦ e⁻ᵏᵗ et t ↦ eᵏᵗ.",
    "Étudier l’interaction enzyme-substrat en comparant les vitesses initiales des réactions et faisant varier soit la concentration en substrat ; soit en enzyme. Utiliser des tangentes à t₀ pour calculer la vitesse initiale.",
    "Distinguer en situation P_A(B) et P_B(A), par exemple dans des situations de type « faux positifs.",
    "Pour une fonction continue ƒ d’un intervalle dans lui-même, étudier une suite définie par une relation de récurrence uₙ₊₁ = ƒ(uₙ).",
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
  test("France aligns to it, permitted, from PS to terminale", () => {
    const c = getCurriculum("france")!;
    expect(c.alignment).toEqual({ frameworks: ["fr-prog"], adapted: false });
    expect(FRAMEWORK_PERMITTED["fr-prog"]).toBe(true);
    expect(alignmentMode("france")).toBe("standards");
    expect(alignmentYears(c).map((y) => y.label)).toEqual(["PS", "MS", "GS", "CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "2de", "1re", "Terminale"]);
    expect(frameworksForYear(c, "PS")).toEqual(["fr-prog"]);
    expect(frameworksForYear(c, "3e")).toEqual(["fr-prog"]);
    expect(frameworksForYear(c, "2de")).toEqual(["fr-prog"]);
    expect(frameworksForYear(c, "Terminale")).toEqual(["fr-prog"]);
  });

  test("the subjects each year has", () => {
    const c = getCurriculum("france")!;
    const subjects = (label: string) => [...new Set(statementsForAge([FR], c.years.find((y) => y.label === label)!.age).map((s) => s.subject))].sort();
    for (const y of ["PS", "MS", "GS"]) expect(subjects(y), y).toEqual(["French", "Mathematics", "Science"]);
    for (const y of ["CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "2de", "1re"]) expect(subjects(y), y).toEqual(["English", "French", "Mathematics", "Science"]);
    // Terminale: no French (philosophy).
    expect(subjects("Terminale")).toEqual(["English", "Mathematics", "Science"]);
    // The card lists them as the data first names them: French, maths, science, English, every year.
    const order = ["French", "Mathematics", "Science", "English"];
    for (const y of c.years) {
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

  // Live run 2026-11-29: "Physics" + "Radioactive decay and half-life" in
  // terminale got three SVT rock-dating objectives, because Science holds SVT,
  // physique-chimie and enseignement scientifique together.
  test("a typed discipline keeps its own strands inside Science: physics or chemistry is physique-chimie, biology is SVT", () => {
    const tle = statementsForAge([FR], 17);
    const heads = (typed: string, topic = "") => [...new Set(filterBySubject(tle, typed, topic).map((s) => s.strand.split(" : ")[0]))].sort();
    for (const typed of ["Physics", "Chemistry", "physique-chimie", "Physique", "chimie", "Physics and chemistry"]) expect(heads(typed), typed).toEqual(["Spécialité physique-chimie"]);
    for (const typed of ["Biology", "SVT", "Geology", "Life sciences"]) expect(heads(typed), typed).toEqual(["Spécialité SVT"]);
    for (const typed of ["Science", "Sciences", "Enseignement scientifique"]) expect(heads(typed), typed).toEqual(["Enseignement scientifique", "Spécialité SVT", "Spécialité physique-chimie"]);
    // Physics and biology together: both disciplines, nothing else.
    expect(heads("Physics and biology")).toEqual(["Spécialité SVT", "Spécialité physique-chimie"]);
    // The physique-chimie decay objective is now among the candidates.
    const list = capCandidates(filterBySubject(tle, "Physics", "Radioactive decay and half-life"), "Radioactive decay and half-life");
    expect(list.map((s) => s.text)).toContain("Exploiter la loi et une courbe de décroissance radioactive.");
    expect(list.every((s) => s.strand.startsWith("Spécialité physique-chimie"))).toBe(true);
  });

  test("the discipline narrows only by the typed subject, never by the topic, and never to nothing", () => {
    const tle = statementsForAge([FR], 17);
    const science = tle.filter((s) => s.subject === "Science");
    // A topic naming physics still picks Science, all of it.
    expect(filterBySubject(tle, "", "Physics of radioactivity")).toEqual(science);
    // CM1 science has no discipline strands: Physics keeps the whole of Science.
    const cm1 = statementsForAge([FR], 9);
    expect(filterBySubject(cm1, "Physics")).toEqual(cm1.filter((s) => s.subject === "Science"));
    // "Éducation physique" is PE, not physics; France has no PE statements.
    expect(filterBySubject(tle, "Éducation physique").length).toBe(tle.length);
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
