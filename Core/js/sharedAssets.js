import { get, del } from "./api.js";

export const sharedAssets = {
  async list() {
    const r = await get("/api/assets");
    return r.assets || [];
  },

  async upload(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/assets", { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()).asset;
  },

  async remove(id) {
    await del(`/api/assets/${id}`);
  },

  urlFor(asset) {
    return `/files/${asset.path}`;
  },
};