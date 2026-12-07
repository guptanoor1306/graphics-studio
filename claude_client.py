"""All Claude calls live here. Two jobs:
  1. storyboard(script, look)   -> {"storyboard": str, "spec": {...}}   (one call per video)
  2. edit_frame(frame, ask)     -> new frame JSON                         (one small call per edit)

Cost controls:
  - The theme's rules (SKILL.md + spec_format.md + example spec) go in a cached system block,
    so every call after the first in ~5 minutes pays a fraction for them.
  - Frame edits send only that frame's JSON, never the whole video.
  - Output is forced through a tool schema, so there's no prose to pay for or parse.
API key: ANTHROPIC_API_KEY in .env (loaded by app.py) or the environment.
"""
import sentence_case
import skill_config
import contextlib, json, os, pathlib, re, threading, time

from spec_enrich import enrich_spec

_ROOT = pathlib.Path(__file__).parent
# Cursor-style slugs → Anthropic API model IDs (Opus 5.5 default effort is already "medium")
_MODEL_ALIASES = {
    "claude-opus-5-5-medium": "claude-opus-5-5",
    "claude-sonnet-5-5-high": "claude-sonnet-5-5",
    "claude-haiku-5-5-medium": "claude-haiku-5-5",
}
# Models that reject tool_choice type "tool" / "any" (must use "auto")
_ADAPTIVE_TOOL_MODELS = (
    "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-sonnet-5",
    "claude-haiku-5-5", "claude-fable-5-1",
)


def resolve_model(name: str | None = None) -> str:
    raw = (name or os.environ.get("STUDIO_MODEL", "claude-opus-5-5")).strip()
    return _MODEL_ALIASES.get(raw, raw)


MODEL = resolve_model()
# Opus plans the video (script storyboards, storyboard-PDF batches). The smaller jobs on one frame or one picture
# (layout fixes after the check, frame edits, drawing/reviewing an asset) run on Sonnet: STUDIO_MODEL_LIGHT, or set it
# to the same as STUDIO_MODEL to put everything back on one model.
LIGHT_MODEL = resolve_model(os.environ.get("STUDIO_MODEL_LIGHT", "claude-sonnet-5-5"))
# Anthropic rejects high max_tokens on non-streaming calls; studio uses stream only server-side.
_MAX_TOKENS_NONSTREAM = 16384
# PDF batches: storyboard + several frames in one reply. Hand-written frames (ZO) are long, so allow more (streamed).
PDF_BATCH_MAX_TOKENS = int(os.environ.get("STUDIO_PDF_BATCH_MAX_TOKENS", "64000"))   # room for 10 frames a batch


class ReplyCutOff(RuntimeError):
    """Claude's reply reached max_tokens: the tool input is incomplete."""


class NoToolCall(RuntimeError):
    """Claude answered in text instead of calling the tool."""
# Storyboard + every frame's JSON (+ thinking) in one response; streamed, so a high cap is fine.
SB_MAX_TOKENS = int(os.environ.get("STUDIO_SB_MAX_TOKENS", "48000"))


def is_mf_theme(theme_dir: pathlib.Path) -> bool:
    return (theme_dir / "templates" / "render.js").is_file()


def is_reel_theme(theme_dir: pathlib.Path) -> bool:
    return theme_dir.name == "zero1-reel-graphics"


def is_zo_product_theme(theme_dir: pathlib.Path) -> bool:
    import theme_alias
    return theme_alias.base(theme_dir.name) == "zo-product-graphics"


def is_z1_hindi_theme(theme_dir: pathlib.Path) -> bool:
    return theme_dir.name == "zero1-hindi-graphics"


def is_hindi_charts_theme(theme_dir: pathlib.Path) -> bool:
    return theme_dir.name == "varsity-hindi-graphics"


def is_hindi_fa_theme(theme_dir: pathlib.Path) -> bool:
    return theme_dir.name == "varsity-hindi-fa-graphics"


GOLD_THEME = "zero1-gold-graphics"      # Zero1 · OG Gold


def is_gold_theme(theme_dir: pathlib.Path) -> bool:
    return theme_dir.name == GOLD_THEME


def is_hindi_theme(theme_dir: pathlib.Path) -> bool:
    return is_hindi_charts_theme(theme_dir) or is_hindi_fa_theme(theme_dir)


def theme_rules(theme_dir: pathlib.Path) -> str:
    """Skill rules + asset index + style guide so specs use kit buildings, people, etc."""
    parts = []
    if is_z1_hindi_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/storyboarding_method.md",
            "references/storyboard_rules.md",
            "references/gold/MOVES.md",
            "references/gold/v1_corpus.md",
            "references/gold/v2_corpus.md",
            "references/gold/v3_corpus.md",
            "references/spec_format.md",
            "references/frame_types.md",
            "references/style_guide.md",
            "references/finish_rules.md",
            "references/theme.md",
            "references/character_and_prompts.md",
            "references/plates_index.md",
            "examples/example_spec.json",
        )
    elif is_reel_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/studio_brief.md",
            "references/Reel_Graphics_Rules.md",
            "references/Moodboard_Inventory.md",
            "references/Zero1_Reel_Graphics_Template_Spec.md",
            "scenes/example_spec.json",
            "assets/INDEX.md",
        )
    elif is_zo_product_theme(theme_dir):
        # The team's ZO graphic maker skill, word for word: the only ZO instructions Claude gets.
        rels = ("SKILL.md",)
    elif is_mf_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/studio_brief.md",
            "references/style_guide.md",
            "references/gift_city_breakdown.md",
            "scenes/gift_city_spec.json",
            "assets/INDEX.md",
        )
    elif is_hindi_fa_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/m4_futures_patterns.md",
            "references/storyboard_rules.md",
            "references/assets.md",
            "examples/example_spec.json",
        )
    elif is_hindi_charts_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/studio_brief.md",
            "references/storyboard_rules.md",
            "scenes/example_spec.json",
            "assets/INDEX.md",
        )
    elif is_gold_theme(theme_dir):
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/storyboard_rules.md",
            "references/style_guide.md",
            "references/video_breakdowns.md",
            "examples/example_spec.json",
            "assets/INDEX.md",
        )
    else:
        rels = (
            "SKILL.md",
            "references/spec_format.md",
            "references/studio_brief.md",
            "references/app_storyboard_overrides.md",
            "scenes/example_spec.json",
            "assets/INDEX.md",
            "references/deep/style_guide.md",
        )
    for rel in rels:
        p = theme_dir / rel
        if p.exists():
            txt = p.read_text()
            if rel == "assets/INDEX.md":
                txt = skill_config.filter_index(theme_dir.name, txt)     # kit pictures switched off in Skill configuration
            parts.append(f"===== {rel} =====\n{txt}")
    extra = skill_config.prompt_extra(theme_dir.name)                    # pictures and house rules the team added
    if extra:
        parts.append(extra)
    return "\n\n".join(parts)


_ITEM_TYPES = [
    "title", "pill", "htab", "points", "num", "label", "text", "glass_table", "calc_table",
    "popup", "bars", "nlist", "cards", "person", "asset", "html", "callout", "hpill", "result_pill",
]
_FRAME_ITEM = {
    "type": "object",
    "properties": {"t": {"type": "string", "enum": _ITEM_TYPES}},
    "required": ["t"],
    "additionalProperties": True,
}
_FRAME = {
    "type": "object",
    "properties": {
        "id": {"type": "string"},
        "mode": {"type": "string", "enum": ["anchor", "fss"]},
        "items": {"type": "array", "items": _FRAME_ITEM, "minItems": 1},
        "person_left": {"type": "boolean"},
        "prop": {"type": "boolean"},
    },
    "required": ["id", "mode", "items"],
    "additionalProperties": True,
}
SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return the storyboard text and the full build spec for every graphic beat.",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string", "description": "SB Doc text, one line per beat, in the skill's format"},
            "spec": {
                "type": "object",
                "description": "spec.json with look and frames[]; each frame must have mode anchor|fss",
                "properties": {
                    "look": {"type": "object"},
                    "frames": {"type": "array", "items": _FRAME, "minItems": 1},
                },
                "required": ["look", "frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
ZO_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return the Product IP storyboard and spec.json: every frame hand-written as html (FSS or over the presenter).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string"},
            "spec": {
                "type": "object",
                "properties": {
                    "look": {"type": "object"},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "required": ["id", "html"],
                            "properties": {
                                "id": {"type": "string"},
                                "mode": {"type": "string", "enum": ["fss", "osa", "ost", "tos"]},
                                "html": {"type": "string"},
                                "decor": {},
                                "plate": {"type": "string"},
                            },
                            "additionalProperties": True,
                        },
                    },
                },
                "required": ["frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
GOLD_ITEM_TYPES = ("heading", "text", "slab", "wide", "pills", "chips", "source", "explained", "sticker", "social", "news",
                   "table", "dtable", "stats", "bars", "line", "tiles", "strategy", "chapter", "chroma", "dataframe",
                   "persons", "investors", "yt", "portrait", "row", "img", "html")
GOLD_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return the OG Gold storyboard and spec.json (frames with mode fss|osa|ost and items[] from spec_format.md).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string"},
            "spec": {
                "type": "object",
                "properties": {
                    "look": {"type": "object"},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {"type": "object", "required": ["id", "items"], "additionalProperties": True},
                    },
                },
                "required": ["frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}


def _gold_issues(spec: dict) -> list[str]:
    import json as _json
    plates = {}
    try:
        plates = _json.loads((pathlib.Path(__file__).parent / "themes" / GOLD_THEME / "assets" / "plates" / "plates.json").read_text())
    except Exception:
        pass
    issues: list[str] = []
    for f in (spec or {}).get("frames") or []:
        if not isinstance(f, dict):
            continue
        fid = f.get("id") or "?"
        mode = f.get("mode", "fss")
        if mode not in ("fss", "osa", "ost"):
            issues.append(f'Frame "{fid}": mode must be fss, osa or ost.')
        if mode in ("osa", "ost") and plates and (f.get("plate") or (spec.get("look") or {}).get("plate")) not in plates:
            issues.append(f'Frame "{fid}": plate must be one of {", ".join(sorted(plates))}.')
        items = f.get("items") or []
        if not items:
            issues.append(f'Frame "{fid}": add items[] (see spec_format.md).')
        for it in items:
            t = it.get("t") if isinstance(it, dict) else None
            if t not in GOLD_ITEM_TYPES:
                issues.append(f'Frame "{fid}": item type "{t}" is not in the kit — use one of spec_format.md\'s items.')
                break
    return issues


HI_FA_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return Varsity Hindi Elements storyboard and spec.json (frames with mode fss|osa|osa_center|blur|takeaways and els[]).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string"},
            "spec": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "cast": {"type": "object"},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "required": ["id", "mode", "els"],
                            "additionalProperties": True,
                        },
                    },
                },
                "required": ["frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
Z1H_FRAME_TYPES = (
    "scene", "chapter", "word", "stat", "timeline", "table", "idtag", "hangtags", "placards", "checklist", "sop",
    "news_wall", "article", "calc", "dots", "callouts", "compare", "hub", "flow", "pie", "vignette",
)
Z1H_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return the Zero1 Hindi storyboard (world bible + every beat in the team's VO/Cue format) and spec.json (gen prompts + frames).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string", "description": "SKILL.md Step 2 storyboard, in its format, including the rubric scores and flags"},
            "spec": {
                "type": "object",
                "properties": {
                    "episode": {"type": "string"},
                    "arjun": {"type": "string", "enum": ["city", "kerala", "andhra", "meghalaya"]},
                    "gen": {"type": "object", "description": "one entry per gen:<key> used in frames: {prompt, arjun?, expr?, cutout?, people?, aspect?, refs?}"},
                    "allow_words": {"type": "array", "items": {"type": "string"}},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "required": ["id", "type"],
                            "properties": {
                                "id": {"type": "string"},
                                "section": {"type": "string"},
                                "name": {"type": "string"},
                                "type": {"type": "string", "enum": list(Z1H_FRAME_TYPES)},
                            },
                            "additionalProperties": True,
                        },
                    },
                },
                "required": ["gen", "frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
HI_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return Varsity Hindi Charts storyboard and spec.json (frames with mode side|main|fss|blur|scene|takeaways).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string"},
            "spec": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "required": ["id", "mode"],
                            "additionalProperties": True,
                        },
                    },
                },
                "required": ["frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
MF_SB_TOOL = {
    "name": "submit_storyboard",
    "description": "Return the MF storyboard (SB Doc) and full spec.json (title, look string, frames with type).",
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {"type": "string"},
            "spec": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "look": {"type": "string", "description": "One-line visual brief for the video"},
                    "frames": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "required": ["id", "type"],
                            "additionalProperties": True,
                        },
                    },
                },
                "required": ["title", "look", "frames"],
            },
        },
        "required": ["storyboard", "spec"],
    },
}
GRAPHIC_BATCH_TOOL = {
    "name": "submit_graphic_batch",
    "description": (
        "From a human storyboard PDF: the NEXT small batch of renderable spec frames only (caller sets max count). "
        "Never return more frames than requested in one call. Skip footage, screen, and repeat beats."
    ),
    "input_schema": {
        "type": "object",
        "properties": {
            "storyboard": {
                "type": "string",
                "description": "Batch 1 only: full SB Doc from the PDF, one line per beat with skill tags.",
            },
            "frames": {
                "type": "array",
                "description": "The next frames. Empty array (with pdf_progress = done) when the PDF has no more graphics.",
                "items": {"type": "object", "additionalProperties": True},
            },
            "spec_meta": {
                "type": "object",
                "description": "Batch 1 only for MF/reel kits: title and one-line look string. Zero1 Hindi: every batch, gen prompts for the new gen:<key>s.",
                "properties": {
                    "title": {"type": "string"},
                    "look": {"type": "string"},
                    "gen": {"type": "object"},
                },
            },
            "pdf_progress": {
                "type": "string",
                "description": "Where this batch ended in the PDF (page or beat id).",
            },
        },
        "required": ["frames"],
    },
}
def _edit_zo_html_frame(theme_dir, frame, ask, ref_image, regenerate, storyboard_line):
    """A hand-written ZO frame (chat-skill mode) is edited as HTML with the same skill."""
    import base64
    tool = "submit_frame"
    msg = (f"Storyboard line for this frame: {storyboard_line or frame.get('vo') or '(none)'}\n\n"
           f"Current frame JSON (html = the markup inside #content):\n{json.dumps(frame, ensure_ascii=False)}\n\n")
    if regenerate:
        msg += "REGENERATE this frame: same beat, same words and numbers, a fresh design following SKILL.md.\n"
    else:
        msg += f"Change requested by the team member: {ask}\nKeep everything the request doesn't mention.\n"
    msg += ("Return the whole frame (id, mode, name, section, vo, html, decor, plate if over the presenter) via "
            "submit_frame, following SKILL.md.")
    if _tool_choice(tool)["type"] == "auto":
        msg += f"\n\nRespond only by calling the {tool} tool."
    content = msg
    if ref_image:
        media, raw = ref_image
        content = [{"type": "image", "source": {"type": "base64", "media_type": media,
                                                "data": base64.standard_b64encode(raw).decode()}},
                   {"type": "text", "text": msg + "\nThe attached image is a reference image (see SKILL.md)."}]
    return _frame_call("edit-zo", 8000, tool, model=LIGHT_MODEL, system=_system(theme_dir), tools=[FRAME_TOOL],
                       tool_choice=_tool_choice(tool), messages=[{"role": "user", "content": content}])


