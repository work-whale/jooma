# Unconfirmed profile facts: Africa, Zimbabwe inspection, Vietnam retry

Written 2026-12-02 by Opus (planner). Sonnet implements, Opus reviews. Follows `docs/curricula-terms-latam-africa-plan.md` and `docs/curricula-terms-belgium-nepal-plan.md` (same rules). Gap list: `docs/curricula-gaps-handover.md` section 5, the bullets after "Inspection and SEN terms".

## Global constraints

1. **Evidence (owner rule, 2026-11-29).** A fact goes in when an official source confirms it (ministry, exam council, regulator, law, gazette, government portal, or a ministry document hosted by a UN agency), or when two independent press outlets agree (say "press-sourced" in provenance). State-owned papers of one country (for example The Herald and the Sunday Mail in Zimbabwe, or the Daily News and Habari Leo in Tanzania) count as ONE outlet. One report alone is not enough. If neither exists, leave it out and record what was tried.
2. **Current.** The source must describe the system in 2026 (or the 2026-27 school year). A source older than 2023 needs a newer one that does not contradict it.
3. **English.** Terms in English. Official names and acronyms may stay (as in existing terms: "BECE", "Amali" only if confirmed). No em dashes or en dashes.
4. **Style.** One lowercase phrase in the style of the existing terms in `app/lib/curricula/africa.ts`; each new term or added clause at most 45 words. When extending an existing `stages` or `exams` line, keep what is there and add a clause.
5. **Attainment.** `terms.attainment` replaces the WTS, EXS and GDS bands (see `app/lib/curricula/types.ts`). Model it on South Africa's and Kenya's entries: the scale's name, its levels or grades with their labels, and the stage it applies to. Only a scale used for reporting pupils' attainment in schools in 2026 (not only an exam grading scale, unless that is all a source gives, in which case say it is the exam's grading).
6. **Provenance.** Append to the entry's `notes` in `app/lib/curricula/provenance.ts`: ` Facts (2026-12-02): <what> from <source name> (<url>); ...`. Update or remove any earlier "not confirmed" / "left out" sentence so the note is not self-contradictory. For a fact still left out, append ` Still out (2026-12-02): <what>, <what was tried>.`
7. **Tests first.** Add the test, see it fail, then add the term. Pattern: the `OFFICIAL` map tests in `tests/unit/curricula-stage3-e.spec.ts`, plus a provenance regex for `Facts \(2026-12-02\): ` and a 45-word check per new term or clause. A fact left out needs no test beyond a provenance regex for `Still out \(2026-12-02\): `. Run `pnpm test:unit <file>`, `node scripts/check-language.mjs`, and `pnpm test:unit tests/unit/curricula` once before committing.
8. **Do not** run `npx prettier`. Do not touch other entries.
9. **Unsure?** Stop and report NEEDS_CONTEXT with options, evidence, URLs and a recommendation.
10. **Docs.** Update the matching bullet in `docs/curricula-gaps-handover.md` section 5 (mark DONE, DONE in part, or rechecked 2026-12-02 with the reason).
11. **Commit** on `staging` (no push), message `feat(curricula): ...` (or `docs(curricula): ...` if only notes changed), trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Research tips

- Many government sites block plain fetches. Try WebFetch, then `curl -sL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" -H "Accept: text/html,application/pdf"`. Save downloads in the scratchpad only, each in its own empty folder; read PDFs with `pdftotext` if present, else the Read tool.
- Read the source itself; a search snippet is not a source.
- Leads below are from memory, not facts. Confirm or reject each.

## Task 1: attainment terms for Ghana, Nigeria and Uganda

Files: `app/lib/curricula/africa.ts` (entries `ghana`, `nigeria`, `uganda`), `app/lib/curricula/provenance.ts`, `tests/unit/curricula-stage3-e.spec.ts` (or the spec that already tests these three entries; find it with grep), `docs/curricula-gaps-handover.md`.

Leads:
- Ghana: the NaCCA standards-based curriculum (KG to B9) reports with proficiency levels (for example Highly Proficient, Proficient, Approaching Proficiency, Developing, Emerging) and grade bands; the SHS common core programme may use a separate scale. Sources: nacca.gov.gh curriculum and assessment documents, GES.
- Nigeria: basic education report cards commonly use A to F letter grades with percentage bands; check whether NERDC or the Federal Ministry of Education sets a national scale, or whether it is left to states and schools (then say so, or leave it out).
- Uganda: the lower secondary competency-based curriculum (NCDC) reports levels of achievement in descriptors (for example Exceptional, Outstanding, Satisfactory, Moderate, Basic, Elementary) and UNEB's new UCE grading (A to E); the primary PLE uses divisions and aggregates. Sources: ncdc.go.ug, uneb.ac.ug.

## Task 2: Ethiopia exams, Rwanda S6, Tanzania Amali

Files: `app/lib/curricula/africa.ts` (entries `ethiopia`, `rwanda`, `tanzania`), `app/lib/curricula/provenance.ts`, the spec that tests them, `docs/curricula-gaps-handover.md`.

Leads:
- Ethiopia: under the 2023 curriculum the Grade 6 (end of primary) exam is set regionally and the Grade 8 (end of middle school) exam is a regional or national exam; the Grade 12 exam is national (EAES, already in). Confirm which body sets the Grade 6 and Grade 8 exams; the General Education Proclamation 1368/2025 (ethiodata.et copy already used) or EAES or Ministry pages may say. Extend the `exams` line only with what is confirmed.
- Rwanda: the competence-based curriculum is being revised (from 2024-25 onward in phases). Does S6 sit the old or the revised curriculum in 2026-27? Sources: REB (reb.gov.rw), MINEDUC, NESA. If confirmed, extend `stages` or `exams` with one short clause.
- Tanzania: the vocational secondary pathway is already in (press-sourced). Still out: the name "Amali" for it, the 39 pilot schools, the 2028 national rollout. Look for a ministry (moe.go.tz), TIE (tie.go.tz) or NECTA source, or a second independent outlet besides The Citizen. Only the name matters most; the pilot count and the year are optional.

## Task 3: Zimbabwe continuous assessment weighting and inspection

Files: `app/lib/curricula/africa.ts` (entry `zimbabwe`), `app/lib/curricula/provenance.ts`, the spec that tests it, `docs/curricula-gaps-handover.md`.

- Continuous assessment: The Herald says 20/80, Zimadvocate (2024) said 40/60. Look for ZIMSEC (www.zimsec.co.zw, reachable 2026-12-02) circulars or syllabuses, or a Ministry document, giving the weight of school-based or continuous assessment in the Grade 7, O level and A level results under the Heritage-Based Curriculum (2024 to 2030). Add only a confirmed weight.
- Inspection: http://www.mopse.gov.zw/ answers again (2026-12-02) but looks like an unfinished WordPress template with a shop checkout. Treat it as official only if it clearly is the ministry's site with real content about school inspection or quality assurance (and say so); otherwise look for the Education Act (Chapter 25:04) as amended in 2020 on an official host (for example the Government Gazette, parlzim.gov.zw or veritaszim.net as a reputable legal host, which counts only together with a second source), or a ministry document hosted by UNICEF or UNESCO. The lead: school inspectors and district schools inspectors of the Ministry of Primary and Secondary Education, with a standards control or quality assurance function.

## Task 4: Vietnam step 0 retry (no build)

Do NOT build the Vietnam profile. Only find whether the official programme annexes can now be downloaded from here.

- Background: `docs/curricula-gaps-handover.md` (Vietnam row) and build log section 17 (find the file with `grep -rn "section 17\|## 17" docs`). The general education programme is Circular 32/2018/TT-BGDDT with its subject annexes (later amended). moet.gov.vn did not answer on 2026-12-02.
- Try official mirrors: vanban.chinhphu.vn, datafiles.chinhphu.vn, chinhphu.vn, moet.gov.vn subdomains, and the Ministry's document database. Note which URL serves which annex (Vietnamese, grades 1 to 12) for Mathematics, Vietnamese (Ngu van / Tieng Viet), Natural Sciences and the sciences, and the general programme. Download nothing into the repo; at most save one sample in the scratchpad to confirm it is a real annex PDF.
- Report: a table of annex, official URL, reachable (yes or no), with the evidence. Then add one dated line under the Vietnam row in the handover doc. Commit only the doc.
