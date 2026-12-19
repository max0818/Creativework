import logging
from datetime import datetime, timezone
from pathlib import Path

from . import storage
from .paths import PROJECTS_DIR

logger = logging.getLogger(__name__)

BACKUP_SUFFIX = ".json"
MIN_INTERVAL_SECONDS = 30


def _backups_dir(tool: str, project_id: str) -> Path:
    return PROJECTS_DIR / tool / project_id / "backups"


def _safe_name(name: str) -> bool:
    if not name or "/" in name or "\\" in name or ".." in name:
        return False
    return name.endswith(BACKUP_SUFFIX)


def _backup_name_now() -> str:
    now = datetime.now(timezone.utc)
    return now.strftime("%Y%m%d-%H%M%S-%f") + BACKUP_SUFFIX


def list_backups(tool: str, project_id: str) -> list:
    bdir = _backups_dir(tool, project_id)
    if not bdir.is_dir():
        return []
    items = []
    for p in bdir.iterdir():
        if p.is_file() and p.name.endswith(BACKUP_SUFFIX):
            try:
                st = p.stat()
            except OSError:
                continue
            items.append(
                {
                    "name": p.name,
                    "sizeBytes": st.st_size,
                    "createdAt": datetime.fromtimestamp(
                        st.st_mtime, timezone.utc
                    ).isoformat(timespec="seconds"),
                }
            )
    items.sort(key=lambda x: x["name"], reverse=True)
    return items


def create_backup(
    tool: str,
    project_id: str,
    data: dict,
    *,
    min_interval_seconds: int = MIN_INTERVAL_SECONDS,
):
    bdir = _backups_dir(tool, project_id)
    bdir.mkdir(parents=True, exist_ok=True)

    if min_interval_seconds > 0:
        latest = None
        for p in bdir.iterdir():
            if p.is_file() and p.name.endswith(BACKUP_SUFFIX):
                if latest is None or p.name > latest.name:
                    latest = p
        if latest is not None:
            try:
                age = datetime.now().timestamp() - latest.stat().st_mtime
                if age < min_interval_seconds:
                    return None
            except OSError:
                pass

    name = _backup_name_now()
    storage.write_json_atomic(bdir / name, data)
    return name


def read_backup(tool: str, project_id: str, name: str):
    if not _safe_name(name):
        return None
    p = _backups_dir(tool, project_id) / name
    if not p.is_file():
        return None
    return storage.read_json(p)


def delete_backup(tool: str, project_id: str, name: str) -> bool:
    if not _safe_name(name):
        return False
    p = _backups_dir(tool, project_id) / name
    if not p.is_file():
        return False
    try:
        p.unlink()
        return True
    except OSError:
        return False


def empty_backups(tool: str, project_id: str) -> int:
    bdir = _backups_dir(tool, project_id)
    if not bdir.is_dir():
        return 0
    n = 0
    for p in bdir.iterdir():
        if p.is_file() and p.name.endswith(BACKUP_SUFFIX):
            try:
                p.unlink()
                n += 1
            except OSError:
                pass
    return n


def apply_limits(tool: str, project_id: str, max_count: int, max_age_days: int) -> int:
    bdir = _backups_dir(tool, project_id)
    if not bdir.is_dir():
        return 0

    files = sorted(
        (p for p in bdir.iterdir() if p.is_file() and p.name.endswith(BACKUP_SUFFIX)),
        key=lambda p: p.name,
        reverse=True,
    )

    removed = 0
    now_ts = datetime.now(timezone.utc).timestamp()

    if max_age_days and max_age_days > 0:
        cutoff = now_ts - max_age_days * 86400
        kept = []
        for p in files:
            try:
                if p.stat().st_mtime < cutoff:
                    p.unlink()
                    removed += 1
                    continue
            except OSError:
                continue
            kept.append(p)
        files = kept

    if max_count and max_count > 0 and len(files) > max_count:
        for p in files[max_count:]:
            try:
                p.unlink()
                removed += 1
            except OSError:
                pass

    return removed