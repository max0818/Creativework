const BLEND_MODES = [
  "source-over", "multiply", "screen", "overlay",
  "darken", "lighten", "color-dodge", "color-burn",
  "hard-light", "soft-light", "difference", "exclusion",
  "hue", "saturation", "color", "luminosity",
];

const TOOL_KEYS = {
  b: "brush", e: "eraser", f: "fill", i: "picker",
  l: "line", r: "rect", o: "ellipse",
};

export class PictureEditor {
  constructor(project, root, coreCtx) {
    this.project = project;
    this.root = root;
    this.coreCtx = coreCtx;
    this.tool = coreCtx.tool;
    this.state = project.state;

    this.ensureState();

    this.layerCanvases = new Map();
    this.layerCtxs = new Map();
    this.displayCanvas = null;
    this.displayCtx = null;
    this.canvasArea = null;
    this.layersList = null;

    this.activeTool = "brush";
    this.color = "#000000";
    this.brushSize = 8;
    this.shapeFill = true;
    this.zoom = 1;

    this.isDrawing = false;
    this.lastPoint = null;
    this.dragStart = null;
    this.preDragSnapshot = null;

    this.undoStack = [];
    this.redoStack = [];
    this.historyLimit = 20;

    // Перехват save: сначала сохраняем слои на сервер, потом state через Core
    const origSave = coreCtx.save;
    coreCtx.save = async (silent = false) => {
      let layerError = null;
      try {
        await this.saveLayers();
      } catch (e) {
        layerError = e;
        console.error("[PictureEditor] saveLayers failed:", e);
      }
      try {
        await this.saveThumbnail();
      } catch (e) {
        console.error("[PictureEditor] saveThumbnail failed:", e);
      }
      this.project.state = this.state;
      const result = origSave(silent);
      if (layerError) {
        this.coreCtx.toast(
          `Слои не сохранены: ${String(layerError.message).slice(0, 120)}`,
          "error", 4000
        );
      }
      return result;
    };
    this._origSave = origSave;
  }

  ensureState() {
    if (!this.state.canvas) {
      this.state.canvas = { width: 1920, height: 1080, background: "#ffffff" };
    }
    if (!Array.isArray(this.state.layers) || !this.state.layers.length) {
      const lid = "l_" + Math.random().toString(16).slice(2, 10);
      this.state.layers = [{
        id: lid, name: "Layer 1", visible: true, opacity: 1,
        blendMode: "source-over", offsetX: 0, offsetY: 0,
        width: this.state.canvas.width,
        height: this.state.canvas.height,
      }];
      this.state.activeLayerId = lid;
    }
    if (!this.state.activeLayerId ||
        !this.state.layers.find(l => l.id === this.state.activeLayerId)) {
      this.state.activeLayerId = this.state.layers[0].id;
    }
  }

  async loadLayers() {
    const { width, height } = this.state.canvas;
    for (const layer of this.state.layers) {
      const canvas = document.createElement("canvas");
      canvas.width = layer.width || width;
      canvas.height = layer.height || height;
      const cctx = canvas.getContext("2d");
      this.layerCanvases.set(layer.id, canvas);
      this.layerCtxs.set(layer.id, cctx);
      try {
        const resp = await fetch(
          `/files/Projects/${this.tool.slug}/${this.project.id}/layers/${layer.id}.png`
        );
        if (resp.ok) {
          const blob = await resp.blob();
          const bmp = await createImageBitmap(blob);
          cctx.drawImage(bmp, 0, 0);
        }
      } catch (e) { /* пустой слой */ }
    }
  }

  async saveLayers() {
    const errors = [];
    for (const [lid, canvas] of this.layerCanvases) {
      const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
      if (!blob) continue;
      const fd = new FormData();
      fd.append("file", blob, `${lid}.png`);
      try {
        const resp = await fetch(
          `/api/${this.tool.slug}/projects/${this.project.id}/layers/${lid}`,
          { method: "POST", body: fd }
        );
        if (!resp.ok) {
          const txt = await resp.text().catch(() => "");
          errors.push(`${lid}: HTTP ${resp.status} ${txt.slice(0, 120)}`);
        }
      } catch (e) {
        errors.push(`${lid}: ${e.message}`);
      }
    }
    if (errors.length) {
      throw new Error("Слои не сохранены: " + errors.join("; "));
    }
  }