def _edit_z1_frame(theme_dir, frame, ask, ref_image, regenerate, storyboard_line, storyboard_full, gen_entries):
    """Zero1 Hindi frames are toy-world shots (type / bg plate / words / gen:<key> pictures), not the
    heading-and-points items of the other kits, so they get their own edit brief."""
    import base64
    tool = "submit_frame"
    head = (
        f"Storyboard line for this frame: {storyboard_line or '(none)'}\n"
        f"Storyboard context:\n{(storyboard_full or '')[:6000] or '(none)'}\n\n"
        f"Current frame JSON (Zero1 Hindi kit, same format as spec.frames[]):\n{json.dumps(frame, ensure_ascii=False)}\n\n"
        f"Pictures this frame uses now (spec.gen entries):\n{json.dumps(gen_entries, ensure_ascii=False)}\n\n"
    )
    if regenerate:
        msg = head + (
            "REGENERATE this frame for the same beat: keep its id, its VO moment and every on-screen word and number "
            "exactly. Make it a fresh, better shot in the kit's style (camera, set, Arjun's pose, layout), following "
            "the skill's frame types and positions.\n"
        )
    else:
        msg = head + f"Change requested by the team member: {ask}\nKeep everything the request doesn't mention.\n"
    msg += (
        "Rules:\n"
        "- Pictures: refer to them as \"gen:<key>\" exactly like the current frame. For every key the returned frame "
        "uses, put its full entry (prompt, and cutout / aspect if any) under frame.gen.<key>; reuse the current keys "
        "and improve their prompts rather than inventing new ones, and add a new key only if the shot needs a new "
        "picture. Prompts never contain words, numbers or ₹ amounts: text is a kit layer.\n"
        "- Text: each word or number appears once (don't repeat a word in both `text` and `sub`), stays inside the "
        "1920×1080 frame and doesn't sit on top of another text block or of Arjun's face.\n"
        "Return the whole frame via submit_frame only."
    )
    if _tool_choice(tool)["type"] == "auto":
        msg += f"\n\nRespond only by calling the {tool} tool."
    content = msg
    if ref_image:
        media, raw = ref_image
        content = [{"type": "image", "source": {"type": "base64", "media_type": media,
                                                "data": base64.standard_b64encode(raw).decode()}},
                   {"type": "text", "text": msg + "\nThe attached image is a reference for this shot: match what it "
                                                  "shows, in the kit's own look (redraw it, never paste it)."}]
    return _frame_call("edit-z1", 8000, tool, model=LIGHT_MODEL, system=_system(theme_dir), tools=[FRAME_TOOL],
                       tool_choice=_tool_choice(tool), messages=[{"role": "user", "content": content}])


FRAME_TOOL = {
    "name": "submit_frame",
    "description": "Return the edited frame object (same id unless asked to rename).",
    "input_schema": {"type": "object", "properties": {"frame": {"type": "object"}}, "required": ["frame"]},
}

_ROLE = (
    "You are the graphics designer described in the skill below. You are running inside a web app, "
    "not a chat: ignore the skill's setup, build, QA and delivery steps (the app renders frames). "
    "Only decide beats and write the spec. Follow the design rules strictly. "
    "Follow references/app_storyboard_overrides.md for beat tagging (OST/OSA/FSS) and frame count — it overrides the skill density shortcut. "
    "Topic prop: at most one corner prop per video (first entry in look.props); corner props are not scene illustrations. "
    "Every OSA/FSS storyboard line must appear in spec with matching assets from INDEX (grep by beat meaning). "
    "Hero title frames are title-only (no asset/person). htab+points/text beats need explicit `asset`/`person`/`glass_table`/`calc_table` as in example_spec.json."
)


_SETTINGS = _ROOT / "data" / "settings.json"
_DOTENV = _ROOT / ".env"


def _dotenv_api_key() -> str | None:
    if not _DOTENV.exists():
        return None
    for line in _DOTENV.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        if k.strip() == "ANTHROPIC_API_KEY":
            v = v.strip().strip('"').strip("'")
            return v or None
    return None


def api_key() -> str | None:
    k = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if k:
        return k
    if _SETTINGS.exists():
        try:
            k = json.loads(_SETTINGS.read_text()).get("anthropic_api_key", "").strip()
            if k:
                return k
        except (json.JSONDecodeError, OSError):
            pass
    return None


def set_api_key(key: str) -> None:
    _SETTINGS.parent.mkdir(exist_ok=True)
    _SETTINGS.write_text(json.dumps({"anthropic_api_key": key.strip()}))


def clear_saved_api_key() -> None:
    if _SETTINGS.exists():
        _SETTINGS.unlink()


def key_status() -> dict:
    k = api_key()
    if not k:
        return {"configured": False, "source": None, "hint": None}
    dot = _dotenv_api_key()
    if dot and k == dot:
        return {"configured": True, "source": "dotenv", "hint": _hint(k)}
    if os.environ.get("ANTHROPIC_API_KEY", "").strip() == k:
        return {"configured": True, "source": "env", "hint": _hint(k)}
    return {"configured": True, "source": "saved", "hint": _hint(k)}


def _hint(k: str) -> str:
    if len(k) <= 12:
        return "••••"
    return k[:7] + "…" + k[-4:]


def _client():
    k = api_key()
    if not k:
        raise RuntimeError(
            "No Anthropic API key. Set ANTHROPIC_API_KEY in .env or save one in the sidebar."
        )
    import anthropic
    return anthropic.Anthropic(api_key=k)


_MF_ROLE = (
    "You are the Varsity Mutual Fund IP graphics designer in the skill below. You run inside a web app, not a chat: "
    "ignore local setup/build/zip delivery steps — only return storyboard + spec via submit_storyboard. "
    "Follow SKILL.md beat rules and references/spec_format.md. Use assets/INDEX.md paths. "
    "Types footage, screen, repeat are storyboard-only; all other graphic beats need full frame JSON. "
    "Keyword pills use purple gradient #5b55e6 with white text — never green pill backgrounds or inline green on .pill."
)

_REEL_ROLE = (
    "You are the Zero1 reel graphics designer in the skill below. You run inside Graphics Studio (web app), not a chat: "
    "ignore Figma fetch limits, zip delivery, and local render.py — only return storyboard + spec via submit_storyboard. "
    "Follow SKILL.md hard rules and references/spec_format.md. Canvas is 1080×1920; centre all content in the safe zone. "
    "One theme per reel; never Theme 2 Light Pop. Types footage, screen, repeat are storyboard-only. "
    "Every FSS/OST/anchor beat needs a renderable frame (type fss, html, ost, or anchor) with complete html."
)

_GOLD_ROLE = (
    "You are the Zero1 · OG Gold graphics designer in the skill below (Zero1 by Zerodha's Gold IP: gold, silver, markets, "
    "macro and investor-psychology videos with a presenter). You run inside Graphics Studio (web app), not a chat: ignore "
    "setup, the CLI build, QA sheets and zip steps; the app renders every frame with the kit's build.py and gold.css. "
    "Return storyboard + spec via submit_storyboard. Canvas 1920x1080. Frames: mode fss (full-screen slide on bg dark | "
    "black | ink | cream | pale | white | chroma, decor presets in the corners) or osa / ost over a presenter plate from "
    "assets/plates/plates.json. Every frame has items[] whose t is one of the kit's items in references/spec_format.md "
    "(heading, text, slab, wide, pills, chips, source, explained, sticker, social, news, table, dtable, stats, bars, line, "
    "tiles, strategy, chapter, chroma, dataframe, persons, investors, yt, portrait, row, img, html). Assets by bare name "
    "from assets/INDEX.md. Footage, B-roll and screen captures are storyboard rows only, never frames. Copy numbers "
    "exactly, Indian grouping, no \"~\"; a Source pill whenever a number comes from outside."
)


_HI_FA_ROLE = (
    "You are the Varsity Hindi Elements graphics designer (Fundamental Analysis, Futures, and story-driven FA IP) in the skill below. "
    "You run inside Graphics Studio (web app), not a chat: ignore local CLI build, zip delivery, and contact-sheet steps — only return storyboard + spec via submit_storyboard. "
    "Follow SKILL.md, references/spec_format.md, references/storyboard_rules.md, and examples/example_spec.json patterns. "
    "Canvas 1920×1080. Frame modes: fss, osa, osa_center, blur, takeaways — each frame uses els[] with type (char, card, header, prop, osa, …), not Charts items[]. "
    "Footage, screen, and repeat beats are storyboard-only; every graphic beat needs a renderable frame. "
    "On-screen text is English; cast uses six team characters (c1–c6). Company logos via logo elements."
)

_HI_ROLE = (
    "You are the Varsity Hindi Charts graphics designer (Technical Analysis IP) in the skill below. You run inside Graphics Studio (web app), not a chat: "
    "ignore local CLI build, zip delivery, and contact-sheet steps — only return storyboard + spec via submit_storyboard. "
    "Follow SKILL.md, references/spec_format.md, references/storyboard_rules.md, and scenes/example_spec.json patterns. "
    "Canvas 1920×1080. Frame modes: side, main, fss, blur, scene, takeaways — NOT English anchor/FSS. "
    "Footage, screen, and repeat beats are storyboard-only; every graphic beat needs a renderable frame with kit items (kite, diagram, roto, table, …). "
    "Use props/ and plates/ paths from assets/INDEX.md. Green/red only on candle and bar bodies."
)

_ZO_ROLE = (
    "Follow the skill below exactly; it is the only design guide. You run inside Graphics Studio, which does the skill's "
    "setup, rendering, export and delivery for you, so skip those steps and return your work via submit_storyboard: "
    "the storyboard text, and spec.frames where each frame is {id, mode, name, section, vo, html, decor, plate}. "
    "html = the markup the skill puts inside #content (what you'd pass to fss()/ov()); decor = the zoDecor options object; "
    "mode = fss, or ost/osa/tos over the presenter with plate = m2_right, m2_left or m2_centre (the app adds the plate "
    "image and the skill's shade for it). The app renders each frame with the skill's zo.css, extra.css and decor.js."
)


_Z1H_ROLE = (
    "You are the Zero1 Hindi IP storyboard artist and graphics designer in the skill below (faceless, 100% graphics, "
    "Hinglish VO, wooden-toy Arjun in a stop-motion paper-craft diorama world: matte textured paper, earthy muted colours, accents only in BLUE #447599, RED #A4403B, YELLOW #D7A742). You run inside Graphics Studio "
    "(web app), not a chat: ignore setup, CLI build, gen_images.py, packaging and zip steps; the app renders the frames, "
    "generates every gen: plate with an image model from spec.gen, and reviews the renders. Return storyboard + spec via "
    "submit_storyboard. Do SKILL.md Step 2 fully (inventory, world bible, beats, move ladder, continuity chain, "
    "self-critique, production plan) in the team's cue voice from the gold corpora, then Step 3: one spec.json in "
    "references/spec_format.md with every frame type from the kit. Canvas 1920x1080. Every VO second sits on a frame. "
    "Reuse past plates (asset:plates/<file> from plates_index.md) and kit assets first; every other picture is "
    "gen:<key> with a plain-English prompt in spec.gen (arjun, expr, cutout, people, aspect, refs as in spec_format.md). "
    "Regional sets are always new gen: keys. Generated images carry no text: all words are kit layers. "
    "On screen: English + Roman Hinglish, never Devanagari, Indian number grouping."
)


def _system(theme_dir, ttl: str | None = None):
    if is_z1_hindi_theme(theme_dir):
        role = _Z1H_ROLE
    elif is_reel_theme(theme_dir):
        role = _REEL_ROLE
    elif is_zo_product_theme(theme_dir):
        role = _ZO_ROLE
    elif is_gold_theme(theme_dir):
        role = _GOLD_ROLE
    elif is_hindi_fa_theme(theme_dir):
        role = _HI_FA_ROLE
    elif is_hindi_charts_theme(theme_dir):
        role = _HI_ROLE
    elif is_mf_theme(theme_dir):
        role = _MF_ROLE
    else:
        role = _ROLE
    role += ("\n\nTEXT CASE (every kit, every frame): write all on-screen text in sentence case: capitalise only the first "
             "word and real names or acronyms (\"3 key terms in debt funds\", \"Key limitations of GIFT City funds\"), "
             "never Title Case, even where a reference or example shows Title Case.")
    return [{"type": "text", "text": role},
            {"type": "text", "text": theme_rules(theme_dir), "cache_control": {"type": "ephemeral", "ttl": ttl} if ttl else {"type": "ephemeral"}}]


def _tool_choice(tool_name: str) -> dict:
    if MODEL in _ADAPTIVE_TOOL_MODELS or MODEL.startswith(("claude-opus-5", "claude-sonnet-5", "claude-haiku-5")):
        return {"type": "auto"}
    return {"type": "tool", "name": tool_name}


def _frame_out(inp) -> dict:
    """The edited frame from a submit_frame reply. Models sometimes send the frame as a JSON string, or the frame's
    fields without the "frame" wrapper; both are accepted. Anything else is a clear error, never a crash later."""
    fr = inp.get("frame") if isinstance(inp, dict) and "frame" in inp else inp
    if isinstance(fr, str):
        s = fr.strip()
        if s.startswith("```"):
            s = s.strip("`").split("\n", 1)[-1]
        try:
            fr = json.loads(s)
        except ValueError:
            raise ValueError("Claude sent back a frame that could not be read. Try again.")
    if isinstance(fr, dict) and isinstance(fr.get("frame"), (dict, str)) and "id" not in fr:
        return _frame_out(fr)
    if not isinstance(fr, dict) or not fr:
        raise ValueError("Claude sent back no frame. Try again.")
    return fr


def _frame_call(label: str, max_tokens: int, tool: str, **kw) -> dict:
    """One frame edit. A reply that ran out of room (a big frame redrawn from a reference picture: the frame came back
    cut off, i.e. empty), or that skipped the tool, is asked once more with much more room before giving up."""
    r = _messages_create(label=label, max_tokens=max_tokens, **kw)
    try:
        if getattr(r, "stop_reason", "") == "max_tokens":
            raise ValueError("cut off")
        return _frame_out(_tool_input(r, tool))
    except (ValueError, NoToolCall) as e:
        print(f"{label}: {e} (stop_reason={getattr(r, 'stop_reason', '')}, max_tokens={max_tokens}): asking again with more room", flush=True)
    r = _messages_create(label=label + "-again", max_tokens=max(20000, 2 * max_tokens), **kw)
    if getattr(r, "stop_reason", "") == "max_tokens":
        raise ValueError("This frame is too big to change in one go. Try a smaller change, or change one part at a time.")
    return _frame_out(_tool_input(r, tool))


def _tool_input(response, tool_name: str) -> dict:
    for block in response.content:
        if block.type == "tool_use" and block.name == tool_name:
            return block.input
    raise NoToolCall(f"Claude did not call {tool_name} (stop_reason={response.stop_reason}). Try again.")


def _thinking_kwargs() -> dict:
    """Adaptive thinking for the heavy calls (storyboard, critique fixes).

    STUDIO_THINKING=off disables it; STUDIO_EFFORT=low|medium|high|xhigh|max sets output_config.effort.
    Thinking needs tool_choice auto, so models that still force a tool get none.
    """
    if os.environ.get("STUDIO_THINKING", "adaptive").strip().lower() in ("off", "0", "false", "none"):
        return {}
    if _tool_choice("x")["type"] != "auto":
        return {}
    kw: dict = {"thinking": {"type": "adaptive"}}
    effort = os.environ.get("STUDIO_EFFORT", "").strip().lower()
    if effort:
        kw["output_config"] = {"effort": effort}
    return kw


_PARTIAL = threading.local()


@contextlib.contextmanager
def partial_hook(fn):
    """While active (this thread only), the storyboard call hands fn(snapshot) the tool input parsed so far, about
    once a second, so the app can show frames while Claude is still writing. Same call, same prompt, same output."""
    _PARTIAL.fn = fn
    try:
        yield
    finally:
        _PARTIAL.fn = None


