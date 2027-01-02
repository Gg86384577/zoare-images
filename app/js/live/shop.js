// ZOARÉ 商城（正式版）— 跟伺服器接起來：登入、商品、會員和訂單、送單、自己更新
//
//   open()     拿登入代號 → 讀商品和自己的訂單。沒登入、連不上：回 { route: "login" }，先停在封面
//   登入、帳號  三種登入（signIn）、接上另一種（addWay、peek、join）、拿掉（dropWay）、刪除帳號（erase）。都不碰畫面，要說的話在 data/who.js
//   送單       批發、女裝走 /shop/order，代購、補運費走 /daigou/api/order，跟原本的商城同一條路：
//              後台、LINE 通知、自動對帳看到的是同一張訂單。每次送單有自己的編號，重送也只會成立一張
//   換人登入   同一支手機換了人，購物車、收件資料、我的商城各用各的（core/store.js 的 useOwner）
//   自己更新   看訂單的畫面 2 分鐘一次、其他畫面 10 分鐘一次；離開再回來馬上更新
// 金額、數量以伺服器回的為準：送出前剛好下架的商品，伺服器不會收，這裡會說清楚。

import { LIVE } from "../config.js";
import { nav, restart } from "../core/app.js";
import { OUT } from "../core/landing.js";
import { place } from "../core/place.js";
import { wait } from "../core/dom.js";
import { nt } from "../core/format.js";
import { lastFive } from "../core/number.js";
import { toast } from "../core/sheet.js";
import { useOwner } from "../core/store.js";
import { useSource, loadCatalog, reloadCatalog, catalogAge, lineMissing, getItem, getPool, setPools, setLeft } from "../data/catalog.js";
import { session, connect, syncAccount, commitOrder, putOrder, listOrders, getOrder, feeOrder, fiveAsk, resetSession, signOut, cartSet, cartLines, cartTake, clockIs, lastPickup } from "../data/session.js";
import { setWishesIf, useWishRemote, wishMark, wishSeen } from "../data/wish.js";
import { setNotes, clearNotes, useNotesRemote } from "../data/notes.js";
import { whySay, mergedSay, goneSay, switchedSay, keepWay, clearWay, lastWay } from "../data/who.js";
import { ask, at, tokenBox } from "./api.js";
import { bagOf, movedText } from "./bag.js";
import { SHOP_PARTS, follow, wipe } from "../data/bag.js";
import { buildCatalog } from "./goods.js";
import { fitOrder, mergeRecent, sendLine, cannotSend } from "./orders.js";
import * as who from "./who.js";

const MIN = 60000;
const RANK = { none: 0, gen: 1, vip: 2 };
const box = tokenBox("zo_t", { name: "zo_in", path: "/app/" });      // 跟原本的商城共用同一個登入
const bagAt = (id, path) => bagOf({ id, path, header: "x-shop", parts: SHOP_PARTS, key: () => box.value, who: () => box.who });
/** 搬家（裝到手機的時候）：購物車、收藏、我的商城一起帶過去 */
export const bag = bagAt("shop", "/shop/bag");
/** 店家自己按「搬到別支手機」的：另外放一包，一定要在新手機按「搬過來」才拿（不然這支手機自己的 app 一打開就先拿走了） */
export const mallBag = bagAt("mall", "/shop/bag?for=mall");
/** 現在登入的代號（我的商城發布、拿客人的單要用；live/mall.js） */
export const token = () => box.value;
const recent = new Map();                     // 剛送出、剛改過的訂單（mergeRecent）
let member = null;                            // 剛買會員方案時手上的會員資料：{ user, until }
let info = { pay: { bank: "", linepay: "" }, news: [] };
let feeDesk = null;                           // 補運費：老闆後台那個「運費補款」項目的說明和上限；沒開放就是 null
let last = 0, busy = null, wired = false;
let fresh = null;                             // 剛用 Google、Apple 第一次登入：那張票先留著，他說「以前用 LINE 買過」就用得到
let next = null, hello = null, bye = "";      // 打開之後：要接著問他的（todo）、要說的一句；回到封面的時候要說的一句
const past = new Set();                       // 帳號合起來之前用的登入代號：送到一半換掉的，還是同一個人

/* ---------- 讀資料 ---------- */

/** 少了它也能開的資料：最多等 8 秒；馬上就失敗的再試一次。還是不行就先不放，不讓客人卡在開機 */
async function soft(path) {
  const t = Date.now();
  try { return await ask(path, { ms: 8000 }); } catch { if (Date.now() - t > 3000) return null; }
  return ask(path, { ms: 5000 }).catch(() => null);
}
const got = {};                               // 上一次拿到的女裝、代購：這次拿不到就先用舊的，不會整區不見

