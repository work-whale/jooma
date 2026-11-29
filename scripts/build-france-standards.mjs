#!/usr/bin/env node
/**
 * Builds the statements the "Align to curriculum" card offers to teachers in
 * France, from the Ministry of National Education's programmes.
 *
 *   node scripts/build-france-standards.mjs [--debug=<source id>]
 *
 * Reads the fixed source copies in docs/standards/france/ and writes
 * app/lib/standards/data/fr-prog.json, plus a count report on stdout. The
 * JSON is committed; run this again only when a source changes. Never
 * hand-edit the JSON: fix this script. Sources, sha256 and decisions are in
 * docs/curricula-open-statements-build.md (France).
 *
 * Official text only (owner, 2026-11-28): a statement is the programme's own
 * French words, never a translation by Jooma. `subject` is an English label
 * (the matcher reads it); `strand` is the programme's own headings.
 *
 * Scope: phase 1 (owner, 2026-11-28), the NEW programmes (2024 to 2026), for
 * the years where each is in force in 2026-27; a statement is one learning
 * objective (Objectifs d'apprentissage), word for word, without its
 * examples. Phase 2 (2026-11-29), the 2020 programmes still in force
 * (FR2020_SOURCES). Phase 3 (2026-11-29), the lycée général and English in
 * 6e and 5e (FR_LYCEE_SOURCES).
 *
 * Licence: education.gouv.fr's legal notice says official documents,
 * "les circulaires, directives et autres documents règlementaires", are
 * freely reusable, with the source named ("© www.education.gouv.fr - MEN").
 * The programmes are annexes to ministerial orders (arrêtés).
 *
 * Two layouts, one reader:
 *   - Two columns (PS to CE2, and the CP and CM1 science and language
 *     programmes): "Objectifs d'apprentissage" left, examples right. A "-"
 *     at the left column's edge starts an objective; a sub-bullet joins it.
 *   - One column (cycle 3 and cycle 4 French and maths): one objective per
 *     line, wrapped lines closer together than the gap between objectives.
 * Context comes from the headings: a line at the page's text margin, all in
 * bold (or larger, or a year heading). Year headings ("Cours préparatoire",
 * "À partir de 4 ans ...") set the ages; other headings make the strand.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { getDocumentProxy } from "unpdf";

const DIR = "docs/standards/france";
const OUT = "app/lib/standards/data/fr-prog.json";
const arg = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? "").slice(name.length + 3);
const debug = arg("debug");
const sha1 = (s) => createHash("sha1").update(s).digest("hex");

// The en and em dash are built from their code points: the brand rule keeps
// them out of every file, this one included.
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");

export const FR_CREDIT =
  "Programmes d'enseignement of the Ministry of National Education (France), annexes to the arrêtés published in the Bulletin officiel (n° 41 of 31 October 2024, n° 16 of 17 April 2025, n° 10 of 5 March 2026, n° 12 of 19 March 2026, n° 19 of 7 May 2026 and n° 24 of 11 June 2026; and, for the years still on them, the 2020 cycle 2, 3 and 4 programmes in n° 31 of 30 July 2020; for the lycée, the 2019 programmes in special issues n° 1 of 22 January 2019 and n° 8 of 25 July 2019, n° 25 of 22 June 2023 and n° 14 of 2 April 2026; for English in 6e, 5e and the lycée, n° 22 of 29 May 2025), https://www.education.gouv.fr/programmes-scolaires-41483. The seconde and première French texts are the consolidated versions on Eduscol (Licence Ouverte 2.0). Statements are excerpts from the official French text, edited by Jooma into a list. © www.education.gouv.fr - MEN.";
const FR_LICENCE =
  "education.gouv.fr legal notice (https://www.education.gouv.fr/mentions-legales-du-site-educationgouvfr-4526, checked 2026-11-28): official documents, including regulatory documents, are freely reusable with the source named.";

/** Age of each year heading (the profile's: PS = 3 ... 5e = 12). */
const YEAR_AGE = [
  [/^À aborder avant 4 ans$/, 3],
  [/^À partir de 4 ans ou dès que/, 4],
  [/^À partir de 5 ans ou dès que/, 5],
  [/^Cours préparatoire$/, 6],
  [/^Cours élémentaire première année$/, 7],
  [/^Cours élémentaire deuxième année$/, 8],
  [/^Cours moyen première année$/, 9],
  [/^Cours moyen deuxième année$/, 10],
  [/^Sixième$/, 11],
  [/^Cinquième$/, 12],
  [/^Quatrième$/, 13],
  [/^Troisième$/, 14],
];

/**
 * The sources, and the ages each is in force for in 2026-27 (its arrêté's
 * article on entry into force). `bo` names the Bulletin officiel; `domain`,
 * where set, keeps only the part under that top heading.
 */
