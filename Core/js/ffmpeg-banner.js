import { el } from "./utils.js";
import { getFfmpegStatus, loadFfmpegStatus } from "./ffmpeg.js";

export function mountFfmpegBanner(container) {
  const status = getFfmpegStatus();
  if (!status || status.ok) return null;

  const banner = el("div", { class: "banner banner-warning" });
  banner.innerHTML = `
    <div class="banner-icon">⚠</div>
    <div class="banner-content">
      <div class="banner-title">ffmpeg не найден</div>
      <div class="banner-text">
        Инструменты рендеринга недоступны. Положите <code>ffmpeg.exe</code> в корень набора
        или в <code>Data/bin/</code>, либо укажите путь в настройках.
      </div>
    </div>
  `;

  const actions = el("div", { class: "banner-actions" });
  actions.appendChild(el("button", {
    type: "button",
    class: "btn",
    text: "Проверить снова",
    onClick: async () => {
      const newStatus = await loadFfmpegStatus({ force: true });
      if (newStatus && newStatus.ok) banner.remove();
    },
  }));
  banner.appendChild(actions);

  container.appendChild(banner);
  return banner;
}

export function mountFfmpegBannerReactive(container) {
  const banner = mountFfmpegBanner(container);
  const listener = (e) => {
    if (e.detail && e.detail.ok && banner) {
      banner.remove();
    } else if (e.detail && !e.detail.ok && !banner) {
      mountFfmpegBanner(container);
    }
  };
  window.addEventListener("cw:ffmpeg-status", listener);
  return () => window.removeEventListener("cw:ffmpeg-status", listener);
}