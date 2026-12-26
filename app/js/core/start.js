// ZOARÉ app — 開機：套上顏色、接回上次的狀態、打開 app。
// 客人的商城（js/main-shop.js）和老闆的調度台（js/main-desk.js）是兩個 app，各有自己的入口頁，都用這一支開。
import { openApp, nav } from "./app.js";
import { watchFocus } from "./keepfocus.js";
import { dumpAll, hydrateFrom } from "./store.js";
import { homeApp } from "./homescreen.js";
import { followBack } from "./back.js";
import { applyPrefs } from "../data/prefs.js";

/** startApp(def)：def 的寫法看 app.js 的 openApp。回傳的 Promise 在第一個畫面開好時完成 */
export function startApp(def) {
  window.__zoare = { nav };                              // 給自動檢查畫面的腳本用；調度台另外加上 say（給安裝版的 Siri 用）
  watchFocus(document.getElementById("device"));         // 按鈕重畫了，旁白、鍵盤的游標停到新的那一顆
  homeApp();                                             // 從主畫面的圖示打開的：狀態列的顏色、放很久再打開、沒有網路
  followBack(def.tabs[0].id);                            // 安卓的返回鍵、電腦的上一頁：退一步，不是整個關掉
  return new Promise((opened) => {
    /** data 是「換新版重新載入」時帶回來的狀態（平常是空的） */
    const start = async (data) => {
      const kept = data && typeof data === "object" ? data : {};
      hydrateFrom(kept.stores);
      applyPrefs();
      await openApp(def, { tab: kept.tab }).catch((err) => { console.error(err); return openApp(def); });
      opened();
    };
    // 頁面換新版時：先把狀態交出去，重新載入後再接回來
    const hot = window.claude?.hot;
    try { hot?.snapshot?.(() => ({ stores: dumpAll(), tab: nav.tabId })); } catch { /* 沒有這個功能就算了 */ }
    if (hot?.ready) hot.ready(start); else start(hot?.data);
  });
}
