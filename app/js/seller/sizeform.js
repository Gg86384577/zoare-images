// 我的商城：填尺寸用的幾格。自己的商品（商品資料）、幫 ZOARÉ 的商品補尺寸（上架頁）都用這一份。
//
//   DimFields({ value, onChange })            → 寬、深、高三格（公分），填幾個都可以
//   ChartFields({ sizes, value, onChange })   → 衣服的尺寸表：先點要量哪幾個地方，再一個尺寸一列填數字
//   openMeasure(item, { onDone })             → 面板：廠商沒給尺寸的商品，自己量了補上去（存在 seller.measures）
//   specToSave({ wear, size, chart, sizes })  → 存的時候，寬深高和尺寸表留哪一種（純函式）
//   overText(names, max)                      → 數字打太大時，格子旁邊那句話（純函式）
//
// 填的東西都會再過一次 fixSize／fixChart（data/size.js），亂填的不會存進去；打太大、不會存的那一格，當場在旁邊講。

import { html, mount } from "../core/dom.js";
import { shake } from "../core/motion.js";
import { tidy } from "../core/number.js";
import { openSheet, toast } from "../core/sheet.js";
import { fixSize, fixChart, sizeText, PLACES, SIZE_MAX } from "../data/size.js";
import { measureOf, setMeasure } from "../data/seller.js";

/** 尺寸的格子：小數一位，最多五個字（120.5） */
const CM = { places: 1, max: 5 };

/** 最多填到幾公分（side＝寬深高，wear＝衣服的尺寸表）：就是 data/size.js 的 fixSize、fixChart 收的上限，寫在那邊，這裡只是拿來用 */
export { SIZE_MAX };
const over = (v, max) => Number(v) > max;
/** 寬深高那一格的數字很胖：打到四個數字（120.5）字要小一號，五個數字再小一號，不然在格子裡看不完（css/seller.css 的 data-long） */
export const longOf = (v) => { const n = String(v).replace(/\D/g, "").length; return n >= 5 ? "2" : n === 4 ? "1" : ""; };
/**
 * 數字打太大、存的時候不會算的那幾格，旁邊要講的話：overText(["寬"], 400) →「寬最多 400 公分，這格先不算。」
 * names＝是哪幾格（「寬」「M 的胸圍」）；沒有就回空字串
 */
export function overText(names, max) {
  const n = names.length;
  if (!n) return "";
  if (n === 1) return `${names[0]}最多 ${max} 公分，這格先不算。`;
  return n <= 3 ? `${names.join("、")}最多 ${max} 公分，這 ${n} 格先不算。` : `${names.slice(0, 3).join("、")}等 ${n} 格最多 ${max} 公分，都先不算。`;
}
const SIDES = [["w", "寬"], ["d", "深"], ["h", "高"]];
/** 寬深高現在填的：value 整理好的（都沒填是 null）｜bad 哪幾格打太大｜warn 打太大要講的話｜seen 客人會看到什麼 */
export function dimsSay(d) {
  const value = fixSize(d), big = SIDES.filter(([k]) => over(d[k], SIZE_MAX.side));
  return { value, bad: big.map(([k]) => k), warn: overText(big.map(([, label]) => label), SIZE_MAX.side), seen: value ? `客人會看到：${sizeText(value)}` : big.length ? "" : "填幾個都可以，沒量的那一邊空著。" };
}
/** 把打太大的那一格標起來（紅框；旁白會說這格不對，再唸 why 那個元素裡寫的原因），改回來就拿掉 */
const flag = (input, bad, why) => { for (const [k, v] of [["aria-invalid", "true"], ["aria-describedby", why.id]]) if (bad) input.setAttribute(k, v); else input.removeAttribute(k); };
let seq = 0;        // 每一組格子一個號碼，id 才不會撞（商品資料那一頁開著，上面又開「自己量的尺寸」面板的時候）
/** 換一句話。一樣的話不重寫：旁白會把重寫當成新的，每打一個字就再唸一次 */
export const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };

/**
 * 存的時候，尺寸規格留哪一種（寬深高、尺寸表只存一種）。wear＝現在選的是「衣服」；size、chart＝兩邊現在填的；sizes＝現在有哪些尺寸。
 * 選的那一種有填數字 → 存它，另一種換掉；選的那一種是空的 → 另一種填過的照舊留著，不會因為切過去看一眼就不見。
 * 回傳 { size, chart, other }：不存的那一種是 null；other＝另一種會怎樣："keep" 留著｜"drop" 換掉｜""（另一種本來就沒填），畫面拿來先講清楚
 */
export function specToSave({ wear = false, size, chart, sizes = [] } = {}) {
  const box = fixSize(size), table = fixChart(chart, sizes.length ? sizes : ["F"]);
  const mine = wear ? table : box, rest = wear ? box : table;
  const useTable = mine ? wear : !wear;
  return { size: useTable ? null : box, chart: useTable ? table : null, other: !rest ? "" : mine ? "drop" : "keep" };
}

