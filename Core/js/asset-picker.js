import { el, formatSize } from "./utils.js";
import { openModal, confirmModal, DISMISS } from "./modal.js";
import { toastError, toastSuccess } from "./toast.js";

export function openAssetPicker({ assetsStore, accept = "image", currentId = null } = {}) {
  const content = el("div", { class: "asset-picker" });

  const uploadRow = el("div", { class: "asset-picker-upload" });
  const fileInput = el("input", { type: "file", class: "input", multiple: "multiple" });
  if (accept) fileInput.accept = accept === "image" ? "image/*" : accept === "audio" ? "audio/*" : accept === "video" ? "video/*" : "";
  const uploadBtn = el("button", { type: "button", class: "btn btn-primary", text: "Загрузить" });
  uploadRow.appendChild(fileInput);
  uploadRow.appendChild(uploadBtn);
  content.appendChild(uploadRow);

  const list = el("div", { class: "asset-picker-list" });
  content.appendChild(list);

  function acceptMatches(asset) {
    if (!accept) return true;
    if (accept === "image") return asset.group === "image";
    if (accept === "audio") return asset.group === "audio";
    if (accept === "video") return asset.group === "video";
    return true;
  }

  function renderList() {
    list.innerHTML = "";
    const items = assetsStore.assets.filter(acceptMatches);
    if (!items.length) {
      list.appendChild(el("div", { class: "asset-picker-empty", text: "Ассетов нет. Загрузите файл." }));
      return;
    }
    for (const a of items) {
      const row = el("div", {
        class: "asset-picker-item" + (a.id === currentId ? " selected" : ""),
        dataset: { id: a.id },
      });
      const thumb = el("div", { class: "asset-picker-thumb" });
      if (a.group === "image") {
        const img = el("img", { src: assetsStore.fileUrl(a.id), alt: "" });
        thumb.appendChild(img);
      } else {
        thumb.textContent = a.group === "audio" ? "♪" : a.group === "video" ? "▶" : "▦";
      }
      row.appendChild(thumb);

      const info = el("div", { class: "asset-picker-info" });
      info.appendChild(el("div", { class: "asset-picker-name", text: a.originalName || a.fileName }));
      info.appendChild(el("div", { class: "asset-picker-meta", text: `${a.group} · ${formatSize(a.sizeBytes)}` }));
      row.appendChild(info);

      const delBtn = el("button", {
        type: "button",
        class: "btn btn-danger asset-picker-del",
        text: "Удалить",
        onClick: async (e) => {
          e.stopPropagation();
          const ok = await confirmModal({
            title: "Удалить ассет?",
            message: `«${a.originalName}» будет удалён из проекта. Слои, ссылающиеся на него, потеряют изображение.`,
            confirmText: "Удалить",
            danger: true,
          });
          if (!ok) return;
          try {
            await assetsStore.remove(a.id);
            renderList();
            toastSuccess("Ассет удалён");
          } catch (err) {
            toastError("Ошибка: " + err.message);
          }
        },
      });
      row.appendChild(delBtn);

      row.addEventListener("click", () => {
        modal.close(a.id);
      });

      list.appendChild(row);
    }
  }

  const modal = openModal({
    title: "Выбор изображения",
    content,
    size: "lg",
    actions: [
      { label: "Отмена" },
      {
        label: "Очистить",
        onClick: () => {
          modal.close(null);
          return false;
        },
      },
    ],
  });

  uploadBtn.addEventListener("click", async () => {
    const files = Array.from(fileInput.files || []);
    if (!files.length) {
      toastError("Выберите файл");
      return;
    }
    uploadBtn.disabled = true;
    uploadBtn.textContent = "Загрузка…";
    try {
      for (const f of files) {
        await assetsStore.upload(f);
      }
      fileInput.value = "";
      renderList();
      toastSuccess(`Загружено: ${files.length}`);
    } catch (e) {
      toastError("Ошибка загрузки: " + e.message);
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = "Загрузить";
    }
  });

  renderList();
  return modal;
}