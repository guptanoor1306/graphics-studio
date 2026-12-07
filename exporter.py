"""Export frames for the in-house layer tool.

Each frame becomes ONE static, self-contained HTML file:
  - rendered in Chromium first, so JS-drawn parts (characters, wires, doodles) are real inline <svg>;
  - every <script> removed: the importer sees plain DOM only;
  - CSS inlined, fonts and images embedded as data: URIs, so nothing is fetched;
  - every visual element absolutely positioned at its rendered box (x, y, w, h in px),
    and named with data-layer="<type>:<text>", so the importer gets one layer per element in the right place;
  - the plate (studio/anchor background) is its own named layer, or left out (overlay=True).
Optionally also PNGs. Everything is returned as a zip.
"""
import asyncio
import threading, base64, io, json, mimetypes, os, pathlib, re, zipfile

import item_ids

FLATTEN_JS = r"""(overlay) => {
  const name = (e) => {
    const c = (e.className && e.className.baseVal === undefined ? e.className : '') || e.tagName.toLowerCase();
    const t = (e.innerText || e.getAttribute('src') || '').trim().replace(/\s+/g,' ').slice(0,40);
    return (c.split(' ')[0] || e.tagName.toLowerCase()) + (t ? ':' + t : '');
  };
  const plate = document.querySelector('.plate');
  if (plate) { plate.dataset.layer = 'plate:background'; if (overlay) plate.remove(); }
  if (typeof StudioLayerRegistry !== 'undefined') {
    StudioLayerRegistry.flattenRegistryLayers(overlay);
  }
  const blocks = [...document.querySelectorAll('[data-spec-idx], body > .abs > *, body > .abs > * > *, body > div[style*="position: absolute"], body > img, body > svg')];
  const boxes = blocks.map(e => [e, e.getBoundingClientRect()]);
  for (const [e, r] of boxes) {
    if (!r.width || !r.height) continue;
    if (e.dataset.x != null && e.dataset.y != null) continue;
    e.dataset.layer = e.dataset.layer || name(e);
    e.dataset.x = Math.round(r.left); e.dataset.y = Math.round(r.top);
    e.dataset.w = Math.round(r.width); e.dataset.h = Math.round(r.height);
  }
  document.querySelectorAll('script').forEach(s => s.remove());
  if (overlay) document.body.classList.add('overlay');
  return '<!doctype html>' + document.documentElement.outerHTML;
}"""


EXPORT_V = "items-13"   # raise when what the export page holds changes: frames cached before are made again

PSD_NAMES_JS = r"""() => {
  const tag = document.getElementById('psd-names'); if (!tag) return 0;
  let d = {}; try { d = JSON.parse(tag.textContent || '{}'); } catch (_) {} tag.remove();
  /* the keys are Edit layers' own: a kit field ("title"), a child path in a fixed design / html block ("page>0.3.1", "html>2.0"),
     or "#n" for a part the kit draws (its decorations: the shapes in #decor) */
  const byPath = (root, path) => { let el = root; for (const i of String(path).split('.')) { el = el && el.children[+i]; } return el || null; };
  const rootOf = f => f === 'page' ? document.body : f === 'html' ? document.getElementById('content') : document.querySelector('[data-html-block="' + CSS.escape(f) + '"]');
  const find = k => {
    if (k.charAt(0) === '#') return [];
    const own = [...document.querySelectorAll('[data-mf-path="' + CSS.escape(k) + '"],[data-mf-drag="' + CSS.escape(k) + '"]')].slice(0, 1);
    if (own.length) return own;
    const i = k.indexOf('>'); if (i < 0) return [];
    const r = rootOf(k.slice(0, i)), el = r && byPath(r, k.slice(i + 1)); return el ? [el] : []; };
  let n = 0;
  Object.entries(d.names || {}).forEach(([k, v]) => find(k).forEach(el => { if (!el.hasAttribute('data-psd-name')) { el.setAttribute('data-psd-name', String(v).replace(/\//g, '\u2215').slice(0, 80)); n++; } }));
  const deco = d.deco || [], dg = el => { if (!el.closest('[data-psd-group]')) el.setAttribute('data-psd-group', 'Decorations'); };
  deco.forEach(k => find(k).forEach(dg));
  if (deco.some(k => k.charAt(0) === '#')) document.querySelectorAll('#decor > *').forEach(dg);
  return n;
}"""


