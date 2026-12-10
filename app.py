"""Graphics Studio: a team web app around the theme skill packs.

Run:  copy .env.example to .env, set ANTHROPIC_API_KEY, then uvicorn app:app --host 0.0.0.0 --port 8000

A theme = a folder in themes/ (the skill kit: SKILL.md, references/spec_format.md, templates/, assets/, scripts/build.py).
Add a channel by dropping in another kit folder; nothing else changes.
"""
import sentence_case
import base64, hashlib, importlib.util, inspect, json, os, pathlib, re, sys, tempfile, threading, time, uuid, asyncio
from urllib.parse import quote
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Request
from fastapi.responses import HTMLResponse, Response, FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

ROOT = pathlib.Path(__file__).parent
load_dotenv(ROOT / ".env")
import copy

import asset_gen, audio_transcribe, toolkit, la_link, z1_plates, bulletin, claude_client, critique, episode_audio, exporter, mf_studio, spec_enrich, storyboard_csv, storyboard_pdf, theme_canvas
from frame_edit_util import (
    apply_flat_paste_replace,
    apply_layer_reference_replace,
    finalize_reference_edit,
    merge_els_edit,
    merge_item_edit,
    mf_path_item_index,
    normalize_cards_items,
    remove_scene_illustrations,
    strip_upload_assets,
)
from claude_client import _storyboard_line_for_frame
from db_store import SQLITE_PATH, backend, connect, insert_project
THEMES = ROOT / "themes"
_HINDI_CAST_LOCK = threading.Lock()
_EXPORT_JOB_DIR = pathlib.Path(tempfile.gettempdir()) / "graphics_studio_exports"
_EXPORT_JOB_DIR.mkdir(parents=True, exist_ok=True)
_EXPORT_JOBS: dict[str, dict] = {}
_EXPORT_JOB_LOCK = threading.Lock()
_EXPORT_RENDER_SLOTS = threading.Semaphore(
    max(1, int(os.environ.get("EXPORT_MAX_CONCURRENT", "1")))
)


def _export_load_snapshot() -> tuple[int, int]:
    with _EXPORT_JOB_LOCK:
        queued = sum(1 for j in _EXPORT_JOBS.values() if j.get("status") == "queued")
        running = sum(1 for j in _EXPORT_JOBS.values() if j.get("status") == "running")
    return queued, running
def preview_base() -> str:
    """Loopback URL for Playwright inside this container (Render sets PORT, not 8000)."""
    port = os.environ.get("PORT", "8000")
    return f"http://127.0.0.1:{port}"


def preview_url(pid: int, fid: str) -> str:
    return f"{preview_base()}/preview/{pid}/{quote(str(fid), safe='')}"
os.environ["STUDIO_WEB"] = "1"   # kit builds write web paths (../assets/…), never file://, inside the server
app = FastAPI(title="Graphics Studio")
# LA Studio runs on each computer (127.0.0.1:8770, staging 8771) and reads the hierarchy / links from here.
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
# Any local LA Studio port 8700-8799 (live 8770, staging 8771, test copies via LA_PORT).
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^http://(127\.0\.0\.1|localhost):87\d\d$",
    allow_origins=[o.strip() for o in os.environ.get("STUDIO_CORS_ORIGINS", "").split(",") if o.strip()],
    allow_methods=["GET", "POST"], allow_headers=["*"],
)
# Pages, scripts, styles and JSON go out gzipped: the app's page and scripts are ~0.7 MB as plain text, ~0.15 MB
# gzipped; on a slow line (India → the server) that is most of the wait when Graphics opens. Pictures, fonts, zips
# and PSDs are already compressed and go out as they are.
from starlette.middleware.gzip import GZipMiddleware  # noqa: E402
_GZ = {"minimum_size": 1024, "compresslevel": 6}
if "exclude_content_types" in inspect.signature(GZipMiddleware.__init__).parameters:
    from starlette.middleware import gzip as _gz_mod  # noqa: E402
    _GZ["exclude_content_types"] = tuple(getattr(_gz_mod, "DEFAULT_EXCLUDED_CONTENT_TYPES", ())) + (
        "application/zip", "application/octet-stream", "application/pdf", "image/png", "image/jpeg", "image/webp",
        "font/woff2", "font/woff", "audio/*", "video/*")
app.add_middleware(GZipMiddleware, **_GZ)
try:   # generated pictures live on the Railway volume (asset_gen.use_persistent_storage): served through a link
    _linked = asset_gen.use_persistent_storage()
    if _linked:
        print(f"asset_gen: generated pictures kept on the volume ({asset_gen.persist_dir()}) for {_linked} kit(s)")
except Exception as _e:
    print(f"asset_gen: volume link skipped ({_e})")
app.mount("/themes", StaticFiles(directory=THEMES, follow_symlink=True), name="themes")


@app.on_event("startup")
async def _restore_generated_assets():
    # a roomier pool for asyncio.to_thread (database calls, picture restores): the default is cpu+4 threads
    import concurrent.futures
    asyncio.get_running_loop().set_default_executor(concurrent.futures.ThreadPoolExecutor(max_workers=48))
    # Railway wipes the disk on deploy; generated assets live in the DB and are written back here, in the
    # background: the server answers at once, and a picture someone opens first is fetched on demand.
    async def restore():
        n = await asyncio.to_thread(asset_gen.restore_all)
        if n:
            print(f"asset_gen: restored {n} generated asset(s)")
    app.state.restore_task = asyncio.create_task(restore())



def _z1_frame_gen(spec: dict, frame: dict) -> dict:
    """The spec.gen entries (picture prompts) a Zero1 Hindi frame uses, without file paths."""
    gen = (spec or {}).get("gen") or {}
    keys = set(z1_plates.GEN_RE.findall(json.dumps(frame, ensure_ascii=False)))
    return {k: {kk: vv for kk, vv in gen[k].items() if kk != "file"} for k in sorted(keys) if isinstance(gen.get(k), dict)}


async def _z1_after_edit(pid: int, spec: dict, new: dict, regenerate: bool) -> tuple[dict, dict]:
    """After Claude edits a Zero1 Hindi frame: its picture prompts (frame.gen) go into spec.gen, where the kit
    reads them, and the pictures are made: new or re-prompted ones always, every one of the frame's on
    Regenerate (fresh images). Before, they stayed in the frame and showed as dashed placeholders."""
    new = dict(new)
    fg = new.pop("gen", None) or {}
    new.pop("_gen", None)
    gen = dict(spec.get("gen") or {})
    changed = []
    for k, e in fg.items():
        if not isinstance(e, dict) or not e.get("prompt"):
            continue
        old = gen.get(k) if isinstance(gen.get(k), dict) else {}
        if old.get("prompt") != e.get("prompt") or not old:
            gen[k] = {**{kk: vv for kk, vv in e.items() if kk != "file"}}
            changed.append(k)
    spec = {**spec, "gen": gen}
    used = sorted(set(z1_plates.GEN_RE.findall(json.dumps(new, ensure_ascii=False))))
    todo = [k for k in used if isinstance(gen.get(k), dict) and gen[k].get("prompt")
            and (regenerate or k in changed or k in z1_plates.pending({**spec, "frames": [new]}))]
    if todo and z1_plates.available():
        filled, _report = await asyncio.to_thread(z1_plates.fill, {**spec, "frames": [new]}, print, regenerate, todo, _pdf_ref(pid))
        spec = {**spec, "gen": filled.get("gen") or gen}
    return new, spec


async def _db_call(fn, *a, **kw):
    """A database call from an async handler, run on a worker thread: the server keeps answering everyone else
    while it waits (a slow query used to freeze every page, seen in browsers as ERR_HTTP2_PING_FAILED)."""
    return await asyncio.to_thread(fn, *a, **kw)


_GEN_PATH = re.compile(r"^/themes/([A-Za-z0-9_-]+)/assets/gen/([^/]+)$")


# ---------- what each Claude call cost (Cost window) ----------
import contextvars
_CUR_PROJECT: contextvars.ContextVar = contextvars.ContextVar("gs_project", default=None)
_PID_PATH = re.compile(r"^/api/projects/(\d+)/")
_USAGE_SCHEMA = """CREATE TABLE IF NOT EXISTS usage_log (
    ts DOUBLE PRECISION, label TEXT, model TEXT, project_id INTEGER, input_tokens INTEGER, cache_read INTEGER,
    cache_write INTEGER, cache_write_1h INTEGER, output_tokens INTEGER, cost DOUBLE PRECISION)"""
_SETTINGS_SCHEMA = "CREATE TABLE IF NOT EXISTS studio_settings (skey TEXT PRIMARY KEY, svalue TEXT)"
SETTING_DEFAULTS = {"fix_light": "check"}   # layout fixes: the check runs, Claude fixes nothing unless asked (Settings → Configs)
SETTINGS_ALLOWED = {"sb_split": ("off", "on"), "pdf_light": ("off", "on"), "fix_light": ("off", "on", "check"), "light_kits": None}   # light_kits: a list of kits
_SETTINGS_CACHE: dict = {"at": 0.0, "v": {}}


def _usage_ensure(c) -> None:
    from db_store import once

    def make(conn):
        conn.execute(_USAGE_SCHEMA)
        conn.execute(_SETTINGS_SCHEMA)
        conn.commit()
    once("usage_log", c, make)


def _record_usage(label: str, model: str, u: dict) -> None:
    with connect() as c:
        _usage_ensure(c)
        c.execute("insert into usage_log(ts,label,model,project_id,input_tokens,cache_read,cache_write,cache_write_1h,"
                  "output_tokens,cost) values(?,?,?,?,?,?,?,?,?,?)",
                  (time.time(), label[:40], model[:60], _CUR_PROJECT.get(), int(u.get("input") or 0), int(u.get("cache_read") or 0),
                   int(u.get("cache_write") or 0), int(u.get("cache_write_1h") or 0), int(u.get("output") or 0),
                   round(claude_client.cost_usd(model, u), 6)))
        c.commit()


def _settings() -> dict:
    if time.time() - _SETTINGS_CACHE["at"] < 20:
        return _SETTINGS_CACHE["v"]
    try:
        with connect() as c:
            _usage_ensure(c)
            v = {r["skey"]: r["svalue"] for r in c.execute("select skey,svalue from studio_settings").fetchall()}
    except Exception:
        v = _SETTINGS_CACHE["v"]
    _SETTINGS_CACHE.update(at=time.time(), v=v)
    return v


claude_client.USAGE_SINK = _record_usage
claude_client.SETTING = lambda k: _settings().get(k)


@app.get("/api/usage")
def usage(days: int = 30):
    """Cost by job (storyboard, PDF batch, frame edit, pictures …) and by day, from the record of every Claude call."""
    days = max(1, min(int(days or 30), 120))
    since = time.time() - days * 86400
    with connect() as c:
        _usage_ensure(c)
        rows = [dict(r) for r in c.execute("select ts,label,model,project_id,input_tokens,cache_read,cache_write,"
                                           "output_tokens,cost from usage_log where ts>=? order by ts", (since,)).fetchall()]
    jobs: dict = {}
    by_day: dict = {}
    projects: dict = {}
    for r in rows:
        k = (r["label"], r["model"])
        j = jobs.setdefault(k, {"label": r["label"], "model": r["model"], "calls": 0, "input": 0, "cache_read": 0,
                                "cache_write": 0, "output": 0, "cost": 0.0})
        j["calls"] += 1
        for a, b in (("input", "input_tokens"), ("cache_read", "cache_read"), ("cache_write", "cache_write"), ("output", "output_tokens")):
            j[a] += int(r[b] or 0)
        j["cost"] += float(r["cost"] or 0)
        day = time.strftime("%Y-%m-%d", time.gmtime(r["ts"]))
        d = by_day.setdefault(day, {"day": day, "cost": 0.0, "calls": 0, "jobs": {}})
        d["cost"] += float(r["cost"] or 0); d["calls"] += 1
        d["jobs"][r["label"]] = d["jobs"].get(r["label"], 0.0) + float(r["cost"] or 0)
        if r["project_id"]:
            projects[r["project_id"]] = projects.get(r["project_id"], 0.0) + float(r["cost"] or 0)
    names, themes = {}, {}
    if projects:
        with connect() as c:
            ids = list(projects)[:2000]
            q = ",".join("?" * len(ids))
            for r in c.execute(f"select id,name,theme from projects where id in ({q})", ids).fetchall():
                names[r["id"]] = r["name"]; themes[r["id"]] = r["theme"] or ""
    by_kit: dict = {}
    for r in rows:   # which kit (channel) the money went to; calls with no video are "other"
        kit = themes.get(r["project_id"], "") if r["project_id"] else ""
        b = by_kit.setdefault(kit, {"kit": kit, "cost": 0.0, "calls": 0, "videos": set()})
        b["cost"] += float(r["cost"] or 0); b["calls"] += 1
        if r["project_id"]:
            b["videos"].add(r["project_id"])
        day = time.strftime("%Y-%m-%d", time.gmtime(r["ts"]))
        dk = by_day[day].setdefault("kits", {})
        dk[kit] = dk.get(kit, 0.0) + float(r["cost"] or 0)
    top = sorted(({"id": k, "name": names.get(k, f"#{k}"), "kit": themes.get(k, ""), "cost": round(v, 4)} for k, v in projects.items()),
                 key=lambda x: -x["cost"])[:10]
    return {"days": days, "since": since, "total": round(sum(j["cost"] for j in jobs.values()), 4), "calls": len(rows),
            "jobs": sorted(({**j, "cost": round(j["cost"], 4)} for j in jobs.values()), key=lambda x: -x["cost"]),
            "by_day": [{**d, "cost": round(d["cost"], 4)} for d in sorted(by_day.values(), key=lambda x: x["day"])],
            "projects": top, "kits": sorted(({"kit": b["kit"], "cost": round(b["cost"], 4), "calls": b["calls"], "videos": len(b["videos"])}
                                             for b in by_kit.values()), key=lambda x: -x["cost"]),
            "light_kits": sorted(claude_client.light_kits() or []), "light_kits_set": claude_client.light_kits() is not None,
            "settings": {**{k: (_settings().get(k) or ("on" if claude_client.setting_on(k, {"sb_split": "STUDIO_SB_SPLIT"}.get(k, ""), SETTING_DEFAULTS.get(k, "off")) else "off")) for k in ("sb_split", "pdf_light")},
                         "fix_light": claude_client.setting_value("fix_light", "STUDIO_FIX_LIGHT", SETTING_DEFAULTS["fix_light"])}}


@app.put("/api/settings")
async def put_setting(req: Request):
    b = await req.json()
    k, v = str(b.get("key") or ""), str(b.get("value") or "")
    if k == "light_kits":   # the kits that use the cheaper models: names of kit folders only
        names = [x.strip() for x in v.split(",") if x.strip()]
        if any(not re.fullmatch(r"[a-z0-9-]{2,60}", x) or not (THEMES / x).is_dir() for x in names):
            raise HTTPException(400, "unknown kit")
        v = ",".join(sorted(set(names)))
    elif k not in SETTINGS_ALLOWED or v not in SETTINGS_ALLOWED[k]:
        raise HTTPException(400, "unknown setting")

    def put():
        with connect() as c:
            _usage_ensure(c)
            c.execute("delete from studio_settings where skey=?", (k,))
            c.execute("insert into studio_settings(skey,svalue) values(?,?)", (k, v))
            c.commit()
    await _db_call(put)
    _SETTINGS_CACHE["at"] = 0.0
    return {"ok": True, "key": k, "value": v}


@app.middleware("http")
async def cache_headers(request, call_next):
    _CUR_USER.set(_user_of(request))   # who is working (LA Studio's signed-in person): saves remember them per video
    pm = _PID_PATH.match(request.url.path)
    if pm:
        _CUR_PROJECT.set(int(pm.group(1)))   # the cost record knows which video a call was for
    m = _GEN_PATH.match(request.url.path)
    if m and not (THEMES / m.group(1) / "assets" / "gen" / m.group(2)).is_file():
        await asyncio.to_thread(asset_gen.restore_one, m.group(1), m.group(2))   # not restored yet after a deploy
    response = await call_next(request)
    path = request.url.path
    if path.startswith(("/themes/", "/static/")) and re.search(r"\.(woff2?|ttf|otf|eot)$", path, re.I) \
            and "access-control-allow-origin" not in response.headers:
        # exports render each frame with set_content (no origin): a browser loads a font from another origin only with
        # this header, so without it every export drew its text in the server's fallback font
        response.headers["Access-Control-Allow-Origin"] = "*"
    if path == "/":
        response.headers.setdefault("Cache-Control", "no-cache")   # kept, re-checked with its ETag each time
    elif (path.startswith("/api/") or path.startswith("/preview/")) and "max-age" not in response.headers.get("cache-control", ""):
        # (a picture whose address carries its version - frame thumbnails, kit thumbnails - says itself how long to keep
        # it; everything else is asked for fresh each time. Thumbnails used to be downloaded again on every list.)
        response.headers["Cache-Control"] = "no-store, must-revalidate"
        response.headers["Pragma"] = "no-cache"
    elif path.endswith("/render.js") or path.endswith("/components.js"):
        response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


def _storyboard_pdf_on_disk(pid: int) -> bool:
    return storyboard_pdf.pdf_path(pid).is_file()


def _apply_storyboard_pdf_meta(d: dict) -> dict:
    pid = d["id"]
    has = _storyboard_pdf_on_disk(pid)
    d["has_storyboard_pdf"] = has
    look = d.get("look")
    if not isinstance(look, dict):
        look = {}
    if has and look.get("sb_import") != "script":
        look = {**look, "sb_import": "pdf"}
    d["look"] = look
    d["storyboard_pdf_name"] = (look.get("storyboard_pdf_name") or "").strip()
    return d


def _apply_episode_audio_meta(d: dict) -> dict:
    pid = d["id"]
    d["has_episode_audio"] = episode_audio.has_audio(pid)
    d["has_episode_transcript"] = episode_audio.has_transcript(pid)
    tr = episode_audio.read_transcript(pid) if d["has_episode_transcript"] else None
    segs = (tr or {}).get("segments") or []
    d["episode_transcript_segments"] = len(segs)
    try:
        d["episode_audio_seconds"] = round(float((tr or {}).get("duration") or max(float(s.get("end") or 0) for s in segs)), 1) if segs else None
    except (TypeError, ValueError):
        d["episode_audio_seconds"] = None
    meta = episode_audio.read_meta(pid) or {}
    d["episode_audio_name"] = meta.get("original_name") or ""
    return d


def _episode_transcript_for_project(pid: int) -> dict | None:
    if not episode_audio.has_transcript(pid):
        return None
    return episode_audio.read_transcript(pid)


_EMBED_LOCKS: dict[int, threading.Lock] = {}
_EMBED_GUARD = threading.Lock()
_BIG_EMBED = re.compile(r"data:[\w.+/-]+;base64,[A-Za-z0-9+/=]{2048}")


_EMBED_LEFT: set[tuple[int, int]] = set()   # (video, size) whose embedded pictures are not in pages: left as they are


def _has_embedded(spec_text, pid: int = 0) -> bool:
    return (isinstance(spec_text, str) and ";base64," in spec_text and (pid, len(spec_text)) not in _EMBED_LEFT
            and bool(_BIG_EMBED.search(spec_text)))


def _externalize_stored(pid: int, theme: str, spec: dict | None) -> dict | None:
    """Imported pages that still carry their pictures and fonts written in (data:…;base64) get them kept as the kit's
    files, once, straight onto the stored spec (no Undo step, nobody's edit time): the video's data goes from tens of
    MB to a few hundred KB, so it opens (FD vs Debt took over a minute and the page gave up)."""
    import importer
    if not isinstance(spec, dict):
        return spec
    with _EMBED_GUARD:
        lock = _EMBED_LOCKS.setdefault(pid, threading.Lock())   # one video at a time per video; other videos never wait
    with lock:
        with connect() as c:
            row = c.execute("select spec from projects where id=?", (pid,)).fetchone()
        if not row or not _has_embedded(row.get("spec"), pid):
            return json.loads(row["spec"] or "null") if row else spec
        spec = json.loads(row["spec"])
        n = importer.externalize_frames(theme, (spec or {}).get("frames") if isinstance(spec, dict) else None)
        if n:
            before = len(row["spec"])
            text = json.dumps(spec, ensure_ascii=False)
            with connect() as c:
                c.execute("update projects set spec=? where id=?", (text, pid))
                c.commit()
            print(f"project {pid}: {n} page(s) now point at kit files ({before // 1024} KB → {len(text) // 1024} KB)")
        else:
            _EMBED_LEFT.add((pid, len(row["spec"])))
    return spec


