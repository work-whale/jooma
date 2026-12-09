# Tidy phase 3: design

Date: 2026-12-08. Approved in conversation the same day.

## Why

Jooma has moved to a more professional look, but most printed output still
starts on a playful design, the landing page carries sections for features
that no longer lead the story, and the admin console makes two review jobs
(Made with Jooma, ambassadors) harder than they need to be. This phase tidies
those up and closes the Cyber Monday offer, which ended 2026-12-07T00:00Z.

## Goals

1. Made with Jooma: a sidebar badge counting entries waiting for review.
2. Made with Jooma: a side drawer showing the whole resource before approval.
3. Ambassadors: active, ended and all-time totals; ended ambassadors in their own table.
4. Printed sheets: four new professional "Clean" designs; staff tools start on one.
5. Landing: the Inside Jooma dashboard picture is sharp on ordinary screens.
6. Landing: remove the Jooma Slides and Comprehension sections; rebuild Ask Jo.
7. Cyber Monday cleanup in code and tests.

## Non-goals

- No change to playful or basic sheet designs, and no change to Classic.
  Sheets already saved keep their look.
- No new slide themes. This is the non-slide (sheet) tools only.
- No new section to replace Slides and Comprehension on the landing page; the
  tools grid already lists every tool.
- No Stripe changes. The CYBERMONDAY coupon and promotion code stay in Stripe,
  expired and harmless, as a record.

## Anti-goals (would count as failure even if it works)

- A Clean design that still looks cartoony: emoji, shadows, rounded bubbly
  cards or bright fills.
- The admin drawer exposing a resource to anyone without `see_content`, or the
  new database function readable by anon.
- The landing page using the standalone word "AI" or any dash characters
  (`pnpm lint` enforces both).
- Any change to how a paid checkout prices a plan, other than removing the
  expired offer branch.

## Approaches considered

- **Preview:** side drawer (picked), new tab, or bigger thumbnails on the
  card. Drawer keeps review in one place and lets you approve from inside it.
- **Professional look:** clean report (picked), letterhead, exam board, modern
  minimal. Clean report suits the widest range of staff and pupil documents.
- **Ask Jo section:** Jo edits a sheet (picked), chat opens a tool (today's
  idea), or both. Editing is the newer, stronger feature (Ask Jo v3).
- **Dashboard picture:** retake at the box's real width (picked) or crop to
  the top half.

## Design by part

### 1. Waiting badge

`app/admin/layout.tsx` already builds `badges` per section. Add, under
`access.can("see_content")`, a call to the existing
`admin_list_showcase({ p_status: "pending" })` and set
`badges["/admin/showcase"]` to the row count when above zero (same pattern as
ambassador applications). The count falls when an entry is approved or turned
down; viewing alone does not clear it. No migration.

### 2. Preview drawer

- New migration on staging: `admin_showcase_item(p_id uuid)`, SECURITY
  DEFINER, calls `admin_require_section('see_content')`, returns named columns
  only: `kind, tool_slug, title, input, output, slides`. Slides come from
  `presentations`, the rest from `tool_runs`. Revoked from public and anon,
  granted to authenticated.
- `ShowcaseView` rows become clickable (row click and a "Preview" button). A
  wide right-hand drawer loads the item through the RPC and draws it with the
  existing `PublicResource` component (the one share links use), so the
  preview matches what visitors would see.
- The drawer footer holds the same actions as the row: Approve (with the
  position box), Turn down, Move back to waiting, using the existing
  `review()` path. Esc and the close button dismiss it.
- Check: a `scripts/verify-showcase-item.mjs` style script, through the ANON
  key as a signed-in non-admin throwaway user, proves the function refuses
  them, and refuses anon.

### 3. Ambassadors

- A pure helper (in `app/lib/ambassador-profile.ts`) counts active and ended
  using `ambassadorState()` (Ended label means ended, including an agreement
  past its end date). All time = both.
- The page header shows "N active, N ended, N all time".
- The "current / ended / all" dropdown goes. The main table shows current
  (live and paused). A second table, "Ended ambassadors", sits below with the
  same columns, collapsed to rows only when there are any; empty state when
  none.

### 4. Clean sheet designs