# names for the layers nothing else names (no Edit-layers name, no alt / label / kit data-layer): what LA Studio would
# otherwise call "Shape 2", "abs image" or "Icon 3". A picture by its file, the presenter photo, the dark shade over it,
# a box by its words, an icon by the words beside it, a kit decoration as such. No AI: read off the rendered page.
LAYER_NAMES_JS = r"""() => {
  const W = innerWidth, H = innerHeight;
  const nice = s => String(s || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const fileOf = el => {
    const t = el.tagName.toLowerCase();
    let src = t === 'img' ? el.getAttribute('src') : t === 'image' ? (el.getAttribute('href') || el.getAttribute('xlink:href')) : '';
    if (!src) { const m = String(getComputedStyle(el).backgroundImage || '').match(/url\(["']?([^"')]+)/); src = m ? m[1] : ''; }
    if (!src || /^data:/.test(src)) return '';
    const n = nice(decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() || ''));
    return !n || /\d{5,}|[0-9a-f]{10,}/i.test(n.replace(/\s/g, '')) || /^(gen|rep|img|image|upload|maincam|sidecam)\b/i.test(n) ? '' : cap(n);
  };
  const words = el => { const t = (el && (el.innerText || el.textContent) || '').replace(/\s+/g, ' ').trim(); return t ? t.split(' ').slice(0, 4).join(' ').slice(0, 40) : ''; };
  const named = el => el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') ||
    (() => { const d = el.getAttribute('data-layer') || '', i = d.indexOf(':'); const r = i >= 0 ? nice(d.slice(i + 1).split('/').pop()) : ''; return r && !/^(background|plate)$/i.test(r) ? r : ''; })();
  const paints = cs => { const bg = cs.backgroundColor, a = bg.startsWith('rgba') ? parseFloat(bg.split(',')[3]) : (bg === 'transparent' ? 0 : 1);
    return a > 0.01 || cs.backgroundImage !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].some(s => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none') || (cs.boxShadow && cs.boxShadow !== 'none'); };
  const decor = el => !!el.closest('#decor,.decor,.deco,[data-psd-group="Decorations"]');
  const colour = cs => {   // "Blue", "Yellow"… from the fill (or the border when there is no fill)
    const m = (String(cs.backgroundColor).match(/[\d.]+/g) || []).map(Number);
    let [r, g, b, a] = m.length >= 3 ? [m[0], m[1], m[2], m.length > 3 ? m[3] : 1] : [0, 0, 0, 0];
    if (a < 0.01) { const bm = (String(cs.borderTopColor).match(/[\d.]+/g) || []).map(Number); if (bm.length >= 3) [r, g, b] = bm; else return ''; }
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, d = mx - mn;
    if (d < 18) return l > 0.85 ? 'White' : l < 0.2 ? 'Black' : 'Grey';
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
    return h < 15 || h >= 345 ? 'Red' : h < 40 ? 'Orange' : h < 65 ? 'Yellow' : h < 160 ? 'Green' : h < 200 ? 'Teal' : h < 255 ? 'Blue' : h < 290 ? 'Purple' : 'Pink'; };
  let n = 0;
  for (const el of document.body.querySelectorAll('*')) {
    const t = el.tagName.toLowerCase();
    if (el.hasAttribute('data-psd-name') || ['script', 'style', 'defs', 'title', 'br', 'source'].includes(t)) continue;
    if (el.closest('svg') && t !== 'svg') continue;                       // an inline drawing is one layer
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    const pic = ['img', 'image', 'canvas', 'video', 'picture'].includes(t), svg = t === 'svg', box = !pic && !svg && paints(cs);
    if (!pic && !svg && !box) continue;
    if (named(el)) continue;
    let nm = '';
    if (el.classList.contains('plate')) nm = 'Presenter';
    else if (box && r.width >= 0.95 * W && r.height >= 0.95 * H) nm = /gradient/.test(cs.backgroundImage) ? 'Shade' : '';
    else if (pic) nm = fileOf(el) || (decor(el) ? 'Decoration' : 'Picture');
    else if (svg) { const host = el.parentElement && el.parentElement.children.length <= 3 ? el.parentElement : null, w = words(host);
      let tint = '';
      if (!w && !decor(el)) { const sh = el.querySelector('path,rect,circle,ellipse,polygon,polyline,line'); if (sh) { const sc = getComputedStyle(sh), f = sc.fill && sc.fill !== 'none' ? sc.fill : sc.stroke;
        tint = colour({ backgroundColor: f && f !== 'none' ? f : 'transparent', borderTopColor: 'transparent' }); } }
      nm = decor(el) ? 'Decoration' : w ? w + ' icon' : tint ? tint + ' drawing' : 'Icon'; }
    else { const w = words(el), c = colour(cs), shape = Math.abs(r.width - r.height) < 4 && parseFloat(cs.borderTopLeftRadius) >= r.width / 2 - 1 ? 'circle' : r.height <= 8 || r.width <= 8 ? 'line' : 'box';
      nm = fileOf(el) || (w ? w + ' box' : el.closest('[class*="grid"]') ? 'Grid line' : decor(el) ? 'Decoration' : c ? c + ' ' + shape : ''); }
    if (nm) { el.setAttribute('data-psd-name', nm.replace(/\//g, '∕').slice(0, 80)); n++; }
  }
  return n;
}"""


