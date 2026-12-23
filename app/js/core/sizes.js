// ZOARÉ app — 尺寸規格的畫面零件。資料怎麼讀在 js/data/size.js，這裡只管畫；樣式在 css/sizes.css。
//
//   SizeBlock(item, { onAsk })   → 一整塊：方格紙比大小 → 寬深高的大數字 → 規格表（材質、配件、包裝、說明）；沒有尺寸就老實說，給一條出路
//   SizeBoard(item)              → 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換
//   SizeChart(item, { onAsk })   → 衣服：尺寸表（每個尺寸量起來多少）＋量哪裡的示意圖
//   SizeMark(item)               → 商品卡角落的小標：「高 12 cm」「S–XL」
//   SpecTable(rows)              → 兩欄的規格表（三種商品頁、店面都用這一個）
//
// 方格紙上的東西都是照比例算的：1 格是幾公分寫在紙的角落。廠商沒給的尺寸不畫、不猜。

import { html, svg } from "./dom.js";
import { reduced, countUp, flip } from "./motion.js";
import { Shot, shotRatio, hasCut } from "./shot.js";
import { sizeOf, faceOf, sizeParts, sizeText, sizeShort, specRows, chartOf } from "../data/size.js";

/** 規格表。rows＝[["日本現貨", 內容], …]，空的那列自己跳過 */
export const SpecTable = (rows) => html`<table class="spec"><tbody>${rows.filter((r) => r && r[1] != null && r[1] !== "").map(([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table>`;

/* ================================================================== 比大小的東西（單位：公分） */

const ink = (d, cls = "") => svg`<path class=${cls} d=${d} />`;
const REFS = [
  { id: "coin", name: "十元硬幣", note: "直徑 2.6 公分", w: 2.6, h: 2.6, word: { text: "10", x: 1.3, y: 1.72, size: 1.15 },
    draw: () => svg`<circle cx="1.300" cy="1.300" r="1.300" /><circle class="is-thin" cx="1.300" cy="1.300" r="1.050" />` },
  { id: "card", name: "卡片", note: "信用卡大小 8.6 × 5.4", w: 8.56, h: 5.4,
    draw: () => svg`<rect width="8.560" height="5.400" rx=".360" /><rect class="is-thin" x=".900" y="1.500" width="1.250" height=".950" rx=".160" />${ink("M.9 3.55h1.5M2.8 3.55h1.5M4.7 3.55h1.5M6.6 3.55h1.1M.9 4.4h2.6", "is-thin")}` },
  { id: "phone", name: "手機", note: "約 7 × 15 公分", w: 7.2, h: 14.8,
    draw: () => svg`<rect width="7.200" height="14.800" rx="1.050" /><rect class="is-thin" x=".360" y=".360" width="6.480" height="14.080" rx=".750" /><rect class="is-fill" x="2.700" y=".800" width="1.800" height=".460" rx=".230" />${ink("M2.5 13.75h2.2", "is-thin")}` },
  { id: "a4", name: "A4 紙", note: "21 × 29.7 公分", w: 21, h: 29.7,
    draw: () => svg`${ink("M0 0h17l4 4v25.7H0z")}${ink("M17 0v4h4M3 8h13M3 11h15M3 14h15M3 17h10", "is-thin")}` },
  { id: "body", name: "160 公分的人", note: "站著比", w: 46, h: 160,
    draw: () => svg`<circle cx="23" cy="12" r="11" />${ink("M10 28h26q8 0 8 9v44q0 4-4 4t-4-4V46h-2v108q0 6-5.500 6t-5.500-6V96h-2v58q0 6-5.500 6T10 154V46H8v35q0 4-4 4t-4-4V37q0-9 10-9z")}` },
];

/** 商品最長的那一邊多長，就先跟哪一個比 */
const refFor = (n) => (n <= 7 ? 0 : n <= 14 ? 1 : n <= 34 ? 2 : n <= 90 ? 3 : 4);

const PAD = { l: 32, r: 14, t: 28, b: 46 }, GAP = 26, TALL = 232;
const deviceWidth = () => Math.min(480, document.getElementById("device")?.clientWidth || 390);
const trim = (n) => String(Math.round(n * 10) / 10);

