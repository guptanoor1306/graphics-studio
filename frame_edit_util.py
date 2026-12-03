"""Post-process frame edits (reference replace, dedupe assets)."""
from __future__ import annotations

import re

_SCENE = frozenset({"asset", "person"})


def wants_replace(ask: str, replace_flag: bool) -> bool:
    if replace_flag:
        return True
    return bool(re.search(r"\breplace\b|\binstead of\b|\bswap\b|\bremove\b.*\b(add|with)\b", ask or "", re.I))


def _scene_key(it: dict) -> tuple:
    if it.get("t") == "person":
        return ("person", it.get("name"), it.get("color"))
    if it.get("t") == "asset":
        return ("asset", it.get("src"))
    return (it.get("t"),)


def strip_upload_assets(frame: dict, ref_src: str | None = None) -> dict:
    """Remove flat pasted upload PNGs (smart mode uses INDEX kit paths only)."""
    items = []
    for it in frame.get("items") or []:
        if not isinstance(it, dict) or it.get("t") != "asset":
            items.append(it)
            continue
        src = it.get("src") or ""
        if "uploads/ref_" in src or (ref_src and ref_src in src):
            continue
        items.append(it)
    return {**frame, "items": items}


def limit_scene_items(scene: list[dict], *, max_assets: int = 2, max_person: int = 1) -> list[dict]:
    assets = [it for it in scene if it.get("t") == "asset"]
    persons = [it for it in scene if it.get("t") == "person"]
    return assets[-max_assets:] + persons[-max_person:]


def finalize_reference_edit(
    before: dict,
    after: dict,
    *,
    replace: bool,
    ref_src: str | None,
    smart: bool,
) -> dict:
    """Prevent stacked illustrations after Apply (model often appends instead of replacing)."""
    if smart and ref_src:
        after = strip_upload_assets(after, ref_src)

    items = list(after.get("items") or [])
    # plain-text items (MF "points", lists) are content, never illustrations: always kept
    non_scene = [it for it in items if not (isinstance(it, dict) and it.get("t") in _SCENE)]
    scene = [it for it in items if isinstance(it, dict) and it.get("t") in _SCENE]

    if not replace:
        if len(scene) > 3:
            after = {**after, "items": non_scene + limit_scene_items(scene)}
        return after

    before_keys = {_scene_key(it) for it in before.get("items") or [] if isinstance(it, dict) and it.get("t") in _SCENE}
    novel = [it for it in scene if _scene_key(it) not in before_keys]
    if novel:
        scene_out = limit_scene_items(novel)
    elif scene:
        scene_out = limit_scene_items(scene)
    else:
        scene_out = []

    return {**after, "items": non_scene + scene_out, "prop": False}


def apply_flat_paste_replace(frame: dict, ref_src: str, ask: str, replace_flag: bool = False) -> dict:
    """Flat paste: one upload PNG as the only illustration."""
    if not ref_src or not wants_replace(ask, replace_flag):
        return frame
    items = [it for it in frame.get("items") or [] if isinstance(it, dict) and it.get("t") not in _SCENE]
    h = 400 if frame.get("mode") == "fss" else 480
    items.append({"t": "asset", "src": ref_src, "x": 90, "h": h})
    return {**frame, "items": items, "prop": False}


def remove_scene_illustrations(frame: dict) -> dict:
    items = [it for it in frame.get("items") or [] if isinstance(it, dict) and it.get("t") not in _SCENE]
    return {**frame, "items": items, "prop": False}


def apply_layer_reference_replace(frame: dict, item_index: int, ref_src: str) -> dict:
    """Paste uploaded reference PNG into one items[] slot (no kit mapping)."""
    items = [it for it in frame.get("items") or [] if isinstance(it, dict)]
    if item_index < 0 or item_index >= len(items):
        return frame
    old = items[item_index]
    h = old.get("h") or (400 if frame.get("mode") == "fss" else 480)
    new_item: dict = {"t": "asset", "src": ref_src, "x": old.get("x", 90), "h": h}
    if old.get("y") is not None:
        new_item["y"] = old["y"]
    if old.get("w") is not None:
        new_item["w"] = old["w"]
    items[item_index] = new_item
    return {**frame, "items": items, "prop": False}


