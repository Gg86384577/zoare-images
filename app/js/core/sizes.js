// ZOARÉ app — 尺寸規格的畫面零件。資料怎麼讀在 js/data/size.js，這裡只管畫；樣式在 css/sizes.css。
//
//   SizeBlock(item, { onAsk })   → 一整塊：方格紙比大小 → 寬深高的大數字 → 規格表（材質、配件、包裝、說明）；沒有尺寸就老實說，給一條出路
//   SizeBoard(item)              → 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換
//   SizeChart(item, { onAsk })   → 衣服：尺寸表（每個尺寸量起來多少）＋量哪裡的示意圖
//   SizeTable(item)              → 只有表格的尺寸表（店面的商品面板用）
//   SizeMark(item)               → 商品卡角落的小標：「高 12 cm」「S–XL」
//   SpecTable(rows)              → 兩欄的規格表（三種商品頁、店面都用這一個）
//
// 方格紙上的東西都是照比例算的：1 格是幾公分寫在紙的角落。廠商沒給的尺寸不畫、不猜。
// 只算、不碰畫面的三個（可以直接用 node 測）：wearShape 這是什麼衣服｜wearPlan 示意圖怎麼畫、字母標在哪｜tablePlan 尺寸表怎麼排才不會比手機寬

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
  const W = Math.round(width || deviceWidth() - 40), long = Math.max(face.w, face.h), auto = refFor(long);
  const from = Math.max(0, Math.min(auto - 1, REFS.length - 3)), choices = REFS.slice(from, from + 3);
  let ref = REFS[auto];
  // 寫在線上的數字：量過的那一邊才寫
  const real = (side) => (size.lo ? `${size.lo}–${size.hi}` : trim(side === "w" ? (size.w || size.dia || face.w) : (size.h || face.h)));
  const bare = !cut && item.own && !item.hasPic;      // 小賣家自己的商品還沒放照片：只畫框，不把代替用的小卡放進去
  const obj = cut ? html`<span class="sz-obj">${Shot(item, { ink: { dx: 5, dy: 3, blur: 3 } })}</span>`
    : html`<span class=${`sz-obj is-box ${bare ? "is-bare" : ""}`}>${bare ? null : html`<img src=${item.img} alt="" loading="lazy" decoding="async" draggable="false">`}</span>`;
  const sheet = html`<div class="sz-sheet" role="img"></div>`;
  // 「比大小」那排按鈕只做一次，換的時候只改哪一顆亮著：整排重做的話，用鍵盤或旁白操作的人按完就找不到剛剛那一顆了
  const btns = choices.map((r) => html`<button class=${chipClass} type="button" @click=${() => swap(r)}>${r.name}</button>`);
  const chips = html`<div class="chips sz-refs" role="group" aria-label="換一個東西比大小"><b class="t-micro sz-vs" aria-hidden="true">比大小</b>${btns}</div>`;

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
    btns.forEach((b, i) => { const on = choices[i] === ref; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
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
  const px = chars <= 10 ? 32 : chars <= 13 ? 29 : 25;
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
 * width＝方格紙多寬（放在面板裡用）；chipClass＝「比大小」那排按鈕用哪個 class（店面有自己的按鈕樣子）
 */
export function SizeBlock(item, { onAsk, none = "這款廠商還沒提供尺寸。", ask = "用 LINE 問尺寸", width = 0, chipClass } = {}) {
  const size = sizeOf(item), board = SizeBoard(item, { width, chipClass });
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
  return html`<div class="sz">
    ${board}
    ${SizeNums(size)}
    ${table}
    <p class="t-caption sz-foot">${!board ? "" : board.bare ? "虛線框是照尺寸畫的；" : board.boxed ? "虛線框是照尺寸畫的，照片只是放進去對照；" : board.exact ? "圖是照尺寸放的，" : "圖只有標數字的那一邊是照實放的，"}${item.sizeBy === "shop" ? "尺寸是店家自己量的，" : ""}${size.fit ? "廠商只寫了這個範圍，沒寫量的是哪裡，" : ""}實際商品可能差一點。</p>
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
/**
 * 這是什麼衣服：有沒有上半身（up）、有沒有袖子（arms）、下面接的是裙子還是褲管（low＝"skirt"｜"legs"｜""）。
 * 先看量了哪些地方（有褲長就有褲管、有裙長就有裙子、有胸圍肩寬就有上半身），看不出來才看品名。
 * 洋裝＝上半身接裙子、連身褲＝上半身接褲管：整件畫得出來，「衣長」「胸圍」才有地方標。
 */
export function wearShape(item, cols) {
  const name = `${item.name || ""} ${item.type || ""}`, has = (re) => cols.some((c) => re.test(c));
  const low = has(/褲長|褲襠|大腿圍|褲口/) ? "legs" : cols.includes("裙長") ? "skirt" : /裙|洋裝/.test(name) ? "skirt" : /褲/.test(name) ? "legs" : "";
  const up = !low || has(/肩寬|胸圍|胸寬|袖長/) || /連身|連體|連衣|洋裝|吊帶|背帶|背心裙/.test(name) || (cols.includes("衣長") && has(/褲長|裙長/));
  return { up, low, arms: up && (cols.includes("袖長") || !/背心|無袖|吊帶|背帶|細肩帶|削肩/.test(name)) };
}

const cut = (n) => Math.round(n * 100) / 100;
/** 一個點離一條線（o＝{ x1, y1, x2, y2 }）多遠 */
const away = (o, x, y) => { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, t = Math.max(0, Math.min(1, ((x - o.x1) * dx + (y - o.y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - o.x1 - dx * t, y - o.y1 - dy * t); };

/**
 * 衣服平放的樣子要怎麼畫（只算，不碰畫面）。有量到的照比例畫，沒量到的用一般的比例（袖子、領口、腰在哪都是示意）。
 * shape＝wearShape 的結果；vals＝畫圖用的數字（跟 cols 一欄一欄對齊）；W＝紙多寬（px）；own＝中間那個尺寸自己的數字（都是它的才能說「1 格＝10 公分」）。
 * 回傳 { d 外形, marks 每一條量線和上面的字母, letters 每一欄的字母（圖上標不到的那一欄是空字串）, exact, … }：
 * 字母只發給真的標在圖上的欄位，所以表格、說明裡有字母的，圖上一定找得到。
 */
export function wearPlan({ up, low, arms }, cols, vals, W, own = vals) {
  const v = (k) => +vals[cols.indexOf(k)] || 0, real = (k) => !!own[cols.indexOf(k)];
  // R＝右半邊外形的點，從肩膀往下（x 是離中線多遠，左半邊照鏡子）；inner＝兩條褲管中間；lines＝量線；outs＝畫在衣服外面的長度線（先左後右）
  const R = [], inner = [], lines = [], outs = [], xs = [];
  const line = (k, x1, y1, x2, y2, t) => { if (v(k) && !lines.some((m) => m.k === k)) lines.push({ k, x1, y1, x2, y2, t }); };
  const out = (k, y1) => { if (v(k) && outs.length < 2) outs.push({ k, y1 }); };
  let B = 0, T = 0, yW = 0, nk = 0;                    // 胸寬、整件多長、腰在哪（只有下半身的是 0）、領口多寬
  if (up) {
    B = v("胸圍") / 2 || v("胸寬") || (low && v("腰圍") ? v("腰圍") * 0.58 : 55);
    T = v("衣長") || (low === "skirt" ? v("裙長") || 105 : low ? (v("褲長") ? v("褲長") + 40 : 140) : 64);
    const S = v("肩寬") || B * 0.88, SL = arms ? v("袖長") || Math.min(62, Math.max(46, T * 0.8)) : 0;
    const arm = Math.min(T * 0.42, B * 0.36), sw = SL * 0.5, cuff = B * 0.2, sh = 4, ux = B / 2, sx = S / 2, ex = sx + sw, ey = sh + SL * 0.87;
    nk = Math.min(20, B * 0.3);
    R.push([sx, sh]);
    if (SL) R.push([ex, ey], [ex - cuff * 0.87, ey + cuff * 0.5], [ux, arm + sh]); else R.push([ux, arm + sh, sx - 3, arm * 0.6 + sh]);
    line("肩寬", -sx, sh - 3, sx, sh - 3); line("胸圍", -ux, arm + sh + 2, ux, arm + sh + 2); line("胸寬", -ux, arm + sh + 2, ux, arm + sh + 2);
    if (SL) line("袖長", sx + 2.2, sh - 1.3, ex + 2.2, ey - 1.3);
    if (low) {
      // 腰在哪：衣長和腰以下的長度都有量就算得出來，不然用一般的位置（肩膀往下 40 公分左右）
      const part = v(low === "skirt" ? "裙長" : "褲長");
      yW = part && T - part >= arm + sh + 6 && part >= T * 0.3 ? T - part : Math.min(T * 0.6, Math.max(arm + sh + 8, Math.min(40, T * (low === "skirt" ? 0.45 : 0.5))));
    } else {
      const wa = v("腰圍") / 2, hip = v("臀圍") / 2, hem = v("下擺") / 2 || hip || B, yM = Math.max(arm + sh + 4, Math.min(40, T * 0.66)), yH = Math.min(T - 1, Math.max(yM + 6, T - 8));
      if (wa) R.push([wa / 2, yM]);
      R.push([hem / 2, T]); xs.push(hip / 2);
      line("衣長", 0, nk * 0.21, 0, T); line("腰圍", -wa / 2, yM, wa / 2, yM); line("臀圍", -hip / 2 + 1, yH, hip / 2 - 1, yH); line("下擺", -hem / 2, T + 4, hem / 2, T + 4);
    }
  }
  if (low === "legs") {
    const wa = v("腰圍") / 2 || (up ? B * 0.82 : 34), hip = v("臀圍") / 2 || (up ? Math.max(wa * 1.2, B * 0.96) : wa * 1.32);
    if (!up) T = v("褲長") || v("裙長") || v("衣長") || 100;
    const rise = Math.min(v("褲襠") || 28, (T - yW) * 0.9), hem = v("褲口") || v("下擺") / 2 || hip * 0.5, th = v("大腿圍") / 2 || hip * 0.62, yH = yW + rise * 0.72, yC = yW + rise, top = yW + (up ? 0 : 2.5);
    R.push([wa / 2, yW], [hip / 2, yH], [hem + 1, T]); inner.push([1, T], [0, yC], [-1, T]);
    line("腰圍", -wa / 2, top, wa / 2, top); line("臀圍", -hip / 2 + 1.5, yH, hip / 2 - 1.5, yH); line("褲襠", 0, yW, 0, yC);
    line("大腿圍", 1.5, Math.min(yC + 4, T - 1), Math.min(hip / 2 - 1, 1.5 + th), Math.min(yC + 4, T - 1)); line("褲口", 1, T + 4, hem + 1, T + 4); line("下擺", -hem - 1, T + 4, -1, T + 4);
    // 連身褲：整件的長度畫在左邊外面、褲子的長度畫在右邊外面。只有褲子的：廠商把褲長寫成「衣長」「裙長」的也當長度標
    if (up) out("衣長", 0);
    out("褲長", yW); out("裙長", yW);
    if (!up) out("衣長", 0);
  } else if (low) {
    const wa = v("腰圍") / 2 || (up ? B * 0.86 : 33);
    if (!up) T = v("裙長") || v("衣長") || 62;
    const hem = v("下擺") / 2 || (up ? Math.max(B, v("臀圍") / 2) * 1.3 : Math.max(v("臀圍") / 2, wa * 1.5)), hip = v("臀圍") / 2 || (wa + hem) / 2;
    const yH = up ? Math.min(T - 6, yW + 19) : Math.min(18, T * 0.6), top = yW + (up ? 0 : 2.5);
    R.push([wa / 2, yW]);
    if (up && v("臀圍")) R.push([hip / 2, yH]);
    R.push([hem / 2, T]); xs.push(hip / 2);
    line("腰圍", -wa / 2, top, wa / 2, top); line("臀圍", -hip / 2 + 1, yH, hip / 2 - 1, yH); line("下擺", -hem / 2, T + 4, hem / 2, T + 4);
    if (up) {
      // 洋裝：衣長是領口到裙襬。只寫「裙長」的洋裝，廠商指的也是整件；衣長、裙長都有，裙長才是腰以下那一段
      line("衣長", 0, nk * 0.21, 0, T);
      if (v("衣長")) line("裙長", wa * 0.25, yW, wa * 0.25, T, 0.62); else line("裙長", 0, nk * 0.21, 0, T);
    } else { out("裙長", 0); out("衣長", 0); }
  }
  const hw = Math.max(...R.map((p) => p[0]), ...xs), h = Math.max(T, ...R.map((p) => p[1]));
  const reach = Math.max(0, ...lines.map((m) => Math.max(Math.abs(m.x1), Math.abs(m.x2)) - hw));      // 量線比衣服寬出去多少（袖長那條線貼著袖子外面）
  outs.forEach((o, i) => { const x = (i ? 1 : -1) * (hw + 5); lines.push({ k: o.k, x1: x, y1: o.y1, x2: x, y2: T }); });
  const side = outs.length ? 9 : 0, sideR = outs.length > 1 ? 9 : 0, foot = lines.some((m) => m.y2 > h) ? 8 : 0;
  // 連身的衣服比較長，紙也給高一點，不然整件縮得太小、字母會擠在一起
  const s = Math.max(0.3, Math.floor(Math.min((W - 28) / (hw * 2 + side + sideR), (up && low ? 268 : 214) / (h + foot), reach ? 13 / reach : 99) * 10) / 10), cell = Math.round(10 * s);
  const length = up ? real("衣長") || (low === "skirt" && real("裙長")) : low === "skirt" ? real("裙長") || real("衣長") : real("褲長") || real("裙長") || real("衣長");
  const exact = !!(length && (up ? real("胸圍") || real("胸寬") : real("腰圍") || (low === "legs" && real("臀圍"))));
  const x0 = Math.round((W - (hw * 2 - side + sideR) * s) / 2), tag = exact ? 150 : 64, X = (x) => cut(x0 + (hw + x) * s);      // tag＝右上角「示意圖」那塊牌子多寬
  // 最上面的量線（肩寬、腰圍）右邊那一頭、或是衣服的右肩（寬版的外套）有一段會被牌子蓋住的話，整件往下放一點。
  // hid＝這一段線（公分）有沒有哪裡跑到牌子下面：只看比牌子左緣還右邊的那一截，直線最高的地方一定在那一截的兩頭
  const edge = W - tag;
  const hid = (x1, y1, x2, y2) => {
    let ax = X(x1), ay = 18 + y1 * s, bx = X(x2), by = 18 + y2 * s;
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
    return bx > edge && Math.min(ax >= edge ? ay : ay + ((by - ay) * (edge - ax)) / (bx - ax), by) < 26;
  };
  const rim = [up ? [nk / 2, 0] : [-R[0][0], R[0][1]], ...R];      // 衣服右半邊的外形，從最上面往下
  const y0 = lines.some((m) => hid(m.x1, m.y1, m.x2, m.y2)) || rim.some((q, i) => i && hid(rim[i - 1][0], rim[i - 1][1], q[0], q[1])) ? 28 : 18, H = Math.round((h + foot) * s + y0 + 16);
  const Y = (y) => cut(y0 + y * s), P = (x, y) => `${cut(hw + x)} ${cut(y)}`;
  let d = up ? `M${P(-nk / 2, 0)}Q${P(0, nk * 0.42)} ${P(nk / 2, 0)}` : `M${P(-R[0][0], R[0][1])}`;
  for (const [x, y, qx, qy] of R) d += qx == null ? `L${P(x, y)}` : `Q${P(qx, qy)} ${P(x, y)}`;
  for (const [x, y] of inner) d += `L${P(x, y)}`;
  for (let i = R.length - 1; i >= 0; i--) { const q = R[i + 1]; d += q && q[2] != null ? `Q${P(-q[2], q[3])} ${P(-R[i][0], R[i][1])}` : `L${P(-R[i][0], R[i][1])}`; }
  // 字母放在線上的哪裡：照習慣的位置放，會跟別的字母疊到、壓在別條量線上（看不出來是標哪一條）、跑出紙外、壓到右上角那塊牌子的，就沿著線換一個位置。短的線能換的位置少，先放
  const marks = lines.map((m) => ({ k: m.k, x1: X(m.x1), y1: Y(m.y1), x2: X(m.x2), y2: Y(m.y2), t: m.t })), done = [];
  for (const m of [...marks].sort((a, b) => Math.hypot(a.x2 - a.x1, a.y2 - a.y1) - Math.hypot(b.x2 - b.x1, b.y2 - b.y1))) {
    const tries = [m.t, ...(m.x1 === m.x2 ? [0.64, 0.36, 0.5, 0.8, 0.2, 0.92, 0.08] : m.y1 === m.y2 ? [0.27, 0.73, 0.5, 0.12, 0.88, 0, 1] : [0.5, 0.36, 0.64, 0.22, 0.78])].filter((t) => t != null);
    const others = marks.filter((o) => o !== m && (away(o, m.x1, m.y1) > 1 || away(o, m.x2, m.y2) > 1));      // 別條量線（胸圍、胸寬是同一條，不算）
    let best = null;
    for (const t of tries) {
      const cx = cut(m.x1 + (m.x2 - m.x1) * t), cy = cut(m.y1 + (m.y2 - m.y1) * t);
      const room = Math.min(cx - 10, W - 10 - cx, cy - 10, H - 10 - cy, cx + 10 > W - tag && cy - 10 < 24 ? -1 : 9, ...done.map((o) => Math.hypot(o.cx - cx, o.cy - cy) - 21), ...others.map((o) => away(o, cx, cy) - 13));
      if (!best || room > best.room) best = { cx, cy, room };
      if (room >= 0) break;
    }
    m.cx = Math.max(10, Math.min(W - 10, best.cx)); m.cy = Math.max(10, Math.min(H - 10, best.cy)); delete m.t;
    done.push(m);
  }
  let n = 0;
  const letters = cols.map((c) => (marks.some((m) => m.k === c) ? LETTERS[n++] : ""));
  for (const m of marks) m.letter = letters[cols.indexOf(m.k)];
  return { d: `${d}Z`, marks, letters, exact, W, H, s, cell, x0, y0, ox: X(0) };
}

/** 把 wearPlan 算好的畫出來：方格紙上一件平放的衣服，量哪裡用字母標 */
function Garment(p) {
  return html`<div class="sz-sheet sz-wear" style=${`height:${p.H}px;--m:${p.cell}px;--M:${p.cell * 5}px;--ox:${p.ox}px;--oy:${p.y0}px`}>
    <svg class="sz-draw" width=${p.W} height=${p.H} viewBox=${`0 0 ${p.W} ${p.H}`} aria-hidden="true">${svg`
      <path class="sz-cloth" transform=${`translate(${p.x0} ${p.y0}) scale(${p.s})`} d=${p.d} />
      ${p.marks.map((m, i) => svg`<g class="sz-dim sz-way" style=${`--i:${i}`}><path pathLength="1" d=${`M${m.x1} ${m.y1}L${m.x2} ${m.y2}`} /><circle cx=${m.cx} cy=${m.cy} r="9.500" /><text x=${m.cx} y=${m.cy} dy="4.200">${m.letter}</text></g>`)}`}</svg>
    <span class="sz-scale">${p.exact ? "示意圖・1 格＝10 公分" : "示意圖"}</span>
  </div>`;
}

/** 一件衣服的示意圖和說明（只算，不碰畫面）：plan 怎麼畫、how「量哪裡」一條一條、foot 最下面的說明（粗體在中間那段）。W＝紙多寬 */
export function wearOf(item, chart, W) {
  const at = Math.floor((chart.rows.length - 1) / 2);
  // 照中間那個尺寸畫；它沒填的那一格，借最近的尺寸的數字來畫（圖只是示意），這樣每一欄都標得到
  const vals = chart.cols.map((_, i) => { for (let k = 0; k < chart.rows.length; k++) { const n = chart.rows[at - k]?.v[i] || chart.rows[at + k]?.v[i]; if (n) return n; } return 0; });
  const plan = wearPlan(wearShape(item, chart.cols), chart.cols, vals, W, chart.rows[at].v);
  // 「量哪裡」：圖上有標的放字母；不在我們清單裡的欄位（別人自己取的名字）不知道怎麼量，就不列
  const how = chart.cols.map((c, i) => (plan.letters[i] || HOW[c] ? { letter: plan.letters[i], k: c, text: HOW[c] || "" } : null)).filter(Boolean);
  return { plan, how, foot: [`單位是公分。${chart.note ? `${chart.note}。` : ""}`, "這是衣服本身的尺寸，不是身體的尺寸", "：拿一件合身的衣服來比最準。手工量的，會差一點。"] };
}

/**
 * 衣服的尺寸：表格（每個尺寸量起來多少）＋量哪裡的示意圖＋材質。
 * 沒有量好的數字：寫有哪些尺寸，給「用 LINE 問尺寸」。onAsk 不給就不放按鈕。width 跟 SizeBlock 一樣
 */
export function SizeChart(item, { onAsk, width } = {}) {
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
  const { plan, how, foot } = wearOf(item, chart, Math.round(width || deviceWidth() - 40));
  const el = html`<div class="sz">
    ${plan.marks.length ? html`<div class="sz-board">${Garment(plan)}</div>` : null}
    ${SizeTable(item, { letters: plan.letters, width })}
    ${how.length ? html`<ul class="sz-how" aria-label="量哪裡（一般的量法）">${how.map((x) => html`<li><span class=${x.letter ? "no" : null} aria-hidden="true">${x.letter}</span><b>${x.k}</b><span>${x.text}</span></li>`)}</ul>` : null}
    <p class="t-caption sz-foot">${foot[0]}<b>${foot[1]}</b>${foot[2]}</p>
    ${table}
  </div>`;
  const board = el.querySelector(".sz-board");
  if (board && !reduced() && typeof IntersectionObserver === "function") {
    board.classList.add("is-wait");
    const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { io.disconnect(); board.classList.remove("is-wait"); board.classList.add("is-in"); } }, { threshold: 0.3 });
    io.observe(board);
  }
  return el;
}

/* ---------- 尺寸表怎麼排才放得下 ---------- */

// 一個字大概多寬（字的大小當 1）。照字型量過的，寧可估寬一點：估窄了字會擠出格子
const FAT = [0.67, 0.43, 0.56, 0.58, 0.61, 0.55, 0.62, 0.52, 0.62, 0.62];       // 大數字（--fat）0 到 9
const numEm = (n, face) => { let w = 0; for (const ch of n == null ? "—" : String(n)) w += ch === "." ? (face === 2 ? 0.36 : 0.28) : ch >= "0" && ch <= "9" ? (face === 0 ? FAT[ch] : face === 1 ? 0.56 : 0.61) : 1; return w; };
const textEm = (s) => { let w = 0; for (const ch of String(s)) w += ch > "\u2e7f" ? (ch.length > 1 ? 1.25 : 1) : ch > "~" ? 1 : ch === "@" ? 1.04 : /[m%]/.test(ch) ? 0.99 : /[MWw]/.test(ch) ? 0.94 : /[A-Z&]/.test(ch) ? 0.78 : /[ ijlI.,:;'|]/.test(ch) ? 0.36 : /[-\/()[\]{}\\!ft]/.test(ch) ? 0.45 : 0.66; return w; };

/**
 * 尺寸表要怎麼排，才不會比手機還寬（只算，不碰畫面）。最多 6 欄、數字到 300.5、尺寸名稱 12 個字都要放得下。
 * letters＝每一欄的字母（沒有就是店面用的樸素版，數字用內文的字）；fit＝表格最窄的時候多寬（px）。
 * 照順序試：數字從大排到小，放不下就先把字母疊到欄名上面、把長的尺寸名稱折成兩行，再不行才把數字縮小（最小 12px）。
 * 回傳 { px 數字多大, gap 欄跟欄中間留多少, slim 數字換成窄的字, stack 字母疊在欄名上面, fold 欄名折行, wrap 尺寸名稱折行, widths 每一欄佔幾 % }
 */
export function tablePlan(chart, { letters, fit = 332 } = {}) {
  const plain = !letters, steps = plain ? [19, 17, 15, 14, 13, 12] : [30, 26, 22, 20, 18, 16, 14, 13, 12];
  const name = Math.max(...chart.rows.map((r) => textEm(r.size === "F" ? "單一尺寸" : r.size))), label = chart.cols.map(textEm);
  let best = null;
  steps.forEach((px, step) => {
    const face = plain ? 2 : px < 20 ? 1 : 0, gap = Math.max(6, Math.round(px * 0.4));      // 數字愈大，欄跟欄中間要留愈多，不然兩個數字會連成一個
    const num = chart.cols.map((_, c) => Math.max(...chart.rows.map((r) => numEm(r.v[c], face))) * px);
    for (const lines of [1, 2, 3]) for (const stack of plain ? [false] : [false, true]) for (const fold of stack || plain ? [1, 2, 3] : [1]) {
      const cost = step + (lines > 2 ? 20 : lines - 1) * 1.5 + (stack ? 0.25 : 0) + (fold > 2 ? 20 : fold - 1) * 1.2;      // 折成三行是最後的辦法
      if (best && best.ok && cost >= best.cost) continue;
      const first = Math.max(27, lines === 1 ? name * 15 : Math.ceil(name / lines) * 13) + 2;
      const need = chart.cols.map((_, c) => { const text = (fold === 1 ? label[c] : Math.ceil(label[c] / fold)) * 13, mark = letters?.[c] ? (stack ? 19 : 24) : 0; return Math.ceil(Math.max(num[c], stack ? Math.max(text, mark) : text + mark)) + 1 + gap; });
      const total = first + need.reduce((a, b) => a + b, 0), ok = total <= fit;
      if (ok || !best || !best.ok) best = { ok, cost, px, gap, slim: face === 1, stack, fold: fold > 1, wrap: lines > 1, widths: [first, ...need].map((w) => Math.floor((w / total) * 10000) / 100) };      // 無條件捨去：加起來不會超過 100%
    }
  });
  return best;
}

/**
 * 只有表格的尺寸表：一個尺寸一列。letters＝每一欄前面放的字母（跟示意圖對得起來；SizeChart 會給。給 true 就每一欄照順序 A、B、C）。
 * 不給 letters 就是樸素版（店面的商品面板用）：數字用內文的字。width＝表格會有多寬（不給就照手機寬度算）
 */
export function SizeTable(item, { letters, width } = {}) {
  const chart = chartOf(item);
  if (!chart) return null;
  if (letters === true) letters = chart.cols.map((_, i) => LETTERS[i]);
  const p = tablePlan(chart, { letters, fit: Math.min(332, width || deviceWidth() - 28) });
  const cls = ["sz-chart", !letters && "is-plain", p.slim && "is-slim", p.stack && "is-stack", p.fold && "is-fold", p.wrap && "is-wrap"].filter(Boolean).join(" ");
  return html`<table class=${cls} style=${`--sz-n:${p.px}px;--sz-g:${p.gap}px`}>
    <caption class="sr-only">尺寸表，單位公分</caption>
    <thead><tr><th scope="col" style=${`width:${p.widths[0]}%`}>尺寸</th>${chart.cols.map((c, i) => html`<th scope="col" style=${`width:${p.widths[i + 1]}%`}>${letters?.[i] ? html`<span class="no" aria-hidden="true">${letters[i]}</span>` : null}${c}</th>`)}</tr></thead>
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

