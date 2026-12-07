"""Import graphics into a video as frames of their own (Graphics step → Import graphics).

Graphics someone already has (a Claude-made HTML, a ZIP of them, a picture, a layered PSD) become frames of the video,
shown with the generated ones and opened in the same editor (layers on the right, groups, Send to Animate). Each is a
"fixed design" frame: its own page (frame["page"]), like a frame made editable, marked frame["imported"].

Pictures inside are kept as the kit's stored pictures (asset_gen.store: on disk and in the database, so a deploy does
not lose them) and the page points at them with ../assets/gen/<file>, as the kit's own pictures are.
"""
from __future__ import annotations

import base64
import hashlib
import html as _html
import io
import mimetypes
import pathlib
import re
import zipfile

PIC = (".png", ".jpg", ".jpeg", ".webp", ".gif")
HTML = (".html", ".htm")
SKIP = re.compile(r"(^|/)(__MACOSX|\.)|\.DS_Store$", re.I)
_VARIANT = re.compile(r"(_ALPHA|_alpha|_preview|_PREVIEW|_overlay|_OVERLAY)$")


def _base(name: str) -> str:
    return _VARIANT.sub("", pathlib.Path(name).stem)


def _title(name: str) -> str:
    t = re.sub(r"[_-]+", " ", _base(name)).strip()
    return t[:60] or "Imported graphic"


_STORED: dict[str, str] = {}   # the same font or picture in twenty pages is saved once per server run


def _store(theme: str, raw: bytes, ext: str, hint: str) -> str:
    import asset_gen
    key = "import:" + hashlib.sha1(raw).hexdigest()[:16] + ":" + hint[:40]
    if f"{theme}|{key}" in _STORED:
        return _STORED[f"{theme}|{key}"]
    out = "../assets/" + asset_gen.store(theme, key, raw, ext, "import")
    if len(_STORED) > 5000:
        _STORED.clear()
    _STORED[f"{theme}|{key}"] = out
    return out


_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp", "image/gif": "gif",
        "image/svg+xml": "svg", "font/woff2": "woff2", "font/woff": "woff", "font/ttf": "ttf", "font/otf": "otf",
        "application/font-woff2": "woff2", "application/font-woff": "woff", "application/x-font-ttf": "ttf",
        "application/x-font-woff": "woff", "application/vnd.ms-fontobject": "eot", "font/sfnt": "ttf"}
_DATA = re.compile(r"data:([\w.+/-]+);base64,([A-Za-z0-9+/=\s]{2048,})")   # pictures and fonts of 1.5 KB and more
_DATA_ESC = re.compile(r"data:([\w.+/-]+);base64,((?:[A-Za-z0-9+/=]|&#x2B;|&#43;|&#x3D;|&#61;){2048,})")


def externalize(theme: str, page: str) -> str:
    """A page with its embedded pictures and fonts (data:…;base64, written in by an export or an older import) kept as
    the kit's stored files (../assets/gen/<file>), so the video's saved data stays small: one exported page carried
    3 MB of fonts and photos, and a video of twenty imported pages took over a minute to open (and timed out)."""
    if not isinstance(page, str) or ";base64," not in page:
        return page
    done: dict[str, str] = {}

    def keep(m):
        mime, b64 = m.group(1).lower(), m.group(2)
        ext = _EXT.get(mime)
        if not ext:
            return m.group(0)
        clean = re.sub(r"\s+", "", b64).replace("&#x2B;", "+").replace("&#43;", "+").replace("&#x3D;", "=").replace("&#61;", "=")
        if clean in done:
            return done[clean]
        try:
            raw = base64.b64decode(clean, validate=False)
        except Exception:
            return m.group(0)
        if not raw:
            return m.group(0)
        try:
            ref = _store(theme, raw, ext, "embedded")
        except Exception:
            return m.group(0)
        done[clean] = ref
        return ref
    out = _DATA.sub(keep, page)
    if ";base64," in out:
        out = _DATA_ESC.sub(keep, out)
    return out


def externalize_frames(theme: str, frames) -> int:
    """externalize() for every page frame of a video; how many pages changed."""
    n = 0
    for f in frames or []:
        if isinstance(f, dict) and isinstance(f.get("page"), str) and ";base64," in f["page"]:
            new = externalize(theme, f["page"])
            if new != f["page"]:
                f["page"] = new
                n += 1
    return n


def _png(raw: bytes) -> tuple[bytes, int, int]:
    from PIL import Image
    im = Image.open(io.BytesIO(raw)); im.load()
    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGBA")
    out = io.BytesIO(); im.save(out, "PNG", optimize=True)
    return out.getvalue(), im.width, im.height


def _page(body: str, w: int, h: int) -> str:
    return (f'<!doctype html><html><head><meta charset="utf-8"><style>html,body{{margin:0;padding:0;width:{w}px;height:{h}px;'
            f'overflow:hidden;position:relative;background:transparent}}body>*{{position:absolute}}</style></head><body data-page="1">{body}</body></html>')


