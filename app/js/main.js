// ZOARÉ app — 入口：註冊「入口頁、客人版、調度台」三個 app，然後打開入口頁。
// 一個畫面一個檔（js/shop、js/seller、js/console），第一次用到才載入。
import { registerApp, openApp, nav } from "./core/app.js";
import { dumpAll, hydrateFrom } from "./core/store.js";
import { applyPrefs } from "./data/prefs.js";

registerApp({
  id: "launcher",
  theme: "light",
  home: "launcher",
  routes: { launcher: () => import("./launcher.js") },
});

registerApp({
  id: "shop",
  theme: "light",
  tabs: [
    { id: "home", label: "首頁", icon: "home", route: "home" },
    { id: "browse", label: "逛逛", icon: "grid", route: "browse" },
    { id: "mall", label: "我的商城", icon: "store", route: "mall" },
    { id: "cart", label: "購物車", icon: "bag", route: "cart" },
    { id: "me", label: "我的", icon: "user", route: "me" },
  ],
  routes: {
    // 買東西
    home: () => import("./shop/home.js"),
    browse: () => import("./shop/browse.js"),
    product: () => import("./shop/product.js"),
    dproduct: () => import("./shop/dproduct.js"),
    wproduct: () => import("./shop/wproduct.js"),
    cart: () => import("./shop/cart.js"),
    checkout: () => import("./shop/checkout.js"),
    paid: () => import("./shop/paid.js"),
    orders: () => import("./shop/orders.js"),
    order: () => import("./shop/order.js"),
    pools: () => import("./shop/pools.js"),
    me: () => import("./shop/me.js"),
    member: () => import("./shop/member.js"),
    help: () => import("./shop/help.js"),
    // 我的商城
    mall: () => import("./seller/mall.js"),
    library: () => import("./seller/library.js"),
    formulas: () => import("./seller/formulas.js"),
    formula: () => import("./seller/formula.js"),
    listing: () => import("./seller/listing.js"),
    storefront: () => import("./seller/storefront.js"),
    plusone: () => import("./seller/plusone.js"),
    mallset: () => import("./seller/mallset.js"),
    ownitem: () => import("./seller/ownitem.js"),
    decorate: () => import("./seller/decorate.js"),
  },
  // 打開客人版時：載入商品、接上購物車的數字
  onOpen: async () => (await import("./shop/boot.js")).default(),
  onClose: async () => (await import("./shop/boot.js")).stop(),
});

registerApp({
  id: "console",
  theme: "dark",
  tabs: [
    { id: "overview", label: "總覽", icon: "radar", route: "overview" },
    { id: "tree", label: "樹狀圖", icon: "tree", route: "tree" },
    { id: "give", label: "交代", icon: "plus", route: "give", main: true },
    { id: "schedule", label: "排程", icon: "calendar", route: "schedule" },
    { id: "bots", label: "bot", icon: "bot", route: "bots" },
  ],
  routes: {
    overview: () => import("./console/overview.js"),
    tree: () => import("./console/tree.js"),
    give: () => import("./console/give.js"),
    schedule: () => import("./console/schedule.js"),
    bots: () => import("./console/bots.js"),
    modules: () => import("./console/modules.js"),
    task: () => import("./console/task.js"),
    inbox: () => import("./console/inbox.js"),
    module: () => import("./console/module.js"),
    cset: () => import("./console/cset.js"),
    usage: () => import("./console/usage.js"),
    siri: () => import("./console/siri.js"),
  },
  // 打開調度台時：準備示範資料、開始讓任務往前走、接上「等你處理」的數字
  onOpen: async () => (await import("./console/boot.js")).default(),
  onClose: async () => (await import("./console/boot.js")).stop(),
});

// 檢查畫面用（自動截圖的腳本會用到）
window.__zoare = { openApp, nav };

// 網址後面的 #shop／#console：可以直接進那個 app，也可以把連結存起來或傳給別人
const HASH = { "#shop": "shop", "#console": "console" };
// 開了哪個 app，網址就跟著換（不能換就算了）
addEventListener("zoare:app", (e) => {
  const want = Object.keys(HASH).find((h) => HASH[h] === e.detail) || "";
  try { if ((location.hash || "") !== want && !(want === "" && !HASH[location.hash])) location.hash = want; } catch { /* 忽略 */ }
});
// 網址被改了（例如按瀏覽器的上一頁）：切到那個 app
addEventListener("hashchange", () => {
  const id = HASH[location.hash] || "launcher";
  if (nav.appId && nav.appId !== id) openApp(id).catch((err) => console.error(err));
});

// 換到另一個 app 的當下，換上那一個 app 自己的顏色
addEventListener("zoare:theme", applyPrefs);

/** 開始：data 是「換新版重新載入」時帶回來的狀態（平常是空的） */
function start(data) {
  const kept = data && typeof data === "object" ? data : {};
  hydrateFrom(kept.stores);
  applyPrefs();
  const fromHash = HASH[location.hash];
  const first = fromHash || (["shop", "console"].includes(kept.app) ? kept.app : "launcher");
  openApp(first, first === kept.app && kept.tab ? { tab: kept.tab } : {}).catch((err) => { console.error(err); openApp("launcher"); });
}

// 頁面換新版時：先把狀態交出去，重新載入後再接回來
const hot = window.claude?.hot;
try { hot?.snapshot?.(() => ({ stores: dumpAll(), app: nav.appId, tab: nav.tabId })); } catch { /* 沒有這個功能就算了 */ }
if (hot?.ready) hot.ready(start); else start(hot?.data);
