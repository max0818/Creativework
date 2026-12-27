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

import json
from flask import Response, stream_with_context
from Core.py import jobs as jobs_mod
from Core.py import render as render_mod
from pathlib import Path
from Core.py import assets as assets_mod

APP_VERSION = "0.1.0"
VALID_TOOLS = projects_mod.VALID_TOOLS

logger = logging.getLogger(__name__)


def _test_picture_renderer(job):
    """Временный рендерер: генерит 3-секундный цветной тестовый ролик 640x360.
    Заменяется реальным рендерером PictureConst на этапе 3."""
    from Core.py import render as render_mod
    out_dir = temp_mod.renders_dir(job.tool, job.project_id, job.id)
    out_file = out_dir / "result.mp4"

    job.stage = "encode"
    job.message = "Тестовый рендер"

    args = [
        "-y",
        "-f", "lavfi",
        "-i", "testsrc=size=640x360:rate=25:duration=3",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        str(out_file),
    ]
    render_mod.run_ffmpeg_with_progress(job, args, total_duration_us=3_000_000)
    return out_file


render_mod.register_renderer("PictureConst", _test_picture_renderer)

def _json_error(code, message, status=400, details=None):
    payload = {"error": code, "message": message}
    if details is not None:
        payload["details"] = details
    return jsonify(payload), status


def _check_tool(tool):
    if tool not in VALID_TOOLS:
        return _json_error("unknown_tool", f"Unknown tool: {tool}", 404)
    return None