def picture_frame(theme: str, name: str, raw: bytes, canvas: tuple[int, int]) -> dict:
    """A picture: one picture layer over the whole frame (fit inside, centred)."""
    png, iw, ih = _png(raw)
    W, H = canvas
    s = min(W / iw, H / ih)
    w, h = round(iw * s), round(ih * s)
    src = _store(theme, png, "png", _base(name))
    body = (f'<img src="{src}" alt="" aria-label="{_html.escape(_title(name))}" '
            f'style="left:{(W - w) // 2}px;top:{(H - h) // 2}px;width:{w}px;height:{h}px">')
    return {"page": _page(body, W, H), "imported": {"name": name, "kind": "picture"}}


def psd_frame(theme: str, name: str, raw: bytes, canvas: tuple[int, int]) -> dict:
    """A layered PSD: every visible layer is a picture layer in its place with its name; the PSD's groups stay groups."""
    from psd_tools import PSDImage
    psd = PSDImage.open(io.BytesIO(raw))
    W, H = canvas
    s = min(W / psd.width, H / psd.height)
    ox, oy = (W - psd.width * s) / 2, (H - psd.height * s) / 2
    parts = []

    def walk(layers, group):
        for L in layers:
            if not L.is_visible():
                continue
            if L.is_group():
                walk(L, group or L.name)
                continue
            try:
                im = L.composite()
            except Exception:
                im = None
            if im is None or not L.width or not L.height:
                continue
            out = io.BytesIO(); im.save(out, "PNG", optimize=True)
            src = _store(theme, out.getvalue(), "png", f"{_base(name)}-{L.name}")
            g = f' data-psd-group="{_html.escape(group)}"' if group else ""
            parts.append(f'<img src="{src}" alt="" aria-label="{_html.escape(L.name or "Layer")}"{g} style="left:{round(ox + L.left * s)}px;'
                         f'top:{round(oy + L.top * s)}px;width:{round(L.width * s)}px;height:{round(L.height * s)}px">')
    walk(psd, "")
    if not parts:
        return picture_frame(theme, name, _composite_png(psd), canvas)
    return {"page": _page("".join(parts), W, H), "imported": {"name": name, "kind": "psd"}}


def _composite_png(psd) -> bytes:
    out = io.BytesIO(); psd.composite().save(out, "PNG"); return out.getvalue()


