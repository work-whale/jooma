import { test, expect } from "@playwright/test";
import {
  ADMIN_NOTES_MAX,
  agreementHistory,
  ambassadorState,
  groupAcceptances,
  reviewExpiredAt,
  validateAdminNotes,
  type StateFacts,
} from "@/app/lib/ambassador-profile";

/*
 * The approved ambassador's profile in the admin console: the state label, the
 * admin note rules, and the agreement history.
 */

const NOW = new Date("2026-12-04T12:00:00Z");
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

const live = (over: Partial<StateFacts> = {}): StateFacts => ({
  status: "active",
  agreement_ends_at: iso(200),
  review_started_at: null,
  review_deadline: null,
  ...over,
});

test.describe("the state of an ambassador", () => {
  test("is Live when active, inside the agreement and not under review", () => {
    expect(ambassadorState(live(), NOW)).toEqual({ label: "Live", tone: "ok" });
  });

  test("is Live when there is no agreement end date on file", () => {
    expect(ambassadorState(live({ agreement_ends_at: null }), NOW).label).toBe("Live");
  });

  test("is Paused when paused, and for any status that is not active or ended", () => {
    expect(ambassadorState(live({ status: "paused" }), NOW)).toEqual({ label: "Paused", tone: "plain" });
    expect(ambassadorState(live({ status: "something-else" }), NOW).label).toBe("Paused");
  });

  test("is Ended for inactivity when ended, even with the agreement still running", () => {
    expect(ambassadorState(live({ status: "ended" }), NOW)).toEqual({ label: "Ended for inactivity", tone: "warn" });
  });

  test("is Ended once the agreement date has passed, and Live on the date itself", () => {
    expect(ambassadorState(live({ agreement_ends_at: iso(-1) }), NOW)).toEqual({ label: "Ended", tone: "warn" });
    expect(ambassadorState(live({ agreement_ends_at: NOW.toISOString() }), NOW).label).toBe("Live");
  });

  test("a paused ambassador past the agreement end is still Paused, not Ended", () => {
    expect(ambassadorState(live({ status: "paused", agreement_ends_at: iso(-30) }), NOW).label).toBe("Paused");
  });

  test("is Under review while the deadline is ahead, Review expired once it has passed", () => {
    const started = iso(-10);
    expect(ambassadorState(live({ review_started_at: started, review_deadline: iso(4) }), NOW)).toEqual({
      label: "Under review",
      tone: "warn",
    });
    expect(ambassadorState(live({ review_started_at: started, review_deadline: iso(-1) }), NOW).label).toBe(
      "Review expired",
    );
  });

  test("an ended agreement wins over an expired review", () => {
    const s = live({ agreement_ends_at: iso(-1), review_started_at: iso(-30), review_deadline: iso(-5) });
    expect(ambassadorState(s, NOW).label).toBe("Ended");
  });
});

test.describe("an expired review", () => {
  test("needs an active ambassador with a deadline that has passed", () => {
    expect(reviewExpiredAt({ status: "active", review_deadline: iso(-1) }, NOW)).toBe(true);
    expect(reviewExpiredAt({ status: "active", review_deadline: NOW.toISOString() }, NOW)).toBe(true);
    expect(reviewExpiredAt({ status: "active", review_deadline: iso(1) }, NOW)).toBe(false);
    expect(reviewExpiredAt({ status: "active", review_deadline: null }, NOW)).toBe(false);
    expect(reviewExpiredAt({ status: "paused", review_deadline: iso(-1) }, NOW)).toBe(false);
    expect(reviewExpiredAt({ status: "ended", review_deadline: iso(-1) }, NOW)).toBe(false);
  });
});

