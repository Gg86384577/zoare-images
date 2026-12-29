// ZOARÉ app — 我的商城（小賣家自己的商城）
// 商品有兩區：向 ZOARÉ 叫過貨、付款確認的批發商品（點一下就上架，售價照他自己的公式算），和他自己的商品。
// 「能不能上架、還能賣幾件、要不要再叫」都照訂單現在的樣子算，不另外存一份，訂單一變這裡就跟著變。
// 裝潢（look）也存在這裡；照片放另一個 store，打字改設定時才不會每次把大張的圖重寫一遍。
// 示範版：資料存在這台裝置。

import { createStore } from "../core/store.js";
import { getItem, catalogReady, lineMissing } from "./catalog.js";
import { priceOf, dgCost, dgState, unitOf, WOMEN_MIN, STATUS } from "./rules.js";
import { session, cartSet, cartQty, liveTier, leftNow, dgLeft, seedSession, canMall, setTier } from "./session.js";
import { applyFormula, profitAt, sourceOf, MODES, ROUNDS, DEFAULT_FORMULAS, DEFAULT_PLATFORMS, DEFAULT_SOURCES } from "./formula.js";
import { WHERE } from "./copy.js";
import { keepApart } from "./malldoc.js";
import { CUTS } from "./cuts.js";
import { fixSize, fixChart, sizeOf, chartOf } from "./size.js";
import { sells } from "./sells.js";
import { DEFAULT_LOOK, LOOK_LIMIT, fixLook, withPreset, cut } from "../seller/looks.js";
import { tileOf, OWN_CATS } from "../seller/tile.js";

/** 字數、金額、件數的上限（畫面的輸入框也用這一份） */
export const LIMIT = { name: 20, lineId: 30, intro: 80, deadline: 20, price: 99999, qty: 9999,
  ownName: 40, ownDesc: 160, ownShip: 12, ownKind: 10, ownKinds: 10, ownItems: 60, ownMaterial: 20, measures: 300, picOne: 160000, picAll: 1500000 };

const INITIAL = {
  store: { name: "", lineId: "", intro: "", open: false },
  formulas: DEFAULT_FORMULAS,
  sources: DEFAULT_SOURCES,
  platforms: DEFAULT_PLATFORMS,
  pickups: [                                   // 小賣家給他的客人的取貨方式與運費（自己的數字）
    { id: "711", name: "7-11 店到店", fee: 60, on: true },
    { id: "meet", name: "面交", fee: 0, on: true },
    { id: "post", name: "郵寄", fee: 80, on: false },
  ],
  own: [],                                     // 他自己的商品 [{ id: "own-…", name, price, cost（0＝沒填）, stock（null＝不限量）, kind: "now"｜"pre", from, shipText, desc, cat, colors, sizes, size?（寬深高，公分）, chart?（衣服的尺寸表）, material, at }]
  measures: {},                                // ZOARÉ 的商品廠商沒給尺寸時，他自己量了補上的 { 商品代號: { size?: { w, d, h }, chart?: { cols, rows } } }
  listings: [],                                // [{ id, itemId, formulaId, priceOverride?, platforms: [id], on, at }]
  plusOnes: [],                                // [{ id, who, listingId, qty, price（喊單當下的售價）, pick?（顏色、款式）, at, state: "ok" | "cancelled", link?（客人從連結下的單：{ oid, contact, how, howId, fee, note }） }]
  sold: {},                                    // 前幾團賣掉的 { 商品代號: { qty, order：那時最早付款的那張訂單 } }
  deadlineText: "",                            // 這次開團的結單日（寫在文案裡）
  look: DEFAULT_LOOK,                          // 裝潢（能選什麼在 seller/looks.js）
};

const uid = () => Math.random().toString(36).slice(2, 9).padEnd(7, "0");      // 一定 7 個字（伺服器認上架的代號要夠長）
const ANON = "（沒寫名字）";
const isOwn = (id) => String(id || "").startsWith("own-");
const str = (x) => (typeof x === "string" ? x : "");
/** 變成 lo～hi 之間的整數；不是數字（或沒填）回 null */
const whole = (x, lo, hi) => { const n = x === null || x === "" || typeof x === "boolean" ? NaN : Math.round(Number(x)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

/* ---------- 存下來的資料壞掉時修好 ---------- */

/** 一件自己的商品該長怎樣：不對的欄位修好；沒有名字或售價就不算商品（回 null） */
function fixOwn(x) {
  const name = cut(str(x?.name).trim(), LIMIT.ownName), price = whole(x?.price, 0, LIMIT.price);
  if (!isOwn(x?.id) || !name || !price) return null;
  const words = (a) => [...new Set((Array.isArray(a) ? a : []).map((s) => cut(str(s).trim(), LIMIT.ownKind)).filter(Boolean))].slice(0, LIMIT.ownKinds);
  const sizes = words(x.sizes), size = fixSize(x.size), chart = fixChart(x.chart, sizes.length ? sizes : ["F"]);     // 尺寸表只留現在還有的那幾個尺寸（沒分尺寸的就是一列）
  return { id: x.id, name, price, cost: whole(x.cost, 0, LIMIT.price) || 0, stock: whole(x.stock ?? null, 0, LIMIT.qty), kind: x.kind === "pre" ? "pre" : "now", from: WHERE[x.from] ? x.from : "tw",
    shipText: cut(str(x.shipText).trim(), LIMIT.ownShip), desc: cut(str(x.desc).trim(), LIMIT.ownDesc), cat: OWN_CATS.includes(x.cat) ? x.cat : OWN_CATS.at(-1),
    colors: words(x.colors), sizes, ...(size ? { size } : {}), ...(chart ? { chart } : {}), material: cut(str(x.material).trim(), LIMIT.ownMaterial), at: Number(x.at) || 0 };
}
/** 自己量的尺寸：寬深高或尺寸表，至少要有一個是對的 */
function fixMeasure(m) {
  const size = fixSize(m?.size), chart = fixChart(m?.chart);
  return size || chart ? { ...(size ? { size } : {}), ...(chart ? { chart } : {}) } : null;
}

/**
 * 整份資料對一遍：公式至少一個、貨源和平台照固定的那幾個、同一個商品只有一筆上架、喊單要指得到上架、裝潢一定畫得出來。
 * 這時候商品還沒載入，不能拿商品庫來對（商品不見了的上架，畫面上本來就會略過）。
 */
function clean(s) {
  const rows = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === "object" && !Array.isArray(x)) : []);
  const once = (key) => { const seen = new Set(); return (x) => !!str(x[key]) && !seen.has(x[key]) && !!seen.add(x[key]); };
  const good = rows(s.formulas).filter(once("id")).filter((f) => MODES[f.mode] && Number(f.value) > 0)
    .map((f) => ({ ...f, name: cut(str(f.name).trim(), 12) || "我的公式", value: Number(f.value), round: ROUNDS[f.round] ? f.round : "none" }));
  const formulas = good.length ? good : DEFAULT_FORMULAS.map((f) => ({ ...f }));
  const formula = (id) => (formulas.some((f) => f.id === id) ? id : formulas[0].id);
  const saved = (list, id) => rows(list).find((x) => x.id === id) || {};
  const flag = (x, d) => (typeof x === "boolean" ? x : d);
  const platforms = DEFAULT_PLATFORMS.map((d) => { const x = saved(s.platforms, d.id); return { ...d, on: flag(x.on, d.on), feePct: feeOf(x.feePct ?? d.feePct, 60), feeFix: feeOf(x.feeFix ?? d.feeFix, 500) }; });
  const own = rows(s.own).map(fixOwn).filter(Boolean).filter(once("id")).slice(0, LIMIT.ownItems);
  const listings = rows(s.listings).filter(once("id")).filter(once("itemId")).filter((l) => !isOwn(l.itemId) || own.some((o) => o.id === l.itemId))
    .map(({ priceOverride, ...l }) => ({ ...l, formulaId: formula(l.formulaId), on: l.on !== false, platforms: (Array.isArray(l.platforms) ? l.platforms : []).filter((id) => platforms.some((p) => p.id === id)),
      ...(whole(priceOverride, 0, LIMIT.price) ? { priceOverride: whole(priceOverride, 0, LIMIT.price) } : {}) }));
  const plusOnes = rows(s.plusOnes).filter(once("id")).filter((p) => listings.some((l) => l.id === p.listingId) && whole(p.qty, 0, LIMIT.qty))
    .map(({ price, link, ...p }) => ({ ...p, who: str(p.who) || ANON, qty: whole(p.qty, 1, LIMIT.qty), state: p.state === "cancelled" ? "cancelled" : "ok", ...(Number.isFinite(price) && price >= 0 ? { price } : {}), ...(fixLink(link) ? { link: fixLink(link) } : {}) }));
  return { ...s, formulas, platforms, own, listings, plusOnes,
    store: { ...s.store, name: cut(str(s.store.name).trim(), LIMIT.name), lineId: cut(str(s.store.lineId).trim(), LIMIT.lineId), intro: cut(str(s.store.intro).trim(), LIMIT.intro), open: s.store.open === true },
    sources: DEFAULT_SOURCES.map((d) => ({ ...d, formulaId: formula(saved(s.sources, d.id).formulaId ?? d.formulaId) })),
    pickups: INITIAL.pickups.map((d) => { const x = saved(s.pickups, d.id); return { ...d, on: flag(x.on, d.on), fee: whole(x.fee, 0, 999) ?? d.fee }; }),
    sold: Object.fromEntries(Object.entries(s.sold).filter(([, x]) => x && whole(x.qty, 0, LIMIT.qty)).map(([id, x]) => [id, { qty: whole(x.qty, 1, LIMIT.qty), order: str(x.order) }])),
    measures: Object.fromEntries(Object.entries(s.measures).filter(([id]) => id && !isOwn(id)).map(([id, m]) => [id, fixMeasure(m)]).filter(([, m]) => m).slice(0, LIMIT.measures)),
    deadlineText: cut(str(s.deadlineText), LIMIT.deadline), look: fixLook(s.look) };
}
const feeOf = (x, top) => Math.min(top, Math.max(0, Number(x) || 0));

