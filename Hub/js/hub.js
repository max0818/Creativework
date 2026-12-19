import { TOOLS, APP_VERSION } from "/Core/js/config.js";
import { api } from "/Core/js/api.js";
import { formatSize } from "/Core/js/utils.js";
import { mountFfmpegBanner, mountFfmpegBannerReactive } from "/Core/js/ffmpeg-banner.js";
import { getFfmpegStatus } from "/Core/js/ffmpeg.js";

function iconSvg(name) {
  const map = {
    image:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/>',
    music:
      '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    sparkles:
      '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    film:
      '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 9h5M2 15h5M17 9h5M17 15h5"/>',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${
    map[name] || ""
  }</svg>`;
}

export function initHub(content) {
  if (!content) return;

  // Banner container (reactively populated)
  const bannerSlot = document.createElement("div");
  content.appendChild(bannerSlot);
  mountFfmpegBannerReactive(bannerSlot);

  const toolsTitle = document.createElement("h2");
  toolsTitle.className = "hub-section-title";
  toolsTitle.textContent = "Инструменты";
  content.appendChild(toolsTitle);

  const grid = document.createElement("div");
  grid.className = "hub-grid";
  for (const tool of TOOLS) {
    const card = document.createElement("a");
    card.href = tool.path;
    card.className = "hub-tool-card";
    card.innerHTML = `
      <div class="hub-tool-icon">${iconSvg(tool.icon)}</div>
      <div class="hub-tool-title">${tool.title}</div>
      <div class="hub-tool-subtitle">${tool.subtitle}</div>
    `;
    grid.appendChild(card);
  }
  content.appendChild(grid);

  const recentTitle = document.createElement("h2");
  recentTitle.className = "hub-section-title";
  recentTitle.textContent = "Недавние проекты";
  content.appendChild(recentTitle);

  const recentEmpty = document.createElement("div");
  recentEmpty.className = "hub-recent-empty";
  recentEmpty.textContent = "Пока нет проектов. Выберите инструмент, чтобы начать.";
  content.appendChild(recentEmpty);

  const footer = document.createElement("footer");
  footer.className = "hub-footer";
  content.appendChild(footer);

  async function renderFooter() {
    let temp = { sizeBytes: 0 };
    let trash = { count: 0, sizeBytes: 0 };
    try {
      [temp, trash] = await Promise.all([
        api("/api/temp/summary"),
        api("/api/trash/summary"),
      ]);
    } catch (_) {}

    const ff = getFfmpegStatus();
    let ffText = "ffmpeg: —";
    let ffClass = "";
    if (ff) {
      if (ff.ok) {
        ffText = `ffmpeg: OK (${ff.version})`;
        ffClass = "hub-footer-ok";
      } else {
        ffText = "ffmpeg: не найден";
        ffClass = "hub-footer-error";
      }
    }

    footer.innerHTML = `
      <span>v${APP_VERSION}</span>
      <span>Temp: ${formatSize(temp.sizeBytes)}</span>
      <span>Trash: ${trash.count} (${formatSize(trash.sizeBytes)})</span>
      <span class="${ffClass}">${ffText}</span>
    `;
  }

  renderFooter();
  window.addEventListener("cw:ffmpeg-status", renderFooter);
}