export const FR_SOURCES = [
  { id: "c1-lang", file: "men-c1-lang.pdf", subject: "French", ages: [3, 4, 5], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 1", strandRoot: "Langage oral et écrit" },
  { id: "c1-maths", file: "men-c1-maths.pdf", subject: "Mathematics", ages: [3, 4, 5], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 2", strandRoot: "Premiers outils mathématiques" },
  { id: "c1-full", file: "men-c1-full.pdf", subject: "Science", ages: [3, 4, 5], bo: "BO n° 19, 7-5-2026 (MENE2608627A)", domain: /^Découvrir le monde du vivant, de la matière et des objets$/ },
  { id: "c2-fr", file: "men-c2-fr.pdf", subject: "French", ages: [6, 7, 8], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 3" },
  { id: "c2-maths", file: "men-c2-maths.pdf", subject: "Mathematics", ages: [6, 7, 8], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 4" },
  { id: "c2-sci", file: "men-c2-sci.pdf", subject: "Science", ages: [6], bo: "BO n° 24, 11-6-2026 (MENE2611650A), annexe 1" },
  { id: "c2-lv", file: "men-c2-lv.pdf", subject: "English", ages: [6], bo: "BO n° 12, 19-3-2026 (MENE2602911A), annexe 1" },
  { id: "c3-fr", file: "men-c3-fr.pdf", subject: "French", ages: [9, 10, 11], bo: "BO n° 16, 17-4-2025 (MENE2504620A)" },
  { id: "c3-maths", file: "men-c3-maths.pdf", subject: "Mathematics", ages: [9, 10, 11], bo: "BO n° 16, 17-4-2025 (MENE2504620A)" },
  { id: "c3-sci", file: "men-c3-sci.pdf", subject: "Science", ages: [9], bo: "BO n° 24, 11-6-2026 (MENE2611650A), annexe 2" },
  { id: "cm-lv", file: "men-cm-lv.pdf", subject: "English", ages: [9], bo: "BO n° 12, 19-3-2026 (MENE2602911A), annexe 2" },
  { id: "c4-fr", file: "men-c4-fr.pdf", subject: "French", ages: [12], bo: "BO n° 10, 5-3-2026 (MENE2602912A), annexe 1" },
  { id: "c4-maths", file: "men-c4-maths.pdf", subject: "Mathematics", ages: [12], bo: "BO n° 10, 5-3-2026 (MENE2602912A), annexe 2" },
];

/**
 * Phase 2 (owner, 2026-11-29): the 2020 programmes (BO n° 31, 30-7-2020,
 * MENE2018714A, one annex per cycle), for the subjects and years still on
 * them in 2026-27. A statement is an "Attendu de fin de cycle" or a
 * "Compétence associée", word for word; "Connaissances" are not. `pages` is
 * the subject's part of the annex; `domain` keeps only the topics it names;
 * `prefix` starts every strand (cycle 4 science: which of the three).
 * `labelled`: the table is one column with "Connaissances" and "Compétences
 * associées" labels (cycle 4 maths), not two columns.
 */
const BO2020 = "BO n° 31, 30-7-2020 (MENE2018714A)";
// Listed by subject (French, maths, science, English): the card lists a
// year's subjects in the order the data first names them, as in phase 1.
export const FR2020_SOURCES = [
  // Cycle 4 French: "Compétences et connaissances associées", where each "-"
  // item is a compétence and its "o" sub-bullets are parts of it.
  { id: "2020-c4-fr", file: "men2020-c4.pdf", annexe: 3, pages: [11, 34], subject: "French", ages: [13, 14], dashComp: true },
  { id: "2020-c4-maths", file: "men2020-c4.pdf", annexe: 3, pages: [126, 136], subject: "Mathematics", ages: [13, 14], labelled: true },
  { id: "2020-c2-qlm", file: "men2020-c2.pdf", annexe: 1, pages: [46, 54], subject: "Science", ages: [7, 8], domain: /^Questionner le monde du vivant, de la matière et des objets$/ },
  { id: "2020-c3-sci", file: "men2020-c3.pdf", annexe: 2, pages: [77, 88], subject: "Science", ages: [10, 11] },
  { id: "2020-c4-pc", file: "men2020-c4.pdf", annexe: 3, pages: [95, 105], subject: "Science", ages: [12, 13, 14], prefix: "Physique-chimie" },
  { id: "2020-c4-svt", file: "men2020-c4.pdf", annexe: 3, pages: [106, 115], subject: "Science", ages: [12, 13, 14], prefix: "SVT" },
  { id: "2020-c4-tech", file: "men2020-c4.pdf", annexe: 3, pages: [116, 125], subject: "Science", ages: [12, 13, 14], prefix: "Technologie" },
  { id: "2020-c2-lv", file: "men2020-c2.pdf", annexe: 1, pages: [22, 26], subject: "English", ages: [7, 8] },
  { id: "2020-c3-lv", file: "men2020-c3.pdf", annexe: 2, pages: [32, 40], subject: "English", ages: [10] },
  { id: "2020-c4-lv", file: "men2020-c4.pdf", annexe: 3, pages: [35, 46], subject: "English", ages: [13, 14] },
];

/** Headings that never name a strand. */
const NOT_STRAND = /^(Annexe|Programme d|Objectifs|Exemples de réussite|Propositions de démarches|Intention|Introduction|Points de vigilance|Automatismes|Prolongements possibles|Attendus|Sommaire|Repères de progressivité|Connaissances et capacités attendues)/;

/**
 * Hand fixes, read off the rendered pages: a statement with small print in it
 * (a stacked fraction) must be listed here, as read (with each small run shown
 * as [?]) and as printed, or the build stops. Filled during the build.
 */
export const FR_FIX = new Map([
  // Phase 2 (2020 texts): a superscript, a subscript and ion charges, read
  // off the rendered pages (c4 maths p131, SVT p110, physique-chimie p98).
  ["Résoudre algébriquement des équations du premier degré ou s’y ramenant (équations produits), en particulier des équations du type x[?] = a.", "Résoudre algébriquement des équations du premier degré ou s’y ramenant (équations produits), en particulier des équations du type x² = a."],
  [
    "Relier les besoins des cellules d’une plante chlorophyllienne (CO[?], eau, sels minéraux et énergie lumineuse), les lieux de production ou de prélèvement de matière et de stockage et les systèmes de transport au sein de la plante.",
    "Relier les besoins des cellules d’une plante chlorophyllienne (CO₂, eau, sels minéraux et énergie lumineuse), les lieux de production ou de prélèvement de matière et de stockage et les systèmes de transport au sein de la plante.",
  ],
  ["Associer le caractère acide ou basique à la présence d’ions H[?] et OH[?].", "Associer le caractère acide ou basique à la présence d’ions H⁺ et OH⁻."],
  // Phase 3 (lycée), read off the rendered pages: indices, exponents and
  // subscripts. P_A(B) keeps the underscore (no subscript capital exists),
  // as do m_mes, m_ref, K_A and W_AB. In physique-chimie the Symbol glyph
  // 0x72 before "g" is the letter rho, and 0x3d is "=".
  ["Analyser la variation au cours du temps de certaines grandeurs telles que l’augmentation de la teneur atmosphérique en CO[?], la variation de température moyenne, des indicateurs de l’activité é conomique mondiale.", "Analyser la variation au cours du temps de certaines grandeurs telles que l’augmentation de la teneur atmosphérique en CO₂, la variation de température moyenne, des indicateurs de l’activité économique mondiale."],
  ["Analyser l’impact de l’augmentation du CO[?] sur le développement de la végétation.", "Analyser l’impact de l’augmentation du CO₂ sur le développement de la végétation."],
  ["Associer K[?] et K[?] aux équations de réactions correspondantes.", "Associer K_A et K_e aux équations de réactions correspondantes."],
  ["Capacité numérique : Tracer, à l’aide d’un langage de programmation, le diagramme de distribution des espèces d’un couple acide-base de pK[?] donné.", "Capacité numérique : Tracer, à l’aide d’un langage de programmation, le diagramme de distribution des espèces d’un couple acide-base de pK_A donné."],
  ["Citer des solutions aqueuses d’acides et de bases courantes et les formules des espèces dissoutes associées : acide chlorhydrique (H[?]O[?](aq), Cl[?](aq)), acide nitrique (H[?]O[?](aq), NO[?][?](aq)), acide éthanoïque (CH[?]COOH(aq)), soude ou hydroxyde de sodium (Na[?](aq), HO[?](aq)), ammoniac (NH[?](aq)).", "Citer des solutions aqueuses d’acides et de bases courantes et les formules des espèces dissoutes associées : acide chlorhydrique (H₃O⁺(aq), Cl⁻(aq)), acide nitrique (H₃O⁺(aq), NO₃⁻(aq)), acide éthanoïque (CH₃COOH(aq)), soude ou hydroxyde de sodium (Na⁺(aq), HO⁻(aq)), ammoniac (NH₃(aq))."],
  ["Comparer, le cas échéant, le résultat d’une mesure m[?] à |m[?]−m[?]| une valeur de référence m[?] en utilisant le quotient u(m) où u(m) est l’incertitude-type associée au résultat.", "Comparer, le cas échéant, le résultat d’une mesure m_mes à une valeur de référence m_ref en utilisant le quotient |m_mes−m_ref|/u(m) où u(m) est l’incertitude-type associée au résultat."],
  ["Comprendre et utiliser le concept de thermomètre isotopique (δ[?]O dans les glaces arctiques et antarctiques, δ[?]O dans les carbonates des sédiments océaniques) pour reconstituer indirectement des variations de températures.", "Comprendre et utiliser le concept de thermomètre isotopique (δ¹⁸O dans les glaces arctiques et antarctiques, δ¹⁸O dans les carbonates des sédiments océaniques) pour reconstituer indirectement des variations de températures."],
  ["Dans le cas d’un fluide incompressible au repos, utiliser la relation fournie exprimant la loi fondamentale de la statique des fluides : P[?]-P[?] = ρg(z[?]-z[?]). Tester la loi fondamentale de la statique des fluides.", "Dans le cas d’un fluide incompressible au repos, utiliser la relation fournie exprimant la loi fondamentale de la statique des fluides : P₂-P₁ = ρg(z₁-z₂). Tester la loi fondamentale de la statique des fluides."],
  ["Déterminer, à partir de la valeur de la concentration en ion oxonium H[?]O[?], la valeur du pH de la solution et inversement.", "Déterminer, à partir de la valeur de la concentration en ion oxonium H₃O⁺, la valeur du pH de la solution et inversement."],
  ["Exploiter les équations chimiques associées aux transformations d’origines géologiques pour modéliser les modifications de la concentration en CO[?] atmosphérique.", "Exploiter les équations chimiques associées aux transformations d’origines géologiques pour modéliser les modifications de la concentration en CO₂ atmosphérique."],
  ["Mesurer le pH de solutions d’acide chlorhydrique (H[?]O[?], Cl[?]) obtenues par dilutions successives d’un facteur 10 pour tester la relation entre le pH et la concentration en ion oxonium H[?]O[?] apporté.", "Mesurer le pH de solutions d’acide chlorhydrique (H₃O⁺, Cl⁻) obtenues par dilutions successives d’un facteur 10 pour tester la relation entre le pH et la concentration en ion oxonium H₃O⁺ apporté."],
  ["Mettre en relation la production de O[?] dans l’atmosphère avec des indices géologiques (oxydes de fer rubanés, stromatolithes ...).", "Mettre en relation la production de O₂ dans l’atmosphère avec des indices géologiques (oxydes de fer rubanés, stromatolithes ...)."],
  ["Nommer les ions : H[?], Na[?], K[?], Ca[?], Mg[?], Cl[?], F[?] ; écrire leur formule à partir de leur nom.", "Nommer les ions : H⁺, Na⁺, K⁺, Ca²⁺, Mg²⁺, Cl⁻, F⁻ ; écrire leur formule à partir de leur nom."],
  ["Recenser et organiser les informations chronologiques sur les formations magmatiques et métamorphiques, figurant sur une carte de France au 10[?].", "Recenser et organiser les informations chronologiques sur les formations magmatiques et métamorphiques, figurant sur une carte de France au 1/10⁶."],
  ["Utiliser l’expression du travail W[?](F)  F.AB dans le cas de forces constantes.", "Utiliser l’expression du travail W_AB(F⃗) = F⃗.AB⃗ dans le cas de forces constantes."],
  ["Établir le schéma de Lewis de molécules et d’ions mono ou polyatomiques, à partir du tableau périodique : O[?], H[?], N[?], H[?]O, CO[?], NH[?], CH[?], HCl, H[?], H[?]O[?], Na [?], NH[?], Cl [?], OH[?], O[?][?].", "Établir le schéma de Lewis de molécules et d’ions mono ou polyatomiques, à partir du tableau périodique : O₂, H₂, N₂, H₂O, CO₂, NH₃, CH₄, HCl, H⁺, H₃O⁺, Na⁺, NH₄⁺, Cl⁻, OH⁻, O²⁻."],
  ["Associer une parabole à une expression algébrique de degré 2, pour les fonctions de la forme : 𝑥 ↦ a𝑥², 𝑥 ↦ a𝑥² + c, 𝑥 ↦ a (𝑥 - 𝑥[?]) (𝑥 - 𝑥[?]).", "Associer une parabole à une expression algébrique de degré 2, pour les fonctions de la forme : 𝑥 ↦ a𝑥², 𝑥 ↦ a𝑥² + c, 𝑥 ↦ a (𝑥 - 𝑥₁) (𝑥 - 𝑥₂)."],
  ["Pour a réel, dérivée de la fonction t ↦ e[?].", "Pour a réel, dérivée de la fonction t ↦ eᵃᵗ."],
  ["Pour une valeur numérique strictement positive de k, représenter graphiquement les fonctions t ↦ e[?][?] et t ↦ e[?].", "Pour une valeur numérique strictement positive de k, représenter graphiquement les fonctions t ↦ e⁻ᵏᵗ et t ↦ eᵏᵗ."],
  ["Étudier l’interaction enzyme-substrat en comparant les vitesses initiales des réactions et faisant varier soit la concentration en substrat ; soit en enzyme. Utiliser des tangentes à t[?] pour calculer la vitesse initiale.", "Étudier l’interaction enzyme-substrat en comparant les vitesses initiales des réactions et faisant varier soit la concentration en substrat ; soit en enzyme. Utiliser des tangentes à t₀ pour calculer la vitesse initiale."],
  ["Distinguer en situation P[?](B) et P[?](A), par exemple dans des situations de type « faux positifs.", "Distinguer en situation P_A(B) et P_B(A), par exemple dans des situations de type « faux positifs."],
  ["Pour une fonction continue ƒ d’un intervalle dans lui-même, étudier une suite définie par une relation de récurrence u[?] = ƒ(u[?]).", "Pour une fonction continue ƒ d’un intervalle dans lui-même, étudier une suite définie par une relation de récurrence uₙ₊₁ = ƒ(uₙ)."],
]);

// ── Reading a page ──────────────────────────────────────────────────────────

/** Text items with position, size and style; small print kept apart. */
async function pageItems(pdf, p) {
  const page = await pdf.getPage(p);
  await page.getOperatorList(); // loads the fonts, so their real names resolve
  const tc = await page.getTextContent();
  const fontName = (id) => {
    try {
      return page.commonObjs.get(id)?.name ?? "";
    } catch {
      return "";
    }
  };
  return tc.items
    .filter((i) => i.str.trim())
    .map((i) => {
      const name = fontName(i.fontName);
      return {
        str: i.str.normalize("NFC"),
        x: i.transform[4],
        y: i.transform[5],
        w: i.width,
        h: i.height,
        bold: /Bold|Black|Heavy|Semibold/i.test(name),
        italic: /Italic|Oblique/i.test(name),
        symbol: /Symbol|Wingdings|Dingbat/i.test(name),
      };
    });
}

/** Lines, top to bottom. Small print (under 7 pt: superscripts, the parts of
 *  a stacked fraction) is attached to the nearest line as `small`. */
function toLines(items) {
  const normal = items.filter((i) => i.h >= 7).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of normal) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 1.6);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it], small: [] });
  }
  // Each small item goes to the nearest line with text close to it across
  // the page (not a line of the other column at the same height).
  for (const s of items.filter((i) => i.h < 7)) {
    let best = null;
    const near = (l) => l.items.some((it) => s.x >= it.x - 10 && s.x <= it.x + it.w + 10);
    for (const l of lines) if (near(l) && (!best || Math.abs(l.y - s.y) < Math.abs(best.y - s.y))) best = l;
    if (best && Math.abs(best.y - s.y) < 8) best.small.push(s);
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => b.y - a.y);
}

