// 客人版 — 打開時要做的事：載入商品和會員資料、分頁列的購物車數字跟著變
//   示範：假的會員和訂單，湊單進度自己往前走。
//   正式（config.js 有寫接到哪裡）：交給 js/live/shop.js；還沒登入就只看得到封面。
//   網址帶著要去哪（?z= 哪一區、?p= 哪個商品、?go=wish 許願、?m= VIP 的商城，見 data/startlink.js）就直接帶過去。
import { LIVE } from "../config.js";
import { nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { loadCatalog, getItem, listItems } from "../data/catalog.js";
import { session, seedSession, startDemo, resetSession, cartCount, setLine } from "../data/session.js";
import { parseStart, START_KEYS } from "../data/startlink.js";
import { seedWishes } from "../data/wish.js";

let wired = false;
let start = null;      // 連結要去哪。還沒到（停在登入封面）先留著；到了就清掉，之後重開不會再跳一次
let seen = null;       // 讀過的那一串網址：不能改網址列的地方（預覽）也不會同一串讀兩次

/** 讀網址帶的字。讀完從網址列拿掉（重新整理不會再跳一次）；VIP 商城的連結留著，客人重新整理還是那家店 */
function takeStart() {
  let got = null;
  try {
    const search = location.search;
    if (search === seen) return null;
    seen = search;
    got = parseStart(search);
    if (got && !got.m) {
      const q = new URLSearchParams(search);
      for (const k of START_KEYS) q.delete(k);
      const rest = q.toString() ? `?${q}` : "";
      history.replaceState(history.state, "", `${location.pathname}${rest}${location.hash}`);
      seen = rest;      // 網址列真的改掉了才記新的；改不了（預覽）就記原本那一串，同一串不會再跳一次
    }
  } catch { /* 不能讀、不能改網址的地方：就當沒帶 */ }
  return got;
}

/** 到了：先切到那一區，要看某一頁的就疊在首頁上面 */
function land(s) {
  if (s.p) {
    const item = getItem(s.p);
    if (!item) { setTimeout(() => toast("找不到這個商品，可能下架了", { icon: "alert", ms: 4200 }), 900); return null; }
    setLine(item.line);
    return { push: { route: item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product", params: { id: item.id } } };
  }
  if (s.z) setLine(s.z);
  return s.go === "wish" ? { push: { route: "wish", params: { zone: s.z || "" } } } : null;
}

export default async function boot() {
  start = takeStart() || start;
  // VIP 自己的商城：他的客人不用登入 ZOARÉ，點開就是那家店（只看得到那家店，沒有下面的分頁）
  if (start?.m) return { route: "visit", params: { m: start.m, p: start.p || "" } };
  if (LIVE) {
    const gate = await (await import("../live/shop.js")).open();
    if (gate) return start ? { ...gate, params: { ...gate.params, start } } : gate;      // 還沒登入：封面知道他要去哪，登入完帶回來
  } else {
    await loadCatalog();
    if (session.get().live) resetSession();          // 同一個瀏覽器開過正式版：示範從頭開始
    seedSession();
    seedWishes(Date.now(), listItems({ line: "daigou" }));
    startDemo();
  }
  nav.badge("cart", cartCount());
  if (!wired) {
    wired = true;
    // 購物車有變，分頁列的數字就跟著變
    session.subscribe(() => nav.badge("cart", cartCount()));
  }
  const go = start;
  start = null;
  return go ? land(go) : null;
}
