// 調度台 — 打開時要做的事：準備示範資料、把時間對上、開始自動往前走、分頁列的「等你」數字跟著變、做完的事記進每月用量
import { nav } from "../core/app.js";
import { desk, seedDesk, syncClock, startClock, stopClock, inbox } from "../data/console.js";
import { collect, seedUsage } from "../data/usage.js";

const HALF = 30 * 60e3, HALF_DAY = 12 * 3600e3;
let wired = false;
let lastRev = -1;

/** 分頁列：「總覽」上顯示等你處理幾件 */
export function syncBadges() {
  if (nav.appId !== "console") return;
  nav.badge("overview", inbox().length);
}

/** 內容有變才會進來（時鐘每秒走一格不算）：數字更新、剛做完的記進用量 */
function changed(s) {
  if (s.rev === lastRev) return;
  lastRev = s.rev;
  collect();
  syncBadges();
}

/**
 * 補上離開的這段時間。每次只補半小時：調度台只留最近做完的幾件，一口氣補半天，前面做完的會來不及記進用量就被收掉。
 * 離開超過半天的，跟原本一樣只補前半天做的事，再把時間對到現在。
 */
function catchUp(now = Date.now()) {
  const from = desk.get().clock, end = Math.min(now, from + HALF_DAY);
  if (from) for (let t = from + HALF; t < end + HALF; t += HALF) syncClock(Math.min(t, end));
  if (from && end < now) desk.set({ clock: now });
  else syncClock(now);
}

export default async function boot() {
  const fresh = seedDesk();
  collect({ fresh });
  if (!wired) { wired = true; desk.subscribe(changed); }
  catchUp();
  seedUsage();
  startClock();
  syncBadges();
}

/** 離開調度台：示範時間先停（回來時會自動補上這段時間） */
export const stop = () => stopClock();
