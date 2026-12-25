// ZOARÉ app — 搬家：iPhone 主畫面的 app 跟瀏覽器各存各的，加過去的時候只有登入會跟著走（core/place.js 的 carries）。
// 購物車、收藏、我的商城這些存在手機裡的東西，由原本那邊打包、放在伺服器等一下，主畫面的 app 第一次打開時拿走（live/bag.js）。
// 換手機也是同一條路：舊手機打開「裝到手機」就打包好了。
//
//   pack(parts, who)          打包：回傳一串字；沒有值得搬的就是空字串
//   unpack(bag, parts, who)   放進來：這裡還空著的才放，已經有東西的不動。回傳搬了哪幾樣 [名字]
//
// parts：{ store 的名字: { blank(現在的內容) → 還空著嗎, with: 跟著誰一起搬, fix(搬來的, 現在的) → 要存的, all: 這一樣不分人 } }
// who：分人存的那幾樣是誰的（store 的 key 後面的 @）；調度台都不分人，給空字串
import { PREFIX, reread } from "../core/store.js";
import { FIRST } from "./prefs.js";

const KEY = new RegExp(`^${PREFIX}/([\\w-]+)/v\\d+(?:@(.+))?$`);
const read = (k) => { try { const x = JSON.parse(localStorage.getItem(k) || "null"); return x && typeof x === "object" && !Array.isArray(x) ? x : null; } catch { return null; } };
/** 這個 key 是不是要搬的：名單上有，而且就是這個人的那一份（別人的、還沒登入時的都不是） */
const nameOf = (key, parts, who) => { const m = KEY.exec(key), part = m && Object.prototype.hasOwnProperty.call(parts, m[1]) ? parts[m[1]] : null; return part && (m[2] || "") === (part.all ? "" : who) ? m[1] : ""; };
const emptyAt = (part, state) => !state || !!part.blank?.(state);

export function pack(parts, who = "", now = Date.now()) {
  const box = {};
  let worth = false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i), name = nameOf(key, parts, who), state = name && read(key);
      if (!state) continue;
      box[key] = state;
      if (!parts[name].with && !emptyAt(parts[name], state)) worth = true;
    }
  } catch { return ""; }
  return worth ? JSON.stringify({ v: 1, at: now, box }) : "";
}

export function unpack(bag, parts, who = "") {
  if (!bag || bag.v !== 1 || !bag.box || typeof bag.box !== "object") return [];
  const rows = Object.entries(bag.box).map(([key, theirs]) => ({ key, theirs, name: nameOf(key, parts, who) })).filter((r) => r.name && r.theirs && typeof r.theirs === "object" && !Array.isArray(r.theirs));
  // 先看清楚哪幾樣這裡還空著，再一起放：跟著別人搬的（照片、收單的記錄），看帶頭的那一個
  const open = new Set(rows.filter((r) => !parts[r.name].with && emptyAt(parts[r.name], read(r.key)) && !emptyAt(parts[r.name], r.theirs)).map((r) => r.name));
  const put = rows.filter((r) => open.has(parts[r.name].with || r.name));
  const was = put.map((r) => [r.key, localStorage.getItem(r.key)]);
  try {
    for (const { key, theirs, name } of put) localStorage.setItem(key, JSON.stringify(parts[name].fix ? parts[name].fix(theirs, read(key) || {}) : theirs));
  } catch (err) {
    // 這台裝置放不下：全部退回去，不要只搬一半（例如商城來了、照片沒來）
    for (const [key, old] of was) { try { if (old == null) localStorage.removeItem(key); else localStorage.setItem(key, old); } catch { /* 忽略 */ } }
    throw err;
  }
  reread(put.map((r) => r.name));
  return [...open];
}

const some = (x) => Array.isArray(x) && x.length > 0;
/** 只拿這幾格，其他照這裡現在的（會員、訂單以伺服器的為準） */
const only = (...keys) => (theirs, mine) => ({ ...mine, ...Object.fromEntries(keys.filter((k) => k in theirs).map((k) => [k, theirs[k]])) });

/** 客人的商城。sending＝送出去還不知道成立了沒的單，一定要跟著購物車走，不然會重複下單 */
export const SHOP_PARTS = {
  session: { blank: (s) => !some(s.cart), fix: only("cart", "pickup", "sending", "line") },
  favs: { blank: (s) => !some(s.ids) },
  wishes: { blank: (s) => !Object.keys(s.read || {}).length, fix: only("read") },
  seller: { blank: (s) => !s.store?.name },
  sellerpics: { with: "seller" },
  mallsync: { with: "seller", fix: (s) => ({ ...s, by: "" }) },          // 搬過來就是另外一份了，代號要重新取；不然原本那邊再發布，伺服器分不出來是舊的（data/mallsync.js）
  prefs: { all: true, blank: (s) => !s.accent || s.accent === FIRST.shop, fix: only("accent") },
};
/** 老闆的調度台：交代的事、規矩、記憶、bot 的名字是一整套，一起搬 */
export const DESK_PARTS = {
  desk: { blank: (s) => !some(s.tasks) && !some(s.skills) && !some(s.recurring) },
  memory: { with: "desk" }, crew: { with: "desk" }, usage: { with: "desk" }, "give-chat": { with: "desk" }, voice: { with: "desk" },
  prefs: { all: true, blank: (s) => !s.console || s.console === FIRST.console, fix: only("console") },
};
