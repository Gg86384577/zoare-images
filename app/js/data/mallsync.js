// ZOARÉ app — 我的商城：客人從連結下的單，收進這台手機
//
// 客人點連結下單 → 單存在伺服器 → 店家打開 app 的時候拿回來，記進「客人下的單」（跟自己記的喊單放在一起，
// 多了客人留的聯絡方式和取貨方式）。這裡記「哪些單已經收過」，同一張不會記兩次；店家把某一筆拿掉、或這團結束清空之後，也不會又跑回來。
// 預覽版沒有伺服器：在「看客人點開的樣子」下單，會走同一條路記一筆示範的單。

import { createStore } from "../core/store.js";
import { seller, addPlusOnes, getListing, itemOf, removePlusOne, linkedRows, strayRows, halfLoaded, putRows } from "./seller.js";
import { orderRows } from "./malldoc.js";

const KEEP = 1200, MARGIN = 15 * 60000;
/** 伺服器說還有拿掉的照片等著刪：這麼久之後再送一次（伺服器要等兩分鐘） */
export const TIDY = 150e3;
/** 「商品已經下架的單」最多留幾張（放不下的張數另外記在 lostCut，畫面上會說） */
export const LOST_KEEP = 300;
const INITIAL = {
  seen: [],          // [[單號, 下單時間]]：收過的單（最多 KEEP 張，舊的先丟）
  lost: [],          // 收的時候商品已經下架的單：沒辦法記進喊單，另外列出來請店家自己聯絡客人
  lostCut: 0,        // 下架的單太多、放不下沒列出來的有幾張（清單清空就歸零）
  gotAt: 0,          // 這個時間以前的單都收了（跟伺服器說：這些不用再從「還剩幾件」裡扣）
  fullAt: 0,         // 上次「全部對一次」是什麼時候
  lightAt: 0,        // 上次看有沒有新單是什麼時候
  news: 0,           // 還沒看過的新單有幾張（我的商城首頁提醒用）
  by: "",            // 這一份商城的代號：同一個人可能在兩支手機（或 LINE 裡的瀏覽器和主畫面的 app）各有一份，伺服器靠它分辨網路上放的是哪一份
  other: 0,          // 網路上放的是別支手機的那一份（什麼時候發布的）；0＝就是這一份。店家自己決定要不要換成這一份
  owe: false,        // 有改過、還沒送出去的（app 關掉再打開也記得要送）
  sent: false,       // 送出去了，還沒收到回應：網路上是舊的還是新的，這裡不知道
  tidyAt: 0,         // 拿掉的照片，伺服器說等到這個時間之後再送一次才刪；0＝沒有
  pubHash: "",       // 上次發布出去的內容（一樣就不用再發布）；正在送、沒收到回應的時候是空的
  pubDoc: "",        // 其中客人看得到的那一半（剛打開的時候用它比：客人看到的沒變就不用送）
  pubAt: 0,
  pubCut: 0,         // 上次發布有幾款沒放上去（連結上的款數有上限；0＝全部都在）
  pubMax: 0,         // 連結上最多放幾款（伺服器說的）
  pubSeen: 0,        // 上次發布是什麼時候（伺服器的時間）：下次發布帶著，伺服器讀到更舊的就知道自己還沒跟上
};
const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
const when = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
const clean = (s) => ({
  ...s,
  gotAt: when(s.gotAt), fullAt: when(s.fullAt), lightAt: when(s.lightAt), pubAt: when(s.pubAt), news: Math.min(999, Math.floor(when(s.news))), pubHash: str(s.pubHash, 80), pubDoc: str(s.pubDoc, 80),
  by: /^[a-z0-9]{8,24}$/.test(s.by) ? s.by : "", other: when(s.other), owe: s.owe === true, sent: s.sent === true, tidyAt: when(s.tidyAt),
  pubSeen: when(s.pubSeen), pubCut: Math.min(9999, Math.floor(when(s.pubCut))), pubMax: Math.min(9999, Math.floor(when(s.pubMax))), lostCut: Math.min(9999, Math.floor(when(s.lostCut))),
  seen: (Array.isArray(s.seen) ? s.seen : []).filter((x) => Array.isArray(x) && typeof x[0] === "string" && Number.isFinite(x[1])).slice(-KEEP),
  lost: (Array.isArray(s.lost) ? s.lost : []).filter((o) => o && typeof o.id === "string" && o.qty > 0).slice(-LOST_KEEP)
    .map((o) => ({ id: o.id, who: str(o.who, 80), name: str(o.name, 80), pick: str(o.pick, 100), qty: o.qty, price: Number(o.price) || 0, at: Number(o.at) || 0, contact: str(o.contact, 40), how: str(o.how, 20), note: str(o.note, 100) })),
});
export const mallsync = createStore("mallsync", INITIAL, { version: 1, mine: true, clean });
const S = () => mallsync.get();
/** 畫面上看得到的那幾格變了才叫（給 follow 用）。發布一次會記好幾次「送到哪裡」，那些畫面上沒有，跟著它們整頁重畫只會閃 */
const SHOWN = ["news", "other", "pubCut", "pubMax", "lost", "lostCut"];
export const mallview = {
  subscribe(fn) {
    let was = SHOWN.map((k) => S()[k]);
    return mallsync.subscribe((s) => { const now = SHOWN.map((k) => s[k]); if (now.every((x, i) => x === was[i])) return; was = now; fn(s); });
  },
};

