---
name: zero1-gold-graphics
description: Turn a Zero1 by Zerodha Gold IP video script or team storyboard (gold, silver, markets, macro, investor-psychology topics) into a beat-by-beat storyboard and 1920x1080 PNG graphics in the Gold house style — dark/cream/gold full-screen slides plus over-the-presenter frames.
---

# Zero1 · Gold IP — script / storyboard → graphics

Learned from three shipped videos and the team's PSD library: **Gold vs Silver**, **2026 Crash**, **Topical: Gold Falls, Should You Invest?** (plus extra frames from the shared theme folder: Sensex chart, Recency Bias typography, 3-investor slide, news cards, YouTube card).

Output: (1) a short storyboard in chat, (2) one PNG per rendered frame, (3) a zip of PNGs + `spec.json`. One PNG per frame; `--overlay` also writes a transparent overlay for over-the-presenter frames.

## Cost rules (follow strictly)
- Read only this file and `references/spec_format.md`. Copy patterns from `examples/example_spec.json`. Open `references/style_guide.md` / `video_breakdowns.md` only if you need design detail or a precedent.
- Find assets with `grep -i <word> assets/INDEX.md` — never open the whole index or the images.
- Write ALL frames in **one** `spec.json`, build with **one** command, view each `_sheet_N.jpg` once, then fix only what's wrong with `--only <ids>`.
- Keep chat replies short: storyboard, frame counts, files.

## Step 1 — Setup
```bash
mkdir -p job && cd job
[ -d zero1-gold-graphics ] || unzip -q /path/to/zero1-gold-graphics.zip     # skip if installed as a skill
python3 -c "import playwright" 2>/dev/null || pip install playwright --break-system-packages -q; python3 -m playwright install chromium 2>/dev/null || true
K=zero1-gold-graphics      # or the installed skill folder
```
If Chromium can't be installed, set `CHROMIUM_PATH`. No code execution → deliver storyboard + `spec.json` only and say so.

## Step 1b — If a team storyboard (SB doc / PDF) is attached, it is the source of truth
The Gold SBs number every graphic and label it. **Keep the SB's numbers (timestamps like `5.37`, `2.15`) as frame ids.** Render every FSS and every OST/OSA item; B-roll and screen-capture items are not designed.
| SB label / note | What the designers did | Our frame |
|---|---|---|
| **FSS** (full-screen slide) | dark `#111` slide with faint rings, or cream / pale-yellow slide for charts and tables | `mode fss`, `bg dark|black|cream|pale|ink` |
| **OST / OSA** (over presenter) | text, lower third or card over the presenter plate | `mode osa` + `plate` |
| "Highlight as per VO" | one frame; editor animates the highlight | one frame, no state |
| "Reveal" / "Build" (e.g. 4 factors one by one) | row of tiles, then a big single tile | `tiles` row, then `tiles style big active n` |
| "Recreate the table" / "Ref image" | rebuild as clean cream table; never paste the screenshot | `table` / `dtable` |
| "Add source in corner" | white rounded Source pill bottom-left | `source` item |
| "Chapter slide" | props around, thin serif "Chapter I" + big title | `chapter` + `decor chapter` |
| "Space for chart / Frame for data" | cream slide, gold bars in corners, bezel with chroma-green box the editor fills | `dataframe` |
| "Person A / Person B" | cream slide, two spotlight cards top corners, two green footage boxes | `persons` |
| "Social handle call-out" | cream pill "Tag Us On [icon] handle" over presenter | `social` |
| B-roll, news footage, screen capture, live chart | not designed — write `Need footage` / `Need SC` | none |
- Highlighted lines in the SB are the design brief; the plain paragraph is the voice-over.
- If SB and script disagree on a fact, follow the script and flag it.

## Step 2 — Hero and thread (decide before labelling beats)
Gold is the hero object (the gold bar), silver is its foil. One look all video: dark rings slide for ideas, cream slide for data, presenter plate for statements. Gold bars appear in the corners of data slides. State the hero and the order of sections in the first storyboard line.

## Step 3 — Label each beat (ONE label)
- **FSS** — only when the picture is the point: list of questions/agenda (`pills` under `wide` title), numbered factors (`tiles`), a data table (`table`/`dtable`/`stats`), a chart (`bars`/`line`), a news headline (`news`), a chapter title, a strategy box, three personas (`investors`), a keyword title (`slab`).
- **Anchor frame (osa/ost)** — the statement or number the presenter says while on camera: lower-third line, one giant gold keyword, "Explained:" pill, social call-out, source/footnote pill. Budget ≈ 1 per 150 spoken words; the rest are one-line **anchor notes** with exact text.
- **Footage / B-roll / Screen capture** — nothing designed.
Density: about 1 designed frame per 60–90 spoken words in the team's videos; do not make a frame just to highlight a word the voice-over reads.

## Step 4 — Build
Write `spec.json` (format: `references/spec_format.md`), then:
```bash
python3 $K/scripts/build.py spec.json --out out [--overlay]
```
It renders each frame, auto-fits content, prints `WARN` lines (off-frame, covers presenter face, text under 26px, "~", Western digit grouping, shrunk content) and writes `out/_sheet_N.jpg`. View each sheet once; fix with `--only 7,12`.

## Step 5 — Review (on the sheet)
1. One idea per frame; ≤ 6 words in a heading; text ≥ 36px on slides.
2. Palette only: dark `#111`, cream `#F5F5DB`, yellow `#FFF238` for **keywords**, gold foil for hero words/numbers; orange `#F0B04F` for numerals. No other accent colours except green/red in charts.
3. Gold bars/props in corners only, never behind text; presenter face never covered.
4. Numbers exactly as the script; Indian grouping (₹12,00,000); no "~"; Source pill whenever a number comes from outside.
5. Real news brands appear only as the **header line of a news card** (ET, Business Insider, Reuters) exactly as the SB asks; otherwise no logos.
6. Missing asset → use the closest INDEX entry and list it under "Assets to request".

## Step 6 — Deliver
Zip `out/*.png` + `spec.json`. Close with frame counts (FSS / anchor vs budget), footage/SC needs, assets to request. Fonts: the kit uses `local()` first for the proprietary Galgo / SF Pro / Rita / Hanson and ships open fallbacks (see `fonts/README.md`) — renders on a machine without them use the fallbacks.
