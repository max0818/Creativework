import hashlib
import logging
import mimetypes
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from . import storage
from .paths import PROJECTS_DIR

logger = logging.getLogger(__name__)

VALID_TOOLS = {"PictureConst", "MusicConst", "EffectsConst", "MovieConst"}

EXT_GROUPS = {
    "image": {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff"},
    "audio": {".mp3", ".wav", ".ogg", ".flac", ".aac", ".m4a", ".opus"},
    "video": {".mp4", ".webm", ".mkv", ".mov", ".avi", ".m4v"},
}

GROUP_DIR = {"image": "images", "audio": "audio", "video": "video", "other": "other"}


def _project_dir(tool, project_id):
    return PROJECTS_DIR / tool / project_id


def _detect_group(ext: str) -> str:
    ext = ext.lower()
    for g, exts in EXT_GROUPS.items():
        if ext in exts:
            return g
    return "other"


def _assets_dir(tool, project_id, group):
    d = _project_dir(tool, project_id) / "assets" / GROUP_DIR[group]
    d.mkdir(parents=True, exist_ok=True)
    return d


def _project_json_path(tool, project_id):
    return _project_dir(tool, project_id) / "project.json"


def _load_project(tool, project_id):
    p = _project_json_path(tool, project_id)
    data = storage.read_json(p)
    if not isinstance(data, dict):
        return None
    return data


def _save_project(tool, project_id, data):
    storage.write_json_atomic(_project_json_path(tool, project_id), data)


def _sha1_file(path: Path) -> str:
    h = hashlib.sha1()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def list_assets(tool, project_id):
    data = _load_project(tool, project_id)
    if data is None:
        return None
    assets = data.get("assets")
    if not isinstance(assets, list):
        return []
    return assets


def get_asset(tool, project_id, asset_id):
    assets = list_assets(tool, project_id) or []
    for a in assets:
        if a.get("id") == asset_id:
            return a
    return None


def asset_path(tool, project_id, asset) -> Path:
    group = asset.get("group") or "other"
    return _assets_dir(tool, project_id, group) / asset["fileName"]


def upload_asset(tool, project_id, file_storage, *, original_name=None):
    """Save uploaded file to assets/<group>/, register in project.json.
    file_storage: werkzeug FileStorage
    Returns asset dict.
    """
    project = _load_project(tool, project_id)
    if project is None:
        raise FileNotFoundError("project not found")

    orig = (original_name or file_storage.filename or "").strip()
    if not orig:
        raise ValueError("no filename")
    orig = os.path.basename(orig)

    ext = Path(orig).suffix.lower()
    if not ext:
        ext = ".bin"
    group = _detect_group(ext)

    asset_id = str(uuid.uuid4())
    # Имя на диске: <asset_id><ext>, чтобы не было коллизий и юникод-проблем
    disk_name = f"{asset_id}{ext}"
    dest_dir = _assets_dir(tool, project_id, group)
    dest = dest_dir / disk_name

    file_storage.save(str(dest))

    size = dest.stat().st_size
    sha1 = _sha1_file(dest)

    mime = file_storage.mimetype or mimetypes.guess_type(orig)[0] or ""

    asset = {
        "id": asset_id,
        "originalName": orig,
        "fileName": disk_name,
        "group": group,
        "ext": ext,
        "sizeBytes": size,
        "sha1": sha1,
        "mime": mime,
        "uploadedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }

    assets = project.get("assets")
    if not isinstance(assets, list):
        assets = []
    assets.append(asset)
    project["assets"] = assets
    project["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    _save_project(tool, project_id, project)

    logger.info("asset uploaded: %s/%s %s (%s, %d bytes)",
                tool, project_id, orig, group, size)
    return asset


def delete_asset(tool, project_id, asset_id):
    project = _load_project(tool, project_id)
    if project is None:
        raise FileNotFoundError("project not found")
    assets = project.get("assets") or []
    asset = next((a for a in assets if a.get("id") == asset_id), None)
    if asset is None:
        return False

    p = asset_path(tool, project_id, asset)
    try:
        if p.is_file():
            p.unlink()
    except OSError as e:
        logger.warning("failed to unlink asset file %s: %s", p, e)

    project["assets"] = [a for a in assets if a.get("id") != asset_id]
    project["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    _save_project(tool, project_id, project)
    logger.info("asset deleted: %s/%s %s", tool, project_id, asset_id)
    return True