/** 尺寸線：兩頭有短槓，中間寫數字。直的字轉 90 度，沿著線寫 */
function Dim(x1, y1, x2, y2, text, i) {
  const up = x1 === x2, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, t = 4.5;
  const d = up ? `M${x1 - t} ${y1}h${t * 2}M${x1} ${y1}V${y2}M${x1 - t} ${y2}h${t * 2}` : `M${x1} ${y1 - t}v${t * 2}M${x1} ${y1}H${x2}M${x2} ${y1 - t}v${t * 2}`;
  return svg`<g class="sz-dim" style=${`--i:${i}`}><path pathLength="1" d=${d} /><text x=${mx} y=${my} dy="4" transform=${up ? `rotate(-90 ${mx} ${my})` : null}>${text}</text></g>`;
}

/**
 * 方格紙比大小。沒有尺寸（或只有適合腳長）回 null。
 * width＝紙多寬（px），不給就照手機寬度算。回傳的元素 .refs 是「跟什麼比」那一排按鈕。
 */
export function SizeBoard(item, { width, chipClass = "chip" } = {}) {
  const size = sizeOf(item), cut = hasCut(item);
  // 去了背的：照片就是商品的外形，直接照尺寸放。沒去背的（照片有背景）：畫一個那麼大的虛線框，照片放在裡面對照
  const face = cut || !size ? faceOf(size, shotRatio(item)) : (size.w || size.dia) && size.h ? { w: size.w || size.dia, h: size.h, show: "wh" } : faceOf(size, 1);
  if (!face) return null;
  const W = Math.round(width || deviceWidth() - 28), long = Math.max(face.w, face.h), auto = refFor(long);
  const from = Math.max(0, Math.min(auto - 1, REFS.length - 3)), choices = REFS.slice(from, from + 3);
  let ref = REFS[auto];
  // 寫在線上的數字：量過的那一邊才寫
  const real = (side) => (size.lo ? `${size.lo}–${size.hi}` : trim(side === "w" ? (size.w || size.dia || face.w) : (size.h || face.h)));
  const bare = !cut && item.own && !item.hasPic;      // 小賣家自己的商品還沒放照片：只畫框，不把代替用的小卡放進去
  const obj = cut ? html`<span class="sz-obj">${Shot(item, { ink: { dx: 5, dy: 3, blur: 3 } })}</span>`
    : html`<span class=${`sz-obj is-box ${bare ? "is-bare" : ""}`}>${bare ? null : html`<img src=${item.img} alt="" loading="lazy" decoding="async" draggable="false">`}</span>`;
  const sheet = html`<div class="sz-sheet" role="img"></div>`;
  const chips = html`<div class="chips sz-refs" role="group" aria-label="換一個東西比大小"></div>`;

  function layout() {
    let scale = Math.min((W - PAD.l - PAD.r - GAP) / (face.w + ref.w), TALL / Math.max(face.h, ref.h), 38);
    const cell = scale >= 7 ? 1 : scale >= 1.6 ? 5 : 10, major = cell === 1 ? 5 : cell === 5 ? 10 : 50;
    scale = Math.floor(scale * cell) / cell;                                   // 一格剛好是整數個點，線才不會糊
    const ow = face.w * scale, oh = face.h * scale, rw = ref.w * scale, rh = ref.h * scale;
    const H = Math.round(Math.max(oh, rh, 96) + PAD.t + PAD.b), base = H - PAD.b;
    const x0 = Math.round(PAD.l + Math.max(0, (W - PAD.l - PAD.r - ow - GAP - rw) / 2)), rx = x0 + ow + GAP;
    return { scale, cell, major, ow, oh, rw, rh, H, base, x0, rx };
  }

  function paint() {
    const g = layout(), show = face.show;
    Object.assign(obj.style, { left: `${g.x0}px`, top: `${g.base - g.oh}px`, width: `${g.ow}px`, height: `${g.oh}px` });
    sheet.style.cssText = `height:${g.H}px;--m:${g.cell * g.scale}px;--M:${g.major * g.scale}px;--ox:${g.x0}px;--oy:${g.base}px`;
    sheet.setAttribute("aria-label", `比大小：${sizeText(size)}，旁邊是${ref.name}（${ref.note}）。方格 1 格是 ${g.cell} 公分。`);
    const tx = Math.min(W - 6, g.rx + g.rw);
    const draw = html`<svg class="sz-draw" width=${W} height=${g.H} viewBox=${`0 0 ${W} ${g.H}`} aria-hidden="true">${svg`
      <path class="sz-ground" d=${`M8 ${g.base}H${W - 8}`} />
      ${show.includes("h") ? Dim(g.x0 - 13, g.base - g.oh, g.x0 - 13, g.base, `${real("h")} cm`, 0) : null}
      ${show.includes("w") ? Dim(g.x0, g.base + 13, g.x0 + g.ow, g.base + 13, `${real("w")} cm`, 1) : null}
      <g class="sz-ref">
        <g class="sz-ref-s" transform=${`translate(${g.rx} ${g.base - g.rh}) scale(${g.scale})`}>${ref.draw()}</g>
        ${ref.word ? svg`<text x=${g.rx + ref.word.x * g.scale} y=${g.base - g.rh + ref.word.y * g.scale} style=${`font-size:${Math.round(ref.word.size * g.scale)}px`}>${ref.word.text}</text>` : null}
      </g>
      <text class="sz-refname" x=${tx} y=${g.base + 18}>${ref.name}</text>
      <text class="sz-refnote" x=${tx} y=${g.base + 34}>${ref.note}</text>`}</svg>`;
    sheet.replaceChildren(html`<span class="sz-scale">1 格＝${g.cell} 公分</span>`, draw, obj);
    chips.replaceChildren(html`<b class="t-micro sz-vs" aria-hidden="true">比大小</b>`, ...choices.map((r) => html`<button class="${chipClass} ${r === ref ? "is-on" : ""}" type="button" aria-pressed=${String(r === ref)} @click=${() => swap(r)}>${r.name}</button>`));
  }
  function swap(next) {
    if (next === ref) return;
    ref = next;
    flip([obj], paint, { ms: 420 });                                           // 商品滑到新的大小，不是閃一下換掉
    el.classList.remove("is-wait");
    obj.firstElementChild?.__ink?.();
    const draw = sheet.querySelector(".sz-draw");
    if (!reduced()) draw.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "linear" });
  }

  const el = html`<div class="sz-board">${sheet}${chips}</div>`;
  paint();
  // 滑到看得見的時候才把東西放上去、把線畫出來；不能動（減少動態、舊瀏覽器）就直接是畫好的樣子
  if (!reduced() && typeof IntersectionObserver === "function") {
    el.classList.add("is-wait");
    const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { io.disconnect(); el.classList.remove("is-wait"); el.classList.add("is-in"); } }, { threshold: 0.3 });
    io.observe(sheet);
  }
  el.refs = chips;
  el.exact = cut ? face.show === "wh" : true;        // 圖上看到的大小是不是每一邊都照實
  el.boxed = !cut;
  el.bare = bare;
  return el;
}

