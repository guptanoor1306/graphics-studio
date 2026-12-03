import sentence_case as sc
from frame_edit_util import finalize_reference_edit


def test_title_case_becomes_sentence_case():
    keep = sc.script_names("Today we look at Reliance Industries Limited and its bond.")
    assert sc.to_sentence("3 Key Terms in Debt Funds") == "3 key terms in debt funds"
    assert sc.to_sentence("Key Limitations of GIFT City Funds") == "Key limitations of GIFT City funds"
    assert sc.to_sentence("Yield To Maturity (YTM)") == "Yield to maturity (YTM)"
    assert sc.to_sentence("Reliance Industries Limited", keep) == "Reliance Industries Limited"
    assert sc.to_sentence("NOT YOUR MONEY") == "NOT YOUR MONEY"
    assert sc.to_sentence("Things to remember") == "Things to remember"


def test_frames_keep_team_text_and_non_display_keys():
    before = {"id": "05", "type": "points", "title": "My Own Title", "items": []}
    after = {"id": "05", "type": "points", "title": "My Own Title", "items": ["Coupon Rate Basics", "Yield To Maturity"],
             "bg": "dark", "why": "Some Note Here"}
    out = sc.frames([after], only_new_from=before)[0]
    assert out["title"] == "My Own Title"
    assert out["items"] == ["Coupon rate basics", "Yield to maturity"]
    assert out["why"] == "Some Note Here"


def test_html_text_only():
    f = sc.frames([{"type": "html", "html": '<div class="Big Tile" style="Font-Size:2px">Interest Rate Risk</div>'}])[0]
    assert f["html"] == '<div class="Big Tile" style="Font-Size:2px">Interest rate risk</div>'


def test_chat_edit_keeps_text_points():
    # the chat sends replace=on by default: plain-text points must survive the clean-up
    out = finalize_reference_edit({"type": "points", "items": []}, {"type": "points", "items": ["Coupon", "YTM", "Credit"]},
                                  replace=True, ref_src=None, smart=False)
    assert out["items"] == ["Coupon", "YTM", "Credit"]


def test_kit_html_imports_as_kit_frame():
    import importer
    t = ('<!doctype html><html><head><link rel="stylesheet" href="house.css"></head><body><div id="stage"></div>'
         '<script>window.FRAME={"id": "4.59", "type": "definition", "term": "Macaulay Duration", "text": "x"};window.OPTS={overlay:false};</script>'
         '<script src="render.js"></script></body></html>')
    f = importer.html_frame("varsity-mf-graphics", "4.59.html", t)
    assert f["type"] == "definition" and "page" not in f and f["imported"]["kind"] == "kit"