export const seller = createStore("seller", INITIAL, { version: 3, mine: true, clean });
const S = () => seller.get();

/* ---------- 商城本身 ---------- */

const CUT = { name: LIMIT.name, lineId: LIMIT.lineId, intro: LIMIT.intro };

/** 開店：取店名（必填）、LINE ID、選公式和平台、選裝潢 */
export function setupStore({ name, lineId = "", intro = "", presetId, platformIds, look } = {}) {
  if (!canMall()) throw Object.assign(new Error(sells() ? "VIP 才能開自己的商城" : "這個帳號沒有開商城"), { code: "vip" });
  const n = cut(String(name || "").trim(), LIMIT.name);
  if (!n) throw new Error("先幫你的商城取個名字");
  seller.set((s) => ({
    ...s,
    store: { name: n, lineId: cut(String(lineId).trim(), LIMIT.lineId), intro: cut(String(intro).trim(), LIMIT.intro), open: true },
    sources: presetId ? s.sources.map((x) => (x.id === "jp-now" || x.id === "kr" || x.id === "cn" ? { ...x, formulaId: presetId } : x)) : s.sources,
    platforms: platformIds ? s.platforms.map((p) => ({ ...p, on: platformIds.includes(p.id) })) : s.platforms,
    look: look ? fixLook({ ...s.look, ...look }) : s.look,
  }));
  return S().store;
}
export const updateStore = (patch) => seller.set((s) => ({ ...s, store: { ...s.store, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, CUT[k] ? cut(v, CUT[k]) : v])) } }));
export const setDeadline = (text) => seller.set({ deadlineText: cut(text, LIMIT.deadline) });
export const setPickup = (id, patch) => seller.set((s) => ({ ...s, pickups: s.pickups.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
export function resetSeller() { pics.reset(); seller.reset(); }

/* ---------- 裝潢 ---------- */

/** 改裝潢：setLook({ style: "cute" }) 或 setLook((look) => ({ … }))；不認得的選項會換回預設，不會存進壞掉的樣子 */
export const setLook = (patch) => seller.set((s) => ({ ...s, look: fixLook({ ...s.look, ...(typeof patch === "function" ? patch(s.look) : patch) }) }));
/** 一鍵換風格。回傳換掉之前的樣子（復原用） */
export function applyPreset(id) { const before = S().look; setLook(withPreset(before, id)); return before; }
/** 回到一開始的樣子：只換樣子，他寫的字和主打商品留著。回傳換掉之前的（復原用） */
export function resetLook() {
  const before = S().look;
  setLook({ ...DEFAULT_LOOK, notice: before.notice, about: before.about, featured: before.featured });
  return before;
}

/* ---------- 照片（招牌、封面、自己的商品） ---------- */

const isPic = (u) => typeof u === "string" && /^data:image\/(?:jpeg|png|webp);base64,[\w+/=]+$/.test(u);
export const pics = createStore("sellerpics", { map: {} }, { version: 1, mine: true, clean: (s) => ({ map: Object.fromEntries(Object.entries(s.map).filter(([, u]) => isPic(u))) }) });
export const picOf = (key) => pics.get().map[key] || "";
export const dropPic = (key) => pics.set((s) => { const { [key]: gone, ...map } = s.map; return { map }; });

/** 剛剛那次有沒有真的寫進這台裝置（空間滿了的時候，store 會安靜地略過）。整台都不能存資料的環境不算失敗：這次打開還看得到 */
function lost() {
  try { localStorage.setItem("zoare-app/probe", "1"); localStorage.removeItem("zoare-app/probe"); } catch { return false; }
  return localStorage.getItem(pics.key) !== JSON.stringify(pics.get());
}
/**
 * 存一張照片（key："logo"｜"cover"｜商品代號）。存不了就維持原本的樣子，回傳 { ok: false, code, why }：
 * bad 讀不出來｜big 這張太大｜full 照片總量滿了｜device 這台裝置沒空間
 */
export function savePic(key, url) {
  if (!isPic(url)) return { ok: false, code: "bad", why: "這張圖讀不出來，換一張試試看" };
  if (url.length > LIMIT.picOne) return { ok: false, code: "big", why: "這張照片太大了，換一張試試看" };
  const before = pics.get();
  const used = Object.entries(before.map).reduce((n, [k, u]) => n + (k === key ? 0 : u.length), 0);
  if (used + url.length > LIMIT.picAll) return { ok: false, code: "full", why: "照片放滿了，先拿掉幾張用不到的再試一次" };
  pics.set({ map: { ...before.map, [key]: url } });
  if (!lost()) return { ok: true, code: "ok" };
  pics.set(before);
  return { ok: false, code: "device", why: "這台裝置的空間不夠，照片沒有存進去。刪掉幾張舊照片再試一次" };
}

/* ---------- 叫過的貨（從訂單算） ---------- */

const PAID = STATUS.slice(STATUS.indexOf("已付款"));             // 已付款、已叫貨、已到貨、已出貨：收款確認了，這些貨算他的
const WAIT = STATUS.slice(0, STATUS.indexOf("已付款"));          // 待付款、已回報匯款：還不算

let seen = null, ordered = new Map();
/**
 * 每個商品叫過幾件：商品代號 → { paid 付款確認的件數, wait 等付款確認的件數, paidId／waitId 最近的那張訂單, first 最早付款的那張,
 *   price 最近一次叫貨的單價, kinds 叫了哪些款式（款式 → 件數）, at 最近一次叫貨的時間 }
 * 取消的訂單、會員方案、自己在官網買的代購（商品不是向我們買的）都不算。訂單沒變就用上次算好的。
 */
function orderBook() {
  const orders = session.get().orders;
  if (orders === seen) return ordered;
  seen = orders; ordered = new Map();
  for (const o of [...orders].sort((a, b) => (a.at || 0) - (b.at || 0))) {          // 從早到晚，最近的那張蓋掉前面的
    const paid = PAID.includes(o.status);
    if (!paid && !WAIT.includes(o.status)) continue;
    for (const l of o.lines) {
      const qty = Math.floor(Number(l.qty) || 0);
      if (l.plan || qty <= 0 || l.mode === "self") continue;
      const b = ordered.get(l.id) || { paid: 0, wait: 0, paidId: "", waitId: "", first: "", price: 0, kinds: new Map(), at: 0 };
      ordered.set(l.id, b);
      b.at = o.at || 0;
      if (!paid) { b.wait += qty; b.waitId = o.id; if (!b.paid) b.price = Number(l.price) || 0; continue; }
      b.price = Number(l.price) || (b.paid ? b.price : 0);
      b.paid += qty; b.paidId = o.id; b.first = b.first || o.id;
      if (l.variant) b.kinds.set(l.variant, (b.kinds.get(l.variant) || 0) + qty);
    }
  }
  return ordered;
}
const itemsWhere = (ok) => [...orderBook()].filter(([, b]) => ok(b)).sort((a, b) => b[1].at - a[1].at).map(([id]) => getItem(id)).filter(Boolean);
/** 付款確認過、可以上架的 ZOARÉ 商品（最近叫的排前面） */
export const readyItems = () => itemsWhere((b) => b.paid > 0);
/** 叫了貨、還在等付款確認的 */
export const waitingItems = () => itemsWhere((b) => !b.paid && b.wait > 0);

/* ---------- 自己的商品 ---------- */

/** 自己的商品換成跟商品庫一樣的樣子，後面算錢、寫文案、畫卡片就不用分兩套。沒有照片就畫一張小卡 */
const asItem = (o) => ({ id: o.id, own: true, line: "own", name: o.name, type: o.cat, img: picOf(o.id) || tileOf(o), photo: true, hasPic: !!picOf(o.id), origin: o.from, stock: o.kind, shipText: o.shipText,
  desc: o.desc, colors: o.colors, sizes: o.sizes, ...(o.size ? { size: o.size } : {}), ...(o.chart ? { chart: o.chart } : {}), material: o.material || "", unit: 1, price: o.price, cost: o.cost, left: o.stock, added: o.at });
export const getOwn = (id) => S().own.find((o) => o.id === id);
export const ownItems = () => S().own.map(asItem);
/** 用代號找商品：ZOARÉ 的或自己的 */
export function itemOf(id) {
  if (!isOwn(id)) return getItem(id);
  const o = getOwn(id);
  return o ? asItem(o) : undefined;
}

/* ---------- 自己量的尺寸（ZOARÉ 的商品廠商沒給的時候補） ---------- */

export const measureOf = (id) => S().measures[id] || null;
/** 存自己量的尺寸；給空的就是拿掉。回傳存進去的樣子（都不對就是 null） */
export function setMeasure(id, m) {
  const fixed = isOwn(id) ? null : fixMeasure(m);
  seller.set((s) => { const { [id]: gone, ...rest } = s.measures; return { ...s, measures: fixed ? { ...rest, [id]: fixed } : rest }; });
  return fixed;
}
/**
 * 給客人看的商品：廠商沒給尺寸、小賣家自己量了的，把他量的放進去（sizeBy: "shop"）。廠商有給的以廠商的為準。
 * 店面、文案、上架頁要顯示尺寸的地方都先過這個；算錢、庫存用原本的商品就好。
 */
export function sized(item) {
  const m = item && !item.own ? S().measures[item.id] : null;
  if (!m) return item;
  if (m.chart && item.sizes?.length && !chartOf(item)) return { ...item, chart: m.chart, sizeBy: "shop" };
  if (m.size && !item.sizes?.length && !sizeOf(item)) return { ...item, size: m.size, sizeBy: "shop" };
  return item;
}

/** 給新商品用的代號（小卡的顏色照代號和名字挑，先拿好代號，填的時候看到的顏色跟存好之後才會一樣） */
export const newOwnId = () => "own-" + uid();
/** 存一件自己的商品：代號已經有的就是改，沒有的就是新的。填錯會丟出錯誤，error.field 是哪一格 */
export function saveOwn(data, now = Date.now()) {
  const stop = (field, text) => { throw Object.assign(new Error(text), { field }); };
  if (!str(data?.name).trim()) stop("name", "幫商品取個名字");
  if (!(whole(data.price, 0, LIMIT.price) > 0)) stop("price", "填一個售價");
  const had = getOwn(data.id);
  if (!had && S().own.length >= LIMIT.ownItems) stop("name", `自己的商品最多放 ${LIMIT.ownItems} 款，先刪掉幾款不賣的`);
  const o = fixOwn({ ...had, ...data, id: isOwn(data.id) ? data.id : newOwnId(), at: had ? had.at : now });
  seller.set((s) => ({ ...s, own: had ? s.own.map((x) => (x.id === o.id ? o : x)) : [o, ...s.own] }));
  return o;
}

/** 放回清單裡原本的位置（清單這段時間變短了，就放最後） */
const putBack = (list, x, at) => [...list.slice(0, at), x, ...list.slice(at)];

/** 刪掉一件自己的商品（上架、喊單、照片一起拿掉）。回傳整包，復原用 */
export function removeOwn(id) {
  const s = S(), own = getOwn(id);
  if (!own) return null;
  const listing = listingOf(id), pack = { own, listing, plusOnes: s.plusOnes.filter((p) => p.listingId === listing?.id), pic: picOf(id),
    at: { own: s.own.indexOf(own), listing: s.listings.indexOf(listing), featured: s.look.featured.indexOf(id) } };       // 原本排第幾個：復原要放回同一個位置
  seller.set({ own: s.own.filter((o) => o.id !== id), listings: s.listings.filter((l) => l.itemId !== id), plusOnes: s.plusOnes.filter((p) => p.listingId !== listing?.id), look: { ...s.look, featured: s.look.featured.filter((x) => x !== id) } });
  if (pack.pic) dropPic(id);
  return pack;
}
/** 放回去了回傳 true；已經在了（或沒東西可放）是 false */
export function restoreOwn(pack) {
  if (!pack?.own || getOwn(pack.own.id)) return false;
  if (pack.pic) savePic(pack.own.id, pack.pic);
  seller.set((s) => {
    const back = pack.at.featured >= 0 && s.look.featured.length < LOOK_LIMIT.featured;                       // 這段時間主打又挑滿了就不擠掉別款
    return { ...s, own: putBack(s.own, pack.own, pack.at.own), listings: pack.listing ? putBack(s.listings, pack.listing, pack.at.listing) : s.listings,
      plusOnes: [...keepApart(s.plusOnes, pack.plusOnes), ...pack.plusOnes], look: back ? { ...s.look, featured: putBack(s.look.featured, pack.own.id, pack.at.featured) } : s.look };
  });
  return true;
}

/** 客人可以選的款式：自己的商品照他填的顏色、尺寸；女裝和代購照他真的叫過的那幾種（沒叫的不能給客人選） */
export function choicesOf(item) {
  if (!item) return [];
  if (item.own) return [{ label: "顏色", options: item.colors }, { label: "尺寸", options: item.sizes }].filter((c) => c.options.length);
  const kinds = [...(orderBook().get(item.id)?.kinds.keys() || [])];
  return kinds.length ? [{ label: "款式", options: kinds }] : [];
}

/* ---------- 進貨價、公式 ---------- */

/** 進貨價。叫過貨的＝他真的付給 ZOARÉ 的單價（最近一次）；還沒叫的＝現在去叫要多少（照他的會員等級）；自己的＝他填的，沒填是 0 */
export function costOf(item) {
  if (!item) return 0;
  if (item.own) return item.cost;
  const paid = orderBook().get(item.id)?.price;
  if (paid) return paid;
  if (item.quote) return 0;
  if (item.line === "daigou") return dgCost(item, item.dg?.variants?.[0]?.id, "buy", 1).total;
  return priceOf(item, liveTier());             // 會員過期了就照過期後的等級算，跟他在店裡看到的價格一樣
}

/** ZOARÉ 現在還能再叫幾件（湊成訂購單位）。沒限量回 Infinity；結單、賣完、要先問價的回 0 */
function roomOf(item, now = Date.now()) {
  if (item.quote || (item.deadline && item.deadline <= now) || dgState(item, now) !== "open") return 0;
  let left = leftNow(item);
  if (item.line === "daigou") {
    const each = (item.dg?.variants || []).map((v) => dgLeft(item, v.id));
    left = dgLeft(item) ?? (each.length && each.every((n) => n != null) ? each.reduce((a, b) => a + b, 0) : null);
  }
  const unit = item.line === "jp" ? unitOf(item) : 1;           // 剩的不夠一個訂購單位也算賣完（跟商品頁一樣）
  return left == null ? Infinity : Math.floor(left / unit) * unit;
}

/**
 * 這個商品可以上架嗎。ZOARÉ 的商品要向我們叫過貨、而且付款確認了才行；貨到手之後，ZOARÉ 這邊賣完或結單都不影響他賣。
 * 可以：{ ok: true, code: "ok"（ZOARÉ 的）｜"own"（自己的）, qty 付款確認的件數, orderId }
 * 不行：{ ok: false, code, why 給小賣家看的那句話, orderId?, qty? }。畫面用 code 帶他去下一步：
 *   unpaid 叫了、等付款確認 → 看那張訂單｜order 還沒叫過 → 去叫貨｜quote 要先問價｜self 要自己在官網買｜soon 還沒開放｜closed 結單｜soldout 賣完｜missing 找不到
 *   vip 不是 VIP（只有 VIP 可以開自己的商城）→ 去看會員方案。上架、重新打開、「現在有沒有在賣」都從這裡算，所以 VIP 一到期全部自己暫停，續了自己恢復。
 *       這時候 under 是「如果他是 VIP」會是哪一種（qty、orderId 也照那個給），畫面才說得出「你叫了幾件，升 VIP 就能上架」
 */
export function canList(item, now = Date.now()) {
  const base = stockRule(item, now);
  if (item && !canMall(now)) return { ok: false, code: "vip", why: sells() ? "VIP 才能在自己的商城上架" : "商城先休息", under: base.code, ...(base.qty != null ? { qty: base.qty } : {}), ...(base.orderId ? { orderId: base.orderId } : {}) };
  return base;
}
/** 貨的規則（先不管是不是 VIP）：叫過、付款確認了才算有貨；自己的商品隨時可以 */
function stockRule(item, now) {
  const no = (code, why, more) => ({ ok: false, code, why, ...more });
  if (!item) return no("missing", "找不到商品");
  if (item.own) return { ok: true, code: "own", qty: item.left };
  const b = orderBook().get(item.id);
  if (b?.paid) return { ok: true, code: "ok", qty: b.paid, orderId: b.paidId };
  if (b?.wait) return no("unpaid", "付款確認後就能上架", { qty: b.wait, orderId: b.waitId });
  if (item.quote) return no("quote", "這款要私訊報價，叫貨後才能上架");
  if (item.line === "daigou" && item.dg?.mode === "self") return no("self", "這款要自己在官網買，不能上架");
  if ((item.deadline && item.deadline <= now) || dgState(item, now) === "closed") return no("closed", "已經結單，現在不能叫貨");
  if (dgState(item, now) === "soon") return no("soon", "還沒開放下單，開放後才能叫貨");
  if (!roomOf(item, now)) return no("soldout", "賣完了，現在不能叫貨");
  return no("order", "先叫貨才能上架");
}

export const getFormula = (id) => S().formulas.find((f) => f.id === id) || S().formulas[0];
export const getPlatform = (id) => S().platforms.find((p) => p.id === id);
export const platformsOn = () => S().platforms.filter((p) => p.on);
/** 這個商品照貨源會套哪一個公式 */
export function formulaFor(item) {
  const src = S().sources.find((x) => x.id === sourceOf(item));
  return getFormula(src?.formulaId);
}

/** 已經有售價的（自己改的價、自己的商品）算手續費和利潤。沒填進貨價的不知道賺多少：noCost，不能寫成全賺 */
function fixedPrice(price, item, platform) {
  const { warn, ...r } = profitAt(price, { cost: costOf(item), platform });
  return item.own && !item.cost ? { ...r, profit: 0, margin: 0, noCost: true } : warn ? { ...r, warn } : r;
}

/** 還沒上架也能先試算：這個商品套公式後賣多少、賺多少。自己的商品就是他填的售價 */
export function preview(item, { formulaId, platformId } = {}) {
  const platform = platformId ? getPlatform(platformId) : undefined;
  if (item?.own && !formulaId) return { formula: null, ...fixedPrice(item.price, item, platform) };
  const f = formulaId ? getFormula(formulaId) : formulaFor(item);
  return { formula: f, ...applyFormula(f, { cost: costOf(item), platform }) };
}

export function saveFormula(f) {
  const name = String(f?.name || "").trim();
  if (!name) throw new Error("幫這個公式取個名字");
  const value = Number(f.value);
  if (!["times", "plus", "margin"].includes(f.mode)) throw new Error("選一種算法");
  if (!(value > 0)) throw new Error("數字要大於 0");
  if (f.mode === "times" && value < 1) throw new Error("倍率小於 1 會賠錢，至少要 1");
  if (f.mode === "margin" && value >= 90) throw new Error("利潤最多填到 89%");
  const row = { id: f.id || "f-" + uid(), name: name.slice(0, 12), mode: f.mode, value, round: ["up10", "end9", "end90", "none"].includes(f.round) ? f.round : "none" };
  if (Number(f.minProfit) > 0) row.minProfit = Number(f.minProfit);
  seller.set((s) => ({ ...s, formulas: s.formulas.some((x) => x.id === row.id) ? s.formulas.map((x) => (x.id === row.id ? row : x)) : [...s.formulas, row] }));
  return row;
}

/** 刪掉公式：至少要留一個；用到它的貨源和商品改用第一個公式 */
export function removeFormula(id) {
  const s = S();
  if (s.formulas.length <= 1) throw new Error("至少要留一個公式");
  const rest = s.formulas.filter((f) => f.id !== id);
  const fallback = rest[0].id;
  seller.set({ formulas: rest, sources: s.sources.map((x) => (x.formulaId === id ? { ...x, formulaId: fallback } : x)),
    listings: s.listings.map((l) => (l.formulaId === id ? { ...l, formulaId: fallback } : l)) });
}
export const setSourceFormula = (sourceId, formulaId) => seller.set((s) => ({ ...s, sources: s.sources.map((x) => (x.id === sourceId ? { ...x, formulaId } : x)) }));
export function setPlatform(id, patch) {
  const p = { ...patch };
  if (p.feePct != null) p.feePct = feeOf(p.feePct, 60);
  if (p.feeFix != null) p.feeFix = feeOf(p.feeFix, 500);
  seller.set((s) => ({ ...s, platforms: s.platforms.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
}

/* ---------- 上架 ---------- */

export const getListing = (id) => S().listings.find((l) => l.id === id);
export const listingOf = (itemId) => S().listings.find((l) => l.itemId === itemId);
/** 這筆上架現在為什麼不能賣（訂單清掉了、還在等付款…）；可以賣回 null。不存起來，每次照訂單算：付款一確認就自己恢復 */
export function pausedOf(listing) {
  const can = canList(itemOf(listing?.itemId));
  if (can.ok) return null;
  return { code: can.code, orderId: can.code === "vip" ? undefined : can.orderId, why: can.code === "vip" ? `VIP 到期了${sells() ? "，續 VIP 就恢復" : ""}` : can.code === "unpaid" ? "訂單在等付款確認，確認後會自己恢復" : can.code === "missing" ? "這款已經不在商品庫了" : "找不到你叫這款貨的訂單，先幫你暫停" };
}
/** 真的在賣嗎（開著、而且沒有被暫停） */
export const isListed = (itemId) => { const l = listingOf(itemId); return !!l?.on && !pausedOf(l); };

/** 一鍵上架：照貨源找公式、算好各平台售價。已經上過的就重新打開。不能上架會丟出錯誤，error.code 是原因、error.orderId 是卡在哪張訂單 */
export function listOne(itemId, { formulaId } = {}, now = Date.now()) {
  const item = itemOf(itemId);
  const can = canList(item, now);
  if (!can.ok) throw Object.assign(new Error(can.why), { code: can.code, orderId: can.orderId });
  const had = listingOf(itemId);
  if (had) {
    seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === had.id ? { ...l, on: true, formulaId: formulaId || l.formulaId } : l)) }));
    return getListing(had.id);
  }
  const listing = { id: "L" + uid(), itemId, formulaId: formulaId || formulaFor(item).id, platforms: platformsOn().map((p) => p.id), on: true, at: now };
  seller.set((s) => ({ ...s, listings: [listing, ...s.listings] }));
  return listing;
}
/** 一次上架很多個，回傳成功幾個 */
export function listMany(itemIds, now = Date.now()) {
  let n = 0;
  for (const id of itemIds || []) { try { if (!isListed(id)) { listOne(id, {}, now); n += 1; } } catch { /* 不能上架的跳過 */ } }
  return n;
}
export const unlist = (id) => seller.set((s) => ({ ...s, listings: s.listings.filter((l) => l.id !== id), plusOnes: s.plusOnes.filter((p) => p.listingId !== id) }));
/**
 * 復原下架（把整筆放回第 at 個位置，沒說就放最前面）。這段時間同一個商品又上架了，就用現在那一筆，不會變成兩筆。回傳現在算數的那筆上架。
 * 這段時間變成不能賣的（訂單清掉了）也放得回去，但會是「暫停」，客人看不到
 */
export function restoreListing(listing, at = 0) {
  if (!listing || !itemOf(listing.itemId)) return undefined;
  const had = getListing(listing.id) || listingOf(listing.itemId);
  if (had) return had;
  seller.set((s) => ({ ...s, listings: putBack(s.listings, listing, at) }));
  return listing;
}
/** 開或關一筆上架。關一定可以；要打開時再檢查一次，不行就不動，回傳跟 canList 一樣的原因 */
export function toggleListing(id) {
  const l = getListing(id), can = canList(itemOf(l?.itemId));
  if (!l || (!l.on && !can.ok)) return { ...can, ok: false, on: false };
  seller.set((s) => ({ ...s, listings: s.listings.map((x) => (x.id === id ? { ...x, on: !l.on } : x)) }));
  return { ok: true, code: can.code, on: !l.on };
}
/** 自己改價；傳 null 就回到照公式算。自己的商品沒有公式，改的就是它的售價 */
export function setPrice(id, price) {
  const p = whole(price, 0, LIMIT.price), own = getOwn(getListing(id)?.itemId);
  if (own) { if (p) saveOwn({ ...own, price: p }); return; }
  seller.set((s) => ({ ...s, listings: s.listings.map((l) => {
    if (l.id !== id) return l;
    const { priceOverride, ...rest } = l;
    return p ? { ...rest, priceOverride: p } : rest;
  }) }));
}
export const setListingFormula = (id, formulaId) => seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, formulaId } : l)) }));
export const setListingPlatforms = (id, platforms) => seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, platforms: [...platforms] } : l)) }));

