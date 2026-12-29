// 登入（LINE、Google、Apple）、帳號合在一起、刪除帳號。Google、Apple、LINE 的伺服器都是假的，不連網路
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { handleWho, settle, linksOf, memberPlan, finished, goingOf, runGoodbyes, REST, forgetKeys, waysNow, WHO_LIMITS } from "./app-who.js";
import { halfOf, seal, unseal, uidOf, ticketFor, whoNow, isUid, isLine } from "./who-id.js";
import { handleAppApi } from "./app-live.js";
import { handleShop, shopOwnerCommand, sign, shopLink, verifyToken, memberInfo } from "./shop.js";
import { handleWishApi, wishAdmin, wishList } from "./app-wish.js";
import { handleMallApi, mallIdOf, forgetMallBooks } from "./app-mall.js";
import { handleDaigou } from "./daigou.js";
import { handleWomen } from "./women.js";
import { handleAdmin, buildData } from "./admin.js";
import { holdPush, notesOf, forgetRecent, WAIT } from "./app-inbox.js";
import { tallyReset } from "./app-tally.js";
import { pubKey } from "./mask.js";
import worker from "./worker.js";

console.log = () => {};
WAIT.ms = 1;
const LINE = "U" + "a".repeat(32), LINE2 = "U" + "b".repeat(32), OWNER = "U" + "d".repeat(32), HOST = "https://shop.test";
const PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SET = { GOOGLE_CLIENT_ID: "g-client.apps.example", APPLE_WEB_ID: "tw.test.web", APPLE_APP_IDS: "tw.test.app, tw.test.beta" };
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 1000, v: 900, c0: 700, moq: "4", pack: "4 個起", st: "", pb: { c: "JPY", d: 3000 }, img: "" },
];
const K = { pen: pubKey("Kamio 文具|K-1"), charm: pubKey("Nakajima 吊飾|N-1") };
const TOY = { id: "TT0001", name: "測試公仔", mode: "buy", cur: "JPY", price: 2000, variants: [{ name: "A 款", limit: 0 }], totalLimit: 0, saleAt: "", publishAt: "", closeAt: "", rules: "", imgs: [] };
const DAY = 86400e3, ym = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);

/* ------------------------------------------------------------------ 假的 Google、Apple、LINE */

