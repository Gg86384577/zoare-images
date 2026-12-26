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
// 6. 資料庫暫時讀不到 ≠ 沒有這筆資料：讀不到一律回「等幾秒再試」，不會把店說成不存在，也不會拿空的去蓋掉原本的。
//    讀到舊的也一樣（別的機房最慢一分鐘才看得到剛改的）：發布時 app 會說「我上次發布是什麼時候」（seen），讀到比那更舊的就先不寫。
//    店家拿掉的照片也不馬上刪：先記「什麼時候拿掉的」（drop），兩分鐘後的下一次發布才刪——不然照舊資料以為照片還在，其實已經沒了。
// 7. 平台暫停一家店的記號另外放（mlb:店），只有老闆那邊會寫；店家發布寫的是另一份（ml:店），兩邊怎麼同時按都不會互相蓋掉。
// 8. 商城的資料存在店家的手機裡，所以同一個人可能有兩份（舊手機和新手機、LINE 裡的瀏覽器和主畫面的 app）。網路上只有一份：
//    每一份有自己的代號（by）。別的那一份比較新的時候，這一份送來的先不收，回 other，讓店家自己決定要不要換（over）。

import { readMany } from "./kv-read.js";
import { SHOP_BASE, verifyToken, getTier, pushTo } from "./shop.js";

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = { ok: false, login: true, error: "登入過期了，請重新登入" };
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
/** 剛記下的「這個人的商城是哪一個」（mla）：資料庫別的地方最慢一分鐘才讀得到，這台機器先記著 */
const MOVED = new Map();
/**
 * 商城代號：從客人的代號算出來的 12 個字（小寫英數，去掉容易看錯的 0、1、l、o）。同一個人永遠同一個；別人猜不到，也推不回是誰。
 * 兩個帳號合在一起、商城跟著搬過來的（moveMall），用原本那個代號：給出去的連結才不會壞掉。那個代號另外記在 mla:<誰>。
 */
export async function mallIdOf(env, uid) {
  const kept = MOVED.get(uid) || (env.SESSIONS ? await kvGet(env, "mla:" + uid) : null);
  return MALL_ID.test(kept || "") ? kept : await codeOf(env, uid);
}
/** 一開始算出來的那個代號（沒有搬過家的都是它） */
export { codeOf as mallCode };
async function codeOf(env, uid) {
  const key = await crypto.subtle.importKey("raw", enc(env.LINE_CHANNEL_SECRET + ":mall"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc(uid)));
  let out = "";
  for (let i = 0; i < 12; i++) out += "abcdefghijkmnpqrstuvwxyz23456789"[sig[i] % 32];
  return out;
}
/** 照片的代號：內容算出來的（同一張照片只存一次；app 那邊用同一個算法） */
export const picId = async (url) => hex(await crypto.subtle.digest("SHA-256", enc(url))).slice(0, 16);

