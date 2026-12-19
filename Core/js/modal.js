import { el } from "./utils.js";

export const DISMISS = Symbol("dismiss");

export function openModal({
  title = "",
  content = "",
  actions = [],
  size = "md",
  closable = true,
  className = "",
  onClose,
} = {}) {
  let closeFn = null;

  const promise = new Promise((resolve) => {
    const prevActive = document.activeElement;
    const backdrop = el("div", { class: "modal-backdrop" });
    const dialog = el("div", {
      class: `modal modal-${size} ${className}`.trim(),
      role: "dialog",
      "aria-modal": "true",
    });

    // header
    const header = el("div", { class: "modal-header" });
    header.appendChild(el("h2", { class: "modal-title", text: title }));
    if (closable) {
      header.appendChild(
        el("button", {
          class: "modal-close",
          type: "button",
          "aria-label": "Закрыть",
          text: "×",
          onClick: () => close(DISMISS),
        })
      );
    }
    dialog.appendChild(header);

    // body
    const body = el("div", { class: "modal-body" });
    if (content instanceof Node) {
      body.appendChild(content);
    } else if (typeof content === "string" && content.length) {
      const p = document.createElement("p");
      p.textContent = content;
      p.style.whiteSpace = "pre-line";
      body.appendChild(p);
    }
    dialog.appendChild(body);

    // footer
    if (actions.length) {
      const footer = el("div", { class: "modal-footer" });
      for (const act of actions) {
        const kindClass =
          act.kind === "primary"
            ? "btn-primary"
            : act.kind === "danger"
            ? "btn-danger"
            : "";
        const btn = el("button", {
          class: `btn ${kindClass}`.trim(),
          type: "button",
          text: act.label,
          onClick: async () => {
            let result;
            if (act.onClick) {
              try {
                result = await act.onClick();
              } catch (e) {
                console.error(e);
                return;
              }
              if (result === false) return;
            }
            close(act.value !== undefined ? act.value : result);
          },
        });
        if (act.disabled) btn.disabled = true;
        footer.appendChild(btn);
      }
      dialog.appendChild(footer);
    }

    backdrop.appendChild(dialog);

    let closed = false;
    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKeydown);
      backdrop.classList.add("modal-leaving");
      setTimeout(() => {
        backdrop.remove();
        if (!document.querySelector(".modal-backdrop")) {
          document.body.classList.remove("modal-open");
        }
        if (prevActive && typeof prevActive.focus === "function") {
          try { prevActive.focus(); } catch (_) {}
        }
        resolve(result);
        if (onClose) onClose(result);
      }, 150);
    }
    closeFn = close;

    function onKeydown(e) {
      if (e.key === "Escape" && closable) {
        e.preventDefault();
        close(DISMISS);
      }
    }

    if (closable) {
      backdrop.addEventListener("mousedown", (e) => {
        if (e.target === backdrop) close(DISMISS);
      });
      document.addEventListener("keydown", onKeydown);
    }

    document.body.appendChild(backdrop);
    document.body.classList.add("modal-open");

    requestAnimationFrame(() => {
      backdrop.classList.add("modal-visible");
      const focusable = dialog.querySelector(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
      );
      if (focusable) focusable.focus();
    });
  });

  promise.close = (result = DISMISS) => closeFn && closeFn(result);
  return promise;
}

export function confirmModal({
  title = "Подтверждение",
  message = "",
  confirmText = "ОК",
  cancelText = "Отмена",
  danger = false,
} = {}) {
  return openModal({
    title,
    content: message,
    size: "sm",
    actions: [
      { label: cancelText, value: false },
      { label: confirmText, kind: danger ? "danger" : "primary", value: true },
    ],
  }).then((r) => r === true);
}

export function alertModal({
  title = "Уведомление",
  message = "",
  okText = "ОК",
} = {}) {
  return openModal({
    title,
    content: message,
    size: "sm",
    actions: [{ label: okText, kind: "primary" }],
  });
}

export function promptModal({
  title = "Ввод",
  label = "",
  value = "",
  placeholder = "",
  confirmText = "ОК",
  cancelText = "Отмена",
  validate,
} = {}) {
  const input = el("input", {
    type: "text",
    class: "input",
    value,
    placeholder,
  });
  const errorEl = el("div", { class: "form-error", hidden: "hidden" });
  const wrapper = el("div", { class: "form-field" }, [
    label ? el("label", { class: "form-label", text: label }) : null,
    input,
    errorEl,
  ]);

  return openModal({
    title,
    content: wrapper,
    size: "sm",
    actions: [
      { label: cancelText, value: null },
      {
        label: confirmText,
        kind: "primary",
        onClick: () => {
          const v = input.value;
          if (validate) {
            const err = validate(v);
            if (err) {
              errorEl.textContent = err;
              errorEl.hidden = false;
              input.focus();
              return false;
            }
          }
          return v;
        },
      },
    ],
  }).then((r) => (r === DISMISS ? null : r));
}