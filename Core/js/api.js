const DEFAULT_HEADERS = { "Content-Type": "application/json" };

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api(path, opts = {}) {
  const { method = "GET", body, headers = {}, signal, raw = false } = opts;
  const init = { method, headers: { ...DEFAULT_HEADERS, ...headers }, signal };
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(path, init);
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError("Сервер недоступен", { code: "network_error" });
  }

  if (raw) return res;

  let data = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try {
      data = await res.json();
    } catch (_) {}
  } else {
    try {
      const text = await res.text();
      data = text ? { message: text } : null;
    } catch (_) {}
  }

  if (!res.ok) {
    const code = (data && data.error) || `http_${res.status}`;
    const message = (data && data.message) || `HTTP ${res.status}`;
    throw new ApiError(message, {
      status: res.status,
      code,
      details: data && data.details,
    });
  }
  return data;
}

export const apiGet = (p, o) => api(p, { ...o, method: "GET" });
export const apiPost = (p, body, o) => api(p, { ...o, method: "POST", body });
export const apiPut = (p, body, o) => api(p, { ...o, method: "PUT", body });
export const apiPatch = (p, body, o) => api(p, { ...o, method: "PATCH", body });
export const apiDelete = (p, o) => api(p, { ...o, method: "DELETE" });