/* ================================================================== 寬深高的大數字 */

/** 「寬 8 × 深 5 × 高 12 公分」排成一排大數字；滑到看得見的時候數字會跳上來 */
export function SizeNums(size) {
  const parts = sizeParts(size);
  if (!parts.length) return null;
  const chars = parts.reduce((n, [, v]) => n + String(v).length, 0) + (parts.length - 1) * 1.4;
  const px = chars <= 7 ? 56 : chars <= 10 ? 46 : chars <= 13 ? 38 : 30;
  const nums = [];
  const el = html`<p class="sz-nums" style=${`--n:${px}px`}>
    <span class="sr-only">${sizeText(size)}</span>
    ${parts.map(([k, v], i) => html`${i ? html`<i aria-hidden="true">×</i>` : null}<span class="sz-n" aria-hidden="true"><small>${k || "約"}</small><b class="fat" ref=${(x) => { if (typeof v === "number") nums.push([x, v]); }}>${v}</b></span>`)}
    <small class="sz-u" aria-hidden="true">公分</small>
  </p>`;
  if (nums.length && !reduced() && typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver((list) => {
      if (!list.some((e) => e.isIntersecting)) return;
      io.disconnect();
      for (const [x, v] of nums) countUp(x, v, { ms: 620, fmt: (n) => (Number.isInteger(v) ? String(Math.round(n)) : n.toFixed(1)) });
    }, { threshold: 0.6 });
    io.observe(el);
  }
  return el;
}

/* ================================================================== 一整塊尺寸規格 */

/**
 * 商品頁、店面的「尺寸規格」內容（不含標題）。
 * onAsk＝沒有尺寸時「用 LINE 問尺寸」要做什麼（不給就不放按鈕）；none＝沒有尺寸時的那句話
 * bleed＝方格紙左右貼到畫面邊（放在 .section 裡用）；width＝方格紙多寬（放在面板裡用）；chipClass＝「比大小」那排按鈕用哪個 class（店面有自己的按鈕樣子）
 */