/** Small print on a line, as runs: items stacked at one x make a group. Two
 *  groups one above the other, of digits or a single letter, are a stacked
 *  fraction, written "1/2" or "a/b";
 *  a lone raised letter group is an ordinal's ending ("e", "er", "re"),
 *  written in plain; anything else is a hole [?] that FR_FIX must fill. */
let fractionsRead = 0;
function smallRuns(small, lineY) {
  const groups = [];
  for (const s of [...small].sort((a, b) => a.x - b.x)) {
    const g = groups.find((gr) => Math.abs(gr.cx - (s.x + s.w / 2)) < 2.5);
    if (g) g.items.push(s);
    else groups.push({ cx: s.x + s.w / 2, items: [s] });
  }
  return groups.map((g) => {
    const its = g.items.sort((a, b) => b.y - a.y);
    const x = Math.min(...its.map((i) => i.x));
    const w = Math.max(...its.map((i) => i.x + i.w)) - x;
    const txt = its.map((i) => i.str.trim());
    let str = "[?]";
    if (its.length === 2 && txt.every((t) => /^([0-9]+|[a-z])$/.test(t)) && its[0].y > lineY && its[1].y < lineY) {
      str = `${txt[0]}/${txt[1]}`;
      fractionsRead++;
    } else if (its.length === 1 && /^(e|er|re|es|ème|nd|nde)$/.test(txt[0]) && its[0].y > lineY) str = txt[0];
    return { str, x, w, h: its[0].h, small: true, ordinal: /^[a-zè]+$/.test(str) };
  });
}

/** One line's text from some of its items. A space goes between two runs when
 *  either has one at the join or they stand apart, never before a comma,
 *  full stop or closing bracket, nor after an opening one, nor before an
 *  ordinal ending. */
function joinRuns(items, small = [], lineY = items[0]?.y ?? 0) {
  const runs = [...items, ...smallRuns(small, lineY)].sort((a, b) => a.x - b.x);
  let out = "";
  let prev = null;
  for (const r of runs) {
    const str = r.str;
    if (prev) {
      const gap = r.x - (prev.x + prev.w);
      const tight = r.ordinal || /^[,.)\]]/.test(str.trimStart()) || /[([]$/.test(out.trimEnd());
      if (tight) out = out.replace(/\s+$/, "");
      else if (/\s$/.test(out) || /^\s/.test(str) || gap > 1.2) out = out.replace(/\s+$/, "") + " ";
    }
    out += tight0(str, prev);
    prev = r;
  }
  return out;
}
const tight0 = (str, prev) => (prev ? str : str.trimStart());

/** A hyphen split from the next word by the page ("grapho- phonémiques",
 *  "sujet- verbe") is joined. A space before a hyphen is the source's own
 *  ("les verbes en -yer", "(s - c - g)"), except after "demi", where runs
 *  are set apart ("demi -droite", "demi - droite"). The dashes the source
 *  sets as punctuation are en or em dashes, not this. */
let hyphensJoined = 0;
let dashesReplaced = 0;
function tidy(s) {
  let t = s.replace(/[\u0000-\u001f\u00ad]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/(\p{L})- (\p{L})|\b(demi) ?- ?(\p{L})/gu, (m, a, b, c, d, at) => {
    hyphensJoined++;
    if (process.env.FR_SHOW_JOINS) console.log(`joined: ${t.slice(Math.max(0, at - 25), at + 25)}`);
    return a ? `${a}-${b}` : `${c}-${d}`;
  });
  const n = (t.match(DASHES) ?? []).length;
  dashesReplaced += n;
  return n ? t.replace(DASHES, "-") : t;
}

// ── Reading a programme ─────────────────────────────────────────────────────

const yearOf = (text) => YEAR_AGE.find(([re]) => re.test(text))?.[1];
const plain = (line) => line.items.map((i) => i.str).join("").replace(/\s+/g, " ").trim();
const isHeader = (line) => /^Objectifs\s*d.\s*apprentissage/.test(plain(line)) && line.items[0].bold;

async function readSource(src, problems) {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(`${DIR}/${src.file}`)));
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) pages.push(toLines(await pageItems(pdf, p)));
  const all = pages.flatMap((lines, p) => lines.map((l) => ({ ...l, page: p + 1 })));

  // The text margin: the leftmost x that many lines start at (table text
  // can outnumber prose, but sits right of the margin).
  const starts = new Map();
  for (const l of all) {
    const x = Math.round(l.items[0].x);
    starts.set(x, (starts.get(x) ?? 0) + 1);
  }
  const margin = Math.min(...[...starts].filter(([, n]) => n >= Math.max(10, all.length * 0.03)).map(([x]) => x));
  const atMargin = (l) => Math.abs(l.items[0].x - margin) <= 1.5;
  const words = (l) => l.items.filter((i) => /[\p{L}\p{N}]/u.test(i.str));
  const isHeading = (l) => {
    if (!atMargin(l) || isHeader(l)) return false;
    const t = plain(l).replace(/^•\s*/, "");
    if (yearOf(t) !== undefined) return true;
    const w = words(l);
    if (!w.length) return false;
    if (w.every((i) => i.bold) || w.every((i) => i.h >= 10.5)) return true;
    // Italic alone heads a table only right above one ("Mélanges"); a wrapped
    // line of italic examples ("vouloir, prendre)") is not a heading.
    const k = all.indexOf(l);
    return w.every((i) => i.italic || i.bold) && k >= 0 && k + 1 < all.length && isHeader(all[k + 1]);
  };
  const size = (l) => Math.max(...words(l).map((i) => i.h)) + (words(l).every((i) => i.bold) ? 0.5 : 0) - (words(l).every((i) => i.italic && !i.bold) ? 0.25 : 0);

  const out = [];
  let age = null;
  let pastTitle = false;
  let inDomain = !src.domain;
  let stack = []; // [{ size, text }]
  let table = null; // { two, split, bulletX, textX, current, prevY, prevPage }

  const flush = () => {
    if (table?.current) {
      out.push(table.current);
      table.current = null;
    }
  };
  const endTable = () => {
    flush();
    table = null;
  };

  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    // Contents pages: before the first table, a line naming the contents is
    // harmless (the context is set again before each table).
    // The title block, before "Sommaire" on page 1, names no strand.
    if (!pastTitle) {
      if (/^Sommaire/.test(plain(l)) || l.page > 1) pastTitle = true;
      else continue;
    }
    if (isHeading(l)) {
      endTable();
      const t = tidy(joinRuns(l.items, l.small, l.y)).replace(/^•\s*/, "");
      const a = yearOf(t);
      if (a !== undefined) {
        age = a;
        continue;
      }
      if (NOT_STRAND.test(t)) continue;
      const s = size(l);
      // A heading set as two lines: the second joins the first.
      const last = stack.at(-1);
      const prevLine = all[i - 1];
      if (last && last.size === s && prevLine && prevLine.page === l.page && prevLine.y - l.y < s * 1.5 && isHeading(prevLine) && last.lineY === prevLine.y) {
        last.text = tidy(`${last.text} ${t}`);
        last.lineY = l.y;
      } else {
        stack = stack.filter((h) => h.size > s);
        stack.push({ size: s, text: t, lineY: l.y });
      }
      if (src.domain) {
        const top = stack[0]?.text ?? "";
        inDomain = src.domain.test(top);
      }
      continue;
    }
    if (isHeader(l)) {
      endTable();
      const right = l.items.filter((it) => it.bold && it.x > l.items[0].x + 100 && /\p{L}/u.test(it.str));
      table = { two: right.length > 0, split: right.length ? right[0].x : Infinity, current: null, prevY: null, prevPage: l.page };
      if (table.two) {
        // The left column ends where the right column's first bullet or text
        // starts (the header can be centred over it).
        // A run counts only where a column gap comes before it (a line that
        // starts there, or a run 6 pt or more past the one before), and only
        // at an x two or more lines share: the right column's text edge is the
        // commonest, and its bullets sit up to 12 pt left of it.
        const at = new Map();
        for (let j = i + 1; j < all.length && !isHeading(all[j]) && !isHeader(all[j]); j++) {
          const its = all[j].items;
          its.forEach((it, k) => {
            const apart = k === 0 || it.x - (its[k - 1].x + its[k - 1].w) > 6;
            // A bullet counts double: one bullet is enough to place the edge.
            if (apart && it.x > l.items[0].x + 100) at.set(Math.round(it.x), (at.get(Math.round(it.x)) ?? 0) + (it.str.trim() === "-" ? 2 : 1));
          });
        }
        const common = [...at].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (common === undefined) problems.push(`${src.id} p${l.page}: a two-column table with no right column`);
        else table.split = Math.min(...[...at].filter(([x, n]) => n >= 2 && x <= common && x >= common - 12).map(([x]) => x)) - 2;
        // Most tables start each objective with a "-"; one (CE2 data) has
        // none, and its objectives are told apart by the gap between them.
        table.bullets = false;
        for (let j = i + 1; j < all.length && !isHeading(all[j]) && !isHeader(all[j]); j++) {
          const first = all[j].items.find((it) => it.x < table.split);
          if (first?.str.trim() === "-") table.bullets = true;
        }
      }
      continue;
    }
    if (!table) continue;
    if (!inDomain || age === null || !src.ages.includes(age)) {
      if (age === null && inDomain) problems.push(`${src.id} p${l.page}: a table before any year heading`);
      continue;
    }
    const where = `${src.id} p${l.page} y${Math.round(l.y)}`;
    const strand = [src.strandRoot, ...stack.map((h) => h.text), table.label].filter(Boolean).join(" : ");

    if (table.two) {
      const left = l.items.filter((it) => it.x < table.split);
      const small = l.small.filter((it) => it.x < table.split);
      if (!left.length) continue;
      if (atMargin(l)) {
        // Prose at the margin: the table has ended.
        endTable();
        continue;
      }
      const first = left[0];
      // A row label in bold, not an objective ("En fin de période 1",
      // "Lumière", "La longueur"): it joins the strand of what follows.
      const leftWords = left.filter((it) => /[\p{L}\p{N}]/u.test(it.str));
      if (leftWords.length && leftWords.every((it) => it.bold) && first.str.trim() !== "-") {
        flush();
        table.label = tidy(joinRuns(left, small, l.y));
        continue;
      }
      if (!table.bullets) {
        const gap = table.prevPage === l.page && table.prevY !== null ? table.prevY - l.y : null;
        const text = joinRuns(left, small, l.y);
        if (!table.current || (gap === null ? /^[\p{Lu}À-Ý(]/u.test(text.trim()) : gap > first.h * 1.55)) {
          flush();
          table.current = { src, age, strand, text: tidy(text), where };
        } else table.current.text = tidy(`${table.current.text} ${text}`);
        table.prevY = l.y;
        table.prevPage = l.page;
        continue;
      }
      if (table.bulletX === undefined && first.str.trim() === "-") table.bulletX = first.x;
      if (first.str.trim() === "-" && Math.abs(first.x - table.bulletX) < 3) {
        flush();
        table.current = { src, age, strand, text: tidy(joinRuns(left.slice(1), small, l.y)), where };
      } else if (table.current) {
        const sub = first.symbol;
        const rest = sub ? left.slice(1) : left;
        table.current.text = tidy(`${table.current.text} ${joinRuns(rest, small, l.y)}`);
      } else {
        problems.push(`${where}: left-column text before any objective: ${joinRuns(left)}`);
      }
      continue;
    }

    // One column. A "-" line at the margin under an objective that ends with
    // a colon is one of its parts ("Sur une droite graduée : - lire ...").
    if (atMargin(l) && /^-/.test(plain(l)) && table.current && (/:$/.test(table.current.text) || table.current.parts)) {
      const rest = joinRuns(l.items, l.small, l.y).replace(/^-\s*/, "");
      table.current.text = tidy(`${table.current.text} ${rest}`);
      table.current.parts = true;
      table.prevY = l.y;
      table.prevPage = l.page;
      continue;
    }
    if (!atMargin(l) || l.items[0].symbol || /^[−-]\s/.test(plain(l))) {
      endTable();
      continue;
    }
    const gap = table.prevPage === l.page && table.prevY !== null ? table.prevY - l.y : null;
    const text = joinRuns(l.items, l.small, l.y);
    if (gap !== null && gap > 19) {
      endTable();
      continue;
    }
    const startsNew = !table.current || (gap === null ? /^[\p{Lu}À-Ý(]/u.test(text.trim()) : gap > l.items[0].h * 1.55);
    if (startsNew) {
      flush();
      table.current = { src, age, strand, text: tidy(text), where };
    } else {
      table.current.text = tidy(`${table.current.text} ${text}`);
    }
    table.prevY = l.y;
    table.prevPage = l.page;
  }
  endTable();
  return out;
}

