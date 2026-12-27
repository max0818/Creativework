import { el } from "./utils.js";
import { openContextMenu } from "./context-menu.js";

export function renderEntityList(container, opts) {
  const {
    entities = [],
    selectedIds = new Set(),
    onSelect,
    onReorder,
    onAction,
    getItemIcon,
    getItemSubtitle,
  } = opts;

  container.innerHTML = "";
  container.classList.add("entity-list");

  if (!entities.length) {
    container.appendChild(
      el("div", { class: "entity-list-empty", text: "Пока нет элементов" })
    );
    return;
  }

  // Сортировка по order
  const sorted = [...entities].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  let dragId = null;

  for (let i = 0; i < sorted.length; i++) {
    const entity = sorted[i];
    const isSelected = selectedIds.has(entity.id);

    const item = el("div", {
      class: "entity-item" + (isSelected ? " selected" : ""),
      draggable: "true",
      dataset: { id: entity.id },
    });

    // Иконка
    const iconBox = el("div", { class: "entity-icon" });
    if (typeof getItemIcon === "function") {
      const icon = getItemIcon(entity);
      if (icon instanceof Node) iconBox.appendChild(icon);
      else if (typeof icon === "string" && icon) iconBox.innerHTML = icon;
      else iconBox.textContent = "▦";
    } else {
      iconBox.textContent = "▦";
    }
    item.appendChild(iconBox);

    // Текст
    const info = el("div", { class: "entity-info" });
    info.appendChild(el("div", { class: "entity-name", text: entity.name || "Без имени" }));
    if (typeof getItemSubtitle === "function") {
      const sub = getItemSubtitle(entity);
      if (sub) info.appendChild(el("div", { class: "entity-subtitle", text: sub }));
    }
    item.appendChild(info);

    // Флаги (visible/locked)
    const flags = el("div", { class: "entity-flags" });
    if (entity.visible === false) {
      flags.appendChild(el("span", { class: "entity-flag entity-flag-hidden", title: "Скрыт", text: "◌" }));
    }
    if (entity.locked) {
      flags.appendChild(el("span", { class: "entity-flag entity-flag-locked", title: "Заблокирован", text: "🔒" }));
    }
    item.appendChild(flags);

    // Меню "⋮"
    const menuBtn = el("button", {
      type: "button",
      class: "entity-menu-btn",
      text: "⋮",
      onClick: (e) => {
        e.stopPropagation();
        const rect = menuBtn.getBoundingClientRect();
        showMenu(entity, rect.left, rect.bottom + 4);
      },
    });
    item.appendChild(menuBtn);

    // Клик — выбор
    item.addEventListener("click", (e) => {
      if (e.target.closest(".entity-menu-btn")) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (onSelect) onSelect(entity.id, { additive: true, toggle: e.ctrlKey || e.metaKey });
      } else {
        if (onSelect) onSelect(entity.id, { additive: false });
      }
    });

    // Контекстное меню
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      showMenu(entity, e.clientX, e.clientY);
    });

    // DnD
    item.addEventListener("dragstart", (e) => {
      dragId = entity.id;
      item.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", entity.id);
    });
    item.addEventListener("dragend", () => {
      item.classList.remove("dragging");
      dragId = null;
      container.querySelectorAll(".entity-item").forEach((n) => {
        n.classList.remove("drag-over-top", "drag-over-bottom");
      });
    });
    item.addEventListener("dragover", (e) => {
      if (!dragId || dragId === entity.id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const rect = item.getBoundingClientRect();
      const isTop = e.clientY < rect.top + rect.height / 2;
      item.classList.toggle("drag-over-top", isTop);
      item.classList.toggle("drag-over-bottom", !isTop);
    });
    item.addEventListener("dragleave", () => {
      item.classList.remove("drag-over-top", "drag-over-bottom");
    });
    item.addEventListener("drop", (e) => {
      e.preventDefault();
      if (!dragId || dragId === entity.id) return;
      const rect = item.getBoundingClientRect();
      const isTop = e.clientY < rect.top + rect.height / 2;
      item.classList.remove("drag-over-top", "drag-over-bottom");

      // Пересчитываем порядок
      const newOrder = sorted.map((n) => n.id).filter((id) => id !== dragId);
      const dragIndex = sorted.findIndex((n) => n.id === dragId);
      const targetIndex = sorted.findIndex((n) => n.id === entity.id);
      const insertAt = isTop ? targetIndex : targetIndex + 1;
      newOrder.splice(insertAt, 0, dragId);

      if (onReorder) onReorder(newOrder);
    });

    container.appendChild(item);
  }

  function showMenu(entity, x, y) {
    openContextMenu(x, y, [
      { label: "Переименовать", icon: "✎", onClick: () => onAction && onAction("rename", entity) },
      { label: "Дублировать", icon: "⎘", onClick: () => onAction && onAction("duplicate", entity) },
      {
        label: entity.visible === false ? "Показать" : "Скрыть",
        icon: entity.visible === false ? "◉" : "◌",
        onClick: () => onAction && onAction("toggle-visible", entity),
      },
      {
        label: entity.locked ? "Разблокировать" : "Заблокировать",
        icon: "🔒",
        onClick: () => onAction && onAction("toggle-locked", entity),
      },
      { separator: true },
      { label: "Удалить", icon: "🗑", danger: true, onClick: () => onAction && onAction("delete", entity) },
    ]);
  }
}