export function SizeBlock(item, { onAsk, none = "這款廠商還沒提供尺寸。", ask = "用 LINE 問尺寸", width, bleed = false, chipClass } = {}) {
  const size = sizeOf(item), board = SizeBoard(item, { width: width || (bleed ? deviceWidth() : 0), chipClass });
  // 大數字已經講過一次的尺寸，表格裡不再重複；一組好幾件、含包裝這種多出來的話才留
  const rows = specRows(item).filter(([k]) => k !== "尺寸" || !size || size.also || size.state);
  const table = rows.length ? SpecTable(rows) : null;
  if (!size) {
    return html`<div class="sz sz-none">
      <p class="t-body"><b>${none}</b></p>
      ${onAsk ? html`<button class="btn btn-ghost" type="button" @click=${onAsk}>${ask}</button>` : null}
      ${table}
    </div>`;
  }
  return html`<div class=${`sz ${bleed ? "is-bleed" : ""}`}>
    ${board}
    ${SizeNums(size)}
    ${table}
    <p class="t-caption sz-foot">${!board ? "" : board.bare ? "虛線框是照尺寸畫的；" : board.boxed ? "虛線框是照尺寸畫的，照片只是放進去對照；" : board.exact ? "圖是照尺寸放的，" : "圖只有標數字的那一邊是照實放的，"}${item.sizeBy === "shop" ? "尺寸是店家自己量的，" : ""}實際商品可能差一點。</p>
  </div>`;
}

/* ================================================================== 衣服的尺寸表 */

const LETTERS = "ABCDEFGH";
/** 每個地方一般怎麼量（「圍」是一圈，所以是平放的寬度乘 2） */
const HOW = {
  衣長: "後領中間量到下擺", 肩寬: "左肩點量到右肩點", 胸圍: "腋下平放的寬度 × 2", 胸寬: "腋下平放，左邊量到右邊", 袖長: "肩點量到袖口",
  腰圍: "腰頭平放的寬度 × 2", 臀圍: "最寬的地方平放的寬度 × 2", 大腿圍: "褲襠下面平放的寬度 × 2", 褲襠: "腰頭量到褲襠",
  褲長: "腰頭量到褲腳", 裙長: "腰頭量到裙襬", 下擺: "下擺平放的寬度 × 2", 褲口: "褲腳平放的寬度",
};
/** 這是什麼衣服：有褲長就是褲子、有裙長就是裙子，不然看品名 */
function kindOf(item, cols) {
  const name = `${item.name || ""} ${item.type || ""}`;
  if (cols.some((c) => /褲長|褲襠|大腿圍|褲口/.test(c))) return "pants";
  if (cols.includes("裙長")) return "skirt";
  if (/裙/.test(name)) return "skirt";
  if (/褲/.test(name)) return "pants";
  return /背心/.test(name) ? "vest" : "top";
}

/**
 * 衣服平放的樣子，量哪裡用字母標出來。有量到的照比例畫，沒量到的用一般的比例（袖子、領口都是示意）。
 * 回傳 { el, exact }：exact＝長和寬都是真的數字（才能說 1 格是 10 公分）
 */
