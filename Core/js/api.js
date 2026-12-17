export async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  if (!res.ok) {
    let body = "";
    try { body = await res.text(); } catch {}
    throw new Error(`${res.status} ${res.statusText}${body ? " — " + body.slice(0, 200) : ""}`);
  }
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

export const get = (p) => api(p);
export const post = (p, body) => api(p, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body || {}),
});
export const put = (p, body) => api(p, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body || {}),
});
export const del = (p) => api(p, { method: "DELETE" });