# $ per million tokens: (input, 5-minute cache write, 1-hour cache write, cache read, output). platform.claude.com/pricing
PRICES = {
    "claude-opus-5-5": (4.0, 5.0, 8.0, 0.20, 20.0),
    "claude-sonnet-5-5": (2.0, 2.5, 4.0, 0.10, 10.0),
    "claude-opus-4-6": (5.0, 6.25, 10.0, 0.50, 25.0),
    "claude-sonnet-4-6": (3.0, 3.75, 6.0, 0.30, 15.0),
    "claude-haiku-5-5": (1.0, 1.25, 2.0, 0.05, 5.0),
}


def price_of(model: str) -> tuple:
    m = str(model or "")
    for k, v in PRICES.items():
        if m.startswith(k):
            return v
    return PRICES["claude-opus-5-5"] if "opus" in m else PRICES["claude-sonnet-5-5"]


def cost_usd(model: str, u: dict) -> float:
    """What one call cost, from its token counts."""
    pi, pw5, pw1, pr, po = price_of(model)
    w1 = int(u.get("cache_write_1h") or 0)
    w5 = max(0, int(u.get("cache_write") or 0) - w1)
    return (int(u.get("input") or 0) * pi + w5 * pw5 + w1 * pw1 + int(u.get("cache_read") or 0) * pr
            + int(u.get("output") or 0) * po) / 1e6


USAGE_SINK = None   # app.py sets this: called with (label, model, usage dict) after every call, to keep the cost record
SETTING = None      # app.py sets this: SETTING(key) -> str | None, settings changed in the page (Cost window)


def _log_usage(label: str, model: str, r, secs: float | None = None) -> None:
    """One line per Claude call in the server log (job, model, tokens incl. cache, $), and one row in the cost record."""
    u = getattr(r, "usage", None)
    if u is None:
        return
    g = lambda k: int(getattr(u, k, 0) or 0)
    cc = getattr(u, "cache_creation", None)
    w1 = int(getattr(cc, "ephemeral_1h_input_tokens", 0) or 0) if cc is not None else 0
    d = {"input": g("input_tokens"), "cache_read": g("cache_read_input_tokens"), "cache_write": g("cache_creation_input_tokens"),
         "cache_write_1h": w1, "output": g("output_tokens")}
    print(f"claude usage {label or '?'} {model}: in={d['input']} cache_read={d['cache_read']} "
          f"cache_write={d['cache_write']} out={d['output']} ≈${cost_usd(model, d):.3f}"
          + (f" {secs:.1f}s" if secs is not None else ""), flush=True)   # how long the call took, to find what makes a job slow
    if USAGE_SINK:
        try:
            USAGE_SINK(label or "?", model, d)
        except Exception as e:   # the record never stops a job
            print(f"usage record skipped: {e}")


def _messages_create(*, think: bool = False, on_partial=None, model: str | None = None, label: str = "", **kwargs):
    """One Messages call. think=True adds adaptive thinking; large budgets stream (SDK requires it).
    on_partial(snapshot) receives the tool input as it is written (streamed calls only)."""
    client = _client()
    use = model or MODEL
    extra = _thinking_kwargs() if think else {}

    t0 = time.time()

    def _go(kw: dict):
        kw = {**kw, "max_tokens": int(kw.get("max_tokens") or _MAX_TOKENS_NONSTREAM)}

        def _via_stream():
            with client.messages.stream(model=use, **kw) as s:
                if on_partial:
                    last = 0.0
                    for ev in s:
                        if getattr(ev, "type", "") == "input_json" and time.time() - last > 1.0:
                            last = time.time()
                            snap = getattr(ev, "snapshot", None)
                            if isinstance(snap, dict):
                                try:
                                    on_partial(snap)
                                except Exception as e:  # a preview problem never stops the storyboard
                                    print(f"partial preview skipped: {e}")
                fm = s.get_final_message()
                _log_usage(label, use, fm, time.time() - t0)
                return fm

        if on_partial or kw["max_tokens"] > _MAX_TOKENS_NONSTREAM:
            return _via_stream()
        try:
            r = client.messages.create(model=use, **kw)
            _log_usage(label, use, r, time.time() - t0)
            return r
        except Exception as exc:
            err = str(exc).lower()
            if "stream" in err and ("required" in err or "streaming" in err):
                return _via_stream()
            raise

    if not extra:
        return _go(kwargs)
    try:
        return _go({**kwargs, **extra})
    except Exception as e:  # older model / SDK without thinking or effort: run plain
        msg = str(e).lower()
        if any(k in msg for k in ("thinking", "output_config", "effort", "unexpected keyword")):
            return _go(kwargs)
        raise


def _style_image_blocks(theme_dir: pathlib.Path) -> list[dict]:
    """The kit's style_at_a_glance image (what the chat skill looks at first), cached with the prompt."""
    import base64

    p = theme_dir / "references" / "style_at_a_glance.jpg"
    if not p.is_file() or os.environ.get("STUDIO_STYLE_IMAGE", "1") == "0":
        return []
    return [
        {
            "type": "image",
            "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.standard_b64encode(p.read_bytes()).decode()},
            "cache_control": {"type": "ephemeral"},
        },
        {"type": "text", "text": "Above: references/style_at_a_glance.jpg — the house style every frame must match."},
    ]


_VISUAL_TYPES = frozenset({
    "asset", "person", "glass_table", "calc_table", "bars", "nlist", "cards", "popup", "bars", "html",
})
_TEXT_ONLY = frozenset({"title", "htab", "text", "points", "label", "num", "pill"})


def _merge_user_look(spec: dict, look: dict) -> dict:
    spec = spec or {}
    spec.setdefault("look", {})
    spec["look"] = {**spec["look"], **look}
    if look.get("props"):
        spec["look"]["props"] = look["props"]
        spec["look"].pop("prop", None)
    return spec


def _storyboard_line_for_frame(storyboard: str, fid: str) -> str:
    for line in (storyboard or "").splitlines():
        if f"→ {fid}" in line or line.rstrip().endswith(f"→ {fid}"):
            return line
    return ""


def _format_ts(seconds: float) -> str:
    s = max(0, int(seconds))
    return f"{s // 60}:{s % 60:02d}"


def episode_transcript_prompt_block(transcript: dict | None) -> str:
    """Text block for Claude: VO timing from uploaded episode audio."""
    if not transcript or not isinstance(transcript, dict):
        return ""
    segments = transcript.get("segments") or []
    lines: list[str] = []
    for seg in segments[:400]:
        if not isinstance(seg, dict):
            continue
        t = (seg.get("text") or "").strip()
        if not t:
            continue
        start = float(seg.get("start") or 0)
        end = float(seg.get("end") or start)
        lines.append(f"[{_format_ts(start)}–{_format_ts(end)}] {t}")
    if not lines:
        plain = (transcript.get("text") or "").strip()
        if not plain:
            return ""
        body = plain[:12000]
    else:
        body = "\n".join(lines)
    return (
        "\n\nVO TRANSCRIPT (from uploaded episode audio — use as authoritative timing; "
        "storyboard ~timestamps and graphic frame ids m.ss / m.ss_b should align to these beats. "
        "Pasted SCRIPT is for exact numbers and spelling; when wording differs slightly, keep script numbers "
        "but prefer transcript times):\n"
        f"{body}\n"
    )


_SOURCE_ORDER = (
    "ORDER OF AUTHORITY when sources overlap: (1) this storyboard PDF decides which graphics exist, their order "
    "and what each shows. (2) The voice-over transcript, when given, sets each frame's timing: find where the VO "
    "says each storyboard beat and use that time for the frame id. (3) The pasted script comes last: use it only "
    "for exact numbers, names and spelling the PDF and transcript don't give. Never add, drop, merge or reorder "
    "frames because of the script.\n"
)


def _inject_transcript(msg: str, transcript: dict | None) -> str:
    block = episode_transcript_prompt_block(transcript)
    if not block:
        return msg
    if "\nSCRIPT:\n" in msg:
        return msg.replace("\nSCRIPT:\n", block + "\nSCRIPT:\n", 1)
    return msg + block


_ZO_ITEM_TYPES = frozenset({
    "heading", "compare", "hub2", "hub_fan", "cards", "positions", "chart", "bars", "formula",
    "status", "phone", "week", "exchange", "notepad", "objstat", "calendar", "note",
    "kite_watchlist", "kite_depth", "kite_chart", "auction", "text", "img", "pillv", "row", "html",
    "lower", "punch", "bignum", "side_list", "scroll_list", "objcards", "ticket", "mini_table", "ladder",
})
_ZO_ANCHOR_MODES = frozenset({"osa", "ost", "tos"})


def _z1h_issues(spec: dict) -> list[str]:
    issues: list[str] = []
    frames = (spec or {}).get("frames") or []
    gen = (spec or {}).get("gen") or {}
    seen: set = set()
    for f in frames:
        if not isinstance(f, dict):
            continue
        fid = f.get("id") or "?"
        if fid in seen:
            issues.append(f'Frame "{fid}": duplicate id — states of one set use _b, _c.')
        seen.add(fid)
        if f.get("type", "scene") not in Z1H_FRAME_TYPES:
            issues.append(f'Frame "{fid}": unknown type "{f.get("type")}" — see spec_format.md.')
        blob = json.dumps(f, ensure_ascii=False)
        for k in sorted(set(re.findall(r'"gen:([A-Za-z0-9_.-]+)"', blob))):
            if not (isinstance(gen.get(k), dict) and gen[k].get("prompt")):
                issues.append(f'Frame "{fid}": gen:{k} has no prompt in spec.gen — add one (plain English, no text in the image).')
        if re.search(r"[\u0900-\u097F]", blob):
            issues.append(f'Frame "{fid}": Devanagari on screen — use English / Roman Hinglish.')
        if f.get("type") == "scene" and not f.get("layers") and not f.get("under") and f.get("bg") in (None, "sky", "paper", "desk"):
            issues.append(f'Frame "{fid}": empty scene — give it a plate (asset:plates/…, gen:…) or layers.')
    chapters = [f for f in frames if isinstance(f, dict) and f.get("type") == "chapter"]
    sops = [f for f in frames if isinstance(f, dict) and f.get("type") == "sop"]
    if sops and chapters and len(sops[-1].get("items") or []) != len(chapters):
        issues.append(f"SOP lists {len(sops[-1].get('items') or [])} questions but there are {len(chapters)} chapter frames.")
    return issues


# MF kit: pictures (TODO:<asset> → generated image) are objects only. A chart drawn inside a picture comes out in a
# random font with made-up axes; the kit draws charts, numbers and words as html in Inter.
MF_PICTURE_RULE = (
    "- Charts, graphs, bar/column/pie charts, axes, numbers, ₹/Rs amounts, percentages and any words are NEVER inside "
    "a picture. Build every chart as an `html` frame (or the `html` block of a scene) with plain divs and the house "
    "classes, all text in Inter, values copied exactly. A \"TODO:<what>\" asset is a single object only (a vault, a "
    "coin stack, a phone) — never a chart, graph, table, screenshot or anything with numbers or words in it.\n"
)
_DATAVIZ_RE = re.compile(
    r"\b(charts?|graphs?|histogram|infographic|axis|axes|pie|donut|doughnut|bar ?charts?|column ?charts?|"
    r"line ?graphs?|plotted|y-axis|x-axis)\b|%|₹\s?\d|\brs\.?\s?\d", re.I)


def mf_picture_issues(spec: dict) -> list[str]:
    issues: list[str] = []
    for f in (spec or {}).get("frames") or []:
        if not isinstance(f, dict):
            continue
        blob = json.dumps(f, ensure_ascii=False)
        bad = [d for d in re.findall(r'"TODO:\s*([^"]+)"', blob) if _DATAVIZ_RE.search(d)]
        if bad:
            issues.append(
                f'Frame "{f.get("id") or "?"}": the picture "TODO:{bad[0][:80]}" is a chart / has numbers — rebuild '
                "this frame as type html: the chart drawn with divs (bars, labels, values) in the house classes, all "
                "text Inter, exact numbers; keep the pill/title. No TODO picture for it.")
    return issues