const b64 = (x) => Buffer.from(typeof x === "string" ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : JSON.stringify(x)).toString("base64url");
const RSA = { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
const keys = {}, net = { down: false, asked: [], line: {}, codes: {}, revoked: [] };
before(async () => { for (const k of ["google", "apple", "thief", "next"]) keys[k] = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]); });
const jwk = async (name, kid) => ({ ...(await crypto.subtle.exportKey("jwk", keys[name].publicKey)), kid, alg: "RS256", use: "sig" });
/** 對方簽的憑證。by＝誰的鑰匙簽的 */
async function jwt(claims, { by, kid = by, alg = "RS256" }) {
  const body = `${b64({ alg, kid, typ: "JWT" })}.${b64(claims)}`;
  return `${body}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys[by].privateKey, new TextEncoder().encode(body)))}`;
}
globalThis.fetch = async (input, init) => {
  const rq = new Request(input, init), u = new URL(rq.url), J = (x, status = 200) => Response.json(x, { status });
  net.asked.push(u.host + u.pathname);
  if (net.down) throw new TypeError("network");
  if (u.href === "https://www.googleapis.com/oauth2/v3/certs") return J({ keys: [await jwk("google", net.googleKid || "google")] });
  if (u.href === "https://appleid.apple.com/auth/keys") return J({ keys: [await jwk("apple", "apple")] });
  if (u.pathname === "/auth/token") { const f = new URLSearchParams(await rq.text()); net.appleAsk = Object.fromEntries(f); return net.codes[f.get("code")] ? J({ refresh_token: net.codes[f.get("code")] }) : J({ error: "invalid_grant" }, 400); }
  if (u.pathname === "/auth/revoke") { net.revoked.push(Object.fromEntries(new URLSearchParams(await rq.text()))); return new Response(""); }
  // LINE：at＝「誰」的 access token；id＝「誰」的 ID token
  if (u.pathname === "/oauth2/v2.1/verify" && rq.method === "GET") { const w = net.line[u.searchParams.get("access_token")]; return w ? J({ client_id: w.cid || "2011841725" }) : J({ error: "invalid" }, 400); }
  if (u.pathname === "/v2/profile") { const w = net.line[rq.headers.get("authorization").slice(7)]; return w ? J({ userId: w.uid, displayName: w.name }) : J({}, 401); }
  if (u.pathname === "/oauth2/v2.1/token") { const w = new URLSearchParams(await rq.text()).get("code"); return net.line[w] ? J({ id_token: "id-" + w }) : J({ error: "bad code" }, 400); }
  if (u.pathname === "/oauth2/v2.1/verify") { const f = new URLSearchParams(await rq.text()), w = net.line[f.get("id_token").replace(/^id-/, "")]; return w ? J({ aud: f.get("client_id"), sub: w.uid, name: w.name }) : J({ error: "bad id" }, 400); }
  if (/^\/v2\/bot\/message\//.test(u.pathname)) { net.pushed = [...(net.pushed || []), { path: u.pathname, ...(await rq.json()) }]; return J({}); }
  if (/^\/v2\/bot\/profile\//.test(u.pathname)) return J({ displayName: "LINE 上的名字" });
  if (/catalog\.json/.test(u.pathname)) return J([]);
  return J({}, 404);
};

/* ------------------------------------------------------------------ 假的資料庫、整個伺服器 */

/** trip.at＝第幾次寫（或刪）會壞掉；同一次會連壞 trip.times 次（寫一筆會自己再試一次，所以要連壞兩次才是真的寫不進去） */
function setup(extra = {}, more = {}) {
  forgetMallBooks(); forgetRecent(); forgetKeys(); tallyReset(); Object.assign(net, { down: false, asked: [], line: {}, codes: {}, revoked: [], pushed: [], googleKid: "" });
  const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), "dg:seeded": "1", "dg:idx": '["TT0001"]', "dg:p:TT0001": JSON.stringify(TOY), "dg:rates": JSON.stringify({ manual: { JPY: 0.22 }, day: "2099-01-01" }), ["wn:" + LINE]: "小晴", ["wn:" + LINE2]: "小貝", ...extra }));
  const meta = new Map(), trip = { at: 0, times: 2, n: 0, get: null }, hit = () => { trip.n++; if (trip.at && trip.n >= trip.at && trip.n < trip.at + trip.times) throw new Error("KV failed: 500"); };
  const one = (k) => { if (trip.get && trip.get(k)) throw new Error("KV GET failed: 500"); return m.get(k) ?? null; };
  const env = { LINE_CHANNEL_SECRET: "test-secret", ...SET, ...more, SESSIONS: {
    get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k)),
    put: async (k, v, o = {}) => { hit(); m.set(k, String(v)); if (o.metadata) meta.set(k, o.metadata); else meta.delete(k); },
    delete: async (k) => { hit(); m.delete(k); meta.delete(k); },
    getWithMetadata: async (k) => ({ value: one(k), metadata: meta.get(k) ?? null }),
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: meta.get(name) })), list_complete: true }) } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p.catch(() => {})) };
  const idle = async () => { while (jobs.length) await Promise.all(jobs.splice(0)); };
  const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, ver: "t", catStamp: async () => "t", gap: 0, displayName: async (e, u) => (isLine(u) ? m.get("wn:" + u) || "LINE 客人" : `${m.get("wn:" + u) || "客人"}（${u[0] === "G" ? "Google" : "Apple"}）`),
    lineApi: async (e, path, body) => { const h = await holdPush(env, path, body); if (h && h.res) return h.res; const b = h ? h.payload : body; sent.push({ to: b.to, text: b.messages.map((x) => x.text || "").join("\n") }); return { ok: true }; } };
  const tok = async (uid) => uid + "." + (await sign(env, uid));
  /** 一次請求走一遍：跟 worker.js 的順序一樣 */
  const ask = async (path, init = {}) => {
    const rq = () => new Request(HOST + path, init), p = path.split("?")[0];
    const r = p.startsWith("/admin") ? await handleAdmin(rq(), env, ctx, deps) : p.startsWith("/daigou") ? await handleDaigou(rq(), env, ctx, deps) : (await handleAppApi(rq(), env, ctx, deps)) || (await handleWho(rq(), env, ctx, deps)) || (await handleMallApi(rq(), env, ctx, deps)) || (await handleWishApi(rq(), env, ctx, deps)) || (await handleShop(rq(), env, ctx, deps));
    await idle(); return r;
  };
  const post = async (path, body) => { const r = await ask(path, { method: "POST", body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  /** 用這個登入代號做事 */
  const as = (t) => ({ t, app: async () => (await ask("/shop/app?t=" + t)).json(), post: (path, body = {}) => post(path, { t, ...body }),
    order: async (items, more = {}) => { const r = await post("/shop/order", { t, items, plat: "jp", form: { name: "王小明", phone: "0912345678", addr: "測試門市", note: "請輕放", pay: "轉帳" }, ...more }); assert.equal(r.ok, true, r.error); return r.id; },
    proxy: async (q = 1) => { const p = (await (await ask("/daigou/api/products")).json()).products[0], r = await post("/daigou/api/order", { t, pid: p.id, items: [{ v: 0, q }], agree: true, rv: p.rv, form: { name: "王小明", phone: "0912345678", addr: "測試門市", note: "", pay: "轉帳" } }); assert.equal(r.ok, true, r.error); return r.id; },
    wish: async (text, more = {}) => { const r = await post("/shop/wish", { t, zone: "jp", text, qty: 10, when: "week", ...more }); assert.equal(r.ok, true, r.error); return r.wish.id; } });
  const boss = async (text) => { const r = String(await shopOwnerCommand(env, text, deps)); await idle(); return r; };
  const raw = (id) => JSON.parse(m.get("o:" + id) || "null");
  return { m, meta, env, ctx, deps, sent, jobs, idle, trip, tok, ask, post, as, boss, raw, notes: (uid) => notesOf(env, uid), has: (re) => [...m.keys()].filter((k) => re.test(k)).sort() };
}

/* ------------------------------------------------------------------ 手機那一邊 */

let turn = 0;
const secret = () => `v${String(++turn).padStart(3, "0")}`.padEnd(43, "x");
const claims = (way, sub, nonce, more = {}) => { const now = Math.floor(Date.now() / 1000); return { iss: way === "google" ? "https://accounts.google.com" : "https://appleid.apple.com", aud: way === "google" ? SET.GOOGLE_CLIENT_ID : SET.APPLE_WEB_ID, sub, iat: now, exp: now + 600, nonce, ...more }; };
/** 按下「用 Google／Apple 登入」，去到對方的網址 */
async function leave(s, way, q = "", v = secret()) {
  const r = await s.ask(`/shop/auth/${way}?c=${await halfOf(v)}${q}`), to = new URL(r.headers.get("location"), HOST);
  return { v, status: r.status, to, state: to.searchParams.get("state"), nonce: to.searchParams.get("nonce"), head: r.headers };
}
/** 對方登入完送回來 */
async function land(s, way, form) {
  const r = await s.ask(`/shop/auth/${way}/back`, { method: "POST", body: new URLSearchParams(form) }), url = r.headers.get("location"), q = new URL(url, HOST).searchParams;
  return { status: r.status, url, k: q.get("k"), e: q.get("e") };
}
/** 整段登入走一遍 → { k 票, v, url }；enter:true 再換成登入代號 */
async function login(s, way, sub, { name = "王小明", q = "", more } = {}) {
  const a = await leave(s, way, q), id_token = await jwt(claims(way, sub, a.nonce, way === "google" ? { name, ...more } : more), { by: way });
  const b = await land(s, way, { state: a.state, id_token, ...(way === "apple" ? { code: "c-" + sub, ...(name ? { user: JSON.stringify({ name: { firstName: name.slice(1), lastName: name.slice(0, 1) }, email: "hide@example.com" }) } : {}) } : {}) });
  return { ...b, v: a.v };
}
const enter = async (s, way, sub, more) => { const { k, v, e } = await login(s, way, sub, more); assert.equal(e, null, "登入沒過：" + e); const r = await s.post("/shop/auth/enter", { k, v }); assert.equal(r.ok, true, r.error); return { ...r, v, uid: r.t.split(".")[0] }; };
/** 用 LINE 登入，拿到票（原生 app 用 SDK 的那條路，最短） */
const lineTicket = async (s, uid = LINE, name = "小晴") => { const v = secret(); net.line["at-" + uid] = { uid, name }; const r = await s.post("/shop/auth/enter", { way: "line", at: "at-" + uid, v }); assert.equal(r.ok, true, r.error); return { k: r.k, v, t: r.t }; };

/* ------------------------------------------------------------------ 可以用哪幾種 */

test("可以用哪幾種登入：設定好的才有；沒設定的按了，回到 app 說還沒開放", async () => {
  const ways = async (s, q = "") => { const r = await s.ask("/shop/auth/ways" + q); assert.equal(r.status, 200); return r.json(); };
  assert.deepEqual(await ways(setup()), { ok: true, line: true, google: true, apple: true });
  const s = setup({}, { GOOGLE_CLIENT_ID: undefined, APPLE_WEB_ID: undefined, APPLE_APP_IDS: undefined });
  assert.deepEqual(await ways(s), { ok: true, line: true, google: false, apple: false }); assert.deepEqual(await ways(s, "?app=1"), { ok: true, line: true, google: false, apple: false });
  for (const way of ["google", "apple"]) { const r = await leave(s, way, "&to=p-k3f9ab"); assert.equal(r.status, 302); assert.equal(r.to.pathname + r.to.search, "/app/?e=off&p=k3f9ab"); assert.equal((await leave(s, way, "&app=1")).to.href, "zoare://login?e=off"); }
  assert.equal((await s.ask("/shop/auth/google?c=" + "a".repeat(43))).headers.get("location"), "/app/?e=off");
  const no = await s.post("/shop/auth/enter", { way: "apple", id: "x", v: secret() }); assert.deepEqual([no.status, no.off, no.error], [403, true, "Apple 登入還沒開放，請用別種方式登入"]);
  assert.deepEqual(net.asked, [], "沒設定的不會去問對方");
  // 網頁跟手機的 Apple 要設的東西不一樣：只設好一邊，另一邊不會出現一顆按了沒用的按鈕
  assert.deepEqual([waysNow({ APPLE_WEB_ID: "x" }).apple, waysNow({ APPLE_WEB_ID: "x" }, true).apple, waysNow({ APPLE_APP_IDS: " , " }, true).apple, waysNow({ APPLE_APP_IDS: "a.b" }, true).apple], [true, false, false, true]);
});

/* ------------------------------------------------------------------ 去、回來 */

test("去登入：帶著簽過名的 state 和 nonce；要回去的地方只收 app 裡的，外面的網址一律不收", async () => {
  const s = setup(), v = secret(), g = await leave(s, "google", "&to=p-k3f9ab", v), q = Object.fromEntries(g.to.searchParams);
  assert.equal(g.to.origin + g.to.pathname, "https://accounts.google.com/o/oauth2/v2/auth"); assert.equal(g.nonce, await halfOf(v));
  assert.deepEqual([q.client_id, q.redirect_uri, q.response_type, q.response_mode, q.scope], [SET.GOOGLE_CLIENT_ID, "https://shiny-mud-319f.ojason90816-a70.workers.dev/shop/auth/google/back", "id_token", "form_post", "openid profile"]);
  assert.equal(g.head.get("cache-control"), "no-store"); assert.equal(g.head.get("referrer-policy"), "no-referrer"); assert.ok(!g.to.href.includes(v), "密碼 v 不會離開手機");
  const a = await leave(s, "apple"), p = Object.fromEntries(a.to.searchParams); assert.equal(a.to.origin + a.to.pathname, "https://appleid.apple.com/auth/authorize"); assert.deepEqual([p.client_id, p.response_type, p.response_mode, p.scope, p.nonce], [SET.APPLE_WEB_ID, "code id_token", "form_post", "name", await halfOf(a.v)]);
  for (const to of ["https://evil.example/", "//evil.example", "/evil", "p-../../x", "p-a%26t%3DU", "javascript:alert(1)", "p-" + "a".repeat(60)]) { const { state } = await leave(s, "google", "&to=" + encodeURIComponent(to)); assert.equal((await unseal(s.env, "state", state)).b, "", to); }
  assert.equal((await login(s, "google", "1", { q: "&to=" + encodeURIComponent("https://evil.example/?") })).url.replace(/k=[^&]+/, "k="), "/app/?k=");
  assert.equal((await login(s, "google", "1", { q: "&to=wish-jp" })).url.replace(/k=[^&]+/, "k="), "/app/?k=&go=wish&z=jp");
  // c 不像樣的：不會帶著去登入
  for (const c of ["", "abc", "a".repeat(44), "<script>".padEnd(43, "x")]) assert.equal((await s.ask("/shop/auth/google?c=" + encodeURIComponent(c))).headers.get("location"), "/app/?e=fail");
});

test("Google 登入：第一次會說是第一次來；換到的登入代號馬上能用；再來一次還是同一個人", async () => {
  const s = setup(), r = await login(s, "google", "10769150350006150715113082367"); assert.equal(r.status, 303); assert.match(r.url, /^\/app\/\?k=/); assert.doesNotMatch(r.url, /[?&]t=|10769150350006150715113082367/, "網址上沒有登入代號，也沒有 Google 的帳號編號");
  const a = await s.post("/shop/auth/enter", { k: r.k, v: r.v }); assert.deepEqual([a.ok, a.name, a.way, a.fresh, a.linked], [true, "王小明", "google", true, false]);
  const uid = a.t.split(".")[0]; assert.match(uid, /^G[0-9a-f]{32}$/); assert.equal(uid, await uidOf("google", "10769150350006150715113082367")); assert.equal(await verifyToken(s.env, a.t), uid);
  const d = await s.as(a.t).app(); assert.equal(d.ok, true); assert.deepEqual([d.user.name, d.user.ways, d.user.tier, d.orders, d.notes, d.unread, d.t], ["王小明", ["google"], "none", [], [], 0, undefined]);
  const b = await enter(s, "google", "10769150350006150715113082367"); assert.equal(b.uid, uid); assert.equal(b.fresh, false, "問過一次就不再問"); assert.notEqual((await enter(s, "google", "2")).uid, uid);
});

test("Apple 登入：名字只有第一次會給，之後沒給也不會變成沒有名字；不肯給名字的也能用", async () => {
  const s = setup(), a = await enter(s, "apple", "001.abc", { name: "陳美玲" }); assert.deepEqual([a.name, a.way, a.fresh], ["陳美玲", "apple", true]); assert.match(a.uid, /^A[0-9a-f]{32}$/);
  const b = await enter(s, "apple", "001.abc", { name: "" }); assert.deepEqual([b.name, b.fresh, b.uid], ["陳美玲", false, a.uid]);
  const c = await enter(s, "apple", "002.zzz", { name: "" }); assert.deepEqual([c.name, c.fresh], ["", true]); assert.equal((await enter(s, "apple", "002.zzz", { name: "" })).fresh, false); assert.equal((await s.as(c.t).app()).user.name, "");
  const odd = await leave(s, "apple"), back = await land(s, "apple", { state: odd.state, id_token: await jwt(claims("apple", "003", odd.nonce), { by: "apple" }), user: "{壞掉" }); assert.ok(back.k, "名字那一包壞掉也照樣登入");
  const en = await leave(s, "apple"), e2 = await land(s, "apple", { state: en.state, id_token: await jwt(claims("apple", "004", en.nonce), { by: "apple" }), user: JSON.stringify({ name: { firstName: "Mei\u0000 ", lastName: "Chen" } }) }); assert.equal((await s.post("/shop/auth/enter", { k: e2.k, v: en.v })).name, "Mei Chen");
});

test("憑證不對的一律不放行：不是這次的、不是給我們的、過期、不是他們發的、改過的、別人簽的", async () => {
  const s = setup(), now = Math.floor(Date.now() / 1000);
  const bad = async (what, more, by = {}, edit = (x) => x) => { const a = await leave(s, "google"), t = edit(await jwt(claims("google", "1", a.nonce, more), { by: "google", ...by })), r = await land(s, "google", { state: a.state, id_token: t }); assert.deepEqual([r.k, r.e], [null, "fail"], what); };
  await bad("nonce 不對", { nonce: await halfOf(secret()) }); await bad("沒有 nonce", { nonce: undefined });
  await bad("aud 不對", { aud: "someone-else.apps.example" }); await bad("aud 是一串", { aud: [SET.GOOGLE_CLIENT_ID] }); await bad("沒有 aud", { aud: undefined });
  await bad("過期", { iat: now - 7200, exp: now - 3600 }); await bad("沒有期限", { exp: undefined }); await bad("還沒開始", { iat: now + 3600, exp: now + 7200 });
  await bad("iss 不對", { iss: "https://appleid.apple.com" }); await bad("sub 是空的", { sub: "" }); await bad("sub 不是字", { sub: 5 });
  await bad("別人的鑰匙簽的", {}, { by: "thief", kid: "google" }); await bad("沒看過的鑰匙", {}, { by: "thief", kid: "thief" });
  await bad("內容改過", {}, {}, (t) => { const [h, p, g] = t.split("."), x = JSON.parse(Buffer.from(p, "base64url")); return [h, b64({ ...x, sub: "999" }), g].join("."); });
  await bad("簽名改過", {}, {}, (t) => t.slice(0, -6) + "AAAAAA"); await bad("寫著不用簽名", {}, { alg: "none" }); await bad("換一種簽法", {}, { alg: "HS256" }); await bad("簽名是空的", {}, {}, (t) => t.split(".").slice(0, 2).join(".") + ".");
  for (const t of ["", "abc", "a.b.c", "x".repeat(9000)]) await bad("不是憑證", {}, {}, () => t);
  // Apple 的憑證拿去當 Google 的、反過來，也不行
  const a = await leave(s, "google"); assert.equal((await land(s, "google", { state: a.state, id_token: await jwt(claims("apple", "1", a.nonce), { by: "apple" }) })).e, "fail");
  assert.deepEqual(s.has(/^wn:[GA]|^idl:/), [], "什麼都沒有存");
});

test("state：改過、過期、拿別種登入的來用、沒帶：回到 app 說太久了；瀏覽器直接打開回來的網址也不會是白頁", async () => {
  const s = setup(), a = await leave(s, "google"), id_token = await jwt(claims("google", "1", a.nonce), { by: "google" });
  const [body, sig] = a.state.split("."), x = JSON.parse(Buffer.from(body, "base64url")), forged = b64({ ...x, b: "&t=U" }) + "." + sig;
  for (const state of [forged, a.state.slice(0, -4) + "AAAA", "", "abc.def", await seal(s.env, "state", { w: "google", c: a.nonce, b: "" }, -1), await seal(s.env, "ticket", { w: "google", c: a.nonce, b: "" }, 1e6), await seal({ LINE_CHANNEL_SECRET: "other" }, "state", { w: "google", c: a.nonce, b: "" }, 1e6)]) { const r = await land(s, "google", { state, id_token }); assert.deepEqual([r.status, r.url], [303, "/app/?e=expired"]); }
  assert.equal((await land(s, "apple", { state: a.state, id_token })).url, "/app/?e=expired", "Google 的 state 拿去 Apple 用");
  for (const p of ["/shop/auth/google/back", "/shop/auth/apple/back", "/shop/auth/line/back"]) { const r = await s.ask(p); assert.deepEqual([r.status, r.headers.get("location")], [303, "/app/?e=expired"]); }
  assert.ok((await land(s, "google", { state: a.state, id_token })).k, "原本那一個還是好的");
});

test("客人按取消、對方出錯、對方連不上：回到 app 帶著原因，原本要看的那一頁還記得", async () => {
  const s = setup();
  let a = await leave(s, "google", "&to=z-women"); assert.equal((await land(s, "google", { state: a.state, error: "access_denied" })).url, "/app/?e=cancel&z=women");
  a = await leave(s, "apple"); assert.equal((await land(s, "apple", { state: a.state, error: "user_cancelled_authorize" })).url, "/app/?e=cancel");
  a = await leave(s, "apple", "&app=1"); assert.equal((await land(s, "apple", { state: a.state, error: "user_cancelled_authorize" })).url, "zoare://login?e=cancel");
  a = await leave(s, "google"); assert.equal((await land(s, "google", { state: a.state, error: "invalid_client" })).e, "fail"); assert.equal((await land(s, "google", { state: a.state })).e, "fail", "什麼都沒給");
  net.down = true; assert.equal((await land(s, "google", { state: a.state, id_token: await jwt(claims("google", "1", a.nonce), { by: "google" }) })).e, "busy"); net.down = false;
  assert.ok((await land(s, "google", { state: a.state, id_token: await jwt(claims("google", "1", a.nonce), { by: "google" }) })).k, "連得上了再來一次就好");
});

test("原生 app（app=1）：票帶回 zoare://，不帶要去哪；手機上的 Apple 登入直接換", async () => {
  const s = setup(), r = await login(s, "google", "1", { q: "&app=1&to=p-k3f9ab" }); assert.match(r.url, /^zoare:\/\/login\?k=[^&]+$/); assert.equal((await s.post("/shop/auth/enter", { k: r.k, v: r.v })).ok, true);
  const v = secret(), c = await halfOf(v), id = (more) => jwt(claims("apple", "001.abc", c, { aud: "tw.test.beta", ...more }), { by: "apple" }), go = async (more, b = {}) => s.post("/shop/auth/enter", { way: "apple", id: await id(more), v, name: "陳美玲", code: "c1", ...b });
  const a = await go(); assert.deepEqual([a.ok, a.name, a.way, a.fresh], [true, "陳美玲", "apple", true]); assert.equal(a.t.split(".")[0], await uidOf("apple", "001.abc")); assert.ok(a.k, "附一張票，要合併的時候用");
  assert.equal((await go({}, { name: { first: "美玲", last: "陳" } })).name, "陳美玲");
  for (const [what, more, b] of [["網頁用的那個編號", { aud: SET.APPLE_WEB_ID }], ["別的 app", { aud: "tw.other.app" }], ["不是這次的", { nonce: v }], ["過期", { exp: 1 }], ["v 不對", {}, { v: secret() }]]) { const x = await go(more, b); assert.deepEqual([x.status, x.ok, x.t], [400, false, undefined], what); }
  assert.equal((await go({}, { v: "short" })).status, 400); net.down = true; forgetKeys(); assert.deepEqual([(await go()).status, (await go()).error], [503, "現在連不上 Apple，等一下再試"]);
});

test("對方換鑰匙：沒看過的那一把會再去問一次；一直拿假的來問，一分鐘最多問一次；對方暫時壞掉就先用上次的", async (t) => {
  const s = setup(); await enter(s, "google", "1"); await enter(s, "google", "2"); const n = () => net.asked.filter((x) => /certs/.test(x)).length; assert.equal(n(), 1, "一小時內不用再問");
  const try1 = async () => { const a = await leave(s, "google"); return land(s, "google", { state: a.state, id_token: await jwt(claims("google", "1", a.nonce), { by: "google", kid: "new" }) }); };
  assert.equal((await try1()).e, "fail"); assert.equal((await try1()).e, "fail"); assert.equal(n(), 1, "剛問過，不用為了假的再問");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 120e3 }); net.googleKid = "new"; assert.ok((await try1()).k, "過一分鐘，問到新的那一把"); assert.equal(n(), 2);
  t.mock.timers.setTime(Date.now() + 2 * 3600e3); net.down = true; const a = await leave(s, "google"); assert.ok((await land(s, "google", { state: a.state, id_token: await jwt(claims("google", "1", a.nonce), { by: "google", kid: "new" }) })).k, "他們的伺服器連不上：先用兩小時前拿到的");
  t.mock.timers.setTime(Date.now() + 30 * 3600e3); const b = await leave(s, "google"); assert.equal((await land(s, "google", { state: b.state, id_token: await jwt(claims("google", "1", b.nonce), { by: "google", kid: "new" }) })).e, "busy", "超過一天就不用了");
});

