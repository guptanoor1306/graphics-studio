# Zero1 · Gold IP — style guide (measured from the team PSDs)

Canvas 1920×1080. Two worlds on one gold thread: **dark** slides for ideas, **cream/pale** slides for data.

## Palette
| token | hex | use |
|---|---|---|
| bg dark | `#111111` (`#000000` for black/table slides, `#242424` for persona slides) | slide background; faint concentric rings on top (opacity ≈ .5) |
| panel / pill | `#212121` / `#181818` / `#232323` | tiles, pills, chips (1–2px `rgba(255,255,255,.1)` border, or gold-ish `rgba(240,176,79,.55)` for tiles) |
| cream text | `#F5F5DB` | all text on dark |
| keyword yellow | `#FFF238` | the ONE highlighted word/number per line |
| gold foil | gradient `#FFF238 → #E9C21E → #B98A0E` (title words) / `#B8901C → #8C6A0E` on cream | hero words ("GOLD", "RECENCY"), big stats |
| flat gold | `#C4A25A` | extended "3 QUESTION"-type titles, connector lines |
| orange | `#F0B04F` | big numerals on factor tiles, table header pill |
| cream bg | radial `#FFF9EB → #F3E6C3` | chart/table slides with props |
| pale bg | `#FFFEE3` | plain chart slides (Sensex, periods) |
| chart | green `#16A34A` line / `#E5534B` declines / black callout tags | |
| chroma | `#00A859` | placeholder boxes for footage |

## Type (proprietary faces use `local()` first, fallback second)
| role | face (PSD) | fallback bundled |
|---|---|---|
| display titles, numbers | Galgo Bold/Medium (VF bundled) | Funnel Display |
| body, lower thirds, tables | SF Pro Display (Light 300 for subtext, Semibold 600 for headings) | Inter |
| gold slab keyword | Rita Ultra Bold (V1), Hanson Bold (V2) | Alfa Slab One |
| chapter / table header italics | Behind The Nineties Md It | Instrument Serif Italic |
| chapter + strategy titles | Funnel Display Light/Regular/Medium | Funnel Display |
| factor tiles | Bricolage Grotesque Regular | Bricolage Grotesque |
| tables, YouTube cards | Manrope Medium/Bold | Manrope |
| ET-style headline | Aleo Bold | Aleo |
| tag "Nightmare Price" | Red Hat Display Bold | Red Hat Display |
| social call-out | Montserrat Medium | Montserrat |
Sizes seen: slide titles 96–137px; lower thirds 62–84px; table body 34–45px (PSD points ≈ pixels ×0.37 at 1920); factor numerals 453px; stat numbers ≈148px; source pill 24–28px (the only text under 36px).

## Components
- **Source pill** — white (or dark) rounded rect, bold "Source:" + light text, bottom-left (x≈45, y≈965).
- **Gold bars** — textured PNG bars with soft shadow in corners (bottom-right pair + left single on tables; top-left small + bottom-right large on dark slides). Never behind text.
- **Highlighter** — on news/proof cards the SB's highlighted words get a flat marker box: yellow `#FFF200` on white pages (Business Insider, ET article), brick `#B5766B` on dark photo cards.
- **Question/agenda pills** — 3 tapering pills (60→56→52px, widths 1080/920/760) under a gold flat extended title.
- **Factor tiles** — 4 tiles 320×330 radius 34, border orange 55%, orange numeral 453px overlapping the top edge, 60px cream label. Active state: single 420×420 tile with 2 concentric halo rings.
- **Strategy boxes** — 760×295 rounded dark boxes with orange hairline border, "Strategy N" Light 45px + name Medium 62px; thin vertical connector to smaller "mini" boxes.
- **Chapter** — props around (sticky notes TL, tablet TR, clipboard BL, coins, bars BR, "Nightmare Price" tag bottom-right), thin outlined serif "Chapter I", Funnel 137px title, gold cursor bar.
- **Persona cards** — dark card with warm spotlight cone, standing character, white label bottom; gold dot + curved connector line below.
- **Typography on portrait** — presenter in a centred rounded 820×1004 box on black; a giant gold-foil slab word crosses over the box; small SF Pro words left/right.

## Do / don't
- One highlighted (yellow) word per text line; gold foil only for the hero word or number of the frame.
- Cream slides use black text; yellow keyword becomes `#C98A00`.
- Don't mix foil on dark with foil on cream in one video section; don't add a third accent colour.
- Gold bars/nuggets and silver props are the only photographic elements; keep everything else flat vector.
