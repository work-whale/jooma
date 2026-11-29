import { test, expect } from "@playwright/test";
import {
  CYBER_MONDAY,
  cyberMondayActive,
  cyberMondayAudience,
  cyberMondayCheckoutApplies,
  cyberMondayPence,
  cyberMondaySessionExpiry,
  cyberMondaySwitchCoupon,
  cyberMondayYearly,
  cyberMondayMaxSavingPercent,
} from "@/app/lib/cyber-monday";
import { pricingCards } from "@/app/lib/pricing-view";
import { planCardPricing, planChargeLine } from "@/app/lib/plan-copy";

/*
 * Cyber Monday 2026: 50% off the first year of every yearly plan, until the
 * midnight that ends Sunday 6 December (UK, which is UTC in December).
 *
 * The prices are pinned to what Stripe actually charged in the test-mode
 * sandbox (2026-11-30): it rounds the discount half up, so 50% of £47.99 takes
 * £24.00 off and charges £23.99. A page that showed £24.00 would quote more
 * than the statement.
 */

const BEFORE = new Date("2026-11-30T09:00:00Z");
const LAST_SECOND = new Date("2026-12-06T23:59:59Z");
const DEADLINE = new Date("2026-12-07T00:00:00Z");
const AFTER = new Date("2026-12-08T12:00:00Z");

test.describe("the window", () => {
  test("is open before the deadline and up to its last second", () => {
    expect(cyberMondayActive(BEFORE)).toBe(true);
    expect(cyberMondayActive(LAST_SECOND)).toBe(true);
  });

  test("is shut at midnight exactly and after", () => {
    expect(cyberMondayActive(DEADLINE)).toBe(false);
    expect(cyberMondayActive(AFTER)).toBe(false);
  });

  test("an invalid date reads as shut, never open", () => {
    expect(cyberMondayActive(new Date("nonsense"))).toBe(false);
  });

  test("ends at Monday 00:00 UTC, the end of Sunday in the UK", () => {
    expect(CYBER_MONDAY.endsAt).toBe("2026-12-07T00:00:00Z");
    expect(CYBER_MONDAY.code).toBe("CYBERMONDAY");
    expect(CYBER_MONDAY.percentOff).toBe(50);
  });
});

test.describe("prices, as Stripe charges them", () => {
  test("rounds the discount half up, like Stripe", () => {
    expect(cyberMondayPence(4799)).toBe(2399);
    expect(cyberMondayPence(7199)).toBe(3599);
    expect(cyberMondayPence(14399)).toBe(7199);
    expect(cyberMondayPence(4800)).toBe(2400);
  });

  test("yearly figures for every plan match the sandbox charge", () => {
    expect(cyberMondayYearly("standard")).toEqual({
      normal: 47.99,
      now: 23.99,
      perMonth: 1.99,
      monthly: 4.99,
      twelveMonthly: 59.88,
      saveVsYear: 24,
      saveVsMonthly: 35.89,
    });
    expect(cyberMondayYearly("pro")).toMatchObject({ normal: 71.99, now: 35.99, perMonth: 2.99, saveVsMonthly: 59.89 });
    expect(cyberMondayYearly("max")).toMatchObject({ normal: 143.99, now: 71.99, perMonth: 5.99, saveVsMonthly: 95.89 });
  });

  test("the best saving against monthly, for the toggle pill", () => {
    // Pro: 35.99 against 95.88 is 62% off. Max: 71.99 against 167.88 is 57%.
    expect(cyberMondayMaxSavingPercent()).toBe(62);
  });
});

test.describe("who sees what", () => {
  const base = { plan: "free", hasSubscription: false, interval: "month", ending: false, comped: false } as const;

  test("no plan, a trial, or a lapsed subscriber is a buyer, pitched Pro", () => {
    expect(cyberMondayAudience({ ...base })).toEqual({ audience: "buyer", plan: "pro" });
    expect(cyberMondayAudience({ ...base, plan: "pro_trial" })).toEqual({ audience: "buyer", plan: "pro" });
    // Lapsed: plan row may still say standard but nothing live.
    expect(cyberMondayAudience({ ...base, plan: "standard" })).toEqual({ audience: "buyer", plan: "pro" });
  });

  test("a live monthly subscriber is pitched the yearly version of their own plan", () => {
    expect(cyberMondayAudience({ ...base, plan: "standard", hasSubscription: true })).toEqual({
      audience: "monthly",
      plan: "standard",
    });
    expect(cyberMondayAudience({ ...base, plan: "max", hasSubscription: true })).toEqual({ audience: "monthly", plan: "max" });
  });

  test("someone already yearly is never sold what they have", () => {
    expect(cyberMondayAudience({ ...base, plan: "pro", hasSubscription: true, interval: "year" })).toEqual({
      audience: "annual",
      plan: "pro",
    });
  });

  test("school accounts and ending subscriptions see nothing", () => {
    expect(cyberMondayAudience({ ...base, plan: "school" }).audience).toBe("none");
    expect(cyberMondayAudience({ ...base, plan: "pro", hasSubscription: true, ending: true }).audience).toBe("none");
  });

  test("an ambassador on their free year is a buyer, not a monthly payer", () => {
    expect(cyberMondayAudience({ ...base, plan: "pro", hasSubscription: true, comped: true })).toEqual({
      audience: "buyer",
      plan: "pro",
    });
  });
});

