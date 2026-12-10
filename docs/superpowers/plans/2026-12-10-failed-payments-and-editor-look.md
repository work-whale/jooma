# Failed payments and deck editor look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks 2 to 5 touch Stripe (money path): Opus builds those itself, no Sonnet handoff. Tasks 6 to 8: Sonnet builds, Opus reviews; load `frontend-design:frontend-design` before writing CSS.

**Goal:** Make failed card payments on Admin, Payments & invoices understandable and closable (real decline reason, write off, email the teacher), and move the deck editor's look away from Chalkie's.

**Architecture:** Two independent parts on `staging`, each task committed and pushed on its own. Part A adds an invoice status `written_off` (one staging migration), a pure decline-reason mapper, two admin API routes and UI on the revenue page. Part B is markup and CSS in the deck editor plus five theme display names; no data changes.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before any Next API), React, Supabase (Postgres RPCs), Stripe Node SDK, Playwright for unit and E2E.

**Spec:** the Decisions section below (agreed with the owner on 2026-12-10). Chalkie reference screenshots are in the session scratchpad only, never the repo.

## Decisions (the spec)

Findings on prod, 2026-12-10 (read only):
- Stripe has 0 `past_due` and 0 `unpaid` subscriptions. The admin page's "at risk" figure is 4 failed card invoices, £223.96 (TMVJUQEU-0012, -0020, -0021 at £71.99 annual; -0026 at £7.99 monthly; 14 to 27 Oct). All four teachers are now Free with no subscription. In Stripe the invoices are still `open`.
- Stripe holds the real reason (example: `decline_code: insufficient_funds`, `advice_code: try_again_later`, debit card) on the payment intent's `last_payment_error`. Our webhook reads `last_finalization_error` instead, so every row says "Payment failed".
- "Mark paid" on a card invoice changes only our row; Stripe still says it is owed.

Owner's choices:
1. **Write off** = our status `written_off` with a reason the admin picks, AND Stripe `markUncollectible`. Record and audit log kept. If the teacher pays later, Stripe's `invoice.paid` turns it `paid`.
2. **Email the teacher**: if the subscription is still being retried, send the existing E14 "Update card" email. If the plan has already ended, send a new "come back" email (copy below), button to `/pricing`, nothing owed. If the subscription is active again, send nothing.
3. **Mark paid** hidden for card and top-up invoices (school BACS only), and refused by the database too.
4. Show the real decline reason, going forward (webhook) and for the existing rows (one-off backfill the owner runs on prod).
5. Editor: insert rail becomes a **floating icon dock** (icons only, name on hover, grouped).
6. Editor top bar **regrouped**: "Edit prompt" becomes "Change the brief" inside a `⋯` deck menu by the title; the theme pill leaves the bar and becomes a **Design** tab in the dock. Right side keeps Share, Export, Present.
7. **Rename five theme display names** (ids unchanged, saved decks unaffected).

**Needs owner approval before shipping (Task 5 and Task 6 wording):**
- Write-off reasons (radio): "Plan already ended", "Teacher asked to stop", "Duplicate or test charge", "Other".
- Come-back email. Subject: "Your payment didn't go through". Heading: "Your account has moved to Free". Body: "We tried a few times but couldn't take the payment for your Jooma plan, so your account has moved to Free. Nothing is owed, and everything you made is still in your library. Want your plan back? You can pick one any time." Button: "See plans". Small print: "Think this is a mistake? Just reply to this email."
- Theme names: Light to **Daylight**, Dark to **Night Sky**, Bold to **Poster**, Math to **Numbers**, Science to **Lab**.

## Global Constraints

- No em dashes or en dashes anywhere (code comments, copy, tests); no standalone word "AI" in teacher copy. `pnpm lint` enforces the scoped rule.
- Tests run against STAGING only. E2E: reuse a server on `localhost:3000` if up; else `scripts/with-staging-env.sh` + `next build` + `next start`. Never `127.0.0.1`.
- Migration: staging only, via CLI (link staging, dry run, `db push`, relink prod). Report its name. Prod push and the prod backfill run are the owner's.
- Admin money actions: permission `issue_refunds` (same as refunds); reading and emailing: `see_money`.
- Commit to `staging`, push after each task. Messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- UI tasks: before and after screenshots in `docs/screenshots/2026-12-10-failed-payments-editor/{before,after}/` (gitignored). Take the before shots first.
- Unit: `pnpm test:unit <file>`. E2E: `pnpm exec playwright test <file> --trace off`.

