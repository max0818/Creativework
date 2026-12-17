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