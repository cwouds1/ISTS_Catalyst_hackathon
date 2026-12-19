// Pull-up bottom sheet: drag, swipe, tap or keyboard. Used by both modes.
export function initSheet({ sheet, head, body, mode }) {
  let open = false, drag = null;
  const closedY = () => sheet.offsetHeight - head.offsetHeight;
  const place = (y, animate) => {
    sheet.style.transition = animate ? "transform .3s cubic-bezier(.2,.8,.2,1)" : "none";
    sheet.style.transform = `translateY(${y}px)`;
  };
  function setOpen(v, animate = true) {
    open = v;
    place(v ? 0 : closedY(), animate);
    sheet.classList.toggle("open", v);
    head.setAttribute("aria-expanded", String(v));
    body.inert = !v;                       // hidden fields can't be tabbed into while collapsed
  }
  head.addEventListener("pointerdown", (e) => {
    drag = { startY: e.clientY, base: open ? 0 : closedY(), moved: 0, lastY: e.clientY, lastT: performance.now(), v: 0 };
    try { head.setPointerCapture(e.pointerId); } catch {}
  });
  head.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    drag.moved = Math.max(drag.moved, Math.abs(dy));
    const now = performance.now();
    drag.v = (e.clientY - drag.lastY) / Math.max(1, now - drag.lastT);   // px per ms (negative = up)
    drag.lastY = e.clientY; drag.lastT = now;
    place(Math.min(closedY(), Math.max(0, drag.base + dy)), false);
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved < 6) return setOpen(!open);                              // a tap toggles
    const y = Math.min(closedY(), Math.max(0, d.base + (e.clientY - d.startY)));
    if (Math.abs(d.v) > 0.4) return setOpen(d.v < 0);                    // a quick flick decides
    setOpen(y < closedY() / 2);                                          // otherwise nearest end
  };
  head.addEventListener("pointerup", endDrag);
  head.addEventListener("pointercancel", endDrag);
  head.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); }
    if (e.key === "ArrowUp") setOpen(true);
    if (e.key === "ArrowDown") setOpen(false);
  });
  const remeasure = () => setOpen(open, false);
  window.addEventListener("resize", remeasure);
  new MutationObserver(remeasure).observe(mode, { attributes: true, attributeFilter: ["hidden"] });          // mode shown
  new MutationObserver(remeasure).observe(document.body, { attributes: true, attributeFilter: ["hidden"] }); // login confirmed
  setOpen(false, false);
  return { setOpen, isOpen: () => open };
}
