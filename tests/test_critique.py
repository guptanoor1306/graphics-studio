"""Render → look → fix loop, with Claude mocked. Needs Playwright Chromium (set CHROMIUM_PATH if needed)."""
import copy
import json
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import claude_client  # noqa: E402

pytest.importorskip("playwright")


def test_merge_fixes_replaces_adds_and_sorts():
    spec = {"look": {}, "frames": [{"id": "0.13", "items": []}, {"id": "4.18", "items": []}]}
    out, changed = claude_client.merge_fixes(spec, {"fixes": [
        {"id": "4.18", "frame": {"items": [{"t": "htab", "text": "x"}]}},
        {"id": "1.12", "frame": {"id": "1.12", "items": []}},
    ]})
    assert changed == ["4.18", "1.12"]
    assert [f["id"] for f in out["frames"]] == ["0.13", "1.12", "4.18"]
    assert out["frames"][2]["items"][0]["text"] == "x"


def test_critique_loop_fixes_off_frame_asset(monkeypatch):
    import app
    monkeypatch.setenv("STUDIO_FIX_LIGHT", "on")   # Claude fixes flagged frames (the default is the check only)

    spec = json.loads((app.THEMES / "varsity-english/scenes/example_spec.json").read_text())
    good = copy.deepcopy(next(f for f in spec["frames"] if f["id"] == "1.12"))
    bad = next(f for f in spec["frames"] if f["id"] == "1.12")
    for it in bad["items"]:
        if it["t"] == "asset":
            it["x"] = 1700  # pushes the building off the right edge / into the anchor
    calls = []

    def fake_fix(theme_dir, sp, storyboard, **kw):
        calls.append(kw)
        if kw["round_no"] == 1:
            assert kw["sheets"], "contact sheets must be sent"
            assert "1.12" in kw["warns"], "off-frame building must be flagged"
            assert kw["closeups"] and kw["closeups"][0][0] == "1.12"
            return {"fixes": [{"id": "1.12", "why": "moved building back on frame", "frame": good}]}
        return {"fixes": []}

    monkeypatch.setattr(claude_client, "fix_frames", fake_fix)
    p = {"theme": "varsity-english", "look": spec.get("look") or {}, "storyboard": ""}
    out, report = app._critique_spec(p, spec, "", "", None)
    assert calls, "Claude should have been asked to review"
    assert "1.12" in report["changed"]
    fixed = next(f for f in out["frames"] if f["id"] == "1.12")
    assert fixed == good
    assert report["warns_after"] <= report["warns_before"]


def test_critique_reverts_fix_that_adds_warns(monkeypatch):
    import app
    monkeypatch.setenv("STUDIO_FIX_LIGHT", "off")
    monkeypatch.setattr(app.claude_client, "SETTING", None)

    spec = json.loads((app.THEMES / "varsity-english/scenes/example_spec.json").read_text())
    orig = copy.deepcopy(next(f for f in spec["frames"] if f["id"] == "11.05"))
    worse = copy.deepcopy(orig)
    worse["items"].append({"t": "asset", "src": "setA/building_company_3d.png", "x": 1750, "h": 900})

    monkeypatch.setattr(
        claude_client, "fix_frames",
        lambda *a, **kw: {"fixes": [{"id": "11.05", "frame": worse}]} if kw["round_no"] == 1 else {"fixes": []},
    )
    p = {"theme": "varsity-english", "look": spec.get("look") or {}, "storyboard": ""}
    out, report = app._critique_spec(p, spec, "", "", None)
    assert "11.05" in report["reverted"]
    assert next(f for f in out["frames"] if f["id"] == "11.05") == orig
    assert "11.05" not in report["changed"]


def test_fix_light_skips_clean_frames(monkeypatch):
    import critique, claude_client
    monkeypatch.setattr(claude_client, "SETTING", lambda k: "on" if k == "fix_light" else None)
    monkeypatch.setattr(critique, "render_frames", lambda pages, *a, **k: {fid: (b"x", []) for fid, _, _ in pages})
    called = []
    monkeypatch.setattr(claude_client, "fix_frames", lambda *a, **k: called.append(1) or {"fixes": []})
    spec = {"frames": [{"id": "01"}]}
    out, rep = critique.run(theme_dir=None, spec=spec, storyboard="", render_html=lambda f, s: "<p>", renderable=lambda f: True, check_js="")
    assert out is spec and not called and rep["rounds"] == 0


def test_critique_check_only_never_calls_claude(monkeypatch):
    """Layout fixes "Off": the check runs and lists what it finds, Claude is not called."""
    import app
    monkeypatch.setenv("STUDIO_FIX_LIGHT", "check")
    spec = json.loads((app.THEMES / "varsity-english/scenes/example_spec.json").read_text())
    for it in next(f for f in spec["frames"] if f["id"] == "1.12")["items"]:
        if it["t"] == "asset":
            it["x"] = 1700
    monkeypatch.setattr(claude_client, "fix_frames", lambda *a, **k: (_ for _ in ()).throw(AssertionError("Claude called")))
    p = {"theme": "varsity-english", "look": spec.get("look") or {}, "storyboard": ""}
    out, report = app._critique_spec(p, spec, "", "", None)
    assert report["rounds"] == 0 and not report["changed"]
    assert any(r.startswith("1.12:") for r in report["remaining"])