def spec_quality_issues(spec: dict, storyboard: str = "", *, theme: str = "", storyboard_led: bool = False) -> list[str]:
    """storyboard_led: frames come from the team's storyboard PDF, which already decides anchor vs full screen,
    so the mix checks (too many anchor frames, need more full-screen) don't apply."""
    import theme_alias
    theme = theme_alias.base(theme)

    if theme == "zero1-hindi-graphics":
        return _z1h_issues(spec)
    if theme == "varsity-mf-graphics":
        return mf_picture_issues(spec)
    if theme == GOLD_THEME:
        return _gold_issues(spec)
    if theme == "varsity-hindi-fa-graphics":
        issues: list[str] = []
        _fa_modes = {"fss", "osa", "osa_center", "blur", "takeaways"}
        for f in (spec or {}).get("frames") or []:
            if not isinstance(f, dict):
                continue
            fid = f.get("id") or "?"
            mode = f.get("mode")
            if mode not in _fa_modes:
                issues.append(f'Frame "{fid}": mode must be fss|osa|osa_center|blur|takeaways.')
            if not (f.get("els") or []):
                issues.append(f'Frame "{fid}": add els[] (see spec_format.md).')
        return issues
    if theme == "varsity-hindi-graphics":
        issues: list[str] = []
        for f in (spec or {}).get("frames") or []:
            if not isinstance(f, dict):
                continue
            fid = f.get("id") or "?"
            mode = f.get("mode")
            if mode not in {"side", "main", "fss", "blur", "scene", "takeaways"}:
                issues.append(f'Frame "{fid}": mode must be side|main|fss|blur|scene|takeaways.')
            if mode == "takeaways":
                if not f.get("items"):
                    issues.append(f'Frame "{fid}": takeaways mode needs items[] strings.')
            elif not (f.get("items") or f.get("extras")):
                issues.append(f'Frame "{fid}": add items[] (or extras[] for takeaways).')
        return issues
    if theme == "zo-product-graphics":
        issues: list[str] = []
        frames = (spec or {}).get("frames") or []
        for f in frames:
            if not isinstance(f, dict):
                continue
            fid = f.get("id") or "?"
            mode = str(f.get("mode") or "fss").strip().lower()
            if mode not in ({"fss"} | _ZO_ANCHOR_MODES):
                issues.append(f'Frame "{fid}": mode must be fss, osa, ost, or tos (not "{mode}").')
            items = f.get("items") or []
            if isinstance(f.get("html"), str) and f["html"].strip():
                continue                      # hand-written frame (chat-skill mode): checked when rendered
            if mode == "fss" and not items:
                issues.append(f'Frame "{fid}": write the frame as html (SKILL.md).')
            if mode in _ZO_ANCHOR_MODES:
                if mode == "tos" and not f.get("title") and not items:
                    issues.append(f'Frame "{fid}": TOS frame needs title and/or anchor items[].')
                elif mode != "tos" and not items:
                    issues.append(f'Frame "{fid}": anchor frame needs at least one items[] entry.')
                plate = f.get("plate") or (spec.get("look") or {}).get("plate") if isinstance(spec.get("look"), dict) else None
                from mf_studio import ZO_PLATE_KEYS, _ZO_SIDE_PANEL_TYPES

                if plate and plate not in ZO_PLATE_KEYS and plate not in ("default", ""):
                    issues.append(f'Frame "{fid}": unknown plate {plate!r} — use keys from anchor_plates.md.')
                if len(items) > 2 and not ({it.get("t") for it in items} & _ZO_SIDE_PANEL_TYPES):
                    issues.append(
                        f'Frame "{fid}": too many stacked anchor items — use one lower/punch OR move list to side_list/scroll_list on m1_close_left.'
                    )
            for it in items:
                if isinstance(it, dict) and it.get("t") and it["t"] not in _ZO_ITEM_TYPES:
                    issues.append(f'Frame "{fid}": unknown item type "{it["t"]}" — see spec_format.md.')
        if len(frames) >= 2 and not any(
            isinstance(f, dict) and ((f.get("items") or []) or (f.get("mode") == "tos" and f.get("title")))
            for f in frames
        ):
            issues.append("No renderable items in spec.frames.")
        return issues
    frames = (spec or {}).get("frames") or []
    if frames and isinstance(frames[0], dict) and "type" in frames[0] and "mode" not in frames[0]:
        return []
    issues: list[str] = []
    fss_n = 0
    sb = storyboard or ""
    for f in frames:
        mode = f.get("mode") or "anchor"
        if mode == "fss":
            fss_n += 1
        items = f.get("items") or []
        types = {it.get("t") for it in items if isinstance(it, dict)}
        has_visual = bool(types & _VISUAL_TYPES)
        textish = types <= _TEXT_ONLY or not types
        if mode == "fss" and not has_visual:
            issues.append(
                f'Frame "{f.get("id")}": mode fss requires calc_table, glass_table, bars, nlist, cards, or asset/person — not text only.'
            )
        content_types = types & {"htab", "points", "text", "num", "label", "pill"}
        if mode == "anchor" and not has_visual and content_types and "title" not in types:
            issues.append(
                f'Frame "{f.get("id")}": add OSA asset/person or glass_table (see example_spec 1.12, 11.05).'
            )
        sb_line = _storyboard_line_for_frame(sb, f.get("id") or "")
        if sb_line and re.search(r"\bOSA\b", sb_line, re.I) and not has_visual:
            issues.append(f'Frame "{f.get("id")}": storyboard says OSA but spec has no asset/person/table visual.')
        if sb_line and re.search(r"\bFSS\b", sb_line, re.I) and mode != "fss":
            issues.append(f'Frame "{f.get("id")}": storyboard says FSS but mode is not fss.')
    if storyboard_led:
        return issues
    if len(frames) >= 2 and fss_n == 0:
        issues.append(
            "No mode:fss frames. Add full-screen (mode:fss) frames for tables, charts, comparisons, or long lists."
        )
    non_title = [
        f for f in frames
        if isinstance(f, dict)
        and not ({it.get("t") for it in f.get("items") or [] if isinstance(it, dict)} <= {"title", "pill", "hpill"})
    ]
    anchor_person = sum(
        1
        for f in non_title
        if (f.get("mode") or "anchor") != "fss"
        and any(isinstance(it, dict) and it.get("t") in ("asset", "person") for it in f.get("items") or [])
    )
    if len(non_title) >= 3 and anchor_person > max(2, int(len(non_title) * 0.55)):
        issues.append(
            "Too many similar anchor+illustration frames. Convert explanation beats to mode:fss (calc_table, nlist, bars, cards) — not anchor+person every time."
        )
    need_fss = max(1, len(non_title) // 3)
    if len(non_title) >= 3 and fss_n < need_fss:
        issues.append(
            f"Need at least {need_fss} mode:fss frames for full-screen variety (see app_storyboard_overrides graphics mix)."
        )
    return issues


def _graphics_mix_rules(look: dict) -> str:
    mix = (look.get("graphics_mix") or "balanced").strip()
    if mix == "fss_heavy":
        return (
            "Graphics mix FSS-HEAVY: at least half of non-title frames must be mode:fss. "
            "At most 2 anchor OSA frames in the entire video. No repeated anchor-right person pattern.\n"
        )
    if mix == "minimal_anchor":
        return (
            "Graphics mix MINIMAL ANCHOR: at most 2 anchor OSA frames total; other beats are FSS or title-only OST.\n"
        )
    return (
        "Graphics mix BALANCED: at least one third of non-title frames mode:fss; "
        "do not default every beat to anchor+person on the right.\n"
    )


def _load_ref_images(theme_dir: pathlib.Path, rel_paths: list[str]) -> list[tuple[str, bytes]]:
    import mimetypes

    out: list[tuple[str, bytes]] = []
    for rel in rel_paths[:10]:
        p = theme_dir / "assets" / rel
        if not p.is_file():
            continue
        raw = p.read_bytes()
        mt = mimetypes.guess_type(p.name)[0] or "image/png"
        if mt not in ("image/png", "image/jpeg", "image/webp", "image/gif"):
            mt = "image/png"
        out.append((mt, raw))
    return out


def _call_storyboard(
    theme_dir,
    msg: str,
    ref_images: list[tuple[str, bytes]] | None = None,
    *,
    sb_tool: dict | None = None,
) -> dict:
    import base64

    tool_schema = sb_tool or SB_TOOL
    tool = tool_schema["name"]
    if _tool_choice(tool)["type"] == "auto":
        msg += f"\n\nRespond only by calling the {tool} tool with the full storyboard and spec."
    content: list[dict] = _style_image_blocks(theme_dir)
    if ref_images:
        for media, raw in ref_images:
            content.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": media,
                        "data": base64.standard_b64encode(raw).decode(),
                    },
                }
            )
    if sb_split_on(theme_dir):
        try:
            return _storyboard_split(theme_dir, content, msg, tool_schema)
        except Exception as e:   # anything odd in the two-pass route: make it the usual way
            print(f"storyboard split fell back to one Opus call: {e}", flush=True)
    content.append({"type": "text", "text": msg})
    user_content: str | list = content if len(content) > 1 else msg
    r = _messages_create(label="storyboard", 
        think=True, on_partial=getattr(_PARTIAL, "fn", None),
        max_tokens=SB_MAX_TOKENS, system=_system(theme_dir),
        tools=[tool_schema], tool_choice=_tool_choice(tool),
        messages=[{"role": "user", "content": user_content}])
    return _tool_input(r, tool)


def setting_value(key: str, env: str = "", default: str = "") -> str:
    """A setting's raw value: saved in Settings → Configs, else the environment, else the default."""
    v = None
    if SETTING:
        try:
            v = SETTING(key)
        except Exception:
            v = None
    if v in (None, ""):
        v = os.environ.get(env, default) if env else default
    return str(v).strip().lower()


def setting_on(key: str, env: str = "", default: str = "off") -> bool:
    """A switch from the Cost window (saved setting), else the environment, else the default."""
    v = None
    if SETTING:
        try:
            v = SETTING(key)
        except Exception:
            v = None
    if v in (None, ""):
        v = os.environ.get(env, default) if env else default
    return str(v).strip().lower() in ("1", "on", "true", "yes", "split", "sonnet")


def light_kits() -> set | None:
    """Kits set to the cheaper models in Settings → Configs ("Opus plans, Sonnet draws" for a script, Sonnet for a PDF),
    or None when the per-kit choice was never saved (then the older all-kits switches decide)."""
    v = None
    if SETTING:
        try:
            v = SETTING("light_kits")
        except Exception:
            v = None
    if v is None:
        return None
    return {x.strip() for x in str(v).split(",") if x.strip()}


def kit_is_light(theme_dir) -> bool | None:
    lk = light_kits()
    if lk is None or theme_dir is None:
        return None
    return pathlib.Path(theme_dir).name in lk


def pdf_light_on(theme_dir=None) -> bool:
    k = kit_is_light(theme_dir)
    return setting_on("pdf_light") if k is None else k


def sb_split_on(theme_dir=None) -> bool:
    """Storyboard in two passes? The kit's choice in Settings → Configs, else the older switch (saved setting), else
    STUDIO_SB_SPLIT (default off)."""
    k = kit_is_light(theme_dir)
    if k is not None:
        return k
    v = None
    if SETTING:
        try:
            v = SETTING("sb_split")
        except Exception:
            v = None
    if v in (None, ""):
        v = os.environ.get("STUDIO_SB_SPLIT", "off")
    return str(v).strip().lower() in ("1", "on", "true", "yes", "split")


SB_SPLIT_CHUNK = int(os.environ.get("STUDIO_SB_SPLIT_CHUNK", "6"))
# Kits whose frames are hand-written HTML (ZO Product) are several times longer: fewer frames a call, so the first
# frames show up sooner and a call never runs into its length limit.
SB_SPLIT_CHUNK_HTML = int(os.environ.get("STUDIO_SB_SPLIT_CHUNK_HTML", "3"))
SB_SPLIT_MAX_TOKENS = int(os.environ.get("STUDIO_SB_SPLIT_MAX_TOKENS", "48000"))
_PLAN_NOTE = """

PLANNING PASS (this call): make every decision now, exactly as you would for the full answer — which beats get a
graphic, each frame's id, mode/type, layout, the exact on-screen words and numbers, which kit assets / plates /
characters / props / gen keys it uses, its states — and write the full storyboard. Do NOT write the frames' build
JSON: a second writer builds each frame from your brief alone, without your reasoning, so every brief must be
complete and unambiguous (copy exact text and numbers; name exact asset paths and component types from the kit).
Call submit_plan with:
- storyboard: the complete storyboard text, exactly as you would submit it.
- spec_extra: every spec field except frames (look, gen, arjun, episode, allow_words … whatever the kit's spec has).
- frames: one entry per frame, in order: {id, brief}. Keep each brief compact (a few lines) but complete."""


def _plan_tool(sb_tool: dict) -> dict:
    sch = sb_tool["input_schema"]
    props = {k: v for k, v in sch.get("properties", {}).items() if k != "spec"}
    props["spec_extra"] = {"type": "object", "description": "every spec field except frames"}
    props["frames"] = {"type": "array", "minItems": 1, "items": {"type": "object", "required": ["id", "brief"],
                       "properties": {"id": {"type": "string"}, "brief": {"type": "string"}}}}
    req = [k for k in sch.get("required", []) if k != "spec"] + ["frames", "spec_extra"]
    return {"name": "submit_plan", "description": "The storyboard, the spec fields other than frames, and a build brief per frame.",
            "input_schema": {"type": "object", "properties": props, "required": req}}


def _frames_tool(sb_tool: dict) -> dict:
    fr = (((sb_tool["input_schema"].get("properties") or {}).get("spec") or {}).get("properties") or {}).get("frames") \
        or {"type": "array", "items": {"type": "object"}}
    return {"name": "submit_frames", "description": "The build JSON of exactly the frames asked for, in that order.",
            "input_schema": {"type": "object", "properties": {"frames": fr}, "required": ["frames"]}}


def _storyboard_split(theme_dir, content: list, msg: str, sb_tool: dict) -> dict:
    """Two passes, same rules and kit: Opus (with thinking) writes the storyboard and a brief per frame; Sonnet turns
    the briefs into each frame's build JSON, a few frames per call. Returns the same shape as the one-call route."""
    import concurrent.futures as cf
    plan_tool, fr_tool = _plan_tool(sb_tool), _frames_tool(sb_tool)
    sysm = _system(theme_dir)
    r = _messages_create(label="storyboard-plan", think=True, max_tokens=SB_MAX_TOKENS, system=sysm,
                         tools=[plan_tool], tool_choice=_tool_choice(plan_tool["name"]),
                         messages=[{"role": "user", "content": content + [{"type": "text", "text": msg + _PLAN_NOTE}]}])
    plan = _tool_input(r, plan_tool["name"])
    briefs = [b for b in (plan.get("frames") or []) if isinstance(b, dict) and str(b.get("id") or "").strip()]
    if not briefs:
        raise ValueError("the plan has no frames")
    story = str(plan.get("storyboard") or "")
    extra = plan.get("spec_extra") if isinstance(plan.get("spec_extra"), dict) else {}
    top = {k: v for k, v in plan.items() if k not in ("frames", "spec_extra")}
    shared = content + [{"type": "text", "text": msg + "\n\nSTORYBOARD (decided — follow it):\n" + story
                         + "\n\nSPEC FIELDS OTHER THAN FRAMES:\n" + json.dumps(extra, ensure_ascii=False)[:20000],
                         "cache_control": {"type": "ephemeral"}}]
    n = SB_SPLIT_CHUNK_HTML if is_zo_product_theme(theme_dir) else SB_SPLIT_CHUNK
    chunks = [briefs[i:i + n] for i in range(0, len(briefs), n)]
    partial = getattr(_PARTIAL, "fn", None)
    done: dict[int, list] = {}

    def draw(ix: int) -> list:
        return draw_part(chunks[ix])

    def draw_part(part: list) -> list:
        try:
            return draw_once(part)
        except ReplyCutOff:
            # the frames didn't fit in one reply (it used to fall back to redoing the whole storyboard on Opus,
            # 10+ minutes with no frame on screen): write them in two smaller calls instead
            if len(part) == 1:
                raise
            h = (len(part) + 1) // 2
            print(f"storyboard build pass: {len(part)} frames ran out of room; writing them {h} + {len(part) - h}", flush=True)
            return draw_part(part[:h]) + draw_part(part[h:])

    def draw_once(part: list) -> list:
        ask = ("BUILD PASS: write the build JSON for ONLY these frames, in this order, exactly as briefed (same ids; "
               "full kit detail as in the examples — never a thinner frame than the brief describes):\n"
               + "\n".join(f"- {b['id']}: {b.get('brief', '')}" for b in part)
               + "\nCall submit_frames.")
        rr = _messages_create(label="storyboard-frames", model=LIGHT_MODEL, max_tokens=SB_SPLIT_MAX_TOKENS, system=sysm,
                              tools=[fr_tool], tool_choice=_tool_choice(fr_tool["name"]),
                              messages=[{"role": "user", "content": shared + [{"type": "text", "text": ask}]}])
        if getattr(rr, "stop_reason", "") == "max_tokens":
            raise ReplyCutOff(f"build pass cut off at {SB_SPLIT_MAX_TOKENS} tokens")
        got = [f for f in (_tool_input(rr, fr_tool["name"]).get("frames") or []) if isinstance(f, dict)]
        by = {str(f.get("id")): f for f in got}
        out = []
        for b in part:
            f = by.get(str(b["id"]))
            if f is None:
                raise ValueError(f"frame {b['id']} missing from the build pass")
            out.append(f)
        return out

    def show():
        if partial:
            try:
                fs = [f for i in sorted(done) for f in done[i]]
                partial({**top, "storyboard": story, "spec": {**extra, "frames": fs}})
            except Exception:
                pass
    done[0] = draw(0)          # the first call writes the shared prompt to the cache; the rest read it back
    show()
    if len(chunks) > 1:
        with cf.ThreadPoolExecutor(max_workers=3) as ex:
            futs = {ex.submit(draw, i): i for i in range(1, len(chunks))}
            for fu in cf.as_completed(futs):
                done[futs[fu]] = fu.result()
                show()
    frames = [f for i in range(len(chunks)) for f in done[i]]
    return {**top, "storyboard": story, "spec": {**extra, "frames": frames}}


FIX_TOOL = {
    "name": "submit_frame_fixes",
    "description": (
        "Return ONLY the frames you changed or added, each as the complete frame JSON. "
        "Frames you leave out are kept exactly as they are. Empty fixes = everything is fine."
    ),
    "input_schema": {
        "type": "object",
        "properties": {
            "fixes": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "frame id (new id = add a frame)"},
                        "why": {"type": "string", "description": "one line: what was wrong and what you changed"},
                        "frame": {"type": "object", "description": "the whole frame JSON in spec_format.md"},
                    },
                    "required": ["id", "frame"],
                },
            },
            "remove_ids": {"type": "array", "items": {"type": "string"}, "description": "frames to drop (rare)"},
        },
        "required": ["fixes"],
    },
}


def _frame_id_key(fid: str):
    """Sort timestamp ids like 0.47, 1.12, 11.05_a in time order; anything else after."""
    m = re.match(r"^(\d+)\.(\d+)(.*)$", str(fid))
    return (0, int(m.group(1)), int(m.group(2)), m.group(3)) if m else (1, 0, 0, str(fid))


