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
//   ws:<LINE 代號>            客人寫的那一半：他最近的許願（最多 30 個）、最後一次改是什麼時候（at）。上面貼一張小標籤：每個許願的編號、最新的是什麼時候
//   wsr:<LINE 代號>:<編號>     老闆寫的那一半，一個許願一筆：回了什麼（在找了／找到了／上架了／找不到、那句話、哪個商品）。標籤：結果、什麼時候回的
//                             兩邊各寫各的，老闆的每個回覆也各寫各的。放在同一筆的話，後寫的會把先寫的蓋掉：
//                             老闆回覆的同時客人剛好許願、或老闆一口氣回同一位客人兩個（第二次讀到的可能是一分鐘前的舊資料，前一個回覆就不見了）。
//   wsp:<LINE 代號>:<編號>     許願附的照片（180 天後自己消失；客人拿掉許願、或舊的許願被擠掉時，照片和回覆一起刪）
//   wsx                       目錄：哪幾位客人有許願。老闆打開後台只讀這一筆＋有許願的那幾位，不用每次把整個資料庫翻一遍；
//                             大家都在改這一筆，資料庫同一個名字一秒只能寫一次：被擋下來就重讀再寫（試三次）；
//                             每 1 小時照標籤重新對一次，萬一還是少記一位，最慢 1 小時也會補回來
//   wsn                       一小時內通知過老闆了（新許願最多一小時傳一次 LINE，不洗版）
//
// 上限：一個人一天 5 個、同時最多 10 個還沒回的；字數、連結、照片大小都有上限。要登入才能許願，所以認得出是誰。
// 許願一定要先說「大概想批幾個」和「預計什麼時候訂」（老闆 12/24）：沒填不收，老闆才評估得了值不值得找。
// 資料庫暫時讀不到 ≠ 沒有許願：讀不到一律回「等幾秒再試」。以前讀不到會被當成「這位客人沒有許願」，再送一個就把舊的全部蓋掉。
// 讀到舊的也一樣：資料庫別的機房最慢一分鐘才看得到剛改的。app 送出、拿掉時會說「我手上的是哪一版」（seen），
// 這裡讀到的比他手上的還舊，就先不寫、請他等幾秒再按——照舊的存下去，會把他剛剛許的那個蓋掉。

import { getMany } from "./kv-read.js";
import { SHOP_BASE, verifyToken, pushTo } from "./shop.js";
import { clean, int, goodPic, picBytes } from "./app-mall.js";
import { isUid, isLine, whoNow } from "./who-id.js";

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = { ok: false, login: true, error: "登入過期了，請重新登入" };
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
const WISH_ID = /^W[A-Z2-9]{7}$/, RID = /^[a-z0-9]{8,24}$/, PID = /^[A-Za-z0-9_-]{1,40}$/;
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** 目錄多久照標籤重新對一次 */
const REBUILD = HOUR;
/** 剛改完多久之內，別的機房讀到的可能還是舊的（資料庫說最慢一分鐘左右，抓兩倍） */
const LAG = 120e3;

