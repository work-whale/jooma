# Tool icon upgrade - 3 style directions (draft)

Six tools, drawn three ways each, for the owner to pick a direction before the
remaining 29 icons are redrawn. None of these replace a live icon - they live
in `public/icons/drafts/<direction>/<slug>.svg` and only appear on the
admin-only preview at `/admin/icon-drafts`.

Tools chosen (spread across category, glyph type and tile colour):

| Tool | `app/lib/tools.ts` slug | v2 icon key | Tile colour |
|---|---|---|---|
| Lesson Plan | `lesson-plan` | `planner` | `#2563EB` |
| Quizzes | `quizzes` | `quiz` | `#4F46E5` |
| Slides | `slides` | `presentation` | `#0EA5E9` |
| Worksheets | `worksheets` | `worksheet` | `#7C3AED` |
| Reports | `reports` | `report` | `#8B5CF6` |
| Risk Assessment | `risk-assessment` | `risk-assessment` | `#B45309` |

Each direction draws the *same* glyph vocabulary per tool (notebook, question
mark, screen+play, paper+pencil, scroll+chart, warning triangle) so the three
boards are a fair comparison of rendering style, not of subject matter.

All drafts: `viewBox="0 0 48 48"`, hand-written, no raster/fonts, under ~2KB.

## Direction A - Refined line

The lightest-touch option. Reads as "professional software", closer to a
product icon set than a sticker.

- **Canvas / safe area:** same 48×48 canvas, 32×32 safe area (8px margin), same as the
  live v2 set.
- **Tile:** `rx="14"`, filled with a soft tint of the tool's brand colour (roughly a
  90% white mix), no shadow layer. A 1px tile border in the brand colour at
  `opacity="0.25"` keeps the tile visible on both light and dark surfaces.
- **Stroke:** the glyph is drawn entirely in `1.75px` strokes, `stroke-linecap="round"`,
  `stroke-linejoin="round"`, `fill="none"`, colour `#1E3C54` (the existing dark-ink
  token). No fills except the one accent below.
- **Colour use:** exactly **one** small accent shape per icon is filled solid in the
  tool's brand colour (a dot, a checkmark tick, a play triangle) - never more. Everything
  else is the dark-ink stroke.
- **Corner radius:** `14` on the tile; no inner rounded rects, strokes only.

## Direction B - Solid duotone

The boldest option. No tile at all - the glyph itself carries the colour, so it
reads at a glance even at 20px favicon-style sizes.

- **Canvas / safe area:** 48×48 canvas, but the glyph is allowed to fill closer to
  edge-to-edge (6px margin instead of 8) since there is no tile to frame it.
- **Tile:** none. Transparent background.
- **Fill:** two tones only - the tool's full-strength brand colour for the primary
  shape, and a ~35%-lighter tint of the same hue for the secondary/background shape
  behind it. No strokes, no third colour, no shadow.
- **Colour use:** brand colour always sits in front (the shape that reads first);
  the light tint is always behind or beneath it.
- **Corner radius:** `rx="3"`-`4` on any rectangular glyph part; no tile radius since
  there is no tile.

## Direction C - Glass gradient tile

The most "premium app icon" option - a soft gradient tile with a glass highlight,
single-colour glyph on top.

- **Canvas / safe area:** 48×48 canvas, 32×32 safe area, same margin as the live set.
- **Tile:** `rx="16"` (rounder than the live set), filled with a linear gradient from
  a lightened tint of the brand colour (top-left) to the full-strength brand colour
  (bottom-right), plus a soft white diagonal highlight band across the top third at
  `opacity="0.16"` to read as glass, and a 1px inner border in white at
  `opacity="0.22"`.
- **Glyph:** solid white (`#FFFFFF`) fill only, no second colour, no stroke. The
  gradient and highlight carry all the depth, so the glyph itself stays flat and
  simple.
- **Colour use:** single glyph colour (white); all variation comes from the tile
  gradient and highlight, which is also what keeps this direction visually distinct
  from A and B at a glance.

## Directions D, E, F - Deep (dashboard palette), 2026-12-08

Asked for after A to C: deeper, sleeker, built on the admin dashboard colours
(`app/admin/ui.tsx` `C`: ink `#1D1730`, purple `#5B2ED6`, tint `#F1ECFC`,
orange `#C2551F`). One glyph set drawn three ways by
`scripts/gen-deep-icons.mjs`, so the other 29 tools only need a glyph added there.

- **Shared:** 48 canvas, `rx="14"` tile, 1px rim, 1.75 round strokes, one filled
  accent per icon. Every tool uses the same accent (one brand family, not a
  colour per tool); Risk Assessment's warning sign uses the orange instead.
  No gradients or shine bands.
- **D - Deep ink:** tile `#1D1730`, lavender lines `#E4DDFA`, accent `#8E6CF7`.
- **E - Deep purple:** tile `#4520B0` (deeper than the brand purple), white
  lines, lavender accent `#C9B8FC`.
- **F - Ink on lavender:** tile `#F1ECFC`, ink lines, brand purple accent. The
  light partner to D, for light surfaces.

## Recommendation (A to C)

C reads the most "premium SaaS" at 40-64px, which is most of the places these
render (cards, sidebar). A holds up best at the smallest size (28px, the
legibility floor in `docs/tool-icon-style.md`) because stroke icons keep their
shape when every fill collapses to a blob. B is the most recognisable at a
glance from across a classroom-sized screen, because it is the only direction
no tile washes out. Final call is the owner's - the preview page puts all
three next to the current v2 icon at 24/40/64px on both backgrounds for that
reason.
