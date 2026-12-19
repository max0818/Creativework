import { api, apiPost, apiDelete, apiPatch } from "./api.js";
import { el, formatDate, formatSize } from "./utils.js";
import { openModal, confirmModal } from "./modal.js";
import { toastSuccess, toastError } from "./toast.js";

export async function openBackupsModal(store) {
  const content = el("div", { class: "backups-modal" });
  const settingsBar = el("div", { class: "backups-settings-bar" });
  const listEl = el("div", { class: "backups-list" });
  content.appendChild(settingsBar);
  content.appendChild(listEl);

  const bs = {
    maxCount: 10,
    maxAgeDays: 7,
    ...(store.state && store.state.backupsSettings
      ? store.state.backupsSettings
      : {}),
  };

  function renderSettings() {
    settingsBar.innerHTML = "";
    settingsBar.appendChild(el("span", { class: "text-muted", text: "Лимиты:" }));

    const countInput = el("input", {
      type: "number",
      min: "1",
      max: "100",
      value: String(bs.maxCount),
      class: "input backups-input",
    });
    countInput.addEventListener("change", async () => {
      const v = parseInt(countInput.value, 10);
      if (Number.isFinite(v) && v >= 1) {
        bs.maxCount = v;
        await saveSettings();
      }
    });
    settingsBar.appendChild(el("label", { class: "backups-label" }, [
      el("span", { text: "шт:" }),
      countInput,
    ]));

    const ageInput = el("input", {
      type: "number",
      min: "1",
      max: "365",
      value: String(bs.maxAgeDays),
      class: "input backups-input",
    });
    ageInput.addEventListener("change", async () => {
      const v = parseInt(ageInput.value, 10);
      if (Number.isFinite(v) && v >= 1) {
        bs.maxAgeDays = v;
        await saveSettings();
      }
    });
    settingsBar.appendChild(el("label", { class: "backups-label" }, [
      el("span", { text: "дней:" }),
      ageInput,
    ]));

    const applyBtn = el("button", {
      type: "button",
      class: "btn",
      text: "Применить",
      onClick: async () => {
        await saveSettings();
        try {
          // trigаем apply_limits через повторное сохранение? Проще: PATCH
          // бэкенд применит лимиты при следующем update_project.
          // Здесь просто перечитаем список.
          await load();
          toastSuccess("Лимиты сохранены");
        } catch (e) {
          toastError("Ошибка: " + e.message);
        }
      },
    });
    settingsBar.appendChild(applyBtn);
  }

  async function saveSettings() {
    try {
      await apiPatch(
        `/api/projects/${store.toolDir}/${store.projectId}/backups-settings`,
        { maxCount: bs.maxCount, maxAgeDays: bs.maxAgeDays }
      );
      store.setState({ backupsSettings: { ...bs } });
    } catch (e) {
      toastError("Не удалось сохранить настройки: " + e.message);
    }
  }

  async function load() {
    listEl.innerHTML = "";
    let items;
    try {
      items = await api(
        `/api/projects/${store.toolDir}/${store.projectId}/backups`
      );
    } catch (e) {
      toastError("Ошибка: " + e.message);
      return;
    }
    if (!items.length) {
      listEl.appendChild(
        el("div", { class: "backups-empty", text: "Бэкапов пока нет" })
      );
      return;
    }
    for (const it of items) listEl.appendChild(renderItem(it));
  }

  function renderItem(it) {
    const item = el("div", { class: "backup-item" });
    const info = el("div", { class: "backup-item-info" });
    info.appendChild(el("div", { class: "backup-item-name", text: it.name }));
    info.appendChild(
      el("div", {
        class: "backup-item-meta",
        text: `${formatDate(it.createdAt)} · ${formatSize(it.sizeBytes)}`,
      })
    );
    item.appendChild(info);

    const actions = el("div", { class: "backup-item-actions" });
    actions.appendChild(
      el("button", {
        type: "button",
        class: "btn",
        text: "Восстановить",
        onClick: async () => {
          const ok = await confirmModal({
            title: "Восстановить бэкап?",
            message: `Текущее состояние проекта будет заменено бэкапом от ${formatDate(
              it.createdAt
            )}.`,
            confirmText: "Восстановить",
            danger: true,
          });
          if (!ok) return;
          try {
            const updated = await apiPost(
              `/api/projects/${store.toolDir}/${store.projectId}/backups/${it.name}/restore`
            );
            store.replaceState(updated);
            toastSuccess("Бэкап восстановлен");
            await load();
          } catch (e) {
            toastError("Ошибка: " + e.message);
          }
        },
      })
    );
    actions.appendChild(
      el("button", {
        type: "button",
        class: "btn btn-danger",
        text: "Удалить",
        onClick: async () => {
          try {
            await apiDelete(
              `/api/projects/${store.toolDir}/${store.projectId}/backups/${it.name}`
            );
            await load();
          } catch (e) {
            toastError("Ошибка: " + e.message);
          }
        },
      })
    );
    item.appendChild(actions);
    return item;
  }

  renderSettings();
  await load();

  openModal({
    title: "Бэкапы проекта",
    content,
    size: "lg",
    actions: [
      {
        label: "Очистить все",
        kind: "danger",
        onClick: async () => {
          const ok = await confirmModal({
            title: "Очистить все бэкапы?",
            message: "Все бэкапы проекта будут удалены. Действие необратимо.",
            confirmText: "Очистить",
            danger: true,
          });
          if (!ok) return false;
          try {
            await apiPost(
              `/api/projects/${store.toolDir}/${store.projectId}/backups/empty`
            );
            toastSuccess("Бэкапы очищены");
            await load();
          } catch (e) {
            toastError("Ошибка: " + e.message);
          }
          return false;
        },
      },
      { label: "Закрыть", kind: "primary" },
    ],
  });
}