## Review Focus

1. Stripe invoice already paid or voided between page load and Write off: refuse, change nothing, toast says why. Pinned in Task 4 (`writeOffStep`).
2. Stripe marked uncollectible but our RPC then fails: the `invoice.marked_uncollectible` webhook must still bring our row to `written_off` and keep the decline reason. Pinned in Task 3 (`failureReasonFor("written_off")` is `undefined`, so the upsert leaves the reason).
3. Teacher paid after all (subscription `active`): Email refuses with "This plan is active again, nothing to send". Pinned in Task 5 (`paymentFailedEmailKind("active") === null`).
4. Invoice with no linked teacher or no email on file: Email refuses with a clear message, no send. Pinned in Task 5 E2E.
5. Guest on `/create` and the new Design tab: guests keep today's behaviour (Design shows only when the editor passes `onThemeChange`; locked tabs unchanged). Pinned by re-running `tests/growth/try-free.spec.ts` in Task 8.

---

## Part A: Failed payments

### Task 1: Decline reason mapper

**Files:**
- Create: `app/lib/billing/decline-reason.ts` (no imports, erasable TypeScript only, so a Node 24 `.mjs` script can import it directly)
- Test: `tests/unit/decline-reason.spec.ts`

**Interfaces:**
- Produces:
  - `type DeclineLike = { code?: string | null; decline_code?: string | null; advice_code?: string | null; message?: string | null }`
  - `describeDecline(err: DeclineLike | null | undefined): string`
  - `failureReasonFor(status: string, decline: DeclineLike | null): string | null | undefined` (`undefined` = leave the stored value alone)

- [ ] **Step 1: Write the failing tests.**
  - `insufficient_funds` + `try_again_later` gives `"Insufficient funds. The bank says try again later."`
  - `expired_card` gives `"Card expired."`
  - `lost_card` and `stolen_card` give `"Card reported lost or stolen. The bank says do not retry."` (advice `do_not_try_again` appends "The bank says do not retry.")
  - `code: "authentication_required"` gives `"The bank asked for a security check the teacher did not complete."`
  - `incorrect_cvc` gives `"Wrong security code."`; `do_not_honor` and generic `card_declined` give `"Declined by the bank, no reason given."`
  - `advice_code: "confirm_card_data"` appends `"The teacher needs to re-enter their card details."`
  - Unknown code with a message returns the message; `null` and `{}` return `"Payment failed"`.
  - No output contains `–` or `—` (loop over every case).
  - `failureReasonFor("failed", decline)` equals `describeDecline(decline)`; `("paid", x)` is `null`; `("void", x)` is `null`; `("written_off", x)` is `undefined`.
- [ ] **Step 2:** Run `pnpm test:unit tests/unit/decline-reason.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement with a `Record<string, string>` for decline codes and one for advice codes; join with a space.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(billing): plain words for why a card payment failed` and push.

### Task 2: `written_off` status, write-off and email-log RPCs

**Files:**
- Create: `supabase/migrations/20261210000000_invoice_write_off.sql`
- Create: `scripts/verify-invoice-write-off.mjs`

**Interfaces:**
- Produces:
  - `invoices.status` check allows `'written_off'`; new columns `written_off_at timestamptz`, `written_off_reason text`, `last_emailed_at timestamptz`.
  - `admin_write_off_invoice(inv_id uuid, p_reason text) returns void`: `perform admin_require_section('issue_refunds')`; `p_reason in ('plan_ended','teacher_stopped','duplicate','other')` else `'invalid reason'`; row must be `status = 'failed'` else `'only a failed payment can be written off'`; sets status, `written_off_at = now()`, reason; `admin_log('Wrote off invoice', 'billing', 'invoice', ...)` with reason.
  - `admin_log_invoice_email(inv_id uuid, p_kind text) returns void`: `admin_require_section('see_money')`; sets `last_emailed_at = now()`; `admin_log('Emailed teacher about failed payment', ...)` with kind.
  - `admin_set_invoice_status`: allowed list gains `'written_off'`; raises `'card payments are marked paid by Stripe'` when `p_status = 'paid'` and the row's `type <> 'school'`.
  - Both new functions: `security definer set search_path = public`, `revoke ... from public, anon; grant ... to authenticated`.