function Garment(kind, cols, row, W) {
  const v = (k) => { const i = cols.indexOf(k); return i >= 0 ? row.v[i] || 0 : 0; };
  const marks = [];                                    // [字母, x1, y1, x2, y2]（公分）
  const mark = (k, ...xy) => { const i = cols.indexOf(k); if (i >= 0 && row.v[i]) marks.push([LETTERS[i], ...xy]); };
  let d, w, h, exact;
  if (kind === "pants") {
    const wa = v("腰圍") / 2 || 34, hip = v("臀圍") / 2 || wa * 1.32, L = v("褲長") || 100, rise = v("褲襠") || 28, hem = v("褲口") || hip * 0.5, th = v("大腿圍") / 2 || hip * 0.62;
    w = hip; h = L; exact = !!(v("褲長") && (v("腰圍") || v("臀圍")));
    const c = w / 2, x0 = c - wa / 2, x1 = c + wa / 2;
    d = `M${x0} 0H${x1}L${w} ${rise * 0.72}L${c + hem + 1} ${L}H${c + 1}L${c} ${rise}L${c - 1} ${L}H${c - hem - 1}L0 ${rise * 0.72}Z`;
    mark("腰圍", x0, 2.5, x1, 2.5); mark("臀圍", 1.5, rise * 0.72, w - 1.5, rise * 0.72); mark("褲襠", c, 0, c, rise);
    mark("大腿圍", c + 1.5, rise + 4, Math.min(w - 1, c + 1.5 + th), rise + 4); mark("褲長", -5, 0, -5, L); mark("褲口", c + 1, L + 4, c + hem + 1, L + 4);
  } else if (kind === "skirt") {
    const wa = v("腰圍") / 2 || 33, L = v("裙長") || 62, hem = v("下擺") / 2 || Math.max(v("臀圍") / 2, wa * 1.5), hip = v("臀圍") / 2 || (wa + hem) / 2;
    w = Math.max(hem, hip); h = L; exact = !!(v("裙長") && v("腰圍"));
    const c = w / 2;
    d = `M${c - wa / 2} 0H${c + wa / 2}L${c + hem / 2} ${L}H${c - hem / 2}Z`;
    mark("腰圍", c - wa / 2, 2.5, c + wa / 2, 2.5); mark("臀圍", c - hip / 2 + 1, 18, c + hip / 2 - 1, 18); mark("裙長", -5, 0, -5, L); mark("下擺", c - hem / 2, L + 4, c + hem / 2, L + 4);
  } else {
    const B = v("胸圍") / 2 || v("胸寬") || 55, L = v("衣長") || 64, S = v("肩寬") || B * 0.88, SL = kind === "vest" ? 0 : v("袖長") || Math.min(62, Math.max(46, L * 0.8));
    const arm = Math.min(L * 0.42, B * 0.36), nk = Math.min(20, B * 0.3), sw = SL ? SL * 0.5 : 0, cuff = B * 0.2, hemW = v("下擺") / 2 || B;
    w = Math.max(B, S + sw * 2, hemW); h = Math.max(L, SL ? 4 + SL * 0.87 + cuff * 0.5 : L); exact = !!(v("衣長") && (v("胸圍") || v("胸寬")));
    const c = w / 2, sh = 4, ux = c + B / 2, sx = c + S / 2, ex = sx + sw, ey = sh + SL * 0.87;
    const right = SL
      ? `L${sx} ${sh}L${ex} ${ey}L${ex - cuff * 0.87} ${ey + cuff * 0.5}L${ux} ${arm + sh}`
      : `L${sx} ${sh}Q${sx - 3} ${arm * 0.6 + sh} ${ux} ${arm + sh}`;
    const left = SL
      ? `L${w - ex + cuff * 0.87} ${ey + cuff * 0.5}L${w - ex} ${ey}L${w - sx} ${sh}`
      : `Q${w - sx + 3} ${arm * 0.6 + sh} ${w - sx} ${sh}`;
    d = `M${c - nk / 2} 0Q${c} ${nk * 0.42} ${c + nk / 2} 0${right}L${c + hemW / 2} ${L}H${c - hemW / 2}L${w - ux} ${arm + sh}${left}Z`;
    mark("肩寬", w - sx, sh - 3, sx, sh - 3); mark("胸圍", w - ux, arm + sh + 2, ux, arm + sh + 2); mark("胸寬", w - ux, arm + sh + 2, ux, arm + sh + 2);
    mark("衣長", c, nk * 0.21, c, L); mark("下擺", c - hemW / 2, L + 4, c + hemW / 2, L + 4);
    if (SL) mark("袖長", sx + 2.2, sh - 1.3, ex + 2.2, ey - 1.3);
  }
  const side = marks.some((m) => m[1] < 0) ? 9 : 0, foot = marks.some((m) => m[2] > h) ? 8 : 0;
  const s = Math.floor(Math.min((W - 28) / (w + side), 214 / (h + foot)) * 10) / 10, cell = Math.round(10 * s);
  const H = Math.round((h + foot) * s + 34), x0 = Math.round((W - (w - side) * s) / 2), y0 = 18;
  const X = (x) => x0 + x * s, Y = (y) => y0 + y * s;
  const el = html`<div class="sz-sheet sz-wear" style=${`height:${H}px;--m:${cell}px;--M:${cell * 5}px;--ox:${X(w / 2)}px;--oy:${Y(0)}px`}>
    <svg class="sz-draw" width=${W} height=${H} viewBox=${`0 0 ${W} ${H}`} aria-hidden="true">${svg`
      <path class="sz-cloth" transform=${`translate(${x0} ${y0}) scale(${s})`} d=${d} />
      ${marks.map(([letter, x1, y1, x2, y2], i) => {
        const t = x1 === x2 ? 0.64 : y1 === y2 ? 0.27 : 0.5, cx = X(x1 + (x2 - x1) * t), cy = Y(y1 + (y2 - y1) * t);
        return svg`<g class="sz-dim sz-way" style=${`--i:${i}`}><path pathLength="1" d=${`M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}`} /><circle cx=${cx} cy=${cy} r="9.500" /><text x=${cx} y=${cy} dy="4.200">${letter}</text></g>`;
      })}`}</svg>
    <span class="sz-scale">${exact ? "示意圖・1 格＝10 公分" : "示意圖"}</span>
  </div>`;
  return { el, exact };
}

