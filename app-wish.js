// ZOARÉ app 的伺服器端 — 許願：客人說想要什麼商品（代購、批發），老闆在後台看、回覆
//
//   POST /shop/wish            送出一個許願（要登入）
//   POST /shop/wish/drop       客人把自己的許願拿掉
//   GET  /shop/wish/pic        許願附的照片（只有本人看得到）
//   POST /admin/api/wish       老闆回覆：在找了／找到了／上架了／找不到，加一句話；找到、上架、找不到會用 LINE 告訴客人
//   GET  /admin/api/wishpic    同一張照片（只有老闆）
//
//   客人自己的清單跟會員、訂單一起從 /shop/app 拿（wishesOf）；老闆的清單跟後台的資料一起拿（wishList）。
//
// 怎麼存：
//   ws:<LINE 代號>            一位客人一筆，裡面是他最近的許願（最多 30 個）。上面貼一張小標籤：還有幾個沒回、最新的是什麼時候
//   wsp:<LINE 代號>:<編號>     許願附的照片（180 天後自己消失；客人拿掉許願時一起刪）
//   wsx                       目錄：哪幾位客人有許願。老闆打開後台只讀這一筆＋有許願的那幾位，不用每次把整個資料庫翻一遍；
//                             大家都在改這一筆，資料庫同一個名字一秒只能寫一次：被擋下來就重讀再寫（試三次）；
//                             每 6 小時照標籤重新對一次，萬一還是少記一位，最慢 6 小時也會補回來
//   wsn                       一小時內通知過老闆了（新許願最多一小時傳一次 LINE，不洗版）
//
// 上限：一個人一天 5 個、同時最多 10 個還沒回的；字數、連結、照片大小都有上限。要登入才能許願，所以認得出是誰。
// 許願一定要先說「大概想批幾個」和「預計什麼時候訂」（老闆 12/24）：沒填不收，老闆才評估得了值不值得找。

import { getMany } from "./kv-read.js";
import { SHOP_BASE, verifyToken, pushTo } from "./shop.js";
import { clean, int, goodPic, picBytes } from "./app-mall.js";

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = { ok: false, login: true, error: "登入過期了，請重新用 LINE 登入" };
const HOUR = 3600e3, DAY = 86400e3;