  async saveThumbnail() {
    if (!this.displayCanvas) return;
    const size = 320;
    const dc = this.displayCanvas;
    const ratio = dc.width / dc.height;
    let w, h;
    if (ratio >= 1) { w = size; h = Math.max(1, Math.round(size / ratio)); }
    else { h = size; w = Math.max(1, Math.round(size * ratio)); }

    const thumb = document.createElement("canvas");
    thumb.width = w;
    thumb.height = h;
    thumb.getContext("2d").drawImage(dc, 0, 0, w, h);
    const blob = await new Promise(r => thumb.toBlob(r, "image/png"));
    if (!blob) throw new Error("toBlob вернул null");
    await this.coreCtx.setThumbnail(blob);
  }

  buildUI() {
    this.root.innerHTML = `
      <div class="pe-wrap">
        <div class="pe-toolbar">
          <button data-tool="brush" title="Кисть (B)">🖌</button>
          <button data-tool="eraser" title="Ластик (E)">🧽</button>
          <button data-tool="fill" title="Заливка (F)">🪣</button>
          <button data-tool="picker" title="Пипетка (I)">💧</button>
          <button data-tool="line" title="Линия (L)">╱</button>
          <button data-tool="rect" title="Прямоугольник (R)">▭</button>
          <button data-tool="ellipse" title="Эллипс (O)">◯</button>
          <div class="pe-sep"></div>
          <input type="color" id="pe-color" value="${this.color}" title="Цвет">
          <input type="range" id="pe-size" min="1" max="100" value="${this.brushSize}" title="Размер">
          <span id="pe-size-val">${this.brushSize}</span>
          <label title="Заливка фигур">
            <input type="checkbox" id="pe-fill" checked> Заливка
          </label>
          <div class="pe-sep"></div>
          <button id="pe-undo" title="Отменить (Ctrl+Z)">↶</button>
          <button id="pe-redo" title="Повторить (Ctrl+Y)">↷</button>
          <div class="pe-sep"></div>
          <button id="pe-import" title="Импорт изображения">📥</button>
          <input type="file" id="pe-import-input" hidden accept="image/*">
          <button id="pe-export" title="Экспорт PNG">💾 Экспорт</button>
          <div class="pe-sep"></div>
          <button id="pe-zoom-out" title="Уменьшить">−</button>
          <span id="pe-zoom-val">100%</span>
          <button id="pe-zoom-in" title="Увеличить">＋</button>
          <button id="pe-zoom-fit" title="По размеру">⤢</button>
        </div>
        <div class="pe-main">
          <div class="pe-canvas-area" id="pe-canvas-area">
            <canvas id="pe-display"></canvas>
          </div>
          <div class="pe-layers-panel">
            <div class="pe-layers-head">
              <h3>Слои</h3>
              <button id="pe-add-layer" title="Новый слой">＋</button>
            </div>
            <div id="pe-layers-list" class="pe-layers-list"></div>
            <div class="pe-layer-props">
              <label>Прозрачность
                <input type="range" id="pe-opacity" min="0" max="100" value="100">
                <span id="pe-opacity-val">100%</span>
              </label>
              <label>Режим
                <select id="pe-blend">
                  ${BLEND_MODES.map(m => `<option value="${m}">${m}</option>`).join("")}
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>
    `;

    this.displayCanvas = this.root.querySelector("#pe-display");
    this.displayCanvas.width = this.state.canvas.width;
    this.displayCanvas.height = this.state.canvas.height;
    this.displayCtx = this.displayCanvas.getContext("2d");

    this.canvasArea = this.root.querySelector("#pe-canvas-area");
    this.layersList = this.root.querySelector("#pe-layers-list");
    this.opacitySlider = this.root.querySelector("#pe-opacity");
    this.opacityVal = this.root.querySelector("#pe-opacity-val");
    this.blendSelect = this.root.querySelector("#pe-blend");
    this.zoomVal = this.root.querySelector("#pe-zoom-val");

    // tool buttons
    this.root.querySelectorAll("[data-tool]").forEach(btn => {
      btn.onclick = () => this.setTool(btn.dataset.tool);
    });
    this.setTool(this.activeTool);

    // color/size
    const colorInput = this.root.querySelector("#pe-color");
    colorInput.oninput = () => { this.color = colorInput.value; };
    const sizeInput = this.root.querySelector("#pe-size");
    const sizeVal = this.root.querySelector("#pe-size-val");
    sizeInput.oninput = () => {
      this.brushSize = +sizeInput.value;
      sizeVal.textContent = this.brushSize;
    };
    this.root.querySelector("#pe-fill").onchange = (e) => {
      this.shapeFill = e.target.checked;
    };

    // undo/redo
    this.root.querySelector("#pe-undo").onclick = () => this.undo();
    this.root.querySelector("#pe-redo").onclick = () => this.redo();

    // import/export
    const impInput = this.root.querySelector("#pe-import-input");
    this.root.querySelector("#pe-import").onclick = () => impInput.click();
    impInput.onchange = () => {
      if (impInput.files[0]) this.importImage(impInput.files[0]);
      impInput.value = "";
    };
    this.root.querySelector("#pe-export").onclick = () => this.exportPNG();

    // zoom
    this.root.querySelector("#pe-zoom-in").onclick = () => this.setZoom(this.zoom * 1.25);
    this.root.querySelector("#pe-zoom-out").onclick = () => this.setZoom(this.zoom / 1.25);
    this.root.querySelector("#pe-zoom-fit").onclick = () => this.fitZoom();

    // layers
    this.root.querySelector("#pe-add-layer").onclick = () => this.addLayer();
    this.opacitySlider.oninput = () => {
      const layer = this.activeLayer();
      if (!layer) return;
      layer.opacity = +this.opacitySlider.value / 100;
      this.opacityVal.textContent = `${this.opacitySlider.value}%`;
      this.renderComposite();
      this.coreCtx.markDirty();
    };
    this.blendSelect.onchange = () => {
      const layer = this.activeLayer();
      if (!layer) return;
      layer.blendMode = this.blendSelect.value;
      this.renderComposite();
      this.coreCtx.markDirty();
    };

    this.attachCanvasEvents();
    this.attachKeyboardEvents();
  }

