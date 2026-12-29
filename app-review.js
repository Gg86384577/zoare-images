// App Store 審查用的帳號
// Apple 規定：要登入才看得到東西的 app，送審的時候要給審查的人一組進得去的帳號。
//
// 審查的人在 iPhone 的登入頁按「用代碼登入」，進來是一位 VIP，有兩張已經寄到的示範訂單。他看得到真的商品、真的湊單進度，
// 可是他在裡面做的每一件事都另外放一區，店裡一筆都動不到：
//   讀　　先看他自己那一區，沒有再看真的
//   寫　　一律寫在那一區（鑰匙前面多 rv:），三十天自己清掉；店裡共用的（訂單清單、湊單進度、限量剩幾個…）寫了不算
//   通知　不傳 LINE，老闆不會收到「新訂單」；給他自己的照樣出現在 app 的「通知」
//   登入　那一區簽名用的密碼不一樣：他的登入代號拿到外面沒有用，客人的拿進來也沒有用
// 誰會走進來：網址、標頭、送來的內容裡有他的代號（或他那家商城的代號）的。一般客人不會有。
//
// 代碼不寫在這裡。設定裡的 APP_REVIEW 是它的 sha256，看到也倒推不回去；APP_REVIEW_UNTIL 是最後一天（像 2028-12-31）。
// 兩個都有、還沒過期才有這個入口；拿掉其中一個就整個沒有這回事。做一組新的：node tools/review-code.mjs

import { SHOP_BASE, fixQty, handleShop, isWomenLine, loginCode, shopOwnerCommand, slim } from "./shop.js";
import { sizeOf, styleOf } from "./women.js";
import { holdPush } from "./app-inbox.js";
import { mallCode } from "./app-mall.js";
import { getMany } from "./kv-read.js";
import { tally } from "./app-tally.js";

const DAY = 86400e3, PRE = "rv:", GONE = "\u0000gone", KEEP = 30 * 86400, NAME = "審查員";
export const REVIEW_LIMITS = { tries: 12, body: 4000 };
const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** 代碼 → 設定裡放的那一串。大小寫、空格、橫線都不管 */
export const reviewHash = (code) => hex("zoare-review:" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));

/** 這個入口現在開著嗎 */
export const reviewOn = (env, now = Date.now()) => /^[0-9a-f]{64}$/.test(env.APP_REVIEW || "") && /^\d{4}-\d\d-\d\d$/.test(env.APP_REVIEW_UNTIL || "") && now < Date.parse(env.APP_REVIEW_UNTIL + "T23:59:59+08:00") && !!env.SESSIONS && !!env.LINE_CHANNEL_SECRET;
const who = (env) => "A" + env.APP_REVIEW.slice(0, 32);

/* ------------------------------------------------------------------ 另外放的那一區 */

/** 店裡大家共用的那幾筆（沒有寫是誰的）：他看得到，寫了不算 */
const SHARED = /^[^:]+$|^dg:(?:idx|orders|rates|catver)$/;
/** 跟真的資料庫用起來一樣，只是寫的都在 rv: 那一區。wrote：這一次請求裡剛寫的，馬上讀得到（資料庫有時要等一下才看得到新的） */
export function apart(kv) {
  const wrote = new Map(), pick = (mine, real) => (mine === GONE ? null : mine ?? real);
  return {
    async get(k, as) {
      const many = Array.isArray(k), keys = many ? k : [k], old = keys.filter((x) => !wrote.has(x)), got = old.length ? await getMany({ SESSIONS: kv }, old.flatMap((x) => [PRE + x, x])) : new Map();
      const one = (x) => { const v = pick(wrote.has(x) ? wrote.get(x) : got.get(PRE + x), got.get(x)) ?? null; return as === "json" && v ? JSON.parse(v) : v; };
      return many ? new Map(keys.map((x) => [x, one(x)])) : one(k);
    },
    async getWithMetadata(k, as) {
      const mine = await kv.getWithMetadata(PRE + k, as);
      if (mine && mine.metadata && mine.metadata.none) return { value: null, metadata: null };
      return mine && mine.value !== null ? mine : kv.getWithMetadata(k, as);
    },
    async put(k, v, o = {}) {
      if (SHARED.test(k)) return;
      if (typeof v === "string") wrote.set(k, v); else wrote.delete(k);
      await kv.put(PRE + k, v, { ...o, expirationTtl: Math.min(o.expirationTtl || KEEP, KEEP) });
    },
    async delete(k) { if (SHARED.test(k)) return; wrote.set(k, GONE); await kv.put(PRE + k, GONE, { expirationTtl: KEEP, metadata: { none: 1 } }); },
    /** 只列他自己那一區的 */
    async list(o = {}) {
      const r = await kv.list({ ...o, prefix: PRE + (o.prefix || "") });
      return { ...r, keys: r.keys.filter((k) => !(k.metadata && k.metadata.none)).map((k) => ({ ...k, name: k.name.slice(PRE.length) })) };
    },
  };
}
const roomOf = (env) => Object.assign(Object.create(env), { SESSIONS: apart(env.SESSIONS), LINE_CHANNEL_SECRET: env.LINE_CHANNEL_SECRET + ":review" });
/** 不傳 LINE。給他自己的放進 app 的「通知」 */
const quiet = (room) => async (e, path, payload) => { const held = await holdPush(room, path, payload).catch(() => null); return (held && held.res) || J({}); };

