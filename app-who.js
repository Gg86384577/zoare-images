// 登入：LINE、Google、Apple 三種都可以；同一個人的帳號可以合在一起；可以刪除帳號。
//
//   GET  /shop/auth/ways                    現在可以用哪幾種登入（Google、Apple 要老闆先設定好）。?app=1＝原生 app 要問的
//   GET  /shop/auth/line|google|apple       去對方的登入頁。?c=密碼 v 的一半 &to=登入完要看哪一頁 &app=1 原生 app &in=1 在 LINE 裡面開的
//   POST /shop/auth/google/back|apple/back  對方登入完送回來的（LINE 走原本的 /shop/callback、/shop/liff-auth，見 shop.js）
//   POST /shop/auth/enter   { k, v }        拿票換登入。原生 app 也可以給 Apple 的憑證 { way:"apple", id, v, name, code }、LINE SDK 的 { way:"line", at, id, v }
//   POST /shop/auth/link    { t, k, v }     剛剛登入的那一個，跟現在這個帳號合在一起。look:true＝先看會變怎樣，不動手
//   POST /shop/auth/unlink  { t, way }      拿掉其中一種登入。別支手機都要重新登入；這一支換成回傳的 t
//   POST /shop/auth/delete  { t, sure }     刪除帳號。沒給 sure:true＝先看會怎樣，不動手；keep:true＝登記過的，不刪了
//
// 登入的路：手機自己想一個密碼 v 留著，把 c＝sha256(v) 帶去登入；登入完拿到一張綁著 c 的「票」（who-id.js），再拿票和 v 來換登入代號。
// 所以網址上只會出現票，不會出現登入代號；票被別人看到、拿走，沒有 v 也沒有用。
//
// 合在一起：兩個帳號留一個（有 LINE 的留 LINE），另一個的訂單、券、會員、許願、通知、商城都搬過去。
//   idl:<被合的>   → 留下來的那一個。之後用哪一種登入都是同一個人（whoNow）
//   idr:<留下的>   { ids: [接在這裡的帳號], todo: [還要搬誰] }
//   先記下「要搬誰、會員算好會變怎樣」，再開始搬；每一步都是先放好新的才刪舊的，所以搬到一半斷掉，下次打開 app 會接著搬，不會變兩份、也不會不見。
//   搬完過兩分多鐘再對一次：資料庫別的地方慢一點才看得到，那段時間才寫進舊帳號的（例如另一支手機剛好在下單）也撈得回來。
//
// 刪除帳號：訂單都做完了的馬上刪。付過錢、還沒寄出的，先登記（bye:<帳號>），全部寄出滿兩個星期（REST）再自動刪：
//   每天看一次（runGoodbyes，worker.js 的 scheduled）。還沒付錢的單，按下去的時候一起取消。刪掉之前隨時可以反悔。
//
// 要在 Cloudflare 設定的（沒設的那一種，按鈕不會出現，網址也會好好地拒絕）：
//   GOOGLE_CLIENT_ID   Google「網頁應用程式」的用戶端編號，回傳網址填 <網站>/shop/auth/google/back
//   APPLE_WEB_ID       Apple 的 Services ID（網頁登入用），回傳網址填 <網站>/shop/auth/apple/back
//   APPLE_APP_IDS      原生 app 的 bundle id，兩個以上用逗號隔開（手機上的 Apple 登入用）
//   APPLE_TEAM_ID、APPLE_KEY_ID、APPLE_KEY   可以不填。填了，客人刪除帳號時會一起通知 Apple 取消授權

import { addWaiter, isWaiting } from "./app-help.js";
import { isUid, isLine, WAYS, wayOf, whoNow, uidOf, halfOf, goodHalf, goodKey, seal, unseal, ticketFor, landing, b64url, unb64, STATE_MS, LINE_STATE } from "./who-id.js";
import { SHOP_BASE, LIFF_ID, loginCode, kickOut, goneCode, verifyToken, appTo, appBack, lineWho, memberInfo, setMembership, orderMfrs, guestCancel, computePools, pushTo } from "./shop.js";
import { clean, twoMalls, moveMall, dropMall, mallIdOf } from "./app-mall.js";
import { moveWishes, dropWishes, wishState } from "./app-wish.js";
import { moveNotes, dropNotes } from "./app-inbox.js";
import { movePush, dropPush } from "./app-push.js";
import { getMany, readMany } from "./kv-read.js";
import { reviewOn } from "./app-review.js";
import { tally } from "./app-tally.js";

