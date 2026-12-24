// ZOARÉ app — 我的商城 →「客人看得到的那一份」（純函式，測試直接跑）
//
// VIP 把自己的商城丟連結給客人：客人打開的那一頁，資料是從這裡做出來、存在伺服器上的。
// 只放客人本來就看得到的：品名、售價、照片、現貨或預購、到貨時間、尺寸、還剩幾件、可以選的款式。
// 不放：進貨價、公式、利潤、手續費、ZOARÉ 的商品代號、湊單組、批發條件（幾件起批、一箱幾個）。
// 做法是白名單：下面沒寫到的欄位就不會出去。伺服器收到之後還會再挑一次（app-mall.js）。
//
//   buildDoc(shop, { kindsOf, infoOf, imgOf })   這台手機上的店 → 要發布的那一份
//   shopOf(doc, { picUrl, tile })                伺服器給的那一份 → 畫店面用的（跟 face.js 的 shopNow() 同一個樣子）
//   orderRows(orders, hasListing)                客人下的單 → 要記進「客人下的單」的、商品已經下架的

import { notesOf, specLines, soldChart } from "./copy.js";
import { sizeOf, chartOf } from "./size.js";

const str = (x) => (typeof x === "string" ? x : "");
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
/** 尺寸（讀出來、整理好的）只留數字和是非：別人送來奇怪的東西也畫不壞 */
export function fixDim(x, deep = true) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = {};
  for (const k of ["w", "d", "h", "len", "dia", "lo", "hi"]) { const n = num(x[k]); if (n > 0 && n < 1000) out[k] = n; }
  for (const k of ["fit", "foot"]) if (x[k] === true) out[k] = true;
  if (Array.isArray(x.box)) { const b = x.box.map(num).filter((n) => n > 0 && n < 1000).slice(0, 3); if (b.length) out.box = b; }
  if (deep && Array.isArray(x.also)) { const a = x.also.map((y) => fixDim(y, false)).filter(Boolean).slice(0, 6); if (a.length) out.also = a; }
  return Object.keys(out).length ? out : null;
}

/**
 * 一筆上架 → 客人看得到的商品。
 * v：{ listing, item, price, room }；kinds：客人可以選的款式；info：帶著尺寸的商品（賣家自己量的也算）；img：照片（網址，或 pic:代號）
 */
export function pubItem(v, { kinds = [], info = v.item, img = "" } = {}) {
  const it = v.item, have = kinds.flatMap((k) => k.options), wearing = !!chartOf(info), chart = soldChart(info, have), dim = fixDim(sizeOf(info));
  return {
    id: v.listing.id, name: str(it.name), price: v.price, left: v.room.left ?? null, promised: v.room.promised || 0,
    line: it.own ? "own" : it.line, own: !!it.own, origin: it.origin || "jp", stock: it.stock === "pre" ? "pre" : "now", pool: !!it.pool, clr: !!it.clr,
    type: str(it.type), series: str(it.series), shipText: str(it.shipText), img, ...(it.own ? { seed: it.id } : {}),
    kinds: kinds.map((k) => ({ label: k.label, options: [...k.options] })), notes: notesOf(it),
    // 衣服的尺寸排成表（chart），其他的一行一個重點；講批發條件的字 specLines 會拿掉
    specs: specLines(info, { have }).filter((x) => !wearing || /^(材質|說明|包裝|配件長度|容量)：/.test(x)),
    sizes: Array.isArray(it.sizes) ? [...it.sizes] : [], ...(dim ? { size: dim } : {}), ...(chart ? { chart: { cols: chart.cols, rows: chart.rows, ...(chart.to ? { to: chart.to } : {}) } } : {}), ...(info.sizeBy === "shop" ? { sizeBy: "shop" } : {}),
  };
}

/**
 * 整家店 → 要發布的那一份。shop 是 face.js 的 shopNow()；
 * kindsOf(item)、infoOf(item)、imgOf(item) 由呼叫的人給（那些要讀這台手機上的資料），logo、cover 是照片的代號（pic:…）或空的。
 */
export function buildDoc(shop, { kindsOf = () => [], infoOf = (it) => it, imgOf = () => "", logo = "", cover = "" } = {}) {
  const idOf = new Map(shop.views.map((v) => [v.item.id, v.listing.id]));
  return {
    store: { name: shop.store.name, lineId: shop.store.lineId, intro: shop.store.intro, open: !!shop.store.open },
    // 主打是照商品記的，客人那一份的商品代號換成上架的代號，這裡跟著換
    look: { ...shop.look, featured: (shop.look.featured || []).map((id) => idOf.get(id)).filter(Boolean) },
    pickups: shop.pickups.map((p) => ({ id: p.id, name: p.name, fee: p.fee })), deadlineText: shop.deadlineText || "", logo, cover,
    items: shop.views.filter((v) => !v.sample).map((v) => pubItem(v, { kinds: v.room.left === 0 ? [] : kindsOf(v.item), info: infoOf(v.item), img: imgOf(v.item) })),
  };
}

