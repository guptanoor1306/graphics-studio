"""Item ids: a fixed, short id on each piece of a frame that can be animated on its own (each point of a list, each card,
coin, date, bar, notification), so LA Studio can find "point 3" by its id instead of guessing from layer names.

The export (exporter.py) runs ITEM_JS on every rendered frame and writes data-item="point-3" on those pieces. The
storyboard CSV (storyboard_csv.py) names the same ids in its `actions` column. Both sides take the noun from NOUN_RULES
below, so "reveal 3" in the storyboard and the third point in the frame agree.
"""
from __future__ import annotations

import json
import re

# the first rule whose word appears in a block's type / class names gives its pieces' noun
NOUN_RULES: list[tuple[str, str]] = [
    ("nlabel", "point"), ("list", "point"), ("recap", "point"), ("bullet", "point"),
    ("coin", "coin"), ("card", "card"), ("people", "card"), ("catgrid", "card"), ("episode", "card"),
    ("calendar", "date"), ("date", "date"), ("month", "date"),
    ("notif", "notice"), ("notice", "notice"), ("alert", "notice"), ("toast", "notice"),
    ("table", "row"), ("rows", "row"),
    ("bar", "bar"), ("chart", "bar"), ("updown", "bar"),
    ("pie", "slice"), ("donut", "slice"), ("slice", "slice"),
    ("pill", "pill"), ("tab", "pill"),
    ("timeline", "step"), ("step", "step"),
    ("acronym", "word"),
    ("list", "point"), ("recap", "point"), ("check", "point"), ("point", "point"), ("bullet", "point"),
    ("option", "point"), ("takeaway", "point"), ("quiz", "point"), ("item", "point"),
]


def noun_for(words: str) -> str:
    w = (words or "").lower()
    for k, n in NOUN_RULES:
        if k in w:
            return n
    return "item"


# what a piece of a frame is called in the storyboard text ("5 points", "twelve coins", "the 3rd card")
SB_NOUNS = {"point": "point", "points": "point", "item": "point", "items": "point", "line": "point", "lines": "point",
            "coin": "coin", "coins": "coin", "card": "card", "cards": "card", "date": "date", "dates": "date",
            "notification": "notice", "notifications": "notice", "notice": "notice", "bar": "bar", "bars": "bar",
            "row": "row", "rows": "row", "step": "step", "steps": "step", "pill": "pill", "pills": "pill",
            "option": "point", "options": "point", "reason": "point", "reasons": "point", "decision": "point",
            "decisions": "point", "tip": "point", "tips": "point", "box": "card", "boxes": "card"}

_TEXT_KEYS = ("text", "label", "title", "name", "value", "word", "caption", "lead")


def _txt(x) -> str:
    if isinstance(x, str):
        return re.sub(r"(\+\+|__|\*\*|\{o:|\})", "", x).replace("|", " ").strip()
    if isinstance(x, dict):
        for k in _TEXT_KEYS:
            if isinstance(x.get(k), str) and x[k].strip():
                return _txt(x[k])
    return ""


def frame_items(frame: dict | None) -> dict:
    """The repeated pieces of a frame from its spec (what ITEM_JS finds in the picture, in the same order):
    {"noun": "point", "texts": [...]} or {} when the frame has none."""
    if not isinstance(frame, dict):
        return {}

    def walk(node, typ):
        if isinstance(node, dict):
            t = str(node.get("t") or node.get("type") or "")
            for k, v in node.items():
                if isinstance(v, list) and len(v) >= 2 and all(isinstance(x, (str, dict)) for x in v):
                    texts = [_txt(x) for x in v]
                    if sum(1 for x in texts if x) >= 2 and k not in ("frames",):
                        n = noun_for(t or typ)
                        return {"noun": n if n != "item" else noun_for(k), "texts": texts}   # the block's type first, then the list's name
                r = walk(v, t or typ)
                if r:
                    return r
        elif isinstance(node, list):
            for x in node:
                r = walk(x, typ)
                if r:
                    return r
        return {}

    top = frame.get("items") or frame.get("els") or frame.get("elements") or []
    if isinstance(top, list):
        for blk in top:      # a block's own list (a recap's points), not the frame's list of blocks
            r = walk(blk, "")
            if r:
                return r
    return {}


