import { el, formatSize } from "./utils.js";
import { openModal } from "./modal.js";
import { apiPost, api } from "./api.js";
import { toastSuccess, toastError } from "./toast.js";

export async function openExportModal({ toolDir, projectId, jobId, result, defaultName }) {
  const content = el("div", { class: "export-modal" });

  const nameField = el("div", { class: "form-field" });
  nameField.appendChild(el("label", { class: "form-label", text: "Имя файла" }));
  const nameInput = el("input", {
    type: "text",
    class: "input",
    value: defaultName || "export",
  });
  nameField.appendChild(nameInput);
  nameField.appendChild(el("div", { class: "form-hint", text: "Расширение подставится автоматически, если нужно." }));
  content.appendChild(nameField);

  const info = el("div", { class: "export-info" });
  info.appendChild(el("div", { class: "export-info-row" }, [
    el("span", { class: "text-muted", text: "Файл: " }),
    el("span", { text: result.name }),
  ]));
  content.appendChild(info);

  return openModal({
    title: "Экспорт",
    content,
    size: "sm",
    actions: [
      { label: "Отмена" },
      {
        label: "Скачать",
        kind: "primary",
        onClick: async () => {
          const raw = nameInput.value.trim();
          if (!raw) {
            toastError("Введите имя файла");
            return false;
          }
          const name = ensureExt(raw, result.name);
          try {
            const res = await apiPost(`/api/export/${toolDir}/${projectId}`, {
              jobId,
              filename: name,
            });
            triggerDownload(res.url, res.filename);
            toastSuccess("Скачивание начато");
          } catch (e) {
            toastError("Ошибка экспорта: " + e.message);
          }
          return true;
        },
      },
    ],
  });
}

function ensureExt(name, referenceName) {
  if (name.includes(".")) return name;
  const refExt = (referenceName || "").split(".").pop();
  if (refExt && refExt !== referenceName) return `${name}.${refExt}`;
  return name;
}

function triggerDownload(url, filename) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 100);
}