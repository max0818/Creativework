import { api } from "./api.js";
import { initTheme, getTheme, setTheme } from "./theme.js";
import { renderSidebar } from "./sidebar.js";
import { renderBreadcrumbs } from "./breadcrumbs.js";
import { installHotkeys, registerHotkey, openHotkeysModal } from "./hotkeys.js";
import { initFfmpeg } from "./ffmpeg.js";
import { openSettingsModal } from "./settings-modal.js";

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

  installHotkeys();
  registerHotkey("ctrl+shift+?", () => openHotkeysModal(), {
    description: "Показать горячие клавиши",
  });

  window.addEventListener("cw:open-settings", () => openSettingsModal());
  window.addEventListener("cw:open-hotkeys", () => openHotkeysModal());

  api("/api/settings")
    .then((settings) => {
      if (settings && settings.theme && settings.theme !== getTheme()) {
        setTheme(settings.theme, { syncBackend: false });
      }
    })
    .catch(() => {});

  initFfmpeg();

  return { content };
}