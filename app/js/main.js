// ZOARÉ app — 入口：註冊「入口頁、客人版、調度台」三個 app，然後打開入口頁。
// 一個畫面一個檔（js/shop、js/seller、js/console），第一次用到才載入。
import "./core/compat.js";      // 要排第一個：先把舊 iPhone 沒有的東西補上
import { registerApp, openApp, nav } from "./core/app.js";
import { watchFocus } from "./core/keepfocus.js";
import { dumpAll, hydrateFrom } from "./core/store.js";
import { applyPrefs } from "./data/prefs.js";

registerApp({
  id: "launcher",
  home: "launcher",
  routes: { launcher: () => import("./launcher.js") },
});

registerApp({
  id: "shop",
  tabs: [
    { id: "home", label: "首頁", icon: "home", route: "home" },
    { id: "browse", label: "逛逛", icon: "catalog", route: "browse" },
    { id: "mall", label: "我的商城", icon: "store", route: "mall" },
    { id: "cart", label: "購物車", icon: "cart", route: "cart" },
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

let opened;                                  // 第一個畫面開好了，才接外面帶進來的話
const ready = new Promise((r) => { opened = r; });
/**
 * 外面帶進來的一句話（iPhone 捷徑、安裝版的 Siri、別人傳的連結）：打開調度台，把話放進「用講的」面板，看懂給他看。
 * 連結誰都可以傳，所以這裡只負責「放進去」：一定要他自己按「照這樣做」，才會存規矩、才會開始做事。
 * 他看過、面板關掉了才回傳 true：安裝版收著好幾句的時候，靠這個一句一句交，沒看過的不會弄丟（left＝後面還有幾句）。
 */
async function say(text, left = 0) {
  await ready;
  try {
    const { openVoice } = await import("./console/voice.js");
    if (nav.appId !== "console") await openApp("console");
    await new Promise((onClose) => openVoice({ text, from: "link", left: Math.trunc(left) || 0, onClose }));
    return true;
  } catch (err) { console.error(err); return false; }
}
/** 網址裡有帶話就拿出來，順手把網址清乾淨：重新整理、按上一頁都不會再來一次。沒帶話回傳 null（平常不用載入調度台的東西） */
async function sayInUrl() {
  if (!/[?&]say=/i.test(location.href)) return null;
  const got = (await import("./data/say.js")).sayFromUrl(location.href);
  if (got) try { history.replaceState(history.state, "", got.clean); } catch { /* 有的地方不給改網址 */ }
  return got;
}

// say 給安裝版交話進來用（native/ 裡的程式會叫它）；openApp、nav 給自動截圖的腳本用
window.__zoare = { openApp, nav, say };

// 網址後面的 #shop／#console：可以直接進那個 app，也可以把連結存起來或傳給別人
const HASH = { "#shop": "shop", "#console": "console" };
// 開了哪個 app，網址就跟著換（不能換就算了）
addEventListener("zoare:app", (e) => {
  const want = Object.keys(HASH).find((h) => HASH[h] === e.detail) || "";
  try { if ((location.hash || "") !== want && !(want === "" && !HASH[location.hash])) location.hash = want; } catch { /* 忽略 */ }
});
// 網址被改了（例如按瀏覽器的上一頁，或捷徑又帶一句話進來）：切到那個 app
addEventListener("hashchange", async () => {
  const got = await sayInUrl();
  if (got) { say(got.text); return; }
  const id = HASH[location.hash] || "launcher";
  if (nav.appId && nav.appId !== id) openApp(id).catch((err) => console.error(err));
});

// 按鈕重畫了，旁白、鍵盤的游標停到新的那一顆
watchFocus(document.getElementById("device"));

// 換到另一個 app 的當下，換上那一個 app 自己的顏色
addEventListener("zoare:theme", applyPrefs);

/** 開始：data 是「換新版重新載入」時帶回來的狀態（平常是空的） */
async function start(data) {
  const kept = data && typeof data === "object" ? data : {};
  hydrateFrom(kept.stores);
  applyPrefs();
  const got = await sayInUrl();
  const fromHash = got ? "console" : HASH[location.hash];
  const first = fromHash || (["shop", "console"].includes(kept.app) ? kept.app : "launcher");
  await openApp(first, first === kept.app && kept.tab ? { tab: kept.tab } : {}).catch((err) => { console.error(err); return openApp("launcher"); });
  opened();
  if (got) say(got.text);
}

// 頁面換新版時：先把狀態交出去，重新載入後再接回來
const hot = window.claude?.hot;
try { hot?.snapshot?.(() => ({ stores: dumpAll(), app: nav.appId, tab: nav.tabId })); } catch { /* 沒有這個功能就算了 */ }
if (hot?.ready) hot.ready(start); else start(hot?.data);
