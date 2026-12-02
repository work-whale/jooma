/*
 * Every school system Jooma can write for, and the helpers that read one from
 * an untrusted request and turn it into a prompt instruction.
 *
 * Built like app/lib/languages.ts, and for the same reason: the five UK
 * curricula are a strict no-op. curriculumInstruction() returns "" for them and
 * withCurriculum() returns the very same messages array, so a UK teacher's
 * prompt is byte for byte what it was before other systems existed
 * (tests/unit/curriculum-golden.spec.ts holds that line).
 *
 * Any other system adds ONE final system message naming the system, its
 * current version and its local terms, overriding the "UK teacher" framing the
 * tool prompts are written in. That keeps 30-odd prompt files untouched.
 *
 * Shared by client and server: no server-only imports.
 */

import type { Curriculum, CurriculumVersion, Region, RegionId, Release, ReleaseId, YearOption } from "./types";
import { AFRICA_CURRICULA } from "./africa";
import { ASIA_CURRICULA } from "./asia";
import { AUSTRALIA_NZ_CURRICULA } from "./australia-nz";
import { BRITISH_ISLES_CURRICULA } from "./british-isles";
import { CANADA_CURRICULA } from "./canada";
import { CARIBBEAN_CURRICULA } from "./caribbean";
import { EUROPE_CURRICULA } from "./europe";
import { INTERNATIONAL_CURRICULA } from "./international";
import { IRELAND_CURRICULA } from "./ireland";
import { LATIN_AMERICA_CURRICULA } from "./latin-america";
import { MIDDLE_EAST_CURRICULA } from "./middle-east";
import { UK_CURRICULA, UK_YEARS } from "./uk";
import { USA_CURRICULA } from "./usa";
// Relative, so scripts/curricula-status.mjs can load the registry in plain Node.
import { NGSS_NAME_BLOCKED } from "../standards/permissions";

export type { Curriculum, CurriculumVersion, FrameworkId, LocalTerms, Region, RegionId, Release, ReleaseId, YearOption } from "./types";

export const REGIONS: readonly Region[] = [
  { id: "uk", label: "United Kingdom" },
  { id: "british-isles", label: "Channel Islands, Isle of Man and Gibraltar" },
  { id: "ireland", label: "Ireland" },
  { id: "international", label: "International programmes" },
  { id: "australia-nz", label: "Australia and New Zealand" },
  { id: "usa", label: "United States" },
  { id: "canada", label: "Canada" },
  { id: "africa", label: "Africa" },
  { id: "asia", label: "Asia" },
  { id: "caribbean", label: "Caribbean" },
  { id: "europe", label: "Europe" },
  { id: "middle-east", label: "Middle East" },
  { id: "latin-america", label: "Latin America" },
];

/** The Stage 3 batches, each with its own switch (curricula_s3_a and on). */
export const RELEASES: readonly Release[] = [
  { id: "s3-a", label: "Stage 3 batch A: Gulf, Middle East and Türkiye" },
  { id: "s3-b", label: "Stage 3 batch B: Asia" },
  { id: "s3-c", label: "Stage 3 batch C: Europe" },
  { id: "s3-d", label: "Stage 3 batch D: Latin America" },
  { id: "s3-e", label: "Stage 3 batch E: Africa" },
];

export const CURRICULA_REGISTRY: readonly Curriculum[] = [...UK_CURRICULA, ...BRITISH_ISLES_CURRICULA, ...IRELAND_CURRICULA, ...INTERNATIONAL_CURRICULA, ...AUSTRALIA_NZ_CURRICULA, ...USA_CURRICULA, ...CANADA_CURRICULA, ...AFRICA_CURRICULA, ...ASIA_CURRICULA, ...CARIBBEAN_CURRICULA, ...EUROPE_CURRICULA, ...MIDDLE_EAST_CURRICULA, ...LATIN_AMERICA_CURRICULA];

export const UK_CURRICULUM_IDS = ["england", "england-eyfs", "scotland", "wales", "northern-ireland"] as const;

const BY_ID = new Map(CURRICULA_REGISTRY.map((c) => [c.id, c]));
const BY_LABEL = new Map<string, string>();
for (const c of CURRICULA_REGISTRY) {
  for (const label of [c.promptLabel, ...(c.aliases ?? [])]) if (!BY_LABEL.has(label)) BY_LABEL.set(label, c.id);
}
const UK_IDS = new Set<string>(UK_CURRICULUM_IDS);
const REGION_IDS = new Set<string>(REGIONS.map((r) => r.id));
const RELEASE_IDS = new Set<string>(RELEASES.map((r) => r.id));

