// ZOARÉ app — 我的商城（小賣家自己的商城）
// 小賣家從 ZOARÉ 的商品庫點一下就上架，售價照他自己的公式算（貨源決定加價、平台把手續費補回去）。
// 示範版：資料存在這台裝置。

import { createStore } from "../core/store.js";
import { getItem, listItems } from "./catalog.js";
import { priceOf, dgCost, unitOf } from "./rules.js";
import { session, cartSet, cartQty } from "./session.js";
import { applyFormula, profitAt, sourceOf, DEFAULT_FORMULAS, DEFAULT_PLATFORMS, DEFAULT_SOURCES } from "./formula.js";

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
  listings: [],                                // [{ id, itemId, formulaId, priceOverride?, platforms: [id], on, at }]
  plusOnes: [],                                // [{ id, who, listingId, qty, at, state: "ok" | "cancelled" }]
  deadlineText: "",                            // 這次開團的結單日（寫在文案裡）
};

export const seller = createStore("seller", INITIAL, { version: 3 });
const S = () => seller.get();
const uid = () => Math.random().toString(36).slice(2, 9);

/* ---------- 商城本身 ---------- */

/** 開店：取店名（必填）、LINE ID、選公式和平台 */
export function setupStore({ name, lineId = "", intro = "", presetId, platformIds } = {}) {
  const n = String(name || "").trim();
  if (!n) throw new Error("先幫你的商城取個名字");
  seller.set((s) => ({
    ...s,
    store: { name: n.slice(0, 20), lineId: String(lineId).trim().slice(0, 30), intro: String(intro).trim().slice(0, 80), open: true },
    sources: presetId ? s.sources.map((x) => (x.id === "jp-now" || x.id === "kr" || x.id === "cn" ? { ...x, formulaId: presetId } : x)) : s.sources,
    platforms: platformIds ? s.platforms.map((p) => ({ ...p, on: platformIds.includes(p.id) })) : s.platforms,
  }));
  return S().store;
}
export const updateStore = (patch) => seller.set((s) => ({ ...s, store: { ...s.store, ...patch } }));
export const setDeadline = (text) => seller.set({ deadlineText: String(text || "").slice(0, 20) });
export const setPickup = (id, patch) => seller.set((s) => ({ ...s, pickups: s.pickups.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
export const resetSeller = () => seller.reset();

/* ---------- 進貨價、公式 ---------- */

/** 小賣家的進貨價＝他向 ZOARÉ 買的價格（照他現在的會員等級） */
export function costOf(item) {
  if (!item || item.quote) return 0;
  if (item.line === "daigou") return dgCost(item, item.dg?.variants?.[0]?.id, "buy", 1).total;
  return priceOf(item, session.get().user.tier);
}

/** 這個商品可以上架嗎；不行的話給一句原因 */
export function canList(item) {
  if (!item) return { ok: false, why: "找不到商品" };
  if (item.quote) return { ok: false, why: "這款要私訊報價，確定進貨價後才能上架" };
  if (item.line === "daigou" && item.dg?.mode === "self") return { ok: false, why: "這款要客人自己在官網買，不能代上架" };
  if (item.clr && item.left != null && item.left <= 0) return { ok: false, why: "賣完了" };
  return { ok: true };
}

export const getFormula = (id) => S().formulas.find((f) => f.id === id) || S().formulas[0];
export const getPlatform = (id) => S().platforms.find((p) => p.id === id);
export const platformsOn = () => S().platforms.filter((p) => p.on);
/** 這個商品照貨源會套哪一個公式 */
export function formulaFor(item) {
  const src = S().sources.find((x) => x.id === sourceOf(item));
  return getFormula(src?.formulaId);
}

/** 還沒上架也能先試算：這個商品套公式後賣多少、賺多少 */
export function preview(item, { formulaId, platformId } = {}) {
  const f = formulaId ? getFormula(formulaId) : formulaFor(item);
  return { formula: f, ...applyFormula(f, { cost: costOf(item), platform: platformId ? getPlatform(platformId) : undefined }) };
}

export function saveFormula(f) {
  const name = String(f?.name || "").trim();
  if (!name) throw new Error("幫這個公式取個名字");
  const value = Number(f.value);
  if (!["times", "plus", "margin"].includes(f.mode)) throw new Error("選一種算法");
  if (!(value > 0)) throw new Error("數字要大於 0");
  if (f.mode === "times" && value < 1) throw new Error("倍率小於 1 會賠錢，至少要 1");
  if (f.mode === "margin" && value >= 90) throw new Error("利潤最多填到 89%");
  const clean = { id: f.id || "f-" + uid(), name: name.slice(0, 12), mode: f.mode, value, round: ["up10", "end9", "end90", "none"].includes(f.round) ? f.round : "none" };
  if (Number(f.minProfit) > 0) clean.minProfit = Number(f.minProfit);
  seller.set((s) => ({ ...s, formulas: s.formulas.some((x) => x.id === clean.id) ? s.formulas.map((x) => (x.id === clean.id ? clean : x)) : [...s.formulas, clean] }));
  return clean;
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
  if (p.feePct != null) p.feePct = Math.min(60, Math.max(0, Number(p.feePct) || 0));
  if (p.feeFix != null) p.feeFix = Math.min(500, Math.max(0, Number(p.feeFix) || 0));
  seller.set((s) => ({ ...s, platforms: s.platforms.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
}

/* ---------- 上架 ---------- */

export const getListing = (id) => S().listings.find((l) => l.id === id);
export const listingOf = (itemId) => S().listings.find((l) => l.itemId === itemId);
export const isListed = (itemId) => !!listingOf(itemId)?.on;

/** 一鍵上架：照貨源找公式、算好各平台售價。已經上過的就重新打開 */
export function listOne(itemId, { formulaId } = {}, now = Date.now()) {
  const item = getItem(itemId);
  const can = canList(item);
  if (!can.ok) throw new Error(can.why);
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
/** 復原下架（把整筆放回去） */
export const restoreListing = (listing) => { if (listing && !getListing(listing.id)) seller.set((s) => ({ ...s, listings: [listing, ...s.listings] })); };
export const toggleListing = (id) => seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, on: !l.on } : l)) }));
/** 自己改價；傳 null 就回到照公式算 */
export function setPrice(id, price) {
  seller.set((s) => ({ ...s, listings: s.listings.map((l) => {
    if (l.id !== id) return l;
    const { priceOverride, ...rest } = l;
    return price == null || !(Number(price) > 0) ? rest : { ...rest, priceOverride: Math.round(Number(price)) };
  }) }));
}
export const setListingFormula = (id, formulaId) => seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, formulaId } : l)) }));
export const setListingPlatforms = (id, platforms) => seller.set((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, platforms: [...platforms] } : l)) }));

