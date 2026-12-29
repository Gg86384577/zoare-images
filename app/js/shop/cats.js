// 客人版 — 登入頁後面那一櫃貓：每一格睡著一隻，花色都不一樣，呼吸的時候一起一伏。
//   點一隻、手指滑過去：抬頭看你，過一下又睡著。沒人動的時候，偶爾有一隻自己醒來。按了登入：整櫃一起抬頭。
//   打開 app 的時候外面有一層紙套，往下抽開（core/app.js 的 unwrap），登入那一塊跟著上來。手機設了「減少動態效果」：不演，內容照樣在。
// 登入頁不放商品照片：商品每週都在換，這一頁不用跟著換（老闆 12/26）。
import { html } from "../core/dom.js";
import { LOGO } from "../core/app.js";
import { reduced } from "../core/motion.js";

/** 櫃子那張圖：410×1020，第一格在 (16, 186)，一格 126，一排三格、七排。前四排有「抬頭」的圖，再下面被登入那一塊蓋住 */
const BOX = { w: 410, x: 16, y: 186, cell: 126, cols: 3, rows: 7, up: 4 };
const OUT = "cubic-bezier(.22,1,.36,1)";

export function Cats() {
  const cells = Array.from({ length: BOX.rows * BOX.cols }, (_, n) => {
    const r = Math.floor(n / BOX.cols), c = n % BOX.cols, x = BOX.x + BOX.cell * c, y = BOX.y + BOX.cell * r;
    return html`<div class="kt-c" style=${`left:${x}px;top:${y}px;--d:${(3.6 + ((n * 7) % 5) * 0.34).toFixed(2)}s;--l:-${((n * 1.37) % 4).toFixed(2)}s`}>
      <i style=${`background-position:${-x}px ${-y}px`}></i>${r < BOX.up ? html`<img alt="" decoding="async" draggable="false" data-up=${`media/cats/up-${r}${c}.webp`}>` : null}</div>`;
  });
  let box, k = 1, top = Infinity, idle = 0, last = null, pet = null, gone = false;
  const el = html`<div class="kt" aria-hidden="true">
    <div class="kt-s"><img class="kt-b" src="media/cats/box.webp" alt="" draggable="false" ref=${(x) => { box = x; }}>${cells}<img class="kt-l" src=${LOGO} alt=""></div>
  </div>`;
  const sheet = el.firstElementChild, timers = new Map(), face = (c) => c.querySelector("img");
  // 櫃子先出來，抬頭的那幾張後面慢慢拿
  const more = () => cells.forEach((c) => { const i = face(c); if (i && !i.src) i.src = i.dataset.up; });
  if (box.complete && box.naturalWidth) more(); else box.addEventListener("load", more, { once: true });

  /** 照畫面大小擺：寬的時候照寬、高的時候照高，永遠鋪滿。panel＝登入那一塊，貓只在它上面醒來 */
  function lay(panel) {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    k = Math.max(w / 390, h / 985);
    sheet.style.transform = `translate(${(w / 2 - (BOX.w / 2) * k).toFixed(1)}px, ${(-30 * k).toFixed(1)}px) scale(${k.toFixed(4)})`;
    top = panel ? panel.getBoundingClientRect().top - el.getBoundingClientRect().top : h;
  }
  /** 叫醒一隻：抬頭看你，過一下又睡著 */
  function wake(c, ms = 1700) {
    const i = c && face(c);
    if (!i?.naturalWidth) return;
    clearTimeout(timers.get(c));
    c.classList.add("is-up");
    if (ms < Infinity) timers.set(c, setTimeout(() => c.classList.remove("is-up"), ms));
  }
  /** 沒人動的時候，偶爾一隻自己醒來（只挑看得到的，不連續同一隻） */
  function dream() {
    clearTimeout(idle);
    if (gone || reduced()) return;
    idle = setTimeout(() => {
      if (!document.hidden && el.isConnected) {
        const list = cells.filter((c) => face(c) && c !== last && !c.classList.contains("is-up") && (parseFloat(c.style.top) + BOX.cell / 2 - 30) * k < top);
        if (list.length) wake((last = list[Math.floor(Math.random() * list.length)]), 1500 + Math.random() * 900);
      }
      dream();
    }, 2000 + Math.random() * 1900);
  }
  const at = (e) => cells.find((c) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom; });
  el.addEventListener("pointerdown", (e) => { pet = at(e) || null; wake(pet, 2300); });
  el.addEventListener("pointermove", (e) => { if (!pet || (e.pointerType === "mouse" && !e.buttons)) return; const c = at(e); if (c && c !== pet) { pet = c; wake(c, 1900); } });
  for (const x of ["pointerup", "pointercancel"]) el.addEventListener(x, () => { pet = null; });

  /** 打開：紙套正在抽開的話，登入那一塊等一下再上來，然後中間那隻先醒。quick＝有事要說：直接放好 */
  function open(panel, quick = false) {
    if (quick || reduced() || !el.animate || !document.querySelector("#device .boot-box")) { dream(); return; }
    panel.animate([{ transform: "translateY(130%)" }, { transform: "none" }], { duration: 720, delay: 560, easing: OUT, fill: "backwards" });
    setTimeout(() => { if (!gone) { wake(cells[4], 1900); dream(); } }, 1300);
  }
  return {
    el, lay, open,
    /** 按了登入：整櫃一起抬頭，從按鈕那邊往上傳。rest()＝沒去成，再睡 */
    all() { clearTimeout(idle); [...cells].reverse().forEach((c, i) => setTimeout(() => { if (!gone) wake(c, Infinity); }, reduced() ? 0 : i * 26)); },
    /**
     * 登入好了，換到首頁（ChatGPT 12/27：最要緊的是字標自己走過去）：登入那一塊往下退，字標從櫃子上走到首頁左上角，櫃子淡掉，底下就是首頁。
     * to＝首頁的字標（<img>）。減少動態效果的：整頁淡掉就好
     */
    leave(panel, to) {
      const page = el.parentElement, from = sheet.querySelector(".kt-l"), run = (x, frames, ms, delay = 0) => x?.animate?.(frames, { duration: ms, delay, easing: OUT, fill: "both" });
      if (!page?.animate) return;
      if (reduced()) { run(page, [{ opacity: 1 }, { opacity: 0 }], 180); return; }
      run(panel, [{ transform: "none", opacity: 1 }, { transform: "translateY(20px)", opacity: 0 }], 300);
      run(page, [{ opacity: 1 }, { opacity: 0 }], 420, 200);
      const host = page.parentElement, h = host.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to?.getBoundingClientRect();
      if (!b?.width) return;
      const fly = from.cloneNode();
      Object.assign(fly.style, { position: "absolute", zIndex: 9, left: `${b.left - h.left}px`, top: `${b.top - h.top}px`, width: `${b.width}px`, height: `${b.height}px`, transformOrigin: "0 0", pointerEvents: "none" });
      host.append(fly);
      from.style.visibility = to.style.visibility = "hidden";
      const off = () => { to.style.visibility = ""; fly.remove(); };
      run(fly, [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: "none" }], 440, 150).finished.then(off, off);
    },
    rest() { for (const c of cells) c.classList.remove("is-up"); dream(); },
    stop() { gone = true; clearTimeout(idle); for (const t of timers.values()) clearTimeout(t); },
  };
}