- [ ] **Step 1: Write the verify script first** (pattern: `scripts/verify-showcase-item.mjs`). Service role fixtures: a finance admin (`issue_refunds` true), a support admin (`issue_refunds` false, `see_money` per its role row), one failed card invoice, one paid card invoice, one sent school invoice. Assertions through the ANON key as signed-in users:
  - finance writes off the failed invoice with `plan_ended`: status `written_off`, `written_off_at` set, an `admin_audit` row exists.
  - same call again: error `only a failed payment can be written off`.
  - finance on the paid invoice: same error. Reason `'nonsense'` or `''`: `invalid reason`.
  - support admin: refused (`admin_require_section`). Signed out: permission error.
  - `admin_set_invoice_status(card failed row, 'paid')`: error `card payments are marked paid by Stripe`; on the school invoice: succeeds.
  - `admin_log_invoice_email` sets `last_emailed_at`.
  - Cleans up fixtures.
- [ ] **Step 2:** Run `node scripts/verify-invoice-write-off.mjs`. Expected: FAIL (function missing).
- [ ] **Step 3:** Write the migration (drop and re-add the check constraint by name; read `20260805000900_billing.sql` for it).
- [ ] **Step 4:** Apply to staging via CLI (dry run, push). Report the name.
- [ ] **Step 5:** Run the verify script. Expected: all PASS.
- [ ] **Step 6:** Commit `feat(billing): written off status for failed card payments` and push.

### Task 3: Webhook stores the real reason and follows write-offs; backfill

**Files:**
- Modify: `app/api/stripe/webhook/route.ts` (`syncInvoice` upsert at the `failure_reason:` field; event switch near `case "invoice.voided"`)
- Create: `scripts/backfill-decline-reasons.mjs`

**Interfaces:**
- Consumes: `describeDecline`, `failureReasonFor` (Task 1); `written_off` status (Task 2).
- Produces: `declineForInvoice(invoiceId: string): Promise<DeclineLike | null>` inside the webhook file (lists `stripe.invoicePayments` for the invoice, takes the newest `payment_intent`, retrieves it, returns `last_payment_error`; best effort, `null` on any error).

- [ ] **Step 1:** In `syncInvoice`, compute `const reason = failureReasonFor(status, status === "failed" ? await declineForInvoice(inv.id) : null)` and include `failure_reason` in the upsert only when `reason !== undefined`. When status is `written_off`, also set `written_off_at` from `inv.status_transitions.marked_uncollectible_at`.
- [ ] **Step 2:** Add `case "invoice.marked_uncollectible": await syncInvoice(obj, "written_off")`. Confirm the event is enabled on the staging webhook endpoint in Stripe (test mode); if not, list it in the handover for the owner to tick on live.
- [ ] **Step 3:** Backfill script: dry run by default, `--apply` writes. Reads `invoices` where `status in ('failed','written_off') and stripe_invoice_id is not null and (failure_reason is null or failure_reason = 'Payment failed')`, fetches the decline, prints `reference: old -> new`, and with `--apply` updates `failure_reason`. Imports `../app/lib/billing/decline-reason.ts` directly (Node 24 type stripping). Uses the env it is given; prints the Supabase host first so the operator sees which database.
- [ ] **Step 4:** Run the dry run against staging; expect it to list zero or more rows without error. Run `pnpm exec tsc --noEmit`; no new errors.
- [ ] **Step 5:** Commit `fix(billing): store why a payment failed, follow write-offs from Stripe` and push. Handover note: owner runs `node scripts/backfill-decline-reasons.mjs` with prod env, checks the four lines, then `--apply`.

### Task 4: Write off from the revenue page

**Files:**
- Create: `app/lib/admin/invoice-actions.ts`
- Create: `app/api/admin/invoices/[id]/write-off/route.ts`
- Modify: `app/admin/revenue/InvoicesView.tsx` (act-on-these card, table action cell, status filter), `app/admin/revenue/page.tsx` (pass `canWriteOff`), `app/admin/ui.tsx` (`STATUS_TONE.written_off = { tone: "plain", label: "Written off" }`), `app/admin/revenue/InvoiceDrawer.tsx` (row "Written off" with date and reason label)
- Test: `tests/unit/invoice-actions.spec.ts`, `tests/admin/invoice-write-off.spec.ts`