// ── Reading a 2020 programme ────────────────────────────────────────────────

/** Topics with no statements (prose and cross-subject notes). */
const SKIP_TOPIC_2020 = /^(Croisements entre enseignements|Repères de progressivité)/;
/** Bold lines that are rubrics, not headings. */
const NOT_SUB_2020 = /^(Compétences travaillées|Domaines du socle|Repères de progressivité|Croisements entre enseignements|Attendus de fin de cycle|Connaissances et compétences|Exemples de situations|Ex ?emples)/;
const sansStop = (s) => s.replace(/\s*[.:]$/, "");

/**
 * One subject of a 2020 annex. Each topic (a 14 pt heading) has an
 * "Attendus de fin de cycle" list ("-" items; a bold line inside it, such as
 * a CECRL level, joins the strand), then a table of "Connaissances et
 * compétences associées":
 *   - two columns (examples right): a bold row (often across both columns)
 *     restates an attendu and heads the strand; in the left column, a "-"
 *     item is a connaissance (left out, with its indented wrapped lines); an
 *     unbulleted paragraph at the column's edge is a compétence, ending at a
 *     full stop or at the next item;
 *   - `labelled` (cycle 4 maths): one column; "Connaissances" and
 *     "Compétences associées" label lists of "-" items; only the second are
 *     statements; an unbulleted line ends a list (commentary).
 * Prose at full width ends a table.
 */
