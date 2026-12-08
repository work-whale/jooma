/*
 * What every P prompt and E email actually is, for the admin "Plans results"
 * page (Tidy phase 2). Written from the real code, not the spec:
 *
 *   Prompts  app/lib/prompts.ts (the rules and copy), app/lib/prompt-views.ts
 *            (what each shows), app/components/v45/* (where it is mounted),
 *            app/lib/run-out-offer.ts (P3b), app/lib/cancel-flow.ts (P11).
 *   Emails   app/lib/lifecycle.ts (when each is due), app/lib/lifecycle-emails.ts
 *            (the subjects), app/lib/lifecycle-switch.ts (the admin list),
 *            app/lib/launch-day.ts and app/api/admin/launch-notice/route.ts
 *            (E16, sent by hand, not by the cron).
 *
 * Where the 4.5 spec and the code differ, this follows the CODE: see the
 * report that shipped this file for the specific differences found.
 *
 * Pure: no imports from anywhere that touches the browser or a database, so
 * it can sit in both the admin page and its hover card.
 */

export interface LifecycleCatalogueEntry {
  id: string;
  name: string;
  /** Plain English: what the teacher sees. */
  what: string;
  /** Plain English: the condition that makes it show or send. */
  trigger: string;
}

export const PROMPT_CATALOGUE: readonly LifecycleCatalogueEntry[] = [
  {
    id: "P1",
    name: "Trial ending banner",
    what: "Banner telling a Pro trial teacher their trial is ending soon, and what Pro keeps: no Jooma mark, generated pictures and more resources a month.",
    trigger: "Pro trial teacher on the Today page, from day 7 of the 10 day trial, until closed for the day.",
  },
  {
    id: "P2",
    name: "Trial just ended pop up",
    what: "Pop up telling a teacher just moved from the trial to Free what they made during it, and offering Pro or Standard.",
    trigger: "Free teacher whose Pro trial ended in the last 14 days, shown once ever, on the first visit after it ends.",
  },
  {
    id: "P3",
    name: "Out of resources sheet",
    what: "Sheet shown when a tool cannot be used because there are no resources left, offering Pro, or on the trial, an early switch to Free.",
    trigger: "Free or Pro trial teacher opens a tool with not enough resources left for it.",
  },
  {
    id: "P3b",
    name: "Second run out half price offer",
    what: "Pop up offering half price on the first month of Pro.",
    trigger:
      "Free teacher runs out of resources for a second time, in a different UK week than the first; shown once ever, replacing P3 for that run out.",
  },
  {
    id: "P4",
    name: "Low resources line",
    what: "Small line under a tool's cost estimate, warning a Free teacher they are running low on resources this week, while they still have enough for this tool.",
    trigger: "Free teacher opens a tool with fewer than 20 resources left this week, and enough for the tool.",
  },
  {
    id: "P5",
    name: "Generated pictures need Pro sheet",
    what: "Sheet telling a teacher building a slide deck that generated pictures are a Pro feature, offering library photos instead.",
    trigger: "Free or Pro trial teacher asks for generated pictures in a deck their plan cannot make.",
  },
  {
    id: "P6",
    name: "Export carries the Jooma mark note",
    what: "Small note shown after an export finishes, reminding the teacher their export carries the Jooma mark and Pro's does not.",
    trigger:
      "Free or Pro trial teacher finishes an export; shown at most once a UK day, and hidden for 7 days once closed.",
  },
  {
    id: "P7",
    name: "Weekly refines used up sheet",
    what: "Sheet telling a Free teacher they have used all 10 of this week's Ask Jo refines, and that Pro has no weekly limit on refines.",
    trigger: "Free teacher's 10th refine with Ask Jo this week is used.",
  },
  {
    id: "P8",
    name: "This month's resources card",
    what: "Card on Today showing how many resources the teacher made this month and about how many hours it saved, linking to compare plans unless they are already on the top plan.",
    trigger: "Shown on Today, every time it opens, to every teacher.",
  },
  {
    id: "P9",
    name: "Standard running low banner",
    what: "Banner on Today telling a Standard teacher they have used most of this month's allowance, with buttons to switch to Pro or buy a top up.",
    trigger:
      "Standard teacher has used 80% or more of their allowance with more than 7 days to the refill; shown once per allowance period.",
  },
  {
    id: "P10",
    name: "Top up picker Pro line",
    what: "Line at the top of the top up picker telling a Standard teacher how many more resources Pro gives for a little more a month.",
    trigger: "Standard teacher opens the top up picker; shown once per allowance period.",
  },
  {
    id: "P11",
    name: "Cancel flow ways down",
    what: "On the first screen of cancelling, offers switching to Free, or, for Pro and Max, moving down to Standard, before asking why they are leaving.",
    trigger: "A paying teacher opens the cancel flow.",
  },
  {
    id: "P12",
    name: "Payment failed banner",
    what: "Banner on every screen telling a paying teacher their last payment did not go through, with a button to update their card.",
    trigger: "A paid plan's last payment has failed; shown until fixed, hidden for 7 days once closed.",
  },
];