FONTS_USED_JS = r"""() => {
  const n = w => ({ normal: '400', bold: '700' }[w] || String(w));
  const used = [...new Set([...document.fonts].filter(f => f.status === 'loaded')
    .map(f => f.family.replace(/["']/g, '').trim().toLowerCase() + '|' + n(f.weight) + '|' + (f.style || 'normal')))];
  let m = document.querySelector('meta[name="studio-fonts-used"]');
  if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'studio-fonts-used'); document.head.appendChild(m); }
  m.setAttribute('content', JSON.stringify(used));
  return used.length;
}"""


_DATA_URI_CACHE: dict[str, str] = {}
_BIG_PNG = int(os.environ.get("EXPORT_BIG_PNG", str(150 * 1024)))
_EXPORT_PARALLEL = max(1, int(os.environ.get("EXPORT_PARALLEL", "4")))


def _data_uri(path: pathlib.Path) -> str:
    key = str(path.resolve())
    cached = _DATA_URI_CACHE.get(key)
    if cached is not None:
        return cached
    mime = mimetypes.guess_type(str(path))[0] or ('font/ttf' if path.suffix == '.ttf' else 'application/octet-stream')
    raw = path.read_bytes()
    if mime == "image/png" and len(raw) > _BIG_PNG:     # a big photo (the presenter plate, 1.7 MB): WebP, transparency kept
        try:
            from PIL import Image
            im = Image.open(io.BytesIO(raw)); im.load()
            out = io.BytesIO(); im.save(out, "WEBP", quality=90, method=4)
            if out.tell() < len(raw) * 0.8:
                raw, mime = out.getvalue(), "image/webp"
        except Exception:
            pass
    uri = f"data:{mime};base64," + base64.b64encode(raw).decode()
    _DATA_URI_CACHE[key] = uri
    return uri


def _theme_css(base_dir: pathlib.Path) -> tuple[pathlib.Path, str]:
    for name in ("varsity.css", "house.css", "zo.css", "reel.css"):
        p = base_dir / "templates" / name
        if p.is_file():
            return p, name
    tpl = base_dir / "templates"
    if tpl.is_dir():
        for p in sorted(tpl.glob("*.css")):
            if p.name != "fonts.css":
                return p, p.name
    raise FileNotFoundError(f"No theme CSS in {base_dir / 'templates'}")


