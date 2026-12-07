#!/usr/bin/env python3
"""Zero1 · Gold IP graphics: build every frame of a video from ONE JSON spec.

Usage:  python3 scripts/build.py spec.json [--out out] [--only 3,7a] [--no-sheet] [--overlay]

Renders 1920x1080 PNGs: full-screen slides (mode fss, on one of 6 backgrounds) and over-the-presenter frames
(mode osa/ost, composited on a presenter plate with a shade). --overlay also writes a transparent <id>_overlay.png
for over-the-presenter frames (editor drops it on the footage).
Writes <out>/_html/<id>.html (data-layer attributes for Graphics Studio), <out>/<id>.png, <out>/_sheet_N.jpg (QA sheets)
and prints WARN lines. Spec format: references/spec_format.md · working example: examples/example_spec.json
"""
import json, os, sys, html, re, math, asyncio
KIT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
E = html.escape
_pj = os.path.join(KIT, 'assets', 'plates', 'plates.json')
PLATES = json.load(open(_pj)) if os.path.exists(_pj) else {}

def md(s):
    """**yellow**  ++gold++  __bold__  {o:orange} {r:red} {g:green}  | = line break"""
    s = E(str(s))
    s = re.sub(r'\*\*(.+?)\*\*', r'<span class="k-y">\1</span>', s)
    s = re.sub(r'\+\+(.+?)\+\+', r'<span class="k-g2">\1</span>', s)
    s = re.sub(r'__(.+?)__', r'<b>\1</b>', s)
    s = re.sub(r'\{o:(.+?)\}', r'<span class="k-o">\1</span>', s)
    s = re.sub(r'\{r:(.+?)\}', r'<span class="k-r">\1</span>', s)
    s = re.sub(r'\{g:(.+?)\}', r'<span class="k-g">\1</span>', s)
    return s.replace('|', '<br>')

def img(src, w=None, h=None, style='', cls=''):
    if not src: return ''
    p = src if '/' in src else f'illus/{src}'
    if not re.search(r'\.(png|jpg|jpeg|webp)$', p): p += '.png'
    st = (f'width:{w}px;' if w else '') + (f'height:{h}px;' if h else '') + style
    return f'<img class="{cls}" src="../assets/{p}" style="{st}">'

# ============================================================== text & basics
def heading(i):
    sz = i.get('size', 96); al = i.get('align', 'center')
    cls = 'h-left' if al == 'left' else ('h2' if i.get('face') == 'fun' else 'h1')
    t = md(i['text'])
    if i.get('foil'): t = f'<span class="foil">{t}</span>'
    sub = f'<div class="sub" style="text-align:{al};margin-top:14px">{md(i["sub"])}</div>' if i.get('sub') else ''
    return f'<div style="text-align:{al}"><div class="{cls}" style="font-size:{sz}px;text-align:{al}">{t}</div>{sub}</div>'

def text(i):
    return (f'<div class="txt" style="font-size:{i.get("size",48)}px;font-weight:{i.get("weight",400)};color:{i.get("color","inherit")};'
            f'text-align:{i.get("align","center")};max-width:{i.get("w",1500)}px;{"font-family:var(--f-fun);" if i.get("face")=="fun" else ""}{"font-style:italic;" if i.get("italic") else ""}">{md(i["text"])}</div>')

def slab(i):
    cls = 'slab ' + ('foil' if i.get('foil', True) else '')
    return f'<div class="{cls}" style="font-size:{i.get("size",260)}px">{md(i["text"])}</div>'

def wide(i):
    return f'<div class="wide flat-gold" style="font-size:{i.get("size",120)}px;white-space:nowrap">{E(i["text"])}</div>'

def pills(i):
    a = i.get('active'); sz = i.get('size', 60)
    rows = ''
    for n, t in enumerate(i['items']):
        on = 'on' if a is None or a == n else ''
        rows += f'<div class="p {on}" style="font-size:{sz - 4*n if i.get("taper",True) else sz}px;min-width:{i.get("min_w",1000) - 80*n if i.get("taper",True) else i.get("min_w",1000)}px;{"opacity:.4;" if a is not None and a != n else ""}">{md(t)}</div>'
    return f'<div class="pillrow">{rows}</div>'

