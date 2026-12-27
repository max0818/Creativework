import { api, apiPost, apiDelete } from "./api.js";

export class AssetsStore {
  constructor({ toolDir, projectId }) {
    this.toolDir = toolDir;
    this.projectId = projectId;
    this.assets = [];
    this._listeners = new Set();
  }

  subscribe(cb) {
    this._listeners.add(cb);
    return () => this._listeners.delete(cb);
  }

  _emit() {
    for (const cb of this._listeners) {
      try { cb(this.assets); } catch (e) { console.error(e); }
    }
  }

  async load() {
    const data = await api(`/api/projects/${this.toolDir}/${this.projectId}/assets`);
    this.assets = Array.isArray(data) ? data : [];
    this._emit();
    return this.assets;
  }

  get(id) {
    return this.assets.find((a) => a.id === id) || null;
  }

  fileUrl(id) {
    return `/api/projects/${this.toolDir}/${this.projectId}/assets/${id}/file`;
  }

  downloadUrl(id) {
    return `/api/projects/${this.toolDir}/${this.projectId}/assets/${id}/file?download=1`;
  }

  async upload(file) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`/api/projects/${this.toolDir}/${this.projectId}/assets`, {
      method: "POST",
      body: form,
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const msg = (data && data.message) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    this.assets.push(data);
    this._emit();
    return data;
  }

  async remove(id) {
    await apiDelete(`/api/projects/${this.toolDir}/${this.projectId}/assets/${id}`);
    this.assets = this.assets.filter((a) => a.id !== id);
    this._emit();
  }
}