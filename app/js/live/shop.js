// ZOARÉ 商城（正式版）— 跟伺服器接起來：登入、商品、會員和訂單、送單、自己更新
//
//   open()     拿登入代號 → 讀商品和自己的訂單。沒登入、連不上：回 { route: "login" }，先停在封面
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
import { session, connect, syncAccount, commitOrder, putOrder, listOrders, getOrder, feeOrder, resetSession, signOut, cartSet, cartLines, cartTake, lastPickup } from "../data/session.js";
import { setWishesIf, useWishRemote, wishMark, wishSeen } from "../data/wish.js";
import { ask, at, tokenBox } from "./api.js";
import { bagOf, movedText } from "./bag.js";
import { SHOP_PARTS } from "../data/bag.js";
import { buildCatalog } from "./goods.js";
import { fitOrder, mergeRecent, sendLine, cannotSend } from "./orders.js";

const MIN = 60000;
const RANK = { none: 0, gen: 1, vip: 2 };
const box = tokenBox("zo_t", { name: "zo_in", path: "/app/" });      // 跟原本的商城共用同一個登入
/** 搬家（裝到手機的時候）：購物車、收藏、我的商城一起帶過去 */
export const bag = bagOf({ id: "shop", path: "/shop/bag", header: "x-shop", parts: SHOP_PARTS, key: () => box.value, who: () => box.who });
/** 現在登入的代號（我的商城發布、拿客人的單要用；live/mall.js） */
export const token = () => box.value;
const recent = new Map();                     // 剛送出、剛改過的訂單（mergeRecent）
let member = null;                            // 剛買會員方案時手上的會員資料：{ user, until }
let info = { pay: { bank: "", linepay: "" }, news: [] };
let feeDesk = null;                           // 補運費：老闆後台那個「運費補款」項目的說明和上限；沒開放就是 null
let last = 0, busy = null, wired = false;

/* ---------- 讀資料 ---------- */

/** 少了它也能開的資料：最多等 8 秒；馬上就失敗的再試一次。還是不行就先不放，不讓客人卡在開機 */
async function soft(path) {
  const t = Date.now();
  try { return await ask(path, { ms: 8000 }); } catch { if (Date.now() - t > 3000) return null; }
  return ask(path, { ms: 5000 }).catch(() => null);
}
const got = {};                               // 上一次拿到的女裝、代購：這次拿不到就先用舊的，不會整區不見

