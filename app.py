import logging

from flask import Flask, abort, jsonify, request, send_from_directory

from Core.py import projects as projects_mod
from Core.py import settings as settings_mod
from Core.py import static as static_mod
from Core.py.log import setup_logger
from Core.py.paths import ROOT, ensure_dirs
from Core.py import backups as backups_mod

import threading
import time
from Core.py import ffmpeg as ffmpeg_mod
from Core.py import temp as temp_mod

APP_VERSION = "0.1.0"
VALID_TOOLS = projects_mod.VALID_TOOLS

logger = logging.getLogger(__name__)


def _json_error(code, message, status=400, details=None):
    payload = {"error": code, "message": message}
    if details is not None:
        payload["details"] = details
    return jsonify(payload), status


def _check_tool(tool):
    if tool not in VALID_TOOLS:
        return _json_error("unknown_tool", f"Unknown tool: {tool}", 404)
    return None


def create_app():
    ensure_dirs()
    s = settings_mod.load()
    setup_logger(s.get("logLevel", "INFO"))

    app = Flask(__name__, static_folder=None)

    # ---- Pages ----

    @app.route("/")
    def index():
        return send_from_directory(str(ROOT), "index.html")

    @app.route("/<tool>/")
    def tool_page(tool):
        if tool not in VALID_TOOLS:
            abort(404)
        tool_dir = ROOT / "Tools" / tool
        index_file = tool_dir / "index.html"
        if not index_file.is_file():
            abort(404)
        return send_from_directory(str(tool_dir), "index.html")

    # ---- Health & settings ----

    @app.route("/api/health")
    def api_health():
        return jsonify({"ok": True, "version": APP_VERSION})

    @app.route("/api/settings", methods=["GET"])
    def api_settings_get():
        return jsonify(settings_mod.load())

    @app.route("/api/settings", methods=["PATCH"])
    def api_settings_patch():
        patch = request.get_json(silent=True)
        if not isinstance(patch, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        try:
            updated = settings_mod.merge(patch)
        except Exception as e:
            return _json_error("settings_error", str(e), 400)
        return jsonify(updated)

    # ---- Projects: list / create ----

    @app.route("/api/projects/<tool>", methods=["GET"])
    def api_projects_list(tool):
        err = _check_tool(tool)
        if err:
            return err
        items = projects_mod.list_projects(tool)
        return jsonify(items)

    @app.route("/api/projects/<tool>", methods=["POST"])
    def api_projects_create(tool):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        try:
            data = projects_mod.create_project(tool, body.get("name"))
        except Exception as e:
            logger.exception("create_project failed")
            return _json_error("create_failed", str(e), 500)
        return jsonify(data), 201

    # ---- Trash (must come before /<project_id> routes) ----

    @app.route("/api/projects/<tool>/trash", methods=["GET"])
    def api_trash_list(tool):
        err = _check_tool(tool)
        if err:
            return err
        return jsonify(projects_mod.list_trash(tool))

    @app.route("/api/projects/<tool>/trash/empty", methods=["POST"])
    def api_trash_empty(tool):
        err = _check_tool(tool)
        if err:
            return err
        result = projects_mod.empty_trash(tool)
        return jsonify(result)

    @app.route("/api/trash/summary")
    def api_trash_summary():
        return jsonify(projects_mod.trash_summary())

    # ---- Project: get / update / delete ----

    @app.route("/api/projects/<tool>/<project_id>", methods=["GET"])
    def api_project_get(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        data, in_trash = projects_mod.get_project_with_trash_flag(tool, project_id)
        if data is None:
            return _json_error("not_found", "Project not found", 404)
        if in_trash:
            return _json_error(
                "in_trash", "Project is in trash", 410, details={"id": project_id}
            )
        return jsonify(data)

    @app.route("/api/projects/<tool>/<project_id>", methods=["PUT"])
    def api_project_update(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        try:
            updated = projects_mod.update_project(tool, project_id, body)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        except ValueError as e:
            return _json_error("invalid_body", str(e), 400)
        except Exception as e:
            logger.exception("update_project failed")
            return _json_error("update_failed", str(e), 500)
        return jsonify(updated)

    @app.route("/api/projects/<tool>/<project_id>", methods=["DELETE"])
    def api_project_delete(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        try:
            entry = projects_mod.delete_project(tool, project_id)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        return jsonify(entry)

    # ---- Project actions: restore / permanent / rename / duplicate ----

    @app.route("/api/projects/<tool>/<project_id>/restore", methods=["POST"])
    def api_project_restore(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        ok = projects_mod.restore_project(tool, project_id)
        if not ok:
            return _json_error("not_in_trash", "Project not in trash", 404)
        return jsonify({"ok": True})

    @app.route("/api/projects/<tool>/<project_id>/permanent", methods=["DELETE"])
    def api_project_delete_permanent(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        ok = projects_mod.delete_permanently(tool, project_id)
        if not ok:
            return _json_error("not_found", "Project not found", 404)
        return jsonify({"ok": True})

    @app.route("/api/projects/<tool>/<project_id>/rename", methods=["POST"])
    def api_project_rename(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict) or "name" not in body:
            return _json_error("invalid_body", "Field 'name' is required", 400)
        try:
            updated = projects_mod.rename_project(tool, project_id, body["name"])
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        return jsonify(updated)

    @app.route("/api/projects/<tool>/<project_id>/duplicate", methods=["POST"])
    def api_project_duplicate(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        try:
            created = projects_mod.duplicate_project(tool, project_id)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        except Exception as e:
            logger.exception("duplicate_project failed")
            return _json_error("duplicate_failed", str(e), 500)
        return jsonify(created), 201

    # ---- Save alias (for sendBeacon) ----

    @app.route("/api/projects/<tool>/<project_id>/save", methods=["POST"])
    def api_project_save_beacon(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        try:
            updated = projects_mod.update_project(tool, project_id, body)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        except ValueError as e:
            return _json_error("invalid_body", str(e), 400)
        except Exception as e:
            logger.exception("save_project failed")
            return _json_error("save_failed", str(e), 500)
        return jsonify(updated)

    # ---- Backups ----

    @app.route("/api/projects/<tool>/<project_id>/backups", methods=["GET"])
    def api_backups_list(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        if not projects_mod.get_project(tool, project_id):
            return _json_error("not_found", "Project not found", 404)
        return jsonify(backups_mod.list_backups(tool, project_id))

    @app.route("/api/projects/<tool>/<project_id>/backups/empty", methods=["POST"])
    def api_backups_empty(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        n = backups_mod.empty_backups(tool, project_id)
        return jsonify({"removed": n})

    @app.route("/api/projects/<tool>/<project_id>/backups/<name>/restore", methods=["POST"])
    def api_backup_restore(tool, project_id, name):
        err = _check_tool(tool)
        if err:
            return err
        try:
            restored = projects_mod.restore_backup(tool, project_id, name)
        except FileNotFoundError:
            return _json_error("not_found", "Backup or project not found", 404)
        except Exception as e:
            logger.exception("restore_backup failed")
            return _json_error("restore_failed", str(e), 500)
        return jsonify(restored)

    @app.route("/api/projects/<tool>/<project_id>/backups/<name>", methods=["DELETE"])
    def api_backup_delete(tool, project_id, name):
        err = _check_tool(tool)
        if err:
            return err
        ok = backups_mod.delete_backup(tool, project_id, name)
        if not ok:
            return _json_error("not_found", "Backup not found", 404)
        return jsonify({"ok": True})

    @app.route("/api/projects/<tool>/<project_id>/backups-settings", methods=["PATCH"])
    def api_backups_settings(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        try:
            updated = projects_mod.set_backups_settings(tool, project_id, body)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        return jsonify(updated)

    # ---- Editor page (stub for stage 2) ----

    @app.route("/<tool>/<project_id>/", methods=["GET"])
    def editor_page(tool, project_id):
        if tool not in VALID_TOOLS:
            abort(404)
        return send_from_directory(str(ROOT / "Core"), "editor.html")

    # ---- Temp ----

    @app.route("/api/temp/summary")
    def api_temp_summary():
        return jsonify(temp_mod.summary())

    @app.route("/api/temp/clean", methods=["POST"])
    def api_temp_clean():
        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        tool = body.get("tool")
        if tool is not None and tool not in VALID_TOOLS:
            return _json_error("unknown_tool", f"Unknown tool: {tool}", 404)
        days = body.get("olderThanDays")
        if days is not None and not isinstance(days, (int, float)):
            return _json_error("invalid_body", "olderThanDays must be number", 400)
        if days is None:
            # default from settings
            days = settings_mod.load().get("tempAutoCleanDays", 7)
        result = temp_mod.clean(tool=tool, older_than_days=days)
        return jsonify(result)

    @app.route("/api/thumbs/<tool>/<path:name>")
    def api_thumb_serve(tool, name):
        if tool not in VALID_TOOLS:
            abort(404)
        if "/" in name or "\\" in name or ".." in name:
            abort(404)
        fpath = temp_mod.thumbs_dir(tool) / name
        if not fpath.is_file():
            abort(404)
        return send_from_directory(str(fpath.parent), fpath.name)

    # ---- ffmpeg ----

    @app.route("/api/ffmpeg/status")
    def api_ffmpeg_status():
        force = request.args.get("recheck") == "1"
        return jsonify(ffmpeg_mod.status(force=force))

    @app.route("/api/ffmpeg/recheck", methods=["POST"])
    def api_ffmpeg_recheck():
        return jsonify(ffmpeg_mod.status(force=True))

    # ---- Static catch-all ----

    @app.route("/<path:subpath>")
    def catch_all(subpath):
        if subpath.startswith("api/"):
            abort(404)
        return static_mod.serve_static(subpath)

    logger.info("Creativework v%s: app created", APP_VERSION)
    return app


def _start_background_cleaners():
    def loop():
        # initial delay 10s (wait for app to settle)
        time.sleep(10)
        while True:
            try:
                s = settings_mod.load()
                td = int(s.get("tempAutoCleanDays", 7) or 0)
                if td > 0:
                    temp_mod.clean(older_than_days=td)
                tr = int(s.get("trashAutoCleanDays", 30) or 0)
                if tr > 0:
                    projects_mod.auto_clean_trash(tr)
            except Exception:
                logger.exception("background clean failed")
            time.sleep(24 * 3600)

    t = threading.Thread(target=loop, daemon=True, name="cw-background-cleaner")
    t.start()
    return t


if __name__ == "__main__":
    app = create_app()
    # initial ffmpeg status check
    ffmpeg_mod.status(force=True)
    _start_background_cleaners()
    app.run(host="127.0.0.1", port=5000, threaded=True, debug=False)