async function readSource2020(src, problems) {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(`${DIR}/${src.file}`)));
  const all = [];
  for (let p = src.pages[0]; p <= src.pages[1]; p++) for (const l of toLines(await pageItems(pdf, p))) all.push({ ...l, page: p });

  const starts = new Map();
  for (const l of all) starts.set(Math.round(l.items[0].x), (starts.get(Math.round(l.items[0].x)) ?? 0) + 1);
  // The leftmost x that many lines start at (a table's left column, a few pt
  // right of it, can outnumber the prose).
  const margin = Math.min(...[...starts].filter(([, n]) => n >= Math.max(10, all.length * 0.05)).map(([x]) => x));
  const wordsOf = (items) => items.filter((i) => /[\p{L}\p{N}]/u.test(i.str));
  const allBold = (items) => wordsOf(items).length > 0 && wordsOf(items).every((i) => i.bold);
  const height = (l) => Math.max(0, ...wordsOf(l.items).map((i) => i.h));
  const smallFor = (l, items) => l.small.filter((s) => items.some((it) => s.x >= it.x - 10 && s.x <= it.x + it.w + 10));
  const textOf = (l, items = l.items) => tidy(joinRuns(items, smallFor(l, items), l.y));
  const isDash = (items) => /^-(\s|$)/.test(items[0].str.trimStart()) && items[0].str.trim() !== "-" ? true : items[0].str.trim() === "-";
  const afterDash = (l, items) => textOf(l, items).replace(/^-\s*/, "");

  const out = [];
  let topic = null;
  let topicLine = null;
  let sub = null;
  let subLine = null;
  let skip = false;
  let inDomain = !src.domain;
  let mode = null; // "attendus" | "table" | "labelled"
  let level = null;
  let row = null;
  let row2 = null;
  let rowLine = null;
  let row2Line = null;
  let pendingRow = null;
  let pendingLine = null;
  let label = null;
  let split = Infinity;
  let leftX = null;
  let inK = false;
  let cur = null;
  let attendus = [];

  const flush = () => {
    if (cur) {
      out.push(cur);
      if (mode === "attendus") attendus.push(sansStop(cur.text));
    }
    cur = null;
  };
  const strandOf = (...extra) => [src.prefix, topic, sub, ...extra].filter(Boolean).join(" : ");
  const start = (l, text, ...extra) => {
    flush();
    cur = { src, ages: src.ages, strand: strandOf(...extra), text, where: `${src.id} p${l.page} y${Math.round(l.y)}` };
  };
  const append = (text) => {
    cur.text = tidy(`${cur.text} ${text}`);
  };
  /** A heading set on two lines joins; two attendus restated one above the
   *  other are kept apart with " ; ". */
  const joinHeading = (prev, t) => (attendus.includes(sansStop(prev)) ? `${prev} ; ${t}` : tidy(`${prev} ${t}`));

  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    const t = plain(l);
    if (/^©/.test(t) || /^\d{1,3}$/.test(t)) continue;
    const h = height(l);

    if (h >= 14.5) {
      // The subject's title; the next subject's ends the part.
      // (The first page can carry two: "Volet 3 : ..." and "Français".)
      if (topic === null) continue;
      break;
    }
    if (h >= 13.5) {
      flush();
      mode = null;
      const text = textOf(l);
      if (topicLine && all[i - 1] === topicLine && topicLine.page === l.page) topic = tidy(`${topic} ${text}`);
      else topic = text;
      topicLine = l;
      sub = null;
      row = row2 = null;
      attendus = [];
      skip = SKIP_TOPIC_2020.test(topic);
      if (src.domain) inDomain = src.domain.test(topic);
      continue;
    }
    if (skip || !inDomain || topic === null) continue;

    // Matched without spaces ("Attendus de fin de" + "cycle").
    const isAttendus = (x) => x && /^Attendusdefindecycle/.test(plain(x).replace(/\s/g, "")) && allBold(x.items);
    if (isAttendus(l)) {
      flush();
      mode = "attendus";
      level = null;
      continue;
    }
    // A bullet glyph then bold text at the margin ("• Prendre part à une
    // conversation") opens a part, whatever came before (a Repères block).
    // (A "-" is an item's dash, not a bullet: cycle 4 French sets items bold.)
    if (Math.abs(l.items[0].x - margin) < 3 && l.items.length > 1 && !/[\p{L}\p{N}]/u.test(l.items[0].str) && !/^[-−]$/.test(l.items[0].str.trim()) && allBold(l.items.slice(1))) {
      flush();
      mode = null;
      sub = textOf(l, l.items.slice(1));
      subLine = l;
      row = row2 = null;
      pendingRow = pendingLine = null;
      continue;
    }
    // "Repères de progressivité": prose and lists by level, never statements,
    // until the next list or table.
    if (/^(Repères de progressivité|Terminologie utilisée)/.test(t) && allBold(l.items)) {
      flush();
      mode = "repères";
      continue;
    }
    // A bold line or two right above "Attendus de fin de cycle" heads the
    // part, even where the table before it has not ended ("Les objets
    // techniques. Qu'est-ce que c'est ? ...").
    if (allBold(l.items) && !isAttendus(l) && (isAttendus(all[i + 1]) || (allBold(all[i + 1]?.items ?? []) && isAttendus(all[i + 2])))) {
      flush();
      mode = null;
      const text = textOf(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
      sub = subLine && all[i - 1] === subLine ? tidy(`${sub} ${text}`) : text;
      subLine = l;
      row = row2 = null;
      continue;
    }
    // Matched without spaces: the header can be split mid-word ("compé" +
    // "tences") or run into the next column ("compétencesExemples").
    if (/^(Connaissancesetcompétences?|Compétencesetconnaissances)(associées|Ex|$)/.test(t.replace(/\s/g, "")) && allBold(l.items) && !src.labelled) {
      flush();
      // The row heading right above this header: read outside a table, or as
      // the last line of the table before (cycle 4 French).
      const near = (x) => x && x.page === l.page && x.y - l.y < 40;
      row = near(pendingLine) ? pendingRow : mode === "table" && near(rowLine) ? row : null;
      mode = "table";
      row2 = null;
      pendingRow = pendingLine = null;
      rowLine = null;
      leftX = null;
      inK = false;
      // The examples column's header can sit a line above or below this one.
      // (Not a split word of this header: "compétences as" + "sociées".)
      const right = [all[i - 1], l, all[i + 1]]
        .filter((x) => x && x.page === l.page)
        .flatMap((x) => x.items.filter((it) => it.bold && it.x > margin + 150 && /^(Ex|emples|ressources|situations|d’outils|de ressources|et de ressources)/.test(it.str.trim())));
      // The examples text can start left of its header: the edge is the
      // lesser of the header and the commonest start of a run out there.
      const at = new Map();
      for (let j = i + 1; j < Math.min(all.length, i + 25) && all[j].page === l.page; j++) {
        const its = all[j].items;
        its.forEach((it, k) => {
          const apart = k === 0 || it.x - (its[k - 1].x + its[k - 1].w) > 6;
          if (apart && it.x > margin + 150) at.set(Math.round(it.x), (at.get(Math.round(it.x)) ?? 0) + 1);
        });
      }
      const common = [...at].sort((a, b) => b[1] - a[1])[0]?.[0] ?? Infinity;
      split = right.length ? Math.min(...right.map((it) => it.x), common) - 6 : Infinity;
      if (!right.length) problems.push(`${src.id} p${l.page}: a table with no examples column`);
      continue;
    }

    if (mode === "repères") continue;

    if (mode === "attendus") {
      if (isDash(l.items) && Math.abs(l.items[0].x - margin) < 3) {
        start(l, afterDash(l, l.items), level);
        continue;
      }
      // A bold line inside the list (a CECRL level) has more items under it.
      const next = all[i + 1];
      if (allBold(l.items) && !NOT_SUB_2020.test(t) && next && isDash(next.items) && Math.abs(next.items[0].x - margin) < 3) {
        flush();
        level = textOf(l).replace(/\s*:$/, "");
        continue;
      }
      if (cur && l.items[0].x > margin + 4 && !allBold(l.items)) {
        // An indented "-" item under an attendu ending in ":" is one of its
        // parts, joined without its dash (as in phase 1).
        append(isDash(l.items) ? afterDash(l, l.items) : textOf(l));
        continue;
      }
      flush();
      mode = null;
    }

    if (mode === "table") {
      const left = l.items.filter((it) => it.x < split);
      if (!left.length) continue;
      // Cycle 4 French sets compétences in bold: a bold line indented under
      // one (less than a row heading's centring) is its wrapped line.
      // (A row heading can start as far in, but runs wider than the column.)
      const wrapped = src.dashComp && cur && left[0].x > (leftX ?? margin) + 4 && left[0].x < (leftX ?? margin) + 28 && !left.some((it) => it.x + it.w > split + 8);
      if (!wrapped && !isDash(left) && (allBold(l.items) || allBold(left))) {
        // Rubric lines of the header ("associées", "ressources pour l'élève").
        const leftText = textOf(l, left);
        if (NOT_SUB_2020.test(t) || /^(associées|sociées|compétences associées)$/.test(leftText) || !wordsOf(left).length) continue;
        flush();
        inK = false;
        // A row across the table (centred, or wider than the left column)
        // restates an attendu; a bold label at the left column's edge, inside
        // the cell, heads the compétences under it.
        const lx = leftX ?? margin;
        const across = left[0].x > lx + 4 || left.some((it) => it.x + it.w > split + 8) || (rowLine && all[i - 1] === rowLine && allBold(l.items));
        if (across) {
          const text = textOf(l);
          row = rowLine && all[i - 1] === rowLine ? joinHeading(row, text) : text;
          row2 = null;
          rowLine = l;
        } else {
          const text = textOf(l, left);
          row2 = row2Line && all[i - 1] === row2Line && row2 ? tidy(`${row2} ${text}`) : text;
          row2Line = l;
        }
        continue;
      }
      if (left.some((it) => it.x + it.w > split + 8)) {
        // Prose across the page: the table has ended.
        flush();
        mode = null;
        continue;
      }
      leftX ??= left[0].x;
      if (src.dashComp) {
        // Each "-" item is a compétence; an "o" sub-bullet (small print) and
        // every indented line join the one above.
        if (isDash(left) && Math.abs(left[0].x - leftX) < 3) start(l, afterDash(l, left), row, row2);
        else if (cur) append(textOf(l, left[0].str.trim() === "o" && left[0].h < 9 ? left.slice(1) : left).replace(/^[^\p{L}\p{N}(«]+/u, ""));
        else problems.push(`${src.id} p${l.page}: text before any compétence: ${textOf(l, left)}`);
        continue;
      }
      // A "-" item under a compétence ending in ":" is one of its parts
      // ("Comprendre des textes oraux de genres différents : - message ...").
      if (isDash(left) && cur && !inK && (cur.parts || /:$/.test(cur.text))) {
        append(afterDash(l, left));
        cur.parts = true;
        continue;
      }
      if (isDash(left)) {
        flush();
        inK = true;
        continue;
      }
      if (left[0].x > leftX + 4) {
        if (inK) continue;
        if (cur) append(textOf(l, left));
        else problems.push(`${src.id} p${l.page}: an indented line before any compétence: ${textOf(l, left)}`);
        continue;
      }
      if (cur && !inK && !/[.!?]$/.test(cur.text)) append(textOf(l, left));
      else {
        inK = false;
        start(l, textOf(l, left), row, row2);
      }
      continue;
    }

    // A bold line next to another bold line at the margin, closer than a
    // heading's gap, is a line of a bold paragraph (a topic's introduction).
    const boldAtMargin = (x) => x && x.page === l.page && allBold(x.items) && Math.abs(x.items[0].x - margin) < 20 && Math.abs(x.y - l.y) < h * 1.6;
    // So is one whose sentence carries on, bold and in lower case, on the
    // next line, even over a page break.
    const next = all[i + 1];
    const carriesOn = next && allBold(next.items) && Math.abs(next.items[0].x - margin) < 20 && /^[\p{Ll}]/u.test(plain(next));
    const inBoldProse = Math.abs(l.items[0].x - margin) < 20 && (boldAtMargin(all[i - 1]) || boldAtMargin(all[i + 1]) || carriesOn);
    if (inBoldProse) continue;

    if (src.labelled && (mode === "labelled" || (mode === null && allBold(l.items)))) {
      mode = "labelled";
      if (allBold(l.items)) {
        flush();
        label = null;
        const text = textOf(l);
        if (Math.abs(l.items[0].x - margin) < 3) row2 = text;
        else {
          row = rowLine && all[i - 1] === rowLine ? joinHeading(row, text) : text;
          row2 = null;
          rowLine = l;
        }
        continue;
      }
      if (t === "Connaissances") {
        flush();
        label = "K";
        continue;
      }
      if (t === "Compétences associées") {
        flush();
        label = "C";
        continue;
      }
      if (isDash(l.items) && Math.abs(l.items[0].x - margin) < 3) {
        if (label === "C") start(l, afterDash(l, l.items), row, row2);
        else flush();
        continue;
      }
      if (cur && Math.abs(l.items[0].x - (margin + 8)) < 1.5) {
        append(textOf(l));
        continue;
      }
      flush();
      label = null;
      continue;
    }

    // Outside a list or table: a centred bold line restates an attendu right
    // above the table it heads (cycle 4 French).
    if (mode === null && allBold(l.items) && l.items[0].x > margin + 20 && !NOT_SUB_2020.test(t)) {
      const text = textOf(l);
      pendingRow = pendingLine && all[i - 1] === pendingLine ? tidy(`${pendingRow} ${text}`) : text;
      pendingLine = l;
      continue;
    }
    // Outside a list or table: a bold line at the margin heads what follows.
    // (Not a bold sentence of an introduction: "La grammaire est au service
    // de la réflexion sur la langue.")
    const subText = textOf(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
    if (mode === null && allBold(l.items) && Math.abs(l.items[0].x - margin) < 20 && !NOT_SUB_2020.test(t) && !/\.$/.test(t) && /^[\p{Lu}«(]/u.test(subText)) {
      sub = subText;
      row = row2 = null;
    }
  }
  flush();
  return out;
}

// ── Phase 3: the lycée, and English in 6e and 5e ────────────────────────────

/**
 * Phase 3 (owner, 2026-11-29). The lycée général: seconde for everyone, then
 * the general track's French (seconde and première), maths (seconde, the
 * première and terminale speciality, and the maths part of première's
 * enseignement scientifique), science (seconde SVT and physique-chimie; the
 * SVT and physique-chimie specialities; enseignement scientifique) and
 * English. English also in 6e and 5e (the 2025 collège text).
 *   - Maths and science: a statement is one "Capacité attendue" (maths), one
 *     "Capacité" (SVT), one "Capacité exigible" (physique-chimie), one
 *     "Savoir-faire" (enseignement scientifique) or, in terminale SVT, one
 *     "Capacité, attitude" (which that text calls suggestions; owner to
 *     confirm), word for word. Contenus, connaissances, savoirs,
 *     démonstrations, algorithm examples, précisions and automatismes are not.
 *   - English: the LVA column only (English since primary): each "Ce que sait
 *     faire l'élève" paragraph at the LVA level and each strategy or language
 *     act it can mobilise, without the English examples. Vocabulary and
 *     grammar lists are not statements; nor is the LVC (third language).
 *   - French (a programme of set texts, little itemised): each point of
 *     "Étude de la langue" and each objet d'étude, the class tag left off
 *     (it gives the ages).
 * `ages` is the year the text is in force for in 2026-27; `prefix` starts
 * every strand and names the course.
 */
const BO2019S1 = "BO spécial n° 1, 22-1-2019";
const BO2019S8 = "BO spécial n° 8, 25-7-2019";
export const FR_LYCEE_SOURCES = [
  { id: "l2-fr", file: "men2019-l2-fr.pdf", mode: "fr", subject: "French", ages: [15], bo: `${BO2019S1}, annexe 1 (as amended, JORF 8-10-2020; Eduscol consolidated text)`, langue: false },
  { id: "l1-fr", file: "men2019-l1-fr.pdf", mode: "fr", subject: "French", ages: [16], bo: `${BO2019S1}, annexe 2 (as amended, BO spécial n° 6, 31-7-2020 and n° 40, 22-10-2020; Eduscol consolidated text)`, langue: true },
  { id: "l2-maths", file: "men2026-l2-maths.pdf", mode: "list", subject: "Mathematics", ages: [15], bo: "BO n° 14, 2-4-2026 (MENE2602914A)" },
  { id: "l1-maths-spe", file: "men2026-l1-maths-spe.pdf", mode: "list", subject: "Mathematics", ages: [16], bo: "BO n° 14, 2-4-2026 (MENE2602917A)", prefix: "Spécialité mathématiques" },
  { id: "l1-maths-es", file: "men2026-l1-maths-es.pdf", mode: "list", subject: "Mathematics", ages: [16], bo: "BO n° 14, 2-4-2026 (MENE2602916A)", prefix: "Mathématiques de l’enseignement scientifique" },
  { id: "lt-maths-spe", file: "men2019-lt-maths-spe.pdf", mode: "list", subject: "Mathematics", ages: [17], bo: `${BO2019S8} (MENE1921246A)`, prefix: "Spécialité mathématiques" },
  { id: "l2-svt", file: "men2019-l2-svt.pdf", mode: "list", subject: "Science", ages: [15], bo: BO2019S1, prefix: "SVT" },
  { id: "l2-pc", file: "men2019-l2-pc.pdf", mode: "cols", subject: "Science", ages: [15], bo: BO2019S1, prefix: "Physique-chimie", header: /^Capacités exigibles/ },
  { id: "l1-es", file: "men2023-l1-es.pdf", mode: "cols", subject: "Science", ages: [16], bo: "BO n° 25, 22-6-2023", prefix: "Enseignement scientifique", header: /^Savoir-faire/ },
  { id: "l1-svt", file: "men2019-l1-svt.pdf", mode: "list", subject: "Science", ages: [16], bo: BO2019S1, prefix: "Spécialité SVT" },
  { id: "l1-pc", file: "men2019-l1-pc.pdf", mode: "cols", subject: "Science", ages: [16], bo: BO2019S1, prefix: "Spécialité physique-chimie", header: /^Capacités exigibles/ },
  { id: "lt-es", file: "men2019-lt-es.pdf", mode: "cols", subject: "Science", ages: [17], bo: `${BO2019S8} (MENE1921241A)`, prefix: "Enseignement scientifique", header: /^Savoir-faire/ },
  { id: "lt-svt", file: "men2019-lt-svt.pdf", mode: "cols", subject: "Science", ages: [17], bo: `${BO2019S8} (MENE1921252A)`, prefix: "Spécialité SVT", header: /^Capacités, attitudes/, boldRows: true },
  { id: "lt-pc", file: "men2019-lt-pc.pdf", mode: "cols", subject: "Science", ages: [17], bo: `${BO2019S8} (MENE1921249A)`, prefix: "Spécialité physique-chimie", header: /^Capacités exigibles/ },
  // English, 2025 (BO n° 22, 29-5-2025, MENE2504621A): 6e and seconde from
  // 2025-26, 5e, première and terminale from 2026-27 (4e 2027, 3e 2028).
  { id: "lv-college", file: "men2025-lv-college.pdf", mode: "en", subject: "English", bo: "BO n° 22, 29-5-2025 (MENE2504621A), annexe 3", years: { sixième: [11, "A1+"], cinquième: [12, "A2"] } },
  { id: "lv-lycee", file: "men2025-lv-lycee.pdf", mode: "en", subject: "English", bo: "BO n° 22, 29-5-2025 (MENE2504621A), annexe 4", years: { seconde: [15, "B1+"], première: [16, "B1+"], terminale: [17, "B2"] } },
];

/** Labels inside a maths or SVT topic. Only the capacités are statements. */
const LYCEE_LABEL = /^(Contenus|Capacités attendues|Capacités|Démonstrations?|Exemples? d.algorithmes?|Approfondissements? possibles?|Connaissances|Précisions|Notions fondamentales|Objectifs|Commentaires?|Histoire des mathématiques|Automatismes|Notions et contenus)\b/;
const LYCEE_KEEP = /^(Capacités attendues|Capacités)$/;
const BULLET = /^[−\-••▪]/;

async function readLines(src) {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(`${DIR}/${src.file}`)));
  const all = [];
  for (let p = 1; p <= pdf.numPages; p++) for (const l of toLines(await pageItems(pdf, p))) all.push({ ...l, page: p });
  return all.filter((l) => {
    const t = plain(l);
    return !/^©/.test(t) && !/^\d{1,3}$/.test(t) && !/^(Bulletin officiel|Français, enseignement commun|Programme de .* (seconde|première|terminale)\s*$)/.test(t);
  });
}

