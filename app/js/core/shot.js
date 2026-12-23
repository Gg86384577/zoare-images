// ZOARÉ app — 商品照：去了背的商品直接壓在色塊上，影子是印刷的網點。
//
//   Shot(item)                         → 去背照＋網點影子（沒有去背照的，放原本的照片，像貼上去的相片）
//   Shot(item, { shadow: false })      → 不要影子（小縮圖）
//   Shot(item, { edge: true })         → 外面留一圈手剪的白邊，像剪下來貼上去的（賣家店面用）
//   Pic(item, "thumb-sm")              → 清單裡的一小格：色塊上壓著去背的商品（照片就填滿）
//   shotSrc(item)                      → 只要圖檔的網址（縮圖、飛進購物車的分身）
//
// 網點不是圖片，是當場算的：把商品的外形暈開、往右下移一點，再過一層 45 度的網屏，
// 所以多大都清楚，點的大小也永遠一樣（跟真的印刷一樣）。畫面上看得到的才算，一格畫面只算一點點。

import { html } from "./dom.js";
import { CUTS } from "../data/cuts.js";
import { EDGES } from "../data/edges.js";

/** 有去背照的商品：media/cut/<代號>.webp */
export const hasCut = (item) => !!CUTS[item?.id];
export const shotSrc = (item) => (hasCut(item) ? `media/cut/${item.id}.webp` : item?.img);
/** 這個商品放在哪一頁的顏色最清楚：lemon｜sky｜pink｜alt。沒有去背照的照角色分：同一個角色同一個顏色 */
const PAGES = ["lemon", "sky", "pink", "alt"];
export const pageOf = (item) => CUTS[item?.id]?.[2] || PAGES[[...String(item?.series || item?.id || "")].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 0) % 4];
/** 去背照的寬高比（沒有去背照的回 1） */
export const shotRatio = (item) => { const c = CUTS[item?.id]; return c ? c[0] / c[1] : 1; };

/** 圖讀不到（網路斷了、廠商把圖拿掉）：換成店裡的標誌，不留一張破圖 */
function noBroken(e) {
  const i = e.currentTarget;
  if (i.classList.contains("is-miss")) return;
  i.classList.add("is-miss");
  i.src = LOGO;
}
const LOGO = "media/logo-cat.png", miss = (src) => (src === LOGO ? "is-miss" : "");      // 一開始就沒有圖的，也用同一種放法

/** 清單、表格裡的一小格圖。item 可以是商品，也可以是訂單裡的一行（{ id, img, photo }） */
export const Pic = (item, cls = "", { alt = "" } = {}) => html`<img class="thumb ${hasCut(item) ? "" : "is-photo"} ${miss(shotSrc(item))} ${cls}" style=${`--thumb:var(--${pageOf(item)})`} src=${shotSrc(item)} alt=${alt} loading="lazy" decoding="async" draggable="false" @error=${noBroken}>`;

const DPR = () => Math.min(2, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));

/** 畫影子：img（圖或畫布）放在 w×h 的框裡（contain），影子往右下 (dx, dy)、暈開 blur、點距 pitch；回傳 canvas（比框大一圈，多出來的是 pad） */
export function halftone(img, w, h, { dx, dy, blur, k = 0.66, pitch = 3.6, color = [20, 17, 15] } = {}) {
  const size = Math.max(w, h);
  dx ??= Math.min(14, 3 + size * 0.032); dy ??= Math.min(20, 4 + size * 0.045); blur ??= Math.min(8, 2.5 + size * 0.018);
  const dpr = DPR(), pad = Math.ceil(dy + blur * 2.2), W = Math.round((w + pad * 2) * dpr), H = Math.round((h + pad * 2) * dpr);
  // 先縮得很小再放大：等於把外形暈開，比真的模糊快很多，舊手機也畫得出來
  const small = document.createElement("canvas"), q = blur * dpr * 1.1, s = small.getContext("2d");
  small.width = Math.max(2, Math.ceil(W / q)); small.height = Math.max(2, Math.ceil(H / q));
  s.imageSmoothingQuality = "high";
  const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height, r = Math.min(w / nw, h / nh), iw = nw * r, ih = nh * r;
  s.setTransform((small.width / W) * dpr, 0, 0, (small.height / H) * dpr, 0, 0);
  s.drawImage(img, pad + dx + (w - iw) / 2, pad + dy + (h - ih) / 2, iw, ih);
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  c.width = W; c.height = H;
  g.imageSmoothingQuality = "high";
  g.drawImage(small, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H), a = data.data, step = (Math.SQRT2 * Math.PI) / (pitch * dpr);
  const wave = new Float32Array(W + H + 1);
  for (let i = 0; i <= W + H; i++) wave[i] = Math.cos(i * step);
  for (let y = 0, n = 3; y < H; y++) for (let x = 0; x < W; x++, n += 4) {
    const v = (a[n] / 255) * k;
    if (v < 0.02) { a[n] = 0; continue; }
    const t = (wave[x + y] + wave[Math.abs(x - y)]) / 4 + 0.5, o = (t - 1 + v) / 0.16 + 0.5;
    a[n] = o <= 0 ? 0 : o >= 1 ? 255 : o * 255;
    a[n - 3] = color[0]; a[n - 2] = color[1]; a[n - 1] = color[2];
  }
  g.putImageData(data, 0, 0);
  c.className = "shot-s";
  c.style.cssText = `left:${-pad}px;top:${-pad}px;width:${W / dpr}px;height:${H / dpr}px`;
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
 *       ink 影子的設定（halftone 的參數）｜eager 一進來就看得到的大圖｜edge 手剪的白邊（有白邊就不畫網點影子）
 */
export function Shot(item, { shadow = true, cls = "", alt = "", ref, ink, eager = false, edge = false } = {}) {
  const cut = hasCut(item);
  let img;
  const el = html`<span class="shot ${cut ? "" : "is-photo"} ${cls}"><img class=${`shot-i ${miss(shotSrc(item))}`} src=${shotSrc(item)} alt=${alt} loading=${eager ? "eager" : "lazy"} decoding="async" draggable="false" ref=${(x) => { img = x; }} @error=${noBroken}></span>`;
  ref?.(img);
  if (cut && edge && EDGES[item.id]) { el.classList.add("is-edge"); el.prepend(edgeOf(item)); return el; }
  if (cut && shadow) {
    let done = 0;                                             // 畫的時候框多寬；框變大了（轉向、換版面）再畫一次
    const paint = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || !el.isConnected || Math.abs(done - w) < 2) return;
      done = w;
      el.querySelector(".shot-s")?.remove();
      el.prepend(halftone(img, w, h, ink));
    };
    const ready = () => { if (img.complete && img.naturalWidth) later(paint, eager); };
    img.addEventListener("load", ready);
    el.__ink = ready;
    if (seen) seen.observe(el); else ready();
  }
  return el;
}
