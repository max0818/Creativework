import { el } from "./utils.js";

const LABELS = {
  saved: "Сохранено",
  saving: "Сохранение…",
  dirty: "Не сохранено",
  error: "Ошибка сохранения",
};

export function createSaveIndicator(store) {
  const node = el("span", { class: "save-indicator" });
  const text = el("span", { class: "save-indicator-text" });
  node.appendChild(text);

  function update(status) {
    node.dataset.status = status;
    text.textContent = LABELS[status] || status;
    node.classList.remove(
      "save-indicator-saved",
      "save-indicator-saving",
      "save-indicator-dirty",
      "save-indicator-error"
    );
    node.classList.add(`save-indicator-${status}`);
  }

  const unsub = store.onStatus(update);
  update(store.status);

  return { el: node, dispose: unsub };
}