import io
import zipfile

from PIL import Image

import importer


def _png(c=(255, 0, 0, 255), size=(40, 30)):
    b = io.BytesIO(); Image.new("RGBA", size, c).save(b, "PNG"); return b.getvalue()


def test_zip_of_claude_graphics_and_pictures(monkeypatch):
    monkeypatch.setattr(importer, "_store", lambda theme, raw, ext, hint: f"../assets/gen/{hint}.{ext}")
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
    assert 'data-page="1"' in page and "coin.png" not in page and "data:image/png;base64," in page and "<style>body{color:red}</style>" in page
    assert not bad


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
