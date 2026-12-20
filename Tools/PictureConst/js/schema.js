export const entitySchema = {
  type: "layer",
  title: "Слой",
  fields: [
    { key: "assetId", label: "Изображение", type: "assetRef", accept: "image", required: false },
    { key: "x", label: "X", type: "number", default: 0, step: 1 },
    { key: "y", label: "Y", type: "number", default: 0, step: 1 },
    { key: "width", label: "Ширина", type: "number", default: 0, min: 0, step: 1, hint: "0 — по размеру ассета" },
    { key: "height", label: "Высота", type: "number", default: 0, min: 0, step: 1, hint: "0 — по размеру ассета" },
    { key: "opacity", label: "Прозрачность", type: "slider", min: 0, max: 100, step: 1, default: 100 },
    { key: "rotation", label: "Поворот (°)", type: "number", default: 0, min: -360, max: 360, step: 1 },
  ],
};

export const settingsSchema = {
  fields: [
    { key: "canvasWidth", label: "Ширина холста", type: "number", default: 1920, min: 16, max: 8192 },
    { key: "canvasHeight", label: "Высота холста", type: "number", default: 1080, min: 16, max: 8192 },
    { key: "backgroundColor", label: "Цвет фона", type: "color", default: "#000000" },
  ],
};