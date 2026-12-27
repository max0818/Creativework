import { el } from "/Core/js/utils.js";
import { initShell } from "/Core/js/shell.js";
import { TOOL_BY_DIR } from "/Core/js/config.js";
import { ProjectStore } from "/Core/js/store.js";
import { createAutosaver } from "/Core/js/autosave.js";
import { createSaveIndicator } from "/Core/js/save-indicator.js";
import { registerHotkey } from "/Core/js/hotkeys.js";
import { openBackupsModal } from "/Core/js/backups.js";
import { toastSuccess, toastError } from "/Core/js/toast.js";
import { promptModal, confirmModal } from "/Core/js/modal.js";
import { renderEntityList } from "/Core/js/entity-list.js";
import { renderProperties } from "/Core/js/properties-panel.js";
import { createEntity, normalizeParams } from "/Core/js/entity-schema.js";
import { mountFfmpegBannerReactive } from "/Core/js/ffmpeg-banner.js";
import { entitySchema, settingsSchema } from "./schema.js";
import { AssetsStore } from "/Core/js/assets-store.js";

const TOOL_DIR = "PictureConst";

export async function initPictureEditor() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  const projectId = parts[1];
  const tool = TOOL_BY_DIR[TOOL_DIR];
  if (!tool || !projectId) {
    document.body.innerHTML = '<p style="padding:20px;">Неверный URL.</p>';
    return;
  }

  const store = new ProjectStore({ toolDir: TOOL_DIR, projectId });
  const assetsStore = new AssetsStore({ toolDir: TOOL_DIR, projectId });

  let errorState = null;
  try {
    await store.load();
	try { await assetsStore.load(); } catch (e) { console.warn("assets load failed", e); }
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
      el("div", { style: { marginTop: "16px" } }, [
        el("a", { href: `/${tool.dir}/`, class: "btn", text: "← К списку проектов" }),
      ]),
    ]));
    return;
  }
  if (errorState === "not_found") {
    content.appendChild(el("div", { class: "stub" }, [
      el("h1", { text: "Проект не найден" }),
      el("div", { style: { marginTop: "16px" } }, [
        el("a", { href: `/${tool.dir}/`, class: "btn", text: "← К списку проектов" }),
      ]),
    ]));
    return;
  }
  if (errorState) {
    content.appendChild(el("div", { class: "stub" }, [
      el("h1", { text: "Ошибка загрузки" }),
    ]));
    return;
  }

  // --- State ---
  const selectedIds = new Set();

  const autosaver = createAutosaver(store);
  const indicator = createSaveIndicator(store);

  // --- Layout ---
  content.innerHTML = "";
  content.classList.add("editor-page");

  const bannerSlot = el("div");
  content.appendChild(bannerSlot);
  mountFfmpegBannerReactive(bannerSlot);

  const toolbar = el("div", { class: "editor-toolbar" });
  const title = el("h1", { class: "editor-stub-title", text: project.name });
  title.style.marginRight = "auto";
  toolbar.appendChild(title);
  toolbar.appendChild(indicator.el);

  toolbar.appendChild(el("button", {
    type: "button",
    class: "btn",
    text: "Бэкапы",
    onClick: () => openBackupsModal(store),
  }));
  toolbar.appendChild(el("button", {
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
  toolbar.appendChild(el("button", {
    type: "button",
    class: "btn btn-primary",
    text: "Рендер",
    onClick: async () => {
      await store.save({ force: true }).catch(() => {});
      const { openRenderModal } = await import("/Core/js/render-modal.js");
      openRenderModal({
        toolDir: TOOL_DIR,
        projectId,
        projectName: store.state.name,
      });
    },
  }));
  content.appendChild(toolbar);

  // --- Shell (3 колонки) ---
  const shell = el("div", { class: "editor-shell" });
  content.appendChild(shell);

  // Left: layers list
  const layersPanel = el("div", { class: "editor-panel" });
  const layersHeader = el("div", { class: "editor-panel-header" });
  layersHeader.appendChild(el("span", { text: "Слои" }));
  layersHeader.appendChild(el("button", {
    type: "button",
    class: "btn",
    style: { padding: "3px 8px", fontSize: "11.5px" },
    text: "+ Слой",
    onClick: () => addLayer(),
  }));
  layersPanel.appendChild(layersHeader);
  const layersListEl = el("div", { class: "editor-panel-body" });
  layersPanel.appendChild(layersListEl);
  shell.appendChild(layersPanel);

  // Center: canvas placeholder
  const center = el("div", { class: "editor-center" });
  center.appendChild(el("div", {
    class: "editor-canvas-placeholder",
    text: "Здесь будет превью композиции. Канвас и рендер — в подшаге 3.3.",
  }));
  shell.appendChild(center);

  // Right: properties
  const propsPanel = el("div", { class: "editor-panel" });
  const propsHeader = el("div", { class: "editor-panel-header" });
  propsHeader.appendChild(el("span", { text: "Свойства" }));
  propsPanel.appendChild(propsHeader);
  const propsBody = el("div", { class: "editor-panel-body" });
  propsPanel.appendChild(propsBody);
  shell.appendChild(propsPanel);

  // --- Helpers ---
  function getEntities() {
    return store.state.entities || [];
  }

  function setEntities(entities) {
    store.setState({ entities });
    refresh();
  }

  function addLayer() {
    const entities = getEntities();
    const maxOrder = entities.reduce((m, e) => Math.max(m, e.order ?? 0), -1);
    const entity = createEntity({
      schema: entitySchema,
      entityType: entitySchema.type,
      name: `Слой ${entities.length + 1}`,
      params: {},
    });
    entity.order = maxOrder + 1;
    setEntities([...entities, entity]);
    selectedIds.clear();
    selectedIds.add(entity.id);
    refresh();
  }

  function updateEntity(updated, opts = {}) {
    const entities = getEntities().map((e) =>
      e.id === updated.id ? { ...e, ...updated } : e
    );
    if (opts.fromProps) {
      // Изменение пришло из панели свойств — обновляем только список,
      // чтобы не разрушать инпуты и не терять фокус.
      store.setState({ entities });
      refreshList();
    } else {
      setEntities(entities);
    }
  }

  function deleteEntity(id) {
    const entities = getEntities().filter((e) => e.id !== id);
    selectedIds.delete(id);
    setEntities(entities);
  }

  function duplicateEntity(id) {
    const src = getEntities().find((e) => e.id === id);
    if (!src) return;
    const entities = getEntities();
    const maxOrder = entities.reduce((m, e) => Math.max(m, e.order ?? 0), -1);
    const copy = {
      ...JSON.parse(JSON.stringify(src)),
      id: createEntity({ schema: entitySchema }).id,
      name: `${src.name} (копия)`,
      order: maxOrder + 1,
    };
    setEntities([...entities, copy]);
    selectedIds.clear();
    selectedIds.add(copy.id);
    refresh();
  }

  function reorderEntities(newOrderIds) {
    const entities = getEntities();
    const byId = new Map(entities.map((e) => [e.id, e]));
    const updated = newOrderIds.map((id, idx) => {
      const e = byId.get(id);
      return e ? { ...e, order: idx } : null;
    }).filter(Boolean);
    setEntities(updated);
  }

  function handleListAction(action, entity) {
    if (action === "delete") {
      deleteEntity(entity.id);
    } else if (action === "duplicate") {
      duplicateEntity(entity.id);
    } else if (action === "toggle-visible") {
      updateEntity({ ...entity, visible: entity.visible === false });
    } else if (action === "toggle-locked") {
      updateEntity({ ...entity, locked: !entity.locked });
    } else if (action === "rename") {
      promptModal({
        title: "Переименовать",
        label: "Название",
        value: entity.name,
        confirmText: "ОК",
      }).then((newName) => {
        if (newName !== null && newName.trim()) {
          updateEntity({ ...entity, name: newName.trim() });
        }
      });
    }
  }

  // --- Render ---
  function refreshList() {
    const entities = getEntities();
    renderEntityList(layersListEl, {
      entities,
      selectedIds,
      onSelect: (id, opts) => {
        if (opts.additive) {
          if (opts.toggle) {
            if (selectedIds.has(id)) selectedIds.delete(id);
            else selectedIds.add(id);
          } else {
            selectedIds.add(id);
          }
        } else {
          selectedIds.clear();
          selectedIds.add(id);
        }
        refresh();
      },
      onReorder: reorderEntities,
      onAction: handleListAction,
      getItemIcon: (entity) => {
        if (entity.visible === false) return "◌";
        return "▦";
      },
      getItemSubtitle: (entity) => {
        const p = normalizeParams(entity.params, entitySchema);
        return `${p.x ?? 0}, ${p.y ?? 0} · ${p.opacity ?? 100}%`;
      },
      getItemIcon: (entity) => {
        const assetId = entity.params && entity.params.assetId;
        if (assetId && assetsStore.get(assetId)) {
          const img = document.createElement("img");
          img.src = assetsStore.fileUrl(assetId);
          img.alt = "";
          return img;
        }
        if (entity.visible === false) return "◌";
        return "▦";
      },
    });
  }

  function refreshProps() {
    const entities = getEntities();
    const selectedEntity = selectedIds.size === 1
      ? entities.find((e) => e.id === [...selectedIds][0])
      : null;

    if (selectedEntity) {
      renderProperties(propsBody, {
        schema: entitySchema,
        entity: selectedEntity,
        onChange: (updated) => updateEntity(updated, { fromProps: true }),
        ctx: { assetsStore },
      });
    } else if (selectedIds.size > 1) {
      propsBody.innerHTML = "";
      propsBody.appendChild(el("div", {
        class: "props-empty",
        text: `Выбрано: ${selectedIds.size}`,
      }));
    } else {
      propsBody.innerHTML = "";
      propsBody.appendChild(el("div", {
        class: "props-empty",
        text: "Выберите слой",
      }));
    }
  }

  assetsStore.subscribe(() => {
    // Перерисовываем свойства только если выделен один слой
    if (selectedIds.size === 1) refreshProps();
  });

  function refresh() {
    refreshList();
    refreshProps();
  }

  refresh();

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