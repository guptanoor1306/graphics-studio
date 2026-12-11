(function () {

  /* Text layers: click selects, drag moves, double-click edits the words; Enter saves, Escape cancels.
     Shared by every kit (window.studioInline(el, save)); text used to be always-editable, which turned
     every drag on a text layer into a text selection. */
  window.studioInline = function (el, save) {
    if (!el || el.dataset.studioInline) return;
    el.dataset.studioInline = "1";
    el.classList.add("studio-inline-text");
    el.spellcheck = true;
    let before = "";
    el.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      before = el.innerText;
      el.contentEditable = "true";
      el.classList.add("studio-inline-edit");
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    });
    el.addEventListener("keydown", (e) => {
      if (el.contentEditable !== "true") return;
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); el.blur(); }
      if (e.key === "Escape") { el.innerText = before; el.blur(); }
    });
    el.addEventListener("blur", () => {
      if (el.contentEditable !== "true") return;
      el.contentEditable = "false";
      el.classList.remove("studio-inline-edit");
      const value = el.innerText.replace(/\u00a0/g, " ").trim();
      if (value !== before.replace(/\u00a0/g, " ").trim()) save(value);
    });
  };
  const useParentChrome = document.body.classList.contains("in-studio-iframe");
  const overlay = document.createElement("div");
  overlay.id = "studio-overlay";
  overlay.setAttribute("aria-hidden", "true");
  document.body.appendChild(overlay);

  function send(action, idx, layerEl) {
    if (idx == null || Number.isNaN(idx)) return;
    const payload = { studio: "edit", action, idx };
    if (layerEl) {
      const mp = layerEl.dataset.mfPath || layerEl.dataset.mfDrag;
      if (mp) payload.mfPath = mp;
      if (layerEl.dataset.cardIdx != null) {
        payload.cardIdx = parseInt(layerEl.dataset.cardIdx, 10);
      }
    }
    window.parent.postMessage(payload, "*");
  }

  function chip(label, idx, layerEl) {
    const el = document.createElement("div");
    el.className = "studio-chip";
    el.innerHTML =
      '<span class="studio-chip-label">' +
      label +
      '</span><span class="studio-chip-actions">' +
      '<button type="button" data-act="edit" title="Edit">✎</button>' +
      '<button type="button" data-act="replace" title="Replace">↻</button>' +
      '<button type="button" data-act="delete" title="Remove">×</button></span>';
    el.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        send(btn.dataset.act, idx, layerEl);
      });
    });
    return el;
  }

  function labelFor(el, idx) {
    if (window.StudioLayerRegistry) {
      return window.StudioLayerRegistry.layerLabel(el, idx);
    }
    const t = el.dataset.layerType || el.getAttribute("data-layer-type") || "layer";
    const short = el.dataset.layerLabel || "";
    if (el.dataset.cardIdx != null) {
      return short ? t + " · " + short : t + " #" + (parseInt(el.dataset.cardIdx, 10) + 1);
    }
    return short ? t + " · " + short : t + " #" + (idx + 1);
  }

  function registryLayers() {
    if (window.StudioLayerRegistry) {
      return window.StudioLayerRegistry.layersFromDocument();
    }
    return [...document.querySelectorAll("[data-spec-idx]")]
      .map((el) => {
        const r = el.getBoundingClientRect();
        const idx = parseInt(el.dataset.specIdx, 10);
        return {
          el,
          idx,
          type: el.dataset.layerType || "",
          label: labelFor(el, idx),
          mfPath: el.dataset.mfPath || el.dataset.mfDrag || null,
          cardIdx: el.dataset.cardIdx != null ? parseInt(el.dataset.cardIdx, 10) : null,
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        };
      })
      .filter((L) => L.width >= 2 && L.height >= 2);
  }

  let chipRaf = 0;
  function schedulePlaceChips() {
    if (chipRaf) return;
    chipRaf = requestAnimationFrame(() => {
      chipRaf = 0;
      placeChips();
    });
  }

  function placeChips() {
    overlay.innerHTML = "";
    const layers = registryLayers();
    if (!layers.length) {
      if (!(window.OPTS && window.OPTS.studioEdit && window.FRAME)) {
        const empty = document.createElement("div");
        empty.className = "studio-edit-empty";
        empty.textContent = "No tagged layers yet — wait a moment or use Layers on the right.";
        overlay.appendChild(empty);
      }
      emitLayerBoundsToParent();
      return;
    }
    if (useParentChrome) {
      emitLayerBoundsToParent();
      return;
    }
    let show = layers;
    if (useParentChrome && window.__studioSelected) {
      const sel = window.__studioSelected;
      show = layers.filter((L) => {
        if (L.idx !== sel.idx) return false;
        const a = L.mfPath || null;
        const b = sel.mfPath || null;
        return a === b;
      });
      if (!show.length) show = layers;
    }
    show.forEach((L) => {
      const el = L.el;
      const idx = L.idx;
      const c = chip(L.label || labelFor(el, idx), idx, el);
      let top = L.top - 4;
      let left = L.left;
      if (top < 4) top = L.top + L.height + 4;
      if (left + 160 > window.innerWidth) left = window.innerWidth - 168;
      c.style.top = top + "px";
      c.style.left = Math.max(4, left) + "px";
      overlay.appendChild(c);
    });
    if (!useParentChrome) placeResizeHandles();
    emitLayerBoundsToParent();
  }

  let lastBoundsSig = "";
  function emitLayerBoundsToParent() {
    if (!window.parent || window.parent === window) return;
    if (document.querySelector(".studio-dragging, .studio-resizing")) return;
    const layers = registryLayers().map((L) => ({
      idx: L.idx,
      type: L.type,
      label: L.label,
      mfPath: L.mfPath,
      cardIdx: L.cardIdx,
      resize: resizeMode(L.el),
      top: Math.round(L.top),
      left: Math.round(L.left),
      width: Math.round(L.width),
      height: Math.round(L.height),
    }));
    const sig = JSON.stringify(layers);
    if (sig === lastBoundsSig) return;
    lastBoundsSig = sig;
    window.parent.postMessage({ studio: "layer-bounds", layers }, "*");
  }

  const LAYER_RESIZE = {
    pill: "font",
    definition: "font",
    label: "font",
    point: "font",
    tile: "font",
    text: "font",
    callout: "font",
    num: "font",
    result_pill: "font",
    htab: "font",
    title: "font",
    table: "w",
    hero: "asset",
    prop: "asset",
    card: "asset",
    person: "person",
    asset: "asset",
    glass_table: "w",
    calc_table: "w",
    nlist: "w",
    points: "w",
    defcard: "w",
    popup: "w",
    bars: "wh",
  };

  function resizeMode(el) {
    if (!el) return "";
    if (el.dataset.resize) return el.dataset.resize;
    const t = el.dataset.layerType || "";
    return LAYER_RESIZE[t] || "";
  }

  function resizableLayer(el) {
    return !!resizeMode(el);
  }

  function widthBox(el) {
    return (
      el.querySelector(".glass, .card, .points, .nlist, .defcard, .def, .popup") || el
    );
  }

  function readTableFontSize(wrapper) {
    const table = wrapper.querySelector("table");
    if (!table) return null;
    return parseFloat(getComputedStyle(table).fontSize) || null;
  }

  function applyWidthResize(wrapper, newW, startW, startFs) {
    const min = 160;
    const max = 1700;
    newW = clamp(Math.round(newW), min, max);
    const box = widthBox(wrapper);
    box.style.width = newW + "px";
    box.style.maxWidth = newW + "px";
    const out = { w: newW };
    const table = wrapper.querySelector("table");
    if (table && startFs) {
      const fs = clamp(Math.round(startFs * (newW / Math.max(startW, 1))), 14, 42);
      table.style.fontSize = fs + "px";
      out.size = fs;
    }
    return out;
  }

  function fontBox(wrapper) {
    return (
      wrapper.querySelector(
        ".t-key, .t-line, .htab, .callout, .num, .pill-title, .result-pill, .pill .t, .defbox, .nlabel, .qbox, .tile .lbl, .caption"
      ) ||
      wrapper.querySelector(".chip span:last-child") ||
      wrapper.querySelector("[style*='font-size']") ||
      (wrapper.classList && wrapper.classList.contains("chip") ? wrapper : null) ||
      wrapper.firstElementChild ||
      wrapper
    );
  }

  function readFontSize(wrapper) {
    const el = fontBox(wrapper);
    return parseFloat(getComputedStyle(el).fontSize) || 34;
  }

  function applyFontResize(wrapper, newFs) {
    newFs = clamp(Math.round(newFs), 14, 96);
    const el = fontBox(wrapper);
    el.style.fontSize = newFs + "px";
    const lt = wrapper.dataset.layerType || "";
    if (lt === "text" || lt === "label" || lt === "point") {
      const inner = wrapper.querySelector("[style*='font-size']");
      if (inner && inner !== el) inner.style.fontSize = newFs + "px";
    }
    if (lt === "point" && wrapper.classList.contains("chip")) {
      wrapper.style.fontSize = newFs + "px";
    }
    return newFs;
  }

  function postResize(el, idx, fields) {
    const payload = Object.assign({ studio: "resize", idx }, fields);
    const mp = el.dataset.mfPath || el.dataset.mfDrag;
    if (mp) payload.mfPath = mp;
    if (el.dataset.cardIdx != null) payload.cardIdx = parseInt(el.dataset.cardIdx, 10);
    if (el.dataset.layerType === "html" || (mp && mp.indexOf(">") > 0)) payload.outer = el.outerHTML;   // a layer of a hand-written frame saves as its markup
    if (el.dataset.zoStage) {   // a ZO block moved onto the stage: its place is on the stage, with its size and scale
      payload.stage = true;
      payload.w = Math.round(parseFloat(el.style.width) || el.offsetWidth);
      const m = /scale\(([\d.]+)\)/.exec(el.style.transform || ""); payload.scale = m ? +m[1] : 1;
    }
    window.parent.postMessage(payload, "*");
    schedulePlaceChips();
  }

  function beginResizeSession(el) {
    const mode = resizeMode(el);
    const box = widthBox(el);
    return {
      el,
      mode,
      startW: box.offsetWidth || el.offsetWidth,
      startH: (() => {
        if (mode !== "wh") return el.offsetHeight;
        const svg = el.querySelector("svg");
        const ah = svg && svg.getAttribute("height");
        return ah ? parseFloat(ah) : el.offsetHeight;
      })(),
      startFs: mode === "font" ? readFontSize(el) : readTableFontSize(el),
      last: {},
    };
  }

  function applyResizeDelta(session, dx, dy) {
    session.accDx = (session.accDx || 0) + dx;
    session.accDy = (session.accDy || 0) + dy;
    const adx = session.accDx;
    const ady = session.accDy;
    const { el, mode } = session;
    if (mode === "person") {
      session.last = { h: applyPersonSize(el, session.startH + ady) };
    } else if (mode === "asset") {
      const ar = session.startW / Math.max(session.startH, 1);
      const dw = Math.abs(adx) >= Math.abs(ady) ? adx : ady * ar;
      session.last = { w: applyAssetSize(el, session.startW + dw) };
    } else if (mode === "w") {
      const dw = Math.abs(adx) >= Math.abs(ady) ? adx : ady;
      session.last = applyWidthResize(el, session.startW + dw, session.startW, session.startFs);
    } else if (mode === "font") {
      session.last = { size: applyFontResize(el, session.startFs + (adx + ady) * 0.35) };
    } else if (mode === "wh") {
      session.last = applyBarsResize(el, session.startW + adx, session.startH + ady);
    }
    return session.last;
  }

  function applyBarsResize(wrapper, w, h) {
    w = clamp(Math.round(w), 400, 1700);
    h = clamp(Math.round(h), 280, 900);
    const svg = wrapper.querySelector("svg");
    if (svg) {
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
    }
    const card = wrapper.querySelector(".chartcard");
    if (card) card.style.width = w + "px";
    return { w, h };
  }

  function placeResizeHandles() {
    if (useParentChrome) return;
    [...overlay.querySelectorAll(".studio-resize-handle")].forEach((h) => h.remove());
    const sel = window.__studioSelected;
    document.querySelectorAll("[data-spec-idx].studio-editable, [data-mf-drag].studio-editable").forEach((el) => {
      if (!resizableLayer(el)) return;
      if (sel) {
        const idx = parseInt(el.dataset.specIdx, 10);
        const mp = el.dataset.mfPath || el.dataset.mfDrag || null;
        if (idx !== sel.idx || (mp || null) !== (sel.mfPath || null)) return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return;
      const h = document.createElement("div");
      h.className = "studio-resize-handle";
      h.dataset.specIdx = el.dataset.specIdx;
      if (el.dataset.cardIdx != null) h.dataset.cardIdx = el.dataset.cardIdx;
      h.style.left = r.right + "px";
      h.style.top = r.bottom + "px";
      h.title = "Drag to resize";
      overlay.appendChild(h);
    });
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function stageOrigin() {
    const stage = document.getElementById("stage") || document.body;
    const r = stage.getBoundingClientRect();
    return { x: r.left, y: r.top };
  }

  function zoFlowLayer(el) {
    const mp = el.dataset.mfPath || el.dataset.mfDrag || "";
    const m = /^items\.(\d+)$/.exec(mp);
    if (!m || !window.FRAME || !Array.isArray(window.FRAME.items)) return false;
    const it = window.FRAME.items[parseInt(m[1], 10)];
    return it && !it.abs && !it._abs;
  }

  function zoFitboxFlowItem(el) {
    const zoEl =
      el.closest("[data-zo-item]") || (el.hasAttribute("data-zo-item") ? el : null);
    if (!zoEl || !zoEl.closest(".fitbox")) return false;
    const idx = parseInt(zoEl.dataset.zoItem, 10);
    const it = window.FRAME?.items?.[idx];
    return it && !it.abs && !it._abs;
  }

  function skipInteractDrag(el) {
    return zoFlowLayer(el) || zoFitboxFlowItem(el);
  }

  function canSelect(el) {
    return !!(el && el.classList.contains("studio-editable") && el.dataset.specIdx != null);
  }

  function canDrag(el) {
    if (!el || !el.classList.contains("studio-editable")) return false;
    if (el.dataset.specIdx == null) return false;
    if (el.dataset.studioLocked) return false;          // a kit's own part: selected on click, edited from the panel
    if (el.dataset.mfPath || el.dataset.mfDrag) return true;
    const t = el.dataset.layerType || "";
    const zoDrag = [
      "heading", "status", "compare", "chart", "positions", "cards", "text", "note", "img", "phone",
      "bars", "formula", "hub2", "hub_fan", "notepad", "objstat", "calendar", "week", "exchange",
      "kite_watchlist", "kite_depth", "kite_chart", "auction", "row", "pillv",
    ];
    if (["asset", "person", "card", "pill", "hero", "label", "prop", "table", "definition", "point", "html", "block", "htab", "title", "heading", "callout", "popup", "glass_table", "calc_table", "points", "nlist", "bars", "result_pill", "defcard", "num"].includes(t)) {
      return true;
    }
    if (zoDrag.includes(t)) return true;
    if (el.dataset.mfProp != null) return true;
    const pos = getComputedStyle(el).position;
    if (pos === "absolute" || pos === "fixed") return true;
    /* a layer in a flowing column (.flow) moves too: it is taken out of the flow where it stands (ensureAbsolute) */
    /* any other layer of the kit's content can move too (a heading tab placed by the page's layout, not by left / top);
       only the page, grid and decoration stay put */
    return !!t && !["bg", "background", "page", "grid", "decor", "deco", "decoration", "layer"].includes(t);
  }

  function readPos(el) {
    const left = parseFloat(el.style.left);
    const top = parseFloat(el.style.top);
    if (!Number.isNaN(left) && !Number.isNaN(top)) return { x: left, y: top };
    const r = el.getBoundingClientRect();
    const o = parentOrigin(el);
    return { x: r.left - o.x, y: r.top - o.y };
  }

  function readStageBounds() {
    const meta = document.querySelector('meta[name="studio-canvas"]');
    if (meta && meta.content) {
      const p = meta.content.split(",").map((n) => parseInt(n, 10));
      if (p.length >= 2 && p[0] > 0 && p[1] > 0) {
        return { left: 0, top: 0, right: p[0], bottom: p[1] };
      }
    }
    return { left: 0, top: 0, right: 1920, bottom: 1080 };
  }
  let STAGE_BOUNDS = readStageBounds();
  let interactTargets = [];
  let pointerDragBound = false;

  function postMove(el, idx) {
    const x = parseInt(el.style.left, 10) || 0;
    const y = parseInt(el.style.top, 10) || 0;
    const payload = { studio: "move", idx, x, y };
    if (el.dataset.cardIdx != null) payload.cardIdx = parseInt(el.dataset.cardIdx, 10);
    const mp = el.dataset.mfPath || el.dataset.mfDrag;
    if (mp) payload.mfPath = mp;
    if (el.dataset.layerType === "html" || (mp && mp.indexOf(">") > 0)) payload.outer = el.outerHTML;   // a layer of a hand-written frame saves as its markup
    if (el.dataset.zoStage) {   // a ZO block moved onto the stage: its place is on the stage, with its size and scale
      payload.stage = true;
      payload.w = Math.round(parseFloat(el.style.width) || el.offsetWidth);
      const m = /scale\(([\d.]+)\)/.exec(el.style.transform || ""); payload.scale = m ? +m[1] : 1;
    }
    window.parent.postMessage(payload, "*");
    schedulePlaceChips();
  }

  // left/top of an absolute element are measured from its container (offsetParent), not always the stage:
  // blocks inside cards (ZO hand-written frames) used to jump by the card's offset when dragged.
  /* the box a moved (absolute) layer is placed in: the nearest positioned ancestor, or one with a transform (a kit's
     fitted box), whichever comes first - offsetParent alone misses the transformed one */
  function containerOf(el) {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.position !== "static" || (cs.transform && cs.transform !== "none") || (cs.filter && cs.filter !== "none")) return p;
    }
    return null;
  }
  function parentOrigin(el) {
    const op = containerOf(el);
    if (!op) return stageOrigin();
    const r = op.getBoundingClientRect(), k = op.offsetWidth > 0 ? r.width / op.offsetWidth : 1;
    return { x: r.left + op.clientLeft * k, y: r.top + op.clientTop * k };
  }

  let lastTap = null;   // where the last click picked a layer (clicking there again goes one layer down)

  function svgPart(el) {   // an element drawn inside an <svg> (not the svg itself): CSS left / top do nothing there
    return !!(el && el instanceof SVGElement && el.ownerSVGElement && el.tagName.toLowerCase() !== "svg");
  }

  /* how much the layer's container is scaled on screen (a kit that fits a block into its box with transform: scale):
     1 client pixel = 1 / k CSS pixels inside it */
  function parentScale(el) {
    const p = containerOf(el) || el.parentElement;
    if (!p || p === document.body || p === document.documentElement) return 1;
    const w = p.offsetWidth, r = p.getBoundingClientRect().width;
    return w > 0 && r > 0 ? r / w : 1;
  }
  function ensureAbsolute(el, r0) {
    const cs = getComputedStyle(el), pos = cs.position;
    const r = r0 || el.getBoundingClientRect();     // r0: where it was before its neighbours left the flow
    /* its own scale is kept (only a translate - a centring trick - goes); its size is kept too: a layer that leaves the
       page's flow, or was stretched between left and right, would otherwise shrink to its words and wrap them, and a
       block inside a scaled box would jump in size and place (dragging looked like resizing) */
    let s = 1;
    if (cs.transform && cs.transform !== "none") { try { const m = new DOMMatrix(cs.transform); if (Math.abs(m.b) < 1e-3 && Math.abs(m.c) < 1e-3) s = m.a || 1; } catch (_) {} }
    let k = parentScale(el);
    const stageEl = document.getElementById("stage");
    if (stageEl && ((Math.abs(k - 1) > 0.01 && el.dataset.zoItem != null) ||
        (el.dataset.stageItem != null && el.parentElement !== stageEl))) {
      /* (a kit item marked data-stage-item - OG Gold - always moves onto the stage: its saved place is on the canvas) */
      /* a ZO block inside a box the kit scaled to fit: it moves onto the stage itself, keeping its size on screen as its
         own scale, so it no longer depends on the box (which re-fits once the block leaves it) */
      stageEl.appendChild(el);
      el.dataset.zoStage = "1";
      s = s * k; k = 1;
      el.style.transformOrigin = "center center";
    }
    if (pos !== "absolute" && getComputedStyle(el).position !== "absolute" && pos !== "fixed") {
      el.style.position = "absolute";
      el.style.margin = "0";
    }
    if (!el.style.width && !(el instanceof SVGElement) && r.width > 0) {
      el.style.width = Math.ceil(r.width / (k * s) + 0.5) + "px";   // (rounded up: words that just fit must not wrap)
      el.style.boxSizing = "border-box";
    }
    el.style.right = "auto";    // decor placed from the right/bottom would stretch once left/top are set
    el.style.bottom = "auto";
    const w0 = r.width / (k * s), h0 = r.height / (k * s);
    /* its height is kept too when leaving the flow changes it: a bar segment sized by % or by its flex box (a stacked
       chart) became 80% of a much taller box, or nothing at all. A text layer whose height is its words keeps growing. */
    if (!(el instanceof SVGElement) && h0 > 0) {
      const h1 = el.getBoundingClientRect().height / (k * s);
      if (Math.abs(h1 - h0) > 1) { el.style.height = Math.round(h0) + "px"; el.style.boxSizing = "border-box"; el.style.flex = "none"; }
    }
    let oxp = w0 / 2, oyp = h0 / 2;
    try { const to = cs.transformOrigin.split(" ").map(parseFloat); if (!isNaN(to[0])) { oxp = to[0]; oyp = isNaN(to[1]) ? oyp : to[1]; } } catch (_) {}
    el.style.transform = Math.abs(s - 1) > 1e-3 ? `scale(${+s.toFixed(4)})` : "none";
    const o = parentOrigin(el);
    el.style.left = Math.round((r.left - o.x) / k - oxp * (1 - s)) + "px";
    el.style.top = Math.round((r.top - o.y) / k - oyp * (1 - s)) + "px";
  }

  /* a layer laid out by its box (a segment in a stacked bar, an item in a row): when it leaves the flow to be dragged,
     the layers beside it closed the gap (the other segment slid down, the bar looked empty). They are pinned where they
     were, and the box keeps its size; each one that moved is saved with the drag. */
  function keepNeighbours(el) {
    const par = el.parentElement, inFlow = (n) => { const p = getComputedStyle(n).position; return p === "static" || p === "relative" || p === "sticky"; };
    if (!par || el instanceof SVGElement || !inFlow(el) || par === document.body || par.id === "stage") { ensureAbsolute(el); return []; }
    const sibs = [...par.children].filter((n) => n !== el && n.matches("[data-spec-idx].studio-editable") && !n.closest("#studio-overlay") && inFlow(n));
    const before = sibs.map((n) => n.getBoundingClientRect()), pr = par.getBoundingClientRect();
    ensureAbsolute(el);
    const moved = [];
    sibs.forEach((n, i) => {
      const a = before[i], b = n.getBoundingClientRect();
      if (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1 || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1) moved.push([n, a]);
    });
    moved.forEach(([n, a]) => ensureAbsolute(n, a));
    const pr2 = par.getBoundingClientRect(), pk = par.offsetWidth > 0 ? pr.width / par.offsetWidth : 1;
    if (Math.abs(pr2.width - pr.width) > 1 || Math.abs(pr2.height - pr.height) > 1) {
      par.style.width = Math.round(pr.width / pk) + "px"; par.style.height = Math.round(pr.height / pk) + "px"; par.style.boxSizing = "border-box"; par.style.flex = "none";
      if (par.matches("[data-spec-idx].studio-editable")) moved.push([par]);
    }
    return moved.map((m) => m[0]);
  }

  function stageRestriction() {
    return document.getElementById("stage") || document.body;
  }

  function initInteractDrag() {
    initPointerDrag();
    // One drag system only: the pointer drag above handles every layer. interact.js ran on the same layers too
    // (hold 110 ms), threw "reading 'enabled'" on some kits and swallowed the pointer events, so some layers
    // (the MF pill, ZO and reel blocks) never moved.
    if (!window.STUDIO_USE_INTERACT || typeof interact === "undefined") return;
    interactTargets.forEach((t) => {
      try {
        t.unset();
      } catch (_) {}
    });
    interactTargets = [];
    const restrict =
      interact.modifiers && interact.modifiers.restrictRect
        ? [
            interact.modifiers.restrictRect({
              restriction: stageRestriction(),
              endOnly: true,
            }),
          ]
        : [];
    document.querySelectorAll("[data-spec-idx].studio-editable").forEach((el) => {
      if (!canDrag(el) || skipInteractDrag(el)) return;
      const idx = parseInt(el.dataset.specIdx, 10);
      try {
        const draggable = interact(el).draggable({
          hold: 110,
          ignoreFrom: ".studio-chip, .studio-chip-actions, button",
          modifiers: restrict,
          listeners: {
            start() {
              el.classList.add("studio-dragging");
            },
            move(event) {
              const x =
                (parseFloat(el.getAttribute("data-x")) || parseFloat(el.style.left) || 0) + event.dx;
              const y =
                (parseFloat(el.getAttribute("data-y")) || parseFloat(el.style.top) || 0) + event.dy;
              el.style.left = Math.round(x) + "px";
              el.style.top = Math.round(y) + "px";
              el.setAttribute("data-x", String(Math.round(x)));
              el.setAttribute("data-y", String(Math.round(y)));
              schedulePlaceChips();
            },
            end() {
              el.classList.remove("studio-dragging");
              postMove(el, idx);
            },
          },
        });
        interactTargets.push(draggable);
      } catch (_) {
        /* pointer drag remains active */
      }
    });
  }

  /* layers that move together: the same group (data-psd-group), the same merged layer (data-psd-merge), or the layers picked
     together in the panel (Studio sends their paths) */
  let pickedPaths = new Set();
  function matesOf(el) {
    const g = el.dataset.psdGroup, m = el.dataset.psdMerge, p = el.dataset.mfPath;
    const out = [];
    document.querySelectorAll("[data-spec-idx].studio-editable").forEach((x) => {
      if (x === el || el.contains(x) || x.contains(el)) return;
      if ((g && x.dataset.psdGroup === g) || (m && x.dataset.psdMerge === m) || (p && pickedPaths.has(p) && pickedPaths.has(x.dataset.mfPath))) out.push(x);
    });
    return out;
  }
  /* ---- smart guides (like Photoshop's pink guides) ----
     At the start of a drag the other layers' boxes are read once (no layout work while moving). While moving, the layer
     snaps when one of its edges or its middle comes within a few pixels of the frame's middle / edges or another layer's
     edge or middle; a pink line shows what it lines up with, and pink labels give the gap to the nearest layer on each side.
     The lines are drawn in one overlay that is removed when the drag ends: nothing is saved into the frame. */
  const SNAP = 8, GUIDE = "#FF2BD6";
  let guideBox = null;
  function guideTargets(el, mates) {
    const W = elDim().w, H = elDim().h, so = stageOrigin(), boxes = [];
    document.querySelectorAll("[data-spec-idx].studio-editable").forEach((x) => {
      if (x === el || el.contains(x) || x.contains(el) || mates.includes(x)) return;
      const r = x.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.width * r.height > 0.85 * W * H) return;
      const cs = getComputedStyle(x); if (cs.visibility === "hidden" || cs.display === "none") return;
      boxes.push({ l: r.left - so.x, t: r.top - so.y, r: r.right - so.x, b: r.bottom - so.y });
    });
    const xs = [{ v: 0, b: null }, { v: W / 2, b: null, mid: 1 }, { v: W, b: null }], ys = [{ v: 0, b: null }, { v: H / 2, b: null, mid: 1 }, { v: H, b: null }];
    boxes.forEach((b) => { xs.push({ v: b.l, b }, { v: (b.l + b.r) / 2, b }, { v: b.r, b }); ys.push({ v: b.t, b }, { v: (b.t + b.b) / 2, b }, { v: b.b, b }); });
    return { xs, ys, boxes, W, H, so };
  }
  function nearest(list, mine) {   // the closest line within SNAP to any of the layer's three lines
    let best = null;
    let k = 1; try { const fe = window.frameElement; if (fe) k = Math.max(1, (window.innerWidth || 1920) / (fe.getBoundingClientRect().width || 1920)); } catch (_) {}
    const lim = Math.min(24, SNAP * k * 0.75);   // a few screen pixels, whatever the zoom
    mine.forEach((m) => list.forEach((c) => { const d = c.v - m; if (Math.abs(d) <= lim && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, c, m }; }));
    return best;
  }
  function smartGuides(G, sx, sy, w, h, snap) {
    // sx, sy: the layer's left / top in frame (stage) space
    sx -= G.so.x; sy -= G.so.y;
    const bx = snap ? nearest(G.xs, [sx, sx + w / 2, sx + w]) : null, by = snap ? nearest(G.ys, [sy, sy + h / 2, sy + h]) : null;
    const dx = bx ? Math.round(bx.d) : 0, dy = by ? Math.round(by.d) : 0;
    const L = sx + dx, T = sy + dy, R = L + w, B = T + h;
    drawGuides(G, { l: L, t: T, r: R, b: B }, bx, by, dx, dy);
    return { dx, dy };
  }
  function clearGuides() { if (guideBox) { guideBox.remove(); guideBox = null; } }
  function drawGuides(G, me, bx, by, dx, dy) {
    if (!guideBox) {
      guideBox = document.createElement("div");
      guideBox.setAttribute("data-studio-guides", "1");
      guideBox.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646";
      document.body.appendChild(guideBox);
    }
    const o = G.so, parts = [];
    let k = 1;   // the frame is shown scaled down: lines and labels are drawn at screen size
    try { const fe = window.frameElement; if (fe) k = Math.max(1, (window.innerWidth || 1920) / (fe.getBoundingClientRect().width || 1920)); } catch (_) {}
    const t = Math.max(1, Math.round(1.5 * k));
    const line = (x1, y1, x2, y2) => parts.push(`<div style="position:fixed;left:${o.x + Math.min(x1, x2) - (x1 === x2 ? t / 2 : 0)}px;top:${o.y + Math.min(y1, y2) - (y1 === y2 ? t / 2 : 0)}px;width:${x1 === x2 ? t : Math.abs(x2 - x1)}px;height:${y1 === y2 ? t : Math.abs(y2 - y1)}px;background:${GUIDE}"></div>`);
    const tag = (x, y, txt) => parts.push(`<div style="position:fixed;left:${o.x + x}px;top:${o.y + y}px;transform:translate(-50%,-50%);background:${GUIDE};color:#fff;font:600 ${Math.round(11 * k)}px/1 -apple-system,Inter,sans-serif;padding:${Math.round(3 * k)}px ${Math.round(5 * k)}px;border-radius:${Math.round(3 * k)}px;white-space:nowrap">${txt}</div>`);
    if (bx) { const v = bx.c.v, b = bx.c.b; if (b) line(v, Math.min(me.t, b.t), v, Math.max(me.b, b.b)); else line(v, 0, v, G.H); }
    if (by) { const v = by.c.v, b = by.c.b; if (b) line(Math.min(me.l, b.l), v, Math.max(me.r, b.r), v); else line(0, v, G.W, v); }
    /* the gap to the nearest layer on each side (only layers level with this one), and to the frame's edge when none */
    const side = (dir) => {
      let best = null;
      G.boxes.forEach((b) => {
        const overlapY = Math.min(me.b, b.b) - Math.max(me.t, b.t), overlapX = Math.min(me.r, b.r) - Math.max(me.l, b.l);
        let gap = null;
        if (dir === "l" && overlapY > 0 && b.r <= me.l) gap = me.l - b.r;
        if (dir === "r" && overlapY > 0 && b.l >= me.r) gap = b.l - me.r;
        if (dir === "t" && overlapX > 0 && b.b <= me.t) gap = me.t - b.b;
        if (dir === "b" && overlapX > 0 && b.t >= me.b) gap = b.t - me.b;
        if (gap != null && (!best || gap < best.gap)) best = { gap, b };
      });
      return best;
    };
    const L = side("l"), R = side("r"), T = side("t"), B = side("b"), my = (me.t + me.b) / 2, mx = (me.l + me.r) / 2;
    if (L && L.gap > 0 && L.gap < 400) { line(L.b.r, my, me.l, my); tag((L.b.r + me.l) / 2, my - 12 * k, Math.round(L.gap) + " px"); }
    if (R && R.gap > 0 && R.gap < 400) { line(me.r, my, R.b.l, my); tag((me.r + R.b.l) / 2, my - 12 * k, Math.round(R.gap) + " px"); }
    if (T && T.gap > 0 && T.gap < 400) { line(mx, T.b.b, mx, me.t); tag(mx + 24 * k, (T.b.b + me.t) / 2, Math.round(T.gap) + " px"); }
    if (B && B.gap > 0 && B.gap < 400) { line(mx, me.b, mx, B.b.t); tag(mx + 24 * k, (me.b + B.b.t) / 2, Math.round(B.gap) + " px"); }
    guideBox.innerHTML = parts.join("");
  }

  function initPointerDrag() {
    if (pointerDragBound) return;
    pointerDragBound = true;
    let drag = null;
    let pending = null;
    let layerTap = null;
    const DRAG_PX = 6;

    document.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;
        if (e.target.closest(".studio-chip, .studio-chip-actions, button")) return;
        let el = e.target.closest("[data-spec-idx].studio-editable");
        /* the layer picked in the list moves when it is pressed, even where another layer lies on top of it
           (a big word under a picture): like the Move tool, the selected layer wins */
        const picked = document.querySelector(".studio-layer-selected[data-spec-idx].studio-editable");
        if (picked && picked !== el && !(el && picked.contains(el)) && canDrag(picked)) {
          const r = picked.getBoundingClientRect();
          if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) el = picked;
        }
        if (!canSelect(el)) return;
        const onInline = e.target.closest(
          ".studio-inline-edit,[contenteditable='true']"
        );
        const idx = parseInt(el.dataset.specIdx, 10);
        layerTap = {
          el,
          idx,
          mfPath: el.dataset.mfPath || el.dataset.mfDrag || null,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
        };
        if (onInline) return;
        if (!canDrag(el)) return;
        const pos = readPos(el);
        const origin = stageOrigin();
        pending = {
          el,
          idx,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          originX: origin.x,
          originY: origin.y,
          offX: e.clientX - origin.x - pos.x,
          offY: e.clientY - origin.y - pos.y,
        };
      },
      true
    );

    /* pressing on a layer to drag it must not start selecting its words (the blue highlight that made a drag look stuck);
       double-click still edits the words, and words being edited can still be selected */
    document.addEventListener("selectstart", (e) => {
      if ((pending || drag) && !(e.target && e.target.closest && e.target.closest(".studio-inline-edit,[contenteditable='true']"))) e.preventDefault();
    }, true);
    document.addEventListener("pointermove", (e) => {
      if (pending && !drag && e.pointerId === pending.pointerId) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        drag = pending;
        pending = null;
        try { const sel = document.getSelection(); if (sel && !sel.isCollapsed) sel.removeAllRanges(); } catch (_) {}
        document.documentElement.classList.add("studio-noselect");
        if (svgPart(drag.el)) {   // a shape inside a drawing (a chart line, a bar, an axis label): moved with an SVG translate
          const m = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(drag.el.getAttribute("transform") || "");
          const ctm = drag.el.ownerSVGElement.getScreenCTM();
          drag.svg = { tx: m ? +m[1] : 0, ty: m ? +m[2] : 0, k: ctm && ctm.a ? ctm.a : 1, rest: (drag.el.getAttribute("transform") || "").replace(/translate\([^)]*\)\s*/, "") };
          drag.el.classList.add("studio-dragging");
          try { window.parent.postMessage({ studio: "drag-state", on: true }, "*"); } catch (_) {}
          try { drag.el.setPointerCapture(e.pointerId); } catch (_) {}
          drag.mates = [];
          e.preventDefault();
          return;
        }
        /* a part inside a layer of its own group (a segment of a bar grouped with the bar and its label): the group moves,
           so the outer layer is the one dragged - the segment used to leave its bar and label behind */
        for (const key of ["psdGroup", "psdMerge"]) {
          const g = drag.el.dataset[key]; if (!g) continue;
          let a = drag.el.parentElement && drag.el.parentElement.closest("[data-spec-idx].studio-editable"), top = null;
          while (a) { if (a.dataset[key] === g) top = a; a = a.parentElement && a.parentElement.closest("[data-spec-idx].studio-editable"); }
          if (top) { drag.el = top; drag.idx = parseInt(top.dataset.specIdx, 10); break; }
        }
        drag.kept = keepNeighbours(drag.el);
        const pos = readPos(drag.el);
        const origin = parentOrigin(drag.el);
        drag.originX = origin.x;
        drag.originY = origin.y;
        drag.k = parentScale(drag.el);          // moves are worked out from where the pointer started, in the container's own pixels
        drag.cx0 = e.clientX; drag.cy0 = e.clientY;
        const r1 = drag.el.getBoundingClientRect();
        drag.vx = r1.left - pos.x * drag.k; drag.vy = r1.top - pos.y * drag.k;   // client left = vx + x·k
        drag.el.classList.add("studio-dragging");
        try { window.parent.postMessage({ studio: "drag-state", on: true }, "*"); } catch (_) {}
        drag.x0 = pos.x; drag.y0 = pos.y;
        drag.mates = matesOf(drag.el).map((m) => { ensureAbsolute(m); const q = readPos(m); return { m, x: q.x, y: q.y }; });
        drag.guides = guideTargets(drag.el, drag.mates.map((o) => o.m));
        try {
          drag.el.setPointerCapture(e.pointerId);
        } catch (_) {}
        e.preventDefault();
      }
      if (!drag || e.pointerId !== drag.pointerId) return;
      e.preventDefault();
      if (drag.svg) {
        const g = drag.svg, nx = +(g.tx + (e.clientX - drag.startX) / g.k).toFixed(1), ny = +(g.ty + (e.clientY - drag.startY) / g.k).toFixed(1);
        drag.el.setAttribute("transform", (`translate(${nx} ${ny}) ` + g.rest).trim());
        schedulePlaceChips();
        return;
      }
      const w = elDim().w;
      const h = elDim().h;
      const k = drag.k || 1;
      const rb = drag.el.getBoundingClientRect(), vw = rb.width || 80, vh = rb.height || 80;   // its size on screen
      // keep the layer on the frame (bounds in stage space, position in its container's own pixels)
      const so = stageOrigin();
      let x = drag.x0 + (e.clientX - drag.cx0) / k, y = drag.y0 + (e.clientY - drag.cy0) / k;
      x = Math.round(clamp(x, (so.x - drag.vx) / k, (so.x + w - vw - drag.vx) / k));
      y = Math.round(clamp(y, (so.y - drag.vy) / k, (so.y + h - vh - drag.vy) / k));
      if (drag.guides) {   // smart guides: snap to the frame's middle / edges and to other layers' edges and middles (⌘ / Ctrl held: no snapping)
        const g = smartGuides(drag.guides, drag.vx + x * k, drag.vy + y * k, vw, vh, !(e.metaKey || e.ctrlKey));
        x += Math.round(g.dx / k); y += Math.round(g.dy / k);
      }
      drag.el.style.position = "absolute";
      drag.el.style.left = x + "px";
      drag.el.style.top = y + "px";
      drag.el.setAttribute("data-x", String(x));
      drag.el.setAttribute("data-y", String(y));
      (drag.mates || []).forEach((o) => { const nx = Math.round(o.x + x - drag.x0), ny = Math.round(o.y + y - drag.y0);
        o.m.style.left = nx + "px"; o.m.style.top = ny + "px"; o.m.setAttribute("data-x", String(nx)); o.m.setAttribute("data-y", String(ny)); });
      schedulePlaceChips();
    });

    function finishDrag(e) {
      if (layerTap && e.pointerId === layerTap.pointerId) {
        const dx = e.clientX - layerTap.startX;
        const dy = e.clientY - layerTap.startY;
        const tapped = !drag && Math.hypot(dx, dy) < DRAG_PX;
        if (tapped && window.parent && window.parent !== window) {
          // a second click on the same spot picks the next layer under it (a line under a label, a label on a card)
          let pick = { idx: layerTap.idx, mfPath: layerTap.mfPath, el: layerTap.el };
          const stack = [];
          (document.elementsFromPoint(e.clientX, e.clientY) || []).forEach((n) => {
            const c = n.closest && n.closest("[data-spec-idx].studio-editable");
            if (c && canSelect(c) && !stack.includes(c)) stack.push(c);
          });
          if (lastTap && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 6 && stack.length > 1) {
            const i = stack.indexOf(lastTap.el);
            const next = stack[(i + 1) % stack.length];
            if (i >= 0 && next) pick = { idx: parseInt(next.dataset.specIdx, 10), mfPath: next.dataset.mfPath || next.dataset.mfDrag || null, el: next };
          }
          lastTap = { x: e.clientX, y: e.clientY, el: pick.el };
          window.parent.postMessage({ studio: "select-layer", idx: pick.idx, mfPath: pick.mfPath }, "*");
        }
        layerTap = null;
      }
      if (pending && e.pointerId === pending.pointerId) {
        pending = null;
        return;
      }
      document.documentElement.classList.remove("studio-noselect");
      clearGuides();
      if (!drag || (e.pointerId != null && e.pointerId !== drag.pointerId)) return;
      const el = drag.el;
      const idx = drag.idx;
      const mates = drag.mates || [];
      el.classList.remove("studio-dragging");
      try { window.parent.postMessage({ studio: "drag-state", on: false }, "*"); } catch (_) {}
      try {
        el.releasePointerCapture(drag.pointerId);
      } catch (_) {}
      const kept = drag.kept || [];
      drag = null;
      postMove(el, idx);
      mates.forEach((o) => postMove(o.m, parseInt(o.m.dataset.specIdx, 10)));
      kept.forEach((n) => { if (!mates.some((o) => o.m === n)) postMove(n, parseInt(n.dataset.specIdx, 10)); });
      lastBoundsSig = "";
      emitLayerBoundsToParent();
    }

    document.addEventListener("pointerup", finishDrag);
    document.addEventListener("pointercancel", finishDrag);
    // Images and links are natively draggable: the browser's own drag cancels the pointer drag (pointercancel),
    // so a picture layer never moved. Layers move only through the pointer drag above.
    document.addEventListener("dragstart", (e) => {
      if (e.target.closest && e.target.closest(".studio-editable")) e.preventDefault();
    }, true);
    const st = document.createElement("style");
    st.textContent = ".studio-editable{touch-action:none;-webkit-user-drag:none}.studio-editable img{-webkit-user-drag:none;user-select:none}.studio-noselect,.studio-noselect *{user-select:none!important;-webkit-user-select:none!important;cursor:grabbing!important}"
      // a drawing (chart line) laid over labels: only its drawn strokes catch clicks, so the labels under it stay reachable
      + "svg.studio-editable[data-layer-type=html]{pointer-events:none}svg.studio-editable[data-layer-type=html] *{pointer-events:visiblePainted}";
    document.head.appendChild(st);
  }

  function applyAssetSize(el, w) {
    const img = el.tagName === "IMG" ? el : el.querySelector("img");
    const node = img || el;
    const min = 48;
    const max = 1600;
    w = clamp(Math.round(w), min, max);
    node.style.width = w + "px";
    node.style.height = "auto";
    return w;
  }

  function applyPersonSize(el, h) {
    const min = 120;
    const max = 720;
    h = clamp(Math.round(h), min, max);
    const s = h / 400;
    el.style.width = Math.round(200 * s) + "px";
    el.style.height = h + "px";
    const svg = el.querySelector("svg");
    if (svg) {
      svg.setAttribute("width", String(200 * s));
      svg.setAttribute("height", String(h));
    }
    return h;
  }

  function initResize() {
    let resize = null;

    overlay.addEventListener(
      "pointerdown",
      (e) => {
        const handle = e.target.closest(".studio-resize-handle");
        if (!handle) return;
        e.preventDefault();
        e.stopPropagation();
        const idx = parseInt(handle.dataset.specIdx, 10);
        let el = null;
        if (handle.dataset.cardIdx !== undefined && handle.dataset.cardIdx !== "") {
          el = document.querySelector(
            `[data-spec-idx="${idx}"][data-card-idx="${handle.dataset.cardIdx}"]`
          );
        }
        if (!el) el = document.querySelector(`[data-spec-idx="${idx}"].studio-editable`);
        if (!el || !resizableLayer(el)) return;
        const mode = resizeMode(el);
        const box = widthBox(el);
        resize = {
          el,
          handle,
          idx,
          mode,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startW: box.offsetWidth || el.offsetWidth,
          startH: (() => {
            if (mode !== "wh") return el.offsetHeight;
            const svg = el.querySelector("svg");
            const ah = svg && svg.getAttribute("height");
            return ah ? parseFloat(ah) : el.offsetHeight;
          })(),
          startFs: mode === "font" ? readFontSize(el) : readTableFontSize(el),
          last: {},
        };
        el.classList.add("studio-resizing");
        handle.setPointerCapture(e.pointerId);
      },
      true
    );

    document.addEventListener("pointermove", (e) => {
      if (!resize || e.pointerId !== resize.pointerId) return;
      const dx = e.clientX - resize.startX;
      const dy = e.clientY - resize.startY;
      const mode = resize.mode;
      if (mode === "person") {
        applyPersonSize(resize.el, resize.startH + dy);
      } else if (mode === "asset") {
        const ar = resize.startW / Math.max(resize.startH, 1);
        const dw = Math.abs(dx) >= Math.abs(dy) ? dx : dy * ar;
        const w = applyAssetSize(resize.el, resize.startW + dw);
        resize.last = { w };
      } else if (mode === "w") {
        const dw = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
        resize.last = applyWidthResize(
          resize.el,
          resize.startW + dw,
          resize.startW,
          resize.startFs
        );
      } else if (mode === "font") {
        const delta = (dx + dy) * 0.35;
        const fs = applyFontResize(resize.el, resize.startFs + delta);
        resize.last = { size: fs };
      } else if (mode === "wh") {
        resize.last = applyBarsResize(
          resize.el,
          resize.startW + dx,
          resize.startH + dy
        );
      }
      placeResizeHandles();
    });

    function finishResize(e) {
      if (!resize || (e.pointerId != null && e.pointerId !== resize.pointerId)) return;
      const { el, idx, mode, last } = resize;
      el.classList.remove("studio-resizing");
      try {
        resize.handle.releasePointerCapture(resize.pointerId);
      } catch (_) {}
      const fields = {};
      if (mode === "person") fields.h = el.offsetHeight;
      else if (mode === "asset") {
        const img = el.tagName === "IMG" ? el : el.querySelector("img");
        fields.w =
          last.w ||
          Math.round(parseFloat((img || el).style.width) || el.offsetWidth);
      } else if (mode === "w" || mode === "wh") {
        if (last.w != null) fields.w = last.w;
        if (last.h != null) fields.h = last.h;
        if (last.size != null) fields.size = last.size;
      } else if (mode === "font") {
        fields.size = last.size != null ? last.size : readFontSize(el);
      }
      resize = null;
      postResize(el, idx, fields);
    }

    document.addEventListener("pointerup", finishResize);
    document.addEventListener("pointercancel", finishResize);
  }

  function elDim() {
    return { w: document.documentElement.clientWidth || 1920, h: document.documentElement.clientHeight || 1080 };
  }

  const INLINE_SELECTORS = {
    heading: ".heading, .ihead b, .studio-editable",
    text: ".studio-editable",
    note: ".note, .studio-editable",
    htab: ".htab",
    label: ".studio-editable",
    pill: ".pill-title",
    num: ".num",
    callout: ".callout",
    result_pill: ".result-pill",
  };

  function inlineTarget(wrap) {
    const type = wrap.dataset.layerType || "";
    const sel = INLINE_SELECTORS[type];
    if (!sel) return null;
    const el = wrap.matches(sel) ? wrap : wrap.querySelector(sel);
    return el || null;
  }

  function initInlineText() {
    document.querySelectorAll("[data-spec-idx][data-inline-field]").forEach((wrap) => {
      const field = wrap.dataset.inlineField;
      const idx = wrap.dataset.specIdx;
      if (field == null || idx == null) return;
      const el = inlineTarget(wrap) || wrap;
      if (el.dataset.inlineBound) return;
      el.dataset.inlineBound = "1";
      window.studioInline(el, (value) =>
        window.parent.postMessage({ studio: "inline", idx: parseInt(idx, 10), field, value }, "*")
      );
    });
    if (window.OPTS && window.OPTS.studioEdit && typeof window.bindMfStudioInline === "function") {
      window.bindMfStudioInline();
    }
  }

  function initInlineTextOnce() {
    if (window.__studioInlineInit) return;
    window.__studioInlineInit = true;
    initInlineText();
  }

  // A block of hand-written html (MF frame.html, FA "html" element) is marked data-html-block="<spec path>".
  // Its pieces become layers: path "<spec path>><child index path>" (e.g. "html>0.3", "els.4.html>1"); a move,
  // resize or word change sends the piece's new markup (outer) and the page rewrites that piece in the spec.
  // Single wrappers are skipped so the pieces people see (labels, chart, notes) are the layers.
  function tagHtmlBlocks() {
    let seq = 1000;
    document.querySelectorAll("[data-spec-idx]").forEach((e) => { seq = Math.max(seq, (parseInt(e.dataset.specIdx, 10) || 0) + 1); });
    document.querySelectorAll("[data-html-block]").forEach((box) => {
      const base = box.dataset.htmlBlock;
      let level = box;
      const prefix = [];
      while (level.children.length === 1 && level.children[0].children.length > 0 && !level.children[0].matches("svg,table,img")) {
        prefix.push(0);
        level = level.children[0];
      }
      [...level.children].forEach((ch, i) => {
        if (ch.dataset.mfTagged || /^(SCRIPT|STYLE|LINK|META)$/.test(ch.tagName)) return;
        const r = ch.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return;
        const path = base + ">" + [...prefix, i].join(".");
        const text = (ch.innerText || ch.textContent || "").replace(/\s+/g, " ").trim();
        ch.dataset.mfTagged = "1";
        ch.classList.add("studio-editable");
        ch.dataset.layerType = "html";
        ch.dataset.layerLabel = (text || (ch.matches("svg") || ch.querySelector("svg") ? "drawing" : ch.tagName.toLowerCase())).slice(0, 40);
        ch.dataset.mfPath = path;
        ch.dataset.specIdx = String(seq++);
        if (!ch.querySelector("img,svg,canvas") && !ch.matches("svg,img,canvas")) ch.dataset.resize = "w";
        if (text && !ch.querySelector("div,p,ul,ol,img,svg,table") && !ch.matches("svg") && window.studioInline) {
          window.studioInline(ch, () => window.parent.postMessage({ studio: "inline", mfPath: path, outer: ch.outerHTML }, "*"));
        }
      });
    });
    // text that saves to a spec field by path (FA side-block heading)
    document.querySelectorAll("[data-inline-path]").forEach((el) => {
      if (el.dataset.inlineBound || !window.studioInline) return;
      el.dataset.inlineBound = "1";
      const path = el.dataset.inlinePath;
      window.studioInline(el, (value) => window.parent.postMessage({ studio: "inline", mfPath: path, value }, "*"));
    });
  }

  /* the outlines follow a layer as it changes (text typed, size or font changed from the panel), not only after a move */
  let followT = 0, followOn = false;
  function followChanges() {
    if (followOn || !window.MutationObserver) return;
    followOn = true;
    const again = () => { clearTimeout(followT); followT = setTimeout(() => { if (!document.querySelector(".studio-dragging, .studio-resizing")) placeChips(); }, 80); };
    new MutationObserver((recs) => {
      if (recs.some((r) => { const n = r.target.nodeType === 1 ? r.target : r.target.parentElement; return n && !n.closest("#studio-overlay, .studio-chip, .studio-resize-handle, [data-studio-guides]") && !(r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every((x) => x.nodeType === 1 && x.hasAttribute && x.hasAttribute("data-studio-guides"))); })) again();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style"], characterData: true, childList: true });
    document.addEventListener("input", again, true);
  }

  /* keys for the page around the frame (Delete, Esc, ⌘C / ⌘G / ⌘E / ⌘Z): after a click on a layer the focus is in here, and the page never heard them */
  let keysOn = false;
  function forwardKeys() {
    if (keysOn) return; keysOn = true;
    document.addEventListener("keydown", (e) => {
      const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.metaKey || e.ctrlKey, k = (e.key || "").toLowerCase();
      if (!(e.key === "Delete" || e.key === "Backspace" || e.key === "Escape" || (mod && ["c", "g", "e", "z", "d"].includes(k)))) return;
      if (e.key === "Delete" || e.key === "Backspace" || (mod && ["g", "e", "z", "d"].includes(k))) e.preventDefault();
      try { window.parent.postMessage({ studio: "key", key: e.key, meta: e.metaKey, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey }, "*"); } catch (_) {}
    }, true);
  }

  function bootLayers() {
    forwardKeys();
    lastBoundsSig = "";
    followChanges();
    tagHtmlBlocks();
    initInlineTextOnce();
    initInteractDrag();
    placeChips();
  }

  function bootLayersDelayed() {
    bootLayers();
    if (useParentChrome) {
      setTimeout(bootLayers, 400);
      return;
    }
    setTimeout(bootLayers, 400);
    setTimeout(bootLayers, 1200);
  }

  window.studioBootLayers = bootLayersDelayed;

  function waitForMfRender(tries) {
    if (window.RENDERED) {
      bootLayersDelayed();
      return;
    }
    if (tries <= 0) {
      setTimeout(() => waitForMfRender(40), 120);
      return;
    }
    setTimeout(() => waitForMfRender(tries - 1), 80);
  }

  function boot() {
    initResize();
    window.addEventListener("resize", schedulePlaceChips);
    window.addEventListener("scroll", schedulePlaceChips, true);
    if (window.OPTS && window.OPTS.studioEdit && typeof window.FRAME !== "undefined") {
      waitForMfRender(100);
    } else {
      bootLayersDelayed();
    }
  }

  function layerElForNudge(idx, mfPath) {
    if (mfPath) {
      const esc = (window.CSS && CSS.escape) ? CSS.escape(mfPath) : mfPath.replace(/"/g, '\\"');
      const byPathOnly = document.querySelector(`[data-mf-path="${esc}"], [data-mf-drag="${esc}"]`);
      if (byPathOnly) return byPathOnly;
      const byPath = document.querySelector(
        `[data-spec-idx="${idx}"][data-mf-path="${esc}"], [data-spec-idx="${idx}"][data-mf-drag="${esc}"]`
      );
      if (byPath) return byPath;
    }
    return document.querySelector(`[data-spec-idx="${idx}"].studio-editable`);
  }

  let parentResizeSession = null;

  function applyStudioSelection(d) {
    window.__studioSelected =
      d.idx == null ? null : { idx: d.idx, mfPath: d.mfPath || null };
    document.querySelectorAll(".studio-layer-selected").forEach((n) => {
      n.classList.remove("studio-layer-selected");
    });
    if (window.__studioSelected) {
      const el = layerElForNudge(d.idx, d.mfPath || null);
      if (el) el.classList.add("studio-layer-selected");
    }
    if (!useParentChrome) schedulePlaceChips();
  }

  window.addEventListener("message", (e) => {
    const d = e.data;
    if (!d) return;
    if (d.studio === "pick-many") { pickedPaths = new Set(d.paths || []); return; }
    if (d.studio === "select-layer") {
      applyStudioSelection(d);
      schedulePlaceChips();
      return;
    }
    if (d.studio !== "parent-resize") return;
    const el = layerElForNudge(d.idx, d.mfPath || null);
    if (!el || !resizableLayer(el)) return;
    if (d.end) {
      el.classList.remove("studio-resizing");
      if (parentResizeSession && parentResizeSession.el === el) {
        postResize(el, d.idx, parentResizeSession.last);
        parentResizeSession = null;
      }
      schedulePlaceChips();
      return;
    }
    if (!parentResizeSession || parentResizeSession.el !== el) {
      parentResizeSession = beginResizeSession(el);
    }
    applyResizeDelta(parentResizeSession, d.dx || 0, d.dy || 0);
    el.classList.add("studio-resizing");
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
