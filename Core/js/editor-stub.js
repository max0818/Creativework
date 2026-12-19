import { api } from "./api.js";
import { el } from "./utils.js";
import { initShell } from "./shell.js";
import { TOOL_BY_DIR } from "./config.js";

export async function initEditorPage() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  const toolDir = parts[0];
  const projectId = parts[1];

  const tool = TOOL_BY_DIR[toolDir];
  if (!tool || !projectId) {
    document.body.innerHTML = '<p style="padding:20px;">Неверный URL.</p>';
    return;
  }

  let project = null;
  let errorState = null;
  try {
    project = await api(`/api/projects/${tool.dir}/${projectId}`);
  } catch (e) {
    if (e.status === 410) errorState = "in_trash";
    else if (e.status === 404) errorState = "not_found";
    else errorState = "error";
  }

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

  const stub = el("div", { class: "stub" });
  stub.innerHTML = `
    <h1>${project.name}</h1>
    <p>Инструмент: ${tool.title}</p>
    <p>Редактор появится на этапе 3.</p>
    <p style="margin-top:16px;">
      <a href="/${tool.dir}/" class="btn">← К списку проектов</a>
    </p>
  `;
  content.appendChild(stub);
}