def load(pid):
    with connect() as c:
        r = c.execute("select * from projects where id=?", (pid,)).fetchone()
    if not r:
        raise HTTPException(404, "project not found")
    d = dict(r)
    d["look"] = json.loads(d["look"] or "{}")
    if _has_embedded(d.get("spec"), pid):
        try:
            d["spec"] = _externalize_stored(pid, d.get("theme") or "", {})
        except Exception as e:
            print(f"project {pid}: embedded pictures kept as they are ({e})")
            d["spec"] = json.loads(d["spec"] or "null")
    else:
        d["spec"] = json.loads(d["spec"] or "null")
    if is_mf_theme_name(d.get("theme") or "") and d.get("spec"):
        d["spec"] = mf_studio.compact_mf_spec_for_studio(d["spec"])
    return _apply_episode_audio_meta(_apply_storyboard_pdf_meta(d))


def effective_look(p: dict) -> dict:
    """Merge project look with spec.look (topic props: the spec's, else the project default)."""
    pl = {k: v for k, v in (p.get("look") or {}).items() if v not in ([], "", None)}   # empty project fields don't hide the spec's
    spec = p.get("spec") or {}
    sl = spec.get("look") if spec else {}
    if isinstance(sl, str):
        out = {**pl, "look_line": sl}
    elif isinstance(sl, dict):
        out = {**sl, **pl}
    else:
        out = {**pl}
    # Look is archived, so the project's props are only the default (coins): Claude's choice in the spec wins
    spec_props = (sl.get("props") or ([sl["prop"]] if sl.get("prop") else None)) if isinstance(sl, dict) else None
    if spec_props:
        out["props"] = spec_props
    elif pl.get("props"):
        out["props"] = pl["props"]
        out.pop("prop", None)
    if pl.get("look_line"):
        out["look_line"] = pl["look_line"]
    if is_zo_theme_name(p.get("theme") or "") and out.get("plate") in (None, "", "default"):
        out["plate"] = mf_studio.ZO_DEFAULT_PLATE
    return out


def is_mf_theme_name(theme: str) -> bool:
    return (THEMES / theme / "templates" / "render.js").is_file()


def is_zo_theme_name(theme: str) -> bool:
    import theme_alias
    return theme_alias.base(theme) == "zo-product-graphics"


HINDI_THEME_NAMES = frozenset({"varsity-hindi-graphics", "varsity-hindi-fa-graphics"})


def is_hindi_theme_name(theme: str) -> bool:
    return theme in HINDI_THEME_NAMES


def is_hindi_fa_theme_name(theme: str) -> bool:
    return theme == "varsity-hindi-fa-graphics"


MF_OVERLAY_TYPES = frozenset({"ribbon", "definition", "anchor"})


def frame_wants_overlay(theme: str, frame: dict) -> bool:
    """True = full frame (skip html_overlay); False = anchor-style (emit overlay export)."""
    if frame.get("imported") and frame.get("page"):
        return True          # an imported graphic is drawn as it is (a see-through page stays see-through)
    if theme == "zero1-reel-graphics":
        return frame.get("type") in {"ost", "anchor"}
    if z1_plates.is_theme(theme):  # faceless IP: every frame is full screen
        return True
    if is_zo_theme_name(theme):
        return (frame.get("mode") or "fss") == "fss"
    if is_mf_theme_name(theme):
        return frame.get("type") in MF_OVERLAY_TYPES
    if theme == "zero1-gold-graphics":          # OG Gold: a frame with no mode is a full-screen slide
        return (frame.get("mode") or "fss") == "fss"
    return frame.get("mode") == "fss"


def save(pid, author, note, version=True, **fields):
    """version=False: a live preview save (no Undo step)."""
    with connect() as c:
        cur = c.execute("select spec, storyboard, theme, look from projects where id=?", (pid,)).fetchone()
        if not cur:
            raise HTTPException(404, "project not found")
        if _person_key() and ("spec" in fields or "storyboard" in fields or "look" in fields or "script" in fields):
            try:
                base = fields["look"] if isinstance(fields.get("look"), dict) else json.loads(cur.get("look") or "{}") or {}
            except ValueError:
                base = {}
            k = _person_key()
            if k not in (base.get("people") or []) or "created_by" not in base:
                fields["look"] = _with_person(base)
        if isinstance(fields.get("spec"), dict):   # a page's pictures and fonts are kept as kit files, never written in
            try:
                import importer
                importer.externalize_frames(cur.get("theme") or "", fields["spec"].get("frames"))
            except Exception as e:
                print(f"project {pid}: embedded pictures kept as they are ({e})")
        if "look" in fields and isinstance(fields["look"], dict):
            lk = dict(fields["look"])
            if _storyboard_pdf_on_disk(pid) and lk.get("sb_import") != "script":
                lk.setdefault("sb_import", "pdf")
            fields["look"] = lk
        if version and ("spec" in fields or "storyboard" in fields):
            c.execute(
                "insert into versions(project_id,spec,storyboard,author,note,ts) values(?,?,?,?,?,?)",
                (pid, cur.get("spec"), cur.get("storyboard"), author, note, time.time()),
            )
        for k in ("look", "spec"):
            if k in fields:
                fields[k] = json.dumps(fields[k], ensure_ascii=False)
        fields.update(updated_by=author, updated_at=time.time())
        c.execute(
            f"update projects set {', '.join(f'{k}=?' for k in fields)} where id=?",
            (*fields.values(), pid),
        )
        c.commit()


_CUR_USER: contextvars.ContextVar = contextvars.ContextVar("studio_user", default=("", ""))


def _user_of(req) -> tuple[str, str]:
    """(name, email) of the person working. LA Studio sends its signed-in person on every Graphics call
    (X-User-Name, URL-encoded, and X-User-Email); a proxy may send X-Forwarded-User. Used to say who did what, not to
    allow or refuse anything."""
    from urllib.parse import unquote
    name = unquote(req.headers.get("x-user-name") or "").strip()[:80]
    email = (req.headers.get("x-user-email") or req.headers.get("x-forwarded-user") or "").strip().lower()[:120]
    return name, email


def who(req: Request):
    name, email = _user_of(req)
    return name or email or "anonymous"


def _person_key() -> str:
    name, email = _CUR_USER.get()
    return email or name


def _with_person(look: dict) -> dict:
    """The video's people (created_by + everyone who changed it), for "My projects"."""
    k = _person_key()
    if not k:
        return look
    look = dict(look or {})
    look.setdefault("created_by", k)
    ppl = [x for x in (look.get("people") or []) if isinstance(x, str)]
    if k not in ppl:
        look["people"] = (ppl + [k])[-30:]
    return look


def _raise_claude_gateway(exc: BaseException) -> None:
    import anthropic
    if isinstance(exc, anthropic.APIError):
        body = exc.body if isinstance(getattr(exc, "body", None), dict) else {}
        err = body.get("error", {}) if body else {}
        msg = err.get("message") or getattr(exc, "message", None) or str(exc)
        raise HTTPException(502, detail=f"Claude API: {msg}") from exc
    if isinstance(exc, RuntimeError):
        raise HTTPException(502, detail=str(exc)) from exc
    if isinstance(exc, ValueError):
        raise HTTPException(502, detail=str(exc)) from exc
    raise exc

# ------------------------------------------------------------------ theme engine
_mods = {}
_BUILDER_LOCK = threading.Lock()


def builder(theme):
    m = _mods.get(theme)
    if m is not None:
        return m
    with _BUILDER_LOCK:   # two previews loading kits at once popped each other's helpers mid-import ("Preview render failed: 'charrig'")
        return _load_builder(theme)


def _load_builder(theme):
    if theme not in _mods:
        p = THEMES / theme / "scripts" / "build.py"
        # kits share helper names (scenes.py, charrig.py, render.py): each kit gets its own, not the first kit's that loaded
        own = [x.stem for x in p.parent.glob("*.py") if x.stem != "build"]
        for n in own:
            sys.modules.pop(n, None)
        spec = importlib.util.spec_from_file_location(f"build_{theme}", p); m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m); _mods[theme] = m
        for n in own:
            sys.modules.pop(n, None)
    return _mods[theme]

def _coerce_studio_item(it: dict, theme: str) -> dict:
    """Map stray kit item types (e.g. Zo heading) so preview does not KeyError."""
    if not isinstance(it, dict):
        return it
    out = dict(it)
    t = out.get("t")
    if theme in ("varsity-english", "varsity-hindi-graphics"):
        if t == "heading":
            out["t"] = "htab"
            out["text"] = out.get("text") or out.get("heading") or ""
            out.pop("heading", None)
        elif theme == "varsity-english" and t == "formula":
            terms = out.get("terms") or []
            bits = []
            for term in terms:
                if isinstance(term, dict):
                    bits.append(str(term.get("label") or term.get("value") or ""))
            out["t"] = "definition"
            out["text"] = out.get("definition") or " = ".join(b for b in bits if b) or out.get("text") or "Formula"
            out.setdefault("style", "capsule")
        elif theme == "varsity-english" and t == "table":
            out["t"] = "glass_table"
        elif theme == "varsity-hindi-graphics" and t in ("glass_table", "calc_table", "points", "person"):
            if t == "points":
                out["t"] = "bullets"
                out["items"] = out.get("items") or []
            elif t == "person":
                out["t"] = "asset"
                out["src"] = out.get("src") or "props/character_pointing.png"
            else:
                out["t"] = "table"
                out.setdefault("head", out.pop("head", None) or ["", ""])
                out.setdefault("rows", out.get("rows") or [])
    for key in ("items", "extras"):
        if isinstance(out.get(key), list):
            out[key] = [_coerce_studio_item(x, theme) if isinstance(x, dict) else x for x in out[key]]
    return out


def _coerce_frame_for_studio(frame: dict, theme: str) -> dict:
    f = copy.deepcopy(frame)
    if theme in ("varsity-english", "varsity-hindi-graphics"):
        if isinstance(f.get("items"), list):
            f["items"] = [_coerce_studio_item(x, theme) for x in f["items"]]
        if isinstance(f.get("extras"), list):
            f["extras"] = [_coerce_studio_item(x, theme) for x in f["extras"]]
    return f


def frame_for_render(p: dict, frame: dict, *, enrich: bool = False, layers: bool = False) -> dict:
    """Return frame JSON for preview/export. Enrich only at storyboard generation — not on render."""
    theme = p.get("theme") or ""
    f = _coerce_frame_for_studio(frame, theme)
    if z1_plates.is_theme(theme):  # Zero1 Hindi: hand the frame its gen: plates; the kit needs no enrichment
        return z1_plates.attach(p.get("spec") or {}, f, layers)
    if enrich:
        spec_enrich.enrich_spec({"frames": [f], "look": effective_look(p)}, p.get("storyboard") or "", theme=theme)
    return f


def _hindi_merged_cast(spec: dict | None, frame: dict | None) -> dict:
    """Merge spec.cast with inline hints on character items (who + char) when top-level cast is missing or keys mismatch."""
    out: dict = {}
    if isinstance(spec, dict):
        sc = spec.get("cast")
        if isinstance(sc, dict):
            out.update(sc)

    def _has_who_key(w: str) -> bool:
        wl = w.lower()
        return any(isinstance(k, str) and k.lower() == wl for k in out)

    def _ingest_char(who, ch, nm):
        if not isinstance(who, str) or not who.strip():
            return
        if _has_who_key(who):
            return
        if ch is None:
            return
        if isinstance(ch, str) and ch.startswith("c") and ch[1:].isdigit():
            ch_n = ch
        else:
            try:
                ch_n = int(ch)
            except (TypeError, ValueError):
                ch_n = ch
        ent: dict = {"char": ch_n}
        if isinstance(nm, str) and nm.strip():
            ent["name"] = nm.strip()
        out[who.strip()] = ent

    if isinstance(frame, dict):
        for it in frame.get("items") or []:
            if not isinstance(it, dict) or it.get("t") != "character":
                continue
            _ingest_char(it.get("who"), it.get("char"), it.get("name"))
        for e in frame.get("els") or []:
            if not isinstance(e, dict) or e.get("type") != "char":
                continue
            who = e.get("who")
            ch = who if isinstance(who, str) and len(who) == 2 and who[0] == "c" and who[1].isdigit() else None
            _ingest_char(who, ch, e.get("label") or e.get("name"))
    return out


def _invoke_frame_html(render, frame, look, edit, all_frames, *, overlay: bool = False):
    sig = inspect.signature(render)
    params = sig.parameters
    kwargs: dict = {}
    if "edit" in params:
        kwargs["edit"] = edit
    if "overlay" in params:
        kwargs["overlay"] = overlay
    if "all_frames" in params and all_frames is not None:
        kwargs["all_frames"] = all_frames
    if "look" in params:
        if kwargs:
            return render(frame, look, **kwargs)
        return render(frame, look)
    if kwargs:
        return render(frame, **kwargs)
    return render(frame)


def frame_page(
    theme,
    frame,
    look,
    base_href: str | None = None,
    edit: bool = False,
    all_frames=None,
    spec: dict | None = None,
    overlay: bool = False,
):
    if isinstance(frame, dict) and isinstance(frame.get("page"), str) and frame["page"].strip():
        html = frame["page"]          # a frame made editable as a fixed design: its own page, no kit render
        html = _with_kit_fonts(theme, html)
    else:
        html = _kit_frame_html(theme, frame, look, edit, all_frames, spec, overlay)
    return _finish_frame_page(theme, html, base_href, edit)


_KIT_FONTS: dict[str, str] = {}


def _kit_font_faces(theme: str) -> str:
    """The kit's own fonts (@font-face rules of its stylesheets, pointing at its font files)."""
    if theme not in _KIT_FONTS:
        tpl = THEMES / theme / "templates"
        rules = []
        for css in sorted(tpl.glob("*.css")) if tpl.is_dir() else []:
            for m in re.finditer(r"@font-face\s*\{[^}]*\}", css.read_text(errors="ignore")):
                rules.append(re.sub(r"url\(\s*(['\"]?)(?![a-z]+:|/)([^)'\"]+)\1\s*\)",
                                    lambda u: f'url("/themes/{theme}/templates/{u.group(2)}")', m.group(0)))
        rules = list(dict.fromkeys(rules))
        # Mac / Windows system fonts a design made elsewhere often names with no fallback after them ("SF Pro",
        # "Helvetica Neue", -apple-system): the export's browser has none of them and drew the text in a serif font.
        # They are given the kit's own font instead.
        fam = re.search(r"font-family\s*:\s*['\"]?([^;'\"}]+)", rules[0]).group(1).strip() if rules else ""
        if fam:
            own = [r for r in rules if re.search(r"font-family\s*:\s*['\"]?" + re.escape(fam) + r"['\"]?\s*[;}]", r)]
            for alias in _SYSTEM_FONTS:
                rules += [re.sub(r"font-family\s*:\s*[^;}]+", f'font-family:"{alias}"', r, count=1) for r in own]
        _KIT_FONTS[theme] = "\n".join(rules)
    return _KIT_FONTS[theme]


_SYSTEM_FONTS = ("-apple-system", "BlinkMacSystemFont", "SF Pro", "SF Pro Display", "SF Pro Text", "San Francisco",
                 "Helvetica Neue", "HelveticaNeue", "Segoe UI", "Avenir", "Avenir Next", "Roboto", "Open Sans",
                 "Lato", "Poppins", "Montserrat", "Inter var", "Inter Variable", "InterVariable", "Inter Display")


def _with_kit_fonts(theme: str, html: str) -> str:
    """A fixed design or imported page names the kit's fonts (Inter…) but does not load them: in the team's browser they
    may be installed, in the export's they are not, so text fell back to another font. The kit's fonts go into the page."""
    faces = _kit_font_faces(theme)
    if not faces or "data-kit-fonts" in html:
        return html
    fam = re.search(r"font-family\s*:\s*['\"]?([^;'\"}]+)", faces)
    base = f":where(html){{font-family:'{fam.group(1).strip()}',sans-serif}}:where(table){{font-family:inherit}}" if fam else ""   # text with no font named: the kit's, never the browser's serif
    tag = f"<style data-kit-fonts>{base}{faces}</style>"
    if re.search(r"<head[^>]*>", html, re.I):
        return re.sub(r"(<head[^>]*>)", lambda m: m.group(1) + tag, html, count=1, flags=re.I)
    return tag + html


def _kit_frame_html(theme, frame, look, edit, all_frames, spec, overlay):
    mod = builder(theme)
    render = mod.frame_html
    # STUDIO_WEB=1 (set once when the server starts) makes the Hindi kits write picture paths the browser can load
    # (../assets/…) instead of file:// paths for the command-line build. It used to be switched on and off around each
    # render: two renders at once switched it off under each other and a preview came out with file:// paths.
    os.environ["STUDIO_WEB"] = "1"
    cattr = getattr(mod, "CAST", None)
    # Hindi build uses module-global CAST; concurrent /preview iframes would clear each other without a lock.
    if is_hindi_theme_name(theme) and isinstance(cattr, dict):
        with _HINDI_CAST_LOCK:
            prev_cast = dict(cattr)
            try:
                cattr.clear()
                cattr.update(_hindi_merged_cast(spec if isinstance(spec, dict) else None, frame))
                html = _invoke_frame_html(
                    render, frame, look, edit, all_frames, overlay=overlay
                )
            finally:
                cattr.clear()
                cattr.update(prev_cast)
    else:
        html = _invoke_frame_html(render, frame, look, edit, all_frames, overlay=overlay)
    return html


_EDIT_FILES = ("studio_edit.css", "layer_registry.js", "interact.min.js", "studio_edit.js", "psd_collect.js", "psd_layers.js")


def _edit_file_v(name: str) -> int:
    return int((ROOT / "static" / name).stat().st_mtime)


@app.get("/static/edit/{name}")
def static_edit_file(name: str):
    """Edit layers' scripts and styles, kept by the browser (their address carries the file's date)."""
    if name not in _EDIT_FILES:
        raise HTTPException(404, "not found")
    return FileResponse(ROOT / "static" / name, media_type="text/css" if name.endswith(".css") else "text/javascript",
                        headers={"Cache-Control": "public, max-age=31536000, immutable"})


def _finish_frame_page(theme, html, base_href, edit):
    href = base_href if base_href is not None else f"/themes/{theme}/scenes/"
    cw, ch = theme_canvas.canvas_for_theme(theme)
    canvas_meta = f'<meta name="studio-canvas" content="{cw},{ch}">'
    if 'name="studio-canvas"' not in html:
        html = html.replace("<head>", f"<head>{canvas_meta}", 1)
    html = html.replace("<head>", f'<head><base href="{href}">', 1)
    if edit:
        if 'class="studio-edit-mode"' in html:
            html = html.replace(
                'class="studio-edit-mode"',
                'class="studio-edit-mode in-studio-iframe"',
                1,
            )
        elif "<body>" in html:
            html = html.replace("<body>", '<body class="in-studio-iframe">', 1)
        else:      # a fixed-design page: <body data-page="1" ...>
            html = re.sub(r"<body\b([^>]*)>", lambda m: (f'<body{m.group(1)}>' if "in-studio-iframe" in m.group(1) else
                          (re.sub(r'class="', 'class="in-studio-iframe ', m.group(1), count=1) if 'class="' in m.group(1)
                           else f'{m.group(1)} class="in-studio-iframe"').join(("<body", ">"))), html, count=1)
        # the editor's own scripts (~200 KB) are files the browser keeps (?v= their date), not written into every
        # frame's page: moving to another frame in Edit layers used to download them all again each time
        src = lambda n: f"/static/edit/{n}?v={_edit_file_v(n)}"
        html = html.replace("</head>", f'<link rel="stylesheet" href="{src("studio_edit.css")}"></head>', 1)
        html = html.replace(
            "</body>",
            "".join(f'<script src="{src(n)}"></script>' for n in _EDIT_FILES[1:]) + "</body>",
            1,
        )
    return html

# ------------------------------------------------------------------ API
@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    """The app page. The browser keeps it and asks "still the same?" each time (ETag): unchanged, the answer is a few
    bytes instead of the whole page (Graphics, Toolkit and Skill open faster in LA Studio, above all on a slow line)."""
    page = ROOT / "static" / "index.html"
    v = int(max((ROOT / "static" / f).stat().st_mtime for f in ("nx-gs.css", "nx-gs.js")))
    tag = f'"{int(page.stat().st_mtime)}-{v}"'
    hdr = {"ETag": tag, "Cache-Control": "no-cache"}
    if request.headers.get("if-none-match") == tag:
        return Response(status_code=304, headers=hdr)
    return HTMLResponse(page.read_text().replace("__NXV__", str(v)), headers=hdr)