test.describe("the admin note", () => {
  test("is trimmed and kept", () => {
    expect(validateAdminNotes("  Met at BETT, lovely.  ")).toEqual({ ok: true, notes: "Met at BETT, lovely." });
  });

  test("keeps line breaks inside the note", () => {
    expect(validateAdminNotes("one\ntwo")).toEqual({ ok: true, notes: "one\ntwo" });
  });

  test("blank or whitespace clears the note", () => {
    expect(validateAdminNotes("")).toEqual({ ok: true, notes: null });
    expect(validateAdminNotes("   \n\t ")).toEqual({ ok: true, notes: null });
  });

  test("allows exactly the maximum and refuses one more", () => {
    expect(validateAdminNotes("a".repeat(ADMIN_NOTES_MAX))).toEqual({ ok: true, notes: "a".repeat(ADMIN_NOTES_MAX) });
    const over = validateAdminNotes("a".repeat(ADMIN_NOTES_MAX + 1));
    expect(over.ok).toBe(false);
  });

  test("counts the length after trimming, so padding does not use up the allowance", () => {
    const padded = `  ${"a".repeat(ADMIN_NOTES_MAX)}  `;
    expect(validateAdminNotes(padded)).toEqual({ ok: true, notes: "a".repeat(ADMIN_NOTES_MAX) });
  });

  test("refuses anything that is not text", () => {
    for (const bad of [undefined, null, 5, {}, ["x"], true]) {
      expect(validateAdminNotes(bad).ok).toBe(false);
    }
  });
});

test.describe("the agreement history", () => {
  const signed = { version: "0.3", signature_name: "Priya Raman", signed_at: "2026-10-20T09:00:00Z" };

  test("is just the signature when nothing was accepted later", () => {
    expect(agreementHistory(signed, [])).toEqual([
      { kind: "signed", version: "0.3", name: "Priya Raman", at: "2026-10-20T09:00:00Z" },
    ]);
  });

  test("lists later acceptances after the signature, oldest first", () => {
    const h = agreementHistory(signed, [
      { version: "0.5", signature_name: "Priya R Raman", accepted_at: "2026-11-25T10:00:00Z" },
      { version: "0.4", signature_name: "Priya Raman", accepted_at: "2026-11-02T10:00:00Z" },
    ]);
    expect(h.map((e) => [e.kind, e.version, e.name])).toEqual([
      ["signed", "0.3", "Priya Raman"],
      ["accepted", "0.4", "Priya Raman"],
      ["accepted", "0.5", "Priya R Raman"],
    ]);
  });

  test("keeps the original signature first even if an acceptance carries an earlier time", () => {
    const h = agreementHistory(signed, [
      { version: "0.5", signature_name: "Priya Raman", accepted_at: "2026-01-01T00:00:00Z" },
    ]);
    expect(h[0].kind).toBe("signed");
  });

  test("does not change the list it was given", () => {
    const acceptances = [
      { version: "0.5", signature_name: "P", accepted_at: "2026-11-25T10:00:00Z" },
      { version: "0.4", signature_name: "P", accepted_at: "2026-11-02T10:00:00Z" },
    ];
    agreementHistory(signed, acceptances);
    expect(acceptances[0].version).toBe("0.5");
  });
});

test.describe("grouping acceptances by application", () => {
  test("collects each application's acceptances and gives an empty list to one with none", () => {
    const out = groupAcceptances([
      { application_id: "a1", signed_version: "0.3", version: "0.4", signature_name: "P", accepted_at: "2026-11-02T10:00:00Z" },
      { application_id: "a1", signed_version: "0.3", version: "0.5", signature_name: "P", accepted_at: "2026-11-25T10:00:00Z" },
      { application_id: "a2", signed_version: "0.5", version: null, signature_name: null, accepted_at: null },
    ]);
    expect(out.a1.map((x) => x.version)).toEqual(["0.4", "0.5"]);
    expect(out.a2).toEqual([]);
    expect(out.a3).toBeUndefined();
  });

  test("a missing signature name becomes an empty string, not undefined", () => {
    const out = groupAcceptances([
      { application_id: "a1", signed_version: "0.3", version: "0.5", signature_name: null, accepted_at: "2026-11-25T10:00:00Z" },
    ]);
    expect(out.a1[0].signature_name).toBe("");
  });
});
