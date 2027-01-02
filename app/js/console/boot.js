// 調度台 — 打開時要做的事：準備示範資料、把時間對上、開始自動往前走、分頁列的「等你」數字跟著變、做完的事記進每月用量和共用記憶
// 正式版（LIVE）：後台是真的訂單，事情由接上的 AI 真的去做（live/bots.js 放分配表、拿回報）。所以不放示範的事、時間照真的走；
// 沒有 AI 回報就不會變成「做完」。還沒接上哪一家的時候，畫面上用 SimNote() 講清楚。
import { nav } from "../core/app.js";
import { takeStart } from "../core/landing.js";
import { place } from "../core/place.js";
import { toast } from "../core/sheet.js";
import { usePush } from "../core/push.js";
import { LIVE } from "../config.js";
import { desk, seedDesk, openDesk, resetDesk, syncClock, startClock, setReal, inbox, tell } from "../data/console.js";
import { memory, fileAway, seedMemory, settle } from "../data/memory.js";
import { collect, seedUsage, usage } from "../data/usage.js";
import { dailyRows, layDaily, replan } from "../data/daily.js";
import { office, todoCount, wake, resetOffice } from "../data/office.js";

const HALF = 30 * 60e3, HALF_DAY = 12 * 3600e3;
let wired = false, quiet = false;      // quiet＝正在放示範資料，等放好再一起算
let lastRev = -1;

/** 分頁列：「總覽」上顯示 bot 有幾件等你、「後台」上顯示客人的訂單有幾件等你 */
export function syncBadges() {
  nav.badge("overview", inbox().length);
  nav.badge("office", todoCount(office.get().data));
}

/** 內容有變才會進來（時鐘每秒走一格不算）：數字更新、剛做完的記進用量 */
function changed(s) {
  if (quiet || s.rev === lastRev) return;
  lastRev = s.rev;
  collect();
  for (const p of fileAway().opened) tell("project", `自動開了「${p.name}」專案：${p.holds}都放這裡`);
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

/** 放好示範的事和記憶（已經放過的不會再放一次） */
function lay() {
  const fresh = seedDesk(Date.now(), { daily: dailyRows(Date.now(), { shown: true }) });
  layDaily();
  collect({ fresh });
  settle();
  seedMemory();
  fileAway({ fresh });
}
/** 重設示範資料：事情、共用記憶、後台的示範訂單都回到一開始 */
export function startOver() {
  const back = keep(), shop = resetOffice();
  quiet = true;
  resetDesk();
  memory.reset();
  lay();
  quiet = false;
  lastRev = desk.get().rev;
  syncClock();
  syncBadges();
  return () => { back(); shop.then((undo) => undo()); };
}
/** 正式版：把交代過的事清空，客人的訂單在後台，不會動到。回傳：全部拿回來 */
export function emptyDesk() {
  const back = keep(), got = new Map(desk.get().recurring.map((r) => [r.id, r.got]));      // got＝AI 的回報收到哪裡了：清空之後不要把以前做過的又收一次
  resetDesk();
  openDesk();
  layDaily();
  desk.set({ recurring: desk.get().recurring.map((r) => (got.get(r.id) ? { ...r, got: got.get(r.id) } : r)) });
  syncBadges();
  return back;
}
/** 你自己加的東西：交代的事、固定排程、規矩、記的事、開的專案（每一件一個字串）。每天自動做的那幾條本來就有，你調過多久一次的才算 */
export function madeByYou() {
  const d = desk.get(), m = memory.get(), turns = new Set(d.recurring.map((r) => r.text));
  return [...d.skills.map((k) => `規矩 ${k.raw || k.name}`), ...d.recurring.filter((r) => !r.daily || r.own || r.lean).map((r) => (r.daily ? `${r.text} ${r.rule.text}${r.lean || ""}` : r.text)), ...d.tasks.filter((t) => !turns.has(t.raw)).map((t) => `交代 ${t.raw}`), ...m.notes.filter((n) => n.by === "you").map((n) => `記住 ${n.text}`), ...m.projects.map((p) => `專案 ${p.name}`)];
}
/** 記住調度台和共用記憶現在的樣子。回傳：換回這個樣子（時間照現在的走） */
function keep() {
  const was = JSON.stringify([desk.get(), memory.get()]);
  return () => {
    const [d, m] = JSON.parse(was);
    quiet = true;
    memory.set(m);
    desk.set(d);
    quiet = false;
    lastRev = desk.get().rev;
    catchUp(LIVE ? Date.now() : d.clock);
    syncBadges();
  };
}

/** 裝到手機：原本那邊（LINE、瀏覽器）交代過的事，主畫面的 app 第一次打開時拿進來（live/bag.js）。moved＝剛從 LINE 換到手機的瀏覽器 */
async function bringOver(moved) {
  const o = await import("../live/office.js");
  if (!o.ready()) return;
  const found = await o.bag.fetch(moved);
  if (!found) return;
  let say = "", icon = "check";
  try { say = (await import("../live/bag.js")).movedText(found.put()); } catch { say = "原本交代過的事太多，這裡放不下，先留在原本的地方"; icon = "alert"; }
  if (say) setTimeout(() => toast(say, { icon, ms: 4200 }), 900);
}

/** 每天自動做的多久一次看用量：他填了新的用量，下一次馬上照新的算 */
let looks = null;
function lookAgain(s) {
  if (s.looks === looks) return;
  looks = s.looks;
  replan();
}

export default async function boot() {
  const start = takeStart();
  setReal(!!LIVE);
  if (LIVE) { await bringOver(start?.b === "1").catch((err) => console.error(err)); openDesk(); layDaily(); } else lay();
  if (!wired) { wired = true; desk.subscribe(changed); office.subscribe(syncBadges); usage.subscribe(lookAgain); }
  catchUp();
  if (!LIVE) seedUsage();
  lookAgain(usage.get());
  startClock({ real: !!LIVE });
  syncBadges();
  wake();                                                  // 訂單在背後先拿，不用等它
  if (LIVE) { const o = await import("../live/office.js"); usePush({ path: "/admin/api/push", headers: () => ({ "x-admin": o.key() }), open: () => import("../live/bots.js").then((m) => m.sync()) }); }      // 要等：總覽上要不要放「打開手機通知」看這個
  if (LIVE) import("../live/bots.js").then((m) => m.start({ say: (text, left) => window.__zoare.say(text, left, true) }), (err) => console.error(err));      // 分配表、AI 的回報也是
  return start?.go === "install" && !place().home ? { push: { route: "install", params: { moved: start.b === "1", tried: !!start.tried } } } : null;
}