/** True when the slides wizard offers England's year list (Nursery to Year 13,
 *  plus Adult learners): every curriculum on that list, and a guest or an
 *  unknown value. Northern Ireland and every non-UK system list their own names. */
export function usesUkYearList(value: unknown): boolean {
  const c = getCurriculum(value);
  return !c || c.years === UK_YEARS;
}

/** A known curriculum id, from an id or a label a form has sent; null for
 *  anything else. The value is untrusted: never put it in a prompt unparsed. */
export function parseCurriculum(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (BY_ID.has(value)) return value;
  return BY_LABEL.get(value) ?? null;
}

export function getCurriculum(value: unknown): Curriculum | undefined {
  const id = parseCurriculum(value);
  return id ? BY_ID.get(id) : undefined;
}

export function isUkCurriculum(value: unknown): boolean {
  const id = parseCurriculum(value);
  return id !== null && UK_IDS.has(id);
}

/** The curriculum of a parsed request body: `curriculumId` if it is a known
 *  id, else the `curriculum` label the form sent; null if neither is known. */
export function requestCurriculum(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { curriculumId?: unknown; curriculum?: unknown };
  return parseCurriculum(b.curriculumId) ?? parseCurriculum(b.curriculum);
}

/** The version in force on `now`: the latest one that has started, or the
 *  first if none has yet. */
export function currentVersion(entry: Pick<Curriculum, "versions">, now: Date = new Date()): CurriculumVersion {
  const today = now.toISOString().slice(0, 10);
  let current = entry.versions[0];
  for (const v of entry.versions) if (v.inForceFrom <= today) current = v;
  return current;
}

/** The years a curriculum offers, in order. Unknown ids get England's. */
export function yearsFor(value: unknown): YearOption[] {
  return (getCurriculum(value) ?? UK_CURRICULA[0]).years;
}

/** The stored year if this curriculum offers it, else "". A year saved under
 *  another list (an NI teacher's old "Reception") is never shown or sent. */
export function yearIfOffered(curriculum: unknown, year: string): string {
  return yearsFor(curriculum).some((y) => y.label === year) ? year : "";
}

/**
 * What a form adds to its saved state (tool_runs.input). Nothing for a UK
 * curriculum, so a UK form's state is exactly what it was before and an older
 * run still reads as unchanged.
 */
export function curriculumFormState(value: unknown): { curriculumId?: string } {
  const id = parseCurriculum(value);
  return id && !UK_IDS.has(id) ? { curriculumId: id } : {};
}

/**
 * Whether a teacher may pick `c`. UK ones always; any other only when it has
 * been checked against its official source AND (for an admin, always) its
 * region is switched on, plus its release when it belongs to a Stage 3 batch.
 */
export function isOffered(c: Curriculum, regionsOn: readonly string[], releasesOn: readonly string[], isAdmin: boolean): boolean {
  if (c.region === "uk") return true;
  if (!c.verifiedOn) return false;
  if (isAdmin) return true;
  if (!regionsOn.includes(c.region)) return false;
  return !c.release || releasesOn.includes(c.release);
}

/** The curricula a teacher may pick, in registry order (see isOffered). */
export function visibleCurricula(regionsOn: readonly string[], isAdmin: boolean, releasesOn: readonly string[] = []): Curriculum[] {
  const regions = regionsOn.filter((r) => REGION_IDS.has(r));
  const releases = releasesOn.filter((r) => RELEASE_IDS.has(r));
  return CURRICULA_REGISTRY.filter((c) => isOffered(c, regions, releases, isAdmin));
}

const TERM_LINES: [keyof NonNullable<Curriculum["terms"]>, string][] = [
  ["curriculum", "the National Curriculum"],
  ["stages", "Key Stages"],
  ["exams", "GCSEs, A levels and SATs"],
  ["inspection", "Ofsted"],
  ["send", "SEND, the SEND Code of Practice, EHCPs and the SENCO"],
  ["teacherStandards", "the Teachers' Standards"],
  ["earlyYears", "the EYFS"],
  ["attainment", "the WTS, EXS and GDS bands"],
  ["headteacher", "headteacher"],
];

