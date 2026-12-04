import { test, expect } from "@playwright/test";
import {
  NOTICE_DAYS,
  endOptions,
  endedImmediately,
  noticeEndsAt,
  type EndFacts,
} from "@/app/lib/ambassador-ending";

/*
 * Ending an ambassador from the admin console (agreement clauses 3 and 9).
 *
 * Clause 3: either side may end early with 30 days' written notice, so commission
 * on existing subscribers runs to the notice end. Clause 9: a broken rule ends it
 * at once and forfeits the unpaid balance, so the agreement end date is the
 * moment it ended. The commission rule (paid after agreement end earns nothing)
 * then does the rest, which is why these dates matter.
 */

const NOW = new Date("2026-12-04T12:00:00Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);
const iso = (days: number) => at(days).toISOString();

const facts = (over: Partial<EndFacts> = {}): EndFacts => ({
  status: "active",
  agreement_ends_at: iso(200),
  ended_at: null,
  ...over,
});

test.describe("the notice end date", () => {
  test("is 30 days from now", () => {
    expect(NOTICE_DAYS).toBe(30);
    expect(noticeEndsAt(NOW, at(200)).toISOString()).toBe(iso(30));
  });

  test("never runs past the agreement's own end", () => {
    expect(noticeEndsAt(NOW, at(10)).toISOString()).toBe(iso(10));
  });

  test("with no agreement end on file, is still 30 days", () => {
    expect(noticeEndsAt(NOW, null).toISOString()).toBe(iso(30));
  });
});

test.describe("which ending an admin may choose", () => {
  test("a live ambassador can be given notice or ended for a broken rule", () => {
    expect(endOptions(facts(), NOW)).toEqual({ notice: true, breach: true });
  });

  test("a paused ambassador too", () => {
    expect(endOptions(facts({ status: "paused" }), NOW)).toEqual({ notice: true, breach: true });
  });

  test("during a notice period, only the broken rule ending is left", () => {
    const f = facts({ status: "ended", ended_at: iso(-3), agreement_ends_at: iso(27) });
    expect(endOptions(f, NOW)).toEqual({ notice: false, breach: true });
  });

  test("ended for inactivity, with the agreement still running: broken rule only", () => {
    const f = facts({ status: "ended", ended_at: iso(-40), agreement_ends_at: iso(100) });
    expect(endOptions(f, NOW)).toEqual({ notice: false, breach: true });
  });

  test("once the agreement has run out, nothing", () => {
    expect(endOptions(facts({ agreement_ends_at: iso(-1) }), NOW)).toEqual({ notice: false, breach: false });
    const ended = facts({ status: "ended", ended_at: iso(-31), agreement_ends_at: iso(-1) });
    expect(endOptions(ended, NOW)).toEqual({ notice: false, breach: false });
  });

  test("already ended at once: nothing more to do", () => {
    const f = facts({ status: "ended", ended_at: iso(-1), agreement_ends_at: iso(-1) });
    expect(endOptions(f, NOW)).toEqual({ notice: false, breach: false });
  });

  test("an agreement end exactly now counts as run out", () => {
    expect(endOptions(facts({ agreement_ends_at: NOW.toISOString() }), NOW)).toEqual({
      notice: false,
      breach: false,
    });
  });
});

test.describe("telling an immediate ending from the others", () => {
  test("agreement end at the moment it ended: immediate", () => {
    expect(endedImmediately(facts({ status: "ended", ended_at: iso(-2), agreement_ends_at: iso(-2) }))).toBe(true);
  });

  test("a few seconds apart still reads as immediate", () => {
    const ended = at(-2);
    const ends = new Date(ended.getTime() + 5_000);
    expect(
      endedImmediately(facts({ status: "ended", ended_at: ended.toISOString(), agreement_ends_at: ends.toISOString() })),
    ).toBe(true);
  });

  test("with notice: not immediate", () => {
    expect(endedImmediately(facts({ status: "ended", ended_at: iso(-2), agreement_ends_at: iso(28) }))).toBe(false);
  });

  test("not ended, or missing dates: not immediate", () => {
    expect(endedImmediately(facts())).toBe(false);
    expect(endedImmediately(facts({ status: "ended", ended_at: null, agreement_ends_at: iso(-2) }))).toBe(false);
    expect(endedImmediately(facts({ status: "ended", ended_at: iso(-2), agreement_ends_at: null }))).toBe(false);
  });
});
