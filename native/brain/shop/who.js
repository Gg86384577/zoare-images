// 登入和帳號：三種登入、接上另一種、兩個帳號合在一起、拿掉、登出、刪除帳號、通知、隱私權。
// 要說的話用網頁版那一份（app/js/data/who.js、notes.js），跟伺服器講話用 app/js/live/who.js、shop.js。跟網頁版不一樣的只有「怎麼去登入」：
//   signIn { way, want }   want：in 登入｜join 接在現在這個帳號上｜old 他說以前用 LINE 買過
//      → { open }    Google、LINE：Swift 用系統的登入視窗打開這個網址，回來的 zoare://login?… 交給 signBack
//      → { nonce }   Apple：iPhone 自己跳出來（Face ID），拿到的憑證交給 signBack。安卓沒有這個，跟 Google 一樣走 { open }
//      → { say }     示範版：不會真的去登入，只說一句
//   signBack { url }｜{ apple: { id, code, name } }｜{ stop: true } 他自己關掉了
//      → { open: true } 重新打開 app 就進去了｜{ join: true } 接著看要不要合在一起（joinLook）｜{ say } 沒有成功，為什麼
// 還有一種只給 App Store 審查的人：codeIn { code }（伺服器那一半在 app-review.js）。伺服器沒開的話，封面上就沒有這一行。
import { LIVE } from "../../../app/js/config.js";
import { restart } from "../../../app/js/core/app.js";
import { wait } from "../../../app/js/core/dom.js";
import { toast } from "../../../app/js/core/sheet.js";
import { ask, at } from "../../../app/js/live/api.js";
import { session, logout } from "../../../app/js/data/session.js";
import { ASK_OLD, CANT_MERGE, GOING, LAW, STAY, WAYS, dropSay, goneSay, lastWay, leaveSay, loginView, mergeSay, mergedSay, privacySay, settingsRows, waysOf, waysView, whySay } from "../../../app/js/data/who.js";
import { listNotes, unreadNotes, readNotes, noteTo, noteDay, noteParts, NOTE_SAY } from "../../../app/js/data/notes.js";
import { haveNow, demoSign, demoAdd, demoDrop, demoOld, demoGone } from "../../../app/js/shop/who.js";
import * as door from "../../../app/js/live/who.js";
import { plain } from "../../../app/js/data/sells.js";
import { mine as each } from "../mine.js";

const server = () => import("../../../app/js/live/shop.js");
/** 安卓：用 Apple 登入是打開網頁（伺服器那邊照網頁版的設定）；沒有小工具；沒有 App Store 審查用的代碼 */
const DROID = globalThis.ZO_CONF?.phone === "droid";
/** 他去登入要好幾秒：先把商品清單拿來（伺服器說可以留五分鐘，手機會存著），登入好打開就不用再等。沒拿到沒關係，打開的時候本來就會再拿 */
const ahead = () => { fetch(at("/shop/catalog")).catch(() => {}); };
/** 沒收到回應、太多人：再按一次就好；其他的是真的不行 */
const again = (e) => !!(e.net || e.data?.busy);

/* ------------------------------------------------------------------ 登入封面 */

/** 示範版登入過就記著，跟真的一樣不用每次登入 */
const DEMO = "zoare-app/demo-in", KNOWN = "zoare-app/ways";
export const demoSigned = () => !!localStorage.getItem(DEMO);
let came = "";                                 // 示範版：剛剛按了哪一種進來的
/** 示範資料放好之後：剛登入進來的，記下是哪一種。回傳要接著問他的 */
export function demoEnter() { const next = came ? demoSign(came) : null; came = ""; return next?.ask === "old" ? ASK_OLD : null; }
/** 正式版：伺服器現在開了哪幾種登入（Apple 在手機上要設的跟網頁不一樣，所以另外問；code＝審查用的代碼）。先用上次知道的，問到不一樣再換；第一次打開最多等兩秒半 */
export function knowWays() {
  const all = [...WAYS.map((w) => w[0]), "code"], known = localStorage.getItem(KNOWN);
  const use = (list) => { const on = all.filter((w) => w === "line" || list.includes(w)); LIVE.ways = on.filter((w) => w !== "code"); LIVE.code = on.includes("code"); return on.join(" "); };
  const was = use((known || "").split(" "));
  const asking = ask(DROID ? "/shop/auth/ways" : "/shop/auth/ways?app=1", { ms: 8000 }).then((r) => { const now = use(all.filter((w) => r[w])); localStorage.setItem(KNOWN, now); if (now !== was) globalThis.ZO_CHANGED(); }).catch(() => { /* 連不上：封面會另外說 */ });
  return known ? null : Promise.race([asking, wait(2500)]);
}
/** 給 App Store 審查的人：寫清楚是給誰的，一般客人才不會以為自己少了一組代碼 */
const REVIEW = { label: "App Review 登入", title: "App Review 登入", text: "這是給 App Store 審查人員用的。一般客人請用前一頁的按鈕登入，不需要代碼。", field: "代碼", yes: "登入", busy: "登入中…" };
/** 封面上的字和按鈕 */
function cover({ why = "", say = "", offline = "" } = {}) {
  const v = loginView({ have: haveNow(), last: lastWay(), why, say, offline, live: !!LIVE });
  return { title: v.title, note: v.note, ways: v.ways.map(({ way, label, busy }) => ({ way, label, busy })), retry: v.retry, demo: v.demo, law: LIVE ? { agree: LAW.agree, name: LAW.name, url: at(LAW.path) } : null, code: LIVE?.code && !v.retry ? REVIEW : null };
}

