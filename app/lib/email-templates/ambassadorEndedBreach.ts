import { escapeHtml, prose, DIVIDER, H1, P, SMALL, type RenderedEmail } from "./shared";

/**
 * The written notice when an admin ends an agreement at once because a rule in
 * clause 9 was broken, sent from the admin console (app/api/admin/ambassadors).
 * Clause 9: the agreement ends immediately and any unpaid balance is forfeited.
 *
 * The admin override replaces the opening paragraph only. The reason and what
 * happens next stay in code.
 */
export function ambassadorEndedBreachTemplate(
  params: Record<string, string>,
  bodyOverride?: string | null,
): RenderedEmail {
  const firstName = escapeHtml(params.firstName);
  const reason = escapeHtml(params.reason);

  const intro =
    prose(bodyOverride) ??
    `
    <p ${P}>
      Hi ${firstName || "there"}, we are writing to tell you that we have ended
      your Jooma Ambassador agreement today, under clause 9, because one of the
      rules in that clause was broken.
    </p>`;

  return {
    subject: "Your Jooma Ambassador agreement has ended",
    html: `
    <h1 ${H1}>Your agreement has ended.</h1>
    ${intro}

    <table cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 16px 0;background-color:#F6F4FB;border:1px solid #E2DDF0;border-radius:12px;">
      <tr><td style="padding:14px 16px;">
        <p style="margin:0 0 4px 0;color:#5B5470;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;">Our reason</p>
        <p style="margin:0;color:#1D1730;font-size:15px;line-height:1.5;">${reason}</p>
      </td></tr>
    </table>

    <p ${P}>What happens now:</p>
    <ul style="margin:0 0 16px 0;padding-left:20px;color:#3C3552;font-size:15px;line-height:1.6;">
      <li>you are no longer a Jooma Ambassador, and your code has stopped working;</li>
      <li>no further commission is earned, and any unpaid balance is forfeited, as clause 9 says;</li>
      <li>your free Pro has ended and your account moves to the Free plan. It stays open and nothing you have made is deleted. We never charge you unless you choose a paid plan yourself.</li>
    </ul>

    ${DIVIDER}

    <p ${SMALL}>
      If you think we have got this wrong, reply to this email and a person
      will look at it.
    </p>
  `,
  };
}
