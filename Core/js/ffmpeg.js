import { api, apiPost } from "./api.js";

let currentStatus = null;
let initialized = false;

export function getFfmpegStatus() {
  return currentStatus;
}

export async function loadFfmpegStatus({ force = false } = {}) {
  try {
    const data = force
      ? await apiPost("/api/ffmpeg/recheck")
      : await api("/api/ffmpeg/status");
    currentStatus = data;
    window.dispatchEvent(new CustomEvent("cw:ffmpeg-status", { detail: data }));
    return data;
  } catch (e) {
    currentStatus = { ok: false, error: e.message, path: null, version: null, foundIn: null };
    window.dispatchEvent(new CustomEvent("cw:ffmpeg-status", { detail: currentStatus }));
    return currentStatus;
  }
}

export async function initFfmpeg() {
  if (initialized) return currentStatus;
  initialized = true;
  return loadFfmpegStatus();
}