test.describe("checkout", () => {
  test("applies on yearly in the window only", () => {
    expect(cyberMondayCheckoutApplies("year", BEFORE)).toBe(true);
    expect(cyberMondayCheckoutApplies("year", LAST_SECOND)).toBe(true);
    expect(cyberMondayCheckoutApplies("month", BEFORE)).toBe(false);
    expect(cyberMondayCheckoutApplies("year", DEADLINE)).toBe(false);
    expect(cyberMondayCheckoutApplies("year", AFTER)).toBe(false);
  });

  test("a session opened near the deadline closes with the offer", () => {
    const nowSec = Math.floor(Date.parse("2026-12-06T22:00:00Z") / 1000);
    expect(cyberMondaySessionExpiry(nowSec)).toBe(Math.floor(DEADLINE.getTime() / 1000));
  });

  test("never sooner than Stripe's 30 minute minimum", () => {
    const nowSec = Math.floor(Date.parse("2026-12-06T23:50:00Z") / 1000);
    expect(cyberMondaySessionExpiry(nowSec)).toBe(nowSec + 31 * 60);
  });

  test("more than a day out, Stripe's default expiry is left alone", () => {
    expect(cyberMondaySessionExpiry(Math.floor(BEFORE.getTime() / 1000))).toBeNull();
  });
});

test.describe("monthly to yearly switch", () => {
  test("gets the coupon on the way to yearly in the window", () => {
    expect(cyberMondaySwitchCoupon("year", BEFORE)).toBe("CYBERMONDAY-2026");
  });

  test("never on the way to monthly, and never after the deadline", () => {
    expect(cyberMondaySwitchCoupon("month", BEFORE)).toBeNull();
    expect(cyberMondaySwitchCoupon("year", DEADLINE)).toBeNull();
  });
});


test.describe("landing price cards", () => {
  test("yearly in the offer leads with the first year, normal price struck", () => {
    const pro = pricingCards("year", { cyberMonday: true }).find((c) => c.id === "pro")!;
    expect(pro.price).toBe("£35.99");
    expect(pro.per).toBe("for your first year");
    expect(pro.was).toBe("£71.99");
    expect(pro.note).toBe("£2.99 a month. Then £71.99 a year");
  });

  test("monthly cards and the free card are untouched by the offer", () => {
    const on = pricingCards("month", { cyberMonday: true });
    const off = pricingCards("month");
    expect(on).toEqual(off);
    expect(pricingCards("year", { cyberMonday: true }).find((c) => c.id === "free")!.was).toBeUndefined();
  });

  test("without the offer, yearly cards are as before with nothing struck", () => {
    const pro = pricingCards("year").find((c) => c.id === "pro")!;
    expect(pro.price).toBe("£5.99");
    expect(pro.was).toBeUndefined();
  });
});

test.describe("in-app plan cards", () => {
  test("yearly in the offer: first year price, normal struck, what follows", () => {
    expect(planCardPricing("standard", "year", null, { cyberMonday: true })).toEqual({
      price: "£23.99",
      per: "for your first year",
      was: "£47.99",
      saving: "50% off",
      note: "Then £47.99 a year",
    });
  });

  test("monthly cards ignore the offer, an ambassador discount still shows", () => {
    expect(planCardPricing("pro", "month", null, { cyberMonday: true })).toEqual(planCardPricing("pro", "month"));
    const coded = planCardPricing("pro", "month", { percentOff: 20 }, { cyberMonday: true });
    expect(coded.per).toBe("for your first month");
  });

  test("the charge line says what is taken today", () => {
    expect(planChargeLine("max", "year", null, { cyberMonday: true })).toBe(
      "You will be charged £71.99 today, then £143.99 a year",
    );
    expect(planChargeLine("max", "year")).toBe("You will be charged £143.99 today, then £143.99 a year");
    expect(planChargeLine("max", "month", null, { cyberMonday: true })).toBe(
      "You will be charged £13.99 today, then £13.99 a month",
    );
  });
});