@app.get("/static/{name}")
def static_file(name: str):
    """The redesign's own files (Make Graphics in LA Studio's design)."""
    if name not in ("nx-gs.css", "nx-gs.js"):
        raise HTTPException(404, "not found")
    return FileResponse(ROOT / "static" / name, media_type="text/css" if name.endswith(".css") else "text/javascript",
                        headers={"Cache-Control": "public, max-age=31536000"})

@app.get("/api/kit-thumb/{theme}/{rel:path}")
def kit_thumb(theme: str, rel: str, w: int = 240):
    """A small copy of a kit picture for lists (Skill configuration): a 2 MB PNG becomes ~15 KB, kept for a year."""
    from PIL import Image
    base = (THEMES / theme / "assets").resolve()
    src = (base / rel).resolve()
    if base not in src.parents or not src.is_file() or src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(404, "not found")
    w = max(64, min(int(w or 240), 640))
    out = _THUMB_DIR / "kit" / f"{theme}_{hashlib.sha1(f'{rel}|{src.stat().st_mtime}|{w}'.encode()).hexdigest()[:16]}.webp"
    if not out.is_file():
        out.parent.mkdir(parents=True, exist_ok=True)
        im = Image.open(src)
        im.thumbnail((w, w * 2))
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA")
        im.save(out, "WEBP", quality=80)
    return Response(out.read_bytes(), media_type="image/webp", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/claude-key")
def claude_key_status():
    return claude_client.key_status()


@app.post("/api/claude-key")
async def claude_key_save(req: Request):
    b = await req.json()
    key = (b.get("key") or "").strip()
    if not key:
        raise HTTPException(400, "key is required")
    claude_client.set_api_key(key)
    return claude_client.key_status()


@app.delete("/api/claude-key")
def claude_key_clear():
    if os.environ.get("ANTHROPIC_API_KEY", "").strip():
        raise HTTPException(400, "Key is set via ANTHROPIC_API_KEY env; unset that to use a saved key.")
    claude_client.clear_saved_api_key()
    return claude_client.key_status()


@app.get("/api/themes")
def themes(): return sorted(p.name for p in THEMES.iterdir() if (p / "SKILL.md").exists())


@app.get("/api/theme-meta")
def theme_meta():
    return theme_canvas.theme_meta_map()


@app.get("/api/status")
def status():
    import socket
    with connect() as c:
        n = c.execute("select count(*) as n from projects").fetchone()["n"]
    eq, er = _export_load_snapshot()
    out = {
        "project_count": n,
        "backend": backend(),
        "host": socket.gethostname(),
        "export_queued": eq,
        "export_running": er,
        "studio_ui": os.environ.get("RAILWAY_GIT_COMMIT_SHA")
        or os.environ.get("GIT_COMMIT")
        or str(int((ROOT / "static" / "index.html").stat().st_mtime)),
    }
    if backend() == "sqlite":
        out["db_path"] = str(SQLITE_PATH)
        out["db_mtime"] = SQLITE_PATH.stat().st_mtime if SQLITE_PATH.exists() else None
    else:
        out["db_path"] = "postgres (DATABASE_URL)"
    return out


@app.get("/api/projects")
def projects():
    with connect() as c:
        return c.execute("select id,name,theme,updated_by,updated_at from projects order by updated_at desc").fetchall()

_DEFAULT_LOOK = {"anchor": "right", "fss": "blue", "props": ["coins"]}


@app.get("/api/projects/summary")
def projects_summary():
    """Everything the video lists show (cards and table) in one call: frames made, the first frame (for the card's
    picture), the kit, the LA Studio project it is the Graphics step of, whether it was sent to Layers, and whether it
    is being made right now. Sorting and filtering happen in the page."""
    with connect() as c:
        rows = c.execute("select id,name,theme,updated_by,updated_at,spec,look from projects order by updated_at desc").fetchall()
    try:
        la = {int(l["project_id"]): l for l in la_link.links()}
    except Exception:
        la = {}
    now = time.time()
    out = []
    for r in rows:
        r = dict(r)
        try:
            spec = json.loads(r.pop("spec") or "null") or {}
        except ValueError:
            spec = {}
        try:
            look = json.loads(r.pop("look") or "{}") or {}
        except ValueError:
            look = {}
        if look.get("toolkit"):   # a kit's toolkit (templates), opened from its own button, not a video
            continue
        frames = [f for f in (spec.get("frames") or []) if isinstance(f, dict)]
        pr = PROGRESS.get(r["id"]) or {}
        running = pr.get("state") == "running" and now - (pr.get("ts") or pr.get("started") or 0) < 900
        l = la.get(r["id"]) or {}
        sent = look.get("sent_layers") or 0
        out.append({**r, "frames": len(frames), "first_fid": str(frames[0].get("id")) if frames else None,
                    "making": bool(running), "pdf": look.get("sb_import") == "pdf",
                    "pdf_done": bool(spec.get("pdf_done")), "la_project": l.get("la_project"),
                    "la_name": l.get("la_name") or "", "in_layers": bool(sent and len(frames)),
                    "sent_layers": sent, "channel": la_link.channel_of(r.get("theme") or ""),
                    "people": [x for x in (look.get("people") or []) if isinstance(x, str)],
                    "created_by": look.get("created_by") or "",
                    "assigned": look.get("assigned") if isinstance(look.get("assigned"), dict) else None})
    return out


@app.post("/api/projects/{pid}/assign")
async def assign_project(pid: int, req: Request):
    """Assign a video to a person ({"email", "name"}; an empty email takes the assignment off). It then shows under their
    "My projects". No Undo step; the change log keeps who assigned it and when."""
    b = await req.json()
    email = str(b.get("email") or "").strip().lower()[:120]
    name = str(b.get("name") or "").strip()[:80]
    if email and "@" not in email:
        raise HTTPException(400, "pick a person")
    by = who(req)

    def run():
        with connect() as c:
            row = c.execute("select look from projects where id=?", (pid,)).fetchone()
            if not row:
                raise HTTPException(404, "project not found")
            try:
                look = json.loads(row["look"] or "{}") or {}
            except ValueError:
                look = {}
            if email:
                look["assigned"] = {"email": email, "name": name or email, "by": by, "at": time.time()}
            else:
                look.pop("assigned", None)
            c.execute("update projects set look=? where id=?", (json.dumps(look, ensure_ascii=False), pid))
            c.commit()
            return look.get("assigned")
    return {"assigned": await _db_call(run)}


@app.post("/api/projects/{pid}/sent-layers")
def mark_sent_layers(pid: int):
    """Make Layers sent this video's frames to LA Studio: the lists show it as "In Layers". No Undo step."""
    with connect() as c:
        row = c.execute("select look from projects where id=?", (pid,)).fetchone()
        if not row:
            raise HTTPException(404, "project not found")
        try:
            look = json.loads(row["look"] or "{}") or {}
        except ValueError:
            look = {}
        look["sent_layers"] = time.time()
        c.execute("update projects set look=? where id=?", (json.dumps(look, ensure_ascii=False), pid))
        c.commit()
    return {"ok": True, "sent_layers": look["sent_layers"]}


_THUMB_DIR = pathlib.Path(tempfile.gettempdir()) / "graphics_studio_thumbs"
_THUMB_SEM = threading.Semaphore(2)
_THUMB_ASEM = None
_KIT_SIG: dict = {}


def _kit_sig(theme: str) -> str:
    """The kit's own code and styles, hashed once per process: a thumbnail made before a kit change is not shown after it."""
    if theme not in _KIT_SIG:
        import hashlib
        h = hashlib.sha1()
        d = THEMES / theme
        for f in sorted([*d.glob("scripts/*.py"), *d.glob("templates/*.css"), *d.glob("templates/*.js")]):
            try:
                h.update(f.name.encode()); h.update(f.read_bytes())
            except OSError:
                pass
        _KIT_SIG[theme] = h.hexdigest()[:10]
    return _KIT_SIG[theme]


def _plate_sig(theme: str, pid: int) -> str:
    """the project's uploaded plate is always user_<pid>.png: its time goes in cache keys, so a new upload shows"""
    try:
        return str(int((THEMES / theme / "assets/plates" / f"user_{pid}.png").stat().st_mtime))
    except OSError:
        return ""


def _thumb_db(c) -> None:
    from db_store import once

    def make(conn):
        conn.execute("create table if not exists thumb_cache(k text primary key, data text, ts real)")
        conn.commit()
    once("thumb_cache", c, make)


def _thumb_get(key: str) -> bytes | None:
    """Thumbnails are kept in the database too: the server's temp folder is emptied on every deploy, and re-making every
    card and filmstrip picture after a deploy kept the one browser busy (previews blank, Send to Animate waiting)."""
    import base64
    try:
        with connect() as c:
            _thumb_db(c)
            r = c.execute("select data from thumb_cache where k=?", (key,)).fetchone()
        return base64.b64decode(r["data"]) if r and r.get("data") else None
    except Exception:
        return None


def _thumb_put(key: str, data: bytes) -> None:
    import base64, random
    try:
        with connect() as c:
            _thumb_db(c)
            c.execute("insert into thumb_cache(k,data,ts) values(?,?,?) on conflict(k) do nothing", (key, base64.b64encode(data).decode(), time.time()))
            if random.random() < 0.02:   # now and then: pictures nobody asked for in 60 days go
                c.execute("delete from thumb_cache where ts < ?", (time.time() - 60 * 86400,))
            c.commit()
    except Exception:
        pass


_THUMB_LOADS: dict[int, tuple[float, float, dict]] = {}
_THUMB_IDX: dict[tuple[int, str, int], tuple[float, pathlib.Path, float]] = {}   # (video, frame, width) → (updated_at, picture)


def _updated_at(pid: int):
    with connect() as c:
        r = c.execute("select updated_at from projects where id=?", (pid,)).fetchone()
    if not r:
        raise HTTPException(404, "project not found")
    return r["updated_at"]


def _load_for_thumbs(pid: int) -> dict:
    """The video for its frame pictures: read once while it is unchanged (a list of 30 thumbnails read the whole video
    30 times; a big one, 30 × several MB from the database, and opening it waited behind them)."""
    with connect() as c:
        r = c.execute("select updated_at from projects where id=?", (pid,)).fetchone()
    if not r:
        raise HTTPException(404, "project not found")
    hit = _THUMB_LOADS.get(pid)
    if hit and hit[0] == r["updated_at"] and time.time() - hit[1] < 20:   # 20 s: a few writes don't move updated_at
        return hit[2]
    p = load(pid)
    if len(_THUMB_LOADS) > 32:
        _THUMB_LOADS.clear()
    _THUMB_LOADS[pid] = (r["updated_at"], time.time(), p)
    return p


@app.get("/api/projects/{pid}/frames/{fid}/thumb.png")
async def frame_thumb(pid: int, fid: str, w: int = 480):
    """A small picture of one frame for the cards, filmstrip and lists. Cached on disk by the frame's content, so a
    changed frame gets a new picture and an unchanged one is never rendered twice."""
    import hashlib
    w0 = max(120, min(int(w or 480), 960))
    ua = await _db_call(_updated_at, pid)
    known = _THUMB_IDX.get((pid, fid, w0))
    if known and known[0] == ua and time.time() - known[2] < 600 and known[1].exists():   # 10 min: plates and kits can change too   # unchanged since its picture was made: no need to read the video
        return Response(known[1].read_bytes(), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})
    p = (await _db_call(_load_for_thumbs, pid))
    fr = next((f for f in ((p.get("spec") or {}).get("frames") or []) if str(f.get("id")) == fid), None)
    if fr is None:
        raise HTTPException(404, "frame not found")
    w = max(120, min(int(w or 480), 960))
    key = hashlib.sha1(json.dumps([p["theme"], fr, effective_look(p), (p.get("spec") or {}).get("gen"), w, _kit_sig(p["theme"]), _plate_sig(p["theme"], pid)],
                                  sort_keys=True, default=str).encode()).hexdigest()[:20]
    path = _THUMB_DIR / f"{pid}_{key}.jpg"
    hdr = {"Cache-Control": "private, max-age=3600"}   # its address carries the frame's version
    if len(_THUMB_IDX) > 20000:
        _THUMB_IDX.clear()
    _THUMB_IDX[(pid, fid, w)] = (ua, path, time.time())
    if path.exists():
        return Response(path.read_bytes(), media_type="image/jpeg", headers=hdr)
    kept = await asyncio.to_thread(_thumb_get, f"{pid}_{key}")
    if kept:
        _THUMB_DIR.mkdir(parents=True, exist_ok=True)
        path.write_bytes(kept)
        return Response(kept, media_type="image/jpeg", headers=hdr)
    pages = _export_pages(p, {fid})
    if not pages:
        raise HTTPException(404, "frame has nothing to draw yet")
    cw, ch = theme_canvas.canvas_for_theme(p["theme"])

    def render() -> bytes:
        from PIL import Image
        import io
        with _THUMB_SEM:
            try:
                files = exporter._SharedBrowser.render(pages, True, (cw, ch), timeout=90)
                png = files.get(f"png/{pages[0][0]}.png")
            except Exception:
                png = None
            if not png:
                png = exporter.export_png(pages, (cw, ch))
        im = Image.open(io.BytesIO(png)).convert("RGB")
        im.thumbnail((w, w * 2))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=82)
        return buf.getvalue()

    global _THUMB_ASEM
    if _THUMB_ASEM is None:
        _THUMB_ASEM = asyncio.Semaphore(2)
    try:
        async with _THUMB_ASEM:   # wait for a turn here, not inside a worker thread: a page of 40 thumbnails used to hold
            data = await asyncio.to_thread(render)   # 40 of the server's threads, and previews / Send to Animate waited behind them
    except Exception as e:
        raise HTTPException(502, detail=f"thumbnail failed: {e}") from e
    _THUMB_DIR.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    await asyncio.to_thread(_thumb_put, f"{pid}_{key}", data)
    return Response(data, media_type="image/jpeg", headers=hdr)

@app.post("/api/projects")
async def create(req: Request):
    b = await req.json()
    look = _with_person({**_DEFAULT_LOOK, **(b.get("look") or {})})
    try:
        pid = (await _db_call(insert_project, 
            b["name"], b.get("theme", "varsity-english"), b.get("script", ""),
            json.dumps(look), who(req), time.time(),
        ))
    except Exception as e:
        raise HTTPException(500, detail=f"Database: {e}") from e
    return (await _db_call(load, pid))

@app.get("/api/projects/{pid}")
def get(pid: int):
    p = load(pid)
    m = _making(pid)
    if m:   # frames are being made for this video (maybe by someone else): the page shows it instead of offering Generate
        p["making"] = m
    return p


def _making(pid: int) -> dict | None:
    """What is being made for this video right now ({kind, msg, elapsed}), or None. A run with no news for 15 min is over."""
    pr = PROGRESS.get(pid) or {}
    if pr.get("state") != "running" or time.time() - (pr.get("ts") or pr.get("started") or 0) > 900:
        return None
    return {"kind": pr.get("kind") or "script", "msg": pr.get("msg") or "Making the frames…",
            "elapsed": round(time.time() - (pr.get("started") or time.time()))}


def _busy_check(pid: int) -> None:
    """One generation per video at a time: the second person who presses Generate sees the frames being made instead."""
    if _making(pid):
        raise HTTPException(409, "Frames are already being made for this video. They show up here when they are ready.")


def _delete_project(pid: int) -> dict:
    with connect() as c:
        if not c.execute("select id from projects where id=?", (pid,)).fetchone():
            raise HTTPException(404, "project not found")
        c.execute("delete from versions where project_id=?", (pid,))
        c.execute("delete from projects where id=?", (pid,))
        c.commit()
    try:
        for l in la_link.links():
            if l["project_id"] == pid:
                la_link.unlink(l["la_project"])
    except Exception as e:
        print(f"la link cleanup skipped: {e}")
    return {"ok": True}


# ---------------------------------------------------------------- LA Studio (step 1 "Graphics")
@app.get("/api/health/assets")
def health_assets():
    return asset_gen.storage_status()


@app.get("/api/hierarchy")
def la_hierarchy():
    """Channels → kits, for LA Studio's channel list and its new-project kit choice."""
    return la_link.hierarchy(themes())


@app.get("/api/la/links")
def la_links():
    return {"links": la_link.links()}


@app.post("/api/la/link")
async def la_link_route(req: Request):
    """Link an LA Studio project to a Graphics Studio project: an existing one (project_id) or a new one
    (name + theme). Returns the Graphics Studio project."""
    b = await req.json()
    la = str(b.get("la_project") or "")
    if not la_link.LA_ID.match(la):
        raise HTTPException(400, "Missing LA Studio project id")
    pid = b.get("project_id")
    if pid:
        (await _db_call(load, int(pid)))
    else:
        theme = b.get("theme") or ""
        if theme not in themes():
            raise HTTPException(400, "Pick a kit")
        name = (b.get("name") or "").strip()[:120] or "Untitled"
        look = {**_DEFAULT_LOOK, **({"look_line": ""} if theme != "varsity-english" else {})}
        pid = (await _db_call(insert_project, name, theme, "", json.dumps(look), who(req), time.time()))
    (await _db_call(la_link.link, la, int(pid), b.get("la_name") or ""))
    return (await _db_call(load, int(pid)))


@app.post("/api/la/unlink")
async def la_unlink_route(req: Request):
    b = await req.json()
    (await _db_call(la_link.unlink, str(b.get("la_project") or "")))
    return {"ok": True}


@app.get("/api/la/project/{la_project}")
def la_project_lookup(la_project: str):
    pid = la_link.project_for(la_project)
    return {"project_id": pid}


_INLINE_SLOTS = threading.BoundedSemaphore(int(os.environ.get("STUDIO_INLINE_MAX", "2")))


@app.get("/api/projects/{pid}/frames/{fid}/export.html", response_class=HTMLResponse)
def export_frame_html(pid: int, fid: str):
    """One frame as a self-contained HTML (fonts and pictures inlined): what LA Studio's Import Graphics turns
    into an exact layered PSD. At most STUDIO_INLINE_MAX (2) are built at once: each inlines megabytes of
    pictures, and a burst of them used to starve every other request."""
    import hashlib
    p = load(pid)
    pages = _export_pages(p, {fid}, layers=True)
    if not pages:
        raise HTTPException(404, "frame not found or not a graphic")
    fr = next((x for x in (p.get("spec") or {}).get("frames") or [] if str(x.get("id")) == fid), {})
    tag = _psd_names_tag(fr)
    if tag:   # the names / decoration group Edit layers shows: the exporter puts them on the layers
        h = pages[0][1]
        h = h.replace("</body>", tag + "</body>", 1) if "</body>" in h else h + tag
        pages[0] = (pages[0][0], h, *pages[0][2:])
    key = hashlib.sha1((getattr(exporter, "EXPORT_V", "") + p["theme"] + _kit_sig(p["theme"]) + _plate_sig(p["theme"], pid) + pages[0][1]).encode("utf-8", "replace")).hexdigest()[:24]
    path = _THUMB_DIR / f"x_{pid}_{key}.html"   # the same frame sent again (Send to Animate, Open in Photoshop): not rendered twice
    if path.exists():
        return HTMLResponse(path.read_text("utf-8"))
    with _INLINE_SLOTS:
        out = exporter.frame_page_for_layers(pages[0][1], THEMES / p["theme"], theme_canvas.canvas_for_theme(p["theme"]))
    try:
        _THUMB_DIR.mkdir(parents=True, exist_ok=True); path.write_text(out, "utf-8")
    except OSError:
        pass
    return HTMLResponse(out)


# ---------------------------------------------------------------- toolkit (ZO Product): ready-made frames
def _toolkit_projects(theme: str) -> list[dict]:
    """Every toolkit of this kit ({pid, name}), the first one made first. A kit can have several (e.g. "IPO New" next to
    the first ZO IPO toolkit), each with its own templates and categories."""
    with connect() as c:
        rows = c.execute("select id, name, look from projects where theme=? order by id", (theme,)).fetchall()
    out = []
    for r in rows:
        try:
            if (json.loads(r["look"] or "{}") or {}).get("toolkit"):
                out.append({"pid": r["id"], "name": r["name"] or toolkit.NAME.get(theme, "Toolkit")})
        except ValueError:
            pass
    return out


