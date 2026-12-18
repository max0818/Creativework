from flask import Flask, send_file, send_from_directory, jsonify, request, abort
from pathlib import Path
from datetime import datetime, timezone
import json
import os
import secrets
import shutil
import subprocess
import threading
import time
import webbrowser

import config

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = config.MAX_CONTENT_LENGTH
config.ensure_dirs()
config.get_settings()

API_VERSION = "0.3.0"


# ───────── helpers ─────────

def list_tools():
    tools = []
    if config.TOOLS_DIR.exists():
        for d in sorted(config.TOOLS_DIR.iterdir()):
            if not d.is_dir():
                continue
            tj = d / "tool.json"
            if not tj.exists():
                continue
            try:
                tools.append(json.loads(tj.read_text(encoding="utf-8")))
            except Exception:
                pass
    return tools


def dir_size(path: Path) -> int:
    total = 0
    if path.exists():
        for f in path.rglob("*"):
            if f.is_file():
                try:
                    total += f.stat().st_size
                except OSError:
                    pass
    return total


def tool_stats(slug: str):
    tdir = config.PROJECTS_DIR / slug
    count = 0
    size = 0
    last = None
    last_key = ""
    if tdir.exists():
        for p in tdir.iterdir():
            if not p.is_dir():
                continue
            count += 1
            size += dir_size(p)
            pj = p / "project.json"
            if not pj.exists():
                continue
            try:
                data = json.loads(pj.read_text(encoding="utf-8"))
                key = data.get("updated") or str(pj.stat().st_mtime)
                if last is None or key > last_key:
                    last_key = key
                    last = {
                        "id": data.get("id", p.name),
                        "name": data.get("name", "?"),
                        "updated": data.get("updated", ""),
                    }
            except Exception:
                pass
    trash_dir = config.TEMP_DIR / slug / "_trash"
    trash_count = 0
    trash_size = 0
    if trash_dir.exists():
        for p in trash_dir.iterdir():
            if p.is_dir():
                trash_count += 1
                trash_size += dir_size(p)
    return {
        "projects": count,
        "size": size,
        "trash": trash_count,
        "trash_size": trash_size,
        "last": last,
    }


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _gen_pid() -> str:
    return "p_" + secrets.token_hex(4)


def _validate_slug(slug: str) -> bool:
    return bool(slug) and (config.TOOLS_DIR / slug / "tool.json").exists()


def _validate_pid(pid: str) -> bool:
    return bool(pid) and all(c.isalnum() or c in "_-" for c in pid)


def _project_dir(slug: str, pid: str) -> Path:
    return config.PROJECTS_DIR / slug / pid


def _project_json(slug: str, pid: str) -> Path:
    return _project_dir(slug, pid) / "project.json"


def _load_project(slug: str, pid: str):
    pj = _project_json(slug, pid)
    if not pj.exists():
        return None
    try:
        return json.loads(pj.read_text(encoding="utf-8"))
    except Exception:
        return None


