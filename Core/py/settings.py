import json
import logging
import os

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
    return json.loads(json.dumps(DEFAULTS))  # deep copy


def _save_atomic(data):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SETTINGS_FILE.with_suffix(".json.tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, SETTINGS_FILE)


def load():
    if not SETTINGS_FILE.exists():
        data = _defaults()
        _save_atomic(data)
        return data

    try:
        with SETTINGS_FILE.open("r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError("settings root is not an object")
    except Exception as e:
        logger.warning("settings.json is broken (%s); backup and reset", e)
        try:
            SETTINGS_FILE.replace(SETTINGS_FILE.with_suffix(".json.bak"))
        except OSError:
            pass
        data = _defaults()
        _save_atomic(data)
        return data

    merged = _defaults()
    for k, v in data.items():
        if k in merged:
            merged[k] = v
    return merged


def save(data):
    _save_atomic(data)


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