// ZOARÉ app（正式版）— 搬家：打包放到伺服器，另外那邊打開時拿進來（什麼要搬、怎麼放看 data/bag.js；伺服器那一半是 app-bag.js）
//
//   誰打包   在 LINE 裡面、在 iPhone 的瀏覽器，打開「裝到手機」那一頁的時候；店家在商城設定按「搬到別支手機」（另外一包，見 live/shop.js 的 mallBag）
//   誰拿走   iPhone：主畫面的 app，每次打開都看一下有沒有新的一包。安卓、電腦：從 LINE 換過去的那個瀏覽器（主畫面的 app 跟瀏覽器共用，不用再搬一次）；
//            店家在新手機按「搬過來」
import { place } from "../core/place.js";
import { pack, unpack, holds, inside } from "../data/bag.js";
import { applyPrefs } from "../data/prefs.js";
import { at } from "./api.js";

// HOME：搬家的記號 { 哪一包@誰: { moved: 什麼時候從 LINE 換過來的（東西在伺服器上等）, got: 看過的那一包是什麼時候放的, sent: 這裡放上去的那一包是什麼時候放的 } }
const DAYS = 3 * 86400e3, HOME = "zoare-app/home";
const read = () => { try { const x = JSON.parse(localStorage.getItem(HOME) || "null"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
const note = (id, more) => { try { const all = read(); localStorage.setItem(HOME, JSON.stringify({ ...all, [id]: { ...all[id], ...more } })); } catch { /* 不能存就每次打開都問一次 */ } };
/** 剛從 LINE 換過來、那一包還在等（最多三天） */
const waiting = (mark, now) => !!mark?.moved && now - mark.moved < DAYS;

/** 這一台打開的時候該不該去看：iPhone 只有主畫面的 app 要拿（瀏覽器不拿，留給它）；安卓、電腦是從 LINE 換過來的那個瀏覽器，沒拿到就三天內每次打開都再問 */
export const shouldTake = ({ os, home }, mark, now = Date.now()) => (os === "ios" ? !!home : waiting(mark, now));
/** 該不該打包：安卓的瀏覽器跟主畫面的 app 共用，不用；剛從 LINE 換過來的，東西已經在伺服器上了，別拿這裡的去蓋掉 */
export const shouldPack = ({ os, home, inside, framed }, mark, now = Date.now()) => !home && !framed && (inside || (os === "ios" && !waiting(mark, now)));

/** bagOf({ id, path, header, parts, key, who })：id＝哪一包（shop｜mall｜desk）；key()＝登入代號；who()＝誰（data/bag.js 的 who，跟 store 記的一樣） */
export function bagOf({ id, path, header, parts, key, who, uid = who }) {
  const mine = () => `${id}@${uid()}`;
  /** 時間算到整包收完為止：收到一半卡住，不能讓打開 app 的人一直等 */
  async function call(method, { query = {}, body = null, ms = 15000 } = {}) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms), q = new URLSearchParams(query).toString();
    try {
      const r = await fetch(at(path + (q ? (path.includes("?") ? "&" : "?") + q : "")), { method, signal: ctl.signal, headers: { [header]: key(), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body } : {}) });
      return { ok: r.ok, status: r.status, when: Number(r.headers.get("x-bag-at")) || 0, data: await r.json().catch((e) => { if (ctl.signal.aborted) throw e; return null; }) };
    } finally { clearTimeout(timer); }
  }
  let sent = "", sentAt = 0, going = null;

  /** 看有沒有一包在等（since＝這個時間以前放的不用）。沒有是 null；連不上會丟錯誤。has(名字)＝裡面有沒有這一樣，get(名字)＝它長什麼樣子；put(over)＝放進來，回傳搬了哪幾樣（這台放不下會丟錯誤，伺服器上那一包還在） */
  async function look({ since = 0, ms = 60000 } = {}) {
    if (!key()) return null;
    const r = await call("GET", { query: since ? { since } : {}, ms });
    if (!r.ok) throw new Error(String(r.status));
    if (!r.data?.box || (r.when && r.when === read()[mine()]?.sent)) return null;      // 沒有；或就是這支自己放上去、還沒有人拿走的
    return {
      has: (name) => holds(r.data, parts, who(), name),
      get: (name) => inside(r.data, parts, who(), name),
      put(over = []) {
        note(mine(), { got: r.when, moved: 0 });           // 看過了：放不下、這裡都有了的，也不要每次打開都再來一次
        const got = unpack(r.data, parts, who(), over);
        if (got.length) call("DELETE", { query: { at: r.when } }).catch(() => { /* 沒刪成功，三天後自己會不見 */ });
        if (got.includes("prefs")) applyPrefs();
        return got;
      },
    };
  }
  return {
    look,
    /** 打開 app 的時候：該拿就去看（fresh＝剛從 LINE 換過來，網址帶著 b=1）。沒有、連不上都是 null，下次打開再問。要在讀購物車、我的商城之前叫 put() */
    async fetch(fresh = false) {
      const early = `${id}@`;                                // 換過來的時候還沒登入（Google、Apple 的連結不帶登入）：先記在這裡，登入完再算他的
      if (fresh && !place().home) note(key() ? mine() : early, { moved: Date.now() });
      if (!key()) return null;
      const was = read()[early]?.moved;
      if (was) { note(mine(), { moved: was }); note(early, { moved: 0 }); }
      const mark = read()[mine()];
      return shouldTake(place(), mark) ? look({ since: mark?.got, ms: 15000 }).catch(() => null) : null;
    },
    /** 打包放上去。回傳：有一包在等了沒（這裡沒有值得搬的是 false）；送不出去會丟錯誤（訊息是給人看的）。force＝他自己按的：哪一種手機都打包 */
    async pack(force = false) {
      if (!key()) return false;
      const m = mine(), mark = read()[m];
      if (!force && !shouldPack(place(), mark)) return waiting(mark, Date.now()) || !!mark?.got;
      const made = pack(parts, who());
      if (!made) {                                           // 這裡清空了：之前放上去的那一包也不要了，不然會搬到舊的
        if (mark?.sent) { note(m, { sent: 0 }); call("DELETE", { query: { at: mark.sent } }).catch(() => {}); }
        return false;
      }
      const body = made.text.replace(/"at":\d+/, "");             // 時間不算：剛剛才送過、內容一樣，就不用再送一次
      if (!force && body === sent && Date.now() - sentAt < 10 * 60e3) return true;
      return (going ||= call("POST", { query: { ...(made.main ? { main: 1 } : {}), ...(mark?.sent ? { was: mark.sent } : {}) }, body: made.text, ms: 60000 }).then((r) => {
        if (!r.ok) throw Object.assign(new Error(r.data?.error || "沒有打包成功，等一下再試一次。"), { known: true });
        sent = body; sentAt = Date.now();
        if (r.data?.at) note(m, { sent: r.data.at });
        return true;
      }).finally(() => { going = null; }));
    },
  };
}

/** 搬了哪幾樣（說給人聽的） */
const NAMES = { session: "購物車", favs: "收藏", seller: "我的商城", desk: "交代過的事" };
export const movedText = (got) => { const x = got.map((k) => NAMES[k]).filter(Boolean); return x.length ? `${x.join("、")}${x.length > 1 ? "都" : ""}搬過來了` : ""; };