def _toolkit_project(theme: str, pid=None) -> dict:
    """A toolkit of the kit: the one asked for (pid), else the first (made the first time)."""
    have = _toolkit_projects(theme)
    if pid not in (None, ""):
        try:
            want = int(pid)
        except (TypeError, ValueError):
            raise HTTPException(400, "bad toolkit")
        if not any(t["pid"] == want for t in have):
            raise HTTPException(404, "that toolkit is not this kit's")
        return load(want)
    if have:
        return load(have[0]["pid"])
    pid = insert_project(toolkit.NAME.get(theme, "Toolkit"), theme, "", json.dumps({**_DEFAULT_LOOK, "toolkit": True}),
                         "toolkit", time.time())
    save(pid, "toolkit", "toolkit created", spec={"frames": []})
    return load(pid)


def _need_toolkit(theme: str):
    if not toolkit.enabled(theme):
        raise HTTPException(400, "this kit has no toolkit yet")


def _tk_view(tk: dict, theme: str) -> dict:
    spec = tk.get("spec") or {}
    frames = [f for f in spec.get("frames") or [] if isinstance(f, dict)]
    return {"pid": tk["id"], "name": tk.get("name"), "theme": theme, "updated_at": tk.get("updated_at"),
            "categories": toolkit.categories(spec), "templates": [toolkit.template_view(f) for f in frames]}


@app.get("/api/toolkit")
async def toolkit_get(theme: str, pid: str = ""):
    _need_toolkit(theme)
    tk = await _db_call(_toolkit_project, theme, pid or None)
    return {**_tk_view(tk, theme), "toolkits": await _db_call(_toolkit_projects, theme)}


@app.post("/api/toolkit/new")
async def toolkit_new(req: Request):
    """Another toolkit for a kit (e.g. "IPO New" on the ZO IPO kit): its own templates and categories."""
    b = await req.json()
    theme = b.get("theme") or ""
    _need_toolkit(theme)
    name = re.sub(r"\s+", " ", str(b.get("name") or "")).strip()[:60]
    if not name:
        raise HTTPException(400, "give the toolkit a name")
    have = await _db_call(_toolkit_projects, theme)
    if not have:
        await _db_call(_toolkit_project, theme)       # the kit's first toolkit stays the first
    if any(t["name"].lower() == name.lower() for t in await _db_call(_toolkit_projects, theme)):
        raise HTTPException(400, f"there is already a toolkit called {name}")
    cats = [toolkit.clean_cat(c) for c in (b.get("categories") or []) if toolkit.clean_cat(c)]
    pid = await _db_call(insert_project, name, theme, "", json.dumps({**_DEFAULT_LOOK, "toolkit": True}), who(req), time.time())
    await _db_call(save, pid, who(req), "toolkit created", spec={"frames": [], "tk_categories": cats})
    tk = await _db_call(load, pid)
    return {**_tk_view(tk, theme), "toolkits": await _db_call(_toolkit_projects, theme)}


@app.post("/api/toolkit/categories")
async def toolkit_categories(req: Request):
    """Add / rename / delete a toolkit's category, or move a template to another (op move: name = template id)."""
    b = await req.json()
    tk = await _db_call(load, int(b.get("pid") or 0))
    if not toolkit.is_toolkit(tk):
        raise HTTPException(400, "not a toolkit")
    try:
        spec = toolkit.category_op(tk.get("spec") or {"frames": []}, str(b.get("op") or ""), b.get("name") or "", b.get("to") or "")
    except ValueError as e:
        raise HTTPException(400, str(e))
    await _db_call(save, tk["id"], who(req), f"category {b.get('op')}", spec=spec)
    return _tk_view(await _db_call(load, tk["id"]), tk["theme"])


# ---- moving toolkits between servers (staging → production): one JSON file with the templates and their pictures ----
_TK_ASSET = re.compile(r"(?<![\w.-])((?:gen|uploads|plates)/[A-Za-z0-9._ -]+\.(?:png|jpe?g|webp|svg|gif))")


def _tk_bundle(tk: dict) -> dict:
    theme = tk["theme"]
    spec, look = tk.get("spec") or {"frames": []}, tk.get("look") if isinstance(tk.get("look"), dict) else {}
    keep = {k: look[k] for k in ("presenter", "plate", "anchor") if k in look}
    text = json.dumps([spec, keep], ensure_ascii=False)
    assets = {}
    for rel in sorted(set(_TK_ASSET.findall(text))):
        path = THEMES / theme / "assets" / rel
        if not path.is_file() and rel.startswith("gen/"):
            asset_gen.restore_one(theme, rel.split("/", 1)[1])      # a stored picture not on disk after a deploy
        if path.is_file():
            assets[rel] = base64.b64encode(path.read_bytes()).decode()
    return {"name": tk.get("name"), "theme": theme, "spec": spec, "look": keep, "assets": assets}


def _tk_restore(b: dict, user: str) -> dict:
    """A toolkit from an exported file: its pictures are kept like the kit's own (database + disk), so a deploy keeps
    them; it fills the kit's toolkit of the same name when that one is empty, else comes in as a new toolkit."""
    theme = str(b.get("theme") or "")
    if not toolkit.enabled(theme):
        raise HTTPException(400, f"this server has no toolkit for {theme or 'that kit'}")
    text = json.dumps([b.get("spec") or {"frames": []}, b.get("look") or {}], ensure_ascii=False)
    for rel, data in (b.get("assets") or {}).items():
        if not _TK_ASSET.fullmatch(rel):
            continue
        raw = base64.b64decode(data)
        ext = rel.rsplit(".", 1)[-1].lower().replace("jpeg", "jpg")
        new = asset_gen.store(theme, f"toolkit import {rel} {hashlib.sha1(raw).hexdigest()[:12]}", raw, ext, "toolkit-import")
        text = re.sub(r"(?<![\w.-])" + re.escape(rel), lambda m, n=new: n, text)
    spec, keep = json.loads(text)
    if not isinstance(spec, dict) or not isinstance(spec.get("frames"), list):
        raise HTTPException(400, "that file is not an exported toolkit")
    name = re.sub(r"\s+", " ", str(b.get("name") or "Toolkit")).strip()[:60] or "Toolkit"
    have = _toolkit_projects(theme)
    same = next((t for t in have if t["name"].lower() == name.lower()), None)
    if same and not ((load(same["pid"]).get("spec") or {}).get("frames")):
        pid = same["pid"]
    else:
        if same:
            n = 2
            while any(t["name"].lower() == f"{name} ({n})".lower() for t in have):
                n += 1
            name = f"{name} ({n})"
        if not have:
            _toolkit_project(theme)                        # the kit's first toolkit stays the first
        pid = insert_project(name, theme, "", json.dumps({**_DEFAULT_LOOK, "toolkit": True}), user, time.time())
    tk = load(pid)
    look = {**(tk.get("look") or {}), **(keep if isinstance(keep, dict) else {}), "toolkit": True}
    save(pid, user, "toolkit imported", spec=spec, look=look)
    return {"pid": pid, "name": load(pid)["name"], "theme": theme, "templates": len(spec["frames"])}


@app.get("/api/toolkit/export")
async def toolkit_export(theme: str = "", pid: str = ""):
    """One toolkit (theme + pid), or every toolkit of every kit (nothing given), as a file to import on another server."""
    if theme:
        _need_toolkit(theme)
        tks = [await _db_call(_toolkit_project, theme, pid or None)]
    else:
        tks = [await _db_call(load, t["pid"]) for th in toolkit.THEMES_WITH_TOOLKIT for t in await _db_call(_toolkit_projects, th)]
    out = {"graphics_studio_toolkits": 1, "exported": time.time(), "toolkits": [await asyncio.to_thread(_tk_bundle, t) for t in tks]}
    fn = "toolkits.json" if not theme else re.sub(r"[^A-Za-z0-9_-]+", "_", tks[0].get("name") or "toolkit") + ".json"
    return Response(json.dumps(out, ensure_ascii=False), media_type="application/json", headers={"Content-Disposition": f'attachment; filename="{fn}"'})


@app.post("/api/toolkit/import")
async def toolkit_import(req: Request, file: UploadFile = File(...)):
    try:
        b = json.loads((await file.read()).decode("utf-8"))
    except Exception:
        raise HTTPException(400, "that file could not be read (an exported toolkits .json)")
    if not isinstance(b, dict) or not isinstance(b.get("toolkits"), list):
        raise HTTPException(400, "that file is not an exported toolkit")
    done = []
    for t in b["toolkits"]:
        if isinstance(t, dict):
            done.append(await asyncio.to_thread(_tk_restore, t, who(req)))
    return {"imported": done}


def _tk_add(tk: dict, t: dict, category: str) -> dict:
    spec = dict(tk.get("spec") or {"frames": []})
    spec, cat = toolkit.with_category(spec, category or "")
    if cat:
        t["tk_cat"] = cat
    spec["frames"] = list(spec.get("frames") or []) + [t]
    return spec


@app.post("/api/toolkit/save")
async def toolkit_save(req: Request):
    """Save a video's frame as a template (into toolkit `tk`, else the kit's first; in `category`)."""
    b = await req.json()
    src = await _db_call(load, int(b["pid"]))
    _need_toolkit(src["theme"])
    fr = next((f for f in (src.get("spec") or {}).get("frames") or [] if str(f.get("id")) == str(b["fid"])), None)
    if not fr:
        raise HTTPException(404, "frame not found")
    tk = await _db_call(_toolkit_project, src["theme"], b.get("tk"))
    t = toolkit.from_frame(src, fr, b.get("name") or "", list((tk.get("spec") or {}).get("frames") or []))
    spec = _tk_add(tk, t, b.get("category") or "")
    await _db_call(save, tk["id"], who(req), f"template saved: {t['name']}", spec=spec)
    return {"pid": tk["id"], "template": toolkit.template_view(t)}


@app.post("/api/toolkit/blank")
async def toolkit_blank(req: Request):
    """A new template on one of the kit's presenter photos."""
    b = await req.json()
    theme = b.get("theme") or "zo-product-graphics"
    _need_toolkit(theme)
    tk = await _db_call(_toolkit_project, theme, b.get("tk"))
    t = toolkit.blank(b.get("plate") or "m2_right", list((tk.get("spec") or {}).get("frames") or []))
    spec = _tk_add(tk, t, b.get("category") or "")
    await _db_call(save, tk["id"], who(req), "new template", spec=spec)
    return {"pid": tk["id"], "template": toolkit.template_view(t)}


@app.post("/api/toolkit/psd")
async def toolkit_psd(req: Request, theme: str = Form(...), file: UploadFile = File(...), tk: str = Form(""), category: str = Form("")):
    """A template from a layered PSD (photo layer + live text + shapes + pictures)."""
    _need_toolkit(theme)
    raw = await file.read()
    tkp = await _db_call(_toolkit_project, theme, tk or None)
    frames = list((tkp.get("spec") or {}).get("frames") or [])
    try:
        t = await asyncio.to_thread(toolkit.psd_to_template, raw, theme, frames,
                                    lambda desc, data, ext: asset_gen.store(theme, desc, data, ext, "toolkit"))
    except Exception as e:
        raise HTTPException(400, f"That PSD could not be read ({type(e).__name__}: {str(e)[:160]})")
    t["name"] = re.sub(r"\.psd$", "", file.filename or "", flags=re.I)[:80] or f"Template {len(frames) + 1}"
    spec = _tk_add(tkp, t, category)
    await _db_call(save, tkp["id"], who(req), f"template from PSD: {t['name']}", spec=spec)
    return {"pid": tkp["id"], "template": toolkit.template_view(t)}


@app.post("/api/toolkit/upload")
async def toolkit_upload(req: Request):
    """Several templates at once from pictures (PNG / JPG: the picture as one layer) and layered PSDs (their layers), into
    toolkit `tk` and `category`."""
    form = await req.form()
    theme = str(form.get("theme") or "")
    _need_toolkit(theme)
    tkp = await _db_call(_toolkit_project, theme, form.get("tk") or None)
    ups = [(v.filename, await v.read()) for k, v in form.multi_items() if k == "files" and getattr(v, "filename", None)]
    if not ups:
        raise HTTPException(400, "no files")
    spec = dict(tkp.get("spec") or {"frames": []})
    spec, cat = toolkit.with_category(spec, str(form.get("category") or ""))
    frames = list(spec.get("frames") or [])
    canvas = theme_canvas.canvas_for_theme(theme)
    made, bad = [], []
    for name, raw in ups:
        try:
            if name.lower().endswith(".psd"):
                t = await asyncio.to_thread(toolkit.psd_to_template, raw, theme, frames,
                                            lambda desc, data, ext: asset_gen.store(theme, desc, data, ext, "toolkit"))
                t["name"] = re.sub(r"\.psd$", "", name, flags=re.I)[:80] or t.get("name")
            elif re.search(r"\.(png|jpe?g|webp)$", name, re.I):
                t = await asyncio.to_thread(toolkit.picture_template, theme, name, raw, frames, canvas)
            else:
                bad.append(f"{name}: not a PNG, JPG or PSD"); continue
        except Exception as e:
            bad.append(f"{name}: {type(e).__name__}"); continue
        if cat:
            t["tk_cat"] = cat
        frames.append(t); made.append(t)
    if not made:
        raise HTTPException(400, "Nothing could be added: " + "; ".join(bad[:4]))
    spec["frames"] = frames
    await _db_call(save, tkp["id"], who(req), f"{len(made)} template{'s' if len(made) != 1 else ''} uploaded", spec=spec)
    return {"pid": tkp["id"], "templates": [toolkit.template_view(t) for t in made], "skipped": bad}


@app.get("/api/projects/{pid}/pdf-lines")
async def pdf_lines(pid: int):
    """The storyboard PDF's text, line by line: what a toolkit frame can be picked for when there is no script."""
    try:
        raw = storyboard_pdf.read_pdf(pid)
    except (FileNotFoundError, ValueError):
        return {"lines": []}
    return {"lines": await asyncio.to_thread(toolkit.pdf_lines, raw)}


@app.post("/api/projects/{pid}/toolkit-frame")
async def toolkit_frame(pid: int, req: Request):
    """Put a copy of a template into this video for the chosen script lines."""
    b = await req.json()
    p = await _db_call(load, pid)
    _need_toolkit(p["theme"])
    tk = await _db_call(_toolkit_project, p["theme"], b.get("tk_pid"))
    tpl = next((f for f in (tk.get("spec") or {}).get("frames") or [] if str(f.get("id")) == str(b.get("tk_fid"))), None)
    if not tpl:
        raise HTTPException(404, "template not found")
    lines = b.get("lines") or []
    if not (isinstance(lines, list) and len(lines) == 2):
        raise HTTPException(400, "choose the script lines first")
    spec, fid = toolkit.place(p, tpl, tk.get("look") or {}, lines, b.get("text") or "", b.get("src") or "script")
    await _db_call(save, pid, who(req), f"toolkit frame: {tpl.get('name') or tpl.get('id')}", spec=spec)
    return {**(await _db_call(load, pid)), "new_fid": fid}


@app.post("/api/projects/{pid}/z1-split")
async def z1_split_route(pid: int, req: Request):
    """Zero1 Hindi, before Make Layers: give the characters in the frames' scene plates their own picture (and a clean
    background behind them), so each becomes its own PSD layer. Kept on the plate for next time."""
    b = await req.json()
    p = await _db_call(load, pid)
    if not z1_plates.is_theme(p.get("theme") or ""):
        return {"split": [], "kept": {}, "failed": {}, "already": 0}

    async def job():
        import z1_split
        ids = {str(x) for x in (b.get("ids") or [f.get("id") for f in (p.get("spec") or {}).get("frames") or []])}
        new_spec, rep = await asyncio.to_thread(z1_split.split_frames, p.get("spec") or {}, ids)
        if rep["split"] or rep["kept"]:
            def save():   # straight onto the stored spec (no Undo step): only the split records are added
                with connect() as c:
                    row = c.execute("select spec from projects where id=?", (pid,)).fetchone()
                    cur = json.loads((row or {}).get("spec") or "null") if row else None
                    if not isinstance(cur, dict):
                        return
                    gen = dict(cur.get("gen") or {})
                    for k, v in (new_spec.get("gen") or {}).items():
                        if isinstance(gen.get(k), dict) and isinstance(v, dict) and v.get("split") and v["split"].get("of") == gen[k].get("file"):
                            gen[k] = {**gen[k], "split": v["split"]}
                    cur["gen"] = gen
                    c.execute("update projects set spec=?, updated_at=? where id=?", (json.dumps(cur, ensure_ascii=False), time.time(), pid))
                    c.commit()
            await _db_call(save)
        return rep
    return _stream_json(job())


@app.delete("/api/projects/{pid}")
def delete_project(pid: int):
    return _delete_project(pid)


@app.post("/api/projects/{pid}/delete")
def delete_project_post(pid: int):
    return _delete_project(pid)


@app.post("/api/projects/{pid}/storyboard")
async def make_storyboard(pid: int, req: Request):
    """Generate runs 3–6 min (thinking + render review). Railway closes a request after 5 min with no
    bytes sent, so stream a space every 15 s and send the JSON at the end (leading spaces are valid JSON).
    Errors after streaming starts come back as {"__stream_error": "..."}; the UI's api() raises on it."""
    b = await req.json()
    (await _db_call(load, pid))  # 404 before streaming starts
    _busy_check(pid)
    return _stream_json(_tracked_gen(pid, _make_storyboard(pid, b, who(req))))


async def _tracked_gen(pid: int, coro):
    """A storyboard being written is shown to everyone who opens the video (PROGRESS), not only to whoever pressed
    Generate. (Zero1 Hindi's live run sets its own progress; this one then leaves it alone.)"""
    run = uuid.uuid4().hex
    PROGRESS[pid] = {"run": run, "state": "running", "kind": "script", "stage": "writing", "msg": "Writing the storyboard…",
                     "rev": 0, "started": time.time(), "ts": time.time()}
    try:
        return await coro
    finally:
        if _live(pid, run) and (PROGRESS.get(pid) or {}).get("state") == "running":
            _progress(pid, run, state="done", stage="done", msg="Done")


def _stream_json(coro) -> StreamingResponse:
    """Run a long job, sending a space every 15 s so Railway's 5-min idle cut-off never fires,
    then the JSON result (leading spaces are valid JSON). Errors become {"__stream_error": ...}."""
    task = asyncio.create_task(coro)

    async def body():
        while True:
            done, _ = await asyncio.wait({task}, timeout=15)
            if done:
                break
            yield b" "
        try:
            yield json.dumps(task.result(), default=str).encode()
        except HTTPException as e:
            yield json.dumps({"__stream_error": str(e.detail), "status": e.status_code}).encode()
        except Exception as e:
            yield json.dumps({"__stream_error": f"{type(e).__name__}: {e}", "status": 500}).encode()

    return StreamingResponse(body(), media_type="application/json")


def _with_assets(theme: str, finalize, report: dict, pdf: dict | None = None, on_plate=None):
    """finalize → then replace TODO asset placeholders (runs again after each critique fix)."""
    def fin(sp):
        if finalize:
            sp = finalize(sp)
        if z1_plates.is_theme(theme):
            sp, r = z1_plates.fill(sp, log=print, pdf=pdf, on_plate=on_plate)
        else:
            sp, r = asset_gen.fill_spec(theme, sp, log=print)
        report.setdefault("filled", {}).update(r["filled"])
        report.setdefault("failed", {}).update(r["failed"])
        for d in r["filled"]:
            report["failed"].pop(d, None)
        return sp
    return fin


def _pdf_ref(pid: int) -> dict | None:
    """The project's storyboard PDF for plate references (cache name changes when the PDF is replaced)."""
    path = storyboard_pdf.pdf_path(pid)
    if not path.is_file():
        return None
    return {"path": str(path), "key": f"{pid}_{int(path.stat().st_mtime)}"}


# ---------------------------------------------------------------- live preview (Zero1 Hindi)
# Same storyboard call, same plates, same review as before; the only difference is that frames and plates are
# saved as they appear, so the page can show them instead of waiting for the end. The page polls /progress.
PROGRESS: dict[int, dict] = {}


def _live(pid: int, run: str) -> bool:
    return (PROGRESS.get(pid) or {}).get("run") == run


def _progress(pid: int, run: str, **kw) -> bool:
    if not _live(pid, run):
        return False
    PROGRESS[pid] = {**PROGRESS[pid], **kw, "ts": time.time()}
    return True


def _bump(pid: int, run: str):
    if _live(pid, run):
        PROGRESS[pid]["rev"] = int(PROGRESS[pid].get("rev") or 0) + 1


STOP: dict[int, float] = {}   # pid -> when someone pressed Stop: a run that started before is not saved


def _stopped(pid: int, since: float) -> bool:
    return STOP.get(pid, 0) > since


