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
/** 一條黑從左掃到右，像印刷滾筒滾過去（「成了」的瞬間用一次） */
export const glint = (el) => { if (el) { el.classList.add("glint"); retrigger(el, "is-on"); } };

/** 數字跳動到目標值：countUp(el, 1280, { fmt: nt }) */
const counting = new WeakMap();      // 每個數字現在是哪一次在跳
export function countUp(el, to, { from = 0, ms = 700, fmt = (n) => String(Math.round(n)) } = {}) {
  if (!el) return;
  const me = {};
  counting.set(el, me);
  if (reduced() || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  let last = el.textContent;
  const write = (n) => { el.textContent = fmt(n); last = el.textContent; };
  const step = (t) => {
    if (counting.get(el) !== me || el.textContent !== last) return;      // 還在跳，數字又變了：以新的為準，不會停在舊的金額
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 4);
    write(from + (to - from) * e);
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
    else write(to);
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
    pointerEvents: "none", animation: "none",
  });
  host.append(ghost);
  // 用 canvas 畫的（網點影子、bot 的臉）複製出來是空的：把圖補上去，臉的大小也照原本的
  const drawn = fromEl.querySelectorAll("canvas");
  ghost.querySelectorAll("canvas").forEach((c, i) => { if (drawn[i]?.width) { c.width = drawn[i].width; c.height = drawn[i].height; c.getContext("2d").drawImage(drawn[i], 0, 0); } });
  if (getComputedStyle(fromEl).getPropertyValue("--d")) ghost.style.setProperty("--d", `${fromEl.offsetWidth}px`);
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

/** 圖片真的畫在哪裡：contain 的圖旁邊會有空白，要扣掉，不然飛的時候會被壓扁 */
function drawn(img) {
  const r = img.getBoundingClientRect(), k = img.naturalWidth / (img.naturalHeight || 1);
  if (!img.naturalWidth || getComputedStyle(img).objectFit !== "contain") return { x: r.left, y: r.top, w: r.width, h: r.height };
  const w = Math.min(r.width, r.height * k), h = w / k;
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}
/** 商品從這一頁飛起來，長成下一頁的大圖（換頁時由 app.js 呼叫）。from、to 都是 <img> */
export function heroTransition(from, to, host = document.getElementById("device")) {
  if (!from?.isConnected || !to || !host || reduced()) return Promise.resolve();
  const hb = host.getBoundingClientRect(), a = drawn(from), same = to.complete && to.naturalWidth;
  const b = same ? drawn(to) : (() => { const r = (to.closest(".shot") || to).getBoundingClientRect(), k = a.w / a.h, w = Math.min(r.width, r.height * k); return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - w / k) / 2, w, h: w / k }; })();
  if (!a.w || !b.w) return Promise.resolve();
  const ghost = document.createElement("img"), box = to.closest(".shot") || to, src = from.closest(".shot") || from;
  ghost.src = from.currentSrc;
  ghost.alt = "";
  Object.assign(ghost.style, {
    position: "absolute", left: `${b.x - hb.left}px`, top: `${b.y - hb.top}px`, width: `${b.w}px`, height: `${b.h}px`,
    maxWidth: "none", objectFit: "cover", zIndex: "70", pointerEvents: "none", transformOrigin: "0 0",
  });
  host.append(ghost);
  box.style.visibility = "hidden";
  src.style.visibility = "hidden";                 // 這一頁翻過去就拿掉了，不用放回來
  const anim = ghost.animate([
    { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.w / b.w}, ${a.h / b.h})` },
    { transform: "none" },
  ], { duration: 460, easing: "cubic-bezier(.3, .1, .2, 1)" });
  return anim.finished.catch(() => {}).then(() => { box.style.visibility = ""; ghost.remove(); });
}

/** 按住拖曳的小工具：drag(el, { move(dx, dy), end(dx, dy, vy) }) */
/* 手指（或滑鼠）還按著的時候，先不要動版面：東西一移位，正要點的那一下就點空了。
   afterPress(fn)：沒有人按著就馬上做；按著的話等放開、那一下點完才做。
   在 blur 裡用的話，外面要先包一層 setTimeout(…, 0)：手指點的時候順序是「放開 → blur → click」，blur 來的時候已經沒有人按著，
   馬上做的話版面一動，後面那個 click 就點空了（seller/ownitem.js 的顏色、尺寸那兩格就是這樣用） */
let pressing = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { pressing = true; }, true);
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, () => { pressing = false; }, true);
}
export function afterPress(fn) {
  if (!pressing) { fn(); return; }
  const done = () => { for (const t of ["pointerup", "pointercancel"]) window.removeEventListener(t, done, true); setTimeout(fn, 60); };
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, done, true);
}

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
