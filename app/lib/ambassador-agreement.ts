// The ambassador agreement.
//
// Built from the rate constants rather than typed out, so the agreement an
// applicant signs can never quote a rate the webhook does not pay. Each
// application stores the version it was signed under (agreement_version), and
// the My agreement tab shows that version back.
//
// Bump AGREEMENT_VERSION (and AGREEMENT_DATE) whenever the text changes.
import {
  AGREEMENT_MONTHS,
  AMBASSADOR_RATES,
  PAYOUT_DAY,
  gbp,
} from './ambassador-commission';
import { EXEMPT_OVER, REVIEW_DAYS, versionAtLeast } from './ambassador-activity';
import { countryName, ukAddress } from './ambassador-country';

export const AGREEMENT_VERSION = '0.6';
export const AGREEMENT_DATE = '11 December 2026';

/** The date of each version still shown to someone who signed it. */
const VERSION_DATES: Record<string, string> = {
  '0.5': '20 November 2026',
  '0.6': AGREEMENT_DATE,
};

/**
 * True for the 0.6 wording (ambassadors outside the UK). "What you signed"
 * shows the words they signed, so 0.5's wording is kept for those still on
 * it. Versions before 0.5 are not kept and show as 0.5.
 */
function international(version: string): boolean {
  return versionAtLeast(version, '0.6');
}

export interface Clause {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  /** After the bullets. */
  after?: string[];
}

export interface AgreementParty {
  name: string;
  /** One line, e.g. "42 Hartley Road, Leeds LS6 2JT". Optional on the preview. */
  address?: string;
  code?: string;
  /** profiles.country. Outside the UK, the country is added to the address. */
  country?: string | null;
}

export function agreementIntro(party: AgreementParty, version: string = AGREEMENT_VERSION): string {
  const abroad = !international(version) || ukAddress(party.country) ? null : countryName(party.country);
  const address = party.address && abroad ? `${party.address}, ${abroad}` : party.address;
  const who = address ? `${party.name} of ${address}` : party.name;
  return (
    `This agreement is between Jooma Ltd (company number 17204207), registered in ` +
    `England and Wales, and ${who} ("the Ambassador").`
  );
}

