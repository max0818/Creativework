import { renderProjectList } from "./projectList.js";

export async function mountTool(tool) {
  const root = document.getElementById("root");
  const m = location.pathname.match(/^\/([^/]+)\/edit\/([^/]+)\/?$/);
  if (m) {
    await mountEditor(tool, root, m[2]);
  } else {
    await renderProjectList(tool, root);
  }
}

async function mountEditor(tool, root, pid) {
  // Заглушка редактора. Настоящий появится в шаге 3.
  root.innerHTML = `
    <header class="tool-header">
      <a class="back" href="/${tool.slug}/">← Проекты</a>
      <h1></h1>
      <span class="spacer"></span>
    </header>
    <div class="stub">
      <p>Редактор для <strong></strong> появится в шаге 3.</p>
      <p>Проект: <code></code></p>
    </div>
  `;
  root.querySelector("h1").textContent = `${tool.icon || "🧩"} ${tool.name}`;
  root.querySelector(".stub strong").textContent = tool.name;
  root.querySelector(".stub code").textContent = pid;
}