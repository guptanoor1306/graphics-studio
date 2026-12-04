"""Skill configuration: what the team adds to a channel's skill without code.

Pictures (an icon, an illustration, a decoration) with a name and a "use for" line, and house rules (short lines Claude
follows on top of the skill). The kit's own pictures (assets/INDEX.md) and rules (SKILL.md, references) are shown as they
are; a kit picture can be switched off, an added one switched off or removed. Every change is logged (who, what, when).

What is on goes into what Claude reads for that kit (claude_client.theme_rules): added pictures join the asset index,
switched-off ones leave it, house rules come last and win. Pictures are kept as the kit's stored pictures (asset_gen:
on disk and in the database, so a deploy keeps them), under assets/gen/.
"""
from __future__ import annotations

import json
import pathlib
import re
import time
import uuid

ROOT = pathlib.Path(__file__).parent
THEMES = ROOT / "themes"
# the kits that have it, and per kit: the skill files shown (read only: what Claude reads, in that order), whether Claude
# reads the kit's picture list (then a kit picture can be switched off), and how a frame points at an added picture
KITS = {
    "varsity-mf-graphics": {
        "rules": ("SKILL.md", "references/studio_brief.md", "references/style_guide.md", "references/spec_format.md"),
        "kit_pictures": True, "ref": "path"},
    "varsity-english": {
        "rules": ("SKILL.md", "references/studio_brief.md", "references/app_storyboard_overrides.md",
                  "references/spec_format.md", "references/deep/style_guide.md"),
        "kit_pictures": True, "ref": "path"},
    # the ZO skill writes each frame's HTML: its cut-outs (assets/INDEX.md is not in what Claude reads) are offered here,
    # with a rule to use one where it fits instead of drawing; pictures go into the HTML as <img src="/themes/…">
    "zo-product-graphics": {
        "rules": ("SKILL.md",),
        "kit_pictures": True, "ref": "url", "offer_kit": True},
}
RULE_FILES = {k: v["rules"] for k, v in KITS.items()}

_SCHEMA = """CREATE TABLE IF NOT EXISTS skill_items (
    id TEXT PRIMARY KEY, theme TEXT, kind TEXT, name TEXT, body TEXT, path TEXT, cat TEXT, size TEXT,
    is_on INTEGER, author TEXT, created DOUBLE PRECISION, updated DOUBLE PRECISION, deleted INTEGER)"""
_SCHEMA_LOG = """CREATE TABLE IF NOT EXISTS skill_log (
    id TEXT PRIMARY KEY, theme TEXT, author TEXT, action TEXT, detail TEXT, ts DOUBLE PRECISION)"""


def enabled(theme: str) -> bool:
    return theme in KITS


from contextlib import contextmanager


@contextmanager
def _Open():
    from db_store import connect, once
    with connect() as c:
        def make(conn):
            conn.execute(_SCHEMA)
            conn.execute(_SCHEMA_LOG)
            conn.commit()
        once("skill_config", c, make)
        yield c


def _rows(c, sql, params=()):
    return [dict(r) for r in c.execute(sql, params).fetchall()]


# ------------------------------------------------------------------ the kit's own
_SIZES: dict[str, str] = {}


def _size(p: pathlib.Path) -> str:
    k = str(p)
    if k not in _SIZES:
        try:
            from PIL import Image
            with Image.open(p) as im:
                _SIZES[k] = f"{im.width}x{im.height}"
        except Exception:
            _SIZES[k] = ""
    return _SIZES[k]


def builtin_assets(theme: str) -> list[dict]:
    """The kit's pictures from assets/INDEX.md: one row each (path, size, what it is for). A table (MF, Varsity English)
    or, for ZO, "name — what it is · tags" lines under "## Category" (the file is illus/<name>.png)."""
    p = THEMES / theme / "assets" / "INDEX.md"
    out = []
    if not p.exists():
        return out
    lines = p.read_text().splitlines()
    if not any(l.strip().startswith("|") for l in lines):
        cat = ""
        for line in lines:
            if line.startswith("## "):
                cat = line[3:].strip()
                continue
            m = re.match(r"^([a-z0-9_\-]+)\s+[—–-]\s+(.+)$", line.strip(), re.I)
            if not m:
                continue
            for ext in ("png", "jpg", "webp", "svg"):
                rel = f"illus/{m.group(1)}.{ext}"
                if (THEMES / theme / "assets" / rel).exists():
                    out.append({"path": rel, "label": m.group(1), "size": _size(THEMES / theme / "assets" / rel),
                                "use": m.group(2).strip(), "cat": cat})
                    break
        return out
    for line in lines:
        cells = [x.strip() for x in line.strip().strip("|").split("|")] if line.strip().startswith("|") else []
        if len(cells) < 3 or cells[0] in ("file", "") or set(cells[0]) <= set("-: "):
            continue
        first = re.split(r"\s+/\s+|\s*,\s*", cells[0])[0].strip("` ")
        if not re.search(r"\.(png|jpe?g|webp|svg|gif)$", first, re.I):
            continue
        out.append({"path": first, "label": cells[0], "size": cells[1], "use": cells[2],
                    "cat": first.split("/")[0] if "/" in first else ""})
    return out


