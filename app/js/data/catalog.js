// ZOARÉ app — 商品資料
// 讀 data/catalog.json（只有客人可以看的欄位），提供查商品、分類、湊單組的函式。
// 示範資料裡的時間是「相對時間」（幾天前上架、幾小時後結單、幾天後出貨），載入時換算成真正的時間，所以什麼時候打開倒數都是活的。

import { bandOf } from "./size.js";

const DAY = 86400000;
const HOUR = 3600000;

let cat = null;          // 載入後的整份資料
let byId = new Map();
let pools = new Map();
let loading = null;

/** 時間 → 「1 月下旬」（預購的出貨時間用） */
export function monthPart(t) {
  const d = new Date(t);
  const day = d.getDate();
  return `${d.getMonth() + 1} 月${day <= 10 ? "上旬" : day <= 20 ? "中旬" : "下旬"}`;
}

function install(data, now = Date.now()) {
  const items = (data.items || []).map((it) => {
    const x = { ...it, added: now - (it.addedAgo || 0) * DAY };
    if (it.closeIn != null) x.deadline = now + it.closeIn * HOUR;
    if (it.shipIn != null) { x.shipAt = now + it.shipIn * DAY; x.shipText = monthPart(x.shipAt); }
    if (it.dg) {
      x.dg = { ...it.dg };
      if (it.dg.openIn != null) x.dg.openAt = now + it.dg.openIn * HOUR;
      if (it.dg.closeIn != null) x.dg.closeAt = now + it.dg.closeIn * HOUR;
    }
    return x;
  });
  cat = { version: data.version || 1, built: data.built || "", items, pools: data.pools || [], cats: data.cats || [] };
  byId = new Map(items.map((it) => [it.id, it]));
  pools = new Map(cat.pools.map((p) => [p.id, p]));
  return cat;
}

/** 載入商品。瀏覽器裡不用傳參數（會去抓 data/catalog.json，只抓一次）；測試時直接把資料傳進來。 */
export async function loadCatalog(data, now) {
  if (data) return install(data, now);
  if (cat) return cat;
  if (!loading) {
    loading = fetch("data/catalog.json")
      .then((r) => { if (!r.ok) throw new Error("商品資料載入失敗"); return r.json(); })
      .then((d) => install(d))
      .catch((err) => { loading = null; throw err; });
  }
  return loading;
}

/** 商品載入了沒 */
export const catalogReady = () => !!cat;

export const getItem = (id) => byId.get(id);
export const getPool = (id) => pools.get(id);
export const listPools = () => (cat ? cat.pools : []);

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

const SORTS = {
  hot: (a, b) => (a.hot || 999) - (b.hot || 999) || b.added - a.added,
  new: (a, b) => b.added - a.added || (a.hot || 999) - (b.hot || 999),
  "price-asc": (a, b) => (a.g || Infinity) - (b.g || Infinity),
  "price-desc": (a, b) => (b.g || 0) - (a.g || 0),
  closing: (a, b) => (a.deadline || Infinity) - (b.deadline || Infinity),
};

/**
 * 找商品。條件都可以不給。
 * listItems({ line: "jp", cat: "sanrio", stock: "now", q: "美樂蒂", sort: "new", limit: 20 })
 */
export function listItems({ line, cat: catId, series, type, origin, stock, band, size, q, clr, sort = "hot", limit } = {}) {
  if (!cat) return [];
  const needle = norm(q);
  const catNames = new Map(cat.cats.map((c) => [c.id, c.name]));
  let out = cat.items.filter((it) => {
    if (line && it.line !== line) return false;
    if (catId && !(it.cats || [it.cat]).includes(catId)) return false;
    if (series && it.series !== series) return false;
    if (type && it.type !== type) return false;
    if (origin && it.origin !== origin) return false;
    if (stock && it.stock !== stock) return false;
    if (band && bandOf(it) !== band) return false;                      // 東西多大（廠商沒給尺寸的不會出現）
    if (size && !(it.sizes || []).includes(size)) return false;         // 衣服有沒有這個尺寸
    if (clr != null && !!it.clr !== !!clr) return false;
    if (needle) {
      const hay = norm([it.name, it.series, it.type, it.variant, ...(it.cats || [it.cat]).map((c) => catNames.get(c))].join(" "));
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  out = out.sort(SORTS[sort] || SORTS.hot);
  return limit ? out.slice(0, limit) : out;
}

/** 這條線（批發／女裝／代購）的分類 */
export const catsOf = (line) => (cat ? cat.cats.filter((c) => !line || c.line === line) : []);

/** 這條線有哪些角色／系列（照商品數排） */
export function seriesOf(line) {
  const m = new Map();
  for (const it of listItems({ line })) {
    if (!it.series) continue;
    const s = m.get(it.series) || { name: it.series, count: 0, img: it.img };
    s.count += 1;
    m.set(it.series, s);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

/** 同款的其他顏色／角色（含自己）；沒有同款就只回自己 */
export function familyOf(item) {
  if (!item) return [];
  if (!item.fam || !cat) return [item];
  const fam = cat.items.filter((it) => it.fam === item.fam);
  return fam.length ? fam : [item];
}

export const hotItems = (line, n = 10) => listItems({ line, sort: "hot" }).filter((it) => !it.clr).slice(0, n);
export const freshItems = (line, n = 10) => listItems({ line, sort: "new" }).filter((it) => !it.clr).slice(0, n);
export const clearance = () => listItems({ clr: true, sort: "price-asc" });

/** 快結單的商品（還沒過期的，最快到期的排前面） */
export function closingSoon(n = 10, now = Date.now()) {
  if (!cat) return [];
  return cat.items.filter((it) => it.deadline && it.deadline > now).sort(SORTS.closing).slice(0, n);
}
