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

## Direction G - Deep glass, all 35 tools (2026-12-08)

The owner liked C's glass tile but wanted it deeper, closer to the admin
dashboard, and built on the icons teachers actually see (v2). G keeps every v2
glyph exactly and changes only the tile:

- Tile: `rx="14"`, a gradient from the tool's v2 colour (10% lighter, top left)
  to that colour mixed 50% with the dashboard ink `#1D1730` (bottom right).
- The v2 long shadow is dropped; a soft white fade (18% to 0) over the top half
  and a 1px white rim at 10% give the glass.
- The v2 navy details (`#1E3C54`) become the dashboard ink.
- Drawn by `scripts/gen-glass-icons.mjs` from `public/icons/v2`, so a v2 change
  is one re-run away. Output: `public/icons/drafts/glass-deep/<v2 key>.svg`.

## Direction H - Simple glass (2026-12-08)

The CEO found G a bit cartoony, from the yellows, reds and greens inside the
tiles. H is G with the artwork in two tones: white, and the tile's own colour
mixed 62% toward the ink. Each shape is coloured by what it sits on, worked out
in a browser by `scripts/gen-glass-simple.mjs`: on white it goes deep (pale
detail lines go faint), on the tile or on a deep shape it goes white. Output:
`public/icons/drafts/glass-simple/<v2 key>.svg`.

(An earlier D to F round on new line glyphs was rejected and removed.)

## Recommendation (A to C)

C reads the most "premium SaaS" at 40-64px, which is most of the places these
render (cards, sidebar). A holds up best at the smallest size (28px, the
legibility floor in `docs/tool-icon-style.md`) because stroke icons keep their
shape when every fill collapses to a blob. B is the most recognisable at a
glance from across a classroom-sized screen, because it is the only direction
no tile washes out. Final call is the owner's - the preview page puts all
three next to the current v2 icon at 24/40/64px on both backgrounds for that
reason.
