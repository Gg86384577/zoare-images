// ZOARÉ app — 商品資料
// 提供查商品、分類、湊單組的函式。資料只有客人可以看的欄位，來源有兩種：
//   示範：data/catalog.json。裡面的時間是「相對時間」（幾天前上架、幾小時後結單、幾天後出貨），載入時換算成真正的時間，所以什麼時候打開倒數都是活的。
//   正式：useSource(…) 接上伺服器（js/live/），時間本來就是真的；有 2 萬多款，所以查過的順序、搜尋用的字都記著，不重算。

import { bandOf } from "./size.js";
import { createStore } from "../core/store.js";

const DAY = 86400000;
const HOUR = 3600000;

let cat = null;          // 載入後的整份資料
let byId = new Map();
let pools = new Map();
let fams = null;         // 同款 → 那幾個商品（第一次用到才整理）
let order = {};          // 每一種排法排好的順序（第一次用到才排）
let byPool = null;       // 湊單組 → 裡面的商品（第一次用到才整理）
let words = new WeakMap();   // 每個商品搜尋時要比對的字
let loading = null;
let loadedAt = 0;        // 什麼時候載入的（正式版放太久會重新拿）
let source = () => fetch("data/catalog.json").then((r) => { if (!r.ok) throw new Error("商品資料載入失敗"); return r.json(); });

/** 換資料來源（正式版用）：fn() 要回傳整份商品資料 */
export const useSource = (fn) => { source = fn; demo = false; };

/** 示範的時間從第一次打開算起，重新整理不會從頭倒數；過了四個半小時（最快結單的快到了）才換新的一輪 */
let demo = true;
const round = createStore("round", { at: 0 });
function demoStart(now = Date.now()) {
  const { at } = round.get();
  if (at <= now && now - at < 4.5 * HOUR) return at;
  round.set({ at: now });
  return now;
}

/** 時間 → 「1 月下旬」（預購的出貨時間用） */
export function monthPart(t) {
  const d = new Date(t);
  const day = d.getDate();
  return `${d.getMonth() + 1} 月${day <= 10 ? "上旬" : day <= 20 ? "中旬" : "下旬"}`;
}

function install(data, now = Date.now()) {
  // 正式的商品（live/goods.js 剛做好的）時間本來就是真的，也沒有別人在用，直接放進來，不用兩萬多個再抄一次
  const items = data.built === "live" ? data.items : (data.items || []).map((it) => {
    const x = { ...it, added: it.added ?? now - (it.addedAgo || 0) * DAY };
    if (it.closeIn != null) x.deadline = now + it.closeIn * HOUR;
    if (it.shipIn != null) { x.shipAt = now + it.shipIn * DAY; x.shipText = monthPart(x.shipAt); }
    if (it.dg) {
      x.dg = { ...it.dg };
      if (it.dg.openIn != null) x.dg.openAt = now + it.dg.openIn * HOUR;
      if (it.dg.closeIn != null) x.dg.closeAt = now + it.dg.closeIn * HOUR;
    }
    return x;
  });
  cat = { version: data.version || 1, built: data.built || "", fold: !!data.fold, missed: data.missed || [], items, pools: data.pools || [], cats: data.cats || [] };
  byId = new Map(items.map((it) => [it.id, it]));
  pools = new Map(cat.pools.map((p) => [p.id, p]));
  fams = null; order = {}; byPool = null; words = new WeakMap();
  loadedAt = now;
  return cat;
}

/** 載入商品。瀏覽器裡不用傳參數（會去抓 data/catalog.json，只抓一次）；測試時直接把資料傳進來。 */
export async function loadCatalog(data, now) {
  if (data) return install(data, now);
  if (cat) return cat;
  if (!loading) {
    loading = source().then((d) => install(d, demo ? demoStart() : undefined)).catch((err) => { loading = null; throw err; });
  }
  return loading;
}

/** 重新拿一次商品（正式版放著一陣子再回來時用）。拿不到就繼續用手上這一份 */
export const reloadCatalog = () => source().then((d) => install(d)).catch(() => cat);
/** 商品是多久以前拿的（毫秒）；還沒載入是 Infinity */
export const catalogAge = (now = Date.now()) => (cat ? now - loadedAt : Infinity);

/** 商品載入了沒 */
export const catalogReady = () => !!cat;
/** 這條線的商品這次沒有載入成功（women、daigou）：不是沒有商品，是還沒拿到 */
export const lineMissing = (line) => !!cat?.missed.includes(line);

/** 換上最新的湊單進度：{ 湊單組: 百分比 }，沒列到的就是還沒有人付款（0%） */
export function setPools(pct) {
  for (const p of pools.values()) { p.pct = Math.min(100, Math.max(0, Math.round(pct?.[p.id] || 0))); p.state = p.pct >= 100 ? "full" : "open"; }
}
/** 換上跳樓大拍賣剩幾個：{ 商品代號: 幾個 } */
export function setLeft(left) { for (const it of cat?.items || []) if (it.clr && left?.[it.id] != null) it.left = Math.max(0, left[it.id]); }