async function fetchAll() {
  const [catalog, hot, clr, pools, specs, women, daigou, week] = await Promise.all([ask("/shop/catalog", { ms: 60000 }), soft("/shop/hot"), soft("/shop/clr"), soft("/shop/pools"), soft("/shop/specs"),
    soft("/women/app.json"), soft(`/daigou/api/products?t=${encodeURIComponent(box.value)}`), ask("/media/week/list.json", { ms: 6000 }).catch(() => null)]);      // 每週自動去背的照片：沒拿到就放原本的照片
  if (women) got.women = women;
  if (daigou) got.daigou = daigou;
  if (daigou) { const p = (daigou.products || []).find((x) => x.kind === "ship" && x.state === "open"); feeDesk = p ? { id: p.id, max: p.max, rules: p.rules || [], rv: p.rv } : null; }
  return buildCatalog({ catalog, hot, clr, pools, specs, week, ...got }, { base: LIVE.base });
}

/** 女裝、代購有沒載入成功的：過一下自己再試，拿到了就把畫面換新 */
const AGAIN = [15, 30, 60, 120, 300];
function fetchMissed(n = 0) {
  const need = ["women", "daigou"].filter(lineMissing);
  if (!need.length || n >= AGAIN.length) return;
  setTimeout(async () => {
    if (box.value && !document.hidden) await reloadCatalog();
    if (need.some((x) => !lineMissing(x))) { dropGone(); if (["home", "browse", "cart"].includes(nav.route) && nav.depth === 1) nav.refresh(); }
    fetchMissed(n + 1);
  }, AGAIN[n] * 1000);
}

const account = () => ask(`/shop/app?t=${encodeURIComponent(box.value)}`);

/** 已經知道的單：這裡的；found 有給就是那一包裡記著的（購物車從那邊搬過來的時候用） */
const seenOrders = (found) => new Set((found ? [].concat(found.get("session")?.orders || []) : listOrders()).map((o) => o?.id));
/** 伺服器給的會員、訂單 → 放進畫面用的資料。mark＝開始拿的時候許願動到第幾次（data/wish.js 的 wishMark）：拿的途中送出、拿掉過許願，這一份的許願就不用。known 見 boughtElsewhere */
function take(j, { now = Date.now(), mark = wishMark(), known = seenOrders() } = {}) {
  last = now;
  clockIs(j.now);
  info = { pay: { bank: "", linepay: "", ...j.pay }, news: j.news || [] };
  setPools(j.pools);
  const orders = mergeRecent(j.orders.map((o) => fitOrder(o, getItem, getPool)), recent, now);
  const u = j.user, user = member && now < member.until && RANK[u.tier] < RANK[member.user.tier] ? { ...u, tier: member.user.tier, until: member.user.until, coupons: member.user.coupons, pack: member.user.pack } : u;
  syncAccount({ user: { credit: [], ...user }, orders });
  if (!lastWay()) keepWay(u.ways?.[0]);
  if (Array.isArray(j.wishes)) setWishesIf(mark, j.wishes, j.wishVer);
  if (Array.isArray(j.notes)) setNotes(j.notes, j.unread);
  boughtElsewhere(known);
  claim();
}
/**
 * 同一個人在別的地方（LINE 裡面、主畫面的 app、另一支手機、原本的商城）下的單，這裡的購物車還放著一樣的：扣掉，不然會再買一次。
 * 只扣下單之前就放著的；下單之後又放進來的，是還要再買的。訂單的時間只記到幾分，所以多算一分鐘。
 * known＝放這些東西的那支手機已經知道、已經扣過的單。還在等結果的那一張不算，由 claim 處理。
 */
function boughtElsewhere(known) {
  const { cart, cartAt, sending } = session.get(), waiting = new Set(Object.values(sending)), sum = (c) => c.reduce((n, l) => n + l.qty, 0);
  const first = Math.min(...Object.values(cartAt).filter(Boolean));      // 最早放進來的那一樣（空的購物車是無限大）：更早的單都不用看
  for (const o of listOrders()) if (o.at + MIN > first && !known.has(o.id) && o.status !== OFF && !waiting.has(o.rid)) cartTake(o.lines, o.at + MIN);
  if (sum(session.get().cart) < sum(cart)) say("購物車裡有東西已經下過單了，幫你拿掉了", "info");
}

/**
 * 帳號合在一起了（在這裡合的，或在另一支手機合的，伺服器給了新的登入代號）：換成留下來的那一個，這支手機上的購物車、收藏、我的商城跟著過去。
 * 回傳兩邊都已經知道的訂單（boughtElsewhere 用：在這裡下過的單，不會再扣一次購物車）
 */