/** 寬、深、高。value＝{ w, d, h }（沒量的那一邊不用給）；每改一次呼叫 onChange(整理好的值；都沒填是 null) */
export function DimFields({ value, onChange } = {}) {
  const d = { w: value?.w ? String(value.w) : "", d: value?.d ? String(value.d) : "", h: value?.h ? String(value.h) : "" };
  const inputs = {};
  let warn, seen;
  const out = () => fixSize(d);
  const paint = () => {
    const now = dimsSay(d);
    for (const [k] of SIDES) { flag(inputs[k], now.bad.includes(k), warn); inputs[k].dataset.long = longOf(d[k]); }
    say(warn, now.warn);
    say(seen, now.seen);
  };
  const Cell = ([k, label]) => html`<label class="sl-dim"><span>${label}</span>
    <span class="input-affix"><input class="input" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="—" value=${d[k]} ref=${(x) => { inputs[k] = x; }}
      @input=${(e) => { d[k] = tidy(e.currentTarget, { ...CM, last: d[k] }); paint(); onChange?.(out()); }}><span class="affix">公分</span></span></label>`;
  const el = html`<div class="col g3"><div class="sl-dims" role="group" aria-label="寬、深、高">${SIDES.map(Cell)}</div>
    <p class="field-hint" aria-live="polite"><strong class="t-warn sl-over" id=${`sl-over-${++seq}`} ref=${(x) => { warn = x; }}></strong><span ref=${(x) => { seen = x; }}></span></p></div>`;
  paint();
  return el;
}

// 最常量的八個地方（其他的很少用，放太多反而難選）
export const COMMON = ["衣長", "肩寬", "胸圍", "袖長", "腰圍", "臀圍", "褲長", "裙長"];
export const MOST = 4;
export const WEAR_NOTE = "單位是公分，衣服平放量。「圍」是一圈，所以是平放的寬度 × 2。";
/** 要選哪幾個地方：常量的八個，加上他已經選的，照固定的順序排 */
export const placesOf = (cols) => [...new Set([...COMMON, ...cols])].sort((a, b) => PLACES.indexOf(a) - PLACES.indexOf(b));
export const inPlace = (cols) => [...cols].sort((a, b) => PLACES.indexOf(a) - PLACES.indexOf(b));
/** 尺寸表那一列叫什麼：沒分尺寸的寫「單一」 */
export const headOf = (s) => (s === "F" ? "單一" : s);
/** 存起來的樣子。get(尺寸, 量哪裡) → 那一格打的字；都沒填是 null */
export const chartNow = (cols, sizes, get) => { const rows = sizes.length ? sizes : ["F"]; return fixChart({ cols, rows: rows.map((s) => ({ size: s, v: cols.map((c) => Number(get(s, c)) || 0) })) }, rows); };
/** 哪幾格打太大了：[{ size, col }]，和表下面要講的話 */
export function chartOver(cols, sizes, get) {
  const alone = !sizes.length, bad = (alone ? ["F"] : sizes).flatMap((size) => cols.filter((col) => over(get(size, col), SIZE_MAX.wear)).map((col) => ({ size, col })));
  return { bad, warn: overText(bad.map(({ size, col }) => (alone ? col : `${headOf(size)} 的${col}`)), SIZE_MAX.wear) };
}

/**
 * 衣服的尺寸表。sizes＝() => 現在有哪些尺寸（沒有就當單一尺寸，只有一列）；value＝{ cols, rows }；
 * 每改一次呼叫 onChange(整理好的表；都沒填是 null)。尺寸改了（多一個、少一個）呼叫回傳元素的 .refresh()
 */
