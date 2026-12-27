import { el } from "./utils.js";
import { validateField, normalizeParams } from "./entity-schema.js";
import { openAssetPicker } from "./asset-picker.js";

export function renderProperties(container, { schema, entity, onChange, ctx = {} }) {
  container.innerHTML = "";
  if (!schema || !entity) {
    container.appendChild(el("div", { class: "props-empty", text: "Выберите элемент" }));
    return;
  }

  // Живое состояние панели. Обновляется при каждом изменении,
  // чтобы замыкания полей видели актуальные значения соседей.
  let current = {
    ...entity,
    params: normalizeParams(entity.params, schema),
  };

  function emit() {
    if (onChange) onChange(current);
  }

  function patch(p) {
    current = { ...current, ...p };
    emit();
  }

  const form = el("div", { class: "props-form" });

  // --- Общие поля сущности ---
  const common = el("div", { class: "props-section" });

  common.appendChild(
    renderText({
      label: "Название",
      value: current.name,
      onChange: (v) => patch({ name: v }),
    })
  );

  const flagsRow = el("div", { class: "props-flags" });
  flagsRow.appendChild(
    renderCheckbox({
      label: "Видимый",
      value: current.visible !== false,
      onChange: (v) => patch({ visible: v }),
    })
  );
  flagsRow.appendChild(
    renderCheckbox({
      label: "Заблокирован",
      value: !!current.locked,
      onChange: (v) => patch({ locked: v }),
    })
  );
  common.appendChild(flagsRow);
  form.appendChild(common);

  // --- Поля params ---
  const paramsSection = el("div", { class: "props-section" });
  for (const field of schema.fields) {
    paramsSection.appendChild(
      renderField(field, current.params[field.key], (newVal) => {
        current = {
          ...current,
          params: { ...current.params, [field.key]: newVal },
        };
        emit();
      }, ctx)
    );
  }
  form.appendChild(paramsSection);

  container.appendChild(form);
}

function renderField(field, value, setValue, ctx) {
  const wrap = el("div", { class: "props-field" });
  wrap.dataset.key = field.key;

  switch (field.type) {
    case "text":
      wrap.appendChild(renderText({ label: field.label, value: value ?? "", placeholder: field.placeholder, onChange: setValue }));
      break;
    case "textarea":
      wrap.appendChild(renderTextarea({ label: field.label, value: value ?? "", onChange: setValue }));
      break;
    case "number":
      wrap.appendChild(renderNumber({ label: field.label, value, min: field.min, max: field.max, step: field.step, hint: field.hint, onChange: setValue }));
      break;
    case "slider":
      wrap.appendChild(renderSlider({ label: field.label, value, min: field.min ?? 0, max: field.max ?? 100, step: field.step ?? 1, onChange: setValue }));
      break;
    case "checkbox":
      wrap.appendChild(renderCheckbox({ label: field.label, value: !!value, onChange: setValue }));
      break;
    case "select":
      wrap.appendChild(renderSelect({ label: field.label, value, options: field.options || [], onChange: setValue }));
      break;
    case "color":
      wrap.appendChild(renderColor({ label: field.label, value: value ?? "#000000", onChange: setValue }));
      break;
    case "assetRef":
      wrap.appendChild(renderAssetRef({ field, value, onChange: setValue, ctx }));
      break;
    case "group":
      wrap.appendChild(renderGroup(field, value, setValue, ctx));
      break;
    case "custom":
      if (typeof field.render === "function") {
        field.render(wrap, value, setValue, ctx);
      } else {
        wrap.appendChild(el("div", { class: "form-hint", text: "Кастомное поле" }));
      }
      break;
    default:
      wrap.appendChild(el("div", { class: "form-hint", text: `Неизвестный тип: ${field.type}` }));
  }
  return wrap;
}

function labelEl(text, required) {
  return el("label", { class: "form-label" }, [
    text,
    required ? el("span", { class: "form-required", text: " *" }) : null,
  ]);
}

function renderText({ label, value, placeholder, onChange, required }) {
  const input = el("input", { type: "text", class: "input", value: value ?? "", placeholder: placeholder || "" });
  input.addEventListener("input", () => onChange(input.value));
  return el("div", { class: "form-field" }, [labelEl(label, required), input]);
}

function renderTextarea({ label, value, onChange }) {
  const ta = el("textarea", { class: "input", rows: "3" });
  ta.value = value ?? "";
  ta.addEventListener("input", () => onChange(ta.value));
  return el("div", { class: "form-field" }, [labelEl(label), ta]);
}

function renderNumber({ label, value, min, max, step, hint, onChange, required }) {
  const input = el("input", { type: "number", class: "input" });
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  if (step !== undefined) input.step = String(step);
  if (value !== null && value !== undefined && value !== "") input.value = String(value);

  const errEl = el("div", { class: "form-error", hidden: "hidden" });

  input.addEventListener("input", () => {
    const raw = input.value.trim();
    const v = raw === "" ? null : Number(raw);
    const err = validateField({ type: "number", min, max, required }, v);
    if (err) {
      errEl.textContent = err;
      errEl.hidden = false;
    } else {
      errEl.hidden = true;
    }
    onChange(v);
  });

  return el("div", { class: "form-field" }, [
    labelEl(label, required),
    input,
    hint ? el("div", { class: "form-hint", text: hint }) : null,
    errEl,
  ]);
}

