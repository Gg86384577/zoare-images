// 手機通知（跳在鎖定畫面上的那一種）：商城的客人、老闆的 QBI bot 都用這一支。
//
//   push:<誰>   他打開通知的那幾台手機 [{ e 手機給的網址, p、a 加密用的鑰匙, at }]。誰＝客人的登入代號，老闆的 QBI bot 是 boss
//   push:ids    有誰打開了 { 誰: 1 }。沒有人打開的時候，每一則訊息只多看這一格
//   push:key    我們自己的鑰匙（第一次用到才產生，只放在資料庫）
//
// 接在送 LINE 的最後一關（worker.js 的 lineApi）：本來要傳給誰的，他的手機也跳一則。LINE 照傳，兩邊互不影響；這裡出錯也不能擋到 LINE。
// 內容照規定加密（RFC 8291），經過 Apple、Google 的時候看不到寫什麼。
import { read, put } from "./app-near.js";
import { isLine, isUid, whoNow } from "./who-id.js";
import { noteOf } from "./app-inbox.js";

export const PUSH = { each: 6, most: 40, title: 60, text: 180, ms: 6000, ttl: 24 * 3600 };
const te = new TextEncoder(), list = (x) => (Array.isArray(x) ? x : []);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const raw = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of a) { out.set(x, at); at += x.length; } return out; };
/** 只送到手機系統自己的通知主機：網址是手機交上來的，不能拿來叫我們去連別的地方 */
const HOST = /^(?:[\w-]+\.)*push\.apple\.com$|^fcm\.googleapis\.com$|^(?:[\w-]+\.)*push\.services\.mozilla\.com$|^(?:[\w-]+\.)*notify\.windows\.com$/;
const okSub = (s) => { try { const u = new URL(s.e); return u.protocol === "https:" && !u.port && !u.username && HOST.test(u.hostname) && s.e.length < 1000 && raw(s.p).length === 65 && raw(s.a).length === 16; } catch { return false; } };

/* ------------------------------------------------------------------ 鑰匙、加密 */

const CURVE = { name: "ECDSA", namedCurve: "P-256" };
async function ourKey(env, now) {
  const had = (await read(env, ["push:key"], now)).get("push:key");
  if (had?.j && had.k) return had;
  const pair = await crypto.subtle.generateKey(CURVE, true, ["sign", "verify"]);
  return put(env, "push:key", { j: await crypto.subtle.exportKey("jwk", pair.privateKey), k: b64(await crypto.subtle.exportKey("raw", pair.publicKey)) }, 0, now);
}
/** 證明是我們送的。sub 寫網站的網址，不寫老闆的信箱 */
async function pass(key, endpoint, site, now) {
  const part = (x) => b64(te.encode(JSON.stringify(x))), text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const k = await crypto.subtle.importKey("jwk", key.j, CURVE, false, ["sign"]);
  return `vapid t=${text}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(text)))}, k=${key.k}`;
}
async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8));
}
/** 把內容鎖起來，只有那一台手機打得開 */
export async function seal(sub, text) {
  const ua = raw(sub.p), EC = { name: "ECDH", namedCurve: "P-256" }, mine = await crypto.subtle.generateKey(EC, true, ["deriveBits"]), me = new Uint8Array(await crypto.subtle.exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, EC, false, []) }, mine.privateKey, 256));
  const ikm = await hkdf(raw(sub.a), shared, join(te.encode("WebPush: info\0"), ua, me), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), join(te.encode(text), new Uint8Array([2])));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), me, new Uint8Array(body));
}

/* ------------------------------------------------------------------ 誰的哪幾台手機 */

const K = (who) => "push:" + who;
const idsOf = async (env, now) => (await read(env, ["push:ids"], now)).get("push:ids") || {};
const subsOf = async (env, who, now) => list((await read(env, [K(who)], now)).get(K(who))?.list);
async function keep(env, who, subs, now) {
  await put(env, K(who), { list: subs }, subs.length ? 400 : 1, now);
  const { z, ...ids } = await idsOf(env, now);
  if (!!ids[who] === subs.length > 0) return;
  if (subs.length) ids[who] = 1; else delete ids[who];
  await put(env, "push:ids", ids, 0, now);
}

/** 送給一個人的每一台手機。那一台已經關掉通知、鑰匙換過了（404、410、403）就拿掉。回傳送到幾台 */
async function toPhones(env, who, note, { now, hit, site }) {
  const subs = await subsOf(env, who, now);
  if (!subs.length) return 0;
  const key = await ourKey(env, now), gone = [], text = JSON.stringify(note);
  const ok = await Promise.all(subs.map(async (s) => {
    try {
      const r = await hit(s.e, { method: "POST", signal: AbortSignal.timeout(PUSH.ms), headers: { authorization: await pass(key, s.e, site, now), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(PUSH.ttl), urgency: "high" }, body: await seal(s, text) });
      if ([403, 404, 410].includes(r.status)) gone.push(s.e); else if (!r.ok) console.log("push", r.status);
      return r.ok;
    } catch (e) { console.log("push", String(e).slice(0, 120)); return false; }
  }));
  if (gone.length) await keep(env, who, (await subsOf(env, who, now)).filter((s) => !gone.includes(s.e)), now);
  return ok.filter(Boolean).length;
}

