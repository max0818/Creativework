import { api, apiPost, apiDelete } from "./api.js";
import { el, formatDate, formatSize, debounce } from "./utils.js";
import { initShell } from "./shell.js";
import { openModal, confirmModal, promptModal } from "./modal.js";
import { toastError, toastSuccess } from "./toast.js";
import { openContextMenu } from "./context-menu.js";
import { TOOL_BY_DIR } from "./config.js";
import { mountFfmpegBannerReactive } from "./ffmpeg-banner.js";

const SORT_OPTIONS = [
  { id: "updated_desc", label: "Недавние", fn: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "") },
  { id: "updated_asc", label: "Старые", fn: (a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || "") },
  { id: "name_asc", label: "По имени (А→Я)", fn: (a, b) => (a.name || "").localeCompare(b.name || "", "ru") },
  { id: "name_desc", label: "По имени (Я→А)", fn: (a, b) => (b.name || "").localeCompare(a.name || "", "ru") },
];

const state = {
  tool: null,
  projects: [],
  search: "",
  sortId: "updated_desc",
  trashCount: 0,
};

function detectToolDir() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] || null;
}

export async function initProjectsPage() {
  const toolDir = detectToolDir();
  const tool = TOOL_BY_DIR[toolDir];
  if (!tool) {
    console.error("Unknown tool:", toolDir);
    return;
  }
  state.tool = tool;

  document.title = `${tool.title} — Creativework`;

  const { content } = initShell({
    activeId: tool.id,
    breadcrumbs: [{ label: "Hub", href: "/" }, { label: tool.title }],
  });
  if (!content) return;

  content.innerHTML = "";
  content.classList.add("projects-page");

  // ffmpeg banner (reactively)
  const bannerSlot = el("div");
  content.appendChild(bannerSlot);
  mountFfmpegBannerReactive(bannerSlot);

  // Header
  const header = el("div", { class: "projects-header" });
  header.appendChild(el("h1", { class: "projects-title", text: `Проекты ${tool.title}` }));

  const actions = el("div", { class: "projects-actions" });
  actions.appendChild(el("button", {
    type: "button",
    id: "trash-btn",
    class: "btn",
    text: "Корзина",
    onClick: () => openTrashModal(),
  }));
  actions.appendChild(el("button", {
    type: "button",
    class: "btn btn-primary",
    text: "+ Новый проект",
    onClick: () => createNewProject(),
  }));
  header.appendChild(actions);
  content.appendChild(header);

  // Toolbar
  const toolbar = el("div", { class: "projects-toolbar" });
  toolbar.appendChild(el("input", {
    type: "search",
    class: "input projects-search",
    placeholder: "Поиск по имени…",
    onInput: debounce((e) => {
      state.search = e.target.value;
      renderGrid();
    }, 150),
  }));

  const sort = el("select", { class: "projects-sort" });
  for (const opt of SORT_OPTIONS) {
    sort.appendChild(el("option", { value: opt.id, text: opt.label }));
  }
  sort.value = state.sortId;
  sort.addEventListener("change", () => {
    state.sortId = sort.value;
    renderGrid();
  });
  toolbar.appendChild(sort);
  content.appendChild(toolbar);

  // Grid
  content.appendChild(el("div", { id: "projects-grid", class: "projects-grid" }));

  await refreshAll();
  renderGrid();
}

async function refreshAll() {
  try {
    const [projects, trash] = await Promise.all([
      api(`/api/projects/${state.tool.dir}`),
      api(`/api/projects/${state.tool.dir}/trash`),
    ]);
    state.projects = projects;
    state.trashCount = trash.length;
    updateTrashButton();
  } catch (e) {
    toastError("Ошибка загрузки: " + e.message);
  }
}

async function refreshProjects() {
  try {
    state.projects = await api(`/api/projects/${state.tool.dir}`);
    renderGrid();
  } catch (e) {
    toastError("Ошибка загрузки: " + e.message);
  }
}