/**
 * The instruction that tells the model which school system it is writing for,
 * appended as the LAST system message. Empty for a UK curriculum or none.
 */
export function curriculumInstruction(value: unknown, now: Date = new Date()): string {
  const c = getCurriculum(value);
  if (!c || UK_IDS.has(c.id)) return "";

  const version = currentVersion(c, now).label;
  const where = c.place ?? c.state ?? (c.country === "INT" ? "an international school" : "");
  const lines = [
    `SCHOOL SYSTEM: ${c.name} (current version: ${version}).`,
    `This teacher works ${where ? `in ${where} ` : ""}under the ${c.name}. Write for that system: use its year or grade names, its standards and its assessments exactly as its teachers and pupils know them. This overrides any earlier instruction that assumes a school in England or the UK.`,
  ];
  if (c.context) lines.push(c.context);
  // NGSS is a trademark Jooma has no permission to use yet (see
  // app/lib/standards/permissions.ts), so the output must not name it.
  if (NGSS_NAME_BLOCKED && (c.alignment?.frameworks.includes("ngss") || /NGSS|Next Generation Science/i.test(c.context ?? ""))) {
    lines.push(`Do not write "NGSS" or "Next Generation Science Standards" anywhere in the output. Call them "${c.place ?? "the state"}'s science standards" instead, and cite performance expectations by code only (for example 3-PS2-1).`);
  }

  const terms = TERM_LINES.filter(([key]) => c.terms?.[key]);
  if (terms.length) {
    lines.push(
      "Where the instructions above name a UK framework or term, use this system's own instead of it:",
      ...terms.map(([key, uk]) => `- instead of ${uk}: ${c.terms![key]}.`),
      "Where a UK term has no equivalent here, leave it out rather than use the UK one.",
    );
  }
  lines.push("Keep JSON keys, schema field names and enum values exactly as specified.");
  // Last on purpose: the terms list above is full of local names, and a line
  // before it was outweighed (2026-12-02: Chile pupil targets came back in Spanish).
  // This message comes after the language one (and UK English adds none), so a
  // context line like "Schools teach in Turkish" was read as an order to write
  // in Turkish. The output language is a separate setting; naming English
  // outright held where "the language above" alone did not.
  lines.push(
    "This describes the school system only and does not change the output language. Write in the language the instructions above ask for; if they name no language other than English, write in English, even though schools here may teach in another language. This includes titles, headings and everything written for pupils, parents or carers to read.",
  );
  return lines.join("\n");
}

/**
 * Append the curriculum instruction as the final system message. For a UK
 * curriculum (or none) the SAME array is returned untouched.
 */
export function withCurriculum<M extends { role: string }>(messages: M[], value: unknown): M[] {
  const instruction = curriculumInstruction(value);
  if (!instruction) return messages;
  return [...messages, { role: "system", content: instruction } as unknown as M];
}

// ── Region switches ────────────────────────────────────────────────────────
// One boolean app_settings row per region (supabase/migrations/
// 20261114000000_curricula.sql), read through public_settings().

/** The app_settings key that switches a region on. The UK has none. */
export function regionSettingKey(region: RegionId): string | null {
  return region === "uk" ? null : `curricula_${region.replace(/-/g, "_")}`;
}

/** The regions switched on, from public_settings() rows. Only a value of
 *  exactly `true` counts: a malformed row can fail to show a region, never
 *  show one by accident. */
export function regionsFromSettings(rows: unknown): RegionId[] {
  if (!Array.isArray(rows)) return [];
  const on = new Set(
    rows
      .filter((r): r is { key: string; value: unknown } => !!r && typeof r === "object" && typeof (r as { key?: unknown }).key === "string")
      .filter((r) => r.value === true)
      .map((r) => r.key),
  );
  return REGIONS.filter((r) => {
    const key = regionSettingKey(r.id);
    return key !== null && on.has(key);
  }).map((r) => r.id);
}

/** The app_settings key that switches a Stage 3 batch on. */
export function releaseSettingKey(release: ReleaseId): string {
  return `curricula_${release.replace(/-/g, "_")}`;
}

/** The Stage 3 batches switched on, from public_settings() rows. Exactly
 *  `true` only, as for regions. */
