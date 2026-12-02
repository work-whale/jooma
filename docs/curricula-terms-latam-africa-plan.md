# Inspection and SEN terms: Latin America and Africa batch E

Written 2026-12-02 by Opus (planner). Sonnet implements, Opus reviews. Gap list: `docs/curricula-gaps-handover.md` section 5 ("Inspection and SEN terms are missing ...").

Goal: fill the missing `terms.inspection` and `terms.send` lines from official sources, the same way batch A was done (commit 87dd3a1: entries, provenance notes, one unit test).

## Global constraints

1. **Evidence.** Each term must come from an official source: the ministry, the national regulator or agency, a law, decree or gazette, or a government portal. Only if no official source can be reached may a term rest on two independent news outlets that agree; say "press-sourced" in the provenance note. If neither exists, leave the term out (a missing term is safe: the prompt drops the UK term) and record why in the provenance note, naming what was tried.
2. **Current.** The source must describe the system as it is in 2026. A body that was abolished or replaced must not be named (Mexico: Mejoredu ended in 2025).
3. **English only.** Write each term in English. An official body or document may keep its official acronym in brackets after an English name, e.g. "the Education Superintendency (SIE)". No Spanish, Portuguese, Swahili or other non-English phrases, words or accented letters in `inspection` or `send`. Reason: the curriculum message is the last system message, and non-English words pulled live runs into that language (Turkey, Chile).
4. **Style.** Match the existing terms in `app/lib/curricula/middle-east.ts` and `africa.ts`: one lowercase phrase, the body that does it and how (for send: the model or law, the plan or document a pupil gets, where support happens). No em dashes or en dashes anywhere (`pnpm lint` enforces).
5. **Provenance.** Append to that entry's `notes` in `app/lib/curricula/provenance.ts`: ` Terms (2026-12-02): inspection from <source name> (<url>); send from <source name> (<url>).` Leave the rest of the note unchanged.
6. **Tests first.** Add the test, see it fail, then add the terms. Pattern: the `OFFICIAL` map test in `tests/unit/curricula-stage3-a.spec.ts` (search "from official sources"), with `Terms \(2026-12-02\): ` in the provenance check. Also add an English-only guard for the new terms (no letters from `[áéíóúñãõçÁÉÍÓÚÑ¿¡]` in `inspection` or `send`). Run only the touched spec files with `pnpm test:unit <file>`, then `node scripts/check-language.mjs`.
7. **Do not** run `npx prettier` (it is not in the repo and reformats whole files). Do not touch other entries.
8. **Unsure?** Stop and report NEEDS_CONTEXT with the options, the evidence for each, and your recommendation. Examples: two candidate bodies, a source older than 2020 with no newer one, a system run by provinces or regions with no national body, conflicting sources.
9. **Docs.** Update the "Still missing" sentence in `docs/curricula-gaps-handover.md` section 5 for the countries done.
10. **Commit** on the current branch (`staging`) with message style `feat(curricula): inspection and SEN terms for ..., from official sources`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.

## Research tips

- Many ministry sites block plain fetches. Try WebFetch first, then `curl -sL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" -H "Accept: text/html,application/pdf"`. Save any downloads in the scratchpad, not the repo.
- Read the source itself; a search snippet is not a source.
- Starting points below are leads from memory, NOT facts. Confirm or reject each.

## Task 1: Latin America (batch D), five countries

Files: `app/lib/curricula/latin-america.ts`, `app/lib/curricula/provenance.ts`, `tests/unit/curricula-stage3-d.spec.ts`, `docs/curricula-gaps-handover.md`.

Add `inspection` and `send` to `terms` for: `mexico`, `argentina`, `chile`, `colombia`, `peru`. Brazil already has both; do not touch it.

Leads to check:
- Mexico: school and zone supervision under the SEP; special education through USAER support units in regular schools and CAM multiple attention centres.
- Argentina: schools are run by the provinces, supervised by provincial supervisors; special education is a modality of the national system (Law 26.206), with Federal Council Resolution 311/16 on inclusion and a pedagogical project for inclusion (PPI). Argentina is a federal system: a national-level description is fine if it says the province does it.
- Chile: the Education Quality Agency (performance categories, evaluation visits) and the Education Superintendency (compliance); special needs through the School Integration Programme (PIE), Decree 170 of 2009, Decree 83 of 2015 and an individual curriculum adaptation plan (PACI).
- Colombia: inspection and oversight by the certified territorial entities' education secretariats; inclusion under Decree 1421 of 2017 with an individual reasonable adjustments plan (PIAR).
- Peru: supervision by the UGEL and DRE; inclusive education with SAANEE support teams and CEBE special basic education centres.

## Task 2: Africa (batch E), five countries

Files: `app/lib/curricula/africa.ts`, `app/lib/curricula/provenance.ts`, `tests/unit/curricula-stage3-e.spec.ts`, `docs/curricula-gaps-handover.md`.

Add both `inspection` and `send` for `ethiopia`, `tanzania`, `zambia`, `zimbabwe`; add `send` only for `rwanda` (its inspection, "school inspection by NESA", stays).

Leads to check:
- Ethiopia: inspection by the Ministry of Education and the regional education bureaus; special needs and inclusive education with inclusive education resource centres.
- Tanzania: school quality assurance by the Ministry of Education, Science and Technology's quality assurance division (formerly school inspection); inclusive education strategy and special units.
- Zambia: standards officers under the Ministry of Education's Directorate of Standards; special education and inclusive education, Persons with Disabilities Act 2012.
- Zimbabwe: school inspectors of the Ministry of Primary and Secondary Education; learner welfare, psychological services and special needs education, inclusive education policy.
- Rwanda: the Special Needs and Inclusive Education Policy (MINEDUC) and its strategic plan.

Out of scope here: Belgium's French Community and the German-speaking Community's inspection, and Nepal's inspection (next session).
