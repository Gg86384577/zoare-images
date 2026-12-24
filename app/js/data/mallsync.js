// ZOARÉ app — 我的商城：客人從連結下的單，收進這台手機
//
// 客人點連結下單 → 單存在伺服器 → 店家打開 app 的時候拿回來，記進「客人下的單」（跟自己記的喊單放在一起，
// 多了客人留的聯絡方式和取貨方式）。這裡記「哪些單已經收過」，同一張不會記兩次；店家把某一筆拿掉、或這團結束清空之後，也不會又跑回來。
// 預覽版沒有伺服器：在「看客人點開的樣子」下單，會走同一條路記一筆示範的單。

import { createStore } from "../core/store.js";
import { addPlusOnes, getListing } from "./seller.js";
import { orderRows } from "./malldoc.js";

const KEEP = 1200, MARGIN = 15 * 60000;
const INITIAL = {
  seen: [],          // [[單號, 下單時間]]：收過的單（最多 KEEP 張，舊的先丟）
  lost: [],          // 收的時候商品已經下架的單：沒辦法記進喊單，另外列出來請店家自己聯絡客人
  gotAt: 0,          // 這個時間以前的單都收了（跟伺服器說：這些不用再從「還剩幾件」裡扣）
  fullAt: 0,         // 上次「全部對一次」是什麼時候
  lightAt: 0,        // 上次看有沒有新單是什麼時候
  news: 0,           // 還沒看過的新單有幾張（我的商城首頁提醒用）
  pubHash: "",       // 上次發布出去的內容（一樣就不用再發布）
  pubAt: 0,
  pubCut: 0,         // 上次發布有幾款沒放上去（連結上的款數有上限；0＝全部都在）
  pubMax: 0,         // 連結上最多放幾款（伺服器說的）
};
const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
const when = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
const clean = (s) => ({
  ...s,
  gotAt: when(s.gotAt), fullAt: when(s.fullAt), lightAt: when(s.lightAt), pubAt: when(s.pubAt), news: Math.min(999, Math.floor(when(s.news))), pubHash: str(s.pubHash, 80),
  pubCut: Math.min(9999, Math.floor(when(s.pubCut))), pubMax: Math.min(9999, Math.floor(when(s.pubMax))),
  seen: (Array.isArray(s.seen) ? s.seen : []).filter((x) => Array.isArray(x) && typeof x[0] === "string" && Number.isFinite(x[1])).slice(-KEEP),
  lost: (Array.isArray(s.lost) ? s.lost : []).filter((o) => o && typeof o.id === "string" && o.qty > 0).slice(-30)
    .map((o) => ({ id: o.id, who: str(o.who, 20), name: str(o.name, 80), pick: str(o.pick, 100), qty: o.qty, price: Number(o.price) || 0, at: Number(o.at) || 0, contact: str(o.contact, 40), how: str(o.how, 20), note: str(o.note, 100) })),
});
export const mallsync = createStore("mallsync", INITIAL, { version: 1, mine: true, clean });
const S = () => mallsync.get();

/** 收一批單。回傳 { added（記進喊單的張數）, lost（商品已經下架的張數） } */
export function takeOrders(orders, now = Date.now()) {
  const { rows, lost, ids } = orderRows(orders, (id) => !!getListing(id), S().seen.map((x) => x[0]));
  if (!ids.length) return { added: 0, lost: 0 };
  const at = new Map((orders || []).map((o) => [o.id, Number(o.at) || now]));
  const added = rows.length ? addPlusOnes(rows, now) : 0;
  mallsync.set((s) => ({ ...s, seen: [...s.seen, ...ids.map((id) => [id, at.get(id)])].slice(-KEEP), lost: [...s.lost, ...lost].slice(-30), news: s.news + ids.length }));
  return { added, lost: lost.length };
}
/** 全部對過一次了（asOf＝伺服器那邊的時間）：這個時間以前的都收了。留 15 分鐘的餘裕，剛好同時進來的單不會被當成收過 */
export const markFull = (asOf, now = Date.now()) => mallsync.set((s) => ({ ...s, fullAt: now, lightAt: now, gotAt: Math.max(s.gotAt, Math.min(asOf, now) - MARGIN) }));
export const markLight = (now = Date.now()) => mallsync.set({ lightAt: now });
/** 要告訴伺服器的：{ gotAt, got }＝這個時間以前的都收了，加上之後收的單號 */
export const gotNow = () => ({ gotAt: S().gotAt, got: S().seen.filter((x) => x[1] > S().gotAt).map((x) => x[0]).slice(-400) });
/** 新單看過了 */
export const readNews = () => { if (S().news) mallsync.set({ news: 0 }); };
export const dropLost = (id) => mallsync.set((s) => ({ ...s, lost: s.lost.filter((o) => o.id !== id) }));
/** 發布好了。info＝伺服器回的 { cut, max }：有幾款沒放上去、最多放幾款（沒給就當全部都在） */
export const markPublished = (hash, now = Date.now(), info = {}) => mallsync.set({ pubHash: hash, pubAt: now, pubCut: Math.max(0, Math.floor(Number(info?.cut) || 0)), pubMax: Math.max(0, Math.floor(Number(info?.max) || 0)) });

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** 預覽版：在「看客人點開的樣子」下的單，照正式版的樣子記一筆（單號是假的） */
export function demoOrder({ listingId, name, price, qty, pick = "", who, contact, how = null, note = "" }, now = Date.now()) {
  let id = "M";
  for (let i = 0; i < 8; i++) id += CODE[Math.floor(Math.random() * CODE.length)];
  const o = { id, p: listingId, name, pick, qty, price, who, contact, how, note, at: now };
  takeOrders([o], now);
  return { id, name, pick, qty, price, total: price * qty, how, at: now };
}