const dayTW = (t = Date.now()) => new Date(t + 8 * HOUR).toISOString().slice(0, 10);
const spell = (a) => { let s = "W"; for (let i = 0; i < 7; i++) s += CODE[a[i] % 32]; return s; };
const newId = () => spell(crypto.getRandomValues(new Uint8Array(7)));
/** 許願的編號照「誰＋這一次送出的代號」算：同一次送出重送，就算資料庫還沒看到第一次，算出來的還是同一個編號（老闆已經回過的話，回覆照樣對得上） */
const idFor = async (uid, rid) => (rid ? spell(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wish|${uid}|${rid}`)))) : newId());
/** 資料庫暫時讀不到。丟這個出去，最外面統一回「等幾秒再試」——不能當成「沒有資料」繼續做 */
class Down extends Error {}
const kvGet = async (env, key) => { try { return await env.SESSIONS.get(key); } catch (e) { console.log("wish read", String(e).slice(0, 160)); throw new Down("read"); } };
const parse = (raw) => { try { const v = JSON.parse(raw || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } };
const readJson = async (env, key) => parse(await kvGet(env, key));
/** 截短放進通知裡：不會把一個表情符號切成一半（切一半 LINE 可能整則訊息不收）；換行變空白（客人寫的字留在「」裡面那一行，不會看起來像通知的另一段） */
const cut = (s, n) => String(s).replace(/\s+/g, " ").slice(0, n).replace(/[\ud800-\udbff]$/, "");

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
const READ_BUSY = () => J({ ok: false, busy: true, error: "系統忙線中，等幾秒再試一次" }, 503);

/* ------------------------------------------------------------------ 讀、寫一位客人的許願 */

const blank = (uid) => ({ v: 2, uid, name: "", list: [], day: "", n: 0, at: 0 });
/** 客人寫的那一筆 → 對過格式的（壞掉的列拿掉） */
function tidy(rec, uid) {
  const r = rec && typeof rec === "object" ? rec : {}, out = blank(uid);
  out.name = clean(r.name, 40); out.day = typeof r.day === "string" ? r.day.slice(0, 10) : ""; out.n = int(r.n, 0, 999) || 0; out.at = Number.isFinite(r.at) && r.at > 0 ? r.at : 0;
  out.list = (Array.isArray(r.list) ? r.list : []).filter((w) => w && WISH_ID.test(w.id) && typeof w.text === "string" && Number.isFinite(w.at)).slice(0, WISH_LIMITS.kept);
  return out;
}
const ansKey = (uid, id) => `wsr:${uid}:${id}`;
/** 老闆回的那一筆 → { st, reply, rat, pid }；沒有、壞掉的是 null（＝還沒回） */
function tidyAnswer(raw) {
  const x = parse(raw);
  if (!x || !WISH_STATES.includes(x.st) || x.st === "new") return null;
  return { st: x.st, reply: clean(x.reply, WISH_LIMITS.reply), rat: Number.isFinite(x.rat) ? x.rat : 0, pid: typeof x.pid === "string" && PID.test(x.pid) ? x.pid : "" };
}
/** 一個許願現在的樣子：客人寫的那一半 ＋ 老闆回的那一半（還沒回過就是「剛送出」） */
const full = (w, rep) => { const a = rep[w.id]; return { ...w, st: a ? a.st : "new", reply: a ? a.reply : "", rat: a ? a.rat : 0, pid: a ? a.pid : "" }; };
/** 好幾位客人的每一個許願，老闆回了什麼。回傳：代號 → { 許願編號: 回覆 }。整批一起讀 */
async function answersOf(env, recs) {
  const keys = recs.flatMap((r) => r.list.map((w) => ansKey(r.uid, w.id))), out = new Map(recs.map((r) => [r.uid, {}]));
  if (!keys.length) return out;
  let got;
  try { got = await getMany(env, keys); } catch (e) { console.log("wish read", String(e).slice(0, 160)); throw new Down("read"); }
  for (const r of recs) for (const w of r.list) { const a = tidyAnswer(got.get(ansKey(r.uid, w.id))); if (a) out.get(r.uid)[w.id] = a; }
  return out;
}
/**
 * 讀一位客人的：rec＝客人寫的，rep＝老闆回的，list＝合起來的樣子（新的在前面）。
 * 資料庫讀不到會丟 Down：不能當成「他沒有許願」，不然接下來一存就把舊的蓋掉了。
 */
async function load(env, uid) {
  const rec = tidy(parse(await kvGet(env, "ws:" + uid)), uid), rep = (await answersOf(env, [rec])).get(uid);
  return { rec, rep, list: rec.list.map((w) => full(w, rep)) };
}
/** 他手上的（seen）比這裡讀到的新：剛剛才改過，這個機房還沒看到。照這份舊的存下去會蓋掉他剛剛那個，先不寫 */
const behind = (rec, seen, now = Date.now()) => Number.isFinite(seen) && seen > rec.at && seen < now + LAG && now - seen < LAG;
const LAGGING = () => J({ ok: false, busy: true, error: "剛剛那個還在存，等幾秒再按一次" }, 503);
const openOf = (list) => list.filter((w) => OPEN.includes(w.st)).length;
const lastOf = (list) => list.reduce((t, w) => Math.max(t, w.at, w.rat || 0), 0);
/** 目錄上這位客人的那一列；沒有許願就沒有這一列（null） */
const rowOf = (uid, list) => (list.length ? [uid, openOf(list), lastOf(list)] : null);

/**
 * 客人那一半存起來（只有客人送出、拿掉許願的時候會寫），並把目錄上他那一列改成最新的。存不進去會丟錯誤（呼叫的人回「等幾秒再試」）。
 * 目錄晚一點改，客人不用等。
 */
async function saveMine(env, deps, rec, rep, ctx, gone) {
  const key = "ws:" + rec.uid;
  rec.at = Math.max(Date.now(), rec.at + 1);                             // 這一版是什麼時候寫的：app 記著，下次送出時帶回來（behind）
  if (rec.list.length) await put(env, deps, key, JSON.stringify(rec), { metadata: { ids: rec.list.map((w) => w.id).join(","), at: rec.list.reduce((t, w) => Math.max(t, w.at), 0) } });
  // 許願都拿掉了：這一筆還要留一下，兩天後自己消失。今天送過幾個要記著（不然「送出→拿掉→再送」可以一直送，一天 5 個的上限就沒用了），
  // 也要認得出「讀到的是拿掉之前的」。e＝空的，重建目錄的時候不算
  else await put(env, deps, key, JSON.stringify(rec), { expirationTtl: 2 * 86400, metadata: { ids: "", at: 0, e: 1 } });
  ctx.waitUntil(touchIndex(env, deps, rec.uid, rowOf(rec.uid, rec.list.map((w) => full(w, rep))), gone));
}
/** 許願不在了（客人拿掉、或太舊被擠掉）：附的照片、老闆的回覆一起刪 */
const forget = (env, uid, w) => Promise.all([...(w.pic ? [`wsp:${uid}:${w.id}`] : []), ansKey(uid, w.id)].map((k) => env.SESSIONS.delete(k).catch(() => {})));
/** 目錄（wsx）上這位客人的那一列。寫不進去（別人同一秒剛寫過）、讀不到就等一下重來，試三次；還是不行就算了，重建的時候會補回來。不會丟錯誤。gone＝跟他合在一起、不見了的那個帳號，那一列順便拿掉 */
async function touchIndex(env, deps, uid, row, gone) {
  for (let i = 0; i < 3; i++) {
    try {
      const idx = await readJson(env, "wsx");
      if (!idx || !Array.isArray(idx.rows)) return;                      // 還沒有目錄：老闆下次打開後台時會照標籤建一份
      const rows = idx.rows.filter((r) => Array.isArray(r) && r[0] !== uid && r[0] !== gone);
      if (row) rows.unshift(row); else if (rows.length === idx.rows.length) return;      // 本來就沒有他：不用寫
      await env.SESSIONS.put("wsx", JSON.stringify({ at: idx.at, rows: trimRows(rows) }));
      return;
    } catch (e) { await sleep(((deps && deps.gap) ?? 1100) + 50); }
  }
}
/** 目錄太長：先丟都回完的、最舊的 */
const trimRows = (rows) => (rows.length <= WISH_LIMITS.rows ? rows : [...rows].sort((a, b) => (b[1] > 0) - (a[1] > 0) || b[2] - a[2]).slice(0, WISH_LIMITS.rows));

/** 給客人自己看的一列（回覆是老闆寫給他的） */
const pub = (w) => ({ id: w.id, at: w.at, zone: w.zone, from: w.from || "", text: w.text, link: w.link || "", qty: w.qty || 0, when: w.when || "", pic: w.pic ? 1 : 0, st: w.st, reply: w.reply || "", rat: w.rat || 0, pid: w.pid || "" });
/** 這位客人的許願，新的在前面；ver＝這一份是什麼時候寫的（/shop/app 用）。資料庫讀不到會丟錯誤：呼叫的人不要當成「沒有許願」 */
export async function wishState(env, uid) {
  if (!env.SESSIONS) return { list: [], ver: 0 };
  const { rec, list } = await load(env, uid);
  return { list: list.map(pub), ver: rec.at };
}
export const wishesOf = async (env, uid) => (await wishState(env, uid)).list;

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

  const { rec, rep, list } = await load(env, uid), now = Date.now(), today = dayTW(now);
  const again = rid && list.find((w) => w.rid === rid);                                  // 同一次送出重送（網路斷了又按一次）：不會變成兩個
  if (again) return J({ ok: true, wish: pub(again), wishes: list.map(pub), ver: rec.at });
  if (behind(rec, b.seen, now)) return LAGGING();
  if (openOf(list) >= WISH_LIMITS.open) return J({ ok: false, full: true, error: `你有 ${WISH_LIMITS.open} 個許願還在等回覆，等我們回覆、或先拿掉幾個再許願` }, 429);
  const used = rec.day === today ? rec.n : 0;
  if (used >= WISH_LIMITS.perDay) return J({ ok: false, full: true, error: `一天最多許願 ${WISH_LIMITS.perDay} 個，明天再來` }, 429);

  const w = { id: await idFor(uid, rid), at: now, zone, from, text, link, qty, when, pic: pic ? 1 : 0, ...(rid ? { rid } : {}) };
  while (rec.list.some((x) => x.id === w.id)) w.id = newId();
  if (!rec.name) { let name = ""; try { name = (isLine(uid) && (await env.SESSIONS.get("wn:" + uid))) || (deps.displayName ? await deps.displayName(env, uid) : "") || ""; } catch (e) { name = ""; } rec.name = clean(name === "老闆" ? "" : name, 40); }
  // 放不下的時候先丟回覆過的、最舊的；還沒回的不會被擠掉
  const all = [w, ...rec.list], open = (x) => OPEN.includes(full(x, rep).st);
  const keep = [...all].sort((a, c) => open(c) - open(a) || c.at - a.at).slice(0, WISH_LIMITS.kept).sort((a, c) => c.at - a.at);
  const out = all.filter((x) => !keep.includes(x));
  Object.assign(rec, { list: keep, day: today, n: used + 1 });
  try {
    if (pic) await put(env, deps, `wsp:${uid}:${w.id}`, pic, { expirationTtl: 180 * 86400 });
    await saveMine(env, deps, rec, rep, ctx);
  } catch (e) {            // 存不進去（額度用完、資料庫暫時壞掉）：請他等一下再送（同一次送出重送不會變兩個）
    console.log("wish put", String(e).slice(0, 200));
    // 有送出代號的，照片先留著：同一次送出的編號是一樣的，前一次可能其實存好了、正在用這張照片（沒人用的話半年後自己消失）
    if (pic && !rid) ctx.waitUntil(env.SESSIONS.delete(`wsp:${uid}:${w.id}`).catch(() => {}));
    return STORE_BUSY();
  }
  for (const x of out) ctx.waitUntil(forget(env, uid, x));               // 被擠掉的舊許願：照片、回覆一起刪（不然客人以為不見了，其實還放著半年）
  ctx.waitUntil(tellOwner(env, deps, rec, w).catch((e) => console.log("wish notify", String(e).slice(0, 200))));
  return J({ ok: true, wish: pub(full(w, rep)), wishes: rec.list.map((x) => pub(full(x, rep))), ver: rec.at });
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
  return pushTo(deps, env, owner, `💡 ${rec.name || "客人"}在 app 許願（${where}）\n「${cut(w.text, 80)}」\n大概 ${w.qty} 個・${WISH_WHEN[w.when]}${w.link ? "\n有附連結" : ""}${w.pic ? "\n有附照片" : ""}\n\n打開 QBI bot 的後台 →「許願」回覆他。\n（一小時內再有新的許願不會重複通知）`);
}

async function drop(env, ctx, deps, b, uid) {
  const id = typeof b.id === "string" ? b.id : "";
  if (!WISH_ID.test(id)) return J({ ok: false, error: "找不到這個許願" }, 404);
  const { rec, rep, list } = await load(env, uid), w = rec.list.find((x) => x.id === id);
  if (behind(rec, b.seen)) return LAGGING();
  if (!w) return J({ ok: true, wishes: list.map(pub), ver: rec.at });                       // 已經不在了：照他要的結果回
  rec.list = rec.list.filter((x) => x.id !== id);
  try { await saveMine(env, deps, rec, rep, ctx); } catch (e) { console.log("wish drop", String(e).slice(0, 200)); return STORE_BUSY(); }
  await forget(env, uid, w);
  return J({ ok: true, wishes: rec.list.map((x) => pub(full(x, rep))), ver: rec.at });
}

async function picOf(env, uid, id) {
  const v = isUid(uid) && typeof id === "string" && WISH_ID.test(id) ? await kvGet(env, `wsp:${uid}:${id}`) : null, hit = picBytes(v);
  if (!hit) return new Response("找不到這張照片", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(hit.bin, { headers: { "content-type": hit.type, "cache-control": "private, max-age=604800", "x-content-type-options": "nosniff" } });
}

/* ------------------------------------------------------------------ 帳號合在一起、刪掉（app-who.js） */

/** 這位客人的許願、照片、回覆都刪掉。清單最後才刪：刪到一半斷掉，再叫一次還知道有哪些 */
async function wipe(env, uid, list) {
  await Promise.all(list.flatMap((w) => [`wsp:${uid}:${w.id}`, ansKey(uid, w.id)]).map((k) => env.SESSIONS.delete(k)));
  await env.SESSIONS.delete("ws:" + uid);
}
/** from 的許願（連照片、我們的回覆）搬給 to（name＝他叫什麼）。先放好新的才刪舊的：做到一半斷掉，再叫一次會接著做，不會變兩個、也不會不見。讀不到、存不進去會丟錯誤 */
export async function moveWishes(env, deps, from, to, ctx, name = "") {
  const a = await load(env, from);
  if (!a.rec.at && !a.rec.list.length) return 0;
  const b = await load(env, to), mine = b.rec.list, more = a.rec.list.filter((w) => !mine.some((x) => x.id === w.id));
  if (more.length) {
    const rep = { ...a.rep, ...b.rep }, open = (x) => OPEN.includes(full(x, rep).st), day = a.rec.day > b.rec.day ? a.rec.day : b.rec.day;
    // 放不下的時候先丟回覆過的、最舊的，跟平常許願一樣
    const keep = [...more, ...mine].sort((x, y) => open(y) - open(x) || y.at - x.at).slice(0, WISH_LIMITS.kept).sort((x, y) => y.at - x.at);
    for (const w of more.filter((x) => keep.includes(x))) {
      const pic = w.pic ? await kvGet(env, `wsp:${from}:${w.id}`) : null, ans = a.rep[w.id];
      if (pic) await put(env, deps, `wsp:${to}:${w.id}`, pic, { expirationTtl: 180 * 86400 });
      if (ans) await put(env, deps, ansKey(to, w.id), JSON.stringify({ v: 1, ...ans }), { metadata: { st: ans.st, at: ans.rat } });
    }
    Object.assign(b.rec, { list: keep, name: clean(name, 40) || b.rec.name || a.rec.name, day, n: [a.rec, b.rec].reduce((n, r) => n + (r.day === day ? r.n : 0), 0) });
    await saveMine(env, deps, b.rec, rep, ctx, from);
    for (const w of mine.filter((x) => !keep.includes(x))) ctx.waitUntil(forget(env, to, w));
  } else ctx.waitUntil(touchIndex(env, deps, from, null));
  await wipe(env, from, a.rec.list);
  return more.length;
}
/** 一位客人的許願全部刪掉（照片、回覆、目錄上那一列） */
export async function dropWishes(env, deps, uid, ctx) {
  await wipe(env, uid, (await load(env, uid)).rec.list);
  ctx.waitUntil(touchIndex(env, deps, uid, null));
}

/** /shop/wish…：歸這裡管的回 Response，其他的回 null */
export async function handleWishApi(request, env, ctx, deps = {}) {
  const url = new URL(request.url), p = url.pathname;
  if (p !== "/shop/wish" && !p.startsWith("/shop/wish/")) return null;
  try {
    if (p === "/shop/wish/pic" && request.method === "GET") {
      const uid = await verifyToken(env, url.searchParams.get("t"));
      return uid ? await picOf(env, uid, url.searchParams.get("id") || "") : J(LOGIN, 401);
    }
    if (request.method !== "POST" || (p !== "/shop/wish" && p !== "/shop/wish/drop")) return J({ ok: false, error: "找不到這個網址" }, 404);
    let b = null;
    try { const raw = await request.text(); if (raw.length > WISH_LIMITS.body) return J({ ok: false, error: "送來的資料太大了" }, 413); b = JSON.parse(raw); } catch (e) { b = null; }
    if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
    const uid = await verifyToken(env, b.t);
    if (!uid) return J(LOGIN, 401);
    return p === "/shop/wish" ? await add(request, env, ctx, deps, b, uid) : await drop(env, ctx, deps, b, uid);
  } catch (e) { if (e instanceof Down) return READ_BUSY(); throw e; }
}

/* ------------------------------------------------------------------ 老闆：清單、回覆 */

/** 把某個開頭的每一筆標籤列出來（不讀內容）：代號 → 標籤 */
async function listMeta(env, prefix) {
  const out = new Map();
  let cursor;
  for (let page = 0; page < 20; page++) {                               // 一頁 1,000 筆
    const r = await env.SESSIONS.list({ prefix, ...(cursor ? { cursor } : {}) });
    for (const k of r.keys || []) out.set(k.name.slice(prefix.length), k.metadata || null);
    if (r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}
/** 照每一筆上面的標籤重建目錄（每小時一次）：客人那一半的標籤有每個許願的編號，老闆那一半一個許願一筆、標籤上有結果，一對就知道還有幾個沒回 */
async function rebuild(env, now) {
  const [mine, theirs] = await Promise.all([listMeta(env, "ws:"), listMeta(env, "wsr:")]), rows = [];
  for (const [uid, m] of mine) {
    if (!isUid(uid) || (m && m.e)) continue;                        // e＝許願都拿掉了，只是留著記今天送過幾個
    const ids = m && typeof m.ids === "string" ? m.ids.split(",").filter(Boolean) : null, ans = (ids || []).map((id) => theirs.get(`${uid}:${id}`));
    // 沒標籤的當成有沒回的，讀了就知道
    rows.push([uid, ids ? ans.filter((a) => !a || !WISH_STATES.includes(a.st) || OPEN.includes(a.st)).length : 1, ans.reduce((t, a) => Math.max(t, a && Number.isFinite(a.at) ? a.at : 0), m && Number.isFinite(m.at) ? m.at : now)]);
  }
  const idx = { at: now, rows: trimRows(rows) };
  await env.SESSIONS.put("wsx", JSON.stringify(idx)).catch(() => {});      // 寫不進去（剛好有人同一秒在寫）也沒關係：這次照剛列出來的給，下次再建
  return idx;
}

/** 後台看的清單：還沒回的在前面（新的先），回過的接在後面。每一列帶客人的 LINE 名字和代號。資料庫讀不到會丟錯誤 */
export async function wishList(env, now = Date.now()) {
  if (!env.SESSIONS) return [];
  let idx = await readJson(env, "wsx");
  if (!idx || !Array.isArray(idx.rows) || !(now - idx.at < REBUILD)) idx = await rebuild(env, now);
  const rows = idx.rows.filter((r) => Array.isArray(r) && isUid(r[0])).sort((a, b) => b[2] - a[2]);
  const uids = [...rows.filter((r) => r[1] > 0).slice(0, WISH_LIMITS.people), ...rows.filter((r) => !(r[1] > 0)).slice(0, WISH_LIMITS.recent)].map((r) => r[0]);
  if (!uids.length) return [];
  const got = await getMany(env, uids.map((u) => "ws:" + u)), recs = uids.map((u) => tidy(parse(got.get("ws:" + u)), u)), rep = await answersOf(env, recs), out = [];
  for (const rec of recs) for (const w of rec.list) out.push({ ...pub(full(w, rep.get(rec.uid))), uid: rec.uid, name: rec.name || "客人" });
  const open = (w) => OPEN.includes(w.st);
  return out.sort((a, b) => open(b) - open(a) || (open(a) ? b.at - a.at : (b.rat || b.at) - (a.rat || a.at))).slice(0, 160);
}

const SAY = {
  found: (w, reply) => `🎁 你許願的「${cut(w.text, 40)}」找到了！${reply ? `\n${reply}` : ""}`,
  listed: (w, reply) => `🎁 你許願的「${cut(w.text, 40)}」上架了！${reply ? `\n${reply}` : ""}`,
  none: (w, reply) => `你許願的「${cut(w.text, 40)}」這次找不到 🙏${reply ? `\n${reply}` : ""}`,
};

async function reply(env, deps, b) {
  // 用 Google、Apple 的客人後來跟 LINE 合在一起，而老闆的畫面還是合之前的：回到合起來之後的那一個
  const uid = isUid(b.uid) ? await whoNow(env, b.uid).catch(() => { throw new Down("read"); }) : "", id = typeof b.id === "string" ? b.id : "";
  if (!isUid(uid) || !WISH_ID.test(id)) return J({ ok: false, error: "找不到這個許願" }, 404);
  const st = WISH_STATES.includes(b.st) && b.st !== "new" ? b.st : "";
  if (!st) return J({ ok: false, error: "請選一個結果：在找了、找到了、上架了、找不到" }, 400);
  const text = clean(b.reply, WISH_LIMITS.reply + 1);
  if (text.length > WISH_LIMITS.reply) return J({ ok: false, error: `回覆最多 ${WISH_LIMITS.reply} 個字` }, 400);
  const pid = b.pid == null || b.pid === "" ? "" : PID.test(String(b.pid)) ? String(b.pid) : null;
  if (pid === null) return J({ ok: false, error: "商品代號看起來不對" }, 400);
  if (st === "listed" && !pid) return J({ ok: false, error: "上架了要填是哪一個商品，客人才點得到" }, 400);
  const { rec, rep, list } = await load(env, uid), was = list.find((x) => x.id === id);
  if (!was) return J({ ok: false, stale: true, error: "這個許願不在了，客人可能自己拿掉了" }, 409);
  // was＝畫面上看到的（狀態|什麼時候回的）。別的地方（另一支手機）回得比畫面上的新：先給他看，不蓋掉。
  // 這裡讀到的比畫面上的舊，是資料庫還沒跟上（剛剛才回過同一個），照樣做
  const saw = Math.min(Number(String(b.was || "").split("|")[1]) || 0, Date.now());
  if (b.was && was.rat > saw) return J({ ok: false, stale: true, error: "這個許願剛剛有變動，先看一下最新的再回" }, 409);
  // 只寫這一個許願的回覆；客人那一半（他的許願清單）、同一位客人別的回覆，這裡完全不碰
  const ans = { st, reply: text, rat: Math.max(Date.now(), was.rat + 1, saw + 1), pid: st === "none" ? "" : pid || "" };
  try { await put(env, deps, ansKey(uid, id), JSON.stringify({ v: 1, ...ans }), { metadata: { st, at: ans.rat } }); }
  catch (e) { console.log("wish reply", String(e).slice(0, 200)); return STORE_BUSY(); }
  const now = rec.list.map((x) => full(x, { ...rep, [id]: ans })), w = now.find((x) => x.id === id);
  await touchIndex(env, deps, uid, rowOf(uid, now));
  let sent = false;
  if (SAY[st] && b.notify !== false) {
    const base = (deps && deps.base) || SHOP_BASE;
    sent = await pushTo(deps, env, uid, `${SAY[st](w, text)}\n\n${w.pid ? `直接看商品：${base}/app/?p=${encodeURIComponent(w.pid)}` : `打開 app 看：${base}/app/?go=wish`}`);
  }
  return J({ ok: true, sent, wish: { ...pub(w), uid, name: rec.name || "客人" } });
}

/** /admin/api/wish…（admin.js 已經確認過是老闆才會進來） */
export async function wishAdmin(request, env, deps, url) {
  try {
    if (url.pathname === "/admin/api/wishpic" && request.method === "GET") return await picOf(env, url.searchParams.get("u") || "", url.searchParams.get("id") || "");
    if (url.pathname !== "/admin/api/wish" || request.method !== "POST") return new Response("Not found", { status: 404 });
    let b = null;
    try { b = await request.json(); } catch (e) { b = null; }
    if (!b || typeof b !== "object" || Array.isArray(b)) return J({ ok: false, error: "資料格式錯誤" }, 400);
    return await reply(env, deps, b);
  } catch (e) { if (e instanceof Down) return READ_BUSY(); throw e; }
}
