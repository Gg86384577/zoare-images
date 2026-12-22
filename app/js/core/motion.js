// ZOARÉ app — 動態小工具（系統開了「減少動態」就直接到位，不動）

const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
export const reduced = () => mq.matches;

const EASE_OUT = "cubic-bezier(.22, 1, .36, 1)";

/** 重新觸發一個 CSS 動畫 class */
export function retrigger(el, name) {
  if (!el) return;
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}
export const bump = (el) => retrigger(el, "is-bump");
export const shake = (el) => retrigger(el, "is-shake");
/** 掃一道光（「成了」的瞬間用一次） */
export const glint = (el) => { if (el) { el.classList.add("glint"); retrigger(el, "is-on"); } };

/** 數字跳動到目標值：countUp(el, 1280, { fmt: nt }) */
export function countUp(el, to, { from = 0, ms = 700, fmt = (n) => String(Math.round(n)) } = {}) {
  if (!el) return;
  if (reduced() || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 4);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
    else el.textContent = fmt(to);
  };
  requestAnimationFrame(step);
}

/** 讓一個元素的分身沿弧線飛到目標（加入購物車、上架到我的商城） */
export function flyTo(fromEl, toEl, host = document.getElementById("device")) {
  if (!fromEl || !toEl || !host || reduced()) return Promise.resolve();
  const hb = host.getBoundingClientRect();
  const fb = fromEl.getBoundingClientRect();
  const tb = toEl.getBoundingClientRect();
  if (!fb.width || !tb.width) return Promise.resolve();
  const ghost = fromEl.cloneNode(true);
  ghost.removeAttribute("id");
  Object.assign(ghost.style, {
    position: "absolute", left: `${fb.left - hb.left}px`, top: `${fb.top - hb.top}px`,
    width: `${fb.width}px`, height: `${fb.height}px`, margin: "0", zIndex: "80",
    borderRadius: "12px", overflow: "hidden", pointerEvents: "none", objectFit: "cover",
  });
  host.append(ghost);
  const dx = tb.left + tb.width / 2 - (fb.left + fb.width / 2);
  const dy = tb.top + tb.height / 2 - (fb.top + fb.height / 2);
  const anim = ghost.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1 },
    { transform: `translate(${dx * 0.45}px, ${Math.min(dy * 0.4, 0) - 48}px) scale(.55)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(.1)`, opacity: 0.3 },
  ], { duration: 640, easing: "cubic-bezier(.3, .6, .3, 1)" });
  return anim.finished.catch(() => {}).then(() => ghost.remove());
}

/** 版面變動時讓元素滑到新位置：flip([...els], () => 改 DOM) */
export function flip(els, mutate, { ms = 360 } = {}) {
  const first = new Map(els.map((e) => [e, e.getBoundingClientRect()]));
  mutate();
  if (reduced()) return;
  for (const [e, f] of first) {
    if (!e.isConnected) continue;
    const l = e.getBoundingClientRect();
    const dx = f.left - l.left, dy = f.top - l.top;
    if (dx || dy) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: ms, easing: EASE_OUT });
  }
}

/** 圖片從卡片長到商品頁大圖（換頁時由 router 呼叫） */
export function heroTransition(fromRect, toEl, src, host = document.getElementById("device")) {
  if (!fromRect || !toEl || !host || reduced()) return Promise.resolve();
  const hb = host.getBoundingClientRect();
  const tb = toEl.getBoundingClientRect();
  if (!tb.width) return Promise.resolve();
  const ghost = document.createElement("img");
  ghost.src = src;
  ghost.alt = "";
  Object.assign(ghost.style, {
    position: "absolute", left: `${tb.left - hb.left}px`, top: `${tb.top - hb.top}px`,
    width: `${tb.width}px`, height: `${tb.height}px`, objectFit: "cover",
    zIndex: "70", pointerEvents: "none", transformOrigin: "0 0", borderRadius: "12px",
  });
  host.append(ghost);
  toEl.style.visibility = "hidden";
  const sx = fromRect.width / tb.width, sy = fromRect.height / tb.height;
  const dx = fromRect.left - tb.left, dy = fromRect.top - tb.top;
  const anim = ghost.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
    { transform: "none" },
  ], { duration: 420, easing: EASE_OUT });
  return anim.finished.catch(() => {}).then(() => { toEl.style.visibility = ""; ghost.remove(); });
}

/** 按住拖曳的小工具：drag(el, { move(dx, dy), end(dx, dy, vy) }) */
export function drag(el, { start, move, end }) {
  let sx = 0, sy = 0, lastY = 0, lastT = 0, vy = 0, active = false;
  const down = (e) => {
    if (e.button != null && e.button !== 0) return;
    active = true; sx = e.clientX; sy = e.clientY; lastY = sy; lastT = e.timeStamp; vy = 0;
    el.setPointerCapture?.(e.pointerId);
    start?.(e);
  };
  const mv = (e) => {
    if (!active) return;
    const dt = Math.max(1, e.timeStamp - lastT);
    vy = (e.clientY - lastY) / dt; lastY = e.clientY; lastT = e.timeStamp;
    move?.(e.clientX - sx, e.clientY - sy, e);
  };
  const up = (e) => {
    if (!active) return;
    active = false;
    end?.(e.clientX - sx, e.clientY - sy, vy, e);
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", mv);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", mv);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
  };
}
