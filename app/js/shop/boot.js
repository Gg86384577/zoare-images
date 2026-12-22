// 客人版 — 打開時要做的事：載入商品、準備示範資料、讓示範的湊單進度開始走、分頁列的購物車數字跟著變
import { nav } from "../core/app.js";
import { loadCatalog } from "../data/catalog.js";
import { session, seedSession, startDemo, stopDemo, cartCount } from "../data/session.js";

let wired = false;

export default async function boot() {
  await loadCatalog();
  seedSession();
  startDemo();
  nav.badge("cart", cartCount());
  if (!wired) {
    wired = true;
    // 購物車有變，分頁列的數字就跟著變（只在客人版開著的時候）
    session.subscribe(() => { if (nav.appId === "shop") nav.badge("cart", cartCount()); });
  }
}

/** 離開客人版：示範的湊單進度先停 */
export const stop = () => stopDemo();