export function agreementClauses(party: AgreementParty, version: string = AGREEMENT_VERSION): Clause[] {
  const intl = international(version);
  const m = AMBASSADOR_RATES.month;
  const y = AMBASSADOR_RATES.year;
  const months =
    AGREEMENT_MONTHS === 12 ? 'twelve months' : `${AGREEMENT_MONTHS} months`;
  const codeName = party.code
    ? `the code ${party.code}`
    : 'the code you chose when you applied';

  return [
    {
      heading: '1. What this is',
      paragraphs: [
        `You agree to promote Jooma using a unique referral code. We agree to pay you commission on the subscriptions that result, and to give you a Pro account at no charge for the length of this agreement. You are not an employee, a worker, or an agent of Jooma. ${
          intl
            ? 'You are self-employed and responsible for your own tax, and any social security contributions (National Insurance in the UK), where you live.'
            : 'You are self-employed and responsible for your own tax and National Insurance.'
        }`,
      ],
    },
    {
      heading: '2. Your code',
      paragraphs: [
        `Your code is ${codeName}. It is created exactly as written when we approve you and cannot be changed or regenerated afterwards.`,
        'A teacher who uses your code gets money off their first payment: off the first month on a monthly plan, or the same value off the first year on a yearly plan. The discount is set by us and shown on your dashboard.',
      ],
    },
    {
      heading: '3. How long it lasts',
      paragraphs: [
        `${capitalise(months)} from the date we approve your application. It does not renew automatically. We will write to you a month before it ends to ask whether you want to continue.`,
        "Either of us may end it earlier with 30 days' written notice. We may end it immediately if clause 9 is broken.",
      ],
    },
    {
      heading: '4. What we pay you',
      paragraphs: [
        intl
          ? 'For each new paying subscriber who uses your code, in pounds sterling (GBP):'
          : 'For each new paying subscriber who uses your code:',
      ],
      bullets: [
        `Standard, paid monthly: ${gbp(m.standard)} for each month that subscriber pays`,
        `Pro, paid monthly: ${gbp(m.pro)} for each month that subscriber pays`,
        `Max, paid monthly: ${gbp(m.max)} for each month that subscriber pays`,
        `Standard, paid yearly: ${gbp(y.standard)}, once, on their first payment`,
        `Pro, paid yearly: ${gbp(y.pro)}, once, on their first payment`,
        `Max, paid yearly: ${gbp(y.max)}, once, on their first payment`,
      ],
      after: [
        'Commission is earned when a payment clears, not when someone signs up. A free trial earns nothing until the first real payment is taken.',
        'Commission is earned only on payments made while this agreement is live. A payment made after it ends earns nothing, even if the subscriber keeps paying, except as clause 6 says.',
      ],
    },
    {
      heading: '5. Keeping your place',
      paragraphs: [
        "Your place stays open while your code is bringing teachers in. We measure that on a subscriber's first cleared payment, not on a sign-up.",
      ],
      bullets: [
        'After one full calendar month with no new subscriber, we email to let you know. Nothing else happens.',
        'After two full calendar months, your account moves to Under review. We tell you the day it happens.',
        `You then have ${REVIEW_DAYS} days to bring in one new subscriber. If you do, the review closes and nothing changes.`,
        'If you do not, we may end this agreement by written notice, giving you the reason.',
      ],
      after: [
        intl
          ? 'Your summer holiday month does not count, and the clock stops while schools are closed for it: January if you teach in the southern hemisphere, and August everywhere else. We go by the country on your Jooma profile.'
          : 'August does not count. The clock stops over the summer holidays.',
        `If your code already has more than ${EXEMPT_OVER} active subscribers, this section does not apply to you.`,
      ],
    },
    {
      heading: '6. If we end it for inactivity',
      paragraphs: [],
      bullets: [
        'You stop being a Jooma Ambassador. The crown and verified badge come off your profile.',
        "Your free Pro ends at the end of the month the removal takes effect, and your account moves to the Free plan. It stays open, nothing you have made is deleted, and you can keep creating within the Free plan's allowance. We never charge you unless you choose a paid plan yourself.",
        `Everyone already signed up on your code keeps paying you, at the same rates, for the rest of your ${months}. You keep the dashboard and statements so you can watch it.`,
        'Your balance is paid in full at the next payout whatever the amount.',
      ],
    },
    {
      heading: '7. When we pay you',
      paragraphs: [
        `On the ${ordinal(PAYOUT_DAY)} of each month, for the month before, by bank transfer to a UK account in your own name${intl ? ', if you live in the UK,' : ''} or to your PayPal account, whichever you gave us. If the ${ordinal(PAYOUT_DAY)} is a weekend or bank holiday, the next working day.`,
        ...(intl
          ? ['We pay in pounds sterling (GBP). Any conversion into another currency is made by your bank or PayPal, at their rates.']
          : []),
        'There is no minimum. Whatever your balance comes to, it is paid in full every month.',
      ],
    },
    {
      heading: '8. Refunds, chargebacks and cancelled trials',
      paragraphs: [
        'If a subscriber is refunded, charges back, or cancels within our refund window, the commission for that payment is removed from your balance. If it has already been paid to you, it is deducted from your next statement.',
      ],
    },
    {
      heading: '9. What you must not do',
      paragraphs: [],
      bullets: [
        'Use your own code, or ask anyone to sign up on your behalf and reimburse them',
        'Bid on "Jooma" or close variations in paid search',
        'Offer cashback, rebates or incentives for using your code without asking us first',
        'Say anything about Jooma that is not true, including about results, pricing, or data',
        'Present yourself as an employee of Jooma, or speak on our behalf',
        'Share pupil data, or anything that could identify a child, in any content featuring Jooma',
      ],
      after: [
        'Breaking any of these ends this agreement immediately and forfeits any unpaid balance.',
      ],
    },
    {
      heading: '10. Disclosure',
      paragraphs: [
        `You must make clear that you are paid when you promote Jooma: "#ad", "paid partnership", or similar, on every post, ${
          intl
            ? 'in line with the advertising rules where you live (in the UK, the CAP Code and ASA guidance)'
            : 'in line with the CAP Code and ASA guidance'
        }. This is your legal obligation as well as ours.`,
      ],
    },
    {
      heading: '11. Your free Pro account',
      paragraphs: [
        "Provided for the length of this agreement, for your own teaching use. It is not transferable. When this agreement ends, your account moves to the Free plan. It stays open, nothing you have made is deleted, and you can keep creating within the Free plan's allowance. We never charge you unless you choose a paid plan yourself.",
      ],
    },
    {
      heading: '12. Your data',
      paragraphs: [
        `We hold your details to run this programme and to pay you, and we keep payment records for six years as ${intl ? 'UK tax law' : 'HMRC'} requires. Our privacy notice at jooma.ai/privacy applies. You can ask for a copy of what we hold at any time.`,
      ],
    },
    {
      heading: '13. Your rates are fixed',
      paragraphs: [
        'The rates in clause 4 are the rates you signed up on, and they are fixed for the whole of this agreement. We will not change them while it runs. If you continue after it ends, any new agreement will set out its rates before you sign it.',
      ],
    },
    {
      heading: '14. Your content',
      paragraphs: [
        'Anything you make to promote Jooma, such as posts, videos and resources, is yours. You do not need our approval before you post, provided clauses 9 and 10 are kept. We will ask you before we reshare or reuse any of it, and we will credit you when we do.',
      ],
    },
    {
      heading: '15. Law',
      paragraphs: [
        'This agreement is governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction.',
      ],
    },
  ];
}

/** Names the version whose words are shown: one before 0.5 shows 0.5's. */
export function agreementFooter(version: string = AGREEMENT_VERSION): string {
  const shown = VERSION_DATES[version] ? version : '0.5';
  return `End of agreement. Version ${shown}, ${VERSION_DATES[shown]}.`;
}

/** The three boxes ticked before signing. */
export const DECLARATIONS = [
  {
    key: 'read',
    label: `I have read the agreement and I understand that it runs for ${AGREEMENT_MONTHS === 12 ? 'twelve' : AGREEMENT_MONTHS} months.`,
  },
  {
    key: 'tax',
    label:
      'I understand that commission is paid gross and that declaring it to the tax authority where I live (HMRC in the UK) is my responsibility.',
  },
  {
    key: 'disclosure',
    label:
      'I will disclose that I am paid whenever I promote Jooma, on every post.',
  },
] as const;

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
