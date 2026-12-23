// ZOARÉ 商城（正式版）— 跟伺服器接起來：登入、商品、會員和訂單、送單、自己更新
//
//   open()     拿登入代號 → 讀商品和自己的訂單。沒登入、連不上：回 { route: "login" }，先停在封面
//   送單       批發、女裝走 /shop/order，代購、補運費走 /daigou/api/order，跟原本的商城同一條路：
//              後台、LINE 通知、自動對帳看到的是同一張訂單
//   自己更新   看訂單的畫面 2 分鐘一次、其他畫面 10 分鐘一次；離開再回來馬上更新
// 金額、數量以伺服器回的為準：送出前剛好下架的商品，伺服器不會收，這裡會說清楚。

import { LIVE } from "../config.js";
import { nav, restart } from "../core/app.js";
import { wait } from "../core/dom.js";
import { nt } from "../core/format.js";
import { lastFive } from "../core/number.js";
import { toast } from "../core/sheet.js";
import { useSource, loadCatalog, reloadCatalog, catalogAge, getItem, getPool, setPools, setLeft } from "../data/catalog.js";
import { session, connect, syncAccount, commitOrder, putOrder, listOrders, getOrder, feeOrder, resetSession, cartSet } from "../data/session.js";
import { ask, at, tokenBox } from "./api.js";
import { buildCatalog } from "./goods.js";
import { fitOrder, mergeRecent, sendLine, cannotSend } from "./orders.js";

const MIN = 60000;
const RANK = { none: 0, gen: 1, vip: 2 };
const box = tokenBox("zo_t");                 // 跟原本的商城共用同一個登入
const recent = new Map();                     // 剛送出、剛改過的訂單（mergeRecent）
let member = null;                            // 剛買會員方案時手上的會員資料：{ user, until }
let info = { pay: { bank: "", linepay: "" }, news: [] };
let feeDesk = null;                           // 補運費：老闆後台那個「運費補款」項目的說明和上限；沒開放就是 null
let last = 0, busy = null, wired = false;

/* ---------- 讀資料 ---------- */

/** 少了它也能開的資料：失敗再試一次，還是不行就先不放 */
const soft = (path) => ask(path).catch(() => ask(path)).catch(() => null);

async function fetchAll() {
  const [catalog, hot, clr, pools, specs, women, daigou] = await Promise.all([ask("/shop/catalog", { ms: 60000 }), soft("/shop/hot"), soft("/shop/clr"), soft("/shop/pools"), soft("/shop/specs"),
    soft("/women/app.json"), soft(`/daigou/api/products?t=${encodeURIComponent(box.value)}`)]);
  if (daigou) { const p = (daigou.products || []).find((x) => x.kind === "ship" && x.state === "open"); feeDesk = p ? { id: p.id, max: p.max, rules: p.rules || [], rv: p.rv } : null; }
  return buildCatalog({ catalog, hot, clr, pools, specs, women, daigou }, { base: LIVE.base });
}

const account = () => ask(`/shop/app?t=${encodeURIComponent(box.value)}`);

/** 伺服器給的會員、訂單 → 放進畫面用的資料 */
function take(j, now = Date.now()) {
  last = now;
  info = { pay: { bank: "", linepay: "", ...j.pay }, news: j.news || [] };
  setPools(j.pools);
  const orders = mergeRecent(j.orders.map((o) => fitOrder(o, getItem, getPool)), recent, now);
  const u = j.user, user = member && now < member.until && RANK[u.tier] < RANK[member.user.tier] ? { ...u, tier: member.user.tier, until: member.user.until, coupons: member.user.coupons, pack: member.user.pack } : u;
  syncAccount({ user: { credit: [], ...user }, orders });
}

/** 更新會員和訂單；同時只跑一個 */
export function refresh() {
  busy ||= account().then((j) => take(j)).catch((e) => { if (e.login) expire(); throw e; }).finally(() => { busy = null; });
  return busy;
}
const quiet = () => refresh().catch(() => {});
const soon = (ms = 2500) => setTimeout(quiet, ms);
/** 跳樓大拍賣剩幾個（賣得快，下單後馬上再問一次） */
const refreshLeft = () => ask(`/shop/clr?v=${Date.now()}`).then((r) => setLeft(r.left)).catch(() => {});

/* ---------- 打開、登入、登出 ---------- */

/** 用 LINE 登入：到 LINE 同意之後，會帶著登入代號回到這裡 */
export const login = () => { location.href = at("/shop/login?g=APP"); };

function expire() { box.drop(); restart(); }
function logout() { box.drop(); recent.clear(); member = null; resetSession(); restart(); }

export async function open() {
  connect({ order, pay, ship, cancel, fee, logout, info: () => ({ ...info, fee: feeDesk, pack: at(`/shop/pack?t=${encodeURIComponent(box.value)}`) }) });
  if (!box.take()) return { route: "login" };
  useSource(fetchAll);
  try {
    const [j] = await Promise.all([account(), loadCatalog()]);
    take(j);
  } catch (e) {
    if (e.login) { box.drop(); return { route: "login", params: { why: "登入過期了，請再登入一次。" } }; }
    return { route: "login", params: { offline: e.known ? e.message : "商品沒有載入成功，請再試一次。" } };
  }
  moveIn();
  dropGone();
  if (!wired) { wired = true; watch(); }
  return null;
}