function adopt(t) {
  const known = seenOrders(), old = box.value, was = box.who;
  if (!t || t === old || !box.renew(t)) return known;
  past.add(old);
  if (box.who === was) return known;
  follow(SHOP_PARTS, was, box.who);
  sit();
  return new Set([...known, ...seenOrders()]);
}

/** 更新會員和訂單；同時只跑一個。沒登入就不問（下完單排好幾秒後再問一次，那之前登出了） */
export function refresh() {
  if (!box.value) return Promise.resolve();
  const mine = box.value, mark = wishMark();
  busy ||= account().then((j) => { if (box.value === mine) take(j, { mark, known: adopt(j.t) }); }).catch((e) => { if (e.login) expire(mine, e); throw e; }).finally(() => { busy = null; });
  return busy;
}
const quiet = () => refresh().catch(() => {});
const soon = (ms = 2500) => setTimeout(quiet, ms);
/** 跳樓大拍賣剩幾個（賣得快，下單後馬上再問一次） */
const refreshLeft = () => ask(`/shop/clr?v=${Date.now()}`).then((r) => setLeft(r.left)).catch(() => {});

/* ---------- 打開、登入、登出 ---------- */

/** 用 LINE 登入：到 LINE 同意之後，會帶著登入代號回到這裡。to＝從連結來的要去哪（data/startlink.js 的 carryOf），伺服器登入完帶回來 */
export const login = (to = "") => { location.href = at(`/shop/login?g=APP${to ? `&to=${encodeURIComponent(to)}` : ""}`); };
/** 登入封面的三顆按鈕。LINE 走原本那條路；Google、Apple 走「票」（live/who.js）。不能登入會丟錯誤（訊息是給人看的） */
export const signIn = async (way, to = "") => (way === "line" ? login(to) : who.begin(way, { to }));

/** 現在這個登入代號不能用了：忘掉它。e.gone＝帳號刪掉了，手機上他的東西也拿掉；別的視窗又重新登入了就不動：那是新的帳號 */
function forget(e) { const id = box.who; box.drop(box.value); if (e.gone && !box.came()) cleared(id); }
/** 伺服器說 used 這個登入代號不能用了：回到封面。那一次用的已經不是現在這一個（剛剛換過新的、登出了）就不算；別的視窗換過新的，重新打開會接著用 */
function expire(used, e) { if (!used || used !== box.value) return; forget(e); restart(); }
/** 換到別的瀏覽器的時候，連結帶不帶得到登入：LINE 的可以；Google、Apple 的登入代號不放在網址上，換過去要再登入一次 */
export const carries = () => /^U/.test(box.who);
/**
 * 換到手機的瀏覽器用的連結，帶著他的登入。go＝打開之後要去哪（空的就是首頁）；moved＝購物車那些打包好了。
 * LINE 看到網址帶著 OUT 就會跳出去；登入時 LINE 自己開的那種視窗（LIFF）不看這個，要請 LINE 的程式幫忙開（/shop/liff?ext=1，在 app-invite.js）。
 * direct＝要複製給他貼到瀏覽器的：一定給能直接打開的網址
 */
export function homeLink({ go = "install", moved = false, direct = false } = {}) {
  if (place().app === "liff" && !direct && carries()) return at(`/shop/liff?ext=${go ? "1" : "home"}${moved ? "&b=1" : ""}`);
  const q = new URLSearchParams({ ...(carries() ? { t: box.value } : {}), ...(go ? { go } : {}), ...(moved ? { b: "1" } : {}), [OUT]: "1" });
  return `${LIVE.base || location.origin}/app/?${q}`;
}
/** 主畫面的 app：登入碼從剪貼簿、輸入框貼進來。對的話重新打開，回傳 true */
export function enter(text) { if (!box.put(text)) return false; restart(); return true; }
/** 搬進來之後：商城搬過來了，網路上那一份就由這裡接手。回傳說給人聽的一句（什麼都沒搬、購物車裡的都已經買過了，就不提） */
function arrive(got) {
  if (got.includes("seller")) setTimeout(() => import("./mall.js").then((m) => m.carryOn()).catch(() => { /* 沒換成：打開我的商城會問他 */ }), 1500);
  return movedText(got.filter((x) => x !== "session" || session.get().cart.length));
}
/**
 * 店家按「搬過來」：先看他在別支手機按「搬到別支手機」的那一包，沒有的話再看裝到手機時打包的。連不上會丟錯誤。
 * 回傳 null（還沒有）；有就回一個函式：叫了才放進來，回傳說給人聽的一句。over＝這裡已經有的商城整個換掉（要先問過他）
 */