function updateTrashButton() {
  const btn = document.getElementById("trash-btn");
  if (btn) btn.textContent = `Корзина (${state.trashCount})`;
}

function renderGrid() {
  const grid = document.getElementById("projects-grid");
  if (!grid) return;
  grid.innerHTML = "";

  const q = state.search.toLowerCase().trim();
  const filtered = state.projects.filter((p) =>
    !q || (p.name || "").toLowerCase().includes(q)
  );

  const sorter = SORT_OPTIONS.find((o) => o.id === state.sortId);
  if (sorter) filtered.sort(sorter.fn);

  if (!filtered.length) {
    const empty = el("div", { class: "projects-empty" });
    if (!state.projects.length) {
      empty.innerHTML = `<h3>Пока нет проектов</h3><p>Нажмите «+ Новый проект», чтобы начать.</p>`;
    } else {
      empty.innerHTML = `<h3>Ничего не найдено</h3><p>Попробуйте изменить поисковый запрос.</p>`;
    }
    grid.appendChild(empty);
    return;
  }

  for (const project of filtered) {
    grid.appendChild(renderCard(project));
  }
}

function renderCard(project) {
  const card = el("div", {
    class: "project-card",
    dataset: { id: project.id },
    onClick: (e) => {
      if (e.target.closest(".project-card-menu")) return;
      openProject(project);
    },
    onContextmenu: (e) => {
      e.preventDefault();
      showCardMenu(project, e.clientX, e.clientY);
    },
  });

  card.appendChild(el("div", { class: "project-card-thumb" }, [
    el("div", { class: "project-card-thumb-placeholder", text: "🖼" }),
  ]));

  const body = el("div", { class: "project-card-body" });
  body.appendChild(el("div", { class: "project-card-name", text: project.name }));
  body.appendChild(el("div", { class: "project-card-meta", text: formatDate(project.updatedAt) }));
  card.appendChild(body);

  card.appendChild(el("button", {
    type: "button",
    class: "project-card-menu",
    text: "⋮",
    onClick: (e) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      showCardMenu(project, rect.left, rect.bottom + 4);
    },
  }));

  return card;
}

function showCardMenu(project, x, y) {
  openContextMenu(x, y, [
    { label: "Открыть", icon: "↗", onClick: () => openProject(project) },
    { label: "Переименовать", icon: "✎", onClick: () => renameProject(project) },
    { label: "Дублировать", icon: "⎘", onClick: () => duplicateProject(project) },
    { separator: true },
    { label: "Удалить в корзину", icon: "🗑", danger: true, onClick: () => deleteProject(project) },
  ]);
}

function openProject(project) {
  window.location.href = `/${state.tool.dir}/${project.id}/`;
}

async function createNewProject() {
  const name = await promptModal({
    title: "Новый проект",
    label: "Название",
    value: "",
    placeholder: "Новый проект",
    confirmText: "Создать",
    validate: (v) => (v.length > 120 ? "Слишком длинное название (макс 120)" : null),
  });
  if (name === null) return;

  try {
    const created = await apiPost(`/api/projects/${state.tool.dir}`, { name });
    toastSuccess("Проект создан");
    window.location.href = `/${state.tool.dir}/${created.id}/`;
  } catch (e) {
    toastError("Не удалось создать: " + e.message);
  }
}

async function renameProject(project) {
  const name = await promptModal({
    title: "Переименовать проект",
    label: "Новое название",
    value: project.name,
    confirmText: "Переименовать",
    validate: (v) => {
      if (!v || !v.trim()) return "Название не может быть пустым";
      if (v.length > 120) return "Слишком длинное название";
      return null;
    },
  });
  if (name === null) return;

  try {
    await apiPost(`/api/projects/${state.tool.dir}/${project.id}/rename`, { name });
    toastSuccess("Переименовано");
    await refreshProjects();
  } catch (e) {
    toastError("Ошибка: " + e.message);
  }
}