/** 第一次用 app：把原本商城的購物車、收件資料帶過來（同一台手機、同一個網址才看得到） */
function moveIn() {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const s = session.get();
  if (!s.pickup?.name) {
    const f = read("zo_form"), o = s.orders.find((x) => x.pickup?.name && x.pickup?.store);
    const p = o?.pickup || (f?.name ? { name: f.name, phone: f.phone || "", store: f.addr || "" } : null);
    if (p) session.set({ pickup: { name: p.name, phone: p.phone, store: p.store } });
  }
  if (s.moved) return;
  session.set({ moved: true });
  const old = read("zo_cart");
  if (old && typeof old === "object" && !s.cart.length) for (const [k, q] of Object.entries(old).slice(0, 300)) { const small = /\|S$/.test(k); if (Number(q) > 0) cartSet(k.replace(/\|S$/, ""), Number(q), small ? { small } : {}); }
}

/** 購物車裡已經下架的拿掉，並且說一聲 */
function dropGone() {
  const cart = session.get().cart, kept = cart.filter((l) => l.id.startsWith("plan:") || getItem(l.id));
  if (kept.length === cart.length) return;
  session.set({ cart: kept });
  setTimeout(() => toast(`購物車裡有 ${cart.length - kept.length} 樣下架了，已經幫你拿掉`, { icon: "info", ms: 4200 }), 900);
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

/**
 * 送出去，等伺服器回單號。沒收到回應時，不知道伺服器成立了沒：
 * 先去看最新的訂單，找得到就當作成立（不會讓客人重複下單）；找不到才請他再按一次。
 */
async function send(path, body, same) {
  const had = new Set(listOrders().map((o) => o.id));
  try { return await ask(path, { body: { t: box.value, ...body }, ms: 40000 }); } catch (e) {
    if (e.login) expire();
    if (!e.net) throw e;
    let looked = false;
    for (const gap of [1500, 4000]) {
      await wait(gap);
      try { await refresh(); looked = true; } catch { continue; }
      const hit = listOrders().find((o) => !had.has(o.id) && same(o));
      if (hit) return { ok: true, id: hit.id, total: hit.total };
    }
    throw new Error(looked ? "網路不穩，沒有收到回應。查過了，這張單還沒有成立，請再按一次。" : "網路不穩，不確定有沒有送出去。請先到「我的 → 全部訂單」看看，沒有這張單再送一次。");
  }
}

/** 送出後拿伺服器的正式內容（最多等 4 秒，拿不到就先用手上這一份，等一下會自己更新） */
async function settle(ids) {
  for (const id of ids) recent.get(id).until = Date.now() + 3 * MIN;
  await Promise.race([refresh().catch(() => {}), wait(4000)]);
  soon(8000);
  return ids.map((id) => getOrder(id));
}

async function order(d) { return d.order.line === "daigou" ? proxies(d) : one(d); }

async function one({ order: o, rows, credit }) {
  const no = cannotSend(rows);
  if (no.length) throw new Error(`「${no[0].item?.name || "有一樣商品"}」這個顏色現在不能線上下單，請先從購物車拿掉，或用 LINE 問我們。`);
  const r = await send("/shop/order", { items: rows.map(sendLine), form: formOf(o), plat: o.line === "women" ? "women" : "jp", coupon: credit?.id || "" }, (x) => x.line === o.line);
  const made = keep({ ...o, id: r.id, total: r.total ?? o.total });
  commitOrder({ order: made, rows, credit });
  if (rows.some((l) => l.plan)) member = { user: session.get().user, until: Date.now() + 3 * MIN };
  if (rows.some((l) => l.item?.clr)) refreshLeft();
  const orders = await settle([r.id]);
  return { orders, error: "", notice: made.total === o.total ? "" : `送出前剛好有商品下架或改價，這張單以 ${nt(made.total)} 為準，明細在訂單裡。` };
}

/** 代購：一個商品是一張單（各自的結單時間、注意事項），車裡有幾個就送幾張 */
async function proxies({ order: o, rows }) {
  const by = new Map(), done = [];
  let error = null;
  for (const l of rows) by.set(l.id, [...(by.get(l.id) || []), l]);
  for (const [id, ls] of by) {
    try {
      const r = await send("/daigou/api/order", { pid: id, items: ls.map((l) => ({ v: Number(l.variant), q: l.qty })), form: formOf(o), agree: true, rv: ls[0].item.dg.rv }, (x) => x.line === "daigou" && x.lines[0]?.id === id);
      const lines = o.lines.filter((l) => l.id === id), sum = lines.reduce((n, l) => n + l.sub, 0);
      commitOrder({ order: keep({ ...o, id: r.id, total: r.total ?? sum, goods: r.total ?? sum, lines }), rows: ls });
      done.push(r.id);
    } catch (e) {
      error = e;
      if (e.data?.reload) await reloadCatalog();            // 注意事項剛改過：拿新的，請客人再看一次
      if (e.login || !e.data) break;
    }
  }
  if (!done.length) throw error;
  return { orders: await settle(done), error: error ? `已經送出 ${done.length} 張，還有 ${by.size - done.length} 樣沒送出去：${error.message}` : "" };
}

/** 補運費：老闆那邊是一張只有運費的代購單，記著原本的單號 */
async function fee({ order: o, amount, pay: how }) {
  if (!feeDesk) throw new Error("現在不能在這裡付運費，請用 LINE 問我們。");
  const pickup = o.pickup?.name && o.pickup?.phone ? o.pickup : session.get().pickup;
  let r;
  try { r = await send("/daigou/api/order", { pid: feeDesk.id, amount, form: { ...formOf({ pickup, note: "", pay: how }), ref: o.id }, agree: true, rv: feeDesk.rv }, (x) => x.ref === o.id); }
  catch (e) { if (e.data?.reload) await reloadCatalog(); throw e; }                 // 說明剛改過：拿新的，請客人再看一次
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
