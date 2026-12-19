import { el, formatSize } from "./utils.js";
import { openModal, confirmModal, DISMISS } from "./modal.js";
import { toastSuccess, toastError } from "./toast.js";
import { apiPost, api } from "./api.js";
import { RenderClient } from "./render.js";
import { openExportModal } from "./export-modal.js";

export async function openRenderModal({ toolDir, projectId, projectName }) {
  const client = new RenderClient({ toolDir, projectId });

  const content = el("div", { class: "render-modal" });

  const stageRow = el("div", { class: "render-stage" });
  const stageText = el("span", { class: "render-stage-text", text: "Подготовка…" });
  stageRow.appendChild(stageText);
  content.appendChild(stageRow);

  const progressWrap = el("div", { class: "render-progress" });
  const progressBar = el("div", { class: "render-progress-bar" });
  progressBar.style.width = "0%";
  progressWrap.appendChild(progressBar);
  content.appendChild(progressWrap);

  const percentEl = el("div", { class: "render-percent", text: "0%" });
  content.appendChild(percentEl);

  const resultBox = el("div", { class: "render-result", hidden: "hidden" });
  content.appendChild(resultBox);

  const state = { result: null, percent: 0, finished: false };

  function updateProgress(pct) {
    pct = Math.max(0, Math.min(100, pct || 0));
    state.percent = pct;
    progressBar.style.width = pct + "%";
    percentEl.textContent = pct.toFixed(1) + "%";
  }

  function renderActions() {
    return [
      {
        label: "Отмена",
        onClick: async () => {
          if (state.finished) return true;
          const ok = await client.cancel();
          if (!ok) {
            toastError("Не удалось отменить");
            return false;
          }
          stageText.textContent = "Отмена…";
          return false; // modal остаётся до события cancelled
        },
        disabled: state.finished,
      },
      {
        label: "Экспортировать",
        kind: "primary",
        disabled: !state.result,
        onClick: async () => {
          if (!state.result) return false;
          await openExportModal({
            toolDir,
            projectId,
            jobId: client._lastJobId || state.result.jobId,
            result: state.result,
            defaultName: projectName || "export",
          });
          return false; // stay on render modal
        },
      },
    ];
  }

  const modalPromise = openModal({
    title: "Рендер",
    content,
    size: "md",
    closable: true,
    actions: renderActions(),
  });

  const unsub = client.onEvent((ev) => {
    if (ev.type === "state") {
      if (ev.status === "running") stageText.textContent = ev.stage || "Рендер…";
      if (ev.status === "done" && ev.percent) updateProgress(ev.percent);
      if (ev.status === "error") stageText.textContent = "Ошибка";
      if (ev.status === "cancelled") stageText.textContent = "Отменено";
      return;
    }
    if (ev.type === "progress") {
      updateProgress(ev.percent);
      if (ev.stage) stageText.textContent = ev.stage;
      return;
    }
    if (ev.type === "done") {
      state.finished = true;
      state.result = { ...ev.result, jobId: ev.jobId || client._lastJobId };
      updateProgress(100);
      stageText.textContent = "Готово";
      resultBox.hidden = false;
      resultBox.innerHTML = "";
      resultBox.appendChild(el("div", { class: "render-result-title", text: "Результат готов" }));
      resultBox.appendChild(el("div", { class: "render-result-name", text: ev.result.name }));
      resultBox.appendChild(el("div", { class: "render-result-hint", text: "Нажмите «Экспортировать», чтобы скачать файл." }));
      // Re-render actions
      const footer = content.closest(".modal").querySelector(".modal-footer");
      if (footer) {
        footer.innerHTML = "";
        const acts = renderActions();
        for (const act of acts) {
          footer.appendChild(el("button", {
            type: "button",
            class: "btn " + (act.kind === "primary" ? "btn-primary" : act.kind === "danger" ? "btn-danger" : ""),
            text: act.label,
            disabled: act.disabled,
            onClick: async () => {
              const res = act.onClick ? await act.onClick() : undefined;
              if (res === true) modalPromise.close(DISMISS);
            },
          }));
        }
      }
      return;
    }
    if (ev.type === "error") {
      state.finished = true;
      stageText.textContent = "Ошибка";
      resultBox.hidden = false;
      resultBox.innerHTML = "";
      resultBox.appendChild(el("div", { class: "render-result-error", text: ev.message || "Ошибка рендера" }));
      toastError("Рендер не удался: " + (ev.message || ""));
      return;
    }
    if (ev.type === "cancelled") {
      state.finished = true;
      stageText.textContent = "Отменено";
      toastSuccess("Рендер отменён");
      setTimeout(() => modalPromise.close(DISMISS), 400);
      return;
    }
  });

  try {
    const jobId = await client.start();
    client._lastJobId = jobId;
  } catch (e) {
    state.finished = true;
    stageText.textContent = "Ошибка запуска";
    resultBox.hidden = false;
    resultBox.innerHTML = "";
    resultBox.appendChild(el("div", { class: "render-result-error", text: e.message }));
    toastError("Не удалось запустить рендер: " + e.message);
  }

  try {
    await modalPromise;
  } finally {
    unsub();
    client.dispose();
  }
}