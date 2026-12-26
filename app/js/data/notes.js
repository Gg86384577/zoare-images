// 通知：主要用 Google、Apple 登入的客人收不到 LINE，訂單到貨、許願有回覆、會員快到期，都改放在這裡。
// 正式版：伺服器存最近 50 則（app-inbox.js），跟會員、訂單一起拿回來；「我的」最上面看得到新的，看過了告訴伺服器一聲。
// 預覽版：在登入頁選 Google、Apple，會放幾則示範的。
import { createStore } from "../core/store.js";
import { mdTw } from "../core/format.js";
import { getItem } from "./catalog.js";
import { getOrder, listOrders, planOnly } from "./session.js";
import { sells } from "./sells.js";

const KEEP = 50, GO = ["wish", "member", "cart", "mall"];
const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
/** 一則：{ id, at 什麼時候, t 標題, x 內容, o 哪一張訂單, p 哪個商品, go 哪一頁 }。不像樣的回 null */
const fit = (n) => (!n || typeof n.id !== "string" || !n.id || !(n.at > 0) || !str(n.t, 1) ? null
  : { id: n.id.slice(0, 40), at: n.at, t: str(n.t, 60), ...(str(n.x, 1) ? { x: str(n.x, 5000) } : {}), ...(/^Z[OWD][0-9A-Z]{6,14}$/.test(n.o || "") ? { o: n.o } : {}), ...(/^[A-Za-z0-9_-]{1,60}$/.test(n.p || "") ? { p: n.p } : {}), ...(GO.includes(n.go) ? { go: n.go } : {}) });
const tidy = (list) => (Array.isArray(list) ? list : []).map(fit).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, KEEP);
/** seen：看到哪一則了（那一則的時間）；比它新的就是還沒看過的 */
export const notes = createStore("notes", { list: [], seen: 0 }, { version: 1, mine: true, clean: (s) => ({ list: tidy(s.list), seen: s.seen > 0 ? s.seen : 0 }) });

let remote = null;
/** 正式版接上伺服器：seen(看到哪一則的時間) */
export const useNotesRemote = (r) => { remote = r; };

export const listNotes = () => notes.get().list;
export const unreadNotes = () => notes.get().list.filter((n) => n.at > notes.get().seen);
/** 伺服器給的整份換掉。unread＝它說前面幾則還沒看：在別支手機看過的，這裡也算看過；這裡剛看過、它還不知道的，不會又跳出來 */
export function setNotes(list, unread = 0) {
  const next = tidy(list), old = next[Math.max(0, unread)]?.at || 0, s = notes.get(), seen = Math.max(s.seen, old);
  if (seen === s.seen && JSON.stringify(next) === JSON.stringify(s.list)) return;      // 沒變就不用叫畫面重畫
  notes.set({ list: next, seen });
}
/** 都看過了 */
export function readNotes() {
  const [first] = unreadNotes();
  if (!first) return;
  notes.set((s) => ({ ...s, seen: first.at }));
  remote?.seen(first.at);
}
export const clearNotes = () => notes.set({ list: [], seen: 0 });

/** 點下去看哪裡：{ tab }｜{ route, params }，say＝按鈕上的字。沒有要去的地方（訂單太久以前的、商品下架了）是 null */
export function noteTo(n) {
  const o = n.o && getOrder(n.o);
  if (o && (sells() || !planOnly(o))) return { route: "order", params: { id: n.o }, say: "看訂單" };
  const item = n.p && getItem(n.p);
  if (item) return { route: { daigou: "dproduct", women: "wproduct" }[item.line] || "product", params: { id: item.id }, say: "看商品" };
  return { wish: { route: "wish", params: { tab: "mine" }, say: "看我的許願" }, member: { route: "member", params: {}, say: sells() ? "看會員方案" : "看我的會員" }, cart: { tab: "cart", say: "看購物車" }, mall: { tab: "mall", say: "看我的商城" } }[n.go] || null;
}
/** 內容裡的網址（代購資源包的步驟）要能點：拆成 [{ t: 字 }｜{ u: 網址 }]。只認 https */
export const noteParts = (x) => String(x || "").split(/(https:\/\/[^\s「」（）()]+)/).filter(Boolean).map((s) => (/^https:\/\//.test(s) ? { u: s } : { t: s }));
export const NOTE_SAY = { title: "通知", fresh: "還沒看過的通知", more: (n) => `還有 ${n} 則`, none: "還沒有通知。" };
/** 右邊的日期：今天的寫「今天」 */
export const noteDay = (n, now = Date.now()) => (mdTw(n.at) === mdTw(now) ? "今天" : mdTw(n.at));

/** 預覽版：放幾則示範的。有真的（示範的）訂單就接到那一張去 */
export function seedNotes(now = Date.now()) {
  const HOUR = 3600e3, done = listOrders().filter((o) => !o.ref && ["已到貨", "已出貨"].includes(o.status)), [a, b] = [done.find((o) => o.status === "已到貨"), done.find((o) => o.status === "已出貨")];
  notes.set({ seen: 0, list: tidy([
    a && { id: "demo-1", at: now - 2 * HOUR, t: "訂單到台灣了", x: "整理好就寄出，寄出會再跟你說。", o: a.id },
    { id: "demo-2", at: now - 26 * HOUR, t: "你許願的商品找到了", go: "wish" },
    b && { id: "demo-3", at: now - 50 * HOUR, t: "訂單寄出了", x: "到了 7-11 會傳簡訊給你，記得在期限內去拿。", o: b.id },
  ]) });
}
