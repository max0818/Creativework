import { el } from "./utils.js";

let container = null;

function ensureContainer() {
  if (container) return container;
  container = document.createElement("div");
  container.className = "toast-container";
  container.setAttribute("aria-live", "polite");
  document.body.appendChild(container);
  return container;
}

const ICONS = { info: "ℹ", success: "✓", warning: "⚠", error: "✕" };

export function toast(message, { type = "info", duration } = {}) {
  const c = ensureContainer();
  const node = el("div", { class: `toast toast-${type}`, role: "status" }, [
    el("span", { class: "toast-icon", text: ICONS[type] || ICONS.info }),
    el("span", { class: "toast-message", text: message }),
    el("button", {
      class: "toast-close",
      type: "button",
      "aria-label": "Закрыть",
      text: "×",
      onClick: () => dismiss(),
    }),
  ]);
  c.appendChild(node);
  requestAnimationFrame(() => node.classList.add("toast-visible"));

  const ms = duration ?? (type === "error" ? 8000 : 4000);
  let timer = ms > 0 ? setTimeout(dismiss, ms) : null;
  let dismissed = false;

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    if (timer) clearTimeout(timer);
    node.classList.remove("toast-visible");
    node.classList.add("toast-leaving");
    setTimeout(() => node.remove(), 180);
  }

  return { dismiss };
}

export const toastSuccess = (m, o) => toast(m, { ...o, type: "success" });
export const toastError = (m, o) => toast(m, { ...o, type: "error" });
export const toastWarning = (m, o) => toast(m, { ...o, type: "warning" });
export const toastInfo = (m, o) => toast(m, { ...o, type: "info" });