_CSS_URL = re.compile(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""")
_CSS_IMPORT = re.compile(r"""@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?\s*([^;]*);""")
_LINK_CSS = re.compile(r"""<link\b[^>]*\brel=["']stylesheet["'][^>]*>""", re.I)


def _clean(url: str) -> str:
    return url.strip().split("?")[0].split("#")[0]


def _css_inline(css: str, folder: pathlib.Path, fallback, depth: int = 0) -> str:
    """A stylesheet with its @imports written in place and every url(...) as a data URI. Links start at the
    stylesheet's own folder (how a browser reads them); `fallback` resolves the kit's older ../assets forms.
    No @import url(data:...) is left: LA Studio's reader can't parse a data: import (its ';' ends the match)."""
    def imp(m):
        p = (folder / _clean(m.group(2))).resolve()
        if depth < 6 and p.is_file() and p.suffix == ".css":
            inner = _css_inline(p.read_text(), p.parent, fallback, depth + 1)
            return f"@media {m.group(3).strip()} {{\n{inner}\n}}" if m.group(3).strip() else inner
        return m.group(0)

    def url(m):
        u = m.group(2).strip()
        if u.startswith(("data:", "http", "#", "//")):
            return m.group(0)
        p = (folder / _clean(u)).resolve()
        if not p.is_file():
            p = fallback(u)
        return f"url('{_data_uri(p)}')" if p else m.group(0)
    return _CSS_URL.sub(url, _CSS_IMPORT.sub(imp, css))


def inline_assets(html: str, base_dir: pathlib.Path) -> str:
    """A frame page made self-contained for LA Studio's Layers step: every stylesheet (the kit's and any extra
    link) inlined with its fonts and pictures, and every relative src / SVG image href / url(...) as a data URI.
    LA Studio refuses a page that still links a file (html_inline.check), so nothing relative may be left."""
    css_path, css_name = _theme_css(base_dir)

    def resolve(url):
        url = _clean(url).replace("&quot;", "").replace("&#39;", "")
        if not url or len(url) > 1024 or url.startswith(("data:", "http", "#", "//")):   # never a file
            return None
        try:
            return _resolve(url)
        except OSError:
            return None

    def _resolve(url):
        p = (base_dir / "scenes" / re.sub(r"^.*?/assets/", "../assets/", url)).resolve()
        if not p.exists() and "/assets/gen/" in url:   # a stored picture or font not back on disk yet (after a deploy)
            try:
                import asset_gen
                asset_gen.restore_one(base_dir.name, pathlib.PurePosixPath(url).name)
            except Exception:
                pass
        if not p.exists():
            p = (base_dir / url.split('/kit/')[-1]).resolve()
        if not p.exists() and url.startswith("../"):
            p = (base_dir / url).resolve()
        if not p.exists():
            p = (base_dir / "templates" / url).resolve()
        if not p.exists() and "fonts/" in url:
            p = (base_dir / "templates" / "fonts" / pathlib.Path(url).name).resolve()
        return p if p.exists() and p.is_file() else None

    def link(m):
        tag = m.group(0)
        href = re.search(r"""\bhref=["']([^"']+)["']""", tag)
        if not href or href.group(1).startswith(("http", "data:", "//")):
            return tag
        h = href.group(1)
        p = resolve(h) or (css_path if pathlib.Path(_clean(h)).name == css_name else None)   # ZO chat has its own zo.css
        if not p or p.suffix != ".css":
            return tag
        return f"<style>{_css_inline(p.read_text(), p.parent, resolve)}</style>"
    html = _LINK_CSS.sub(link, html)
    html = re.sub(r"(<style\b[^>]*>)(.*?)(</style\s*>)",
                  lambda m: m.group(1) + _css_inline(m.group(2), css_path.parent, resolve) + m.group(3), html, flags=re.S | re.I)

    def fix_src(m):
        url = m.group(3)
        if url.startswith(("data:", "http", "#", "//", "${")):
            return m.group(0)
        p = resolve(url)
        return f'{m.group(1)}{m.group(2)}="{_data_uri(p)}"' if p else m.group(0)
    html = re.sub(r'(\s)(src)="([^"]+)"', fix_src, html)
    # SVG pictures (<image href="../assets/chars6/c1.png">): inline the file, never a link (<a href>)
    html = re.sub(r'(<image\b[^>]*?\s)((?:xlink:)?href)="([^"]+)"',
                  lambda m: m.group(0) if m.group(3).startswith(("data:", "http", "#")) or not resolve(m.group(3))
                  else f'{m.group(1)}{m.group(2)}="{_data_uri(resolve(m.group(3)))}"', html, flags=re.I)

    def fix_url(m):  # pictures set in style="" attributes: url('../assets/…')
        url = m.group(2).strip()
        if url.startswith(("data:", "http", "#")):
            return m.group(0)
        p = resolve(url)
        if not p:
            return m.group(0)
        return f"url({m.group(1)}{_data_uri(p)}{m.group(1)})" if m.group(1) == "&quot;" else f"url('{_data_uri(p)}')"
    html = re.sub(r"""url\(\s*(&quot;)((?!data:)[^'")&]{1,2000}?)&quot;\s*\)""", fix_url, html)   # style="…url(&quot;…&quot;)"
    html = re.sub(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""", fix_url, html)
    html = re.sub(r'<base [^>]*>', '', html)
    return _only_used_fonts(html)


def _only_used_fonts(html: str) -> str:
    """Each @font-face carries a whole font file (500 KB as base64): only the faces the page drew text with stay
    (the render step lists them in <meta name="studio-fonts-used">). No list: all stay."""
    m = re.search(r'<meta name="studio-fonts-used" content="([^"]*)"', html)
    if not m:
        return html
    try:
        used = set(json.loads(m.group(1).replace("&quot;", '"')))
    except Exception:
        return html
    if not used:
        return html
    norm = {"normal": "400", "bold": "700"}

    def keep(mm):
        b = mm.group(0)
        fam = re.search(r"font-family\s*:\s*['\"]?([^;'\"}]+)", b)
        if not fam:
            return b
        w = re.search(r"font-weight\s*:\s*([^;}]+)", b)
        st = re.search(r"font-style\s*:\s*([^;}]+)", b)
        wv = norm.get((w.group(1).strip() if w else "400"), w.group(1).strip() if w else "400")
        sv = (st.group(1).strip() if st else "normal")
        k = f"{fam.group(1).strip().lower()}|{wv}|{sv}"
        if " " in wv:   # a weight range (variable font): kept when any weight of that family was used
            return b if any(u.startswith(fam.group(1).strip().lower() + "|") for u in used) else ""
        return b if k in used else ""
    return re.sub(r"@font-face\s*\{[^}]*\}", keep, html)


class _SharedBrowser:
    """One Chromium kept open for Make Layers: each frame gets a fresh page in it instead of launching a whole
    browser per frame (that launch, times every frame, times everyone pressing Make Layers, slowed the server)."""
    _lock = threading.Lock()
    _loop = None
    _browser = None
    _pw = None
    _alock = None

    @classmethod
    def loop(cls):
        with cls._lock:
            if cls._loop is None:
                cls._loop = asyncio.new_event_loop()
                threading.Thread(target=cls._loop.run_forever, name="layers-browser", daemon=True).start()
        return cls._loop

    @classmethod
    async def browser(cls):
        if cls._alock is None:
            cls._alock = asyncio.Lock()
        async with cls._alock:
            if cls._browser is None or not cls._browser.is_connected():
                from playwright.async_api import async_playwright
                if cls._pw is None:
                    cls._pw = await async_playwright().start()
                cls._browser = await launch_chromium(cls._pw)
            return cls._browser

    _busy = 0
    _last = 0.0
    _watch = None
    IDLE_S = int(os.environ.get("LAYERS_BROWSER_IDLE_S", "300"))

    @classmethod
    async def _idle_watch(cls):
        """Chromium holds a few hundred MB of memory, and the server is billed for the memory it holds: after
        IDLE_S seconds with no frame being made, it is closed (the next Make Layers opens it again in about a second)."""
        import time as _t
        while True:
            await asyncio.sleep(30)
            if cls._browser is not None and cls._busy == 0 and _t.time() - cls._last > cls.IDLE_S:
                async with cls._alock:
                    if cls._browser is None or cls._busy:
                        continue
                    try:
                        await cls._browser.close()
                    except Exception:
                        pass
                    cls._browser = None
                    try:
                        if cls._pw is not None:
                            await cls._pw.stop()
                    except Exception:
                        pass
                    cls._pw = None
                    print("layers browser: closed after being idle", flush=True)

    @classmethod
    def render(cls, pages, want_png, viewport, timeout=180):
        import time as _t
        async def go():
            if cls._watch is None:
                cls._watch = asyncio.get_running_loop().create_task(cls._idle_watch())
            cls._busy += 1
            try:
                return await _render_with(await cls.browser(), pages, want_png, viewport)
            finally:
                cls._busy -= 1
                cls._last = _t.time()
        return asyncio.run_coroutine_threadsafe(go(), cls.loop()).result(timeout=timeout)


def frame_page_for_layers(html: str, theme_dir: pathlib.Path, viewport=(1920, 1080)) -> str:
    """One frame as LA Studio's Layers step needs it: rendered once (the kit scripts build some picture paths
    at run time, e.g. MF's ../assets/illus/…, Varsity English's V.asset(...)), flattened to static HTML like the
    zip's html/ pages, then made self-contained. Falls back to inlining the source page if rendering fails."""
    try:
        try:
            files = _SharedBrowser.render([(None, html, True, None)], False, viewport)
        except Exception as e:     # the shared browser died or hung: one fresh browser for this frame
            print("frame_page_for_layers: shared browser failed, using a fresh one:", e, flush=True)
            _SharedBrowser._browser = None
            files = asyncio.run(_render([(None, html, True, None)], False, viewport))
        flat = next((v for k, v in files.items() if k.endswith(".html")), None)
        if flat:
            return inline_assets(flat, theme_dir)
    except Exception as e:
        print("frame_page_for_layers: rendering failed, inlining the source page:", e, flush=True)
    return inline_assets(html, theme_dir)


_CHROMIUM_ARGS = ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]


async def launch_chromium(pw):
    exe = os.environ.get("CHROMIUM_PATH")
    try:
        return await pw.chromium.launch(args=_CHROMIUM_ARGS)
    except Exception:
        if exe:
            return await pw.chromium.launch(executable_path=exe, args=_CHROMIUM_ARGS)
        raise


async def _load_frame(pg, html: str) -> None:
    await pg.set_content(html, wait_until="load", timeout=120_000)
    if "window.RENDERED" in html or "render.js" in html:
        try:
            await pg.wait_for_function("window.RENDERED === true", timeout=20_000)
        except Exception:
            pass
    await pg.evaluate("document.fonts.ready")
    await pg.wait_for_timeout(50)
    await pg.evaluate(
        """() => {
      if (window.OPTS) window.OPTS.tagLayers = true;
      if (typeof window.initMfInlineText === 'function') window.initMfInlineText();
    }"""
    )


def _layer_registry_js() -> str:
    p = pathlib.Path(__file__).resolve().parent / "static" / "layer_registry.js"
    return p.read_text()


def _page_row(row) -> tuple[str, str, bool, str | None]:
    if len(row) >= 4:
        return row[0], row[1], row[2], row[3]
    return row[0], row[1], row[2], None


async def _capture_page(
    b,
    registry_js: str,
    vw: int,
    vh: int,
    html: str,
    *,
    flatten_overlay: bool,
    want_png: bool,
    png_key: str | None,
    html_key: str,
    overlay_png: bool = False,
) -> dict[str, bytes | str]:
    pg = await b.new_page(viewport={"width": vw, "height": vh})
    out: dict[str, bytes | str] = {}
    try:
        await _load_frame(pg, html)
        await pg.evaluate(registry_js)
        if want_png and png_key:
            if overlay_png:
                await pg.evaluate(
                    "() => { document.body.classList.add('overlay');"
                    "document.querySelectorAll('.plate').forEach(e => e.remove()); }"
                )
            out[png_key] = await pg.screenshot(
                omit_background=True if overlay_png else False
            )
        try:     # the names Edit layers shows, and its Decorations group: on the layers, for LA Studio's PSD
            await pg.evaluate(PSD_NAMES_JS)
        except Exception as e:
            print("export: layer names not added:", e, flush=True)
        try:     # a fixed id on each piece that can be animated on its own (point-3, card-2): LA Studio finds it by that id
            await pg.evaluate(item_ids.ITEM_JS, item_ids.NOUN_RULES)
        except Exception as e:
            print("export: item ids not added:", e, flush=True)
        try:     # names for the layers nothing else names (no AI)
            await pg.evaluate(LAYER_NAMES_JS)
        except Exception as e:
            print("export: layer names not added:", e, flush=True)
        try:     # the fonts the text was drawn with: the self-contained page keeps only those
            await pg.evaluate(FONTS_USED_JS)
        except Exception as e:
            print("export: fonts used not listed:", e, flush=True)
        out[html_key] = await pg.evaluate(FLATTEN_JS, flatten_overlay)
    finally:
        await pg.close()
    return out


async def _render_one(
    b,
    registry_js: str,
    want_png: bool,
    vw: int,
    vh: int,
    fid: str,
    html: str,
    skip_overlay: bool,
    html_overlay: str | None,
) -> dict[str, bytes | str]:
    full = _capture_page(
        b,
        registry_js,
        vw,
        vh,
        html,
        flatten_overlay=False,
        want_png=want_png,
        png_key=f"png/{fid}.png" if want_png else None,
        html_key=f"html/{fid}.html",
    )
    if skip_overlay:
        return await full
    ov_html = html_overlay if html_overlay is not None else html
    ov = _capture_page(
        b,
        registry_js,
        vw,
        vh,
        ov_html,
        flatten_overlay=True,
        want_png=want_png,
        png_key=f"png/{fid}_overlay.png" if want_png else None,
        html_key=f"html_overlay/{fid}.html",
        overlay_png=want_png,
    )
    full_r, ov_r = await asyncio.gather(full, ov)
    full_r.update(ov_r)
    return full_r


async def _render(pages, want_png, viewport=(1920, 1080)):
    from playwright.async_api import async_playwright

    async with async_playwright() as p:
        b = await launch_chromium(p)
        try:
            return await _render_with(b, pages, want_png, viewport)
        finally:
            await b.close()


async def _render_with(b, pages, want_png, viewport=(1920, 1080)):
    registry_js = _layer_registry_js()
    vw, vh = viewport
    rows = [_page_row(r) for r in pages]
    sem = asyncio.Semaphore(_EXPORT_PARALLEL)

    async def work(row):
        fid, html, skip_overlay, html_overlay = row
        async with sem:
            return await _render_one(
                b,
                registry_js,
                want_png,
                vw,
                vh,
                fid,
                html,
                skip_overlay,
                html_overlay,
            )

    parts = await asyncio.gather(*(work(r) for r in rows))
    out: dict[str, bytes | str] = {}
    for part in parts:
        out.update(part)
    return out


def export_png(pages, viewport=(1920, 1080)) -> bytes:
    """Render the first page as a single PNG (full frame with plate when present)."""
    if not pages:
        raise ValueError("No frames to export")
    files = asyncio.run(_render(pages, True, viewport))
    fid = pages[0][0]
    key = f"png/{fid}.png"
    if key not in files:
        raise ValueError("Export produced no PNG")
    return files[key]


def renamed(key: str, names: dict[str, str] | None) -> str:
    """png/<fid>.png, png/<fid>_overlay.png, html/<fid>.html … with <fid> swapped for its name from `names`."""
    if not names or "/" not in key:
        return key
    folder, base = key.rsplit("/", 1)
    stem, dot, ext = base.rpartition(".")
    for suffix in ("_overlay", ""):
        if suffix and not stem.endswith(suffix):
            continue
        fid = stem[: len(stem) - len(suffix)] if suffix else stem
        new = names.get(fid)
        if new:
            return f"{folder}/{new}{suffix}{dot}{ext}"
    return key


def export_zip(
    pages,
    theme_dir: pathlib.Path,
    want_png=True,
    viewport=(1920, 1080),
    *,
    storyboard_csv: str | None = None,
    zip_path: pathlib.Path | None = None,
    extra_files: dict[str, str] | None = None,
    names: dict[str, str] | None = None,
) -> bytes:
    """pages: list of (frame_id, full_html, skip_overlay, html_overlay|None). Base href in html must point at this server's /themes/.
    names: frame id -> file name to use in the zip (e.g. "1.53_my_video"), so files are named by the time they come in."""
    if not pages:
        raise ValueError("No frames to export")
    files = asyncio.run(_render(pages, want_png, viewport))
    if not files:
        raise ValueError("Export produced no files")
    # an overlay that looks exactly like the full frame (nothing behind it to leave out) is not sent twice:
    # in an MF video 9 of 12 overlays were byte-for-byte copies, 15 MB of an 80 MB zip
    for name in [n for n in files if n.startswith("png/") and n.endswith("_overlay.png")]:
        full = name[:-len("_overlay.png")] + ".png"
        if files.get(full) is not None and files[name] == files[full]:
            files.pop(name, None)
            files.pop("html_overlay/" + full[len("png/"):-len(".png")] + ".html", None)
    buf: io.BytesIO | None = None if zip_path else io.BytesIO()
    with zipfile.ZipFile(zip_path or buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            if name.endswith('.html'):
                data = inline_assets(data, theme_dir).encode()
            z.writestr(renamed(name, names), data)
        vw, vh = viewport
        readme = (
            'html/          one static self-contained page per frame (plate included)\n'
            'html_overlay/  anchor frames without the plate (graphics only)\n'
            'png/           rendered frames (+ _overlay.png with transparency)\n'
            f'Layer coordinates are in px at {vw}x{vh}.\n'
        )
        if storyboard_csv:
            z.writestr('storyboard-instructions.csv', storyboard_csv.encode('utf-8'))
            readme += 'storyboard-instructions.csv  timestamp-ordered storyboard beats (CSV)\n'
        for name, text in (extra_files or {}).items():
            z.writestr(name, text.encode("utf-8"))
            readme += f"{name}\n"
        z.writestr("README.txt", readme)
    if zip_path is not None:
        return b""
    assert buf is not None
    return buf.getvalue()