def merge_fixes(spec: dict, result: dict) -> tuple[dict, list[str]]:
    """Apply submit_frame_fixes output to spec by frame id. Returns (spec, changed_ids)."""
    frames = list((spec or {}).get("frames") or [])
    by_id = {str(f.get("id")): i for i, f in enumerate(frames) if isinstance(f, dict)}
    changed: list[str] = []
    added = False
    for fx in (result or {}).get("fixes") or []:
        if not isinstance(fx, dict) or not isinstance(fx.get("frame"), dict):
            continue
        fid = str(fx.get("id") or fx["frame"].get("id") or "").strip()
        if not fid:
            continue
        fr = {**fx["frame"], "id": fid}
        fr = sentence_case.frames([fr], only_new_from=frames[by_id[fid]] if fid in by_id else [])[0]
        if fid in by_id and frames[by_id[fid]].get("frame_name"):
            fr["frame_name"] = frames[by_id[fid]]["frame_name"]
        if fid in by_id:
            frames[by_id[fid]] = fr
        else:
            by_id[fid] = len(frames)
            frames.append(fr)
            added = True
        changed.append(fid)
    drop = {str(x) for x in (result or {}).get("remove_ids") or []}
    if drop:
        frames = [f for f in frames if str(f.get("id")) not in drop]
    if added:
        frames.sort(key=lambda f: _frame_id_key(f.get("id")))
    return {**(spec or {}), "frames": frames}, changed


def fix_frames(
    theme_dir: pathlib.Path,
    spec: dict,
    storyboard: str,
    *,
    issues: list[str] | None = None,
    warns: dict[str, list[str]] | None = None,
    sheets: list[bytes] | None = None,
    closeups: list[tuple[str, bytes]] | None = None,
    focus_ids: list[str] | None = None,
    script: str = "",
    round_no: int = 1,
) -> dict:
    """Frame-level repair call. Sends rendered contact sheets + WARN lines (or text quality issues)
    and gets back only the frames that need to change — the chat skill's build → look → fix step."""
    import base64

    frames = (spec or {}).get("frames") or []
    focus = set(focus_ids or [])
    shown = [f for f in frames if not focus or str(f.get("id")) in focus]
    look = spec.get("look") if isinstance(spec, dict) else None
    content: list[dict] = list(_style_image_blocks(theme_dir))
    for i, jpg in enumerate(sheets or []):
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                     "data": base64.standard_b64encode(jpg).decode()}})
        content.append({"type": "text", "text": f"Contact sheet {i + 1} (frame id under each tile)."})
    for fid, jpg in closeups or []:
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                     "data": base64.standard_b64encode(jpg).decode()}})
        content.append({"type": "text", "text": f"Close-up of frame {fid}."})

    parts = [f"Critique round {round_no}. You wrote the spec below; the app built it with the kit's renderer."]
    if sheets:
        parts.append(
            "Look at the rendered frames as the editor would and compare them with the style image and SKILL.md. "
            "Fix: anything the WARN lines flag; graphics over the anchor's face; clipped, overflowing or tiny text; "
            "objects floating off the floor or off-frame; crowded frames (more than one idea or 3 illustrations); "
            "empty-looking frames; wrong or repeated layouts; numbers that differ from the script; anything off-style. "
            "Do not change frames that already look right."
        )
    if warns:
        parts.append("Kit layout check (WARN lines):\n" + "\n".join(
            f"- {fid}: {w}" for fid, ws in warns.items() for w in ws))
    if issues:
        parts.append("App quality gate:\n" + "\n".join(f"- {x}" for x in issues))
    parts.append(f"Look: {json.dumps(look, ensure_ascii=False)}")
    if storyboard:
        parts.append("Storyboard:\n" + storyboard[:12000])
    if script and not sheets:
        parts.append("Script (for exact numbers):\n" + script[:20000])
    parts.append(("Frames shown" if focus else "Spec frames") + " (JSON):\n"
                 + json.dumps(shown, ensure_ascii=False, separators=(",", ":")))
    parts.append(
        "Return via submit_frame_fixes ONLY the frames that change (complete JSON, same id). "
        "Add a frame with a new timestamp id only if a beat is missing. Keep script numbers exact."
    )
    msg = "\n\n".join(parts)
    if _tool_choice(FIX_TOOL["name"])["type"] == "auto":
        msg += f"\n\nRespond only by calling the {FIX_TOOL['name']} tool."
    content.append({"type": "text", "text": msg})
    r = _messages_create(label="check-fix", model=LIGHT_MODEL, 
        think=True,
        max_tokens=int(os.environ.get("STUDIO_FIX_MAX_TOKENS", "32000")),
        system=_system(theme_dir),
        tools=[FIX_TOOL],
        tool_choice=_tool_choice(FIX_TOOL["name"]),
        messages=[{"role": "user", "content": content}],
    )
    return _tool_input(r, FIX_TOOL["name"])


SVG_TOOL = {
    "name": "submit_svg",
    "description": "Return one standalone SVG illustration.",
    "input_schema": {
        "type": "object",
        "properties": {"svg": {"type": "string", "description": "complete <svg …>…</svg> markup"}},
        "required": ["svg"],
    },
}


def draw_asset_svg(theme_dir: pathlib.Path, description: str) -> str:
    """Fallback art when no image model is available: one flat SVG object in the kit's line style."""
    content: list[dict] = list(_style_image_blocks(theme_dir))
    msg = (
        f"Draw this object as a standalone SVG for a video graphic: {description}\n\n"
        "Rules: viewBox=\"0 0 800 800\", transparent background, the object centred and filling ~85% of the box. "
        "Match the house style in the image and SKILL.md: thick dark outline (#1d1d1f, stroke-width 10–14, round joins), "
        "flat fills from the kit palette, one lighter highlight shape and one darker shade shape per face for depth, "
        "a subtle three-quarter view. No text unless the description needs a label; no gradients over 2 stops; "
        "no filters, scripts, external images or fonts. Make it look like a designed illustration, not clip-art."
    )
    if _tool_choice(SVG_TOOL["name"])["type"] == "auto":
        msg += f"\n\nRespond only by calling the {SVG_TOOL['name']} tool."
    content.append({"type": "text", "text": msg})
    r = _messages_create(label="asset-svg", model=LIGHT_MODEL, 
        think=True,
        max_tokens=20000,
        system=_system(theme_dir),
        tools=[SVG_TOOL],
        tool_choice=_tool_choice(SVG_TOOL["name"]),
        messages=[{"role": "user", "content": content}],
    )
    return _tool_input(r, SVG_TOOL["name"])["svg"]


REVIEW_TOOL = {
    "name": "submit_verdict",
    "description": "Pass or reject a generated illustration.",
    "input_schema": {
        "type": "object",
        "properties": {
            "ok": {"type": "boolean", "description": "true only if it could sit next to the references unnoticed"},
            "problems": {"type": "string", "description": "if rejected: one or two short, concrete fixes for the illustrator"},
        },
        "required": ["ok", "problems"],
    },
}


def review_asset(theme_dir: pathlib.Path, description: str, candidate_jpg: bytes,
                 ref_jpgs: list[bytes], style_text: str) -> dict:
    """Art-director check of one generated asset against the kit's own illustrations."""
    import base64

    def img(raw):
        return {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                            "data": base64.standard_b64encode(raw).decode()}}
    content: list[dict] = []
    for r in ref_jpgs:
        content.append(img(r))
    content.append({"type": "text", "text": f"Above: {len(ref_jpgs)} illustrations from this channel (the reference style)."})
    content.append(img(candidate_jpg))
    msg = (
        f"Above: a NEW illustration generated for: {description}\n\n"
        f"House style:\n{style_text}\n\n"
        "You are the art director. Reject it if any of these is true: it would look out of place next to the "
        "references (glossy, shiny, 3D-render or photoreal where the references are matte, grainy print-style; "
        "different palette or level of detail); it is not clearly the described object; requested text is "
        "misspelled or gibberish; there is a leftover coloured background patch, base, floor or shadow; there "
        "are extra objects. Otherwise pass it. Be strict about style, lenient about small details."
    )
    if _tool_choice(REVIEW_TOOL["name"])["type"] == "auto":
        msg += f"\n\nRespond only by calling the {REVIEW_TOOL['name']} tool."
    content.append({"type": "text", "text": msg})
    r = _messages_create(label="asset-review", model=LIGHT_MODEL, 
        max_tokens=1500,
        tools=[REVIEW_TOOL],
        tool_choice=_tool_choice(REVIEW_TOOL["name"]),
        messages=[{"role": "user", "content": content}],
    )
    return _tool_input(r, REVIEW_TOOL["name"])


def patch_until_clean(
    theme_dir: pathlib.Path,
    out: dict,
    theme: str,
    script: str,
    finalize=None,
    rounds: int = 2,
) -> dict:
    """Quality-gate loop that edits only the failing frames instead of regenerating the whole video."""
    for n in range(rounds):
        issues = spec_quality_issues(out["spec"], out.get("storyboard") or "", theme=theme)
        if not issues:
            break
        ids = sorted({m.group(1) for x in issues for m in [re.match(r'Frame "([^"]+)"', x)] if m})
        global_issue = any(not x.startswith("Frame ") for x in issues)
        res = fix_frames(
            theme_dir, out["spec"], out.get("storyboard") or "",
            issues=issues, focus_ids=None if global_issue else ids, script=script, round_no=n + 1,
        )
        spec, changed = merge_fixes(out["spec"], res)
        if not changed and not res.get("remove_ids"):
            break
        out["spec"] = finalize(spec) if finalize else spec
    return out


PART_TOOL = {
    "name": "submit_part_frames",
    "description": "The new frames for the part of the script / storyboard the team picked, and their storyboard rows.",
    "input_schema": {
        "type": "object",
        "properties": {
            "frames": {"type": "array", "items": {"type": "object"},
                       "description": "each new frame as complete frame JSON in spec_format.md, with a NEW timestamp id (m.ss, or m.ss_b)"},
            "storyboard_rows": {"type": "array", "items": {"type": "string"},
                                "description": "one storyboard row per new frame, in the same form as the storyboard's rows (~m:ss … → frame id)"},
            "gen": {"type": "object", "description": "prompts for any NEW gen:<key> pictures the new frames use (kits that use gen); else {}"},
        },
        "required": ["frames", "storyboard_rows"],
    },
}


def frames_for_part(theme_dir: pathlib.Path, spec: dict, storyboard: str, script: str, part: str, note: str = "",
                    *, episode_transcript: dict | None = None) -> dict:
    """The team picked a part of the script / storyboard that has no graphic yet: make frames for just that part, in the
    kit's own frame format and style, at the right time. Existing frames are not touched."""
    frames = [f for f in (spec or {}).get("frames") or [] if isinstance(f, dict)]
    ids = [str(f.get("id")) for f in frames]
    examples = json.dumps(frames[:3], ensure_ascii=False, separators=(",", ":"))[:9000]
    msg = (
        "The video already has these frames (ids, in order): " + ", ".join(ids[:400]) + "\n\n"
        "The team picked this part of the script / storyboard. It should have graphics but has none:\n"
        f"<<<\n{part.strip()[:6000]}\n>>>\n"
        + (f"Their note: {note.strip()[:1000]}\n" if note.strip() else "")
        + "\nMake the frames this part needs, following SKILL.md and spec_format.md exactly, the same way the frames "
        "below were made (same kit fields, same look). Only this part: do not remake or change other frames. Give each "
        "new frame a NEW timestamp id (m.ss) for when its line is said - from the transcript when there is one, else "
        "from the storyboard's times around it - never an id already used. Copy numbers exactly from the script. "
        "Give one storyboard row per new frame, written like the storyboard's rows.\n\n"
        f"Example frames (format only):\n{examples}\n\n"
        f"Storyboard:\n{(storyboard or '')[:14000]}\n\n"
        f"Script:\n{(script or '')[:16000]}"
    )
    msg = _inject_transcript(msg, episode_transcript)
    content: list[dict] = list(_style_image_blocks(theme_dir)) + [{"type": "text", "text": msg}]
    r = _messages_create(label="part-frames", model=LIGHT_MODEL, max_tokens=24000, system=_system(theme_dir),
                         tools=[PART_TOOL], tool_choice=_tool_choice(PART_TOOL["name"]),
                         messages=[{"role": "user", "content": content}])
    out = _tool_input(r, PART_TOOL["name"])
    new = [f for f in out.get("frames") or [] if isinstance(f, dict)]
    if not new:
        raise ValueError("Claude made no frames for that part. Pick a bit more of the script, or add a note.")
    used = set(ids)
    for f in new:   # an id already used: the next free state of that time
        fid = str(f.get("id") or "").strip() or "0.00"
        base, n = re.sub(r"_[a-z]$", "", fid), 0
        while fid in used:
            n += 1
            fid = f"{base}_{'bcdefghijklmnopqrstuvwxyz'[min(n - 1, 24)]}"
        f["id"] = fid
        used.add(fid)
    return {"frames": sentence_case.frames(new, script), "storyboard_rows": [str(x) for x in out.get("storyboard_rows") or []],
            "gen": out.get("gen") if isinstance(out.get("gen"), dict) else {}}


def finalize_spec(theme_dir: pathlib.Path, spec: dict, storyboard: str, look: dict) -> dict:
    """What the storyboard step does to a kit's spec after Claude writes it (so frames added later look the same)."""
    if is_zo_product_theme(theme_dir):
        from mf_studio import compact_zo_spec_for_studio
        sp = compact_zo_spec_for_studio(spec)
        if isinstance(look, dict) and look.get("plate") and isinstance(sp.get("look"), dict):
            sp["look"].setdefault("plate", look["plate"])
        return sp
    if (is_z1_hindi_theme(theme_dir) or is_hindi_fa_theme(theme_dir) or is_hindi_charts_theme(theme_dir)
            or is_mf_theme(theme_dir) or is_gold_theme(theme_dir)):
        return spec
    return enrich_spec(_merge_user_look(spec, look or {}), storyboard or "")


def mf_fix_pictures(theme_dir: pathlib.Path, out: dict, script: str = "") -> dict:
    """MF: frames that asked for a chart as a picture are rewritten as html (only those frames, one small call)."""
    issues = mf_picture_issues(out.get("spec") or {})
    if not issues:
        return out
    ids = sorted({m.group(1) for x in issues for m in [re.match(r'Frame "([^"]+)"', x)] if m})
    try:
        res = fix_frames(theme_dir, out["spec"], out.get("storyboard") or "", issues=issues, focus_ids=ids,
                         script=script, round_no=1)
        spec, _ = merge_fixes(out["spec"], res)
        out["spec"] = spec
    except Exception as e:
        print(f"mf chart-picture fix skipped: {e}", flush=True)
    return out


def _call_with_pdf(
    theme_dir,
    msg: str,
    pdf_bytes: bytes,
    *,
    sb_tool: dict | None = None,
    page_images: list[tuple[str, bytes]] | None = None,
    max_tokens: int = 16384,
    fixed_text: str = "",
) -> dict:
    import base64

    tool_schema = sb_tool or GRAPHIC_BATCH_TOOL
    tool = tool_schema["name"]
    if _tool_choice(tool)["type"] == "auto":
        msg += f"\n\nRespond only by calling the {tool} tool."
    preface = ""
    if page_images:
        preface = (
            "The storyboard PDF is attached below as a document, followed by sharper JPEG renders of the pages that "
            "have little selectable text (scans, sketches, screenshots).\n\n"
        )
    content: list[dict] = [
        {
            "type": "document",
            "source": {
                "type": "base64",
                "media_type": "application/pdf",
                "data": base64.standard_b64encode(pdf_bytes).decode(),
            },
        },
    ]
    for media, raw in (page_images or [])[:20]:
        content.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": media,
                    "data": base64.standard_b64encode(raw).decode(),
                },
            }
        )
    # the PDF and its page renders are the same in every batch of this storyboard: cache them (read back at a fraction
    # of the price on the next batch; the text with what to do next stays uncached after them)
    if fixed_text.strip():   # script + transcript: the same in every batch, so stored with the PDF
        content.append({"type": "text", "text": fixed_text})
    ttl = os.environ.get("STUDIO_PDF_CACHE_TTL", "1h").strip()
    content[-1]["cache_control"] = {"type": "ephemeral", "ttl": "1h"} if ttl == "1h" else {"type": "ephemeral"}
    content.append({"type": "text", "text": preface + msg})
    r = _messages_create(label="pdf-batch", model=LIGHT_MODEL if pdf_light_on(theme_dir) else None,
        max_tokens=max_tokens,
        system=_system(theme_dir, "1h" if ttl == "1h" else None),   # 1-hour entries must come first
        tools=[tool_schema],
        tool_choice=_tool_choice(tool),
        messages=[{"role": "user", "content": content}],
        on_partial=getattr(_PARTIAL, "fn", None),   # the page shows frames as they are written (same call)
    )
    if getattr(r, "stop_reason", "") == "max_tokens":
        raise ReplyCutOff(f"reply cut off at {max_tokens} tokens")
    return _tool_input(r, tool)