def builtin_rules(theme: str) -> list[dict]:
    out = []
    for rel in RULE_FILES.get(theme, ("SKILL.md",)):
        p = THEMES / theme / rel
        if p.exists():
            out.append({"file": rel, "text": p.read_text()})
    return out


# ------------------------------------------------------------------ the team's
def items(theme: str, kind: str | None = None) -> list[dict]:
    try:
        with _Open() as c:
            q = "select * from skill_items where theme=? and (deleted is null or deleted=0)"
            args: tuple = (theme,)
            if kind:
                q += " and kind=?"
                args += (kind,)
            return sorted(_rows(c, q, args), key=lambda r: r.get("created") or 0)
    except Exception as e:
        print(f"skill_config: could not read ({e})", flush=True)
        return []


def log(theme: str, limit: int = 200) -> list[dict]:
    try:
        with _Open() as c:
            rows = _rows(c, "select * from skill_log where theme=?", (theme,))
        return sorted(rows, key=lambda r: -(r.get("ts") or 0))[:limit]
    except Exception:
        return []


def _log(c, theme: str, author: str, action: str, detail: str) -> None:
    c.execute("insert into skill_log(id,theme,author,action,detail,ts) values(?,?,?,?,?,?)",
              (uuid.uuid4().hex, theme, author or "Someone", action, detail, time.time()))


def add_item(theme: str, author: str, kind: str, name: str, body: str, path: str = "", cat: str = "", size: str = "") -> dict:
    now = time.time()
    row = {"id": uuid.uuid4().hex, "theme": theme, "kind": kind, "name": name, "body": body, "path": path, "cat": cat,
           "size": size, "is_on": 1, "author": author or "Someone", "created": now, "updated": now, "deleted": 0}
    with _Open() as c:
        c.execute("insert into skill_items(id,theme,kind,name,body,path,cat,size,is_on,author,created,updated,deleted) "
                  "values(?,?,?,?,?,?,?,?,?,?,?,?,?)", tuple(row[k] for k in (
                      "id", "theme", "kind", "name", "body", "path", "cat", "size", "is_on", "author", "created", "updated", "deleted")))
        if kind == "asset":
            _log(c, theme, author, "added picture", f"{name}: {body}")
        elif kind == "rule":
            _log(c, theme, author, "added rule", body)
        c.commit()
    return row


def get_item(theme: str, iid: str) -> dict | None:
    with _Open() as c:
        r = _rows(c, "select * from skill_items where theme=? and id=?", (theme, iid))
    return r[0] if r else None


def update_item(theme: str, iid: str, author: str, ch: dict) -> dict:
    old = get_item(theme, iid)
    if not old or old.get("deleted"):
        raise KeyError(iid)
    sets, args, said = [], [], []
    what = "picture" if old["kind"] == "asset" else "rule"
    label = old.get("name") or (old.get("body") or "")[:60]
    if "on" in ch:
        sets.append("is_on=?"); args.append(1 if ch["on"] else 0)
        said.append(("switched on " if ch["on"] else "switched off ") + what)
    for k in ("name", "body", "cat"):
        if k in ch and str(ch[k]) != str(old.get(k) or ""):
            sets.append(f"{k}=?"); args.append(str(ch[k]))
            said.append(f"changed {what} {'text' if k == 'body' else k}")
    if not sets:
        return old
    sets.append("updated=?"); args.append(time.time())
    with _Open() as c:
        c.execute(f"update skill_items set {', '.join(sets)} where theme=? and id=?", (*args, theme, iid))
        detail = label + (f" → {ch['body']}" if "body" in ch and old["kind"] == "rule" else (f" · now: {ch['body']}" if "body" in ch else ""))
        _log(c, theme, author, "; ".join(said), detail)
        c.commit()
    return get_item(theme, iid)


def delete_item(theme: str, iid: str, author: str) -> None:
    old = get_item(theme, iid)
    if not old:
        raise KeyError(iid)
    with _Open() as c:
        c.execute("update skill_items set deleted=1, updated=? where theme=? and id=?", (time.time(), theme, iid))
        _log(c, theme, author, "removed picture" if old["kind"] == "asset" else "removed rule", old.get("name") or old.get("body") or "")
        c.commit()


