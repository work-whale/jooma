import { button, escapeHtml, prose, siteUrl, DIVIDER, H1, P, SMALL, type RenderedEmail } from "./shared";

/**
 * The written notice when an admin ends an agreement early with 30 days'
 * notice (agreement clause 3), sent from the admin console
 * (app/api/admin/ambassadors). It gives the reason and the date the agreement
 * ends; existing subscribers keep paying commission until then.
 *
 * The admin override replaces the opening paragraph only. The reason, the
 * dates, and what they keep stay in code.
 */
export function ambassadorEndedNoticeTemplate(
  params: Record<string, string>,
  bodyOverride?: string | null,
): RenderedEmail {
  const firstName = escapeHtml(params.firstName);
  const reason = escapeHtml(params.reason);
  const agreementEnds = escapeHtml(params.agreementEnds);
  const dashboardUrl = `${siteUrl()}/ambassador`;

  const intro =
    prose(bodyOverride) ??
    `
    <p ${P}>
      Hi ${firstName || "there"}, this is our 30 days' written notice, under
      clause 3 of your agreement, that we are ending your Jooma Ambassador
      agreement. It ends on ${agreementEnds}.
    </p>`;

  return {
    subject: "Notice that your Jooma Ambassador agreement is ending",
    html: `
    <h1 ${H1}>Your agreement is ending.</h1>
    ${intro}

    <table cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 16px 0;background-color:#F6F4FB;border:1px solid #E2DDF0;border-radius:12px;">
      <tr><td style="padding:14px 16px;">
        <p style="margin:0 0 4px 0;color:#5B5470;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;">Our reason</p>
        <p style="margin:0;color:#1D1730;font-size:15px;line-height:1.5;">${reason}</p>
      </td></tr>
    </table>

    <p ${P}>What happens now:</p>
    <ul style="margin:0 0 16px 0;padding-left:20px;color:#3C3552;font-size:15px;line-height:1.6;">
      <li>your code has stopped working, so nobody new can sign up on it;</li>
      <li>everyone already on your code keeps paying you, at the same rates, until ${agreementEnds};</li>
      <li>your free Pro ends on ${agreementEnds} at the latest, and your account moves to the Free plan. It stays open and nothing you have made is deleted. We never charge you unless you choose a paid plan yourself;</li>
      <li>your balance is paid in full at the payouts that follow, whatever the amount. Your dashboard and statements stay so you can watch it.</li>
    </ul>

    ${button("Open my dashboard", dashboardUrl)}

    ${DIVIDER}

    <p ${SMALL}>
      Thank you for the teachers you brought to Jooma. Questions? Reply to this
      email and a person will answer.
    </p>
  `,
  };
}