# runs in the rendered frame (before the export flattens it): data-item on each repeated piece and on the heading
ITEM_JS = r"""(rules) => {
  const noun = w => { w = String(w || '').toLowerCase(); for (const [k, n] of rules) if (w.includes(k)) return n; return 'item'; };
  const skip = el => el.closest('.plate, .decor, .deco, [data-decor], [aria-hidden="true"]') || el.ownerSVGElement;
  const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width >= 6 && r.height >= 6 && s.display !== 'none' && s.visibility !== 'hidden'; };
  const real = el => (el.innerText || '').trim() || [...el.querySelectorAll('img, svg, canvas')].concat(el.matches('img, svg, canvas') ? [el] : []).some(x => { const r = x.getBoundingClientRect(); return r.width >= 30 && r.height >= 30; });
  const STATE = /^(hl|highlight|active|on|off|sel|selected|dim|done|current|up|down|first|last|blue|orange|green|red|yellow|purple|pink|grey|gray|dark|light|big|small)$/i;
  const sig = el => el.tagName + (['TR', 'LI'].includes(el.tagName) ? '' : '.' + ([...el.classList].find(c => !STATE.test(c)) || ''));   // (its colour / state classes differ: blue, orange, active, hl)
  const head = el => el.matches('th, thead, thead *');   // a table's header row is never an item
  const typeOf = el => { const t = el.closest('[data-zo-t], [data-layer-type], [data-type], [data-t]');
    return t ? (t.dataset.zoT || t.dataset.layerType || t.dataset.type || t.dataset.t || '') : ''; };
  const used = {}, root = document.querySelector('#stage') || document.body;
  const tagSet = (set) => {
    const p = set[0].parentElement, t = typeOf(p), cls = e => e.className && e.className.baseVal === undefined ? e.className : '';
    let n = t ? noun(t) : 'item'; if (n === 'item') n = noun(cls(p) + ' ' + cls(set[0]));   /* the block's type first (the storyboard CSV reads the same type from the spec) */
    used[n] = (used[n] || 0) + 1; if (used[n] > 1) n = n + used[n];   // a second set of the same kind: row2-1, row2-2 (ids stay unique)
    /* a pie / bar chart's labels as value + name pairs (75% · Equity · 10% · Debt …): each pair is one slice / bar, and
       the chart's drawn slices take the same ids in the same order */
    const num = el => /^[\s+\-−₹$€%.,\d]+[%LKCrkm]*$/.test((el.innerText || '').trim());
    const pairs = ['slice', 'bar'].some(x => n.startsWith(x)) && set.length >= 4 && set.length % 2 === 0 && set.every(e => !e.children.length)
      && set.every((e, i) => num(e) === num(set[i % 2]) ) && num(set[0]) !== num(set[1]);
    if (pairs) {
      set.forEach((el, i) => { el.dataset.item = n + '-' + (Math.floor(i / 2) + 1); });
      const svg = p.querySelector('svg'), parts = svg ? [...svg.querySelectorAll('path, rect, circle')].filter(x => { const f = getComputedStyle(x).fill; return f && f !== 'none'; }) : [];
      if (parts.length === set.length / 2) parts.forEach((x, i) => { x.dataset.item = n + '-' + (i + 1); });
      return;
    }
    set.forEach((el, i) => { el.dataset.item = n + '-' + (i + 1); });
  };
  const sets = [];
  const repeated = (el) => {
    const kids = [...el.children].filter(k => !skip(k) && !head(k) && vis(k));
    const by = {}; kids.forEach(k => { (by[sig(k)] = by[sig(k)] || []).push(k); });
    const cand = Object.values(by).filter(s => s.length >= 2 && s.filter(real).length >= 2).sort((a, b) => b.length - a.length);
    const worded = cand.filter(s => s.every(e => (e.innerText || '').trim()))[0];   // pieces with words (list points among pictures)
    if (worded && worded.length >= 3) return { best: worded, kids };
    if (el === root) return { best: null, kids };   // on the stage itself only labels with words count (not its pictures and shapes)
    const best = cand[0];
    return best && best.length >= Math.max(2, kids.length * 0.5) ? { best, kids } : { best: null, kids };
  };
  const inner = el => { const q = [el]; while (q.length) { const x = q.shift(); if (x !== el) { const r = repeated(x); if (r.best) return r.best; } q.push(...[...x.children].filter(k => !skip(k) && vis(k))); } return null; };
  const look = (el) => {
    const { best, kids } = repeated(el);
    if (best) {   // the outermost repeated pieces: their insides stay theirs
      /* a chart made of small charts (up / down panels, each with its bars): the items are the bars, each with its value
         and label - "each bar is one item" - not the panels */
      const t = noun(typeOf(best[0]) + ' ' + (best[0].parentElement.className || ''));
      const subs = ['bar', 'slice'].includes(t) ? best.map(inner) : [];
      if (subs.length && subs.every(x => x && x.length >= 2)) { sets.push(subs.flat()); return; }
      sets.push(best); return;
    }
    kids.forEach(look);
  };
  look(root);   // (pieces can sit right on the stage: a kit that places each label itself)
  sets.forEach(tagSet);
  /* a line chart: each line (its own stroke in the chart's drawing) is an item, line-1, line-2 … left to right by where it starts */
  root.querySelectorAll('svg').forEach(svg => {
    if (skip(svg.parentElement || svg) || svg.closest('[data-item]')) return;
    if (!/chart|line|graph|trend|plot/i.test(typeOf(svg) + ' ' + (svg.parentElement.className || '') + ' ' + (svg.getAttribute('class') || ''))) return;   // only a chart's drawing
    const r = svg.getBoundingClientRect(); if (r.width < 300 || r.height < 150) return;
    const lines = [...svg.querySelectorAll('polyline, path, line')].filter(x => { const cs = getComputedStyle(x), b = x.getBoundingClientRect();
      return cs.stroke && cs.stroke !== 'none' && (cs.fill === 'none' || cs.fill === 'transparent' || x.tagName === 'polyline' || x.tagName === 'line') && b.width >= 0.4 * r.width; });
    if (lines.length < 1) return;
    let n = 'line'; used[n] = (used[n] || 0) + 1; if (used[n] > 1) n = n + used[n];
    lines.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).forEach((x, i) => { x.dataset.item = n + '-' + (i + 1); });
  });
  const h = [...root.querySelectorAll('.heading, .title, h1, h2, [data-zo-t="heading"], [data-layer-type="heading"], [data-zo-t*="title"] [class*="title"]')].find(e => !skip(e) && vis(e) && !e.closest('[data-item]') && (e.innerText || '').trim());
  if (h) h.dataset.item = 'heading';
  /* a frame with no repeated pieces (most beside-presenter frames: a lead line and a big line, a caption and its second
     line): its first line of words is the heading and each other line is an item, line-1, line-2 … in reading order,
     so each one can come in on its own words. Up to 6 lines; a paragraph stays one piece. */
  if (!root.querySelector('[data-item]:not([data-item="heading"])')) {
    const leaves = [...root.querySelectorAll('*')].filter(e => !skip(e) && vis(e) && !head(e) && !e.closest('[data-item]')
      && [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())).map(e => { let b = e; while (b.parentElement && b.parentElement !== root && getComputedStyle(b).display === 'inline') b = b.parentElement; return b; });
    const blocks = [...new Set(leaves)].filter((e, i, a) => !a.some(o => o !== e && o.contains(e)));
    blocks.sort((a, b) => { const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); return (A.top - B.top) || (A.left - B.left); });
    if (blocks.length >= 2 && blocks.length <= 6) {
      let k = 0;
      blocks.forEach((b, i) => { if (i === 0 && !h) b.dataset.item = 'heading'; else if (!b.closest('[data-item="heading"]')) b.dataset.item = 'line-' + (++k); });
    } else if (blocks.length === 1 && !h) blocks[0].dataset.item = 'heading';
  }
  /* each piece made of several layers (a list row: its badge, icon and words) becomes one group in the PSD, named by its
     words, so Animate moves it as one; not where the person made their own groups */
  const own = '[data-psd-group], [data-psd-merge]', names = new Set();
  sets.flat().forEach(el => {
    if (el.closest(own) || el.querySelector(own)) return;
    const parts = [...el.querySelectorAll('*')].filter(x => !x.ownerSVGElement && x.tagName !== 'BR' && vis(x)).length;
    if (parts < 2) return;
    const c = el.cloneNode(true); c.querySelectorAll('svg, style, script').forEach(x => x.remove());   // its words, not an icon's
    let nm = (c.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32) || el.dataset.item;
    if (names.has(nm)) nm = nm + ' (' + el.dataset.item + ')'; names.add(nm);
    el.dataset.psdGroup = nm;
  });
  return document.querySelectorAll('[data-item]').length;
}"""


def item_js_args() -> str:
    return json.dumps(NOUN_RULES)