**Interfaces:**
- Consumes: `admin_write_off_invoice` (Task 2).
- Produces:
  - `invoiceActions(row: { type: string; status: string }): ("mark_paid" | "write_off" | "email")[]`
  - `writeOffStep(stripeStatus: string | null): "mark_uncollectible" | "already_uncollectible" | "no_stripe" | "refuse_paid" | "refuse_void"`
  - `WRITE_OFF_REASONS: { id: "plan_ended" | "teacher_stopped" | "duplicate" | "other"; label: string }[]` (labels from Decisions)
  - `POST /api/admin/invoices/[id]/write-off` body `{ reason }` returns `{ ok: true }` or `{ error }` with 400/403/404/409.

- [ ] **Step 1: Failing unit tests.** `invoiceActions`: card failed gives `["write_off","email"]`; topup failed gives `["write_off"]`; card paid, written_off, void give `[]`; school overdue and school sent give `["mark_paid"]`. `writeOffStep`: `"open"` to `mark_uncollectible`, `"uncollectible"` to `already_uncollectible`, `null` to `no_stripe`, `"paid"` to `refuse_paid`, `"void"` to `refuse_void`.
- [ ] **Step 2:** Run; expect FAIL. Implement; run; expect PASS.
- [ ] **Step 3: Route.** `requireAdminRoute("issue_refunds")`; id must match the UUID regex used in `app/api/admin/invoices/[id]/route.ts`; reason must be in `WRITE_OFF_REASONS` (400); load the row with `supabaseAdmin` (404); not `failed` gives 409. If `stripe_invoice_id`: retrieve, act on `writeOffStep` (refuse_paid: 409 "Stripe shows this as paid. Refresh the page."; refuse_void: 409 "Stripe shows this as cancelled."; mark_uncollectible: `stripe.invoices.markUncollectible`). Stripe first, then `gate.supabase.rpc("admin_write_off_invoice", ...)`; an RPC error after Stripe succeeded returns 500 with "Stripe is updated; this page will catch up shortly." (the webhook converges).
- [ ] **Step 4: UI.** Render buttons from `invoiceActions`. "Write off" (shown only when `canWriteOff`) opens a `Modal`: reason radios, a `Note`: "Stripe will mark this invoice uncollectible. If the teacher pays it later, it turns to paid by itself." Confirm calls the route, toasts, `router.refresh()`. The failed row's grey line keeps showing `failure_reason` (now the real decline). Add `written_off` to the status filter list.
- [ ] **Step 5: Failing E2E, then green.** Seed (service role) one failed card invoice with no `stripe_invoice_id` for a throwaway teacher, and one sent school invoice. Sign in through `/login` as a finance admin.
  - `failed card payment offers Write off and Email, not Mark paid`
  - `write off with a reason`: pick "Plan already ended", confirm; toast; row gone from the act-on-these card; table shows "Written off"; the Failed payments stat count dropped by one (read before and after).
  - `school invoice still offers Mark paid`
  - `support admin sees no Write off button` (sign in as support role).
- [ ] **Step 6:** Before and after screenshots of the revenue page and the modal. Run unit + this spec. Commit `feat(admin): write off a failed card payment` and push.

### Task 5: Email the teacher

**Files:**
- Create: `app/lib/billing/payment-failed-email.ts`, `app/lib/email-templates/paymentFailedPlanEnded.ts`
- Modify: `app/lib/email-templates/index.ts` (register key `payment_failed_plan_ended`), `app/lib/email-templates/samples.ts` (sample params), `app/admin/revenue/InvoicesView.tsx` (Email button and confirm modal)
- Create: `app/api/admin/invoices/[id]/email/route.ts`
- Test: `tests/unit/payment-failed-email.spec.ts`, extend `tests/admin/invoice-write-off.spec.ts`

**Interfaces:**
- Consumes: `admin_log_invoice_email` (Task 2); `renderLifecycleEmail("E14", vars)`, `lifecycleOutgoing`, `sendBroadcastEmail` (as `app/api/cron/lifecycle/route.ts` sends E14); `sendTemplate(key, to, params)` from `app/lib/email.ts`.
- Produces:
  - `paymentFailedEmailKind(subStatus: string | null): "update_card" | "plan_ended" | null` (`past_due`, `unpaid` to update_card; `canceled`, `incomplete_expired`, `null` to plan_ended; `active`, `trialing` and anything else to `null`)
  - `paymentFailedPlanEndedTemplate(params: Record<string, string>, bodyOverride?: string | null): RenderedEmail`
  - `POST /api/admin/invoices/[id]/email` body `{ dryRun?: boolean }` returns `{ kind, subject }` (dry run) or `{ ok: true, kind }`.