@app.post("/api/projects/{pid}/stop")
def stop_generating(pid: int):
    """Stop: whatever is being written for this video is thrown away when it comes back (the call already running
    with Claude finishes, but nothing more is spent on it: no pictures, no layout check, nothing saved)."""
    STOP[pid] = time.time()
    if (PROGRESS.get(pid) or {}).get("state") == "running":
        PROGRESS[pid] = {**PROGRESS[pid], "run": "stopped", "state": "error", "msg": "Stopped", "ts": time.time()}
    return {"stopped": True}


@app.get("/api/projects/{pid}/progress")
def project_progress(pid: int):
    cur = dict(PROGRESS.get(pid) or {"state": "idle", "rev": 0})
    cur.pop("run", None)
    now = time.time()
    cur["others"] = sum(1 for k, v in PROGRESS.items()
                        if k != pid and v.get("state") == "running" and now - (v.get("ts") or v.get("started") or 0) < 900)
    if cur.get("started") and cur.get("state") == "running":
        cur["elapsed"] = round(time.time() - cur["started"])
    return cur


def _merge_gen(pid: int, key: str, path: str) -> dict:
    spec = dict(load(pid).get("spec") or {})
    g = dict(spec.get("gen") or {})
    g[key] = {**(g.get(key) or {}), "file": path}
    spec["gen"] = g
    return spec


async def _z1_job(pid: int, user: str, run: str, b: dict, look: dict, script: str, before: dict):
    theme = "zero1-hindi-graphics"
    t0 = time.time()
    shown = [0]

    def on_partial(snap: dict):            # worker thread: frames Claude has finished writing so far
        if not _live(pid, run):
            return
        sp = snap.get("spec") if isinstance(snap.get("spec"), dict) else {}
        frames = [f for f in (sp.get("frames") or [])[:-1] if isinstance(f, dict) and f.get("id") and f.get("type")]
        if not frames:
            n = len(re.findall(r"(?m)^\s*#\d+", snap.get("storyboard") or ""))
            _progress(pid, run, stage="writing", msg=f"Writing the storyboard… {n} beats so far" if n else "Writing the storyboard…")
            return
        if len(frames) == shown[0]:
            return
        shown[0] = len(frames)
        part = {k: v for k, v in sp.items() if k != "frames"}
        part["frames"] = frames
        save(pid, user, "", version=False, storyboard=snap.get("storyboard") or "", spec=part)
        _bump(pid, run)
        _progress(pid, run, stage="frames", msg=f"{len(frames)} frames written so far…")

    def call():
        with claude_client.partial_hook(on_partial):
            return claude_client.storyboard(THEMES / theme, script, look, b.get("notes", ""),
                                            episode_transcript=_episode_transcript_for_project(pid))
    try:
        try:
            out = await asyncio.to_thread(call)
        except Exception as e:
            try:
                _raise_claude_gateway(e)
            except HTTPException as he:
                e = RuntimeError(he.detail)
            if _live(pid, run):              # put the previous frames back
                (await _db_call(save, pid, user, "storyboard failed", version=False, spec=before.get("spec"), storyboard=before.get("storyboard") or ""))
                _bump(pid, run)
            _progress(pid, run, state="error", msg=f"Storyboard failed: {e}")
            return
        if not _live(pid, run):
            return
        sb = out.get("storyboard") or ""
        spec = out.get("spec") or {}
        print(f"[z1 {pid}] storyboard {len(spec.get('frames') or [])} frames {time.time() - t0:.0f}s")
        (await _db_call(save, pid, user, "", version=False, storyboard=sb, spec=spec))
        _bump(pid, run)
        n_plates = len(z1_plates.pending(spec))
        _progress(pid, run, stage="plates", msg=f"All {len(spec.get('frames') or [])} frames written. Making {n_plates} plate(s)…"
                  if n_plates else "All frames written. Checking the renders…")
        made = [0]

        def on_plate(key, path):
            if not _live(pid, run):
                return
            save(pid, user, "", version=False, spec=_merge_gen(pid, key, path))
            made[0] += 1
            _bump(pid, run)
            _progress(pid, run, msg=f"Plates {made[0]}/{n_plates} ready…")

        asset_report: dict = {}
        finalize = _with_assets(theme, None, asset_report, on_plate=on_plate)
        spec = await asyncio.to_thread(finalize, spec)
        if not _live(pid, run):
            return
        _progress(pid, run, stage="review", msg="Checking the rendered frames…")
        critique_report: dict = {}
        try:
            spec, critique_report = await asyncio.to_thread(
                _critique_spec, {**(await _db_call(load, pid)), "look": look}, spec, sb, script, _with_assets(theme, None, asset_report)
            )
        except Exception as e:
            critique_report = {"error": str(e)}
        if not _live(pid, run):
            return
        (await _db_call(save, pid, user, "generated storyboard" + _notes_suffix(critique_report, asset_report), script=script,
             look=look, storyboard=sb, spec=spec))
        _bump(pid, run)
        warn = claude_client.spec_quality_issues(spec, sb, theme=theme)
        warn += [f"layout: {w}" for w in critique_report.get("remaining") or []]
        warn += [f"plate not generated: {d} ({e})" for d, e in (asset_report.get("failed") or {}).items()]
        fixed = critique_report.get("changed") or {}
        bits = [f"{len(spec.get('frames') or [])} frames"]
        if asset_report.get("filled"):
            bits.append(f"{len(asset_report['filled'])} plates made")
        if fixed:
            bits.append(f"review fixed {len(fixed)}")
        _progress(pid, run, state="done", stage="done", msg="Done: " + ", ".join(bits), notes=warn,
                  seconds=round(time.time() - t0))
        print(f"[z1 {pid}] done {time.time() - t0:.0f}s")
    except Exception as e:
        _progress(pid, run, state="error", msg=f"Stopped: {type(e).__name__}: {e}")
        print(f"[z1 {pid}] job error: {e}")


async def _make_storyboard(pid: int, b: dict, user: str):
    t_start = time.time()
    p = (await _db_call(load, pid))
    look = b.get("look", p["look"]); script = b.get("script", p["script"])
    rest = b.get("rest") if isinstance(b.get("rest"), dict) and toolkit.enabled(p["theme"]) else None
    kept: list = []
    if rest:   # keep the toolkit frames; Claude sees their lines marked and writes frames only for the others
        lines = [str(x) for x in rest.get("lines") or []]
        kept = [f for f in (p.get("spec") or {}).get("frames") or []
                if isinstance(f, dict) and f.get("tk_from") and isinstance(f.get("lines"), list) and len(f["lines"]) == 2]
        covered = {i for f in kept for i in range(int(f["lines"][0]), int(f["lines"][1]) + 1)}
        skip = {int(i) for i in rest.get("skip") or [] if str(i).lstrip("-").isdigit()} - covered
        if not [i for i, ln in enumerate(lines) if ln.strip() and i not in covered and i not in skip]:
            raise HTTPException(400, "every line already has a toolkit frame")
        b = {**b, "notes": ((b.get("notes") or "") + "\n" + toolkit.REST_NOTE).strip()}
        claude_script = toolkit.marked_script(lines, covered, skip)
    else:
        claude_script = script
    if z1_plates.is_theme(p["theme"]) and os.environ.get("STUDIO_LIVE_PREVIEW", "1") != "0":
        before = {"spec": p.get("spec"), "storyboard": p.get("storyboard") or ""}
        (await _db_call(save, pid, user, "storyboard started", script=script, look=look,
             **({"spec": p["spec"]} if p.get("spec") else {})))       # keeps the old frames one Undo away
        run = uuid.uuid4().hex
        PROGRESS[pid] = {"run": run, "state": "running", "stage": "writing", "msg": "Writing the storyboard…",
                         "rev": 0, "started": time.time()}
        asyncio.create_task(_z1_job(pid, user, run, b, look, script, before))
        return {**(await _db_call(load, pid)), "background": True}
    try:
        transcript = _episode_transcript_for_project(pid)
        out = await asyncio.to_thread(
            claude_client.storyboard,
            THEMES / p["theme"],
            claude_script,
            look,
            b.get("notes", ""),
            episode_transcript=transcript,
        )
    except Exception as e:
        _raise_claude_gateway(e)
    if _stopped(pid, t_start):
        return {**(await _db_call(load, pid)), "stopped": True}
    theme = p["theme"]
    sb = out.get("storyboard") or ""
    plook = look
    if is_mf_theme_name(theme) and not is_zo_theme_name(theme):
        finalize = mf_studio.compact_mf_spec_for_studio
        spec = finalize(out["spec"])
        plook = {**look}
        if isinstance(spec.get("look"), str):
            plook["look_line"] = spec["look"]
    elif is_zo_theme_name(theme):
        def finalize(sp):
            sp = mf_studio.compact_zo_spec_for_studio(sp)
            if isinstance(look, dict) and look.get("plate") and isinstance(sp.get("look"), dict):
                sp["look"].setdefault("plate", look["plate"])
            return sp
        spec = finalize(out["spec"])
        if rest:
            new = [f for f in spec.get("frames") or [] if isinstance(f, dict) and not str(f.get("id", "")).startswith("tk")]
            spec["frames"] = toolkit.merge_rest(kept, new, [str(x) for x in rest.get("lines") or []], rest.get("src") or "script", skip)
            only_new = {str(f.get("id")) for f in new}
        toolkit.carry(p.get("spec"), spec)
    elif is_hindi_theme_name(theme) or z1_plates.is_theme(theme):
        finalize = None
        spec = out.get("spec") or {}
    else:
        plook = effective_look({**p, "look": look, "spec": out["spec"]})

        def finalize(sp):
            sp["look"] = plook
            return spec_enrich.enrich_spec(sp, sb, theme=theme)
        spec = finalize(out["spec"])
    # Real images for "TODO:<asset>" placeholders (library → Gemini → Claude SVG), so the review sees them.
    asset_report: dict = {}
    finalize = _with_assets(theme, finalize, asset_report)
    spec = await asyncio.to_thread(finalize, spec)
    if _stopped(pid, t_start):
        return {**(await _db_call(load, pid)), "stopped": True}
    # Render → look → fix (the skill's build/WARN/contact-sheet step) before anyone sees the frames.
    critique_report: dict = {}
    try:
        spec, critique_report = await asyncio.to_thread(
            _critique_spec, {**p, "look": plook}, spec, sb, script, finalize,
            (only_new if rest else None)
        )
    except Exception as e:  # never lose a generated spec to a critique failure
        critique_report = {"error": str(e)}
    note = "generated storyboard" + _notes_suffix(critique_report, asset_report)
    (await _db_call(save, pid, user, note, script=script, look=plook, storyboard=sb, spec=spec))
    warn = claude_client.spec_quality_issues(spec, sb, theme=theme)
    warn += [f"layout: {w}" for w in critique_report.get("remaining") or []]
    warn += [f"asset not generated: {d} ({e})" for d, e in (asset_report.get("failed") or {}).items()]
    return {**(await _db_call(load, pid)), "usage": out.get("usage"), "spec_warnings": warn,
            "critique": critique_report, "assets": asset_report}


def _notes_suffix(critique_report: dict, asset_report: dict) -> str:
    bits = []
    if critique_report.get("changed"):
        bits.append(f"auto-fixed {len(critique_report['changed'])} frame(s) after render review")
    if asset_report.get("filled"):
        bits.append(f"generated {len(asset_report['filled'])} asset(s)")
    return f" ({'; '.join(bits)})" if bits else ""


def _critique_spec(p_like: dict, spec: dict, storyboard: str, script: str, finalize, only_ids=None) -> tuple[dict, dict]:
    """Render every frame offline with the kit renderer, then let Claude fix what it sees (critique.py)."""
    theme = p_like["theme"]
    m = builder(theme)
    base = (THEMES / theme / "scenes").as_uri() + "/"

    def render_html(f: dict, sp: dict) -> str:
        pp = {**p_like, "spec": sp}
        return frame_page(
            theme, frame_for_render(pp, f), effective_look(pp),
            base_href=base, all_frames=sp.get("frames") or [], spec=sp,
        )

    def renderable(f: dict) -> bool:
        if is_zo_theme_name(theme):
            return mf_studio.is_zo_renderable(f)
        if is_mf_theme_name(theme):
            return mf_studio.is_mf_renderable(f)
        return True

    check_js = getattr(m, "CHECK_JS", None) or getattr(m, "QA_JS", None) or "() => []"
    check_arg = None
    if theme == "varsity-hindi-graphics":  # QA_JS(mode) in that kit
        check_arg = lambda f: (f.get("mode") or "fss") + ("-split" if f.get("split") else "")
    return critique.run(
        theme_dir=THEMES / theme,
        spec=spec,
        storyboard=storyboard,
        render_html=render_html,
        renderable=renderable,
        check_js=check_js,
        check_arg=check_arg,
        canvas=theme_canvas.canvas_for_theme(theme),
        finalize=finalize,
        script=script,
        only_ids=only_ids,
        log=print,
    )


def _merge_pdf_batch_spec(
    p: dict,
    batch: dict,
    look: dict,
) -> tuple[dict, str]:
    existing = p.get("spec") or {}
    old_frames = list(existing.get("frames") or [])
    seen = {f["id"] for f in old_frames if isinstance(f, dict) and f.get("id")}
    for fr in batch.get("frames") or []:
        if not isinstance(fr, dict):
            continue
        fid = fr.get("id")
        if not fid or fid in seen:
            continue
        seen.add(fid)
        old_frames.append(fr)
    spec = {**existing, "frames": old_frames}
    meta = batch.get("spec_meta") or {}
    if isinstance(meta, dict):
        for key in ("title", "look"):
            if meta.get(key) and not spec.get(key):
                spec[key] = meta[key]
        if isinstance(meta.get("gen"), dict):  # Zero1 Hindi: plate prompts arrive with each batch
            spec["gen"] = {**(spec.get("gen") or {}), **meta["gen"]}
    old_sb = (p.get("storyboard") or "").strip()
    new_sb = (batch.get("storyboard") or "").strip()
    storyboard = new_sb if (new_sb and not old_sb) else (p.get("storyboard") or new_sb or "")
    if is_mf_theme_name(p["theme"]) and isinstance(look, dict) and look.get("look_line") and not spec.get("look"):
        spec["look"] = look["look_line"]
    return spec, storyboard


def _finalize_spec_after_batch(spec: dict, storyboard: str, theme: str, look: dict, p: dict) -> dict:
    if is_mf_theme_name(theme):
        return mf_studio.compact_mf_spec_for_studio(spec)
    if is_zo_theme_name(theme):
        spec = mf_studio.compact_zo_spec_for_studio(spec)
        if isinstance(look, dict) and look.get("plate") and isinstance(spec.get("look"), dict):
            spec["look"].setdefault("plate", look["plate"])
        return spec
    if is_hindi_theme_name(theme) or z1_plates.is_theme(theme):
        return spec
    merged = effective_look({**p, "look": look, "spec": spec})
    spec["look"] = merged
    return spec_enrich.enrich_spec(spec, storyboard, theme=theme)


@app.get("/api/projects/{pid}/episode-transcript")
def get_episode_transcript(pid: int):
    load(pid)
    tr = episode_audio.read_transcript(pid)
    if not tr:
        raise HTTPException(404, "No episode transcript for this project")
    return tr


@app.get("/api/projects/{pid}/episode-audio")
def episode_audio_status(pid: int):
    load(pid)
    tr = episode_audio.read_transcript(pid)
    return {
        "has_audio": episode_audio.has_audio(pid),
        "has_transcript": episode_audio.has_transcript(pid),
        "segment_count": len((tr or {}).get("segments") or []),
        "original_name": (episode_audio.read_meta(pid) or {}).get("original_name") or "",
    }


@app.post("/api/projects/{pid}/episode-audio")
async def upload_episode_audio(pid: int, req: Request, file: UploadFile = File(...)):
    (await _db_call(load, pid))
    raw = await file.read()
    fn = (file.filename or "episode.mp3").lower()
    try:
        path = await asyncio.to_thread(episode_audio.save_audio, pid, raw, fn)
        episode_audio.delete_transcript(pid)
        transcript = await asyncio.to_thread(audio_transcribe.transcribe_file, path)
        await asyncio.to_thread(episode_audio.save_transcript, pid, transcript)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except OSError as e:
        raise HTTPException(507, str(e)) from e
    except RuntimeError as e:
        raise HTTPException(502, str(e)) from e
    (await _db_call(save, pid, who(req), "upload episode audio"))
    return {**(await _db_call(load, pid)), "ok": True}


@app.get("/api/projects/{pid}/episode-audio/file")
def episode_audio_file(pid: int):
    a = episode_audio.audio_path(pid)
    if not a:
        raise HTTPException(404, "no voice-over")
    return FileResponse(a)


@app.delete("/api/projects/{pid}/episode-audio")
async def delete_episode_audio(pid: int):
    (await _db_call(load, pid))
    episode_audio.delete_audio(pid)
    return (await _db_call(load, pid))


@app.get("/api/projects/{pid}/storyboard-pdf")
def has_storyboard_pdf(pid: int):
    p = load(pid)
    look = p.get("look") or {}
    return {
        "has_pdf": storyboard_pdf.pdf_path(pid).is_file(),
        "filename": (look.get("storyboard_pdf_name") or p.get("storyboard_pdf_name") or "").strip(),
        "sb_import": look.get("sb_import") or "",
    }


@app.post("/api/projects/{pid}/storyboard-pdf")
async def upload_storyboard_pdf(pid: int, req: Request, file: UploadFile = File(...)):
    (await _db_call(load, pid))
    ct = (file.content_type or "").split(";")[0].strip().lower()
    fn = (file.filename or "").lower()
    if ct not in ("application/pdf", "application/octet-stream", "binary/octet-stream", "") and not fn.endswith(
        ".pdf"
    ):
        raise HTTPException(400, "Upload a PDF file")
    raw = await file.read()
    try:
        storyboard_pdf.save_pdf(pid, raw)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except OSError as e:
        raise HTTPException(507, str(e)) from e
    p = (await _db_call(load, pid))
    orig = (file.filename or "storyboard.pdf").strip() or "storyboard.pdf"
    pages = None
    try:
        import fitz  # pymupdf
        with fitz.open(stream=raw, filetype="pdf") as doc:
            pages = doc.page_count
    except Exception:
        pass
    look = {**(p.get("look") or {}), "sb_import": "pdf", "storyboard_pdf_name": orig,
            "storyboard_pdf_pages": pages, "storyboard_pdf_bytes": len(raw)}
    extra = {}
    if isinstance(p.get("spec"), dict) and p["spec"].get("pdf_done"):   # a new PDF may have more frames
        extra["spec"] = {**p["spec"], "pdf_done": False}
    (await _db_call(save, pid, who(req), "upload storyboard PDF", look=look, version=False, **extra))
    out = (await _db_call(load, pid))
    return {**out, "ok": True, "has_pdf": _storyboard_pdf_on_disk(pid)}


@app.post("/api/projects/{pid}/storyboard-pdf/batch")
async def storyboard_pdf_batch_route(pid: int, req: Request):
    b = await req.json()
    (await _db_call(load, pid))
    _busy_check(pid)
    return _stream_json(_storyboard_pdf_batch(pid, b, who(req)))


async def _storyboard_pdf_batch(pid: int, b: dict, user: str):
    p = (await _db_call(load, pid))
    try:
        pdf_bytes = storyboard_pdf.read_pdf(pid)
    except FileNotFoundError:
        raise HTTPException(400, "Upload a storyboard PDF first")
    except ValueError as e:
        raise HTTPException(400, str(e))
    look = effective_look(p)
    if isinstance(look, dict):
        look = {**look, "sb_import": "pdf"}
    finish_all = bool(b.get("finish_all"))
    batch_size = min(10, max(1, int(b.get("batch_size", 10))))
    script = b.get("script", p.get("script") or "")
    transcript = _episode_transcript_for_project(pid)
    # progress for the page (polls /progress): reading → frames written so far → pictures → checking → done
    run = uuid.uuid4().hex[:12]
    t0 = time.time()
    had = len((p.get("spec") or {}).get("frames") or [])
    PROGRESS[pid] = {"run": run, "state": "running", "kind": "pdf", "stage": "reading", "started": t0, "rev": 0,
                     "msg": "Reading the storyboard PDF…", "ready": had, "written": 0, "batch_size": batch_size}
    seen = [0]

    def on_partial(snap: dict):            # worker thread: frames Claude has finished writing in this batch
        fr = [f for f in (snap.get("frames") or [])[:-1] if isinstance(f, dict) and f.get("id")]
        if len(fr) == seen[0]:
            return
        seen[0] = len(fr)
        last = fr[-1]
        name = str(last.get("name") or last.get("title") or last.get("id"))[:48]
        _progress(pid, run, stage="writing", written=len(fr),
                  msg=f"Writing frame {len(fr) + 1}{'' if finish_all else f' of up to {batch_size}'}… (just wrote {last.get('id')}: {name})")

    def call():
        with claude_client.partial_hook(on_partial):
            return claude_client.storyboard_pdf_batch(
            THEMES / p["theme"],
            pdf_bytes,
            script,
            look if isinstance(look, dict) else {},
            b.get("notes", ""),
            batch_size=batch_size,
            finish_all=finish_all,
            existing_spec=p.get("spec") or {},
            existing_storyboard=p.get("storyboard") or "",
            episode_transcript=transcript,
        )
    try:
        try:
            out = await asyncio.to_thread(call)
        except Exception as e:
            _progress(pid, run, state="error", msg=f"Stopped: {e}")
            _raise_claude_gateway(e)
        print(f"pdf batch {pid}: Claude {time.time() - t0:.0f}s, +{out.get('frames_added')} frames", flush=True)
        if _stopped(pid, t0):
            return {**(await _db_call(load, pid)), "stopped": True, "frames_added": 0}
        return await _storyboard_pdf_batch_rest(pid, p, b, user, out, look, script, run, t0)
    finally:
        if _live(pid, run) and (PROGRESS.get(pid) or {}).get("state") == "running":
            _progress(pid, run, state="done", stage="done", msg="Done")