export async function moveHere() {
  for (const b of [mallBag, bag]) {
    const found = await b.look();
    if (found?.has("seller")) return (over = false) => {
      const got = found.put(over ? ["seller"] : []);
      if (got.includes("session")) { boughtElsewhere(seenOrders(found)); dropGone(); }
      return arrive(got);
    };
  }
  return null;
}
/** 在別的地方登入好了（登入跳到瀏覽器去做的）：主畫面的 app 回到前面時看一下，有就直接進去 */
export const cameBack = () => { if (!box.came()) return false; restart(); return true; };

/* ---------- 許願（data/wish.js 透過這三個跟伺服器講話） ---------- */
/** 伺服器回的清單是這個人的才收（送到一半換人登入就不收） */
const wishCall = async (path, body) => {
  const mine = box.value;
  const j = await ask(path, { body: { t: mine, seen: wishSeen(), ...body }, ms: 30000 }).catch((e) => { if (e.login) expire(mine, e); throw e; });
  if (box.value === mine && Array.isArray(j.wishes)) setWishesIf(wishMark(), j.wishes, j.ver);      // 比手上的還舊就不收（那個機房還沒看到剛剛改的）
  return j;
};
const wishRemote = {
  send: async (w) => (await wishCall("/shop/wish", w)).wish,
  drop: async (id) => { await wishCall("/shop/wish/drop", { id }); },
  pic: (id) => at(`/shop/wish/pic?t=${encodeURIComponent(box.value)}&id=${encodeURIComponent(id)}`),
};
let leave = null;
/** 登出、登入過期的時候還要做的事（手機通知：shop/boot.js） */
export const onLeave = (fn) => { leave = fn; };
function signedOut() {
  leave?.();                                  // 這支手機不再跳他的通知（要在登入代號丟掉之前說）
  signOut();                                  // 他的購物車留在這支手機，會員、訂單、收件資料、通知清掉
  clearNotes();
  box.drop();
  useOwner("");
  resetSession();
  recent.clear();
  who.forget();
  member = null; told = ""; last = 0; fresh = null; next = null;
}
function logout() { signedOut(); restart(); }

/* ---------- 帳號：接上另一種登入、合在一起、拿掉、刪除（都不碰畫面，要說的話在 data/who.js） ---------- */

/** 現在可以用哪幾種登入 */
export const haveWays = who.haveWays;
/** 登入過期的先回到封面，其他的錯誤交給畫面說 */
const asked = (call) => { const mine = box.value; return call.catch((e) => { if (e.login) expire(mine, e); throw e; }); };

/** 打開之後要接著問他的：{ ask: "old" } 第一次用 Google、Apple 來，問以前用 LINE 買過嗎｜{ join } 剛登入的那一個要跟現在這個帳號合在一起。拿過就沒了 */
export const todo = () => { const x = next; next = null; return x; };
/** 在「登入方式」按「加上」：去登入另一種，回來就接上 */
export const addWay = (way) => who.begin(way, { want: "join" });
/**
 * 他說以前用 LINE 買過：去用 LINE 登入，回來就接上，跟「加上 LINE」是同一條路（在 LINE 的程式裡登入完，會回到原本的瀏覽器）。
 * iPhone 主畫面的 app 例外：登入完會停在 Safari，帶不回來。先回封面再去，貼上登入碼之後，用剛剛 Google、Apple 給的那一張票反過來接
 */
export async function oldLine() {
  const p = place(), ticket = fresh, self = box.who;
  fresh = null;
  if (!(p.home && p.os === "ios")) return addWay("line");
  signedOut();
  restart();
  if (ticket) who.park(ticket, self);
  login("go-app");
}
/** 合起來會變怎樣，先看不動手：{ keep, join, empty 剛開的帳號沒東西要搬, same 本來就是同一個 }。不能合會丟錯誤，訊息說為什麼 */
export async function peek(back) {
  const r = await asked(who.link(box.value, back, true)).catch((e) => { if (e.data && !e.data.busy) who.forget(); throw e; });
  if (r.same) who.forget();
  return r;
}
/** 合在一起。成功就換成留下來的那個帳號，重新打開，打開之後說一聲 */
export async function join(back) {
  const r = await asked(who.link(box.value, back));
  who.forget();
  adopt(r.t);
  hello = [mergedSay(r), "check"];
  restart();
  return r;
}
/** 先不合：剛登入的那一個就當作沒這回事 */
export const skipJoin = who.forget;
/** 拿掉一種登入。回傳剩下哪幾種。別支手機都要重新登入，這一支換成新的代號 */
export async function dropWay(way) {
  const { ways, t } = await asked(who.unlink(box.value, way));
  adopt(t);
  session.set((s) => ({ ...s, user: { ...s.user, ways } }));
  return ways;
}
/** 帳號不在了：這支手機上他的東西也全部拿掉，回到封面說一聲 */
function cleared(id = box.who) {
  signedOut();
  wipe(id);
  clearWay();
  for (const k of ["zo_form", "zo_cart"]) try { localStorage.removeItem(k); } catch { /* 讀不到的瀏覽器，本來就沒有存 */ }      // 原本的商城記的收件資料、購物車
  bye = goneSay().done;
}
/**
 * 刪除帳號。look 沒給＝先看會怎樣，回傳伺服器說的（data/who.js 的 goneSay 拿去說）；給了＝照剛剛看到的那一份做：
 * 不用等的馬上刪，回到封面，回傳 null；要等訂單寄出的先登記，回傳登記好的樣子
 */