function renderSlider({ label, value, min, max, step, onChange }) {
  const wrap = el("div", { class: "form-field" });
  wrap.appendChild(labelEl(label));
  const row = el("div", { class: "slider-row" });
  const range = el("input", { type: "range", class: "slider-range" });
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  const num = el("input", { type: "number", class: "input slider-number" });
  num.min = String(min);
  num.max = String(max);
  num.step = String(step);

  const initial = value !== null && value !== undefined ? Number(value) : min;
  range.value = String(initial);
  num.value = String(initial);

  const setFromRange = () => {
    num.value = range.value;
    onChange(Number(range.value));
  };
  const setFromNum = () => {
    let v = Number(num.value);
    if (Number.isNaN(v)) v = min;
    if (v < min) v = min;
    if (v > max) v = max;
    range.value = String(v);
    num.value = String(v);
    onChange(v);
  };
  range.addEventListener("input", setFromRange);
  num.addEventListener("change", setFromNum);

  row.appendChild(range);
  row.appendChild(num);
  wrap.appendChild(row);
  return wrap;
}

function renderCheckbox({ label, value, onChange }) {
  const input = el("input", { type: "checkbox", class: "checkbox" });
  input.checked = !!value;
  input.addEventListener("change", () => onChange(input.checked));
  return el("label", { class: "checkbox-field" }, [input, el("span", { text: label })]);
}

function renderSelect({ label, value, options, onChange }) {
  const sel = el("select", { class: "input" });
  for (const opt of options) {
    const o = typeof opt === "string" ? { value: opt, label: opt } : opt;
    sel.appendChild(el("option", { value: o.value, text: o.label }));
  }
  if (value !== null && value !== undefined) sel.value = String(value);
  sel.addEventListener("change", () => onChange(sel.value));
  return el("div", { class: "form-field" }, [labelEl(label), sel]);
}

function renderColor({ label, value, onChange }) {
  const input = el("input", { type: "color", class: "input color-input", value: value ?? "#000000" });
  const text = el("input", { type: "text", class: "input", value: value ?? "#000000" });
  input.addEventListener("input", () => {
    text.value = input.value;
    onChange(input.value);
  });
  text.addEventListener("change", () => {
    if (/^#[0-9a-fA-F]{6}$/.test(text.value)) {
      input.value = text.value;
      onChange(text.value);
    }
  });
  return el("div", { class: "form-field" }, [
    labelEl(label),
    el("div", { class: "color-row" }, [input, text]),
  ]);
}

function renderAssetRef({ field, value, onChange, ctx }) {
  const wrap = el("div", { class: "form-field" });
  wrap.appendChild(labelEl(field.label, field.required));

  const assetsStore = ctx && ctx.assetsStore;
  if (!assetsStore) {
    const box = el("div", { class: "assetref-box" });
    box.appendChild(el("div", { class: "assetref-empty", text: "Хранилище ассетов недоступно" }));
    wrap.appendChild(box);
    return wrap;
  }

  const box = el("div", { class: "assetref-box" });
  const preview = el("div", { class: "assetref-preview" });
  const nameEl = el("div", { class: "assetref-current" });
  const btnRow = el("div", { class: "assetref-actions" });

  function renderPreview() {
    preview.innerHTML = "";
    nameEl.textContent = "";
    if (!value) {
      nameEl.textContent = "Ассет не выбран";
      nameEl.classList.add("assetref-empty");
      return;
    }
    nameEl.classList.remove("assetref-empty");
    const asset = assetsStore.get(value);
    if (!asset) {
      nameEl.textContent = `Ассет не найден (${value.slice(0, 8)}…)`;
      return;
    }
    nameEl.textContent = asset.originalName || asset.fileName;
    if (asset.group === "image") {
      preview.appendChild(el("img", { src: assetsStore.fileUrl(value), alt: "" }));
    } else if (asset.group === "audio") {
      preview.appendChild(el("div", { class: "assetref-icon", text: "♪" }));
    } else if (asset.group === "video") {
      preview.appendChild(el("div", { class: "assetref-icon", text: "▶" }));
    } else {
      preview.appendChild(el("div", { class: "assetref-icon", text: "▦" }));
    }
  }

  renderPreview();
  box.appendChild(preview);
  box.appendChild(nameEl);

  const pickBtn = el("button", {
    type: "button",
    class: "btn",
    text: value ? "Заменить" : "Выбрать",
    onClick: () => {
      openAssetPicker({
        assetsStore,
        accept: field.accept || "image",
        currentId: value || null,
      }).then((picked) => {
        if (picked === DISMISS) return;
        onChange(picked); // null = очистить
        value = picked;
        pickBtn.textContent = picked ? "Заменить" : "Выбрать";
        renderPreview();
      });
    },
  });
  btnRow.appendChild(pickBtn);

  if (value) {
    btnRow.appendChild(el("button", {
      type: "button",
      class: "btn",
      text: "Очистить",
      onClick: () => {
        onChange(null);
        value = null;
        pickBtn.textContent = "Выбрать";
        renderPreview();
      },
    }));
  }

  box.appendChild(btnRow);
  wrap.appendChild(box);
  return wrap;
}

function renderGroup(field, value, setValue, ctx) {
  const wrap = el("fieldset", { class: "props-group" });
  wrap.appendChild(el("legend", { text: field.label || field.key }));
  const inner = value && typeof value === "object" ? { ...value } : {};
  for (const sub of field.fields || []) {
    wrap.appendChild(
      renderField(sub, inner[sub.key], (v) => {
        inner[sub.key] = v;
        setValue({ ...inner });
      }, ctx)
    );
  }
  return wrap;
}