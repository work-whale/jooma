# Inspection and SEN terms: Belgium and Nepal

Written 2026-12-02 by Opus (planner). Sonnet implements, Opus reviews. Follows `docs/curricula-terms-latam-africa-plan.md` (same rules, done the same day: commits 8c15133, fc39935, 6057c7f).

## Global constraints

1. **Evidence.** Official sources only: the community or national ministry, its inspectorate, a decree, law or gazette, or a government portal (for Belgium, Eurydice's chapters also count, as in batch C). Only if no official source can be reached may a term rest on two independent news outlets that agree ("press-sourced" in provenance). If neither exists, leave the term out and record why, naming what was tried.
2. **Current.** The source must describe the system in 2026. French Community reforms (the Pact for Excellence in Teaching, the 2023 territorial hubs for inclusion) may have replaced older bodies: name what is in force now.
3. **English.** Write each term in English. An official body or document may keep its official short name or acronym in brackets after an English name, as the existing Belgium terms do ("learning support (leersteun)"). No full sentences or long phrases in French, German or Nepali.
4. **Style and length.** One lowercase phrase in the style of the existing terms; each new part at most 45 words. For Belgium, extend the existing combined lines (they already start "the inspectorate of the teacher's community; ..." and "the rules of the teacher's community; ..."): add a clause per community, keep the Flemish and German-speaking parts that are there. The whole Belgian line may exceed 45 words; each community's clause may not. No em dashes or en dashes.
5. **Provenance.** Append to the entry's `notes` in `app/lib/curricula/provenance.ts`: ` Terms (2026-12-02): <what> from <source name> (<url>); ...` and update or remove the earlier "Left out: ..." / "no inspection term" sentence so the note is not self-contradictory.
6. **Tests first.** Add the test, see it fail, then add the terms. Pattern: the `OFFICIAL` map test in `tests/unit/curricula-stage3-b.spec.ts` (Nepal currently asserts send only; it must now assert inspection too) and an equivalent for Belgium in `tests/unit/curricula-stage3-c.spec.ts`, plus a provenance regex for `Terms \(2026-12-02\): ` and a word-count check per new clause. Run `pnpm test:unit <file>`, `node scripts/check-language.mjs`, and `pnpm test:unit tests/unit/curricula` once before committing.
7. **Do not** run `npx prettier`. Do not touch other entries.
8. **Unsure?** Stop and report NEEDS_CONTEXT with options, evidence and URLs, and a recommendation.
9. **Docs.** Update the "Still missing" sentence in `docs/curricula-gaps-handover.md` section 5.
10. **Commit** on `staging` (no push), message `feat(curricula): ...`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Research tips

- Many government sites block plain fetches. Try WebFetch, then `curl -sL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" -H "Accept: text/html,application/pdf"`. Save downloads in the scratchpad only.
- Eurydice rate-limits after about four pages: fetch the official community sites first and Eurydice only for what is left.
- Leads below are from memory, not facts. Confirm or reject each.

## Task 1: Belgium, French Community (both terms) and German-speaking Community (inspection)

Files: `app/lib/curricula/europe.ts` (entry `belgium`), `app/lib/curricula/provenance.ts`, `tests/unit/curricula-stage3-c.spec.ts`, `docs/curricula-gaps-handover.md`.

Leads to check:
- French Community inspection: the General Inspection Service (Service general de l'Inspection, SGI) of the Federation Wallonia-Brussels; since the Pact reform, schools also have steering plans (plans de pilotage) and contracts of objectives followed by delegates of the Ministry (DCO). Sources: enseignement.be, gallilex.cfwb.be (decrees), Eurydice French Community chapters.
- French Community SEN: reasonable accommodations in ordinary schools (decree of 2017), territorial hubs (poles territoriaux) supporting inclusion since 2022-23, and specialised education (enseignement specialise) in eight types. Sources: enseignement.be.
- German-speaking Community inspection: the Ministry of the German-speaking Community's school inspection (Schulinspektion) and external evaluation (externe Evaluation) of schools. Sources: ostbelgienbildung.be, ostbelgienlive.be, Eurydice German-speaking Community chapters.

## Task 2: Nepal (inspection)

Files: `app/lib/curricula/asia.ts` (entry `nepal`), `app/lib/curricula/provenance.ts`, `tests/unit/curricula-stage3-b.spec.ts`, `docs/curricula-gaps-handover.md`.

The earlier search (2026-11-29) found "no current official source" because school supervision moved to local governments under federalism. That move is itself in law, so look for the official text that says who supervises schools now.

Leads to check:
- The Local Government Operation Act 2074 (2017), section 11, gives municipalities the power to run, monitor and regulate basic and secondary schools. Source: lawcommission.gov.np or mofaga.gov.np.
- The Education Development and Coordination Units (EDCU) in the districts and the Centre for Education and Human Resource Development (CEHRD) under the Ministry of Education, Science and Technology; the School Education Sector Plan 2022/23 to 2031/32 (moest.gov.np or doe.gov.np) may describe supervision and monitoring.
- The Education Review Office (ERO) runs national assessments, not school inspection: do not name it as the inspectorate unless a source says it inspects schools.
