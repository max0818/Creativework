export default {
  id: "movie",
  slug: "MovieConst",
  name: "MovieConst",
  icon: "🎬",
  description: "Видеоредактор — таймлайн, нарезка, склейка, транскод",
  createProject() {
    return { timeline: [], tracks: [] };
  },
};