export const WISH_LIMITS = { text: 200, link: 1500, linkRaw: 2000, qty: 9999, reply: 200, perDay: 5, open: 10, kept: 30, pic: 170000, body: 260000, people: 60, recent: 20, rows: 400 };
/** 三區跟 LINE 選單、app 一樣；from＝代購想從哪一國買 */
export const WISH_ZONES = { jp: "IP批發", women: "女裝批發", daigou: "各國代購" };
export const WISH_FROM = { jp: "日本", kr: "韓國", other: "其他國家" };
/** 預計什麼時候訂 */
export const WISH_WHEN = { now: "找到就訂", week: "一週內", month: "這個月內", later: "下個月以後", unsure: "還不確定" };
/** new 剛送出｜look 在找了｜found 找到了｜listed 上架了｜none 找不到。前兩種算「還沒回」 */
export const WISH_STATES = ["new", "look", "found", "listed", "none"];
const OPEN = ["new", "look"];
const WISH_ID = /^W[A-Z2-9]{7}$/, RID = /^[a-z0-9]{8,24}$/, UID = /^U[0-9a-f]{32}$/, PID = /^[A-Za-z0-9_-]{1,40}$/;
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const dayTW = (t = Date.now()) => new Date(t + 8 * HOUR).toISOString().slice(0, 10);
const newId = () => { const a = crypto.getRandomValues(new Uint8Array(7)); let s = "W"; for (const b of a) s += CODE[b % 32]; return s; };
const readJson = async (env, key) => { try { const v = JSON.parse((await env.SESSIONS.get(key)) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } };

/** 網域要像網域：中間有點、最後一段是英文字（或 xn-- 開頭的中文網域）。「5」「localhost」「192.168.1.1」都不算 */
const HOST = /^[^.\s]+(\.[^.\s]+)*\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i;
const linkText = (x) => clean(x, 1e6).replace(/\s+/g, "");
const asUrl = (s) => new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
/**
 * 客人貼的連結：只收 http、https 的網址。沒填回 ""；不對、太長回 null。
 * 長度看兩個：貼上來的最多 linkRaw 個字，整理成標準寫法之後（中文會變成 %E5… 一個字九個字元）最多 link 個字。
 * 蝦皮、淘寶那種帶中文品名的網址很長，所以放寬到這麼多；app（data/wishrules.js）用的是同一套，app 放行的這裡一定收。
 */
export function linkOf(x) {
  const s = linkText(x);
  if (!s) return "";
  if (s.length > WISH_LIMITS.linkRaw) return null;
  let u;
  try { u = asUrl(s); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !HOST.test(u.hostname)) return null;
  return u.href.length > WISH_LIMITS.link ? null : u.href;
}
/** 這個連結是「太長」才不收的嗎（跟「看起來不對」分開講，客人才知道要怎麼改） */
export function linkLong(x) {
  const s = linkText(x);
  if (s.length > WISH_LIMITS.linkRaw) return true;
  try { return asUrl(s).href.length > WISH_LIMITS.link; } catch (e) { return false; }
}
export const LINK_BAD = "連結看起來不對，請貼完整的網址（或先不填）", LINK_LONG = "連結太長了，請貼短一點的網址（或先不填）";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 寫一筆。資料庫同一個名字一秒只能寫一次：被擋下來就等一秒多再寫一次 */
async function put(env, deps, key, val, opt) {
  try { await env.SESSIONS.put(key, val, opt); }
  catch (e) { await sleep(((deps && deps.gap) ?? 1100) + 50); await env.SESSIONS.put(key, val, opt); }
}
const STORE_BUSY = () => J({ ok: false, busy: true, error: "現在存不進去，等幾秒再試一次" }, 503);

/* ------------------------------------------------------------------ 讀、寫一位客人的許願 */

const blank = (uid) => ({ v: 1, uid, name: "", list: [], day: "", n: 0 });
/** 存起來的一筆 → 對過格式的（壞掉的列拿掉） */
function tidy(rec, uid) {
  const r = rec && typeof rec === "object" ? rec : {}, out = blank(uid);
  out.name = clean(r.name, 40); out.day = typeof r.day === "string" ? r.day.slice(0, 10) : ""; out.n = int(r.n, 0, 999) || 0;
  out.list = (Array.isArray(r.list) ? r.list : []).filter((w) => w && WISH_ID.test(w.id) && WISH_STATES.includes(w.st) && typeof w.text === "string" && Number.isFinite(w.at)).slice(0, WISH_LIMITS.kept);
  return out;
}
const loadRec = async (env, uid) => tidy(await readJson(env, "ws:" + uid), uid);
const openOf = (rec) => rec.list.filter((w) => OPEN.includes(w.st)).length;
const lastOf = (rec) => rec.list.reduce((t, w) => Math.max(t, w.at, w.rat || 0), 0);

/**
 * 存這位客人的許願，並把目錄上他那一列改成最新的。存不進去會丟錯誤（呼叫的人回「等幾秒再試」）。
 * ctx 有給（客人那邊）：目錄晚一點改，客人不用等；沒給（老闆回覆）：改完才回。
 */
async function saveRec(env, deps, rec, ctx) {
  const row = [rec.uid, openOf(rec), lastOf(rec)], key = "ws:" + rec.uid;
  if (rec.list.length) await put(env, deps, key, JSON.stringify(rec), { metadata: { n: row[1], at: row[2] } });
  // 許願都拿掉了：今天送過幾個還是要記著（不然「送出→拿掉→再送」可以一直送，一天 5 個的上限就沒用了）。這一筆兩天後自己消失
  else if (rec.day === dayTW() && rec.n > 0) await put(env, deps, key, JSON.stringify(rec), { expirationTtl: 2 * 86400, metadata: { n: 0, at: 0, e: 1 } });
  else await env.SESSIONS.delete(key);
  const job = touchIndex(env, deps, rec, row);
  if (ctx) ctx.waitUntil(job); else await job;
}
/** 目錄（wsx）上這位客人的那一列。寫不進去（別人同一秒剛寫過）就重讀再寫，試三次；還是不行就算了，重建的時候會補回來。不會丟錯誤 */
async function touchIndex(env, deps, rec, row) {
  for (let i = 0; i < 3; i++) {
    try {
      const idx = await readJson(env, "wsx");
      if (!idx || !Array.isArray(idx.rows)) return;                      // 還沒有目錄：老闆下次打開後台時會照標籤建一份
      const rows = idx.rows.filter((r) => Array.isArray(r) && r[0] !== rec.uid);
      if (rec.list.length) rows.unshift(row);
      await env.SESSIONS.put("wsx", JSON.stringify({ at: idx.at, rows: trimRows(rows) }));
      return;
    } catch (e) { await sleep(((deps && deps.gap) ?? 1100) + 50); }
  }
}
/** 目錄太長：先丟都回完的、最舊的 */
const trimRows = (rows) => (rows.length <= WISH_LIMITS.rows ? rows : [...rows].sort((a, b) => (b[1] > 0) - (a[1] > 0) || b[2] - a[2]).slice(0, WISH_LIMITS.rows));

/** 給客人自己看的一列（回覆是老闆寫給他的） */
const pub = (w) => ({ id: w.id, at: w.at, zone: w.zone, from: w.from || "", text: w.text, link: w.link || "", qty: w.qty || 0, when: w.when || "", pic: w.pic ? 1 : 0, st: w.st, reply: w.reply || "", rat: w.rat || 0, pid: w.pid || "" });
/** 這位客人的許願，新的在前面（/shop/app 用） */
export async function wishesOf(env, uid) {
  if (!env.SESSIONS) return [];
  return (await loadRec(env, uid)).list.map(pub);
}

/* ------------------------------------------------------------------ 客人：送出、拿掉、看照片 */

async function add(request, env, ctx, deps, b, uid) {
  const zone = Object.keys(WISH_ZONES).includes(b.zone) ? b.zone : "";
  if (!zone) return J({ ok: false, error: "請選要許願哪一區的商品" }, 400);
  const from = zone === "daigou" && Object.keys(WISH_FROM).includes(b.from) ? b.from : "";
  const text = (typeof b.text === "string" ? clean(b.text, WISH_LIMITS.text + 1) : "").replace(/\n{2,}/g, "\n");
  if (text.replace(/\s/g, "").length < 2) return J({ ok: false, error: "請寫想要的商品（品名、角色、款式都可以）" }, 400);
  if (text.length > WISH_LIMITS.text) return J({ ok: false, error: `最多 ${WISH_LIMITS.text} 個字` }, 400);
  const link = linkOf(b.link);
  if (link === null) return J({ ok: false, error: linkLong(b.link) ? LINK_LONG : LINK_BAD }, 400);
  const qty = int(b.qty, 1, WISH_LIMITS.qty);
  if (qty === null) return J({ ok: false, error: zone === "daigou" ? "請填大概想買幾個" : "請填大概想批幾個" }, 400);
  const when = Object.keys(WISH_WHEN).includes(b.when) ? b.when : "";
  if (!when) return J({ ok: false, error: "請選預計什麼時候訂" }, 400);
  const pic = typeof b.pic === "string" && b.pic ? b.pic : "";
  if (pic && !goodPic(pic, WISH_LIMITS.pic)) return J({ ok: false, error: "這張照片放不上來，換一張或先不放" }, 400);
  const rid = typeof b.rid === "string" && RID.test(b.rid) ? b.rid : "";

  const rec = await loadRec(env, uid), now = Date.now(), today = dayTW(now);
  const again = rid && rec.list.find((w) => w.rid === rid);                              // 同一次送出重送（網路斷了又按一次）：不會變成兩個
  if (again) return J({ ok: true, wish: pub(again), wishes: rec.list.map(pub) });
  if (openOf(rec) >= WISH_LIMITS.open) return J({ ok: false, full: true, error: `你有 ${WISH_LIMITS.open} 個許願還在等回覆，等我們回覆、或先拿掉幾個再許願` }, 429);
  const used = rec.day === today ? rec.n : 0;
  if (used >= WISH_LIMITS.perDay) return J({ ok: false, full: true, error: `一天最多許願 ${WISH_LIMITS.perDay} 個，明天再來` }, 429);

  const w = { id: newId(), at: now, zone, from, text, link, qty, when, pic: pic ? 1 : 0, st: "new", reply: "", rat: 0, pid: "", ...(rid ? { rid } : {}) };
  while (rec.list.some((x) => x.id === w.id)) w.id = newId();
  if (!rec.name) { let name = ""; try { name = (await env.SESSIONS.get("wn:" + uid)) || (deps.displayName ? await deps.displayName(env, uid) : "") || ""; } catch (e) { name = ""; } rec.name = clean(name === "老闆" ? "" : name, 40); }
  // 放不下的時候先丟回覆過的、最舊的；還沒回的不會被擠掉
  const keep = [w, ...rec.list].sort((a, c) => OPEN.includes(c.st) - OPEN.includes(a.st) || c.at - a.at).slice(0, WISH_LIMITS.kept).sort((a, c) => c.at - a.at);
  Object.assign(rec, { list: keep, day: today, n: used + 1 });
  try {
    if (pic) await put(env, deps, `wsp:${uid}:${w.id}`, pic, { expirationTtl: 180 * 86400 });
    await saveRec(env, deps, rec, ctx);
  } catch (e) {            // 存不進去（額度用完、資料庫暫時壞掉）：照片不留，請他等一下再送（同一次送出重送不會變兩個）
    console.log("wish put", String(e).slice(0, 200));
    if (pic) ctx.waitUntil(env.SESSIONS.delete(`wsp:${uid}:${w.id}`).catch(() => {}));
    return STORE_BUSY();
  }
  ctx.waitUntil(tellOwner(env, deps, rec, w).catch((e) => console.log("wish notify", String(e).slice(0, 200))));
  return J({ ok: true, wish: pub(w), wishes: rec.list.map(pub) });
}

let telling = false;
/** 有新的許願：LINE 告訴老闆，一小時最多一次。同一瞬間進來兩個許願，這台機器只會有一個走到通知（telling） */
async function tellOwner(env, deps, rec, w) {
  if (telling) return false;
  telling = true;
  let owner = "";
  try {
    if (await env.SESSIONS.get("wsn")) return false;
    owner = await env.SESSIONS.get("owner");
    if (!owner) return false;
    await env.SESSIONS.put("wsn", String(Date.now()), { expirationTtl: 3600 });
  } finally { telling = false; }
  const where = WISH_ZONES[w.zone] + (w.from ? `・${WISH_FROM[w.from]}` : "");
  return pushTo(deps, env, owner, `💡 ${rec.name || "客人"}在 app 許願（${where}）\n「${w.text.slice(0, 80)}」\n大概 ${w.qty} 個・${WISH_WHEN[w.when]}${w.link ? "\n有附連結" : ""}${w.pic ? "\n有附照片" : ""}\n\n打開 QBI bot 的後台 →「許願」回覆他。\n（一小時內再有新的許願不會重複通知）`);
}

async function drop(env, ctx, deps, b, uid) {
  const id = typeof b.id === "string" ? b.id : "";
  if (!WISH_ID.test(id)) return J({ ok: false, error: "找不到這個許願" }, 404);
  const rec = await loadRec(env, uid), w = rec.list.find((x) => x.id === id);
  if (!w) return J({ ok: true, wishes: rec.list.map(pub) });                                // 已經不在了：照他要的結果回
  rec.list = rec.list.filter((x) => x.id !== id);
  try { await saveRec(env, deps, rec, ctx); } catch (e) { console.log("wish drop", String(e).slice(0, 200)); return STORE_BUSY(); }
  if (w.pic) await env.SESSIONS.delete(`wsp:${uid}:${id}`).catch(() => {});
  return J({ ok: true, wishes: rec.list.map(pub) });
}

async function picOf(env, uid, id) {
  const v = typeof uid === "string" && typeof id === "string" && UID.test(uid) && WISH_ID.test(id) ? await env.SESSIONS.get(`wsp:${uid}:${id}`) : null, hit = picBytes(v);
  if (!hit) return new Response("找不到這張照片", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(hit.bin, { headers: { "content-type": hit.type, "cache-control": "private, max-age=604800", "x-content-type-options": "nosniff" } });
}

/** /shop/wish…：歸這裡管的回 Response，其他的回 null */
export async function handleWishApi(request, env, ctx, deps = {}) {
  const url = new URL(request.url), p = url.pathname;
  if (p !== "/shop/wish" && !p.startsWith("/shop/wish/")) return null;
  if (p === "/shop/wish/pic" && request.method === "GET") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    return uid ? picOf(env, uid, url.searchParams.get("id") || "") : J(LOGIN, 401);
  }
  if (request.method !== "POST" || (p !== "/shop/wish" && p !== "/shop/wish/drop")) return J({ ok: false, error: "找不到這個網址" }, 404);
  let b = null;
  try { const raw = await request.text(); if (raw.length > WISH_LIMITS.body) return J({ ok: false, error: "送來的資料太大了" }, 413); b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
  const uid = await verifyToken(env, b.t);
  if (!uid) return J(LOGIN, 401);
  return p === "/shop/wish" ? add(request, env, ctx, deps, b, uid) : drop(env, ctx, deps, b, uid);
}

/* ------------------------------------------------------------------ 老闆：清單、回覆 */

/** 照每一筆上面的標籤重建目錄（每 6 小時一次） */
async function rebuild(env, now) {
  const rows = [];
  let cursor;
  for (let page = 0; page < 5; page++) {
    const r = await env.SESSIONS.list({ prefix: "ws:", ...(cursor ? { cursor } : {}) });
    for (const k of r.keys || []) {
      const uid = k.name.slice(3), m = k.metadata;
      if (!UID.test(uid) || (m && m.e)) continue;                      // e＝許願都拿掉了，只是留著記今天送過幾個
      rows.push([uid, m && Number.isFinite(m.n) ? m.n : 1, m && Number.isFinite(m.at) ? m.at : now]);      // 沒標籤的當成有沒回的，讀了就知道
    }
    if (r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  const idx = { at: now, rows: trimRows(rows) };
  await env.SESSIONS.put("wsx", JSON.stringify(idx)).catch(() => {});      // 寫不進去（剛好有人同一秒在寫）也沒關係：這次照剛列出來的給，下次再建
  return idx;
}

/** 後台看的清單：還沒回的在前面（新的先），回過的接在後面。每一列帶客人的 LINE 名字和代號 */
export async function wishList(env, now = Date.now()) {
  if (!env.SESSIONS) return [];
  let idx = await readJson(env, "wsx");
  if (!idx || !Array.isArray(idx.rows) || !(now - idx.at < 6 * HOUR)) idx = await rebuild(env, now);
  const rows = idx.rows.filter((r) => Array.isArray(r) && UID.test(r[0])).sort((a, b) => b[2] - a[2]);
  const uids = [...rows.filter((r) => r[1] > 0).slice(0, WISH_LIMITS.people), ...rows.filter((r) => !(r[1] > 0)).slice(0, WISH_LIMITS.recent)].map((r) => r[0]);
  if (!uids.length) return [];
  const got = await getMany(env, uids.map((u) => "ws:" + u)), out = [];
  for (const uid of uids) {
    let rec = null;
    try { rec = tidy(JSON.parse(got.get("ws:" + uid) || "null"), uid); } catch (e) { rec = null; }
    if (!rec) continue;
    for (const w of rec.list) out.push({ ...pub(w), uid, name: rec.name || "客人" });
  }
  const open = (w) => OPEN.includes(w.st);
  return out.sort((a, b) => open(b) - open(a) || (open(a) ? b.at - a.at : (b.rat || b.at) - (a.rat || a.at))).slice(0, 160);
}

const SAY = {
  found: (w, reply) => `🎁 你許願的「${w.text.slice(0, 40)}」找到了！${reply ? `\n${reply}` : ""}`,
  listed: (w, reply) => `🎁 你許願的「${w.text.slice(0, 40)}」上架了！${reply ? `\n${reply}` : ""}`,
  none: (w, reply) => `你許願的「${w.text.slice(0, 40)}」這次找不到 🙏${reply ? `\n${reply}` : ""}`,
};

async function reply(env, deps, b) {
  const uid = typeof b.uid === "string" ? b.uid : "", id = typeof b.id === "string" ? b.id : "";
  if (!UID.test(uid) || !WISH_ID.test(id)) return J({ ok: false, error: "找不到這個許願" }, 404);
  const st = WISH_STATES.includes(b.st) && b.st !== "new" ? b.st : "";
  if (!st) return J({ ok: false, error: "請選一個結果：在找了、找到了、上架了、找不到" }, 400);
  const text = clean(b.reply, WISH_LIMITS.reply + 1);
  if (text.length > WISH_LIMITS.reply) return J({ ok: false, error: `回覆最多 ${WISH_LIMITS.reply} 個字` }, 400);
  const pid = b.pid == null || b.pid === "" ? "" : PID.test(String(b.pid)) ? String(b.pid) : null;
  if (pid === null) return J({ ok: false, error: "商品代號看起來不對" }, 400);
  if (st === "listed" && !pid) return J({ ok: false, error: "上架了要填是哪一個商品，客人才點得到" }, 400);
  const rec = await loadRec(env, uid), w = rec.list.find((x) => x.id === id);
  if (!w) return J({ ok: false, stale: true, error: "這個許願不在了，客人可能自己拿掉了" }, 409);
  if (b.was && b.was !== `${w.st}|${w.rat || 0}`) return J({ ok: false, stale: true, error: "這個許願剛剛有變動，先看一下最新的再回" }, 409);
  Object.assign(w, { st, reply: text, rat: Date.now(), pid: st === "none" ? "" : pid || "" });
  try { await saveRec(env, deps, rec); } catch (e) { console.log("wish reply", String(e).slice(0, 200)); return STORE_BUSY(); }
  let sent = false;
  if (SAY[st] && b.notify !== false) {
    const base = (deps && deps.base) || SHOP_BASE;
    sent = await pushTo(deps, env, uid, `${SAY[st](w, text)}\n\n${w.pid ? `直接看商品：${base}/app/?p=${encodeURIComponent(w.pid)}` : `打開 app 看：${base}/app/?go=wish`}`);
  }
  return J({ ok: true, sent, wish: { ...pub(w), uid, name: rec.name || "客人" } });
}

/** /admin/api/wish…（admin.js 已經確認過是老闆才會進來） */
export async function wishAdmin(request, env, deps, url) {
  if (url.pathname === "/admin/api/wishpic" && request.method === "GET") return picOf(env, url.searchParams.get("u") || "", url.searchParams.get("id") || "");
  if (url.pathname !== "/admin/api/wish" || request.method !== "POST") return new Response("Not found", { status: 404 });
  let b = null;
  try { b = await request.json(); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
  return reply(env, deps, b);
}
