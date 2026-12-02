# Curricula: open gaps after Stages 1 to 3

Written 2026-11-28, when the Stage 3 profiles were finished (batches A to E built on `staging`; Bangladesh held). Start a gap-patching session here, then run `node scripts/curricula-status.mjs --check`.

Updated 2026-12-02: Stage 3 (batches A to E and the open-licence statements) is on production (PR #126, 2026-11-29). Every inspection and SEN term is now filled, Zimbabwe's inspection included (section 5). Since 2026-12-02 gap work runs as subagent-driven development: Opus plans and reviews, Sonnet builds (plans: `docs/curricula-terms-latam-africa-plan.md`, `docs/curricula-terms-belgium-nepal-plan.md`).

Every country Jooma lists has a full profile (year names, local terms, exams, version dates). What is missing is mostly the official statement lists behind "Align to curriculum", plus a few product and language gaps.

## 1. Releases waiting on the owner

| What | Where | State |
|---|---|---|
| Stage 3 batches A to E | `docs/curricula-stage3-release-checklist.md` | RELEASED: merged and deployed to production 2026-11-29 (PR #126). The 2026-12-02 terms (Latin America, Africa batch E, Belgium, Nepal) are code only, no migration: they reach production with the next `staging` to `master` merge. |
| Bangladesh | Stage 3 plan | Held until the 2028 curriculum rollout is clearer (owner, 2026-11-27). |

## 2. Statement lists: permission asks (not sent)

`docs/curricula-permissions.md` holds 79 asks (rows 77 Brazil and 79 Finland are confirmations only; row 78 is Argentina) (Stage 1 rows 1 to 10, Stage 2 rows 11 to 26, Stage 3 rows 27 to 76). Owner's rule: send them all together, now that the last stage is built. The draft email is in `docs/curricula-gaps-plan.md` section 7, with exceptions listed at the top of the register (Wales, NGSS, South Africa, the Philippines, British Columbia).

Largest teacher impact first, as a suggestion:

1. **NGSS** (two asks: WestEd trademark, National Academies Press text). Twelve US states show "not available" for science until both come back.
2. **Wales** (Hwb terms). Welsh teachers are already live and have no statements.
3. **Texas, Florida, Virginia, Ontario, British Columbia, New Zealand, Ireland** (Stage 1 rows 4 to 10).
4. Stage 2 and 3 rows in any order.

## 3. Statement lists: open sources (owner decides, no email needed)

Licences that already allow commercial use. The owner decided (2026-11-27) to build these after the Stage 3 profiles, which is now.

| Source | Licence | Note |
|---|---|---|
| Japan (MEXT Courses of Study) | GJS Terms 2.0 | **BUILT 2026-11-28** (`jp-cos`, 865 statements in Japanese: official English covers the General Provisions only). Behind the batch B switch. |
| Taiwan (curriculum guidelines) | NAER open data declaration (PageDoc?fid=324; not OGDL) | **BUILT 2026-11-28** (`tw-108-zh`, 724 statements in Chinese for Mandarin and maths; `tw-108-en`, 997 in NAER's official English for English and science). Behind the batch B switch. |
| Norway (Udir Grep) | NLOD | **BUILT 2026-11-28** (`no-lk20`, 592 competence aims in Udir's English, LK20 plans in force from 2026-08-01, snapshot in docs/standards/norway). Behind the batch C switch. |
| Sweden (Skolverket Syllabus API) | CC0 1.0 | **BUILT 2026-11-28** (`se-lgr22` 271 + `se-gy25` 356 central content items in Skolverket's Swedish, with a card language note; snapshot in docs/standards/sweden). Behind the batch C switch. |
| France (programmes) | education.gouv.fr legal notice: official and regulatory documents freely reusable with the source named | **PHASE 1 BUILT 2026-11-28** (`fr-prog`, 1,410 learning objectives from the 2024 to 2026 programmes). **PHASE 2 BUILT 2026-11-29** (440 attendus and compétences from the 2020 texts still in force; build log section 9). **PHASE 3 BUILT 2026-11-29** (1,193 from the lycée général and the 2025 English programmes, 6e, 5e and the lycée, LVA column; `fr-prog` now 3,043, PS to terminale; build log section 11). Open for the owner: terminale SVT's "Capacités, attitudes" are the text's own suggestions (kept; one line to drop); the technological track is not built. In-force ages need a rebuild each September to 2028. Behind the batch C switch. Build log sections 7 and 9. |
| Finland (ePerusteet) | Statute only (Tekijänoikeuslaki 9 §) | Step 0 (2026-11-29): no explicit licence anywhere (ePerusteet, Opintopolku, OPH, avoindata.fi). The core curriculum calls itself an OPH "valtakunnallinen määräys", which 9 § leaves out of copyright. Same statute route as Vietnam. **BUILT 2026-11-29** (`fi-pops`, 201 objectives of instruction in OPH's Finnish, Grades 1 to 9, core four; OPH's English is a paid book of the unamended 2014 text, so Finnish; build log section 16; confirmation ask row 79). Behind the batch C switch. |
| Argentina (NAP) | Closed until permission (2026-11-29) | Step 0 finished (build log section 14): the argentina.gob.ar CC BY 4.0 covers only the sites its Alcance lists (not educacion.gob.ar, cfe or bnm); the CFE annex and BNM booklet carry no notice; Ley 11.723 has no exemption for official acts (all 89 articles read). Not built. Permission ask is row 78. |
| Brazil (BNCC) | Statute route (Lei 9.610 Art. 8, IV) | **BUILT 2026-11-29** (`br-bncc`, 854 statements; see the "Next batch" paragraph below; confirmation ask row 77). Earlier Step 0 notes, kept for the record: the BNCC PDF has no notice; basenacionalcomum.mec.gov.br and MEC's terms page sit behind bot checks (not bypassed). Waiting on the owner to paste the BNCC site footer, MEC's termos de uso and Art. 1 of Resolução CNE/CP nº 2/2017 from a browser. A Playwright retry (2026-11-29) hit a CAPTCHA on MEC's terms (left alone), a timeout on the BNCC site, and blocked archive copies. Build log sections 8 and 10. |
| Vietnam | Open by statute only | **Owner 2026-11-29: build like Brazil** (grades 1 to 12, core four, verbatim Vietnamese; build log section 15). **Step 0 BLOCKED** (section 17): the programmes are only on moet.gov.vn, unreachable from here; the owner downloads the annexes in a browser into docs/standards/vietnam/. |

Vietnam, rechecked 2026-12-02: still blocked. moet.gov.vn and every subdomain still do not answer. vanban.chinhphu.vn and datafiles.chinhphu.vn answer but do not carry Circular 32/2018 or its core-four annexes (only the amendments 13/2022, 17/2025, 20/2021 and the programme circulars 19/2021, 34/2020, 14/2026, none of them Toan, Ngu van, Tieng Viet, sciences or Tieng Anh). Full table in `.superpowers/sdd/curricula-profile-facts-plan/task-4-report.md`.

**Next batch (owner, 2026-11-29): Brazil then Argentina.** Step 0 finished (build log section 10): no footer or terms on basenacionalcomum.mec.gov.br, MEC's termos de uso page is a 404, and Art. 1 of Resolução CNE/CP nº 2/2017 says the Resolution "e seu Anexo" institute the BNCC as a normative document. So no explicit licence; the statute route (Lei 9.610 Art. 8, IV, official acts) applies. Owner (2026-11-29): build on it, credit the Resolution, and add Brazil to the permission emails too. **BUILT 2026-11-29** (`br-bncc`, 854 statements: Ensino Fundamental core four with codes, Pré-escola EI03 in two campos; build log section 12; permission register row 77). Argentina next. Step 0 confirms each licence (basenacionalcomum.mec.gov.br's own terms; one NAP booklet's own notice) and nothing is built until it is confirmed. Brazil `br-bncc`: Educação Infantil and Ensino Fundamental (1º to 9º ano), core four subjects, no ensino médio. Argentina `ar-nap` after it. Both go behind the existing batch D switch (`curricula_s3_d`), with no migration. Finland waits for its licence and for Finnish output. Meanwhile France phases 2 and 3 were built (2026-11-29).

Build pattern: `docs/curricula-gaps-plan.md` section 4 (as for Scotland and Northern Ireland), sources and sha256 recorded in the build log. Open-licence builds log to `docs/curricula-open-statements-build.md` (owner rule 2026-11-28: official text only, never Jooma's translation; core four subjects). Taiwan's sources, licence, decisions and results are in its section 3.

## 4. Language gaps

`docs/curricula-language-gaps.md` lists every curriculum whose teaching language Jooma cannot write yet (Arabic, Hebrew, Turkish, Chinese, Japanese, Korean, Dutch, the Nordic and Central European languages, Amharic, Kinyarwanda, Kiswahili and others). Also:

- **Latin American Spanish (es-419):** written output already uses Latin American wording through `languageNotes`; speech is still the Spain voice.
- **Worksheet template labels** ("Learning objective", subject headings) stay English in every output language.

## 5. Facts left out of profiles

Evidence rule (owner, 2026-11-29): a fact goes in when an official source confirms it, or when two independent press reports agree (marked as press-sourced in the provenance note). One press report alone is not enough.

Each profile names only what a source confirmed, so some terms fall back to generic wording. To patch, check the provenance note in `app/lib/curricula/provenance.ts` (each says what is Reference or missing):

- Inspection and SEN terms: ALL DONE as of 2026-12-02, Zimbabwe's inspection included (details below). DONE for France and Brazil (2026-11-29, official sources, see their provenance notes). Still missing (inspection / send): batch A DONE 2026-11-29 (official sources: ministry pages, decrees and national portals; Turkey's terms kept English-only, a test guards it); batch B DONE 2026-11-29 (official sources: ministry pages, law databases and gazettes; see provenance notes), Nepal's inspection DONE 2026-12-02 (Local Government Operation Act 2074 and Constitution Schedule 8: the municipality monitors and regulates schools; read from the Law Commission's Nepali text, so re-check if the federal Education Act passes); batch C DONE 2026-11-29 for all 28 others (Eurydice chapters, or the national ministry where Eurydice rate-limited: Denmark, Estonia, Poland, Ukraine send; Slovakia; Belgium), and Belgium's French Community (both terms) and German-speaking Community (inspection) DONE 2026-12-02 (Federation Wallonia-Brussels portal, Eurydice, the Pact's poles factsheet and the Ministry's ostbelgienbildung.be; the French Community's eight types and the 2023 territorial poles are worth re-reading at the next Belgium review); batch D DONE 2026-12-02 for Mexico, Argentina, Chile, Colombia and Peru (official sources: ministry and agency pages, laws, decrees and gazettes; English only, a test guards it; Argentina's and Peru's terms describe the national frame and say the province or regional and local bodies do the work; Peru's SAANEE teams are still named because the 2023 norm keeps them until the new support services are in place, which is worth re-reading before the next Peru review); batch E DONE 2026-12-02 for Ethiopia (both, from General Education Proclamation 1368/2025, read in a copy on ethiodata.et because the ministry site is down; its inclusive education resource centres are left out, no official source reachable), Tanzania (both, ministry pages and 2026/27 budget speech), Zambia (both, Education Act 2011 as amended in 2026) and Rwanda (send only, MINEDUC policy and sector plan; the policy is from 2018 and no 2023-or-later ministry page names it, worth re-reading), and Zimbabwe (send from the ministry's own undated inclusive education handbook hosted by UNICEF; inspection DONE 2026-12-02 from the Ministry's Education Sector Strategic Plan 2021-2025 and the Auditor-General's 2025 audit, both naming the district and provincial schools inspectors, read on the ministry's own site mopse.gov.zw, which does carry real content (statistics report, syllabuses, circulars, the Education Act) and answers on http only; the name Quality Assurance and Standards Control is not in any source read, so it is not used). All batch E terms are at most 45 words. A missing term is safe: the prompt says to leave a UK term out where there is no local one.
- Ghana, Nigeria and Uganda attainment terms: DONE in part 2026-12-02. Ghana (B7 to B9 Common Core Programme levels of proficiency, NaCCA curriculum Table 2) and Uganda (UCE achievement levels A to E, Parliament of Uganda statement of 20 February 2025) are in. Nigeria rechecked 2026-12-02: no official national scale found, so none added. Still out: Ghana's KG to B6 and SHS scales (not in the 2019 subject curricula; the revised KG to B6 curriculum is not yet adopted), Uganda's S1 to S3 school report card scale (2022 NCDC letter says A* to G, current status unclear) and the PLE scale.
- Ethiopia: DONE 2026-12-02. General Education Proclamation No. 1368/2025 article 43: the Grade 6 final exam is run by the regional education offices (regional directives on ministry standards); the Ministry sets the Grade 8 standards and the regional offices prepare and run it. Now in the `exams` line.
- Rwanda: rechecked 2026-12-02, still out. A September 2026 announcement (two blogs, no REB original) says S6 keeps the former curriculum, but REB's own e-learning portal lists S6 Revised Students' Books and Teachers' Guides 2026 and S4 to S6 revised syllabi for 2026-27. The version label (S5 and S6 later) may be out of date; recheck when NESA publishes its 2026-27 registration guidelines.
- Tanzania: DONE in part (2026-12-02). The general and vocational secondary pathways are in (press-sourced, 2026-11-29), and the Amali name is now in from the Minister's 2026/27 budget speech ("mkondo wa amali", "shule za sekondari za amali") and the TIE 2026 secondary curriculum. Still out: the 39 pilots and the 2028 national rollout (The Citizen only; the speech gives 35 and 38 schools and no stream rollout year).
- Zimbabwe: the continuous assessment weighting is DONE IN PART (2026-12-02). O level is in: 20% school-based projects (two, Forms 3 and 4, 10% each) and 80% ZIMSEC examination, from the Ministry's revised Forms 1 to 4 syllabuses for 2024 to 2030 on mopse.gov.zw (Pure Mathematics F3-4, Physics F3-4, Mathematics A F1-4, Heritage Studies F1-4 agree). Grade 7 and A level stay out: the Ministry's site holds no Forms 5 to 6 or Grade 3 to 7 syllabus, ZIMSEC's site (www5.zimsec.co.zw) has none either, and the 20/80 for those is state press only (The Herald), a blog, or Scribd copies. Re-check if the Ministry or ZIMSEC posts the Forms 5 to 6 and junior syllabuses; the Scribd copies of the Forms 5 to 6 syllabuses reportedly carry the same 20/80 text.
- Scotland and Northern Ireland: DONE before this list was checked; both have `verifiedOn` 2026-11-20 (set with their statements), and neither adds prompt terms.

## 6. Older owner decisions still open

From `docs/uk-curricula-build.md`: Northern Ireland, whether to keep Learning for Life and Work at KS3, keep the Irish-medium strand, and Year 12 at KS4.

## 7. Known test and lint debts

- `pnpm lint` had 11 old react-hooks errors in unrelated files when last counted (2026-11-25; not recounted since). The language check passes.
- `tests/auth/welcome.spec.ts` is stale since the no-card trial; the jo-fill and differentiated-versions specs flake in long runs.