def normalize_cards_items(frame: dict) -> dict:
    """Apply cards fields the renderer understands; fix common Claude mistakes."""
    items = []
    for it in frame.get("items") or []:
        if not isinstance(it, dict) or it.get("t") != "cards":
            items.append(it)
            continue
        it = {**it}
        if it.get("active") == "all":
            it["active"] = None
        if it.get("scale") not in (None, 1, 1.0, "1"):
            try:
                s = float(it["scale"])
                if s > 0:
                    it["scale"] = round(s, 3)
            except (TypeError, ValueError):
                it.pop("scale", None)
        card_w = it.get("card_w") or it.get("w")
        if card_w is not None:
            try:
                it["card_w"] = int(card_w)
            except (TypeError, ValueError):
                pass
        cleaned = []
        for c in it.get("items") or []:
            if not isinstance(c, dict):
                cleaned.append(c)
                continue
            c = {**c}
            if c.get("fade") is False:
                c.pop("fade", None)
            cleaned.append(c)
        it["items"] = cleaned
        items.append(it)
    out_items = []
    for it in items:
        if not isinstance(it, dict):
            out_items.append(it)
            continue
        it = {**it}
        if it.get("scale") not in (None, 1, 1.0, "1"):
            try:
                s = float(it["scale"])
                if s > 0:
                    it["scale"] = round(s, 3)
                else:
                    it.pop("scale", None)
            except (TypeError, ValueError):
                it.pop("scale", None)
        out_items.append(it)
    return {**frame, "items": out_items}


def mf_path_item_index(mf_path: str | None) -> int | None:
    if not mf_path:
        return None
    path = mf_path.strip()
    m = re.fullmatch(r"items\.(\d+)", path) or re.fullmatch(r"els\.(\d+)", path)
    if not m:
        return None
    return int(m.group(1))


def merge_els_edit(before: dict, after: dict, item_index: int) -> dict:
    """Single-layer edit: swap one els[] slot (Varsity Hindi Elements)."""
    bi = [e for e in before.get("els") or [] if isinstance(e, dict)]
    ai = [e for e in after.get("els") or [] if isinstance(e, dict)]
    if item_index < 0 or item_index >= len(bi):
        return after
    replacement = None
    if item_index < len(ai) and ai[item_index] != bi[item_index]:
        replacement = ai[item_index]
    if replacement is None:
        for j, it in enumerate(ai):
            if j >= len(bi) or it != bi[j]:
                replacement = it
                break
    if replacement is None:
        return {**after, "els": bi}
    merged = list(bi)
    merged[item_index] = replacement
    return {**after, "els": merged}


def merge_item_edit(before: dict, after: dict, item_index: int) -> dict:
    """Single-layer edit: swap one items[] slot; drop appended duplicates from the model."""
    bi = [it for it in before.get("items") or [] if isinstance(it, dict)]
    ai = [it for it in after.get("items") or [] if isinstance(it, dict)]
    if item_index < 0 or item_index >= len(bi):
        return after
    replacement = None
    if item_index < len(ai) and ai[item_index] != bi[item_index]:
        replacement = ai[item_index]
    if replacement is None:
        for j, it in enumerate(ai):
            if j >= len(bi) or it != bi[j]:
                replacement = it
                break
    if replacement is None:
        return {**after, "items": bi}
    merged = list(bi)
    merged[item_index] = replacement
    old = bi[item_index]
    if replacement.get("t") in _SCENE or old.get("t") in _SCENE:
        out: list[dict] = []
        for i, it in enumerate(merged):
            if i == item_index:
                out.append(replacement)
                continue
            if it.get("t") in _SCENE and replacement.get("t") in _SCENE:
                if it.get("t") == replacement.get("t"):
                    continue
            out.append(it)
        merged = out
    return {**after, "items": merged}