/** 這筆上架在某個平台（不給就是不經平台）賣多少、手續費、實拿利潤 */
export function priceOfListing(listing, platformId) {
  const item = getItem(listing?.itemId);
  if (!item) return { price: 0, cost: 0, fee: 0, profit: 0, margin: 0, steps: [] };
  const platform = platformId ? getPlatform(platformId) : undefined;
  const cost = costOf(item);
  if (listing.priceOverride) return profitAt(listing.priceOverride, { cost, platform });
  return applyFormula(getFormula(listing.formulaId), { cost, platform });
}

/** 上架清單（補上商品、售價、利潤），新的在前面 */
export function listingsView({ onlyOn = false } = {}) {
  return S().listings.filter((l) => !onlyOn || l.on).map((l) => {
    const item = getItem(l.itemId);
    return item ? { listing: l, item, ...priceOfListing(l), plus: plusQty(l.id) } : null;
  }).filter(Boolean);
}

/* ---------- 喊單（+1） ---------- */

const plusQty = (listingId) => S().plusOnes.filter((p) => p.listingId === listingId && p.state !== "cancelled").reduce((n, p) => n + p.qty, 0);

const squash = (s) => String(s || "").toLowerCase().replace(/[\s・·、，,。.!！~～\-—_()（）「」『』【】:：+＋]/g, "");

