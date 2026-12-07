# spec.json format

```json
{"look": {"bg": "dark", "plate": "sofa_wide"},
 "frames": [ {"id": "5.37", "bg": "dark", "decor": "bars_br", "items": [ … ]},
             {"id": "9.38", "mode": "osa", "plate": "hold_bar", "items": [ … ]} ]}
```
- `id`: the SB number (or `3a`, `3b` for build states). Becomes the PNG name.
- `mode`: `fss` (default) full-screen slide · `osa` / `ost` over the presenter (needs `plate`).
- `bg` (fss): `dark` #111 + faint rings (default) · `black` · `ink` #242424 + rings · `cream` radial gold-cream (charts, tables, props) · `pale` flat #FFFEE3 (plain charts) · `white` · `chroma` (green box for footage).
- `decor`: preset name or list. Presets: `corners` (gold bars bottom-left + bottom-right — tables/data), `bars_br`, `bars_tl`, `bars_tl_br`, `chapter` (sticky notes, tablet, clipboard, coins, bars, "Nightmare Price" tag), `none`. Custom: `[{"src":"gold_bar_big","x":1420,"y":780,"rot":-18,"w":500,"flip":false,"o":1}]`.
- `zone`: `{x,y,w,h,valign,align}` content box. FSS default x120 y60 w1680 h960 centred; plates carry their own zone (lower third, left or right panel).
- `gap` (px between stacked items, 40) · `fit` (max auto-scale; 1.5 FSS / 1.1 anchor; `false` = off) · `shade:false` hides the plate's dark gradient.
- Items stack top-to-bottom; give an item `x`/`y` to place it absolutely (`wide`, `slab`, `investors`… all work).
- **Text markup:** `**yellow keyword**`, `++gold++`, `__bold__`, `{o:orange}`, `{r:red}`, `{g:green}`, `|` = line break.
- Assets: bare name from `assets/INDEX.md` (`gold_bar_big`) or `plates/...`.

## Presenter plates (assets/plates/plates.json)
| plate | framing | zone |
|---|---|---|
| sofa_wide / sofa_wide_b | V1 sofa set, wide | lower third y 700–1020 |
| sofa_zoom | sofa set, slightly closer | lower third |
| sofa_hands_knees | hands on knees, right of centre | left panel x 60–960 |
| hold_bar | holding a gold bar, left of centre | right panel x 1160–1860 |
| closeup_green | olive wall close-up | right panel top |
| closeup_dark_b | olive wall close-up, right of centre | left panel |
| board | top-down black board on white desk | over the board |
| v2_desk_wide | V2 desk set (green sweater), wide | lower third |
| v2_desk_dark | V2 desk set, medium | left panel |
| v2_portrait_grey | V2 portrait crop for the rounded-box typography frame | use item `portrait` |
| v2_desk_top | top-down desk with stones/board | left strip |
| v2_city_et | skyline photo backdrop for news cards | news card at top-left |
New presenter or framing: ask for a frame grab, save as `assets/plates/user_<framing>.jpg`, add an entry to plates.json (copy the closest `zone`, set `face` = [x0,y0,x1,y1] so WARNs fire if text covers the face).

## Items
| t | keys | use for |
|---|---|---|
| `heading` | text, size 96, align, foil?, sub?, face ("fun") | slide title (left = table/chart title) |
| `text` | text, size 48, weight, color, align, w, face, italic | any line; `size 84 weight 600 face fun` is the lower-third look |
| `slab` | text, size 260, foil true | giant gold slab keyword ("GOLD", "RECENCY") |
| `wide` | text, size 120 | extended flat-gold title ("3 QUESTION") |
| `pills` | items, active?, size 60, min_w, taper | question/agenda list in tapering dark pills |
| `chips` | items, op "+" | "Do SIP + chip" mini equation |
| `source` | text, label "Source:", dark?, tiny? | bold-label source pill |
| `explained` | text, lead "Explained" | cream info pill with orange star (definition) |
| `sticker` | text, size | yellow tilted tag |
| `social` | handle, label "Tag Us On", icon (icon_instagram / icon_linkedin) | social call-out |
| `news` | brand, date, headline, body?, highlight? (substring), source?, size | news card on dark/photo background |
| `table` | title?, head, rows, hl (row idx), flex, w | cream "recreate the table" with pill headers + orange highlighted row |
| `dtable` | head, rows, hl ([row,col] cells or row idx), w | dark grid table; `{r:…}` for red cells |
| `stats` | items [{value,label}], size 148, gap | giant gold-foil numbers row |
| `bars` | items [{label,value,display,muted?}], w, h | gold-gradient bar chart on cream |
| `line` | values, min, max, y_labels, x_labels, tags [{at,text,y?}], color, dark?, dot | line chart with black callout tags |
| `tiles` | items [{t,n?}], active?, style (row default / big) | numbered factor reveal: row of tiles, or one big tile for the active factor |
| `strategy` | title, name, next [{title,name}] | Strategy boxes joined by a line |
| `chapter` | no ("Chapter I"), title, cursor | chapter title (use with `decor chapter`) |
| `chroma` / `dataframe` | w, h, text | green footage box / bezelled data frame |
| `persons` | a:{name,img}, b:{name,img} | two spotlight cards + two green boxes |
| `investors` | items [{label,img,w,h,dy,line}] | spotlight persona cards with gold connector lines |
| `yt` | title, channel, views | YouTube-style card |
| `portrait` | plate, w 820, h 1004 | rounded presenter box (place words around with x/y items) |
| `row` | items, gap | items side by side |
| `img` | src, w, h, rot | any asset |
| `html` | raw | last resort |
