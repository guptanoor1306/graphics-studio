import io
import zipfile

from PIL import Image

import importer


def _png(c=(255, 0, 0, 255), size=(40, 30)):
    b = io.BytesIO(); Image.new("RGBA", size, c).save(b, "PNG"); return b.getvalue()


def test_zip_of_claude_graphics_and_pictures(monkeypatch):
    import hashlib
    monkeypatch.setattr(importer, "_store", lambda theme, raw, ext, hint: f"../assets/gen/k{hashlib.sha1(raw).hexdigest()[:8]}.{ext}")
    html = '<html><head><link rel="stylesheet" href="s.css"></head><body><img src="coin.png"><div style="background:url(bg.png)">Hi</div></body></html>'
    z = io.BytesIO()
    with zipfile.ZipFile(z, "w") as f:
        f.writestr("pack/1.2_terms_ALPHA.html", html); f.writestr("pack/1.2_terms.html", html)
        f.writestr("pack/1.2_terms_ALPHA.png", _png()); f.writestr("pack/1.2_terms_preview.png", _png())
        f.writestr("pack/coin.png", _png()); f.writestr("pack/bg.png", _png()); f.writestr("pack/s.css", "body{color:red}")
        f.writestr("pack/other.png", _png()); f.writestr("__MACOSX/._x", b"")
    frames, bad = importer.frames_from_files("t", [("pack.zip", z.getvalue())], (1920, 1080))
    kinds = [(f["imported"]["kind"], f["imported"]["name"]) for f in frames]
    assert kinds == [("html", "1.2_terms_ALPHA.html"), ("picture", "other.png")], kinds
    page = frames[0]["page"]
    # its pictures are kept as the kit's stored files (never written in as base64: the video's data stays small)
    assert 'data-page="1"' in page and "coin.png" not in page and "base64," not in page and "<style>body{color:red}</style>" in page
    assert page.count("../assets/gen/k") == 2
    assert not bad


def test_embedded_pictures_and_fonts_become_kit_files(monkeypatch):
    import base64, hashlib
    kept = {}

    def store(theme, raw, ext, hint):
        kept[hashlib.sha1(raw).hexdigest()] = raw
        return f"../assets/gen/k{hashlib.sha1(raw).hexdigest()[:8]}.{ext}"
    monkeypatch.setattr(importer, "_store", store)
    big = _png(size=(300, 200)) + b"x" * 4000
    b64 = base64.b64encode(big).decode()
    font = base64.b64encode(b"F" * 5000).decode()
    page = (f'<style>@font-face{{src:url(data:font/woff2;base64,{font}) format("woff2")}}</style>'
            f'<img src="data:image/png;base64,{b64}"><div style="background:url(&quot;data:image/png;base64,{b64}&quot;)"></div>'
            '<img src="data:image/png;base64,iVBORw0KGgo=">')
    out = importer.externalize("t", page)
    assert out.count("../assets/gen/k") == 3 and out.count(".woff2") == 1
    assert "iVBORw0KGgo=" in out          # a tiny one stays written in
    assert len(kept) == 2 and big in kept.values()
    frames = [{"page": page}, {"page": "<p>plain</p>"}, {"type": "title"}]
    assert importer.externalize_frames("t", frames) == 1 and "base64,iVBOR" in frames[0]["page"] and len(frames[0]["page"]) < 1000


def test_psd_keeps_its_groups(monkeypatch):
    monkeypatch.setattr(importer, "_store", lambda theme, raw, ext, hint: f"../assets/gen/{hint}.{ext}")
    from psd_tools import PSDImage
    from psd_tools.api.layers import PixelLayer
    psd = PSDImage.new("RGB", (960, 540))
    g = psd.create_group(layer_list=None, name="Row 1")
    g.append(PixelLayer.frompil(Image.new("RGBA", (100, 40), (255, 255, 255, 255)), psd, "Badge", top=10, left=10))
    g.append(PixelLayer.frompil(Image.new("RGBA", (100, 40), (0, 0, 255, 255)), psd, "Words", top=10, left=120))
    b = io.BytesIO(); psd.save(b)
    frames, bad = importer.frames_from_files("t", [("d.psd", b.getvalue())], (1920, 1080))
    page = frames[0]["page"]
    assert page.count('data-psd-group="Row 1"') == 2 and 'aria-label="Words"' in page
    assert "left:240px" in page          # scaled ×2 to the frame


def test_not_a_graphic():
    frames, bad = importer.frames_from_files("t", [("notes.docx", b"x")], (1920, 1080))
    assert not frames and bad


def test_picture_and_its_source_chosen_together(monkeypatch):
    monkeypatch.setattr(importer, "_store", lambda theme, raw, ext, hint: f"../assets/gen/{hint}.{ext}")
    frames, bad = importer.frames_from_files("t", [("a.png", _png()), ("a.html", b"<html><body><b>Hi</b></body></html>"),
                                                   ("b.png", _png()), ("b.svg", b"<svg width='10' height='10'></svg>"), ("c.png", _png())], (1920, 1080))
    assert [(f["imported"]["kind"], f["imported"]["name"]) for f in frames] == [("html", "a.html"), ("html", "b.svg"), ("picture", "c.png")]
