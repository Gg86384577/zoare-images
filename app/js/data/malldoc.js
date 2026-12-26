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
//   keepApart(rows, back)                        復原的時候：跟放回來的客人同名、可是不同人的，名字分開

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
 * 客人在店面下單成功之後，這一款的「還剩幾件」怎麼改。room＝{ left, promised }，r＝伺服器回的，qty＝這張單幾件（重送的照伺服器那一張）。
 * 還剩幾件照伺服器說的（r.left；null＝不限量）；伺服器沒說就自己扣掉這一張。
 * r.again＝上一次其實送到了、只是回應沒收到，這次拿到的是同一張單：上一次這台手機沒算到，所以這次一樣要算進去
 * （同一張單不會算兩次：送成功之後那張表單就關了）。
 */
export const roomAfter = (room, r, qty) => ({
  left: r && r.left !== undefined ? r.left : room.left == null ? room.left : Math.max(0, room.left - qty),
  promised: (room.promised || 0) + (r?.again && r.order?.qty > 0 ? r.order.qty : qty),
});

/**
 * 聯絡方式比對用：全形半形、大小寫、前後空白不算。
 * 電話再去掉空白、連字號、括號，+886 換成 0（0912-345-678、0912 345 678、+886 912 345 678 是同一個）；
 * LINE ID 只去掉最前面的 @、「LINE ID：」——裡面的底線、點、連字號是 ID 的一部分，a_b 和 ab 是兩個人。
 */
export function contactKey(c) {
  const s = str(c).normalize("NFKC").trim().toLowerCase(), tel = s.replace(/^(?:tel|phone|電話|手機)\s*[:：]?\s*/, "").replace(/[\s\-().\u2010-\u2015\u2212]/g, "").replace(/^(?:(?:\+|00)8860?|886(?=9\d{8}$))/, "0");
  if (/^\+?\d{7,}$/.test(tel)) return "tel:" + tel;
  return s.replace(/^(?:line(?:\s*id)?|id)(?:\s*[:：]\s*|\s+)|^賴(?:\s*id)?\s*[:：]?\s*/, "").replace(/^@/, "").replace(/\s+/g, "");
}
/**
 * 復原的時候用：把拿掉的單放回喊單裡（back），這段時間剛好有同名的另一位也下了單（在 rows 裡）。
 * 放回來的是先來的，留原名；後來的那位改成「名字（聯絡方式）」，跟 orderRows 同一個寫法——不然兩個人會併成一個，運費、訊息都算在一起。
 * 回傳改好名字的 rows（沒有同名的就原樣）
 */
export function keepApart(rows, back) {
  const keyOf = (p) => (p.link ? contactKey(p.link.contact) : ""), first = new Map();
  for (const p of back) { const k = keyOf(p); if (k && !first.has(p.who)) first.set(p.who, k); }
  if (!first.size || !rows.some((p) => keyOf(p) && first.has(p.who) && first.get(p.who) !== keyOf(p))) return rows;
  const used = new Map([...rows, ...back].filter(keyOf).map((p) => [p.who, keyOf(p)])), named = new Map();
  return rows.map((p) => {
    const k = keyOf(p);
    if (!k || !first.has(p.who) || first.get(p.who) === k) return p;
    const id = `${p.who}\u0000${k}`;
    if (!named.has(id)) {
      const base = `${p.who}（${p.link.contact}）`;
      let name = base;
      for (let i = 2; used.has(name) && used.get(name) !== k; i++) name = `${base}${i}`;
      used.set(name, k); named.set(id, name);
    }
    return { ...p, who: named.get(id) };
  });
}
/**
 * 客人從連結下的單 → 要記進「客人下的單」的幾列（rows），和商品已經下架的（lost）。看過的（seen 裡有的）不再記一次。
 * taken＝已經記在喊單裡的連結客人 [[名字, 聯絡方式]]（取消的也要給）：名字一樣、聯絡方式不一樣＝不同的人，後來的那位名字後面加上聯絡方式，
 * 喊單才不會把兩個人併成一個（金額加在一起、訊息只發給一位）。同一個人（聯絡方式一樣）再下一張，還是記在他上次的名字下面。
 * 回傳 { rows, lost, ids }：ids 是這次新看到的單號
 */
export function orderRows(orders, hasListing, seen = [], taken = []) {
  const had = new Set(seen), rows = [], lost = [], ids = [], owner = new Map(), alias = new Map();
  // owner：這個名字是哪個聯絡方式的人；alias：「他填的名字＋聯絡方式」→ 喊單裡記的是哪個名字（先看這個：就算同名的另一位已經拿掉了，也不會換成別人用過的名字）
  const idOf = (who, k) => `${who}\u0000${k}`;
  const note = (who, k, typed = who) => {
    if (!owner.has(who)) owner.set(who, k);
    if (k && owner.get(who) === k && !alias.has(idOf(typed, k))) alias.set(idOf(typed, k), who);
  };
  for (const [who, contact] of Array.isArray(taken) ? taken : []) {
    if (typeof who !== "string") continue;
    const k = contactKey(contact), end = who.lastIndexOf("）");
    // 「小晴（0922-…）」是之前分開記的：括號裡就是他的聯絡方式，前面才是他填的名字
    for (let i = who.indexOf("（"); k && i > 0 && i < end; i = who.indexOf("（", i + 1)) if (contactKey(who.slice(i + 1, end)) === k) { note(who, k, who.slice(0, i)); break; }
    note(who, k);
  }
  const nameFor = (who, contact) => {
    const k = contactKey(contact), mine = alias.get(idOf(who, k)), free = (n) => !owner.has(n) || owner.get(n) === k;
    if (mine) return mine;
    let name = who;
    if (k && !free(who)) { name = `${who}（${str(contact)}）`; for (let i = 2; !free(name); i++) name = `${who}（${str(contact)}）${i}`; }
    note(name, k, who);
    return name;
  };
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!o || !str(o.id) || had.has(o.id) || !(o.qty > 0)) continue;
    had.add(o.id); ids.push(o.id);
    const link = { oid: o.id, contact: str(o.contact), how: str(o.how?.name), howId: str(o.how?.id), fee: num(o.how?.fee) || 0, note: str(o.note), name: str(o.name) };
    if (hasListing(o.p)) rows.push({ who: nameFor(str(o.who) || "（沒寫名字）", o.contact), listingId: o.p, qty: o.qty, ...(o.pick ? { pick: str(o.pick) } : {}), ...(num(o.price) != null ? { price: o.price } : {}), at: num(o.at) || 0, link });
    else lost.push({ ...link, id: o.id, who: str(o.who), name: str(o.name), pick: str(o.pick), qty: o.qty, price: num(o.price) || 0, at: num(o.at) || 0 });
  }
  return { rows, lost, ids };
}