/** 這筆上架在某個平台（不給就是不經平台）賣多少、手續費、實拿利潤 */
export function priceOfListing(listing, platformId) {
  const item = itemOf(listing?.itemId);
  if (!item) return { price: 0, cost: 0, fee: 0, profit: 0, margin: 0, steps: [] };
  const platform = platformId ? getPlatform(platformId) : undefined;
  if (item.own) return fixedPrice(item.price, item, platform);
  if (listing.priceOverride) return fixedPrice(listing.priceOverride, item, platform);
  return applyFormula(getFormula(listing.formulaId), { cost: costOf(item), platform });
}

/**
 * 點「上架」之後這個商品會賣多少（商品庫卡片上先給人看的數字）。
 * 上過架的（包含「先不賣」的）：再點上架是把那一筆重新打開，所以用那一筆自己的公式或改過的價；沒上過的才照貨源的公式試算。
 */
export function quote(item, { platformId } = {}) {
  const l = listingOf(item?.id);
  if (!l || item.own) return preview(item, { platformId });
  return { ...priceOfListing(l, platformId), formula: l.priceOverride ? null : getFormula(l.formulaId) };
}

/** 這筆上架現在在哪些平台賣：它自己勾的平台裡，商城還開著的那幾個。平台整個關掉就不算它的售價和文案，再打開就回來 */
export const platformsOf = (listing) => (listing?.platforms || []).map(getPlatform).filter((p) => p && p.on);

