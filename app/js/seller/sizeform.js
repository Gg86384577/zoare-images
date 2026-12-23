// 我的商城：填尺寸用的幾格。自己的商品（商品資料）、幫 ZOARÉ 的商品補尺寸（上架頁）都用這一份。
//
//   DimFields({ value, onChange })            → 寬、深、高三格（公分），填幾個都可以
//   ChartFields({ sizes, value, onChange })   → 衣服的尺寸表：先點要量哪幾個地方，再一個尺寸一列填數字
//   openMeasure(item, { onDone })             → 面板：廠商沒給尺寸的商品，自己量了補上去（存在 seller.measures）
//
// 填的東西都會再過一次 fixSize／fixChart（data/size.js），亂填的不會存進去。

import { html, mount } from "../core/dom.js";
import { shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { fixSize, fixChart, sizeText, PLACES } from "../data/size.js";
import { measureOf, setMeasure } from "../data/seller.js";

/** 只留數字和一個小數點，最多到小數一位（12.5） */
const num = (s) => { const [a, ...b] = String(s).replace(/[^\d.]/g, "").split("."); return (b.length ? `${a}.${b.join("").slice(0, 1)}` : a).slice(0, 5); };

/** 寬、深、高。value＝{ w, d, h }（沒量的那一邊不用給）；每改一次呼叫 onChange(整理好的值；都沒填是 null) */
export function DimFields({ value, onChange } = {}) {
  const d = { w: value?.w ? String(value.w) : "", d: value?.d ? String(value.d) : "", h: value?.h ? String(value.h) : "" };
  let say;
  const out = () => fixSize(d);
  const paint = () => { const s = out(); say.textContent = s ? `客人會看到：${sizeText(s)}` : "填幾個都可以，沒量的那一邊空著。"; };
  const Cell = (k, label) => html`<label class="sl-dim"><span>${label}</span>
    <span class="input-affix"><input class="input" inputmode="decimal" autocomplete="off" enterkeyhint="done" maxlength="5" placeholder="—" value=${d[k]}
      @input=${(e) => { const v = num(e.currentTarget.value); if (v !== e.currentTarget.value) e.currentTarget.value = v; d[k] = v; paint(); onChange?.(out()); }}><span class="affix">公分</span></span></label>`;
  const el = html`<div class="col g3"><div class="sl-dims" role="group" aria-label="寬、深、高">${Cell("w", "寬")}${Cell("d", "深")}${Cell("h", "高")}</div>
    <p class="field-hint" aria-live="polite" ref=${(x) => { say = x; }}></p></div>`;
  paint();
  return el;
}

// 最常量的八個地方（其他的很少用，放太多反而難選）
const COMMON = ["衣長", "肩寬", "胸圍", "袖長", "腰圍", "臀圍", "褲長", "裙長"];
const MOST = 4;

/**
 * 衣服的尺寸表。sizes＝() => 現在有哪些尺寸（沒有就當單一尺寸，只有一列）；value＝{ cols, rows }；
 * 每改一次呼叫 onChange(整理好的表；都沒填是 null)。尺寸改了（多一個、少一個）呼叫回傳元素的 .refresh()
 */
export function ChartFields({ sizes = () => [], value, onChange } = {}) {
  let cols = (value?.cols || []).filter((c) => PLACES.includes(c)).slice(0, MOST);
  const cells = new Map();
  for (const r of value?.rows || []) (value.cols || []).forEach((c, i) => { if (r.v?.[i]) cells.set(`${r.size}|${c}`, String(r.v[i])); });
  let chipHost, tableHost;
  const rowsNow = () => (sizes().length ? sizes() : ["F"]);
  const out = () => fixChart({ cols, rows: rowsNow().map((s) => ({ size: s, v: cols.map((c) => Number(cells.get(`${s}|${c}`)) || 0) })) }, rowsNow());
  const paintChips = () => mount(chipHost, [...new Set([...COMMON, ...cols])].sort((a, b) => PLACES.indexOf(a) - PLACES.indexOf(b)).map((c) => {
    const on = cols.includes(c);
    return html`<button class="chip ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} disabled=${!on && cols.length >= MOST} @click=${() => {
      cols = on ? cols.filter((x) => x !== c) : [...cols, c].sort((a, b) => PLACES.indexOf(a) - PLACES.indexOf(b));
      paintChips(); paintTable(); onChange?.(out());
    }}>${c}</button>`;
  }));
  const paintTable = () => mount(tableHost, !cols.length ? html`<p class="field-hint">先點上面要量的地方（最多 ${MOST} 個），這裡就會出現要填的格子。</p>` : html`
    <div class="sl-chart" role="table" aria-label="尺寸表" style=${`--n:${cols.length}`}>
      <div role="row"><span role="columnheader">尺寸</span>${cols.map((c) => html`<span role="columnheader">${c}</span>`)}</div>
      ${rowsNow().map((s) => html`<div role="row"><b role="rowheader">${s === "F" ? "單一" : s}</b>${cols.map((c) => html`<span role="cell"><input class="input" inputmode="decimal" autocomplete="off" enterkeyhint="next" maxlength="5" placeholder="—"
        aria-label=${`${s === "F" ? "單一尺寸" : s} 的${c}（公分）`} value=${cells.get(`${s}|${c}`) || ""}
        @input=${(e) => { const v = num(e.currentTarget.value); if (v !== e.currentTarget.value) e.currentTarget.value = v; if (v) cells.set(`${s}|${c}`, v); else cells.delete(`${s}|${c}`); onChange?.(out()); }}></span>`)}</div>`)}
    </div>
    <p class="field-hint">單位是公分，衣服平放量。「圍」是一圈，所以是平放的寬度 × 2。</p>`);
  const el = html`<div class="col g4">
    <div class="field"><span class="field-label" id="ch-cols">量哪裡</span><div class="chips" role="group" aria-labelledby="ch-cols" ref=${(x) => { chipHost = x; }}></div></div>
    <div class="col g3" ref=${(x) => { tableHost = x; }}></div>
  </div>`;
  paintChips(); paintTable();
  el.refresh = () => { paintTable(); onChange?.(out()); };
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
