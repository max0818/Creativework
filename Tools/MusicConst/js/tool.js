export default {
  id: "music",
  slug: "MusicConst",
  name: "MusicConst",
  icon: "🎵",
  description: "DAW — дорожки, таймлайн, микширование, экспорт",
  createProject() {
    return { bpm: 120, tracks: [] };
  },
};