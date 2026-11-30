/*
 * Which standards frameworks Jooma may show teachers and name in its output.
 *
 * NGSS is off. Jooma is a paid product, so it needs written permission first:
 *   - WestEd owns the NGSS trademark. Commercial users must send samples to
 *     nextgenscience@wested.org and wait for approval (4 to 6 weeks), then put
 *     an asterisk and footnote on every page that names it.
 *   - The National Academies Press holds the copyright in the standards text.
 *     The free NGSS licence covers states, schools, teachers and non-profits,
 *     not a paid company.
 * The data stays in app/lib/standards/data/ngss.json. When both say yes, set
 * ngss to true here, add the footnote where the name shows, and update the
 * tests in tests/unit/standards.spec.ts.
 *
 * No imports, so the curriculum registry can read it without a cycle.
 */

export const FRAMEWORK_PERMITTED = {
  "ccss-math": true,
  "ccss-ela": true,
  ngss: false,
  ac9: true,
  // Curriculum for Excellence: Crown copyright, Open Government Licence v3.0
  // (https://education.gov.scot/terms-of-use, checked 2026-11-20).
  "cfe-early": true,
  "cfe-first": true,
  "cfe-second": true,
  "cfe-third-fourth": true,
  // Northern Ireland: the Order is on legislation.gov.uk, where all content is
  // available under the Open Government Licence v3.0 (checked 2026-11-20). CCEA's
  // own documents are CCEA copyright and are not used.
  "nic-fs": true,
  "nic-ks1": true,
  "nic-ks2": true,
  "nic-ks3": true,
  "nic-ks4": true,
  // Japan's Course of Study: MEXT's website follows the Government of Japan
  // Standard Terms of Use (Ver. 2.0), which allow commercial use with the
  // source named and, for an edited work, a note that it was edited
  // (https://www.mext.go.jp/en/other/title01/detail01/1375290.htm, checked
  // 2026-11-28). Excerpts in the original Japanese, credited in credits.ts.
  "jp-cos": true,
  // Taiwan's Curriculum Guidelines of 12-Year Basic Education, on NAER's
  // site: NAER's open data declaration grants all its site material free,
  // non-exclusive and irrevocable, for any use including adaptation, with the
  // source credited (https://www.naer.edu.tw/PageDoc?fid=324, checked
  // 2026-11-28). Mandarin and mathematics in the original Chinese; English and
  // science in NAER's official English translation. Credited in credits.ts.
  "tw-108-zh": true,
  "tw-108-en": true,
  // Norway's LK20 curricula from Udir's Grep: published under the Norwegian
  // Licence for Open Government Data (NLOD), which allows commercial use and
  // changes with the credit "Contains data under NLOD, made available on
  // data.udir.no" (https://www.udir.no/om-udir/data/ and
  // https://www.udir.no/om-udir/data/vilkar-for-bruk/, checked 2026-11-28).
  // Udir's English text. Credited in credits.ts.
  "no-lk20": true,
  // Sweden's syllabuses from Skolverket's Syllabus API: its terms of use are
  // "Villkoren i Skolverkets källicens (Creative Commons)", linking CC0 1.0
  // (https://www.skolverket.se/om-skolverket/oppna-data/api-for-laroplaner-kurs--och-amnesplaner,
  // checked 2026-11-28). In Skolverket's Swedish. Credited in credits.ts.
  "se-lgr22": true,
  "se-gy25": true,
  // France's programmes (annexes to ministerial orders, published in the
  // Bulletin officiel): education.gouv.fr's legal notice says official
  // documents, "les circulaires, directives et autres documents
  // règlementaires", are freely reusable with the source named
  // (https://www.education.gouv.fr/mentions-legales-du-site-educationgouvfr-4526,
  // checked 2026-11-28). In the Ministry's French. Credited in credits.ts.
  "fr-prog": true,
  // Brazil's BNCC: no reuse terms are published (the BNCC site has none and
  // MEC's terms page is a 404, checked 2026-11-29). Resolução CNE/CP nº
  // 2/2017, Art. 1º, makes the BNCC the Resolution's annex, an official act;
  // Lei 9.610/1998, Art. 8, IV leaves official acts out of copyright. Built
  // on that route (owner, 2026-11-29). In MEC's Portuguese. Credited in
  // credits.ts.
  "br-bncc": true,
  // Finland's core curriculum for basic education: no reuse terms are
  // published (ePerusteet, Opintopolku and OPH, checked 2026-11-29). It is a
  // national regulation issued by OPH ("valtakunnallinen määräys",
  // 104/011/2014); Tekijänoikeuslaki 404/1961, 9 §, leaves regulations of
  // authorities out of copyright. Built on that route (owner, 2026-11-29, as
  // for Brazil). In OPH's Finnish. Credited in credits.ts.
  "fi-pops": true,
} as const satisfies Record<
  "ccss-math" | "ccss-ela" | "ngss" | "ac9" | "cfe-early" | "cfe-first" | "cfe-second" | "cfe-third-fourth" | "nic-fs" | "nic-ks1" | "nic-ks2" | "nic-ks3" | "nic-ks4" | "jp-cos" | "tw-108-zh" | "tw-108-en" | "no-lk20" | "se-lgr22" | "se-gy25" | "fr-prog" | "br-bncc" | "fi-pops",
  boolean
>;

/** True while the model must not write the NGSS name in its output. */
export const NGSS_NAME_BLOCKED = !FRAMEWORK_PERMITTED.ngss;