export async function erase(look = null) {
  const r = await asked(who.erase(box.value, look ? { sure: true, cut: look.cut || [], ...(goneSay(look).later ? { later: true } : {}) } : {}));
  if (!look) return r;
  if (r.later) { byeIs({ at: r.asked, due: r.due }); quiet(); return r; }      // 還沒付款的單取消了：訂單也拿一次新的
  cleared();
  restart();
  return null;
}
const byeIs = (x) => session.set((s) => ({ ...s, user: { ...s.user, bye: x } }));
/** 登記過的，不刪了 */
export async function stay() { await asked(who.erase(box.value, { keep: true })); byeIs(undefined); }

/** 換成現在登入的這個人。還沒拿到他的資料之前什麼都沒有，不會把示範的會員、訂單當成真的 */
function sit() {
  useOwner(box.who);
  connect({ order, pay, ship, cancel, fee, logout, info: () => ({ ...info, fee: feeDesk, pack: at(`/shop/pack?t=${encodeURIComponent(box.value)}`) }) });
}

/** moved＝剛從 LINE 換到手機的瀏覽器（網址帶著 b=1），購物車那些已經打包在伺服器上（live/bag.js） */
export async function open({ moved = false } = {}) {
  const back = who.landed(), came = who.ready(back) && back.want !== "join", viaLine = new URLSearchParams(location.search).has("t");
  let why = bye;
  bye = "";
  box.take();
  sit();
  if (viaLine && box.value) keepWay("line");
  if (came && !back.now && box.value) who.forget();      // 上次沒換成的票：後來已經用別的方式登入了，不要了
  // 剛用 Google、Apple 登入回來：拿票換登入代號。換到一半斷線、伺服器在忙的，票還留著，按「再試一次」接著換
  else if (came) {
    try {
      const r = await who.trade(back);
      box.put(r.t);
      sit();
      who.forget();
      keepWay(r.way);
      if (r.fresh && r.k) { fresh = { k: r.k, v: back.v, way: r.way }; next = { ask: "old", way: r.way }; }
    } catch (e) {
      if (e.net || e.data?.busy) return { route: "login", params: { offline: e.message } };
      who.forget();
      why = e.message;
    }
  } else if (back?.e) why = whySay(back.e, back.way, !!box.value);
  useWishRemote(wishRemote);
  useNotesRemote({ seen: (at) => who.seen(box.value, at) });
  if (!box.value) {
    if (moved) bag.fetch(true);      // Google、Apple 的連結不帶登入：先記著是從 LINE 換過來的，登入完才去拿
    return why ? { route: "login", params: { why } } : { route: "login" };
  }
  useSource(fetchAll);
  try {
    const [j, , found] = await Promise.all([account(), loadCatalog(), bag.fetch(moved)]);
    let got = [];
    try { got = found?.put() || []; } catch { say("原本的購物車、我的商城太大，這裡放不下，先留在原本的地方", "alert"); }
    const known = got.includes("session") ? seenOrders(found) : null, both = adopt(j.t);      // 要在放進來之後：搬來的購物車裡，後來在 LINE 下過單的才會扣掉
    take(j, { known: known || both });
    const text = arrive(got);
    if (text) say(text, "check");
  } catch (e) {
    if (e.login) {
      forget(e);
      why = bye || "登入過期了，請再登入一次。";
      bye = "";
      return { route: "login", params: { why } };
    }
    return { route: "login", params: { offline: e.known ? e.message : "商品沒有載入成功，請再試一次。" } };
  }
  moveIn();
  dropGone();
  if (back?.want === "join" && back.k && back.self !== box.who) next = { join: back };      // 要接在一起的：先把畫面打開，再問他
  else if (why) say(why, "info");
  else if (viaLine && box.other) say(switchedSay(session.get().user.name), "user");
  if (hello) { say(...hello); hello = null; }
  const miss = [lineMissing("women") && "女裝", lineMissing("daigou") && "代購"].filter(Boolean);
  if (miss.length) { say(`${miss.join("、")}的商品剛剛沒有載入成功，等一下會自己再試`, "info"); fetchMissed(); }
  if (Object.keys(session.get().sending).length) soon(6000);       // 上次有一張單不知道成立了沒：過幾秒再看一次
  if (!wired) { wired = true; watch(); }
  return null;
}