/** 資料庫暫時讀不到。丟這個出去，最外面統一回一句「等幾秒再試」（下單回 500：app 會留著同一個送出代號，再按一次不會變兩張） */
class Down extends Error {}
const kvGet = async (env, key) => { try { return await env.SESSIONS.get(key); } catch (e) { console.log("mall read", String(e).slice(0, 160)); throw new Down("read"); } };
/** 讀一筆 JSON：沒有、或內容壞掉回 null；資料庫讀不到丟 Down（不能當成沒有） */
const readJson = async (env, key) => { const raw = await kvGet(env, key); try { const v = JSON.parse(raw || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } };
/** 摘要這種「有最好、沒有也能做」的：讀不到就當沒有 */
const readSoft = (env, key) => readJson(env, key).catch(() => null);
/** 一段字：看不到的控制字元拿掉、空行最多留一行、頭尾空白拿掉、最長 n 個字（剛好切在表情符號中間的話，那半個不留——留著 LINE 可能整則訊息不收） */
export const clean = (x, n) => (typeof x === "string" || typeof x === "number" ? String(x) : "")
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, n).replace(/[\ud800-\udbff]$/, "");
/** lo～hi 的整數；不是數字回 null */
export const int = (x, lo, hi) => { const n = typeof x === "number" || (typeof x === "string" && x.trim()) ? Math.round(Number(x)) : NaN; return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const words = (a, n, len) => [...new Set((Array.isArray(a) ? a : []).map((s) => clean(s, len)).filter(Boolean))].slice(0, n);
/** 選項的代號（樣子、顏色、排法…）：短短的英數字；不是就回空字串 */
const idWord = (x, n = 24) => (typeof x === "string" && x.length <= n && /^[A-Za-z0-9:_-]+$/.test(x) ? x : "");
/**
 * 裝潢：只收認得的那幾格（樣子、顏色、招牌字、排法、怎麼下單、招牌、封面、每一段開不開、公告、關於、主打），每一格都對過型態和長度。
 * 以前是「名字像進貨價的不收」（黑名單）：costPrice、vendorName 這種換個寫法的名字就進得來。現在沒寫在這裡的一律不收。
 */
function fixLook(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  const o = {}, sub = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null), logo = sub(x.logo), cover = sub(x.cover);
  for (const k of ["style", "color", "sign", "layout", "word"]) { const v = idWord(x[k]); if (v) o[k] = v; }
  if (logo) o.logo = { mode: logo.mode === "photo" ? "photo" : "mono", shape: idWord(logo.shape), text: clean(logo.text, 8) };
  if (cover) o.cover = { mode: cover.mode === "photo" ? "photo" : "pattern", pattern: idWord(cover.pattern) };
  if (Array.isArray(x.sections)) o.sections = x.sections.slice(0, 12).map((s) => ({ id: idWord(s && s.id, 16), on: !(s && s.on === false) })).filter((s) => s.id);
  if (typeof x.notice === "string") o.notice = clean(x.notice, 240);
  if (typeof x.about === "string") o.about = clean(x.about, 640);
  if (Array.isArray(x.featured)) o.featured = [...new Set(x.featured.filter((id) => typeof id === "string" && LISTING.test(id)))].slice(0, 8);
  return o;
}
/** 尺寸：只收這幾個數字和是非（跟 app 的 fixDim 同一份清單），別的欄位一律不收；一格都沒有就回 null */
function fixDim(x, deep = true) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = {}, n = (v) => (typeof v === "number" && v > 0 && v < 1000 ? v : null);
  for (const k of ["w", "d", "h", "len", "dia", "lo", "hi"]) { const v = n(x[k]); if (v) out[k] = v; }
  for (const k of ["fit", "foot"]) if (x[k] === true) out[k] = true;
  if (Array.isArray(x.box)) { const b = x.box.slice(0, 12).map(n).filter(Boolean).slice(0, 3); if (b.length) out.box = b; }
  if (deep && Array.isArray(x.also)) { const a = x.also.slice(0, 12).map((y) => fixDim(y, false)).filter(Boolean).slice(0, 6); if (a.length) out.also = a; }
  return Object.keys(out).length ? out : null;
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
  const chart = fixChart(x.chart), dim = fixDim(x.size);
  return {
    id: x.id, name, price, left: x.left == null ? null : int(x.left, 0, 99999) || 0, promised: int(x.promised, 0, 99999) || 0,
    line: own ? "own" : ["jp", "women", "daigou"].includes(x.line) ? x.line : "jp", own, origin: ORIGINS.includes(x.origin) ? x.origin : "jp", stock: x.stock === "pre" ? "pre" : "now",
    pool: x.pool === true, clr: x.clr === true, type: clean(x.type, 20), series: clean(x.series, 40), shipText: clean(x.shipText, 30),
    img: imgOf(x.img), ...(own && typeof x.seed === "string" && /^own-[a-z0-9-]{3,24}$/.test(x.seed) ? { seed: x.seed } : {}),
    kinds, notes: words(x.notes, 3, 200), specs: words(x.specs, 14, 200), sizes: words(x.sizes, 12, 20),
    ...(dim ? { size: dim } : {}), ...(chart ? { chart } : {}), ...(x.sizeBy === "shop" ? { sizeBy: "shop" } : {}),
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
  return { store, look: fixLook(d.look), pickups, deadlineText: clean(d.deadlineText, 30), logo: picRef(d.logo), cover: picRef(d.cover), items };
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
/**
 * 單號：從「店＋這一次送出的代號」算出來的（M ＋ 8 個字）。同一次送出不管重送幾次、落在哪一台機器，算出來都是同一個單號、
 * 寫在同一個名字底下 → 怎麼重送都只會有一張。回傳三個候選：第一個萬一跟別張單撞到（機率極低）就用下一個。
 */
export async function orderIds(env, m, rid) {
  const key = await crypto.subtle.importKey("raw", enc(env.LINE_CHANNEL_SECRET + ":order"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc(m + ":" + rid)));
  return [0, 8, 16].map((from) => { let s = "M"; for (let i = 0; i < 8; i++) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[sig[from + i] % 32]; return s; });
}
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
//   「正在處理」和「記了帳還沒寫完」的都只算一分鐘：請求中途不見了（機器被收走）也不會一直佔著位子、佔著庫存。
// ・單號是從送出代號算出來的：重送的單在摘要或清單裡看得到同一個單號，就回原本那一張；要是同時落在兩台機器，寫的也是同一筆。
//   要跟客人說「滿了、賣完了、下架了」之前，一定先照單號直接去讀一次：已經成立的單，不會因為重送就變成「沒訂到」。
// ・摘要（mlq:店）只是給「客人打開」「店家平常收單」省額度用的：盡量寫、同一台機器一秒最多寫一次、寫不進去晚點再試。
//   算數的永遠是一張一張的單；店家每次「全部對一次」會順便把摘要補齊。
// ・通知店家（一小時最多一則）：LINE 傳成功了才算通知過，記在這台機器（toldAt）和資料庫（mln:店，一小時後自己消失）。
//   LINE 沒收就過幾秒再傳一次；還是不收，這台機器記著是哪一張沒傳成（untold），下一張單馬上補，不用等下面說的三分鐘。
//   要通知的那一張單在自己的標籤上記一個 n：剛成立的三分鐘內，別張單看到它就知道「有人正在通知」，不會兩張各傳一則；
//   三分鐘後還是沒有「通知過了」的紀錄，就是它半路不見了（請求斷掉、LINE 沒收），下一張單、或同一張單重送的時候補傳。
// ・客人的網路斷了、頁面關了，請求會被收掉：整張單交給 waitUntil 做，斷線也會把單存好、通知店家。
//
// 擋不住的只剩一種：兩台不同的機器在同一瞬間收到、而且資料庫還沒讓它們互相看到。那是這種資料庫的極限，
// 頂多多收一兩張，店家收單時兩張都看得到。

const BOOKS = new Map(), FLIGHTS = new Map(), TODAY = { day: "", own: new Set(), fullUntil: 0 };
/** 標籤上有 n 的單，成立之後多久之內當作「有人正在通知店家」 */
const TELLING = 180e3;
let flightNo = 0;
/** 同一瞬間最多處理幾張：一家店（mall）、全部的店（all）；stuck＝一張單最多處理多久，超過就當那個請求已經不在了 */
export const FLY = { mall: 8, all: 16, stuck: 60e3 };
const OWN_MS = 120e3, HOUR = 3600e3, MEMO = 600e3, BOOK_MAX = 100;
/** 剛改完多久之內，別的機房讀到的可能還是舊的（資料庫說最慢一分鐘左右，抓兩倍） */
const LAG = 120e3;
/** 現在正在處理的單：這家店幾張（mine）、全部幾張（all）。超過一分鐘還沒結束的不算——那個請求已經不在了 */
function flying(m, now = Date.now()) {
  let mine = 0, all = 0;
  for (const [k, f] of FLIGHTS) { if (now - f.at > FLY.stuck) { FLIGHTS.delete(k); continue; } all++; if (f.m === m) mine++; }
  return { mine, all };
}

/** 一家店的帳本。own＝這台機器剛收的單（寫進資料庫兩分鐘後就不用記了，那時候一定列得到）；dead＝這台機器退掉的（單號 → 哪一次的、什麼時候退的）；seen＝最近一次列出來的清單 */
function bookOf(m) {
  let b = BOOKS.get(m);
  if (b) { BOOKS.delete(m); BOOKS.set(m, b); return b; }              // 剛用過的排到最後面，滿了先丟最久沒用的
  if (BOOKS.size >= BOOK_MAX) for (const k of BOOKS.keys()) if (!flying(k).mine) { BOOKS.delete(k); break; }
  b = { own: new Map(), dead: new Map(), seen: [], lastAt: 0, fullUntil: 0, ver: 0, wrote: 0, quiet: 0, toldAt: 0, untold: new Set() };
  BOOKS.set(m, b);
  return b;
}
/** 這一筆是這台機器退掉的那一次嗎（同一個單號後來又成立了，時間比較新，就不是） */
const isDead = (b, e) => { const x = b.dead.get(e.id); return !!x && e.at <= x.at; };
/** 資料庫列出來的 ＋ 這台機器剛收的（資料庫可能還列不到）− 這台機器退掉的。keptOnly＝只算已經寫進資料庫、確定成立的（給客人、店家看的用這個） */
function merged(list, b, now, keptOnly = false) {
  const by = new Map();
  for (const [id, x] of b.dead) if (now - x.t > MEMO) b.dead.delete(id);
  for (const e of list || []) if (!isDead(b, e)) by.set(e.id, e);
  for (const [id, x] of b.own) {
    // 寫好的記兩分鐘就夠（之後一定列得到）；記了帳卻一分鐘都沒寫完的＝那個請求已經不在了，擦掉，不讓它一直佔著庫存
    if (now - x.since > (x.kept ? OWN_MS : FLY.stuck)) { b.own.delete(id); if (!x.kept) { TODAY.own.delete(id); b.fullUntil = 0; } continue; }      // 沒成立的拿掉了：「今天滿了」可能是因為它，重新算
    if (!by.has(id) && (x.kept || !keptOnly)) by.set(id, x.meta);
  }
  return [...by.values()].sort(byTime);
}
/** 照這份清單看收不收：這家店今天滿了沒、這個商品還夠不夠。可以回 { left }；不行回 { stop } */
function judge(list, b, doc, it, qty, now) {
  const today = list.filter((e) => e.at > now - DAY);
  if (today.length >= LIMITS.perDay) {
    // 記一下：這段時間再來的直接說滿了，不用再查。最新的那一張還不到兩分鐘的話只記一分鐘：它可能是別台機器收的、等一下就退掉
    b.fullUntil = Math.min(now + (today[today.length - 1].at > now - LAG ? 60e3 : MEMO), today[today.length - LIMITS.perDay].at + DAY);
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
export function forgetMallBooks() { BOOKS.clear(); MOVED.clear(); FLIGHTS.clear(); Object.assign(TODAY, { day: "", own: new Set(), fullUntil: 0 }); }

/* ------------------------------------------------------------------ 發布 */

/** 存一筆。同一個名字一秒只能寫一次：被擋下來就等一秒多再寫一次（店家連按兩次發布的時候） */
async function save(env, deps, key, val, opt) {
  try { await env.SESSIONS.put(key, val, opt); }
  catch (e) { await sleep((deps.gap ?? 1100) + 50); await env.SESSIONS.put(key, val, opt); }
}
const STORE_BUSY = () => J({ ok: false, busy: true, error: "現在存不進去，等幾秒再試一次" }, 503);

/** 平台暫停了沒（mlb:店）。這個記號只有老闆那邊會寫 */
const blocked = async (env, m) => !!(await kvGet(env, "mlb:" + m));
const tierOf = async (env, uid) => { try { return await getTier(env, uid); } catch (e) { throw new Down("tier"); } };

async function publish(env, ctx, deps, b, uid) {
  if ((await tierOf(env, uid)) !== "vip") return J({ ok: false, vip: true, error: "VIP 才能開自己的商城" }, 403);
  const pub = fixDoc(b.doc);
  if (!pub) return J({ ok: false, error: "先幫商城取個名字，才能給客人看" }, 400);
  // 送來幾款、放上去幾款：超過上限、或資料不對的會被拿掉，要讓店家知道（不然他以為全部都在）
  const sent = b.doc && Array.isArray(b.doc.items) ? b.doc.items.length : 0, count = { kept: pub.items.length, cut: Math.max(0, sent - pub.items.length), max: LIMITS.items };
  const m = await mallIdOf(env, uid), now = Date.now(), [old, off] = await Promise.all([readJson(env, "ml:" + m), blocked(env, m)]);
  if (off) return J({ ok: false, off: true, error: "這家商城被平台暫停了，請用 LINE 找我們" }, 403);
  // 網路上那一份是他在別的地方（另一支手機、另一個瀏覽器）發布的，而且比這一份新：先不蓋掉，讓他自己決定（over＝他說要換成這一份）
  const by = typeof b.by === "string" && /^[a-z0-9]{8,24}$/.test(b.by) ? b.by : "", at0 = int(b.seen, 0, 9e15) || 0;
  if (old && old.by && by && old.by !== by && old.at > at0 && b.over !== true) return J({ ok: false, other: true, at: old.at, error: "客人現在看到的是你在另一支手機（或另一個瀏覽器）上的商城。到「我的商城」可以換成這一份" }, 409);
  // 讀到的比他上次發布的還舊：這個機房還沒看到上次那一份。照它判斷會以為「內容沒變」就不存、或以為已經刪掉的照片還在 → 請 app 等幾秒再送
  const seen = at0;
  if (old && old.at < seen && seen < now + LAG && now - seen < LAG) return J({ ok: false, busy: true, error: "剛剛改的還在存，等幾秒再試一次" }, 503);
  // 照片：app 先只送代號；伺服器沒有的（或存超過兩個月、快過期的）才叫它把照片送上來
  const refs = picsIn(pub);
  if (refs.size > LIMITS.pics) return J({ ok: false, error: `照片太多了（最多 ${LIMITS.pics} 張），先拿掉幾張` }, 400);
  const have = (old && old.pics) || {}, out = (old && old.drop) || {}, given = new Map();      // have＝伺服器有的；out＝其中店家已經拿掉的（什麼時候拿掉的）
  for (const url of Object.values(b.pics && typeof b.pics === "object" ? b.pics : {}).slice(0, LIMITS.pics)) {
    if (goodPic(url, LIMITS.pic)) given.set(await picId(url), url);
  }
  /** 伺服器真的有、而且不會太快過期。拿掉超過兩分鐘的當作沒有了（等一下就要刪、或已經刪了） */
  const fresh = (h) => have[h] > now - 60 * DAY && !(out[h] > 0 && now - out[h] > LAG);
  const need = [...refs].filter((h) => !fresh(h) && !given.has(h));
  if (need.length) return J({ ok: true, m, need });
  const pics = {}, drop = {}, dead = [];
  try {
    for (const h of refs) {
      if (fresh(h)) { pics[h] = have[h]; continue; }
      await save(env, deps, `mlp:${m}:${h}`, given.get(h), { expirationTtl: 120 * 86400 });
      pics[h] = now;
    }
  } catch (e) { console.log("mall pic put", String(e).slice(0, 200)); return STORE_BUSY(); }
  // 店家拿掉的照片：剛拿掉的先記時間，滿兩分鐘的這次刪掉（不然網址還打得開，要等四個月才會自己消失）
  for (const h of Object.keys(have)) {
    if (!PIC_ID.test(h) || refs.has(h)) continue;
    const since = out[h] > 0 ? out[h] : now;
    if (now - since > LAG) dead.push(h); else { pics[h] = have[h]; drop[h] = since; }
  }
  const tidy = Object.keys(drop).length ? { tidy: true } : {};               // 還有照片等著刪：app 過幾分鐘再送一次，不用等到下次改商城
  // 店家已經收進手機的單：「這個時間以前的都收了」＋之後收的單號。他那邊的「還剩幾件」已經扣過這些，這裡就不再扣一次
  const got = [...new Set((Array.isArray(b.got) ? b.got : []).filter((x) => typeof x === "string" && ORDER_ID.test(x)))].slice(-LIMITS.kept);
  const gotAt = Math.max(Number(old && old.gotAt) || 0, Math.min(now, int(b.gotAt, 0, 9e15) || 0));
  const body = JSON.stringify({ pub, got, gotAt });
  if (body.length > LIMITS.doc) return J({ ok: false, error: "商城的內容太多了，先下架幾款再試一次" }, 400);
  const hash = hex(await crypto.subtle.digest("SHA-256", enc(body))).slice(0, 24);
  // 內容跟上次一樣就不用再存（存一次算一次額度）；太久沒存的還是存一次，不然會過期。
  // unsure＝他上一次送了別的內容、沒收到回應：網路上可能已經是那一份了，這裡讀到的也許是更早的，所以不能看到「一樣」就不存
  if (b.unsure !== true && b.over !== true && old && old.hash === hash && old.uid === uid && (old.by || "") === by && old.at > now - 20 * DAY && !dead.length && Object.keys(pics).every((h) => pics[h] === have[h])) return J({ ok: true, m, same: true, at: old.at, ...tidy, ...count });
  try { await save(env, deps, "ml:" + m, JSON.stringify({ v: 1, uid, ...(by ? { by } : {}), at: now, hash, pub, got, gotAt, pics, ...(tidy.tidy ? { drop } : {}) }), { expirationTtl: 120 * 86400 }); }
  catch (e) { console.log("mall put", String(e).slice(0, 200)); return STORE_BUSY(); }
  if (dead.length) ctx.waitUntil(Promise.allSettled(dead.slice(0, LIMITS.pics * 2).map((h) => env.SESSIONS.delete(`mlp:${m}:${h}`))));
  return J({ ok: true, m, at: now, ...tidy, ...count });
}

/* ------------------------------------------------------------------ 客人打開 */

/** 這家店現在能不能給客人看、能不能下單：店主還是 VIP、沒有被平台暫停 */
async function mallOf(env, m) {
  if (!MALL_ID.test(m)) return { doc: null };
  const [doc, off] = await Promise.all([readJson(env, "ml:" + m), blocked(env, m)]);
  if (!doc || !doc.pub || !doc.uid) return { doc: null };
  return { doc, live: !off && (await tierOf(env, doc.uid)) === "vip" };
}
async function view(env, m) {
  const { doc, live } = await mallOf(env, m);
  if (!doc) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  if (!live) return J({ ok: true, m, rest: true, shop: { store: { name: doc.pub.store.name, lineId: "", intro: "", open: false } } });
  const base = rows(await readSoft(env, "mlq:" + m)), book = BOOKS.get(m), pend = pending(book ? merged(base, book, Date.now(), true) : base, doc);
  const items = doc.pub.items.map((it) => { const n = pend.get(it.id) || 0; return n ? { ...it, left: it.left == null ? null : Math.max(0, it.left - n), promised: it.promised + n } : it; });
  return J({ ok: true, m, at: doc.at, shop: { ...doc.pub, items } });
}
async function pic(env, url) {
  const m = url.searchParams.get("m") || "", h = url.searchParams.get("h") || "";
  // 被平台暫停的店，照片也不給（不然被檢舉的圖用原本的網址還打得開）。照片只讓瀏覽器自己留一個星期，不放進公用的快取
  const [v, off] = MALL_ID.test(m) && PIC_ID.test(h) ? await Promise.all([kvGet(env, `mlp:${m}:${h}`), blocked(env, m)]) : [null, false], hit = off ? null : picBytes(v);
  if (!hit) return new Response("找不到這張照片", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(hit.bin, { headers: { "content-type": hit.type, "cache-control": "private, max-age=604800, immutable", "x-content-type-options": "nosniff" } });
}

/* ------------------------------------------------------------------ 客人下單 */

const FULL = () => J({ ok: false, full: true, error: "這家店今天的訂單滿了，請直接聯絡店家" }, 429);
const ALL_FULL = () => J({ ok: false, full: true, error: "今天下單的人太多了，請明天再試，或直接聯絡店家" }, 429);
const BUSY = () => J({ ok: false, busy: true, error: "現在下單的人比較多，等幾秒再按一次送出" }, 503);
/** 500＝「不確定送出去了沒」：app 看到 500 會留著同一個送出代號，再按一次也不會變成兩張 */
const WAIT = () => J({ ok: false, busy: true, error: "這張單還在送出，等幾秒再按一次" }, 500);
const RETRY = () => J({ ok: false, busy: true, error: "系統忙線中，請再按一次送出" }, 500);

async function order(request, env, ctx, deps, b) {
  const m = typeof b.m === "string" && MALL_ID.test(b.m) ? b.m : "";
  if (!m) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  // 同一瞬間湧進來太多張：先擋在門口（這時候還沒碰資料庫）
  const busy = flying(m);
  if (busy.mine >= FLY.mall || busy.all >= FLY.all) return BUSY();
  const no = ++flightNo;
  FLIGHTS.set(no, { m, at: Date.now() });
  // 交給 waitUntil：客人的網路斷了、頁面關了，請求會被收掉，可是這張單還是要做完（存好、通知店家）
  const job = take(request, env, ctx, deps, b, m).finally(() => { FLIGHTS.delete(no); });
  ctx.waitUntil(job.catch(() => {}));
  return await job;
}
/** 最多等 ms；太久就丟錯誤（那件事自己繼續，這裡不等了） */
async function within(job, ms) {
  let timer;
  try { return await Promise.race([job, new Promise((_r, no) => { timer = setTimeout(() => no(new Error("too slow")), ms); })]); } finally { clearTimeout(timer); }
}
/** 通知店家有新訂單。LINE 收了才記「通知過了」（這台機器、資料庫各記一筆）；沒收的話過幾秒再試一次，還是不收就由下一張單傳 */
function tellShop(env, ctx, deps, m, book, doc, o) {
  const was = book.toldAt, at = Date.now();
  book.toldAt = at;
  ctx.waitUntil((async () => {
    const text = `🛍 你的商城「${doc.pub.store.name}」有新訂單\n${o.who}：${o.name}${o.pick ? `（${o.pick}）` : ""} ×${o.qty}　NT$${o.total.toLocaleString("en-US")}\n打開 app 的「我的商城」就看得到：\n${SHOP_BASE}/app/`, push = () => pushTo(deps, env, doc.uid, text).catch(() => false);
    if (!(await push())) {
      await sleep((deps.gap ?? 1100) * 3);
      if (!(await push())) { if (book.toldAt === at) book.toldAt = was; book.untold.add(o.id); return; }
    }
    book.untold.clear();
    await env.SESSIONS.put("mln:" + m, String(at), { expirationTtl: 3600 });
  })().catch((e) => console.log("mall notify", String(e).slice(0, 160))));
}

async function take(request, env, ctx, deps, b, m) {
  const { doc, live } = await mallOf(env, m);
  if (!doc) return J({ ok: false, gone: true, error: "找不到這家店，連結可能打錯了" }, 404);
  const pub = doc.pub, text = (x, n) => (typeof x === "string" ? clean(x, n) : "");
  const it = typeof b.p === "string" ? pub.items.find((x) => x.id === b.p) : null, qty = int(b.qty, 1, LIMITS.qty), picks = Array.isArray(b.picks) ? b.picks.map((x) => text(x, 30)) : [];
  const who = text(b.name, 20).replace(/\n/g, " "), contact = text(b.contact, 40).replace(/\n/g, " "), note = text(b.note, 100);
  const how = pub.pickups.length ? pub.pickups.find((p) => p.id === b.how) : null;
  const rid = typeof b.rid === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(b.rid) ? b.rid : "";

  // 重送的單要先認出來，再去說「休息中」「下架了」「太頻繁」「今天滿了」「賣完了」——不然已經成立的單重送一次，會被說成沒訂到。
  const book = bookOf(m), gap = deps.gap ?? 1100, ids = rid ? await orderIds(env, m, rid) : [];
  /**
   * 同一次送出又來一次：回原本那一張，順便說現在還剩幾件（app 那邊才對得起來）。
   * changed＝這次填的跟成立的那一張不一樣（第一次其實送到了，他以為沒有，改了件數或聯絡方式再送）：app 要跟他說店家收到的是第一次填的
   */
  const again = (o, list) => {
    // 這張單當初要負責通知店家（n），可是過了二十秒還沒有「通知過了」的紀錄：那個請求半路不見了，現在補
    if (o.n && Date.now() - o.at > 20e3 && !(book.toldAt > o.at - HOUR)) ctx.waitUntil(env.SESSIONS.get("mln:" + m).then((t) => { if (!(Number(t) > o.at - HOUR) && !(book.toldAt > o.at - HOUR)) tellShop(env, ctx, deps, m, book, doc, o); }, () => {}));
    return J({ ok: true, again: true, order: receipt(o, pub.store), left: it ? leftOf(list, doc, it) : 0,
    ...(o.p !== b.p || o.qty !== qty || o.pick !== picks.join("・") || o.who !== who || o.contact !== contact || o.note !== note || (o.how ? o.how.id : "") !== (how ? how.id : "") ? { changed: true } : {}) });
  };
  /** 要說「不行」之前：照單號直接去讀那一張。已經成立就回那一張；讀不到（丟 Down）會回 500「再按一次」，不會說成沒訂到 */
  const refuse = async (no) => {
    if (!rid) return no;
    // 同一次送出的另一個請求正在這台機器上寫（瀏覽器自己重送、手滑按兩下）：它佔掉了最後一件，不能跟自己說「賣完了」
    const was = [...book.own.values()].find((x) => x.meta.rid === rid && (x.kept || Date.now() - x.since <= FLY.stuck));
    if (was) return was.kept ? again(was.o, merged(book.seen, book, Date.now(), true)) : WAIT();
    const o = await readJson(env, `mlo:${m}:${ids[0]}`);
    return o && o.rid === rid && !isDead(book, o) ? again(o, merged(book.seen, book, Date.now(), true)) : no;
  };
  // (1) 前一次就在這台機器上：等它寫完，回同一張
  for (let i = 0; rid; i++) {
    const was = [...book.own.values()].find((x) => x.meta.rid === rid);
    if (!was) break;
    if (was.kept) return again(was.o, merged(book.seen, book, Date.now(), true));
    if (Date.now() - was.since > FLY.stuck) { book.own.delete(was.meta.id); TODAY.own.delete(was.meta.id); break; }      // 那個請求已經不在了
    if (i >= 8) return WAIT();
    await sleep(Math.min(250, gap / 4 + 5));
  }
  if (!live || !pub.store.open) return refuse(J({ ok: false, rest: true, error: "這家店現在休息中，不能下單" }, 403));
  if (!it) return refuse(J({ ok: false, gone: true, error: "這個商品下架了" }, 404));
  if (!qty) return J({ ok: false, error: `件數要是 1 到 ${LIMITS.qty}` }, 400);
  if (picks.length !== it.kinds.length || it.kinds.some((k, i) => !k.options.includes(picks[i]))) return refuse(J({ ok: false, error: it.kinds.length ? `請先選${it.kinds.map((k) => k.label).join("、")}` : "這個商品不用選款式" }, 400));
  if (!who) return J({ ok: false, field: "name", error: "請填名字，店家才知道是誰訂的" }, 400);
  if (contact.length < 3) return J({ ok: false, field: "contact", error: "請留 LINE ID 或電話，店家才找得到你" }, 400);
  if (pub.pickups.length && !how) return refuse(J({ ok: false, field: "how", error: "請選怎麼取貨" }, 400));
  if (!rid) return J({ ok: false, error: "資料不完整，請重新整理再試一次" }, 400);

  // (2) 前一次是別台機器收的（或這台機器已經忘了）：單號是算出來的，摘要或這台機器上次列出來的清單裡有那個單號，就去把那張單讀出來
  let now = Date.now();
  const d = day(now);
  const [idx, mark, said] = await Promise.all([readSoft(env, "mlq:" + m), env.SESSIONS.get("mlf:" + d).catch(() => null), env.SESSIONS.get("mln:" + m).catch(() => null)]);
  const base = rows(idx), known = [...base, ...book.seen].find((e) => ids.includes(e.id) && !isDead(book, e));
  if (known) {
    const o = await readJson(env, `mlo:${m}:${known.id}`);
    if (o && o.rid === rid && !isDead(book, o)) return again(o, merged(base, book, Date.now(), true));
  }
  // 不是重送的才算頻率、算上限
  if (deps.limit && !(await deps.limit(request, m))) return refuse(J({ ok: false, error: "下單太頻繁了，等幾分鐘再試" }, 429));
  now = Date.now();
  if (now < book.fullUntil) return refuse(FULL());
  if (TODAY.day === d && now < TODAY.fullUntil) return refuse(ALL_FULL());
  // 先看便宜的（上面各讀了一次）：摘要說這家店今天滿了、這個商品賣完了，或今天全部的店已經滿了，就不用去列資料庫
  if (mark) { if (TODAY.day !== d) Object.assign(TODAY, { day: d, own: new Set() }); TODAY.fullUntil = now + MEMO; return refuse(ALL_FULL()); }
  const hint = judge(merged(base, book, now), book, doc, it, qty, now);
  if (hint.stop) return refuse(hint.stop);
  // 算數的：把這家店的單、今天的號碼牌列出來。列不出來的時候還不知道這是不是重送的單，所以回 500（app 留著同一個送出代號）
  let list, tix;
  try { [list, tix] = await Promise.all([listOrders(env, m), listTickets(env, d)]); }
  catch (e) { console.log("mall list", String(e).slice(0, 200)); return RETRY(); }

  // ↓↓ 從這裡到「記進帳本」中間不等任何東西：同一台機器同時進來的單，會一張一張走過這一段
  now = Math.max(Date.now(), book.lastAt + 1);
  const all = merged(list, book, now);
  book.seen = keepOf(list, doc, now);
  const prior = all.find((e) => e.rid === rid);
  if (prior) {
    // (3) 清單裡有同一次送出的單：別台機器收的就給他原本那一張；這台機器上另一個請求正在寫、或那張單一時讀不出來，請他等幾秒再按
    const mineHere = book.own.get(prior.id);
    if (mineHere && !mineHere.kept) return WAIT();
    const o = await readJson(env, `mlo:${m}:${prior.id}`);
    return o && o.rid === rid && !isDead(book, o) ? again(o, merged(list, book, Date.now(), true)) : WAIT();
  }
  const id = ids.find((x) => !all.some((e) => e.id === x));
  if (!id) return WAIT();
  if (TODAY.day !== d) Object.assign(TODAY, { day: d, own: new Set(), fullUntil: 0 });
  for (const id of TODAY.own) tix.add(id);
  if (tix.size >= LIMITS.allDay) {
    TODAY.fullUntil = now + MEMO;
    ctx.waitUntil(env.SESSIONS.put("mlf:" + d, "1", { expirationTtl: 2 * 86400 }).catch(() => {}));      // 讓別台機器讀一次就知道今天滿了
    return refuse(ALL_FULL());
  }
  const ok = judge(all, book, doc, it, qty, now);
  if (ok.stop) return refuse(ok.stop);
  // 一個小時內還沒通知過店家：這一張要通知。剛成立、標籤上有 n 的那張單會去通知，就不用再傳；
  // 還在寫的不算（可能寫不進去、半路不見了）。同時好幾張都記了 n 也沒關係，真的傳的只有先成立的那一張
  const writing = (e) => { const x = book.own.get(e.id); return !!x && !x.kept; };
  const tell = !(Math.max(book.toldAt, Number(said) || 0) > now - HOUR) && !all.some((e) => e.n && e.at > now - TELLING && !writing(e) && !book.untold.has(e.id));
  const meta = { id, p: it.id, qty, at: now, rid, ...(tell ? { n: 1 } : {}) };
  const o = { id, m, p: it.id, name: it.name, pick: picks.join("・"), qty, price: it.price, total: it.price * qty, who, contact, how: how ? { id: how.id, name: how.name, fee: how.fee } : null, note, at: now, rid, ...(tell ? { n: 1 } : {}) };
  const mine = { meta, o, kept: false, since: now };
  book.own.set(id, mine); book.dead.delete(id); book.lastAt = now; TODAY.own.add(id);      // 剛剛退掉過的同一個單號（改了件數再送）：這次成立就不算退掉的了
  // ↑↑ 記好了

  const keep = (x) => [`mlo:${m}:${id}`, JSON.stringify(x.o), { expirationTtl: ORDER_DAYS * 86400, metadata: x.meta }];
  // 號碼牌（全站今天幾張用的）同時寫，不等它：它慢了、壞了，這張單照樣成立
  const ticket = env.SESSIONS.put(`mlt:${d}:${id}`, "1", { expirationTtl: 2 * 86400 }).then(() => true, () => false);
  const dropTicket = () => ctx.waitUntil(ticket.then((ok) => (ok ? env.SESSIONS.delete(`mlt:${d}:${id}`) : null)).catch(() => {}));
  ctx.waitUntil(ticket);
  let bad = null;
  try { await env.SESSIONS.put(...keep(mine)); } catch (e) { bad = e || new Error("put"); }
  // 寫了超過一分鐘才有結果：帳本早就當它不在了，客人可能又送了一次、而且那一次成立了（同一個送出代號＝同一個單號）。
  // 那張單是那一次的：這裡不能動它的帳、它的號碼牌；要是把它的內容蓋掉了，要寫回去
  const newer = book.own.get(id) !== mine ? book.own.get(id) : null;
  if (bad) {
    console.log("mall order put", String(bad).slice(0, 200));
    if (!newer) {                              // 這張單沒寫進去：帳本上那一筆擦掉，請客人再按一次（app 會用同一個送出代號，不會變兩張）
      book.own.delete(id); TODAY.own.delete(id);
      book.fullUntil = 0;                      // 別張單可能因為這一張才看到「今天滿了」：這張沒成立，那個記號拿掉，下一張重新算
      dropTicket();
    }
    return J({ ok: false, error: "系統忙線中，這張單沒有送出去，請再按一次送出" }, 500);
  }
  if (newer) {
    for (let i = 0; i < 20 && !newer.kept && book.own.get(id) === newer; i++) await sleep(Math.min(250, gap / 4 + 5));
    if (!newer.kept) return WAIT();
    try { await save(env, deps, ...keep(newer)); } catch (e) { console.log("mall order put back", String(e).slice(0, 200)); return RETRY(); }
    return again(newer.o, merged(book.seen, book, Date.now(), true));
  }
  // 寫超過一分鐘才好：帳本早就當它不在了，空出來的那一件可能已經給了別人。重新記一筆，等一下排在最後面算
  const late = book.own.get(id) !== mine;
  if (late) { mine.since = Date.now(); book.own.set(id, mine); TODAY.own.add(id); }
  let left = ok.left == null ? null : ok.left - qty;
  if (it.left != null) {
    // 有限量的商品：寫完再列一次。別台機器在同一瞬間也收了同一個商品的話，這裡看得到；照時間一張一張放，放不下的那一張退掉
    let after = null;
    try { after = await within(listOrders(env, m), deps.patience ?? 8000); } catch (e) { after = null; }              // 列不出來、等太久：就當它成立
    if (after) {
      const t = Date.now(), all2 = merged(after, book, t), done = taken(doc);
      book.seen = keepOf(after, doc, t);
      let used = 0, fit = true;
      const out = new Set(), line = late ? [...all2.filter((e) => e.id !== id), ...all2.filter((e) => e.id === id)] : all2;
      for (const e of line) {
        if (e.p !== it.id || done(e)) continue;
        const okay = used + e.qty <= it.left;
        if (okay) used += e.qty;
        if (e.id === id) fit = okay;
        else if (!okay) out.add(e.id);      // 排不進去的別張單：收它的那台機器會把它退掉。摘要裡先不要記它，不然會一直顯示賣完
      }
      if (out.size) book.seen = book.seen.filter((e) => !out.has(e.id));
      if (!fit) {
        const gone = await env.SESSIONS.delete(`mlo:${m}:${id}`).then(() => true, () => false);
        if (gone) {              // 退不掉（資料庫剛好出錯）的話就當它成立：多賣一件，總比客人以為沒訂到、店家卻收到單好
          book.own.delete(id); book.dead.set(id, { t, at: meta.at }); TODAY.own.delete(id); book.ver++;
          book.fullUntil = 0;    // 「今天滿了」可能是因為有它：重新算
          dropTicket();
          ctx.waitUntil(flush(env, deps, m, book, doc).catch(() => {}));
          const rest = Math.max(0, it.left - used);
          // fresh＝這個送出代號用掉了，改好再送請換新的：別台機器一分鐘內可能還看得到退掉的這一張，同一個代號會被當成「上次已經成立」
          return J({ ok: false, left: rest, fresh: true, error: rest ? `只剩 ${rest} 件` : "賣完了" }, 409);
        }
      }
      left = leftOf(all2.filter((e) => !out.has(e.id)), doc, it);
    }
  }
  mine.kept = true; mine.since = Date.now(); book.ver++;
  // 摘要晚一點寫沒關係（客人不用等）；通知店家：一個小時最多一則（LINE 的則數有限），其他的打開 app 就看得到
  ctx.waitUntil(flush(env, deps, m, book, doc).catch(() => {}));
  if (tell && !(book.toldAt > meta.at - HOUR)) tellShop(env, ctx, deps, m, book, doc, o);      // 同時成立的別張單剛剛通知過了：不再傳
  return J({ ok: true, order: receipt(o, pub.store), left });
}

/* ------------------------------------------------------------------ 店家拿單 */

async function orders(env, ctx, deps, url, uid) {
  const m = await mallIdOf(env, uid), full = url.searchParams.get("full") === "1", after = int(url.searchParams.get("after"), 0, 9e15) || 0, asOf = Date.now();
  // 平常看摘要就好（讀一次）；full＝直接從資料庫列（剛打開 app、每隔一陣子做一次，同時下單漏在摘要外的也拿得到）。
  // 一次最多給 page 張、從舊的開始；還有就 more＝true，app 用最後一張的時間（after）接著拿
  const base = rows(await readJson(env, "mlq:" + m));
  let all = base;
  // by＝他這支手機上那一份的代號：網路上放的是別的那一份、而且比較新，就跟他說（other＝什麼時候發布的），畫面上會問他要不要換
  const by = url.searchParams.get("by") || "", seen = int(url.searchParams.get("seen"), 0, 9e15) || 0;
  const doc = full ? await readJson(env, "ml:" + m) : by ? await readSoft(env, "ml:" + m) : null;
  if (full) { try { all = await listOrders(env, m); } catch (e) { throw new Down("list"); } }
  if (full) {
    // 全部對一次的時候順便看摘要有沒有漏：漏了就補寫一次（同時下單、或那時候剛好寫不進去，摘要會少記）
    if (doc) {
      const book = bookOf(m), want = keepOf(merged(all, book, asOf, true), doc, asOf);
      book.seen = keepOf(all, doc, asOf);
      if (want.length !== base.length || want.some((e, i) => base[i].id !== e.id)) { book.ver++; ctx.waitUntil(flush(env, deps, m, book, doc).catch(() => {})); }
    }
  }
  const book = BOOKS.get(m);
  if (book) all = merged(all, book, asOf, true);
  const todo = all.filter((e) => e.at > after).sort(byTime);
  let bodies;
  try { bodies = await readMany(env, todo.slice(0, LIMITS.page).map((e) => `mlo:${m}:${e.id}`)); } catch (e) { throw new Down("orders"); }
  const list = bodies.filter((o) => o.m === m && ORDER_ID.test(o.id))
    .map((o) => ({ id: o.id, p: o.p, name: o.name, pick: o.pick || "", qty: o.qty, price: o.price, who: o.who, contact: o.contact, how: o.how || null, note: o.note || "", at: o.at }));
  return J({ ok: true, m, full, asOf, more: todo.length > LIMITS.page, ...(by && doc ? { other: doc.by && doc.by !== by && doc.at > seen ? doc.at : 0, shop: (doc.pub && doc.pub.store && doc.pub.store.name) || "" } : {}), orders: list.sort((a, b) => a.at - b.at) });
}

/* ------------------------------------------------------------------ 平台（老闆）暫停一家店 */

/**
 * 老闆收到檢舉後可以把一家店停掉（off＝true），或再打開。回傳店名；找不到這家店回 null。
 * 暫停的記號自己一筆（mlb:店）、不會過期：店家這時候剛好在發布、或店的內容放太久過期了，暫停都還在。
 * 恢復的時候就算店的內容已經過期也照樣解除（回傳空字串），不然會永遠解不開。
 */
export async function setMallOff(env, m, off) {
  if (!MALL_ID.test(m)) return null;
  const doc = await readJson(env, "ml:" + m), name = doc && doc.pub && doc.pub.store ? String(doc.pub.store.name || "") : null;
  if (off) { if (name == null) return null; await env.SESSIONS.put("mlb:" + m, String(Date.now())); return name; }
  const was = await blocked(env, m);
  await env.SESSIONS.delete("mlb:" + m);        // 不管剛剛讀到什麼都刪：才停掉一分鐘內就恢復的話，這裡讀到的可能還是「沒有暫停」，不刪就會說恢復了、其實還關著
  return name == null ? (was ? "" : null) : name;
}

/* ------------------------------------------------------------------ 帳號合在一起、刪掉（app-who.js） */

/** 這兩個帳號是不是各有一家商城（各有的話不能自動合成一家，要先問過店家留哪一家） */
export async function twoMalls(env, a, b) {
  const [m, n] = [await mallIdOf(env, a), await mallIdOf(env, b)];
  return m !== n && !!(await readJson(env, "ml:" + m)) && !!(await readJson(env, "ml:" + n));
}
/** from 的商城換成 to 的：代號不變，客人手上的連結照樣能用。做到一半斷掉，再叫一次會接著做 */
export async function moveMall(env, deps, from, to) {
  const m = await mallIdOf(env, from), doc = await readJson(env, "ml:" + m);
  if (!doc) return false;
  const mark = async (uid, id) => { await save(env, deps, "mla:" + uid, id); MOVED.set(uid, id); };
  if ((await mallIdOf(env, to)) !== m) await mark(to, m);
  if (doc.uid !== to) await save(env, deps, "ml:" + m, JSON.stringify({ ...doc, uid: to }), { expirationTtl: 120 * 86400 });
  await mark(from, await codeOf(env, from + "/moved"));      // 之後要是又分開了：他再開店就是另外一家，不會蓋到這一家
  return true;
}
/** 帳號刪掉：商城、照片、他的客人留的訂單都刪掉（店的內容最後才刪，做到一半斷掉可以再來一次）。平台暫停的記號留著 */
export async function dropMall(env, deps, uid) {
  const m = await mallIdOf(env, uid), doc = await readJson(env, "ml:" + m), wipe = (keys) => Promise.all(keys.map((k) => env.SESSIONS.delete(k)));
  if (doc) {
    await wipe(Object.keys({ ...doc.pics, ...doc.drop }).filter((h) => PIC_ID.test(h)).map((h) => `mlp:${m}:${h}`));
    await wipe((await listOrders(env, m)).slice(0, 500).map((o) => `mlo:${m}:${o.id}`));
    await wipe(["mlq:" + m, "mln:" + m]);
    await env.SESSIONS.delete("ml:" + m);
    BOOKS.delete(m);
  }
  await env.SESSIONS.delete("mla:" + uid);
  MOVED.delete(uid);
  return !!doc;
}

/** 連結貼到 LINE 的時候，預覽卡片要顯示的字和圖（店名、商品名、售價）。這家店不能看就回 null */
export async function mallCard(env, m, p) {
  const { doc, live } = await mallOf(env, m);
  if (!doc || !live) return null;
  const it = p ? doc.pub.items.find((x) => x.id === p) : null, s = doc.pub.store;
  const img = it && it.img ? (it.img.startsWith("pic:") ? `/shop/mall/pic?m=${m}&h=${it.img.slice(4)}` : it.img) : doc.pub.cover ? `/shop/mall/pic?m=${m}&h=${doc.pub.cover.slice(4)}` : "";
  return { shop: s.name, title: it ? `${it.name}｜${s.name}` : s.name, text: it ? `NT$${it.price.toLocaleString("en-US")}　點開就能下單` : s.intro || `${doc.pub.items.length} 款商品，點開就能下單`, img };
}

/* ------------------------------------------------------------------ 入口 */

/** 這幾個網址歸這裡管；其他的回 null */
export async function handleMallApi(request, env, ctx, deps = {}) {
  const url = new URL(request.url), p = url.pathname, get = request.method === "GET", post = request.method === "POST";
  if (p !== "/shop/mall" && !p.startsWith("/shop/mall/")) return null;
  try {
    if (p === "/shop/mall" && get) return await view(env, url.searchParams.get("m") || "");
    if (p === "/shop/mall/pic" && get) return await pic(env, url);
    if (p === "/shop/mall/orders" && get) {
      const uid = await verifyToken(env, url.searchParams.get("t"));
      return uid ? await orders(env, ctx, deps, url, uid) : J(LOGIN, 401);
    }
    if (!post || (p !== "/shop/mall" && p !== "/shop/mall/order")) return J({ ok: false, error: "找不到這個網址" }, 404);
    const max = p === "/shop/mall" ? LIMITS.publish : LIMITS.order;
    let b = null;
    try { const raw = await request.text(); if (raw.length > max) return J({ ok: false, error: "送來的資料太大了" }, 413); b = JSON.parse(raw); } catch (e) { b = null; }
    if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
    if (p === "/shop/mall/order") return await order(request, env, ctx, deps, b);
    const uid = await verifyToken(env, b.t);
    return uid ? await publish(env, ctx, deps, b, uid) : J(LOGIN, 401);
  } catch (e) {
    if (!(e instanceof Down)) throw e;
    // 資料庫暫時讀不到。下單回 500（＝不確定：app 留著同一個送出代號，再按一次不會變兩張）；其他的回 503，請他等一下
    return p === "/shop/mall/order" ? RETRY() : J({ ok: false, busy: true, error: "系統忙線中，等幾秒再試一次" }, 503);
  }
}
