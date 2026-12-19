import { initShell } from "./shell.js";
import { TOOL_BY_DIR } from "./config.js";

export function initStubPage(toolDir) {
  const tool = TOOL_BY_DIR[toolDir];
  if (!tool) {
    console.error("Unknown tool:", toolDir);
    return;
  }
  const { content } = initShell({
    activeId: tool.id,
    breadcrumbs: [{ label: "Hub", href: "/" }, { label: tool.title }],
  });
  if (!content) return;
  const stub = document.createElement("div");
  stub.className = "stub";
  stub.innerHTML = `<h1>${tool.title}</h1><p>${tool.subtitle}</p><p style="margin-top:12px;">Инструмент в разработке.</p>`;
  content.appendChild(stub);
}