function lineKit(all) {
  const starts = new Map();
  for (const l of all) starts.set(Math.round(l.items[0].x), (starts.get(Math.round(l.items[0].x)) ?? 0) + 1);
  const margin = Math.min(...[...starts].filter(([, n]) => n >= Math.max(10, all.length * 0.05)).map(([x]) => x));
  const wordsOf = (items) => items.filter((i) => /[\p{L}\p{N}]/u.test(i.str));
  const allBold = (items) => wordsOf(items).length > 0 && wordsOf(items).every((i) => i.bold);
  const height = (l) => Math.max(0, ...wordsOf(l.items).map((i) => i.h));
  const smallFor = (l, items) => l.small.filter((s) => items.some((it) => s.x >= it.x - 10 && s.x <= it.x + it.w + 10));
  const textOf = (l, items = l.items) => tidy(joinRuns(items, smallFor(l, items), l.y));
  const isBullet = (items) => BULLET.test(items[0].str.trimStart());
  const afterBullet = (l, items = l.items) => textOf(l, items).replace(/^[−\-••▪]\s*/, "");
  return { margin, wordsOf, allBold, height, textOf, isBullet, afterBullet };
}

/**
 * Maths and SVT in seconde and première: a topic heading (bold, at the
 * margin), its labels ("Contenus", "Capacités attendues" ...) and, under the
 * capacités label, bulleted items whose wrapped lines are indented. A bold
 * heading with no label before the next one is a domain heading, set before
 * the topic in the strand. In SVT a centred line right above "Connaissances"
 * names the sub-topic.
 */