/* ------------------------------------------------------------------ 兩個帳號合在一起 */

const half = each(() => ({ back: null }));      // 剛登入的那一個，要跟現在這個帳號合在一起（live/who.js 的 landed）。換人登入就不算了，不會合到別人那裡
/** 打開 app 的時候：上次登入到一半、還沒問完的 */
export const holdJoin = (back) => { half().back = back; };
const joined = () => { half().back = null; };
/** 不能合、連不上：{ again 再按一次就好 }｜{ stop 為什麼不行 }。登入過期的已經回到封面了，不用再說 */
const stuck = (e) => (e.login ? {} : again(e) ? { again: e.message, label: GOING.again } : (joined(), { stop: { title: CANT_MERGE.title, text: e.message, yes: CANT_MERGE.yes, no: "" } }));

/* ------------------------------------------------------------------ 通知（只用 Google、Apple 登入的客人才有） */

const looked = each(() => ({}));               // 刪除帳號：他剛剛看到的那一份（照那一份做）
const held = each(() => new Set()), TOP = 3;               // 這次打開 app 看到的：看過就算已讀，但是點進去看完再回來，其他幾則還在
const noteOf = (n) => { const to = noteTo(n); const text = plain(n.x); return { id: n.id, title: plain(n.t) || "會員通知", day: noteDay(n), parts: text ? noteParts(text).map((p) => ({ text: p.u || p.t, link: !!p.u })) : [], go: to && { name: to.route || to.tab, params: to.params || {}, say: to.say } }; };
/** 「我的」最上面那一塊；沒有還沒看的就是 null */
export function noteBoard() {
  for (const n of unreadNotes()) held().add(n.id);
  const list = listNotes().filter((n) => held().has(n.id));
  return list.length ? { label: NOTE_SAY.fresh, list: list.slice(0, TOP).map(noteOf), more: list.length > TOP ? NOTE_SAY.more(list.length - TOP) : null } : null;
}
/** 「我的」最下面的設定。小工具只有 iPhone 的 app 有，網頁版和安卓沒有這一列 */
export const settings = () => { const u = session.get().user; return [...(DROID ? [] : [{ id: "widgets", title: "小工具", text: "放在桌面上" }]), ...settingsRows({ live: !!LIVE, ways: waysOf(u), have: haveNow(), name: u.name, notes: listNotes().length, fresh: unreadNotes().length, bye: u.bye })].map(({ id, title, text }) => ({ id, title, text: text || "" })); };

export const whoViews = {
  cover,
  notes: () => ({ title: NOTE_SAY.title, none: NOTE_SAY.none, list: listNotes().map(noteOf) }),
  ways: () => { const v = waysView({ mine: waysOf(session.get().user), have: haveNow() }); return { title: v.title, note: v.note, rows: v.rows.map((r) => ({ ...r, drop: r.act === "drop" ? (({ title, text, yes, no }) => ({ title, text, yes, no }))(dropSay(r.way)) : null })) }; },
  privacy: () => ({ ...privacySay(!!LIVE), more: LAW.more, url: LIVE ? at(LAW.path) : "" }),
  leave: () => leaveSay(waysOf(session.get().user)),
};

