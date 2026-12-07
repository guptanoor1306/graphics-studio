# zero1-gold-graphics

Reusable Gold IP kit for the Zero1 channel: script or team storyboard → storyboard → 1920×1080 graphics.

- `SKILL.md` — the instructions Claude follows (works from a raw script or the team SB PDF)
- `scripts/build.py` — renders `spec.json` to PNGs (Playwright/Chromium), QA contact sheets and WARN checks
- `templates/gold.css` — the theme (palette, type, components)
- `assets/` — 70+ cut-out props, 13 presenter plates (`plates.json` holds face boxes and text zones), `INDEX.md`
- `references/` — spec format, style guide, video breakdowns (V1–V3 + theme folder), storyboard rules
- `examples/example_spec.json` — 17 frames covering every component; `examples/preview/` has the rendered result
- `fonts/` — fallback fonts + Galgo VF; see `fonts/README.md` for licensed faces

Quick start: `python3 scripts/build.py examples/example_spec.json --out out`

Graphics Studio / LA Studio integration: same shape as the other IP kits — put this folder under `themes/zero1-gold/`, expose `frame_html(frame, look)` from `scripts/build.py` (components table `R`, plates, decor presets) and read items from the spec; every layer in the HTML carries a `data-layer` attribute for the editable export.