export const EMAIL_CATALOGUE: readonly LifecycleCatalogueEntry[] = [
  {
    id: "E1",
    name: "Trial started welcome",
    what: "Welcomes a teacher to their 10 day Pro trial.",
    trigger: "Sent right after a teacher starts a Pro trial.",
  },
  {
    id: "E2a",
    name: "Day 1 tip, nothing made yet",
    what: "Tip email encouraging a teacher who has not made anything yet to try making a lesson from one sentence.",
    trigger: "Pro trial, day 1 at 16:30 UK time, when the teacher has made nothing; never sent alongside E2b.",
  },
  {
    id: "E2b",
    name: "Day 1 tip, something made",
    what: "Tip email suggesting the matching worksheet, to a teacher who has already made something.",
    trigger: "Pro trial, day 1 at 16:30 UK time, when the teacher has made something; never sent alongside E2a.",
  },
  {
    id: "E3",
    name: "Day 3 tip",
    what: "Tip email suggesting differentiated worksheets at three levels.",
    trigger: "Pro trial, day 3 at 16:30 UK time.",
  },
  {
    id: "E4",
    name: "Day 5 tip",
    what: "Tip email suggesting generated pictures that fit the lesson.",
    trigger: "Pro trial, day 5 at 16:30 UK time.",
  },
  {
    id: "E5",
    name: "Trial ending soon",
    what: "Tells a trial teacher their Pro trial ends soon.",
    trigger: "Pro trial, day 8 at 16:30 UK time.",
  },
  {
    id: "E6",
    name: "Trial ends tonight",
    what: "Tells a trial teacher their Pro trial ends today, and sells no Jooma mark as a Pro feature.",
    trigger: "Pro trial, day 10 (the last day) at 07:30 UK time.",
  },
  {
    id: "E7",
    name: "Now on Free",
    what: "Explains to a teacher just moved from the trial to Free what that plan gives them.",
    trigger: "Free teacher whose trial just ended, day 11 after signup at 07:30 UK time.",
  },
  {
    id: "E8",
    name: "Weekly resources back",
    what: "Tells a Free teacher their weekly resources have refilled.",
    trigger:
      "Free teacher, every Sunday at 16:00 UK time, once any trial is over and they have not turned off Sunday emails.",
  },
  {
    id: "E9a",
    name: "Ran out mid plan",
    what: "Marketing email asking a teacher who ran out of resources mid plan if they want to keep going with Pro.",
    trigger:
      "Free teacher who ticked the marketing box runs out of resources; sent an hour later, at most once a UK week.",
  },
  {
    id: "E9b",
    name: "Second run out offer",
    what: "Marketing email carrying the half price first month of Pro offer.",
    trigger:
      "Free teacher who ticked the marketing box runs out a second time in a different week, opening the offer; sent an hour after it opens, once, while it stays open; stands in for that week's E9a.",
  },
  {
    id: "E10",
    name: "Haven't seen you in a while",
    what: "Marketing email with one tool idea, meant to bring back a teacher who has been away.",
    trigger: "Free teacher who ticked the marketing box has not visited in 14 days; sent at 16:30 UK time, once per absence.",
  },
  {
    id: "E11",
    name: "Standard running low",
    what: "Tells a Standard teacher they have used most of this month's allowance.",
    trigger: "Standard teacher has used 80% or more of the allowance with more than 7 days to the refill; once per allowance period.",
  },
  {
    id: "E12",
    name: "Welcome to your new plan",
    what: "Welcomes a teacher to the paid plan they just started paying for.",
    trigger: "Sent right after a first payment for a new plan.",
  },
  {
    id: "E13",
    name: "Plan ends",
    what: "Tells a teacher who cancelled when their plan ends and what they lose.",
    trigger: "Sent right after a teacher cancels.",
  },
  {
    id: "E14",
    name: "Payment did not go through",
    what: "Tells a paying teacher their payment failed and asks them to update their card.",
    trigger: "Sent right after a payment fails, and only while the payment is still failing.",
  },
  {
    id: "E16",
    name: "Launch day notice",
    what: "One off notice telling an existing account what launch day did to it: moved to Free, a fresh trial, the old trial running to its end, or just a name change from credits to resources.",
    trigger: "Sent by hand from Admin, Plans on launch day, once per account, whatever their marketing consent; not a lifecycle cron email.",
  },
];

const BY_ID = new Map<string, LifecycleCatalogueEntry>([...PROMPT_CATALOGUE, ...EMAIL_CATALOGUE].map((e) => [e.id, e]));

/** Looked up by either table's id cell. Undefined for an id this file does not cover. */
export function catalogueEntry(id: string): LifecycleCatalogueEntry | undefined {
  return BY_ID.get(id);
}
