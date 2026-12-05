/**
 * Unified responsive panel controller:
 * - Mobile (< 768px): draggable 3-snap Bottom Sheet (closed / half / full)
 * - Tablet (768px - 1023px): collapsible left floating drawer (closed by default)
 * - Desktop (>= 1024px): collapsible left floating panel (open by default)
 */

export function initSheetController() {
  const sheet = document.getElementById("control-sheet");
  const scrim = document.getElementById("sheet-scrim");
  const handleZone = document.getElementById("sheet-handle");
  const toggleBtn = document.getElementById("panel-toggle-btn");
  const closeBtn = document.getElementById("sheet-close-btn");
  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
  const tabPanels = Array.from(document.querySelectorAll(".tab-panel"));

  let snap = window.innerWidth >= 1024 ? "full" : "closed";

  function isMobile() {
    return window.innerWidth < 768;
  }

  function applySnap(nextSnap) {
    snap = nextSnap;
    sheet.dataset.snap = snap;
    sheet.style.transform = "";

    const isOpen = snap !== "closed";
    document.body.classList.toggle("panel-open", isOpen);
    toggleBtn?.setAttribute("aria-expanded", String(isOpen));
    sheet.setAttribute("aria-hidden", String(!isOpen));

    // Only show backdrop scrim on mobile when sheet is fully expanded
    // (In half mode, user can see & pan the upper half of the map live!)
    const showScrim = isMobile() && snap === "full";
    scrim?.classList.toggle("is-visible", showScrim);
  }

  function open(preferredSnap) {
    const target = preferredSnap || (isMobile() ? "half" : "full");
    applySnap(target);
  }

  function close() {
    applySnap("closed");
  }

  function toggle() {
    if (snap === "closed") open();
    else close();
  }

  function setActiveTab(tabId) {
    for (const btn of tabBtns) {
      const selected = btn.dataset.tab === tabId;
      btn.setAttribute("aria-selected", String(selected));
    }
    for (const panel of tabPanels) {
      panel.classList.toggle("is-active", panel.dataset.panel === tabId);
    }
  }

  /* ---------- Button & Scrim Events ---------- */

  toggleBtn?.addEventListener("click", toggle);
  closeBtn?.addEventListener("click", close);
  scrim?.addEventListener("click", close);

  for (const btn of tabBtns) {
    btn.addEventListener("click", () => {
      setActiveTab(btn.dataset.tab);
      if (snap === "closed") open();
    });
  }

  /* ---------- Touch / Pointer Drag Gesture for Mobile Bottom Sheet ---------- */

  let dragging = false;
  let startY = 0;
  let startTranslatePct = 0;
  let currentTranslatePct = 0;

  function snapToPct(s) {
    if (s === "full") return 0;
    if (s === "half") return 42;
    return 105;
  }

  handleZone?.addEventListener("pointerdown", (e) => {
    if (!isMobile()) return;
    dragging = true;
    startY = e.clientY;
    startTranslatePct = snapToPct(snap);
    currentTranslatePct = startTranslatePct;
    sheet.classList.add("is-dragging");
    handleZone.setPointerCapture(e.pointerId);
  });

  handleZone?.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const sheetH = sheet.getBoundingClientRect().height || 1;
    const deltaY = e.clientY - startY;
    const deltaPct = (deltaY / sheetH) * 100;
    currentTranslatePct = Math.max(0, Math.min(105, startTranslatePct + deltaPct));
    sheet.style.transform = `translateY(${currentTranslatePct}%)`;
  });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove("is-dragging");

    if (currentTranslatePct < 22) {
      applySnap("full");
    } else if (currentTranslatePct < 70) {
      applySnap("half");
    } else {
      applySnap("closed");
    }
  }

  handleZone?.addEventListener("pointerup", endDrag);
  handleZone?.addEventListener("pointercancel", endDrag);

  // Double-tap handle toggles half <-> full on mobile
  handleZone?.addEventListener("dblclick", () => {
    if (!isMobile()) return;
    applySnap(snap === "full" ? "half" : "full");
  });

  // Keep layout coherent across viewport orientation / resize changes
  window.addEventListener("resize", () => {
    if (!isMobile() && snap === "half") {
      applySnap("full");
    } else {
      applySnap(snap);
    }
  });

  // Initialize state
  applySnap(snap);

  return { open, close, toggle, setActiveTab, getSnap: () => snap };
}