/** 收一批單。回傳 { added（記進喊單的張數）, lost（商品已經下架的張數） } */
export function takeOrders(orders, now = Date.now()) {
  // 已經記在喊單裡的連結客人（名字、聯絡方式）：同名不同人的，orderRows 會把後來的那位分開記
  const taken = seller.get().plusOnes.filter((p) => p.link).map((p) => [p.who, p.link.contact]);          // 取消的也算：那個名字是他的，不能給別人用
  const { rows, lost, ids } = orderRows(orders, (id) => !!getListing(id), S().seen.map((x) => x[0]), taken);
  if (!ids.length) return { added: 0, lost: 0 };
  const at = new Map((orders || []).map((o) => [o.id, Number(o.at) || now]));
  const added = rows.length ? addPlusOnes(rows, now) : 0;
  mallsync.set((s) => ({ ...s, seen: [...s.seen, ...ids.map((id) => [id, at.get(id)])].slice(-KEEP), ...lostAdd(s, lost), news: s.news + ids.length }));
  return { added, lost: lost.length };
}
/** 下架的單加進清單：同一張不放兩次；放不下的（最舊的）不列出來，但記下有幾張，畫面上會講 */
function lostAdd(s, more) {
  const had = new Set(more.map((o) => o.id)), all = [...s.lost.filter((o) => !had.has(o.id)), ...more], cut = Math.max(0, all.length - LOST_KEEP);
  return { lost: all.slice(-LOST_KEEP), lostCut: s.lostCut + cut };
}
/**
 * 店家把一款下架：這款裡客人從連結下的單不能跟著消失（客人以為訂到了），移到「商品已經下架的單」，聯絡方式留著。
 * rows＝喊單裡帶 link 的那幾列，name＝商品名。回傳移過去的單號（復原下架時用 dropLost 拿回來）
 */
export function keepLost(rows, name) {
  const more = (rows || []).filter((p) => p && p.link && p.qty > 0).map((p) => lostOf(p, name));
  if (more.length) mallsync.set((s) => ({ ...s, ...lostAdd(s, more) }));
  return more.map((o) => o.id);
}
/** 整個商城要清掉重來：客人從連結下的單全部移到「商品已經下架的單」（在清掉之前叫） */
export const keepLinked = () => linkedRows().forEach((p) => keepLost([p], itemOf(getListing(p.listingId)?.itemId)?.name));
const lostOf = (p, name) => ({ id: p.link.oid, who: p.who, name: name || p.link.name || "商品", pick: p.pick || "", qty: p.qty, price: Number(p.price) || 0, at: Number(p.at) || 0, contact: p.link.contact, how: p.link.how, note: p.link.note });
/**
 * 商品已經不在了、要店家自己聯絡客人的單：下架的，加上從商品庫拿掉的（row 有值的還在喊單裡，商品回來就會自己回到彙總）。
 * wait＝商品只是這次沒載入到（連線不穩），不是真的沒了
 */