/** 上架清單（補上商品、售價、利潤、喊了幾件、還能賣幾件、有沒有被暫停），新的在前面。onlyOn＝只要客人現在看得到的 */
export function listingsView({ onlyOn = false } = {}) {
  return S().listings.map((l) => {
    const item = itemOf(l.itemId), paused = item && pausedOf(l);
    if (!item || (onlyOn && (!l.on || paused))) return null;
    return { listing: l, item, ...priceOfListing(l), plus: plusQty(l.id), room: stockOf(item), paused };
  }).filter(Boolean);
}

/* ---------- 還能賣幾件 ---------- */

let plusSeen = null, plusBy = new Map();
/** 這筆上架現在喊了幾件（喊單沒變就用上次算好的） */
function plusQty(listingId) {
  const rows = S().plusOnes;
  if (rows !== plusSeen) {
    plusSeen = rows; plusBy = new Map();
    for (const p of rows) if (p.state !== "cancelled") plusBy.set(p.listingId, (plusBy.get(p.listingId) || 0) + p.qty);
  }
  return plusBy.get(listingId) || 0;
}
/** 前幾團賣掉幾件。記的時候的那張訂單已經不在了（資料清掉、重新開始）就不算，不然新叫的貨會被舊帳扣掉 */
const soldOf = (id) => { const x = S().sold[id]; return x && session.get().orders.some((o) => o.id === x.order) ? x.qty : 0; };

/**
 * 這個商品還能賣幾件。
 *   have 他有幾件：ZOARÉ 的＝付款確認的訂單加起來；自己的＝他填的庫存（沒填＝不限量，have、left 都是 null）
 *   sold 前幾團賣掉的｜promised 這一團喊走的｜left 還能賣幾件｜over 喊超過幾件
 */
export function stockOf(item) {
  const l = listingOf(item?.id), promised = l ? plusQty(l.id) : 0;
  const have = item?.own ? item.left : orderBook().get(item?.id)?.paid || 0;
  if (have == null) return { have, sold: 0, promised, left: null, over: 0 };
  const sold = item?.own ? 0 : soldOf(item?.id), rest = have - sold - promised;
  return { have, sold, promised, left: Math.max(0, rest), over: Math.max(0, -rest) };
}

/* ---------- 喊單（+1） ---------- */

