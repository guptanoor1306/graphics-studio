# Fonts

The theme uses licensed faces. The CSS tries the installed font first (`local()`), then the file in this folder.

| In the PSDs | Bundled here | Note |
|---|---|---|
| Galgo (VF) | GalgoVF.woff | team-supplied variable font (200–700) |
| SF Pro Display | — | Apple font, not redistributable; fallback Inter (bundled) |
| Rita Ultra Bold | — | the team's copy is a DEMO licence; fallback Alfa Slab One (bundled) |
| Hanson Bold | — | "personal use" licence; fallback Alfa Slab One |
| Behind The Nineties Md It | — | fallback Instrument Serif Italic (bundled) |
| Funnel Display, Bricolage Grotesque, Manrope, Montserrat, Red Hat Display, Aleo, Inter, Instrument Serif, Alfa Slab One | woff2 subsets | open-source (SIL OFL), from @fontsource |

For pixel-matched output install SF Pro Display, Rita Ultra and Hanson on the render machine (or drop their files in this folder and add `@font-face` lines in `templates/gold.css`).