/* ------------------------------------------------------------------ 票 */

test("票：沒有那支手機自己的密碼就換不到登入；過期、改過、拿別種簽名來冒充都不行", async () => {
  const s = setup(), { k, v } = await login(s, "google", "1"), go = (b) => s.post("/shop/auth/enter", b), no = async (b, status = 400) => { const r = await go(b); assert.equal(r.ok, false); assert.equal(r.status, status); assert.equal(r.t, undefined); return r; };
  assert.equal((await no({ k, v: secret() })).error, "這次登入對不起來，再登入一次"); for (const bad of [undefined, "", 5, null, "x", await halfOf(v)]) await no({ k, v: bad });
  assert.deepEqual([(await no({ k: k.slice(0, -4) + "AAAA", v })).expired, (await no({ k: "", v })).expired], [true, true]);
  const [body, sig] = k.split("."), who = JSON.parse(Buffer.from(body, "base64url")); await no({ k: b64({ ...who, u: LINE }) + "." + sig, v }); await no({ k: await seal(s.env, "state", who, 1e6), v });
  const c = await halfOf(v); await no({ k: await ticketFor(s.env, { u: LINE, w: "line", n: "" }, c, -1), v }); await no({ k: await seal(s.env, "ticket", { u: "Xabc", c }, 1e6), v });
  await no({}); await no({ way: "google", v }); await no({ way: "constructor", v }); await no([]); assert.equal((await go({ k, v })).ok, true);
});

test("五分鐘沒用的票就過期；state 十分鐘", async (t) => {
  const s = setup(), a = await leave(s, "google"), { k, v } = await login(s, "google", "1"); t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 299e3 }); assert.equal((await s.post("/shop/auth/enter", { k, v })).ok, true);
  t.mock.timers.setTime(Date.now() + 2e3); const r = await s.post("/shop/auth/enter", { k, v }); assert.deepEqual([r.ok, r.expired, r.error], [false, true, "登入的時間太久了，再登入一次"]);
  t.mock.timers.setTime(Date.now() + 300e3); assert.equal((await land(s, "google", { state: a.state, id_token: await jwt(claims("google", "1", a.nonce), { by: "google" }) })).e, "expired");
});

test("LINE 也走票：LIFF 那條路、有設登入密鑰的那條路、LINE SDK；取消、過期都回到 app", async () => {
  let s = setup(), a = await leave(s, "line", "&to=z-jp"); assert.match(a.to.href, /^https:\/\/liff\.line\.me\/2011841725-ejQRrbeQ\?w=/); const w = a.to.searchParams.get("w"); net.line["tok"] = { uid: LINE, name: "小晴" };
  let r = await s.post("/shop/liff-auth", { at: "tok", w }); assert.equal(r.out, true, "從手機瀏覽器按的：票要帶回瀏覽器"); assert.match(r.url, /^https:\/\/shiny-mud-319f\.[\w.-]+\/app\/\?k=[^&]+&z=jp$/); assert.doesNotMatch(r.url, /[?&]t=/);
  const k = new URL(r.url).searchParams.get("k"); assert.equal((await s.post("/shop/auth/enter", { k, v: secret() })).ok, false, "別支手機拿到也沒用"); r = await s.post("/shop/auth/enter", { k, v: a.v }); assert.deepEqual([r.t, r.way, r.fresh, r.linked, r.name], [await s.tok(LINE), "line", false, false, "小晴"]);
  assert.equal((await s.post("/shop/liff-auth", { at: "tok", w: (await leave(s, "line", "&in=1")).to.searchParams.get("w") })).out, undefined, "在 LINE 裡面開的：留在 LINE 裡面"); assert.match((await s.post("/shop/liff-auth", { at: "tok", w: (await leave(s, "line", "&app=1")).to.searchParams.get("w") })).url, /^zoare:\/\/login\?k=/);
  for (const bad of ["x", (await leave(s, "google")).state]) { const x = await s.post("/shop/liff-auth", { at: "tok", w: bad }); assert.deepEqual([x.ok, x.url], [false, undefined]); } assert.equal((await s.post("/shop/liff-auth", { at: "nobody", w })).ok, false);
  net.line["odd"] = { uid: "G" + "a".repeat(32), name: "x" }; assert.equal((await s.post("/shop/auth/enter", { way: "line", at: "odd" })).ok, false, "LINE 那條路只會是 LINE 的代號"); net.line["other-app"] = { uid: LINE, name: "x", cid: "999" }; assert.equal((await s.post("/shop/liff-auth", { at: "other-app", w })).ok, false, "別的頻道發的 token 不收"); assert.equal((await s.post("/shop/auth/enter", { way: "line", at: "other-app" })).ok, false);
  assert.match((await s.post("/shop/liff-auth", { at: "tok", g: "APP", to: "z-jp" })).url, /\/app\/\?t=U[a]{32}\.[\w-]+&z=jp$/, "原本那條路照舊");
  s = setup({}, { LINE_LOGIN_ID: "77", LINE_LOGIN_SECRET: "s" }); net.line["code1"] = { uid: LINE, name: "小晴" }; a = await leave(s, "line", "&to=wish-all&app=1"); assert.equal(a.to.origin + a.to.pathname, "https://access.line.me/oauth2/v2.1/authorize"); assert.equal(a.to.searchParams.get("redirect_uri").split("/").slice(3).join("/"), "shop/callback");
  const cb = async (q) => { const x = await s.ask("/shop/callback?" + new URLSearchParams(q)); return [x.status, x.headers.get("location")]; }, state = a.state;
  let [st, url] = await cb({ state, code: "code1" }); assert.equal(st, 302); assert.match(url, /^zoare:\/\/login\?k=/); assert.equal((await s.post("/shop/auth/enter", { k: new URL(url).searchParams.get("k"), v: a.v })).t, await s.tok(LINE));
  assert.deepEqual(await cb({ state, error: "ACCESS_DENIED" }), [302, "zoare://login?e=cancel"]); assert.deepEqual(await cb({ state, code: "壞的" }), [302, "zoare://login?e=fail"]); assert.deepEqual(await cb({ state: "w.abc.def", code: "code1" }), [302, "/app/?e=expired"]);
  assert.equal((await s.ask("/shop/callback?state=x&code=code1")).status, 400, "原本那條路照舊");
  net.down = true; assert.deepEqual(await cb({ state, code: "code1" }), [302, "zoare://login?e=busy"], "連不上 LINE：也要回到 app"); net.down = false;
  const sdk = await lineTicket(s, LINE2, "小貝"); assert.equal(sdk.t, await s.tok(LINE2)); assert.equal((await s.post("/shop/auth/enter", { way: "line", at: "at-" + LINE2 })).k, undefined, "沒給 v 就沒有票");
});

