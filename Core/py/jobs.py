import logging
import queue
import threading
import uuid
from datetime import datetime, timezone

from . import ffmpeg as ffmpeg_mod
from . import settings as settings_mod
from . import temp as temp_mod

logger = logging.getLogger(__name__)

_lock = threading.RLock()
_jobs = {}  # jobId -> Job
_semaphores = {}  # tool -> Semaphore? проще общий на все


class Job:
    def __init__(self, job_id, tool, project_id):
        self.id = job_id
        self.tool = tool
        self.project_id = project_id
        self.created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        self.finished_at = None
        self.status = "pending"  # pending|running|done|error|cancelled
        self.percent = 0.0
        self.stage = ""
        self.message = ""
        self.result_path = None  # финальный файл (в Temp)
        self.result_name = None  # basename
        self.error = None
        self._subscribers = []
        self._cancelled = False
        self._proc = None

    def emit(self, event):
        for q in list(self._subscribers):
            try:
                q.put(event)
            except Exception:
                pass

    def subscribe(self):
        q = queue.Queue()
        self._subscribers.append(q)
        return q

    def unsubscribe(self, q):
        try:
            self._subscribers.remove(q)
        except ValueError:
            pass

    def to_dict(self):
        return {
            "id": self.id,
            "tool": self.tool,
            "projectId": self.project_id,
            "status": self.status,
            "percent": self.percent,
            "stage": self.stage,
            "message": self.message,
            "createdAt": self.created_at,
            "finishedAt": self.finished_at,
            "error": self.error,
        }


def create_job(tool, project_id):
    job_id = str(uuid.uuid4())
    job = Job(job_id, tool, project_id)
    with _lock:
        _jobs[job_id] = job
    return job


def get_job(job_id):
    with _lock:
        return _jobs.get(job_id)


def get_active_for_project(tool, project_id):
    with _lock:
        for j in _jobs.values():
            if (
                j.tool == tool
                and j.project_id == project_id
                and j.status in ("pending", "running")
            ):
                return j
    return None


def cancel_job(job_id):
    job = get_job(job_id)
    if not job:
        return False
    if job.status in ("done", "error", "cancelled"):
        return False
    job._cancelled = True
    proc = job._proc
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
        except Exception:
            pass
    return True


def count_running():
    with _lock:
        return sum(1 for j in _jobs.values() if j.status == "running")


def cleanup_old_jobs(max_age_hours=6):
    """Remove finished jobs older than N hours from memory."""
    from datetime import timedelta

    cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)
    with _lock:
        to_del = []
        for jid, j in _jobs.items():
            if j.status not in ("done", "error", "cancelled"):
                continue
            try:
                finished = datetime.fromisoformat(j.finished_at)
                if finished < cutoff:
                    to_del.append(jid)
            except Exception:
                pass
        for jid in to_del:
            _jobs.pop(jid, None)