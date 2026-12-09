# Cyber Monday 2026: launch checklist

50% off the first year of every yearly plan (Standard, Pro, Max) until the midnight that ends Sunday 6 December, UK time (`2026-12-07T00:00:00Z`). Built and tested on staging 2026-11-30. Every date and figure lives in `app/lib/cyber-monday.ts`.

## How it works

| Where | What happens |
| --- | --- |
| Landing page | A floating bar with a live countdown, a copy button for `CYBERMONDAY`, a dismiss X, and "Claim 50% off" jumping to Pricing. The price cards open on **Yearly** and show the first-year price with the normal price struck. |
| Dashboard (Today) | A card picked by the server: **buyer** (no plan, trial, lapsed) is pitched a year of Pro; a **monthly payer** is pitched their own plan yearly; someone **already yearly** gets a quiet "nothing to do" card. A small sidebar nudge shows on tall screens. "Not now" hides both, in that browser. |
| Plans page | Yearly cards show the offer price and "You will be charged £X today". |
| Yearly checkout | **The server applies the code itself.** The yearly checkout has no code box (on purpose, since ambassador codes must not discount a whole year), so nobody types anything. |
| Monthly checkout | Unchanged. `CYBERMONDAY` typed into the monthly box is refused by Stripe (minimum £40). |
| Monthly to yearly switch | The coupon is applied on the switch: half the year, less the unused month (Pro switching mid-month pays about £28.00). |
| After the deadline | Everything switches itself off: the bar, the card, the cards' prices, checkout and the switch. The Stripe code also expires at the same moment. Nothing to do on the night. |

Charged prices (measured in Stripe, which rounds the discount up): Standard **£23.99**, Pro **£35.99**, Max **£71.99**. The discount is the first year only; they renew at the normal yearly price.

## Stripe

| | Test (sandbox) | Live |
| --- | --- | --- |
| Coupon | `CYBERMONDAY-2026`: 50%, once, Standard/Pro/Max products, redeem by the deadline | same id and settings |
| Promotion code | `CYBERMONDAY`: expires at the deadline, minimum £40 GBP | same |

Both exist in **live** and test mode (live created 2026-11-30, promotion code `promo_1UhElPQzprauRkjW0W5CF1X3`, restriction to the three live products confirmed). The live code is harmless before the deploy: monthly refuses it (minimum £40), and yearly has no code box until the new code applies it.

The app finds the code by name, so production needs **no new environment variables**.

## Tomorrow, in order

1. **Read the PR diff.** `staging` is 7 commits ahead of `master`: this offer plus six curricula commits (Finland statements, inspection terms, docs). No database migrations. Finland stays hidden until you flip its curricula switch.
2. **Open and merge the PR** `staging` into `master`, then let Vercel deploy production.
3. **Smoke test production** (about 5 minutes):
   - `jooma.ai` in a private window: the bar shows and counts down, Copy works, Pricing opens on Yearly at £23.99 / £35.99 / £71.99.
   - Signed in as a free test account: the Today card says "Get a year of Pro for £35.99"; Claim opens the plans on Yearly.
   - Start a **yearly** checkout and check Stripe's page shows **£35.99** with CYBERMONDAY applied. **Do not pay**; just close it.
4. **Tell the outreach person** before the email goes out. Yearly plans get the 50% **automatically at checkout**. The code is still worth printing, but "paste it at checkout" is only true for monthly, where it is (correctly) refused. Suggested line: *"Choose any yearly plan and 50% comes off at checkout, no code needed. Code CYBERMONDAY, until Sunday midnight."* Also avoid "your ten day free trial still comes first": checkout charges at once.
5. **After Sunday** (any day next week): a small cleanup commit removing the offer code and the `CM` branches in the billing tests. Nothing breaks if it waits.

## Known, not caused by this work

Two E2E tests already fail on `staging` and are unrelated:

- `tests/billing/step10.spec.ts` test 1 seeds a trial ending 25 Nov 2026, which is now in the past.
- `tests/shell/mobile-app-fixes.spec.ts` "Ask Jo's locked page fits on a phone for a Free teacher": Ask Jo opens unlocked for that fixture.

## Decisions taken (say if you want any changed)

- Dismissal is remembered per browser, not per account (a one-week promo did not earn a migration).
- An ambassador on their free Pro year who subscribes **yearly** this week gets 50% off the first paid year after it.
- A monthly subscriber switching to a **cheaper** yearly plan waits for renewal (after the offer), so that path shows normal prices.
- On screens shorter than 800px the sidebar nudge hides, so it cannot squeeze the plan block.

## Closed

Offer code removed on 2026-12-09 (tidy phase 3, Task 8). The Stripe coupon `CYBERMONDAY-2026` and the code `CYBERMONDAY` are left in place, both expired. One guard stays in `app/api/stripe/switch-interval/route.ts`: a subscription still carrying the coupon (an ambassador or trial yearly signup not yet charged) has it taken off if it moves to monthly, so the first monthly charge is never halved. `tests/unit/offer-cleanup.spec.ts` keeps the offer from creeping back.