def _pdf_batch_rules(theme_dir: pathlib.Path, look: dict) -> str:
    if is_z1_hindi_theme(theme_dir):
        return (
            "GRAPHICS STUDIO RULES (Zero1 Hindi IP, SB-given mode from storyboarding_method.md):\n"
            "- The PDF is the team's storyboard: black = script line, green = Graphics #N + VD (visual direction), "
            "red = notes. Each shot usually has the team's own styleframe picture above its line.\n"
            "- One frame per shot / Graphics #N, in PDF order. A shot whose graphic is 'kuch nahi' is still a frame "
            "(picture only). Add a _b state only when the VD clearly asks for a second picture. Never add frames the PDF "
            "does not have. Follow red notes (e.g. 'didn't like #7–#11, make it like our original SOP').\n"
            "- Keep every camera move, morph and callback in the PDF; fill vague cues, flag cue vs VO mismatches.\n"
            "- frames: types from spec_format.md, ids = timestamps (states _b, _c), each with section + name.\n"
            "- Put a prompt for every new gen:<key> in spec_meta.gen. The prompt describes ONLY the picture: set, props, "
            "Arjun's pose/outfit/expression, camera and light, taken from the VD and the shot's styleframe. NEVER put "
            "words, numbers, ₹ amounts, labels, signs or UI text in a prompt; all text is kit layers on top.\n"
            "- On every gen entry set pdf_page: the PDF page number (1 = first page) that shows this shot's styleframe "
            "picture. Match pictures to shots by what they show: in these docs a shot's picture often sits ABOVE the next "
            "shot's text, on the following page. The image model gets that picture as its main reference.\n"
            "- Shots the VD says reuse a set ('#3 wala hi frame') reuse the same gen key (or a _b key with the change). "
            "Reuse asset:plates/<file> only when a past set truly matches.\n"
            "Follow SKILL.md + spec_format.md + storyboard_rules.md.\n"
        )
    if is_gold_theme(theme_dir):
        return (
            "GRAPHICS STUDIO RULES (Zero1 · OG Gold, the team's storyboard is the source of truth — SKILL.md Step 1b):\n"
            "- One frame per FSS and per OST / OSA item, in PDF order; frame id = the SB's number / timestamp (5.37, 2.15; "
            "build states 5.37_b). B-roll, news footage, screen captures → storyboard rows only.\n"
            "- frames: mode fss (bg + decor) or osa / ost with a plate from plates.json; items[] per spec_format.md.\n"
            "- Highlighted SB lines are the design brief; the plain paragraph is the voice-over. Follow the script on facts.\n"
            "Follow SKILL.md + spec_format.md + storyboard_rules.md.\n"
        )
    if is_hindi_fa_theme(theme_dir):
        return (
            "GRAPHICS STUDIO RULES (Varsity Hindi Elements):\n"
            "- spec.frames: modes fss | osa | osa_center | blur | takeaways; each frame uses els[] per spec_format.md.\n"
            "- Footage/screen/repeat → storyboard only.\n"
            "- Set spec.cast for named people; char elements use who + pose + expr.\n"
            "Follow SKILL.md + spec_format.md + storyboard_rules.md.\n"
        )
    if is_hindi_charts_theme(theme_dir):
        return (
            "GRAPHICS STUDIO RULES (Varsity Hindi Charts):\n"
            "- spec.frames: modes side | main | fss | blur | scene | takeaways per spec_format.md.\n"
            "- Footage/screen/repeat → storyboard only.\n"
            "- Kite/diagram frames need valid gen/candles data; copy script numbers exactly.\n"
            "Follow SKILL.md + spec_format.md + studio_brief.md + storyboard_rules.md.\n"
        )
    if is_zo_product_theme(theme_dir):
        plate_hint = ""
        if isinstance(look, dict) and look.get("plate") and look.get("plate") not in ("default", ""):
            plate_hint = f"- Project look.plate is {look['plate']!r} — use on anchor frames unless a frame needs another key from anchor_plates.md.\n"
        else:
            plate_hint = "- Set spec.look.plate to m1_wide_centre (or f1_centre_circle for female-anchor concepts) per anchor_plates.md.\n"
        return (
            "Make the graphics for this video following SKILL.md exactly.\n"
            "The attached PDF is the team's storyboard.\n"
            "- Frame id = the PDF row's timestamp (1:41 → \"1.41\"; a second frame at the same time 1.41_b). A row with no "
            "time: the time worked out from the rows around it. Never number frames 01, s01.\n"
            "- storyboard: one row per PDF row, in PDF order: \"~m:ss – <FSS / OST / footage / screen> – <the row's script "
            "line, word for word> → <frame id>\" (no → for rows with no graphic).\n"
            "- On every frame put \"vo\": the row's script line, word for word.\n"
        )
    if is_mf_theme(theme_dir):
        look_line = (look.get("look_line") or "").strip()
        if is_reel_theme(theme_dir):
            return (
                f"Spec root look (one line): {look_line or 'Theme A · Cream Editorial per SKILL'}\n"
                "GRAPHICS STUDIO RULES (Zero1 reel):\n"
                "- Canvas 1080×1920. frames ONLY: fss, html, ost, anchor.\n"
                "- No footage/screen/repeat in frames — storyboard text only.\n"
                "- Number frames 01, 02… in PDF order. Rich `html` in safe zone; data-mf-path on major blocks.\n"
                "Follow SKILL.md + references/spec_format.md + Reel_Graphics_Rules.md.\n"
            )
        return (
            f"Spec root look (one line): {look_line or 'anchor right · GIFT City house style per SKILL'}\n"
            "GRAPHICS STUDIO RULES (MF kit):\n"
            "- frames ONLY for PNG graphics: scene, ribbon, sop, table, cycle, points, definition, anchor, html.\n"
            "- Footage/screen/repeat → storyboard string only.\n"
            "- Timestamp storyboard PDFs: ONE frame per distinct graphic PNG in the PDF (often ~15–25 total for a reel). "
            "Rows marked footage/screen/repeat, B-roll, VO-only, or “same chart continues” / minor chart tweaks → storyboard text ONLY — not a new frame.\n"
            "- When every graphic PNG is already in ALREADY GENERATED ids, return frames: [] and set pdf_progress to done.\n"
            "- Every frame object MUST include string `id` (01, 02, …) and string `type` from the skill.\n"
            "- Match gift_city_spec.json density; copy numbers from PDF and/or script.\n"
            "- A storyboard row that says “chart” is a chart built in html, even in the hook.\n"
            f"{MF_PICTURE_RULE}"
            "Follow SKILL.md + references/spec_format.md + gift_city_breakdown.md.\n"
        )
    props = look.get("props") or ([look["prop"]] if look.get("prop") and look.get("prop") != "none" else [])
    if theme_dir.name == "varsity-english":
        return (
            f"Look (use in frames): {json.dumps(look)}\n"
            f"Topic props: {json.dumps(props if props else [])}\n"
            "GRAPHICS STUDIO RULES (Varsity English, storyboard PDF given):\n"
            "- Two cameras: anchor frames use `\"anchor\":\"right\"` (main camera, graphics on the left) by default; use `\"anchor\":\"left\"` (second camera, graphics on the right) for about one anchor beat in three, and whenever the storyboard row mentions the second camera, a side angle, a close-up or the presenter on the left, so consecutive anchor frames don't all look the same. Never switch camera inside one continuing beat (_b states keep their frame's side).\n"
            "- The PDF is the team's storyboard and decides every graphic: one frame per PDF row tagged FSS / OST / OSA, "
            "at that row's timestamp, in PDF order. Frame id = the row's timestamp (1:41 → \"1.41\"). Footage, screen "
            "capture and repeat rows stay in the storyboard text only.\n"
            "- Each frame shows exactly what ITS row asks for, with the words and numbers of the voice-over at that "
            "timestamp. Never merge two rows into one frame, never move content to a different timestamp, and never "
            "bring in numbers or people from other rows (a row about Priya's job is Priya's job, not a Priya vs Neha "
            "table).\n"
            "- A row's reference image is the composition the team wants: rebuild it with kit pieces (the row's person "
            "as a `person` with name + gender, kit buildings/props from assets/INDEX.md, cards or points for the facts in "
            "the VO), never paste or redraw the picture. Text in the picture is only a guide.\n"
            "- People: give every named person `name` + `gender` (Priya, Neha = \"f\") so the same team character plays "
            "them in every frame; two women are c3 and c7 (spec_format.md).\n"
            "- The graphics-mix / fewest-frames guidance does not apply when a PDF is given: the PDF's rows decide.\n"
            "Follow app_storyboard_overrides.md + studio_brief.md + spec_format.md for the items themselves.\n"
        )
    return (
        f"Look (use in frames): {json.dumps(look)}\n"
        f"Topic props: {json.dumps(props if props else [])}\n"
        f"{_graphics_mix_rules(look)}"
        "Follow app_storyboard_overrides.md + studio_brief.md: tag OST/OSA/FSS; frames must match tags.\n"
    )


def _normalize_pdf_batch_out(out: dict) -> dict:
    frames = out.get("frames")
    if not frames and isinstance(out.get("spec"), dict):
        frames = out["spec"].get("frames")
    if not isinstance(frames, list):
        frames = []
    out["frames"] = frames
    if not (out.get("storyboard") or "").strip() and isinstance(out.get("spec"), dict):
        out["storyboard"] = out["spec"].get("storyboard") or ""
    if not out.get("spec_meta") and isinstance(out.get("spec"), dict):
        sp = out["spec"]
        meta = {}
        if sp.get("title"):
            meta["title"] = sp["title"]
        if sp.get("look"):
            meta["look"] = sp["look"]
        if isinstance(sp.get("gen"), dict):
            meta["gen"] = sp["gen"]
        if meta:
            out["spec_meta"] = meta
    return out


def _cap_new_pdf_frames(
    frames: list, done_ids: set[str] | list[str], batch_size: int
) -> tuple[list[dict], int, int]:
    """Keep only new ids. Claude often writes more than batch_size: keep those too (up to twice the batch) instead of
    throwing away frames that were already paid for and writing them again in the next batch."""
    done = set(done_ids)
    new: list[dict] = []
    for fr in frames:
        if not isinstance(fr, dict):
            continue
        fid = str(fr.get("id") or "").strip()
        if not fid or fid in done:
            continue
        new.append(fr)
        done.add(fid)
    keep = batch_size * 2
    dropped = max(0, len(new) - keep)
    capped = new[:keep]
    return capped, len(capped), dropped


def _ensure_frame_ids(frames: list, occupied: set[str]) -> list[dict]:
    cleaned: list[dict] = []
    n = 1
    for fr in frames:
        if not isinstance(fr, dict):
            continue
        fid = str(fr.get("id") or "").strip()
        if not fid:
            while f"{n:02d}" in occupied:
                n += 1
            fid = f"{n:02d}"
            n += 1
            fr = {**fr, "id": fid}
        if fid in occupied:
            continue
        occupied.add(fid)
        cleaned.append(fr)
    return cleaned


def storyboard_pdf_batch(
    theme_dir: pathlib.Path,
    pdf_bytes: bytes,
    script: str,
    look: dict,
    notes: str = "",
    *,
    batch_size: int = 10,
    finish_all: bool = False,
    existing_spec: dict | None = None,
    existing_storyboard: str = "",
    episode_transcript: dict | None = None,
) -> dict:
    """Read human SB PDF; return next batch of frames (+ storyboard on first batch)."""
    from storyboard_pdf import raster_pages

    page_images = raster_pages(pdf_bytes, only_thin=True)
    if finish_all:
        return _storyboard_pdf_finish_all(
            theme_dir,
            pdf_bytes,
            script,
            look,
            notes,
            batch_size=batch_size,
            existing_spec=existing_spec,
            existing_storyboard=existing_storyboard,
            episode_transcript=episode_transcript,
            page_images=page_images,
        )
    return _storyboard_pdf_batch_once(
        theme_dir,
        pdf_bytes,
        script,
        look,
        notes,
        batch_size=batch_size,
        existing_spec=existing_spec,
        existing_storyboard=existing_storyboard,
        episode_transcript=episode_transcript,
        page_images=page_images,
    )


def _storyboard_pdf_finish_all(
    theme_dir: pathlib.Path,
    pdf_bytes: bytes,
    script: str,
    look: dict,
    notes: str,
    *,
    batch_size: int,
    existing_spec: dict | None,
    existing_storyboard: str,
    episode_transcript: dict | None,
    page_images: list | None = None,
) -> dict:
    """Run repeated PDF batches (each non-streaming-safe) until no new frames."""
    working_spec = dict(existing_spec or {})
    storyboard = (existing_storyboard or "").strip()
    accumulated: list[dict] = []
    last_progress = ""
    raw_total = 0
    spec_meta: dict = {}
    for _ in range(40):
        try:
            out = _storyboard_pdf_batch_once(
                theme_dir,
                pdf_bytes,
                script,
                look,
                notes,
                batch_size=batch_size,
                existing_spec=working_spec,
                existing_storyboard=storyboard,
                episode_transcript=episode_transcript,
                page_images=page_images,
            )
        except Exception as e:
            if not accumulated:
                raise
            # keep what this run already made; the next "All remaining" carries on from here
            last_progress = f"stopped early ({str(e)[:120]}); press All remaining again to continue"
            break
        raw_total += out.get("raw_frame_count", 0)
        added = int(out.get("frames_added") or 0)
        if out.get("storyboard") and not storyboard:
            storyboard = out.get("storyboard") or ""
        meta = out.get("spec_meta")
        if isinstance(meta, dict) and meta and not spec_meta:
            spec_meta = dict(meta)
        elif isinstance(meta, dict) and isinstance(meta.get("gen"), dict):
            spec_meta["gen"] = {**(spec_meta.get("gen") or {}), **meta["gen"]}
        if isinstance(meta, dict) and isinstance(meta.get("gen"), dict):
            working_spec = {**working_spec, "gen": {**(working_spec.get("gen") or {}), **meta["gen"]}}
        if not added:
            break
        new_frames = list(out.get("frames") or [])
        accumulated.extend(new_frames)
        working_spec = {
            **working_spec,
            "frames": list(working_spec.get("frames") or []) + new_frames,
        }
        last_progress = out.get("pdf_progress") or last_progress
    return {
        "storyboard": storyboard,
        "frames": accumulated,
        "spec_meta": spec_meta,
        "pdf_progress": last_progress,
        "frames_added": len(accumulated),
        "raw_frame_count": raw_total,
    }


