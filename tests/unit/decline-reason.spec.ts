import { test, expect } from "@playwright/test";
import { describeDecline, failureReasonFor, type DeclineLike } from "@/app/lib/billing/decline-reason";

/*
 * Why a card payment failed, in words an admin can act on.
 *
 * Stripe keeps the reason on the payment intent's last_payment_error: a
 * decline_code from the bank and sometimes an advice_code saying whether to
 * retry. Until December the webhook stored "Payment failed" for every one.
 *
 * Edge cases: a decline code with advice, without advice, an authentication
 * failure that has no decline_code, an unknown code with Stripe's message, an
 * unknown code with no message, null and an empty object. And the status rule:
 * only a failed payment gets a reason; a write-off keeps the one it had.
 */

test.describe("describeDecline", () => {
  test("insufficient funds with retry advice", () => {
    expect(
      describeDecline({ code: "card_declined", decline_code: "insufficient_funds", advice_code: "try_again_later" }),
    ).toBe("Insufficient funds. The bank says try again later.");
  });

  test("insufficient funds without advice says only that", () => {
    expect(describeDecline({ code: "card_declined", decline_code: "insufficient_funds" })).toBe("Insufficient funds.");
  });

  test("expired card", () => {
    expect(describeDecline({ code: "expired_card" })).toBe("Card expired.");
    expect(describeDecline({ code: "card_declined", decline_code: "expired_card" })).toBe("Card expired.");
  });

  test("lost or stolen card with do not retry advice", () => {
    for (const decline_code of ["lost_card", "stolen_card"]) {
      expect(describeDecline({ code: "card_declined", decline_code, advice_code: "do_not_try_again" })).toBe(
        "Card reported lost or stolen. The bank says do not retry.",
      );
    }
  });

  test("a security check the teacher did not finish", () => {
    expect(describeDecline({ code: "authentication_required" })).toBe(
      "The bank asked for a security check the teacher did not complete.",
    );
    expect(describeDecline({ code: "card_declined", decline_code: "authentication_required" })).toBe(
      "The bank asked for a security check the teacher did not complete.",
    );
  });

  test("wrong security code", () => {
    expect(describeDecline({ code: "incorrect_cvc" })).toBe("Wrong security code.");
  });

  test("a bank that gives no reason", () => {
    expect(describeDecline({ code: "card_declined", decline_code: "do_not_honor" })).toBe(
      "Declined by the bank, no reason given.",
    );
    expect(describeDecline({ code: "card_declined", decline_code: "generic_decline" })).toBe(
      "Declined by the bank, no reason given.",
    );
    expect(describeDecline({ code: "card_declined" })).toBe("Declined by the bank, no reason given.");
  });

  test("confirm card data advice asks for the card again", () => {
    expect(
      describeDecline({ code: "card_declined", decline_code: "do_not_honor", advice_code: "confirm_card_data" }),
    ).toBe("Declined by the bank, no reason given. The teacher needs to re-enter their card details.");
  });

  test("an unknown code falls back to Stripe's message", () => {
    expect(describeDecline({ code: "something_new", message: "Your card was declined for a new reason." })).toBe(
      "Your card was declined for a new reason.",
    );
  });

  test("nothing to go on says Payment failed", () => {
    expect(describeDecline(null)).toBe("Payment failed");
    expect(describeDecline(undefined)).toBe("Payment failed");
    expect(describeDecline({})).toBe("Payment failed");
    expect(describeDecline({ code: "something_new" })).toBe("Payment failed");
  });

  test("no reason contains an em or en dash", () => {
    const cases: (DeclineLike | null)[] = [
      { decline_code: "insufficient_funds", advice_code: "try_again_later" },
      { decline_code: "lost_card", advice_code: "do_not_try_again" },
      { decline_code: "stolen_card" },
      { decline_code: "expired_card" },
      { code: "expired_card" },
      { code: "authentication_required" },
      { code: "incorrect_cvc" },
      { decline_code: "do_not_honor", advice_code: "confirm_card_data" },
      { code: "card_declined" },
      { code: "processing_error" },
      { decline_code: "card_velocity_exceeded" },
      null,
    ];
    for (const c of cases) expect(describeDecline(c)).not.toMatch(/[–—]/);
  });
});

test.describe("failureReasonFor", () => {
  const decline: DeclineLike = { code: "card_declined", decline_code: "insufficient_funds" };

  test("a failed payment gets the decline in words", () => {
    expect(failureReasonFor("failed", decline)).toBe("Insufficient funds.");
    expect(failureReasonFor("failed", null)).toBe("Payment failed");
  });

  test("paid and void clear the reason", () => {
    expect(failureReasonFor("paid", decline)).toBeNull();
    expect(failureReasonFor("void", decline)).toBeNull();
  });

  test("a write-off leaves the stored reason alone", () => {
    expect(failureReasonFor("written_off", decline)).toBeUndefined();
    expect(failureReasonFor("written_off", null)).toBeUndefined();
  });
});
