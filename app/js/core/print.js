// ZOARÉ app — 印刷的小東西：價格、印章、翻頁鐘、編號、引線。樣式在 css/components.css 最下面。
import { html, svg } from "./dom.js";
import { nt } from "./format.js";
import { reduced } from "./motion.js";

/**
 * 雜誌價格：左上角小小的 NT$，後面大大的數字。旁白唸「NT$194」。
 * Yen(194)｜Yen(1280, { size: 50 })：size＝大數字的字高（px），不寫就照 --fs-price；數字長會自己縮，不會擠出去。tag＝數字後面的小字（「／個」）
 */
export function Yen(n, { size, cls = "", tag } = {}) {
  const text = nt(n).replace(/^NT\$/, ""), long = [...text].reduce((s, c) => s + (c === "," ? 0.45 : 1), 0);
  const k = long > 3.6 ? Math.max(0.56, 3.9 / long) : 1;
  return html`<span class="pr ${cls}" style=${`${size ? `--pr:${size}px;` : ""}--k:${k.toFixed(3)}`}><small aria-hidden="true">NT$</small><b aria-hidden="true">${text}</b>${tag ? html`<em aria-hidden="true">${tag}</em>` : null}<span class="sr-only">${nt(n)}</span></span>`;
}

/** 雜誌數字每個字有多寬（字高的幾倍），量出來的 */
const WIDE = { 0: 0.664, 1: 0.425, 2: 0.552, 3: 0.573, 4: 0.603, 5: 0.54, 6: 0.616, 7: 0.51, 8: 0.611, 9: 0.616, ",": 0.262 };
/** 這個價格在 room 這麼寬的地方，字高最大可以到多少（不超過 max）。給 Yen 的 size 用 */
export function fitYen(n, room, max) {
  const text = nt(n).replace(/^NT\$/, ""), em = [...text].reduce((s, c) => s + (WIDE[c] || 0.62) - 0.012, 0), long = [...text].reduce((s, c) => s + (c === "," ? 0.45 : 1), 0);
  const k = long > 3.6 ? Math.max(0.56, 3.9 / long) : 1;                 // Yen 自己還會再縮這麼多
  return Math.max(28, Math.min(max, Math.floor(room / (em * k))));
}

/** 印章：Stamp("完成")；slam＝蓋下去的動畫；ink＝放在色塊上時用黑的 */
export function Stamp(text, { size = "", slam = false, ink = false, tilt = -9 } = {}) {
  return html`<span class="stamp ${size ? `stamp-${size}` : ""} ${ink ? "stamp-ink" : ""} ${slam ? "is-slam" : ""}" style=${`--tilt:${tilt}deg`}>${text}</span>`;
}

/** 編號：黑圓白字 */
export const No = (n, cls = "") => html`<span class="no ${cls}" aria-hidden="true">${n}</span>`;

/** 引線：從字拉到商品上的細線，末端一個點。points 是折線的座標（畫布 w×h） */
export function Lead(w, h, points, style = "") {
  const [x, y] = points[points.length - 1];
  return html`<svg class="lead" width=${w} height=${h} style=${style} aria-hidden="true">${svg`<path d=${`M${points.map((p) => p.join(" ")).join("L")}`} /><circle cx=${x} cy=${y} r="2.500" />`}</svg>`;
}

/** 一格翻頁的數字；set("5") 會翻過去 */
function Digit(v) {
  const face = document.createTextNode(v), el = html`<b class="fl"></b>`;
  el.append(face);
  return {
    el,
    set(next) {
      const old = face.data;
      if (old === next) return;
      face.data = next;
      for (const i of el.querySelectorAll("i")) i.remove();
      if (!el.isConnected || reduced()) return;
      const up = html`<i class="up">${old}</i>`, dn = html`<i class="dn">${old}</i>`;
      el.append(dn, up);
      setTimeout(() => { up.remove(); dn.remove(); }, 220);
    },
  };
}

/**
 * 翻頁鐘。FlipClock(parts) → { el, set(parts) }，parts 是 [["04", "時"], ["59", "分"], ["57", "秒"]]
 * col＝一格一行疊起來（首頁）；旁白用外面的文字，這裡整個不唸
 */
export function FlipClock(parts, { col = false, size } = {}) {
  const rows = parts.map(([v, unit]) => ({ digits: [...v].map(Digit), unit }));
  const row = (r) => html`<span class="flip">${r.digits.map((d) => d.el)}<span ref=${(x) => { r.unitEl = x; }}>${r.unit}</span></span>`;
  const el = html`<span class="flips ${col ? "is-col" : ""}" style=${size ? `--fl:${size}px` : ""} aria-hidden="true">${rows.map(row)}</span>`;
  return { el, set(next) { next.forEach(([v, unit], i) => { [...v].forEach((c, j) => rows[i]?.digits[j]?.set(c)); if (rows[i] && rows[i].unitEl.textContent !== unit) rows[i].unitEl.textContent = unit; }); } };
}

/** 長尾夾 */
export const Binder = (style = "") => html`<svg class="binder" viewBox="0 0 62 44" style=${style} aria-hidden="true">${svg`<path d="M20 22C14 6 20 2 31 2s17 4 11 20" fill="none" stroke="#d9dcde" stroke-width="3.200" /><path d="M8 19h46l6 19H2z" fill="#14110f" /><rect x="1" y="36" width="60" height="5" rx="2" fill="#35302c" />`}</svg>`;

/** 畫「正」字記數：喊一個畫一筆，五筆一個字。Tally(7)｜max＝最多畫幾個字（更多的畫不下，旁邊一定要有數字） */
const STROKES = ["M6 8C15 7 26 7 35 6", "M21 7C20.500 16 21 25 20.500 34", "M21 20C25 20 29 19.500 33 19", "M10 18C10.500 24 10 29 10 34", "M3 35C14 34 28 34.500 38 33"];
export const Tally = (n, { max = 6, cls = "" } = {}) => html`<span class="tally ${cls}" aria-hidden="true">${Array.from({ length: Math.min(max, Math.ceil(n / 5)) }, (_, i) => svg`<svg viewBox="0 0 41 41">${STROKES.map((d, j) => svg`<path class=${i * 5 + j < n ? (i * 5 + j === n - 1 ? "is-last" : "") : "is-left"} d=${d} />`)}</svg>`)}</span>`;