/* ------------------------------------------------------------------ 誰可以、誰不可以 */

test("Google、Apple 的登入代號放在網址上沒有用：原本的三個商城都不收；老闆的後台怎麼樣都進不去", async () => {
  const s = setup(), { uid } = await enter(s, "google", "1"), admin = uid + "." + (await sign(s.env, "admin:" + uid)), t = await s.tok(uid);
  for (const [name, html] of [["shop", await (await s.ask("/shop")).text()], ["women", await handleWomen(new Request(HOST + "/women")).text()], ["daigou", await (await s.ask("/daigou")).text()]]) assert.match(html, /\.replace\(\/\^\[GA\]\.\*\/,""\)/, name);
  const page = await (await s.ask("/shop")).text(), src = /const T=\(\(\)=>\{[\s\S]*?\}\)\(\);/.exec(page)[0], kept = new Map(); const run = (search) => new Function("location", "localStorage", `${src};return T`)({ search }, { getItem: (k) => kept.get(k) || null, setItem: (k, v) => kept.set(k, v) });
  assert.equal(run("?t=" + t), ""); assert.equal(kept.size, 0); assert.equal(run("?t=" + (await s.tok(LINE))), await s.tok(LINE));
  for (const key of [admin, t]) { assert.equal((await s.ask("/admin/api/data", { headers: { "x-admin": key } })).status, 401); assert.ok((await s.ask("/daigou/admin/api/list?t=" + key, { headers: { "x-admin": key } })).status >= 400); }
  // 就算「老闆是誰」被寫成 Google 的代號、簽名也對，還是不行
  s.m.set("owner", uid); assert.equal((await s.ask("/admin/api/data", { headers: { "x-admin": admin } })).status, 401); assert.ok((await s.ask("/daigou/admin/api/data", { headers: { "x-admin": admin } })).status >= 400);
  s.m.set("owner", OWNER); const boss = OWNER + "." + (await sign(s.env, "admin:" + OWNER)); assert.equal((await s.ask("/admin/api/data", { headers: { "x-admin": boss } })).status, 200);
  const r = await (await s.ask("/admin/api/tier", { method: "POST", headers: { "x-admin": boss }, body: JSON.stringify({ uid, tier: "vip", months: 1 }) })).json(); assert.equal(r.ok, true, "老闆可以幫 Google 的客人開會員"); assert.equal((await memberInfo(s.env, uid)).tier, "vip");
  for (const x of ["U123", "G" + "z".repeat(32), "X" + "a".repeat(32), "G" + "a".repeat(33), "toString", null]) assert.equal(isUid(x), false);
});

test("用 Google 登入也能下單、付款、許願、代購、取消；老闆看得出他不是用 LINE 來的", async () => {
  const s = setup(), me = await enter(s, "google", "1"), c = s.as(me.t), id = await c.order([{ k: K.charm, q: 4 }]), dg = await c.proxy(), w = await c.wish("小八 杯子", { pic: PIC });
  let d = await c.app(); assert.deepEqual(d.orders.map((o) => o.id).sort(), [dg, id].sort()); assert.equal(d.wishes[0].id, w); assert.equal(s.raw(id).lineName, "王小明（Google）"); assert.match(s.sent.find((x) => x.to === OWNER && x.text.includes(id)).text, /王小明（Google）/);
  assert.equal((await c.post("/shop/pay", { id, last5: "12345" })).order.status, "已回報匯款"); await s.boss(id + " 已付款"); d = await c.app(); assert.equal(d.orders.find((o) => o.id === id).status, "已付款"); assert.equal((await c.post("/shop/cancel", { id: dg })).order.status, "已取消");
  assert.equal((await wishList(s.env))[0].name, "王小明（Google）"); await wishAdmin(new Request(HOST + "/admin/api/wish", { method: "POST", body: JSON.stringify({ uid: me.uid, id: w, st: "found", reply: "一個 NT$590" }) }), s.env, s.deps, new URL(HOST + "/admin/api/wish")); await s.idle();
  d = await c.app(); assert.equal(d.wishes[0].st, "found"); assert.deepEqual(d.notes.map((n) => n.t), ["你許願的「小八 杯子」找到了", "已收到你的款項了"]); assert.equal(d.unread, 2); assert.equal(d.notes[1].o, id); assert.equal(d.notes[0].go, "wish");
  assert.ok(s.sent.length > 0 && s.sent.every((x) => isLine(x.to)), "沒有一則是要傳給 Google 客人的 LINE"); assert.doesNotMatch(JSON.stringify(d), /Kamio|Nakajima/);
  assert.equal((await c.post("/shop/seen", { at: d.notes[0].at })).ok, true); assert.equal((await c.app()).unread, 0); assert.equal((await s.post("/shop/seen", { t: "x", at: 1 })).status, 401);
  const list = (await buildData(s.env, s.deps)).orders.find((o) => o.id === id); assert.ok(list);
});

test("整個伺服器（worker.js）：給 Google 客人的通知不會真的打到 LINE；名字後面寫著是哪一種登入；LINE 的客人照舊", async () => {
  const s = setup({ [`o:ZO261201AAAA`]: JSON.stringify({ id: "ZO261201AAAA", uid: "", status: "已付款", at: "2026-12-01 10:00", lines: [{ k: "x", n: "測試", b: "Kamio 文具", q: 1, price: 100, sub: 100 }], form: { name: "王小明", phone: "0912345678", addr: "門市" }, tier: "none", total: 100, qty: 1 }) }, { LINE_CHANNEL_ACCESS_TOKEN: "x" });
  const r = await login(s, "google", "1"), web = async (path, init) => { const x = await worker.fetch(new Request(HOST + path, init), s.env, s.ctx); await s.idle(); return x; };
  assert.deepEqual(await (await web("/shop/auth/ways")).json(), { ok: true, line: true, google: true, apple: true });
  const a = await (await web("/shop/auth/enter", { method: "POST", body: JSON.stringify({ k: r.k, v: r.v }) })).json(), uid = a.t.split(".")[0]; assert.equal(a.ok, true);
  const o = { ...s.raw("ZO261201AAAA"), uid }; s.m.set("o:ZO261201AAAA", JSON.stringify(o)); s.m.set("orders", '["ZO261201AAAA"]'); s.m.set("ou:" + uid, '["ZO261201AAAA"]');
  const me = await (await web("/shop/me?t=" + a.t)).json(); assert.equal(me.name, "王小明（Google）"); net.pushed = [];
  const key = OWNER + "." + (await sign(s.env, "admin:" + OWNER)), cmd = await (await web("/admin/api/cmd", { method: "POST", headers: { "x-admin": key }, body: JSON.stringify({ text: "ZO261201AAAA 已出貨 E123" }) })).json(); assert.equal(cmd.ok, true);
  assert.deepEqual(net.pushed.filter((x) => x.to === uid), []); const d = await (await web("/shop/app?t=" + a.t)).json(); assert.equal(d.notes.length, 1); assert.match(d.notes[0].t, /出貨/); assert.equal(d.notes[0].o, "ZO261201AAAA");
  assert.equal((await (await web("/shop/me?t=" + (await s.tok(LINE)))).json()).name, "LINE 上的名字");
});

/* ------------------------------------------------------------------ 合在一起 */

/** Google 客人：一張批發單、一張代購單、兩張券、VIP、運費券用了 2 張、一個許願（有照片、有回覆）、一則通知、一家商城。LINE 那邊本來就有自己的東西 */
async function family(way = "google") {
  const s = setup({ ["cp:" + LINE]: JSON.stringify([{ id: "CPLINE", amt: 100, min: 1000, name: "原本的", src: "ZO261101LLLL", at: "2026-11-01", exp: "2099-01-01", used: "" }]), [`sc:${LINE}:${ym}`]: JSON.stringify({ dom: 1, intl: 0 }) });
  const line = s.as(await s.tok(LINE)), a = await line.order([{ k: K.charm, q: 4 }]), old = await line.wish("LINE 的許願");
  const me = await enter(s, way, "sub-1"), g = s.as(me.t); s.m.set("tier:" + me.uid, "vip"); s.m.set("tx:" + me.uid, String(Date.now() + 10 * DAY));
  s.m.set("cp:" + me.uid, JSON.stringify([{ id: "CPGOOG", amt: 200, min: 3000, name: "VIP 購物金", src: "ZO261102GGGG", at: "2026-12-01", exp: "2099-01-01", used: "" }, { id: "CPUSED", amt: 200, min: 3000, name: "VIP 購物金", src: "ZO261102GGGG", at: "2026-12-01", exp: "2099-01-01", used: "ZO261102GGGG" }]));
  s.m.set(`sc:${me.uid}:${ym}`, JSON.stringify({ dom: 2, intl: 1 })); s.m.set("pk:" + me.uid, String(Date.now() + 5 * DAY));
  const b = await g.order([{ k: K.charm, q: 8 }]), dg = await g.proxy(), w = await g.wish("Google 的許願", { pic: PIC });
  await wishAdmin(new Request(HOST + "/admin/api/wish", { method: "POST", body: JSON.stringify({ uid: me.uid, id: w, st: "look", reply: "在找了" }) }), s.env, s.deps, new URL(HOST + "/admin/api/wish")); await wishList(s.env);
  const shop = await g.post("/shop/mall", { doc: { store: { name: "小明選物", open: true }, look: {}, pickups: [], items: [{ id: "Labc1234", name: "拉拉熊", price: 280, left: 5, promised: 0, line: "jp", origin: "jp", stock: "now", pool: true, type: "吊飾", img: "", kinds: [], notes: [], specs: [], sizes: [] }] } }); assert.equal(shop.ok, true, shop.error);
  await s.boss(b + " 已付款"); await s.idle();
  return { s, me, g, line, a, b, dg, w, old, m: await mallIdOf(s.env, me.uid) };
}
/** 合起來之後，LINE 那邊應該有全部的東西，Google 那邊什麼都不剩 */
async function whole({ s, me, a, b, dg, w, old, m }, t, why = "") {
  const d = await s.as(t).app(); assert.deepEqual(d.orders.map((o) => o.id).sort(), [a, b, dg].sort(), "三張訂單都在" + why);
  for (const id of [b, dg]) { assert.equal(s.raw(id).uid, LINE, id + why); assert.equal(s.raw(id).lineName, "小晴"); } assert.equal(new Set(JSON.parse(s.m.get("ou:" + LINE))).size, JSON.parse(s.m.get("ou:" + LINE)).length);
  assert.deepEqual(JSON.parse(s.m.get("cp:" + LINE)).map((c) => [c.id, !!c.used]).sort(), [["CPGOOG", false], ["CPLINE", false], ["CPUSED", true]], "券" + why); assert.deepEqual(JSON.parse(s.m.get(`sc:${LINE}:${ym}`)), { dom: 2, intl: 1 });
  assert.equal(d.user.tier, "vip"); assert.ok(Math.abs(d.user.until - (Date.now() + 10 * DAY)) < 2 * DAY, "VIP 天數不會多加" + why); assert.ok(d.user.pack > Date.now() + 4 * DAY);
  assert.deepEqual(d.wishes.map((x) => x.id).sort(), [w, old].sort(), "許願" + why); assert.equal(d.wishes.find((x) => x.id === w).reply, "在找了"); assert.equal((await s.ask(`/shop/wish/pic?t=${t}&id=${w}`)).status, 200);
  assert.equal(d.notes.filter((n) => n.t === "已收到你的款項了").length, 1, "通知" + why); assert.equal(d.user.mall, m, "商城的代號不變，給出去的連結照樣能用" + why); assert.equal(JSON.parse(s.m.get("ml:" + m)).uid, LINE);
  const left = s.has(new RegExp(me.uid)).filter((k) => !/^(wn|idl|mla|ol):/.test(k) && !k.startsWith("bag:")); assert.deepEqual(left, [], "舊帳號不留東西" + why); assert.deepEqual((await wishList(s.env)).map((x) => x.name), ["小晴", "小晴"]);
  assert.deepEqual(d.user.ways, ["line", "google"]); assert.equal(d.user.name, "小晴");
}

