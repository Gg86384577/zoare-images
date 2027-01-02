// QBI bot — 跟各家 AI 接上的那一頭：把分配表放到伺服器、把它們的回報拿回來（放什麼、怎麼收在 data/work.js；伺服器是 app-bots.js）
//
// 什麼時候放：事情有變，等 7 秒沒有再變才放（提示上的「復原」是 6 秒，按了復原就當作沒發生）；離開畫面的那一刻馬上放。
//            資料庫一天能寫的次數有限（訂單也要用），AI 自己做出來的變化伺服器本來就知道，不重放。
// 什麼時候拿：打開、回到畫面的時候；剛交代完、有人正在做的時候一分鐘一次，平常三分鐘一次；不在畫面上就不拿。
// 先拿再放：手機沒打開的時候做好的，是照上一張分配表做的，要先收回來。
//
// 網頁和手機 app（native/brain）都用這一份，所以不碰畫面上的東西。
import { ask, at } from "./api.js";
import { key } from "./office.js";
import { nav } from "../core/app.js";
import { sp } from "../core/format.js";
import { toast } from "../core/sheet.js";
import { createStore } from "../core/store.js";
import { desk, tell } from "../data/console.js";
import { crew, getAi, kindName } from "../data/crew.js";
import { memory } from "../data/memory.js";
import { usage } from "../data/usage.js";
import { link, planForBots, marksOf, stale, applyWork } from "../data/work.js";

const URL_ = "/admin/api/bots", WAIT = 7000, SOON = 60e3, LATER = 180e3, LIVELY = 5 * 60e3, AGAIN = 20 * 3600e3, BACK = 10 * 60e3;
/** 對 iPhone 內建的 Siri 說的（伺服器 app-said.js）：從伺服器收走、還沒給他看過的那幾句。存著，看到一半關掉也不會不見 */
const heard = createStore("siri", { url: "", list: [] }, { version: 1 });
let hear = null, showing = false;
let line = Promise.resolve(), poll = 0, hold = 0, looked = false, lively = 0, last = 0, wired = false;

const send = (opt = {}, since = Math.max(0, link.get().at - BACK)) => ask(`${URL_}?since=${since}`, { headers: { "x-admin": key() }, ms: 30000, ...opt });
const hidden = () => typeof document !== "undefined" && !!document.hidden;
const newDev = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

/** 收下伺服器回的。有一份成果的全文沒拿到（這支手機沒記過）就整份再拿一次 */
async function take(a) {
  const other = a.plan && a.plan.dev !== link.get().dev ? a.plan.at : 0;
  let got = applyWork(a);
  welcome(got.fresh);
  if (got.again) { got = applyWork(await send({}, 0)); welcome(got.fresh); }
  link.set({ other, error: "" });
  if (a.siri !== undefined) heard.set({ url: a.siri });
  if (hear && a.said?.length && !other) await collect(a.said);
  looked = true; last = Date.now();
  return a;
}
/** 收走：伺服器說「給你」的才算（兩支手機同時開著，只有一支會做）。做好的寫進動態，還沒做的一句一句照平常交代的做 */
async function collect(said) {
  const { said: mine = [] } = await send({ method: "PUT", body: { said: said.map((x) => x.i) } }), got = said.filter((x) => mine.includes(x.i));
  for (const x of got) if (x.r) tell("siri", sp(`${x.s === "done" ? "你對 Siri 說的做好了" : "Claude 對你說的那件事有建議"}：「${x.t}」${x.r}`));
  heard.set({ list: [...heard.get().list, ...got.filter((x) => x.s !== "done").map((x) => x.t)].slice(-30) });
  show();
}
async function show() {
  if (showing || !hear || hidden()) return;
  showing = true;
  try { while (heard.get().list.length && !hidden()) { const [t, ...rest] = heard.get().list; if (!(await hear(t, rest.length))) break; heard.set({ list: heard.get().list.slice(1) }); } } finally { showing = false; }
}
/** 捷徑要用的網址。沒有就開一個；fresh＝換一個新的，舊的馬上不能用 */
export const siriUrl = () => heard.get().url;
export async function siriKey(fresh = false) {
  const a = await send({ method: "PUT", body: { ai: "siri", fresh } });
  await take(a);
  return siriUrl();
}
/** 新的專案、新的 Code 自己報到了：說一聲，動態裡也留一筆 */
function welcome(bots) {
  for (const b of bots) tell("bot", sp(`多了一個 bot：${b.from.full}（${getAi(b.ai)?.name || "AI"}的${kindName(b)}）`));
  if (bots.length) toast(bots.length > 1 ? `多了 ${bots.length} 個 bot` : `多了一個 bot：${bots[0].name}`, { icon: "bot", action: "看", onAction: () => nav.tab("bots") });
}