// 比對前兩邊都先整理：全形英數轉半形、轉小寫、拿掉空白和標點
const PUNCT = "\\s・·、，,。.!！~～\\-—_()（）「」『』【】:：+＋×*";
const squash = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(new RegExp(`[${PUNCT}]`, "g"), "");
// 一段字拆成一個一個詞（照空白和標點切），每個詞都整理成比對用的樣子
const wordsOf = (s) => String(s || "").normalize("NFKC").toLowerCase().split(new RegExp(`[${PUNCT}/&;]+`)).filter(Boolean);

/**
 * 留言的字有幾個在商品名裡找得到。只算連在一起 2 個字以上的片段（只撞一個字不算；英文字母和數字要連 3 個，
 * 不然「Mia」會和「Piano」的 ia 撞在一起），商品名的每個字只能用一次。
 * 回傳 { sum：找到幾個字, long：最長的一段幾個字, odd：有一個詞整個找不到（沒對到的字連著 2 個中文字以上，或 3 個英數以上） }
 */
function cover(typed, target) {
  let t = target, sum = 0, long = 0;
  const hit = new Array(typed.length).fill(false);
  const walk = (s, off) => {
    if (s.length < 2) return;
    let best = 0, si = 0, ti = 0;
    for (let i = 0; i < s.length; i++) {
      for (let j = 0; j < t.length; j++) {
        let k = 0;
        while (i + k < s.length && j + k < t.length && s[i + k] === t[j + k]) k += 1;
        if (k > best && k >= 2 && (k > 2 || !/^[a-z0-9]+$/.test(s.slice(i, i + k)))) { best = k; si = i; ti = j; }
      }
    }
    if (best < 2) return;
    sum += best; if (best > long) long = best;
    for (let x = 0; x < best; x++) hit[off + si + x] = true;
    t = t.slice(0, ti) + "\n" + t.slice(ti + best);          // 用過的字挖掉，不能重複算
    walk(s.slice(0, si), off); walk(s.slice(si + best), off + si + best);
  };
  walk(typed, 0);
  let odd = false, run = "";
  for (let i = 0; i <= typed.length; i++) {
    if (i < typed.length && !hit[i]) { run += typed[i]; continue; }
    const zh = run.replace(/[a-z0-9]/g, "").length;
    if (zh >= 2 || (!zh && run.length >= 3)) odd = true;
    run = "";
  }
  return { sum, long, odd };
}

/**
 * 現在在賣的商品，和每一款拿來比對的字：
 * text 認是哪一款用（品名、系列、款式各一段；有人會寫「酷洛米 酷洛米裝」這樣重複講）
 * solo 每個詞只算一次（分名字和品名用：暱稱「拉拉熊媽媽」的拉拉熊，不能跟品名的拉拉熊各算一次）
 * known 這款商品有的詞（加上顏色、尺寸、代購的款式——客人會寫在品名後面）
 */
function bookOf() {
  return listingsView({ onlyOn: true }).map((v) => {
    const it = v.item, name = squash(it.name);
    const more = [it.series, it.variant].map(squash).filter(Boolean);
    const extra = [...(it.colors || []).flatMap((c) => [c, `${c}色`]), ...(it.sizes || []), ...(it.dg?.variants || []).map((x) => x.name)].map(squash).filter(Boolean);
    // 每個詞只留一次，被別的詞包住的也不留（品名本身就寫了兩次「史努比」、系列「酷洛米」和款式「酷洛米裝」）
    const words = [...new Set([it.name, it.series, it.variant].flatMap(wordsOf))];
    const solo = words.filter((w) => !words.some((x) => x !== w && x.includes(w))).join("\n");
    return { v, name, words, text: [name, ...more].join("\n"), solo, known: [name, ...more, ...extra].join("\n") };
  });
}

/**
 * 猜這句話講的是哪一筆上架。寧可說找不到、請小賣家自己選，也不要配錯：
 * 要有連續 3 個字對得上（或整句都在品名裡），而且他寫的字至少三分之二對得上；
 * 他寫了一個這款沒有的詞（店裡只有「吉伊卡哇 絨毛公仔」，他寫「吉伊卡哇 卡牌」）就是別的商品，不猜；兩款一樣像也不猜。
 * 回傳 { hit：對到的那筆, tie：有兩款一樣像, sum：最多對到幾個字, full：整句都對得上, ids：一樣像的那幾筆上架 }
 */
function findListing(text, book) {
  const k = squash(text);
  if (!k) return { hit: book.length === 1 ? book[0].v : null, tie: false, sum: 0, full: false, ids: [] };
  let same = [], top = { sum: 0, long: 0 };
  for (const b of book) {
    const c = cover(k, b.text);
    if (c.sum > top.sum || (c.sum === top.sum && c.long > top.long)) { same = [b]; top = c; }
    else if (c.sum > 0 && c.sum === top.sum && c.long === top.long) same.push(b);
  }
  // 一樣像的時候，看誰的品名本身對到比較多字（系列名很多款都一樣，品名才是它自己的）；還是一樣就不猜
  if (same.length > 1) {
    const byName = same.map((b) => cover(k, b.name).sum), most = Math.max(...byName);
    same = same.filter((_, i) => byName[i] === most);
  }
  const full = top.sum === k.length;
  let ok = same.length > 0 && (top.long >= 3 || full) && top.sum * 3 >= k.length * 2;
  if (ok && !full) {
    const words = wordsOf(text).filter((w) => w.length > 1);
    same = same.filter((b) => !words.some((w) => cover(w, b.known).odd));
    ok = same.length > 0;
  }
  const tie = ok && same.length > 1;
  return { hit: ok && !tie ? same[0].v : null, tie, sum: top.sum, full: ok && full, ids: ok ? same.map((b) => b.v.listing.id) : [] };
}

/** 留言裡有沒有講顏色、尺寸、款式（「毛領外套 卡其」→ { pick: "卡其・F" }）。分不出是哪一種就不記；品名本來就有的字不算 */
function pickOf(item, text) {
  const k = squash(text), words = wordsOf(text), name = squash(item.name);
  const said = (x) => { const c = squash(x); return !!c && !name.includes(c) && (/^[a-z0-9]{1,3}$/.test(c) ? words.includes(c) : k.includes(c)); };
  const pick = choicesOf(item).map(({ options }) => {
    const hits = options.map((o) => o.split("・").filter(said).length), top = Math.max(...hits);
    return top > 0 && hits.filter((n) => n === top).length === 1 ? options[hits.indexOf(top)] : "";
  }).filter(Boolean).join("・");
  return pick ? { pick } : {};
}

const UNIT = "(?:個|件|組|盒|隻)";
/**
 * 找出一段字裡每個符合的地方；要看前一個字才知道算不算的（英文字中間的 x、「最少」的少），用 ok(前一個字, 找到的那段) 判斷，不算就從下一個字接著找。
 * 不寫成正規式的「往前看」：iOS 16.4 以前的 iPhone 看不懂那種寫法，整個檔案會打不開
 */
function findAll(s, re, ok) {
  const hits = [];
  re.lastIndex = 0;
  for (let m; (m = re.exec(s));) { if (ok(s.charAt(m.index - 1), m[0])) hits.push(m); else re.lastIndex = m.index + 1; }
  return hits;
}
/** 把找到的那幾段換成空白 */
function blank(s, hits) {
  let out = "", at = 0;
  for (const m of hits) { out += `${s.slice(at, m.index)} `; at = m.index + m[0].length; }
  return out + s.slice(at);
}
// 數量的寫法：+2、2個、x2、*2。英文字中間的 x 不算（Max 3個）；後面沒有數字的「+」可能是品名的一部分（背心＋披肩），另外處理
const MARK = new RegExp(`\\+\\s*(\\d+)(?:\\s*${UNIT})?|(\\d+)\\s*${UNIT}|[xX×*]\\s*(\\d+)(?:\\s*${UNIT})?`, "g");
const marksIn = (s) => findAll(s, MARK, (prev, m) => !(/^[xX]/.test(m) && /[A-Za-z]/.test(prev)));
const markQty = (m) => { const d = m[1] || m[2] || m[3]; return d ? parseInt(d, 10) : 1; };
// 「不用取消」「不取消」「別取消」不是取消
const NOT_CANCEL = /(?:不用|不會|不要|不想|沒有|沒要|不|別|沒)取消/g;
// 取消的說法；「少1個」也是（少算幾個），「最少 2 個」不是
const CANCEL = new RegExp(`取消|不要了|退單|少(?=\\s*\\d+\\s*${UNIT})`, "g");
const cancelsIn = (s) => findAll(s, CANCEL, (prev, m) => !(m === "少" && /[最至多很太不]/.test(prev)));
const NOISE = /我想要|我要|想要|幫我留|幫留|謝謝|感謝|麻煩|請問|老闆娘|老闆|闆娘|還有嗎|有貨嗎|可以嗎|追加|加購|補單/g;
// 從聊天室複製下來的留言前面常帶時間（14:05、[14:05]、下午 2:05、2:05 PM）：不拿掉的話，時間會被當成名字。後面的 AM／PM 不能吃到名字（Amy）
const TIME = /^[\[(（【]?\s*(?:\d{2,4}[/.\-]\d{1,2}(?:[/.\-]\d{1,2})?\s+)?(?:上午|下午|早上|中午|晚上|凌晨)?\s*\d{1,2}[:：]\d{2}(?:[:：]\d{2})?\s*(?:[AaPp][Mm](?![A-Za-z]))?\s*[\])）】]?\s*/;
const WHY_MULTI = "一行不只一款，請分開寫";
const WHY_NAME = "名字像商品名，名字後請加冒號";
const LINE_MAX = 160;                          // 一則喊單不會這麼長；太長的不比對（也免得整頁卡住）

