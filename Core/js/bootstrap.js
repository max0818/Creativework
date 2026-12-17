import { renderProjectList } from "./projectList.js";
import { mountEditor } from "./editor.js";

export async function mountTool(tool) {
  const root = document.getElementById("root");
  const m = location.pathname.match(/^\/([^/]+)\/edit\/([^/]+)\/?$/);
  if (m) {
    await mountEditor(tool, root, m[2]);
  } else {
    await renderProjectList(tool, root);
  }
}