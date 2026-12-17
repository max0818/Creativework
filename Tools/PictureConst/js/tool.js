export default {
  id: "picture",
  slug: "PictureConst",
  name: "PictureConst",
  icon: "🖼️",
  description: "Редактор изображений — слои, кисти, фильтры, экспорт",

  createProject() {
    return { canvas: { width: 1920, height: 1080 }, layers: [], counter: 0 };
  },

  async renderEditor(project, root, ctx) {
    const state = project.state || (project.state = {});

    root.innerHTML = `
      <div class="editor-grid">
        <div class="editor-panel">
          <div class="preview-area" id="preview"></div>
        </div>
        <div>
          <div class="editor-panel">
            <h3>Ассеты проекта</h3>
            <div class="editor-toolbar">
              <button id="btn-upload" class="btn btn-primary">📤 Загрузить</button>
              <input type="file" id="file-input" hidden accept="*/*">
            </div>
            <div class="asset-list" id="asset-list"></div>
          </div>
          <div class="editor-panel">
            <h3>Тест инфраструктуры</h3>
            <div class="editor-toolbar">
              <button id="btn-test-save" class="btn">+1 к счётчику</button>
              <button id="btn-test-ffmpeg" class="btn" disabled>Уменьшить в 2×</button>
            </div>
            <p class="asset-item" style="border:none;background:none;padding:0;color:var(--text-dim);font-size:12px;margin:0">
              Счётчик: <span id="counter" style="color:var(--text)"></span> ·
              Состояние: <code id="state-json" style="color:var(--text)"></code>
            </p>
          </div>
        </div>
      </div>
    `;

    const preview = root.querySelector("#preview");
    const assetList = root.querySelector("#asset-list");
    const fileInput = root.querySelector("#file-input");
    const uploadBtn = root.querySelector("#btn-upload");
    const testSaveBtn = root.querySelector("#btn-test-save");
    const testFfmpegBtn = root.querySelector("#btn-test-ffmpeg");
    const counterEl = root.querySelector("#counter");
    const stateJsonEl = root.querySelector("#state-json");

    const isImage = (a) => (a.type || "").startsWith("image/");

    function currentImage() {
      return (project.assets || []).find(isImage);
    }

    function renderAll() {
      renderPreview();
      renderAssetList();
      renderState();
      testFfmpegBtn.disabled = !currentImage();
    }

    function renderPreview() {
      const img = currentImage();
      preview.innerHTML = "";
      if (!img) {
        preview.innerHTML = `<span style="color:var(--text-dim)">Нет изображений</span>`;
        return;
      }
      const el = document.createElement("img");
      el.src = `/files/${img.path}?t=${encodeURIComponent(project.updated || "")}`;
      el.alt = img.name;
      preview.appendChild(el);
    }

    function renderAssetList() {
      assetList.innerHTML = "";
      if (!project.assets.length) {
        assetList.innerHTML = `<div style="color:var(--text-dim);font-size:12px;padding:6px 0">Ассетов пока нет</div>`;
        return;
      }
      project.assets.forEach(a => {
        const row = document.createElement("div");
        row.className = "asset-item";
        row.innerHTML = `
          <span class="name"></span>
          <span class="size"></span>
          <button data-act="thumb" title="Сделать миниатюрой">🖼</button>
          <button data-act="del" title="Удалить">✕</button>
        `;
        row.querySelector(".name").textContent = a.name;
        row.querySelector(".name").title = a.name;
        row.querySelector(".size").textContent = fmtSize(a.size);

        if (isImage(a)) {
          row.querySelector('[data-act="thumb"]').onclick = () => makeThumbnail(a);
        } else {
          row.querySelector('[data-act="thumb"]').style.display = "none";
        }
        row.querySelector('[data-act="del"]').onclick = () => removeAsset(a);
        assetList.appendChild(row);
      });
    }

    function renderState() {
      counterEl.textContent = state.counter || 0;
      stateJsonEl.textContent = JSON.stringify(state).slice(0, 60) +
        (JSON.stringify(state).length > 60 ? "…" : "");
    }

    async function makeThumbnail(asset) {
      try {
        const img = new Image();
        img.src = `/files/${asset.path}`;
        await img.decode();
        const size = 320;
        const ratio = img.width / img.height;
        const w = ratio >= 1 ? size : Math.round(size * ratio);
        const h = ratio >= 1 ? Math.round(size / ratio) : size;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
        await ctx.setThumbnail(blob);
        ctx.toast("Миниатюра установлена");
      } catch (e) {
        ctx.toast(`Ошибка: ${e.message}`, "error");
      }
    }

    async function removeAsset(a) {
      try {
        await ctx.deleteAsset(a.id);
        renderAll();
        ctx.markDirty();
      } catch (e) {
        ctx.toast(`Ошибка удаления: ${e.message}`, "error");
      }
    }

    uploadBtn.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = "";
      for (const f of files) {
        try {
          await ctx.uploadAsset(f);
        } catch (e) {
          ctx.toast(`Не удалось загрузить ${f.name}: ${e.message}`, "error");
        }
      }
      renderAll();
    };

    testSaveBtn.onclick = () => {
      state.counter = (state.counter || 0) + 1;
      renderState();
      ctx.markDirty();
    };

    testFfmpegBtn.onclick = async () => {
      const img = currentImage();
      if (!img) return;
      testFfmpegBtn.disabled = true;
      const outRel = `Projects/${ctx.tool.slug}/${project.id}/assets/ffmpeg_test.png`;
      try {
        ctx.toast("Запуск ffmpeg…");
        const res = await ctx.ffmpeg("scale_image", {
          input: img.path,
          width: 640,
          output: outRel,
        });
        if (!res.ok) {
          ctx.toast(`ffmpeg: ${res.error || res.stderr.slice(-200)}`, "error");
        } else {
          ctx.toast(`Готово: ${outRel}`);
        }
      } catch (e) {
        ctx.toast(`Ошибка: ${e.message}`, "error");
      } finally {
        testFfmpegBtn.disabled = false;
      }
    };

    renderAll();
  },
};

function fmtSize(bytes) {
  if (!bytes) return "0 Б";
  const u = ["Б", "КБ", "МБ", "ГБ"];
  let i = 0;
  while (bytes >= 1024 && i < u.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(bytes < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}