export const whoActs = {
  /** 示範版按哪一種都進得去 */
  demoLogin: ({ way = "line" }) => { localStorage.setItem(DEMO, way); came = way; },
  /** 示範版：看還沒登入的封面；東西都還在 */
  demoCover: () => { localStorage.removeItem(DEMO); },

  signIn: async ({ way, want = "in" }) => {
    if (!WAYS.some((w) => w[0] === way)) return null;
    if (!LIVE) return { say: want === "old" ? demoOld() : demoAdd(way) };
    const c = await door.half(way, want === "in" ? "in" : "join");
    if (want === "in") ahead();
    return way === "apple" && !DROID ? { nonce: c } : { open: at(`/shop/auth/${way}?${new URLSearchParams({ c, app: "1" })}`) };
  },
  signBack: async ({ url = "", apple = null, stop = false }) => {
    if (stop) { door.forget(); return null; }
    const mine = door.waiting(), join = mine?.want === "join";
    if (apple) {
      if (!mine) return { say: whySay("lost", "apple") };
      if (!apple.id) { door.forget(); return { say: whySay("fail", "apple", join) }; }
      if (!join) { door.keepProof(apple); return { open: true }; }
      try { const { k } = await door.trade({ ...mine, proof: apple }); holdJoin({ ...mine, k }); return { join: true }; } catch (e) { if (!again(e)) door.forget(); return { say: e.message }; }
    }
    // 伺服器帶回手機的只有票（k）和沒成功的原因（e）。網址上直接帶著登入代號的是別人做的連結，不收：收了就會不知不覺換成別人的帳號
    const got = new URLSearchParams(/\?([^#]*)/.exec(url)?.[1] || ""), only = new URLSearchParams();
    for (const k of ["k", "e"]) if (got.get(k)) only.set(k, got.get(k));
    location.search = String(only) && `?${only}`;
    if (!join) return { open: true };          // 打開的時候 live/shop.js 會拿票去換
    const back = door.landed();
    if (!back?.k) return { say: whySay(back?.e || "fail", mine.way, true) };
    holdJoin(back);
    return { join: true };
  },

  /** App Store 審查的人打代碼進來：對的話自己重新打開；不對回傳 { say 為什麼 } */
  codeIn: async ({ code = "" }) => {
    if (!LIVE) return null;
    try { const { t } = await ask("/shop/auth/code", { body: { code }, ms: 40000 }); return (await server()).enter(t) ? null : { say: "沒有登入成功，請再試一次" }; } catch (e) { return { say: e.message }; }
  },

  /** 合之前先看：{ say 要問他的 }｜{ said 說一句就好 }｜{ again }｜{ stop }｜{} 不用問，已經合好、正在重新打開 */
  joinLook: async () => {
    const { back } = half();
    if (!back) return {};
    const live = await server(), slow = setTimeout(() => toast(GOING.join(back.way), { icon: "link" }), 700);
    try {
      const look = await live.peek(back);
      if (look.same) { joined(); return { said: mergedSay(look) }; }
      if (!look.empty) { const v = mergeSay(look), side = (x, name, note) => ({ way: x.way, name, note }); return { say: { title: v.title, from: side(look.join, v.join, v.from), to: side(look.keep, v.keep, v.to), text: v.text, note: v.note, yes: v.yes, busy: v.busy, no: v.no } }; }
      await live.join(back);                   // 剛開的帳號，沒有東西要搬：不用問
      joined();
      return {};
    } catch (e) { return stuck(e); } finally { clearTimeout(slow); }
  },
  joinGo: async () => { const { back } = half(); if (!back) return {}; try { await (await server()).join(back); joined(); return {}; } catch (e) { return stuck(e); } },
  joinSkip: async () => { joined(); (await server()).skipJoin(); },

  dropWay: async ({ way }) => { if (!LIVE) return { say: demoDrop(way) }; await (await server()).dropWay(way); return { say: dropSay(way).done }; },
  leave: () => { logout(); },
  /** 沒給 sure：先看會怎樣、會不見什麼；sure：照剛剛看到的做。刪好了回到封面，回傳 null；要等訂單寄出的先登記，回傳登記好的樣子 */
  gone: async ({ sure = false }) => {
    const say = (look) => { const v = goneSay(look, !!LIVE); looked().at = look; return { title: v.title, text: v.text, open: v.open || [], gone: v.gone || [], keep: v.keep || "", yes: v.yes || "", sure: v.sure || "", busy: v.busy || "", undo: v.undo || "", no: v.no }; };
    if (!LIVE) {
      if (!sure) return say({});
      demoGone();
      localStorage.removeItem(DEMO);
      toast(goneSay({}, false).done, { icon: "trash" });
      restart();
      return null;
    }
    const live = await server();
    if (!sure) return say(await live.erase());
    try { const r = await live.erase(looked().at || {}); return r && say(r); } catch (e) { if (e.data?.open) return say(e.data); throw e; }      // 剛剛又多了一張單：照新的再看一次
  },
  /** 登記過的，不刪了 */
  stay: async () => { await (await server()).stay(); return { say: STAY }; },

  noteSeen: () => { readNotes(); },
  /** 打開來看過了：從「我的」最上面拿掉 */
  noteOpen: ({ id }) => { held().delete(id); globalThis.ZO_CHANGED(); },
};
