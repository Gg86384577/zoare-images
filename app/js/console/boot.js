// 調度台 — 打開時要做的事：準備示範資料、把時間對上、開始自動往前走、分頁列的「等你」數字跟著變
import { nav } from "../core/app.js";
import { desk, seedDesk, syncClock, startClock, stopClock, inbox } from "../data/console.js";

let wired = false;
let lastRev = -1;

/** 分頁列：「總覽」上顯示等你處理幾件 */
export function syncBadges() {
  if (nav.appId !== "console") return;
  nav.badge("overview", inbox().length);
}

export default async function boot() {
  seedDesk();
  syncClock();
  startClock();
  syncBadges();
  if (!wired) {
    wired = true;
    desk.subscribe((s) => { if (s.rev !== lastRev) { lastRev = s.rev; syncBadges(); } });
  }
}

/** 離開調度台：示範時間先停（回來時會自動補上這段時間） */
export const stop = () => stopClock();
