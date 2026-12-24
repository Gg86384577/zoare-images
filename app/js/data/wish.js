// ZOARÉ app — 客人的許願：想要什麼商品（代購、批發），大概幾個、什麼時候訂；老闆回覆了這裡看得到。
// 正式版：送到伺服器（/shop/wish），清單跟會員、訂單一起拿回來；預覽版：存在這台裝置，放幾個示範的。

import { createStore } from "../core/store.js";
import { WISH_LIMIT, WISH_ZONES, WISH_WHEN, WISH_STATE, checkWish, isOpen } from "./wishrules.js";

const DAY = 86400e3;
const INITIAL = {
  list: [],          // 我的許願，新的在前面
  read: {},          // { 編號: 看過的那一次回覆的時間 }：有新回覆時「我的」那一列會提醒
  day: "", n: 0,     // 預覽版：今天許了幾個（正式版伺服器在數）
  seeded: false,     // 預覽版：示範的許願放過了
};
const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
const when = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
/** 一個許願對過格式；不像樣的回 null */
function fit(w) {
  if (!w || typeof w.id !== "string" || !/^W[A-Z2-9]{7}$/.test(w.id) || typeof w.text !== "string" || !WISH_STATE[w.st] || !WISH_ZONES.some((z) => z[0] === w.zone)) return null;
  const img = typeof w.img === "string" && w.img.length <= WISH_LIMIT.pic && /^(?:data:image\/(?:jpeg|png|webp);base64,|https:\/\/|media\/|\/)/.test(w.img) ? w.img : "";
  return { id: w.id, at: when(w.at), zone: w.zone, from: str(w.from, 8), text: str(w.text, WISH_LIMIT.text), link: /^https?:\/\//.test(w.link || "") ? str(w.link, 400) : "",
    qty: Number.isInteger(w.qty) && w.qty > 0 ? Math.min(w.qty, WISH_LIMIT.qty) : 0, when: WISH_WHEN.some((x) => x[0] === w.when) ? w.when : "", pic: w.pic || img ? 1 : 0, ...(img ? { img } : {}),
    st: w.st, reply: str(w.reply, WISH_LIMIT.reply), rat: when(w.rat), pid: /^[A-Za-z0-9_-]{1,40}$/.test(w.pid || "") ? w.pid : "" };
}
const clean = (s) => {
  const list = (Array.isArray(s.list) ? s.list : []).map(fit).filter(Boolean).slice(0, WISH_LIMIT.kept), ids = new Set(list.map((w) => w.id));
  const read = {};
  for (const [k, v] of Object.entries(s.read && typeof s.read === "object" ? s.read : {})) if (ids.has(k) && when(v)) read[k] = v;
  return { list, read, day: str(s.day, 10), n: Number.isInteger(s.n) && s.n > 0 ? Math.min(s.n, 99) : 0, seeded: s.seeded === true };
};
export const wishes = createStore("wishes", INITIAL, { version: 1, mine: true, clean });
const S = () => wishes.get();

let remote = null;
/** 正式版接上伺服器：{ send(許願) → 新的那一個, drop(編號), pic(編號) → 照片網址 } */
export const useWishRemote = (r) => { remote = r; };

export const listWishes = () => S().list;
/** 伺服器給的清單（整份換掉；這台裝置看過哪些回覆照舊記著） */
export function setWishes(list) {
  const next = (Array.isArray(list) ? list : []).map(fit).filter(Boolean).slice(0, WISH_LIMIT.kept), ids = new Set(next.map((w) => w.id));
  wishes.set((s) => ({ ...s, list: next, read: Object.fromEntries(Object.entries(s.read).filter(([k]) => ids.has(k))) }));
}
/* 送出、拿掉的前後各記一次（seq）。背景更新會員資料時先記下現在是第幾次（wishMark），回來時用 setWishesIf：
   中間動過許願，那一份的許願可能是改之前的，就不用——不然晚一步回來會把剛送出的那個蓋掉。 */
let seq = 0;
export const wishMark = () => seq;
/** 背景更新拿回來的清單：開始拿之後沒動過許願才收。有收回 true */
export function setWishesIf(mark, list) {
  if (mark !== seq) return false;
  setWishes(list);
  return true;
}
/** 跟伺服器講話的前後各記一次 */
async function touching(job) {
  seq++;
  try { return await job(); } finally { seq++; }
}
/** 有新回覆、還沒看過的 */
export const unreadWishes = () => S().list.filter((w) => w.rat > (S().read[w.id] || 0) && w.st !== "new");
export const waitingWishes = () => S().list.filter(isOpen);
/** 回覆都看過了 */
export function readWishes() {
  if (!unreadWishes().length) return;
  wishes.set((s) => ({ ...s, read: { ...s.read, ...Object.fromEntries(s.list.filter((w) => w.rat).map((w) => [w.id, w.rat])) } }));
}
/** 許願附的照片：預覽版存在這台裝置，正式版跟伺服器拿（只有本人拿得到） */
export const wishPic = (w) => w.img || (w.pic && remote ? remote.pic(w.id) : "");