def set_builtin(theme: str, path: str, on: bool, author: str) -> None:
    """A kit picture switched off (a "hide" row) or on again."""
    with _Open() as c:
        c.execute("update skill_items set deleted=1, updated=? where theme=? and kind='hide' and path=? and (deleted is null or deleted=0)",
                  (time.time(), theme, path))
        if not on:
            now = time.time()
            c.execute("insert into skill_items(id,theme,kind,name,body,path,cat,size,is_on,author,created,updated,deleted) "
                      "values(?,?,?,?,?,?,?,?,?,?,?,?,?)", (uuid.uuid4().hex, theme, "hide", "", "", path, "", "", 1, author, now, now, 0))
        _log(c, theme, author, "switched on kit picture" if on else "switched off kit picture", path)
        c.commit()


def hidden_paths(theme: str) -> set[str]:
    return {r["path"] for r in items(theme, "hide")}


# ------------------------------------------------------------------ what Claude reads
def filter_index(theme: str, text: str) -> str:
    """assets/INDEX.md without the kit pictures that were switched off."""
    off = hidden_paths(theme) if enabled(theme) else set()
    if not off:
        return text
    keep = []
    for line in text.splitlines():
        cells = [x.strip() for x in line.strip().strip("|").split("|")] if line.strip().startswith("|") else []
        first = re.split(r"\s+/\s+|\s*,\s*", cells[0])[0].strip("` ") if cells else ""
        if first and first in off:
            continue
        keep.append(line)
    return "\n".join(keep)


def prompt_extra(theme: str) -> str:
    """The team's additions, after the skill: pictures that are on, and house rules (which win)."""
    if not enabled(theme):
        return ""
    pics = [r for r in items(theme, "asset") if r.get("is_on")]
    rules = [r for r in items(theme, "rule") if r.get("is_on")]
    kit = []
    if KITS[theme].get("offer_kit"):
        off = hidden_paths(theme)
        kit = [a for a in builtin_assets(theme) if a["path"] not in off]
    if not pics and not rules and not kit:
        return ""
    out = []
    if kit:
        out.append("===== Kit pictures (assets/INDEX.md) =====\n"
                   "Ready-made illustrations in this channel's style. Where one fits the moment, use it instead of drawing an "
                   "illustration: <img src=\"URL\" style=\"position:absolute;left:…px;top:…px;width:…px\"> (keep its proportions). "
                   "Size is how big it was in its video (pixels on the 1920x1080 frame): use it at about that size, at most 1.5x, "
                   "as larger blurs. Draw your own only when none of these, and none added by the team below, fits.\n"
                   "| URL | size | what it is · tags |\n|---|---|---|")
        out += [f"| /themes/{theme}/assets/{a['path']} | {a['size']} | {a['use']} |" for a in kit]
    if not pics and not rules:
        return "\n".join(out)
    out.append("===== Added by the team (Skill configuration) =====")
    if pics and KITS[theme].get("ref") == "url":
        out.append("Pictures added for this channel. Use one where it fits, as an image in the frame's html: "
                   "<img src=\"URL\" style=\"position:absolute;left:…px;top:…px;width:…px\"> (keep its proportions; "
                   "size is its full size in pixels):\n| URL | size | what / where it is used |\n|---|---|---|")
        out += [f"| /themes/{theme}/assets/{r['path']} | {r.get('size') or ''} | {r['name']}: {r.get('body') or ''} |" for r in pics]
    elif pics:
        out.append("Pictures added to assets/ (use them like the kit's own; paths relative to assets/):\n"
                   "| file | size | what / where it is used |\n|---|---|---|")
        out += [f"| {r['path']} | {r.get('size') or ''} | {r['name']}: {r.get('body') or ''} |" for r in pics]
    if rules:
        out.append("House rules (follow every one; where one disagrees with anything above, the house rule wins):")
        out += [f"- {r['body']}" for r in rules]
    return "\n".join(out)


def view(theme: str) -> dict:
    off = hidden_paths(theme)
    added = items(theme)
    return {
        "theme": theme,
        "enabled": enabled(theme),
        "kit_switch": bool(KITS.get(theme, {}).get("kit_pictures")),
        "kit": [{**a, "on": a["path"] not in off, "url": f"/themes/{theme}/assets/{a['path']}"} for a in builtin_assets(theme)],
        "added": [{**r, "on": bool(r.get("is_on")), "url": f"/themes/{theme}/assets/{r['path']}" if r.get("path") else ""}
                  for r in added if r["kind"] == "asset"],
        "rules": [{**r, "on": bool(r.get("is_on"))} for r in added if r["kind"] == "rule"],
        "skill": builtin_rules(theme),
        "log": log(theme),
    }
