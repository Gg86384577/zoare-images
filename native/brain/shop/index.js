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
import { notes } from "../../../app/js/data/notes.js";
import { ASK_OLD } from "../../../app/js/data/who.js";
import { seller } from "../../../app/js/data/seller.js";
import { prefs, colorOf, choicesOf, setColor } from "../../../app/js/data/prefs.js";
import { bookOf, sheetsOf } from "../../../app/js/data/palette.js";
import { parseStart, startSay } from "../../../app/js/data/startlink.js";
import { zoneSay } from "../../../app/js/data/linezone.js";
import { LINE_ID, lineUrl } from "../../../app/js/shop/lineapp.js";
import { home, homeActs } from "./home.js";
import { browse, browseStart, sifting } from "./browse.js";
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
import { demoEnter, demoSigned, holdJoin, knowWays, whoActs, whoViews } from "./who.js";
import { picture, routeOf } from "./card.js";
import { face } from "./face.js";
import { lock, looks, mall, mallActs, mallStart } from "./mall.js";
import { mallShown } from "./mallkit.js";
import { link, reasons, share, storeActs, storeItem, storefront } from "./storefront.js";
import { library, libraryActs, locked, sources } from "./library.js";
import { formula, formulaActs, formulaPick, formulas, how, platform } from "./formulas.js";
import { listing, listingActs, measure, sizeForm } from "./listing.js";
import { plusActs, plusone } from "./plusone.js";
import { mallset, mallsetActs } from "./mallset.js";
import { decoFace, decorate, decorateActs } from "./decorate.js";
import { ownActs, ownForm, ownSay } from "./ownitem.js";
import { glance, glanceSync, glanceTo } from "./glance.js";
import { mallview } from "../../../app/js/data/mallsync.js";
import { tint } from "../tint.js";

/** 這個客人選的顏色：手機用的是一般的 #rrggbb。sheets＝三區各一張紙 { paper 紙, ink 紙上挖空的字, tint 很淡的底, text 紙上的字 } */
function theme() {
  const id = colorOf("shop");
  return { id, choices: choicesOf(), v: bookOf(id, "shop"), sheets: sheetsOf(id) };
}
/** 下面那排的小數字；-1＝那一個先不放（不賣方案的 app，不能開商城的人沒有「我的商城」） */
const tabs = () => ({ cart: cartCount(), me: unreadWishes().length, mall: mallShown() ? 0 : -1 });

/** 用 LINE 問：正式版打開 LINE 的對話（話先打好），示範版不真的打開 */
const line = ({ zone = "", text = "" }) => ({ url: LIVE ? lineUrl(zoneSay(zone, text)) : null, id: LINE_ID });

/** 連結帶來的「要去哪」→ 換到那一區、打開哪一頁 */
function land(query) {
  const at = glanceTo(query), s = parseStart(query);
  if (at) return at;          // 從小工具點進來的
  if (!s) return null;
  if (s.p) { const item = getItem(s.p); if (!item) return { say: "找不到這個商品，可能下架了" }; setLine(item.line); return { route: routeOf(item), params: { id: item.id } }; }
  if (s.z) setLine(s.z);
  return s.go === "wish" ? { route: "wish", params: { zone: s.z || "" } } : null;
}

let live = null;
/** 打開、登入好、登出之後都從這裡重來。login：還沒登入（封面的字問 cover 那一頁）｜go：進來之後直接去哪｜old：問他以前用 LINE 買過嗎｜join：剛登入的那一個還沒合進來 */
async function boot({ start = "" } = {}) {
  const shut = (more = {}) => ({ login: true, why: "", offline: "", say: startSay(parseStart(start)), go: null, old: null, join: false, ...more });
  const inside = (more = {}) => ({ login: false, why: "", offline: "", say: "", go: start ? land(start) : null, old: null, join: false, ...more });
  if (LIVE) {
    live ||= await import("../../../app/js/live/shop.js");
    const [gate] = await Promise.all([live.open({}), knowWays()]);
    if (gate) return shut({ why: gate.params?.why || "", offline: gate.params?.offline || "" });
    const next = live.todo();
    if (next?.join) holdJoin(next.join);
    return inside({ old: next?.ask === "old" ? ASK_OLD : null, join: !!next?.join });
  }
  if (session.get().live) resetSession();
  await loadCatalog();
  if (!demoSigned()) return shut();
  seedSession();
  seedWishes(Date.now(), listItems({ line: "daigou" }));
  startDemo();
  return inside({ old: demoEnter() });
}

host({
  views: { theme, tabs, glance, line, home, browse, browseStart, sifting, product, dproduct, wproduct, cart, checkout, paid, orders, order, fee, pools, pool, me, member, wish, help, face, picture, looks, lock, mall, mallStart, storefront, storeItem, reasons, share, link, library, locked, sources, formulas, formula, formulaPick, platform, how, listing, sizeForm, measure, plusone, mallset, decorate, decoFace, ownForm, ownSay, tint, ...whoViews },
  acts: {
    ...homeActs, ...productActs, ...cartActs, ...checkoutActs, ...orderActs, ...meActs, ...memberActs, ...wishActs, ...mallActs, ...storeActs, ...libraryActs, ...formulaActs, ...listingActs, ...plusActs, ...mallsetActs, ...decorateActs, ...ownActs, ...whoActs,
    color: ({ id }) => { setColor("shop", id); },
    demoReset: () => { clearAll({ keep: ["prefs"] }); },
    land: ({ query }) => land(query),
    reload: () => reloadCatalog().then(() => null),
    glanceSync,
  },
  stores: [session, favs, wishes, notes, seller, prefs, mallview],
  boot,
});
export { nav };
