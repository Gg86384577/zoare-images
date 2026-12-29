// ZOARÉ 商城（正式版）— 三種登入，手機這一半。伺服器那一半是 app-who.js；要說的話在 data/who.js，畫面在 shop/login.js、shop/who.js。
//
//   begin(way, { want, to })   去登入。先想一個密碼 v 留在這支手機，只把它的一半（sha256）帶去；回來的網址上是一張「票」，
//                              要有 v 才換得到登入代號，所以網址被別人看到、拿走都沒有用。want：in 登入｜join 接在現在這個帳號上
//   landed()                   打開 app 的時候看一下是不是剛登入回來：{ k 票, v, way, want, now 剛剛才拿到的 } 拿到票了｜{ e 原因 } 沒登入成｜null 都不是
//   trade(back)                拿票換登入代號
//   link、unlink、erase、seen   接上另一種登入、拿掉一種、刪除帳號、通知看過了
//
// 這一支只管跟伺服器講話，不碰畫面。換登入代號、搬這支手機上的東西在 live/shop.js。
import { LIVE } from "../config.js";
import { place } from "../core/place.js";
import { ask, at } from "./api.js";

const KEY = "zoare-app/who", LIFE = 15 * 60e3;                 // 票最多活 15 分鐘，過了就不用再留著
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const load = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "null"); return x && typeof x.v === "string" && Math.abs(Date.now() - x.at) < LIFE ? x : null; } catch { return null; } };
const save = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...x, at: Date.now() })); return true; } catch { return false; } };
/** 這一次登入用完了、不要了 */
export const forget = () => { try { localStorage.removeItem(KEY); } catch { /* 本來就存不了 */ } };

/** 現在可以用哪幾種登入（伺服器寫在網頁上的）；沒寫就只有 LINE */
export const haveWays = () => LIVE?.ways || ["line"];

/** 要去登入了：想一個密碼留在這支手機，回傳要帶去的那一半。手機原生的 app 也用這個（native/brain/shop/who.js） */
export async function half(way, want = "in") {
  const v = b64(crypto.getRandomValues(new Uint8Array(32))), c = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
  if (!save({ v, way, want })) throw Object.assign(new Error("這個瀏覽器不給存資料，登入帶不回來。換一個瀏覽器，或改用 LINE 登入。"), { known: true });
  return c;
}
/** 正在等哪一種登入回來：{ way, want }｜null */
export const waiting = () => load();
/** 手機原生的 app：Apple 是手機自己跳出來登入的，拿到的是憑證 { id, code, name }，不是票。先收著，打開的時候（landed）再換 */
export const keepProof = (proof) => { const mine = load(); return !!mine && save({ ...mine, proof }); };
/** 手上有沒有可以換登入的東西 */
export const ready = (back) => !!back && !!(back.k || back.proof);

/** 去登入。to＝登入完要看哪一頁（data/startlink.js 的 carryOf） */
export async function begin(way, { want = "in", to = "" } = {}) {
  const c = await half(way, want);
  const inLine = ["line", "liff"].includes(place().app);
  location.href = at(`/shop/auth/${way}?${new URLSearchParams({ c, ...(to ? { to } : {}), ...(inLine ? { in: "1" } : {}) })}`);
}

/** 剛登入回來：把網址上的票、原因收下來，網址清乾淨。上次拿到票、換到一半斷線的，也從這裡接著換 */
export function landed() {
  const q = new URLSearchParams(location.search), k = q.get("k") || "", e = q.get("e") || "", mine = load();
  if (k || e) {
    q.delete("k"); q.delete("e");
    try { history.replaceState(history.state, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`); } catch { /* 有的地方不給改網址 */ }
  }
  if (k) { if (!mine) return { e: "lost" }; save({ ...mine, k }); return { ...mine, k, now: true }; }
  if (e) { forget(); return { e, way: mine?.way || "", want: mine?.want || "in" }; }
  return ready(mine) ? mine : null;
}

/** 拿票換登入代號 → { t, name, way, fresh 第一次用這個帳號來, linked, k 新的票（15 分鐘，之後要合併還用得到） } */
export const trade = (back) => ask("/shop/auth/enter", { body: back.proof ? { way: back.way, v: back.v, ...back.proof } : { k: back.k, v: back.v } });
/** 他說以前用 LINE 買過：剛剛那張票先留著，等他用 LINE 登入回來就接上。self＝現在這個帳號（沒去登入、又回來了的話還是它，先不動） */
export const park = ({ k, v, way }, self) => save({ k, v, way, want: "join", self });
/** 把剛登入的那一個，跟現在這個帳號（t）合在一起。look＝先看會變怎樣，不動手 */
export const link = (t, { k, v }, look = false) => ask("/shop/auth/link", { body: { t, k, v, ...(look ? { look: true } : {}) }, ms: 40000 });
/** 拿掉一種登入 → { ways } */
export const unlink = (t, way) => ask("/shop/auth/unlink", { body: { t, way }, ms: 40000 });
/** 刪除帳號。want 空的＝先看會怎樣 → { open, cut, member, mall, asked, due }；{ sure:true, cut, later }＝照看到的做；{ keep:true }＝登記過的，不刪了 */
export const erase = (t, want = {}) => ask("/shop/auth/delete", { body: { t, ...want }, ms: 60000 });
/** 通知看到哪一則了（那一則的時間）。沒送到也沒關係，下次打開再記 */
export const seen = (t, when) => ask("/shop/seen", { body: { t, at: when } }).catch(() => null);