/**
 * 伺服器給的那一份 → 畫店面用的 shop（跟 shopNow() 同一個樣子，另外每一款帶著 kinds、notes、specs）。
 * picUrl(代號)：店家自己的照片的網址；abs(路徑)：站內路徑接上網站位址；tile(item)：沒有照片的自己的商品，畫一張小卡；fixLook：把裝潢修成一定畫得出來的樣子
 */
export function shopOf(doc, { picUrl = () => "", abs = (x) => x, tile = () => "", fixLook = (x) => x } = {}) {
  const pic = (x) => (str(x).startsWith("pic:") ? picUrl(x.slice(4)) : "");
  const s = doc?.store || {};
  const views = (Array.isArray(doc?.items) ? doc.items : []).filter((it) => it && str(it.id) && str(it.name) && num(it.price) > 0).map((it) => {
    const raw = str(it.img), own = it.own === true, photo = raw.startsWith("pic:") ? pic(raw) : raw.startsWith("/") ? abs(raw) : raw;      // 站內路徑（/shop/i/…）要接上網站的位址
    const kinds = (Array.isArray(it.kinds) ? it.kinds : []).map((k) => ({ label: str(k?.label), options: (Array.isArray(k?.options) ? k.options : []).map(String) })).filter((k) => k.label && k.options.length);
    const dim = fixDim(it.size), words = (a) => (Array.isArray(a) ? a.map(String) : []);      // 送來的 size 是讀好的尺寸 → 放在 dim（data/size.js 的 sizeOf 直接用）
    const item = { id: it.id, name: it.name, line: own ? "own" : it.line, own, origin: str(it.origin) || "jp", stock: it.stock === "pre" ? "pre" : "now", pool: it.pool === true, clr: it.clr === true,
      type: str(it.type), series: str(it.series), shipText: str(it.shipText), img: photo || (own ? tile({ id: str(it.seed) || it.id, name: it.name, cat: str(it.type) }) : ""), photo: true, hasPic: !!photo,
      sizes: words(it.sizes), ...(dim ? { dim } : {}), ...(it.chart && typeof it.chart === "object" ? { chart: it.chart } : {}), ...(it.sizeBy === "shop" ? { sizeBy: "shop" } : {}) };
    return { listing: { id: it.id }, item, price: it.price, room: { left: it.left == null ? null : Math.max(0, num(it.left) || 0), promised: Math.max(0, num(it.promised) || 0) }, kinds, notes: words(it.notes), specs: words(it.specs) };
  });
  return { store: { name: str(s.name), lineId: str(s.lineId), intro: str(s.intro), open: s.open === true }, look: fixLook(doc?.look || {}), views,
    pickups: (Array.isArray(doc?.pickups) ? doc.pickups : []).filter((p) => p && str(p.id) && str(p.name)).map((p) => ({ id: p.id, name: p.name, fee: num(p.fee) || 0, on: true })),
    deadlineText: str(doc?.deadlineText), logo: pic(doc?.logo), cover: pic(doc?.cover) };
}

/** 整份內容的指紋：一樣就不用再發布一次 */
export function docHash(doc) {
  const s = JSON.stringify(doc);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}

/**
 * 客人從連結下的單 → 要記進「客人下的單」的幾列（rows），和商品已經下架的（lost）。看過的（seen 裡有的）不再記一次。
 * 回傳 { rows, lost, ids }：ids 是這次新看到的單號
 */
export function orderRows(orders, hasListing, seen = []) {
  const had = new Set(seen), rows = [], lost = [], ids = [];
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!o || !str(o.id) || had.has(o.id) || !(o.qty > 0)) continue;
    had.add(o.id); ids.push(o.id);
    const link = { oid: o.id, contact: str(o.contact), how: str(o.how?.name), howId: str(o.how?.id), fee: num(o.how?.fee) || 0, note: str(o.note) };
    if (hasListing(o.p)) rows.push({ who: str(o.who) || "（沒寫名字）", listingId: o.p, qty: o.qty, ...(o.pick ? { pick: str(o.pick) } : {}), ...(num(o.price) != null ? { price: o.price } : {}), at: num(o.at) || 0, link });
    else lost.push({ id: o.id, who: str(o.who), name: str(o.name), pick: str(o.pick), qty: o.qty, price: num(o.price) || 0, at: num(o.at) || 0, ...link });
  }
  return { rows, lost, ids };
}
