// 女裝商品頁。Swift 給「顏色、尺寸、加了哪幾種」，這裡回整頁要寫的字；每款 2 件起、問報價的話用網頁版那一份。
import { nt } from "../../../app/js/core/format.js";
import { wearOf } from "../../../app/js/core/sizes.js";
import { getItem, listItems } from "../../../app/js/data/catalog.js";
import { liveTier } from "../../../app/js/data/session.js";
import { priceOf, vipSave } from "../../../app/js/data/rules.js";
import { chartOf } from "../../../app/js/data/size.js";
import { sells } from "../../../app/js/data/sells.js";
import { colorsOf, sizesOf, sizeName, womenRule, comboSay, womenCta, quoteAsk, womenRows, WOMEN_SAY } from "../../../app/js/shop/wproduct.js";
import { card } from "./card.js";
import { headOf, row } from "./product.js";
import { specRows } from "./size.js";

/** 尺寸表＋示意圖：d 是衣服的外形（M、L、Q、Z），marks 是量線和字母；w＝紙多寬 */
function chart(item, w) {
  const c = chartOf(item);
  if (!c) return null;
  const { plan: p, how, foot } = wearOf(item, c, w);
  return { cols: c.cols.map((k, i) => ({ k, letter: p.letters[i] || "" })), rows: c.rows.map((r) => ({ size: r.size === "F" ? "單一尺寸" : r.size, v: r.v.map((n) => (n == null ? "—" : String(n))) })), how, foot,
    draw: p.marks.length ? { d: p.d, w: p.W, h: p.H, s: p.s, x: p.x0, y: p.y0, ox: p.ox, cell: p.cell, scale: p.exact ? "示意圖・1 格＝10 公分" : "示意圖", marks: p.marks.map((m) => ({ x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, cx: m.cx, cy: m.cy, letter: m.letter })) } : null };
}

export function wproduct({ id, color = "", size = "", picks = [], w = 350 } = {}) {
  const item = getItem(id);
  if (!item || item.line !== "women") return { gone: "這個款式可能已經下架了。" };
  const tier = liveTier(), price = item.quote ? 0 : priceOf(item, tier), save = item.quote ? 0 : vipSave(item), colors = colorsOf(item), sizes = sizesOf(item), table = chart(item, w);
  const at = { color: colors.length === 1 ? colors[0] : colors.includes(color) ? color : "", size: sizes.length === 1 ? sizes[0] : sizes.includes(size) ? size : "" }, ready = !!(at.color && at.size);
  const list = picks.filter((p) => p.n > 0), n = list.reduce((a, p) => a + p.n, 0), rule = womenRule(item, n), cta = womenCta(item, n, price, ready);
  return {
    gone: null, ...headOf(item), pg: "pink", by: [...headOf(item).by, WOMEN_SAY.by], price: item.quote ? null : price, quote: item.quote ? WOMEN_SAY.quote : null,
    vip: !save || (tier !== "vip" && !sells()) ? null : tier === "vip" ? { title: "你的 VIP 價", text: `比原價 ${nt(priceOf(item, "none"))} 省 ${nt(save).slice(3)}`, go: false } : { title: `VIP ${nt(priceOf(item, "vip"))}`, text: `每件省 ${nt(save)}`, go: true },
    rows: [...womenRows(item, price).map(([k, b, v]) => row(k, b, v.replace(/^，/, ""))), table ? null : { k: "量起來", b: null, v: "廠商還沒提供", ask: true }, ...(table ? [] : specRows(item).filter(([k]) => k !== "尺寸").map(([k, v]) => row(k, "", v))), row("取貨", "", "7-11 賣貨便，到店取貨")].filter(Boolean),
    ask: { title: "用 LINE 問尺寸", lead: WOMEN_SAY.size, message: `想問尺寸：${item.name}`, zone: "women" },
    chart: table, chartRows: table ? specRows(item).filter(([k]) => k !== "尺寸").map(([k, v]) => row(k, "", v)) : [],
    colors: colors.map((x) => ({ id: x, name: x })), sizes: sizes.map((x) => ({ id: x, name: sizeName(x) })), color: at.color, size: at.size, ready, combo: comboSay(at.color, at.size), key: ready ? `${at.color}・${at.size}` : "",
    rule: { title: WOMEN_SAY.rule.join(""), pct: Math.min(100, Math.max(4, Math.round((rule.all / 2) * 100))), text: rule.text, ok: rule.ok },
    n, cta: { ok: cta.ok, sum: cta.sum, note: cta.note, label: cta.label }, quoteAsk: item.quote ? quoteAsk(item, list.map((p) => [p.key, p.n])) : null,
    more: listItems({ line: "women", sort: "new" }).filter((x) => x.id !== item.id).slice(0, 10).map((x) => card(x, { tier })),
  };
}