function readList(src, all) {
  const { margin, allBold, height, textOf, isBullet, afterBullet } = lineKit(all);
  const bare = (l) => plain(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
  const isLabel = (l) => LYCEE_LABEL.test(bare(l)) && (bare(l).length < 40 || /^(Précisions|Notions fondamentales|Objectifs|Commentaires?)\s*:/.test(bare(l)));
  const isHeading = (l) => allBold(l.items) && Math.abs(l.items[0].x - margin) < 6 && height(l) >= 9.5 && height(l) < 14 && !isLabel(l);
  // The programme proper starts at its title ("Programme", "Thématiques
  // étudiées"), after the preamble and its table of competences.
  const programmeAt = all.findIndex((l, i) => i > 5 && /^(Programme|Thématiques étudiées)$/.test(plain(l)) && height(l) >= 11);
  const out = [];
  let domain = null;
  let topic = null;
  let centre = null;
  let keep = false;
  let cur = null;
  let bulletX = null;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  for (let i = Math.max(0, programmeAt); i < all.length; i++) {
    const l = all[i];
    const t = plain(l);
    if (height(l) >= 14) {
      // A part title (terminale: "Algèbre et géométrie", "Analyse" ...).
      flush();
      keep = false;
      domain = /^(Programme|Thématiques étudiées)$/.test(t) ? null : textOf(l);
      topic = centre = null;
      continue;
    }
    if (isHeading(l)) {
      flush();
      keep = false;
      // A heading set on two lines joins.
      const prev = all[i - 1];
      const text = textOf(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
      const joined = prev && isHeading(prev) && prev.page === l.page && prev.y - l.y < height(l) * 1.6;
      let next = i + 1;
      let isTopic = false;
      while (next < all.length && !isHeading(all[next])) {
        if (/^(Contenus|Capacités attendues|Capacités|Connaissances)$/.test(plain(all[next]))) isTopic = true;
        next++;
      }
      if (joined) {
        if (topic !== null) topic = tidy(`${topic} ${text}`);
        else domain = tidy(`${domain} ${text}`);
      } else if (isTopic) topic = text;
      else {
        domain = text;
        topic = null;
      }
      centre = null;
      continue;
    }
    if (isLabel(l)) {
      flush();
      keep = LYCEE_KEEP.test(t);
      bulletX = null;
      continue;
    }
    // A bold line ends a list (a sub-topic heading follows it).
    if (keep && allBold(l.items) && !isBullet(l.items)) {
      flush();
      keep = false;
    }
    // SVT: a centred title right above "Connaissances".
    // (Set on two lines, it joins.) A bold line just right of the margin is
    // a sub-topic too ("Les zones de subduction").
    if (!keep && l.items[0].x > margin + 40 && all[i + 1] && /^Connaissances$/.test(plain(all[i + 1]))) {
      const prev = all[i - 1];
      const twoLines = prev && prev.page === l.page && prev.items[0].x > margin + 15 && prev.y - l.y < height(l) * 1.6 && !/[.:]$/.test(plain(prev));
      centre = twoLines ? tidy(`${textOf(prev)} ${textOf(l)}`) : textOf(l);
      continue;
    }
    if (!keep && allBold(l.items) && l.items[0].x > margin + 6 && l.items[0].x < margin + 40 && !isLabel(l)) {
      centre = textOf(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
      continue;
    }
    if (!keep) continue;
    if (isBullet(l.items)) {
      // A part of an item ending in ":" (lower case, often a second-level
      // bullet) joins it.
      const part = afterBullet(l);
      if (cur && (cur.parts || /:$/.test(cur.text)) && /^[\p{Ll}]/u.test(part)) {
        cur.text = tidy(`${cur.text} ${part}`);
        cur.parts = true;
        continue;
      }
      flush();
      bulletX ??= l.items[0].x;
      const strand = [src.prefix, domain, topic, centre].filter(Boolean).join(" : ");
      cur = { strand, text: afterBullet(l), where: `${src.id} p${l.page} y${Math.round(l.y)}` };
      continue;
    }
    if (cur && bulletX !== null && l.items[0].x > bulletX + 2) {
      cur.text = tidy(`${cur.text} ${textOf(l)}`);
      continue;
    }
    // Unbulleted text at the margin ends the list.
    flush();
    keep = false;
  }
  flush();
  return out.map((s) => ({ ...s, ages: src.ages }));
}

/**
 * Physique-chimie, enseignement scientifique and terminale SVT: tables whose
 * right-hand column (the header `src.header`) holds the statements, one
 * paragraph each, set apart by a wider gap than a wrapped line (a line that
 * carries on a sentence in lower case joins it whatever the gap). Prose
 * across the page ends a table. Headings (on lines with no right-hand text):
 *   - theme: a 14 pt line ("Constitution et transformations de la matière"),
 *     or "Thème 1: ..." (enseignement scientifique);
 *   - sub: a numbered bold line ("1.Décrire un mouvement", "1.2 — ...");
 *     in terminale SVT (`boldRows`) also a bold line at the margin;
 *   - row: "A) ..." across the table; in terminale SVT a bold line just
 *     right of the margin, inside the left column.
 * Boxes that are not the programme proper ("Notions abordées en seconde",
 * "Prérequis et limites", "Histoire, enjeux et débats") are skipped.
 */
const COLS_SKIP = /^(Notions (étudiées|abordées)|Prérequis et limites|Histoire, enjeux|Pistes de mise en œuvre|Repères pour|Compétences|Une place|Un usage|Objectifs|Contenus disciplinaires|Thématiques étudiées|Préambule|Annexe|Programme d|Enseignement de spécialité)/;
function readCols(src, all) {
  const { margin, allBold, height, textOf } = lineKit(all);
  const out = [];
  let theme = null;
  let sub = null;
  let row = null;
  let col = null;
  let cur = null;
  let last = null;
  let lastHead = null;
  let lastCol = null;
  let arrow = false;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  const strip = (x) => x.replace(/^(\d+(?:\.\d+)?)\.?\s*(?=\p{L})/u, (m, n) => `${n}. `).replace(/^(\d+\.\d+)\. /, "$1 ");
  /** What a line with no right-hand text heads, if anything. */
  const kind = (l, items) => {
    const t = plain({ items });
    const h = height({ items });
    if (h >= 13.5 && h < 15.5 && !COLS_SKIP.test(t)) return "theme";
    if (!allBold(items)) return /^[A-Z]\)\s?/.test(t) ? "row" : null;
    if (COLS_SKIP.test(t) || src.header.test(t) || /^(Notions et contenus|Activités expérimentales|Savoirs|Connaissances)/.test(t)) return "skip";
    if (/^Thème\s*\d/.test(t)) return "theme";
    if (/^\d+(\.\d+)?\s?[.—\-]?\s?\p{L}/u.test(t) && items[0].x < margin + 10) return "sub";
    if (src.boldRows && Math.abs(items[0].x - margin) < 2) return "sub";
    if (src.boldRows && items[0].x >= margin + 2 && items[0].x < margin + 20) return "row";
    return null;
  };
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    const t = plain(l);
    const headerItem = l.items.find((it) => src.header.test(it.str.trim()));
    // (The 2023 première text sets its header in regular type.)
    if (headerItem && (allBold([headerItem]) || /^Savoirs/.test(t))) {
      flush();
      // The column starts at the commonest run start between the left column
      // and the header, in the lines that follow.
      const at = new Map();
      for (let j = i + 1; j < Math.min(all.length, i + 30); j++) {
        all[j].items.forEach((it, k, its) => {
          const apart = k === 0 || it.x - (its[k - 1].x + its[k - 1].w) > 3;
          if (apart && it.x > margin + 100 && it.x <= headerItem.x + 2) at.set(Math.round(it.x), (at.get(Math.round(it.x)) ?? 0) + 1);
        });
      }
      col = [...at].sort((a, b) => b[1] - a[1])[0]?.[0] ?? headerItem.x;
      lastCol = col;
      row = null;
      last = null;
      continue;
    }
    // A heading or row across the table is read before anything else: it can
    // run past the column edge without ending the table.
    const whole = kind(l, l.items);
    const right = col === null || (whole && whole !== "skip") ? [] : l.items.filter((it) => it.x >= col - 3);
    const left = col === null || (whole && whole !== "skip") ? l.items : l.items.filter((it) => it.x < col - 3);
    // Prose across the page: one run from the left past the column edge.
    if (col !== null && !whole && left.some((it) => it.x + it.w > col + 12)) {
      flush();
      col = null;
    }
    if (!right.length || col === null) {
      const k = whole ?? kind(l, left);
      if (k && k !== "skip") {
        if (!cur || /[.!?]$/.test(cur.text)) flush();
        const text = strip(textOf(l, whole ? l.items : left)).replace(/^[^\p{L}\p{N}(«]+/u, "");
        const joins = lastHead && lastHead.k === k && lastHead.l.page === l.page && lastHead.l.y - l.y < height(l) * 1.6;
        if (k === "theme") {
          theme = joins ? tidy(`${theme} ${text}`) : text;
          sub = row = null;
        } else if (k === "sub") {
          sub = joins ? tidy(`${sub} ${text}`) : text;
          row = null;
        } else row = joins ? tidy(`${row} ${text}`) : text;
        lastHead = { k, l };
        last = null;
        // Terminale SVT starts a table under a heading without repeating its
        // header row: the column edge is the last one.
        if (src.boldRows && col === null && k !== "theme") col = lastCol;
        // Elsewhere a theme or sub-theme heading ends the table (its
        // introduction follows at full width; the next table has a header).
        // A sub-theme heading inside a table keeps it; one followed by its
        // own table (a header before the next heading) ends it.
        if (!src.boldRows && k === "theme") col = null;
        if (!src.boldRows && k === "sub") {
          for (let j = i + 1; j < all.length; j++) {
            const kj = kind(all[j], all[j].items);
            if (kj === "sub" || kj === "theme") break;
            if (all[j].items.some((it) => src.header.test(it.str.trim()))) {
              col = null;
              break;
            }
          }
        }
      }
      continue;
    }
    if (/^Activités expérimentales support/.test(textOf(l, right))) continue;
    // Terminale SVT: a row heading in the left column, beside the right
    // column's text (a heading set on two lines, the second beside text).
    if (src.boldRows && left.length && allBold(left)) {
      const k = kind(l, left);
      if (k === "row" || k === "sub") {
        const htext = textOf(l, left);
        const joins = lastHead && lastHead.k === k && lastHead.l.page === l.page && lastHead.l.y - l.y < height(l) * 1.6;
        if (k === "sub") sub = joins ? tidy(`${sub} ${htext}`) : htext;
        else row = joins ? tidy(`${row} ${htext}`) : htext;
        // (A statement whose sentence carries on past the heading is kept.)
        if (cur && !joins && /[.!?]$/.test(cur.text)) flush();
        lastHead = { k, l };
      }
    }
    const text = textOf(l, right);
    // A cross-reference ("↔ Grandeurs et mesures.") and its wrapped lines.
    if (/^↔/.test(text) || (arrow && /^[\p{Ll}(]/u.test(text)) || !/[\p{L}\p{N}]/u.test(text)) {
      flush();
      arrow = /^↔/.test(text) || (arrow && /^[\p{Ll}(]/u.test(text));
      last = null;
      continue;
    }
    arrow = false;
    const gap = last && last.page === l.page ? last.y - l.y : Infinity;
    // (8.5 pt text is set 12 pt apart.)
    const lineGap = Math.max(height(l) * 1.3, 12.5);
    if (cur && /^[-−]\s/.test(text) && (cur.parts || /:$/.test(cur.text))) {
      cur.text = tidy(`${cur.text} ${text.replace(/^[-−]\s*/, "")}`);
      cur.parts = true;
      last = l;
      continue;
    }
    const open = cur && !/[.!?]$/.test(cur.text);
    if (cur && gap <= lineGap && !(cur.text.endsWith(".") && /^[\p{Lu}]/u.test(text) && gap > height(l) * 1.2)) cur.text = tidy(`${cur.text} ${text}`);
    // A sentence carried on in lower case (or after a comma) joins, however
    // far down the column: the left column can run longer.
    else if (open && (/^[\p{Ll}(]/u.test(text) || /,$/.test(cur.text))) cur.text = tidy(`${cur.text} ${text}`);
    else if (open && gap === Infinity) cur.text = tidy(`${cur.text} ${text}`);
    else {
      flush();
      cur = { strand: [src.prefix, theme, sub, row].filter(Boolean).join(" : "), text, where: `${src.id} p${l.page} y${Math.round(l.y)}` };
    }
    last = l;
  }
  flush();
  return out.map((s) => ({ ...s, ages: src.ages }));
}

/**
 * English (2025): per year ("Classe de sixième" ...), the parts for LVA and
 * LVB (not LVC); in each activity, the "Ce que sait faire l'élève" paragraph
 * at the LVA level, then two columns of items (LVB left, LVA right; the
 * right one is kept). An item is a "-" line and its wrapped lines, up to the
 * line ending in ".", ":" or ";"; what follows it (English examples, "Autres
 * exemples") is left out. "Outils linguistiques" ends a year's part.
 */
function readEnglish(src, all, problems) {
  const { margin, allBold, height, textOf } = lineKit(all);
  const out = [];
  let year = null;
  let lvc = true;
  let activity = null;
  let section = null; // "can" | "items"
  let levelLabel = null;
  let group = null;
  let subgroup = null;
  let split = null;
  let single = false;
  let cur = null;
  let open = false;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
    open = false;
  };
  const strandOf = (...x) => [activity, ...x].filter(Boolean).join(" : ");
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    const t = plain(l);
    const h = height(l);
    const ym = /^Classe (?:de )?(sixième|cinquième|quatrième|troisième|seconde|première|terminale)$/.exec(t.replace(/\s+/g, " "));
    if (ym && h >= 13) {
      flush();
      year = src.years[ym[1]] ?? null;
      lvc = false;
      activity = section = null;
      continue;
    }
    if (!year) continue;
    if (/^Repères linguistiques/.test(t) && allBold(l.items)) {
      flush();
      lvc = /LVC/.test(t) && !/LVA/.test(t);
      activity = section = null;
      continue;
    }
    if (/^(Outils linguistiques|Repères culturels)/.test(t) && allBold(l.items)) {
      flush();
      activity = section = null;
      if (/^Outils/.test(t)) lvc = true; // nothing until the next part
      continue;
    }
    if (lvc) continue;
    if (/^Activités langagières/.test(t)) continue;
    if (allBold(l.items) && h >= 9.5 && Math.abs(l.items[0].x - margin) < 6 && /^(Compréhension|Expression|Interaction|Réception|Production|Médiation)/.test(t)) {
      flush();
      activity = textOf(l);
      section = null;
      continue;
    }
    if (!activity) continue;
    if (/^Ce que sait faire l.élève/.test(t)) {
      flush();
      section = "can";
      levelLabel = null;
      continue;
    }
    if (/^Ce que l.élève peut mobiliser/.test(t)) {
      flush();
      section = "pre";
      group = null;
      split = null;
      continue;
    }
    if (section === "can") {
      // A level label alone on its line (bold): "A1+", "B1+".
      if (/^(A1|A2|B1|B2|C1)\+?$/.test(t)) {
        flush();
        levelLabel = t;
        continue;
      }
      if (levelLabel !== year[1]) continue;
      if (Math.abs(l.items[0].x - margin) > 6) continue;
      const text = textOf(l);
      // A paragraph starts with "Il peut" (or "S'agissant ..."); its wrapped
      // lines follow.
      if (cur && !/^(Il peut|S’agissant|Il est capable)/.test(text)) cur.text = tidy(`${cur.text} ${text}`);
      else {
        flush();
        cur = { strand: strandOf(`Ce que sait faire l’élève (${levelLabel})`), text, where: `${src.id} p${l.page} y${Math.round(l.y)}`, ages: [year[0]] };
      }
      continue;
    }
    if (section === "pre" || section === "items") {
      // The columns' level labels ("A1 | A1+"): the right one is LVA.
      const labels = l.items.filter((it) => /^(A1|A2|B1|B2|C1)\+?$/.test(it.str.trim()));
      if (labels.length && labels.length === wordsOf2(l.items).length) {
        flush();
        section = "items";
        if (labels.length >= 2) {
          split = (labels[0].x + labels[0].w + labels[labels.length - 1].x) / 2;
          single = false;
          if (labels[labels.length - 1].str.trim() !== year[1]) problems.push(`${src.id} p${l.page}: right column is ${labels[labels.length - 1].str.trim()}, expected ${year[1]}`);
        } else {
          single = true;
          split = null;
          if (labels[0].str.trim() !== year[1]) section = "skip";
        }
        continue;
      }
      if (section !== "items") continue;
      // (A right-hand item's dash can sit a few points left of the split.)
      const right = single ? l.items : l.items.filter((it, k, its) => it.x >= split || (/^[-−]$/.test(it.str.trim()) && it.x >= split - 15 && its[k + 1]?.x >= split - 2));
      if (!right.length) continue;
      const rt = textOf(l, right);
      // A group heading in the column ("Des stratégies", "Des actes langagiers").
      if (!(cur && open) && allBold(right) && /^(Des? |Stratégies|Actes langagiers)/.test(rt) && rt.length < 60) {
        flush();
        subgroup = null;
        group = rt.replace(/\s*:$/, "");
        continue;
      }
      if (/^[-−]\s?/.test(rt)) {
        flush();
        subgroup = null;
        cur = { strand: strandOf(year[1], group), text: rt.replace(/^[-−]\s*/, ""), where: `${src.id} p${l.page} y${Math.round(l.y)}`, ages: [year[0]] };
        open = !/[.:;]$/.test(cur.text);
        continue;
      }
      // A Wingdings sub-bullet: "- À l'écrit" (no full stop) heads the
      // strategies under it, each its own statement.
      // (Elsewhere these bullets list examples under an item ending ":";
      // they are left out with the other examples.)
      if (/^[-]/.test(rt)) {
        if (cur && !subgroup && cur.text.length < 30 && !/[.:;]$/.test(cur.text)) {
          subgroup = cur.text;
          cur = null;
        }
        if (!subgroup) continue;
        flush();
        cur = { strand: strandOf(year[1], group, subgroup), text: rt.replace(/^[-]\s*/, ""), where: `${src.id} p${l.page} y${Math.round(l.y)}`, ages: [year[0]] };
        open = !/[.:;]$/.test(cur.text);
        continue;
      }
      if (cur && open) {
        cur.text = tidy(`${cur.text} ${rt}`);
        open = !/[.:;]$/.test(cur.text);
        continue;
      }
      // An example under an item: left out.
      continue;
    }
  }
  flush();
  return out;
}
const wordsOf2 = (items) => items.filter((i) => /[\p{L}\p{N}]/u.test(i.str));

/**
 * French (2019, as amended): the "Étude de la langue" points (bold, after a
 * bullet glyph, ending with their class tag; read from the première text,
 * which holds the shared part as amended) and the four objets d'étude of the
 * year (bold headings under "Les objets d'étude").
 */
function readFrench(src, all) {
  const { margin, allBold, textOf } = lineKit(all);
  const out = [];
  let inLangue = false;
  let inObjets = false;
  let pending = null;
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    const t = plain(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
    if (/^II – Étude de la langue : objets d’étude$/.test(t.replace(DASHES, "–"))) inLangue = src.langue;
    if (/^III – Étude de la langue/.test(t.replace(DASHES, "–"))) inLangue = false;
    if (/^Les objets d’étude$/.test(t) && allBold(l.items)) inObjets = true;
    if (/^III – Remédiation/.test(t.replace(DASHES, "–"))) inObjets = false;
    if (!allBold(l.items) || l.items[0].x < margin + 6) {
      pending = null;
      continue;
    }
    const text = textOf(l).replace(/^[^\p{L}\p{N}(«]+/u, "");
    if (inLangue) {
      const joined = pending ? tidy(`${pending.text} ${text}`) : text;
      const tag = /\s*\((dès la classe de seconde|classe de seconde|classe de première|classes de seconde et première)\)$/.exec(joined);
      if (!tag) {
        pending = { text: joined, l: pending?.l ?? l };
        continue;
      }
      const ages = /première$/.test(tag[1]) && !/seconde/.test(tag[1]) ? [16] : [15, 16];
      out.push({ strand: "Étude de la langue", text: joined.slice(0, tag.index), where: `${src.id} p${(pending?.l ?? l).page}`, ages });
      pending = null;
      continue;
    }
    if (inObjets && /siècle$/.test(text)) out.push({ strand: "Littérature : Les objets d’étude", text, where: `${src.id} p${l.page}`, ages: src.ages });
  }
  return out;
}

/** The Symbol font's Greek letters come through as private-use code points
 *  (0xf000 plus the Latin letter in its place). Any other private-use glyph
 *  stops the build. */
const SYMBOL_GREEK = { a: "α", b: "β", d: "δ", D: "Δ", e: "ε", g: "γ", l: "λ", m: "μ", n: "ν", p: "π", q: "θ", r: "ρ", s: "σ", t: "τ", w: "ω" };
function greek(s) {
  const text = s.text.replace(/[-]/g, (c) => SYMBOL_GREEK[String.fromCharCode(c.codePointAt(0) - 0xf000)] ?? c);
  return { ...s, text };
}

async function readLycee(src, problems) {
  const all = await readLines(src);
  const read = src.mode === "list" ? readList : src.mode === "cols" ? readCols : src.mode === "en" ? readEnglish : readFrench;
  return read(src, all, problems).map((s) => greek(s));
}

// ── Building ────────────────────────────────────────────────────────────────

function fillHoles(text, where, problems) {
  if (!text.includes("[?]")) return text;
  const fix = FR_FIX.get(text);
  if (fix) return fix;
  problems.push(`${where}: small print to fill by hand (add to FR_FIX): ${text}`);
  return text;
}

async function main() {
  const problems = [];
  const byKey = new Map();
  for (const src of FR_SOURCES) {
    if (debug && debug !== src.id) continue;
    const found = await readSource(src, problems);
    if (debug) {
      for (const s of found) console.log(`${s.age}\t${s.strand}\t${s.text}`);
      console.log(problems.join("\n"));
      console.log(`${found.length} objectives`);
      return;
    }
    for (const s of found) {
      const text = fillHoles(s.text, s.where, problems);
      if (!/^[\p{Lu}À-Ý(«]/u.test(text)) problems.push(`${s.where}: does not start with a capital: ${text}`);
      if (text.length < 8) problems.push(`${s.where}: too short: ${text}`);
      // The same objective in the same strand in two years is one statement.
      const key = `${src.id}|${s.strand}|${text}`;
      const known = byKey.get(key);
      if (known) {
        if (!known.ages.includes(s.age)) known.ages.push(s.age);
        continue;
      }
      byKey.set(key, { id: `fr-prog-${sha1(key).slice(0, 10)}`, code: "", subject: src.subject, strand: s.strand, ages: [s.age], text });
    }
  }
  for (const src of FR2020_SOURCES) {
    if (debug && debug !== src.id) continue;
    const found = await readSource2020(src, problems);
    if (debug) {
      for (const s of found) console.log(`${s.where}\t${s.strand}\t${s.text}`);
      const open = found.filter((s) => !/[.!?»)]$/.test(s.text));
      if (open.length) console.log(`no full stop (${open.length}):\n${open.map((s) => `  ${s.where} ${s.text}`).join("\n")}`);
      console.log(problems.join("\n"));
      console.log(`${found.length} statements`);
      return;
    }
    for (const s of found) {
      const text = fillHoles(s.text, s.where, problems);
      if (!/^[\p{Lu}À-Ý(«]/u.test(text)) problems.push(`${s.where}: does not start with a capital: ${text}`);
      // (The 2020 language programmes have one-word compétences: "Saluer.")
      if (text.length < 6) problems.push(`${s.where}: too short: ${text}`);
      const key = `${src.id}|${s.strand}|${text}`;
      if (byKey.has(key)) continue;
      byKey.set(key, { id: `fr-prog-${sha1(key).slice(0, 10)}`, code: "", subject: src.subject, strand: s.strand, ages: [...s.ages], text });
    }
  }
  for (const src of FR_LYCEE_SOURCES) {
    if (debug && debug !== src.id) continue;
    const found = await readLycee(src, problems);
    if (debug) {
      for (const s of found) console.log(`${s.where}\t${s.ages.join(",")}\t${s.strand}\t${s.text}`);
      const open = found.filter((s) => !/[.!?»)]$/.test(s.text));
      if (open.length) console.log(`no full stop (${open.length})`);
      console.log(problems.join("\n"));
      console.log(`${found.length} statements`);
      return;
    }
    for (const s of found) {
      const text = fillHoles(s.text, s.where, problems);
      if (!/^[\p{Lu}À-Ý(«]/u.test(text)) problems.push(`${s.where}: does not start with a capital: ${text}`);
      if (text.length < 6) problems.push(`${s.where}: too short: ${text}`);
      if (/[-]/.test(text)) problems.push(`${s.where}: a private-use glyph is left: ${text}`);
      const key = `${src.id}|${s.strand}|${text}`;
      const known = byKey.get(key);
      if (known) {
        for (const a of s.ages) if (!known.ages.includes(a)) known.ages.push(a);
        continue;
      }
      byKey.set(key, { id: `fr-prog-${sha1(key).slice(0, 10)}`, code: "", subject: src.subject, strand: s.strand, ages: [...s.ages], text });
    }
  }
  const statements = [...byKey.values()];
  for (const s of statements) s.ages.sort((a, b) => a - b);
  if (new Set(statements.map((s) => s.id)).size !== statements.length) problems.push("duplicate ids");
  if (problems.length) {
    console.error(problems.join("\n"));
    throw new Error(`${problems.length} problems: nothing written`);
  }
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        source: {
          title: "Programmes d'enseignement (Ministère de l'Éducation nationale): the 2024 to 2026 programmes, the 2020 programmes for the years still on them, the lycée général programmes and the 2025 English programmes, as in force in 2026-27",
          file: DIR,
          files: [...new Set([...FR_SOURCES, ...FR2020_SOURCES, ...FR_LYCEE_SOURCES].map((s) => `${DIR}/${s.file}`))],
          bo: Object.fromEntries([...FR_SOURCES.map((s) => [s.file, s.bo]), ...FR2020_SOURCES.map((s) => [s.file, `${BO2020}, annexe ${s.annexe}`]), ...FR_LYCEE_SOURCES.map((s) => [s.file, s.bo])]),
          url: "https://www.education.gouv.fr/programmes-scolaires-41483",
          licence: FR_LICENCE,
          credit: FR_CREDIT,
        },
        statements,
      },
      null,
      1,
    ) + "\n",
  );
  const count = {};
  for (const s of statements) for (const a of s.ages) count[`${s.subject} ${a}`] = (count[`${s.subject} ${a}`] ?? 0) + 1;
  console.log(`fr-prog: ${statements.length} statements`);
  console.log(Object.entries(count).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
  console.log(`hyphens joined ${hyphensJoined}, dashes replaced ${dashesReplaced}, fractions read ${fractionsRead}`);
}

await main();