/** 做一輪。mine＝改由這支手機分配；look＝沒有東西要放也去看一下 */
async function round({ mine = false, look = true } = {}) {
  clearTimeout(poll);
  try {
    if (!key()) { link.set({ error: "login" }); return false; }
    if (!link.get().dev) link.set({ dev: newDev() });
    let a = looked ? null : await take(await send());
    const s = link.get(), on = Object.keys(s.urls).length > 0 || !!siriUrl();      // 一家都還沒接的時候不用放
    if (mine || (on && !s.other)) {
      const plan = planForBots(), marks = marksOf(plan);
      if (mine || !s.sentAt || (a && a.plan?.rev !== s.rev) || Date.now() - s.sentAt > AGAIN || stale(marks)) {
        const rev = s.rev + 1;
        a = await send({ body: { plan: { ...plan, rev, dev: s.dev }, take: mine } });
        link.set({ sent: marks, sentAt: Date.now(), rev });
        await take(a);
      }
    }
    if (!a && look && on) await take(await send());
    return true;
  } catch (e) {
    if (e.data?.other) link.set({ other: e.data.at || 1, error: "" });
    else link.set({ error: e.login ? "login" : e.message });
    return false;
  } finally { arm(); }
}
/** 一次只做一輪，後面的排隊 */
export function sync(opt) {
  const job = line.then(() => round(opt));
  line = job.catch(() => {});
  return job;
}
/** 排下一次去看的時間 */
function arm() {
  clearTimeout(poll);
  if (hidden() || (!Object.keys(link.get().urls).length && !siriUrl()) || link.get().error === "login") return;
  const busy = desk.get().tasks.some((t) => t.steps.some((x) => x.lease));
  poll = setTimeout(() => { if (!hidden()) sync(); }, busy || Date.now() - lively < LIVELY ? SOON : LATER);
}
/** 有變：等一下再放（這段時間按了復原就沒事） */
function stir() {
  lively = Date.now();
  clearTimeout(hold);
  hold = setTimeout(() => { hold = 0; sync({ look: false }); }, WAIT);
}

/** 換這支手機來分配 */
export const takeOver = () => sync({ mine: true });
/** 一家（或好幾家）AI 的網址：沒有就開一個；fresh＝換一個新的，舊的馬上不能用；off＝停用 */
export async function address(ai, { fresh = false, off = false } = {}) {
  const a = await send({ method: "PUT", body: { ai, fresh, off } });
  await take(a);
  sync({ look: false });
  return a.urls || {};
}

/** Claude 排程的網址、鑰匙：收好之後，一有事伺服器就馬上叫它。回傳 { on 兩樣都有了, need 還缺的 } */
export async function keepWake(text) {
  const a = await send({ method: "PUT", body: { wake: text } });
  await take(a);
  if (a.wake?.on) sync({ look: false });
  return a.wake || { on: false, need: [] };
}

/** 交代的時候附的圖片：放到伺服器，回傳代號；看的網址是 picUrl(代號) */
export const keepPic = async (data) => (await send({ method: "PUT", body: { pic: data } })).pic;
export const picUrl = (id) => at(`/bot/pic/${id}`);

/** 打開調度台的時候叫一次 */
export function start({ say = null } = {}) {
  if (wired) return;
  wired = true;
  hear = say;
  let rev = desk.get().rev;
  desk.subscribe((s) => { if (s.rev !== rev) { rev = s.rev; stir(); } });      // 時鐘每秒走一格不算
  for (const s of [crew, memory, usage]) s.subscribe(stir);
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => {
    if (hidden()) { clearTimeout(poll); if (hold) { clearTimeout(hold); hold = 0; sync({ look: false }); } }
    else { lively = Date.now(); show(); if (Date.now() - last > 20e3) sync(); else arm(); }
  });
  lively = Date.now();
  sync();
  show();
}
