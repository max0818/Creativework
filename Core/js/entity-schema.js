export function getDefaults(schema) {
  const params = {};
  if (!schema || !Array.isArray(schema.fields)) return params;
  for (const f of schema.fields) {
    if (f.type === "group" && Array.isArray(f.fields)) {
      params[f.key] = getDefaults({ fields: f.fields });
    } else {
      const d = f.default;
      params[f.key] = typeof d === "function" ? d() : d !== undefined ? d : null;
    }
  }
  return params;
}

export function normalizeParams(params, schema) {
  const defaults = getDefaults(schema);
  const out = { ...defaults };
  if (params && typeof params === "object") {
    for (const k of Object.keys(out)) {
      if (Object.prototype.hasOwnProperty.call(params, k)) {
        out[k] = params[k];
      }
    }
  }
  return out;
}

export function validateField(field, value) {
  if (field.required && (value === null || value === undefined || value === "")) {
    return "Обязательное поле";
  }
  if (field.type === "number" || field.type === "slider") {
    if (value === null || value === undefined) return null;
    if (typeof value !== "number" || Number.isNaN(value)) return "Должно быть число";
    if (field.min !== undefined && value < field.min) return `Минимум ${field.min}`;
    if (field.max !== undefined && value > field.max) return `Максимум ${field.max}`;
  }
  return null;
}

export function createEntity({ schema, entityType, name, params }) {
  const id = (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

  return {
    id,
    type: entityType || "item",
    name: name || "Новый элемент",
    order: 0,
    visible: true,
    locked: false,
    params: normalizeParams(params, schema),
  };
}