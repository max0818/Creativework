import { get, put } from "./api.js";
import { toast } from "./toast.js";
import { sharedAssets } from "./sharedAssets.js";

export async function mountEditor(tool, root, pid) {
  let project;
  try {
    project = await get(`/api/${tool.slug}/projects/${pid}`);
  } catch (e) {
    root.innerHTML = `
      <header class="tool-header">
        <a class="back" href="/${tool.slug}/">← Проекты</a>
      </header>
      <div class="error">Не удалось открыть проект: ${e.message}</div>
    `;
    return;
  }

  root.innerHTML = `
    <header class="tool-header">
      <a class="back" href="/${tool.slug}/">← Проекты</a>
      <h1></h1>
      <span class="project-name-inline"></span>
      <span class="spacer"></span>
      <span class="save-status" id="save-status"></span>
      <button id="btn-save" class="btn btn-primary">💾 Сохранить</button>
    </header>
    <div id="editor-area" class="editor-area"></div>
  `;
  root.querySelector("h1").textContent = `${tool.icon || "🧩"} ${tool.name}`;
  root.querySelector(".project-name-inline").textContent = project.name;

  const editorArea = root.querySelector("#editor-area");
  const saveBtn = root.querySelector("#btn-save");
  const statusEl = root.querySelector("#save-status");

  let dirty = false;
  let saving = false;
  let autoSaveTimer = null;

  function setStatus(text) {
    statusEl.textContent = text || "";
  }

  async function doSave(silent = false) {
    if (saving) return;
    saving = true;
    saveBtn.disabled = true;
    setStatus("Сохранение…");
    try {
      const updated = await put(`/api/${tool.slug}/projects/${project.id}`, {
        name: project.name,
        state: project.state,
        assets: project.assets,
      });
      project.updated = updated.updated;
      dirty = false;
      setStatus(silent ? "Автосохранено" : "Сохранено");
      if (!silent) toast("Сохранено");
      setTimeout(() => { if (!dirty) setStatus(""); }, 2000);
    } catch (e) {
      setStatus("Ошибка");
      toast(`Ошибка сохранения: ${e.message}`, "error");
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  }

  async function uploadAsset(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/${tool.slug}/projects/${project.id}/upload`, {
      method: "POST",
      body: fd,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = await res.json();
    project.assets.push(data.asset);
    scheduleSave();
    return data.asset;
  }

  async function deleteAsset(assetId) {
    const res = await fetch(
      `/api/${tool.slug}/projects/${project.id}/assets/${assetId}`,
      { method: "DELETE" }
    );
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    project.assets = project.assets.filter(a => a.id !== assetId);
  }

  async function setThumbnail(blob) {
    const fd = new FormData();
    fd.append("file", blob, "thumbnail.png");
    const res = await fetch(
      `/api/${tool.slug}/projects/${project.id}/thumbnail`,
      { method: "POST", body: fd }
    );
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  }

  async function ffmpeg(op, params) {
    const res = await fetch("/api/ffmpeg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op, params }),
    });
    return await res.json();
  }

  const ctx = {
    project,
    save: (silent = false) => doSave(silent),
    markDirty: scheduleSave,
    uploadAsset,
    deleteAsset,
    setThumbnail,
    ffmpeg,
    sharedAssets,
    toast,
    api: { get, put },
    tool,
  };

  function scheduleSave() {
    dirty = true;
    setStatus("Не сохранено");
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => ctx.save(true), 1500);
  }

  saveBtn.onclick = () => ctx.save(false);

  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      ctx.save(false);
    }
  };
  document.addEventListener("keydown", onKey);

  window.addEventListener("beforeunload", (e) => {
    if (dirty) { e.preventDefault(); e.returnValue = ""; }
  });

  await tool.renderEditor(project, editorArea, ctx);
}