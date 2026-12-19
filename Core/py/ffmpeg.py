import logging
import os
import re
import shutil
import subprocess
from pathlib import Path

from .paths import ROOT, DATA_DIR

logger = logging.getLogger(__name__)

FFMPEG_NAMES = ("ffmpeg.exe", "ffmpeg")
FFPROBE_NAMES = ("ffprobe.exe", "ffprobe")
VERSION_RE = re.compile(r"version\s+(\S+)", re.IGNORECASE)

_cache = {"path": None, "version": None, "foundIn": None, "checkedAt": None, "error": None}


def _try_run_version(path: Path):
    try:
        result = subprocess.run(
            [str(path), "-version"],
            capture_output=True,
            text=True,
            timeout=5,
            encoding="utf-8",
            errors="replace",
        )
        if result.returncode != 0:
            return None, f"exit code {result.returncode}"
        first = (result.stdout or "").splitlines()[0] if result.stdout else ""
        m = VERSION_RE.search(first)
        return (m.group(1) if m else "unknown"), None
    except FileNotFoundError:
        return None, "not found"
    except subprocess.TimeoutExpired:
        return None, "timeout"
    except Exception as e:
        return None, str(e)


def _search(settings: dict):
    """Returns (path, foundIn) or (None, None)."""
    explicit = (settings.get("ffmpegPath") or "").strip()
    if explicit:
        p = Path(explicit)
        if p.is_file():
            return p, "settings"
        logger.warning("ffmpegPath set but not a file: %s", explicit)

    for name in FFMPEG_NAMES:
        p = ROOT / name
        if p.is_file():
            return p, "root"

    for name in FFMPEG_NAMES:
        p = DATA_DIR / "bin" / name
        if p.is_file():
            return p, "data_bin"

    for name in FFMPEG_NAMES:
        found = shutil.which(name)
        if found:
            return Path(found), "PATH"

    return None, None


def status(force: bool = False) -> dict:
    """Return ffmpeg status. Cached unless force=True."""
    from . import settings as settings_mod

    if not force and _cache["checkedAt"] is not None:
        return _public_status()

    s = settings_mod.load()
    path, found_in = _search(s)

    if path is None:
        _cache.update(
            {
                "path": None,
                "version": None,
                "foundIn": None,
                "error": None,
                "checkedAt": True,
            }
        )
        logger.info("ffmpeg: not found")
        return _public_status()

    version, err = _try_run_version(path)
    if version is None:
        logger.warning("ffmpeg found at %s but failed to run: %s", path, err)
        _cache.update(
            {
                "path": str(path),
                "version": None,
                "foundIn": found_in,
                "error": err,
                "checkedAt": True,
            }
        )
        return _public_status()

    _cache.update(
        {
            "path": str(path),
            "version": version,
            "foundIn": found_in,
            "error": None,
            "checkedAt": True,
        }
    )
    logger.info("ffmpeg: %s (version %s, found in %s)", path, version, found_in)
    return _public_status()


def _public_status() -> dict:
    return {
        "ok": _cache["path"] is not None and _cache["version"] is not None,
        "path": _cache["path"],
        "version": _cache["version"],
        "foundIn": _cache["foundIn"],
        "error": _cache["error"],
        "searchedIn": ["settings.ffmpegPath", "root", "Data/bin", "PATH"],
    }


def get_path() -> str | None:
    return _cache["path"]


def is_ok() -> bool:
    return _cache["path"] is not None and _cache["version"] is not None