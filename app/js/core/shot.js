// ZOARÉ app — 商品照：去了背的商品直接放在淡淡的底色上，下面一點點柔柔的影子。
//
//   Shot(item)                         → 去背照＋影子（沒有去背照的，放原本的照片）
//   Shot(item, { shadow: false })      → 不要影子（小縮圖）
//   Shot(item, { edge: true })         → 外面留一圈手剪的白邊，像剪下來貼上去的（賣家店面用）
//   Pic(item, "thumb-sm")              → 清單裡的一小格：淡底上放去背的商品（照片就整張放進去，不裁）
//   shotSrc(item)                      → 只要圖檔的網址（縮圖、飛進購物車的分身）
//
// 影子是當場算的：把商品的外形暈開、往下移一點、調很淡。畫面上看得到的才算，一格畫面只算一點點。

import { html } from "./dom.js";
import { CUTS } from "../data/cuts.js";
import { cutOf, cutSrc } from "../data/cut.js";
import { EDGES } from "../data/edges.js";

/** 有去背照的就用去背照，沒有就是原本的照片（見 data/cut.js） */
export const hasCut = (item) => !!cutOf(item);
export const shotSrc = (item) => cutSrc(item) || item?.img;
/** 這個商品放在哪一頁的顏色最清楚：lemon｜sky｜pink｜alt。沒有去背照的照角色分：同一個角色同一個顏色 */
const PAGES = ["lemon", "sky", "pink", "alt"];
export const pageOf = (item) => cutOf(item)?.[2] || PAGES[[...String(item?.series || item?.id || "")].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 0) % 4];
/** 去背照的寬高比（沒有去背照的回 1） */
export const shotRatio = (item) => { const c = cutOf(item); return c ? c[0] / c[1] : 1; };

/** 圖讀不到（網路斷了、廠商把圖拿掉）：去背照讀不到先換原本的照片，還是不行就換成店裡的標誌，不留一張破圖。spare＝不能放我們標誌的地方（VIP 自己的店）改放這一張 */
export const noBroken = (item, spare = "") => (e) => {
  const i = e.currentTarget, photo = item?.img;
  if (i.classList.contains("is-miss") || i.dataset.spare) return;
  if (hasCut(item) && photo && !i.dataset.again) { i.dataset.again = "1"; i.src = photo; return; }
  if (spare) { i.dataset.spare = "1"; i.src = spare; return; }
  i.classList.add("is-miss");
  i.src = LOGO;
};
const LOGO = "media/logo-cat.png", miss = (src) => (src === LOGO ? "is-miss" : "");      // 一開始就沒有圖的，也用同一種放法
/** 這個商品一張照片都沒有 */
export const noPhoto = (item) => !hasCut(item) && (!item?.img || item.img === LOGO);

/** 清單、表格裡的一小格圖。item 可以是商品，也可以是訂單裡的一行（{ id, img, photo }） */
export function Pic(item, cls = "", { alt = "" } = {}) {
  const cut = hasCut(item), src = shotSrc(item);
  const img = html`<img class=${cut ? `thumb ${cls}` : miss(src)} src=${src} alt=${alt} loading="lazy" decoding="async" draggable="false" @error=${noBroken(item)}>`;
  return cut ? img : html`<span class="thumb is-photo ${cls}">${img}</span>`;
}

