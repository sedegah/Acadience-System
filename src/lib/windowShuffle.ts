/**
 * Tactile window-manager shuffle controller for marketing stage stacks.
 * Hovering or clicking any lower-z `.wo-win` computes the shortest escape vector
 * clear of higher-z windows, slides it out via `@keyframes wo-wround`, promotes its
 * z-index at the midpoint, and glides it back on top of the stack.
 */
export function shuffleWindowToFront(winEl: HTMLElement) {
  const stage = winEl.closest<HTMLElement>(".wo-stage");
  if (!stage || winEl.dataset.animating === "1") return;

  const wins = Array.from(stage.querySelectorAll<HTMLElement>(".wo-win"));
  if (wins.length < 2) return;

  const myZ = Number(winEl.dataset.z || getComputedStyle(winEl).zIndex || 1);
  const maxZ = Math.max(...wins.map((w) => Number(w.dataset.z || getComputedStyle(w).zIndex || 1)));
  if (myZ >= maxZ) return;

  const r1 = winEl.getBoundingClientRect();
  let bestDx = 0;
  let bestDy = 0;

  for (const other of wins) {
    if (other === winEl) continue;
    const oz = Number(other.dataset.z || getComputedStyle(other).zIndex || 1);
    if (oz <= myZ) continue;
    const r2 = other.getBoundingClientRect();
    const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
    const oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
    if (ox > 4 && oy > 4) {
      const c1x = r1.left + r1.width / 2;
      const c2x = r2.left + r2.width / 2;
      const c1y = r1.top + r1.height / 2;
      const c2y = r2.top + r2.height / 2;
      if (ox < oy) {
        const dirX = c1x <= c2x ? -1 : 1;
        bestDx = dirX * Math.min(ox + 26, 150);
        bestDy = (c1y <= c2y ? -1 : 1) * Math.min(ox * 0.26, 36);
      } else {
        const dirY = c1y <= c2y ? -1 : 1;
        bestDy = dirY * Math.min(oy + 24, 130);
        bestDx = (c1x <= c2x ? -1 : 1) * Math.min(oy * 0.26, 42);
      }
    }
  }

  if (bestDx === 0 && bestDy === 0) {
    bestDx = 24;
    bestDy = -16;
  }

  winEl.dataset.animating = "1";
  winEl.style.setProperty("--dx", `${Math.round(bestDx)}px`);
  winEl.style.setProperty("--dy", `${Math.round(bestDy)}px`);
  winEl.classList.remove("is-moving");
  void winEl.offsetWidth;
  winEl.classList.add("is-moving");

  window.setTimeout(() => {
    const nextZ = maxZ + 1;
    winEl.dataset.z = String(nextZ);
    winEl.style.zIndex = String(nextZ);
  }, 390);

  window.setTimeout(() => {
    winEl.classList.remove("is-moving");
    winEl.dataset.animating = "0";
  }, 880);
}

export function resetStageOrder(stageEl: HTMLElement) {
  const wins = Array.from(stageEl.querySelectorAll<HTMLElement>(".wo-win"));
  wins.forEach((w, idx) => {
    const base = idx + 1;
    w.dataset.z = String(base);
    w.style.zIndex = String(base);
  });
}
