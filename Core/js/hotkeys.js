import { el } from "./utils.js";
import { openModal } from "./modal.js";

const registry = new Map();

function normalize(combo) {
  const parts = combo
    .toLowerCase()
    .split("+")
    .map((s) => s.trim())
    .filter(Boolean);
  const mods = { ctrl: false, alt: false, shift: false, meta: false };
  let key = "";
  for (const p of parts) {
    if (p === "ctrl" || p === "control") mods.ctrl = true;
    else if (p === "alt") mods.alt = true;
    else if (p === "shift") mods.shift = true;
    else if (p === "meta" || p === "cmd") mods.meta = true;
    else key = p;
  }
  return { mods, key };
}

function comboId(mods, key) {
  const out = [];
  if (mods.ctrl) out.push("Ctrl");
  if (mods.alt) out.push("Alt");
  if (mods.shift) out.push("Shift");
  if (mods.meta) out.push("Meta");
  out.push(key);
  return out.join("+");
}

export function registerHotkey(combo, handler, { description = "" } = {}) {
  const { mods, key } = normalize(combo);
  const id = comboId(mods, key);
  if (registry.has(id)) console.warn("Hotkey overridden:", id);
  registry.set(id, { combo: id, handler, description });
  return () => registry.delete(id);
}

export function clearHotkeys() {
  registry.clear();
}

export function getHotkeys() {
  return Array.from(registry.values());
}

let installed = false;

export function installHotkeys() {
  if (installed) return;
  installed = true;
  document.addEventListener("keydown", (e) => {
    const target = e.target;
    const isEditable =
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    const mods = {
      ctrl: e.ctrlKey || e.metaKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: false,
    };
    const key = e.key === " " ? "space" : e.key.toLowerCase();
    const id = comboId(mods, key);
    const entry = registry.get(id);
    if (!entry) return;

    if (isEditable && !mods.ctrl && !mods.alt) return;

    e.preventDefault();
    entry.handler(e);
  });
}

export function openHotkeysModal() {
  const list = getHotkeys().sort((a, b) => a.combo.localeCompare(b.combo));
  const content = el("div", { class: "hotkeys-list" });
  if (!list.length) {
    content.appendChild(
      el("p", { class: "text-muted", text: "Горячие клавиши не зарегистрированы." })
    );
  } else {
    const table = el("table", { class: "hotkeys-table" });
    for (const h of list) {
      table.appendChild(
        el("tr", {}, [
          el("td", {}, [el("kbd", { class: "kbd", text: h.combo })]),
          el("td", { text: h.description || "—" }),
        ])
      );
    }
    content.appendChild(table);
  }
  return openModal({
    title: "Горячие клавиши",
    content,
    size: "md",
    actions: [{ label: "Закрыть", kind: "primary" }],
  });
}