/** 畫影子：img（圖或畫布）放在 w×h 的框裡（contain），影子往下 (dx, dy)、暈開 blur、濃淡 k；回傳 canvas（比框大一圈，多出來的是 pad） */
export function softShadow(img, w, h, { dx = 0, dy, blur, k = 0.2, color = "#14110f" } = {}) {
  const size = Math.max(w, h);
  dy ??= Math.min(16, 3 + size * 0.036); blur ??= Math.min(15, 4 + size * 0.036);
  const pad = Math.ceil(dy + blur * 2.2), W = w + pad * 2, H = h + pad * 2;
  // 縮得很小再放大：等於把外形暈開，比真的模糊快很多，舊手機也畫得出來
  const one = document.createElement("canvas"), o = one.getContext("2d"), c = document.createElement("canvas"), g = c.getContext("2d"), q = Math.max(1, blur / 2.4);
  one.width = c.width = Math.max(2, Math.round(W / q)); one.height = c.height = Math.max(2, Math.round(H / q));
  const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height, r = Math.min(w / nw, h / nh), iw = nw * r, ih = nh * r;
  o.imageSmoothingQuality = "high";
  o.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
  o.drawImage(img, pad + dx + (w - iw) / 2, pad + dy + (h - ih) / 2, iw, ih);
  // 往外一圈一圈淡淡地疊，邊緣才會軟
  const n = 12, turns = [[0, 0]].concat(Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832), Math.sin((i / n) * 6.2832)]));
  g.globalAlpha = 1 / turns.length;
  for (const [i, j] of turns) g.drawImage(one, (i * blur * 0.9) / q, (j * blur * 0.9) / q);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  c.className = "shot-s";
  c.style.cssText = `left:${-pad}px;top:${-pad}px;width:${W}px;height:${H}px;opacity:${k}`;
  return c;
}

/** 手剪的白邊：跟照片放在同一個框、同一個比例（往外多出來的一圈會超出框一點） */
const SVG = "http://www.w3.org/2000/svg";
function edgeOf(item) {
  const [w, h] = CUTS[item.id], k = 200 / Math.max(w, h), s = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
  s.setAttribute("viewBox", `0 0 ${(w * k).toFixed(1)} ${(h * k).toFixed(1)}`);
  s.setAttribute("class", "shot-e"); s.setAttribute("aria-hidden", "true");
  p.setAttribute("d", EDGES[item.id]);
  s.append(p);
  return s;
}

/* ---------- 排隊畫：看得到的先畫，一格畫面最多花 6 毫秒 ---------- */
const queue = [];
let going = false;
function run() {
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < 6) { try { queue.shift()(); } catch { /* 圖讀不到就沒有影子 */ } }
  if (queue.length) requestAnimationFrame(run); else going = false;
}
function later(fn, first) { if (first) queue.unshift(fn); else queue.push(fn); if (!going) { going = true; requestAnimationFrame(run); } }

const seen = typeof IntersectionObserver === "function" ? new IntersectionObserver((list) => {
  for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); e.target.__ink?.(); }
}, { rootMargin: "220px" }) : null;

/**
 * 一個商品。外面那個框決定大小（預設塞滿框），商品照原比例放在裡面。
 * opts：shadow 要不要影子｜cls 加 class｜alt 旁白（預設空的，旁邊都有品名）｜ref 拿到 <img>（飛進購物車、換頁長大用）
 *       ink 影子的設定（softShadow 的參數）｜eager 一進來就看得到的大圖｜edge 手剪的白邊（有白邊就不畫影子）｜spare 沒有照片、讀不到的時候放這一張（沒給＝店裡的標誌）
 */
export function Shot(item, { shadow = true, cls = "", alt = "", ref, ink, eager = false, edge = false, spare = "" } = {}) {
  const cut = hasCut(item), src = spare && noPhoto(item) ? spare : shotSrc(item);
  let img;
  const el = html`<span class="shot ${cut ? "" : "is-photo"} ${cls}"><img class=${`shot-i ${miss(src)}`} src=${src} alt=${alt} loading=${eager ? "eager" : "lazy"} decoding="async" draggable="false" ref=${(x) => { img = x; }} @error=${noBroken(item, spare)}></span>`;
  ref?.(img);
  if (cut && edge && EDGES[item.id]) { el.classList.add("is-edge"); el.prepend(edgeOf(item)); return el; }
  if (cut && shadow) {
    let done = 0;                                             // 畫的時候框多寬；框變大了（轉向、換版面）再畫一次
    const paint = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || !el.isConnected || Math.abs(done - w) < 2) return;
      done = w;
      el.querySelector(".shot-s")?.remove();
      el.prepend(softShadow(img, w, h, ink));
    };
    const ready = () => { if (img.complete && img.naturalWidth) later(paint, eager); };
    img.addEventListener("load", ready);
    el.__ink = ready;
    if (seen) seen.observe(el); else ready();
  }
  return el;
}