/** 最長的共同連續字數（用來猜留言在講哪個商品） */
function overlap(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k += 1;
      if (k > best) best = k;
    }
  }
  return best;
}

/** 猜這句話講的是哪一筆上架 */
function matchListing(key) {
  const views = listingsView({ onlyOn: true });
  const k = squash(key);
  if (!k) return views.length === 1 ? views[0] : null;
  let best = null, score = 0, tie = false;
  for (const v of views) {
    const sc = Math.max(overlap(k, squash(v.item.name)), v.item.variant ? overlap(k, squash(v.item.variant)) + 1 : 0);
    if (sc > score) { best = v; score = sc; tie = false; } else if (sc === score && sc > 0) tie = true;
  }
  return score >= 2 && !tie ? best : null;
}

/**
 * 把貼上來的留言整理成一列一列。
 * 看得懂的寫法：「小安 +2 美樂蒂吊飾」「阿哲：酷洛米+1」「Mia 取消 美樂蒂」「+3 吉伊卡哇」
 * 回傳 [{ who, key, qty, cancel?, listingId?, itemName?, unknown? }]
 */
export function parsePlusOnes(text) {
  const rows = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    let who = "";
    const colon = line.match(/^([^:：+＋]{1,16})[:：]\s*(.*)$/);
    if (colon) { who = colon[1].trim(); line = colon[2].trim(); }
    else {
      const first = line.match(/^([^\s+＋\d][^\s+＋]{0,15})\s+(.*)$/);
      if (first && /[+＋]\s*\d|取消|\d\s*(個|件|組|盒|隻)/.test(first[2])) { who = first[1].trim(); line = first[2].trim(); }
    }
    const cancel = /取消|不要了|退單/.test(line);
    const m = line.match(/[+＋]\s*(\d{1,3})/) || line.match(/(\d{1,3})\s*(個|件|組|盒|隻)/) || line.match(/[xX×＊*]\s*(\d{1,3})/);
    const qty = m ? Math.max(1, parseInt(m[1], 10)) : 1;
    if (!m && !cancel && !/[+＋]/.test(line)) { rows.push({ who: who || "（沒寫名字）", key: line, qty: 0, unknown: true, why: "看不出要幾個" }); continue; }
    const key = line.replace(/[+＋]\s*\d{0,3}/g, " ").replace(/\d{1,3}\s*(個|件|組|盒|隻)/g, " ").replace(/[xX×＊*]\s*\d{1,3}/g, " ").replace(/取消|不要了|退單|我要|謝謝|感謝|麻煩/g, " ").trim();
    const hit = matchListing(key);
    const row = { who: who || "（沒寫名字）", key, qty };
    if (cancel) row.cancel = true;
    if (hit) { row.listingId = hit.listing.id; row.itemName = hit.item.name; } else { row.unknown = true; row.why = key ? "找不到這個商品" : "沒寫要哪一個"; }
    rows.push(row);
  }
  return rows;
}

/** 把整理好的喊單記下來（取消的會把同一個人同一個商品的喊單劃掉）。回傳記了幾筆 */
export function addPlusOnes(rows, now = Date.now()) {
  let n = 0;
  seller.set((s) => {
    let list = [...s.plusOnes];
    for (const r of rows || []) {
      if (!r.listingId || r.unknown) continue;
      if (r.cancel) { list = list.map((p) => (p.listingId === r.listingId && p.who === r.who ? { ...p, state: "cancelled" } : p)); n += 1; continue; }
      if (!(r.qty > 0)) continue;
      list.push({ id: "P" + uid(), who: r.who, listingId: r.listingId, qty: r.qty, at: now, state: "ok" });
      n += 1;
    }
    return { ...s, plusOnes: list };
  });
  return n;
}
export const removePlusOne = (id) => seller.set((s) => ({ ...s, plusOnes: s.plusOnes.filter((p) => p.id !== id) }));
export const clearPlusOnes = () => seller.set({ plusOnes: [] });