def _mark_pdf_done(pid: int, progress: str) -> None:
    """The PDF has no more graphics: remembered on the spec (no Undo step) so the frames page says "All N frames made"."""
    try:
        with connect() as c:
            row = c.execute("select spec from projects where id=?", (pid,)).fetchone()
            spec = json.loads((row or {}).get("spec") or "null") if row else None
            if isinstance(spec, dict) and not spec.get("pdf_done"):
                spec["pdf_done"] = True
                spec["pdf_progress"] = progress
                c.execute("update projects set spec=? where id=?", (json.dumps(spec, ensure_ascii=False), pid))
                c.commit()
    except Exception as e:
        print(f"pdf done mark skipped: {e}")


async def _storyboard_pdf_batch_rest(pid, p, b, user, out, look, script, run, t0):
    if not out.get("frames_added"):
        raw = out.get("raw_frame_count", 0)
        existing_n = len((p.get("spec") or {}).get("frames") or [])
        if not raw and existing_n:
            _mark_pdf_done(pid, out.get("pdf_progress") or "done")
            return {
                **(await _db_call(load, pid)),
                "pdf_progress": out.get("pdf_progress") or "No more graphic frames in the PDF.",
                "frames_added": 0,
                "spec_warnings": [],
            }
        if raw:
            detail = (
                "Claude returned frames but none could be merged (missing ids or duplicates). "
                "Add Notes describing which PDF rows are graphics vs footage, then try again."
            )
        else:
            detail = (
                "Claude returned no graphic frames from the PDF. You do not need a separate storyboard file — "
                "the PDF is enough. Optional: paste the voiceover script for exact numbers. "
                "In Notes, say how to read the PDF (e.g. ‘timestamp rows marked GFX / FSS are graphics; skip B-roll’)."
            )
        raise HTTPException(422, detail)
    spec, storyboard = _merge_pdf_batch_spec(p, out, look if isinstance(look, dict) else {})
    toolkit.carry(p.get("spec"), spec)
    tkf = [f for f in spec.get("frames") or [] if isinstance(f, dict) and f.get("tk_from") and f.get("lines_src") == "pdf"
           and isinstance(f.get("lines"), list) and len(f["lines"]) == 2]
    if tkf and toolkit.enabled(p["theme"]):
        try:
            others = [f for f in spec["frames"] if isinstance(f, dict) and f not in tkf]
            spec["frames"] = toolkit.merge_rest(tkf, others, toolkit.pdf_lines(storyboard_pdf.read_pdf(pid)), "pdf")
        except Exception as e:
            print(f"toolkit order after pdf batch skipped: {e}")
    if is_mf_theme_name(p["theme"]) and claude_client.mf_picture_issues(spec):
        _progress(pid, run, stage="checking", msg="Redrawing charts as kit graphics…")
        spec = (await asyncio.to_thread(
            claude_client.mf_fix_pictures, THEMES / p["theme"], {"spec": spec, "storyboard": storyboard}, script))["spec"]
    prog = str(out.get("pdf_progress") or "")
    spec["pdf_progress"] = prog
    spec["pdf_done"] = prog.strip().lower() in ("done", "complete", "finished")
    _progress(pid, run, stage="pictures", written=out.get("frames_added") or 0,
              msg=f"{out.get('frames_added')} frames written. Placing pictures…")
    lk = look if isinstance(look, dict) else {}
    asset_report: dict = {}
    finalize = _with_assets(
        p["theme"], lambda sp: _finalize_spec_after_batch(sp, storyboard, p["theme"], lk, p), asset_report,
        pdf=_pdf_ref(pid) if z1_plates.is_theme(p["theme"]) else None,
    )
    spec = await asyncio.to_thread(finalize, spec)
    plook = look if isinstance(look, dict) else p.get("look")
    if is_mf_theme_name(p["theme"]) and isinstance(spec.get("look"), str) and isinstance(plook, dict):
        plook = {**plook, "look_line": spec["look"]}
    # review only the frames this batch added
    before = {str(f.get("id")) for f in (p.get("spec") or {}).get("frames") or [] if isinstance(f, dict)}
    new_ids = {str(f.get("id")) for f in spec.get("frames") or [] if isinstance(f, dict)} - before
    critique_report: dict = {}
    if new_ids:
        t1 = time.time()
        _progress(pid, run, stage="checking", msg=f"Checking the {len(new_ids)} new frames for overlaps and cut-off text…")
        try:
            spec, critique_report = await asyncio.to_thread(
                _critique_spec, {**p, "look": plook}, spec, storyboard, script, finalize, new_ids
            )
        except Exception as e:
            critique_report = {"error": str(e)}
        print(f"pdf batch {pid}: check {time.time() - t1:.0f}s, total {time.time() - t0:.0f}s", flush=True)
    (await _db_call(save, 
        pid,
        user,
        f"PDF storyboard batch (+{out['frames_added']} frames)" + _notes_suffix(critique_report, asset_report),
        script=script,
        look=plook,
        storyboard=storyboard,
        spec=spec,
    ))
    warn = claude_client.spec_quality_issues(spec, storyboard, theme=p["theme"], storyboard_led=True)
    warn += [f"layout: {w}" for w in critique_report.get("remaining") or []]
    warn += [f"asset not generated: {d} ({e})" for d, e in (asset_report.get("failed") or {}).items()]
    return {
        **(await _db_call(load, pid)),
        "pdf_progress": out.get("pdf_progress"),
        "frames_added": out.get("frames_added"),
        "frames_dropped": out.get("frames_dropped") or 0,
        "spec_warnings": warn,
        "critique": critique_report,
        "assets": asset_report,
    }


@app.post("/api/projects/{pid}/assets/fill")
async def fill_assets_route(pid: int, req: Request):
    """Generate images for every remaining "TODO:" asset in an existing project ({"redo": true} also
    remakes the images generated earlier)."""
    (await _db_call(load, pid))
    user = who(req)
    try:
        redo = bool((await req.json()).get("redo"))
    except Exception:
        redo = False

    async def job():
        p = (await _db_call(load, pid))
        if z1_plates.is_theme(p["theme"]):
            spec, report = await asyncio.to_thread(z1_plates.fill, p.get("spec") or {}, print, redo, None, _pdf_ref(pid))
            left = len(z1_plates.pending(spec))
        else:
            spec, report = await asyncio.to_thread(asset_gen.fill_spec, p["theme"], p.get("spec") or {}, print, redo)
            left = len(asset_gen.todo_descriptions(spec))
        if report["filled"]:
            verb = "regenerated" if redo else "generated"
            (await _db_call(save, pid, user, f"{verb} {len(report['filled'])} asset(s)", spec=spec))
        return {**(await _db_call(load, pid)), "assets": report, "todo_left": left}
    return _stream_json(job())


@app.put("/api/projects/{pid}")
async def update(pid: int, req: Request):
    b = await req.json(); fields = {k: b[k] for k in ("name", "storyboard", "spec", "look", "theme", "script") if k in b}
    if isinstance(fields.get("spec"), dict) and isinstance(fields["spec"].get("gen"), dict):
        saved_gen = (((await _db_call(load, pid)).get("spec") or {}).get("gen") or {})
        for k, v in fields["spec"]["gen"].items():
            s = saved_gen.get(k) or {}
            if isinstance(v, dict) and not v.get("file") and s.get("file") and s.get("prompt") == v.get("prompt"):
                v["file"] = s["file"]
    if "look" in fields:
        p = (await _db_call(load, pid)); spec = fields.get("spec") or p["spec"]
        if spec:
            merged = effective_look({**p, "look": fields["look"], "spec": spec})
            spec["look"] = merged
            fields["look"] = merged
            fields["spec"] = spec
    (await _db_call(save, pid, who(req), b.get("note", "manual edit"), **fields)); return (await _db_call(load, pid))

def _save_frame_reference(theme: str, pid: int, fid: str, raw: bytes) -> tuple[str, bytes]:
    from PIL import Image
    import io

    dest = THEMES / theme / "assets" / "uploads"
    dest.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^a-zA-Z0-9._-]", "_", fid)
    path = dest / f"ref_{pid}_{safe}.png"
    img = Image.open(io.BytesIO(raw))
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    # Claude takes pictures up to 5 MB and sees no more than ~1600 px anyway: a Retina screenshot pasted into the
    # chat was well over that and the edit failed. Keep the long side at 1600 px and the file under ~3.5 MB.
    img.thumbnail((1600, 1600), Image.LANCZOS)
    img.save(path, "PNG", optimize=True)
    data = path.read_bytes()
    if len(data) > 3_500_000:   # photo-like: Claude gets a 256-colour copy (still PNG, the callers label it image/png)
        buf = io.BytesIO()
        img.convert("RGB").quantize(colors=256).save(buf, "PNG", optimize=True)
        data = buf.getvalue()
    return f"uploads/ref_{pid}_{safe}.png", data


@app.post("/api/projects/{pid}/import")
async def import_graphics(pid: int, req: Request):
    """Import graphics (HTML, ZIP of them, pictures, layered PSDs) as frames of this video: they show with the generated
    frames and open in the same editor. New frames go after the frame `after` (else at the end)."""
    import importer
    p = await _db_call(load, pid)
    form = await req.form()
    ups = []
    for k, v in form.multi_items():
        if k == "files" and getattr(v, "filename", None):
            raw = await v.read()
            if len(raw) > 200 * 1024 * 1024:
                raise HTTPException(413, f"{v.filename} is too big (200 MB at most)")
            ups.append((v.filename, raw))
    if not ups:
        raise HTTPException(400, "no files")
    canvas = theme_canvas.canvas_for_theme(p["theme"])
    made, bad = await asyncio.to_thread(importer.frames_from_files, p["theme"], ups, canvas)
    if not made:
        raise HTTPException(400, "Nothing could be imported: " + "; ".join(bad[:4]) if bad else "Nothing could be imported")
    spec = p.get("spec") if isinstance(p.get("spec"), dict) else {}
    spec = copy.deepcopy(spec) if spec else {"frames": []}
    frames = spec.setdefault("frames", [])
    have = {str(f.get("id")) for f in frames}
    n, ids = 1, []
    for fr in made:
        while f"imp{n}" in have:
            n += 1
        fid = f"imp{n}"; have.add(fid); ids.append(fid)
        fr.update({"id": fid} if (fr.get("imported") or {}).get("kind") == "kit" else {"id": fid, "type": "imported", "mode": "imported"})   # the kit's own HTML: a kit frame
    after = str(form.get("after") or "")
    at = next((i + 1 for i, f in enumerate(frames) if str(f.get("id")) == after), len(frames))
    frames[at:at] = made
    names = ", ".join(f["imported"]["name"] for f in made[:3]) + (f" and {len(made) - 3} more" if len(made) > 3 else "")
    await _db_call(save, pid, who(req), f"imported {len(made)} graphic{'s' if len(made) != 1 else ''}: {names}", spec=spec)
    return {**(await _db_call(load, pid)), "new_ids": ids, "skipped": bad}


@app.post("/api/projects/{pid}/frames/{fid}/picture")
async def frame_picture(pid: int, fid: str, req: Request):
    """Replace with an image, without AI: the picture is saved in the kit's uploads (its own file each time, so nothing old is
    cached) and its path comes back for the page to put in the layer, where the layer keeps its size and place."""
    p = await _db_call(load, pid)
    form = await req.form()
    up = form.get("file")
    raw = await up.read() if up and getattr(up, "filename", None) else b""
    if not raw:
        raise HTTPException(400, "no picture")
    from PIL import Image
    import io
    try:
        img = Image.open(io.BytesIO(raw)); img.load()
    except Exception:
        raise HTTPException(400, "that file is not a picture")
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    img.thumbnail((2400, 2400), Image.LANCZOS)
    dest = THEMES / p["theme"] / "assets" / "uploads"
    dest.mkdir(parents=True, exist_ok=True)
    name = f"rep_{pid}_{re.sub(r'[^a-zA-Z0-9._-]', '_', fid)}_{int(time.time() * 1000)}.png"
    img.save(dest / name, "PNG", optimize=True)
    return {"src": f"../assets/uploads/{name}", "url": f"/themes/{p['theme']}/assets/uploads/{name}", "w": img.width, "h": img.height}


@app.post("/api/projects/{pid}/frames/{fid}/edit")
async def edit(pid: int, fid: str, req: Request):
    p = (await _db_call(load, pid))
    spec = p["spec"]
    i = next((k for k, f in enumerate(spec["frames"]) if f["id"] == fid), None)
    if i is None:
        raise HTTPException(404, "frame not found")

    ref_src = None
    ref_image = None
    replace_flag = False
    flat_paste = False
    regenerate = False
    item_index = None
    mf_path = None
    ct = (req.headers.get("content-type") or "").lower()
    if "multipart/form-data" in ct:
        form = await req.form()
        ask = (form.get("ask") or "").strip()
        replace_flag = form.get("replace") in ("1", "true", "on", "yes")
        flat_paste = form.get("flat") in ("1", "true", "on", "yes")
        regenerate = form.get("regenerate") in ("1", "true", "on", "yes")
        if form.get("item_index") not in (None, ""):
            try:
                item_index = int(form.get("item_index"))
            except (TypeError, ValueError):
                item_index = None
        mf_path = (form.get("mf_path") or "").strip() or None
        up = form.get("file")
        if up and getattr(up, "filename", None):
            raw = await up.read()
            if raw:
                ref_src, png_bytes = _save_frame_reference(p["theme"], pid, fid, raw)
                ref_image = ("image/png", png_bytes)
    else:
        b = await req.json()
        ask = (b.get("ask") or "").strip()
        replace_flag = bool(b.get("replace"))
        flat_paste = bool(b.get("flat"))
        regenerate = bool(b.get("regenerate"))
        if b.get("item_index") is not None:
            try:
                item_index = int(b["item_index"])
            except (TypeError, ValueError):
                item_index = None
        mf_path = (b.get("mf_path") or "").strip() or None

    page_frame = isinstance(spec["frames"][i].get("page"), str) and spec["frames"][i]["page"].strip()
    if page_frame and not regenerate:
        return await _edit_page_frame(p, pid, fid, i, ask, mf_path, ref_src, ref_image, req)
    if page_frame and regenerate:      # regenerate = a fresh kit frame (the fixed design is dropped)
        spec["frames"][i] = {**copy.deepcopy(spec["frames"][i].get("kit_frame") or {}), "id": fid} if isinstance(spec["frames"][i].get("kit_frame"), dict) \
            else {k: v for k, v in spec["frames"][i].items() if k not in ("page", "kit_frame")}
    if mf_path and ask:
        ask = (
            f"Edit ONLY the field `{mf_path}` on this frame JSON. "
            f"Return the full frame but change ONLY that path — leave all other keys unchanged. Task: {ask}"
        )
        if is_zo_theme_name(p["theme"]) and mf_path_item_index(mf_path) is not None:
            ask += (
                "\n\nZo Product IP renderer (apply to that items[] slot): "
                "heading — 72px fixed; use numeric \"scale\" (e.g. 1.2) to enlarge the block; default centered (align \"left\" for left). "
                "cards — w, icon_size, gap, scale. pillv/compare/chart — adjust copy and component fields in spec_format.md. "
                "Frame fitbox — optional frame-level \"fit\" (default 1.6) scales non-heading content."
            )
    if item_index is not None and ask:
        ask = (
            f"Edit ONLY items[{item_index}] (0-based index). Return the full frame but change ONLY that slot — "
            f"do NOT append new items[] entries. Task: {ask}"
        )
    if not ask and not ref_src and not regenerate:
        raise HTTPException(400, "ask, reference image, or regenerate required")
    if item_index is not None and not ask and not ref_src:
        raise HTTPException(400, "layer replace needs a prompt and/or reference image")
    if is_mf_theme_name(p["theme"]) and not is_zo_theme_name(p["theme"]) and item_index is not None:
        raise HTTPException(400, "MF theme: use mf_path for layer edits, not item_index")

    sb_line = _storyboard_line_for_frame(p.get("storyboard") or "", fid)
    storyboard_full = p.get("storyboard") or ""
    smart_ref = bool(ref_image) and not flat_paste
    before = spec["frames"][i]

    if item_index is not None and ref_src:
        new = apply_layer_reference_replace(before, item_index, ref_src)
        spec["frames"][i] = new
        (await _db_call(save, pid, who(req), f"{fid}: layer ref #{item_index}", spec=spec))
        return new

    edit_frame_in = copy.deepcopy(before)
    if smart_ref and replace_flag and item_index is None:
        edit_frame_in = remove_scene_illustrations(edit_frame_in)

    try:
        new = await asyncio.to_thread(
            claude_client.edit_frame,
            THEMES / p["theme"],
            edit_frame_in,
            effective_look(p),
            ask or ("Regenerate with fresh kit visuals." if regenerate else "Use the reference on this frame."),
            ref_src,
            ref_image,
            replace_illustration=replace_flag,
            smart_reference=smart_ref,
            flat_paste=flat_paste,
            regenerate=regenerate,
            storyboard_line=sb_line,
            storyboard_full=storyboard_full,
            gen_entries=_z1_frame_gen(spec, before) if z1_plates.is_theme(p["theme"]) else None,
        )
        if z1_plates.is_theme(p["theme"]):
            new, spec = await _z1_after_edit(pid, spec, new, regenerate)
        mf_item_ix = mf_path_item_index(mf_path) if mf_path else None
        if item_index is not None and not is_mf_theme_name(p["theme"]):
            if is_hindi_fa_theme_name(p["theme"]):
                new = merge_els_edit(before, new, item_index)
            else:
                new = merge_item_edit(before, new, item_index)
            if smart_ref and ref_src:
                new = strip_upload_assets(new, ref_src)
        elif mf_item_ix is not None and is_hindi_fa_theme_name(p["theme"]):
            new = merge_els_edit(before, new, mf_item_ix)
        elif mf_item_ix is not None and is_mf_theme_name(p["theme"]):
            new = merge_item_edit(before, new, mf_item_ix)
            if smart_ref and ref_src:
                new = strip_upload_assets(new, ref_src)
        elif flat_paste and ref_src and replace_flag and not is_mf_theme_name(p["theme"]):
            new = apply_flat_paste_replace(new, ref_src, ask, True)
        elif z1_plates.is_theme(p["theme"]) or (regenerate and not ref_src):
            pass
        elif mf_path and is_mf_theme_name(p["theme"]) and not ref_src:
            pass
        else:
            new = finalize_reference_edit(
                before,
                new,
                replace=replace_flag,
                ref_src=ref_src,
                smart=smart_ref,
            )
    except HTTPException:
        raise
    except Exception as e:
        try:
            _raise_claude_gateway(e)
        except HTTPException:
            raise
        except Exception:
            import traceback
            traceback.print_exc()
            raise HTTPException(500, detail=f"The edit failed ({type(e).__name__}: {str(e)[:200]}). Try again, or describe the change differently.") from e
    if not isinstance(new, dict):
        raise HTTPException(502, detail="Claude sent back no frame. Try again.")
    if is_zo_theme_name(p["theme"]) or not is_mf_theme_name(p["theme"]):
        new = normalize_cards_items(new)
    new = sentence_case.frames([new], p.get("script") or "", only_new_from=before)[0]   # new words in sentence case; the team's own stay
    if isinstance(before, dict) and before.get("frame_name") and isinstance(new, dict):
        new["frame_name"] = before["frame_name"]      # the name the team gave it stays through edits and regenerates
    spec["frames"][i] = new
    note = f"{fid}: {(ask or 'reference')[:80]}"
    (await _db_call(save, pid, who(req), note, spec=spec))
    return new

