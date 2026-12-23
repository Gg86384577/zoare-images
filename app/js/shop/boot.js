// 客人版 — 打開時要做的事：載入商品、準備示範資料、讓示範的湊單進度開始走、分頁列的購物車數字跟著變
import { nav } from "../core/app.js";
import { loadCatalog } from "../data/catalog.js";
import { session, seedSession, startDemo, cartCount } from "../data/session.js";

let wired = false;

export default async function boot() {
  await loadCatalog();
  seedSession();
  startDemo();
  nav.badge("cart", cartCount());
  if (!wired) {
    wired = true;
    // 購物車有變，分頁列的數字就跟著變
    session.subscribe(() => nav.badge("cart", cartCount()));
  }
}
