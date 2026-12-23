// 客人版 — 打開時要做的事：載入商品和會員資料、分頁列的購物車數字跟著變
//   示範：假的會員和訂單，湊單進度自己往前走。
//   正式（config.js 有寫接到哪裡）：交給 js/live/shop.js；還沒登入就只看得到封面。
import { LIVE } from "../config.js";
import { nav } from "../core/app.js";
import { loadCatalog } from "../data/catalog.js";
import { session, seedSession, startDemo, resetSession, cartCount } from "../data/session.js";

let wired = false;

export default async function boot() {
  if (LIVE) {
    const gate = await (await import("../live/shop.js")).open();
    if (gate) return gate;
  } else {
    await loadCatalog();
    if (session.get().live) resetSession();          // 同一個瀏覽器開過正式版：示範從頭開始
    seedSession();
    startDemo();
  }
  nav.badge("cart", cartCount());
  if (!wired) {
    wired = true;
    // 購物車有變，分頁列的數字就跟著變
    session.subscribe(() => nav.badge("cart", cartCount()));
  }
  return null;
}
