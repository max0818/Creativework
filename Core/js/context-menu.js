import { el } from "./utils.js";

let openMenu = null;

export function openContextMenu(x, y, items) {
  closeContextMenu();

  const menu = el("div", { class: "context-menu" });
  for (const item of items) {
    if (item.separator) {
      menu.appendChild(el("div", { class: "context-menu-sep" }));
      continue;
    }
    const btn = el("button", {
      type: "button",
      class: "context-menu-item" + (item.danger ? " danger" : ""),
      onClick: () => {
        closeContextMenu();
        if (item.onClick) item.onClick();
      },
    });
    if (item.icon) {
      btn.innerHTML = `<span style="width:16px;display:inline-block;text-align:center;">${item.icon}</span><span>${item.label}</span>`;
    } else {
      btn.textContent = item.label;
    }
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);

  const rect = menu.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  menu.style.left = Math.min(x, vw - rect.width - 8) + "px";
  menu.style.top = Math.min(y, vh - rect.height - 8) + "px";

  openMenu = menu;

  setTimeout(() => {
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
  }, 0);
}

export function closeContextMenu() {
  if (!openMenu) return;
  openMenu.remove();
  openMenu = null;
  document.removeEventListener("mousedown", onDocMouseDown);
  document.removeEventListener("keydown", onKeyDown);
}

function onDocMouseDown(e) {
  if (openMenu && !openMenu.contains(e.target)) closeContextMenu();
}

function onKeyDown(e) {
  if (e.key === "Escape") closeContextMenu();
}