  attachCanvasEvents() {
    const canvas = this.displayCanvas;

    canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this.onPointerDown(e);
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.isDrawing) return;
      this.onPointerMove(e);
    });
    window.addEventListener("mouseup", (e) => {
      if (!this.isDrawing) return;
      this.onPointerUp(e);
    });
  }

  attachKeyboardEvents() {
    window.addEventListener("keydown", (e) => {
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        this.undo();
        return;
      }
      if (ctrl && (e.key.toLowerCase() === "y" ||
                   (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        this.redo();
        return;
      }
      if (ctrl || e.altKey) return;

      const t = TOOL_KEYS[e.key.toLowerCase()];
      if (t) this.setTool(t);
    });
  }

  getCanvasPoint(e) {
    const rect = this.displayCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * this.displayCanvas.width / rect.width;
    const y = (e.clientY - rect.top) * this.displayCanvas.height / rect.height;
    return { x, y };
  }

  activeLayer() {
    return this.state.layers.find(l => l.id === this.state.activeLayerId);
  }
  activeLayerCtx() {
    return this.layerCtxs.get(this.state.activeLayerId);
  }

  setTool(name) {
    this.activeTool = name;
    this.root.querySelectorAll("[data-tool]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tool === name);
    });
    this.displayCanvas.style.cursor = "crosshair";
  }

  onPointerDown(e) {
    const p = this.getCanvasPoint(e);
    const lctx = this.activeLayerCtx();
    if (!lctx) return;

    if (this.activeTool === "picker") {
      const px = Math.max(0, Math.min(this.displayCanvas.width - 1, Math.floor(p.x)));
      const py = Math.max(0, Math.min(this.displayCanvas.height - 1, Math.floor(p.y)));
      const data = this.displayCtx.getImageData(px, py, 1, 1).data;
      this.color = "#" + [data[0], data[1], data[2]]
        .map(v => v.toString(16).padStart(2, "0")).join("");
      this.root.querySelector("#pe-color").value = this.color;
      return;
    }

    if (this.activeTool === "fill") {
      this.pushHistory();
      this.floodFill(lctx, Math.floor(p.x), Math.floor(p.y), this.color);
      this.renderComposite();
      this.coreCtx.markDirty();
      return;
    }

    this.isDrawing = true;
    this.pushHistory();

    if (this.activeTool === "brush" || this.activeTool === "eraser") {
      this.lastPoint = p;
      this.drawDot(lctx, p.x, p.y, this.activeTool === "eraser");
    } else {
      this.dragStart = p;
      this.preDragSnapshot = lctx.getImageData(
        0, 0, lctx.canvas.width, lctx.canvas.height
      );
      this.drawShape(lctx, this.dragStart, p);
    }
    this.renderComposite();
  }

  onPointerMove(e) {
    const p = this.getCanvasPoint(e);
    const lctx = this.activeLayerCtx();
    if (!lctx) return;

    if (this.activeTool === "brush" || this.activeTool === "eraser") {
      this.drawLine(lctx, this.lastPoint, p, this.activeTool === "eraser");
      this.lastPoint = p;
      this.renderComposite();
    } else {
      if (this.preDragSnapshot) {
        lctx.putImageData(this.preDragSnapshot, 0, 0);
      }
      this.drawShape(lctx, this.dragStart, p);
      this.renderComposite();
    }
  }

  onPointerUp() {
    this.isDrawing = false;
    this.lastPoint = null;
    this.dragStart = null;
    this.preDragSnapshot = null;
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  drawDot(lctx, x, y, erase) {
    lctx.save();
    lctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    lctx.fillStyle = this.color;
    lctx.beginPath();
    lctx.arc(x, y, this.brushSize / 2, 0, Math.PI * 2);
    lctx.fill();
    lctx.restore();
  }

  drawLine(lctx, p1, p2, erase) {
    lctx.save();
    lctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    lctx.strokeStyle = this.color;
    lctx.lineWidth = this.brushSize;
    lctx.lineCap = "round";
    lctx.lineJoin = "round";
    lctx.beginPath();
    lctx.moveTo(p1.x, p1.y);
    lctx.lineTo(p2.x, p2.y);
    lctx.stroke();
    lctx.restore();
  }

  drawShape(lctx, p1, p2) {
    lctx.save();
    lctx.fillStyle = this.color;
    lctx.strokeStyle = this.color;
    lctx.lineWidth = this.brushSize;
    lctx.lineCap = "round";

    if (this.activeTool === "line") {
      lctx.beginPath();
      lctx.moveTo(p1.x, p1.y);
      lctx.lineTo(p2.x, p2.y);
      lctx.stroke();
    } else if (this.activeTool === "rect") {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      lctx.beginPath();
      lctx.rect(x, y, w, h);
      if (this.shapeFill) lctx.fill();
      else lctx.stroke();
    } else if (this.activeTool === "ellipse") {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.abs(p2.x - p1.x) / 2;
      const ry = Math.abs(p2.y - p1.y) / 2;
      lctx.beginPath();
      lctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (this.shapeFill) lctx.fill();
      else lctx.stroke();
    }
    lctx.restore();
  }

  floodFill(lctx, x, y, hex) {
    const w = lctx.canvas.width;
    const h = lctx.canvas.height;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const imgData = lctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    const color = hexToRgba(hex);
    const startIdx = (y * w + x) * 4;
    const target = [
      data[startIdx], data[startIdx + 1],
      data[startIdx + 2], data[startIdx + 3],
    ];
    if (target[0] === color[0] && target[1] === color[1] &&
        target[2] === color[2] && target[3] === color[3]) return;

    const stack = [[x, y]];
    const visited = new Uint8Array(w * h);
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      const idx = cy * w + cx;
      if (visited[idx]) continue;
      visited[idx] = 1;
      const p = idx * 4;
      if (data[p] !== target[0] || data[p + 1] !== target[1] ||
          data[p + 2] !== target[2] || data[p + 3] !== target[3]) continue;
      data[p] = color[0];
      data[p + 1] = color[1];
      data[p + 2] = color[2];
      data[p + 3] = color[3];
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    lctx.putImageData(imgData, 0, 0);
  }

  pushHistory() {
    const lid = this.state.activeLayerId;
    const lctx = this.layerCtxs.get(lid);
    if (!lctx) return;
    const snapshot = lctx.getImageData(0, 0, lctx.canvas.width, lctx.canvas.height);
    this.undoStack.push({ layerId: lid, snapshot });
    if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
    this.redoStack = [];
  }

  undo() {
    const step = this.undoStack.pop();
    if (!step) return;
    const lctx = this.layerCtxs.get(step.layerId);
    if (!lctx) return;
    const current = lctx.getImageData(0, 0, lctx.canvas.width, lctx.canvas.height);
    this.redoStack.push({ layerId: step.layerId, snapshot: current });
    lctx.putImageData(step.snapshot, 0, 0);
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  redo() {
    const step = this.redoStack.pop();
    if (!step) return;
    const lctx = this.layerCtxs.get(step.layerId);
    if (!lctx) return;
    const current = lctx.getImageData(0, 0, lctx.canvas.width, lctx.canvas.height);
    this.undoStack.push({ layerId: step.layerId, snapshot: current });
    lctx.putImageData(step.snapshot, 0, 0);
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  renderComposite() {
    const dctx = this.displayCtx;
    const { width, height, background } = this.state.canvas;
    dctx.clearRect(0, 0, width, height);
    if (background && background !== "transparent") {
      dctx.fillStyle = background;
      dctx.fillRect(0, 0, width, height);
    }
    for (let i = 0; i < this.state.layers.length; i++) {
      const layer = this.state.layers[i];
      if (!layer.visible) continue;
      const lcanvas = this.layerCanvases.get(layer.id);
      if (!lcanvas) continue;
      dctx.globalAlpha = layer.opacity ?? 1;
      dctx.globalCompositeOperation = layer.blendMode || "source-over";
      dctx.drawImage(lcanvas, layer.offsetX || 0, layer.offsetY || 0);
    }
    dctx.globalAlpha = 1;
    dctx.globalCompositeOperation = "source-over";
  }

  renderLayersPanel() {
    this.layersList.innerHTML = "";
    for (let i = this.state.layers.length - 1; i >= 0; i--) {
      const layer = this.state.layers[i];
      const row = document.createElement("div");
      row.className = "pe-layer-row" +
        (layer.id === this.state.activeLayerId ? " active" : "");
      row.innerHTML = `
        <button class="pe-layer-vis" title="Показать/скрыть">${layer.visible ? "👁" : "🚫"}</button>
        <input class="pe-layer-name" value="">
        <button class="pe-layer-up" title="Вверх">↑</button>
        <button class="pe-layer-down" title="Вниз">↓</button>
        <button class="pe-layer-del" title="Удалить">✕</button>
      `;
      const nameInput = row.querySelector(".pe-layer-name");
      nameInput.value = layer.name;
      nameInput.onchange = () => {
        layer.name = nameInput.value.trim() || "Layer";
        nameInput.value = layer.name;
        this.coreCtx.markDirty();
      };
      row.querySelector(".pe-layer-vis").onclick = (e) => {
        e.stopPropagation();
        layer.visible = !layer.visible;
        this.renderLayersPanel();
        this.renderComposite();
        this.coreCtx.markDirty();
      };
      row.querySelector(".pe-layer-up").onclick = (e) => {
        e.stopPropagation();
        this.moveLayer(layer.id, +1);
      };
      row.querySelector(".pe-layer-down").onclick = (e) => {
        e.stopPropagation();
        this.moveLayer(layer.id, -1);
      };
      row.querySelector(".pe-layer-del").onclick = (e) => {
        e.stopPropagation();
        this.deleteLayer(layer.id);
      };
      row.onclick = () => {
        this.state.activeLayerId = layer.id;
        this.renderLayersPanel();
      };
      this.layersList.appendChild(row);
    }
    this.updateLayerProps();
  }

  updateLayerProps() {
    const layer = this.activeLayer();
    if (!layer) return;
    this.opacitySlider.value = Math.round((layer.opacity ?? 1) * 100);
    this.opacityVal.textContent = `${this.opacitySlider.value}%`;
    this.blendSelect.value = layer.blendMode || "source-over";
  }

  addLayer() {
    const { width, height } = this.state.canvas;
    const lid = "l_" + Math.random().toString(16).slice(2, 10);
    const layer = {
      id: lid,
      name: `Layer ${this.state.layers.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: "source-over",
      offsetX: 0,
      offsetY: 0,
      width,
      height,
    };
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    this.layerCanvases.set(lid, canvas);
    this.layerCtxs.set(lid, canvas.getContext("2d"));

    this.state.layers.push(layer);
    this.state.activeLayerId = lid;
    this.renderLayersPanel();
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  deleteLayer(lid) {
    if (this.state.layers.length <= 1) {
      this.coreCtx.toast("Нельзя удалить последний слой", "error");
      return;
    }
    const idx = this.state.layers.findIndex(l => l.id === lid);
    this.state.layers = this.state.layers.filter(l => l.id !== lid);
    this.layerCanvases.delete(lid);
    this.layerCtxs.delete(lid);
    if (this.state.activeLayerId === lid) {
      this.state.activeLayerId = this.state.layers[Math.max(0, idx - 1)].id;
    }
    fetch(
      `/api/${this.tool.slug}/projects/${this.project.id}/layers/${lid}`,
      { method: "DELETE" }
    ).catch(() => {});
    this.renderLayersPanel();
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  moveLayer(lid, direction) {
    const idx = this.state.layers.findIndex(l => l.id === lid);
    if (idx < 0) return;
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= this.state.layers.length) return;
    const [layer] = this.state.layers.splice(idx, 1);
    this.state.layers.splice(newIdx, 0, layer);
    this.renderLayersPanel();
    this.renderComposite();
    this.coreCtx.markDirty();
  }

  async importImage(file) {
    try {
      const bmp = await createImageBitmap(file);
      const lctx = this.activeLayerCtx();
      if (!lctx) return;
      this.pushHistory();
      const scale = Math.min(
        this.state.canvas.width / bmp.width,
        this.state.canvas.height / bmp.height,
        1
      );
      const w = bmp.width * scale;
      const h = bmp.height * scale;
      const x = (this.state.canvas.width - w) / 2;
      const y = (this.state.canvas.height - h) / 2;
      lctx.drawImage(bmp, x, y, w, h);
      this.renderComposite();
      this.coreCtx.markDirty();
      this.coreCtx.toast(`Импортировано: ${file.name}`);
    } catch (e) {
      this.coreCtx.toast(`Ошибка импорта: ${e.message}`, "error");
    }
  }

  exportPNG() {
    this.displayCanvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${this.project.name}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  setZoom(z) {
    this.zoom = Math.max(0.1, Math.min(8, z));
    this.displayCanvas.style.width = `${this.state.canvas.width * this.zoom}px`;
    this.displayCanvas.style.height = `${this.state.canvas.height * this.zoom}px`;
    this.zoomVal.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  fitZoom() {
    if (!this.canvasArea) return;
    const aw = this.canvasArea.clientWidth - 40;
    const ah = this.canvasArea.clientHeight - 40;
    const z = Math.min(
      aw / this.state.canvas.width,
      ah / this.state.canvas.height,
      1
    );
    this.setZoom(Math.max(0.1, z));
  }

  async init() {
    await this.loadLayers();
    this.buildUI();
    this.fitZoom();
    this.renderComposite();
    this.renderLayersPanel();
  }
}

function hexToRgba(hex) {
  hex = hex.replace("#", "");
  if (hex.length === 3) hex = hex.split("").map(c => c + c).join("");
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}