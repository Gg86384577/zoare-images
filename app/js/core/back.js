// ZOARÉ app — 手機的「返回」（安卓最下面那一顆、從邊邊滑進來，電腦瀏覽器的上一頁）：退一步，不是整個關掉。
// app 換頁不換網址，瀏覽器不知道裡面疊了幾層，一按返回就離開了。所以每疊一層，就在瀏覽器那邊也放一格：
//   疊一層    打開一頁、打開一個面板、離開第一個分頁（從「購物車」按返回，先回首頁）
//   按返回    瀏覽器少一格 → 這裡退一步：關掉面板；沒有面板就跟按左上角的「←」一樣；第一層就回第一個分頁；都沒有了才真的離開
//   自己退的  按了「←」、關掉面板：瀏覽器多出來的那幾格也退掉
// iPhone 不用這個：它沒有返回鍵，從邊邊滑進來會先滑出一張舊畫面的照片，跟 app 自己翻頁的動態打架。
import { nav, onMove } from "./app.js";
import { sheetCount, closeTopSheet, onSheet } from "./sheet.js";
import { place } from "./place.js";

const LOCK = 340, LOST = 1200;            // LOCK：換頁的 0.3 秒內不收下一次（core/app.js 的 lock），等它好了再退一次；LOST：叫瀏覽器退、一直沒有回應

/** 有幾層。depth＝這個分頁疊了幾頁，first＝是不是第一個分頁，sheets＝開著幾個面板 */
export const levels = ({ depth, first, sheets }) => Math.max(0, depth - 1) + (first ? 0 : 1) + sheets;

/**
 * 讓瀏覽器那邊的格數跟著 app 走。測試給假的 history；平常用下面的 followBack()。
 *   want() 現在有幾層｜step() 退一步，回傳有沒有退成（剛好在換頁的時候退不了）
 * 每一格記著自己是第幾格（state.zo）。回傳 { follow（app 裡面的層數變了）, onPop（瀏覽器換了一格）}
 */
export function backKeeper({ history, want, step, later = setTimeout }) {
  let have = Number(history.state?.zo) || 0, going = 0, turn = 0, queued = false;                 // have＝瀏覽器現在在第幾格；going＝自己叫它退、還沒退完的是哪一次
  history.replaceState({ ...history.state, zo: have }, "");
  function level() {
    if (going) return;
    const n = want();
    try {
      while (have < n) { history.pushState({ zo: have + 1 }, ""); have++; }
      if (have > n) {
        const mine = (going = ++turn);
        history.go(n - have);
        later(() => { if (going === mine) { going = 0; have = Number(history.state?.zo) || 0; } }, LOST);
      }
    } catch { /* 有的瀏覽器嫌換得太快，不給放：這一次先不管，下次再對 */ }
  }
  /** 同一下做的事一起算：關面板、同時打開一頁，加起來一格都沒變 */
  const follow = () => { if (!queued) { queued = true; Promise.resolve().then(() => { queued = false; level(); }); } };
  function back(again = false) {
    if (step() || again) follow();
    else later(() => { if (want() > have) back(true); else follow(); }, LOCK);
  }
  return {
    follow,
    onPop(state) {
      if (state?.zo == null) { history.replaceState({ ...state, zo: have }, ""); return; }        // 不是我們放的（網址後面換了 #…）：當作還在同一格
      have = Number(state.zo) || 0;
      if (going) { going = 0; follow(); } else if (want() > have) back(); else follow();          // 比現在還多格＝按了「下一頁」：那一頁已經收掉了，退回來
    },
  };
}

/** 打開 app 的時候叫一次。firstTab＝第一個分頁的名字 */
export function followBack(firstTab, p = place()) {
  if (p.os === "ios" || p.framed || typeof window === "undefined") return;
  const at = () => `${nav.tabId} ${nav.depth} ${sheetCount()}`;
  const step = () => {
    const was = at(), arrow = nav.depth > 1 && nav.shown?.querySelector(":scope > .navbar .nav-back");
    if (sheetCount()) closeTopSheet();
    else if (arrow) arrow.click();                                          // 跟按「←」走同一條路：有的頁要先問「還沒存，要離開嗎」
    else if (nav.depth > 1) nav.pop();
    else if (nav.tabId !== firstTab) (nav.canBack ? nav.back() : nav.tab(firstTab));
    return at() !== was;
  };
  let keeper;
  try { keeper = backKeeper({ history: window.history, step, want: () => levels({ depth: nav.depth, first: !nav.tabId || nav.tabId === firstTab, sheets: sheetCount() }) }); }
  catch { return; }                                                         // 不給改的地方：跟以前一樣
  window.addEventListener("popstate", (e) => keeper.onPop(e.state));
  onMove(keeper.follow);
  onSheet(keeper.follow);
}