export const lostOrders = () => { const wait = halfLoaded(); return [...S().lost, ...strayRows().map((p) => ({ ...lostOf(p), row: p.id, wait }))]; };
/** 這張處理好了，收起來（o＝lostOrders 給的那一張）。回傳復原用的函式 */
export function doneLost(o) {
  if (o.row) {
    const row = seller.get().plusOnes.find((p) => p.id === o.row);
    removePlusOne(o.row);
    return () => { if (row) putRows([row]); };
  }
  const cut = S().lostCut;
  dropLost(o.id);
  return () => mallsync.set((s) => (s.lost.some((x) => x.id === o.id) ? s : { ...s, lost: [...s.lost, o].sort((a, b) => a.at - b.at).slice(-LOST_KEEP), lostCut: Math.max(s.lostCut, cut) }));
}
/** 還沒全部收完（單很多，一次拿不完）：先記到這裡，下次從這裡接著拿，不用從頭再來。at＝這一批最後一張單的時間 */
export const markPart = (at, now = Date.now()) => mallsync.set((s) => ({ ...s, lightAt: now, gotAt: Math.max(s.gotAt, Math.min(at, now) - MARGIN) }));
/** 全部對過一次了（asOf＝伺服器那邊的時間）：這個時間以前的都收了。留 15 分鐘的餘裕，剛好同時進來的單不會被當成收過 */
export const markFull = (asOf, now = Date.now()) => mallsync.set((s) => ({ ...s, fullAt: now, lightAt: now, gotAt: Math.max(s.gotAt, Math.min(asOf, now) - MARGIN) }));
export const markLight = (now = Date.now()) => mallsync.set({ lightAt: now });
/** 要告訴伺服器的：{ gotAt, got }＝這個時間以前的都收了，加上之後收的單號 */
export const gotNow = () => ({ gotAt: S().gotAt, got: S().seen.filter((x) => x[1] > S().gotAt).map((x) => x[0]).slice(-400) });
/** 新單看過了 */
export const readNews = () => { if (S().news) mallsync.set({ news: 0 }); };
export const dropLost = (id) => mallsync.set((s) => { const lost = s.lost.filter((o) => o.id !== id); return { ...s, lost, lostCut: lost.length ? s.lostCut : 0 }; });
/** 這一份商城的代號（第一次要用的時候才取） */
export function copyId() {
  if (!S().by) mallsync.set({ by: Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 8).padEnd(6, "0")).join("") });
  return S().by;
}
/** 有東西改了、還沒送 */
export const oweNow = () => { if (!S().owe) mallsync.set({ owe: true }); };
/** 不用送（網路上就是這一份） */
export const settled = () => { if (S().owe) mallsync.set({ owe: false }); };
/**
 * 要送出去了：先把「上次發布的內容」擦掉。送到一半斷線的話，網路上可能是舊的、也可能是新的，這裡不知道——
 * 擦掉之後，下一次不管內容看起來有沒有變都會再送，不會兩邊不一樣卻以為一樣。回傳：上一次是不是也沒收到回應（要跟伺服器說）
 */
export function willPublish() {
  const unsure = S().sent;
  mallsync.set({ pubHash: "", pubDoc: "", owe: false, sent: true });
  return unsure;
}
/** 伺服器說網路上放的是別支手機的那一份（at＝什麼時候發布的；0＝不是，就是這一份） */
export const markOther = (at) => { if (S().other !== when(at)) mallsync.set({ other: when(at) }); };
/** 發布過（或送出去過、不知道成功了沒）：網路上可能有這家店 */
export const everOut = () => S().pubAt > 0 || S().sent;
/** 發布好了。info＝伺服器回的 { at, cut, max }：伺服器什麼時候存的、有幾款沒放上去、最多放幾款（沒給就當全部都在）；doc＝客人看得到的那一半的指紋 */
export const markPublished = (hash, now = Date.now(), info = {}, doc = "") => mallsync.set({ pubHash: hash, pubDoc: doc, sent: false, other: 0, tidyAt: info?.tidy ? now + TIDY : 0, pubAt: now, pubSeen: Math.max(S().pubSeen, when(info?.at)), pubCut: Math.max(0, Math.floor(Number(info?.cut) || 0)), pubMax: Math.max(0, Math.floor(Number(info?.max) || 0)) });

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** 預覽版：在「看客人點開的樣子」下的單，照正式版的樣子記一筆（單號是假的） */
export function demoOrder({ listingId, name, price, qty, pick = "", who, contact, how = null, note = "" }, now = Date.now()) {
  let id = "M";
  for (let i = 0; i < 8; i++) id += CODE[Math.floor(Math.random() * CODE.length)];
  const o = { id, p: listingId, name, pick, qty, price, who, contact, how, note, at: now };
  takeOrders([o], now);
  return { id, name, pick, qty, price, total: price * qty, how, at: now };
}