- [ ] **Step 1: Failing unit tests.** Every mapping above, one assertion each. Template: subject and heading match the approved copy exactly; the button href ends `/pricing`; no `–` or `—`; HTML contains no "£" (nothing owed); `bodyOverride` replaces the body paragraph.
- [ ] **Step 2:** Run; FAIL. Implement; PASS.
- [ ] **Step 3: Route.** `requireAdminRoute("see_money")`. Load row: must be card and `failed` (409 otherwise); `user_id` null gives 409 "No Jooma account is linked to this payment."; email from `supabaseAdmin.auth.admin.getUserById` (missing: 409 "No email on file."); `last_emailed_at` within 24 hours gives 429 "Already emailed today.". Subscription status: Stripe invoice `parent.subscription_details.subscription`, then `stripe.subscriptions.retrieve` (no Stripe id or no subscription counts as `null`). Kind `null` gives 409 "This plan is active again, nothing to send.". `dryRun` returns kind and subject without sending. Send, then `admin_log_invoice_email`.
- [ ] **Step 4: UI.** "Email teacher" calls the dry run, then a confirm `Modal` names which email ("Update card reminder" or "Moved to Free, come back any time") and shows the subject; Send calls the real route; toast. Errors show as toasts.
- [ ] **Step 5: E2E additions (no real email leaves).** Seeded failed card invoice with no Stripe id for a throwaway teacher: "Email teacher" shows the confirm modal naming "Moved to Free, come back any time" (no subscription counts as ended); press Cancel. Invoice with `user_id` null: toast "No Jooma account is linked to this payment.". Invoice whose `last_emailed_at` is seeded to an hour ago: toast "Already emailed today.". The route treats `sendTemplate` returning `false` as 502 "Email not sent.". Happy path: one manual send on staging to the owner's own address, screenshot of the received email in the after folder.
- [ ] **Step 6:** Screenshots. Run unit and the admin spec. Commit `feat(admin): email a teacher whose payment failed` and push.

---

## Part B: Deck editor look

### Task 6: Rename five theme display names

**Files:**
- Modify: `app/lib/slideshowThemes.ts` (`name` of ids `light`, `dark`, `bold`, `math`, `science`)
- Test: `tests/unit/slide-theme-families.spec.ts`

- [ ] **Step 1: Failing test** `"five themes carry Jooma's own names"`: `SLIDESHOW_THEMES` by id gives `light: "Daylight"`, `dark: "Night Sky"`, `bold: "Poster"`, `math: "Numbers"`, `science: "Lab"`; and every theme id still resolves (ids unchanged). Second test: no live (non retired) theme is named any of `["Light","Dark","Bold","Math","Maths","Science","Classic","Bright","Simple","Mono","Gradient","Deep","Plains"]` (comment: names another classroom slides product uses; keep ours distinct).
- [ ] **Step 2:** Run; FAIL. Change the five names; PASS. Grep `app` and `tests` for the old names used as theme labels (none found at planning time; Jo picks themes by id).
- [ ] **Step 3:** Commit `chore(slides): Jooma's own names for five themes` and push.

### Task 7: Floating icon dock

