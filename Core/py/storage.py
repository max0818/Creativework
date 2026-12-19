import json
import logging
import os
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)


def read_json(path: Path, default=None):
    """Read JSON from file. Returns default on any error."""
    try:
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default
    except (json.JSONDecodeError, OSError) as e:
        logger.warning("read_json failed for %s: %s", path, e)
        return default


def write_json_atomic(path: Path, data) -> None:
    """Write JSON atomically: write to .tmp then os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def dir_size(path: Path) -> int:
    """Recursive size of a directory in bytes."""
    if not path.exists():
        return 0
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
            except OSError:
                pass
    return total


def remove_tree(path: Path) -> None:
    """Remove a directory tree safely."""
    if path.exists():
        shutil.rmtree(path, ignore_errors=False)


def format_size(size_bytes: int) -> str:
    """Human-readable size: '0 Б', '1.5 КБ', '3.2 МБ', '1.1 ГБ'."""
    n = float(size_bytes)
    for unit in ("Б", "КБ", "МБ", "ГБ", "ТБ"):
        if n < 1024 or unit == "ТБ":
            if unit == "Б":
                return f"{int(n)} {unit}"
            return f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} ТБ"