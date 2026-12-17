from pathlib import Path
import json

ROOT = Path(__file__).parent.resolve()
DATA_DIR = ROOT / "Data"
PROJECTS_DIR = ROOT / "Projects"
TEMP_DIR = ROOT / "Temp"
TOOLS_DIR = ROOT / "Tools"
HUB_DIR = ROOT / "Hub"
CORE_DIR = ROOT / "Core"
FFMPEG_PATH = CORE_DIR / "bin" / "ffmpeg.exe"

SETTINGS_FILE = DATA_DIR / "settings.json"
ASSETS_FILE = DATA_DIR / "assets.json"
ASSETS_DIR = DATA_DIR / "assets"

MAX_CONTENT_LENGTH = 2 * 1024 * 1024 * 1024  # 2 GB

DEFAULT_SETTINGS = {
    "theme": "dark",
    "ffmpeg_timeout": 600,
    "thumbnail_size": 256,
    "project_id_len": 8,
}

def ensure_dirs():
    for d in [DATA_DIR, PROJECTS_DIR, TEMP_DIR, TOOLS_DIR, ASSETS_DIR]:
        d.mkdir(parents=True, exist_ok=True)

def get_settings():
    if not SETTINGS_FILE.exists():
        SETTINGS_FILE.write_text(
            json.dumps(DEFAULT_SETTINGS, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        return dict(DEFAULT_SETTINGS)
    try:
        return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return dict(DEFAULT_SETTINGS)

# ── ffmpeg operations ─────────────────────────
# Каждая функция получает params (dict, пути уже абсолютные) и возвращает
# список аргументов ffmpeg (без самого бинаря).

def _op_convert(p):
    extra = p.get("args") or []
    return [*extra, "-i", p["input"], p["output"]]


def _op_cut(p):
    return [
        "-ss", str(p.get("start", 0)),
        "-i", p["input"],
        "-t", str(p["duration"]),
        "-c", "copy",
        p["output"],
    ]


def _op_extract_audio(p):
    codec = p.get("codec", "libmp3lame")
    return ["-i", p["input"], "-vn", "-acodec", codec, p["output"]]


def _op_thumbnail(p):
    t = p.get("time", 0)
    size = p.get("size", 256)
    return [
        "-ss", str(t),
        "-i", p["input"],
        "-vframes", "1",
        "-vf", f"scale={size}:-1",
        p["output"],
    ]


def _op_scale_image(p):
    w = p["width"]
    h = p.get("height", -1)
    return ["-i", p["input"], "-vf", f"scale={w}:{h}", p["output"]]


def _op_concat(p):
    inputs = p.get("inputs") or []
    if not inputs:
        raise ValueError("inputs пуст")
    args = []
    for i in inputs:
        args.extend(["-i", i])
    n = len(inputs)
    filt = "".join(f"[{i}:v][{i}:a]" for i in range(n)) + f"concat=n={n}:v=1:a=1[outv][outa]"
    args.extend(["-filter_complex", filt, "-map", "[outv]", "-map", "[outa]", p["output"]])
    return args


FFMPEG_OPS = {
    "convert": _op_convert,
    "cut": _op_cut,
    "extract_audio": _op_extract_audio,
    "thumbnail": _op_thumbnail,
    "scale_image": _op_scale_image,
    "concat": _op_concat,
}