export function releasesFromSettings(rows: unknown): ReleaseId[] {
  if (!Array.isArray(rows)) return [];
  const on = new Set(
    rows
      .filter((r): r is { key: string; value: unknown } => !!r && typeof r === "object" && typeof (r as { key?: unknown }).key === "string")
      .filter((r) => r.value === true)
      .map((r) => r.key),
  );
  return RELEASES.filter((r) => on.has(releaseSettingKey(r.id))).map((r) => r.id);
}

// ── A teacher's starting curriculum ────────────────────────────────────────

/** Countries whose own curriculum is the obvious default. */
const COUNTRY_DEFAULT: Record<string, string> = {
  GB: "england",
  JE: "jersey",
  GG: "guernsey",
  IM: "isle-of-man",
  GI: "gibraltar",
  ZA: "south-africa",
  KE: "kenya",
  NG: "nigeria",
  GH: "ghana",
  UG: "uganda",
  IN: "india-cbse",
  PK: "pakistan",
  PH: "philippines",
  MY: "malaysia",
  SG: "singapore",
  HK: "hong-kong",
  JM: "jamaica",
  TT: "trinidad-and-tobago",
  MT: "malta",
  AE: "uae-moe",
  // Stage 3 batch A: picked only once the batch is offered (inferCurriculum
  // returns an offered id or England).
  SA: "saudi-arabia",
  QA: "qatar",
  KW: "kuwait",
  OM: "oman",
  BH: "bahrain",
  JO: "jordan",
  EG: "egypt",
  IL: "israel",
  TR: "turkey",
  // Stage 3 batch B.
  CN: "china",
  JP: "japan",
  KR: "south-korea",
  TW: "taiwan",
  VN: "vietnam",
  TH: "thailand",
  ID: "indonesia",
  LK: "sri-lanka",
  NP: "nepal",
  // Stage 3 batch C.
  AT: "austria",
  BE: "belgium",
  BG: "bulgaria",
  HR: "croatia",
  CY: "cyprus",
  CZ: "czech-republic",
  DK: "denmark",
  EE: "estonia",
  FI: "finland",
  FR: "france",
  DE: "germany",
  GR: "greece",
  HU: "hungary",
  IS: "iceland",
  IT: "italy",
  LV: "latvia",
  LT: "lithuania",
  NL: "netherlands",
  NO: "norway",
  PL: "poland",
  PT: "portugal",
  RO: "romania",
  RS: "serbia",
  SK: "slovakia",
  SI: "slovenia",
  ES: "spain",
  SE: "sweden",
  CH: "switzerland",
  UA: "ukraine",
  // Stage 3 batch D.
  MX: "mexico",
  BR: "brazil",
  AR: "argentina",
  CL: "chile",
  CO: "colombia",
  PE: "peru",
  // Stage 3 batch E.
  ET: "ethiopia",
  RW: "rwanda",
  TZ: "tanzania",
  ZM: "zambia",
  ZW: "zimbabwe",
};

/**
 * The curriculum to start a teacher on when their profile has none: what their
 * browser last picked (ll:curriculum), else their profile country's own, else
 * England. Only ever returns one of `offered`'s ids, or "england".
 */
export function inferCurriculum(
  hints: { savedLabel?: unknown; country?: unknown },
  offered: readonly Curriculum[],
): string {
  const ids = new Set(offered.map((c) => c.id));
  const saved = parseCurriculum(hints.savedLabel);
  if (saved && ids.has(saved)) return saved;
  const byCountry = typeof hints.country === "string" ? COUNTRY_DEFAULT[hints.country] : undefined;
  if (byCountry && ids.has(byCountry)) return byCountry;
  return "england";
}

/** What the picker lists: the offered curricula grouped by region, in
 *  registry order, with empty regions left out. */
export function pickerGroups(offered: readonly Curriculum[]): { region: RegionId; label: string; curricula: Curriculum[] }[] {
  return REGIONS.map((r) => ({ region: r.id, label: r.label, curricula: offered.filter((c) => c.region === r.id) })).filter(
    (g) => g.curricula.length > 0,
  );
}

/**
 * The output language to switch to when a teacher picks `curriculumId`: the
 * curriculum's own, but only if they have never chosen one themselves (no
 * ll:language in storage, `stored` is its raw value). Null means leave it.
 */
export function languageAfterChoosing(curriculumId: unknown, stored: string | null): string | null {
  if (stored !== null) return null;
  const c = getCurriculum(curriculumId);
  if (!c || c.defaultLanguage === "en-GB") return null;
  return c.defaultLanguage;
}