/**
 * 衣服的尺寸：表格（每個尺寸量起來多少）＋量哪裡的示意圖＋材質。
 * 沒有量好的數字：寫有哪些尺寸，給「用 LINE 問尺寸」。onAsk 不給就不放按鈕。bleed、width 跟 SizeBlock 一樣
 */
export function SizeChart(item, { onAsk, width, bleed = false } = {}) {
  const chart = chartOf(item), sizes = item.sizes?.length ? item.sizes : [];
  const rows = specRows(item).filter(([k]) => k !== "尺寸"), table = rows.length ? SpecTable(rows) : null;
  if (!chart) {
    const many = sizes.length > 1;
    return html`<div class="sz sz-none">
      <p class="t-body"><b>${many ? `這款有 ${sizes.join("、")} ${sizes.length} 個尺寸。` : sizes[0] === "F" || !sizes.length ? "這款是單一尺寸。" : `這款只有 ${sizes[0]}。`}</b>廠商還沒提供量起來的數字。</p>
      ${onAsk ? html`<button class="btn btn-ghost" type="button" @click=${onAsk}>用 LINE 問尺寸</button>` : null}
      ${table}
    </div>`;
  }
  const W = Math.round(width || (bleed ? deviceWidth() : deviceWidth() - 28)), kind = kindOf(item, chart.cols), wear = Garment(kind, chart.cols, chart.rows[Math.floor((chart.rows.length - 1) / 2)], W);
  const el = html`<div class=${`sz ${bleed ? "is-bleed" : ""}`}>
    <div class="sz-board">${wear.el}</div>
    ${SizeTable(item, { letters: true })}
    <ul class="sz-how" aria-label="量哪裡（一般的量法）">${chart.cols.map((c, i) => html`<li><span class="no" aria-hidden="true">${LETTERS[i]}</span><b>${c}</b><span>${HOW[c] || ""}</span></li>`)}</ul>
    <p class="t-caption sz-foot">單位是公分。${chart.note ? `${chart.note}。` : ""}<b>這是衣服本身的尺寸，不是身體的尺寸</b>：拿一件合身的衣服來比最準。手工量的，會差一點。</p>
    ${table}
  </div>`;
  if (!reduced() && typeof IntersectionObserver === "function") {
    const board = el.querySelector(".sz-board");
    board.classList.add("is-wait");
    const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { io.disconnect(); board.classList.remove("is-wait"); board.classList.add("is-in"); } }, { threshold: 0.3 });
    io.observe(board);
  }
  return el;
}

/** 只有表格的尺寸表：一個尺寸一列。letters＝欄位前面放 A、B…（跟示意圖對得起來） */
export function SizeTable(item, { letters = false } = {}) {
  const chart = chartOf(item);
  if (!chart) return null;
  return html`<table class="sz-chart">
    <caption class="sr-only">尺寸表，單位公分</caption>
    <thead><tr><th scope="col">尺寸</th>${chart.cols.map((c, i) => html`<th scope="col">${letters ? html`<span class="no" aria-hidden="true">${LETTERS[i]}</span>` : null}${c}</th>`)}</tr></thead>
    <tbody>${chart.rows.map((r) => html`<tr><th scope="row">${r.size === "F" ? "單一尺寸" : r.size}</th>${r.v.map((n) => html`<td>${n ?? "—"}</td>`)}</tr>`)}</tbody>
  </table>`;
}

/* ================================================================== 商品卡上的小標 */

/** 商品卡角落：「高 12 cm」「S–XL」。沒有尺寸就不放 */
export function SizeMark(item) {
  const text = sizeShort(item);
  if (!text) return null;
  const wear = !!item.sizes?.length;
  return html`<span class="sz-mark ${wear ? "is-wear" : ""}"><span class="sr-only">${wear ? "尺寸 " : "大小 "}</span>${text}</span>`;
}

