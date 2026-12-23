// ZOARÉ app — 我的商城（小賣家自己的商城）
// 小賣家從 ZOARÉ 的商品庫點一下就上架，售價照他自己的公式算（貨源決定加價、平台把手續費補回去）。
// 示範版：資料存在這台裝置。

import { createStore } from "../core/store.js";
import { getItem, listItems } from "./catalog.js";
import { priceOf, dgCost, unitOf, WOMEN_MIN } from "./rules.js";
import { cartSet, cartQty, liveTier, leftNow } from "./session.js";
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
  plusOnes: [],                                // [{ id, who, listingId, qty, price（喊單當下的售價）, at, state: "ok" | "cancelled" }]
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
  return priceOf(item, liveTier());             // 會員過期了就照過期後的等級算，跟他在店裡看到的價格一樣
}

/** 這個商品可以上架嗎；不行的話給一句原因 */
export function canList(item) {
  if (!item) return { ok: false, why: "找不到商品" };
  if (item.quote) return { ok: false, why: "這款要私訊報價，確定進貨價後才能上架" };
  if (item.line === "daigou" && item.dg?.mode === "self") return { ok: false, why: "這款要客人自己在官網買，不能代上架" };
  const left = leftNow(item);                   // 數量有限的：扣掉已經下單的還剩幾個
  if (left != null && left < (item.line === "jp" ? unitOf(item) : 1)) return { ok: false, why: "賣完了" };     // 剩的不夠一個訂購單位也算賣完（跟商品頁一樣）
  if (item.deadline && item.deadline <= Date.now()) return { ok: false, why: "這款已經結單，不能再上架" };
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
/** 復原下架（把整筆放回去）。這段時間同一個商品又上架了，就用現在那一筆，不會變成兩筆。回傳現在算數的那筆上架 */
export function restoreListing(listing) {
  if (!listing) return undefined;
  const had = getListing(listing.id) || listingOf(listing.itemId);
  if (had) return had;
  seller.set((s) => ({ ...s, listings: [listing, ...s.listings] }));
  return listing;
}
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

/**
 * 點「上架」之後這個商品會賣多少（商品庫卡片上先給人看的數字）。
 * 上過架的（包含「先不賣」的）：再點上架是把那一筆重新打開，所以用那一筆自己的公式或改過的價；沒上過的才照貨源的公式試算。
 */
export function quote(item, { platformId } = {}) {
  const l = listingOf(item?.id);
  if (!l) return preview(item, { platformId });
  return { ...priceOfListing(l, platformId), formula: l.priceOverride ? null : getFormula(l.formulaId) };
}

/** 這筆上架現在在哪些平台賣：它自己勾的平台裡，商城還開著的那幾個。平台整個關掉就不算它的售價和文案，再打開就回來 */
export const platformsOf = (listing) => (listing?.platforms || []).map(getPlatform).filter((p) => p && p.on);

/** 上架清單（補上商品、售價、利潤），新的在前面 */
export function listingsView({ onlyOn = false } = {}) {
  return S().listings.filter((l) => !onlyOn || l.on).map((l) => {
    const item = getItem(l.itemId);
    return item ? { listing: l, item, ...priceOfListing(l), plus: plusQty(l.id) } : null;
  }).filter(Boolean);
}

/* ---------- 喊單（+1） ---------- */

const plusQty = (listingId) => S().plusOnes.filter((p) => p.listingId === listingId && p.state !== "cancelled").reduce((n, p) => n + p.qty, 0);

const ANON = "（沒寫名字）";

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

const UNIT = "(?:個|件|組|盒|隻)";
// 數量的寫法：+2、2個、x2、*2。英文字中間的 x 不算（Max 3個）；後面沒有數字的「+」可能是品名的一部分（背心＋披肩），另外處理
const MARK = new RegExp(`\\+\\s*(\\d+)(?:\\s*${UNIT})?|(\\d+)\\s*${UNIT}|(?:(?<![A-Za-z])[xX]|[×*])\\s*(\\d+)(?:\\s*${UNIT})?`, "g");
const markQty = (m) => { const d = m[1] || m[2] || m[3]; return d ? parseInt(d, 10) : 1; };
// 「不用取消」「不取消」「別取消」不是取消
const NOT_CANCEL = /(?:不用|不會|不要|不想|沒有|沒要|不|別|沒)取消/g;
// 取消的說法；「少1個」也是（少算幾個），「最少 2 個」不是
const CANCEL = new RegExp(`取消|不要了|退單|(?<![最至多很太不])少(?=\\s*\\d+\\s*${UNIT})`);
const CANCEL_ALL = new RegExp(CANCEL.source, "g");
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
const productText = (s) => String(s || "").replace(NOT_CANCEL, " ").replace(CANCEL_ALL, " ").replace(MARK, " ").replace(NOISE, " ").replace(/\s+/g, " ").trim();
const hasMark = (s) => s.search(MARK) >= 0 || CANCEL.test(s);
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
 * 回傳 [{ who, key, qty, cancel?, less?（只取消幾個）, listingId?, itemName?, unknown?, why?, noPick?（選商品也救不了，要重寫） }]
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
    const marks = [...plain.matchAll(MARK)];
    // 只寫了「+」沒寫數字（而且整行沒有別的數量）：當成 1 個
    if (!marks.length) { const bare = plain.match(/[+＋]/); if (bare) marks.push(Object.assign(["+"], { index: bare.index, bare: true })); }
    const cm = plain.match(CANCEL);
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
      hits.forEach((h, i) => rows.push({ who: who || ANON, key: keys[i], qty: Math.max(1, markQty(marks[i])), listingId: h.listing.id, itemName: h.item.name }));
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
    if (f.hit) { row.listingId = f.hit.listing.id; row.itemName = f.hit.item.name; }
    else { row.unknown = true; row.why = !key ? "沒寫要哪一個" : f.tie ? "不確定是哪一款" : "找不到這個商品"; }
    rows.push(row);
  }
  return rows;
}