def _save_project(slug: str, data: dict):
    pid = data["id"]
    pdir = _project_dir(slug, pid)
    pdir.mkdir(parents=True, exist_ok=True)
    data["updated"] = _now_iso()
    _project_json(slug, pid).write_text(
        json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def _safe_relpath(rel: str) -> Path:
    full = (config.ROOT / rel).resolve()
    allowed = [
        config.PROJECTS_DIR.resolve(),
        config.TEMP_DIR.resolve(),
        config.ASSETS_DIR.resolve(),
        config.DATA_DIR.resolve(),
    ]
    if not any(full == base or base in full.parents for base in allowed):
        abort(403)
    return full


def _safe_filename(name: str) -> str:
    name = Path(name).name
    name = "".join(c for c in name if c.isalnum() or c in "._- ()")
    return name or "file"


def _load_assets_index():
    if not config.ASSETS_FILE.exists():
        return {"assets": []}
    try:
        return json.loads(config.ASSETS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {"assets": []}


def _save_assets_index(data):
    config.ASSETS_FILE.write_text(
        json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
    )


# ───────── pages ─────────

@app.route("/")
def hub_page():
    return send_file(config.ROOT / "index.html")


@app.route("/<slug>/")
def tool_page(slug):
    index = config.TOOLS_DIR / slug / "index.html"
    if not index.exists():
        abort(404)
    return send_file(index)


@app.route("/<slug>/edit/<pid>")
def tool_edit(slug, pid):
    index = config.TOOLS_DIR / slug / "index.html"
    if not index.exists():
        abort(404)
    return send_file(index)


# ───────── static ─────────

@app.route("/Hub/<path:sub>")
def hub_static(sub):
    return send_from_directory(config.HUB_DIR, sub)


@app.route("/Core/<path:sub>")
def core_static(sub):
    return send_from_directory(config.CORE_DIR, sub)


@app.route("/Tools/<path:sub>")
def tools_static(sub):
    return send_from_directory(config.TOOLS_DIR, sub)


@app.route("/files/<path:sub>")
def files_static(sub):
    full = (config.ROOT / sub).resolve()
    allowed = [
        config.PROJECTS_DIR.resolve(),
        config.ASSETS_DIR.resolve(),
        config.TEMP_DIR.resolve(),
    ]
    if not any(base == full or base in full.parents for base in allowed):
        abort(403)
    if not full.exists() or not full.is_file():
        abort(404)
    return send_file(full)


# ───────── API: health & hub ─────────

@app.route("/api/health")
def api_health():
    return jsonify({"ok": True, "version": API_VERSION})


@app.route("/api/hub/info")
def hub_info():
    tools = []
    for meta in list_tools():
        slug = meta.get("slug") or meta.get("id")
        stats = tool_stats(slug)
        tools.append({**meta, **stats})
    return jsonify({"tools": tools, "version": API_VERSION})


@app.route("/api/hub/cache/clear", methods=["POST"])
def hub_cache_clear():
    body = request.get_json(silent=True) or {}
    only_tool = body.get("tool")
    cleared = 0
    if config.TEMP_DIR.exists():
        targets = []
        if only_tool:
            tdir = config.TEMP_DIR / only_tool
            if tdir.exists():
                targets.append(tdir)
        else:
            targets = [d for d in config.TEMP_DIR.iterdir() if d.is_dir()]
        for tdir in targets:
            for child in tdir.iterdir():
                if child.name == "_trash":
                    continue
                if child.is_dir():
                    shutil.rmtree(child, ignore_errors=True)
                else:
                    child.unlink(missing_ok=True)
                cleared += 1
    return jsonify({"cleared": cleared})


# ───────── API: projects ─────────

@app.route("/api/<slug>/projects", methods=["GET"])
def api_projects_list(slug):
    if not _validate_slug(slug):
        abort(404)
    tdir = config.PROJECTS_DIR / slug
    result = []
    if tdir.exists():
        for p in tdir.iterdir():
            if not p.is_dir():
                continue
            data = _load_project(slug, p.name)
            if not data:
                continue
            result.append({
                "id": data.get("id", p.name),
                "name": data.get("name", "Без названия"),
                "created": data.get("created", ""),
                "updated": data.get("updated", ""),
                "size": dir_size(p),
                "has_thumbnail": (p / "thumbnail.png").exists(),
            })
    result.sort(key=lambda x: x.get("updated", ""), reverse=True)
    return jsonify({"projects": result})


@app.route("/api/<slug>/projects", methods=["POST"])
def api_projects_create(slug):
    if not _validate_slug(slug):
        abort(404)
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip() or "Новый проект"
    state = body.get("state") or {}
    pid = body.get("id") or _gen_pid()
    if not _validate_pid(pid):
        abort(400)
    if _project_json(slug, pid).exists():
        abort(409)
    now = _now_iso()
    data = {
        "id": pid,
        "name": name,
        "tool": slug,
        "created": now,
        "updated": now,
        "assets": [],
        "state": state,
    }
    _save_project(slug, data)
    return jsonify(data), 201


@app.route("/api/<slug>/projects/<pid>", methods=["GET"])
def api_projects_get(slug, pid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    data = _load_project(slug, pid)
    if not data:
        abort(404)
    return jsonify(data)


@app.route("/api/<slug>/projects/<pid>", methods=["PUT"])
def api_projects_update(slug, pid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    data = _load_project(slug, pid)
    if not data:
        abort(404)
    body = request.get_json(silent=True) or {}
    if "name" in body:
        new_name = str(body["name"]).strip()
        if new_name:
            data["name"] = new_name
    if "state" in body:
        data["state"] = body["state"]
    if "assets" in body:
        data["assets"] = body["assets"]
    _save_project(slug, data)
    return jsonify(data)


@app.route("/api/<slug>/projects/<pid>", methods=["DELETE"])
def api_projects_delete(slug, pid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    pdir = _project_dir(slug, pid)
    if not pdir.exists():
        abort(404)
    trash_root = config.TEMP_DIR / slug / "_trash"
    trash_root.mkdir(parents=True, exist_ok=True)
    ts = int(datetime.now(timezone.utc).timestamp())
    target = trash_root / f"{pid}_{ts}"
    if target.exists():
        target = trash_root / f"{pid}_{ts}_{secrets.token_hex(2)}"
    shutil.move(str(pdir), str(target))
    return jsonify({"ok": True, "trash_name": target.name})


# ───────── API: project assets ─────────

@app.route("/api/<slug>/projects/<pid>/upload", methods=["POST"])
def api_project_upload(slug, pid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    project = _load_project(slug, pid)
    if not project:
        abort(404)
    file = request.files.get("file")
    if not file:
        abort(400)
    assets_dir = _project_dir(slug, pid) / "assets"
    assets_dir.mkdir(exist_ok=True)
    aid = "a_" + secrets.token_hex(4)
    orig_name = _safe_filename(file.filename or "file")
    target_name = f"{aid}_{orig_name}"
    target = assets_dir / target_name
    file.save(target)
    asset = {
        "id": aid,
        "name": orig_name,
        "type": file.mimetype or "application/octet-stream",
        "path": f"Projects/{slug}/{pid}/assets/{target_name}",
        "size": target.stat().st_size,
    }
    project.setdefault("assets", []).append(asset)
    _save_project(slug, project)
    return jsonify({"asset": asset})


@app.route("/api/<slug>/projects/<pid>/assets/<aid>", methods=["DELETE"])
def api_project_asset_delete(slug, pid, aid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    project = _load_project(slug, pid)
    if not project:
        abort(404)
    found = next((a for a in project.get("assets", []) if a.get("id") == aid), None)
    if not found:
        abort(404)
    if found.get("path"):
        try:
            (config.ROOT / found["path"]).unlink(missing_ok=True)
        except Exception:
            pass
    project["assets"] = [a for a in project.get("assets", []) if a.get("id") != aid]
    _save_project(slug, project)
    return jsonify({"ok": True})


@app.route("/api/<slug>/projects/<pid>/thumbnail", methods=["POST"])
def api_project_thumbnail(slug, pid):
    if not _validate_slug(slug) or not _validate_pid(pid):
        abort(404)
    project = _load_project(slug, pid)
    if not project:
        abort(404)
    file = request.files.get("file")
    if not file:
        abort(400)
    target = _project_dir(slug, pid) / "thumbnail.png"
    file.save(target)
    return jsonify({"ok": True})


# ───────── API: shared assets ─────────

@app.route("/api/assets", methods=["GET"])
def api_assets_list():
    return jsonify(_load_assets_index())


@app.route("/api/assets", methods=["POST"])
def api_assets_upload():
    file = request.files.get("file")
    if not file:
        abort(400)
    aid = "s_" + secrets.token_hex(4)
    orig_name = _safe_filename(file.filename or "file")
    target_name = f"{aid}_{orig_name}"
    target = config.ASSETS_DIR / target_name
    config.ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    file.save(target)
    asset = {
        "id": aid,
        "name": orig_name,
        "type": file.mimetype or "application/octet-stream",
        "path": f"Data/assets/{target_name}",
        "size": target.stat().st_size,
    }
    data = _load_assets_index()
    data.setdefault("assets", []).append(asset)
    _save_assets_index(data)
    return jsonify({"asset": asset})


@app.route("/api/assets/<aid>", methods=["DELETE"])
def api_assets_delete(aid):
    data = _load_assets_index()
    found = next((a for a in data.get("assets", []) if a.get("id") == aid), None)
    if not found:
        abort(404)
    if found.get("path"):
        try:
            (config.ROOT / found["path"]).unlink(missing_ok=True)
        except Exception:
            pass
    data["assets"] = [a for a in data.get("assets", []) if a.get("id") != aid]
    _save_assets_index(data)
    return jsonify({"ok": True})


# ───────── API: ffmpeg ─────────

@app.route("/api/ffmpeg", methods=["POST"])
def api_ffmpeg():
    body = request.get_json(silent=True) or {}
    op = body.get("op")
    params = dict(body.get("params") or {})
    if op not in config.FFMPEG_OPS:
        return jsonify({"ok": False, "error": f"Неизвестная операция: {op}"}), 400
    if not config.FFMPEG_PATH.exists():
        return jsonify({"ok": False, "error": f"ffmpeg не найден: {config.FFMPEG_PATH}"}), 500

    # нормализация путей: single input/output и список inputs
    for key in ("input", "output"):
        if key in params and isinstance(params[key], str):
            try:
                params[key] = str(_safe_relpath(params[key]))
            except Exception:
                return jsonify({"ok": False, "error": f"Путь вне разрешённой зоны: {params[key]}"}), 403
    if isinstance(params.get("inputs"), list):
        new_inputs = []
        for p in params["inputs"]:
            try:
                new_inputs.append(str(_safe_relpath(p)))
            except Exception:
                return jsonify({"ok": False, "error": f"Путь вне разрешённой зоны: {p}"}), 403
        params["inputs"] = new_inputs

    try:
        args = config.FFMPEG_OPS[op](params)
    except Exception as e:
        return jsonify({"ok": False, "error": f"Ошибка построения аргументов: {e}"}), 400

    timeout = config.get_settings().get("ffmpeg_timeout", 600)
    cmd = [str(config.FFMPEG_PATH), "-y"] + args
    try:
        result = subprocess.run(cmd, capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return jsonify({"ok": False, "error": f"ffmpeg не завершился за {timeout}с"}), 500
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500

    stderr = result.stderr.decode("utf-8", errors="replace")[-3000:]
    ok = result.returncode == 0
    return jsonify({
        "ok": ok,
        "returncode": result.returncode,
        "stderr": stderr,
        "output": body.get("params", {}).get("output"),
    })


# ───────── API: trash ─────────

@app.route("/api/<slug>/trash", methods=["GET"])
def api_trash_list(slug):
    if not _validate_slug(slug):
        abort(404)
    trash_root = config.TEMP_DIR / slug / "_trash"
    items = []
    if trash_root.exists():
        for p in trash_root.iterdir():
            if not p.is_dir():
                continue
            parts = p.name.rsplit("_", 1)
            pid = parts[0]
            deleted_at = ""
            if len(parts) == 2 and parts[1].isdigit():
                try:
                    deleted_at = datetime.fromtimestamp(
                        int(parts[1]), timezone.utc
                    ).isoformat(timespec="seconds").replace("+00:00", "Z")
                except Exception:
                    pass
            name = pid
            pj = p / "project.json"
            if pj.exists():
                try:
                    data = json.loads(pj.read_text(encoding="utf-8"))
                    name = data.get("name", pid)
                except Exception:
                    pass
            items.append({
                "trash_name": p.name,
                "pid": pid,
                "name": name,
                "deleted_at": deleted_at,
                "size": dir_size(p),
            })
    items.sort(key=lambda x: x.get("deleted_at", ""), reverse=True)
    return jsonify({"items": items})


@app.route("/api/<slug>/trash/<tname>/restore", methods=["POST"])
def api_trash_restore(slug, tname):
    if not _validate_slug(slug):
        abort(404)
    parts = tname.rsplit("_", 1)
    pid = parts[0]
    if not _validate_pid(pid):
        abort(400)
    src = config.TEMP_DIR / slug / "_trash" / tname
    if not src.exists() or not src.is_dir():
        abort(404)
    dst = _project_dir(slug, pid)
    if dst.exists():
        abort(409)
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(src), str(dst))
    return jsonify({"ok": True, "pid": pid})


@app.route("/api/<slug>/trash/clear", methods=["POST"])
def api_trash_clear(slug):
    if not _validate_slug(slug):
        abort(404)
    trash_root = config.TEMP_DIR / slug / "_trash"
    count = 0
    if trash_root.exists():
        for p in list(trash_root.iterdir()):
            if p.is_dir():
                shutil.rmtree(p, ignore_errors=True)
                count += 1
            else:
                p.unlink(missing_ok=True)
    return jsonify({"ok": True, "cleared": count})


# ───────── browser autostart ─────────

def _open_browser(url: str, delay: float = 0.8):
    def _run():
        time.sleep(delay)
        try:
            webbrowser.open(url)
        except Exception as e:
            print(f"[browser] не удалось открыть: {e}")
    threading.Thread(target=_run, daemon=True).start()


if __name__ == "__main__":
    HOST = "127.0.0.1"
    PORT = 5000
    URL = f"http://{HOST}:{PORT}/"
    DEBUG = True

    if (not DEBUG) or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        _open_browser(URL)

    app.run(host=HOST, port=PORT, debug=DEBUG)

# ───────── API: project layers ─────────

@app.route("/api/<slug>/projects/<pid>/layers/<lid>", methods=["POST"])
def api_layer_upload(slug, pid, lid):
    if not _validate_slug(slug) or not _validate_pid(pid) or not _validate_pid(lid):
        abort(404)
    if not _load_project(slug, pid):
        abort(404)
    file = request.files.get("file")
    if not file:
        abort(400)
    layers_dir = _project_dir(slug, pid) / "layers"
    layers_dir.mkdir(exist_ok=True)
    target = layers_dir / f"{lid}.png"
    file.save(target)
    return jsonify({
        "ok": True,
        "path": f"Projects/{slug}/{pid}/layers/{lid}.png",
    })


@app.route("/api/<slug>/projects/<pid>/layers/<lid>", methods=["DELETE"])
def api_layer_delete(slug, pid, lid):
    if not _validate_slug(slug) or not _validate_pid(pid) or not _validate_pid(lid):
        abort(404)
    target = _project_dir(slug, pid) / "layers" / f"{lid}.png"
    target.unlink(missing_ok=True)
    return jsonify({"ok": True})