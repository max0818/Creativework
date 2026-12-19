from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = ROOT / "Data"
LOGS_DIR = DATA_DIR / "logs"
PROJECTS_DIR = ROOT / "Projects"
TEMP_DIR = ROOT / "Temp"
SETTINGS_FILE = DATA_DIR / "settings.json"


def ensure_dirs():
    for d in (DATA_DIR, LOGS_DIR, PROJECTS_DIR, TEMP_DIR):
        d.mkdir(parents=True, exist_ok=True)