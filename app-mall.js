// ZOARÉ app 的伺服器端 — VIP 自己的商城：給「他的客人」看的那一面
//
//   POST /shop/mall           發布（只有 VIP）：他手機上的店面 → 伺服器存一份「客人看得到的」
//   GET  /shop/mall?m=代號    客人點連結：拿那家店（不用登入）
//   GET  /shop/mall/pic       店家自己拍的照片（招牌、封面、自己的商品）
//   POST /shop/mall/order     客人下單（不用登入）
//   GET  /shop/mall/orders    店家拿客人下的單
//
// 每個商品的連結長這樣：/app/?m=<商城代號>&p=<上架代號>；只給 m 就是整家店。
//
// 規矩：
// 1. 只有 VIP 可以開自己的商城（老闆 12/24）。發布的時候查一次；客人打開、客人下單的時候再查一次，
//    所以 VIP 一到期，連結打開就是「休息中」，續了自己恢復。
// 2. 存下來的只有客人本來就看得到的東西，而且這裡再挑一次欄位（白名單）：
//    進貨價、公式、利潤、ZOARÉ 的商品代號、湊單組都進不來，就算有人改了 app 硬塞也一樣。
// 3. 客人不用登入，所以沒辦法認人，改用上限擋亂來的：一家店一天幾張、全部的店一天幾張、同一瞬間處理幾張、每個欄位多長。
// 4. 一張單存成自己的一筆（不是一直改同一份清單），兩個客人同時下單也不會蓋掉對方。
//    還剩幾件＝店家發布時的數字 − 之後進來、店家還沒收走的單。
// 5. 很多人同一秒下單也不能出錯、不能超賣：做法寫在下面「這台機器自己的帳本」那一段。

import { readMany } from "./kv-read.js";
import { SHOP_BASE, verifyToken, getTier, pushTo } from "./shop.js";

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = { ok: false, login: true, error: "登入過期了，請重新用 LINE 登入" };
const DAY = 86400e3;

export const MALL_ID = /^[a-z2-9]{12}$/;
const LISTING = /^L[a-z0-9]{4,12}$/;
const ORDER_ID = /^M[A-Z2-9]{8}$/;
const PIC_ID = /^[0-9a-f]{16}$/;
export const PIC_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** 一張照片：格式對、沒有太大、內容真的解得開（長度是 4 的倍數）。解不開的不收，不然之後要顯示的時候才出錯 */
export const goodPic = (url, max) => typeof url === "string" && url.length <= max && PIC_URL.test(url) && (url.length - url.indexOf(",") - 1) % 4 === 0;
/** 存起來的照片 → 回給瀏覽器的圖；壞掉的回 null（不會整個出錯） */
export function picBytes(v) {
  const hit = typeof v === "string" ? PIC_URL.exec(v) : null;
  if (!hit) return null;
  try { return { type: "image/" + hit[1], bin: Uint8Array.from(atob(v.slice(v.indexOf(",") + 1)), (c) => c.charCodeAt(0)) }; } catch (e) { return null; }
}
/** 上限：都是為了「不認人也不會被灌爆」 */
export const LIMITS = { items: 120, pics: 70, pic: 170000, doc: 300000, publish: 2400000, order: 4000, qty: 99, perDay: 60, allDay: 120, kept: 400, page: 150 };
/** 一張單在伺服器上留幾天（店家打開 app 就會收進手機；過了就自己消失） */
const ORDER_DAYS = 60;
const ORIGINS = ["tw", "jp", "kr", "cn", "th", "us"];

/* ------------------------------------------------------------------ 小工具 */

const enc = (s) => new TextEncoder().encode(s);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** 商城代號：從 LINE 代號算出來的 12 個字（小寫英數，去掉容易看錯的 0、1、l、o）。同一個人永遠同一個；別人猜不到，也推不回是誰 */
export async function mallIdOf(env, uid) {
  const key = await crypto.subtle.importKey("raw", enc(env.LINE_CHANNEL_SECRET + ":mall"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc(uid)));
  let out = "";
  for (let i = 0; i < 12; i++) out += "abcdefghijkmnpqrstuvwxyz23456789"[sig[i] % 32];
  return out;
}
/** 照片的代號：內容算出來的（同一張照片只存一次；app 那邊用同一個算法） */
export const picId = async (url) => hex(await crypto.subtle.digest("SHA-256", enc(url))).slice(0, 16);

