import { toastError } from "./toast.js";

export function createAutosaver(store, { debounceMs = 1500, onError } = {}) {
  let timer = null;

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      runSave();
    }, debounceMs);
  }

  async function runSave() {
    if (!store.dirty) return;
    try {
      await store.save();
    } catch (e) {
      if (onError) onError(e);
      else toastError("Не удалось сохранить: " + e.message);
    }
  }

  const unsub = store.subscribe(() => {
    if (store.dirty) schedule();
  });

  function onBeforeUnload(e) {
    if (!store.dirty) return;
    try {
      const blob = new Blob([JSON.stringify(store.state)], {
        type: "application/json",
      });
      navigator.sendBeacon(
        `/api/projects/${store.toolDir}/${store.projectId}/save`,
        blob
      );
    } catch (_) {}
    e.preventDefault();
    e.returnValue = "";
  }

  window.addEventListener("beforeunload", onBeforeUnload);

  return {
    saveNow: runSave,
    dispose() {
      unsub();
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timer) clearTimeout(timer);
    },
  };
}