export function ChartFields({ sizes = () => [], value, onChange } = {}) {
  let cols = (value?.cols || []).filter((c) => PLACES.includes(c)).slice(0, MOST);
  const cells = new Map();
  for (const r of value?.rows || []) (value.cols || []).forEach((c, i) => { if (r.v?.[i]) cells.set(`${r.size}|${c}`, String(r.v[i])); });
  let chipHost, tableHost, grid, note, warn;
  const no = ++seq, rowEls = new Map();          // rowEls：尺寸 → 畫面上那一列
  const rowsNow = () => (sizes().length ? sizes() : ["F"]), get = (s, c) => cells.get(`${s}|${c}`);
  const out = () => chartNow(cols, sizes(), get);
  /** 哪幾格打太大了：那一格標起來，表下面講是哪一格 */
  const check = () => {
    const now = chartOver(cols, sizes(), get);
    for (const input of tableHost.querySelectorAll("input")) flag(input, now.bad.some((b) => b.size === input.dataset.size && b.col === input.dataset.col), warn);
    say(warn, now.warn);
  };
  const paintChips = () => mount(chipHost, placesOf(cols).map((c) => {
    const on = cols.includes(c);
    return html`<button class="chip ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} disabled=${!on && cols.length >= MOST} @click=${() => {
      cols = on ? cols.filter((x) => x !== c) : inPlace([...cols, c]);
      paintChips(); paintTable(); onChange?.(out());
    }}>${c}</button>`;
  }));
  const Row = (s) => html`<div role="row"><b role="rowheader">${headOf(s)}</b>${cols.map((c) => html`<span role="cell"><input class="input" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="—"
    aria-label=${`${s === "F" ? "單一尺寸" : s} 的${c}（公分）`} data-size=${s} data-col=${c} value=${cells.get(`${s}|${c}`) || ""}
    @input=${(e) => { const at = `${s}|${c}`, v = tidy(e.currentTarget, { ...CM, last: cells.get(at) }); if (v) cells.set(at, v); else cells.delete(at); check(); onChange?.(out()); }}></span>`)}</div>`;
  /**
   * 尺寸多一個、少一個：只加、只拿掉那一列，其他列不動（整張重畫的話，正在打字的那一格會不見、鍵盤會收起來）。
   * 正在打字的那一列剛好要拿掉（原本沒分尺寸、只有「單一」一列，現在有 S、M 了）：游標移到第一列的同一欄，不用再點一次。
   * 順序是先放新的列、移游標、最後才拿掉舊的列：游標直接從舊的格子跳到新的，中間不會有「沒有游標」的一瞬間（手機的鍵盤會收起來）
   */
  const syncRows = () => {
    if (!grid) return;
    const want = rowsNow(), at = document.activeElement, col = at && grid.contains(at) && !want.includes(at.dataset.size) ? at.dataset.col : "";
    let prev = grid.firstElementChild;
    for (const s of want) {
      let row = rowEls.get(s);
      if (!row) { row = Row(s); rowEls.set(s, row); }
      if (prev.nextElementSibling !== row) prev.after(row);
      prev = row;
    }
    if (col) [...rowEls.get(want[0]).querySelectorAll("input")].find((x) => x.dataset.col === col)?.focus({ preventScroll: true });
    for (const [s, row] of rowEls) if (!want.includes(s)) { row.remove(); rowEls.delete(s); }
    check();
  };
  /** 要量的地方換了：整張表重畫 */
  const paintTable = () => {
    rowEls.clear();
    note.hidden = !cols.length;
    grid = cols.length ? html`<div class="sl-chart" role="table" aria-label="尺寸表" style=${`--n:${cols.length}`}><div role="row"><span role="columnheader">尺寸</span>${cols.map((c) => html`<span role="columnheader">${c}</span>`)}</div></div>` : null;
    mount(tableHost, grid || html`<p class="field-hint">先點上面要量的地方（最多 ${MOST} 個），這裡就會出現要填的格子。</p>`);
    syncRows();
    if (!grid) say(warn, "");
  };
  const el = html`<div class="col g4">
    <div class="field"><span class="field-label" id=${`ch-cols-${no}`}>量哪裡</span><div class="chips" role="group" aria-labelledby=${`ch-cols-${no}`} ref=${(x) => { chipHost = x; }}></div></div>
    <div class="col g3"><div ref=${(x) => { tableHost = x; }}></div>
      <p class="field-hint" aria-live="polite" ref=${(x) => { note = x; }}><strong class="t-warn sl-over" id=${`sl-over-${no}`} ref=${(x) => { warn = x; }}></strong>${WEAR_NOTE}</p></div>
  </div>`;
  paintChips(); paintTable();
  el.refresh = () => { syncRows(); onChange?.(out()); };
  return el;
}

/** 廠商沒給尺寸的 ZOARÉ 商品：自己量了補上去。衣服填尺寸表，其他填寬深高。存好（或拿掉）之後呼叫 onDone */
export function openMeasure(item, { onDone } = {}) {
  const wear = !!item.sizes?.length, had = measureOf(item.id);
  let val = (wear ? had?.chart : had?.size) || null;
  const fields = wear ? ChartFields({ sizes: () => item.sizes, value: val, onChange: (v) => { val = v; } }) : DimFields({ value: val, onChange: (v) => { val = v; } });
  const save = () => {
    if (!val) { shake(fields); toast("至少填一個數字", { icon: "alert" }); return; }
    setMeasure(item.id, wear ? { chart: val } : { size: val });
    sheet.close(); toast("尺寸存好了，店面和文案都會帶上", { icon: "check" }); onDone?.();
  };
  const drop = () => { setMeasure(item.id, null); sheet.close(); toast("拿掉了", { icon: "trash" }); onDone?.(); };
  const sheet = openSheet({
    title: "自己量的尺寸",
    body: html`<div class="col g4 sl-measure">
      <p class="t-body">廠商還沒給這款的尺寸。貨到了你量一下填上去，你的客人在店面和文案就看得到。</p>
      ${fields}
    </div>`,
    foot: html`${had ? html`<button class="btn btn-ghost sl-measure-drop" type="button" @click=${drop}>拿掉</button>` : null}<button class="btn btn-primary" type="button" @click=${save}>存起來</button>`,
  });
  return sheet;
}