def _sanitize_export_filename(name: str) -> str:
    import re
    name = (name or "").strip() or "export"
    # Запрещаем разделители и управляющие символы
    name = name.replace("/", "_").replace("\\", "_")
    name = re.sub(r'[\x00-\x1f<>:"|?*]', "_", name)
    if len(name) > 200:
        stem, dot, ext = name.rpartition(".")
        if dot:
            name = stem[: 200 - len(ext) - 1] + "." + ext
        else:
            name = name[:200]
    return name or "export"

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

    # ---- Render ----

    @app.route("/api/render/<tool>/<project_id>", methods=["POST"])
    def api_render_start(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        if not projects_mod.get_project(tool, project_id):
            return _json_error("not_found", "Project not found", 404)
        if not ffmpeg_mod.is_ok():
            return _json_error("ffmpeg_missing", "ffmpeg is not available", 503)
        if not render_mod.has_renderer(tool):
            return _json_error("not_implemented", f"Renderer for {tool} is not implemented yet", 501)

        active = jobs_mod.get_active_for_project(tool, project_id)
        if active is not None:
            return _json_error("already_running", "Project already rendering",
                               409, details={"jobId": active.id})

        max_parallel = int(settings_mod.load().get("renderMaxParallel", 2) or 2)
        if jobs_mod.count_running() >= max_parallel:
            return _json_error("too_many_parallel",
                               f"Too many parallel renders (limit {max_parallel})",
                               429)

        job = jobs_mod.create_job(tool, project_id)
        renderer = render_mod.get_renderer(tool)
        if renderer is None:
            return _json_error(
                "not_implemented",
                f"Renderer for {tool} is not registered",
                501,
            )
        render_mod.start_job(job, renderer)
        return jsonify({"jobId": job.id}), 202

    @app.route("/api/render/<tool>/<project_id>/events")
    def api_render_events(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        job_id = request.args.get("jobId")
        if not job_id:
            return _json_error("missing_job", "jobId required", 400)
        job = jobs_mod.get_job(job_id)
        if not job or job.tool != tool or job.project_id != project_id:
            return _json_error("not_found", "Job not found", 404)

        def gen():
            q = job.subscribe()
            try:
                # Initial state
                init = {
                    "type": "state",
                    "status": job.status,
                    "percent": job.percent,
                    "stage": job.stage,
                    "message": job.message,
                }
                yield f"data: {json.dumps(init, ensure_ascii=False)}\n\n"

                if job.status in ("done", "error", "cancelled"):
                    if job.status == "done":
                        term = {
                            "type": "done",
                            "percent": 100.0,
                            "result": {
                                "name": job.result_name,
                                "url": "/api/render/%s/%s/result?jobId=%s"
                                % (job.tool, job.project_id, job.id),
                            },
                        }
                    elif job.status == "error":
                        term = {"type": "error", "message": job.error or "error"}
                    else:
                        term = {"type": "cancelled"}
                    yield "data: " + json.dumps(term, ensure_ascii=False) + "\n\n"
                    return

                while True:
                    try:
                        ev = q.get(timeout=15)
                    except Exception:
                        # heartbeat
                        yield ": ping\n\n"
                        continue
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
                    if ev.get("type") in ("done", "error", "cancelled"):
                        break
            finally:
                job.unsubscribe(q)

        return Response(
            stream_with_context(gen()),
            mimetype="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.route("/api/render/<tool>/<project_id>/cancel", methods=["POST"])
    def api_render_cancel(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True) or {}
        job_id = body.get("jobId") if isinstance(body, dict) else None
        if not job_id:
            return _json_error("missing_job", "jobId required", 400)
        ok = jobs_mod.cancel_job(job_id)
        return jsonify({"ok": ok})

    @app.route("/api/render/<tool>/<project_id>/status")
    def api_render_status(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        job_id = request.args.get("jobId")
        if job_id:
            job = jobs_mod.get_job(job_id)
            if not job or job.tool != tool or job.project_id != project_id:
                return _json_error("not_found", "Job not found", 404)
            return jsonify(job.to_dict())
        active = jobs_mod.get_active_for_project(tool, project_id)
        return jsonify({"active": active.to_dict() if active else None})

    @app.route("/api/render/<tool>/<project_id>/result")
    def api_render_result(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        job_id = request.args.get("jobId")
        if not job_id:
            return _json_error("missing_job", "jobId required", 400)
        job = jobs_mod.get_job(job_id)
        if not job or job.tool != tool or job.project_id != project_id:
            return _json_error("not_found", "Job not found", 404)
        if job.status != "done" or not job.result_path:
            return _json_error("not_ready", "Result not ready", 409)
        fpath = Path(job.result_path)
        if not fpath.is_file():
            return _json_error("not_found", "Result file missing", 404)

        download = request.args.get("download") == "1"
        filename = request.args.get("filename") or job.result_name or fpath.name

        if download:
            from flask import send_file
            return send_file(
                str(fpath),
                as_attachment=True,
                download_name=filename,
            )
        return send_from_directory(str(fpath.parent), fpath.name)

    # ---- Export (prepare file for browser download) ----

    @app.route("/api/export/<tool>/<project_id>", methods=["POST"])
    def api_export(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict):
            return _json_error("invalid_body", "Expected JSON object", 400)
        job_id = body.get("jobId")
        if not job_id:
            return _json_error("missing_job", "jobId required", 400)
        job = jobs_mod.get_job(job_id)
        if not job or job.tool != tool or job.project_id != project_id:
            return _json_error("not_found", "Job not found", 404)
        if job.status != "done" or not job.result_path:
            return _json_error("not_ready", "Result not ready", 409)

        filename = body.get("filename") or job.result_name or "export"
        filename = _sanitize_export_filename(filename)

        # В будущем — перекодирование через ffmpeg с параметрами format/codec/quality.
        # Сейчас — просто отдаём result как есть (с подменой имени).
        fpath = Path(job.result_path)
        if not fpath.is_file():
            return _json_error("not_found", "Result file missing", 404)

        # Готовим копию с нужным именем в Temp/<tool>/export/<jobId>/
        export_dir = temp_mod._tool_dir(tool) / "export" / job_id
        export_dir.mkdir(parents=True, exist_ok=True)
        export_path = export_dir / filename
        if export_path.resolve() != fpath.resolve():
            import shutil
            shutil.copyfile(fpath, export_path)

        return jsonify({
            "url": f"/api/export/{tool}/{project_id}/download?jobId={job_id}&name={filename}",
            "filename": filename,
            "sizeBytes": export_path.stat().st_size,
        })

    @app.route("/api/export/<tool>/<project_id>/download")
    def api_export_download(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        job_id = request.args.get("jobId")
        name = request.args.get("name")
        if not job_id or not name:
            return _json_error("invalid_request", "jobId and name required", 400)
        safe_name = _sanitize_export_filename(name)
        export_path = temp_mod._tool_dir(tool) / "export" / job_id / safe_name
        if not export_path.is_file():
            return _json_error("not_found", "Export not found", 404)
        from flask import send_file
        return send_file(str(export_path), as_attachment=True, download_name=safe_name)

    # ---- Editor page (stub for stage 2) ----

    @app.route("/<tool>/<project_id>/", methods=["GET"])
    def editor_page(tool, project_id):
        if tool not in VALID_TOOLS:
            abort(404)
        tool_editor = ROOT / "Tools" / tool / "editor.html"
        if tool_editor.is_file():
            return send_from_directory(str(tool_editor.parent), "editor.html")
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

    # ---- Assets ----

    @app.route("/api/projects/<tool>/<project_id>/assets", methods=["GET"])
    def api_assets_list(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        assets = assets_mod.list_assets(tool, project_id)
        if assets is None:
            return _json_error("not_found", "Project not found", 404)
        return jsonify(assets)

    @app.route("/api/projects/<tool>/<project_id>/assets", methods=["POST"])
    def api_assets_upload(tool, project_id):
        err = _check_tool(tool)
        if err:
            return err
        if "file" not in request.files:
            return _json_error("no_file", "Field 'file' is required", 400)
        f = request.files["file"]
        if not f or not f.filename:
            return _json_error("no_file", "Empty filename", 400)
        try:
            asset = assets_mod.upload_asset(tool, project_id, f)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        except ValueError as e:
            return _json_error("invalid_upload", str(e), 400)
        except Exception as e:
            logger.exception("upload_asset failed")
            return _json_error("upload_failed", str(e), 500)
        return jsonify(asset), 201

    @app.route("/api/projects/<tool>/<project_id>/assets/<asset_id>", methods=["DELETE"])
    def api_assets_delete(tool, project_id, asset_id):
        err = _check_tool(tool)
        if err:
            return err
        try:
            ok = assets_mod.delete_asset(tool, project_id, asset_id)
        except FileNotFoundError:
            return _json_error("not_found", "Project not found", 404)
        if not ok:
            return _json_error("not_found", "Asset not found", 404)
        return jsonify({"ok": True})

    @app.route("/api/projects/<tool>/<project_id>/assets/<asset_id>/file")
    def api_assets_file(tool, project_id, asset_id):
        err = _check_tool(tool)
        if err:
            return err
        asset = assets_mod.get_asset(tool, project_id, asset_id)
        if asset is None:
            return _json_error("not_found", "Asset not found", 404)
        fpath = assets_mod.asset_path(tool, project_id, asset)
        if not fpath.is_file():
            return _json_error("not_found", "Asset file missing", 404)
        download = request.args.get("download") == "1"
        if download:
            return send_file(str(fpath), as_attachment=True, download_name=asset.get("originalName") or fpath.name)
        return send_from_directory(str(fpath.parent), fpath.name)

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