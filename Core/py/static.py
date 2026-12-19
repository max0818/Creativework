from flask import abort, send_from_directory
from .paths import ROOT

ALLOWED_PREFIXES = ("Core/", "Hub/", "Tools/")
ROOT_RESOLVED = ROOT.resolve()


def serve_static(subpath: str):
    subpath = subpath.replace("\\", "/").lstrip("/")
    if not subpath:
        abort(404)

    try:
        file_path = (ROOT / subpath).resolve()
    except (OSError, ValueError):
        abort(404)

    try:
        rel = file_path.relative_to(ROOT_RESOLVED)
    except ValueError:
        abort(404)

    rel_str = str(rel).replace("\\", "/")
    if not rel_str.startswith(ALLOWED_PREFIXES):
        abort(404)

    if not file_path.is_file():
        abort(404)

    return send_from_directory(str(file_path.parent), file_path.name)