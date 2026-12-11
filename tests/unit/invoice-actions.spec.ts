import { test, expect } from "@playwright/test";
import { invoiceActions, writeOffStep, WRITE_OFF_REASONS, writeOffReasonLabel } from "@/app/lib/admin/invoice-actions";

/*
 * Which buttons a payment gets on Admin, Payments & invoices, and what the
 * write-off route does for each state the Stripe invoice can be in.
 *
 * Edge cases: Mark paid only ever on a school invoice (on a card it changed
 * our row and left Stripe saying the money was owed); a failed top-up can be
 * written off but has no plan to email about; nothing on paid, void,
 * refunded or written off rows. Stripe already paid or voided between page
 * load and click: refuse. Already uncollectible (written off in Stripe, our
 * row behind): carry on. No Stripe invoice at all: our row only.
 */

test.describe("invoiceActions", () => {
  test("a failed card payment can be written off or emailed about, never marked paid", () => {
    expect(invoiceActions({ type: "card", status: "failed" })).toEqual(["write_off", "email"]);
  });

  test("a failed top-up can be written off, with no plan to email about", () => {
    expect(invoiceActions({ type: "topup", status: "failed" })).toEqual(["write_off"]);
  });

  test("an open school invoice is marked paid by hand", () => {
    for (const status of ["draft", "sent", "overdue", "failed"]) {
      expect(invoiceActions({ type: "school", status })).toEqual(["mark_paid"]);
    }
  });

  test("finished rows offer nothing", () => {
    for (const type of ["card", "topup", "school"]) {
      for (const status of ["paid", "void", "refunded", "written_off"]) {
        expect(invoiceActions({ type, status })).toEqual([]);
      }
    }
  });

  test("an open card or top-up row that is not failed offers nothing", () => {
    expect(invoiceActions({ type: "card", status: "sent" })).toEqual([]);
    expect(invoiceActions({ type: "topup", status: "draft" })).toEqual([]);
  });
});

test.describe("writeOffStep", () => {
  test("an open Stripe invoice is marked uncollectible", () => {
    expect(writeOffStep("open")).toBe("mark_uncollectible");
  });
  test("already uncollectible carries on", () => {
    expect(writeOffStep("uncollectible")).toBe("already_uncollectible");
  });
  test("no Stripe invoice: our row only", () => {
    expect(writeOffStep(null)).toBe("no_stripe");
  });
  test("paid or voided in Stripe is refused", () => {
    expect(writeOffStep("paid")).toBe("refuse_paid");
    expect(writeOffStep("void")).toBe("refuse_void");
  });
  test("a draft is refused rather than guessed at", () => {
    expect(writeOffStep("draft")).toBe("refuse_void");
  });
});

test.describe("WRITE_OFF_REASONS", () => {
  test("the four reasons the owner approved, in order, matching the database", () => {
    expect(WRITE_OFF_REASONS).toEqual([
      { id: "plan_ended", label: "Plan already ended" },
      { id: "teacher_stopped", label: "Teacher asked to stop" },
      { id: "duplicate", label: "Duplicate or test charge" },
      { id: "other", label: "Other" },
    ]);
  });
  test("labels for stored reasons, and an unknown one shown as is", () => {
    expect(writeOffReasonLabel("duplicate")).toBe("Duplicate or test charge");
    expect(writeOffReasonLabel("something")).toBe("something");
    expect(writeOffReasonLabel(null)).toBe("No reason given");
  });
});
