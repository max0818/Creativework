export function openModal({ title, body, actions }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const modal = document.createElement("div");
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-head"><h3></h3></div>
      <div class="modal-body"></div>
      <div class="modal-foot"></div>
    `;
    modal.querySelector("h3").textContent = title || "";
    const bodyEl = modal.querySelector(".modal-body");
    if (typeof body === "string") bodyEl.innerHTML = body;
    else if (body instanceof HTMLElement) bodyEl.appendChild(body);

    const foot = modal.querySelector(".modal-foot");
    (actions || []).forEach(a => {
      const btn = document.createElement("button");
      btn.className = "btn " + (a.className || "");
      btn.textContent = a.label;
      btn.onclick = () => close(a.value);
      foot.appendChild(btn);
    });

    function close(val) {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(val);
    }
    function onKey(e) {
      if (e.key === "Escape") close(null);
    }
    backdrop.onclick = (e) => { if (e.target === backdrop) close(null); };
    document.addEventListener("keydown", onKey);

    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
  });
}

export function promptModal(title, defaultValue = "", placeholder = "") {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const modal = document.createElement("div");
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-head"><h3></h3></div>
      <div class="modal-body"></div>
      <div class="modal-foot">
        <button class="btn" data-act="cancel">Отмена</button>
        <button class="btn btn-primary" data-act="ok">ОК</button>
      </div>
    `;
    modal.querySelector("h3").textContent = title;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "modal-input";
    input.value = defaultValue || "";
    input.placeholder = placeholder;
    modal.querySelector(".modal-body").appendChild(input);

    function close(val) {
      document.removeEventListener("keydown", onKey, true);
      backdrop.remove();
      resolve(val);
    }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); close(null); }
    }
    modal.querySelector('[data-act="cancel"]').onclick = () => close(null);
    modal.querySelector('[data-act="ok"]').onclick = () => close(input.value);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); close(input.value); }
    });
    backdrop.onclick = (e) => { if (e.target === backdrop) close(null); };
    document.addEventListener("keydown", onKey, true);

    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    input.focus();
    input.select();
  });
}

export function confirmModal(title, message, confirmLabel = "Удалить", danger = true) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const modal = document.createElement("div");
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-head"><h3></h3></div>
      <div class="modal-body"><p></p></div>
      <div class="modal-foot">
        <button class="btn" data-act="cancel">Отмена</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-act="ok"></button>
      </div>
    `;
    modal.querySelector("h3").textContent = title;
    modal.querySelector(".modal-body p").textContent = message;
    modal.querySelector('[data-act="ok"]').textContent = confirmLabel;

    function close(val) {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(val);
    }
    function onKey(e) {
      if (e.key === "Escape") close(false);
    }
    modal.querySelector('[data-act="cancel"]').onclick = () => close(false);
    modal.querySelector('[data-act="ok"]').onclick = () => close(true);
    backdrop.onclick = (e) => { if (e.target === backdrop) close(false); };
    document.addEventListener("keydown", onKey);

    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
  });
}