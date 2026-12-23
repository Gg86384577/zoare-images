// 調度台 — 打開時要做的事：準備示範資料、把時間對上、開始自動往前走、分頁列的「等你」數字跟著變、做完的事記進每月用量
// 正式版（LIVE）：後台是真的訂單，但 bot 還沒接上。所以不放示範的事、時間照真的走、模擬做完的也不算進用量，
// 免得假的跟真的混在一起；畫面上用 SimNote() 講清楚。
import { nav } from "../core/app.js";
import { LIVE } from "../config.js";
import { desk, seedDesk, openDesk, syncClock, startClock, inbox } from "../data/console.js";
import { collect, seedUsage } from "../data/usage.js";
import { office, todoCount, wake } from "../data/office.js";

const HALF = 30 * 60e3, HALF_DAY = 12 * 3600e3;
let wired = false;
let lastRev = -1;

/** 分頁列：「總覽」上顯示 bot 有幾件等你、「後台」上顯示客人的訂單有幾件等你 */
export function syncBadges() {
  nav.badge("overview", inbox().length);
  nav.badge("office", todoCount(office.get().data));
}

/** 內容有變才會進來（時鐘每秒走一格不算）：數字更新、剛做完的記進用量 */
function changed(s) {
  if (s.rev === lastRev) return;
  lastRev = s.rev;
  if (!LIVE) collect();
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
  if (LIVE) openDesk(); else collect({ fresh: seedDesk() });
  if (!wired) { wired = true; desk.subscribe(changed); office.subscribe(syncBadges); }
  catchUp();
  if (!LIVE) seedUsage();
  startClock({ real: !!LIVE });
  syncBadges();
  wake();                                                  // 訂單在背後先拿，不用等它
}
