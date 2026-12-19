import logging

from flask import Flask, abort, jsonify, request, send_from_directory

from Core.py import settings as settings_mod
from Core.py import static as static_mod
from Core.py.log import setup_logger
from Core.py.paths import ROOT, ensure_dirs

APP_VERSION = "0.1.0"
VALID_TOOLS = {"PictureConst", "MusicConst", "EffectsConst", "MovieConst"}

logger = logging.getLogger(__name__)


def create_app():
    ensure_dirs()
    s = settings_mod.load()
    setup_logger(s.get("logLevel", "INFO"))

    app = Flask(__name__, static_folder=None)

    @app.route("/")
    def index():
        return send_from_directory(str(ROOT), "index.html")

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
            return (
                jsonify({"error": "invalid_body", "message": "Expected JSON object"}),
                400,
            )
        try:
            updated = settings_mod.merge(patch)
        except Exception as e:
            return jsonify({"error": "settings_error", "message": str(e)}), 400
        return jsonify(updated)

    @app.route("/<tool>/")
    def tool_page(tool):
        if tool not in VALID_TOOLS:
            abort(404)
        tool_dir = ROOT / "Tools" / tool
        index_file = tool_dir / "index.html"
        if not index_file.is_file():
            abort(404)
        return send_from_directory(str(tool_dir), "index.html")

    @app.route("/<path:subpath>")
    def catch_all(subpath):
        if subpath.startswith("api/"):
            abort(404)
        return static_mod.serve_static(subpath)

    logger.info("Creativework v%s: app created", APP_VERSION)
    return app


if __name__ == "__main__":
    app = create_app()
    app.run(host="127.0.0.1", port=5000, threaded=True, debug=False)