async def _edit_page_frame(p, pid, fid, i, ask, mf_path, ref_src, ref_image, req):
    """A fixed-design frame: a picture swap is done here (no AI); anything else is one small Claude edit of its page."""
    import page_html
    spec = p["spec"]
    before = spec["frames"][i]
    path = mf_path.split(">", 1)[1] if mf_path and mf_path.startswith("page>") else None
    page = None
    if ref_src and path and (not ask or ask.strip().lower().startswith("replace with")):
        page = page_html.set_picture(before["page"], path, f"../assets/{ref_src}")
    if page is None:
        if not ask and not ref_src:
            raise HTTPException(400, "describe the change")
        try:
            page = await asyncio.to_thread(
                claude_client.edit_page, THEMES / p["theme"], before["page"], ask or "Use the attached picture here.",
                focus=page_html.outer(before["page"], path) if path else None, focus_path=path,
                ref_src=f"../assets/{ref_src}" if ref_src else None, ref_image=ref_image)
        except HTTPException:
            raise
        except Exception as e:
            try:
                _raise_claude_gateway(e)
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(500, detail=f"The edit failed ({type(e).__name__}: {str(e)[:200]}). Try again.") from e
    new = {**before, "page": page}
    spec["frames"][i] = new
    await _db_call(save, pid, who(req), f"{fid}: {(ask or 'picture')[:80]}", spec=spec)
    return new


@app.post("/api/projects/{pid}/undo")
def undo(pid: int, req: Request):
    with connect() as c:
        v = c.execute("select * from versions where project_id=? order by id desc limit 1", (pid,)).fetchone()
        if not v:
            raise HTTPException(400, "nothing to undo")
        c.execute("update projects set spec=?, storyboard=?, updated_at=? where id=?", (v["spec"], v["storyboard"], time.time(), pid))
        c.execute("delete from versions where id=?", (v["id"],))
        c.commit()
    return load(pid)

@app.get("/api/projects/{pid}/history")
def history(pid: int):
    with connect() as c:
        return c.execute("select id,author,note,ts from versions where project_id=? order by id desc limit 50", (pid,)).fetchall()

@app.post("/api/projects/{pid}/plate")
async def plate(pid: int, req: Request, file: UploadFile = File(...)):
    from PIL import Image
    import io
    p = (await _db_call(load, pid)); name = f"user_{pid}"
    cw, ch = theme_canvas.canvas_for_theme(p["theme"])
    Image.open(io.BytesIO(await file.read())).convert("RGB").resize((cw, ch)).save(
        THEMES / p["theme"] / "assets/plates" / f"{name}.png"
    )
    look = {**p["look"], "plate": name}; (await _db_call(save, pid, who(req), "uploaded anchor plate", look=look))
    if p["spec"]: p["spec"]["look"]["plate"] = name; (await _db_call(save, pid, who(req), "plate on spec", spec=p["spec"]))
    return (await _db_call(load, pid))

# ---- presenter shot behind anchor frames, changed once for the whole project (presenter.py) ----
@app.get("/api/projects/{pid}/presenter")
async def presenter_get(pid: int):
    import presenter
    p = await _db_call(load, pid)
    return {"slots": presenter.summary(p["theme"], p.get("spec"), effective_look(p))}


@app.post("/api/projects/{pid}/presenter")
async def presenter_set(pid: int, req: Request, slot: str = Form(...), file: UploadFile = File(...), fid: str = Form(""),
                        scope: str = Form("")):
    """A still from this video's presenter replaces the stock photo in every frame that uses this slot."""
    import io, presenter
    from PIL import Image, ImageOps
    p = await _db_call(load, pid)
    if slot not in presenter.SLOTS.get(presenter._base(p["theme"]), {}):
        raise HTTPException(400, "this kit has no presenter shot called " + slot)
    raw = await file.read()
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    except Exception:
        raise HTTPException(400, "that file is not a picture (use a PNG or JPG screenshot)")
    cw, ch = theme_canvas.canvas_for_theme(p["theme"])
    im = await asyncio.to_thread(presenter.fit_to_slot, im, p["theme"], slot, cw, ch)   # presenter on the slot's side
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=90)
    rel = await asyncio.to_thread(asset_gen.store, p["theme"], f"presenter {pid} {slot} {time.time()}",
                                  buf.getvalue(), "jpg", "presenter")
    look = dict(p.get("look") or {})
    if fid and (look.get("toolkit") or scope == "frame"):   # a toolkit template, or one frame's own anchor photo
        key = "plate_img" if look.get("toolkit") else "plate_own"
        spec = dict(p.get("spec") or {})
        spec["frames"] = [{**f, key: rel} if str(f.get("id")) == fid else f for f in spec.get("frames") or []]
        await _db_call(save, pid, who(req), f"{'template' if key == 'plate_img' else fid + ': anchor'} photo ({slot})", spec=spec)
        p = await _db_call(load, pid)
        return {"slots": presenter.summary(p["theme"], p.get("spec"), effective_look(p)), "project": p}
    look["presenter"] = {**(look.get("presenter") if isinstance(look.get("presenter"), dict) else {}), slot: rel}
    await _db_call(save, pid, who(req), f"presenter shot ({slot})", look=look)
    p = await _db_call(load, pid)
    return {"slots": presenter.summary(p["theme"], p.get("spec"), effective_look(p)), "project": p}


# ------------------------------------------------------------------ Skill configuration (pictures + house rules, logged)
def _skill_theme(theme: str) -> str:
    import skill_config
    if not skill_config.enabled(theme):
        raise HTTPException(404, "Skill configuration is not on for this channel yet.")
    return theme


def _skill_picture(raw: bytes, filename: str) -> tuple[bytes, str, str, str]:
    """(bytes, ext, media type, "WxH") for a picture added to a skill: PNG (transparency kept) or the SVG as it is."""
    from PIL import Image
    import io
    if filename.lower().endswith(".svg") or raw.lstrip()[:5] in (b"<?xml", b"<svg "):
        m = re.search(rb'viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"', raw)
        return raw, "svg", "image/svg+xml", (f"{int(float(m.group(1)))}x{int(float(m.group(2)))}" if m else "")
    try:
        img = Image.open(io.BytesIO(raw)); img.load()
    except Exception:
        raise HTTPException(400, "That file is not a picture (PNG, JPG, WEBP or SVG).")
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA")
    img.thumbnail((2400, 2400), Image.LANCZOS)
    out = io.BytesIO(); img.save(out, "PNG", optimize=True)
    return out.getvalue(), "png", "image/png", f"{img.width}x{img.height}"


@app.get("/api/skill/{theme}")
async def skill_view(theme: str):
    import skill_config
    return await asyncio.to_thread(skill_config.view, theme)


@app.post("/api/skill/{theme}/describe")
async def skill_describe(theme: str, req: Request):
    """A draft "use for" line for a picture (the person checks it before adding)."""
    _skill_theme(theme)
    form = await req.form()
    up = form.get("file")
    raw = await up.read() if up and getattr(up, "filename", None) else b""
    if not raw:
        raise HTTPException(400, "no picture")
    data, ext, media, _ = _skill_picture(raw, up.filename)
    if ext == "svg":
        try:
            import cairosvg
            data, media = cairosvg.svg2png(bytestring=data, output_width=800), "image/png"
        except Exception:
            return {"use": ""}
    try:
        return {"use": await asyncio.to_thread(claude_client.describe_asset, data, media, str(form.get("name") or up.filename))}
    except Exception as e:
        print(f"skill describe: {e}", flush=True)
        return {"use": ""}


@app.post("/api/skill/{theme}/assets")
async def skill_add_asset(theme: str, req: Request):
    import skill_config, asset_gen
    _skill_theme(theme)
    form = await req.form()
    up = form.get("file")
    raw = await up.read() if up and getattr(up, "filename", None) else b""
    name, use = str(form.get("name") or "").strip(), str(form.get("use") or "").strip()
    if not raw:
        raise HTTPException(400, "Choose a picture.")
    if not name or not use:
        raise HTTPException(400, "Give the picture a name and say what it is for.")
    data, ext, _, size = _skill_picture(raw, up.filename)
    path = await asyncio.to_thread(asset_gen.store, theme, f"skill:{name}:{uuid.uuid4().hex[:6]}", data, ext, "skill-config")
    row = await asyncio.to_thread(skill_config.add_item, theme, who(req), "asset", name, use, path, str(form.get("cat") or ""), size)
    return {"item": row, "view": await asyncio.to_thread(skill_config.view, theme)}


@app.post("/api/skill/{theme}/rules")
async def skill_add_rule(theme: str, req: Request):
    import skill_config
    _skill_theme(theme)
    b = await req.json()
    text = str(b.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "Write the rule first.")
    await asyncio.to_thread(skill_config.add_item, theme, who(req), "rule", "", text[:1000])
    return {"view": await asyncio.to_thread(skill_config.view, theme)}


@app.patch("/api/skill/{theme}/items/{iid}")
async def skill_update(theme: str, iid: str, req: Request):
    import skill_config
    _skill_theme(theme)
    b = await req.json()
    ch = {k: b[k] for k in ("on", "name", "body", "cat") if k in b}
    try:
        await asyncio.to_thread(skill_config.update_item, theme, iid, who(req), ch)
    except KeyError:
        raise HTTPException(404, "That was removed.")
    return {"view": await asyncio.to_thread(skill_config.view, theme)}


@app.delete("/api/skill/{theme}/items/{iid}")
async def skill_delete(theme: str, iid: str, req: Request):
    import skill_config
    _skill_theme(theme)
    try:
        await asyncio.to_thread(skill_config.delete_item, theme, iid, who(req))
    except KeyError:
        raise HTTPException(404, "That was removed.")
    return {"view": await asyncio.to_thread(skill_config.view, theme)}


@app.post("/api/skill/{theme}/kit-picture")
async def skill_kit_picture(theme: str, req: Request):
    """A kit picture switched off (Claude stops using it) or on again."""
    import skill_config
    _skill_theme(theme)
    b = await req.json()
    path = str(b.get("path") or "")
    if not skill_config.KITS[theme].get("kit_pictures"):
        raise HTTPException(400, "This skill does not use the kit's pictures, so there is nothing to switch off.")
    if path not in {a["path"] for a in skill_config.builtin_assets(theme)}:
        raise HTTPException(404, "Not one of this kit's pictures.")
    await asyncio.to_thread(skill_config.set_builtin, theme, path, bool(b.get("on")), who(req))
    return {"view": await asyncio.to_thread(skill_config.view, theme)}


@app.post("/api/projects/{pid}/frames/{fid}/label")
async def frame_label(pid: int, fid: str, req: Request):
    """A frame's own name (shown in place of "Frame 5"); empty clears it."""
    b = await req.json()
    label = re.sub(r"\s+", " ", str(b.get("label") or "")).strip()[:80]
    p = await _db_call(load, pid)
    spec = dict(p.get("spec") or {})
    frames = list(spec.get("frames") or [])
    i = next((k for k, f in enumerate(frames) if isinstance(f, dict) and str(f.get("id")) == fid), None)
    if i is None:
        raise HTTPException(404, "That frame is not in this video any more.")
    f = dict(frames[i])
    if label:
        f["frame_name"] = label
    else:
        f.pop("frame_name", None)
    frames[i] = f
    spec["frames"] = frames
    await _db_call(save, pid, who(req), f"renamed frame {fid}" + (f" to {label}" if label else " (name cleared)"), spec=spec)
    return {"project": await _db_call(load, pid)}


@app.post("/api/projects/{pid}/frames/delete")
async def frames_delete(pid: int, req: Request):
    """Delete frames (one or several picked). Returns them with their places so Undo can put them back."""
    b = await req.json()
    ids = {str(x) for x in (b.get("ids") or [])}
    if not ids:
        raise HTTPException(400, "Pick a frame to delete.")
    p = await _db_call(load, pid)
    spec = dict(p.get("spec") or {})
    frames = list(spec.get("frames") or [])
    gone = [{"i": i, "frame": f} for i, f in enumerate(frames) if isinstance(f, dict) and str(f.get("id")) in ids]
    if not gone:
        raise HTTPException(404, "That frame is not in this video any more.")
    spec["frames"] = [f for f in frames if not (isinstance(f, dict) and str(f.get("id")) in ids)]
    names = ", ".join(str(g["frame"].get("id")) for g in gone[:6]) + ("…" if len(gone) > 6 else "")
    await _db_call(save, pid, who(req), f"deleted {len(gone)} frame{'s' if len(gone) != 1 else ''}: {names}", spec=spec)
    return {"deleted": gone, "project": await _db_call(load, pid)}


@app.post("/api/projects/{pid}/frames/restore")
async def frames_restore(pid: int, req: Request):
    """Undo a delete: the frames go back where they were (a frame with that id already there is left as it is)."""
    b = await req.json()
    p = await _db_call(load, pid)
    spec = dict(p.get("spec") or {})
    frames = list(spec.get("frames") or [])
    have = {str(f.get("id")) for f in frames if isinstance(f, dict)}
    back = 0
    for g in sorted((b.get("deleted") or []), key=lambda g: int(g.get("i") or 0)):
        f = g.get("frame") if isinstance(g, dict) else None
        if not isinstance(f, dict) or str(f.get("id")) in have:
            continue
        frames.insert(min(max(0, int(g.get("i") or 0)), len(frames)), f)
        have.add(str(f.get("id")))
        back += 1
    spec["frames"] = frames
    if back:
        await _db_call(save, pid, who(req), f"put back {back} deleted frame{'s' if back != 1 else ''}", spec=spec)
    return {"restored": back, "project": await _db_call(load, pid)}


@app.delete("/api/projects/{pid}/frames/{fid}/anchor")
async def frame_anchor_reset(pid: int, fid: str, req: Request):
    """This frame goes back to the video's presenter photo."""
    import presenter
    p = await _db_call(load, pid)
    spec = dict(p.get("spec") or {})
    spec["frames"] = [{k: v for k, v in f.items() if k != "plate_own"} if str(f.get("id")) == fid else f for f in spec.get("frames") or []]
    await _db_call(save, pid, who(req), f"{fid}: anchor photo back to the video's", spec=spec)
    p = await _db_call(load, pid)
    return {"slots": presenter.summary(p["theme"], p.get("spec"), effective_look(p)), "project": p}


@app.delete("/api/projects/{pid}/presenter")
async def presenter_reset(pid: int, req: Request, slot: str):
    import presenter
    p = await _db_call(load, pid)
    look = dict(p.get("look") or {})
    pr = dict(look.get("presenter") or {}) if isinstance(look.get("presenter"), dict) else {}
    pr.pop(slot, None)
    look["presenter"] = pr
    await _db_call(save, pid, who(req), f"presenter shot ({slot}) back to the kit's", look=look)
    p = await _db_call(load, pid)
    return {"slots": presenter.summary(p["theme"], p.get("spec"), effective_look(p)), "project": p}


@app.get("/preview/{pid}/{fid}", response_class=HTMLResponse)
def preview(pid: int, fid: str, edit: int = 0):
    p = load(pid)
    frames = (p.get("spec") or {}).get("frames") or []
    f = next((fr for fr in frames if fr["id"] == fid), None)
    if not f:
        raise HTTPException(404, "frame not found")
    try:
        return frame_page(
            p["theme"],
            frame_for_render(p, f),
            effective_look(p),
            edit=bool(edit),
            all_frames=frames,
            spec=p.get("spec") if isinstance(p.get("spec"), dict) else None,
        )
    except (KeyboardInterrupt, SystemError):
        raise
    except BaseException as e:
        # Hindi kit build.py uses raise SystemExit(...) for spec errors; that does not subclass Exception
        # and would otherwise bypass this handler and kill the worker (Railway 502 on /preview).
        raise HTTPException(502, detail=f"Preview render failed: {e}") from e


@app.post("/api/projects/{pid}/storyboard-ref")
async def storyboard_ref(pid: int, req: Request, file: UploadFile = File(...)):
    from PIL import Image
    import io

    p = (await _db_call(load, pid))
    refs = list((p.get("look") or {}).get("ref_images") or [])
    if len(refs) >= 10:
        raise HTTPException(400, "Maximum 10 storyboard reference images")
    dest = THEMES / p["theme"] / "assets" / "uploads"
    dest.mkdir(parents=True, exist_ok=True)
    n = len(refs) + 1
    rel = f"uploads/sbref_{pid}_{n}.png"
    Image.open(io.BytesIO(await file.read())).convert("RGBA").save(dest / f"sbref_{pid}_{n}.png", "PNG")
    refs.append(rel)
    look = {**p["look"], "ref_images": refs}
    (await _db_call(save, pid, who(req), "storyboard ref", look=look))
    return (await _db_call(load, pid))


@app.get("/api/projects/{pid}/look-ref")
def look_ref_file(pid: int, path: str):
    p = load(pid)
    rel = (path or "").strip()
    refs = list((p.get("look") or {}).get("ref_images") or [])
    if rel not in refs or ".." in rel or not rel.startswith("uploads/sbref_"):
        raise HTTPException(404, "Reference not found")
    fp = THEMES / p["theme"] / "assets" / rel
    if not fp.is_file():
        raise HTTPException(404, "Reference file missing")
    return FileResponse(fp)


@app.delete("/api/projects/{pid}/storyboard-ref")
async def delete_storyboard_ref(pid: int, req: Request):
    b = await req.json()
    rel = (b.get("path") or "").strip()
    if not rel or ".." in rel or not rel.startswith("uploads/sbref_"):
        raise HTTPException(400, "Invalid reference path")
    p = (await _db_call(load, pid))
    refs = list((p.get("look") or {}).get("ref_images") or [])
    if rel not in refs:
        raise HTTPException(404, "Reference not found")
    refs = [r for r in refs if r != rel]
    look = {**p["look"], "ref_images": refs}
    (await _db_call(save, pid, who(req), "remove storyboard ref", look=look))
    fp = THEMES / p["theme"] / "assets" / rel
    if fp.is_file():
        fp.unlink()
    return (await _db_call(load, pid))

# ---- Edit layers on the PSD's layers: a kit-drawn frame becomes a fixed design (its own page) so every layer can
# be edited; "Back to kit version" brings the kit's frame back (page_html.py, static/psd_layers.js). ----
async def _static_page(pid: int, fid: str, theme: str) -> str:
    from playwright.async_api import async_playwright
    import page_html
    cw, ch = theme_canvas.canvas_for_theme(theme)
    async with async_playwright() as pw:
        b = await exporter.launch_chromium(pw)
        try:
            pg = await b.new_page(viewport={"width": cw, "height": ch})
            await pg.goto(preview_url(pid, fid), wait_until="load", timeout=120_000)
            try:
                await pg.wait_for_function("window.RENDERED === undefined || window.RENDERED === true", timeout=20_000)
            except Exception:
                pass
            await pg.wait_for_timeout(300)
            html = await pg.evaluate(page_html.DETACH_JS)
        finally:
            await b.close()
    return page_html.clean_detached(html, preview_base(), theme)


@app.post("/api/projects/{pid}/frames/{fid}/detach")
async def frame_detach(pid: int, fid: str, req: Request):
    p = await _db_call(load, pid)
    spec = p.get("spec") or {}
    i = next((k for k, f in enumerate(spec.get("frames") or []) if str(f.get("id")) == fid), None)
    if i is None:
        raise HTTPException(404, "frame not found")
    f = spec["frames"][i]
    if isinstance(f.get("page"), str) and f["page"].strip():
        return f
    try:
        page = await _static_page(pid, fid, p["theme"])
    except Exception as e:
        raise HTTPException(502, detail=f"Could not make this frame editable: {e}") from e
    new = {**copy.deepcopy(f), "page": page, "kit_frame": copy.deepcopy(f)}
    spec["frames"][i] = new
    await _db_call(save, pid, who(req), f"{fid}: layers made editable", spec=spec)
    return new


