import copy
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path

from . import storage
from .paths import PROJECTS_DIR
from . import backups as backups_mod

logger = logging.getLogger(__name__)

VALID_TOOLS = {"PictureConst", "MusicConst", "EffectsConst", "MovieConst"}
SCHEMA_VERSION = 1

DEFAULT_PROJECT_NAME = "Новый проект"
NAME_MAX_LEN = 120


def _now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _tool_dir(tool: str) -> Path:
    if tool not in VALID_TOOLS:
        raise ValueError(f"unknown tool: {tool}")
    d = PROJECTS_DIR / tool
    d.mkdir(parents=True, exist_ok=True)
    return d


def _project_dir(tool: str, project_id: str) -> Path:
    return _tool_dir(tool) / project_id


def _trash_file(tool: str) -> Path:
    return _tool_dir(tool) / "_Trash.json"


def _load_trash(tool: str) -> list:
    data = storage.read_json(_trash_file(tool), default=[])
    if not isinstance(data, list):
        return []
    return [e for e in data if isinstance(e, dict) and e.get("projectId")]


def _save_trash(tool: str, entries: list) -> None:
    storage.write_json_atomic(_trash_file(tool), entries)


def _sanitize_name(name):
    if not isinstance(name, str):
        return DEFAULT_PROJECT_NAME
    name = name.strip()
    if not name:
        return DEFAULT_PROJECT_NAME
    if len(name) > NAME_MAX_LEN:
        name = name[:NAME_MAX_LEN].rstrip()
    return name or DEFAULT_PROJECT_NAME


def _ensure_project_layout(project_dir: Path):
    assets = project_dir / "assets"
    for sub in ("images", "audio", "video", "other"):
        (assets / sub).mkdir(parents=True, exist_ok=True)
    (project_dir / "backups").mkdir(parents=True, exist_ok=True)


def _new_project_json(tool: str, project_id: str, name: str) -> dict:
    from . import settings as settings_mod
    s = settings_mod.load()
    now = _now_iso()
    return {
        "schemaVersion": SCHEMA_VERSION,
        "id": project_id,
        "name": name,
        "tool": tool,
        "createdAt": now,
        "updatedAt": now,
        "entities": [],
        "settings": {},
        "assets": [],
        "extra": {},
        "backupsSettings": {
            "maxCount": int(s.get("backupsMaxCount", 10)),
            "maxAgeDays": int(s.get("backupsMaxAgeDays", 7)),
        },
    }


# --- Public API ---


def list_projects(tool: str, *, include_trash: bool = False) -> list:
    """List all projects for a tool, excluding those in trash by default.
    Returns list of dicts: {id, name, createdAt, updatedAt, sizeBytes?}
    Sorted by updatedAt desc.
    """
    tdir = _tool_dir(tool)
    trash_ids = set()
    if not include_trash:
        trash_ids = {e["projectId"] for e in _load_trash(tool)}

    items = []
    for entry in tdir.iterdir():
        if not entry.is_dir():
            continue
        if entry.name == "_Trash":
            continue
        if entry.name in trash_ids:
            continue
        pj = storage.read_json(entry / "project.json")
        if not isinstance(pj, dict):
            continue
        items.append(
            {
                "id": pj.get("id", entry.name),
                "name": pj.get("name", DEFAULT_PROJECT_NAME),
                "createdAt": pj.get("createdAt"),
                "updatedAt": pj.get("updatedAt"),
            }
        )

    items.sort(key=lambda x: x.get("updatedAt") or "", reverse=True)
    return items


def create_project(tool: str, name=None) -> dict:
    _tool_dir(tool)
    project_id = str(uuid.uuid4())
    clean_name = _sanitize_name(name)
    pdir = _project_dir(tool, project_id)
    pdir.mkdir(parents=True, exist_ok=True)
    _ensure_project_layout(pdir)
    data = _new_project_json(tool, project_id, clean_name)
    storage.write_json_atomic(pdir / "project.json", data)
    logger.info("project created: %s/%s (%s)", tool, project_id, clean_name)
    return data


def get_project(tool: str, project_id: str) -> dict | None:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        return None
    data = storage.read_json(pdir / "project.json")
    if not isinstance(data, dict):
        return None
    return data


