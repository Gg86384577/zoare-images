// ZOARÉ app — 搬家：iPhone 主畫面的 app 跟瀏覽器各存各的，加過去的時候只有登入會跟著走（core/place.js 的 carries）。
// 購物車、收藏、我的商城這些存在手機裡的東西，由原本那邊打包、放在伺服器等一下，主畫面的 app 打開時拿走（live/bag.js）。
// 換手機也是同一條路：舊手機在商城設定按「搬到別支手機」，新手機按「搬過來」。
//
//   pack(parts, who)                打包：{ text 要送出去的一串字, main 裡面有沒有最要緊的那一份 }；沒有值得搬的就是 null
//   unpack(bag, parts, who, over)   放進來：這裡還空著的才放，已經有東西的不動（over 裡列的例外，整個換掉）。回傳搬了哪幾樣 [名字]
//   holds(bag, parts, who, name)    這一包裡有沒有這一樣（空的不算）
//   inside(bag, parts, who, name)   這一包裡的這一樣長什麼樣子；沒有就是 null
//   follow(parts, from, to)         兩個帳號合在一起了：這支手機上 from 的東西，改放到 to 那一份去
//   wipe(who)                       帳號刪掉了：這支手機上他的東西全部拿掉
//
// parts：{ store 的名字: { blank(內容) → 還空著嗎, with: 跟著誰一起搬, main: 最要緊的那一份, fix(搬來的, 現在的) → 要存的, all: 這一樣不分人, both(搬來的, 現在的) → 兩邊都有東西的時候怎麼合 } }
//   跟著別人搬的是一整套：帶頭的、還有跟著的（有寫 blank 的）都空著，才算這一套是空的
// who：分人存的那幾樣是誰的（store 的 key 後面的 @）；調度台都不分人，給空字串
import { PREFIX, reread } from "../core/store.js";
import { FIRST } from "./prefs.js";

const KEY = new RegExp(`^${PREFIX}/([\\w-]+)/v(\\d+)(?:@(.+))?$`);
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const read = (k) => { try { const x = JSON.parse(localStorage.getItem(k) || "null"); return plain(x) ? x : null; } catch { return null; } };
/** 這個 key 是不是要搬的：名單上有，而且就是這個人的那一份（別人的、還沒登入時的都不是） */
const nameOf = (key, parts, who) => { const m = KEY.exec(key), part = m && Object.prototype.hasOwnProperty.call(parts, m[1]) ? parts[m[1]] : null; return part && (m[3] || "") === (part.all ? "" : who) ? m[1] : ""; };
/** 一堆 [key, 內容] → { 名字: { key, state } }。同一樣有新舊兩版的，用新的 */
function sort(rows, parts, who) {
  const out = {};
  for (const [key, state] of rows) {
    const name = nameOf(key, parts, who), ver = name && Number(KEY.exec(key)[2]);
    if (name && plain(state) && !(out[name]?.ver > ver)) out[name] = { key, state, ver };
  }
  return out;
}
/** 這台裝置上有的 */
const here = (parts, who) => sort(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => nameOf(k, parts, who)).map((k) => [k, read(k)]), parts, who);
const lead = (parts, name) => parts[name].with || name;
/** 這一套是不是空的 */
const bare = (parts, name, have) => Object.keys(parts).every((n) => (n !== name && !(parts[n].with === name && parts[n].blank)) || !have[n] || !!parts[n].blank?.(have[n].state));
const heads = (parts) => Object.keys(parts).filter((n) => !parts[n].with);

export function pack(parts, who = "", now = Date.now()) {
  let mine;
  try { mine = here(parts, who); } catch { return null; }
  const full = heads(parts).filter((n) => !bare(parts, n, mine));
  if (!full.length) return null;
  return { text: JSON.stringify({ v: 1, at: now, box: Object.fromEntries(Object.values(mine).map((x) => [x.key, x.state])) }), main: full.some((n) => parts[n].main) };
}

const open = (bag, parts, who) => (bag && bag.v === 1 && plain(bag.box) ? sort(Object.entries(bag.box), parts, who) : {});
export const holds = (bag, parts, who, name) => !bare(parts, name, open(bag, parts, who));
export const inside = (bag, parts, who, name) => open(bag, parts, who)[name]?.state || null;

export function unpack(bag, parts, who = "", over = []) {
  const theirs = open(bag, parts, who), mine = here(parts, who);
  const take = heads(parts).filter((n) => !bare(parts, n, theirs) && (over.includes(n) || bare(parts, n, mine)));
  if (!take.length) return [];
  // 要存成什麼先算好；整個換掉的，那一包裡沒有、這裡還留著的（例如舊的照片）也拿掉
  const put = Object.keys(parts).filter((n) => take.includes(lead(parts, n)) && (theirs[n] || (mine[n] && over.includes(lead(parts, n))))).map((n) => {
    const key = (theirs[n] || mine[n]).key;
    return [key, theirs[n] ? JSON.stringify(parts[n].fix ? parts[n].fix(theirs[n].state, mine[n]?.state || {}) : theirs[n].state) : null, localStorage.getItem(key), n];
  });
  const lay = (i) => { for (const [key] of put) localStorage.removeItem(key); for (const row of put) if (row[i] != null) localStorage.setItem(row[0], row[i]); };      // 先全部拿掉再放：不會因為新的舊的同時佔著位子而放不下
  try { lay(1); } catch (err) { lay(2); throw err; }      // 這台裝置放不下：全部退回去，不要只搬一半（例如商城來了、照片沒來）
  reread(put.map((r) => r[3]));
  return take;
}

