"""Zero1 · OG Gold kit (themes/zero1-gold-graphics) inside Graphics Studio."""
import json
import os
import pathlib

import app
import claude_client
import la_link

KIT = pathlib.Path(__file__).resolve().parent.parent / "themes" / "zero1-gold-graphics"


def _example():
    return json.loads((KIT / "examples" / "example_spec.json").read_text())


def test_listed_under_zero1_as_og_gold():
    assert "zero1-gold-graphics" in app.themes()
    z1 = next(c for c in la_link.hierarchy(app.themes())["channels"] if c["id"] == "zero1")
    assert {"theme": "zero1-gold-graphics", "label": "OG Gold", "form": "lf"} in z1["kits"]


def test_every_example_frame_renders_with_web_paths():
    os.environ["STUDIO_WEB"] = "1"
    spec = _example()
    for f in spec["frames"]:
        html = app.frame_page("zero1-gold-graphics", f, spec["look"])
        assert "file://" not in html and '<base href="/themes/zero1-gold-graphics/scenes/">' in html
        assert "../templates/gold.css" in html and "const fit=" in html     # fits its own content in the page


def test_edit_layers_and_saved_moves():
    os.environ["STUDIO_WEB"] = "1"
    m = app.builder("zero1-gold-graphics")
    f = {"id": "1", "bg": "cream", "decor": "corners", "items": [
        {"t": "heading", "text": "Plain words"}, {"t": "heading", "text": "**Marked** words"},
        {"t": "text", "text": "moved", "x": 300, "y": 200, "abs": True, "stage": True, "w": 900, "scale": 1.2}],
         "props": [None, {"x": 1400, "y": 600}]}
    html = m.frame_html(f, {}, edit=True)
    assert 'data-mf-path="items.0"' in html and 'data-stage-item="1"' in html and 'id="stage"' in html
    assert html.count('data-inline-field="text"') == 2            # words with markup are not edited in place
    assert "left:300px;top:200px;width:900px" in html and "scale(1.200)" in html
    assert 'data-mf-path="props.1"' in html and "left:1400px;top:600px" in html
    assert "studio-editable" not in m.frame_html(f, {})


def test_quality_gate():
    assert claude_client.spec_quality_issues(_example(), theme="zero1-gold-graphics") == []
    bad = {"frames": [{"id": "1", "mode": "osa", "plate": "nope", "items": [{"t": "htab"}]}, {"id": "2", "items": []}]}
    issues = claude_client.spec_quality_issues(bad, theme="zero1-gold-graphics")
    assert any("plate" in x for x in issues) and any("htab" in x for x in issues) and any('"2"' in x for x in issues)


def test_rules_and_overlay():
    rules = claude_client.theme_rules(KIT)
    assert "spec_format.md" in rules and "INDEX.md" in rules
    assert app.frame_wants_overlay("zero1-gold-graphics", {"id": "a"}) is True          # no mode = full-screen slide
    assert app.frame_wants_overlay("zero1-gold-graphics", {"id": "a", "mode": "osa"}) is False


def test_storyboard_uses_gold_tool_and_rules(monkeypatch):
    seen = {}

    def fake(theme_dir, msg, ref_images=None, *, sb_tool=None):
        seen["tool"], seen["msg"], seen["system"] = sb_tool, msg, claude_client._system(theme_dir)[0]["text"]
        return {"storyboard": "Hero: gold", "spec": _example()}
    monkeypatch.setattr(claude_client, "_call_storyboard", fake)
    out = claude_client.storyboard(KIT, "Gold fell 8% this week.", {"bg": "dark", "plate": "sofa_wide"})
    assert seen["tool"] is claude_client.GOLD_SB_TOOL and "OG Gold" in seen["msg"] and "OG Gold" in seen["system"]
    assert len(out["spec"]["frames"]) == len(_example()["frames"])
    assert "OG Gold" in claude_client._pdf_batch_rules(KIT, {})


def test_cost_same_routes_as_mutual_fund(monkeypatch):
    """Edits on the lighter model with the short kit prompt (as MF); storyboards follow the per-kit Opus / Cheaper
    switch; no AI pictures (the kit's assets are named in the spec)."""
    seen = {}

    def fake(label, max_tokens, tool, *, model=None, system=None, tools=None, tool_choice=None, messages=None):
        seen.update(model=model, msg=messages[0]["content"], max_tokens=max_tokens)
        return {"id": "1", "items": [{"t": "text", "text": "x"}]}
    monkeypatch.setattr(claude_client, "_frame_call", fake)
    claude_client.edit_frame(KIT, {"id": "1", "items": [{"t": "text", "text": "x"}]}, {}, "make it bigger")
    assert seen["model"] == claude_client.LIGHT_MODEL and seen["max_tokens"] == 5000
    assert "glass_table" not in seen["msg"] and "Change requested" in seen["msg"]
    monkeypatch.setattr(claude_client, "light_kits", lambda: {"zero1-gold-graphics"})
    assert claude_client.sb_split_on(KIT) and claude_client.pdf_light_on(KIT)
    assert len(claude_client.theme_rules(KIT)) < len(claude_client.theme_rules(KIT.parent / "varsity-mf-graphics"))