/** 示範留言：照現在上架的商品編幾句（名字都是虛構的） */
export function samplePlusOnes() {
  const v = listingsView({ onlyOn: true });
  if (!v.length) return "";
  const short = (it) => (it.variant ? `${it.series} ${it.variant}` : it.name.split(" · ")[0]).slice(0, 14);
  const a = v[0], b = v[1] || v[0], c = v[2] || v[0];
  return [
    `小安 +2 ${short(a.item)}`,
    `阿哲：${short(b.item)} +1`,
    `Mia +1 ${short(a.item)}`,
    `糖糖媽 +3 ${short(c.item)}`,
    `阿哲：${short(a.item)} +1`,
    `Vivi ${short(b.item)} 2個`,
    `小安 取消 ${short(a.item)}`,
    `小魚 +1`,
    `Ken +1 恐龍造型杯`,
  ].join("\n");
}

/**
 * 喊單彙總：每個商品總共幾個、還差幾個湊滿一個訂購單位、要向 ZOARÉ 訂幾個；每個客人買了什麼、多少錢。
 * 回傳 { byItem, byBuyer, pieces, total（營業額）, profit（預估利潤）, toOrder（要向 ZOARÉ 訂的總數） }
 */
export function rollup() {
  const live = S().plusOnes.filter((p) => p.state !== "cancelled");
  const byItem = [], buyers = new Map();
  let total = 0, profit = 0, pieces = 0, toOrder = 0;
  for (const l of S().listings) {
    const mine = live.filter((p) => p.listingId === l.id);
    const qty = mine.reduce((n, p) => n + p.qty, 0);
    if (!qty) continue;
    const item = getItem(l.itemId);
    if (!item) continue;
    const r = priceOfListing(l);
    const unit = item.line === "jp" ? unitOf(item) : 1;
    const box = Math.ceil(qty / unit) * unit;
    byItem.push({ listing: l, item, qty, unit, short: box - qty, box, price: r.price, profit: r.profit * qty });
    total += r.price * qty; profit += r.profit * qty; pieces += qty; toOrder += box;
    for (const p of mine) {
      const b = buyers.get(p.who) || { who: p.who, lines: [], qty: 0, total: 0 };
      b.lines.push({ name: item.name, qty: p.qty, price: r.price, sub: r.price * p.qty });
      b.qty += p.qty; b.total += r.price * p.qty;
      buyers.set(p.who, b);
    }
  }
  return { byItem, byBuyer: [...buyers.values()].sort((a, b) => b.total - a.total), pieces, total, profit, toOrder };
}

/** 把要訂的數量加進 ZOARÉ 購物車（湊成訂購單位）。回傳 { added, skipped }：女裝、代購要自己選顏色款式，會跳過 */
export function rollupToCart() {
  let added = 0, skipped = 0;
  for (const r of rollup().byItem) {
    if (r.item.line !== "jp") { skipped += 1; continue; }
    cartSet(r.item.id, Math.max(cartQty(r.item.id), r.box));
    added += 1;
  }
  return { added, skipped };
}

/** 商城的數字：上架幾款、喊單幾件、預估利潤 */
export function stats() {
  const r = rollup();
  return { listed: S().listings.length, on: S().listings.filter((l) => l.on).length, pieces: r.pieces, sales: r.total, profit: r.profit, buyers: r.byBuyer.length };
}

/** 示範商城：直接開一家有商品、有喊單的店（名字和 LINE ID 都是虛構的） */
export function seedSeller(now = Date.now()) {
  if (S().store.open && S().listings.length) return false;
  const picks = listItems({ line: "jp", sort: "hot" }).filter((it) => !it.clr && it.unit <= 6 && canList(it).ok).slice(0, 6);
  if (!picks.length) return false;
  if (!S().store.open) setupStore({ name: "小美選物", lineId: "@demo-shop", intro: "日本、韓國正版小物團購，每週開團。" });
  listMany(picks.map((it) => it.id), now);
  setDeadline("週日 23:59");
  addPlusOnes(parsePlusOnes(samplePlusOnes()), now);
  return true;
}