async function duplicateProject(project) {
  try {
    await apiPost(`/api/projects/${state.tool.dir}/${project.id}/duplicate`);
    toastSuccess("Дублировано");
    await refreshProjects();
  } catch (e) {
    toastError("Ошибка: " + e.message);
  }
}

async function deleteProject(project) {
  const ok = await confirmModal({
    title: "Удалить проект?",
    message: `«${project.name}» будет перемещён в корзину.`,
    confirmText: "Удалить",
    danger: true,
  });
  if (!ok) return;

  try {
    await apiDelete(`/api/projects/${state.tool.dir}/${project.id}`);
    toastSuccess("Проект в корзине");
    await refreshAll();
    renderGrid();
  } catch (e) {
    toastError("Ошибка: " + e.message);
  }
}

async function openTrashModal() {
  const content = el("div", { class: "trash-modal" });
  const list = el("div", { class: "trash-list" });
  content.appendChild(list);

  async function load() {
    list.innerHTML = "";
    let entries;
    try {
      entries = await api(`/api/projects/${state.tool.dir}/trash`);
    } catch (e) {
      toastError("Ошибка: " + e.message);
      return;
    }
    if (!entries.length) {
      list.appendChild(el("div", { class: "trash-empty", text: "Корзина пуста" }));
      return;
    }
    for (const entry of entries) {
      list.appendChild(renderTrashItem(entry));
    }
  }

  function renderTrashItem(entry) {
    const item = el("div", { class: "trash-item" });
    const info = el("div", { class: "trash-item-info" });
    info.appendChild(el("div", { class: "trash-item-name", text: entry.name || "—" }));
    const meta = [];
    if (entry.deletedAt) meta.push("Удалён " + formatDate(entry.deletedAt));
    if (entry.sizeBytes !== undefined) meta.push(formatSize(entry.sizeBytes));
    info.appendChild(el("div", { class: "trash-item-meta", text: meta.join(" · ") }));
    item.appendChild(info);

    const actions = el("div", { class: "trash-item-actions" });
    actions.appendChild(el("button", {
      type: "button",
      class: "btn",
      text: "Восстановить",
      onClick: async () => {
        try {
          await apiPost(`/api/projects/${state.tool.dir}/${entry.projectId}/restore`);
          toastSuccess("Восстановлено");
          await load();
          await refreshAll();
          renderGrid();
        } catch (e) {
          toastError("Ошибка: " + e.message);
        }
      },
    }));
    actions.appendChild(el("button", {
      type: "button",
      class: "btn btn-danger",
      text: "Удалить навсегда",
      onClick: async () => {
        const ok = await confirmModal({
          title: "Удалить навсегда?",
          message: `«${entry.name}» будет удалён безвозвратно.`,
          confirmText: "Удалить",
          danger: true,
        });
        if (!ok) return;
        try {
          await apiDelete(`/api/projects/${state.tool.dir}/${entry.projectId}/permanent`);
          toastSuccess("Удалено навсегда");
          await load();
          await refreshAll();
        } catch (e) {
          toastError("Ошибка: " + e.message);
        }
      },
    }));
    item.appendChild(actions);
    return item;
  }

  openModal({
    title: "Корзина",
    content,
    size: "lg",
    actions: [
      {
        label: "Очистить всё",
        kind: "danger",
        onClick: async () => {
          const ok = await confirmModal({
            title: "Очистить корзину?",
            message: "Все проекты в корзине будут удалены навсегда. Это действие нельзя отменить.",
            confirmText: "Очистить",
            danger: true,
          });
          if (!ok) return false;
          try {
            const res = await apiPost(`/api/projects/${state.tool.dir}/trash/empty`);
            toastSuccess(`Очищено: ${res.removed} (освобождено ${formatSize(res.freedBytes)})`);
            await load();
            await refreshAll();
            renderGrid();
          } catch (e) {
            toastError("Ошибка: " + e.message);
          }
          return false; // stay open
        },
      },
      { label: "Закрыть", kind: "primary" },
    ],
  });

  await load();
}