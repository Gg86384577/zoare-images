// ZOARÉ app（正式版）— 搬家：打包放到伺服器，另外那邊第一次打開時拿進來（什麼要搬、怎麼放看 data/bag.js；伺服器那一半是 app-bag.js）
//
//   誰打包   在 LINE 裡面、在 iPhone 的瀏覽器，打開「裝到手機」那一頁的時候；店家在商城設定按「搬到別支手機」（force）
//   誰拿走   iPhone：主畫面的 app。安卓、電腦：從 LINE 換過去的那個瀏覽器（主畫面的 app 跟瀏覽器共用，不用再搬一次）；店家在新手機按「搬過來」（force）
import { place } from "../core/place.js";
import { pack, unpack } from "../data/bag.js";
import { applyPrefs } from "../data/prefs.js";
import { at } from "./api.js";

const DAYS = 3 * 86400e3, HOME = "zoare-app/home";       // HOME：這裡拿過了沒 { 哪一個 app@誰: { at: 第一次打開, got: 拿到了, moved: 剛從 LINE 換過來 } }
const read = () => { try { const x = JSON.parse(localStorage.getItem(HOME) || "null"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
const note = (id, more) => { try { const all = read(); localStorage.setItem(HOME, JSON.stringify({ ...all, [id]: { ...all[id], ...more } })); } catch { /* 不能存就每次打開都問一次 */ } };

/**
 * 這一台現在該不該去拿：
 *   fresh＝剛從 LINE 換過來（網址帶著 b=1）。iPhone 的瀏覽器不拿，留給主畫面的 app
 *   iPhone 主畫面的 app：第一次打開起三天內，還沒拿到就每次打開都問一下（剛放上去的，有的地方要過一會才看得到）
 */
export function shouldTake({ os, home }, mark, fresh, now = Date.now()) {
  if (os !== "ios") return !!fresh;
  return home && !mark?.got && !(mark?.at && now - mark.at > DAYS);
}
/** 該不該打包：安卓的瀏覽器跟主畫面的 app 共用，不用；剛從 LINE 換過來的（mark.moved），東西已經在伺服器上了，別拿這裡的去蓋掉 */
export const shouldPack = ({ os, home, inside, framed }, mark, now = Date.now()) => !home && !framed && (inside || (os === "ios" && !(mark?.moved && now - mark.moved < DAYS)));

/** bagOf({ id, path, header, parts, key, who })：id＝shop｜desk；key()＝登入代號；who()＝誰（data/bag.js 的 who，跟 store 記的一樣） */
export function bagOf({ id, path, header, parts, key, who, uid = who }) {
  const mine = () => `${id}@${uid()}`;
  const call = (method, body) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), body ? 60000 : 15000);
    return fetch(at(path), { method, signal: ctl.signal, headers: { [header]: key(), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body } : {}) }).finally(() => clearTimeout(timer));
  };
  let sent = "", sentAt = 0, going = null;
  return {
    /** 去拿。回傳一個函式：等該放的時候再叫（一定要在讀購物車、我的商城之前），會說搬了哪幾樣。force＝他自己按的：一定去問，連不上會丟錯誤 */
    async fetch(fresh = false, force = false) {
      if (!key()) return () => [];
      const m = mine(), was = read()[m], here = place();
      if (fresh && here.os === "ios" && !here.home) note(m, { moved: Date.now() });
      if (!force && !shouldTake(here, was, fresh)) return () => [];
      if (!was?.at) note(m, { at: Date.now() });
      let bag = null;
      try { const r = await call("GET"); if (!r.ok) throw new Error(String(r.status)); bag = await r.json(); } catch (err) { if (force) throw err; /* 沒拿到：下次打開再問 */ }
      return () => {
        if (!bag?.box) return [];
        const got = unpack(bag, parts, who());               // 這台放不下會丟錯誤：不刪，伺服器上還有
        note(m, { got: Date.now() });
        call("DELETE").catch(() => { /* 沒刪成功，三天後自己會不見 */ });
        if (got.includes("prefs")) applyPrefs();
        return got;
      };
    },
    /** 打包放上去。回傳：有東西放上去了沒（沒有值得搬的、不用搬的都是 false）；送不出去會丟錯誤（訊息是給人看的）。force＝他自己按的：這是哪一種手機都打包 */
    pack(force = false) {
      if (!key() || (!force && !shouldPack(place(), read()[mine()]))) return Promise.resolve(false);
      const text = pack(parts, who());
      if (!text) return Promise.resolve(false);
      const body = text.replace(/"at":\d+/, "");             // 時間不算：剛剛才送過、內容一樣，就不用再送一次
      if (!force && body === sent && Date.now() - sentAt < 10 * 60e3) return Promise.resolve(true);
      return (going ||= call("POST", text).then(async (r) => {
        if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => null))?.error || "沒有打包成功，等一下再試一次。"), { known: true });
        sent = body; sentAt = Date.now();
        return true;
      }).finally(() => { going = null; }));
    },
  };
}

/** 搬了哪幾樣（說給人聽的） */
const NAMES = { session: "購物車", favs: "收藏", seller: "我的商城", desk: "交代過的事" };
export const movedText = (got) => { const x = got.map((k) => NAMES[k]).filter(Boolean); return x.length ? `${x.join("、")}${x.length > 1 ? "都" : ""}搬過來了` : ""; };
