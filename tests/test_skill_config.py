import pathlib
import skill_config as sc
import claude_client


def test_skill_config_feeds_claude(tmp_path, monkeypatch):
    monkeypatch.setattr("db_store.SQLITE_PATH", tmp_path / "s.db", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    th = "varsity-mf-graphics"
    assert len(sc.builtin_assets(th)) > 10
    r = sc.add_item(th, "Noor", "rule", "", "Definition frames always use the coin pill")
    sc.add_item(th, "Noor", "asset", "Bond certificate", "a bond paper: a bond, an IOU", "gen/bond.png", "illus", "300x200")
    sc.set_builtin(th, "decor/star_blue.png", False, "Noor")
    t = claude_client.theme_rules(pathlib.Path("themes") / th)
    idx = t.split("===== assets/INDEX.md")[1].split("=====")[0]
    assert "star_blue" not in idx
    assert "gen/bond.png" in t and "coin pill" in t.split("Added by the team")[1]
    sc.update_item(th, r["id"], "Raj", {"on": False})
    assert "always use the coin pill" not in claude_client.theme_rules(pathlib.Path("themes") / th)
    acts = [(l["author"], l["action"]) for l in sc.log(th)]
    assert ("Raj", "switched off rule") in acts and ("Noor", "added picture") in acts
    assert sc.prompt_extra("varsity-english") == ""


def test_zo_and_varsity_english(tmp_path, monkeypatch):
    monkeypatch.setattr("db_store.SQLITE_PATH", tmp_path / "s2.db", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert len(sc.builtin_assets("zo-product-graphics")) > 50 and len(sc.builtin_assets("varsity-english")) > 50
    sc.add_item("zo-product-graphics", "Noor", "asset", "Piggy bank", "a piggy bank: savings", "gen/piggy.png", "illus", "400x300")
    sc.add_item("varsity-english", "Noor", "rule", "", "Use c3 for the presenter's friend")
    sc.set_builtin("varsity-english", "setA/coins_stack.png", False, "Noor")
    zo = claude_client.theme_rules(pathlib.Path("themes") / "zo-product-graphics")
    assert '/themes/zo-product-graphics/assets/gen/piggy.png' in zo and "<img" in zo
    assert "/themes/zo-product-graphics/assets/illus/gold_bars.png" in zo        # the kit's cut-outs are offered
    sc.set_builtin("zo-product-graphics", "illus/gold_bars.png", False, "Noor")
    assert "illus/gold_bars.png" not in claude_client.theme_rules(pathlib.Path("themes") / "zo-product-graphics")
    ve = claude_client.theme_rules(pathlib.Path("themes") / "varsity-english")
    assert "c3 for the presenter" in ve and "setA/coins_stack.png" not in ve.split("===== assets/INDEX.md")[1].split("=====")[0]