test("合併：先看會變怎樣（不動手），再合；訂單、券、會員、許願、通知、商城都到 LINE 那邊，一樣都不少", async () => {
  const f = await family(), { s, me, g } = f, x = await lineTicket(s), before = JSON.stringify([...s.m]);
  const look = await g.post("/shop/auth/link", { k: x.k, v: x.v, look: true }); assert.deepEqual([look.ok, look.look, look.keep, look.join, look.t], [true, true, { way: "line", name: "小晴" }, { way: "google", name: "王小明" }, undefined]); assert.equal(JSON.stringify([...s.m]), before, "先看的時候什麼都沒動");
  const r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(r.ok, true, r.error); assert.deepEqual([r.t, r.name, r.ways, r.late], [await s.tok(LINE), "小晴", ["line", "google"], undefined]); await whole(f, r.t);
  // 之後用 Google 登入就是同一個人；手機裡舊的登入代號也還能用，而且會換成新的
  const again = await enter(s, "google", "sub-1"); assert.deepEqual([again.t, again.linked, again.fresh, again.name, again.way], [r.t, true, false, "小晴", "google"]); const d = await g.app(); assert.equal(d.t, r.t); assert.equal(d.orders.length, 3);
  // 之後的通知傳到 LINE；老闆在合併之前打開的畫面按下去，也找得到那個許願
  s.sent.length = 0; await s.boss(f.b + " 已出貨 E1"); assert.deepEqual(s.sent.map((m) => m.to), [LINE]); const w = await (await wishAdmin(new Request(HOST + "/admin/api/wish", { method: "POST", body: JSON.stringify({ uid: me.uid, id: f.w, st: "found", reply: "找到了" }) }), s.env, s.deps, new URL(HOST + "/admin/api/wish"))).json(); assert.equal(w.ok, true, w.error);
});

test("合併之前先看：剛開的空帳號會說是空的（app 就不用再問他一次）；有訂單、券、許願、會員、代購、資源包、商城的都不是", async () => {
  const s = setup(), has = async (sub, fill) => { const g = await enter(s, "google", sub), x = await lineTicket(s); await fill?.(s.as(g.t), g.uid); const r = await s.post("/shop/auth/link", { t: g.t, k: x.k, v: x.v, look: true }); assert.equal(r.look, true, r.error); return r.empty; };
  assert.equal(await has("e-0"), true); assert.equal(await has("e-1", (a) => a.order([{ k: K.pen, q: 18 }])), false); assert.equal(await has("e-2", (a) => a.wish("想要的吊飾")), false); assert.equal(await has("e-3", (a) => a.proxy()), false);
  assert.equal(await has("e-4", (a, uid) => s.m.set("cp:" + uid, JSON.stringify([{ c: "ZOTEST", amt: 100 }]))), false); assert.equal(await has("e-5", (a, uid) => { s.m.set("tier:" + uid, "vip"); s.m.set("tx:" + uid, String(Date.now() + 9 * DAY)); }), false);
  assert.equal(await has("e-6", (a, uid) => s.m.set("pk:" + uid, "1")), false); assert.equal(await has("e-7", async (a, uid) => s.m.set("ml:" + (await mallIdOf(s.env, uid)), "{}")), false);
  // 沒有搬東西的合併：一樣接得起來
  const g = await enter(s, "apple", "e-0"), x = await lineTicket(s), r = await s.post("/shop/auth/link", { t: g.t, k: x.k, v: x.v }); assert.deepEqual([r.ok, r.t], [true, await s.tok(LINE)]);
});

test("合併：再合一次、票重複用、兩邊反過來合，結果都一樣", async () => {
  const f = await family(), { s, g, me } = f, x = await lineTicket(s), one = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(one.ok, true); await whole(f, one.t);
  for (const t of [me.t, one.t]) { const r = await s.as(t).post("/shop/auth/link", { k: x.k, v: x.v }); assert.deepEqual([r.ok, r.same, r.t], [true, true, one.t]); }
  const g2 = await login(s, "google", "sub-1"), back = await s.as(one.t).post("/shop/auth/link", { k: g2.k, v: g2.v }); assert.deepEqual([back.ok, back.same], [true, true]); await whole(f, one.t, "（再合一次）");
  const f2 = await family(), y = await login(f2.s, "google", "sub-1"), r = await f2.line.post("/shop/auth/link", { k: y.k, v: y.v }); assert.equal(r.ok, true, "從 LINE 那邊接 Google"); assert.equal(r.t, f2.line.t); await whole(f2, r.t, "（反過來）");
});

test("合併到一半資料庫壞掉：不管斷在哪一步，再打開 app（或再按一次）都會接著做完，不會變兩份、不會不見", async () => {
  const clean = await family(), x0 = await lineTicket(clean.s); clean.s.trip.n = 0; await clean.g.post("/shop/auth/link", { k: x0.k, v: x0.v }); const steps = clean.s.trip.n; assert.ok(steps > 25, "一共寫了 " + steps + " 次");
  let late = 0, refused = 0;
  for (let at = 1; at <= steps; at++) {
    const f = await family(), { s, g } = f, x = await lineTicket(s); Object.assign(s.trip, { n: 0, at }); const r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); s.trip.at = 0;
    let t = r.t; if (!r.ok) { refused++; assert.equal(r.status, 503); assert.equal(r.busy, true); const again = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(again.ok, true, again.error); t = again.t; } else if (r.late) late++;
    if (r.late) { const now = Date.now; Date.now = () => now() + 61e3; try { await s.as(t).app(); } finally { Date.now = now; } } await whole(f, t, `（斷在第 ${at} 步）`);
  }
  assert.ok(late > 10 && refused >= 2, `搬到一半的 ${late} 次、還沒開始就擋住的 ${refused} 次`);
});

test("搬完兩分多鐘後再對一次：那段時間別支手機用舊帳號下的單、許的願也撈得回來，天數不會重複加", async (t) => {
  const f = await family(), { s, g, me } = f, x = await lineTicket(s), r = await g.post("/shop/auth/link", { k: x.k, v: x.v }), until = (await s.as(r.t).app()).user.until;
  // 別的機房還沒看到合併：訂單、許願、會員又寫進舊帳號
  const o = { ...s.raw(f.b), id: "ZO261225LATE", uid: me.uid, lineName: "王小明（Google）" }; s.m.set("o:" + o.id, JSON.stringify(o)); s.m.set("ou:" + me.uid, JSON.stringify([o.id])); const mixed = { ...s.raw(f.dg), uid: me.uid }; s.m.set("o:" + f.dg, JSON.stringify(mixed));
  await s.as(r.t).app(); assert.equal(s.raw(o.id).uid, me.uid, "時間還沒到，先不重做"); t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 160e3 });
  const d = await s.as(r.t).app(); assert.equal(d.orders.length, 4); assert.equal(s.raw(o.id).uid, LINE); assert.equal(s.raw(f.dg).uid, LINE, "老闆同時改到、把代號寫回去的那一張也修好"); assert.equal(d.user.until, until); assert.deepEqual((await linksOf(s.env, LINE)).todo, [], "對過第二次就結束，不會每次打開都重做");
});

test("會員合起來：一樣的等級天數加上去，不一樣就留高的；沒期限的還是沒期限", () => {
  const now = 1e12, d = (n) => now + n * DAY, V = (n) => ({ tier: "vip", until: n ? d(n) : 0 }), G = (n) => ({ tier: "member", until: n ? d(n) : 0 }), none = { tier: "none", until: 0 };
  assert.equal(memberPlan(none, V(3), now), null); assert.deepEqual(memberPlan(V(3), none, now), V(3)); assert.deepEqual(memberPlan(V(3), V(10), now), V(13)); assert.deepEqual(memberPlan(G(30), V(2), now), V(2)); assert.deepEqual(memberPlan(V(2), G(30), now), V(2)); assert.deepEqual(memberPlan(V(0), V(5), now), V(0)); assert.deepEqual(memberPlan(V(5), V(0), now), V(0));
});

test("不能合的：兩個都是 LINE、Google 已經接在別人的 LINE、老闆的帳號、會員費還沒付、各有一家商城、票不對", async () => {
  const s = setup(), me = await enter(s, "google", "1"), g = s.as(me.t), x = await lineTicket(s), y = await lineTicket(s, LINE2, "小貝"), line = s.as(await s.tok(LINE)), no = async (who, b, status, re) => { const r = await who.post("/shop/auth/link", b); assert.deepEqual([r.ok, r.status], [false, status]); assert.match(r.error, re); return r; };
  await no(g, { k: x.k, v: secret() }, 400, /再登入一次就可以合併/); await no(g, { k: "x", v: x.v }, 400, /再登入一次/); await no(g, {}, 400, /再登入一次/); await no(s.as("x.y"), { k: x.k, v: x.v }, 401, /登入過期了/);
  await no(line, { k: y.k, v: y.v }, 409, /兩個都是 LINE 帳號/); const boss = await lineTicket(s, OWNER, "老闆"); await no(g, { k: boss.k, v: boss.v }, 403, /老闆的帳號只能用 LINE/); { const t = await login(s, "google", "1"); await no(s.as(await s.tok(OWNER)), { k: t.k, v: t.v }, 403, /老闆的帳號/); }
  // 會員費還沒付：哪一邊的都不行；付了、取消了就可以
  const id = (await g.post("/shop/order", { items: [{ k: "MEMBER|VIP", q: 1 }], plat: "jp", form: {} })).id; await no(g, { k: x.k, v: x.v }, 409, new RegExp(`訂單 ${id} 的會員費還沒付。先付款或取消那張訂單，再來合併。`)); await g.post("/shop/pay", { id, last5: "12345" }); await no(g, { k: x.k, v: x.v, look: true }, 409, /還在對帳/);
  await s.boss(id + " 已付款"); const r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(r.ok, true, r.error); assert.equal((await s.as(r.t).app()).user.tier, "vip");
  const t = await login(s, "google", "1"); await no(s.as(await s.tok(LINE2)), { k: t.k, v: t.v }, 409, /這個 Google 帳號已經接在另一個 LINE 帳號上了/);
  const f = await family(); f.s.m.set("tier:" + LINE, "vip"); f.s.m.set("tx:" + LINE, String(Date.now() + DAY)); const mine = await f.line.post("/shop/mall", { doc: { store: { name: "小晴選物", open: true }, look: {}, pickups: [], items: [] } }); assert.equal(mine.ok, true, mine.error); const z = await lineTicket(f.s); const two = await f.g.post("/shop/auth/link", { k: z.k, v: z.v }); assert.equal(two.status, 409); assert.match(two.error, /各有一家商城/); assert.equal(f.s.raw(f.b).uid, f.me.uid, "什麼都沒動");
});

