// From ./markup (pure), not ./shared (server-only), so the unit tests can
// render it.
import { button, escapeHtml, prose, siteUrl, DIVIDER, H1, P, SMALL } from "./markup";
import type { RenderedEmail } from "./shared";

/**
 * Sent by hand from Admin, Payments & invoices ("Email teacher") when a
 * card payment failed and the plan has already ended, so the account is on
 * Free. Wording approved by the owner on 2026-12-10.
 *
 * Deliberately asks for no money: the subscription is gone, and paying the
 * old invoice would take the money without giving the plan back. The way
 * back is a fresh plan from /pricing.
 *
 * The admin override replaces the body paragraphs; the button stays.
 */
export function paymentFailedPlanEndedTemplate(
  params: Record<string, string>,
  bodyOverride?: string | null,
): RenderedEmail {
  const firstName = escapeHtml(params.firstName);

  const body =
    prose(bodyOverride) ??
    `
    <p ${P}>Hi ${firstName || "there"},</p>
    <p ${P}>We tried a few times but couldn&rsquo;t take the payment for your Jooma plan, so your account has moved to Free. Nothing is owed, and everything you made is still in your library.</p>
    <p ${P}>Want your plan back? You can pick one any time.</p>`;

  return {
    subject: "Your payment didn't go through",
    html: `
    <h1 ${H1}>Your account has moved to Free</h1>
    ${body}

    ${button("See plans", `${siteUrl()}/pricing`)}

    ${DIVIDER}

    <p ${SMALL}>Think this is a mistake? Just reply to this email.</p>`,
  };
}
