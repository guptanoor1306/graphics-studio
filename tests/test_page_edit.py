import page_html as ph
import claude_client


def _page():
    pic = "data:image/png;base64," + "A" * 4000
    return (f'<!doctype html><html><head><style>.t{{color:red}}</style></head><body data-page="1">'
            f'<div class="card"><p>Old title</p><img src="{pic}"></div><span>note</span></body></html>'), pic


def test_shrink_tag_apply_roundtrip():
    page, pic = _page()
    small, keep = ph.shrink(page)
    assert len(small) < 400 and pic not in small
    marked = ph.tagged(small)
    assert 'data-e="0.0"' in marked and 'data-e="1"' in marked
    out = ph.unshrink(ph.apply_ops(small, [{"op": "replace", "e": "0.0", "html": '<p data-e="0.0">New title</p>'},
                                           {"op": "add", "html": "<div>Coupon</div>"}]), keep)
    assert "New title" in out and "Old title" not in out and pic in out and out.count("<div>Coupon</div>") == 1


def test_edit_page_sends_small_page_and_applies_changes(monkeypatch):
    page, pic = _page()
    seen = {}

    class R:   # what the API returns: one tool call
        def __init__(self, ops):
            self.content = [type("B", (), {"type": "tool_use", "name": "submit_changes", "input": {"ops": ops}})()]
            self.stop_reason = "tool_use"

    def fake(**kw):
        seen["text"] = kw["messages"][0]["content"][-1]["text"]
        seen["max_tokens"] = kw["max_tokens"]
        return R([{"op": "insert", "e": "0", "where": "inside", "html": "<ul><li>Coupon</li><li>YTM</li></ul>"}])
    monkeypatch.setattr(claude_client, "_messages_create", fake)
    out = claude_client.edit_page(__import__("pathlib").Path("themes/varsity-mf-graphics"), page, "add Coupon and YTM below the title")
    assert pic not in seen["text"] and len(seen["text"]) < 20000 and seen["max_tokens"] <= 8000
    assert "<li>YTM</li>" in out and pic in out and "data-e=" not in out
