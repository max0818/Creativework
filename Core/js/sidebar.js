import { TOOLS } from "./config.js";
import { createThemeSwitcher } from "./theme.js";

function iconSvg(name) {
  const map = {
    hub: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
    image:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/>',
    music:
      '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    sparkles:
      '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    film:
      '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 9h5M2 15h5M17 9h5M17 15h5"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
	keyboard:
      '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
  };
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${
    map[name] || ""
  }</svg>`;
}

export function renderSidebar({ activeId = null } = {}) {
  const aside = document.createElement("aside");
  aside.className = "sidebar";

  const brand = document.createElement("a");
  brand.href = "/";
  brand.className = "sidebar-brand";
  brand.innerHTML = `<span class="sidebar-brand-mark"></span><span>Creativework</span>`;
  aside.appendChild(brand);

  const s1 = document.createElement("div");
  s1.className = "sidebar-section";
  s1.textContent = "Навигация";
  aside.appendChild(s1);

  const hubLink = document.createElement("a");
  hubLink.href = "/";
  hubLink.className = "sidebar-link" + (activeId === "hub" ? " active" : "");
  hubLink.innerHTML = `<span class="sidebar-link-icon">${iconSvg(
    "hub"
  )}</span><span>Hub</span>`;
  aside.appendChild(hubLink);

  const s2 = document.createElement("div");
  s2.className = "sidebar-section";
  s2.textContent = "Инструменты";
  aside.appendChild(s2);

  for (const tool of TOOLS) {
    const link = document.createElement("a");
    link.href = tool.path;
    link.className = "sidebar-link" + (activeId === tool.id ? " active" : "");
    link.innerHTML = `<span class="sidebar-link-icon">${iconSvg(
      tool.icon
    )}</span><span>${tool.title}</span>`;
    aside.appendChild(link);
  }

  const spacer = document.createElement("div");
  spacer.className = "sidebar-spacer";
  aside.appendChild(spacer);

  const footer = document.createElement("div");
  footer.className = "sidebar-footer";

  const hotkeysBtn = document.createElement("button");
  hotkeysBtn.type = "button";
  hotkeysBtn.className = "sidebar-link";
  hotkeysBtn.innerHTML = `<span class="sidebar-link-icon">${iconSvg(
    "keyboard"
  )}</span><span>Горячие клавиши</span>`;
  hotkeysBtn.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("cw:open-hotkeys"));
  });
  footer.appendChild(hotkeysBtn);

  const themeRow = document.createElement("div");
  themeRow.style.padding = "4px 8px 8px";
  themeRow.appendChild(createThemeSwitcher());
  footer.appendChild(themeRow);

  const settingsBtn = document.createElement("button");
  settingsBtn.type = "button";
  settingsBtn.className = "sidebar-link";
  settingsBtn.innerHTML = `<span class="sidebar-link-icon">${iconSvg(
    "settings"
  )}</span><span>Настройки</span>`;
  settingsBtn.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("cw:open-settings"));
  });
  footer.appendChild(settingsBtn);

  aside.appendChild(footer);
  return aside;
}