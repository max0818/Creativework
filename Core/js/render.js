import { api, apiPost } from "./api.js";
import { ApiError } from "./api.js";

export class RenderClient {
  constructor({ toolDir, projectId }) {
    this.toolDir = toolDir;
    this.projectId = projectId;
    this.jobId = null;
    this._eventSource = null;
    this._listeners = new Set();
  }

  onEvent(cb) {
    this._listeners.add(cb);
    return () => this._listeners.delete(cb);
  }

  _emit(ev) {
    for (const cb of this._listeners) {
      try { cb(ev); } catch (e) { console.error(e); }
    }
  }

  async start() {
    if (this.jobId) throw new Error("Рендер уже запущен");
    const res = await apiPost(`/api/render/${this.toolDir}/${this.projectId}`);
    this.jobId = res.jobId;
    this._connect();
    return res.jobId;
  }

  _connect() {
    if (!this.jobId) return;
    const url = `/api/render/${this.toolDir}/${this.projectId}/events?jobId=${this.jobId}`;
    const es = new EventSource(url);
    this._eventSource = es;

    es.onmessage = (e) => {
      let data;
      try { data = JSON.parse(e.data); } catch (_) { return; }
      this._emit(data);
      if (["done", "error", "cancelled"].includes(data.type)) {
        es.close();
        this._eventSource = null;
        this.jobId = null;
      }
    };

    es.onerror = () => {
      // Could be a temporary disconnect; browser auto-reconnects
      // If job finished, close:
      if (es.readyState === EventSource.CLOSED) {
        this._eventSource = null;
      }
    };
  }

  async cancel() {
    if (!this.jobId) return false;
    try {
      const res = await apiPost(
        `/api/render/${this.toolDir}/${this.projectId}/cancel`,
        { jobId: this.jobId }
      );
      return !!res.ok;
    } catch (_) {
      return false;
    }
  }

  dispose() {
    if (this._eventSource) {
      this._eventSource.close();
      this._eventSource = null;
    }
    this.jobId = null;
  }
}