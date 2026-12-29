// 上架的商品：售價怎麼來、在哪些平台賣、尺寸、開團文案、開團圖、下架；還有自己量尺寸的那幾格（自己的商品也用）。
// 規則和字是網頁版那一份（app/js/seller/listing.js、sizeform.js）。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { pageOf } from "../../../app/js/core/shot.js";
import { formulaText } from "../../../app/js/data/formula.js";
import { LIMIT, costOf, getFormula, getListing, itemOf, listingOf, measureOf, pausedOf, platformsOf, priceOfListing, seller, setDeadline, setListingPlatforms, setMeasure, setPrice, stockOf } from "../../../app/js/data/seller.js";
import { hasPack, isLive, shopInfo } from "../../../app/js/data/session.js";
import { chartOf, fixSize } from "../../../app/js/data/size.js";
import { sells } from "../../../app/js/data/sells.js";
import { DAIGOU_SAY, copyFor, dropListing, dropListingSay, ownPriceSay, ownSay, pausedSay, platRows, plusOf, priceSay, promoSay, saidLine, sizeState, stockSay } from "../../../app/js/seller/listing.js";
import { opOf, roomText, shortWarn, sourceNameOf, stepsOf } from "../../../app/js/seller/kit.js";
import { MOST, WEAR_NOTE, chartNow, chartOver, dimsSay, headOf, inPlace, placesOf } from "../../../app/js/seller/sizeform.js";
import { titleParts } from "../../../app/js/shop/parts.js";
import { titleSize } from "../../../app/js/shop/product.js";
import { gain, plat, shopRoute, tag, thing } from "./mallkit.js";
import { sizeBlock } from "./size.js";
import { link } from "./storefront.js";

/** 衣服的尺寸表：一個尺寸一列 */
export const tableOf = (item) => { const c = chartOf(item); return c ? { cols: c.cols, rows: c.rows.map((r) => ({ size: r.size === "F" ? "單一" : r.size, v: r.v.map((n) => (n == null ? "—" : String(n))) })) } : null; };

/** at＝看哪個平台的文案 */
/** id 是「上架的那一筆」；拿商品的編號來找也可以 */
export function listing({ id: want = "", at = "" } = {}) {
  const l = getListing(want) || listingOf(want), item = l && itemOf(l.itemId), id = l?.id;
  if (!item) return { gone: true, it: null };
  const mine = !!item.own, cost = costOf(item), noCost = mine && !cost, r = priceOfListing(l), f = getFormula(l.formulaId), own = !!l.priceOverride, paused = pausedOf(l), room = stockOf(item), { t, rest } = titleParts(item), s = seller.get();
  const ps = platformsOf(l), p = ps.find((x) => x.id === at) || ps[0], url = link({ id }), copy = p ? copyFor(l, item, p, url.real && !url.warn ? url.url : "") : null, size = sizeState(item), plus = plusOf(id), can = hasPack(), go = shopRoute(item);
  return { gone: false, it: {
    ...thing(item), title: t, big: titleSize(t), by: [mine ? "自己的商品" : `貨源：${sourceNameOf(item)}`, ...rest], page: pageOf(item), tall: item.line === "women", tag: tag(item), route: go?.name || null, own: mine,
    price: r.price, gain: gain(r), sub: priceSay(l, { cost, mine }), warn: r.noCost || !r.warn ? null : shortWarn(r.warn),
    paused: paused ? { text: pausedSay(paused), order: paused.orderId || null } : null, room: roomText(room), over: !!room.over, stock: stockSay(room, mine) || null, on: !!l.on,
    ownText: mine ? ownPriceSay(cost) : null, byOwn: own, formula: { id: f.id, op: opOf(f), name: f.name, text: formulaText(f) }, steps: stepsOf(r.steps),
    hint: own ? ownSay(r) : "", low: !!r.warn, back: `回到公式價 ${nt(priceOfListing({ ...l, priceOverride: undefined }).price)}`, most: LIMIT.price, freight: item.line === "daigou" ? DAIGOU_SAY : null,
    plats: s.platforms.filter((x) => x.on).map((x) => ({ id: x.id, name: x.name, on: l.platforms.includes(x.id) })), platSay: mine ? "售價不變，手續費從裡面扣" : "手續費會自動補進售價",
    last: noCost ? "你拿到" : "實拿利潤", rows: platRows(l, noCost).map((x) => ({ plat: { ...plat(x.p), fee: x.fee }, price: nt(x.price), cut: x.cut ? `− ${nt(x.cut)}` : "沒有", keep: x.keep, minus: x.minus, low: x.low })),
    chart: size.wearing ? tableOf(size.it) : null, size: size.wearing ? null : sizeBlock(size.it), none: size.has ? null : size.none, sizeText: size.say, edit: size.edit, measured: size.own,
    deadline: s.deadlineText, deadlineMax: LIMIT.deadline, tabs: ps.map((x) => ({ id: x.id, name: x.name })), at: p?.id || "", copy: copy?.text || "", copyOk: copy ? copy.ok : true, copied: p ? `${p.name}的文案複製好了` : "",
    promo: mine || !sells() ? null : { can, text: promoSay(can, isLive()), store: s.store.name, head: can ? "你可以用" : "還沒開通", open: can ? "打開素材包" : "先看免費試用", soon: "這是預覽，正式上線後打開素材包就能存圖", more: can ? null : "看會員方案", url: isLive() ? shopInfo().pack || null : null },
    said: saidLine(plus), n: plus.reduce((a, x) => a + x.qty, 0), drop: { title: "下架這款？", text: dropListingSay(item, plus, paused), yes: "下架", no: "先不要" },
  } };
}

