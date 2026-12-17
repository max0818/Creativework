import { get, post, put, del } from "./api.js";
import { promptModal, confirmModal, openModal } from "./modal.js";

export async function renderProjectList(tool, root) {
  root.innerHTML = `
    <header class="tool-header">
      <a class="back" href="/">← Хаб</a>
      <h1></h1>
      <span class="spacer"></span>
      <button id="btn-trash" class="btn" hidden></button>
      <button id="btn-new" class="btn btn-primary">+ Новый проект</button>
    </header>
    <div class="project-list-body">
      <div id="projects-grid" class="projects-grid">
        <div class="loading">Загрузка…</div>
      </div>
    </div>
  `;

  root.querySelector("h1").textContent = `${tool.icon || "🧩"} ${tool.name}`;
  const grid = root.querySelector("#projects-grid");
  const trashBtn = root.querySelector("#btn-trash");

  root.querySelector("#btn-new").onclick = createProject;
  trashBtn.onclick = openTrash;

  await reloadProjects();

  async function reloadProjects() {
    try {
      const [data, trash] = await Promise.all([
        get(`/api/${tool.slug}/projects`),
        get(`/api/${tool.slug}/trash`),
      ]);
      renderProjects(data.projects);
      if (trash.items.length > 0) {
        trashBtn.hidden = false;
        trashBtn.textContent = `Корзина (${trash.items.length})`;
      } else {
        trashBtn.hidden = true;
      }
    } catch (e) {
      grid.innerHTML = `<div class="error">Ошибка: ${e.message}</div>`;
    }
  }

  function renderProjects(projects) {
    grid.innerHTML = "";
    if (!projects.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <p>Проектов пока нет.</p>
          <p>Нажмите «+ Новый проект», чтобы создать первый.</p>
        </div>`;
      return;
    }
    projects.forEach(p => grid.appendChild(renderCard(p)));
  }

  function renderCard(p) {
    const card = document.createElement("div");
    card.className = "project-card";

    const thumb = document.createElement("div");
    thumb.className = "project-thumb";
    if (p.has_thumbnail) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = `/files/Projects/${tool.slug}/${p.id}/thumbnail.png?t=${encodeURIComponent(p.updated || "")}`;
      thumb.appendChild(img);
    } else {
      thumb.innerHTML = `<span class="thumb-placeholder">${tool.icon || "🧩"}</span>`;
    }
    card.appendChild(thumb);

    const info = document.createElement("div");
    info.className = "project-info";
    info.innerHTML = `<h3 class="project-name"></h3><p class="project-meta"></p>`;
    info.querySelector(".project-name").textContent = p.name;
    info.querySelector(".project-meta").textContent =
      `Изменён ${fmtDate(p.updated)} · ${fmtSize(p.size)}`;
    card.appendChild(info);

    const actions = document.createElement("div");
    actions.className = "project-actions";

    const openBtn = document.createElement("button");
    openBtn.className = "btn btn-primary";
    openBtn.textContent = "Открыть";
    openBtn.onclick = () => { location.href = `/${tool.slug}/edit/${p.id}`; };
    actions.appendChild(openBtn);

    const renameBtn = document.createElement("button");
    renameBtn.className = "btn";
    renameBtn.textContent = "Переименовать";
    renameBtn.onclick = () => renameProject(p);
    actions.appendChild(renameBtn);

    const delBtn = document.createElement("button");
    delBtn.className = "btn btn-danger";
    delBtn.textContent = "Удалить";
    delBtn.onclick = () => deleteProject(p);
    actions.appendChild(delBtn);

    card.appendChild(actions);
    return card;
  }

  async function createProject() {
    const name = await promptModal("Новый проект", "Новый проект", "Название проекта");
    if (name === null) return;
    const state = tool.createProject ? tool.createProject() : {};
    try {
      const created = await post(`/api/${tool.slug}/projects`, {
        name: name || "Новый проект",
        state,
      });
      location.href = `/${tool.slug}/edit/${created.id}`;
    } catch (e) {
      alert(`Не удалось создать: ${e.message}`);
    }
  }

  async function renameProject(p) {
    const name = await promptModal("Переименовать проект", p.name);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === p.name) return;
    try {
      await put(`/api/${tool.slug}/projects/${p.id}`, { name: trimmed });
      await reloadProjects();
    } catch (e) {
      alert(`Не удалось переименовать: ${e.message}`);
    }
  }

  async function deleteProject(p) {
    const ok = await confirmModal(
      "Удалить проект?",
      `Проект «${p.name}» будет перемещён в корзину. Его можно будет восстановить.`,
      "Удалить"
    );
    if (!ok) return;
    try {
      await del(`/api/${tool.slug}/projects/${p.id}`);
      await reloadProjects();
    } catch (e) {
      alert(`Не удалось удалить: ${e.message}`);
    }
  }

  async function openTrash() {
    const trash = await get(`/api/${tool.slug}/trash`);
    const container = document.createElement("div");
    container.className = "trash-list";

    if (!trash.items.length) {
      container.innerHTML = `<p class="empty-state-inline">Корзина пуста.</p>`;
    } else {
      trash.items.forEach(item => {
        const row = document.createElement("div");
        row.className = "trash-row";
        row.innerHTML = `
          <div class="trash-info">
            <strong></strong>
            <span class="trash-meta"></span>
          </div>
          <div class="trash-actions">
            <button class="btn" data-act="restore">Восстановить</button>
          </div>
        `;
        row.querySelector("strong").textContent = item.name;
        row.querySelector(".trash-meta").textContent =
          `Удалён ${fmtDate(item.deleted_at)} · ${fmtSize(item.size)}`;
        row.querySelector('[data-act="restore"]').onclick = async () => {
          try {
            await post(`/api/${tool.slug}/trash/${item.trash_name}/restore`, {});
            document.querySelector(".modal-backdrop")?.remove();
            await openTrash();
            await reloadProjects();
          } catch (e) {
            alert(`Не удалось восстановить: ${e.message}`);
          }
        };
        container.appendChild(row);
      });

      const clearBtn = document.createElement("button");
      clearBtn.className = "btn btn-danger";
      clearBtn.textContent = "Очистить корзину";
      clearBtn.style.marginTop = "16px";
      clearBtn.onclick = async () => {
        const ok = await confirmModal(
          "Очистить корзину?",
          "Все удалённые проекты будут удалены навсегда.",
          "Очистить"
        );
        if (!ok) return;
        try {
          await post(`/api/${tool.slug}/trash/clear`, {});
          document.querySelector(".modal-backdrop")?.remove();
          await openTrash();
          await reloadProjects();
        } catch (e) {
          alert(`Ошибка: ${e.message}`);
        }
      };
      container.appendChild(clearBtn);
    }

    openModal({
      title: `Корзина — ${tool.name}`,
      body: container,
      actions: [{ label: "Закрыть", value: null }],
    });
  }
}

function fmtSize(bytes) {
  if (!bytes) return "0 Б";
  const u = ["Б", "КБ", "МБ", "ГБ"];
  let i = 0;
  while (bytes >= 1024 && i < u.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(bytes < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit", month: "2-digit", year: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
}