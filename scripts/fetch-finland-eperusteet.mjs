#!/usr/bin/env node
/**
 * Fetches the Finnish core curriculum for basic education (Perusopetuksen
 * opetussuunnitelman perusteet 2014, OPH/EDUFI, diaarinumero 104/011/2014,
 * ePerusteet id 419550) from ePerusteet's open external API and saves the
 * parts Jooma lists statements for in one snapshot:
 *
 *   node scripts/fetch-finland-eperusteet.mjs
 *
 * writes docs/standards/finland/eperusteet-snapshot.json: the curriculum's
 * metadata, its grade bands, and the syllabuses below as the API returns
 * them, with the fetch date. scripts/build-asia-standards.mjs
 * --country=finland builds from the snapshot, never from the live API, so a
 * build is repeatable; run this again only to take in a new version.
 *
 * Licence: none published (ePerusteet, Opintopolku and OPH, checked
 * 2026-11-29). The core curriculum is a national regulation issued by OPH
 * ("valtakunnallinen määräys"); Tekijänoikeuslaki 404/1961, 9 §, leaves such
 * regulations out of copyright. Built on that route (owner, 2026-11-29), as
 * for Brazil.
 *
 * The core four subjects, Grades 1 to 9 (owner, 2026-11-29): Finnish
 * language and literature (AI1), mathematics, science (environmental studies
 * in Grades 1 to 6; biology, physics, chemistry in 7 to 9) and English
 * (the English A syllabus for Grades 3 to 9, and the Grades 1 and 2 A1
 * foreign language syllabus every A1 language uses).
 */

import { mkdirSync, writeFileSync } from "node:fs";

const API = "https://eperusteet.opintopolku.fi/eperusteet-service/api/external/peruste/419550";
/** Syllabus ids in ePerusteet: subject (oppiaine) or syllabus (oppimäärä). */
export const FINLAND_SYLLABUSES = {
  466341: "Suomen kieli ja kirjallisuus",
  466344: "Matematiikka",
  428820: "Ympäristöoppi",
  478970: "Biologia",
  466346: "Fysiikka",
  466347: "Kemia",
  600171: "Englanti, A-oppimäärä",
  6800072: "Vieras kieli, A1-oppimäärä",
};

const res = await fetch(API, { headers: { Accept: "application/json" } });
if (!res.ok) throw new Error(`${res.status} ${API}`);
const p = await res.json();
const all = new Map();
for (const o of p.perusopetus.oppiaineet) {
  all.set(o.id, o);
  for (const m of o.oppimaarat ?? []) all.set(m.id, m);
}
const syllabuses = {};
for (const [id, name] of Object.entries(FINLAND_SYLLABUSES)) {
  const s = all.get(Number(id));
  if (!s || s.nimi.fi !== name) throw new Error(`${id}: expected ${name}, found ${s?.nimi?.fi}`);
  syllabuses[id] = s;
  console.log(id, name, (s.vuosiluokkakokonaisuudet ?? []).length, "bands");
}
const snapshot = {
  fetched: new Date().toISOString().slice(0, 10),
  source: API,
  peruste: {
    id: p.id,
    nimi: p.nimi,
    diaarinumero: p.diaarinumero,
    voimassaoloAlkaa: p.voimassaoloAlkaa,
    voimassaoloLoppuu: p.voimassaoloLoppuu,
    viimeisinJulkaisuAika: p.viimeisinJulkaisuAika,
    kielet: p.kielet,
  },
  bands: p.perusopetus.vuosiluokkakokonaisuudet.map((v) => ({ id: v.id, nimi: v.nimi, vuosiluokat: v.vuosiluokat })),
  syllabuses,
};
mkdirSync("docs/standards/finland", { recursive: true });
writeFileSync("docs/standards/finland/eperusteet-snapshot.json", JSON.stringify(snapshot, null, 1) + "\n");