/** 剛開好、剛換畫面的時候說一句話：等畫面進來再說 */
const say = (text, icon) => setTimeout(() => toast(text, { icon, ms: 4200 }), 900);

/**
 * 第一次用 app：把原本商城的購物車、收件資料帶過來（同一支手機、同一個網址才看得到）。
 * 原本的商城沒有分人，所以一支手機只帶一次；這支手機上次登入的是別人，就不帶（那是別人的）。
 */
function moveIn() {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  let mine = false;
  try { mine = !localStorage.getItem("zoare-app/moved") && !box.other; localStorage.setItem("zoare-app/moved", "1"); } catch { /* 不能存資料的瀏覽器，本來就沒有舊的可以帶 */ }
  if (!mine) return;
  const f = read("zo_form"), old = read("zo_cart");
  if (f?.name && !lastPickup().name) session.set({ pickup: { name: String(f.name), phone: String(f.phone || ""), store: String(f.addr || "") } });
  if (old && typeof old === "object" && !session.get().cart.length) for (const [k, q] of Object.entries(old).slice(0, 300)) { const small = /\|S$/.test(k); if (Number(q) > 0) cartSet(k.replace(/\|S$/, ""), Number(q), small ? { small } : {}); }
}

/** 購物車的這一列是哪一條線（商品找不到了也看得出來） */
const lineOfRow = (l) => (l.mode ? "daigou" : /^(?:韓系女裝\|)?p[0-9a-z]{8,}$/.test(l.id) ? "jp" : "women");
/** 購物車裡已經下架的拿掉，並且說一聲。那條線的商品這次沒載入成功的不算下架，先留著 */
function dropGone() {
  const cart = session.get().cart, kept = cart.filter((l) => l.id.startsWith("plan:") || getItem(l.id) || lineMissing(lineOfRow(l)));
  if (kept.length === cart.length) return;
  session.set({ cart: kept });
  say(`購物車裡有 ${cart.length - kept.length} 樣下架了，已經幫你拿掉`, "info");
}

/* ---------- 自己更新 ---------- */

const CLOSE = new Set(["me", "orders", "order", "paid", "pools"]);          // 正在看訂單的畫面，更新得勤一點
function watch() {
  setInterval(() => { if (!document.hidden && box.value && Date.now() - last > (CLOSE.has(nav.route) ? 2 : 10) * MIN) quiet(); }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!box.value) return;
    if (document.hidden) { sendCart(true); return; }
    if (Date.now() - last > MIN) quiet();
    if (catalogAge() > 60 * MIN) reloadCatalog().then(dropGone);
  });
  let cart = session.get().cart, timer = 0;
  session.subscribe((s) => { if (s.cart === cart) return; cart = s.cart; clearTimeout(timer); timer = setTimeout(sendCart, 4000); });
}

/** 批發購物車也告訴伺服器一份：老闆在後台看得到誰還沒結帳，才能提醒 */
let told = "";
function sendCart(leaving = false) {
  const cart = {};
  for (const l of session.get().cart) if (getItem(l.id)?.line === "jp") cart[l.id + (l.small ? "|S" : "")] = l.qty;
  const body = JSON.stringify({ t: box.value, cart });
  if (!box.value || body === told || (!told && !Object.keys(cart).length)) return;
  told = body;
  fetch(at("/shop/cart"), { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: leaving === true }).catch(() => { told = ""; });
}

/* ---------- 送單 ---------- */

const keep = (order) => { recent.set(order.id, { order, until: Date.now() + 3 * MIN }); return order; };
const formOf = (o) => ({ name: o.pickup.name, phone: o.pickup.phone, addr: o.pickup.store, note: o.note, pay: o.pay === "bank" ? "轉帳" : "LINE Pay" });

