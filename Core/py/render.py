import logging
import subprocess
import threading
from pathlib import Path

from . import ffmpeg as ffmpeg_mod
from . import jobs as jobs_mod
from . import temp as temp_mod

logger = logging.getLogger(__name__)

# Registry: toolDir -> callable(job) -> Path (result file path in Temp)
# Инструменты регистрируют свою функцию рендера здесь.
_RENDERERS = {}


def register_renderer(tool: str, fn):
    _RENDERERS[tool] = fn


def has_renderer(tool: str) -> bool:
    return tool in _RENDERERS


def get_renderer(tool: str):
    return _RENDERERS.get(tool)


def _parse_progress_line(line: str):
    """Parse ffmpeg -progress pipe:1 output line.
    Returns dict or None."""
    if "=" not in line:
        return None
    k, _, v = line.partition("=")
    k = k.strip()
    v = v.strip()
    if k == "out_time_ms" and v.isdigit():
        # microseconds
        return {"time_us": int(v)}
    if k == "progress":
        return {"progress": v}  # "continue" or "end"
    return None


def run_ffmpeg_with_progress(job, args, total_duration_us):
    """
    Spawn ffmpeg with -progress pipe:1, track progress, update job.
    args: list of str (без 'ffmpeg' в начале)
    total_duration_us: ожидаемая длительность вывода в микросекундах (для %)
    Returns process returncode.
    """
    ff = ffmpeg_mod.get_path()
    if not ff:
        raise RuntimeError("ffmpeg not found")

    full_args = [ff, "-nostdin", "-hide_banner", "-progress", "pipe:1", "-loglevel", "error"] + list(args)

    proc = subprocess.Popen(
        full_args,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
        encoding="utf-8",
        errors="replace",
    )
    job._proc = proc

    stderr_lines = []

    def _reader_stderr():
        if proc.stderr is None:
            return
        for line in proc.stderr:
            stderr_lines.append(line.rstrip())
            if len(stderr_lines) > 200:
                del stderr_lines[:100]

    t_err = threading.Thread(target=_reader_stderr, daemon=True)
    t_err.start()

    last_percent = -1.0
    try:
        if proc.stdout is not None:
            for line in proc.stdout:
                if job._cancelled:
                    break
                parsed = _parse_progress_line(line)
                if not parsed:
                    continue
                if "time_us" in parsed and total_duration_us > 0:
                    pct = min(99.0, (parsed["time_us"] / total_duration_us) * 100.0)
                    if pct - last_percent >= 0.5:
                        last_percent = pct
                        job.percent = round(pct, 1)
                        job.emit({"type": "progress", "percent": job.percent})
                elif parsed.get("progress") == "end":
                    job.percent = 100.0
                    job.emit({"type": "progress", "percent": 100.0})
    finally:
        proc.wait()
        t_err.join(timeout=1)
        job._proc = None

    if job._cancelled:
        try:
            proc.kill()
        except Exception:
            pass
        raise RuntimeError("cancelled")

    if proc.returncode != 0:
        err_text = "\n".join(stderr_lines[-20:]) if stderr_lines else f"exit code {proc.returncode}"
        raise RuntimeError(f"ffmpeg failed: {err_text}")

    return proc.returncode


def start_job(job, renderer_fn):
    """Запускает рендер в отдельном потоке."""
    def _run():
        with _jobs_lock:
            pass
        job.status = "running"
        job.emit({"type": "status", "status": "running"})
        try:
            result_path = renderer_fn(job)
            if job._cancelled:
                raise RuntimeError("cancelled")
            if not result_path or not Path(result_path).is_file():
                raise RuntimeError("renderer returned no file")
            job.result_path = str(result_path)
            job.result_name = Path(result_path).name
            job.status = "done"
            job.percent = 100.0
            job.emit({
                "type": "done",
                "percent": 100.0,
                "result": {
                    "name": job.result_name,
                    "url": f"/api/render/{job.tool}/{job.project_id}/result?jobId={job.id}",
                },
            })
        except Exception as e:
            if job._cancelled:
                job.status = "cancelled"
                job.emit({"type": "cancelled"})
            else:
                logger.exception("job %s failed", job.id)
                job.status = "error"
                job.error = str(e)
                job.emit({"type": "error", "message": str(e)})
        finally:
            from datetime import datetime, timezone
            job.finished_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            jobs_mod.cleanup_old_jobs()

    t = threading.Thread(target=_run, daemon=True, name=f"cw-render-{job.id[:8]}")
    t.start()


_jobs_lock = threading.Lock()