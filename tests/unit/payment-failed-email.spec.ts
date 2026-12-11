import { test, expect } from "@playwright/test";
import { paymentFailedEmailKind, PAYMENT_FAILED_EMAIL_LABEL } from "@/app/lib/billing/payment-failed-email";
import { paymentFailedPlanEndedTemplate } from "@/app/lib/email-templates/paymentFailedPlanEnded";
import { SAMPLE_PARAMS } from "@/app/lib/email-templates/samples";

/*
 * "Email teacher" on a failed card payment picks the email from the
 * subscription's state in Stripe:
 *   still being retried  -> the existing E14 "Update card"
 *   already ended        -> "moved to Free, come back any time" (nothing owed)
 *   active again         -> nothing; the teacher has paid
 *
 * Edge cases: every retrying state, every ended state including no
 * subscription at all, active and trialing, and a status Stripe adds later
 * (never emailed, rather than guessed). The come-back email: the owner's
 * approved wording, the button to /pricing, no money in it, no dashes, and
 * the admin's override replacing only the body.
 */

test.describe("paymentFailedEmailKind", () => {
  test("still being retried: update card", () => {
    expect(paymentFailedEmailKind("past_due")).toBe("update_card");
    expect(paymentFailedEmailKind("unpaid")).toBe("update_card");
  });

  test("plan already ended, or never had one: come back", () => {
    expect(paymentFailedEmailKind("canceled")).toBe("plan_ended");
    expect(paymentFailedEmailKind("incomplete_expired")).toBe("plan_ended");
    expect(paymentFailedEmailKind(null)).toBe("plan_ended");
  });

  test("active again: nothing to send", () => {
    expect(paymentFailedEmailKind("active")).toBeNull();
    expect(paymentFailedEmailKind("trialing")).toBeNull();
  });

  test("a status we do not know: nothing, rather than a guess", () => {
    expect(paymentFailedEmailKind("incomplete")).toBeNull();
    expect(paymentFailedEmailKind("paused")).toBeNull();
    expect(paymentFailedEmailKind("something_new")).toBeNull();
  });

  test("labels the confirm box shows", () => {
    expect(PAYMENT_FAILED_EMAIL_LABEL).toEqual({
      update_card: "Update card reminder",
      plan_ended: "Moved to Free, come back any time",
    });
  });
});

test.describe("payment_failed_plan_ended email", () => {
  const email = paymentFailedPlanEndedTemplate(SAMPLE_PARAMS.payment_failed_plan_ended);

  // Registration in TEMPLATES is enforced by its Record<EmailTemplateKey, ...>
  // type; the registry itself is server-only and cannot load here.
  test("has a preview sample", () => {
    expect(SAMPLE_PARAMS.payment_failed_plan_ended).toEqual({ firstName: "Priya" });
  });

  test("says what the owner approved", () => {
    expect(email.subject).toBe("Your payment didn't go through");
    expect(email.html).toContain("Your account has moved to Free");
    expect(email.html).toContain(
      "We tried a few times but couldn&rsquo;t take the payment for your Jooma plan, so your account has moved to Free.",
    );
    expect(email.html).toContain("Nothing is owed, and everything you made is still in your library.");
    expect(email.html).toContain("Want your plan back? You can pick one any time.");
    expect(email.html).toContain("Think this is a mistake? Just reply to this email.");
  });

  test("the button says See plans and opens pricing", () => {
    expect(email.html).toMatch(/href="[^"]*\/pricing"[^>]*>See plans</);
  });

  test("asks for no money and has no dashes", () => {
    expect(email.html).not.toContain("£");
    expect(email.html).not.toMatch(/[–—]|&mdash;|&ndash;/);
    expect(email.subject).not.toMatch(/[–—]/);
  });

  test("greets by first name when there is one, and escapes it", () => {
    expect(paymentFailedPlanEndedTemplate({ firstName: "Priya" }).html).toContain("Hi Priya,");
    expect(paymentFailedPlanEndedTemplate({ firstName: "<b>x</b>" }).html).toContain("Hi &lt;b&gt;x&lt;/b&gt;,");
    expect(paymentFailedPlanEndedTemplate({}).html).toContain("Hi there,");
  });

  test("an admin override replaces the body, the button stays", () => {
    const o = paymentFailedPlanEndedTemplate({ firstName: "Priya" }, "Something else entirely.");
    expect(o.html).toContain("Something else entirely.");
    expect(o.html).not.toContain("We tried a few times");
    expect(o.html).toContain(">See plans<");
  });
});