/*
 * 每一次送單有自己的編號（rid），伺服器記在訂單上。沒收到回應的時候，不知道成立了沒：
 *   有這個編號的單 → 成立了，以伺服器那一張為準；沒有 → 請客人再按一次，用的還是同一個編號，伺服器不會成立兩張。
 * 還不知道結果的記在 session 的 sending，關掉 app 再打開也還在；之後每次更新訂單都會對一次（claim）。
 * 哪一筆：jp、women（一條線一張單）｜daigou:商品代號（代購一個商品一張）｜fee:訂單編號（補運費）
 */
const flying = new Map();                     // 正在送的：jp、women、daigou、fee:訂單編號
/** 同一筆同時只送一次。還在送的時候又按（離開那一頁再回來按），等的是同一次 */
function single(key, fn) {
  if (!flying.has(key)) flying.set(key, fn().finally(() => flying.delete(key)));
  return flying.get(key);
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => (x % 36).toString(36)).join("");
const setSending = (key, rid) => session.set((s) => { const { [key]: old, ...rest } = s.sending; return { ...s, sending: rid ? { ...rest, [key]: rid } : rest }; });
const OFF = "已取消";

/** 送出去，等伺服器回單號。回 { id, total }；有 real 就是「其實早就成立了」，內容以那一張為準 */
async function send(key, path, body) {
  const mine = box.value, rid = session.get().sending[key] || newId();
  setSending(key, rid);
  let r = null;
  try { r = await ask(path, { body: { t: mine, ...body, rid }, ms: 40000 }); } catch (e) {
    if (e.login) expire(mine, e);
    else if (!e.net) setSending(key);                              // 伺服器清楚說不行：沒有成立，下次是新的一筆
    if (!e.net) throw e;
  }
  if (box.value !== mine && !past.has(mine)) throw new Error("剛剛換了登入的人。這張單有沒有成立，用原本的帳號登入就看得到。");
  if (r && !r.again) { setSending(key); return r; }
  let looked = false;
  for (const gap of r ? [0, 2000] : [1500, 4000]) {
    await wait(gap);
    try { await refresh(); looked = true; } catch { continue; }
    const real = listOrders().find((o) => o.rid === rid && o.status !== OFF);
    if (real) { setSending(key); return { id: real.id, total: real.total, real }; }
  }
  throw new Error(r ? `這張單剛才就成立了（${r.id}），現在網路不穩，還看不到內容。等一下到「我的 → 全部訂單」看。`
    : looked ? "網路不穩，沒有收到回應。查過了，這張單還沒有成立，請再按一次。" : "網路不穩，不確定有沒有送出去。等網路好一點再按一次，同一張單不會成立兩次。");
}

/** 還不知道結果的單，在伺服器那邊找到了：買走的從購物車扣掉，說一聲；正停在結帳頁就直接帶去付款 */
function claim() {
  const found = [];
  for (const [key, rid] of Object.entries(session.get().sending)) {
    if (flying.has(key) || flying.has(key.split(":")[0])) continue;      // 正在送的，由送單那邊處理
    const o = listOrders().find((x) => x.rid === rid);
    if (!o) continue;
    setSending(key);
    if (o.status === OFF) continue;
    cartTake(o.lines);
    found.push(o);
  }
  if (!found.length) return;
  const at = nav.route === "checkout" && found.find((o) => o.line === (nav.params?.line || session.get().line));
  if (at) nav.replace("paid", { id: at.id, notice: "剛才沒收到回應的那張單，其實已經成立了，不用再送一次。" });
  else say(found[0].ref ? "剛剛的運費單已經開好了" : "剛剛的訂單已經送出了，在「我的」看得到");
}

/** 送出後拿伺服器的正式內容（最多等 4 秒，拿不到就先用手上這一份，等一下會自己更新） */
async function settle(ids) {
  for (const id of ids) if (recent.has(id)) recent.get(id).until = Date.now() + 3 * MIN;
  await Promise.race([refresh().catch(() => {}), wait(4000)]);
  soon(8000);
  return ids.map((id) => getOrder(id));
}

async function order(d) {
  const line = d.order.line, same = flying.has(line), r = await single(line, () => (line === "daigou" ? proxies(d) : one(d)));
  return same && cartLines(line).length ? { ...r, notice: "這是剛剛送出的那一張。後來改的還在購物車，要再送一次。" } : r;
}

