// ZOARÉ 調度台（老闆用的 app）— 入口：desk.html
// 一個畫面一個檔（js/console），第一次用到才載入。
import "./core/compat.js";      // 要排第一個：先把舊 iPhone 沒有的東西補上
import { startApp } from "./core/start.js";

const opened = startApp({
  id: "console",
  tabs: [
    { id: "overview", label: "總覽", icon: "radar", route: "overview" },
    { id: "office", label: "後台", icon: "store", route: "office" },
    { id: "give", label: "交代", icon: "plus", route: "give", main: true },
    { id: "tree", label: "進度", icon: "tree", route: "tree", also: ["schedule"] },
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
    // 後台：客人的訂單、叫貨、寄貨、營業額
    office: () => import("./console/office.js"),
    orders: () => import("./console/office-orders.js"),
    order: () => import("./console/office-order.js"),
    pools: () => import("./console/office-pools.js"),
    pool: () => import("./console/office-pool.js"),
    ship: () => import("./console/office-ship.js"),
    people: () => import("./console/office-people.js"),
    sales: () => import("./console/office-sales.js"),
    payset: () => import("./console/office-set.js"),
  },
  // 打開時：準備示範資料、開始讓任務往前走、接上「等你處理」的數字
  onOpen: async () => (await import("./console/boot.js")).default(),
});

/**
 * 外面帶進來的一句話（iPhone 捷徑、安裝版的 Siri、別人傳的連結）：把話放進「用講的」面板，看懂給他看。
 * 連結誰都可以傳，所以這裡只負責「放進去」：一定要他自己按「照這樣做」，才會存規矩、才會開始做事。
 * 他看過、面板關掉了才回傳 true：安裝版收著好幾句的時候，靠這個一句一句交，沒看過的不會弄丟（left＝後面還有幾句）。
 */
async function say(text, left = 0) {
  await opened;
  try {
    const { openVoice } = await import("./console/voice.js");
    await new Promise((onClose) => openVoice({ text, from: "link", left: Math.trunc(left) || 0, onClose }));
    return true;
  } catch (err) { console.error(err); return false; }
}
/** 網址裡有帶話就拿出來，順手把網址清乾淨：重新整理、按上一頁都不會再來一次 */
async function sayInUrl() {
  if (!/[?&#]say=/i.test(location.href)) return;
  const got = (await import("./data/say.js")).sayFromUrl(location.href);
  if (!got) return;
  try { history.replaceState(history.state, "", got.clean); } catch { /* 有的地方不給改網址 */ }
  say(got.text);
}
window.__zoare.say = say;                   // 安裝版的 Siri 從這裡把話交進來（native/）
addEventListener("hashchange", sayInUrl);   // 調度台開著的時候，捷徑又帶一句話進來
sayInUrl();