_REF = re.compile(r"""(\b(?:src|href|xlink:href)\s*=\s*)(["'])([^"']+)\2""", re.I)
_URL = re.compile(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""")


def kit_frame(theme: str, text: str) -> dict | None:
    """An HTML written by this channel's own kit (the skill's build: house.css + render.js + window.FRAME = {...}).
    On its own it is blank (its stylesheet and script are the kit's, next to it), so it comes in as the kit frame it
    describes: drawn and edited like a generated frame."""
    import json
    m = re.search(r"window\.FRAME\s*=\s*", text)
    if not m or not re.search(r"""src\s*=\s*["'][^"']*render\.js""", text, re.I):
        return None
    if not (pathlib.Path(__file__).parent / "themes" / theme / "templates" / "render.js").exists():
        return None
    try:
        fr, _ = json.JSONDecoder().raw_decode(text[m.end():])
    except ValueError:
        return None
    return fr if isinstance(fr, dict) and fr.get("type") else None


def html_frame(theme: str, name: str, text: str, files: dict[str, bytes] | None = None) -> dict:
    """A page someone made (a Claude graphic): its pictures and stylesheets from the same ZIP are written into it, so it
    stands on its own; links to the web are left as they are."""
    kf = kit_frame(theme, text)
    if kf is not None:
        kf = {k: v for k, v in kf.items() if k != "id"}
        kf["imported"] = {"name": pathlib.PurePosixPath(name).name, "kind": "kit"}
        return kf
    files = files or {}
    folder = str(pathlib.PurePosixPath(name).parent)

    def find(ref: str) -> bytes | None:
        ref = ref.split("?")[0].split("#")[0]
        if not ref or re.match(r"^(data:|https?:|//|#|mailto:)", ref):
            return None
        for cand in (str(pathlib.PurePosixPath(folder, ref)), ref, ref.lstrip("./"), pathlib.PurePosixPath(ref).name):
            cand = re.sub(r"(^|/)\./", r"\1", cand)
            if cand in files:
                return files[cand]
            for k, v in files.items():   # a/b/../c and case differences
                if k.lower().endswith("/" + cand.lower()) or k.lower() == cand.lower():
                    return v
        return None

    def uri(ref: str) -> str | None:
        raw = find(ref)
        if raw is None:
            return None
        mime = mimetypes.guess_type(ref)[0] or "application/octet-stream"
        if mime == "text/css":
            return None
        ext = _EXT.get(mime) or pathlib.PurePosixPath(ref.split("?")[0]).suffix.lstrip(".").lower()
        if ext in _EXT.values():
            try:
                return _store(theme, raw, ext, pathlib.PurePosixPath(ref).stem)   # kept as the kit's file, not written in
            except Exception:
                pass
        return f"data:{mime};base64," + base64.b64encode(raw).decode()

    def css_link(m):
        tag = m.group(0)
        h = re.search(r"""href\s*=\s*["']([^"']+)""", tag)
        raw = find(h.group(1)) if h else None
        if raw is None:
            return tag
        css = _URL.sub(lambda u: f"url('{uri(u.group(2)) or u.group(2)}')", raw.decode("utf-8", "replace"))
        return f"<style>{css}</style>"

    text = re.sub(r"""<link\b[^>]*rel=["']?stylesheet["']?[^>]*>""", css_link, text, flags=re.I)
    text = _REF.sub(lambda m: m.group(1) + m.group(2) + (uri(m.group(3)) or m.group(3)) + m.group(2), text)
    text = _URL.sub(lambda u: f"url('{uri(u.group(2)) or u.group(2)}')", text)
    # a fixed design: its layers are edited by their place under <body> (as a frame made editable is)
    if re.search(r"<body\b", text, re.I):
        text = re.sub(r"<body\b(?![^>]*data-page)", '<body data-page="1"', text, count=1, flags=re.I)
    else:
        text = f'<!doctype html><html><head><meta charset="utf-8"></head><body data-page="1">{text}</body></html>'
    return {"page": externalize(theme, text), "imported": {"name": pathlib.PurePosixPath(name).name, "kind": "html"}}


def frames_from_files(theme: str, uploads: list[tuple[str, bytes]], canvas: tuple[int, int]) -> tuple[list[dict], list[str]]:
    """Every graphic in the files given (ZIPs opened), as new frames, in the order given; and what could not be used."""
    out, bad = [], []
    loose = {n: r for n, r in uploads if not n.lower().endswith(".zip")}   # files chosen together go together (a picture and its HTML)
    if loose:
        try:
            f2, b2 = _from_set(theme, loose, canvas)
            out += f2; bad += b2
        except Exception as e:
            bad.append(str(e))
    for name, raw in uploads:
        low = name.lower()
        if not low.endswith(".zip"):
            continue
        try:
            if low.endswith(".zip"):
                z = zipfile.ZipFile(io.BytesIO(raw))
                files = {i.filename: z.read(i) for i in z.infolist() if not i.is_dir() and not SKIP.search(i.filename)}
                f2, b2 = _from_set(theme, files, canvas)
                out += f2; bad += [f"{name}: {b}" for b in b2]
                if not f2 and not b2:
                    bad.append(f"{name}: no graphics inside")
        except Exception as e:
            bad.append(f"{name}: {e}")
    return out, bad


def _from_set(theme, files: dict[str, bytes], canvas) -> tuple[list[dict], list[str]]:
    out, bad = [], []
    htmls = sorted(k for k in files if k.lower().endswith(HTML))
    by_base: dict[str, str] = {}
    for k in htmls:     # one graphic per name: X_ALPHA.html (the see-through one) before X.html
        b = _base(k)
        if b not in by_base or "_alpha" in k.lower():
            by_base[b] = k
    used = set(by_base)
    refs = {pathlib.PurePosixPath(r).name for k in htmls for r in re.findall(r"[\w./-]+\.(?:png|jpe?g|webp|gif)", files[k].decode("utf-8", "replace"), re.I)}
    for b, k in sorted(by_base.items(), key=lambda kv: kv[1]):
        out.append(html_frame(theme, k, files[k].decode("utf-8", "replace"), files))
    for k in sorted(files):     # an SVG with the same name as a picture: the picture is made from it (its layers exact)
        if k.lower().endswith(".svg") and _base(k) not in used and any(_base(x) == _base(k) for x in files if x.lower().endswith(PIC)):
            used.add(_base(k))
            out.append(html_frame(theme, k, f'<body>{files[k].decode("utf-8", "replace")}</body>', files))
    for k in sorted(files):
        low = k.lower()
        if low.endswith(".svg"):
            continue
        if low.endswith(HTML) or low.endswith((".css", ".js", ".json", ".txt", ".md", ".csv", ".ttf", ".otf", ".woff", ".woff2")):
            continue
        if _base(k) in used:
            continue           # the picture of a graphic already imported as its HTML (X_ALPHA.png, X_preview.png)
        if low.endswith(".psd"):
            out.append(psd_frame(theme, pathlib.PurePosixPath(k).name, files[k], canvas))
        elif low.endswith(PIC):
            if pathlib.PurePosixPath(k).name in refs:
                continue       # a picture one of the HTMLs uses
            out.append(picture_frame(theme, pathlib.PurePosixPath(k).name, files[k], canvas))
        else:
            bad.append(f"{pathlib.PurePosixPath(k).name}: not a graphic (HTML, ZIP, PNG, JPG or PSD)")
    return out, bad