const ZH_NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
// 手機的全形鍵盤會打出「＋２」「ｘ３」：先換成半形，後面才認得出數量（名字、品名照他打的留著）。
// 「+二」「＋兩個」也算數量——國字後面要接單位、空白或結尾，「+三麗鷗」不是 3 個
const halfWidth = (s) => s.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/＋(?=\s*\d)/g, "+").replace(/＊(?=\s*\d)/g, "*").replace(/[ｘＸ](?=\s*\d)/g, "×")
  .replace(new RegExp(`[+＋]\\s*([一二兩三四五六七八九十])(?=\\s*${UNIT}|\\s|$|[、，,。.!！])`, "g"), (_, d) => `+${ZH_NUM[d]}`);
// 把數量、取消、客套話拿掉，剩下的就是他在講的商品
function productText(s) {
  let t = String(s || "").replace(NOT_CANCEL, " ");
  t = blank(t, cancelsIn(t));
  t = blank(t, marksIn(t));
  return t.replace(NOISE, " ").replace(/\s+/g, " ").trim();
}
const hasMark = (s) => marksIn(s).length > 0 || cancelsIn(s).length > 0;
// 不會是名字的詞：一串數字（電話）、清單編號（1.）、時間（14:05）、日期（12/22）
const NOT_NAME = /^[\[(（【]?(?:\d+[.)）、]?|\d{1,2}[:：]\d{2}(?:[:：]\d{2})?|\d{1,4}[/.\-]\d{1,2}(?:[/.\-]\d{1,4})?)[\])）】]?$/;
// 名字裡不留客套話和上面那些，也不留單獨一個「·」「-」；前面的 @ 拿掉；太長的不像名字，只留第一個詞
function nameOf(toks) {
  const keep = toks.map((t) => t.replace(/^[@＠]+/, "")).filter((t) => squash(t) && !NOT_NAME.test(t) && t.replace(NOISE, "") !== "");
  const who = keep.join(" ");
  return who.length > 16 ? keep[0].slice(0, 16) : who;
}

/** 一段字最多對得上哪一款幾個字（每個詞只算一次） */
function soloSum(text, book) {
  const k = squash(text);
  let top = 0;
  if (k) for (const b of book) { const n = cover(k, b.solo).sum; if (n > top) top = n; }
  return top;
}

/** 這個詞整個都是某一款商品的字（「酷洛米」「拉拉熊」「束口袋」，或品名裡單獨的「SS」「S」）：那它是品名，不是名字 */
const isProductWord = (tok, book) => { const k = squash(tok); return !!k && book.some((b) => b.words.includes(k) || (k.length > 1 && cover(k, b.text).sum === k.length)); };

/**
 * 數量（或「取消」）前面那段字，哪幾個詞是名字、哪幾個是品名。
 * 從前面一個詞一個詞看：這個詞本身不是品名、拿掉它對得上商品的字也沒有變少，它就是名字
 * （「Amy Chen 拉拉熊 x2」→ Amy Chen；「拉拉熊媽媽 +2 拉拉熊 吊飾」→ 拉拉熊媽媽：後面已經講了拉拉熊，暱稱裡那個不算）。
 * 碰到品名就停（「Vivi 酷洛米 酷洛米裝 2個」→ Vivi）。
 * 數量後面已經把商品講清楚了（「Kitty媽 +5 塔米 掌心玩偶」）：數量前面不是品名的詞就是名字，就算暱稱裡有商品的字。
 * 完全對不到商品時：後面還有品名就整段當名字（「Amy Chen +1 恐龍杯」），不然第一個詞當名字。
 * 回傳 { who, rest：不是名字的那幾個詞 }
 */
function splitName(before, after, book) {
  const toks = before.split(/\s+/).filter(Boolean);
  if (!toks.length) return { who: "", rest: "" };
  const max = Math.min(toks.length, 4);          // 名字最多 4 個詞
  const sumFrom = (j) => soloSum(`${toks.slice(j).join(" ")} ${after}`, book);
  let at = 0, top = sumFrom(0);
  const told = after ? findListing(after, book) : null;
  const clear = !!told && !!told.hit && told.sum > 2;            // 數量後面那段自己就對得到一款
  if (top <= 0) at = after && toks.length <= max ? toks.length : 1;
  else {
    while (at < max && !isProductWord(toks[at], book)) {
      const next = sumFrom(at + 1);
      if (next < top && !clear) break;
      top = next; at += 1;
    }
  }
  if (toks.slice(0, at).join(" ").length > 16) at = 1;
  return { who: nameOf(toks.slice(0, at)), rest: toks.slice(at).join(" ") };
}

/** 這幾個詞裡有沒有在講某一款商品（從某個詞到最後，整段都在那款的字裡） */
const mentions = (toks, book) => toks.some((_, i) => findListing(toks.slice(i).join(" "), book).full);

/**
 * 一段字裡是不是講了兩款不同的商品：整段沒辦法只用一款解釋，而且切成兩半各自對到不同的上架。
 * 用頓號、逗號、「和」隔開的（「伊布、皮卡丘」）兩個字也算一款；只用空白隔開的，兩半都要對到 3 個字以上——
 * 「吉伊卡哇 吊飾」的「吊飾」可能只是在形容前面那一款。
 */
function several(text, book) {
  if (findListing(text, book).full) return false;
  const parts = [];                              // [{ t：詞, hard：它前面是頓號這種明講「還有一款」的分隔 }]
  text.split(/[、，,／/&＆;；和跟與及]+|還有|以及/).forEach((chunk, ci) => chunk.split(/\s+/).filter(Boolean).forEach((t, wi) => parts.push({ t, hard: ci > 0 && wi === 0 })));
  const join = (xs) => xs.map((x) => x.t).join(" ");
  for (let i = 1; i < Math.min(parts.length, 13); i++) {
    const a = findListing(join(parts.slice(0, i)), book), b = findListing(join(parts.slice(i)), book);
    const need = parts[i].hard ? 0 : 2;
    if (a.hit && b.hit && a.sum > need && b.sum > need && a.hit.listing.id !== b.hit.listing.id) return true;
  }
  return false;
}

/**
 * 把貼上來的留言整理成一列一列。
 * 看得懂的寫法：「小安 +2 美樂蒂吊飾」「阿哲：酷洛米+1」「Amy Chen 美樂蒂 x2」「14:05 小安 +１ 美樂蒂」「小安 +兩個 美樂蒂」「Mia 取消 美樂蒂」「Mia 美樂蒂 取消1個」「Mia 美樂蒂 少1個」「+3 吉伊卡哇」
 * 一行喊兩款（「小安 +1 美樂蒂 +3 酷洛米」）會拆成兩列；拆不開、分不出名字和商品、或看不出是誰要取消的，標出來請小賣家自己看，不會亂記。
 * 回傳 [{ who, key, qty, pick?（留言裡講的顏色、款式）, cancel?, less?（只取消幾個）, listingId?, itemName?, unknown?, why?, noPick?（選商品也救不了，要重寫） }]
 */
export function parsePlusOnes(text) {
  const rows = [];
  const book = bookOf();
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    let line = halfWidth(rawLine.trim()).replace(TIME, "");
    if (!line) continue;
    if (line.length > LINE_MAX) { rows.push({ who: ANON, key: `${line.slice(0, 40)}…`, qty: 0, unknown: true, noPick: true, why: "這一行太長，請分開寫" }); continue; }
    let who = "";
    // 「阿哲：酷洛米+1」冒號前面是名字。時間的冒號（小安 14:05 +1）不算
    const colon = line.match(/^([^:：+＋]{1,16})[:：]\s*(.*)$/);
    if (colon && !hasMark(colon[1]) && !(/\d$/.test(colon[1]) && /^\d/.test(colon[2]))) { who = nameOf(colon[1].trim().split(/\s+/).filter(Boolean)); line = colon[2].trim(); }
    const plain = line.replace(NOT_CANCEL, (m) => " ".repeat(m.length));     // 「不用取消」先塗掉（位置不變），才不會被當成取消
    const marks = marksIn(plain);
    // 只寫了「+」沒寫數字（而且整行沒有別的數量）：當成 1 個
    if (!marks.length) { const bare = plain.match(/[+＋]/); if (bare) marks.push(Object.assign(["+"], { index: bare.index, bare: true })); }
    const cm = cancelsIn(plain)[0];
    const cancel = !!cm;
    // 看不出要幾個（沒寫數量、或寫「2~3個」）：選商品也救不了，要他把數量寫清楚
    if ((!marks.length && !cancel) || /\d\s*[~～到或]\s*\d/.test(plain)) { rows.push({ who: who || ANON, key: line, qty: 0, unknown: true, noPick: true, why: "看不出要幾個" }); continue; }
    // 第一個數量（或「取消」）前面那段，可能是名字、也可能是名字加品名
    const cut = Math.min(marks[0] ? marks[0].index : Infinity, cm ? cm.index : Infinity);
    const lead = plain.slice(0, cut);
    const tail = plain.slice(cut + (marks[0]?.bare && marks[0].index === cut ? 1 : 0));
    // 整行都不能記的（要小賣家自己重寫）：名字盡量認出來，畫面上才知道是誰的留言
    const flag = (why, name) => rows.push({ who: name || who || splitName(lead, productText(tail), book).who || ANON, key: line, qty: 0, unknown: true, noPick: true, why });
    if (marks.some((m) => markQty(m) > 999)) { flag("數量太大，請確認"); continue; }
    if (/各\s*(?:[+＋xX×*]|\d)/.test(plain)) { flag(WHY_MULTI); continue; }          // 「A、B 各+1」：明講不只一款

    if (marks.length > 1) {
      // 一行不只一個數量：每個數量都配得到自己的商品才拆成好幾列；有一段配不到（或同時在喊取消）就整行請小賣家自己看
      const head = plain.slice(0, marks[0].index);
      const segs = marks.map((m, i) => plain.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : plain.length));
      let parts = null;
      if (cancel) { /* 取消又寫了好幾個數量：不猜 */ } else if (productText(segs[segs.length - 1])) {
        // 「+1 品名 +3 品名」：數量在前，最前面那段只能是名字（裡面寫了商品就分不清了）
        const toks = head.split(/\s+/).filter(Boolean);
        if (who ? !toks.length : !mentions(toks, book)) { parts = segs; who = who || nameOf(toks); }
      } else {
        // 「品名+1 品名+3」：數量在後，最前面那段是名字加第一款
        const sp = who ? { who, rest: head } : splitName(head, "", book);
        who = sp.who; parts = [sp.rest, ...segs.slice(0, -1)];
      }
      const keys = (parts || []).map(productText);
      const hits = keys.map((k) => (k && !several(k, book) ? findListing(k, book).hit : null));
      if (!parts || hits.some((h) => !h)) { flag(WHY_MULTI); continue; }
      hits.forEach((h, i) => rows.push({ who: who || ANON, key: keys[i], qty: Math.max(1, markQty(marks[i])), listingId: h.listing.id, itemName: h.item.name, ...pickOf(h.item, keys[i]) }));
      continue;
    }

    let before = lead;
    if (!who) { const sp = splitName(lead, productText(tail), book); who = sp.who; before = sp.rest; }
    const key = productText(`${before} ${tail}`);
    const qty = marks[0] ? Math.max(1, markQty(marks[0])) : 1;
    if (cancel && !who) { flag("不知道是誰要取消"); continue; }           // 不知道是誰喊的取消：不能拿去劃別人的單
    if (key && several(key, book)) { flag(WHY_MULTI); continue; }        // 一個數量配到兩款（「+2 A、B」「小安 A款 B款 2個」）：分不出各要幾個
    // 沒認出名字，第一個詞是某一款商品的字，後面講的卻是另一款（「小八 +1 拉拉熊吊飾」「小熊 針織毛衣 1個」）：
    // 可能是暱稱剛好跟商品同名，也可能是一行兩款。不猜，請他在名字後面加冒號
    if (!who) {
      const toks = lead.split(/\s+/).filter(Boolean);
      const first = toks.length ? findListing(toks[0], book) : null;
      const rest = first && first.ids.length ? findListing(productText(`${toks.slice(1).join(" ")} ${tail}`), book).hit : null;
      if (rest && !first.ids.includes(rest.listing.id)) { flag(WHY_NAME, nameOf([toks[0]])); continue; }
    }
    const f = findListing(key, book);
    const row = { who: who || ANON, key, qty };
    if (cancel) { row.cancel = true; if (marks[0] && !marks[0].bare) row.less = qty; }     // 「取消1個」只少算 1 個；沒寫幾個就是這款整個取消
    if (f.hit) Object.assign(row, { listingId: f.hit.listing.id, itemName: f.hit.item.name }, pickOf(f.hit.item, key));
    else { row.unknown = true; row.why = !key ? "沒寫要哪一個" : f.tie ? "不確定是哪一款" : "找不到這個商品"; }
    rows.push(row);
  }
  return rows;
}