const readJson = async (env, key) => { try { const v = JSON.parse((await env.SESSIONS.get(key)) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } };
/** 一段字：看不到的控制字元拿掉、空行最多留一行、頭尾空白拿掉、最長 n 個字 */
export const clean = (x, n) => (typeof x === "string" || typeof x === "number" ? String(x) : "")
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
/** lo～hi 的整數；不是數字回 null */
export const int = (x, lo, hi) => { const n = typeof x === "number" || (typeof x === "string" && x.trim()) ? Math.round(Number(x)) : NaN; return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const words = (a, n, len) => [...new Set((Array.isArray(a) ? a : []).map((s) => clean(s, len)).filter(Boolean))].slice(0, n);
const BAD_KEY = /^(?:cost|profit|formula\w*|g|v|pb|retail|small|jan|group|pool\w+|vendor|mfr|constructor|prototype)$/i;
/** 裝潢、尺寸這種一層一層的資料：只留單純的字、數字、是非，太深太多的切掉；名字像進貨價的欄位不收 */
function plain(x, depth = 0, left = { n: 700 }) {
  if (--left.n < 0) return null;
  if (x === null || typeof x === "boolean") return x;
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x === "string") return clean(x, 400);
  if (typeof x !== "object" || depth >= 5) return null;
  if (Array.isArray(x)) return x.slice(0, 40).map((v) => plain(v, depth + 1, left));
  const out = {};
  for (const k of Object.keys(x).slice(0, 40)) if (/^[A-Za-z][A-Za-z0-9]{0,24}$/.test(k) && !BAD_KEY.test(k)) out[k] = plain(x[k], depth + 1, left);
  return out;
}
/** 衣服的尺寸表：欄名、尺寸名是短短的字，格子裡只有數字 */
function fixChart(c) {
  if (!c || typeof c !== "object" || !Array.isArray(c.cols) || !Array.isArray(c.rows)) return null;
  const cols = c.cols.slice(0, 6).map((x) => clean(x, 6)), n = (x) => (typeof x === "number" && x > 0 && x < 1000 ? x : null);
  if (!cols.length || cols.some((x) => !x)) return null;
  const rows = c.rows.slice(0, 14).map((r) => ({ size: clean(r && r.size, 12), v: cols.map((_, i) => n(r && Array.isArray(r.v) ? r.v[i] : null)) })).filter((r) => r.size && r.v.some(Boolean));
  const to = Array.isArray(c.to) ? cols.map((_, i) => n(c.to[i]) || 0) : [];
  return rows.length ? { cols, rows, ...(to.some(Boolean) ? { to } : {}) } : null;
}
/** 圖片只收三種：店家自己的照片（pic:代號）、這個網站上的路徑、https 的網址 */
function imgOf(x) {
  const s = typeof x === "string" ? x.trim() : "";
  if (/^pic:[0-9a-f]{16}$/.test(s)) return s;
  if (/^\/(?!\/)[\w\-./%]{1,300}$/.test(s) && !s.includes("..")) return s;
  if (s.length <= 600 && /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?::\d+)?\/[^\s"'<>\\]*$/.test(s)) return s;
  return "";
}
const picRef = (x) => (typeof x === "string" && /^pic:[0-9a-f]{16}$/.test(x) ? x : "");

/* ------------------------------------------------------------------ 客人看得到的那一份 */

/** 一個商品：只留這些欄位（白名單），每一格都對過型態和長度 */
function fixItem(x) {
  if (!x || typeof x !== "object" || typeof x.id !== "string" || !LISTING.test(x.id)) return null;
  const name = clean(x.name, 80), price = int(x.price, 1, 9999999);
  if (!name || !price) return null;
  const own = x.own === true;
  const kinds = (Array.isArray(x.kinds) ? x.kinds : []).slice(0, 3).map((k) => ({ label: clean(k && k.label, 8), options: words(k && k.options, 30, 30) })).filter((k) => k.label && k.options.length);
  const chart = fixChart(x.chart);
  return {
    id: x.id, name, price, left: x.left == null ? null : int(x.left, 0, 99999) || 0, promised: int(x.promised, 0, 99999) || 0,
    line: own ? "own" : ["jp", "women", "daigou"].includes(x.line) ? x.line : "jp", own, origin: ORIGINS.includes(x.origin) ? x.origin : "jp", stock: x.stock === "pre" ? "pre" : "now",
    pool: x.pool === true, clr: x.clr === true, type: clean(x.type, 20), series: clean(x.series, 40), shipText: clean(x.shipText, 30),
    img: imgOf(x.img), ...(own && typeof x.seed === "string" && /^own-[a-z0-9-]{3,24}$/.test(x.seed) ? { seed: x.seed } : {}),
    kinds, notes: words(x.notes, 3, 200), specs: words(x.specs, 14, 200), sizes: words(x.sizes, 12, 20),
    ...(x.size && typeof x.size === "object" ? { size: plain(x.size) } : {}), ...(chart ? { chart } : {}), ...(x.sizeBy === "shop" ? { sizeBy: "shop" } : {}),
  };
}
/** 整家店。店名沒填就不算（回 null） */
export function fixDoc(d) {
  if (!d || typeof d !== "object") return null;
  const s = d.store || {}, store = { name: clean(s.name, 30), lineId: clean(s.lineId, 40), intro: clean(s.intro, 120), open: s.open === true };
  if (!store.name) return null;
  const seen = new Set();
  const items = (Array.isArray(d.items) ? d.items : []).slice(0, LIMITS.items * 2).map(fixItem).filter((it) => it && !seen.has(it.id) && seen.add(it.id)).slice(0, LIMITS.items);
  const pickups = (Array.isArray(d.pickups) ? d.pickups : []).slice(0, 6).map((p) => ({ id: clean(p && p.id, 12), name: clean(p && p.name, 20), fee: int(p && p.fee, 0, 9999) || 0 })).filter((p) => /^[a-z0-9]{1,12}$/.test(p.id) && p.name);
  const look = d.look && typeof d.look === "object" && !Array.isArray(d.look) ? plain(d.look) : {};
  return { store, look, pickups, deadlineText: clean(d.deadlineText, 30), logo: picRef(d.logo), cover: picRef(d.cover), items };
}
const picsIn = (pub) => new Set([pub.logo, pub.cover, ...pub.items.map((i) => i.img)].filter((x) => x.startsWith("pic:")).map((x) => x.slice(4)));

/* ------------------------------------------------------------------ 客人下的單 */

/** 照時間排；同一毫秒的照單號排（每一台機器排出來的順序都一樣） */
const byTime = (a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** 這家店的每一張單（只有代號、哪個商品、幾件、什麼時候），直接從資料庫列出來：一張單一筆，不會因為同時下單漏掉 */
async function listOrders(env, m) {
  const out = [];
  let cursor;
  do {
    const r = await env.SESSIONS.list({ prefix: `mlo:${m}:`, cursor });
    for (const k of r.keys) { const x = k.metadata; if (x && ORDER_ID.test(x.id)) out.push({ id: x.id, p: String(x.p || ""), qty: Number(x.qty) || 0, at: Number(x.at) || 0, rid: String(x.rid || ""), ...(x.n ? { n: 1 } : {}) }); }
    cursor = r.list_complete === false ? r.cursor : null;
  } while (cursor && out.length < 4000);
  return out.sort(byTime);
}
/** 今天全部的店收了哪些單：一張單一張號碼牌（mlt:日期:單號），用列的數。不是大家一直改同一個數字，所以同時下單不會少算 */
async function listTickets(env, d) {
  const out = new Set();
  let cursor;
  do {
    const r = await env.SESSIONS.list({ prefix: `mlt:${d}:`, cursor });
    for (const k of r.keys) out.add(k.name.slice(k.name.lastIndexOf(":") + 1));
    cursor = r.list_complete === false ? r.cursor : null;
  } while (cursor && out.size < 2000);
  return out;
}
/** 摘要（mlq）裡的清單；壞掉的列不要 */
const rows = (idx) => (idx && Array.isArray(idx.list) ? idx.list.filter((e) => e && typeof e === "object" && typeof e.id === "string" && ORDER_ID.test(e.id)) : []);
/** 店家收走了沒：他說「這個時間以前的都收了」（gotAt），之後的看單號（got） */
const taken = (doc) => { const have = new Set(doc.got || []), at = Number(doc.gotAt) || 0; return (e) => e.at <= at || have.has(e.id); };
/** 還沒被店家收走的單：每個商品被訂走幾件 */
function pending(list, doc) {
  const done = taken(doc), out = new Map();
  for (const e of list || []) if (!done(e)) out.set(e.p, (out.get(e.p) || 0) + e.qty);
  return out;
}
const leftOf = (list, doc, it) => (it.left == null ? null : Math.max(0, it.left - (pending(list, doc).get(it.id) || 0)));
/** 摘要裡留哪些：店家還沒收走的，加上最近三天的 */
const keepOf = (list, doc, now) => { const done = taken(doc); return list.filter((e) => !done(e) || e.at > now - 3 * DAY).slice(-LIMITS.kept); };
/** 給下單的客人看的（不含別人的資料） */
const receipt = (o, store) => ({ id: o.id, name: o.name, pick: o.pick, qty: o.qty, price: o.price, total: o.total, how: o.how, at: o.at, store: { name: store.name, lineId: store.lineId } });
const day = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);      // 台灣的日期
const rand = (n) => { const a = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (const b of a) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]; return s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ 這台機器自己的帳本 */
//
// 資料庫（KV）有三件事做不到：「先看再寫」一次做完、同一個名字一秒寫兩次、寫完馬上保證每一台機器都看得到。
// 以前每張單都去改同一份摘要：三百張同時進來，每一張都看到「今天還沒滿、還沒通知過」，上限和「一小時通知一次」全部失效；
// 同一秒的第二張單改摘要時被資料庫擋下來，整個回錯誤。現在這樣做：
//
// ・每張單寫在自己的名字底下（mlo:店:單號），全站一天幾張用一張單一張號碼牌（mlt:日期:單號）數。都是新的名字，不會跟別張搶。
// ・同一台機器同時進來的單：先在記憶體裡記帳——「看清單、決定收不收、記一筆」這一段中間不等任何東西，
//   所以不會兩張同時看到「還有一件」。記好了才去寫資料庫；寫失敗就把那一筆擦掉。
// ・不同機器同時進來、搶同一個有限量的商品：寫完再列一次，照時間排，排不進去的那一張自己退掉（客人看到「賣完了」）。
// ・同一瞬間最多處理幾張（一家店、全部的店各有上限），多的先請客人等幾秒，不碰資料庫——灌幾百張進來也吃不到額度。
// ・摘要（mlq:店）只是給「客人打開」「店家平常收單」省額度用的：盡量寫、同一台機器一秒最多寫一次、寫不進去晚點再試。
//   算數的永遠是一張一張的單；店家每次「全部對一次」會順便把摘要補齊。
// ・通知店家：會發通知的那一張單在自己的標籤上記一個 n，「一小時內有沒有通知過」看清單就知道，不用另外存。
//
// 擋不住的只剩一種：兩台不同的機器在同一瞬間收到、而且資料庫還沒讓它們互相看到。那是這種資料庫的極限，
// 頂多多收一兩張，店家收單時兩張都看得到。

const BOOKS = new Map(), FLYING = new Map(), TODAY = { day: "", own: new Set(), fullUntil: 0 };
let flyingAll = 0;
/** 同一瞬間最多處理幾張：一家店、全部的店 */
export const FLY = { mall: 8, all: 16 };
const OWN_MS = 120e3, HOUR = 3600e3, MEMO = 600e3, BOOK_MAX = 100;

/** 一家店的帳本。own＝這台機器剛收的單（寫進資料庫兩分鐘後就不用記了，那時候一定列得到）；dead＝這台機器退掉的；seen＝最近一次列出來的清單 */
function bookOf(m) {
  let b = BOOKS.get(m);
  if (b) { BOOKS.delete(m); BOOKS.set(m, b); return b; }              // 剛用過的排到最後面，滿了先丟最久沒用的
  if (BOOKS.size >= BOOK_MAX) for (const k of BOOKS.keys()) if (!FLYING.get(k)) { BOOKS.delete(k); break; }
  b = { own: new Map(), dead: new Map(), seen: [], lastAt: 0, fullUntil: 0, ver: 0, wrote: 0, quiet: 0 };
  BOOKS.set(m, b);
  return b;
}
/** 資料庫列出來的 ＋ 這台機器剛收的（資料庫可能還列不到）− 這台機器退掉的。keptOnly＝只算已經寫進資料庫、確定成立的（給客人、店家看的用這個） */
function merged(list, b, now, keptOnly = false) {
  const by = new Map();
  for (const [id, t] of b.dead) if (now - t > MEMO) b.dead.delete(id);
  for (const e of list || []) if (!b.dead.has(e.id)) by.set(e.id, e);
  for (const [id, x] of b.own) {
    if (x.kept && now - x.meta.at > OWN_MS) { b.own.delete(id); continue; }
    if (!by.has(id) && (x.kept || !keptOnly)) by.set(id, x.meta);
  }
  return [...by.values()].sort(byTime);
}
/** 照這份清單看收不收：這家店今天滿了沒、這個商品還夠不夠。可以回 { left }；不行回 { stop } */
function judge(list, b, doc, it, qty, now) {
  const today = list.filter((e) => e.at > now - DAY);
  if (today.length >= LIMITS.perDay) {
    b.fullUntil = Math.min(now + MEMO, today[today.length - LIMITS.perDay].at + DAY);      // 記一下：這段時間再來的直接說滿了，不用再查
    return { stop: FULL() };
  }
  const left = leftOf(list, doc, it);
  if (left != null && qty > left) return { stop: J({ ok: false, left, error: left ? `只剩 ${left} 件` : "賣完了" }, 409) };
  return { left };
}
/** 摘要盡量寫：同一台機器一家店一秒最多寫一次（後面的等一下，看自己那張有沒有被前面的一起寫進去）；被資料庫擋下來就等一下再試，試三次 */
async function flush(env, deps, m, b, doc) {
  const need = b.ver, gap = deps.gap ?? 1100;
  for (let i = 0; i < 3; i++) {
    const wait = b.quiet - Date.now();
    if (wait > 0) await sleep(wait + 5);
    if (b.wrote >= need) return true;
    if (Date.now() < b.quiet) continue;
    b.quiet = Date.now() + gap;
    const upto = b.ver, now = Date.now(), list = keepOf(merged(b.seen, b, now, true), doc, now).map(({ rid: _r, ...e }) => e);
    try {
      await env.SESSIONS.put("mlq:" + m, JSON.stringify({ at: now, list }), { expirationTtl: ORDER_DAYS * 86400 });
      b.wrote = Math.max(b.wrote, upto);
      if (upto >= need) return true;
    } catch (e) { b.quiet = Date.now() + gap; }
  }
  return false;
}
/** 測試用：把這台機器記的東西清空（每個測試都從乾淨的開始） */
export function forgetMallBooks() { BOOKS.clear(); FLYING.clear(); flyingAll = 0; Object.assign(TODAY, { day: "", own: new Set(), fullUntil: 0 }); }

/* ------------------------------------------------------------------ 發布 */

/** 存一筆。同一個名字一秒只能寫一次：被擋下來就等一秒多再寫一次（店家連按兩次發布的時候） */
async function save(env, deps, key, val, opt) {
  try { await env.SESSIONS.put(key, val, opt); }
  catch (e) { await sleep((deps.gap ?? 1100) + 50); await env.SESSIONS.put(key, val, opt); }
}
const STORE_BUSY = () => J({ ok: false, busy: true, error: "現在存不進去，等幾秒再試一次" }, 503);

async function publish(env, deps, b, uid) {
  if ((await getTier(env, uid)) !== "vip") return J({ ok: false, vip: true, error: "VIP 才能開自己的商城" }, 403);
  const pub = fixDoc(b.doc);
  if (!pub) return J({ ok: false, error: "先幫商城取個名字，才能給客人看" }, 400);
  // 送來幾款、放上去幾款：超過上限、或資料不對的會被拿掉，要讓店家知道（不然他以為全部都在）
  const sent = b.doc && Array.isArray(b.doc.items) ? b.doc.items.length : 0, count = { kept: pub.items.length, cut: Math.max(0, sent - pub.items.length), max: LIMITS.items };
  const m = await mallIdOf(env, uid), now = Date.now(), old = await readJson(env, "ml:" + m);
  if (old && old.off) return J({ ok: false, off: true, error: "這家商城被平台暫停了，請用 LINE 找我們" }, 403);
  // 照片：app 先只送代號；伺服器沒有的（或存超過兩個月、快過期的）才叫它把照片送上來
  const refs = picsIn(pub);
  if (refs.size > LIMITS.pics) return J({ ok: false, error: `照片太多了（最多 ${LIMITS.pics} 張），先拿掉幾張` }, 400);
  const have = (old && old.pics) || {}, given = new Map();
  for (const url of Object.values(b.pics && typeof b.pics === "object" ? b.pics : {}).slice(0, LIMITS.pics)) {
    if (goodPic(url, LIMITS.pic)) given.set(await picId(url), url);
  }
  const fresh = (h) => have[h] > now - 60 * DAY;
  const need = [...refs].filter((h) => !fresh(h) && !given.has(h));
  if (need.length) return J({ ok: true, m, need });
  const pics = {};
  try {
    for (const h of refs) {
      if (fresh(h)) { pics[h] = have[h]; continue; }
      await save(env, deps, `mlp:${m}:${h}`, given.get(h), { expirationTtl: 120 * 86400 });
      pics[h] = now;
    }
  } catch (e) { console.log("mall pic put", String(e).slice(0, 200)); return STORE_BUSY(); }
  // 店家已經收進手機的單：「這個時間以前的都收了」＋之後收的單號。他那邊的「還剩幾件」已經扣過這些，這裡就不再扣一次
  const got = [...new Set((Array.isArray(b.got) ? b.got : []).filter((x) => typeof x === "string" && ORDER_ID.test(x)))].slice(-LIMITS.kept);
  const gotAt = Math.max(Number(old && old.gotAt) || 0, Math.min(now, int(b.gotAt, 0, 9e15) || 0));
  const body = JSON.stringify({ pub, got, gotAt });
  if (body.length > LIMITS.doc) return J({ ok: false, error: "商城的內容太多了，先下架幾款再試一次" }, 400);
  const hash = hex(await crypto.subtle.digest("SHA-256", enc(body))).slice(0, 24);
  // 內容跟上次一樣就不用再存（存一次算一次額度）；太久沒存的還是存一次，不然會過期
  if (old && old.hash === hash && old.uid === uid && old.at > now - 20 * DAY && Object.keys(pics).every((h) => pics[h] === have[h])) return J({ ok: true, m, same: true, at: old.at, ...count });
  try { await save(env, deps, "ml:" + m, JSON.stringify({ v: 1, uid, at: now, hash, pub, got, gotAt, pics }), { expirationTtl: 120 * 86400 }); }
  catch (e) { console.log("mall put", String(e).slice(0, 200)); return STORE_BUSY(); }
  return J({ ok: true, m, at: now, ...count });
}

/* ------------------------------------------------------------------ 客人打開 */

/** 這家店現在能不能給客人看、能不能下單：店主還是 VIP、沒有被平台暫停 */
async function mallOf(env, m) {
  const doc = MALL_ID.test(m) ? await readJson(env, "ml:" + m) : null;
  if (!doc || !doc.pub || !doc.uid) return { doc: null };
  return { doc, live: !doc.off && (await getTier(env, doc.uid)) === "vip" };
}
async function view(env, m) {
  const { doc, live } = await mallOf(env, m);
  if (!doc) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  if (!live) return J({ ok: true, m, rest: true, shop: { store: { name: doc.pub.store.name, lineId: "", intro: "", open: false } } });
  const base = rows(await readJson(env, "mlq:" + m)), book = BOOKS.get(m), pend = pending(book ? merged(base, book, Date.now(), true) : base, doc);
  const items = doc.pub.items.map((it) => { const n = pend.get(it.id) || 0; return n ? { ...it, left: it.left == null ? null : Math.max(0, it.left - n), promised: it.promised + n } : it; });
  return J({ ok: true, m, at: doc.at, shop: { ...doc.pub, items } });
}
async function pic(env, url) {
  const m = url.searchParams.get("m") || "", h = url.searchParams.get("h") || "";
  const v = MALL_ID.test(m) && PIC_ID.test(h) ? await env.SESSIONS.get(`mlp:${m}:${h}`) : null, hit = picBytes(v);
  if (!hit) return new Response("找不到這張照片", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(hit.bin, { headers: { "content-type": hit.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

/* ------------------------------------------------------------------ 客人下單 */

const FULL = () => J({ ok: false, full: true, error: "這家店今天的訂單滿了，請直接聯絡店家" }, 429);
const ALL_FULL = () => J({ ok: false, full: true, error: "今天下單的人太多了，請明天再試，或直接聯絡店家" }, 429);
const BUSY = () => J({ ok: false, busy: true, error: "現在下單的人比較多，等幾秒再按一次送出" }, 503);
/** 500＝「不確定送出去了沒」：app 看到 500 會留著同一個送出代號，再按一次也不會變成兩張 */
const WAIT = () => J({ ok: false, busy: true, error: "這張單還在送出，等幾秒再按一次" }, 500);

async function order(request, env, ctx, deps, b) {
  const m = typeof b.m === "string" && MALL_ID.test(b.m) ? b.m : "";
  if (!m) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  // 同一瞬間湧進來太多張：先擋在門口（這時候還沒碰資料庫）
  if ((FLYING.get(m) || 0) >= FLY.mall || flyingAll >= FLY.all) return BUSY();
  FLYING.set(m, (FLYING.get(m) || 0) + 1); flyingAll++;
  try { return await take(request, env, ctx, deps, b, m); }
  finally { const n = (FLYING.get(m) || 1) - 1; if (n > 0) FLYING.set(m, n); else FLYING.delete(m); flyingAll = Math.max(0, flyingAll - 1); }
}

async function take(request, env, ctx, deps, b, m) {
  const { doc, live } = await mallOf(env, m);
  if (!doc) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  const pub = doc.pub, text = (x, n) => (typeof x === "string" ? clean(x, n) : "");
  if (!live || !pub.store.open) return J({ ok: false, rest: true, error: "這家店現在休息中，不能下單" }, 403);
  const it = typeof b.p === "string" ? pub.items.find((x) => x.id === b.p) : null;
  if (!it) return J({ ok: false, gone: true, error: "這個商品下架了" }, 404);
  const qty = int(b.qty, 1, LIMITS.qty);
  if (!qty) return J({ ok: false, error: `件數要是 1 到 ${LIMITS.qty}` }, 400);
  const picks = Array.isArray(b.picks) ? b.picks.map((x) => text(x, 30)) : [];
  if (picks.length !== it.kinds.length || it.kinds.some((k, i) => !k.options.includes(picks[i]))) return J({ ok: false, error: it.kinds.length ? `請先選${it.kinds.map((k) => k.label).join("、")}` : "這個商品不用選款式" }, 400);
  const who = text(b.name, 20).replace(/\n/g, " "), contact = text(b.contact, 40).replace(/\n/g, " "), note = text(b.note, 100);
  if (!who) return J({ ok: false, field: "name", error: "請填名字，店家才知道是誰訂的" }, 400);
  if (contact.length < 3) return J({ ok: false, field: "contact", error: "請留 LINE ID 或電話，店家才找得到你" }, 400);
  const how = pub.pickups.length ? pub.pickups.find((p) => p.id === b.how) : null;
  if (pub.pickups.length && !how) return J({ ok: false, field: "how", error: "請選怎麼取貨" }, 400);
  const rid = typeof b.rid === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(b.rid) ? b.rid : "";
  if (!rid) return J({ ok: false, error: "資料不完整，請重新整理再試一次" }, 400);
  if (deps.limit && !(await deps.limit(request, m))) return J({ ok: false, error: "下單太頻繁了，等幾分鐘再試" }, 429);

  const book = bookOf(m), gap = deps.gap ?? 1100;
  // 同一次送出又來一次（按了兩下、網路斷了重送），而且前一次就在這台機器上：等它寫完，回同一張，不會變兩張
  for (let i = 0; ; i++) {
    const was = [...book.own.values()].find((x) => x.meta.rid === rid);
    if (!was) break;
    if (was.kept) return J({ ok: true, again: true, order: receipt(was.o, pub.store) });
    if (i >= 8) return WAIT();
    await sleep(Math.min(250, gap / 4 + 5));
  }
  let now = Date.now();
  const d = day(now);
  if (now < book.fullUntil) return FULL();
  if (TODAY.day === d && now < TODAY.fullUntil) return ALL_FULL();
  // 先看便宜的（各讀一次）：摘要說這家店今天滿了、這個商品賣完了，或今天全部的店已經滿了，就不用去列資料庫
  const [idx, mark] = await Promise.all([readJson(env, "mlq:" + m), env.SESSIONS.get("mlf:" + d)]);
  now = Date.now();
  if (mark) { if (TODAY.day !== d) Object.assign(TODAY, { day: d, own: new Set() }); TODAY.fullUntil = now + MEMO; return ALL_FULL(); }
  const hint = judge(merged(rows(idx), book, now), book, doc, it, qty, now);
  if (hint.stop) return hint.stop;
  // 算數的：把這家店的單、今天的號碼牌列出來
  let list, tix;
  try { [list, tix] = await Promise.all([listOrders(env, m), listTickets(env, d)]); }
  catch (e) { console.log("mall list", String(e).slice(0, 200)); return BUSY(); }
  const seen = merged(list, book, Date.now()).find((e) => e.rid === rid);
  if (seen) {             // 同一次送出、前一次是別台機器收的（或這台機器已經忘了）：給他原本那一張
    const o = await readJson(env, `mlo:${m}:${seen.id}`);
    if (o) return J({ ok: true, again: true, order: receipt(o, pub.store), left: leftOf(merged(list, book, Date.now(), true), doc, it) });
  }

  // ↓↓ 從這裡到「記進帳本」中間不等任何東西：同一台機器同時進來的單，會一張一張走過這一段
  now = Math.max(Date.now(), book.lastAt + 1);
  const all = merged(list, book, now);
  book.seen = keepOf(list, doc, now);
  if (all.some((e) => e.rid === rid)) return WAIT();
  if (TODAY.day !== d) Object.assign(TODAY, { day: d, own: new Set(), fullUntil: 0 });
  for (const id of TODAY.own) tix.add(id);
  if (tix.size >= LIMITS.allDay) {
    TODAY.fullUntil = now + MEMO;
    ctx.waitUntil(env.SESSIONS.put("mlf:" + d, "1", { expirationTtl: 2 * 86400 }).catch(() => {}));      // 讓別台機器讀一次就知道今天滿了
    return ALL_FULL();
  }
  const ok = judge(all, book, doc, it, qty, now);
  if (ok.stop) return ok.stop;
  const tell = !all.some((e) => e.n && e.at > now - HOUR);      // 一個小時內還沒通知過店家：這一張要通知
  let id = "M" + rand(8);
  while (all.some((e) => e.id === id)) id = "M" + rand(8);
  const meta = { id, p: it.id, qty, at: now, rid, ...(tell ? { n: 1 } : {}) };
  const o = { id, m, p: it.id, name: it.name, pick: picks.join("・"), qty, price: it.price, total: it.price * qty, who, contact, how: how ? { id: how.id, name: how.name, fee: how.fee } : null, note, at: now, rid };
  const mine = { meta, o, kept: false };
  book.own.set(id, mine); book.lastAt = now; TODAY.own.add(id);
  // ↑↑ 記好了

  const wrote = await Promise.allSettled([
    env.SESSIONS.put(`mlo:${m}:${id}`, JSON.stringify(o), { expirationTtl: ORDER_DAYS * 86400, metadata: meta }),
    env.SESSIONS.put(`mlt:${d}:${id}`, "1", { expirationTtl: 2 * 86400 }),
  ]);
  if (wrote[0].status === "rejected") {      // 這張單沒寫進去：帳本上那一筆擦掉，請客人再按一次（app 會用同一個送出代號，不會變兩張）
    book.own.delete(id); TODAY.own.delete(id);
    if (wrote[1].status === "fulfilled") ctx.waitUntil(env.SESSIONS.delete(`mlt:${d}:${id}`).catch(() => {}));
    console.log("mall order put", String(wrote[0].reason).slice(0, 200));
    return J({ ok: false, error: "系統忙線中，這張單沒有送出去，請再按一次送出" }, 500);
  }
  let left = ok.left == null ? null : ok.left - qty;
  if (it.left != null) {
    // 有限量的商品：寫完再列一次。別台機器在同一瞬間也收了同一個商品的話，這裡看得到；照時間一張一張放，放不下的那一張退掉
    let after = null;
    try { after = await listOrders(env, m); } catch (e) { after = null; }
    if (after) {
      const t = Date.now(), all2 = merged(after, book, t), done = taken(doc);
      book.seen = keepOf(after, doc, t);
      let used = 0, fit = true;
      for (const e of all2) {
        if (e.p !== it.id || done(e)) continue;
        const okay = used + e.qty <= it.left;
        if (okay) used += e.qty;
        if (e.id === id) { fit = okay; break; }
      }
      if (!fit) {
        const gone = await env.SESSIONS.delete(`mlo:${m}:${id}`).then(() => true, () => false);
        if (gone) {              // 退不掉（資料庫剛好出錯）的話就當它成立：多賣一件，總比客人以為沒訂到、店家卻收到單好
          book.own.delete(id); book.dead.set(id, t); TODAY.own.delete(id); book.ver++;
          ctx.waitUntil(Promise.allSettled([env.SESSIONS.delete(`mlt:${d}:${id}`), flush(env, deps, m, book, doc)]));
          const rest = Math.max(0, it.left - used);
          return J({ ok: false, left: rest, error: rest ? `只剩 ${rest} 件` : "賣完了" }, 409);
        }
      }
      left = leftOf(all2, doc, it);
    }
  }
  mine.kept = true; book.ver++;
  // 摘要晚一點寫沒關係（客人不用等）；通知店家：一個小時最多一則（LINE 的則數有限），其他的打開 app 就看得到
  ctx.waitUntil(flush(env, deps, m, book, doc).catch(() => {}));
  if (tell) ctx.waitUntil(pushTo(deps, env, doc.uid, `🛍 你的商城「${pub.store.name}」有新訂單\n${who}：${it.name}${o.pick ? `（${o.pick}）` : ""} ×${qty}　NT$${o.total.toLocaleString("en-US")}\n打開 app 的「我的商城」就看得到：\n${SHOP_BASE}/app/`).catch(() => {}));
  return J({ ok: true, order: receipt(o, pub.store), left });
}

/* ------------------------------------------------------------------ 店家拿單 */

async function orders(env, ctx, deps, url, uid) {
  const m = await mallIdOf(env, uid), full = url.searchParams.get("full") === "1", after = int(url.searchParams.get("after"), 0, 9e15) || 0, asOf = Date.now();
  // 平常看摘要就好（讀一次）；full＝直接從資料庫列（剛打開 app、每隔一陣子做一次，同時下單漏在摘要外的也拿得到）。
  // 一次最多給 page 張、從舊的開始；還有就 more＝true，app 用最後一張的時間（after）接著拿
  const base = rows(await readJson(env, "mlq:" + m));
  let all = full ? await listOrders(env, m) : base;
  if (full) {
    // 全部對一次的時候順便看摘要有沒有漏：漏了就補寫一次（同時下單、或那時候剛好寫不進去，摘要會少記）
    const doc = await readJson(env, "ml:" + m);
    if (doc) {
      const book = bookOf(m), want = keepOf(merged(all, book, asOf, true), doc, asOf);
      book.seen = keepOf(all, doc, asOf);
      if (want.length !== base.length || want.some((e, i) => base[i].id !== e.id)) { book.ver++; ctx.waitUntil(flush(env, deps, m, book, doc).catch(() => {})); }
    }
  }
  const book = BOOKS.get(m);
  if (book) all = merged(all, book, asOf, true);
  const todo = all.filter((e) => e.at > after).sort(byTime);
  const list = (await readMany(env, todo.slice(0, LIMITS.page).map((e) => `mlo:${m}:${e.id}`))).filter((o) => o.m === m && ORDER_ID.test(o.id))
    .map((o) => ({ id: o.id, p: o.p, name: o.name, pick: o.pick || "", qty: o.qty, price: o.price, who: o.who, contact: o.contact, how: o.how || null, note: o.note || "", at: o.at }));
  return J({ ok: true, m, full, asOf, more: todo.length > LIMITS.page, orders: list.sort((a, b) => a.at - b.at) });
}

/* ------------------------------------------------------------------ 平台（老闆）暫停一家店 */

/** 老闆收到檢舉後可以把一家店停掉（off＝true），或再打開。回傳店名；找不到回 null */
export async function setMallOff(env, m, off) {
  const doc = MALL_ID.test(m) ? await readJson(env, "ml:" + m) : null;
  if (!doc) return null;
  if (!!doc.off !== !!off) await env.SESSIONS.put("ml:" + m, JSON.stringify({ ...doc, off: !!off }), { expirationTtl: 120 * 86400 });
  return doc.pub.store.name;
}

/** 連結貼到 LINE 的時候，預覽卡片要顯示的字和圖（店名、商品名、售價）。這家店不能看就回 null */
export async function mallCard(env, m, p) {
  const { doc, live } = await mallOf(env, m);
  if (!doc || !live) return null;
  const it = p ? doc.pub.items.find((x) => x.id === p) : null, s = doc.pub.store;
  const img = it && it.img ? (it.img.startsWith("pic:") ? `/shop/mall/pic?m=${m}&h=${it.img.slice(4)}` : it.img) : doc.pub.cover ? `/shop/mall/pic?m=${m}&h=${doc.pub.cover.slice(4)}` : "";
  return { title: it ? `${it.name}｜${s.name}` : s.name, text: it ? `NT$${it.price.toLocaleString("en-US")}　點開就能下單` : s.intro || `${doc.pub.items.length} 款商品，點開就能下單`, img };
}

/* ------------------------------------------------------------------ 入口 */

/** 這幾個網址歸這裡管；其他的回 null */
export async function handleMallApi(request, env, ctx, deps = {}) {
  const url = new URL(request.url), p = url.pathname, get = request.method === "GET", post = request.method === "POST";
  if (p !== "/shop/mall" && !p.startsWith("/shop/mall/")) return null;
  if (p === "/shop/mall" && get) return view(env, url.searchParams.get("m") || "");
  if (p === "/shop/mall/pic" && get) return pic(env, url);
  if (p === "/shop/mall/orders" && get) {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    return uid ? orders(env, ctx, deps, url, uid) : J(LOGIN, 401);
  }
  if (!post || (p !== "/shop/mall" && p !== "/shop/mall/order")) return J({ ok: false, error: "找不到這個網址" }, 404);
  const max = p === "/shop/mall" ? LIMITS.publish : LIMITS.order;
  let b = null;
  try { const raw = await request.text(); if (raw.length > max) return J({ ok: false, error: "送來的資料太大了" }, 413); b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
  if (p === "/shop/mall/order") return order(request, env, ctx, deps, b);
  const uid = await verifyToken(env, b.t);
  return uid ? publish(env, deps, b, uid) : J(LOGIN, 401);
}