def get_project_with_trash_flag(tool: str, project_id: str):
    """Returns (project_dict, in_trash_bool) or (None, False)."""
    data = get_project(tool, project_id)
    if data is None:
        return None, False
    trash_ids = {e["projectId"] for e in _load_trash(tool)}
    return data, project_id in trash_ids


def _content_fingerprint(pj: dict) -> str:
    import json
    subset = {k: pj.get(k) for k in ("name", "entities", "settings", "assets", "extra")}
    return json.dumps(subset, sort_keys=True, ensure_ascii=False)


def update_project(tool: str, project_id: str, data: dict) -> dict:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    if not isinstance(data, dict):
        raise ValueError("payload must be an object")

    current = get_project(tool, project_id)
    if current is None:
        raise FileNotFoundError("project.json missing")

    new = copy.deepcopy(current)
    for k in ("name", "entities", "settings", "assets", "extra"):
        if k in data:
            new[k] = data[k]
    new["name"] = _sanitize_name(new.get("name"))
    new["id"] = project_id
    new["tool"] = tool
    new["schemaVersion"] = SCHEMA_VERSION
    new["updatedAt"] = _now_iso()

    changed = _content_fingerprint(current) != _content_fingerprint(new)

    storage.write_json_atomic(pdir / "project.json", new)

    if changed:
        bs = new.get("backupsSettings") or current.get("backupsSettings") or {}
        max_count = int(bs.get("maxCount", 10))
        max_age = int(bs.get("maxAgeDays", 7))
        try:
            backups_mod.create_backup(tool, project_id, new)
            backups_mod.apply_limits(tool, project_id, max_count, max_age)
        except Exception as e:
            logger.warning("backup failed: %s", e)

    return new


def rename_project(tool: str, project_id: str, new_name: str) -> dict:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    current = get_project(tool, project_id)
    if current is None:
        raise FileNotFoundError("project.json missing")
    current["name"] = _sanitize_name(new_name)
    current["updatedAt"] = _now_iso()
    storage.write_json_atomic(pdir / "project.json", current)
    return current


def duplicate_project(tool: str, project_id: str) -> dict:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    src = get_project(tool, project_id)
    if src is None:
        raise FileNotFoundError("project.json missing")

    new_id = str(uuid.uuid4())
    new_dir = _project_dir(tool, new_id)
    # copy whole tree (assets, backups etc.)
    import shutil

    shutil.copytree(pdir, new_dir, dirs_exist_ok=False)

    now = _now_iso()
    new = copy.deepcopy(src)
    new["id"] = new_id
    new["name"] = _sanitize_name(f"{src.get('name', DEFAULT_PROJECT_NAME)} (копия)")
    new["createdAt"] = now
    new["updatedAt"] = now
    storage.write_json_atomic(new_dir / "project.json", new)
    logger.info("project duplicated: %s/%s -> %s", tool, project_id, new_id)
    return new


# --- Trash ---


def delete_project(tool: str, project_id: str) -> dict:
    """Move project to trash (record only, folder stays)."""
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    pj = get_project(tool, project_id)
    if pj is None:
        raise FileNotFoundError("project.json missing")

    trash = _load_trash(tool)
    if any(e["projectId"] == project_id for e in trash):
        return {"projectId": project_id, "already": True}

    entry = {
        "projectId": project_id,
        "name": pj.get("name", DEFAULT_PROJECT_NAME),
        "deletedAt": _now_iso(),
        "sizeBytes": storage.dir_size(pdir),
    }
    trash.append(entry)
    _save_trash(tool, trash)
    logger.info("project to trash: %s/%s", tool, project_id)
    return entry


def restore_project(tool: str, project_id: str) -> bool:
    trash = _load_trash(tool)
    new = [e for e in trash if e["projectId"] != project_id]
    if len(new) == len(trash):
        return False
    _save_trash(tool, new)
    logger.info("project restored: %s/%s", tool, project_id)
    return True


def delete_permanently(tool: str, project_id: str) -> bool:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        return False
    storage.remove_tree(pdir)
    trash = _load_trash(tool)
    new = [e for e in trash if e["projectId"] != project_id]
    if len(new) != len(trash):
        _save_trash(tool, new)
    logger.info("project permanently deleted: %s/%s", tool, project_id)
    return True


