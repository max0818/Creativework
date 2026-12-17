// Шаг 1: минимальный bootstrap. В шаге 2 будет полноценный list/editor.
export async function mountTool(tool) {
  const root = document.getElementById("root");
  root.innerHTML = `
    <header class="tool-header">
      <a class="back" href="/">← Хаб</a>
      <h1></h1>
      <span class="spacer"></span>
    </header>
    <div class="stub">
      <p>Инструмент <strong></strong> в разработке.</p>
      <p>Список проектов и редактор появятся в следующем шаге.</p>
    </div>
  `;
  root.querySelector(".tool-header h1").textContent = `${tool.icon || "🧩"} ${tool.name}`;
  root.querySelector(".stub strong").textContent = tool.name;
}