/**
 * 把整理好的喊單記下來，回傳記了幾筆。
 * 每筆都記下當下的售價：之後公式或會員等級變了，已經喊單的客人要付的錢不會跟著變（復原時把原本的 price 帶回來）。
 * 取消只會動「同一個人、同一款」的喊單：寫了數量就少算那幾個，沒寫就整款劃掉；不知道是誰喊的取消，誰的都不動。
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
    const list = [...s.plusOnes];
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
      list.push({ id: "P" + uid(), who: r.who, listingId: r.listingId, qty: r.qty, price, at: now, state: "ok" });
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
 * 客人要付的是他喊單當下的售價（記在喊單上）；利潤＝那個售價 − 現在的進貨價。
 * 要訂的數量照 ZOARÉ 的規矩：批發湊成訂購單位、女裝每款至少 2 件、數量有限的最多訂到剩下的（訂不到的記在 lack）。
 * 回傳 { byItem: [{ listing, item, qty, unit, min, box, short, lack, left, price, profit }], byBuyer, pieces, total（營業額）, profit（預估利潤）, toOrder（要向 ZOARÉ 訂的總數）, lack（訂不到的總數） }
 */
export function rollup() {
  const live = S().plusOnes.filter((p) => p.state !== "cancelled");
  const byItem = [], buyers = new Map();
  let total = 0, profit = 0, pieces = 0, toOrder = 0, lackAll = 0;
  for (const l of S().listings) {
    const mine = live.filter((p) => p.listingId === l.id);
    const qty = mine.reduce((n, p) => n + p.qty, 0);
    if (!qty) continue;
    const item = getItem(l.itemId);
    if (!item) continue;
    const r = priceOfListing(l);
    const paid = (p) => (Number.isFinite(p.price) ? p.price : r.price);    // 舊的喊單沒記價格，才用現在的售價
    const unit = item.line === "jp" ? unitOf(item) : 1;
    const min = item.line === "women" ? Math.max(1, item.min || WOMEN_MIN) : 1;
    const left = item.left != null ? Math.max(0, Math.floor(item.left / unit) * unit) : Infinity;
    const lack = Math.max(0, qty - left);
    const box = Math.min(left, Math.max(min, Math.ceil((qty - lack) / unit) * unit));
    const sales = mine.reduce((n, p) => n + paid(p) * p.qty, 0);
    const gain = sales - (r.cost + r.fee) * qty;
    byItem.push({ listing: l, item, qty, unit, min, short: box - (qty - lack), box, lack, left: Number.isFinite(left) ? left : null, price: r.price, profit: gain });
    total += sales; profit += gain; pieces += qty; toOrder += box; lackAll += lack;
    for (const p of mine) {
      const b = buyers.get(p.who) || { who: p.who, lines: [], qty: 0, total: 0 };
      b.lines.push({ name: item.name, qty: p.qty, price: paid(p), sub: paid(p) * p.qty });
      b.qty += p.qty; b.total += paid(p) * p.qty;
      buyers.set(p.who, b);
    }
  }
  return { byItem, byBuyer: [...buyers.values()].sort((a, b) => b.total - a.total), pieces, total, profit, toOrder, lack: lackAll };
}

/**
 * 把要訂的數量加進 ZOARÉ 購物車（湊成訂購單位，不超過 ZOARÉ 剩下的數量）。
 * 回傳 { added, skipped, lack }：女裝、代購要自己選顏色款式，會跳過；lack 是 ZOARÉ 沒貨、訂不到的個數
 */
export function rollupToCart() {
  let added = 0, skipped = 0, lack = 0;
  for (const r of rollup().byItem) {
    if (r.item.line !== "jp") { skipped += 1; continue; }
    lack += r.lack;
    if (r.box <= 0) continue;                    // 一個都訂不到（賣完了），不放進購物車
    // 以購物車實際放進去的數量為準：ZOARÉ 這段時間又被買走一些的話，放不滿的也算訂不到
    const got = cartSet(r.item.id, Math.max(cartQty(r.item.id), r.box));
    lack += Math.max(0, r.box - got);
    if (got > 0) added += 1;
  }
  return { added, skipped, lack };
}

/** 商城的數字：上架幾款、喊單幾件、預估利潤。商品已經不在商品庫的上架不算（畫面上也看不到它） */
export function stats() {
  const r = rollup();
  const mine = S().listings.filter((l) => getItem(l.itemId));
  return { listed: mine.length, on: mine.filter((l) => l.on).length, pieces: r.pieces, sales: r.total, profit: r.profit, buyers: r.byBuyer.length };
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