async function fetchAll() {
  const [catalog, hot, clr, pools, specs, women, daigou] = await Promise.all([ask("/shop/catalog", { ms: 60000 }), soft("/shop/hot"), soft("/shop/clr"), soft("/shop/pools"), soft("/shop/specs"),
    soft("/women/app.json"), soft(`/daigou/api/products?t=${encodeURIComponent(box.value)}`)]);
  if (women) got.women = women;
  if (daigou) got.daigou = daigou;
  if (daigou) { const p = (daigou.products || []).find((x) => x.kind === "ship" && x.state === "open"); feeDesk = p ? { id: p.id, max: p.max, rules: p.rules || [], rv: p.rv } : null; }
  return buildCatalog({ catalog, hot, clr, pools, specs, ...got }, { base: LIVE.base });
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

/** 伺服器給的會員、訂單 → 放進畫面用的資料。mark＝開始拿的時候許願動到第幾次（data/wish.js 的 wishMark）：拿的途中送出、拿掉過許願，這一份的許願就不用 */
function take(j, now = Date.now(), mark = wishMark()) {
  last = now;
  info = { pay: { bank: "", linepay: "", ...j.pay }, news: j.news || [] };
  setPools(j.pools);
  const orders = mergeRecent(j.orders.map((o) => fitOrder(o, getItem, getPool)), recent, now);
  const u = j.user, user = member && now < member.until && RANK[u.tier] < RANK[member.user.tier] ? { ...u, tier: member.user.tier, until: member.user.until, coupons: member.user.coupons, pack: member.user.pack } : u;
  syncAccount({ user: { credit: [], ...user }, orders });
  if (Array.isArray(j.wishes)) setWishesIf(mark, j.wishes, j.wishVer);
  claim();
}

/** 更新會員和訂單；同時只跑一個 */
export function refresh() {
  const who = box.value, mark = wishMark();
  busy ||= account().then((j) => { if (box.value === who) take(j, Date.now(), mark); }).catch((e) => { if (e.login) expire(); throw e; }).finally(() => { busy = null; });
  return busy;
}
const quiet = () => refresh().catch(() => {});
const soon = (ms = 2500) => setTimeout(quiet, ms);
/** 跳樓大拍賣剩幾個（賣得快，下單後馬上再問一次） */
const refreshLeft = () => ask(`/shop/clr?v=${Date.now()}`).then((r) => setLeft(r.left)).catch(() => {});

/* ---------- 打開、登入、登出 ---------- */

/** 用 LINE 登入：到 LINE 同意之後，會帶著登入代號回到這裡。to＝從連結來的要去哪（data/startlink.js 的 carryOf），伺服器登入完帶回來 */
export const login = (to = "") => { location.href = at(`/shop/login?g=APP${to ? `&to=${encodeURIComponent(to)}` : ""}`); };

function expire() { box.drop(); restart(); }
/**
 * 換到手機的瀏覽器用的連結，帶著他的登入。go＝打開之後要去哪（空的就是首頁）；moved＝購物車那些打包好了。
 * LINE 看到網址帶著 OUT 就會跳出去；登入時 LINE 自己開的那種視窗（LIFF）不看這個，要請 LINE 的程式幫忙開（/shop/liff?ext=1，在 app-invite.js）。
 * direct＝要複製給他貼到瀏覽器的：一定給能直接打開的網址
 */
export function homeLink({ go = "install", moved = false, direct = false } = {}) {
  if (place().app === "liff" && !direct) return at(`/shop/liff?ext=${go ? "1" : "home"}${moved ? "&b=1" : ""}`);
  const q = new URLSearchParams({ t: box.value, ...(go ? { go } : {}), ...(moved ? { b: "1" } : {}), [OUT]: "1" });
  return `${LIVE.base || location.origin}/app/?${q}`;
}
/** 主畫面的 app：登入碼從剪貼簿、輸入框貼進來。對的話重新打開，回傳 true */
export function enter(text) { if (!box.put(text)) return false; restart(); return true; }
/** 店家自己按「搬過來」：另一支手機打包好的（商城設定的「搬到別支手機」）拿進來。回傳搬了哪幾樣（說給人聽的一句）；還沒有東西就是空字串 */
export async function moveHere() {
  const got = movedText((await bag.fetch(false, true))());
  if (got) dropGone();
  return got;
}
/** 在別的地方登入好了（登入跳到瀏覽器去做的）：主畫面的 app 回到前面時看一下，有就直接進去 */
export const cameBack = () => { if (!box.came()) return false; restart(); return true; };

/* ---------- 許願（data/wish.js 透過這三個跟伺服器講話） ---------- */
/** 伺服器回的清單是這個人的才收（送到一半換人登入就不收） */
const wishCall = async (path, body) => {
  const who = box.value;
  const j = await ask(path, { body: { t: who, seen: wishSeen(), ...body }, ms: 30000 }).catch((e) => { if (e.login) expire(); throw e; });
  if (box.value === who && Array.isArray(j.wishes)) setWishesIf(wishMark(), j.wishes, j.ver);      // 比手上的還舊就不收（那個機房還沒看到剛剛改的）
  return j;
};
const wishRemote = {
  send: async (w) => (await wishCall("/shop/wish", w)).wish,
  drop: async (id) => { await wishCall("/shop/wish/drop", { id }); },
  pic: (id) => at(`/shop/wish/pic?t=${encodeURIComponent(box.value)}&id=${encodeURIComponent(id)}`),
};
function logout() {
  signOut();                                  // 他的購物車留在這支手機，會員、訂單、收件資料清掉
  box.drop();
  useOwner("");
  resetSession();
  recent.clear();
  member = null; told = ""; last = 0;
  restart();
}

/** moved＝剛從 LINE 換到手機的瀏覽器（網址帶著 b=1），購物車那些已經打包在伺服器上（live/bag.js） */
export async function open({ moved = false } = {}) {
  const token = box.take();
  useOwner(box.who);
  connect({ order, pay, ship, cancel, fee, logout, info: () => ({ ...info, fee: feeDesk, pack: at(`/shop/pack?t=${encodeURIComponent(box.value)}`) }) });
  useWishRemote(wishRemote);
  if (!token) return { route: "login" };
  useSource(fetchAll);
  try {
    const [j, , bring] = await Promise.all([account(), loadCatalog(), bag.fetch(moved)]);
    try { const got = movedText(bring()); if (got) say(got, "check"); } catch { say("原本的購物車、我的商城太大，這裡放不下，先留在原本的地方", "alert"); }
    take(j);
  } catch (e) {
    if (e.login) { box.drop(); return { route: "login", params: { why: "登入過期了，請再登入一次。" } }; }
    return { route: "login", params: { offline: e.known ? e.message : "商品沒有載入成功，請再試一次。" } };
  }
  moveIn();
  dropGone();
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
const formOf = (o) => ({ name: o.pickup.name, phone: o.pickup.phone, addr: o.pickup.store, note: o.note, pay: o.pay === "linepay" ? "LINE Pay" : "轉帳" });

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
  const who = box.value, rid = session.get().sending[key] || newId();
  setSending(key, rid);
  let r = null;
  try { r = await ask(path, { body: { t: who, ...body, rid }, ms: 40000 }); } catch (e) {
    if (e.login) expire();
    else if (!e.net) setSending(key);                              // 伺服器清楚說不行：沒有成立，下次是新的一筆
    if (!e.net) throw e;
  }
  if (box.value !== who) throw new Error("剛剛換了登入的人。這張單有沒有成立，用原本的 LINE 登入就看得到。");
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
  let j;
  try { j = await ask(path, { body: { t: box.value, ...body } }); } catch (e) { if (e.login) expire(); throw e; }
  const o = keep(fitOrder(j.order, getItem, getPool));
  putOrder(o);
  soon();
  return o;
}
async function pay(id, text) {
  const five = lastFive(text);
  if (five.length !== 5 && !(getOrder(id)?.pay === "linepay" && !String(text || "").trim())) throw new Error("請輸入 5 個數字（你匯款帳號的後五碼）");
  return change("/shop/pay", { id, last5: five });
}
const ship = (id, how) => change("/shop/ship", { id, how });
async function cancel(id) { const o = await change("/shop/cancel", { id }); member = null; return o; }