/**
 * 把整理好的喊單記下來，回傳記了幾筆。
 * 每筆都記下當下的售價：之後公式或進貨價變了，已經喊單的客人要付的錢不會跟著變（復原時把原本的 price 帶回來）。
 * 取消只會動「同一個人、同一款」的喊單：寫了數量就少算那幾個，沒寫就整款劃掉；不知道是誰喊的取消，誰的都不動。
 * 喊得比手上的貨多也照記，客人的單不能掉；要再叫幾件由 rollup 算出來。
 */
export function addPlusOnes(rows, now = Date.now()) {
  let n = 0;
  const priceNow = new Map();                  // 這批用到的上架 → 現在的售價
  for (const r of rows || []) {
    if (!r || !r.listingId || priceNow.has(r.listingId)) continue;
    const l = getListing(r.listingId);
    if (l) priceNow.set(l.id, priceOfListing(l).price);
  }
  seller.set((s) => {
    const list = [...keepApart(s.plusOnes, (rows || []).filter((r) => r && r.link && r.qty > 0 && priceNow.has(r.listingId)))];      // 復原放回來的客人留原名，這段時間同名的另一位分開記
    for (const r of rows || []) {
      if (!r || !r.listingId || r.unknown || !priceNow.has(r.listingId)) continue;
      if (r.cancel) {
        if (!r.who || r.who === ANON) continue;
        let less = r.less > 0 ? r.less : Infinity;
        for (let i = list.length - 1; i >= 0 && less > 0; i--) {          // 從最新的喊單開始扣
          const p = list[i];
          if (p.listingId !== r.listingId || p.who !== r.who || p.state === "cancelled") continue;
          if (p.qty <= less) { less -= p.qty; list[i] = { ...p, state: "cancelled" }; }
          else { list[i] = { ...p, qty: p.qty - less }; less = 0; }
        }
        n += 1; continue;
      }
      if (!(r.qty > 0)) continue;
      const price = Number.isFinite(r.price) && r.price >= 0 ? r.price : priceNow.get(r.listingId);
      const link = fixLink(r.link);
      if (link && list.some((p) => p.link?.oid === link.oid)) continue;          // 同一張單不記兩次
      list.push({ id: "P" + uid(), who: r.who, listingId: r.listingId, qty: r.qty, price, ...(r.pick ? { pick: String(r.pick) } : {}), at: link && r.at > 0 ? r.at : now, state: "ok", ...(link ? { link } : {}) });
      n += 1;
    }
    return { ...s, plusOnes: list };
  });
  return n;
}
export const removePlusOne = (id) => seller.set((s) => ({ ...s, plusOnes: s.plusOnes.filter((p) => p.id !== id) }));
/** 客人從連結下的單帶來的那幾格：單號、聯絡方式、取貨方式、備註。格式不對回 null */
function fixLink(x) {
  if (!x || typeof x !== "object" || typeof x.oid !== "string" || !/^M[A-Z2-9]{8}$/.test(x.oid)) return null;
  const t = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  return { oid: x.oid, contact: t(x.contact, 40), how: t(x.how, 20), howId: t(x.howId, 12), fee: whole(x.fee, 0, 9999) || 0, note: t(x.note, 100), name: t(x.name, 80) };
}
/** 客人從連結下的、還算數的單 */
export const linkedRows = () => S().plusOnes.filter((p) => p.link && p.state !== "cancelled");
/** 有的商品這次沒載入成功（女裝、代購）：找不到不代表真的沒了 */
export const halfLoaded = () => !catalogReady() || lineMissing("women") || lineMissing("daigou");
/** 上架的商品有這次沒載入到的：這時候把店面發布出去，客人會以為那幾款下架了 */
export const notLoaded = () => halfLoaded() && S().listings.some((l) => !itemOf(l.itemId));
const noItem = (p) => !itemOf(getListing(p.listingId)?.itemId);
/** 客人從連結下的單，可是找不到那個商品（從商品庫拿掉了，或這次沒載入到）：喊單彙總裡看不到它，要另外列出來，店家才知道要聯絡誰 */
export const strayRows = () => linkedRows().filter(noItem);
/** 把拿掉的喊單放回去（復原用）：這段時間新進來的單留著，不會被蓋掉；剛好同名的另一位，名字分開 */
export const putRows = (rows) => seller.set((s) => { const had = new Set(rows.map((p) => p.id)); return { ...s, plusOnes: [...rows, ...keepApart(s.plusOnes.filter((p) => !had.has(p.id)), rows)] }; });
/**
 * 自己記的喊單整個清掉重來（不算賣掉，還能賣的件數會加回來）。回傳原本的，復原用 putRows 放回去。
 * 留著的：客人從連結下的（那是真的訂單，不是整理錯的留言）；商品這次沒載入到的（畫面上看不到，不能偷偷清掉）
 */
export function clearPlusOnes() {
  const was = S().plusOnes, half = halfLoaded();
  seller.set({ plusOnes: was.filter((p) => p.state !== "cancelled" && (p.link || (half && noItem(p)))) });
  return was;
}
/** 這團結束：喊走的件數記成賣掉了（還能賣幾件才會對），喊單清空。回傳結束前的樣子，復原用 reopenRound 放回去 */
export function closeRound() {
  const { plusOnes, sold, own } = S(), next = { ...sold }, gone = new Map();
  // 商品找不到的單沒有算進這一團（彙總裡看不到）：連結下的留著；商品只是這次沒載入的，自己記的也留著
  const half = halfLoaded(), stays = (p) => p.state !== "cancelled" && noItem(p) && (p.link || half);
  for (const p of plusOnes) {
    const id = p.state === "cancelled" || stays(p) ? "" : getListing(p.listingId)?.itemId;
    if (id) gone.set(id, (gone.get(id) || 0) + p.qty);
  }
  for (const [id, n] of gone) if (!isOwn(id)) next[id] = { qty: soldOf(id) + n, order: orderBook().get(id)?.first || "" };
  seller.set({ plusOnes: plusOnes.filter(stays), sold: next, own: own.map((o) => (gone.has(o.id) && o.stock != null ? { ...o, stock: Math.max(0, o.stock - gone.get(o.id)) } : o)) });
  return { plusOnes, sold, own };
}
export function reopenRound({ plusOnes, sold, own }) { seller.set({ sold, own }); putRows(plusOnes); }

/** 示範留言：照現在上架的商品編幾句（名字都是虛構的）。糖糖媽故意喊得比手上的貨多一點，看得到「還要再叫」 */
export function samplePlusOnes() {
  const v = listingsView({ onlyOn: true });
  if (!v.length) return "";
  const short = (it) => (it.variant ? `${it.series} ${it.variant}` : it.name.split(" · ")[0]).slice(0, 14);
  const a = v[0], b = v[1] || v[0], c = v[2] || v[0];
  return [
    `小安 +2 ${short(a.item)}`,
    `阿哲：${short(b.item)} +1`,
    `Mia +1 ${short(a.item)}`,
    `糖糖媽 +${Math.min(9, Math.max(3, (c.room.left ?? 0) + 1))} ${short(c.item)}`,
    `阿哲：${short(a.item)} +1`,
    `Vivi ${short(b.item)} 2個`,
    `小安 取消 ${short(a.item)}`,
    `小魚 +1`,
    `Ken +1 恐龍造型杯`,
  ].join("\n");
}