test("Google 接 Apple（都沒有 LINE）：留現在用的；之後再接 LINE，兩個一起過去；一個帳號最多接 6 個", async () => {
  const s = setup(), a = await enter(s, "google", "1"), b = await enter(s, "apple", "2", { name: "陳美玲" }), id = await s.as(b.t).order([{ k: K.charm, q: 4 }]), tb = await login(s, "apple", "2");
  let r = await s.as(a.t).post("/shop/auth/link", { k: tb.k, v: tb.v }); assert.deepEqual([r.ok, r.t, r.ways, r.name], [true, a.t, ["google", "apple"], "王小明"]); assert.equal(s.raw(id).uid, a.uid); assert.equal((await enter(s, "apple", "2")).t, a.t);
  const x = await lineTicket(s); r = await s.as(a.t).post("/shop/auth/link", { k: x.k, v: x.v }); assert.deepEqual([r.ok, r.ways], [true, ["line", "google", "apple"]]); assert.equal(s.raw(id).uid, LINE); assert.equal(await whoNow(s.env, b.uid), LINE); assert.equal(s.m.has("idr:" + a.uid), false); assert.equal((await enter(s, "apple", "2")).t, await s.tok(LINE));
  for (let i = 3; i <= 6; i++) { const t = await login(s, "google", String(i)); assert.equal((await s.as(r.t).post("/shop/auth/link", { k: t.k, v: t.v })).ok, true); } const t = await login(s, "google", "7"), no = await s.as(r.t).post("/shop/auth/link", { k: t.k, v: t.v }); assert.equal(no.ok, false); assert.match(no.error, /最多接 6 個/); assert.deepEqual((await s.as(r.t).app()).user.ways, ["line", "google", "apple"]);
});

test("訂單很多的時候：清單放不下的先丟做完的、最舊的；還沒完成的一張都不會不見", async () => {
  const s = setup(), me = await enter(s, "google", "1"), put = (id, uid, status) => s.m.set("o:" + id, JSON.stringify({ id, uid, status, at: `2026-${id.slice(4, 6)}-${id.slice(6, 8)} 10:00`, lines: [{ n: "x", q: 1, price: 1 }], form: {} })), ids = (n, p) => Array.from({ length: n }, (_, i) => `ZO26${String(1 + (i % 11)).padStart(2, "0")}${String(1 + (i % 27)).padStart(2, "0")}${p}${String(i).padStart(2, "0")}`);
  const a = ids(40, "GG"), b = ids(45, "LL"); a.forEach((id, i) => put(id, me.uid, i < 5 ? "已付款" : "已出貨")); b.forEach((id) => put(id, LINE, "已出貨")); s.m.set("ou:" + me.uid, JSON.stringify([...a, "ZO261224NEWW"])); s.m.set("ou:" + LINE, JSON.stringify(b));
  const x = await lineTicket(s); assert.equal((await s.as(me.t).post("/shop/auth/link", { k: x.k, v: x.v })).ok, true); const l = JSON.parse(s.m.get("ou:" + LINE)); assert.equal(l.length, 50); for (const id of a.slice(0, 5)) assert.ok(l.includes(id), "還沒寄的都在"); assert.equal(l[0], "ZO261224NEWW", "內容一時讀不到的（剛下單）也留著，照編號上的日期排"); assert.ok(a.every((id) => s.raw(id).uid === LINE));
});

/* ------------------------------------------------------------------ 拿掉、刪除 */

test("拿掉一種登入：之後用它登入是全新的帳號；主要的那一種不能拿掉", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s), r = await g.post("/shop/auth/link", { k: x.k, v: x.v }), me = s.as(r.t);
  let no = await me.post("/shop/auth/unlink", { way: "line" }); assert.deepEqual([no.status, no.error], [409, "LINE 是這個帳號主要的登入方式，不能拿掉"]); no = await me.post("/shop/auth/unlink", { way: "apple" }); assert.match(no.error, /沒有接 Apple/); assert.equal((await me.post("/shop/auth/unlink", { way: "toString" })).status, 400); assert.equal((await s.post("/shop/auth/unlink", { t: "x", way: "google" })).status, 401);
  const ok = await me.post("/shop/auth/unlink", { way: "google" }), mine = s.as(ok.t); assert.deepEqual([ok.ok, ok.ways], [true, ["line"]]); assert.deepEqual((await mine.app()).user.ways, ["line"]); assert.equal((await mine.app()).orders.length, 3, "東西都還在 LINE 這邊");
  const again = await enter(s, "google", "sub-1"); assert.deepEqual([again.uid, again.linked, again.fresh], [f.me.uid, false, true]); assert.deepEqual((await s.as(again.t).app()).orders, []);
  // 分開之後他又有 VIP、又開店：是另外一家，不會蓋到 LINE 那邊的
  s.m.set("tier:" + f.me.uid, "vip"); s.m.set("tx:" + f.me.uid, String(Date.now() + DAY)); const other = (await s.as(again.t).app()).user.mall; assert.notEqual(other, f.m); assert.equal((await mine.app()).user.mall, f.m);
});

test("拿掉一種登入、刪除帳號：別支手機都要重新登入；拿掉的這一支換一個新的代號，照樣用", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s), r = await g.post("/shop/auth/link", { k: x.k, v: x.v }), out = async (t) => { const a = await s.ask("/shop/app?t=" + t); assert.deepEqual([a.status, (await a.json()).login], [401, true]); assert.equal((await s.as(t).post("/shop/wish", { zone: "jp", text: "我想要的", qty: 10, when: "week" })).status, 401); };
  const link = async () => new URL(await shopLink(s.env, LINE)).searchParams.get("t"), phones = [r.t, x.t, g.t, await link()]; for (const t of phones) assert.equal((await s.as(t).app()).orders.length, 3, "本來每一支都看得到");
  const ok = await s.as(r.t).post("/shop/auth/unlink", { way: "google" }); assert.equal(ok.ok, true); assert.match(ok.t, /^U[0-9a-f]{32}\.[\w-]{16,64}$/, "手機認得的樣子"); assert.equal((await s.as(ok.t).app()).orders.length, 3); for (const t of phones) await out(t);
  // 重新登入、LINE 裡的連結：都是新的，進得去
  for (const t of [(await lineTicket(s)).t, await link()]) assert.equal((await s.as(t).app()).orders.length, 3);
  // 資料庫別的地方還沒看到換過了：剛換的那一個一樣收。版次是簽過名的，自己亂改沒有用
  const key = s.has(/^tv:/); assert.equal(key.length, 2); const kept = key.map((k) => s.m.get(k)); key.forEach((k) => s.m.delete(k)); assert.equal((await s.as(ok.t).app()).ok, true); key.forEach((k, i) => s.m.set(k, kept[i]));
  const [who, code] = ok.t.split("."), old = r.t.split(".")[1]; for (const t of [`${who}.${old}${code.slice(22)}`, `${who}.${code.slice(0, 22)}`, `${who}.${code.slice(0, 22)}zzzzzzzz`, `${who}.${old}zzzzzzzz`, `${who}.${old}-`, `${who}.`]) await out(t);
  // 刪除：全部都登出；留著的那一筆看不出是誰
  await s.boss(f.a + " 取消"); await s.boss(f.b + " 已出貨 E1"); await s.as(ok.t).post("/shop/cancel", { id: f.dg }); const again = await lineTicket(s); assert.equal((await s.as(ok.t).post("/shop/auth/delete", { sure: true })).ok, true); for (const t of [ok.t, again.t]) await out(t);
  assert.deepEqual(s.has(new RegExp(LINE)), []); const back = await lineTicket(s); assert.deepEqual((await s.as(back.t).app()).orders, [], "再來就是新的客人");
});

test("還沒搬完就要拿掉：先搬完再拿掉，東西不會留在拿掉的那一個裡面", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s); s.trip.get = (k) => k.startsWith("ws:" + f.me.uid); const r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(r.late, true); const me = s.as(r.t);
  assert.equal((await me.post("/shop/auth/unlink", { way: "google" })).status, 503, "還搬不動：先不拿掉"); assert.deepEqual((await linksOf(s.env, LINE)).ids, [f.me.uid]); s.trip.get = null;
  const ok = await me.post("/shop/auth/unlink", { way: "google" }); assert.deepEqual([ok.ok, ok.ways], [true, ["line"]]); const d = await s.as(ok.t).app(); assert.equal(d.wishes.length, 2); assert.equal(d.user.mall, f.m); assert.equal((await enter(s, "google", "sub-1")).fresh, true);
});

test("刪除帳號：先看會怎樣（要等哪幾張、哪幾張會取消）；要很清楚地說要刪才動手；老闆的不能刪", async () => {
  const f = await family(), { s, g } = f; let r = await g.post("/shop/auth/delete"); assert.deepEqual(r, { status: 200, ok: true, look: true, open: [f.b], cut: [f.dg], member: true, mall: true });
  r = await g.post("/shop/auth/delete", { sure: "yes" }); assert.equal(r.look, true, "要很清楚地說要刪"); assert.ok(s.m.has("ou:" + f.me.uid)); assert.equal(s.raw(f.dg).status, "待付款", "先看不動手"); assert.deepEqual(s.has(/^bye:/), []);
  assert.equal((await s.as(await s.tok(OWNER)).post("/shop/auth/delete", { sure: true })).status, 403); assert.equal((await s.post("/shop/auth/delete", { t: "x", sure: true })).status, 401);
  const o = (x) => finished({ lines: [{ n: "a" }], ...x }); assert.deepEqual([o({ status: "已出貨" }), o({ status: "已取消" }), o({ status: "已退款" }), o({ status: "已付款", lines: [{ mem: "vip" }] }), o({ status: "已付款", mode: "ship", plat: "daigou" }), o({ status: "已付款", lines: [{ b: "Kamio 文具" }], sh: { Kamio: {} } })], Array(6).fill(true)); assert.deepEqual([o({ status: "已付款" }), o({ status: "待付款", lines: [{ mem: "vip" }] }), o({ status: "沒搶到-待退款" }), o({ status: "已付款", lines: [{ b: "Kamio 文具" }, { b: "Nakajima 吊飾" }], sh: { Kamio: {} } })], Array(4).fill(false));
  // 哪幾張可以直接取消：會員費還沒付、但是已經有一張用這個會員價買的付了錢，就要我們先處理
  const buy = (x) => ({ lines: [{ n: "a" }], tier: "none", ...x }), vip = buy({ id: "M", status: "待付款", at: "2026-12-01 10:00", memGranted: "vip", prevTier: "none", lines: [{ mem: "vip" }] }), used = (status) => buy({ id: "P", status, tier: "vip", at: "2026-12-02 10:00" }), ids = (list) => { const x = goingOf(list); return [x.cut.map((v) => v.id), x.open.map((v) => v.id)]; };
  assert.deepEqual(ids([vip, used("已付款")]), [[], ["M", "P"]]); assert.deepEqual(ids([vip, used("待付款")]), [["M", "P"], []]); assert.deepEqual(ids([vip, used("已出貨")]), [[], ["M"]]); assert.deepEqual(ids([{ ...vip, memReverted: true }, used("已付款")]), [["M"], ["P"]]); assert.deepEqual(ids([buy({ id: "W", status: "已回報匯款" }), buy({ id: "C", status: "待確認" })]), [[], ["W", "C"]], "說付過錢的不會自己取消");
});

