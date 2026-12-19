import { api } from "./api.js";
import { initTheme, getTheme, setTheme } from "./theme.js";
import { renderSidebar } from "./sidebar.js";
import { renderBreadcrumbs } from "./breadcrumbs.js";
import { installHotkeys, registerHotkey, openHotkeysModal } from "./hotkeys.js";
import { openModal } from "./modal.js";

export function initShell({ activeId = null, breadcrumbs = [] } = {}) {
  const root = document.getElementById("app");
  if (!root) {
    console.error("#app not found");
    return { content: null };
  }

  initTheme();

  root.innerHTML = "";
  root.className = "app-shell";

  const sidebar = renderSidebar({ activeId });
  const main = document.createElement("div");
  main.className = "main";

  const header = document.createElement("header");
  header.className = "main-header";
  const crumbs = document.createElement("nav");
  crumbs.setAttribute("aria-label", "breadcrumbs");
  header.appendChild(crumbs);
  main.appendChild(header);

  const content = document.createElement("main");
  content.className = "main-content";
  content.id = "page-content";
  main.appendChild(content);

  root.appendChild(sidebar);
  root.appendChild(main);

  if (breadcrumbs && breadcrumbs.length) {
    renderBreadcrumbs(crumbs, breadcrumbs);
  }

  // Hotkeys
  installHotkeys();
  registerHotkey("ctrl+shift+?", () => openHotkeysModal(), {
    description: "Показать горячие клавиши",
  });

  // Settings event (stub for now)
  window.addEventListener("cw:open-settings", () => {
    openModal({
      title: "Настройки",
      content: "Настройки появятся на следующем этапе.",
      size: "sm",
      actions: [{ label: "Закрыть", kind: "primary" }],
    });
  });

  // Hotkeys button event
  window.addEventListener("cw:open-hotkeys", () => openHotkeysModal());

  // Sync theme with backend
  api("/api/settings")
    .then((settings) => {
      if (settings && settings.theme && settings.theme !== getTheme()) {
        setTheme(settings.theme, { syncBackend: false });
      }
    })
    .catch(() => {});

  return { content };
}