import { el } from "./utils.js";
import { initShell } from "./shell.js";
import { TOOL_BY_DIR } from "./config.js";
import { ProjectStore } from "./store.js";
import { createAutosaver } from "./autosave.js";
import { createSaveIndicator } from "./save-indicator.js";
import { registerHotkey } from "./hotkeys.js";
import { openBackupsModal } from "./backups.js";
import { toastSuccess, toastError } from "./toast.js";
import { mountFfmpegBannerReactive } from "./ffmpeg-banner.js";

export async function initEditorPage() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  const toolDir = parts[0];
  const projectId = parts[1];

  const tool = TOOL_BY_DIR[toolDir];
  if (!tool || !projectId) {
    document.body.innerHTML = '<p style="padding:20px;">Неверный URL.</p>';
    return;
  }

  const store = new ProjectStore({ toolDir: tool.dir, projectId });

  let errorState = null;
  try {
    await store.load();
  } catch (e) {
    if (e.status === 410) errorState = "in_trash";
    else if (e.status === 404) errorState = "not_found";
    else errorState = "error";
  }

  const project = store.getState();
  document.title = `${project ? project.name : "Редактор"} — ${tool.title} — Creativework`;

  const crumbs = [
    { label: "Hub", href: "/" },
    { label: tool.title, href: `/${tool.dir}/` },
  ];
  if (project) crumbs.push({ label: project.name });

  const { content } = initShell({ activeId: tool.id, breadcrumbs: crumbs });
  if (!content) return;

  if (errorState === "in_trash") {
    content.appendChild(el("div", { class: "stub" }, [
      el("h1", { text: "Проект в корзине" }),
      el("p", { text: "Этот проект был удалён. Восстановите его из корзины, чтобы открыть." }),
      el("div", { style: { marginTop: "16px" } }, [
        el("a", { href: `/${tool.dir}/`, class: "btn", text: "← К списку проектов" }),
      ]),
    ]));
    return;
  }
  if (errorState === "not_found") {
    content.appendChild(el("div", { class: "stub" }, [
      el("h1", { text: "Проект не найден" }),
      el("p", { text: "Возможно, он был удалён." }),
      el("div", { style: { marginTop: "16px" } }, [
        el("a", { href: `/${tool.dir}/`, class: "btn", text: "← К списку проектов" }),
      ]),
    ]));
    return;
  }
  if (errorState) {
    content.appendChild(el("div", { class: "stub" }, [
      el("h1", { text: "Ошибка загрузки" }),
      el("p", { text: "Не удалось загрузить проект." }),
    ]));
    return;
  }

  const autosaver = createAutosaver(store);
  const indicator = createSaveIndicator(store);

  const wrap = el("div", { class: "editor-stub" });

  const bannerSlot = el("div");
  wrap.appendChild(bannerSlot);
  mountFfmpegBannerReactive(bannerSlot);

  const toolbar = el("div", { class: "editor-stub-toolbar" });
  const titleEl = el("h1", { class: "editor-stub-title", text: project.name });
  toolbar.appendChild(titleEl);
  toolbar.appendChild(indicator.el);

  const actions = el("div", { class: "editor-stub-actions" });
  actions.appendChild(el("button", {
    type: "button",
    class: "btn",
    text: "Бэкапы",
    onClick: () => openBackupsModal(store),
  }));
  actions.appendChild(el("button", {
    type: "button",
    class: "btn btn-primary",
    text: "Рендер",
    onClick: async () => {
      await store.save({ force: true }).catch(() => {});
      const { openRenderModal } = await import("./render-modal.js");
      openRenderModal({
        toolDir: store.toolDir,
        projectId: store.projectId,
        projectName: store.state.name,
      });
    },
  }));
  actions.appendChild(el("button", {
    type: "button",
    class: "btn",
    text: "Сохранить",
    onClick: async () => {
      try {
        await store.save({ force: true });
        toastSuccess("Сохранено");
      } catch (e) {
        toastError("Ошибка: " + e.message);
      }
    },
  }));
  toolbar.appendChild(actions);
  wrap.appendChild(toolbar);

  const form = el("div", { class: "card editor-stub-form" });
  const nameInput = el("input", {
    type: "text",
    class: "input",
    value: project.name,
  });
  nameInput.addEventListener("input", () => {
    const v = nameInput.value;
    store.setState({ name: v });
    titleEl.textContent = v || "Новый проект";
  });
  form.appendChild(el("label", { class: "form-field" }, [
    el("span", { class: "form-label", text: "Название проекта" }),
    nameInput,
  ]));
  wrap.appendChild(form);

  const note = el("p", { class: "text-muted", style: { marginTop: "16px" } });
  note.textContent =
    "Это заглушка редактора. Реальный редактор появится на этапе 3. Пока здесь можно проверить автосохранение: измените название, подождите ~1.5 сек — индикатор покажет «Сохранение…» → «Сохранено». Бэкапы создаются при каждом изменении содержимого (с учётом лимитов).";
  wrap.appendChild(note);

  content.appendChild(wrap);

  registerHotkey("ctrl+s", async (e) => {
    e.preventDefault();
    try {
      await store.save({ force: true });
      toastSuccess("Сохранено");
    } catch (err) {
      toastError("Ошибка: " + err.message);
    }
  }, { description: "Сохранить проект" });

  void autosaver;
}