/** 送來的內容，開頭有沒有這幾個字。app 一律把登入代號（t）、店的代號（m）放在最前面，後面可能是好幾張照片：看開頭就好，不用整包拆開 */
const HEAD = 4096;
async function carries(request, words) {
  if (!request.body) return false;
  const reader = request.clone().body.getReader(), read = new TextDecoder("latin1");
  let text = "";
  while (text.length < HEAD) { const { done, value } = await reader.read(); if (done) break; text += read.decode(value.subarray(0, HEAD), { stream: true }); }
  reader.cancel().catch(() => {});
  return words.some((w) => text.includes(w));
}
/** 這一次是審查用的帳號來的嗎。是就給那一區的 { env, lineApi }，不是就 null（一般客人全部是 null，一個字都不變） */
export async function reviewRoom(request, env, url) {
  if (!reviewOn(env)) return null;
  const room = roomOf(env), me = who(env), words = [me, await mallCode(room, me)], hit = (s) => !!s && words.some((w) => s.includes(w));
  // 搬家那一包（/shop/bag）很大，登入代號一定在標頭，不用拆開看
  const come = hit(url.search) || hit(request.headers.get("x-shop")) || (request.method === "POST" && url.pathname !== "/shop/bag" && (await carries(request, words)));
  return come ? { env: room, lineApi: quiet(room) } : null;
}

/* ------------------------------------------------------------------ 用代碼登入 */

/** 示範訂單：一張日本批發、一張女裝，都已經寄到了。跟客人下單、老闆按已付款、已出貨走同一段程式，所以長得跟真的一樣 */
async function samples(room, ctx, deps, t) {
  const list = slim(await deps.loadCatalog(room), deps.isExpired).filter((x) => x.v > 0 && x.img && !x.mem && !x.inq && !x.clr && !/預購|售完|停產/.test(x.st || ""));
  // 日本批發：同一家廠商的三樣（挑商品最多的那一家）；女裝：兩款，各兩件
  const groups = new Map(); for (const x of list) if (!x.hid && !isWomenLine(x)) groups.set(x.b, [...(groups.get(x.b) || []), x]);
  const jp = [...groups.values()].sort((p, q) => q.length - p.length)[0] || [], styles = new Map(); for (const x of list) { const s = isWomenLine(x) && styleOf(x.k); if (s && !styles.has(s.id)) styles.set(s.id, x); }
  const buy = (x, q) => ({ k: x.k, q: fixQty(x, "vip", q), ...(isWomenLine(x) ? { v: sizeOf(x.k) } : {}) });
  const form = { name: NAME, phone: "0900000000", addr: "7-11 示範門市", pay: "LINE Pay" };
  for (const [plat, items, days] of [["women", [...styles.values()].slice(0, 2).map((x) => buy(x, 2)), 9], ["jp", jp.slice(0, 3).map((x) => buy(x, 1)), 24]]) {
    if (!items.length) continue;
    const r = await handleShop(new Request(SHOP_BASE + "/shop/order", { method: "POST", body: JSON.stringify({ t, plat, items, form }) }), room, ctx, deps).then((x) => x.json()).catch((e) => ({ error: String(e) }));
    if (!r.ok) { console.log("review sample", plat, String(r.error || "").slice(0, 160)); continue; }
    for (const act of ["已付款", "已出貨 示範"]) await shopOwnerCommand(room, `${r.id} ${act}`, deps);
    // 日期往前推：看起來是之前買的，不是剛剛一秒鐘走完
    const o = JSON.parse(await room.SESSIONS.get("o:" + r.id)), at = (n) => new Date(Date.now() + 8 * 3600e3 - n * DAY).toISOString().slice(0, 16).replace("T", " ");
    o.at = at(days); o.paidAt = at(days - 0.2); for (const m of Object.keys(o.sh || {})) o.sh[m].at = at(2);
    if (o.status === "已出貨") o.doneAt = at(2);
    await room.SESSIONS.put("o:" + r.id, JSON.stringify(o));
  }
}

/** POST /shop/auth/code { code } → { ok, t, name, way }；其他網址回 null。inside＝reviewRoom 的結果：已經進來的人，不能接 LINE、Google（接了會把真的客人帳號搬進來） */
export async function handleReview(request, env, ctx, deps, url, inside = null) {
  if (inside && /^\/shop\/auth\/(?:link|unlink)$/.test(url.pathname)) return J({ ok: false, error: "這是審查用的帳號，不能接別種登入" }, 403);
  if (url.pathname !== "/shop/auth/code" || request.method !== "POST" || !reviewOn(env)) return null;
  if (!tally("review/" + (request.headers.get("cf-connecting-ip") || ""), REVIEW_LIMITS.tries, 600e3)) return J({ ok: false, busy: true, error: "試太多次了，等幾分鐘再試" }, 429);
  let code = ""; try { const raw = await request.text(); code = raw.length > REVIEW_LIMITS.body ? "" : JSON.parse(raw).code; } catch (e) { /* 不是我們的 app 送來的 */ }
  if ((await reviewHash(code)) !== env.APP_REVIEW) return J({ ok: false, error: "代碼不對，再看一次" }, 400);
  const room = roomOf(env), me = who(env), kv = room.SESSIONS;
  await Promise.all([kv.put("tier:" + me, "vip"), kv.put("tx:" + me, String(Date.now() + KEEP * 1000)), kv.put("wn:" + me, NAME)]);
  const t = await loginCode(room, me);
  if (!JSON.parse((await kv.get("ou:" + me)) || "[]").length) await samples(room, ctx, { ...deps, lineApi: quiet(room), displayName: async () => NAME }, t).catch((e) => console.log("review samples", String((e && e.stack) || e).slice(0, 300)));
  return J({ ok: true, t, name: NAME, way: "apple" });
}
