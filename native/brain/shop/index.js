// 商城 app 的大腦：每一頁要顯示什麼（views）、每個按鈕做什麼（acts）、打開時做什麼（boot）。
import "./../env.js";
import { host } from "../host.js";
import { LIVE } from "../../../app/js/config.js";
import { nav } from "../../../app/js/core/app.js";
import { clearAll } from "../../../app/js/core/store.js";
import { loadCatalog, reloadCatalog, getItem, listItems } from "../../../app/js/data/catalog.js";
import { session, seedSession, startDemo, resetSession, cartCount, setLine } from "../../../app/js/data/session.js";
import { wishes, seedWishes, unreadWishes } from "../../../app/js/data/wish.js";
import { favs } from "../../../app/js/data/favs.js";
import { seller } from "../../../app/js/data/seller.js";
import { prefs, colorOf, choicesOf, setColor } from "../../../app/js/data/prefs.js";
import { bookOf } from "../../../app/js/data/palette.js";
import { parseStart, startSay } from "../../../app/js/data/startlink.js";
import { zoneSay } from "../../../app/js/data/linezone.js";
import { LINE_ID, lineUrl } from "../../../app/js/shop/lineapp.js";
import { home, homeActs } from "./home.js";
import { browse, browseStart } from "./browse.js";
import { product, productActs } from "./product.js";
import { dproduct } from "./dproduct.js";
import { wproduct } from "./wproduct.js";
import { cart, cartActs } from "./cart.js";
import { checkout, checkoutActs } from "./checkout.js";
import { paid, orders, order, fee, orderActs } from "./order.js";
import { pools, pool } from "./pools.js";
import { me, meActs } from "./me.js";
import { member, memberActs } from "./member.js";
import { wish, wishActs } from "./wish.js";
import { help } from "./help.js";
import { routeOf } from "./card.js";

/** 這個客人選的顏色：Swift 用的是一般的 #rrggbb */
function theme() {
  const id = colorOf("shop"), v = bookOf(id, "shop");
  return { id, choices: choicesOf(), v };
}
const tabs = () => ({ cart: cartCount(), me: unreadWishes().length });

/** 用 LINE 問：正式版打開 LINE 的對話（話先打好），示範版不真的打開 */
const line = ({ zone = "", text = "" }) => ({ url: LIVE ? lineUrl(zoneSay(zone, text)) : null, id: LINE_ID });

/** 連結帶來的「要去哪」→ 換到那一區、打開哪一頁 */
function land(query) {
  const s = parseStart(query);
  if (!s) return null;
  if (s.p) { const item = getItem(s.p); if (!item) return { say: "找不到這個商品，可能下架了" }; setLine(item.line); return { route: routeOf(item), params: { id: item.id } }; }
  if (s.z) setLine(s.z);
  return s.go === "wish" ? { route: "wish", params: { zone: s.z || "" } } : null;
}

let live = null;
async function boot({ token = "", start = "" } = {}) {
  if (LIVE) {
    live ||= await import("../../../app/js/live/shop.js");
    if (token) live.enter(token);
    const gate = await live.open({});
    if (gate) return { login: true, why: gate.params?.why || "", offline: gate.params?.offline || "", say: startSay(parseStart(start)), go: null };
  } else {
    if (session.get().live) resetSession();
    await loadCatalog();
    if (!token && !signed()) return { login: true, why: "", offline: "", say: startSay(parseStart(start)), go: null };
    seedSession();
    seedWishes(Date.now(), listItems({ line: "daigou" }));
    startDemo();
  }
  return { login: false, why: "", offline: "", say: "", go: start ? land(start) : null };
}
/** 示範：登入過就記著，跟真的一樣不用每次登入 */
const DEMO = "zoare-app/demo-in";
const signed = () => !!localStorage.getItem(DEMO);

host({
  views: { theme, tabs, line, home, browse, browseStart, product, dproduct, wproduct, cart, checkout, paid, orders, order, fee, pools, pool, me, member, wish, help },
  acts: {
    ...homeActs, ...productActs, ...cartActs, ...checkoutActs, ...orderActs, ...meActs, ...memberActs, ...wishActs,
    color: ({ id }) => { setColor("shop", id); },
    demoLogin: ({ way }) => { localStorage.setItem(DEMO, way || "line"); },
    demoReset: () => { clearAll({ keep: ["prefs"] }); localStorage.removeItem(DEMO); },
    land: ({ query }) => land(query),
    reload: () => reloadCatalog().then(() => null),
  },
  stores: [session, favs, wishes, seller, prefs],
  boot,
});
export { nav };