**Files:**
- Modify: `app/components/editor/Sidebar.tsx` (rail block at `data-editor-chrome="rail"`, the flyout's `md:left-[72px]` offset, `ALL_TABS` gains a `group` number)
- Test: `tests/tools/editor-chrome.spec.ts`

**Interfaces:**
- Produces: tab buttons keep `aria-label={t.label}` so `getByRole("button", { name: "Pictures" })` still works in `try-free.spec.ts` and `sheet-pictures.spec.ts`.

- [ ] **Step 1:** Before screenshots of the editor (desktop 1440x900 and 1280x720).
- [ ] **Step 2: Failing E2E** `"insert tools sit in a floating dock, named on hover"`: the rail's bounding box height is less than half the viewport height; its computed `border-radius` is at least 12px; its top is below the top bar's bottom by at least 8px; every tab button has empty `innerText` and a non-empty accessible name; hovering Pictures shows a visible element with text "Pictures"; the existing colour test still expects the rail background to be the deep purple.
- [ ] **Step 3:** Implement: the outer wrapper takes the stage background (the same token the `data-editor-chrome="canvas"` element uses, read it in `Editor.tsx`) so the dock floats; the dock is purple, rounded 16px, with a shadow, `self-start` and a 12px margin; icon-only 40x40 buttons; groups separated by a 1px `white/20` divider: [Elements, Text], [Activities], [Pictures, GIFs, Audio, Video], [Design, added in Task 8]. Hover label: a small dark pill to the right of the icon, shown on `:hover` and `:focus-visible`, `role="tooltip"`, `aria-hidden` (the button already has its name). Move the flyout offset to sit beside the dock. Phones unchanged (rail hidden).
- [ ] **Step 4:** Run `editor-chrome.spec.ts`, `tests/growth/try-free.spec.ts`, `tests/tools/sheet-pictures.spec.ts`. Expected: PASS.
- [ ] **Step 5:** After screenshots; compare side by side with the scratchpad Chalkie shot `03-lesson-editor.png` and say in the summary how they now differ. Commit `feat(editor): insert tools in a floating dock` and push.

### Task 8: Regrouped top bar and the Design tab

**Files:**
- Modify: `app/components/editor/EditorTopBar.tsx` (remove the wide-screen theme pill; replace the "Edit prompt" button with a `DropdownMenu` deck menu after the title; phone menu row "Edit prompt" text, if present, becomes "Change the brief"), `app/components/editor/Sidebar.tsx` (tab `design`), `app/components/editor/Editor.tsx` (pass `themeId`, `onThemeChange` to `Sidebar`), `app/components/editor/EditPromptModal.tsx` (heading "Change the brief")
- Test: `tests/tools/editor-chrome.spec.ts`

**Interfaces:**
- Consumes: `ThemePicker` from `app/components/slideshow/ThemePicker.tsx` with `value`, `onChange` (it marks the chosen theme with `aria-pressed`).
- Produces: `Sidebar` props `themeId?: string; onThemeChange?: (id: string) => void`; tab `{ id: "design", label: "Design", icon: <Palette/> }` rendered only when `onThemeChange` is set. Deck menu `ariaLabel="Deck options"`, items "Change the brief" (calls `onEditPrompt`, omitted when undefined) and "Rename deck" (focuses and selects the title input).

- [ ] **Step 1: Failing E2E.**
  - `"top bar holds no theme pill and no Edit prompt button"`: on desktop, no button named "Switch theme" and no text "Edit prompt" in `[data-editor-chrome="top"]`.
  - `"deck menu offers Change the brief and Rename deck"`: open "Deck options"; "Change the brief" opens the modal headed "Change the brief"; "Rename deck" focuses the title input.
  - `"Design in the dock changes the theme"`: click the dock's Design; pick "Night Sky"; its button has `aria-pressed="true"`; reload and Design still shows Night Sky pressed (the change saved).
- [ ] **Step 2:** Run; FAIL. Implement; run the three plus the Task 7 tests, `try-free.spec.ts` and `sheet-pictures.spec.ts`. Expected: PASS.
- [ ] **Step 3:** After screenshots (desktop and phone menu). Commit `feat(editor): deck menu by the title, themes under Design` and push.

### Task 9: Close out

- [ ] **Step 1:** `pnpm lint` and `pnpm exec tsc --noEmit`: no new errors.
- [ ] **Step 2:** Run every unit file touched and `tests/admin/invoice-write-off.spec.ts`, `tests/tools/editor-chrome.spec.ts`, `tests/growth/try-free.spec.ts`, `tests/tools/sheet-pictures.spec.ts`. Report results honestly.
- [ ] **Step 3:** Handover for the owner: push migration `20261210000000_invoice_write_off.sql` to prod with the code; tick `invoice.marked_uncollectible` on the live Stripe webhook endpoint; run the backfill dry run then `--apply` on prod; then write off the four October invoices from the page.

## Deliberately not tested

- Live Stripe `markUncollectible` in E2E: the seeded invoices have no Stripe id so tests stay free and repeatable; the Stripe branch is covered by `writeOffStep` unit tests and one manual run on staging test mode (create a failing test-mode invoice with card `4000000000000341`, write it off, see Stripe say uncollectible).
- The webhook's `declineForInvoice`: I/O only; its mapping is unit-tested, and the backfill dry run exercises the same Stripe calls.