/**
 * 喊超過的 over 件，要再向 ZOARÉ 叫幾件。照 ZOARÉ 的規矩：批發湊成訂購單位、女裝每款至少 2 件、數量有限的最多叫到剩下的。
 *   wait 已經下單、等付款確認的（不用再叫一次）｜more 還要再叫幾件｜box 湊好單位後實際要訂幾件｜short 多訂幾件來湊｜lack 叫不到的｜left ZOARÉ 還剩幾件（不限量是 null）
 */
function needOf(item, over, now) {
  if (item.own) return { unit: 1, min: 1, wait: 0, more: 0, box: 0, short: 0, lack: 0, left: null };
  const unit = item.line === "jp" ? unitOf(item) : 1, min = item.line === "women" ? Math.max(1, item.min || WOMEN_MIN) : 1;
  const wait = Math.min(over, orderBook().get(item.id)?.wait || 0), more = over - wait, room = roomOf(item, now);
  const want = Math.min(more, room), box = want > 0 ? Math.min(room, Math.max(min, Math.ceil(want / unit) * unit)) : 0;
  return { unit, min, wait, more, box, short: box - want, lack: more - want, left: Number.isFinite(room) ? room : null };
}

/**
 * 喊單彙總：每個商品喊了幾件、手上的貨夠不夠、不夠的要再向 ZOARÉ 叫幾件；每個客人買了什麼、多少錢。
 * 客人要付的是他喊單當下的售價（記在喊單上）；利潤＝那個售價 − 進貨價。沒填進貨價的（自己的商品）不算進利潤，件數記在 noCost。
 * 只有「不夠的」才要叫貨；自己的商品不會出現在要叫的數量裡。前幾團還欠的（喊單清掉了、貨還沒叫）也會列出來，qty 是 0。
 * 回傳 { byItem: [{ listing, item, qty, room（stockOf）, unit, min, wait, more, box, short, lack, left, price, profit, noCost, picks }], byBuyer, pieces, total 營業額, profit, more 還要叫幾件, toOrder 湊好單位後總共訂幾件, lack 叫不到的, noCost }
 */
export function rollup(now = Date.now()) {
  const live = S().plusOnes.filter((p) => p.state !== "cancelled");
  const byItem = [], buyers = new Map(), sum = { pieces: 0, total: 0, profit: 0, more: 0, toOrder: 0, lack: 0, noCost: 0 };
  for (const l of S().listings) {
    const item = itemOf(l.itemId);
    if (!item) continue;
    const mine = live.filter((p) => p.listingId === l.id), qty = mine.reduce((n, p) => n + p.qty, 0);
    const room = stockOf(item), need = needOf(item, room.over, now);
    if (!qty && !need.more) continue;
    const r = priceOfListing(l);
    const paid = (p) => (Number.isFinite(p.price) ? p.price : r.price);    // 舊的喊單沒記價格，才用現在的售價
    const sales = mine.reduce((n, p) => n + paid(p) * p.qty, 0), gain = r.noCost ? 0 : sales - (r.cost + r.fee) * qty;
    const picks = new Map();
    for (const p of mine) if (p.pick) picks.set(p.pick, (picks.get(p.pick) || 0) + p.qty);
    byItem.push({ listing: l, item, qty, room, ...need, price: r.price, profit: gain, noCost: !!r.noCost, picks: [...picks].map(([name, n]) => ({ name, qty: n })) });
    sum.total += sales; sum.profit += gain; sum.pieces += qty; sum.more += need.more; sum.toOrder += need.box; sum.lack += need.lack; if (r.noCost) sum.noCost += qty;
    for (const p of mine) {
      const b = buyers.get(p.who) || { who: p.who, lines: [], qty: 0, total: 0, links: [] };
      b.lines.push({ name: item.name, pick: p.pick || "", qty: p.qty, price: paid(p), sub: paid(p) * p.qty });
      if (p.link) b.links.push(p.link);
      b.qty += p.qty; b.total += paid(p) * p.qty;
      buyers.set(p.who, b);
    }
  }
  return { byItem, byBuyer: [...buyers.values()].sort((a, b) => b.total - a.total), ...sum };
}

/**
 * 把「還要再叫的」加進 ZOARÉ 購物車（湊成訂購單位，不超過 ZOARÉ 剩下的數量）。手上的貨夠的、自己的商品都不會加。
 * 回傳 { added, skipped, lack }：女裝、代購要自己選顏色款式，會跳過；lack 是 ZOARÉ 沒貨、叫不到的個數
 */
export function rollupToCart(now = Date.now()) {
  let added = 0, skipped = 0, lack = 0;
  for (const r of rollup(now).byItem) {
    if (!r.more) continue;
    if (r.item.line !== "jp") { skipped += 1; continue; }
    lack += r.lack;
    if (r.box <= 0) continue;                    // 一個都叫不到（賣完了），不放進購物車
    // 以購物車實際放進去的數量為準：ZOARÉ 這段時間又被買走一些的話，放不滿的也算叫不到
    const got = cartSet(r.item.id, Math.max(cartQty(r.item.id), r.box));
    lack += Math.max(0, r.box - got);
    if (got > 0) added += 1;
  }
  return { added, skipped, lack };
}

/** 商城的數字：上架幾款、真的在賣幾款、暫停幾款、喊單幾件、預估利潤、還要再叫幾件。商品已經不在商品庫的上架不算（畫面上也看不到它） */
export function stats() {
  const r = rollup(), mine = S().listings.filter((l) => itemOf(l.itemId)), paused = mine.filter(pausedOf);
  return { listed: mine.length, on: mine.filter((l) => l.on && !paused.includes(l)).length, paused: paused.length, pieces: r.pieces, sales: r.total, profit: r.profit, buyers: r.byBuyer.length, more: r.more };
}

/* ---------- 示範商城 ---------- */

// 店名、LINE ID、商品都是虛構的
const DEMO_OWN = [
  { id: "own-demo-1", name: "手縫毛線小熊", price: 480, cost: 210, stock: 6, kind: "now", from: "tw", shipText: "3 天內", desc: "一隻一隻手工縫的\n附小卡片和包裝袋，送禮剛剛好", cat: "絨毛娃娃", colors: ["奶茶", "雪白"], size: { w: 8, d: 6, h: 12 }, material: "毛線、棉花" },
  { id: "own-demo-2", name: "緞面蝴蝶結髮圈", price: 120, stock: 20, kind: "now", from: "tw", shipText: "3 天內", desc: "綁久了也不咬頭髮", cat: "飾品", colors: ["奶油", "莓果", "黑"], size: { w: 11, h: 9 }, material: "緞面" },
];
const DEMO_LOOK = { ...withPreset(DEFAULT_LOOK, "select"), word: "plus", sections: DEFAULT_LOOK.sections.map((s) => ({ ...s, on: true })), notice: "週日晚上結單，平日晚上 8 點後回訊息。",
  about: "我是小美，喜歡收集可愛的小東西。\n挑自己也想帶回家的，每週開一次團。" };

/** 示範商城：直接開一家有商品、有喊單、裝潢好的店。商品都是示範訂單裡真的付過款的，再加兩件自己的。只有 VIP 能開店，所以示範的人也先變成 VIP */
export function seedSeller(now = Date.now()) {
  if (!catalogReady() || (S().store.open && S().listings.length)) return false;
  seedSession(now);
  if (!canMall(now)) setTier("vip", now);
  if (!S().store.open) setupStore({ name: "小美選物", lineId: "@demo-shop", intro: "日本正版小物＋手作小熊，每週開團。", look: DEMO_LOOK });
  const [bear, ribbon] = S().own.length ? [] : DEMO_OWN.map((o, i) => saveOwn(o, now - i).id);
  const have = (it) => orderBook().get(it.id).paid;
  const goods = readyItems().sort((a, b) => have(b) - have(a)), jp = goods.filter((it) => it.line === "jp");
  // 前三款排好：小熊還有貨、第二款剛好賣完、第三款一次要叫一整組而且喊超過，打開就看得到三種樣子
  const set = jp.find((it) => it.unit > 1 && have(it) < 9), few = jp.find((it) => it !== set && have(it) === 3);
  // 批發五款裡放一款廠商有給尺寸的，女裝挑有尺寸表的：打開上架頁、店面就看得到尺寸
  const withSize = jp.find((it) => it !== set && it !== few && sizeOf(it)), plain = jp.filter((it) => it !== set && it !== few && it !== withSize).slice(0, withSize ? 4 : 5);
  const rest = [...plain.slice(0, 1), ...(withSize ? [withSize] : []), ...plain.slice(1), ...goods.filter((it) => it.line === "women").sort((a, b) => !!chartOf(b) - !!chartOf(a)).slice(0, 1)];
  listMany([...rest.map((it) => it.id), ribbon, set?.id, few?.id, bear].filter(Boolean), now);
  // 主打：第一款會當店面的封面，挑去了背、瘦高的（掛在店名前面最好看）
  const cuts = rest.filter((it) => CUTS[it.id]), star = cuts.find((it) => CUTS[it.id][0] < CUTS[it.id][1] * 0.8) || cuts[0];
  if (bear) setLook({ featured: [star?.id, cuts.find((it) => it !== star)?.id, bear, rest.at(-1)?.id].filter(Boolean) });
  setDeadline("週日 23:59");
  addPlusOnes(parsePlusOnes(samplePlusOnes()), now);
  return true;
}