def _storyboard_pdf_batch_once(
    theme_dir: pathlib.Path,
    pdf_bytes: bytes,
    script: str,
    look: dict,
    notes: str,
    *,
    batch_size: int = 5,
    existing_spec: dict | None = None,
    existing_storyboard: str = "",
    episode_transcript: dict | None = None,
    page_images: list | None = None,
) -> dict:
    """Single Claude call for the next PDF graphics batch."""
    from storyboard_pdf import raster_pages

    existing_spec = existing_spec or {}
    existing_frames = [f for f in existing_spec.get("frames") or [] if not (isinstance(f, dict) and f.get("imported"))]   # (graphics imported by hand are not the PDF's)
    done_ids = [f["id"] for f in existing_frames if isinstance(f, dict) and f.get("id")]
    first_batch = not done_ids
    batch_size = max(1, min(10, int(batch_size)))
    if page_images is None:
        page_images = raster_pages(pdf_bytes, only_thin=True)
    max_tokens = PDF_BATCH_MAX_TOKENS
    fixed = _inject_transcript(
        "\nSCRIPT:\n" + (script.strip() or "(none — infer copy from the PDF)"), episode_transcript).strip()
    rules = _pdf_batch_rules(theme_dir, look)
    if first_batch:
        batch_line = (
            f"BATCH: Return **at most {batch_size}** renderable graphic frames from the START of the PDF "
            f"(in story/time order). The `frames` array must contain **no more than {batch_size}** objects."
        )
    else:
        batch_line = (
            f"BATCH: Return **at most {batch_size}** NEW renderable frames after the last generated id. "
            f"The `frames` array must contain **no more than {batch_size}** objects."
        )
    if first_batch:
        msg = (
            "The attached PDF is the team's human storyboard (may include sketches, screenshots, timestamps, and notes).\n"
            "Read every page (document + page images). The PDF is the source of truth for WHICH beats need graphics.\n\n"
            f"Notes: {notes or 'none'}\n\n"
            f"{rules}\n"
            f"{batch_line} Put transcribed storyboard lines in `storyboard` (all beats you can read, not only this batch).\n"
            "Each item in `frames` MUST have a unique string `id` (e.g. 01, 02). Use submit_graphic_batch only.\n"
            f"{_SOURCE_ORDER}"
            "The voiceover script (and transcript, if any) attached above after the PDF is OPTIONAL — use it for exact "
            "numbers/wording when the PDF does not spell them out."
        )
    else:
        msg = (
            "Same human storyboard PDF attached (document + page images).\n\n"
            f"Notes: {notes or 'none'}\n\n"
            f"{rules}\n"
            f"ALREADY GENERATED frame ids (do NOT duplicate): {json.dumps(done_ids)}\n\n"
            f"Existing storyboard text:\n{existing_storyboard[:12000]}\n\n"
            f"{batch_line} Return `frames` only (omit storyboard unless fixing a typo). Set pdf_progress. If every "
            "graphic in the PDF is already generated, call submit_graphic_batch with frames: [] and pdf_progress: done.\n"
            f"{_SOURCE_ORDER}"
            "The optional script (last in the order above) is attached above after the PDF."
        )

    def _call(msg_text: str) -> dict:
        return _call_with_pdf(
            theme_dir,
            msg_text,
            pdf_bytes,
            page_images=page_images,
            max_tokens=max_tokens,
            fixed_text=fixed,
        )

    try:
        out = _call(msg)
    except NoToolCall:
        if not first_batch:      # later batch answered in words: it means the PDF has no more graphics
            return {"storyboard": "", "frames": [], "spec_meta": {}, "pdf_progress": "done",
                    "frames_added": 0, "frames_dropped": 0, "raw_frame_count": 0}
        out = _call(msg + "\n\nAnswer only by calling submit_graphic_batch.")
    except ReplyCutOff:
        # too long for one reply: ask again for fewer frames and a terse storyboard instead of repeating the same call
        batch_size = max(1, (batch_size + 1) // 2)
        out = _call(msg + f"\n\nYour previous reply was cut off at the length limit. This time return at most "
                          f"{batch_size} frames, and keep the storyboard to one short line per beat.")
    out = _normalize_pdf_batch_out(out)
    frames = _ensure_frame_ids(out.get("frames") or [], set(done_ids))
    if not frames and first_batch:
        retry = (
            msg
            + "\n\nRETRY: Your last response had no usable frames. Call submit_graphic_batch with a non-empty "
            "`frames` array. Each frame needs id + type (MF), id + mode + html (ZO Product) or id + mode + items (varsity)."
        )
        out = _normalize_pdf_batch_out(_call(retry))
        frames = _ensure_frame_ids(out.get("frames") or [], set(done_ids))
    capped, added, dropped = _cap_new_pdf_frames(frames, set(done_ids), batch_size)
    return {
        "storyboard": out.get("storyboard") or "",
        "frames": sentence_case.frames(capped, script),
        "spec_meta": out.get("spec_meta") or {},
        "pdf_progress": out.get("pdf_progress") or "",
        "frames_added": added,
        "frames_dropped": dropped,
        "raw_frame_count": len(out.get("frames") or []),
    }


_TS_ID = re.compile(r"^\d+\.\d{2}(?:_[a-z])?$")


def timestamp_ids(out: dict) -> dict:
    """Frames are named by when they come in the video (0.21, 1.41, 1.41_b), the way Varsity's are, on every channel.
    A kit that numbers its frames (ZO: s01, a02; reels: 01) gets the time of the storyboard row that points at the frame
    ("~0:24 – FSS – … → s03" → 0.24; 0:66 → 1.06). Frames that already have timestamp ids, or with no time in the
    storyboard, keep theirs; the storyboard text follows the new ids."""
    spec = (out or {}).get("spec")
    frames = spec.get("frames") if isinstance(spec, dict) else None
    sb = (out or {}).get("storyboard") or ""
    if not isinstance(frames, list) or not frames or not isinstance(sb, str):
        return out
    ids = [str(f.get("id") or "") for f in frames if isinstance(f, dict)]
    if not ids or sum(bool(_TS_ID.match(i)) for i in ids) >= len(ids) / 2:
        return out
    at: dict[str, int] = {}
    for line in sb.splitlines():
        m = re.search(r"(?<![\d.])(\d{1,3}):(\d{1,3})(?![\d])", line)
        arrow = re.search(r"(?:→|->)\s*(.+)$", line)
        if not m or not arrow:
            continue
        sec = int(m.group(1)) * 60 + int(m.group(2))
        for tok in re.findall(r"[A-Za-z0-9_.\-]+", arrow.group(1)):
            if tok in ids and tok not in at:
                at[tok] = sec
    if len(at) < len(ids) / 2:
        return out
    used: dict[str, int] = {}
    new_of: dict[str, str] = {}
    taken = {i for i in ids if i not in at}
    for f in frames:
        old = str(f.get("id") or "")
        if old not in at:
            continue
        base = f"{at[old] // 60}.{at[old] % 60:02d}"
        n = used.get(base, 0)
        nid = base if n == 0 else f"{base}_{'bcdefghijklmnopqrstuvwxyz'[min(n - 1, 24)]}"
        while nid in taken:
            n += 1
            nid = f"{base}_{'bcdefghijklmnopqrstuvwxyz'[min(n - 1, 24)]}"
        used[base] = n + 1
        taken.add(nid)
        new_of[old] = nid
        f["id"] = nid
    if new_of:
        pat = re.compile(r"(?<![A-Za-z0-9_.\-])(" + "|".join(re.escape(k) for k in sorted(new_of, key=len, reverse=True)) + r")(?![A-Za-z0-9_\-])")
        out["storyboard"] = "\n".join(
            (l[:a.start()] + pat.sub(lambda m: new_of[m.group(1)], l[a.start():])) if (a := re.search(r"→|->", l)) else l
            for l in sb.splitlines())
        print(f"storyboard: frames named by time ({len(new_of)}): " + ", ".join(f"{k}→{v}" for k, v in list(new_of.items())[:8]), flush=True)
    return out


def storyboard(theme_dir: pathlib.Path, script: str, look: dict, notes: str = "", *,
               episode_transcript: dict | None = None) -> dict:
    out = timestamp_ids(_storyboard(theme_dir, script, look, notes, episode_transcript=episode_transcript))
    sp = (out or {}).get("spec")
    if isinstance(sp, dict) and isinstance(sp.get("frames"), list):
        sp["frames"] = sentence_case.frames(sp["frames"], script)
    return out


def _storyboard(
    theme_dir: pathlib.Path,
    script: str,
    look: dict,
    notes: str = "",
    *,
    episode_transcript: dict | None = None,
) -> dict:
    if is_z1_hindi_theme(theme_dir):
        msg = _inject_transcript(
            (
            f"Notes: {notes or 'none'}\n\n"
            "GRAPHICS STUDIO RULES (Zero1 Hindi IP):\n"
            "- storyboard: the full SKILL.md Step 2 output (WORLD BIBLE line, then every beat as #N ~time [set] / VO / Cue / "
            "Text · Moves · Frames · Make), then numbers→frames, sources→frames, plates/assets/gen list, rubric scores, flags.\n"
            "- spec.frames: one frame per frame id named in the storyboard (states as _b, _c), types from spec_format.md, "
            "every frame with section + name. Match examples/example_spec.json field shapes.\n"
            "- spec.gen: a prompt for EVERY gen:<key> used (≤ ~25 new plates). Prefer asset:plates/<file> when a past set "
            "really matches the beat; new cities/regions are always gen:.\n"
            "- spec.arjun: the episode's default Arjun variant.\n"
            "- SCOPE: the script may be only part of an episode. Do not invent sections it does not contain (no extra "
            "intro, SOP, chapter cards, recap, bonus checklist or outro). Within the lines it does contain, follow the "
            "skill fully: states, camera moves, new sets and callbacks to earlier lines, exactly as the gold corpora do.\n"
            "- Copy every number from the script exactly, Indian grouping; fix script typos.\n\n"
            f"SCRIPT:\n{script}"
            ),
            episode_transcript,
        )
        out = _call_storyboard(theme_dir, msg, sb_tool=Z1H_SB_TOOL)
        out = patch_until_clean(theme_dir, out, "zero1-hindi-graphics", script)
        return out
    if is_gold_theme(theme_dir):
        msg = _inject_transcript(
            (
            f"Notes: {notes or 'none'}\n\n"
            "GRAPHICS STUDIO RULES (Zero1 · OG Gold):\n"
            "- First storyboard line: the hero (gold) and the order of sections (SKILL.md Step 2).\n"
            "- storyboard: one row per beat \"~m:ss – FSS / OST / anchor note / footage / SC – <line> → <frame id>\" "
            "(no → for beats with no designed frame). Anchor notes give the exact on-screen text.\n"
            "- spec.frames: one per designed beat, id = its timestamp m.ss (0.24, 1.06; a second state 1.06_b), mode fss or "
            "osa / ost (with plate), items[] per spec_format.md, patterns from examples/example_spec.json.\n"
            "- spec.look: {\"bg\": \"dark\", \"plate\": <the main presenter plate>}.\n"
            "- Density: about one designed frame per 60–90 spoken words; anchor frames ≈ 1 per 150 words.\n\n"
            f"SCRIPT:\n{script}"
            ),
            episode_transcript,
        )
        out = _call_storyboard(theme_dir, msg, sb_tool=GOLD_SB_TOOL)
        out = patch_until_clean(theme_dir, out, GOLD_THEME, script)
        return out
    if is_hindi_fa_theme(theme_dir):
        msg = _inject_transcript(
            (
            f"Notes: {notes or 'none'}\n\n"
            "GRAPHICS STUDIO RULES (Varsity Hindi Elements):\n"
            "- spec.frames[]: each graphic beat with id (timestamp like 0.21), mode, and els[] from spec_format.md.\n"
            "- Modes: fss (full set), osa / osa_center (presenter), blur, takeaways.\n"
            "- Footage, screen, repeat → storyboard string only — NOT in spec.frames.\n"
            "- Characters via type char; buildings/props from assets/; logos via type logo.\n"
            "- Match examples/example_spec.json density; on-screen copy in English.\n\n"
            "Follow SKILL.md + references/spec_format.md + references/storyboard_rules.md.\n\n"
            f"SCRIPT:\n{script}"
            ),
            episode_transcript,
        )
        out = _call_storyboard(theme_dir, msg, sb_tool=HI_FA_SB_TOOL)
        out = patch_until_clean(theme_dir, out, "varsity-hindi-fa-graphics", script)
        return out
    if is_hindi_charts_theme(theme_dir):
        msg = _inject_transcript(
            (
            f"Notes: {notes or 'none'}\n\n"
            "GRAPHICS STUDIO RULES (Varsity Hindi Charts):\n"
            "- spec.frames[]: each graphic beat with id (timestamp like 2.49), mode, and items from spec_format.md.\n"
            "- Modes: side (presenter left), main (centre cam), fss (charts), blur (tables), scene (plates/scene_*), takeaways.\n"
            "- Footage, screen, repeat → storyboard string only — NOT in spec.frames.\n"
            "- Use kite/diagram/mini for charts; roto/title/bullets for teaching beats; assets from props/ and plates/.\n"
            "- Match examples/example_spec.json density; green/red only on candle/bar bodies.\n\n"
            "Follow SKILL.md + references/spec_format.md + references/storyboard_rules.md + studio_brief.md.\n\n"
            f"SCRIPT:\n{script}"
            ),
            episode_transcript,
        )
        out = _call_storyboard(theme_dir, msg, sb_tool=HI_SB_TOOL)
        out = patch_until_clean(theme_dir, out, "varsity-hindi-graphics", script)
        return out
    if is_zo_product_theme(theme_dir):
        plate_hint = ""
        if isinstance(look, dict) and look.get("plate") and look.get("plate") not in ("default", ""):
            plate_hint = f"- Project look.plate is {look['plate']!r} — use on anchor frames unless a frame needs another key from anchor_plates.md.\n"
        else:
            plate_hint = "- Set spec.look.plate to m1_wide_centre (or f1_centre_circle for female-anchor concept videos) per anchor_plates.md.\n"
        msg = _inject_transcript(
            (
            f"Notes: {notes or 'none'}\n\n"
            "Make the graphics for this video following SKILL.md exactly.\n"
            "Frame ids are the beat's timestamp m.ss (0.24, 1.06; a second frame at the same time 1.06_b), from the "
            "transcript when there is one, else estimated from the script at ~150 words a minute; every storyboard row "
            "starts with its ~m:ss and ends → frame id.\n"
            "\n"
            f"SCRIPT:\n{script}"
            ),
            episode_transcript,
        )
        out = _call_storyboard(theme_dir, msg, sb_tool=ZO_SB_TOOL)
        from mf_studio import compact_zo_spec_for_studio

        spec = compact_zo_spec_for_studio(out.get("spec") or {})
        if isinstance(look, dict) and look.get("plate"):
            lk = spec.setdefault("look", {})
            if isinstance(lk, dict):
                lk.setdefault("plate", look["plate"])
        out["spec"] = spec
        def _zo_fin(sp):
            sp = compact_zo_spec_for_studio(sp)
            if isinstance(look, dict) and look.get("plate") and isinstance(sp.get("look"), dict):
                sp["look"].setdefault("plate", look["plate"])
            return sp
        out = patch_until_clean(theme_dir, out, "zo-product-graphics", script, finalize=_zo_fin)
        return out
    if is_mf_theme(theme_dir):
        look_line = (look.get("look_line") or "").strip()
        if is_reel_theme(theme_dir):
            msg = _inject_transcript(
                (
                f"Spec root look (one line — copy into spec.look): {look_line or 'Theme A · Cream Editorial per SKILL'}\n"
                f"Notes: {notes or 'none'}\n\n"
                "GRAPHICS STUDIO RULES (Zero1 reel):\n"
                "- Canvas 1080×1920. spec.frames ONLY for static graphics: fss, html, ost, anchor.\n"
                "- Do NOT put footage, screen, or repeat in spec.frames — storyboard text only.\n"
                "- Frame ids = the beat's timestamp m.ss (0.05, 0.12; same time again 0.12_b), from the transcript or estimated "
                "at ~150 words a minute; storyboard rows start ~m:ss and end → frame id. Each graphic needs rich `html` (centred safe zone).\n"
                "- Copy numbers exactly from script / data sheet. One theme for the whole reel.\n"
                "- Use data-mf-path on major blocks in html for studio layer editing.\n\n"
                "Follow SKILL.md + references/spec_format.md + Reel_Graphics_Rules.md.\n\n"
                f"SCRIPT:\n{script}"
                ),
                episode_transcript,
            )
        else:
            msg = _inject_transcript(
                (
                f"Spec root look (one line — copy into spec.look): {look_line or 'anchor right · GIFT City house style per SKILL'}\n"
                f"Notes: {notes or 'none'}\n\n"
                "GRAPHICS STUDIO RULES (critical):\n"
                "- spec.frames must ONLY include beats that become PNG graphics: scene, ribbon, sop, table, cycle, points, definition, anchor, html.\n"
                "- Do NOT put footage, screen, or repeat in spec.frames — those beats go ONLY in the storyboard string (with timestamps, no → frame id).\n"
                "- Match the density and layout quality of scenes/gift_city_spec.json (hero assets, pills, tables, logo cards — not empty shells).\n"
                "- Most of the video stays on footage; a graphic only when SKILL Step 3 says graphic/screen.\n"
                "- Copy numbers exactly from the script.\n"
                "- Pills: purple #5b55e6 gradient, white pill text (house.css); no green pill styling in spec HTML.\n"
                f"{MF_PICTURE_RULE}\n"
                "Follow SKILL.md + references/spec_format.md + gift_city_breakdown.md.\n\n"
                f"SCRIPT:\n{script}"
                ),
                episode_transcript,
            )
        out = _call_storyboard(theme_dir, msg, sb_tool=MF_SB_TOOL)
        if not is_reel_theme(theme_dir) and isinstance(out.get("spec"), dict):
            out = mf_fix_pictures(theme_dir, out, script)
        return out

    props = look.get("props") or ([look["prop"]] if look.get("prop") and look.get("prop") != "none" else [])
    msg = _inject_transcript(
        (
        f"Look (copy into spec.look): {json.dumps(look)}\n"
        f"Topic props — first only as corner dressing; all checked guide OSA kit choices: {json.dumps(props if props else [])}\n"
        f"Notes: {notes or 'none'}\n\n"
        f"{_graphics_mix_rules(look)}"
        f"Follow app_storyboard_overrides.md + studio_brief.md: tag each beat OST/OSA/FSS in storyboard; spec must match tags.\n"
        f"Copy numbers exactly from the script.\n\nSCRIPT:\n{script}"
        ),
        episode_transcript,
    )
    out = _call_storyboard(theme_dir, msg)
    out["spec"] = enrich_spec(_merge_user_look(out.get("spec") or {}, look), out.get("storyboard") or "")
    out = patch_until_clean(
        theme_dir, out, "varsity-english", script,
        finalize=lambda sp: enrich_spec(_merge_user_look(sp, look), out.get("storyboard") or ""),
    )
    return out


PAGE_TOOL = {
    "name": "submit_page",
    "description": "The frame's full page HTML after the change.",
    "input_schema": {"type": "object", "properties": {"page": {"type": "string", "description": "the whole page, from <!doctype html> to </html>"}},
                     "required": ["page"]},
}


PAGE_PATCH_TOOL = {
    "name": "submit_changes",
    "description": "Only the changes to the page, element by element (elements are named by their data-e).",
    "input_schema": {"type": "object", "properties": {"ops": {"type": "array", "items": {"type": "object", "properties": {
        "op": {"type": "string", "enum": ["replace", "delete", "insert", "add", "css"],
               "description": "replace: the element's whole new markup; delete: remove it; insert: new markup before / after it or "
                              "inside it at the end; add: new markup at the end of the page; css: extra CSS rules for the page"},
        "e": {"type": "string", "description": "the data-e of the element (replace, delete, insert)"},
        "where": {"type": "string", "enum": ["before", "after", "inside"]},
        "html": {"type": "string", "description": "markup for replace / insert / add"},
        "css": {"type": "string"}}, "required": ["op"]}}}, "required": ["ops"]},
}


def edit_page(theme_dir: pathlib.Path, page: str, ask: str, *, focus: str | None = None, ref_src: str | None = None,
              ref_image: tuple[str, bytes] | None = None, focus_path: str | None = None) -> str:
    """A frame kept as a fixed design (its own page HTML): one small edit, in the kit's house style.

    Claude reads the page with its embedded pictures and fonts swapped for short placeholders (an imported page is
    megabytes of base64) and sends back only the elements it changes; they are applied here. Should that fail, the
    older way (the whole page back, still without the embedded data) is tried once."""
    import base64
    import page_html
    small, keep = page_html.shrink(page)
    head = ""
    if ref_src:
        head += f"The attached picture is saved at {ref_src}: use that path for it (as an <img src> or url()).\n"
    rules = ("Rules: keep every other element, its position, its words and its styles unchanged; keep all relative links "
             "and every data:x/kept-N placeholder exactly as written (they stand for embedded pictures and fonts); no "
             "<script>; use the kit's fonts and colours (SKILL.md). New text goes in its own element, absolutely positioned "
             "where it fits without covering other content.")

    def content_with(text):
        c: list = []
        if ref_image:
            c.append({"type": "image", "source": {"type": "base64", "media_type": ref_image[0],
                                                   "data": base64.standard_b64encode(ref_image[1]).decode()}})
        c.append({"type": "text", "text": text})
        return c

    try:
        marked = page_html.tagged(small)
        msg = ("This frame is a fixed 1920x1080 design kept as one HTML page (below); every element has a data-e name. "
               "Make this change and send ONLY the changes with submit_changes (never the whole page).\n"
               f"Change: {ask}\n")
        if focus_path:
            msg += f'The change is about the element data-e="{focus_path}"; leave every other element as it is.\n'
        elif focus:
            msg += f"Change only this element (leave every other element exactly as it is):\n{page_html.shrink(focus)[0][:6000]}\n"
        msg += head + rules + f"\n\nPAGE:\n{marked}"
        if _tool_choice("submit_changes")["type"] == "auto":
            msg += "\n\nRespond only by calling the submit_changes tool."
        r = _messages_create(label="edit-page", model=LIGHT_MODEL, max_tokens=8000, system=_system(theme_dir),
                             tools=[PAGE_PATCH_TOOL], tool_choice=_tool_choice("submit_changes"),
                             messages=[{"role": "user", "content": content_with(msg)}])
        ops = _tool_input(r, "submit_changes").get("ops") or []
        if not ops:
            raise ValueError("Claude sent back no change")
        out = page_html.apply_ops(small, ops)
    except Exception as e:
        print(f"edit-page: element changes failed ({e}); asking for the whole page", flush=True)
        msg = ("This frame is a fixed 1920x1080 design kept as one HTML page (below). Make this change and return the "
               "WHOLE page with submit_page.\n" f"Change: {ask}\n")
        if focus:
            msg += f"Change only this element (leave every other element exactly as it is):\n{page_html.shrink(focus)[0][:6000]}\n"
        msg += head + rules + ' Keep <body data-page="1">.' + f"\n\nPAGE:\n{small}"
        if _tool_choice("submit_page")["type"] == "auto":
            msg += "\n\nRespond only by calling the submit_page tool."
        r = _messages_create(label="edit-page", model=LIGHT_MODEL, max_tokens=min(32000, 4000 + len(small) // 2),
                             system=_system(theme_dir), tools=[PAGE_TOOL], tool_choice=_tool_choice("submit_page"),
                             messages=[{"role": "user", "content": content_with(msg)}])
        out = str(_tool_input(r, "submit_page").get("page") or "")
        if "<body" not in out.lower():
            raise ValueError("Claude sent back no page")
    out = page_html.unshrink(out, keep)
    out = re.sub(r"<script\b[^>]*>.*?</script>", "", out, flags=re.S | re.I)
    if 'data-page="1"' not in out:
        out = re.sub(r"<body\b", '<body data-page="1"', out, count=1, flags=re.I)
    return out


def edit_frame(
    theme_dir: pathlib.Path,
    frame: dict,
    look: dict,
    ask: str,
    ref_asset_src: str | None = None,
    ref_image: tuple[str, bytes] | None = None,
    *,
    replace_illustration: bool = False,
    smart_reference: bool = True,
    flat_paste: bool = False,
    regenerate: bool = False,
    storyboard_line: str = "",
    storyboard_full: str = "",
    gen_entries: dict | None = None,
) -> dict:
    import base64

    tool = "submit_frame"
    if is_z1_hindi_theme(theme_dir):
        return _edit_z1_frame(theme_dir, frame, ask, ref_image, regenerate, storyboard_line, storyboard_full,
                              gen_entries or {})
    if is_zo_product_theme(theme_dir) and isinstance(frame.get("html"), str) and frame["html"].strip():
        return _edit_zo_html_frame(theme_dir, frame, ask, ref_image, regenerate, storyboard_line)
    if is_mf_theme(theme_dir) or is_zo_product_theme(theme_dir) or is_gold_theme(theme_dir):
        kit = "Product IP" if is_zo_product_theme(theme_dir) else ("OG Gold" if is_gold_theme(theme_dir) else "MF")
        sb_excerpt = (storyboard_full or "")[:6000]
        if regenerate:
            msg = (
                f"Storyboard line: {storyboard_line or '(none)'}\nContext:\n{sb_excerpt or '(none)'}\n\n"
                f"Current frame JSON ({kit} spec — keep id unless asked):\n"
                f"{json.dumps(frame, ensure_ascii=False)}\n\n"
                "REGENERATE this frame for the same beat. Match references/spec_format.md.\n"
                "Make a visibly fresh version vs the current JSON: change layout emphasis, headline/sub copy, "
                "card labels, or component params while keeping the same beat facts and script numbers.\n"
            )
            if is_zo_product_theme(theme_dir):
                msg += (
                    "Zo Product IP: keep valid plate from anchor_plates.md; anchor = one primary item when possible. "
                    "~90% kit components, ~10% fresh copy vs the current JSON.\n"
                )
        else:
            msg = (
                f"Current frame JSON:\n{json.dumps(frame, ensure_ascii=False)}\n\n"
                f"Change requested: {ask}\n"
            )
        msg += "\nReturn the whole edited frame via submit_frame only."
        if _tool_choice(tool)["type"] == "auto":
            msg += f"\n\nRespond only by calling the {tool} tool."
        content = msg
        if ref_image:
            media, raw = ref_image
            content = [
                {"type": "image", "source": {"type": "base64", "media_type": media, "data": base64.standard_b64encode(raw).decode()}},
                {"type": "text", "text": msg},
            ]
        return _frame_call("edit", 8000 if regenerate else 5000, tool, model=LIGHT_MODEL, system=_system(theme_dir),
                           tools=[FRAME_TOOL], tool_choice=_tool_choice(tool), messages=[{"role": "user", "content": content}])

    if regenerate:
        n_items = len(frame.get("items") or [])
        sb_excerpt = (storyboard_full or "")[:6000]
        msg = (
            f"Look: {json.dumps(look)}\n"
            f"Storyboard line for this frame: {storyboard_line or '(none)'}\n"
            f"Full storyboard doc (context):\n{sb_excerpt or '(none)'}\n\n"
            f"Current frame JSON (rebuild this beat — do NOT shrink to one icon):\n"
            f"{json.dumps(frame, ensure_ascii=False)}\n\n"
            "REGENERATE this frame for the same beat and frame id.\n"
            "Requirements:\n"
            f"- Prior frame had {n_items} items — regenerated frame must match storyboard richness (headers, points, tables, cards), not a single asset.\n"
            "- Follow the storyboard line tag (OST/OSA/FSS) and example_spec.json density for that tag.\n"
            "- Change kit paths and layout vs current, but include ALL content types the beat needs.\n"
            "- Do not default to broker building + person unless the storyboard line explicitly asks for that OSA pair.\n"
            "- Keep script numbers and htab copy from storyboard/script.\n"
        )
    else:
        msg = (
            f"Look: {json.dumps(look)}\nCurrent frame JSON:\n{json.dumps(frame, ensure_ascii=False)}\n\n"
            f"Change requested by the team member: {ask}\n"
            "For `cards` layers: use `active` null (all visible, none dimmed) or a 0-based index for one highlight — "
            "not active:\"all\". Size via `scale` (e.g. 1.3) and/or `card_w` on the cards item; do not invent `fade` unless dimming one card.\n"
        )
    if ref_image and smart_reference and not flat_paste:
        msg += (
            "\nREFERENCE IMAGE (vision) — SMART mode:\n"
            "1. Identify the PRIMARY subject the user wants on the frame (one role: building, person, chart, document…).\n"
            "2. Ignore extra clutter in the photo (background, secondary icons, text in the screenshot) unless the ask names them.\n"
            "3. Map the primary subject to the closest transparent PNG in assets/INDEX.md (setA/setB/setC paths only).\n"
            "4. If replacing: remove existing `asset`/`person` for that role, then add kit items — NOT the full upload as one flat PNG.\n"
            f"5. Do NOT set any asset src to \"{ref_asset_src or 'uploads/ref_*'}\" — uploads are for your eyes only in smart mode.\n"
            "6. Use `person` for characters, `asset` for buildings/props; match example_spec.json density.\n"
        )
        if replace_illustration:
            msg += (
                "7. REPLACE is on: the JSON you receive already has asset/person removed — add ONLY the new kit-mapped "
                "illustration(s). Do not re-add removed buildings/people. Remove stray html/cards/bars/popup overlays "
                "unless the ask keeps them.\n"
            )
        props = look.get("props") or []
        if props:
            msg += f"8. Video topic props (prefer matching INDEX motifs when mapping reference): {json.dumps(props)}\n"
    elif ref_asset_src and flat_paste:
        msg += (
            f"\nFLAT PASTE: remove existing asset/person if replacing, then exactly ONE asset with "
            f"\"src\": \"{ref_asset_src}\" on the floor (~480px h).\n"
        )
    elif ref_asset_src:
        msg += f"\nReference file saved at assets/{ref_asset_src} (use only if flat paste or user says paste literally).\n"
    if not regenerate:
        msg += (
            "\nReturn the whole edited frame via submit_frame. Keep everything not mentioned unchanged. "
            "Layout: FSS calc_table/glass_table can use w, widths, person_left. "
            "Use INDEX paths for illustrations."
        )
    else:
        msg += "\nReturn the whole regenerated frame via submit_frame only."
    if _tool_choice(tool)["type"] == "auto":
        msg += f"\n\nRespond only by calling the {tool} tool."
    if ref_image:
        media, raw = ref_image
        content = [
            {
                "type": "image",
                "source": {"type": "base64", "media_type": media, "data": base64.standard_b64encode(raw).decode()},
            },
            {"type": "text", "text": msg},
        ]
    else:
        content = msg
    return _frame_call("edit", 8000 if regenerate else 5000, tool, model=LIGHT_MODEL, system=_system(theme_dir),
                       tools=[FRAME_TOOL], tool_choice=_tool_choice(tool), messages=[{"role": "user", "content": content}])


def describe_asset(raw: bytes, media: str, name: str) -> str:
    """Skill configuration: a draft of the one line Claude reads to know when to use a picture ("orange folder with
    papers: a fund, a portfolio, a document set"). The person checks it before it is saved."""
    import base64
    msg = (f"This picture is being added to a video-graphics kit's asset library under the name \"{name}\".\n"
           "Write ONE line for the kit's asset index: what it shows, then a colon, then the moments it suits "
           "(e.g. 'orange folder with papers: a fund, a portfolio, a document set'). At most 18 words, no quotes, "
           "nothing else.")
    r = _messages_create(label="describe-asset", max_tokens=200, model=LIGHT_MODEL, messages=[{"role": "user", "content": [
        {"type": "image", "source": {"type": "base64", "media_type": media, "data": base64.standard_b64encode(raw).decode()}},
        {"type": "text", "text": msg}]}])
    txt = "".join(getattr(b, "text", "") for b in getattr(r, "content", []) or []).strip().strip('"').splitlines()
    return (txt[0] if txt else "").strip()[:200]
