import { api } from "./utils.js";
import { initTheme, getTheme, setTheme } from "./theme.js";
import { renderSidebar } from "./sidebar.js";
import { renderBreadcrumbs } from "./breadcrumbs.js";

export function initShell({ activeId = null, breadcrumbs = [] } = {}) {
  const root = document.getElementById("app");
  if (!root) {
    console.error("#app not found");
    return { content: null };
  }

  // 1. Apply cached theme immediately (no async wait)
  initTheme();

  // 2. Build layout synchronously
  root.innerHTML = "";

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

  // 3. Sync theme with backend settings in background
  api("/api/settings")
    .then((settings) => {
      if (settings && settings.theme && settings.theme !== getTheme()) {
        setTheme(settings.theme, { syncBackend: false });
      }
    })
    .catch(() => {});

  // 4. Settings event (stub for now)
  window.addEventListener("cw:open-settings", () => {
    // Placeholder; will be replaced with real modal in stage 2
    // eslint-disable-next-line no-alert
    alert("Настройки появятся на этапе 2");
  });

  return { content };
}