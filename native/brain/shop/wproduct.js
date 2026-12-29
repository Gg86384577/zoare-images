// 女裝商品頁（12/27 定案的版面）。手機給「選了哪幾種、各幾件」，這裡回整頁要寫的字；怎麼選、起批幾件、最下面那一條寫什麼，用網頁版那一份。
import { nt } from "../../../app/js/core/format.js";
import { wearOf } from "../../../app/js/core/sizes.js";
import { getItem, listItems } from "../../../app/js/data/catalog.js";
import { liveTier } from "../../../app/js/data/session.js";
import { priceOf, vipSave, badgeOf, leadText } from "../../../app/js/data/rules.js";
import { chartOf } from "../../../app/js/data/size.js";
import { pickPlan } from "../../../app/js/data/combo.js";
import { sells } from "../../../app/js/data/sells.js";
import { soft } from "../../../app/js/shop/cards.js";
import { womenBar, womenSay, quoteAsk, womenRows, WOMEN_SAY } from "../../../app/js/shop/wproduct.js";
import { card, dotOf, gown, whole } from "./card.js";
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

export function wproduct({ id, picks = [], w = 350 } = {}) {
  const item = getItem(id);
  if (!item || item.line !== "women") return { gone: "這個款式可能已經下架了。" };
  const tier = liveTier(), price = item.quote ? 0 : priceOf(item, tier), save = item.quote ? 0 : vipSave(item), table = chart(item, w), plan = pickPlan(item), head = headOf(item), badge = badgeOf(item);
  const list = picks.filter((p) => p.n > 0), n = list.reduce((a, p) => a + p.n, 0), bar = womenBar(item, n, price, plan);
  const all = listItems({ line: "women", sort: "new" }), more = all.filter((x) => x.id !== item.id).sort((a, b) => (b.cat === item.cat) - (a.cat === item.cat) || !!a.quote - !!b.quote).slice(0, 6);      // 同一種的先，再來是有標價的
  return {
    gone: null, ...head, nice: whole(soft(head.title), 13), shots: [...new Set([item.img, ...(item.imgs || [])].filter(Boolean))].map(gown),
    price: item.quote ? null : price, say: `${badge.text}・${leadText(item)}`, quote: item.quote ? WOMEN_SAY.quote : null,
    vip: !save || (tier !== "vip" && !sells()) ? null : tier === "vip" ? { title: "你的 VIP 價", text: `比原價 ${nt(priceOf(item, "none"))} 省 ${nt(save).slice(3)}`, go: false } : { title: `VIP ${nt(priceOf(item, "vip"))}`, text: null, go: true },
    plan: { kind: plan.kind, title: plan.title, say: womenSay(item, n, plan), cols: plan.cols, rows: plan.rows.map((r) => ({ name: r.name, dot: dotOf(r.dot) || null, note: r.note || null, key: r.key || null, cells: r.cells || [] })) },
    chart: table, n, bar: { ok: bar.ok, note: bar.note, sum: bar.sum ?? null, word: bar.word || null, label: bar.label }, quoteAsk: item.quote ? quoteAsk(item, list.map((p) => [p.key, p.n])) : null,
    rows: [...womenRows(item, price).map(([k, b, v]) => row(k, b, v)), table ? null : { k: "量起來", b: null, v: "廠商還沒提供", ask: true }, ...specRows(item).filter(([k]) => k !== "尺寸").map(([k, v]) => row(k, "", v)), row("取貨", "", "7-11 賣貨便，到店取貨")].filter(Boolean),
    ask: { title: "用 LINE 問尺寸", lead: WOMEN_SAY.size, message: `想問尺寸：${item.name}`, zone: "women" },
    more: more.map((x) => card(x, { tier })), all: all.length,
  };
}
