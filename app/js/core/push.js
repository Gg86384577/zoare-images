// ZOARÉ app — 手機通知（跳在鎖定畫面上的那一種）。商城和 QBI bot 共用；伺服器那一半在 app-push.js，收到之後怎麼跳在 sw.js。
//
//   iPhone：要先裝到主畫面、從主畫面的圖示打開，才給開通知（iOS 16.4 起，是 Apple 的規定）。安卓、電腦的瀏覽器直接就能開。
//   usePush({ path, headers, open })   這個 app 的通知登記在哪裡、點了通知要去哪（boot.js 打開時接上）
//   pushNow()   off 還沒開｜on 開著｜home 要先裝到手機｜blocked 手機的設定裡關掉了｜none 這裡沒有（不用放那一列）
//   turnPush(true／false)   要在「點一下」的當下呼叫，手機才會問他允不允許
import { LIVE } from "../config.js";
import { ask } from "../live/api.js";
import { place } from "./place.js";
import { html } from "./dom.js";
import { icon } from "./icons.js";
import { toast } from "./sheet.js";

const KEY = "zo_push" + (globalThis.location?.pathname?.startsWith("/desk") ? "_desk" : ""), AGAIN = 7 * 86400e3;
const G = globalThis, subs = new Set();
let app = null, state = "none", busy = false;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (x) => { try { if (x) localStorage.setItem(KEY, JSON.stringify(x)); else localStorage.removeItem(KEY); } catch { /* 存不了：下次打開再登記一次 */ } };
const able = () => !!(G.navigator?.serviceWorker && G.PushManager && G.Notification);

export function stateOf({ live, here, can, allow, on }) {
  if (!live || here.packed || here.framed) return "none";
  if (!can) return here.os === "ios" && !here.home ? "home" : "none";
  return allow === "denied" ? "blocked" : allow === "granted" && on ? "on" : "off";
}
const look = () => { const was = state; state = app ? stateOf({ live: !!LIVE, here: place(), can: able(), allow: G.Notification?.permission, on: !!load().on }) : "none"; if (was !== state) for (const fn of [...subs]) fn(state); return state; };
export const pushNow = () => state;
export const onPush = (fn) => { subs.add(fn); return () => subs.delete(fn); };

const send = (body) => ask(app.path, { body, headers: app.headers() });
const worker = async () => { await navigator.serviceWorker.register("sw.js"); return navigator.serviceWorker.ready; };
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
/** 跟手機登記這一台，再告訴伺服器 */
async function join(hello) {
  const reg = await worker(), { k } = await send({}), want = { userVisibleOnly: true, applicationServerKey: bytes(k) };
  let sub = await reg.pushManager.getSubscription();
  if (sub && load().k !== k) { await sub.unsubscribe(); sub = null; }      // 鑰匙換過了：舊的那一個收不到
  sub ||= await reg.pushManager.subscribe(want);
  const { sent } = await send({ sub: sub.toJSON(), hello });
  save({ on: true, k, at: Date.now() });
  return sent;
}

/** 打開、關掉。回傳現在的樣子 */
export async function turnPush(on) {
  if (busy || !app) return state;
  busy = true;
  try {
    if (on) {
      if ((await Notification.requestPermission()) !== "granted") { toast(Notification.permission === "denied" ? "手機的設定裡關掉了，要到那裡打開" : "還沒打開，按「允許」才會收到", { icon: "bell" }); return look(); }
      const sent = await join(true);
      toast(sent === 0 ? "通知打開了，可是試的那一則沒送出去。關掉再開一次試試" : "通知打開了，馬上會跳一則給你看", { icon: "bell", ...(sent === 0 && { ms: 4200 }) });
    } else { await dropPush(); toast("這支手機不會再跳通知了", { icon: "bell" }); }
  } catch (e) { console.error(e); toast(e.known ? e.message : "通知沒有打開，再按一次試試", { icon: "alert" }); } finally { busy = false; look(); }
  return state;
}
/** 這一台不要了（關掉、登出）：先跟伺服器說，再把手機的登記撤掉；沒說成也沒關係，撤掉之後就送不到了 */
export async function dropPush() {
  if (!app || !load().on) return;
  const said = app.headers();
  save(null); look();
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await Promise.all([ask(app.path, { body: { off: sub.endpoint }, headers: said, ms: 8000 }).catch(() => {}), sub.unsubscribe()]);
  } catch { /* 手機不給撤：伺服器那邊已經拿掉了 */ }
}

/** 打開 app 的時候接上。本來就開著的：手機偷偷換掉登記、很久沒報的，安靜地再登記一次 */
export function usePush({ path, headers, open }) {
  const first = !app;
  app = { path, headers, open };
  if (look() === "on") worker().then((reg) => reg.pushManager.getSubscription()).then((sub) => (!sub || Date.now() - (load().at || 0) > AGAIN ? join(false) : null)).catch((e) => console.error(e));
  if (!first) return;
  navigator.serviceWorker?.addEventListener?.("message", (e) => { if (typeof e.data?.go === "string") app.open(e.data.go); });      // app 開著的時候點了通知
  G.document?.addEventListener?.("visibilitychange", () => { if (!document.hidden) look(); });      // 剛去手機的設定裡改過
}

/** 設定裡那一列寫什麼 */
export const pushSay = (s = state) => ({ on: "開著。點一下關掉", off: "點一下打開，再按「允許」", home: "先裝到手機，從主畫面打開才能收", blocked: "手機關掉了：到「設定」的「通知」裡打開" })[s] || "";
/** 按那一列。install＝去「裝到手機」 */
export const tapPush = (install) => (state === "home" ? install() : state === "blocked" ? toast(pushSay(), { icon: "bell", ms: 4200 }) : turnPush(state !== "on"));
/** 還沒打開的時候放在別的頁面上的那一列（跟「裝到手機」同一個樣子） */
export const PushRow = ({ img, text, onClose }) => html`<div class="ga-row"><button class="ga-go" type="button" @click=${(e) => { const row = e.currentTarget.closest(".ga-row"); turnPush(true).then((s) => { if (s === "on") onClose(row, true); }); }}><img src=${img} alt=""><span class="col grow"><b class="t-body t-strong">打開手機通知</b><span class="t-caption t-2">${text}</span></span></button>
  <button class="icon-btn" type="button" aria-label="不用了，收起來" @click=${(e) => onClose(e.currentTarget.closest(".ga-row"), false)}>${icon("x")}</button></div>`;