async function one({ order: o, rows, credit }) {
  const no = cannotSend(rows);
  if (no.length) throw new Error(`「${no[0].item?.name || "有一樣商品"}」這個顏色現在不能線上下單，請先從購物車拿掉，或用 LINE 問我們。`);
  const r = await send(o.line, "/shop/order", { items: rows.map(sendLine), form: formOf(o), plat: o.line === "women" ? "women" : "jp", coupon: credit?.id || "" })
    .catch(async (e) => { if (e.data && rows.some((l) => l.item?.clr)) await Promise.race([refreshLeft(), wait(3000)]); throw e; });      // 拍賣的剛被別人買走：回購物車就寫著剩幾個
  if (r.real) {                                                    // 早就成立了：後來又改的還留在車裡
    cartTake(r.real.lines);
    const more = cartLines(o.line).length > 0;
    return { orders: [r.real], error: "", notice: more || r.total !== o.total ? `這張單剛才就成立了，內容是第一次送出時的樣子。${more ? "後來改的還在購物車，要再送一次。" : ""}` : "" };
  }
  const made = keep({ ...o, id: r.id, total: r.total ?? o.total });
  commitOrder({ order: made, rows, credit });
  if (rows.some((l) => l.plan)) member = { user: session.get().user, until: Date.now() + 3 * MIN };
  if (rows.some((l) => l.item?.clr)) refreshLeft();
  const orders = await settle([r.id]);
  return { orders, error: "", notice: made.total === o.total ? "" : `送出前剛好有商品下架或改價，這張單以 ${nt(made.total)} 為準，明細在訂單裡。` };
}

/** 代購：一個商品是一張單（各自的結單時間、注意事項），車裡有幾個就送幾張 */
async function proxies({ order: o, rows }) {
  const by = new Map(), done = [], changed = [];
  let error = null;
  for (const l of rows) by.set(l.id, [...(by.get(l.id) || []), l]);
  for (const [id, ls] of by) {
    try {
      const r = await send(`daigou:${id}`, "/daigou/api/order", { pid: id, items: ls.map((l) => ({ v: Number(l.variant), q: l.qty })), form: formOf(o), agree: true, rv: ls[0].item.dg.rv });
      const lines = o.lines.filter((l) => l.id === id), sum = lines.reduce((n, l) => n + l.sub, 0), total = r.total ?? sum;
      if (r.real) cartTake(r.real.lines); else commitOrder({ order: keep({ ...o, id: r.id, total, goods: total, lines }), rows: ls });
      if (total !== sum) changed.push(by.size > 1 ? `「${ls[0].item.name}」${nt(total)}` : nt(total));
      done.push(r.id);
    } catch (e) {
      error = e;
      if (e.data?.reload) await reloadCatalog();            // 注意事項剛改過：拿新的，請客人再看一次
      if (e.login || !e.data) break;
    }
  }
  if (!done.length) throw error;
  return { orders: await settle(done), error: error ? `已經送出 ${done.length} 張，還有 ${by.size - done.length} 樣沒送出去：${error.message}` : "",
    notice: changed.length ? `代購的價錢每天會更新，跟剛才看到的不一樣，以訂單為準：${changed.join("、")}。` : "" };
}

/** 補運費：老闆那邊是一張只有運費的代購單，記著原本的單號 */
const fee = (d) => single(`fee:${d.order.id}`, () => payFee(d));
async function payFee({ order: o, amount, pay: how }) {
  if (!feeDesk) throw new Error("現在不能在這裡付運費，請用 LINE 問我們。");
  const pickup = o.pickup?.name && o.pickup?.phone ? o.pickup : lastPickup();
  let r;
  try { r = await send(`fee:${o.id}`, "/daigou/api/order", { pid: feeDesk.id, amount, form: { ...formOf({ pickup, note: "", pay: how }), ref: o.id }, agree: true, rv: feeDesk.rv }); }
  catch (e) { if (e.data?.reload) await reloadCatalog(); throw e; }                 // 說明剛改過：拿新的，請客人再看一次
  if (r.real) { if (r.total !== amount) say(`這張運費單剛才就開好了，金額是 ${nt(r.total)}`, "info"); return r.real; }
  putOrder(keep(feeOrder({ ...o, pickup }, { id: r.id, amount: r.total ?? amount, pay: how })));
  return (await settle([r.id]))[0];
}

/* ---------- 改訂單 ---------- */

async function change(path, body) {
  const j = await asked(ask(path, { body: { t: box.value, ...body } }));
  const o = keep(fitOrder(j.order, getItem, getPool));
  putOrder(o);
  soon();
  return o;
}
async function pay(id, text) {
  const five = lastFive(text);
  const way = getOrder(id)?.pay;                             // LINE Pay 的交易號碼找不到可以不填
  if (five.length !== 5 && !(way === "linepay" && !String(text || "").trim())) throw new Error(fiveAsk(way) + (way === "linepay" ? "，找不到就空著" : ""));
  return change("/shop/pay", { id, last5: five });
}
const ship = (id, how) => change("/shop/ship", { id, how });
async function cancel(id) { const o = await change("/shop/cancel", { id }); member = null; return o; }