export const getItem = (id) => byId.get(id);
export const getPool = (id) => pools.get(id);
export const listPools = () => (cat ? cat.pools : []);

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
/** 這個商品找得到的字：品名、角色、類型、哪一款、分類 */
function wordsOf(it) {
  let w = words.get(it);
  if (w == null) words.set(it, (w = norm([it.name, it.series, it.type, it.variant, ...(it.cats || [it.cat]).map((c) => cat.cats.find((x) => x.id === c)?.name)].join(" "))));
  return w;
}
/** 沒打空格也找得到：「吉伊卡哇相框」＝有「吉伊卡哇」也有「相框」 */
function hit(hay, w) {
  if (hay.includes(w)) return true;
  for (let i = 2; w.length >= 4 && i <= w.length - 2; i++) if (hay.includes(w.slice(0, i)) && hit(hay, w.slice(i))) return true;
  return false;
}

/** 什麼時候結單；沒有寫的、已經過了的排最後 */
const endOf = (it, now) => { const t = it.deadline || it.dg?.closeAt || 0; return t > now ? t : Number.MAX_SAFE_INTEGER; };
const SORTS = {
  hot: (a, b) => (a.hot || 999) - (b.hot || 999) || b.added - a.added,
  new: (a, b) => b.added - a.added || (a.hot || 999) - (b.hot || 999),
  "price-asc": (a, b) => (a.g || Infinity) - (b.g || Infinity),
  "price-desc": (a, b) => (b.g || 0) - (a.g || 0),
  closing: null,                      // 看現在幾點，下面 byEnd 排
};
/** 快結單的排前面。先把每一個的時間算好再排，不要每比一次看一次現在幾點 */
function byEnd(list, now = Date.now()) { return list.map((it) => [endOf(it, now), it]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); }

const sorted = (how) => { if (!order[how]) { const list = cat.items.filter((it) => !it.hid); order[how] = how === "closing" ? byEnd(list) : list.sort(SORTS[how] || SORTS.hot); } return order[how]; };

/** 同款不同角色、不同顏色的只留最前面那一個（商品很多的正式版才收；示範的商品少，一個一個放） */
function foldFams(list) {
  if (!cat?.fold) return list;
  const seen = new Set();
  return list.filter((it) => !it.famKey || (!seen.has(it.famKey) && seen.add(it.famKey)));
}

/**
 * 找商品。條件都可以不給。
 * listItems({ line: "jp", cat: "sanrio", stock: "now", q: "美樂蒂", sort: "new", limit: 20 })
 * pool：同一個湊單組的（少量叫貨的組也可以）。
 * keep(item)：其他的條件（逛逛的顏色、價格），在收同款之前就先看，才不會漏掉另一個顏色有的。
 * q 可以打好幾個詞，用空格隔開，每個詞都要有。fold: true 同款的收成一個（familyOf 拿得到其他款）。
 */
export function listItems({ line, cat: catId, series, type, origin, stock, band, size, pool, q, clr, keep, sort = "hot", limit, fold = false } = {}) {
  if (!cat) return [];
  const needles = String(q || "").trim().split(/\s+/).map(norm).filter(Boolean);
  let out = sorted(sort in SORTS ? sort : "hot").filter((it) => {
    if (line && it.line !== line) return false;
    if (catId && !(it.cats || [it.cat]).includes(catId)) return false;
    if (series && it.series !== series) return false;
    if (type && it.type !== type) return false;
    if (origin && it.origin !== origin) return false;
    if (stock && it.stock !== stock) return false;
    if (band && bandOf(it) !== band) return false;                      // 東西多大（廠商沒給尺寸的不會出現）
    if (size && !(it.sizes || []).includes(size)) return false;         // 衣服有沒有這個尺寸
    if (clr != null && !!it.clr !== !!clr) return false;
    if (pool && it.pool !== pool && it.small?.pool !== pool) return false;
    if (keep && !keep(it)) return false;
    return !needles.length || needles.every((w) => hit(wordsOf(it), w));
  });
  if (fold) out = foldFams(out);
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
  if (!fams) {
    fams = new Map();
    for (const it of cat.items) if (it.fam && !it.hid) { const k = it.famKey || it.fam; if (!fams.has(k)) fams.set(k, []); fams.get(k).push(it); }
    for (const list of fams.values()) if (list[0].famKey) list.sort((a, b) => a.famAt - b.famAt);
  }
  const fam = fams.get(item.famKey || item.fam);
  return fam?.length ? fam : [item];
}

/** 同款有幾個（只有收成一張卡的時候才算；示範的商品一個一個放，都是 1） */
export const famCount = (item) => (cat?.fold && item?.famKey ? familyOf(item).length : 1);

/** 這個湊單組裡有哪些商品（整箱叫貨的組，或某一款的少量叫貨）；熱賣的排前面，同款的只留一個 */
export function itemsOfPool(id) {
  if (!cat) return [];
  if (!byPool) {
    byPool = new Map();
    for (const it of sorted("hot")) for (const p of [it.pool, it.small?.pool]) if (p) { if (!byPool.has(p)) byPool.set(p, []); byPool.get(p).push(it); }
  }
  return foldFams(byPool.get(id) || []);
}

export const hotItems = (line, n = 10) => listItems({ line, sort: "hot", clr: false, fold: true, limit: n });
export const freshItems = (line, n = 10) => listItems({ line, sort: "new", clr: false, fold: true, limit: n });
export const clearance = () => listItems({ clr: true, sort: "price-asc" });

/** 快結單的商品（還沒過期的，最快到期的排前面） */
export function closingSoon(n = 10, now = Date.now()) {
  if (!cat) return [];
  return foldFams(cat.items.filter((it) => !it.hid && it.deadline > now).sort((a, b) => a.deadline - b.deadline)).slice(0, n);      // 有寫結單的沒幾個，先挑再排
}
