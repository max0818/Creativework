import hashlib
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from . import storage
from .paths import TEMP_DIR

logger = logging.getLogger(__name__)

SUB_DIRS = ("thumbs", "waveforms", "renders", "cache")


def _tool_dir(tool: str) -> Path:
    d = TEMP_DIR / tool
    d.mkdir(parents=True, exist_ok=True)
    for sub in SUB_DIRS:
        (d / sub).mkdir(parents=True, exist_ok=True)
    return d


def thumbs_dir(tool: str) -> Path:
    d = _tool_dir(tool) / "thumbs"
    d.mkdir(parents=True, exist_ok=True)
    return d


def waveforms_dir(tool: str) -> Path:
    d = _tool_dir(tool) / "waveforms"
    d.mkdir(parents=True, exist_ok=True)
    return d


def renders_dir(tool: str, project_id: str = None, job_id: str = None) -> Path:
    d = _tool_dir(tool) / "renders"
    if project_id:
        d = d / project_id
    if job_id:
        d = d / job_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def make_key(*parts) -> str:
    raw = "|".join(str(p) for p in parts)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def thumb_path(tool: str, key: str, ext: str = "jpg") -> Path:
    return thumbs_dir(tool) / f"{key}.{ext}"


def has_thumb(tool: str, key: str, ext: str = "jpg") -> bool:
    return thumb_path(tool, key, ext).is_file()


def thumb_url(tool: str, key: str, ext: str = "jpg") -> str:
    return f"/api/thumbs/{tool}/{key}.{ext}"


def dir_size(tool: str = None) -> int:
    base = TEMP_DIR / tool if tool else TEMP_DIR
    return storage.dir_size(base)


def summary() -> dict:
    from . import projects as projects_mod
    per_tool = {}
    total = 0
    for tool in sorted(projects_mod.VALID_TOOLS):
        size = dir_size(tool)
        per_tool[tool] = {"sizeBytes": size}
        total += size
    return {"sizeBytes": total, "perTool": per_tool}


def clean(tool: str = None, older_than_days: int = None) -> dict:
    """Delete files older than N days. If N is None, delete everything."""
    base = TEMP_DIR / tool if tool else TEMP_DIR
    if not base.is_dir():
        return {"removed": 0, "freedBytes": 0}

    cutoff = None
    if older_than_days is not None and older_than_days > 0:
        cutoff = time.time() - older_than_days * 86400

    removed = 0
    freed = 0

    for root, dirs, files in os.walk(base, topdown=False):
        for name in files:
            p = Path(root) / name
            try:
                st = p.stat()
                if cutoff is None or st.st_mtime < cutoff:
                    freed += st.st_size
                    p.unlink()
                    removed += 1
            except OSError:
                pass
        # Try to remove empty dirs
        for name in dirs:
            p = Path(root) / name
            try:
                p.rmdir()  # fails if not empty — fine
            except OSError:
                pass

    if removed:
        logger.info(
            "temp clean: removed=%d freed=%d (tool=%s, days=%s)",
            removed, freed, tool, older_than_days,
        )
    return {"removed": removed, "freedBytes": freed}