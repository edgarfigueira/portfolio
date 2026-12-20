/**
 * Non-blocking ARIA live toast notifications (supports optional click-to-open action for alerts).
 */

const region = document.getElementById("toast-region");

export function showToast(message, type = "info", durationMs = 3600, options = null) {
  if (!region) return;
  const el = document.createElement(options?.onClick ? "button" : "div");
  if (el.tagName === "BUTTON") el.type = "button";
  el.className = `toast toast--${type}${options?.onClick ? " is-clickable" : ""}`;
  el.setAttribute("role", "status");

  if (options?.actionLabel) {
    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    const actionSpan = document.createElement("span");
    actionSpan.className = "toast-action-label";
    actionSpan.textContent = options.actionLabel;
    el.appendChild(textSpan);
    el.appendChild(actionSpan);
  } else {
    el.textContent = message;
  }

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    el.style.opacity = "0";
    el.style.transform = "translateY(-6px)";
    el.style.transition = "opacity 200ms ease, transform 200ms ease";
    window.setTimeout(() => el.remove(), 220);
  };

  if (options?.onClick) {
    el.addEventListener("click", () => {
      dismiss();
      options.onClick();
    });
  }

  region.appendChild(el);
  window.setTimeout(dismiss, durationMs);
}
