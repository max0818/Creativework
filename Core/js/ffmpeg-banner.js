import { el } from "./utils.js";
import { getFfmpegStatus, loadFfmpegStatus } from "./ffmpeg.js";

export function mountFfmpegBanner(container) {
  const existing = container.querySelector(".banner-ffmpeg");
  if (existing) return existing;

  const status = getFfmpegStatus();
  if (!status || status.ok) return null;

  const banner = el("div", { class: "banner banner-warning banner-ffmpeg" });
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
  const btn = el("button", {
    type: "button",
    class: "btn",
    text: "Проверить снова",
    onClick: async () => {
      btn.disabled = true;
      btn.textContent = "Проверка…";
      const newStatus = await loadFfmpegStatus({ force: true });
      if (newStatus && newStatus.ok) {
        banner.remove();
      } else {
        btn.disabled = false;
        btn.textContent = "Проверить снова";
      }
    },
  });
  actions.appendChild(btn);
  banner.appendChild(actions);

  container.appendChild(banner);
  return banner;
}

export function mountFfmpegBannerReactive(container) {
  let banner = mountFfmpegBanner(container);

  const listener = (e) => {
    const ok = e.detail && e.detail.ok;
    if (ok) {
      if (banner) {
        banner.remove();
        banner = null;
      }
      container.querySelectorAll(".banner-ffmpeg").forEach((n) => n.remove());
    } else {
      if (!banner || !banner.isConnected) {
        banner = mountFfmpegBanner(container);
      }
    }
  };

  window.addEventListener("cw:ffmpeg-status", listener);
  return () => window.removeEventListener("cw:ffmpeg-status", listener);
}