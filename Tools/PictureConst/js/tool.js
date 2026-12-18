import { PictureEditor } from "./editor.js";

export default {
  id: "picture",
  slug: "PictureConst",
  name: "PictureConst",
  icon: "🖼️",
  description: "Редактор изображений — слои, кисти, фильтры, экспорт",

  createProject() {
    const lid = "l_" + Math.random().toString(16).slice(2, 10);
    return {
      canvas: { width: 1920, height: 1080, background: "#ffffff" },
      layers: [{
        id: lid,
        name: "Layer 1",
        visible: true,
        opacity: 1,
        blendMode: "source-over",
        offsetX: 0,
        offsetY: 0,
        width: 1920,
        height: 1080,
      }],
      activeLayerId: lid,
    };
  },

  async renderEditor(project, root, ctx) {
    const editor = new PictureEditor(project, root, ctx);
    await editor.init();
  },
};