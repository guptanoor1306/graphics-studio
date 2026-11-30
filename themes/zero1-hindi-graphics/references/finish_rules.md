# Finish rules (from the team's final PSDs) — build it this way the first time

Learned on 2026-11-27 from the team's final PSDs of **"1 Lakh Salary in Mumbai"** (#1–#120), compared with what was
delivered: every hand fix the designer had to make is a rule now. **Where this file and `style_guide.md` disagree, this
file wins** (it is what actually went into the video). The house theme (`theme.md`), the three accent colours, the
one-block Arjun and the move ladder in `storyboarding_method.md` are unchanged.

Kit assets for these rules: `assets/props/finish/` (cream label strip, small arrows, hand-drawn arrows, red legend tile,
green 3-D tile, dashed increment box, empty receipt, paper comment bubble, green tick box, savings meter parts, the
sky arc) and `assets/characters/arjun_city_comment_sign.png`.

## 1. Typography (the biggest set of hand fixes)

**Headings and labels are near-black, not red.** The designer recoloured every red heading to Impact `#202020`
("Spending Limits", "Hedonic Treadmill", "Savings", "Before"/"After", "Monthly expenses", "Salary going into EMI"…).
- **RED (#A4403B) is only for the number that hurts:** ₹11.5 Lakh, +₹4,000 extra, 60%, +43%, a red subtotal,
  negative table values, a "4%" savings rate.
- **GREEN is for "money left"** (savings, a 30% savings rate, ₹2.5L saved): numbers `green` #3E8A2A, tiles
  `greentile` #68B534. It is the one exception to the three accents, used only for money left; say so in the
  report when a frame uses it.
- The kit follows this: hanging-board / compare-board titles are red only when they hold a number (digit, ₹ or %),
  otherwise near-black (`heading` #202020). Give `"color"` to override.

| Element | What the team ended with | In the kit |
|---|---|---|
| Frame heading | Impact 56–96, `#202020` | text layer `font:"imp"`, `color:"heading"` |
| Label on a scene | cream paper strip + Impact 52 `#202020` + small up/down arrow | image `asset:props/finish/label_strip_cream.png` + text + `arrow_green_up_small` / `arrow_red_down_small` |
| Label on a split scene | blue `#447599` box + Bricolage SemiBold 49 white, or cream strip + Impact 65 `#202020` | rect `color:"blue"` + text, or the strip |
| Free label + pointer | Impact 52–63 `#202020` + thin black hand-drawn curved arrow | text + `asset:props/finish/arrow_handdrawn_up.png` / `_down_left.png` (or an `arrow` layer, `color:"ink"`) |
| Receipt rows | **all rows one size**: label Bricolage SemiBold 25, amount Bricolage Bold 25, black | `table` with `"style":"receipt"` |
| Receipt subtotal | "Subtotal" SemiBold 25 + amount Bold/ExtraBold 34 red | `row_styles: {"n": "subtotal"}` |
| Receipt total | white on the dark bar (unchanged) | `row_styles: {"n": "total"}` |
| Grid legend | "1 tile = ₹1,000 per month" 26 `#3F3833`, or red tile + Bricolage Regular 34 `#202020` | text `color:"source"` / `asset:props/finish/legend_red_tile.png` + text |
| Source line | 26 `#3F3833`, bottom-left; never white | text `size:26`, `color:"source"` |
| Checklist | header Impact black; items Bricolage Regular 32 `#060606`; **green** ticks | `checklist` (defaults now match: `title_size` 56, `item_size` 32, green ticks) |
| Wooden hanging tag | "Salary Growth" Bricolage SemiBold 40 over "+43%" Impact 100 red; "1 BHK" over "₹36,000/month" Impact 86 black | `hangtags` (`kicker` + `title`, `size`, `color`) |
| Timelapse year chip | Impact 60 white on a red box | rect `color:"red"` + text white |
| Pie / donut | % inside the wedge Impact 74 white + name Bricolage SemiBold 26 white; outside callouts Impact 32–39 + name 21–26 near-black | `pie` + `callouts` |
| Article / screenshot card | headline Bricolage SemiBold 71, body light 30, date Impact 67 `#717171` | `article` (`title_size`, `body_size`) |
| Comment bubbles | Bricolage SemiBold/Bold 23–45 black, 1–2 words per line ("Zero / savings", "Rent / ₹36K!") | `asset:props/finish/comment_bubble_paper.png` + text |
| Price tag | "₹1,04,000" Impact 50 red; "Basket Price" Bricolage Light 19 | `hangtags` without kicker |

- **Never shrink single receipt rows to make them fit** (26–34 px was delivered; the designer reset all to 25).
- **Never a red box with white Impact for a label.** Every one of these was replaced (cream strip or blue box).
- The team's Photoshop files used Inter for source lines and legends; the kit keeps to Impact + Bricolage, so write
  those in Bricolage Regular at the same size and colour.

## 2. Backgrounds
- **The sky is the DEFAULT backdrop for every paper frame, grid and receipt frames included** (team confirmed
  2026-11-27). The kit's default `bg` is `"sky"`; use `"paper"` only when the user asks.
- The team's own version is a round sky patch at the top centre over crumpled paper, only its lower arc showing:
  `asset:props/finish/sky_circle_shape_user.png` at about x −20, y −870, w 1972 over `bg:"paper"`.
- Story sets (office, 1BHK, cab, train, clinic) stay full-bleed dioramas.

## 3. One graphic with several states = ONE PSD
The designer merged separate frame PSDs into one file per graphic number, one named group per state, toggled on
and off (#79 `2023 | 2024 | 2025 | 2026`, #83 `GYM | SHOPPING | MOVIE | GAME`, #84 `PG | 2BHK | 1BHK`, #85 `Local
Train | Cab`, #92 `70 BOXES RED | 98 BOXES RED`, #93 `1 shot | 2 shot`).
- In the kit, the states stay `_b`, `_c` frames of the same id, and **each state's `name` says the state** ("2023",
  "gym", "70-red"), so the groups come out named. Keep the shared Arjun / foreground identical in every state.
- Mention in the report which frames are states of one graphic, so they can be merged into one PSD.

## 4. Composition fixes (learn the reason)
- **Story state carries over.** A grid / meter / receipt shows what is true at that point of the story (#117
  continues #92's grid: 98 red, 2 green; it was wrongly reset to all green). Increment rows are green, inside the thin
  dashed rounded box (`increment_rows_dotted_box.png`). Always ask: what does the grid / meter / receipt show now?
- **Rent changes with the story** (₹29,250 sharing the 2BHK, ₹36,000 after moving to the 1BHK). Re-check every
  receipt line against the current beat.
- **Arjun never blocks the main object.** On a scale he stands in front but to one side (offer a no-Arjun version);
  savings go LEFT and high (flat 3-D stack, `green_tile_flat_3d.png`), the heap RIGHT and low, labels above each side.
- **A heap "explodes"**: top items fly upward at angles ("upgrades growing"); every heap item its own layer.
- **"Zoom in" in the storyboard = an animation zoom.** Deliver the source framing unchanged (#119 is exactly #97)
  and say the zoom happens in animation. Never crop.
- **A checklist shows all its text in every frame;** only the ticks animate (use `checked` for the tick count).
- **Meters, not tiles, for "savings"**: the semicircle savings gauge (`savings_meter_gauge/strip/needle/hub`, the
  needle its own layer, rotating round the hub); a cream strip reads "Savings Rate 4%".
- **Before/After = a 2-up split with cream labels** (#88 cab vs train). Several lifestyle scenes = 2×2 with one
  centred label on a cream band.
- **The closing comments frame:** skyline + bubbles, no heading, Arjun holding the "Comment / your story below" sign
  (`asset:characters/arjun_city_comment_sign.png`).
- **Phones:** a phone in hand over the blurred room with a BLANK screen; the UI is kit text and shapes (Add to Cart
  Impact 46 white, ₹799 red, item name Bricolage SemiBold 36).
- **Research proof:** pin a real screenshot card on the same board/clipboard or use an `article` card; leave the
  space empty and ask for the screenshot rather than inventing one.
- **Prefer a clear "X vs money" layout to an effect** (#95: the 1BHK cut-away + "₹36,000/month" tag left, "Monthly
  expenses" + grid right; the paper-dust collapse was not used).

## 5. Image QC (the corrections that came back again and again; check every image BEFORE showing it)
1. Every character is a wooden block: head + neck + torso = ONE flat block (Arjun AND extras).
2. Arjun is matched to the episode's approved Arjun every time (the build sends his cut-out with every prompt that has
   him; word-only descriptions drift).
3. Arjun keeps his normal proportions on props (treadmill, bed, desk); composite an approved cut-out if needed.
4. Happy = the stick-line smile, never an open mouth; no drawn eyes beyond the dots.
5. Small C-hands; no long arms or paddle palms.
6. Perspective: in classrooms and crowds faces turn to the camera; in rooms Arjun is small with big natural windows,
   nothing stretched; buildings front-on and zoomed out so the whole building shows.
7. Mumbai skyline = iconic buildings (Taj, CST, BSE, Rajabai) front-on, Marine Drive in front.
8. Objects belong to the paper theme (bulbs, devices: paper craft).
9. Objects sit on something: jars and boxes on a table or base; wall items hang from a nail, no floating shadow; a
   slip on a desk lies straight from Arjun's point of view.
10. Offices: Arjun is an employee in an open office with colleagues at desks, facing the camera; only the background
    changes between timelapse frames.
11. Phones / TVs are generated empty; the UI is kit text.
12. **Separate layers whenever there is more than one object of a kind** (scales and their cash, bulbs, Arjun on a
    bed, the gauge needle, paper dust, every heap item, pie pointers and numbers, the board): put each on its own
    image layer, or as its own `gen` cut-out, unasked.

## 6. Workflow
- Show the images first and wait for approval before final delivery; never deliver unapproved images.
- Show the background you are using when you start.
- A "New VD" under a graphic in a re-sent storyboard replaces the old one: re-read the storyboard every run
  (numbering can shift).
- A graphic marked "skipped" / "not approved" is left out and listed in the report.