/* ---------- 自己量尺寸的那幾格 ---------- */

const get = (cells) => (s, c) => cells[`${s}|${c}`];
/** 現在填的樣子。wear＝衣服（填尺寸表），不然就是寬深高；cells 的鍵是「尺寸|量哪裡」 */
export function sizeForm({ wear = false, dims = {}, sizes = [], cols = [], cells = {} } = {}) {
  if (!wear) { const s = dimsSay(dims); return { box: { bad: s.bad, warn: s.warn, seen: s.seen }, table: null }; }
  const { bad, warn } = chartOver(cols, sizes, get(cells));
  return { box: null, table: { places: placesOf(cols).map((c) => ({ id: c, on: cols.includes(c), can: cols.includes(c) || cols.length < MOST })), cols: inPlace(cols), rows: (sizes.length ? sizes : ["F"]).map((s) => ({ id: s, name: headOf(s) })), bad: bad.map((b) => `${b.size}|${b.col}`), warn, note: WEAR_NOTE, first: `先點上面要量的地方（最多 ${MOST} 個），這裡就會出現要填的格子。` } };
}
/** 格子裡打的字 → 要存的樣子（都沒填是 null） */
export const formSize = ({ dims = {} }) => fixSize(dims);
export const formChart = ({ sizes = [], cols = [], cells = {} }) => chartNow(cols, sizes, get(cells));
/** 存好的尺寸 → 格子裡的字 */
export const typedOf = ({ size, chart } = {}) => ({
  dims: Object.fromEntries(["w", "d", "h"].map((k) => [k, size?.[k] ? String(size[k]) : ""])), cols: chart?.cols || [],
  cells: Object.fromEntries((chart?.rows || []).flatMap((r) => chart.cols.map((c, i) => [`${r.size}|${c}`, r.v?.[i] ? String(r.v[i]) : ""]).filter(([, v]) => v))),
});
/** 廠商沒給尺寸的 ZOARÉ 商品：自己量了補上去 */
export function measure({ id = "" } = {}) {
  const item = itemOf(id), had = measureOf(id);
  return item ? { it: { wear: !!item.sizes?.length, sizes: item.sizes || [], had: !!had, ...typedOf(had || {}) } } : { it: null };
}

export const listingActs = {
  /** 售價：給數字＝自己訂；不給＝照公式算。own＝切到自己訂，先放現在的售價 */
  listPrice: ({ id, price = null, own = false }) => { setPrice(id, own ? priceOfListing(getListing(id)).price : price > 0 ? Math.min(LIMIT.price, Math.round(price)) : null); return null; },
  listPlat: ({ id, plat: pid }) => {
    const cur = new Set(getListing(id).platforms);
    if (cur.has(pid)) cur.delete(pid); else cur.add(pid);
    setListingPlatforms(id, seller.get().platforms.filter((x) => cur.has(x.id)).map((x) => x.id));
    return null;
  },
  deadline: ({ text = "" }) => { setDeadline(text); return null; },
  /** 下架。連在喊單上的客人不會不見；可以復原 */
  listDrop: ({ id }) => { const back = dropListing(id); toast("已下架", { icon: "trash", action: "復原", onAction: back, ms: 4200 }); return null; },
  measureSave: ({ id, ...form }) => {
    const wear = !!itemOf(id).sizes?.length, val = wear ? formChart({ ...form, sizes: itemOf(id).sizes }) : formSize(form);
    if (!val) return { ok: false, text: "至少填一個數字" };
    setMeasure(id, wear ? { chart: val } : { size: val });
    return { ok: true, text: "尺寸存好了，店面和文案都會帶上" };
  },
  measureDrop: ({ id }) => { setMeasure(id, null); return { ok: true, text: "拿掉了" }; },
};