def chips(i):
    parts = []
    for n, c in enumerate(i['items']):
        parts.append(f'<div class="chip">{md(c)}</div>')
        if n < len(i['items']) - 1: parts.append(f'<span class="plus">{E(i.get("op","+"))}</span>')
    return f'<div style="display:flex;align-items:center;gap:30px">{"".join(parts)}</div>'

def source(i):
    lab = i.get('label', 'Source:')
    return f'<span class="source {"dark" if i.get("dark") else ""} {"tiny" if i.get("tiny") else ""}"><b>{E(lab)}</b> {md(i["text"])}</span>'

def explained(i):
    return (f'<div class="explained"><div class="star">{img("icon_star_orange")}</div>'
            f'<div><b>{E(i.get("lead","Explained"))}:</b> {md(i["text"])}</div></div>')

def sticker(i): return f'<div class="sticker" style="font-size:{i.get("size",64)}px">{E(i["text"])}</div>'

def social(i):
    ic = img(i.get('icon', 'icon_instagram'))
    return f'<div class="social"><span>{E(i.get("label","Tag Us On"))}</span>{ic}<span>{E(i["handle"])}</span></div>'

def news(i):
    body = md(i.get('body', ''))
    if i.get('highlight'): body = body.replace(E(i['highlight']), f'<mark>{E(i["highlight"])}</mark>')
    src = f'<div style="margin-top:46px">{source({"text": i["source"], "dark": True})}</div>' if i.get('source') else ''
    bd = f'<div class="body">{body}</div>' if body else ''
    return (f'<div class="news"><div class="top"><div class="brand">{md(i["brand"])}</div><div class="date">{E(i.get("date",""))}</div></div>'
            f'<div class="hl" style="font-size:{i.get("size",96)}px">{md(i["headline"])}</div>{bd}{src}</div>')

# ============================================================== tables, stats, charts
def table(i):
    cols = len(i['head']); wd = i.get('w', 1300)
    hc = ['a', 'b', 'c']
    th = ''.join(f'<div class="th {hc[n] if n < 3 else ""}" style="flex:{i.get("flex",[1]*cols)[n]}"><span>{md(h)}</span></div>' for n, h in enumerate(i['head']))
    hl = i.get('hl', []); hl = [hl] if isinstance(hl, int) else hl
    rows = ''.join(f'<div class="r {"hl" if n in hl else ""}">' + ''.join(f'<div style="flex:{i.get("flex",[1]*cols)[k]}">{md(c)}</div>' for k, c in enumerate(r)) + '</div>' for n, r in enumerate(i['rows']))
    ttl = f'<div style="font-family:InterX;font-weight:600;font-size:54px;color:#111;margin-bottom:40px">{md(i["title"])}</div>' if i.get('title') else ''
    return f'<div style="width:{wd}px">{ttl}<div class="tbl" style="width:{wd}px"><div class="thr">{th}</div>{rows}</div></div>'

def dtable(i):
    head = ''.join(f'<th>{md(h)}</th>' for h in i['head'])
    hl = i.get('hl', []); rows = ''
    for n, r in enumerate(i['rows']):
        rows += '<tr>' + ''.join(f'<td class="{"hl" if [n, k] in hl or n in [h for h in hl if isinstance(h, int)] else ""}">{md(c)}</td>' for k, c in enumerate(r)) + '</tr>'
    return f'<table class="dtbl" style="width:{i.get("w",1500)}px"><tr>{head}</tr>{rows}</table>'

def stats(i):
    cells = ''.join(f'<div style="text-align:center"><div class="stat foil" style="font-size:{i.get("size",148)}px">{md(s["value"])}</div><div class="statlab">{md(s["label"])}</div></div>' for s in i['items'])
    return f'<div style="display:flex;gap:{i.get("gap",120)}px;justify-content:center">{cells}</div>'

