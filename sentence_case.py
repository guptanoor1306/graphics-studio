"""Sentence case for on-screen text in generated frames ("3 key terms in debt funds", not "3 Key Terms In Debt Funds").

Only a string that reads as Title Case is changed: most of its words start with a capital. In it, a capitalised word
is lowered unless it is the first word (or starts a sentence / follows a colon, dash or quote), an acronym or mixed
case (YTM, FDs, iPhone), a known name (Zerodha, GIFT City, SEBI, months…), or a word the script itself writes with a
capital in the middle of a sentence (Reliance Industries Limited). ALL CAPS lines, Hindi and anything already in
sentence case are left as they are. Text the team typed by hand is never touched: only generated frames go through it.
"""
from __future__ import annotations

import re

# keys whose strings are not on-screen words
_SKIP_KEYS = {
    "id", "type", "t", "src", "asset", "bg", "why", "note", "notes", "vo", "time", "plate", "plate_own", "psd_names",
    "icon", "pill_icon", "decorset", "page", "kit_frame", "mode", "layout", "align", "anchor", "font", "color",
    "colour", "fill", "stroke", "shape", "kind", "style", "cls", "class", "path", "img", "image", "prop", "props",
    "plate_id", "gen", "frame_name", "prompt", "sb", "storyboard", "tag", "pos", "fsz", "theme", "look", "url", "href", "lang",
}
_NAMES = {
    "zerodha", "varsity", "kite", "coin", "console", "rainmatter", "zero1", "gift", "city", "india", "indian", "indians",
    "sebi", "rbi", "nse", "bse", "amfi", "nifty", "sensex", "rupee", "rupees", "dollar", "us", "usa", "uk", "american",
    "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november",
    "december", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "google", "apple",
    "amazon", "microsoft", "tesla", "reliance", "tata", "infosys", "hdfc", "icici", "sbi", "lic", "mumbai", "delhi",
    "bengaluru", "bangalore", "chennai", "kolkata", "gujarat", "arjun", "i", "ok", "ai", "inc", "ltd", "pvt", "limited", "co",
}
_WORD = re.compile(r"[A-Za-z][A-Za-z'’]*")
_SMALL = {"a", "an", "the", "and", "or", "but", "of", "in", "on", "at", "to", "for", "by", "vs", "via", "with", "from",
          "as", "is", "are", "per", "into", "than", "over", "up"}


def script_names(*texts: str) -> set[str]:
    """Words written with a capital in the middle of a sentence: names to keep."""
    out: set[str] = set()
    for t in texts:
        for sent in re.split(r"(?<=[.!?:\n])\s+|[\"“”‘’()\[\]–—-]", t or ""):
            ws = _WORD.findall(sent)
            for w in ws[1:]:
                if w[0].isupper() and not w.isupper():
                    out.add(w.lower())
    return out


def _is_title_case(words: list[str]) -> bool:
    big = [w for w in words if w.lower() not in _SMALL]
    if len(big) < 2:
        return False
    if all(w.isupper() for w in big):        # ALL CAPS: a style, kept
        return False
    caps = sum(1 for w in big[1:] if w[0].isupper())
    return caps >= max(1, round(0.6 * (len(big) - 1)))


def to_sentence(s: str, keep: set[str] | frozenset = frozenset()) -> str:
    if not isinstance(s, str) or not re.search(r"[A-Za-z]", s):
        return s
    words = _WORD.findall(s)
    if not _is_title_case(words):
        return s

    out, first, i = [], True, 0
    for m in _WORD.finditer(s):
        out.append(s[i:m.start()])
        gap = s[i:m.start()]
        w = m.group(0)
        if re.search(r"[.!?:\n\"“‘(–—]|(^|\s)-\s", gap):
            first = True
        lw = w.lower()
        base = re.sub(r"['’]s$", "", lw)
        if first and not out[:-1] and re.search(r"\d", gap):   # "3 Key Terms" → "3 key terms"
            first = False
        if first:
            out.append(w)
        elif (w[0].isupper() and w[1:] == w[1:].lower() and w != "I" and not s[m.end():m.end() + 1].isdigit()
              and base not in _NAMES and base not in keep):
            out.append(w[0].lower() + w[1:])
        else:
            out.append(w)
        first = False
        i = m.end()
    out.append(s[i:])
    return "".join(out)


_TAG = re.compile(r"(<[^>]*>)")


def _html(s: str, keep) -> str:
    """Text between tags only; a tag, a style or a script is never changed."""
    parts, out, skip = _TAG.split(s), [], False
    for p in parts:
        if p.startswith("<"):
            tl = p.lower()
            if tl.startswith(("<style", "<script")):
                skip = True
            elif tl.startswith(("</style", "</script")):
                skip = False
            out.append(p)
        else:
            out.append(p if skip else to_sentence(p, keep))
    return "".join(out)


def apply(obj, keep: set[str] | frozenset = frozenset(), key: str = ""):
    """Sentence case every on-screen string in a frame / spec (returns a new object)."""
    if isinstance(obj, dict):
        return {k: (v if k in _SKIP_KEYS else apply(v, keep, k)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [apply(v, keep, key) for v in obj]
    if isinstance(obj, str):
        if key in ("html", "svg") or ("<" in obj and ">" in obj):
            return _html(obj, keep)
        return to_sentence(obj, keep)
    return obj


def frames(frames_list: list, script: str = "", *, only_new_from: list | None = None) -> list:
    """Sentence case generated frames. only_new_from: frames as they were before (an edit) — a string the frame
    already had is left alone, so words the team typed stay as typed."""
    keep = script_names(script, *[f.get("vo", "") for f in frames_list if isinstance(f, dict)])
    if only_new_from is None:
        return [apply(f, keep) if isinstance(f, dict) else f for f in frames_list]
    old = set()

    def walk(o):
        if isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
        elif isinstance(o, str):
            old.add(o)
    walk(only_new_from)

    def ap(o, k=""):
        if isinstance(o, dict):
            return {kk: (v if kk in _SKIP_KEYS else ap(v, kk)) for kk, v in o.items()}
        if isinstance(o, list):
            return [ap(v, k) for v in o]
        if isinstance(o, str) and o not in old:
            return apply(o, keep, k)
        return o
    return [ap(f) if isinstance(f, dict) else f for f in frames_list]
