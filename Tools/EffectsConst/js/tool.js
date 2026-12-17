export default {
  id: "effects",
  slug: "EffectsConst",
  name: "EffectsConst",
  icon: "✨",
  description: "Композитор эффектов — слои, анимация, переходы",
  createProject() {
    return { composition: { width: 1920, height: 1080, fps: 30 }, layers: [] };
  },
};