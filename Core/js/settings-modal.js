import { api, apiPatch } from "./api.js";
import { el } from "./utils.js";
import { openModal } from "./modal.js";
import { toastSuccess, toastError } from "./toast.js";
import { setTheme, getTheme } from "./theme.js";
import { loadFfmpegStatus, getFfmpegStatus } from "./ffmpeg.js";

export async function openSettingsModal() {
  let settings;
  try {
    settings = await api("/api/settings");
  } catch (e) {
    toastError("Не удалось загрузить настройки: " + e.message);
    return;
  }

  const content = el("div", { class: "settings-form" });

  // --- ffmpeg path ---
  const ffmpegField = el("div", { class: "form-field" });
  ffmpegField.appendChild(el("label", { class: "form-label", text: "Путь к ffmpeg.exe" }));
  const ffmpegRow = el("div", { class: "settings-row" });
  const ffmpegInput = el("input", {
    type: "text",
    class: "input",
    value: settings.ffmpegPath || "",
    placeholder: "Пусто — искать автоматически (корень, Data/bin, PATH)",
  });
  ffmpegRow.appendChild(ffmpegInput);
  ffmpegRow.appendChild(el("button", {
    type: "button",
    class: "btn",
    text: "Проверить",
    onClick: async () => {
      await saveField("ffmpegPath", ffmpegInput.value.trim());
      const st = await loadFfmpegStatus({ force: true });
      renderFfmpegStatus(st);
    },
  }));
  ffmpegField.appendChild(ffmpegRow);

  const ffmpegStatusEl = el("div", { class: "settings-status" });
  ffmpegField.appendChild(ffmpegStatusEl);

  function renderFfmpegStatus(st) {
    ffmpegStatusEl.innerHTML = "";
    if (!st) return;
    if (st.ok) {
      ffmpegStatusEl.className = "settings-status settings-status-ok";
      ffmpegStatusEl.textContent = `✓ Найден: ${st.version} (${st.foundIn})`;
    } else if (st.path) {
      ffmpegStatusEl.className = "settings-status settings-status-error";
      ffmpegStatusEl.textContent = `✕ Не запускается: ${st.error || "ошибка"}`;
    } else {
      ffmpegStatusEl.className = "settings-status settings-status-error";
      ffmpegStatusEl.textContent = "✕ Не найден";
    }
  }
  content.appendChild(ffmpegField);

  // --- temp / trash ---
  function numberField(key, label, hint) {
    const f = el("div", { class: "form-field" });
    f.appendChild(el("label", { class: "form-label", text: label }));
    const inp = el("input", {
      type: "number",
      class: "input",
      min: "0",
      max: "3650",
      value: String(settings[key] ?? 0),
    });
    inp.addEventListener("change", () => {
      const v = parseInt(inp.value, 10);
      if (Number.isFinite(v) && v >= 0) {
        saveField(key, v);
      }
    });
    f.appendChild(inp);
    if (hint) f.appendChild(el("div", { class: "form-hint", text: hint }));
    return f;
  }

  content.appendChild(numberField("tempAutoCleanDays", "Автоочистка Temp (дней)", "0 — отключено"));
  content.appendChild(numberField("trashAutoCleanDays", "Автоочистка корзины (дней)", "0 — отключено"));
  content.appendChild(numberField("backupsMaxCount", "Бэкапов на проект (шт)", "По умолчанию для новых проектов"));
  content.appendChild(numberField("backupsMaxAgeDays", "Макс. возраст бэкапа (дней)", "По умолчанию для новых проектов"));

  // --- log level ---
  const logField = el("div", { class: "form-field" });
  logField.appendChild(el("label", { class: "form-label", text: "Уровень логов" }));
  const logSelect = el("select", { class: "input" });
  for (const lvl of ["DEBUG", "INFO", "WARNING", "ERROR"]) {
    logSelect.appendChild(el("option", { value: lvl, text: lvl }));
  }
  logSelect.value = settings.logLevel || "INFO";
  logSelect.addEventListener("change", () => saveField("logLevel", logSelect.value));
  logField.appendChild(logSelect);
  content.appendChild(logField);

  async function saveField(key, value) {
    try {
      const updated = await apiPatch("/api/settings", { [key]: value });
      Object.assign(settings, updated);
      if (key === "theme") setTheme(value, { syncBackend: false });
    } catch (e) {
      toastError("Не удалось сохранить: " + e.message);
    }
  }

  openModal({
    title: "Настройки",
    content,
    size: "md",
    actions: [
      { label: "Закрыть", kind: "primary" },
    ],
  });

  // Initial ffmpeg status
  const st = getFfmpegStatus() || (await loadFfmpegStatus());
  renderFfmpegStatus(st);
}