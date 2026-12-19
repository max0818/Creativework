import { api } from "./api.js";

export class ProjectStore {
  constructor({ toolDir, projectId }) {
    this.toolDir = toolDir;
    this.projectId = projectId;
    this.state = null;
    this.dirty = false;
    this.status = "saved";
    this._stateListeners = new Set();
    this._statusListeners = new Set();
    this._saving = null;
  }

  async load() {
    const data = await api(`/api/projects/${this.toolDir}/${this.projectId}`);
    this.state = data;
    this.dirty = false;
    this._setStatus("saved");
    this._notifyState();
    return this.state;
  }

  getState() {
    return this.state;
  }

  subscribe(cb) {
    this._stateListeners.add(cb);
    return () => this._stateListeners.delete(cb);
  }

  onStatus(cb) {
    this._statusListeners.add(cb);
    cb(this.status);
    return () => this._statusListeners.delete(cb);
  }

  _setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    for (const cb of this._statusListeners) {
      try { cb(s); } catch (e) { console.error(e); }
    }
  }

  _notifyState() {
    for (const cb of this._stateListeners) {
      try { cb(this.state); } catch (e) { console.error(e); }
    }
  }

  setState(patch) {
    if (typeof patch === "function") patch = patch(this.state);
    if (!patch || typeof patch !== "object") return;
    this.state = { ...this.state, ...patch };
    this.dirty = true;
    this._setStatus("dirty");
    this._notifyState();
  }

  replaceState(newState) {
    this.state = newState;
    this.dirty = false;
    this._setStatus("saved");
    this._notifyState();
  }

  async save({ force = false } = {}) {
    if (!this.state) return null;
    if (!this.dirty && !force) return this.state;
    if (this._saving) return this._saving;

    this._setStatus("saving");
    const payload = this.state;

    this._saving = (async () => {
      try {
        const updated = await api(
          `/api/projects/${this.toolDir}/${this.projectId}`,
          { method: "PUT", body: payload }
        );
        if (this.state === payload) {
          this.dirty = false;
          this.state = updated;
          this._setStatus("saved");
        } else {
          this._setStatus("dirty");
        }
        this._notifyState();
        return updated;
      } catch (e) {
        this._setStatus("error");
        throw e;
      } finally {
        this._saving = null;
      }
    })();

    return this._saving;
  }
}