/* ------------------------------------------------------------------ 本來要傳 LINE 的那一則 → 手機上的通知 */

const cut = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : s; };
/** 老闆的：第一行當標題，剩下的當內容。網址那幾行不放（點下去就打開 QBI bot，後台的鑰匙也不會出現在鎖定畫面上） */
export function bossNote(messages) {
  const text = list(messages).map((m) => (m?.type === "text" ? m.text : m?.altText) || "").join("\n");
  const rows = text.split("\n").map((x) => x.trim()).filter((x) => x && !/https?:\/\//.test(x));
  return rows.length ? { t: cut(rows[0], PUSH.title), x: cut(rows.slice(1).join("\n"), PUSH.text), u: "/desk/" } : null;
}
/** 客人的：跟 app 裡的通知同一份整理（廠商名遮掉、LINE 才用得到的字拿掉） */
export function guestNote(messages) {
  const n = noteOf(messages);
  return n ? { t: cut(n.t, PUSH.title), x: cut(n.x || "", PUSH.text), u: n.p ? `/app/?p=${n.p}` : n.go === "wish" ? "/app/?go=wish" : n.o ? "/app/?go=me" : "/app/" } : null;
}
/** 送 LINE 的時候一起叫。不丟錯誤；沒有人打開通知就只看一格 */
export async function pushAlso(env, path, payload, { now = Date.now(), hit = fetch, site = "https://line.me" } = {}) {
  try {
    if (!env.SESSIONS || !payload || payload.notificationDisabled || !/^\/v2\/bot\/message\/(?:push|multicast)$/.test(path)) return 0;
    const ids = await idsOf(env, now);
    if (!Object.keys(ids).some((k) => k !== "z")) return 0;
    const owner = ids.boss ? await env.SESSIONS.get("owner") : "", all = new Set();
    for (const u of Array.isArray(payload.to) ? payload.to : [payload.to]) {
      if (u && u === owner) { all.add("boss"); continue; }
      const who = ids[u] || !isUid(u) || isLine(u) ? u : await whoNow(env, u);      // 後來跟 LINE 合在一起的帳號
      if (ids[who] === 1) all.add(who);
    }
    if (!all.size) return 0;
    const mine = bossNote(payload.messages), theirs = guestNote(payload.messages);
    const sent = await Promise.all([...all].slice(0, PUSH.most).map((who) => { const note = who === "boss" ? mine : theirs; return note ? toPhones(env, who, note, { now, hit, site }) : 0; }));
    return sent.reduce((a, b) => a + b, 0);
  } catch (e) { console.log("push also", String((e && e.stack) || e).slice(0, 200)); return 0; }
}

/* ------------------------------------------------------------------ 手機按「打開通知」「關掉」 */

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
/**
 * POST {}                     → { k } 我們的鑰匙，手機要拿它去登記
 * POST { sub, hello }         → 記下這一台。hello＝剛打開的：馬上送一則，他才知道真的會響
 * POST { off: 手機給的網址 }   → 這一台不要了
 */
export async function pushApi(request, env, who, { now = Date.now(), hit = fetch } = {}) {
  let b; try { b = await request.json(); } catch { b = null; }
  if (!b || typeof b !== "object") return J({ ok: false, error: "沒有收到東西，請再試一次。" }, 400);
  const site = new URL(request.url).origin, { k } = await ourKey(env, now);
  if (b.off) { const was = await subsOf(env, who, now); if (was.some((s) => s.e === b.off)) await keep(env, who, was.filter((s) => s.e !== b.off), now); return J({ ok: true, k }); }
  if (!b.sub) return J({ ok: true, k });
  const sub = { e: String(b.sub.endpoint || ""), p: String(b.sub.keys?.p256dh || ""), a: String(b.sub.keys?.auth || "") };
  if (!okSub(sub)) return J({ ok: false, error: "這支手機的通知登記不起來，請再按一次。" }, 400);
  await keep(env, who, [{ ...sub, at: now }, ...(await subsOf(env, who, now)).filter((s) => s.e !== sub.e)].slice(0, PUSH.each), now);
  const sent = b.hello ? await toPhones(env, who, { t: "通知打開了", x: who === "boss" ? "有事要你決定、做好了，都會跳在這裡。" : "付款、到貨、出貨，都會跳在這裡。", u: who === "boss" ? "/desk/" : "/app/" }, { now, hit, site }) : 0;
  return J({ ok: true, k, sent });
}
/** 兩個帳號合在一起：手機也跟過去 */
export async function movePush(env, from, to, now = Date.now()) {
  const was = await subsOf(env, from, now);
  if (!was.length) return;
  await keep(env, to, [...was, ...(await subsOf(env, to, now)).filter((s) => !was.some((x) => x.e === s.e))].slice(0, PUSH.each), now);
  await keep(env, from, [], now);
}
/** 帳號刪掉了 */
export async function dropPush(env, who, now = Date.now()) { if ((await subsOf(env, who, now)).length) await keep(env, who, [], now); await env.SESSIONS.delete(K(who)); }