const known = (error, more = {}) => Object.assign(new Error(error), { known: true, ...more });
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newId = () => { let s = "W"; for (let i = 0; i < 7; i++) s += CODE[Math.floor(Math.random() * 32)]; return s; };
const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/**
 * 送出一個許願。draft＝{ zone, from, text, qty, when, link, pic（壓縮好的照片，可以沒有） }
 * 成功回傳新的那一個；不行就丟出看得懂的錯誤（error.field＝哪一格沒填好）
 */
export async function sendWish(draft, now = Date.now()) {
  const c = checkWish(draft);
  if (!c.ok) throw known(c.error, { field: c.field });
  const pic = typeof draft.pic === "string" && draft.pic.length <= WISH_LIMIT.pic ? draft.pic : "";
  // rid＝這一次送出的編號：畫面上同一份內容重送（網路斷了再按一次）帶同一個，伺服器就不會收成兩個
  if (remote) return touching(() => remote.send({ ...c.wish, pic, rid: /^[a-z0-9]{8,24}$/.test(draft.rid || "") ? draft.rid : Math.random().toString(36).slice(2, 14).padEnd(12, "0") }));
  // 預覽版：存在這台裝置，上限跟正式版一樣
  const s = S(), used = s.day === dayOf(now) ? s.n : 0;
  if (s.list.filter(isOpen).length >= WISH_LIMIT.open) throw known(`你有 ${WISH_LIMIT.open} 個許願還在等回覆，等我們回覆、或先拿掉幾個再許願`, { full: true });
  if (used >= WISH_LIMIT.perDay) throw known(`一天最多許願 ${WISH_LIMIT.perDay} 個，明天再來`, { full: true });
  let id = newId();
  while (s.list.some((w) => w.id === id)) id = newId();
  const w = fit({ id, at: now, ...c.wish, pic: pic ? 1 : 0, img: pic, st: "new", reply: "", rat: 0, pid: "" });
  const keep = [w, ...s.list].sort((a, b) => isOpen(b) - isOpen(a) || b.at - a.at).slice(0, WISH_LIMIT.kept).sort((a, b) => b.at - a.at);
  wishes.set({ list: keep, day: dayOf(now), n: used + 1 });
  return w;
}
/** 把一個許願拿掉 */
export async function dropWish(id) {
  if (remote) return touching(() => remote.drop(id));
  wishes.set((s) => ({ ...s, list: s.list.filter((w) => w.id !== id) }));
}

/** 預覽版：放幾個示範的許願（一個找到了、一個上架了、一個剛送出），只放一次。items＝示範商品（拿一個代購商品當「上架了」的例子） */
export function seedWishes(now = Date.now(), items = []) {
  if (remote || S().seeded) return false;
  const dg = items.find((it) => it && it.line === "daigou" && !it.quote);
  const list = [
    { id: "WDEMA222", at: now - 2 * 3600e3, zone: "women", from: "", text: "韓系 短版羽絨外套 米白色", link: "", qty: 6, when: "month", st: "new", reply: "", rat: 0, pid: "" },
    { id: "WDEMB222", at: now - 3 * DAY, zone: "jp", from: "", text: "吉伊卡哇 冬季限定 毛絨吊飾（小八）", link: "", qty: 30, when: "week", st: "found", reply: "找得到，日本廠商 1 月中出貨，一個大概 NT$280。要訂的話用 LINE 跟我們說，就幫你開團。", rat: now - DAY, pid: "" },
    ...(dg ? [{ id: "WDEMC222", at: now - 6 * DAY, zone: "daigou", from: dg.origin === "kr" ? "kr" : "jp", text: dg.name, link: "", qty: 2, when: "now", img: dg.img || "", st: "listed", reply: "已經上架，直接下單就可以。", rat: now - 2 * DAY, pid: dg.id }] : []),
  ].map(fit).filter(Boolean);
  wishes.set((s) => ({ ...s, list: [...s.list, ...list.filter((w) => !s.list.some((x) => x.id === w.id))].sort((a, b) => b.at - a.at), seeded: true }));
  return true;
}
