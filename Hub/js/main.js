const grid = document.getElementById("tools-grid");
const statusLine = document.getElementById("status-line");

async function api(path, opts) {
  const res = await fetch(path, opts);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

function fmtSize(bytes) {
  if (!bytes) return "0 Б";
  const u = ["Б", "КБ", "МБ", "ГБ"];
  let i = 0;
  while (bytes >= 1024 && i < u.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(bytes < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  });
}

function showToast(msg, kind = "") {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function renderCard(t) {
  const card = document.createElement("div");
  card.className = "tool-card";

  const head = document.createElement("div");
  head.className = "tool-head";
  head.innerHTML = `
    <span class="tool-icon">${t.icon || "🧩"}</span>
    <div>
      <h2 class="tool-title"></h2>
      <p class="tool-desc"></p>
    </div>
  `;
  head.querySelector(".tool-title").textContent = t.name || t.slug;
  head.querySelector(".tool-desc").textContent = t.description || "";
  card.appendChild(head);

  const stats = document.createElement("div");
  stats.className = "tool-stats";
  stats.innerHTML = `
    <div class="stat"><span class="label">Проектов</span><span class="value">${t.projects}</span></div>
    <div class="stat"><span class="label">Занято</span><span class="value">${fmtSize(t.size)}</span></div>
    <div class="stat"><span class="label">В корзине</span><span class="value">${t.trash} (${fmtSize(t.trash_size)})</span></div>
    <div class="stat"><span class="label">Slug</span><span class="value">${t.slug}</span></div>
  `;
  card.appendChild(stats);

  const last = document.createElement("div");
  last.className = "tool-last";
  if (t.last) {
    last.innerHTML = `Последний: <strong>${t.last.name}</strong> · ${fmtDate(t.last.updated)}`;
  } else {
    last.textContent = "Проектов пока нет";
  }
  card.appendChild(last);

  const actions = document.createElement("div");
  actions.className = "tool-actions";

  const openBtn = document.createElement("button");
  openBtn.className = "btn btn-primary";
  openBtn.textContent = "Открыть";
  openBtn.onclick = () => { location.href = `/${t.slug}/`; };
  actions.appendChild(openBtn);

  if (t.last) {
    const contBtn = document.createElement("button");
    contBtn.className = "btn";
    contBtn.textContent = "Продолжить";
    contBtn.onclick = () => { location.href = `/${t.slug}/edit/${t.last.id}`; };
    actions.appendChild(contBtn);
  }

  if (t.trash > 0) {
    const trashBtn = document.createElement("button");
    trashBtn.className = "btn btn-danger";
    trashBtn.textContent = `Корзина (${t.trash})`;
    trashBtn.onclick = () => { location.href = `/${t.slug}/`; };
    actions.appendChild(trashBtn);
  }

  card.appendChild(actions);
  return card;
}

async function loadHub() {
  try {
    const data = await api("/api/hub/info");
    grid.innerHTML = "";
    if (!data.tools.length) {
      grid.innerHTML = `<div class="empty-state">
        Инструменты не найдены. Добавьте папку в <code>Tools/</code> с файлом <code>tool.json</code>.
      </div>`;
    } else {
      data.tools.forEach(t => grid.appendChild(renderCard(t)));
    }
    statusLine.textContent = `Инструментов: ${data.tools.length} · версия ${data.version}`;
  } catch (e) {
    statusLine.textContent = `Ошибка: ${e.message}`;
    showToast(`Не удалось загрузить данные: ${e.message}`, "error");
  }
}

document.getElementById("btn-cache-clear").addEventListener("click", async () => {
  if (!confirm("Очистить временные файлы всех инструментов? Корзина не затрагивается.")) return;
  try {
    const res = await api("/api/hub/cache/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    showToast(`Очищено объектов: ${res.cleared}`);
    loadHub();
  } catch (e) {
    showToast(`Ошибка: ${e.message}`, "error");
  }
});

loadHub();