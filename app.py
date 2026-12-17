from flask import Flask, send_file, send_from_directory, jsonify, request, abort
from pathlib import Path
import json
import shutil

import config
import os
import threading
import time
import webbrowser

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = config.MAX_CONTENT_LENGTH
config.ensure_dirs()
config.get_settings()  # создаёт settings.json при первом запуске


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


# ───────── API ─────────

@app.route("/api/health")
def api_health():
    return jsonify({"ok": True, "version": "0.1.0"})


@app.route("/api/hub/info")
def hub_info():
    tools = []
    for meta in list_tools():
        slug = meta.get("slug") or meta.get("id")
        stats = tool_stats(slug)
        tools.append({**meta, **stats})
    return jsonify({"tools": tools, "version": "0.1.0"})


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

    # В debug-режиме Werkzeug запускает два процесса:
    #   - родитель (reloader) — у него нет переменной WERKZEUG_RUN_MAIN
    #   - рабочий — у него WERKZEUG_RUN_MAIN == "true"
    # Браузер открываем только из рабочего (или из единственного, если reloader выключен).
    if (not DEBUG) or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        _open_browser(URL)

    app.run(host=HOST, port=PORT, debug=DEBUG)