@app.post("/api/projects/{pid}/frames-for-part")
async def frames_for_part(pid: int, req: Request):
    """Frames for a part of the script / storyboard the team picked (one Claude missed): added among the others at their
    time, with their storyboard rows. Nothing else changes."""
    b = await req.json()
    part = str(b.get("text") or "").strip()
    if len(part) < 8:
        raise HTTPException(400, "Pick a bit more of the script.")
    _busy_check(pid)
    p = await _db_call(load, pid)
    theme = p["theme"]
    spec = p.get("spec") or {}
    sb = p.get("storyboard") or ""
    try:
        out = await asyncio.to_thread(claude_client.frames_for_part, THEMES / theme, spec, sb, p.get("script") or "",
                                      part, str(b.get("note") or ""), episode_transcript=_episode_transcript_for_project(pid))
    except Exception as e:
        _raise_claude_gateway(e)
    p = await _db_call(load, pid)          # the frames as they are now (someone may have edited meanwhile)
    spec = p.get("spec") or {}
    frames = [f for f in spec.get("frames") or [] if isinstance(f, dict)]
    have = {str(f.get("id")) for f in frames}
    new = [f for f in out["frames"] if str(f.get("id")) not in have]
    spec2 = claude_client.finalize_spec(THEMES / theme, {**spec, "frames": new}, sb, p.get("look") or {})
    new = [f for f in spec2.get("frames") or [] if isinstance(f, dict)]
    if not new:
        raise HTTPException(502, "Claude's frames for that part could not be used. Try again, or add a note.")
    if claude_client.is_z1_hindi_theme(THEMES / theme):   # Zero1 Hindi: the new frames' pictures are made too
        g_all = out.get("gen") or {}
        done = []
        for f in new:
            keys = set(z1_plates.GEN_RE.findall(json.dumps(f, ensure_ascii=False)))
            f = {**f, "gen": {k: v for k, v in g_all.items() if k in keys and isinstance(v, dict)}}
            try:
                f, spec = await _z1_after_edit(pid, spec, f, False)
            except Exception as e:
                print(f"frames-for-part: pictures not made for {f.get('id')}: {e}", flush=True)
                f.pop("gen", None)
            done.append(f)
        new = done
    elif out.get("gen"):
        spec = {**spec, "gen": {**(spec.get("gen") or {}), **out["gen"]}}
    merged = sorted(frames + new, key=lambda f: claude_client._frame_id_key(f.get("id")))
    spec = {**spec, "frames": merged}
    rows = [r for r in out.get("storyboard_rows") or [] if r.strip()]
    if rows:   # each new row goes where its time is
        def _t(line):
            m = re.search(r"(?<![\d.])(\d{1,3}):(\d{2})", line)
            return int(m.group(1)) * 60 + int(m.group(2)) if m else None
        lines = sb.splitlines()
        for r in rows:
            t = _t(r)
            at = next((i for i, l in enumerate(lines) if t is not None and (_t(l) or -1) > t), len(lines))
            lines.insert(at, r)
        sb = "\n".join(lines)
    ids = [str(f.get("id")) for f in new]
    await _db_call(save, pid, who(req), f"frames added for a part of the script: {', '.join(ids)}", spec=spec, storyboard=sb)
    return {"ids": ids, "project": await _db_call(load, pid)}


@app.post("/api/projects/{pid}/frames/{fid}/psd-names")
async def frame_psd_names(pid: int, fid: str, req: Request):
    """The layer names Edit layers shows ({mf path or "#spec idx": name}) and the kit decorations it shows as one group:
    kept on the frame so the PSD LA Studio makes has the same layers, by the same names, in the same groups."""
    body = await req.json()
    names, deco = body.get("names"), body.get("deco")
    names = {str(k)[:200]: str(v)[:80] for k, v in names.items() if str(v).strip()} if isinstance(names, dict) else {}
    deco = [str(x)[:200] for x in deco][:500] if isinstance(deco, list) else []
    if len(names) > 2000:
        raise HTTPException(400, "too many layers")
    p = await _db_call(load, pid)
    spec = p.get("spec") or {}
    f = next((x for x in spec.get("frames") or [] if str(x.get("id")) == fid), None)
    if f is None:
        raise HTTPException(404, "frame not found")
    if (f.get("psd_names") or {}) == names and (f.get("psd_deco") or []) == deco:
        return {"ok": True}
    for k, v in (("psd_names", names), ("psd_deco", deco)):
        if v:
            f[k] = v
        else:
            f.pop(k, None)
    await _db_call(save, pid, who(req), f"{fid}: layer names", spec=spec)
    return {"ok": True}


def _psd_names_tag(f: dict) -> str:
    """The frame's layer names and decoration group, for the export render to put on the layers (data-psd-name /
    data-psd-group="Decorations"). Read and removed by the exporter; '' when there are none."""
    names, deco = f.get("psd_names"), f.get("psd_deco")
    if not names and not deco:
        return ""
    data = json.dumps({"names": names or {}, "deco": deco or []}).replace("<", "\\u003c")
    return f'<script type="application/json" id="psd-names">{data}</script>'


@app.post("/api/projects/{pid}/frames/{fid}/undetach")
async def frame_undetach(pid: int, fid: str, req: Request):
    p = await _db_call(load, pid)
    spec = p.get("spec") or {}
    i = next((k for k, f in enumerate(spec.get("frames") or []) if str(f.get("id")) == fid), None)
    if i is None:
        raise HTTPException(404, "frame not found")
    f = spec["frames"][i]
    kit = f.get("kit_frame")
    if not isinstance(kit, dict):
        raise HTTPException(400, "this frame has no kit version to go back to")
    spec["frames"][i] = {**copy.deepcopy(kit), "id": f.get("id")}
    await _db_call(save, pid, who(req), f"{fid}: back to the kit version", spec=spec)
    return spec["frames"][i]


@app.get("/api/projects/{pid}/check")
async def check(pid: int):
    from playwright.async_api import async_playwright
    p = (await _db_call(load, pid)); m = builder(p["theme"]); warns = []
    try:
        async with async_playwright() as pw:
            b = await exporter.launch_chromium(pw)
            cw, ch = theme_canvas.canvas_for_theme(p["theme"])
            pg = await b.new_page(viewport={"width": cw, "height": ch})
            mf = is_mf_theme_name(p["theme"])
            for f in p["spec"]["frames"]:
                await pg.goto(preview_url(pid, f["id"]), wait_until="load", timeout=120_000)
                if mf:
                    try:
                        await pg.wait_for_function("window.RENDERED === true", timeout=20_000)
                    except Exception:
                        pass
                await pg.wait_for_timeout(200)
                check_js = getattr(m, "CHECK_JS", None) or getattr(m, "QA_JS", "() => []")
                warns += [f"{f['id']}: {w}" for w in await pg.evaluate(check_js)]
            await b.close()
    except Exception as e:
        raise HTTPException(502, detail=f"Layout check failed: {e}") from e
    return warns

def _export_pages(p: dict, only_ids: set[str] | None = None, layers: bool = False) -> list[tuple[str, str, bool, str | None]]:
    if not p.get("spec"):
        raise HTTPException(400, "Project has no spec")
    base = f"{preview_base()}/themes/{p['theme']}/scenes/"
    look = effective_look(p)
    all_frames = (p.get("spec") or {}).get("frames") or []
    pages: list[tuple[str, str, bool, str | None]] = []
    for f in all_frames:
        fid = str(f.get("id") or "")
        if only_ids is not None and fid not in only_ids:
            continue
        if is_mf_theme_name(p["theme"]) and not is_zo_theme_name(p["theme"]) and not mf_studio.is_mf_renderable(f):
            continue
        if is_zo_theme_name(p["theme"]) and not mf_studio.is_zo_renderable(f):
            continue
        try:
            html = frame_page(
                p["theme"],
                frame_for_render(p, f, layers=layers),
                look,
                base_href=base,
                all_frames=all_frames,
                spec=p.get("spec") if isinstance(p.get("spec"), dict) else None,
            )
        except BaseException as e:
            raise HTTPException(502, detail=f"Export HTML failed for frame {fid}: {e}") from e
        full_only = frame_wants_overlay(p["theme"], f)
        html_overlay = None
        if not full_only:
            try:
                html_overlay = frame_page(
                    p["theme"],
                    frame_for_render(p, f),
                    look,
                    base_href=base,
                    all_frames=all_frames,
                    spec=p.get("spec") if isinstance(p.get("spec"), dict) else None,
                    overlay=True,
                )
            except BaseException:
                html_overlay = None
        pages.append((fid, html, full_only, html_overlay))
    if only_ids is not None and not pages:
        raise HTTPException(404, "Frame not found or not exportable")
    return pages


def _dl_name(base: str, suffix: str) -> str:
    safe = re.sub(r"[^\w.-]+", "_", (base or "export").strip()) or "export"
    return f"{safe}{suffix}"


def _storyboard_csv_bytes(p: dict, frames: list | None = None) -> bytes | None:
    sb = (p.get("storyboard") or "").strip()
    if not sb:
        return None
    spec = p.get("spec") if isinstance(p.get("spec"), dict) else None
    vo = {str(f.get("frame_id")): str(f.get("text") or "") for f in (frames or []) if isinstance(f, dict) and f.get("frame_id")}   # each frame's script lines (the words an action is said on)
    text = storyboard_csv.storyboard_csv_text(sb, spec, project_name=p.get("name") or "", vo_by_frame=vo)
    return text.encode("utf-8")


@app.get("/api/projects/{pid}/storyboard-instructions.csv")
def export_storyboard_csv(pid: int):
    return _storyboard_csv_response(load(pid), None)


@app.post("/api/projects/{pid}/storyboard-instructions.csv")
async def export_storyboard_csv_frames(pid: int, request: Request):
    """With no storyboard text (toolkit frames, frames from the script) the page sends each frame's time and lines."""
    try:
        body = await request.json()
    except ValueError:
        body = {}
    frames = body.get("frames") if isinstance(body, dict) else None
    p = await _db_call(load, pid)
    return _storyboard_csv_response(p, frames if isinstance(frames, list) else None)


def _storyboard_csv_response(p: dict, frames: list[dict] | None):
    raw = _storyboard_csv_bytes(p, frames)
    if raw is not None and frames and len(raw.decode("utf-8", "replace").strip().splitlines()) <= 1:
        raw = None   # storyboard text in a form that gives no rows (Zero1 Hindi's): one row per frame instead of an empty sheet
    if raw is None and frames:
        raw = storyboard_csv.frames_csv_text(frames[:2000], project_name=p.get("name") or "", spec=p.get("spec") if isinstance(p.get("spec"), dict) else None).encode("utf-8")
    if raw is None:
        raise HTTPException(400, "No storyboard text on this project yet.")
    text = raw.decode("utf-8")
    fn = _dl_name(p["name"], "_storyboard.csv")
    return Response(
        text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fn}"'},
    )


def _export_zip_filename(p: dict, ids: set[str] | None) -> str:
    if ids and len(ids) == 1:
        fid = next(iter(ids))
        return _dl_name(f"{p['name']}_{fid}", "_export.zip")
    return _dl_name(p["name"], "_frames.zip")


_SAFE_NAME = re.compile(r"[^\w.-]+")


def _export_names(raw: str) -> dict[str, str] | None:
    """names=<json {frame id: file name}> from the page: each frame's file named by the time it comes in."""
    if not raw:
        return None
    try:
        d = json.loads(raw)
    except (ValueError, TypeError):
        return None
    if not isinstance(d, dict):
        return None
    out = {}
    for k, v in list(d.items())[:2000]:
        name = _SAFE_NAME.sub("_", str(v or "")).strip("._")[:120]
        if name:
            out[str(k)] = name
    return out or None


def _export_zip_payload(p: dict, png: int, only: str, dest: pathlib.Path | None = None, names: str = "", sb_frames: list | None = None) -> tuple[bytes, str]:
    ids = {x.strip() for x in only.split(",") if x.strip()} if only else None
    rename = _export_names(names)
    pages = _export_pages(p, ids)
    sb_csv = None
    raw_sb = _storyboard_csv_bytes(p, sb_frames)
    if raw_sb is not None and sb_frames and len(raw_sb.decode("utf-8", "replace").strip().splitlines()) <= 1:
        raw_sb = None                              # storyboard text that gives no rows: one row per frame instead
    if raw_sb is not None:
        sb_csv = raw_sb.decode("utf-8")
    elif sb_frames:                                # no storyboard text: one row per frame from the page's times and lines
        sb_csv = storyboard_csv.frames_csv_text(sb_frames[:2000], project_name=p.get("name") or "", spec=p.get("spec") if isinstance(p.get("spec"), dict) else None)
    cw, ch = theme_canvas.canvas_for_theme(p["theme"])
    fn = _export_zip_filename(p, ids)
    extra = z1_plates.export_files(p) if z1_plates.is_theme(p["theme"]) else None
    if dest is not None:
        exporter.export_zip(
            pages,
            THEMES / p["theme"],
            bool(png),
            (cw, ch),
            storyboard_csv=sb_csv,
            zip_path=dest,
            extra_files=extra,
            names=rename,
        )
        return b"", fn
    data = exporter.export_zip(
        pages,
        THEMES / p["theme"],
        bool(png),
        (cw, ch),
        storyboard_csv=sb_csv,
        extra_files=extra,
        names=rename,
    )
    return data, fn


def _export_build_zip(p: dict, png: int, only: str, dest: pathlib.Path, fmt: str = "", names: str = "", sb_frames: list | None = None) -> str:
    if fmt == "bulletin":
        return _export_bulletin(p, only, dest)
    _, fn = _export_zip_payload(p, png, only, dest, names, sb_frames)
    return fn


def _export_bulletin(p: dict, only: str, dest: pathlib.Path) -> str:
    """Layered Bulletin format (html/png/layers JSON + LAYERS.txt + README + spec.json) for the ZO team."""
    if not p.get("spec"):
        raise HTTPException(400, "Project has no spec")
    ids = {x.strip() for x in only.split(",") if x.strip()} if only else None
    theme = p["theme"]
    base = (THEMES / theme / "scenes").as_uri() + "/"
    look = effective_look(p)
    spec = p.get("spec") if isinstance(p.get("spec"), dict) else {}
    frames = spec.get("frames") or []
    sb = p.get("storyboard") or ""
    pages, meta = [], {}
    for f in frames:
        fid = str(f.get("id") or "")
        if ids is not None and fid not in ids:
            continue
        if is_zo_theme_name(theme) and not mf_studio.is_zo_renderable(f):
            continue
        if is_mf_theme_name(theme) and not is_zo_theme_name(theme) and not mf_studio.is_mf_renderable(f):
            continue
        html = frame_page(theme, frame_for_render(p, f), look, base_href=base, all_frames=frames, spec=spec)
        pages.append((fid, html, f.get("mode", "fss")))
        meta[fid] = {"vo": _storyboard_line_for_frame(sb, fid)}
    skipped = [{"id": "", "beat": ln.strip(), "reason": "screen capture"} for ln in sb.splitlines()
               if re.search(r"screen ?capture", ln, re.I)]
    cw, ch = theme_canvas.canvas_for_theme(theme)
    bulletin.export_bulletin(pages, THEMES / theme, p.get("name") or "Video", meta,
                             viewport=(cw, ch), skipped=skipped, zip_path=dest)
    return _dl_name(p["name"], "_layers.zip")


def _export_job_prune() -> None:
    now = time.time()
    with _EXPORT_JOB_LOCK:
        for jid, job in list(_EXPORT_JOBS.items()):
            if now - job.get("t", now) < 7200:
                continue
            path = job.get("path")
            if path:
                try:
                    pathlib.Path(path).unlink(missing_ok=True)
                except OSError:
                    pass
            _EXPORT_JOBS.pop(jid, None)


@app.post("/api/projects/{pid}/export/jobs")
async def export_start_job(request: Request, pid: int, png: int = 1, only: str = "", fmt: str = "", names: str = ""):
    """Start export in a background thread; poll status then download (avoids long HTTP/2 streams).
    Body (optional): {"frames": [{frame_id, t, mode, text}]} — each frame's time and lines, for the storyboard CSV in the zip
    when the video has no storyboard text (toolkit frames, frames made from the script)."""
    try:
        body = await request.json()
    except ValueError:
        body = {}
    sb_frames = body.get("frames") if isinstance(body, dict) and isinstance(body.get("frames"), list) else None
    p = await _db_call(load, pid)
    _export_job_prune()
    job_id = uuid.uuid4().hex[:16]
    dest = _EXPORT_JOB_DIR / f"{job_id}.zip"
    fn = _export_zip_filename(
        p,
        {x.strip() for x in only.split(",") if x.strip()} if only else None,
    )
    with _EXPORT_JOB_LOCK:
        _EXPORT_JOBS[job_id] = {
            "pid": pid,
            "status": "queued",
            "path": None,
            "filename": fn,
            "error": None,
            "t": time.time(),
            "frames": len((p.get("spec") or {}).get("frames") or []),
        }

    def work() -> None:
        try:
            _EXPORT_RENDER_SLOTS.acquire()
            with _EXPORT_JOB_LOCK:
                st = _EXPORT_JOBS.get(job_id)
                if st:
                    st["status"] = "running"
            outfile = _export_build_zip(p, png, only, dest, fmt, names, sb_frames)
            with _EXPORT_JOB_LOCK:
                st = _EXPORT_JOBS.get(job_id)
                if not st:
                    return
                st["status"] = "done"
                st["path"] = str(dest)
                st["filename"] = outfile
                st["bytes"] = dest.stat().st_size if dest.is_file() else None
                st["t"] = time.time()
        except BaseException as e:
            try:
                dest.unlink(missing_ok=True)
            except OSError:
                pass
            with _EXPORT_JOB_LOCK:
                st = _EXPORT_JOBS.get(job_id)
                if st:
                    st["status"] = "error"
                    st["error"] = str(e)
                    st["t"] = time.time()
        finally:
            _EXPORT_RENDER_SLOTS.release()

    threading.Thread(target=work, daemon=True).start()
    return {"job_id": job_id}


@app.get("/api/projects/{pid}/export/jobs/{job_id}")
def export_job_status(pid: int, job_id: str):
    with _EXPORT_JOB_LOCK:
        job = _EXPORT_JOBS.get(job_id)
    if not job or job.get("pid") != pid:
        raise HTTPException(404, "Export job not found")
    eq, er = _export_load_snapshot()
    import socket

    return {
        "status": job["status"],
        "error": job.get("error"),
        "frames": job.get("frames"),
        "bytes": job.get("bytes"),
        "host": socket.gethostname(),
        "exports_queued": eq,
        "exports_running": er,
    }


def _stream_file(path: pathlib.Path, chunk: int = 1024 * 1024):
    with path.open("rb") as fh:
        while True:
            data = fh.read(chunk)
            if not data:
                break
            yield data


@app.get("/api/projects/{pid}/export/jobs/{job_id}/file")
def export_job_file(pid: int, job_id: str):
    with _EXPORT_JOB_LOCK:
        job = _EXPORT_JOBS.get(job_id)
    if not job or job.get("pid") != pid:
        raise HTTPException(404, "Export job not found")
    if job.get("status") != "done" or not job.get("path"):
        raise HTTPException(409, "Export not ready yet")
    path = pathlib.Path(job["path"])
    if not path.is_file():
        raise HTTPException(410, "Export file expired; start a new export")
    fn = job.get("filename") or "export.zip"
    size = path.stat().st_size
    headers = {
        "Content-Disposition": f'attachment; filename="{fn}"',
        "Content-Length": str(size),
    }
    return StreamingResponse(
        _stream_file(path),
        media_type="application/zip",
        headers=headers,
    )


@app.get("/api/projects/{pid}/export")
async def export(pid: int, png: int = 1, only: str = "", names: str = ""):
    t0 = time.time()
    p = (await _db_call(load, pid))
    try:
        data, fn = await asyncio.to_thread(_export_zip_payload, p, png, only, None, names)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(502, detail=f"Export failed: {e}") from e
    return Response(
        data,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{fn}"',
                 # DevTools → Timing shows how long the server took; the rest of the time is the download
                 "Server-Timing": f'render;dur={round((time.time() - t0) * 1000)};desc="made on the server"'},
    )


@app.get("/api/projects/{pid}/frames/{fid}/export.png")
async def export_frame_png(pid: int, fid: str):
    p = (await _db_call(load, pid))
    pages = _export_pages(p, {fid})
    try:
        cw, ch = theme_canvas.canvas_for_theme(p["theme"])
        data = await asyncio.to_thread(exporter.export_png, pages, (cw, ch))
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(502, detail=f"PNG export failed: {e}") from e
    fr = next((f for f in (p.get("spec") or {}).get("frames") or [] if isinstance(f, dict) and str(f.get("id")) == fid), {})
    nm = str(fr.get("frame_name") or "").strip()
    fn = _dl_name(nm or f"{p['name']}_{fid}", ".png")     # a renamed frame downloads under its name
    return Response(data, media_type="image/png", headers={"Content-Disposition": f'attachment; filename="{fn}"'})
