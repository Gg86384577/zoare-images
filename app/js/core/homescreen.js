// ZOARÉ app — 裝到手機主畫面的那一半：瀏覽器給的「直接安裝」、裝好之後才需要的幾件事。
//   安裝      安卓和電腦的 Chrome 會給一個「直接安裝」的機會（beforeinstallprompt），先收著，「裝到手機」那一頁按了才問（core/getapp.js）
//   狀態列    手機最上面那一條（時間、電量）的底色，跟畫面最上面那一塊一樣，看起來才是一整片
//   換新版    主畫面的 app 沒有「重新整理」。放了大半天再打開，自己重新載入一次，才不會一直用舊的
//   沒有網路  打開時沒有網路，給一頁看得懂的（sw.js），不是一片白
import { LIVE } from "../config.js";
import { nav, onPage } from "./app.js";
import { place } from "./place.js";

/* ---------- 直接安裝 ---------- */

let offer = null, done = false, coming = false;
const subs = new Set(), tell = () => { for (const fn of [...subs]) fn(); };
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; tell(); });
  window.addEventListener("appinstalled", () => { offer = null; done = true; coming = false; tell(); });
}
/** 瀏覽器現在能不能「按一下就裝」 */
export const canAsk = () => !!offer;
/** 這一次打開的時候裝好了 */
export const justInstalled = () => done;
/** 他按了「安裝」，手機還在裝（安卓要幾秒到半分鐘，圖示才會出現） */
export const installing = () => coming;
/** 能不能裝、裝好了沒，有變的時候叫 fn */
export const onInstall = (fn) => { subs.add(fn); return () => subs.delete(fn); };
/** 跳出手機的安裝視窗，等他按（按了安裝，installing() 就是 true） */
export async function askInstall() {
  const e = offer;
  if (!e) return;
  offer = null;                                   // 同一個機會只能問一次；他按了取消，瀏覽器之後會再給新的
  try { e.prompt(); coming = (await e.userChoice)?.outcome === "accepted" && !done; } catch { /* 跳不出來：教他自己裝 */ }
  tell();
}

/* ---------- 狀態列的底色 ---------- */

/** 顏色字串是不是整個不透明的 */
const solid = (c) => /^rgb\(/.test(c) || /^rgba\(.*,\s*1\)$/.test(c);
/** 這一頁最上面那一塊是什麼顏色：從第一塊往裡面找，第一個有底色的就是；都沒有就是整頁的底色 */
export function topColor(el, styleOf = getComputedStyle) {
  for (let x = el.scrollEl?.firstElementChild; x; x = x.firstElementChild) { const c = styleOf(x).backgroundColor; if (solid(c)) return c; }
  const c = styleOf(el).backgroundColor;
  return solid(c) ? c : "#ffffff";
}
/** iPhone（iOS 26 起）會在主畫面 app 的最上面自己糊一層，往下蓋到字標和搜尋。最上面那一條有固定住的底色，它就改成鋪那個顏色、不糊。
    放一條看不見的（.roof，css/base.css）就夠了。系統只在那一條「換成新的」的時候才重看顏色，所以每次換一條，不是改顏色 */
function roof(color) {
  const i = document.createElement("i"), old = document.querySelector("body > .roof");
  i.className = "roof"; i.setAttribute("aria-hidden", "true"); i.style.backgroundColor = color;
  if (old) old.replaceWith(i); else document.body.append(i);
}
function tint(color) {
  roof(color);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);      // 安卓看這個
  document.documentElement.style.backgroundColor = color;                                  // iPhone 看網頁的底色（iOS 26 起不看上面那個）
  document.body.style.backgroundColor = color;
}
function colorFollows() {
  let sc = null, el = null, was = "";
  const paint = () => {
    const c = el.topTint ? el.topTint() : sc && sc.scrollTop > 6 ? getComputedStyle(document.getElementById("device")).backgroundColor : topColor(el);      // 有的頁自己說（首頁）；其他的捲下去之後最上面是描圖紙，配白的
    if (c !== was) { was = c; tint(c); }
  };
  onPage((next) => {
    sc?.removeEventListener("scroll", paint);
    el = next; sc = next.scrollEl || null;
    sc?.addEventListener("scroll", paint, { passive: true });
    paint();
  });
}

/* ---------- 放很久再打開 ---------- */

const LONG = 6 * 3600e3;
/** 有沒有打到一半的字（交代的事、許願、搜尋）：重新載入會不見 */
export const typing = (boxes) => [...boxes].some((x) => /^(?:text|search|tel|email|url|textarea)$/.test(x.type) && !!x.value.trim());
/** 離開多久了、現在有沒有做到一半的事 → 要不要重新載入 */
export const isStale = (leftAt, now, busy) => leftAt > 0 && now - leftAt > LONG && !busy;
function freshAfterLong() {
  let left = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { left = Date.now(); return; }
    const busy = nav.depth > 1 || !!document.querySelector("#device .sheet") || navigator.onLine === false || typing(document.querySelectorAll("#device input, #device textarea"));      // 正在看某一頁、面板開著、沒有網路、字打到一半：先不動
    if (isStale(left, Date.now(), busy)) location.reload();
    left = 0;
  });
}

/** 打開 app 的時候叫一次：不是從主畫面打開的（瀏覽器、預覽），什麼都不做 */
export function homeApp(p = place()) {
  if (!p.home || p.packed) return;
  colorFollows();
  freshAfterLong();
  if (LIVE) navigator.serviceWorker?.register?.("sw.js").catch(() => {});      // 只管「沒有網路的時候給一頁」，不存程式、不存資料
}