test("刪除帳號：還沒付錢的一起取消（券還他、老闆知道）；看過之後又多一張的，先給他看", async () => {
  const f = await family(), { s, g } = f; await s.boss(f.b + " 已出貨 E1"); s.sent.length = 0;
  let r = await g.post("/shop/auth/delete", { sure: true }); assert.deepEqual([r.ok, r.status, r.cut, r.open], [false, 409, [f.dg], []]); assert.match(r.error, new RegExp(f.dg + " 還沒付款")); assert.equal(s.raw(f.dg).status, "待付款", "沒看過的不會取消");
  const two = await g.order([{ k: K.charm, q: 4 }]); r = await g.post("/shop/auth/delete", { sure: true, cut: [f.dg] }); assert.deepEqual([r.status, r.cut.sort()], [409, [f.dg, two].sort()]); assert.match(r.error, new RegExp("訂單 " + two + " 還沒付款")); s.sent.length = 0;
  assert.deepEqual(await g.post("/shop/auth/delete", { sure: true, cut: [f.dg, two] }), { status: 200, ok: true }); assert.deepEqual([s.raw(f.dg).status, s.raw(two).status, s.raw(two).cancelBy, s.raw(two).uid[0]], ["已取消", "已取消", "客人", "X"]);
  assert.deepEqual(s.sent.map((x) => x.to), [OWNER], "一則就好"); assert.match(s.sent[0].text, /刪除帳號，還沒付款的訂單取消了/); assert.ok([f.dg, two].every((id) => s.sent[0].text.includes(id))); assert.deepEqual(s.has(new RegExp(f.me.uid)), []);
});

test("刪除帳號：付過錢、還沒寄出的先登記；全部寄出滿兩個星期自動刪，刪完說一聲；登記過的還看得到訂單", async () => {
  const f = await family(), { s, g } = f, bye = "bye:" + f.me.uid, run = (now) => runGoodbyes(s.env, s.ctx, s.deps, now), T = Date.now(); s.sent.length = 0;
  let r = await g.post("/shop/auth/delete", { sure: true, cut: [f.dg], later: true }); assert.deepEqual([r.ok, r.later, r.open, r.cut, r.due], [true, true, [f.b], [], undefined]); assert.ok(r.asked >= T); assert.equal(s.raw(f.dg).status, "已取消"); await s.idle();
  assert.equal(s.sent.length, 2); assert.ok(s.sent.every((x) => x.to === OWNER)); const note = s.sent.find((x) => /登記要刪除帳號/.test(x.text)).text; assert.match(note, new RegExp(f.b)); assert.match(note, /照平常出貨就好/);
  let d = await g.app(); assert.deepEqual(d.user.bye, { at: r.asked }); assert.equal(d.orders.length, 2, "登記之後照樣看得到訂單"); r = await g.post("/shop/auth/delete"); assert.deepEqual([r.asked, r.open, r.cut], [d.user.bye.at, [f.b], []]); s.sent.length = 0;
  await g.post("/shop/auth/delete", { sure: true, later: true }); await s.idle(); assert.deepEqual(s.sent, [], "再按一次不會再吵老闆"); assert.equal((await g.app()).user.bye.at, d.user.bye.at);
  // 還沒寄：每天看，都不動；等了兩個月還沒寄，提醒老闆一次（可能寄了忘記按）
  assert.equal(await run(T + 50 * DAY), 0); assert.deepEqual(JSON.parse(s.m.get(bye)), { at: d.user.bye.at }); assert.deepEqual(s.sent, []); await run(T + 61 * DAY); await run(T + 62 * DAY); assert.equal(s.sent.length, 1); assert.deepEqual([s.sent[0].to, s.sent[0].text.includes(f.b)], [OWNER, true]); assert.match(s.sent[0].text, /記得按「已出貨」/); await run(T + 122 * DAY); assert.equal(s.sent.length, 2); assert.equal((await g.app()).user.bye.at, d.user.bye.at); await s.boss(f.b + " 已付款"); await s.boss(f.b + " 已出貨 E63045678901");
  // 寄出了：從看到的那一天開始算兩個星期；中間都還看得到寄件代碼
  assert.equal(await run(T), 0); d = await g.app(); assert.equal(d.user.bye.due, T + REST); assert.equal(REST, 14 * DAY); assert.equal((await g.post("/shop/auth/delete")).due, T + REST); assert.equal(await run(T + REST - DAY), 0); assert.ok((await g.app()).orders.some((o) => o.track === "E63045678901" || o.groups.some((x) => x.track === "E63045678901")));
  assert.equal(await run(T + REST - 20e3), 1, "每天看的時間差幾秒，不會多等一天"); await s.idle(); assert.deepEqual(s.has(new RegExp(f.me.uid)), []); assert.deepEqual(s.has(/^bye:/), []); assert.equal(s.raw(f.b).lineName, "已刪除帳號"); assert.doesNotMatch(JSON.stringify([...s.m].filter(([k]) => k !== "o:" + f.a)), /王小明|0912345678|小明選物|E63045678901/);
  // 用 Google 登入的沒有 LINE：下次打開 app，伺服器說清楚是刪掉了，不是過期
  const out = await s.ask("/shop/app?t=" + g.t); assert.equal(out.status, 401); const say = await out.json(); assert.deepEqual([say.login, say.gone], [true, true]); assert.match(say.error, /刪掉了/); assert.deepEqual(await g.post("/shop/auth/delete", { sure: true, later: true }), { status: 200, ok: true }, "回應沒送到、再按一次：是刪好了"); r = await g.post("/shop/auth/delete", { keep: true }); assert.deepEqual([r.status, r.gone], [401, true]); assert.equal((await s.post("/shop/auth/delete", { t: g.t + "x", sure: true })).gone, undefined, "亂打的不會說刪掉了"); assert.equal((await enter(s, "google", "sub-1")).fresh, true); assert.equal(await run(T + 2 * REST), 0, "做完就沒有了");
});

test("刪除帳號：登記過的可以反悔；又買新的就等那一張；現在就要刪也可以；LINE 的客人刪完收得到一則", async () => {
  let f = await family(), { s, g } = f, T = Date.now(); const run = (now) => runGoodbyes(s.env, s.ctx, s.deps, now), ask = (more) => g.post("/shop/auth/delete", { sure: true, cut: [f.dg], later: true, ...more });
  await ask(); assert.deepEqual(await g.post("/shop/auth/delete", { keep: true }), { status: 200, ok: true, kept: true }); assert.equal((await g.app()).user.bye, undefined); await s.boss(f.b + " 已出貨 E1"); assert.equal(await run(T + 90 * DAY), 0); assert.equal((await g.app()).ok, true, "反悔了就不會刪");
  // 他按「登記」的時候剛好寄出了：說好寄出兩個星期後才刪，就不會馬上刪
  let r = await ask(); assert.equal(r.later, true); assert.deepEqual(r.open, []); await run(T); assert.ok((await g.app()).user.bye.due);
  // 登記之後又買：付了錢的要等它，沒付錢的到時候一起取消
  const more = await g.order([{ k: K.charm, q: 4 }]); await s.boss(more + " 已付款"); assert.equal(await run(T + REST), 0); assert.equal((await g.app()).user.bye.due, undefined, "日子重算"); await s.boss(more + " 已出貨 E2"); const last = await g.order([{ k: K.pen, q: 6 }]); await run(T + REST); assert.equal(await run(T + 2 * REST), 1); assert.deepEqual([s.raw(last).status, s.raw(last).lineName], ["已取消", "已刪除帳號"]);
  // 都寄出了、不想等：現在就刪
  f = await family(); ({ s, g } = f); await ask(); await s.boss(f.b + " 已出貨 E1"); assert.deepEqual(await g.post("/shop/auth/delete", { sure: true }), { status: 200, ok: true }); assert.deepEqual(s.has(/^bye:/), []);
  // LINE 的客人（合在一起的）：刪完傳一則，兩種登入都是新的客人了
  f = await family(); ({ s, g } = f); const x = await lineTicket(s), j = await g.post("/shop/auth/link", { k: x.k, v: x.v }), me = s.as(j.t); await s.boss(f.a + " 取消"); r = await me.post("/shop/auth/delete", { sure: true, cut: [f.dg], later: true }); assert.equal(r.later, true); await s.boss(f.b + " 已出貨 E1"); await run(T); s.sent.length = 0;
  assert.equal(await run(T + REST), 1); await s.idle(); assert.deepEqual(s.sent.map((m) => m.to), [LINE]); assert.match(s.sent[0].text, /帳號和資料都刪除好了/); assert.deepEqual(s.has(new RegExp(LINE + "|" + f.me.uid)), []); for (const t of [j.t, g.t, x.t]) assert.equal((await (await s.ask("/shop/app?t=" + t)).json()).gone, true);
});

test("刪除帳號：登記了的不能合併，說要先反悔；做到一半資料庫壞掉，隔天接著做完；老闆的、壞掉的記錄不會卡住別人", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s), run = (now) => runGoodbyes(s.env, s.ctx, s.deps, now), T = Date.now(); await g.post("/shop/auth/delete", { sure: true, cut: [f.dg], later: true });
  let r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.equal(r.status, 409); assert.match(r.error, /^這個帳號登記了要刪除。先在「刪除帳號」按「不刪了」/); const y = await login(s, "google", "sub-1"); r = await s.as(x.t).post("/shop/auth/link", { k: y.k, v: y.v }); assert.match(r.error, /^Google 那個帳號登記了要刪除。先用它登入，在/);
  await s.boss(f.b + " 已出貨 E1"); s.m.set("bye:zzz", "{}"); s.m.set("bye:G" + "0".repeat(32), "壞掉的"); await run(T); assert.deepEqual(s.has(/^bye:/), ["bye:" + f.me.uid], "看不懂的清掉");
  s.trip.n = 0; s.trip.at = 12; assert.equal(await run(T + REST), 0, "壞在一半"); s.trip.at = 0; assert.ok(s.m.has("bye:" + f.me.uid), "還記著，明天再做"); assert.equal(await run(T + REST + DAY), 1); await s.idle(); assert.deepEqual(s.has(new RegExp(f.me.uid)), []); assert.doesNotMatch(JSON.stringify([...s.m].filter(([k]) => k !== "o:" + f.a)), /王小明|0912345678|小明選物/);
  // 一天最多刪幾個：剩下的明天
  const many = setup(); for (let i = 1; i <= 5; i++) many.m.set("bye:G" + String(i).repeat(32), JSON.stringify({ at: 1, clear: 1 })); assert.equal(await runGoodbyes(many.env, many.ctx, many.deps), 3); assert.equal(await runGoodbyes(many.env, many.ctx, many.deps), 2); assert.deepEqual(many.has(/^bye:/), []);
});

