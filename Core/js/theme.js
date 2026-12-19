import { api } from "./utils.js";

const LS_KEY = "cw-theme";
const MODES = ["auto", "light", "dark"];

let current = "auto";

function readCache() {
  try {
    const v = localStorage.getItem(LS_KEY);
    if (MODES.includes(v)) return v;
  } catch (_) {}
  return "auto";
}

function writeCache(v) {
  try {
    localStorage.setItem(LS_KEY, v);
  } catch (_) {}
}

function applyAttr() {
  let effective = current;
  if (current === "auto") {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    effective = prefersDark ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-theme", effective);
}

function updateSwitchers() {
  document.querySelectorAll("[data-theme-switcher]").forEach((sw) => {
    sw.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === current);
    });
  });
}

export function getTheme() {
  return current;
}

export function setTheme(mode, { syncBackend = true } = {}) {
  if (!MODES.includes(mode)) mode = "auto";
  current = mode;
  writeCache(mode);
  applyAttr();
  updateSwitchers();
  if (syncBackend) {
    api("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ theme: mode }),
    }).catch(() => {});
  }
  return current;
}

export function initTheme(initial) {
  current = MODES.includes(initial) ? initial : readCache();
  applyAttr();
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      if (current === "auto") applyAttr();
    });
}

export function createThemeSwitcher() {
  const wrap = document.createElement("div");
  wrap.className = "theme-switcher";
  wrap.setAttribute("data-theme-switcher", "");
  const labels = { auto: "Авто", light: "Светлая", dark: "Тёмная" };
  for (const mode of MODES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.mode = mode;
    btn.textContent = labels[mode];
    btn.classList.toggle("active", mode === current);
    btn.addEventListener("click", () => setTheme(mode));
    wrap.appendChild(btn);
  }
  return wrap;
}