/** 這幾格換成新的樣子：rows＝[key, 要存的字（null＝拿掉）]。先全部拿掉再放，放不下就全部退回去 */
function swap(rows) {
  const was = rows.map(([key]) => [key, localStorage.getItem(key)]);
  const lay = (set) => { for (const [key] of set) localStorage.removeItem(key); for (const [key, v] of set) if (v != null) localStorage.setItem(key, v); };
  try { lay(rows); return true; } catch { lay(was); return false; }
}
/** 兩個帳號合在一起：這支手機上 from 的購物車、收藏、我的商城放到 to 那一份去，原本那一份拿掉。兩邊都有、又不能混在一起的（兩家商城）就不動。叫完要 useOwner(to) */
export function follow(parts, from, to) {
  if (!from || !to || from === to) return;
  let a, b;
  try { a = here(parts, from); b = here(parts, to); } catch { return; }      // 不能存資料的瀏覽器：本來就沒有東西
  for (const n of heads(parts)) {
    const set = Object.keys(parts).filter((x) => lead(parts, x) === n && a[x] && !parts[x].all);
    if (!set.length || (!bare(parts, n, b) && !parts[n].both)) continue;
    swap(set.flatMap((x) => {
      const key = a[x].key.slice(0, -from.length) + to;
      return [[a[x].key, null], [key, JSON.stringify(parts[x].both ? parts[x].both(a[x].state, b[x]?.state || {}) : a[x].state)]];
    }));
  }
}
/** 帳號刪掉了：這支手機上他的東西全部拿掉（包括這次還沒打開過的那幾頁存的） */
export function wipe(who) {
  if (!who) return;
  try { for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) if (KEY.exec(k)?.[3] === who) localStorage.removeItem(k); } catch { /* 不能存資料的瀏覽器：本來就沒有東西 */ }
}

const some = (x) => Array.isArray(x) && x.length > 0;
/** 只拿這幾格，其他照這裡現在的（會員、訂單以伺服器的為準） */
const only = (...keys) => (theirs, mine) => ({ ...mine, ...Object.fromEntries(keys.filter((k) => k in theirs).map((k) => [k, theirs[k]])) });

/**
 * 兩個帳號的購物車合成一個。a＝剛剛在用的：一樣的東西照它的數量；b 那一車多出來的加進去。收件資料、還不知道成立了沒的單也都留著。
 * 訂單也合起來：這兩邊下過的單都算「已經知道的」，不會被當成在別的地方買的、從車裡扣掉（live/shop.js 的 boughtElsewhere）；會員以伺服器的為準
 */
function carts(a, b) {
  const list = (x) => (Array.isArray(x) ? x.filter(Boolean) : []), key = (l) => JSON.stringify([l.id, l.small || 0, l.variant ?? l.vid ?? "", l.plan || 0]), join = (x, y, k) => { const have = new Set(x.map(k)); return [...x, ...y.filter((l) => !have.has(k(l)))]; };
  return { ...a, ...b, cart: join(list(a.cart), list(b.cart), key), orders: join(list(b.orders), list(a.orders), (o) => o.id), cartAt: { ...b.cartAt, ...a.cartAt }, sending: { ...b.sending, ...a.sending }, pickup: a.pickup?.name ? a.pickup : b.pickup || a.pickup, line: a.line || b.line };
}
/** 客人的商城。sending＝送出去還不知道成立了沒的單，一定要跟著購物車走，不然會重複下單；cartAt＝購物車裡每一樣是什麼時候放的，後來下過的單才知道要扣掉（live/shop.js） */
export const SHOP_PARTS = {
  session: { blank: (s) => !some(s.cart), fix: only("cart", "cartAt", "pickup", "sending", "line"), both: carts },
  favs: { blank: (s) => !some(s.ids), both: (a, b) => ({ ...a, ...b, ids: [...new Set([...(b.ids || []), ...(a.ids || [])])] }) },
  wishes: { blank: (s) => !Object.keys(s.read || {}).length, fix: only("read"), both: (a, b) => ({ ...a, ...b, read: { ...a.read, ...b.read } }) },
  seller: { main: true, blank: (s) => !s.store?.name },
  sellerpics: { with: "seller" },
  mallsync: { with: "seller", fix: (s) => ({ ...s, by: "" }) },          // 搬過來就是另外一份了，代號要重新取；不然原本那邊再發布，伺服器分不出來是舊的（data/mallsync.js）
  prefs: { all: true, blank: (s) => !s.accent || s.accent === FIRST.shop, fix: only("accent") },
};
/** 老闆的調度台：交代的事、規矩、記憶、bot 的名字是一整套，一起搬。只寫過記憶、只改過 bot 的也算有東西（bot 的名單沒改過就不會存，有存就是改過） */
export const DESK_PARTS = {
  desk: { main: true, blank: (s) => !some(s.tasks) && !some(s.skills) && !(some(s.recurring) && s.recurring.some((r) => r && (!r.daily || r.own || r.lean || r.on === false))) },      // 每天自動做的那幾條本來就有，沒調過的不算
  memory: { with: "desk", blank: (s) => !some(s.projects) && !some(s.notes) }, crew: { with: "desk", blank: () => false },
  usage: { with: "desk" }, "give-chat": { with: "desk" }, voice: { with: "desk" },
  prefs: { all: true, blank: (s) => !s.console || s.console === FIRST.console, fix: only("console") },
};
