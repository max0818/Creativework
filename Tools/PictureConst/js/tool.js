export default {
  id: "picture",
  slug: "PictureConst",
  name: "PictureConst",
  icon: "🖼️",
  description: "Редактор изображений — слои, кисти, фильтры, экспорт",
  createProject() {
    return { canvas: { width: 1920, height: 1080 }, layers: [] };
  },
};