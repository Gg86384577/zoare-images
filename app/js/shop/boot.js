// 客人版 — 打開時要做的事：載入商品和會員資料、分頁列的購物車數字跟著變
//   示範：假的會員和訂單，湊單進度自己往前走。
//   正式（config.js 有寫接到哪裡）：交給 js/live/shop.js；還沒登入就只看得到封面。
//   網址帶著要去哪（?z= 哪一區、?p= 哪個商品、?go=wish 許願、?go=install 裝到手機、?m= VIP 的商城，見 data/startlink.js）就直接帶過去。
import { LIVE } from "../config.js";
import { nav } from "../core/app.js";
import { takeStart } from "../core/landing.js";
import { usePush, dropPush } from "../core/push.js";
import { parseStart } from "../data/startlink.js";
import { place } from "../core/place.js";
import { toast } from "../core/sheet.js";
import { loadCatalog, getItem, listItems } from "../data/catalog.js";
import { session, seedSession, startDemo, resetSession, cartCount, setLine } from "../data/session.js";
import { seedWishes } from "../data/wish.js";
import { notes, unreadNotes } from "../data/notes.js";

let wired = false;
let start = null;      // 連結要去哪。還沒到（停在登入封面）先留著；到了就清掉，之後重開不會再跳一次
/** 到了：先切到那一區，要看某一頁的就疊在首頁上面 */
function land(s) {
  if (s.p) {
    const item = getItem(s.p);
    if (!item) { setTimeout(() => toast("找不到這個商品，可能下架了", { icon: "alert", ms: 4200 }), 900); return null; }
    setLine(item.line);
    return { push: { route: item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product", params: { id: item.id } } };
  }
  if (s.go === "install") return place().home ? null : { push: { route: "install", params: { moved: s.b === "1", tried: !!s.tried } } };
  if (s.go === "app") return place().home ? null : { push: { route: "signed" } };      // 從主畫面的 app 去登入，結果停在別的瀏覽器：教他怎麼帶回去
  if (s.go === "me") { setTimeout(() => nav.tab("me"), 60); return null; }
  if (s.z) setLine(s.z);
  return s.go === "wish" ? { push: { route: "wish", params: { zone: s.z || "" } } } : null;
}

export default async function boot() {
  start = takeStart() || start;
  // VIP 自己的商城：他的客人不用登入 ZOARÉ，點開就是那家店（只看得到那家店，沒有下面的分頁）
  if (start?.m) return { route: "visit", params: { m: start.m, p: start.p || "" } };
  if (LIVE) {
    const live = await import("../live/shop.js"), gate = await live.open({ moved: start?.b === "1" });
    if (gate) return start ? { ...gate, params: { ...gate.params, start } } : gate;      // 還沒登入：封面知道他要去哪，登入完帶回來
    const next = live.todo();
    live.onLeave(dropPush);
    usePush({ path: "/shop/push", headers: () => ({ "x-shop": live.token() }), open: (q) => { live.refresh(); const s = parseStart(q), at = s && land(s); if (at?.push) nav.push(at.push.route, at.push.params); } });
    if (next) setTimeout(() => import("./who.js").then((m) => m.follow(next)), 900);      // 剛登入進來，要接著問的（以前用 LINE 買過嗎、兩個帳號要不要合）：等畫面進來再問
  } else {
    await loadCatalog();
    if (session.get().live) resetSession();          // 同一個瀏覽器開過正式版：示範從頭開始
    seedSession();
    seedWishes(Date.now(), listItems({ line: "daigou" }));
    startDemo();
  }
  nav.badge("cart", cartCount());
  nav.badge("me", unreadNotes().length);
  if (!wired) {
    wired = true;
    // 購物車有變、有還沒看的通知，分頁列的數字就跟著變
    session.subscribe(() => nav.badge("cart", cartCount()));
    notes.subscribe(() => nav.badge("me", unreadNotes().length));
  }
  const go = start;
  start = null;
  return go ? land(go) : null;
}
