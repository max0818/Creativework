export const APP_VERSION = "0.1.0";

export const TOOLS = [
  {
    id: "picture",
    dir: "PictureConst",
    title: "PictureConst",
    subtitle: "Редактор слоёв и композиций",
    icon: "image",
    path: "/PictureConst/",
  },
  {
    id: "music",
    dir: "MusicConst",
    title: "MusicConst",
    subtitle: "Треки и микширование",
    icon: "music",
    path: "/MusicConst/",
  },
  {
    id: "effects",
    dir: "EffectsConst",
    title: "EffectsConst",
    subtitle: "Композиции и эффекты",
    icon: "sparkles",
    path: "/EffectsConst/",
  },
  {
    id: "movie",
    dir: "MovieConst",
    title: "MovieConst",
    subtitle: "Сцены и монтаж",
    icon: "film",
    path: "/MovieConst/",
  },
];

export const TOOL_BY_DIR = Object.fromEntries(TOOLS.map((t) => [t.dir, t]));