// 真的伺服器程式（資料放記憶體），給假的 iPhone（phone.mjs）連。Google、Apple、LINE 是假的：憑證真的簽名，伺服器真的驗。
import { handleShop, sign } from "../../../shop.js";
import { adminLink, handleAdmin } from "../../../admin.js";
import { handleDaigou } from "../../../daigou.js";
import { handleWomen } from "../../../women.js";
import { handleAppApi } from "../../../app-live.js";
import { handleWho, forgetKeys } from "../../../app-who.js";
import { handleMallApi } from "../../../app-mall.js";
import { handleWishApi } from "../../../app-wish.js";
import { holdPush, forgetRecent, WAIT } from "../../../app-inbox.js";
import { tallyReset } from "../../../app-tally.js";
import { handleReview, reviewHash, reviewRoom } from "../../../app-review.js";
import { pubKey } from "../../../mask.js";

export const HOST = "https://shop.test", ANN = "U" + "a".repeat(32), BEA = "U" + "b".repeat(32), OWNER = "U" + "d".repeat(32);
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "https://img.test/k.jpg" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 1000, v: 900, c0: 700, moq: "4", pack: "4 個起", st: "", pb: { c: "JPY", d: 3000 }, img: "https://img.test/n.jpg" },
];
export const PEN = pubKey("Kamio 文具|K-1"), CHARM = pubKey("Nakajima 吊飾|N-1");

const keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" }, b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
/** Google、Apple 簽過名的憑證 */
export async function jwt(way, sub, nonce, more = {}) {
  const now = Math.floor(Date.now() / 1000), body = `${b64({ alg: "RS256", kid: "k1" })}.${b64({ iss: way === "google" ? "https://accounts.google.com" : "https://appleid.apple.com", aud: way === "google" ? "g-client" : "tw.test.app", sub, nonce, iat: now, exp: now + 600, ...more })}`;
  return `${body}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
}

/** App Store 審查用的代碼（server({ review: true }) 才有開） */
/** 一個代購商品，兩款裡只有一款限購。要用的時候 server({ more: DAIGOU }) */
export const RING = "KR0101", DAIGOU = { "dg:idx": JSON.stringify([RING]), "dg:rates": JSON.stringify({ manual: { JPY: 0.22, KRW: 0.024 }, day: "2099-01-01" }), ["dg:p:" + RING]: JSON.stringify({ id: RING, name: "韓國限定 毛絨鑰匙圈", ip: "韓國代購", cur: "KRW", price: 18000,
  variants: [{ name: "奶油", limit: 0 }, { name: "可可", limit: 2 }], totalLimit: 0, saleAt: "", publishAt: "", closeAt: "", rules: "下單後不能取消。", mode: "buy" }) };
export const CODE = "ABCDE-23456-FGHJK-789MN", REVIEW = await reviewHash(CODE);
/** items＝商品檔（不給就是兩樣測試商品）；more＝資料庫裡另外先放好的 */
export function server({ ways = true, review = false, items = ITEMS, more = {} } = {}) {
  const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), "dg:seeded": "1", "dg:idx": "[]", "dg:rates": JSON.stringify({ manual: { JPY: 0.22 }, day: "2099-01-01" }),
    ["tier:" + ANN]: "vip", ["tx:" + ANN]: String(Date.now() + 20 * 864e5), ["wn:" + ANN]: "小安", ["wn:" + BEA]: "小貝", ...more })), meta = new Map();
  const env = { LINE_CHANNEL_SECRET: "test", ...(review ? { APP_REVIEW: REVIEW, APP_REVIEW_UNTIL: "2099-12-31" } : {}), ...(ways ? { GOOGLE_CLIENT_ID: "g-client", APPLE_APP_IDS: "tw.test.app" } : {}), SESSIONS: {
    get: async (k, as) => { const one = (x) => { const v = m.get(x) ?? null; return as === "json" && v ? JSON.parse(v) : v; }; return Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k); },
    put: async (k, v, o) => { m.set(k, v instanceof ReadableStream ? await new Response(v).text() : String(v)); if (o?.metadata) meta.set(k, o.metadata); }, delete: async (k) => { m.delete(k); },
    getWithMetadata: async (k, as) => ({ value: !m.has(k) ? null : as === "stream" ? new Response(m.get(k)).body : m.get(k), metadata: meta.get(k) || null }),
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const jobs = [], ctx = { waitUntil: (p) => jobs.push(p.catch(() => {})) };
  /** 真的傳出去的 LINE：給誰、寫什麼 */
  const sent = [], say = (body) => { if (body?.to) sent.push({ to: body.to, text: (body.messages || []).map((x) => x.text || x.altText || "").join("\n") }); };
  const deps = { loadCatalog: async () => items, isExpired: () => false, displayName: async (e, u) => m.get("wn:" + u) || "小安", lineApi: async (e, path, body) => { const held = await holdPush(env, path, body); if (!held) say(body); return held?.res || { ok: true }; }, ver: "t", catStamp: async () => "t", gap: 0 };
  /** LINE 這一次登入的是誰；how(路徑)：""＝正常｜"dead"＝沒送到｜"lost"＝做完了、回應沒回來｜"busy"＝在忙｜"slow"＝慢半秒才回 */
  const s = { m, env, sent, line: ANN, how: () => "", asked: [], ids: () => [...m.keys()] };
  const serve = async (rq) => {                             // 順序跟 worker.js 一樣
    const url = new URL(rq.url), p = url.pathname, room = await reviewRoom(rq, env, url), e = room ? room.env : env, d = room ? { ...deps, lineApi: room.lineApi } : deps;
    const r = p.startsWith("/admin") ? await handleAdmin(rq, env, ctx, deps) : p.startsWith("/women") ? handleWomen(rq) : p.startsWith("/daigou") ? await handleDaigou(rq, e, ctx, d)
      : (await handleReview(rq.clone(), env, ctx, deps, url, room)) || (await handleAppApi(rq.clone(), e, ctx, d)) || (await handleWho(rq.clone(), e, ctx, d)) || (await handleMallApi(rq.clone(), e, ctx, d)) || (await handleWishApi(rq.clone(), e, ctx, d)) || (await handleShop(rq, e, ctx, d));
    while (jobs.length) await Promise.all(jobs.splice(0));
    return r;
  };
  s.serve = serve;
  globalThis.fetch = async (input) => {                     // 伺服器自己要連出去的：全部是假的
    const u = new URL(String(input?.url || input));
    if (u.host === "api.line.me") return Response.json(u.pathname === "/v2/profile" ? { userId: s.line, displayName: s.m.get("wn:" + s.line) } : { client_id: "2011841725" });
    if (u.href === "https://www.googleapis.com/oauth2/v3/certs" || u.href === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [jwk] });
    throw new Error("沒有假的：" + u.href);
  };
  s.net = async (method, url, body, headers) => {
    const p = new URL(url).pathname, how = s.how(p);
    s.asked.push(p);
    if (how === "dead") return null;
    if (how === "slow") await new Promise((ok) => setTimeout(ok, 500));
    if (how === "busy") return { status: 503, text: JSON.stringify({ ok: false, busy: true, error: "系統忙線中，等幾秒再試一次" }) };
    const r = await serve(new Request(url, { method, headers: { ...headers, ...(body ? { "content-length": String(Buffer.byteLength(body)) } : {}) }, body: method === "GET" ? undefined : body })), text = await r.text();
    return how === "lost" ? null : { status: r.status, text, headers: Object.fromEntries(r.headers) };
  };
  /** 系統的登入視窗：打開 app 給的網址，在 Google／LINE 登入好（why＝按了取消），回傳 zoare://login?… */
  s.away = async (open, sub, { why = "", name = "王小明" } = {}) => {
    const way = new URL(open).pathname.split("/").at(-1), to = new URL((await serve(new Request(open))).headers.get("location"));
    if (to.protocol === "zoare:") return to.href;
    if (way === "line") return (await (await serve(new Request(`${HOST}/shop/liff-auth`, { method: "POST", body: JSON.stringify({ at: "x", w: to.searchParams.get("w") }) }))).json()).url;
    const back = await serve(new Request(`${HOST}/shop/auth/${way}/back`, { method: "POST", body: new URLSearchParams({ state: to.searchParams.get("state"), ...(why ? { error: why } : { id_token: await jwt(way, sub, to.searchParams.get("nonce"), { name, ...(way === "apple" && { aud: env.APPLE_WEB_ID }) }) }) }) }));
    return back.headers.get("location");
  };
  s.token = async (uid = ANN) => `${uid}.${await sign(env, uid)}`;
  /** 老闆傳「後台」拿到的那把鑰匙 */
  s.key = async () => new URL(await adminLink(env, OWNER)).searchParams.get("t");
  WAIT.ms = 1; forgetKeys(); tallyReset(); forgetRecent();
  return s;
}