def list_trash(tool: str) -> list:
    """Returns trash entries with extra computed field daysLeft (if age limit set)."""
    entries = _load_trash(tool)
    entries.sort(key=lambda e: e.get("deletedAt") or "", reverse=True)
    return entries


def empty_trash(tool: str) -> dict:
    """Delete all projects in trash permanently. Returns {removed, freedBytes}."""
    trash = _load_trash(tool)
    removed = 0
    freed = 0
    for e in trash:
        pid = e["projectId"]
        pdir = _project_dir(tool, pid)
        if pdir.is_dir():
            freed += storage.dir_size(pdir)
            storage.remove_tree(pdir)
            removed += 1
    _save_trash(tool, [])
    logger.info("trash emptied: %s (removed=%d, freed=%d)", tool, removed, freed)
    return {"removed": removed, "freedBytes": freed}


def trash_summary() -> dict:
    """Summary across all tools: {count, sizeBytes, perTool: {...}}."""
    total_count = 0
    total_size = 0
    per_tool = {}
    for tool in sorted(VALID_TOOLS):
        entries = _load_trash(tool)
        size = sum(int(e.get("sizeBytes") or 0) for e in entries)
        per_tool[tool] = {"count": len(entries), "sizeBytes": size}
        total_count += len(entries)
        total_size += size
    return {"count": total_count, "sizeBytes": total_size, "perTool": per_tool}


def restore_backup(tool: str, project_id: str, backup_name: str) -> dict:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    current = get_project(tool, project_id)
    if current is None:
        raise FileNotFoundError("project.json missing")

    backup_data = backups_mod.read_backup(tool, project_id, backup_name)
    if not isinstance(backup_data, dict):
        raise FileNotFoundError("backup not found")

    restored = copy.deepcopy(backup_data)
    restored["id"] = project_id
    restored["tool"] = tool
    restored["schemaVersion"] = SCHEMA_VERSION
    restored["createdAt"] = current.get("createdAt") or restored.get("createdAt")
    restored["updatedAt"] = _now_iso()
    if "backupsSettings" not in restored and "backupsSettings" in current:
        restored["backupsSettings"] = current["backupsSettings"]

    storage.write_json_atomic(pdir / "project.json", restored)
    logger.info("backup restored: %s/%s <- %s", tool, project_id, backup_name)
    return restored


def set_backups_settings(tool: str, project_id: str, patch: dict) -> dict:
    pdir = _project_dir(tool, project_id)
    if not pdir.is_dir():
        raise FileNotFoundError("project not found")
    current = get_project(tool, project_id)
    if current is None:
        raise FileNotFoundError("project.json missing")

    bs = dict(current.get("backupsSettings") or {})
    if "maxCount" in patch and isinstance(patch["maxCount"], int) and patch["maxCount"] >= 1:
        bs["maxCount"] = patch["maxCount"]
    if "maxAgeDays" in patch and isinstance(patch["maxAgeDays"], int) and patch["maxAgeDays"] >= 1:
        bs["maxAgeDays"] = patch["maxAgeDays"]
    current["backupsSettings"] = bs
    storage.write_json_atomic(pdir / "project.json", current)
    return current

def auto_clean_trash(older_than_days: int) -> dict:
    """Delete trash entries older than N days."""
    from datetime import datetime, timezone, timedelta
    removed = 0
    freed = 0
    cutoff = datetime.now(timezone.utc) - timedelta(days=older_than_days)
    for tool in sorted(VALID_TOOLS):
        trash = _load_trash(tool)
        if not trash:
            continue
        kept = []
        for e in trash:
            try:
                deleted_at = datetime.fromisoformat(e.get("deletedAt", ""))
                if deleted_at.tzinfo is None:
                    deleted_at = deleted_at.replace(tzinfo=timezone.utc)
                if deleted_at < cutoff:
                    pid = e["projectId"]
                    pdir = _project_dir(tool, pid)
                    if pdir.is_dir():
                        freed += storage.dir_size(pdir)
                        storage.remove_tree(pdir)
                        removed += 1
                    continue
            except Exception:
                pass
            kept.append(e)
        if len(kept) != len(trash):
            _save_trash(tool, kept)
    if removed:
        logger.info("trash auto-clean: removed=%d freed=%d (older_than=%d days)",
                    removed, freed, older_than_days)
    return {"removed": removed, "freedBytes": freed}