import { test, expect } from "@playwright/test";
import {
  bankPayoutAllowed,
  countryName,
  holidayMonth,
  holidayMonthName,
  normaliseCountry,
  ukAddress,
} from "@/app/lib/ambassador-country";

/*
 * Ambassadors outside the UK (11 December 2026, owner's decisions):
 *   - Bank transfer needs a UK sort code and account number, so it is offered
 *     only in the UK and the islands whose banks use UK sort codes. Everyone
 *     else is paid by PayPal.
 *   - Clause 5's holiday month follows where they teach: January in the
 *     southern hemisphere, August everywhere else.
 * The country is profiles.country, an ISO code chosen at onboarding. A missing
 * one keeps the UK behaviour, so a failed lookup never takes an option away.
 */

test.describe("normaliseCountry", () => {
  test("reads an ISO code in any case and rejects anything else", () => {
    expect(normaliseCountry("GB")).toBe("GB");
    expect(normaliseCountry(" au ")).toBe("AU");
    expect(normaliseCountry("")).toBeNull();
    expect(normaliseCountry(null)).toBeNull();
    expect(normaliseCountry(undefined)).toBeNull();
    expect(normaliseCountry("United Kingdom")).toBeNull();
    expect(normaliseCountry("G1")).toBeNull();
    expect(normaliseCountry(44)).toBeNull();
  });
});

test.describe("bank payouts", () => {
  test("are offered in the UK and the islands that use UK sort codes", () => {
    for (const c of ["GB", "gb", "JE", "GG", "IM"]) expect(bankPayoutAllowed(c), c).toBe(true);
  });

  test("are not offered anywhere else, Ireland and Gibraltar included", () => {
    for (const c of ["IE", "GI", "US", "AU", "AE", "FR", "ZA"]) expect(bankPayoutAllowed(c), c).toBe(false);
  });

  test("stay offered when the country is unknown", () => {
    expect(bankPayoutAllowed(null)).toBe(true);
    expect(bankPayoutAllowed("")).toBe(true);
    expect(bankPayoutAllowed("nonsense")).toBe(true);
  });
});

test.describe("UK-style address", () => {
  test("follows the same countries as bank payouts", () => {
    expect(ukAddress("GB")).toBe(true);
    expect(ukAddress("JE")).toBe(true);
    expect(ukAddress(null)).toBe(true);
    expect(ukAddress("AE")).toBe(false);
    expect(ukAddress("HK")).toBe(false);
  });
});

test.describe("holiday month", () => {
  test("is August in the northern hemisphere and when unknown", () => {
    for (const c of ["GB", "US", "CA", "FR", "AE", "IN", "KE", "SG", null, "", "XX"]) {
      expect(holidayMonth(c), String(c)).toBe(8);
      expect(holidayMonthName(c), String(c)).toBe("August");
    }
  });

  test("is January where the school year runs with the calendar year in the south", () => {
    for (const c of ["AU", "NZ", "ZA", "BR", "AR", "CL", "UY", "PE", "NA", "BW", "ZW", "au"]) {
      expect(holidayMonth(c), c).toBe(1);
      expect(holidayMonthName(c), c).toBe("January");
    }
  });
});

test.describe("countryName", () => {
  test("names a known country and gives null for none", () => {
    expect(countryName("AU")).toBe("Australia");
    expect(countryName("ae")).toBe("United Arab Emirates");
    expect(countryName(null)).toBeNull();
    expect(countryName("nonsense")).toBeNull();
  });
});