- Four new themes in `app/lib/sheets/themes.ts`, family `professional`:
  `clean-navy`, `clean-forest`, `clean-charcoal`, `clean-burgundy`.
- Shared look: white paper, dark ink, one dark accent per colour, a sober
  sans for body, a new thin `section: "rule"` style, `number: "plain"`,
  `emoji: false`, `shadow: false`, `lines: "solid"`, small radius (4 or less),
  thin borders, very light or no fills. Exact fonts and values are the
  builder's call, guided by the frontend-design skill, from fonts the sheet
  already loads where possible.
- `DEFAULT_SHEET_THEME` stays per family. Staff tools (today hard-coded to Classic,
  which still has emoji and shadows: appraisal, policy, meeting, SIP, risk
  assessment and the rest of the staff set) start on `clean-navy`. Pupil tools keep the year rule: Year 1 to
  6, Reception and Nursery playful; older years professional (Classic).
  Implementation: a pure function picks the starting theme from tool and year,
  unit tested.
- Word (docx) export reads the same theme values, so it needs checking.

### 5. Dashboard picture

Retake `public/landing/inside-jooma.png` of the same Today screen with the
viewport at the frame's real width (about 1180 CSS px) and
`deviceScaleFactor: 2`, from the same staging fixture as before. Keep the
`next/image` setup; adjust `width`/`height` to the new ratio.

### 6. Landing page

- Remove the Jooma Slides and Comprehension `<Showcase>` blocks from
  `app/page.tsx`, plus `SlidePreview` and `ReadingPreview` and their CSS if
  nothing else uses them (`DemoSlides`, `DemoComprehension` modules likewise).
- Rebuild the Ask Jo section: an animated mock, drawn in HTML and CSS, of a
  sheet with a Jo panel. The teacher's message "Make question 3 easier"
  appears, Jo replies, question 3 on the page visibly changes to a simpler
  version. Plays once when scrolled into view, then holds; respects `prefers-reduced-motion` (shows the after
  state, no motion). Copy rewritten to match (no "AI", no dashes). Visual
  direction from the frontend-design skill, in the v2 landing look.
- Page order becomes: hero, problem stats, Inside Jooma, Ask Jo, Staffroom,
  tools grid, value band, pricing, FAQ, closing.

### 7. Cyber Monday cleanup

Built by Opus directly (money path). Remove `app/lib/cyber-monday.ts`,
`useCyberMonday`, `CyberMondayBar`, `CyberMondayCard`, the offers route, and
every `CM` branch in checkout, switch-interval, pricing view, plan copy,
Stripe helper, Today, side nav, pricing page and plan picker. Remove
`tests/billing/cyber-monday.spec.ts`, `tests/unit/cyber-monday.spec.ts`,
`tests/screens/cyber-monday-shots.spec.ts` and the CM branches in the other
billing and landing specs. Leave Stripe untouched. Commit the untracked
`docs/cybermonday/` mockups as a record.

## Testing

- Unit first, red then green: the four themes exist and are professional with
  no emoji or shadow; the starting theme picker (staff tool to clean-navy,
  Year 3 to sunny, Year 9 to classic, no year pupil tool behaviour unchanged);
  the ambassador counts (live, paused, ended by status, ended by date).
  Pricing view and checkout unit tests still pass with the offer gone.
- Narrow check: the new RPC refuses non-admins and anon.
- E2E, slim: the showcase drawer opens and shows the resource, with the badge
  visible; the landing page no longer has the Slides or Comprehension
  sections and shows the new Ask Jo section; the ambassadors page shows both
  tables.
- Left untested on purpose: the dashboard picture's sharpness (checked by eye
  with before and after shots) and the Ask Jo animation's timing.
- Before and after screenshots in `docs/screenshots/2026-12-08-tidy-phase-3/`
  (gitignored).

## Builder's calls

- Exact colours, fonts and spacing for the Clean designs and the Ask Jo mock.
- Drawer width and loading state.
- Where the totals sit on the ambassadors header.

## Delivery

Commit to `staging`, push after each part. Sonnet builds parts 1 to 6 from the
plan; Opus reviews each; Opus builds part 7. One staging migration (part 2),
reported when applied.
