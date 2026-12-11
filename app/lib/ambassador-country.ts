// Where an ambassador is, and what follows from it (11 December 2026).
//
// The country is profiles.country, the ISO code a teacher picks at
// onboarding. Read on the server for anything that decides (the apply and
// details routes, the ambassador-terms cron) and passed to the forms so they
// show the same thing. A missing or unreadable country keeps the UK rules, so
// a failed lookup never takes an option away from anyone.
//
// Pure, pinned by tests/unit/ambassador-country.spec.ts. Shared by client and
// server.

/**
 * Bank transfer takes a UK sort code and an 8 digit account number. Banks in
 * Jersey, Guernsey and the Isle of Man use UK sort codes; Gibraltar's and
 * Ireland's do not. Everyone else is paid by PayPal.
 */
const UK_BANKING = new Set(["GB", "JE", "GG", "IM"]);

/**
 * Countries whose school year runs with the calendar year, so the long summer
 * holiday covers January. Clause 5's month off is January for these and
 * August for everyone else. Equatorial countries that also run a calendar
 * school year (Kenya, Tanzania, Indonesia's neighbours) break mainly in
 * December or have no long break in January, so they keep August.
 */
const JANUARY_HOLIDAY = new Set([
  // Oceania
  "AU", "NZ", "FJ", "PG", "SB", "VU", "WS", "TO",
  // Southern Africa
  "ZA", "NA", "BW", "LS", "SZ", "ZW", "ZM", "MW", "MZ", "MG", "MU", "AO",
  // South America
  "BR", "AR", "CL", "UY", "PY", "BO", "PE",
]);

export type HolidayMonth = 1 | 8;

/** "GB" from " gb ", null from anything that is not two letters. */
export function normaliseCountry(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(v) ? v : null;
}

/** True when bank transfer to a UK account is offered. Unknown counts as UK. */
export function bankPayoutAllowed(country: unknown): boolean {
  const c = normaliseCountry(country);
  return c === null || UK_BANKING.has(c);
}

/** True when the address is a UK-style one, with a postcode required. */
export function ukAddress(country: unknown): boolean {
  return bankPayoutAllowed(country);
}

/** The month clause 5 does not count, 1 to 12. */
export function holidayMonth(country: unknown): HolidayMonth {
  const c = normaliseCountry(country);
  return c !== null && JANUARY_HOLIDAY.has(c) ? 1 : 8;
}

export function holidayMonthName(country: unknown): "January" | "August" {
  return holidayMonth(country) === 1 ? "January" : "August";
}

let regionNames: Intl.DisplayNames | null = null;

/** "Australia" from "AU"; null for none or a code nobody recognises. */
export function countryName(country: unknown): string | null {
  const c = normaliseCountry(country);
  if (!c) return null;
  try {
    regionNames ??= new Intl.DisplayNames(["en-GB"], { type: "region", fallback: "none" });
    return regionNames.of(c) ?? null;
  } catch {
    return null;
  }
}
