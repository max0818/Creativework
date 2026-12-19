export function renderBreadcrumbs(container, items) {
  container.innerHTML = "";
  container.className = "breadcrumbs";
  items.forEach((it, i) => {
    if (i > 0) {
      const sep = document.createElement("span");
      sep.className = "breadcrumbs-sep";
      sep.textContent = "›";
      container.appendChild(sep);
    }
    if (it.href && i < items.length - 1) {
      const a = document.createElement("a");
      a.href = it.href;
      a.textContent = it.label;
      container.appendChild(a);
    } else {
      const span = document.createElement("span");
      span.className = i === items.length - 1 ? "breadcrumbs-current" : "";
      span.textContent = it.label;
      container.appendChild(span);
    }
  });
}