def bars(i):
    items = i['items']; W, H = i.get('w', 1500), i.get('h', 640); n = len(items); mx = max(x['value'] for x in items)
    bw = W / n * 0.52; svg = [f'<svg width="{W}" height="{H+130}" viewBox="0 0 {W} {H+130}"><defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE27A"/><stop offset=".5" stop-color="#D9A31B"/><stop offset="1" stop-color="#9C6F0C"/></linearGradient></defs>']
    for k, it in enumerate(items):
        x = W / n * (k + .5) - bw / 2; bh = H * it['value'] / mx * .86; y = H - bh
        fill = 'url(#gb)' if not it.get('muted') else '#CFC7A8'
        svg.append(f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="10" fill="{fill}"/>')
        svg.append(f'<text x="{x+bw/2}" y="{y-20}" font-size="48" font-weight="700" text-anchor="middle" fill="#111" font-family="GalgoX,Funnel,sans-serif">{E(str(it.get("display",it["value"])))}</text>')
        svg.append(f'<text x="{x+bw/2}" y="{H+60}" font-size="38" text-anchor="middle" fill="#111" font-family="InterX,sans-serif">{E(it["label"])}</text>')
    svg.append(f'<line x1="0" y1="{H}" x2="{W}" y2="{H}" stroke="#222" stroke-width="3"/></svg>')
    return ''.join(svg)

def line(i):
    v = i['values']; W, H = i.get('w', 1600), i.get('h', 560); lo = i.get('min', min(v)); hi = i.get('max', max(v)); n = len(v)
    X0 = 170
    px = lambda k: X0 + (W - X0 - 60) * k / (n - 1); py = lambda x: 40 + (H - 80) * (1 - (x - lo) / (hi - lo))
    col = i.get('color', '#16A34A'); dark = i.get('dark', False); tc = '#F5F5DB' if dark else '#111'
    pts = ' '.join(f'{px(k):.1f},{py(x):.1f}' for k, x in enumerate(v))
    s = [f'<svg width="{W}" height="{H+110}" viewBox="0 0 {W} {H+110}">']
    for k, lab in enumerate(i.get('y_labels', [])):
        y = 40 + (H - 80) * (1 - k / max(1, len(i['y_labels']) - 1))
        s.append(f'<text x="{X0-30}" y="{y+12}" font-size="32" text-anchor="end" fill="{tc}" font-family="InterX,sans-serif">{E(lab)}</text><line x1="{X0}" y1="{y}" x2="{W-50}" y2="{y}" stroke="{tc}" opacity=".12"/>')
    xl = i.get('x_labels', [])
    for k, lab in enumerate(xl):
        x = X0 + (W - X0 - 60) * k / max(1, len(xl) - 1)
        s.append(f'<text x="{x}" y="{H+50}" font-size="32" text-anchor="middle" fill="{tc}" font-family="InterX,sans-serif">{E(lab)}</text>')
    s.append(f'<polyline points="{pts}" fill="none" stroke="{col}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>')
    if i.get('dot', True): s.append(f'<circle cx="{px(n-1)}" cy="{py(v[-1])}" r="14" fill="{col}"/>')
    for t in i.get('tags', []):
        k = t['at']; x, y = px(k), py(v[k]); ty = t.get('y', y - 190)
        s.append(f'<line x1="{x}" y1="{ty+60}" x2="{x}" y2="{y}" stroke="{tc}" stroke-width="3"/><circle cx="{x}" cy="{y}" r="6" fill="{tc}"/>')
    s.append('</svg>')
    tags = ''.join(f'<div class="tag" style="left:{px(t["at"])}px;top:{t.get("y", py(v[t["at"]]) - 190)}px;transform:translateX(-50%);font-size:30px">{md(t["text"])}</div>' for t in i.get('tags', []))
    return f'<div style="position:relative;width:{W}px;height:{H+110}px">{"".join(s)}{tags}</div>'

# ============================================================== Gold set pieces
def tiles(i):
    items = i['items']; a = i.get('active')
    if i.get('style') == 'big' and a is not None:
        it = items[a]
        return f'<div class="bigtile"><div class="n">{E(str(it.get("n", a+1)))}</div><div class="t">{md(it["t"])}</div></div>'
    out = ''
    for n, it in enumerate(items):
        st = '' if a is None else ('on' if n == a else 'dim')
        out += f'<div class="tile {st}"><div class="n">{E(str(it.get("n", n+1)))}</div><div class="t">{md(it["t"])}</div></div>'
    return f'<div class="tiles" style="padding-top:120px">{out}</div>'

def strategy(i):
    main = f'<div class="box"><small>{E(i["title"])}</small><b>{md(i["name"])}</b></div>'
    ext = ''
    for m in i.get('next', []):
        ext += f'<div class="line"></div><div class="box mini"><small>{E(m["title"])}</small><b>{md(m["name"])}</b></div>'
    return f'<div class="strat">{main}{ext}</div>'

def chapter(i):
    cur = '<span class="cur"></span>' if i.get('cursor', True) else ''
    return f'<div class="chap"><div class="no">{E(i["no"])}</div><div class="ti">{md(i["title"])}{cur}</div></div>'

def chroma(i):
    return f'<div class="chroma {"sq" if i.get("square") else ""}" style="width:{i.get("w",800)}px;height:{i.get("h",500)}px">{E(i.get("text",""))}</div>'

def dataframe(i):
    return f'<div class="frame-bezel"><div class="chroma sq" style="width:{i.get("w",1480)}px;height:{i.get("h",760)}px;border-radius:10px">{E(i.get("text","Frame For Data"))}</div></div>'

def persons(i):
    def card(p, side):
        return f'<div style="width:{i.get("cw",180)}px;height:{i.get("ch",260)}px;position:absolute;{side}:0;top:0">{img(p["img"], i.get("cw",180))}</div>'
    return (f'<div style="position:relative;width:1600px;height:900px">{card(i["a"], "left")}{card(i["b"], "right")}'
            f'<div class="chroma" style="position:absolute;left:50px;top:240px;width:520px;height:560px"></div>'
            f'<div class="chroma" style="position:absolute;right:50px;top:240px;width:520px;height:560px"></div></div>')

def investors(i):
    cards = ''
    for it in i['items']:
        w, h = it.get('w', 360), it.get('h', 520)
        cards += (f'<div style="position:relative;margin-top:{it.get("dy",0)}px"><div class="card" style="width:{w}px;height:{h}px;background:#151311">'
                  f'{img("spotlight", style=f"position:absolute;top:0;left:50%;transform:translateX(-50%);width:{w}px;height:{int(h*1.0)}px;object-fit:cover")}'
                  f'{img(it["img"], style=f"position:relative;height:{int(h*.58)}px;margin-top:{int(h*.16)}px")}<div class="cap" style="font-size:{it.get("fs",38)}px">{md(it["label"])}</div></div>'
                  f'<div style="width:3px;height:{it.get("line",160)}px;background:var(--gold);margin:30px auto 0"></div></div>')
    return f'<div style="display:flex;gap:{i.get("gap",90)}px;align-items:flex-start;justify-content:center">{cards}</div>'

def yt(i):
    return (f'<div class="yt"><div class="th"></div><div class="ti">{md(i["title"])}</div><div class="ch">{E(i.get("channel",""))}</div>'
            f'<div class="vw">{E(i.get("views",""))}</div></div>')

def portrait(i):
    p = PLATES[i.get('plate', 'v2_portrait_grey')]
    return (f'<div style="width:{i.get("w",820)}px;height:{i.get("h",1004)}px;border-radius:26px;overflow:hidden;position:relative">'
            f'<img src="../assets/plates/{p["file"]}" style="position:absolute;height:100%;left:50%;transform:translateX(-50%)"></div>')

def row(i):
    return f'<div style="display:flex;gap:{i.get("gap",60)}px;align-items:{i.get("align","center")}">{"".join(R[x["t"]](x) for x in i["items"])}</div>'

def image(i):
    rot = 'transform:rotate(%sdeg);' % i.get('rot', 0)
    return f'<div style="text-align:center">{img(i["src"], i.get("w"), i.get("h"), rot)}</div>'
def rawhtml(i): return i['raw']

R = {'heading': heading, 'text': text, 'slab': slab, 'wide': wide, 'pills': pills, 'chips': chips, 'source': source,
     'explained': explained, 'sticker': sticker, 'social': social, 'news': news, 'table': table, 'dtable': dtable,
     'stats': stats, 'bars': bars, 'line': line, 'tiles': tiles, 'strategy': strategy, 'chapter': chapter, 'chroma': chroma,
     'dataframe': dataframe, 'persons': persons, 'investors': investors, 'yt': yt, 'portrait': portrait, 'row': row,
     'img': image, 'html': rawhtml}

# ============================================================== decor presets
DECOR = {
 'corners': [{'src': 'gold_bar_table_left', 'x': -113, 'y': 654}, {'src': 'gold_bar_table_a', 'x': 1600, 'y': 790}],
 'bars_br': [{'src': 'gold_bar_big', 'x': 1420, 'y': 780, 'rot': -18}],
 'bars_tl': [{'src': 'gold_bar_small', 'x': 60, 'y': 20, 'rot': -22}],
 'bars_tl_br': [{'src': 'gold_bar_small', 'x': 60, 'y': 20, 'rot': -22}, {'src': 'gold_bar_big', 'x': 1420, 'y': 780, 'rot': -18}],
 'chapter': [{'src': 'sticky_notes', 'x': 0, 'y': 0}, {'src': 'tablet_nifty', 'x': 1380, 'y': -10}, {'src': 'clipboard_silver', 'x': 0, 'y': 440},
             {'src': 'coin_gold_a', 'x': 400, 'y': 970}, {'src': 'bars_stack_gold', 'x': 1600, 'y': 790}, {'src': 'tag_nightmare_price', 'x': 1280, 'y': 960, 'text': 'Nightmare Price'}],
 'none': []}

def decor_html(d, preset_key, edit=False):
    lst = DECOR.get(d, []) if isinstance(d, str) else d
    out = ''
    for n, x in enumerate(lst or []):
        st = f'left:{x.get("x",0)}px;top:{x.get("y",0)}px;' + (f'width:{x["w"]}px;' if x.get('w') else '') + f'transform:rotate({x.get("rot",0)}deg)' + (' scaleX(-1)' if x.get('flip') else '') + f';opacity:{x.get("o",1)}'
        if x.get('text'):
            out += (f'<div class="decor" style="left:{x.get("x",0)+14}px;top:{x.get("y",0)+26}px;width:230px;white-space:nowrap;text-align:center;font-family:RedHat,sans-serif;font-weight:700;'
                    f'font-size:30px;color:#000;transform:rotate({x.get("rot",-6)}deg);z-index:4">{E(x["text"])}</div>')
        ed = (f' data-spec-idx="{900 + n}" data-mf-path="props.{n}" data-layer-type="img" data-layer-label="{E(x["src"])}"' if edit else '')
        out += f'<img class="decor{" studio-editable" if edit else ""}"{ed} data-layer="decor" src="../assets/{x["src"] if "/" in x["src"] else "illus/"+x["src"]}{"" if x["src"].endswith((".png",".jpg")) else ".png"}" style="{st}">'
    return out

SHADE = {'bottom': 'linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.78) 100%)',
         'left': 'linear-gradient(90deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.55) 40%,rgba(0,0,0,0) 70%)',
         'right': 'linear-gradient(270deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.55) 40%,rgba(0,0,0,0) 70%)'}

# ============================================================== frame
_PLAIN = ('heading', 'text', 'slab', 'wide', 'sticker')          # one line of words: edited in place in Graphics Studio
_MARKUP = re.compile(r'\*\*|\+\+|__|\{[org]:|\|')

def _edit_attrs(idx, it, edit):
    """Graphics Studio's Edit layers: each item is a layer (moved / resized there; its words edited in place when
    they carry no markup). The studio saves a move as items.N.x / .y (+ w, scale when it left the fitted box)."""
    if not edit: return ''
    label = str(it.get('text') or it.get('title') or it.get('headline') or it.get('t'))
    label = re.sub(r'\{[org]:(.+?)\}', r'\1', re.sub(r'\*\*|\+\+|__', '', label)).replace('|', ' ')[:60]   # words, not markup
    a = (f' class="studio-editable" data-spec-idx="{idx}" data-mf-path="items.{idx}" data-stage-item="1"'
         f' data-layer-type="{E(it["t"])}" data-layer-label="{E(label)}"')
    if it['t'] in _PLAIN and isinstance(it.get('text'), str) and not _MARKUP.search(it['text']):
        a += ' data-inline-field="text"'
    return a

def _item_html(idx, it, edit):
    fn = R.get(it.get('t'))
    if not fn:
        return f'<div data-layer="unknown" style="color:#f55;font:28px sans-serif">unknown item “{E(str(it.get("t")))}”</div>', False
    h = fn(it)
    att = _edit_attrs(idx, it, edit)
    if 'x' in it or 'y' in it:
        st = f'left:{it.get("x",0)}px;top:{it.get("y",0)}px'
        if it.get('w') and it.get('stage'): st += f';width:{it["w"]}px;box-sizing:border-box'
        if it.get('scale') and abs(float(it['scale']) - 1) > 0.01: st += f';transform:scale({float(it["scale"]):.3f});transform-origin:center center'
        if att: att = att.replace('class="studio-editable"', 'class="abs z studio-editable"')
        else: att = ' class="abs z"'
        return f'<div{att} data-layer="{it["t"]}" style="{st}">{h}</div>', True
    return f'<div{att} data-layer="{it["t"]}">{h}</div>', False

def _decor_list(f, look):
    d = f.get('decor', 'none')
    lst = [dict(x) for x in (DECOR.get(d, []) if isinstance(d, str) else (d or []))]
    for n, pos in enumerate(f.get('props') or []):        # a decor piece moved in Edit layers (props.N = its new x / y)
        if n < len(lst) and isinstance(pos, dict):
            lst[n].update({k: pos[k] for k in ('x', 'y', 'w', 'rot') if k in pos})
    return lst

def frame_html(f, look=None, edit=False, overlay=False):
    look = look or {}
    mode = f.get('mode', 'fss')
    flow, absol = [], []
    for idx, it in enumerate(f.get('items') or []):
        if not isinstance(it, dict): continue
        h, placed = _item_html(idx, it, edit)
        (absol if placed else flow).append(h)
    plate_img = ''; shade = ''; face = None
    if mode == 'fss':
        bg = f.get('bg', look.get('bg', 'dark')); body = f'bg-{bg}'
        z = dict({'x': 120, 'y': 60, 'w': 1680, 'h': 960, 'valign': 'center', 'align': 'center'}); z.update(f.get('zone', {}))
        decor = decor_html(_decor_list(f, look), 'fss', edit)
    else:
        pname = f.get('plate') or look.get('plate')
        if pname not in PLATES: pname = 'sofa_wide'
        p = PLATES[pname]
        z = dict(p['zone']); z.update(f.get('zone', {})); body = 'bg-dark' + (' overlay' if overlay else '')
        if not overlay:
            plate_img = f'<img class="plate" data-layer="plate" src="../assets/plates/{p["file"]}">'
            if p.get('shade') and f.get('shade', True): shade = f'<div class="shade" data-layer="shade" style="background:{SHADE[p["shade"]]}"></div>'
        decor = decor_html(_decor_list(f, look), 'anchor', edit); face = p.get('face')
    jc = {'top': 'flex-start', 'center': 'center', 'bottom': 'flex-end'}.get(z.get('valign', 'center'), 'center')
    al = z.get('align', 'center'); ai = {'left': 'flex-start', 'center': 'center', 'right': 'flex-end'}.get(al, 'center')
    gap = f.get('gap', 40); fitmax = f.get('fit', 1.5 if mode == 'fss' else 1.1)
    if fitmax is False: fitmax = 1
    fl = (f'<div class="abs z flow" style="left:{z["x"]}px;top:{z["y"]}px;width:{z["w"]}px;height:{z["h"]}px;align-items:{ai};text-align:{al}">'
          f'<div class="fitwrap" style="flex:1;min-height:0;width:100%;display:flex;align-items:{jc};justify-content:{ai}">'
          f'<div class="fitbox" data-max="{fitmax}" style="display:flex;flex-direction:column;align-items:{ai};gap:{gap}px;transform-origin:{al} center">{"".join(flow)}</div></div></div>')
    web = os.environ.get('STUDIO_WEB') == '1'
    # in Graphics Studio the page fits its own content (the command-line build runs FIT_JS from Playwright)
    fit = f'<script>(()=>{{const fit={FIT_JS};fit();document.fonts&&document.fonts.ready.then(fit);addEventListener("load",fit)}})()</script>' if web else ''
    cls = body + (' studio-edit-mode' if edit else '')
    if edit:   # the content box spans the zone: only its layers take the pointer, so decor under it can be picked too
        fit += ('<style>.flow,.fitwrap,.fitbox{pointer-events:none}.studio-editable{pointer-events:auto}'
                '.decor.studio-editable{pointer-events:auto;z-index:4}</style>')
    doc = (f'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="../templates/gold.css"></head>'
           f'<body id="stage" class="{cls}" data-mode="{mode}" data-id="{E(str(f.get("id", "")))}" data-face=\'{json.dumps(face)}\'>{plate_img}{shade}{decor}{fl}{"".join(absol)}{fit}</body></html>')
    if web:
        return doc            # paths stay relative to <base href="/themes/zero1-gold-graphics/scenes/">
    k = 'file://' + KIT
    return doc.replace('"../templates/', f'"{k}/templates/').replace('"../assets/', f'"{k}/assets/').replace('url(../fonts/', f'url({k}/fonts/').replace('(../assets/', f'({k}/assets/')

FIT_JS = r'''() => {
 for (const b of document.querySelectorAll('.fitbox')) {
   const w = b.parentElement, mx = parseFloat(b.dataset.max || 1);
   const s = Math.max(0.5, Math.min(w.clientWidth * 0.97 / b.offsetWidth, w.clientHeight * 0.97 / b.offsetHeight, mx));
   if (Math.abs(s - 1) > 0.02) b.style.transform = `scale(${s.toFixed(3)})`;
   b.dataset.scale = s.toFixed(3);
 }
}'''

CHECK_JS = r'''() => {
 const W=[], mode=document.body.dataset.mode, face=JSON.parse(document.body.dataset.face||'null');
 const els=[...document.querySelectorAll('.z *')].filter(e=>e.children.length===0);
 for(const e of els){ const r=e.getBoundingClientRect(); if(!r.width||!r.height) continue;
   const t=(e.innerText||e.className||'').toString().slice(0,40).replace(/\n/g,' ');
   if(r.left<-2||r.top<-2||r.right>1922||r.bottom>1082) W.push(`off-frame: "${t}" (${r.left|0},${r.top|0},${r.right|0},${r.bottom|0})`);
   if(face && !(r.right<face[0]||r.left>face[2]||r.bottom<face[1]||r.top>face[3]) && (e.innerText||'').trim()) W.push(`covers presenter face: "${t}"`);
   const sc=parseFloat((e.closest('.fitbox')||{dataset:{}}).dataset.scale||1), eff=parseFloat(getComputedStyle(e).fontSize)*sc;
   const small=e.closest('.source,.tag,.tile .t')?20:25.5;
   if(e.innerText && e.innerText.trim() && eff<small && !e.closest('svg')) W.push(`text under ${small|0}px: "${t}" (${eff.toFixed(0)}px after fit)`);
 }
 const fb=document.querySelector('.fitbox'); if(fb && parseFloat(fb.dataset.scale)<0.75) W.push(`content shrunk to ${fb.dataset.scale} to fit — split the frame or cut text`);
 const all=document.body.innerText;
 if(/~/.test(all)) W.push('contains "~" — write the exact figure or "About"');
 if(/\d{1,3},\d{3},\d{3}/.test(all)) W.push('Western digit grouping (1,200,000) — use Indian grouping (12,00,000)');
 return [...new Set(W)].slice(0,12);
}'''

async def render(items, out, overlay):
    from playwright.async_api import async_playwright
    exe = os.environ.get('CHROMIUM_PATH')
    async with async_playwright() as p:
        try: b = await p.chromium.launch(**({'executable_path': exe} if exe else {}))
        except Exception:
            cand = next((c for c in ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'] if os.path.isfile(c)), None)
            if not cand: raise
            b = await p.chromium.launch(executable_path=cand)
        pg = await b.new_page(viewport={'width': 1920, 'height': 1080})
        for fid, suffix in items:
            await pg.goto('file://' + os.path.abspath(os.path.join(out, '_html', fid + suffix + '.html')))
            await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(150)
            await pg.evaluate(FIT_JS); await pg.wait_for_timeout(30)
            await pg.screenshot(path=f'{out}/{fid}{suffix.replace("_ov","_overlay")}.png', omit_background=bool(suffix))
            if not suffix:
                for w in await pg.evaluate(CHECK_JS): print(f'WARN {fid}: {w}')
        await b.close()

def sheet(ids, out):
    from PIL import Image, ImageDraw
    cols, tw, th, per = 2, 960, 540, 6
    for old in [f for f in os.listdir(out) if f.startswith('_sheet')]: os.remove(os.path.join(out, old))
    names = []
    for s0 in range(0, len(ids), per):
        chunk = ids[s0:s0 + per]; rows = (len(chunk) + cols - 1) // cols
        S = Image.new('RGB', (cols * tw, rows * (th + 30)), 'white'); d = ImageDraw.Draw(S)
        for k, fid in enumerate(chunk):
            im = Image.open(f'{out}/{fid}.png').convert('RGB').resize((tw, th))
            x, y = (k % cols) * tw, (k // cols) * (th + 30)
            S.paste(im, (x, y + 30)); d.text((x + 8, y + 8), fid, fill='black')
        n = f'{out}/_sheet_{s0 // per + 1}.jpg'; S.save(n, quality=80); names.append(n)
    print('QA sheets (view each once):', ' '.join(names))

if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help'): print(__doc__); sys.exit(0)
    spec = json.load(open(a[0]))
    out = a[a.index('--out') + 1] if '--out' in a else 'out'; os.makedirs(os.path.join(out, '_html'), exist_ok=True)
    only = set(a[a.index('--only') + 1].split(',')) if '--only' in a else None
    look = spec.get('look', {}); jobs = []; ids = []
    for f in spec['frames']:
        if only and f['id'] not in only: continue
        open(os.path.join(out, '_html', f['id'] + '.html'), 'w').write(frame_html(f, look)); jobs.append((f['id'], '')); ids.append(f['id'])
        if '--overlay' in a and f.get('mode', 'fss') != 'fss':
            open(os.path.join(out, '_html', f['id'] + '_ov.html'), 'w').write(frame_html(f, look, True)); jobs.append((f['id'], '_ov'))
    asyncio.run(render(jobs, out, '--overlay' in a))
    nf = sum(1 for f in spec['frames'] if f['id'] in ids and f.get('mode', 'fss') == 'fss')
    print(f'rendered {len(ids)} frames ({nf} FSS, {len(ids) - nf} over-presenter) -> {out}/')
    if '--no-sheet' not in a: sheet([f['id'] for f in spec['frames'] if os.path.exists(f"{out}/{f['id']}.png")], out)
