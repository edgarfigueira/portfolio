/**
 * Non-blocking ARIA live toast notifications (replaces browser alert()).
 */

const region = document.getElementById("toast-region");

export function showToast(message, type = "info", durationMs = 3600) {
  if (!region) return;
  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  el.setAttribute("role", "status");
  el.textContent = message;
  region.appendChild(el);

  window.setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-6px)";
    el.style.transition = "opacity 200ms ease, transform 200ms ease";
    window.setTimeout(() => el.remove(), 220);
  }, durationMs);
}