test("刪除帳號：帳還在、是誰不見了；券、許願、照片、通知、商城、LINE 的聊天紀錄、接在一起的登入都清掉", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s), r = await g.post("/shop/auth/link", { k: x.k, v: x.v }), me = s.as(r.t); s.deps.gap = 0;
  for (const k of ["h:", "s:", "last:", "tg:", "org:", "cty:", "care:done:", "nm:", "bag:shop:", "bag:mall:"]) s.m.set(k + LINE, "x"); s.m.set("n:小晴", LINE); s.m.set("n:小貝", LINE2); s.m.set("h:" + LINE2, "別人的"); s.m.set("ct:" + LINE, "{}"); s.m.set("carts", JSON.stringify([LINE2, LINE]));
  await s.boss(f.a + " 取消"); await s.boss(f.b + " 已出貨 E1"); await me.post("/shop/cancel", { id: f.dg }); await s.boss(f.b + " 備註 王小明 很客氣"); const was = s.raw(f.b), all = s.m.get("orders"); s.sent.length = 0;
  const del = await me.post("/shop/auth/delete", { sure: true }); assert.deepEqual(del, { status: 200, ok: true }); const o = s.raw(f.b);
  assert.deepEqual([o.total, o.qty, o.lines, o.status, o.at, o.form.pay], [was.total, was.qty, was.lines, was.status, was.at, was.form.pay], "帳一毛都沒變"); assert.match(o.uid, /^X[0-9a-f]{32}$/); assert.equal(s.raw(f.dg).uid, o.uid, "同一個人的單還看得出是同一個人的"); assert.equal(o.lineName, "已刪除帳號");
  assert.equal(s.m.get("orders"), all, "老闆的訂單清單不變"); const dump = JSON.stringify([...s.m]); assert.doesNotMatch(dump, /王小明|0912345678|測試門市|請輕放|小明選物|Google 的許願|LINE 的許願|小晴/);
  assert.deepEqual(s.has(new RegExp(LINE)), []); assert.deepEqual(s.has(new RegExp(f.me.uid)), []); assert.deepEqual(s.has(/^ml/), []); assert.equal(s.m.get("n:小貝"), LINE2); assert.equal(s.m.get("h:" + LINE2), "別人的"); assert.deepEqual(JSON.parse(s.m.get("carts")), [LINE2]); assert.deepEqual(s.sent, [], "不用吵老闆");
  assert.equal((await enter(s, "google", "sub-1")).fresh, true, "再來就是新的客人"); assert.ok((await buildData(s.env, s.deps)).orders.some((x) => x.id === f.b), "後台還打得開、看得到那張單"); assert.match(await s.boss(f.b + " 通知 你好"), /./);
});

test("刪除帳號：訂單上找得到是誰的（後五碼、轉帳的時間、寄件代碼）也不留；帳還是一樣", async () => {
  const f = await family(), { s, g } = f, o0 = s.raw(f.b); await g.post("/shop/cancel", { id: f.dg });
  s.m.set("o:" + f.b, JSON.stringify({ ...o0, paid5: "58213", paid5At: "2026-12-20 21:08", payShot: true, payInfo: { method: "轉帳", amount: o0.total, to: "000-0000-0000", from5: "58213", time: "2026/12/20 21:07:33" } }));
  assert.match(await s.boss(f.b + " 分批出貨 全部 E63045678901"), /^好👌/); const was = s.raw(f.b); assert.match(JSON.stringify(was), /58213/); assert.match(JSON.stringify(was), /E63045678901/); const money = (await buildData(s.env, s.deps)).stats;
  assert.deepEqual(await g.post("/shop/auth/delete", { sure: true }), { status: 200, ok: true }); const o = s.raw(f.b);
  assert.doesNotMatch(JSON.stringify([...s.m]), /58213|21:07:33|E63045678901/); assert.deepEqual(o.payInfo, { method: "轉帳", amount: was.total }); assert.deepEqual([o.total, o.lines, o.paidAt, o.status, Object.keys(o.sh)], [was.total, was.lines, was.paidAt, "已出貨", Object.keys(was.sh)]);
  assert.ok(Object.values(o.sh).every((x) => x.at && !("track" in x))); assert.deepEqual((await buildData(s.env, s.deps)).stats, money, "後台的營業額一樣");
});

test("刪除帳號：在 LINE 改過名字的，以前的名字也一起刪，不會再收到湊單邀請", async () => {
  const s = setup({ "n:小晴": LINE, "n:晴晴手作": LINE, "n:小貝": LINE2, "n:小貝二號": LINE2, ["wn:" + LINE]: "晴晴手作" }), me = await lineTicket(s, LINE, "晴晴手作");
  assert.equal((await s.as(me.t).post("/shop/auth/delete", { sure: true })).ok, true); assert.deepEqual(s.has(/^n:/), ["n:小貝", "n:小貝二號"].sort()); assert.deepEqual(s.has(new RegExp(LINE)), []); assert.ok(![...s.m.values()].includes(LINE));
  // Google 登入的沒有在 LINE 說過話：不用去翻名單
  const z = setup({ "n:小貝": LINE2 }), b = await enter(z, "google", "77"); let looked = 0; const list = z.env.SESSIONS.list; z.env.SESSIONS.list = (o) => { if (o.prefix === "n:") looked++; return list(o); }; assert.equal((await z.as(b.t).post("/shop/auth/delete", { sure: true })).ok, true); assert.equal(looked, 0); assert.ok(z.m.has("n:小貝"));
});

test("刪到一半資料庫壞掉：再按一次會接著刪完，不會留下個資", async () => {
  const ready = async () => { const f = await family(); await f.s.boss(f.b + " 已出貨 E1"); await f.g.post("/shop/cancel", { id: f.dg }); f.s.trip.n = 0; return f; };
  const c = await ready(); await c.g.post("/shop/auth/delete", { sure: true }); const steps = c.s.trip.n; assert.ok(steps > 25);
  for (let at = 1; at <= steps; at += 2) {
    const f = await ready(), { s, g } = f; s.trip.at = at; let r = await g.post("/shop/auth/delete", { sure: true }); s.trip.at = 0; if (!r.ok) { assert.equal(r.status, 503, `第 ${at} 步`); r = await g.post("/shop/auth/delete", { sure: true }); }
    assert.equal(r.ok, true, r.error); assert.deepEqual(s.has(new RegExp(f.me.uid)), [], `斷在第 ${at} 步`); assert.doesNotMatch(JSON.stringify([...s.m].filter(([k]) => k !== "o:" + f.a)), /王小明|0912345678|小明選物|Google 的許願/, `斷在第 ${at} 步`); assert.equal(s.raw(f.a).form.phone, "0912345678", "別人的訂單不會動到");
  }
});

test("Apple：有設金鑰的，登入時換一把留著，刪除帳號時通知 Apple 取消授權；沒設就不用", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), pem = "-----BEGIN PRIVATE KEY-----\\n" + Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64").replace(/(.{64})/g, "$1\n") + "\n-----END PRIVATE KEY-----";
  let s = setup({}, { APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KEY1", APPLE_KEY: pem }); net.codes["c-1"] = "refresh-1"; const a = await enter(s, "apple", "1"); assert.deepEqual(JSON.parse(s.m.get("ar:" + a.uid)), { r: "refresh-1", id: SET.APPLE_WEB_ID });
  const [h, p, g] = net.appleAsk.client_secret.split("."), body = JSON.parse(Buffer.from(p, "base64url")); assert.deepEqual([JSON.parse(Buffer.from(h, "base64url")), body.iss, body.sub, body.aud], [{ alg: "ES256", kid: "KEY1" }, "TEAM", SET.APPLE_WEB_ID, "https://appleid.apple.com"]); assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, Buffer.from(g, "base64url"), new TextEncoder().encode(h + "." + p)));
  assert.equal((await s.as(a.t).post("/shop/auth/delete", { sure: true })).ok, true); assert.deepEqual(net.revoked.map((x) => [x.token, x.client_id]), [["refresh-1", SET.APPLE_WEB_ID]]); assert.deepEqual(s.has(/^ar:/), []);
  s = setup(); const b = await enter(s, "apple", "1"); assert.deepEqual(s.has(/^ar:/), []); assert.ok(!net.asked.some((x) => /auth\/token/.test(x))); assert.equal((await s.as(b.t).post("/shop/auth/delete", { sure: true })).ok, true);
});

/* ------------------------------------------------------------------ 其他 */

test("一直試會先擋一下；資料庫讀不到說等一下，不會變成登入過期、也不會動到東西；亂打的網址有回應", async () => {
  let s = setup(), n = 0; while ((await leave(s, "google")).to.host === "accounts.google.com") n++; assert.equal(n, WHO_LIMITS.go); assert.equal((await leave(s, "google", "&to=z-jp")).to.search, "?e=busy&z=jp");
  s = setup(); const { k, v } = await login(s, "google", "1"); for (let i = 0; i < WHO_LIMITS.go; i++) await s.post("/shop/auth/enter", {}); assert.deepEqual([(await s.post("/shop/auth/enter", { k, v })).status, (await s.post("/shop/auth/enter", { k, v })).busy], [429, true]);
  s = setup(); const z = await enter(s, "google", "9"), all = async (path, b, n) => { for (let i = 0; i < n; i++) assert.notEqual((await s.as(z.t).post(path, b)).status, 429); return (await s.as(z.t).post(path, b)).status; }; assert.equal(await all("/shop/auth/link", { k: "x" }, WHO_LIMITS.link), 429); assert.equal(await all("/shop/auth/delete", {}, WHO_LIMITS.link), 429); const del = async () => s.as((await enter(s, "google", "9")).t).post("/shop/auth/delete", { sure: true }); for (let i = 0; i < WHO_LIMITS.del; i++) assert.equal((await del()).ok, true, "刪了、再登入、再刪"); assert.equal((await del()).status, 429);
  s = setup(); const a = await enter(s, "google", "1"), t = await login(s, "google", "1"); s.trip.get = (key) => key.startsWith("idl:"); assert.deepEqual([(await s.post("/shop/auth/enter", { k: t.k, v: t.v })).status, (await s.as(a.t).post("/shop/auth/unlink", { way: "google" })).status], [503, 503]); await assert.rejects(s.as(a.t).app(), "讀不到「現在是誰」：丟錯誤（worker.js 回「系統暫時出錯」），不能當成沒登入");
  s.trip.get = null; for (const [p, i, status] of [["/shop/auth", {}, 404], ["/shop/auth/", {}, 404], ["/shop/auth/nope", {}, 404], ["/shop/auth/enter", {}, 404], ["/shop/auth/facebook?c=x", {}, 404], ["/shop/auth/ways/back", {}, 404], ["/shop/auth/link", { method: "POST", body: "{壞" }, 400], ["/shop/auth/link", { method: "POST", body: "[]" }, 400], ["/shop/auth/enter", { method: "POST", body: "x".repeat(20001) }, 413]]) { const r = await s.ask(p, i); assert.equal(r.status, status, p); assert.equal((await r.json()).ok, false); }
  assert.equal(await handleWho(new Request(HOST + "/shop/authx"), s.env, s.ctx, s.deps), null); s = setup({}, { LINE_CHANNEL_SECRET: "" }); assert.equal((await leave(s, "google")).to.search, "?e=fail", "沒有簽名用的密碼就不發票");
});

test("搬不動的時候：app 照樣打得開、看得到手上有的，一分鐘內不會一直重搬", async () => {
  const f = await family(), { s, g } = f, x = await lineTicket(s); s.trip.get = (k) => k.startsWith("ws:" + f.me.uid); const r = await g.post("/shop/auth/link", { k: x.k, v: x.v }); assert.deepEqual([r.ok, r.late], [true, true]); s.trip.n = 0; const d = await s.as(r.t).app(); assert.equal(d.ok, true); assert.equal(d.orders.length, 3, "訂單在許願前面搬，已經到了"); assert.equal(s.trip.n, 0, "一分鐘內不重做");
  s.trip.get = null; const now = Date.now; Date.now = () => now() + 61e3; try { await s.as(r.t).app(); } finally { Date.now = now; } await whole(f, r.t); assert.equal(typeof settle, "function"); beforeEach;
});