const DAY = 86400e3, NAME_DAYS = 400;
export const WHO_LIMITS = { linked: 6, go: 60, link: 20, del: 8, body: 20000 };
const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = () => J({ ok: false, login: true, error: "登入過期了，請重新登入" }, 401);
/** 這個登入代號的帳號已經刪掉了：app 看到 gone 會把手機上他的東西也拿掉，在封面說清楚 */
export const goneNo = () => J({ ok: false, login: true, gone: true, error: "這個帳號和資料都刪掉了" }, 401);
const OFTEN = () => J({ ok: false, busy: true, error: "試太多次了，等幾分鐘再試" }, 429);
const OLD = (what) => J({ ok: false, expired: true, error: `登入的時間太久了，再登入一次${what}` }, 400);
const no = (error, status = 409, more = {}) => J({ ok: false, ...more, error }, status);
/** 對方的伺服器連不上：不是客人的問題，請他等一下再試 */
class Away extends Error {}
/** 同一個網路位址十分鐘最多幾次（手機上網常常很多人共用一個位址，不能訂太少） */
const often = (request, what) => !tally(`who/${what}/${request.headers.get("cf-connecting-ip") || ""}`, WHO_LIMITS.go, 600e3);
const enc = (s) => new TextEncoder().encode(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uniq = (a) => [...new Set(a)];
/** 寫一筆。資料庫同一個名字一秒只能寫一次：被擋下來就等一秒多再寫一次 */
async function put(env, deps, key, val, opt) {
  try { await env.SESSIONS.put(key, val, opt); }
  catch (e) { await sleep(((deps && deps.gap) ?? 1100) + 50); await env.SESSIONS.put(key, val, opt); }
}
/** 讀一筆 JSON：沒有、壞掉回 null；資料庫讀不到會丟錯誤（不能當成沒有，不然接著一寫就把舊的蓋掉了） */
const read = async (env, key) => { const raw = await env.SESSIONS.get(key); try { return JSON.parse(raw || "null"); } catch (e) { return null; } };
const list = async (env, key) => { const v = await read(env, key); return Array.isArray(v) ? v : []; };
export const tokenOf = loginCode;
/** 別支手機都登出（shop.js 的 kickOut）。uids 的最後一個是正在做這件事的那個帳號：前面的沒寫成，他手上的代號還能用，再按一次就好 */
const kick = (env, deps, uids, more) => kickOut(env, uids, (k, v, o) => put(env, deps, k, v, o), more);
/** 這個帳號叫什麼（登入時對方給的名字）；沒有就是空的 */
const nameOf = async (env, uid) => (await env.SESSIONS.get("wn:" + uid)) || "";
const keepName = (env, uid, name) => env.SESSIONS.put("wn:" + uid, name, { expirationTtl: NAME_DAYS * 86400 });

/* ------------------------------------------------------------------ 現在可以用哪幾種 */

const appIds = (env) => String(env.APPLE_APP_IDS || "").split(/[\s,，]+/).filter(Boolean);
/** app＝原生 app 問的。Apple 在 iPhone 上是手機自己跳出來的，跟網頁要設的東西不一樣，所以分開看；另外兩種兩邊一樣 */
export const waysNow = (env, app = false) => ({ line: true, google: !!env.GOOGLE_CLIENT_ID, apple: app ? appIds(env).length > 0 : !!env.APPLE_WEB_ID });

/* ------------------------------------------------------------------ 去對方那裡登入 */

const go = (to, status = 302) => new Response(null, { status, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const backUrl = (way) => `${SHOP_BASE}/shop/auth/${way}/back`;

async function start(request, env, url, way) {
  const q = url.searchParams, app = q.get("app") === "1", c = q.get("c") || "";
  const st = { w: way, c, b: appBack(appTo(q.get("to"))), ...(app ? { a: 1 } : {}), ...(q.get("in") === "1" ? { i: 1 } : {}) };
  if (!waysNow(env)[way]) return go(landing(st, { e: "off" }));
  if (!goodHalf(c)) return go(landing(st, { e: "fail" }));
  if (often(request, "go")) return go(landing(st, { e: "busy" }));
  let state;
  try { state = await seal(env, "state", st, STATE_MS); } catch (e) { console.log("who start", String(e).slice(0, 160)); return go(landing(st, { e: "fail" })); }
  if (way === "google") return go("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: backUrl("google"), response_type: "id_token", response_mode: "form_post", scope: "openid profile", nonce: c, state, prompt: "select_account", hl: "zh-TW" }));
  if (way === "apple") return go("https://appleid.apple.com/auth/authorize?" + new URLSearchParams({ client_id: env.APPLE_WEB_ID, redirect_uri: backUrl("apple"), response_type: "code id_token", response_mode: "form_post", scope: "name", nonce: c, state }));
  // LINE：有設登入密鑰的走網頁登入，沒有的走 LIFF（跟原本的 /shop/login 一樣）
  if (env.LINE_LOGIN_ID && env.LINE_LOGIN_SECRET) return go("https://access.line.me/oauth2/v2.1/authorize?" + new URLSearchParams({ response_type: "code", client_id: env.LINE_LOGIN_ID, redirect_uri: SHOP_BASE + "/shop/callback", state: LINE_STATE + state, scope: "profile openid", bot_prompt: "aggressive" }));
  return go(`https://liff.line.me/${LIFF_ID(env)}?w=${encodeURIComponent(state)}`);
}

/** 對方登入完，瀏覽器把結果送回來。不管成不成功都回到 app（帶著原因），不停在這裡 */
async function back(request, env, ctx, way) {
  const big = Number(request.headers.get("content-length")) > WHO_LIMITS.body, raw = big ? "" : await request.text(), q = new URLSearchParams(raw.length > WHO_LIMITS.body ? "" : raw), st = await unseal(env, "state", q.get("state"));
  const home = (got) => go(landing(st, got), 303);
  if (!st || st.w !== way) return go(landing(null, { e: "expired" }), 303);
  const err = q.get("error");
  if (err) { if (!/denied|cancel/i.test(err)) console.log("who back", way, err.slice(0, 60)); return home({ e: /denied|cancel/i.test(err) ? "cancel" : "fail" }); }
  if (often(request, "back")) return home({ e: "busy" });
  const aud = way === "google" ? env.GOOGLE_CLIENT_ID : env.APPLE_WEB_ID;
  if (!aud) return home({ e: "off" });
  try {
    const p = await readIdToken(way, q.get("id_token"), { aud: [aud], nonce: st.c });
    if (!p) return home({ e: "fail" });
    const u = await uidOf(way, p.sub);
    if (way === "apple") ctx.waitUntil(keepApple(env, u, q.get("code"), aud, backUrl("apple")));
    return home({ k: await ticketFor(env, { u, w: way, n: way === "google" ? clean(p.name, 40) : appleName(q.get("user")) }, st.c) });
  } catch (e) { console.log("who back", way, String(e).slice(0, 160)); return home({ e: e instanceof Away ? "busy" : "fail" }); }
}

/* ------------------------------------------------------------------ 驗 Google、Apple 給的憑證（ID token） */

const FROM = {
  google: { keys: "https://www.googleapis.com/oauth2/v3/certs", iss: ["https://accounts.google.com", "accounts.google.com"] },
  apple: { keys: "https://appleid.apple.com/auth/keys", iss: ["https://appleid.apple.com"] },
};
/** 對方公布的鑰匙：way → { at 什麼時候拿的, asked 上次去問是什麼時候, keys }。記在這台機器上一小時 */
const KEYS = new Map();
export const forgetKeys = () => KEYS.clear();
async function keyOf(way, kid, now) {
  const b = KEYS.get(way), hit = b && b.keys.get(kid);
  if (hit && now - b.at < 3600e3) return hit;
  if (b && now - b.asked < 60e3) return hit || null;                       // 剛問過，還是沒有這一把：不是他們的
  try {
    const r = await fetch(FROM[way].keys, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("keys " + r.status);
    const keys = new Map();
    for (const k of ((await r.json()) || {}).keys || []) {
      if (k && k.kty === "RSA" && typeof k.kid === "string" && (!k.alg || k.alg === "RS256") && (!k.use || k.use === "sig"))
        keys.set(k.kid, await crypto.subtle.importKey("jwk", { kty: "RSA", n: k.n, e: k.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]));
    }
    if (!keys.size) throw new Error("no keys");
    KEYS.set(way, { at: now, asked: now, keys });
    return keys.get(kid) || null;
  } catch (e) {
    console.log("who keys", way, String(e).slice(0, 160));
    if (b) b.asked = now;
    if (hit && now - b.at < DAY) return hit;                               // 他們的伺服器剛好連不上：先用上次拿到的那一把
    throw new Away("keys");
  }
}
const part = (s) => JSON.parse(new TextDecoder().decode(unb64(s)));
/** 對：回裡面的內容；不對（簽名、誰發的、發給誰、過期、不是這一次登入的）：回 null。連不上對方拿鑰匙：丟 Away */
export async function readIdToken(way, token, { aud, nonce }, now = Date.now()) {
  const m = /^([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(typeof token === "string" && token.length < 8000 ? token : "");
  if (!m || !nonce || !aud.length) return null;
  let h, p;
  try { h = part(m[1]); p = part(m[2]); } catch (e) { return null; }
  if (!h || !p || h.alg !== "RS256" || typeof h.kid !== "string") return null;
  const key = await keyOf(way, h.kid, now), s = now / 1000;
  if (!key) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64(m[3]), enc(`${m[1]}.${m[2]}`)); } catch (e) { ok = false; }
  if (!ok || !FROM[way].iss.includes(p.iss) || typeof p.aud !== "string" || !aud.includes(p.aud)) return null;
  if (!(p.exp > s - 60) || !(p.iat < s + 300) || p.nonce !== nonce) return null;      // 時鐘可能差一點點
  return typeof p.sub === "string" && p.sub && p.sub.length < 256 ? p : null;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const fullName = (first, last) => { const [f, l] = [clean(first, 40), clean(last, 40)]; return (CJK.test(f + l) ? l + f : [f, l].filter(Boolean).join(" ")).slice(0, 40); };
/** Apple 只有第一次會給名字（而且是瀏覽器送來的，不是簽過名的）：只拿來顯示 */
function appleName(user) {
  try { const n = (JSON.parse(String(user || "").slice(0, 2000)) || {}).name || {}; return fullName(n.firstName, n.lastName); } catch (e) { return ""; }
}

/* ------------------------------------------------------------------ Apple：刪除帳號時一起取消授權（有設金鑰才做） */

const appleKey = (env) => !!(env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_KEY);
/** 我們自己簽的「我是這個 app 的主人」，Apple 收的格式；五分鐘有效 */
export async function appleSecret(env, id, now = Date.now()) {
  const der = unb64(String(env.APPLE_KEY).replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, ""));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const s = Math.floor(now / 1000), body = [{ alg: "ES256", kid: env.APPLE_KEY_ID }, { iss: env.APPLE_TEAM_ID, iat: s, exp: s + 300, aud: "https://appleid.apple.com", sub: id }].map((x) => b64url(enc(JSON.stringify(x)))).join(".");
  return `${body}.${b64url(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(body)))}`;
}
const askApple = async (env, path, id, more) => fetch("https://appleid.apple.com/auth/" + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(8000), body: new URLSearchParams({ client_id: id, client_secret: await appleSecret(env, id), ...more }) });
/** 登入時 Apple 給的 code 換成「之後可以取消授權」的那一把，留著（ar:<誰>）。換不到就算了，不影響登入 */
async function keepApple(env, uid, code, id, redirect) {
  if (!appleKey(env) || typeof code !== "string" || !code || code.length > 2000) return;
  try {
    const r = await askApple(env, "token", id, { grant_type: "authorization_code", code, ...(redirect ? { redirect_uri: redirect } : {}) }), j = await r.json().catch(() => ({}));
    if (r.ok && typeof j.refresh_token === "string") await env.SESSIONS.put("ar:" + uid, JSON.stringify({ r: j.refresh_token, id }));
    else console.log("apple code", r.status, String(j.error || "").slice(0, 60));
  } catch (e) { console.log("apple code", String(e).slice(0, 160)); }
}
async function dropApple(env, uid) {
  try {
    const x = wayOf(uid) === "apple" && (await read(env, "ar:" + uid));
    if (!x) return;
    if (appleKey(env)) await askApple(env, "revoke", x.id, { token: x.r, token_type_hint: "refresh_token" });
    await env.SESSIONS.delete("ar:" + uid);
  } catch (e) { console.log("apple revoke", String(e).slice(0, 160)); }
}

/* ------------------------------------------------------------------ 換登入 */

const SOFT = { google: "Google 登入", apple: "Apple 登入", line: "LINE 登入" };
async function enter(env, ctx, deps, b, request) {
  if (often(request, "in")) return OFTEN();
  const c = goodKey(b.v) ? await halfOf(b.v) : "";
  let who = null;
  if (b.k != null) {
    const k = await unseal(env, "ticket", b.k);
    if (!k || !isUid(k.u)) return OLD("");
    if (!c || k.c !== c) return no("這次登入對不起來，再登入一次", 400, { expired: true });
    who = k;
  } else if (b.way === "apple") {
    const ids = appIds(env);
    if (!ids.length) return no("Apple 登入還沒開放，請用別種方式登入", 403, { off: true });
    if (!c) return no("資料不完整，再登入一次", 400);
    let p;
    try { p = await readIdToken("apple", b.id, { aud: ids, nonce: c }); } catch (e) { if (!(e instanceof Away)) throw e; return no("現在連不上 Apple，等一下再試", 503, { busy: true }); }
    if (!p) return no("Apple 登入沒有成功，再試一次", 400);
    who = { u: await uidOf("apple", p.sub), w: "apple", n: b.name && typeof b.name === "object" ? fullName(b.name.first, b.name.last) : clean(b.name, 40) };
    ctx.waitUntil(keepApple(env, who.u, b.code, p.aud));
  } else if (b.way === "line") {
    const r = await lineWho(env, { at: b.at, id: b.id });
    if (!r.uid) return no("LINE 登入沒有成功，再試一次", 400);
    who = { u: r.uid, w: "line", n: r.name };
  } else return no(Object.keys(WAYS).includes(b.way) ? `${SOFT[b.way]}要從登入頁進來` : "資料不完整，再登入一次", 400);

  const own = who.u, uid = await whoNow(env, own), linked = uid !== own;
  let name = clean(who.n, 40), fresh = false;
  if (!isLine(own)) {                              // LINE 的名字在前面驗的時候記過了
    const was = await env.SESSIONS.get("wn:" + own);
    fresh = was === null && !linked;               // 第一次用這個帳號來：app 會問一次「以前用 LINE 買過嗎」
    name = name || was || "";
    await keepName(env, own, name).catch(() => {});
  }
  if (linked || !name) name = (await nameOf(env, uid)) || name;
  return J({ ok: true, t: await tokenOf(env, uid), name, way: wayOf(own), fresh, linked, ...(c ? { k: await ticketFor(env, { u: own, w: wayOf(own), n: name }, c, 900e3) } : {}) });
}

/* ------------------------------------------------------------------ 合在一起 */

const RANK = { none: 0, member: 1, vip: 2 }, UNPAID = ["待付款", "已回報匯款", "待確認"];
/** 搬完之後多久再對一次 */
const AGAIN = 150e3;
/** 接在這個帳號上的：{ ids: [代號], todo: [{ id 搬誰, at 什麼時候, n 搬過幾次, mem 會員算好會變怎樣 }] }。讀不到會丟錯誤 */
export async function linksOf(env, uid) {
  const v = (await read(env, "idr:" + uid)) || {}, ok = (x) => isUid(x) && !isLine(x) && x !== uid;
  return { ids: (Array.isArray(v.ids) ? v.ids : []).filter(ok), todo: (Array.isArray(v.todo) ? v.todo : []).filter((x) => x && ok(x.id)) };
}
/** 這個帳號可以用哪幾種登入：第一個是主要的那一種 */
export const waysOf = (uid, links) => uniq([uid, ...((links && links.ids) || [])].map(wayOf)).filter(Boolean);
export const due = (links, now = Date.now()) => !!links && links.todo.some((x) => !(x.at > now));

/** 兩邊的會員合起來會變怎樣（a 搬過來的、b 留下來的）。一樣的等級：剩的天數加上去；不一樣：留高的那一個。until 0＝沒有期限 */
export function memberPlan(a, b, now = Date.now()) {
  if (!RANK[a.tier]) return null;
  if (!RANK[b.tier]) return { tier: a.tier, until: a.until };
  if (a.tier !== b.tier) { const hi = RANK[a.tier] > RANK[b.tier] ? a : b; return { tier: hi.tier, until: hi.until }; }
  return { tier: a.tier, until: a.until && b.until ? b.until + Math.max(0, Math.ceil((a.until - now) / DAY)) * DAY : 0 };
}
/** 照算好的給；已經比算好的還多（之後又續約了）就不動，所以重做一次也不會變少、不會多加 */
async function giveMember(env, uid, plan) {
  const now = await memberInfo(env, uid);
  if (RANK[now.tier] > RANK[plan.tier]) return;
  if (now.tier === plan.tier && (plan.until ? now.until >= plan.until : !now.until)) return;
  if (plan.until) { await setMembership(env, uid, plan.tier, { until: plan.until }, true); return; }
  await env.SESSIONS.put("tier:" + uid, plan.tier);
  await env.SESSIONS.delete("tx:" + uid);
}
/** 訂單編號裡就有日期（ZO261225XXXX）：讀不到內容的時候照這個排 */
const orderDay = (id) => `20${id.slice(2, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`;
const KEEP = { "ou:": 50, "dgu:": 60 };
const orderTtl = (o) => ({ expirationTtl: (o.plat === "daigou" ? 400 : 180) * 86400 });
const readOrder = async (env, id) => { const o = await read(env, "o:" + id); return o && typeof o === "object" ? o : null; };
/** 一次做幾個就好（資料庫同時太多條線會排隊） */
async function each(items, fn, n = 6) { for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn)); }

async function moveOrders(env, deps, from, to, ids, name) {
  for (const [key, most] of Object.entries(KEEP)) {
    const [a, b] = [await list(env, key + from), await list(env, key + to)], all = uniq([...a, ...b]);
    if (!all.length) continue;
    const got = new Map((await readMany(env, all.map((id) => "o:" + id))).map((o) => [o.id, o]));
    if (a.length) {
      const at = (id) => String((got.get(id) || {}).at || orderDay(id)), open = (id) => { const o = got.get(id); return !o || !finished(o); };
      let next = all.sort((x, y) => (at(x) < at(y) ? 1 : -1));
      if (next.length > most) { const keep = new Set([...next.filter(open), ...next.filter((id) => !open(id))].slice(0, most)); next = next.filter((id) => keep.has(id)); }
      await put(env, deps, key + to, JSON.stringify(next));
    }
    await each(all.filter((id) => { const o = got.get(id); return o && o.uid !== to && ids.includes(o.uid); }), async (id) => {
      const o = await readOrder(env, id);                                  // 寫之前再讀一次：老闆可能剛好在改這張單
      if (o && ids.includes(o.uid)) await put(env, deps, "o:" + id, JSON.stringify({ ...o, uid: to, ...(name ? { lineName: name } : {}) }), orderTtl(o));
    });
    if (a.length) await env.SESSIONS.delete(key + from);
  }
}
async function moveCoupons(env, deps, from, to) {
  const a = await list(env, "cp:" + from);
  if (!a.length) return;
  const by = new Map((await list(env, "cp:" + to)).map((c) => [c.id, c])), today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  for (const c of a) { const d = by.get(c.id); if (d) d.used = d.used || c.used || ""; else by.set(c.id, c); }
  const alive = (c) => !c.used && c.exp >= today;
  await put(env, deps, "cp:" + to, JSON.stringify([...by.values()].sort((x, y) => alive(y) - alive(x) || (x.at < y.at ? 1 : -1)).slice(0, 60)));
  await env.SESSIONS.delete("cp:" + from);
}
/** 這個月用掉幾張運費券、素材包看到什麼時候：兩邊取大的 */
async function moveUsage(env, deps, from, to) {
  const ym = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7), [a, b] = [`sc:${from}:${ym}`, `sc:${to}:${ym}`], used = await read(env, a);
  if (used) {
    const was = (await read(env, b)) || {}, most = (k) => Math.max(Number(used[k]) || 0, Number(was[k]) || 0);
    await put(env, deps, b, JSON.stringify({ dom: most("dom"), intl: most("intl") }), { expirationTtl: 70 * 86400 });
    await env.SESSIONS.delete(a);
  }
  const pack = Number(await env.SESSIONS.get("pk:" + from)) || 0;
  if (pack) {
    if (pack > Date.now() && pack > (Number(await env.SESSIONS.get("pk:" + to)) || 0)) await put(env, deps, "pk:" + to, String(pack), { expirationTtl: Math.ceil((pack - Date.now()) / 1000) + 86400 });
    await env.SESSIONS.delete("pk:" + from);
  }
}
/** 「還沒結帳的購物車」的紀錄（老闆看的、提醒用的）。購物車本身在手機裡 */
async function dropCart(env, deps, uid) {
  const all = await list(env, "carts");
  if (all.includes(uid)) await put(env, deps, "carts", JSON.stringify(all.filter((u) => u !== uid)));
  await env.SESSIONS.delete("ct:" + uid);
}

/** from 的東西全部搬給 to。每一步都可以重做；任何一步出錯就丟出去，下次再從頭來 */
async function moveAll(env, deps, ctx, from, to, ids, mem) {
  const name = isLine(to) ? await nameOf(env, to) : "";
  await moveOrders(env, deps, from, to, ids, name);
  await moveCoupons(env, deps, from, to);
  if (mem) await giveMember(env, to, mem);
  for (const k of ["tier:", "tx:", "txh:", "txr:"]) await env.SESSIONS.delete(k + from);      // 過期的也要刪：留著的話，到期提醒會傳到合起來之後的那一個去
  await moveUsage(env, deps, from, to);
  await moveWishes(env, deps, from, to, ctx, name);
  await moveNotes(env, from, to);
  await movePush(env, from, to);
  await moveMall(env, deps, from, to);
  await dropCart(env, deps, from);
}

/** 上次搬到一半出錯的：過一分鐘再試，不要每開一次 app 就從頭搬一次 */
const LATER = new Map();
/**
 * 還沒搬完的接著搬（/shop/app 每次會看一下有沒有）。回傳搬完之後的 links。搬不動會丟錯誤，東西都還在，下次再搬。
 * force：時間還沒到的也現在搬（要拿掉登入、刪帳號之前）；這種的由叫的人自己記，這裡不寫。
 */
export async function settle(env, deps, ctx, uid, links, force = false) {
  const rec = links || (await linksOf(env, uid)), now = Date.now(), jobs = rec.todo.filter((x) => force || !(x.at > now));
  if (!jobs.length || (!force && LATER.get(uid) > now)) return rec;
  const save = () => put(env, deps, "idr:" + uid, JSON.stringify({ v: 1, ...rec }));
  try {
    for (const x of jobs) {
      if ((await env.SESSIONS.get("idl:" + x.id)) !== uid) await put(env, deps, "idl:" + x.id, uid);
      if (x.mem === undefined) {                   // 第二次對的時候又有會員（那兩分鐘內才買的）：一樣先記下算好的，再動手
        x.mem = memberPlan(await memberInfo(env, x.id), await memberInfo(env, uid));
        if (x.mem) await save();
      }
      await moveAll(env, deps, ctx, x.id, uid, [uid, ...rec.ids, x.id], x.mem);
      x.n = (x.n || 0) + 1; x.at = Date.now() + AGAIN; delete x.mem;
    }
  } catch (e) { LATER.set(uid, Date.now() + 60e3); throw e; }
  LATER.delete(uid);
  rec.todo = rec.todo.filter((x) => (x.n || 0) < 2);
  if (!force) ctx.waitUntil(save().catch((e) => console.log("who save", String(e).slice(0, 160))));      // 沒記到也沒關係：下次再搬一次，結果一樣
  return rec;
}

/** 有沒有「先給了會員、錢還沒付」的訂單。合過去之後就收不回來了（shop.js 的 revertMem 認的是到期日），所以先付款或取消才能合 */
async function owing(env, uid) {
  const o = (await readMany(env, (await list(env, "ou:" + uid)).map((id) => "o:" + id))).find((x) => x.uid === uid && x.memGranted && !x.memReverted && !x.paidAt && UNPAID.includes(x.status));
  return !o ? "" : o.status === "待付款" ? `訂單 ${o.id} 的會員費還沒付。先付款或取消那張訂單，再來合併。` : `訂單 ${o.id} 的會員費還在對帳，對好之後再來合併`;
}

/** 還是空的帳號（剛用 Google、Apple 第一次登入）：合過去沒有東西要搬，app 就不用再問他一次「確定嗎」 */
async function untouched(env, uid, links) {
  if (links.ids.length || links.todo.length) return false;
  const [m, w, pack, mall, ...lists] = await Promise.all([memberInfo(env, uid), wishState(env, uid), env.SESSIONS.get("pk:" + uid), mallIdOf(env, uid).then((id) => env.SESSIONS.get("ml:" + id)), ...["ou:", "dgu:", "cp:"].map((k) => list(env, k + uid))]);
  return !RANK[m.tier] && !w.list.length && !pack && !mall && !lists.some((x) => x.length);
}

async function link(env, ctx, deps, b) {
  const me = await verifyToken(env, b.t);
  if (!me) return LOGIN();
  if (!tally("who/link/" + me, WHO_LIMITS.link, 600e3)) return OFTEN();
  const k = await unseal(env, "ticket", b.k);
  if (!k || !isUid(k.u) || !goodKey(b.v) || k.c !== (await halfOf(b.v))) return OLD("就可以合併");
  const other = await whoNow(env, k.u), done = async (uid, links, more) => J({ ok: true, t: await tokenOf(env, uid), name: await nameOf(env, uid), ways: waysOf(uid, links), ...more });
  if (other === me) return done(me, await linksOf(env, me), { same: true });
  if (isLine(me) && isLine(other)) return no(isLine(k.u) ? "這兩個都是 LINE 帳號，不能合在一起" : `這個 ${WAYS[wayOf(k.u)]} 帳號已經接在另一個 LINE 帳號上了`);
  // 留哪一個：有 LINE 的留 LINE（通知才傳得到）；都沒有就留現在這一個
  const to = isLine(other) ? other : me, from = to === me ? other : me;
  if ((await env.SESSIONS.get("owner")) === to) return no("老闆的帳號只能用 LINE 登入", 403);
  let [a, z] = [await linksOf(env, from), await linksOf(env, to)];
  const ids = uniq([...z.ids, from, ...a.ids]);
  if (ids.length > WHO_LIMITS.linked) return no(`一個帳號最多接 ${WHO_LIMITS.linked} 個登入，先拿掉不用的再來`);
  for (const u of [from, to]) if (await byeOf(env, u)) return no(`${u === me ? "這個帳號登記了要刪除。先" : `${WAYS[wayOf(u)]} 那個帳號登記了要刪除。先用它登入，`}在「刪除帳號」按「不刪了」，再來合併。`);
  const wait = (await owing(env, from)) || (await owing(env, to));
  if (wait) return no(wait);
  if (await twoMalls(env, from, to)) return no("兩個帳號各有一家商城，要先決定留哪一家才能合併。請用 LINE 跟我們說。");
  if (b.look) return J({ ok: true, look: true, empty: await untouched(env, from, a), keep: { way: wayOf(to), name: await nameOf(env, to) }, join: { way: wayOf(from), name: await nameOf(env, from) } });
  if (a.todo.length) a = await settle(env, deps, ctx, from, a, true);      // 搬過來的那個自己還有沒搬完的：先搬完
  const now = Date.now(), mem = memberPlan(await memberInfo(env, from), await memberInfo(env, to), now);
  const rec = { ids, todo: [...z.todo.filter((x) => x.id !== from), ...a.todo.map((x) => ({ id: x.id, at: x.at, n: x.n })), { id: from, at: now, n: 0, mem }] };
  await put(env, deps, "idr:" + to, JSON.stringify({ v: 1, ...rec }));      // 先記著要做什麼：從這裡開始，斷在哪都接得回來
  await Promise.all(ids.map((id) => put(env, deps, "idl:" + id, to)));
  if (a.ids.length) await env.SESSIONS.delete("idr:" + from);
  LATER.delete(to);
  let late = false;
  try { await settle(env, deps, ctx, to, rec); } catch (e) { late = true; console.log("who move", String((e && e.stack) || e).slice(0, 300)); }
  return done(to, rec, late ? { late: true } : {});
}

async function unlink(env, ctx, deps, b) {
  const me = await verifyToken(env, b.t), way = Object.keys(WAYS).includes(b.way) ? b.way : "";
  if (!me) return LOGIN();
  if (!way) return no("找不到這種登入方式", 400);
  if (!tally("who/link/" + me, WHO_LIMITS.link, 600e3)) return OFTEN();
  let rec = await linksOf(env, me);
  const gone = rec.ids.filter((id) => wayOf(id) === way);
  if (!gone.length) return wayOf(me) === way ? no(`${WAYS[way]} 是這個帳號主要的登入方式，不能拿掉`) : no(`這個帳號沒有接 ${WAYS[way]}`);
  if (rec.todo.length) rec = await settle(env, deps, ctx, me, rec, true);      // 還沒搬完的先搬完，不然東西會留在拿掉的那一個裡面
  await Promise.all(gone.map((id) => env.SESSIONS.delete("idl:" + id)));       // 先讓它進不來，再改清單：中間斷掉的話，再按一次就好
  const code = await kick(env, deps, [...rec.ids, me]);                        // 用拿掉的那一種登入過的手機，手上多半是合起來之後的代號：全部換一版才算真的拿掉
  const next = { ids: rec.ids.filter((id) => !gone.includes(id)), todo: rec.todo.filter((x) => !gone.includes(x.id)) };
  await put(env, deps, "idr:" + me, JSON.stringify({ v: 1, ...next }));
  await Promise.all(gone.map((id) => env.SESSIONS.delete("wn:" + id).catch(() => {})));      // 之後再用它登入，就是全新的帳號
  return J({ ok: true, t: await code(me), ways: waysOf(me, next) });
}

/* ------------------------------------------------------------------ 刪除帳號 */

/** 做完了的訂單：寄了、取消了、退款了；買的不是要寄的東西（會員、素材包、補運費）付了錢就算 */
export const finished = (o) => ["已出貨", "已取消", "已退款"].includes(o.status)
  || (o.status === "已付款" && (o.mode === "ship" || (o.lines || []).every((l) => l.mem) || (o.plat !== "daigou" && !!o.sh && orderMfrs(o).every((m) => o.sh[m]))));
/** 他的每一張訂單。清單只記最近幾張：滿了才去翻全部的 */
async function ordersOf(env, uids) {
  const ids = [];
  for (const [key, most, all] of [["ou:", 50, "orders"], ["dgu:", 60, "dg:orders"]]) {
    const mine = (await Promise.all(uids.map((u) => list(env, key + u)))).flat();
    ids.push(...mine, ...(mine.length >= most ? await list(env, all) : []));
  }
  return (await readMany(env, uniq(ids).map((id) => "o:" + id))).filter((o) => uids.includes(o.uid));
}
/** 帳要留（多少錢、買什麼、什麼時候），是誰的不留：後五碼和轉帳的時間對得回銀行那一筆，寄件代碼查得到收件人，一起拿掉 */
const faceless = (o, x) => {
  const n = { ...o, uid: x, lineName: "已刪除帳號", form: { ...o.form, name: "", phone: "", addr: "", note: "" }, gone: 1 };
  for (const k of ["memo", "track", "rid", "paid5"]) delete n[k];
  if (o.payInfo) n.payInfo = { method: o.payInfo.method, amount: o.payInfo.amount };
  if (o.sh) n.sh = Object.fromEntries(Object.entries(o.sh).map(([m, s]) => { const { track, ...rest } = s || {}; return [m, rest]; }));
  return n;
};
/** LINE 的名字 → 誰（老闆用名字下指令用的）。改過名字的人不只一筆，舊的那幾筆只有翻過整份才找得到；剛寫的可能還沒列出來，知道的名字也直接看一次 */
async function dropNames(env, uids, names) {
  const keys = names.map((x) => "n:" + x); let cursor;
  do { const r = await env.SESSIONS.list({ prefix: "n:", cursor }); keys.push(...r.keys.map((k) => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  const who = await getMany(env, keys);
  await each([...who].filter(([, u]) => uids.includes(u)).map(([k]) => k), (k) => env.SESSIONS.delete(k));
}
/** 機器人在 LINE 記的：聊天紀錄、暱稱、標籤、身分、提醒… */
const CHAT = ["h:", "s:", "nm:", "na:", "last:", "iq:", "f:", "tg:", "org:", "ci:", "c3:", "ctq:", "cta:", "cty:", "care:done:"];
const MINE = ["cp:", "tier:", "tx:", "txh:", "txr:", "pk:", "pr:u:", "ol:", "bag:shop:", "bag:mall:"];

/** 登記了要刪除的：bye:<帳號> { at 什麼時候登記的, clear 什麼時候看到訂單都做完了 }。寄出之後等這麼久才刪：寄件代碼在 app 裡，太早刪他就領不到貨 */
export const REST = 14 * DAY;
/** → { at, due 哪一天會刪（訂單都做完了才有） }；沒有登記是 null */
export async function byeOf(env, uid) { const b = await read(env, "bye:" + uid); return b && b.at > 0 ? { at: b.at, ...(b.clear > 0 ? { due: b.clear + REST } : {}) } : null; }

/** 還沒做完的訂單分兩種：cut 還沒付錢的（刪除的時候一起取消）、open 付過錢的（要等我們寄出或退款） */
export function goingOf(orders) {
  const left = orders.filter((o) => !finished(o)), paid = (x) => !["已取消", "待付款"].includes(x.status);
  // 這張會員費還沒付，後面又有一張用這個會員價買、已經付了錢的：不能就這樣取消，要我們先處理
  const lent = (o) => !!o.memGranted && !o.memReverted && orders.some((x) => x !== o && paid(x) && String(x.at) >= String(o.at) && RANK[x.tier] > (RANK[o.prevTier] || 0) && (x.lines || []).some((l) => !l.mem));
  const cut = left.filter((o) => o.status === "待付款" && !lent(o));
  return { cut, open: left.filter((o) => !cut.includes(o)) };
}
const tellOwner = async (env, deps, text) => { const owner = await env.SESSIONS.get("owner"); if (owner) await pushTo(deps, env, owner, text); };
const guestOf = (o) => (o && (o.lineName || (o.form && o.form.name))) || "";

/** 還沒付錢的單一起取消。後下的先取消：前一張給的會員，後一張可能用到。回傳 done 取消好的、kept 沒取消成的（剛好這時候付了錢） */
async function cutAll(env, ctx, deps, uids, cut) {
  const done = [], kept = [];
  for (const { id } of [...cut].sort((a, b) => String(b.at).localeCompare(String(a.at)))) {
    const o = await readOrder(env, id);
    if (!o || !uids.includes(o.uid) || finished(o)) continue;
    if (o.status !== "待付款") { kept.push(o); continue; }
    try { await guestCancel(env, o); } catch (e) { await sleep((deps.gap ?? 1100) + 50); await guestCancel(env, o); }      // 券、會員跟別張單寫在同一筆，一秒只能寫一次
    done.push(o);
  }
  if (done.length) ctx.waitUntil((async () => {
    if (done.some((o) => o.plat !== "daigou")) await computePools(env, deps).catch(() => {});
    await tellOwner(env, deps, `🗑 ${guestOf(done[0]) || "客人"} 刪除帳號，還沒付款的訂單取消了\n${done.map((o) => `${o.id}　NT$${Number(o.total || 0).toLocaleString("en-US")}`).join("\n")}`);
  })().catch((e) => console.log("who cut", String(e).slice(0, 160))));
  return { done, kept };
}

/** 真的刪。done＝剛剛才取消的那幾張（資料庫不一定馬上讀得到新的）。從帳開始：做到一半斷掉的話，清單還在，再做一次會接著做 */
async function wipe(env, ctx, deps, me, rec, orders, done = []) {
  const uids = [me, ...rec.ids], x = "X" + [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
  await each(orders, async ({ id }) => { const o = done.find((d) => d.id === id) || (await readOrder(env, id)); if (o && uids.includes(o.uid)) await put(env, deps, "o:" + id, JSON.stringify(faceless(o, x)), orderTtl(o)); });
  const names = uniq([...(await getMany(env, uids.map((u) => "wn:" + u))).values(), ...orders.map((o) => o.lineName)]).filter(Boolean);
  for (const u of uids) {
    await dropMall(env, deps, u);
    await dropWishes(env, deps, u, ctx);
    await dropNotes(env, u);
    await dropPush(env, u);
    await dropCart(env, deps, u);
    await dropApple(env, u);
    const ym = (n) => new Date(Date.now() + 8 * 3600e3 - n * 31 * DAY).toISOString().slice(0, 7);
    if (isLine(u) && (await isWaiting(env, u))) await addWaiter(env, {}, { uid: u, drop: true }, Date.now());      // 還在等 Claude 回的那一題也拿掉
    await each([...MINE, ...(isLine(u) ? CHAT : [])].map((k) => k + u).concat(uniq([ym(0), ym(1), ym(2)]).map((m) => `sc:${u}:${m}`)), (k) => env.SESSIONS.delete(k));
  }
  if (uids.some(isLine)) await dropNames(env, uids, names);
  await each(uids.flatMap((u) => ["ou:" + u, "dgu:" + u, "wn:" + u, "idl:" + u, "idr:" + u]), (k) => env.SESSIONS.delete(k));
  await kick(env, deps, [...rec.ids, me], { gone: true });
  // 登記的那一筆最後才拿掉：前面斷掉的話，明天會再做一次。到這裡已經刪好了，這一筆沒拿掉也不能說沒刪成（他手上的登入代號已經不能用）
  const bye = "bye:" + me;
  if (await env.SESSIONS.get(bye).catch(() => null)) await env.SESSIONS.delete(bye).catch(() => sleep(deps.gap ?? 1100).then(() => env.SESSIONS.delete(bye))).catch((e) => console.log("who bye", String(e).slice(0, 160)));
}

/**
 * 刪除帳號。沒給 sure＝先看：{ open 要等的訂單, cut 會一起取消的, member, mall, asked 登記過了（什麼時候）, due 哪一天會刪 }。
 * sure:true 照他看到的做：cut＝他看到會取消的那幾張；later:true＝他看到的是「訂單寄出之後才刪」。要等的先登記，回 later:true；不用等的馬上刪
 */
async function erase(env, ctx, deps, b) {
  const me = await verifyToken(env, b.t);
  if (!me) return !(await goneCode(env, b.t).catch(() => false)) ? LOGIN() : b.sure === true ? J({ ok: true }) : goneNo();      // 剛剛刪好了、回應沒送到，他再按一次：是刪好了，不是登入過期
  if (b.sure === true ? !tally("who/del/" + me, WHO_LIMITS.del, 3600e3) : !tally("who/ask/" + me, WHO_LIMITS.link, 600e3)) return OFTEN();
  if ((await env.SESSIONS.get("owner")) === me) return no("老闆的帳號不能在這裡刪除", 403);
  if (b.keep === true) { await env.SESSIONS.delete("bye:" + me); return J({ ok: true, kept: true }); }
  let rec = await linksOf(env, me);
  if (b.sure === true && rec.todo.length) rec = await settle(env, deps, ctx, me, rec, true);
  const orders = await ordersOf(env, [me, ...rec.ids]), { cut, open } = goingOf(orders), ids = (a) => a.map((o) => o.id);
  const look = async (bye, more = {}) => {
    const [m, mall] = await Promise.all([memberInfo(env, me), mallIdOf(env, me).then((id) => env.SESSIONS.get("ml:" + id))]);
    return { open: ids(open), cut: ids(cut), member: m.tier !== "none", mall: !!mall, ...(bye ? { asked: bye.at, ...(bye.due ? { due: bye.due } : {}) } : {}), ...more };
  };
  if (b.sure !== true) return J({ ok: true, look: true, ...(await look(await byeOf(env, me))) });
  const saw = Array.isArray(b.cut) ? b.cut : [], fresh = ids(cut).filter((id) => !saw.includes(id));
  if (fresh.length) return no(`訂單 ${fresh.join("、")} 還沒付款，刪除帳號會一起取消。看過再按一次。`, 409, await look(await byeOf(env, me)));      // 他看過之後又下的單：不能沒說就取消
  const { done, kept } = await cutAll(env, ctx, deps, [me, ...rec.ids], cut);
  open.push(...kept);
  if (!open.length && b.later !== true) { await wipe(env, ctx, deps, me, rec, orders, done); return J({ ok: true }); }
  let bye = await byeOf(env, me);
  if (!bye) {
    bye = { at: Date.now() };
    await put(env, deps, "bye:" + me, JSON.stringify(bye));
    ctx.waitUntil(tellOwner(env, deps, `🗑 ${(await nameOf(env, me)) || guestOf(open[0]) || "客人"} 登記要刪除帳號${open.length ? `\n還沒完成的訂單：${ids(open).join("、")}` : ""}\n全部寄出兩個星期後會自動刪除，照平常出貨就好。`).catch(() => {}));
  }
  return J({ ok: true, later: true, ...(await look(bye, { cut: [] })) });
}

/**
 * 每天看一次：登記要刪除的，訂單全部做完滿 REST 的真的刪掉，再跟他說一聲（LINE 登入的；用 Google、Apple 的，下次打開 app 會說）。
 * 一次最多刪 BYES 個，剩下的明天。等了 NUDGE 還有訂單沒做完的，提醒老闆（可能寄了忘記按）。回傳刪了幾個
 */
const BYES = 3, NUDGE = 60 * DAY, SLACK = 3600e3;      // SLACK：每天看的時間會差幾秒，不能因為這樣多等一天
export async function runGoodbyes(env, ctx, deps, now = Date.now()) {
  const keys = []; let cursor, n = 0;
  do { const r = await env.SESSIONS.list({ prefix: "bye:", cursor }); keys.push(...r.keys.map((k) => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  for (const key of keys) {
    if (n >= BYES) break;
    const me = key.slice(4);
    try {
      const b = await read(env, key);
      if (!isUid(me) || !b || !(b.at > 0)) { await env.SESSIONS.delete(key); continue; }
      let rec = await linksOf(env, me);
      const { open } = goingOf(await ordersOf(env, [me, ...rec.ids]));
      if (open.length) {                 // 登記之後又買了：等那一張
        const nag = now - Math.max(b.at, b.told || 0) >= NUDGE, told = nag ? now : b.told;
        if (b.clear || nag) await put(env, deps, key, JSON.stringify({ at: b.at, ...(told ? { told } : {}) }));
        if (nag) await tellOwner(env, deps, `🗑 ${(await nameOf(env, me)) || guestOf(open[0]) || "客人"} 登記要刪除帳號很久了，還有訂單沒完成：${open.map((o) => o.id).join("、")}\n已經寄出的，記得按「已出貨」，之後才會自動刪除。`);
        continue;
      }
      if (!b.clear) { await put(env, deps, key, JSON.stringify({ at: b.at, clear: now })); continue; }
      if (now - b.clear < REST - SLACK) continue;
      if (rec.todo.length) rec = await settle(env, deps, ctx, me, rec, true);
      const uids = [me, ...rec.ids], orders = await ordersOf(env, uids), left = goingOf(orders);
      if (left.open.length) continue;
      const { done, kept } = await cutAll(env, ctx, deps, uids, left.cut);
      if (kept.length) continue;
      await wipe(env, ctx, deps, me, rec, orders, done);
      n++;
      const line = uids.find(isLine);
      if (line) await pushTo(deps, env, line, "你的 ZOARÉ 帳號和資料都刪除好了。\n\n以後想再買，再登入一次就可以，會是一個新的帳號。");
    } catch (e) { console.log("who bye", String((e && e.stack) || e).slice(0, 300)); }
  }
  return n;
}

/* ------------------------------------------------------------------ 入口 */

const POSTS = { enter, link, unlink, delete: erase };

/** /shop/auth/…：歸這裡管的回 Response，其他的回 null */
export async function handleWho(request, env, ctx, deps = {}) {
  const url = new URL(request.url), m = /^\/shop\/auth\/([a-z]+)(\/back)?$/.exec(url.pathname);
  if (url.pathname !== "/shop/auth" && !url.pathname.startsWith("/shop/auth/")) return null;
  const get = request.method === "GET", post = request.method === "POST", way = m && Object.keys(WAYS).includes(m[1]) ? m[1] : "";
  // 這幾個是瀏覽器自己走過來的，不是 app 在問：不管出什麼事都要回到 app，不能停在一行英文的白頁
  if (way && (get || post)) {
    try {
      if (m[2]) return post && way !== "line" ? await back(request, env, ctx, way) : go(landing(null, { e: "expired" }), 303);
      if (get) return await start(request, env, url, way);
    } catch (e) { console.log("who", way, String((e && e.stack) || e).slice(0, 400)); return go(landing(url.searchParams.get("app") === "1" ? { a: 1 } : null, { e: "fail" }), 303); }
  }
  if (get && m && m[1] === "ways" && !m[2]) { const app = url.searchParams.get("app") === "1"; return J({ ok: true, ...waysNow(env, app), ...(app && reviewOn(env) ? { code: true } : {}) }); }      // code：iPhone 的登入頁多一行「用代碼登入」（App Store 審查用，app-review.js）
  const act = post && m && !m[2] && Object.keys(POSTS).includes(m[1]) ? POSTS[m[1]] : null;
  if (!act) return no("找不到這個網址", 404);
  let b = null;
  try { const raw = await request.text(); if (raw.length > WHO_LIMITS.body) return no("送來的資料太大了", 413); b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return no("資料格式錯誤", 400);
  try { return await act(env, ctx, deps, b, request); }
  catch (e) { console.log("who " + m[1], String((e && e.stack) || e).slice(0, 400)); return no("系統忙線中，等幾秒再試一次", 503, { busy: true }); }
}
