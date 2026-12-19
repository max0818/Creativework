import json
import logging

from . import storage
from .paths import SETTINGS_FILE, DATA_DIR

logger = logging.getLogger(__name__)

DEFAULTS = {
    "theme": "auto",
    "ffmpegPath": "",
    "trashAutoCleanDays": 30,
    "tempAutoCleanDays": 7,
    "backupsMaxCount": 10,
    "backupsMaxAgeDays": 7,
    "uploadMaxFileSizeMb": 2048,
    "renderMaxParallel": 2,
    "thumbSize": [320, 180],
    "logLevel": "INFO",
    "lastOpenedTool": "picture",
}

VALID_THEMES = ("auto", "light", "dark")
VALID_LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR")


def _defaults():
    return json.loads(json.dumps(DEFAULTS))


def load():
    if not SETTINGS_FILE.exists():
        data = _defaults()
        storage.write_json_atomic(SETTINGS_FILE, data)
        return data

    raw = storage.read_json(SETTINGS_FILE, default=None)
    if not isinstance(raw, dict):
        logger.warning("settings.json is broken; backup and reset")
        try:
            SETTINGS_FILE.replace(SETTINGS_FILE.with_suffix(".json.bak"))
        except OSError:
            pass
        data = _defaults()
        storage.write_json_atomic(SETTINGS_FILE, data)
        return data

    merged = _defaults()
    for k, v in raw.items():
        if k in merged:
            merged[k] = v
    return merged


def save(data):
    storage.write_json_atomic(SETTINGS_FILE, data)


def _coerce(key, value):
    if key == "theme":
        if value in VALID_THEMES:
            return value
        raise ValueError("theme must be auto|light|dark")
    if key == "logLevel":
        if value in VALID_LOG_LEVELS:
            return value
        raise ValueError("logLevel must be DEBUG|INFO|WARNING|ERROR")
    if key == "thumbSize":
        if (
            isinstance(value, list)
            and len(value) == 2
            and all(isinstance(x, int) and not isinstance(x, bool) for x in value)
        ):
            return value
        raise ValueError("thumbSize must be [int, int]")
    expected = type(DEFAULTS[key])
    if expected is bool:
        if isinstance(value, bool):
            return value
        raise ValueError(f"{key} must be bool")
    if expected is int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"{key} must be int")
        return value
    if expected is str:
        if isinstance(value, str):
            return value
        raise ValueError(f"{key} must be str")
    if expected is list:
        if isinstance(value, list):
            return value
        raise ValueError(f"{key} must be list")
    return value


def merge(patch: dict):
    if not isinstance(patch, dict):
        raise ValueError("patch must be an object")
    current = load()
    for k, v in patch.items():
        if k not in current:
            logger.warning("unknown settings key ignored: %s", k)
            continue
        try:
            current[k] = _coerce(k, v)
        except ValueError as e:
            logger.warning("settings key %s invalid: %s", k, e)
            continue
    save(current)
    return current