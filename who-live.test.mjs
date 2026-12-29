// 三種登入走一整趟：客人的 app（app/js/live）接到真的伺服器程式，Google、Apple、LINE 是假的。
// 看的是手機這一邊：帶什麼出去、回來怎麼換成登入、斷線怎麼接、兩個帳號合在一起之後這支手機上的東西在不在。伺服器那一半在 app-who.test.mjs。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { handleShop, sign } from "./shop.js";
import { handleDaigou } from "./daigou.js";
import { handleWomen } from "./women.js";
import { handleWho, forgetKeys, runGoodbyes, REST } from "./app-who.js";
import { handleMallApi } from "./app-mall.js";
import { handleWishApi } from "./app-wish.js";
import { addNotes, holdPush, forgetRecent, WAIT } from "./app-inbox.js";
import { tallyReset } from "./app-tally.js";
import { halfOf } from "./who-id.js";
import { pubKey } from "./mask.js";

const say = console.log; console.log = () => {}; WAIT.ms = 1;
const ANN = "U" + "a".repeat(32), OWNER = "U" + "d".repeat(32), HOST = "https://shop.test";
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "https://img.test/k.jpg" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 1000, v: 900, c0: 700, moq: "4", pack: "4 個起", st: "", pb: { c: "JPY", d: 3000 }, img: "https://img.test/n.jpg" },
];
const PEN = pubKey("Kamio 文具|K-1"), CHARM = pubKey("Nakajima 吊飾|N-1");

/* ---------- 假的 Google、Apple：真的簽名，伺服器真的驗 ---------- */
const keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
async function jwt(way, sub, nonce, more = {}) {
  const now = Math.floor(Date.now() / 1000), body = `${b64({ alg: "RS256", kid: "k1" })}.${b64({ iss: way === "google" ? "https://accounts.google.com" : "https://appleid.apple.com", aud: way === "google" ? "g-client" : "tw.test.web", sub, nonce, iat: now, exp: now + 600, ...more })}`;
  return `${body}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
}

/* ---------- 假的資料庫、整個伺服器 ---------- */
const m = new Map(), meta = new Map(), START = { owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), "dg:seeded": "1", "dg:idx": "[]", "dg:rates": JSON.stringify({ manual: { JPY: 0.22 }, day: "2099-01-01" }) };
const env = { LINE_CHANNEL_SECRET: "test", GOOGLE_CLIENT_ID: "g-client", APPLE_WEB_ID: "tw.test.web", SESSIONS: {
  get: async (k, as) => { const one = (x) => { const v = m.get(x) ?? null; return as === "json" && v ? JSON.parse(v) : v; }; return Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k); },
  put: async (k, v, o) => { m.set(k, v instanceof ReadableStream ? await new Response(v).text() : String(v)); if (o?.metadata) meta.set(k, o.metadata); }, delete: async (k) => { m.delete(k); },
  getWithMetadata: async (k, as) => ({ value: !m.has(k) ? null : as === "stream" ? new Response(m.get(k)).body : m.get(k), metadata: meta.get(k) || null }),
  list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const jobs = [], ctx = { waitUntil: (p) => jobs.push(p.catch(() => {})) };
const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, displayName: async (e, u) => m.get("wn:" + u) || "小安", lineApi: async (e, path, body) => { const h = await holdPush(env, path, body); return h?.res || { ok: true }; }, ver: "t", catStamp: async () => "t", gap: 0 };
const serve = async (rq) => {
  const p = new URL(rq.url).pathname, r = p.startsWith("/women") ? handleWomen(rq) : p.startsWith("/daigou") ? await handleDaigou(rq, env, ctx, deps)
    : (await handleAppApi(rq.clone(), env, ctx, deps)) || (await handleWho(rq.clone(), env, ctx, deps)) || (await handleMallApi(rq.clone(), env, ctx, deps)) || (await handleWishApi(rq.clone(), env, ctx, deps)) || (await handleShop(rq, env, ctx, deps));
  while (jobs.length) await Promise.all(jobs.splice(0));
  return r;
};
/** net(路徑) 決定這一次會怎樣：""＝正常｜"lost"＝伺服器做完了、回應沒回來｜"dead"＝根本沒送到｜"slow"＝慢慢回｜"busy"＝伺服器在忙 */
let net = () => "", asked = [];
let out = 0;      // 手機送出去、還沒回來的，加上排好等一下要在背景問的
globalThis.fetch = async (input, init) => { out++; try { return await wire(input, init); } finally { out--; } };
const wire = async (input, init) => {
  const rq = new Request(input, { ...init, headers: { ...init?.headers, ...(init?.body ? { "content-length": String(Buffer.byteLength(init.body)) } : {}) } }), u = new URL(rq.url);
  if (u.host === "api.line.me") return Response.json(u.pathname === "/v2/profile" ? { userId: ANN, displayName: "小安" } : { client_id: "2011841725" });      // LINE：不管拿什麼來，都是小安
  if (u.href === "https://www.googleapis.com/oauth2/v3/certs" || u.href === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [jwk] });
  const how = net(u.pathname);
  asked.push(u.pathname);
  if (how === "dead") throw new TypeError("network");
  if (how === "busy") return Response.json({ ok: false, busy: true, error: "系統忙線中，等幾秒再試一次" }, { status: 503 });
  if (how === "slow") await new Promise((ok) => nap(ok, 60));
  const r = await serve(rq);
  if (how === "lost") throw new TypeError("network");
  return r;
};
const nap = globalThis.setTimeout, pause = (n) => new Promise((ok) => nap(ok, n));
/** 等手機安靜下來：在背景自己問的（登記刪除、下單之後過幾秒都會再問一次）都問完、都回來了 */
const still = async () => { do await pause(5); while (out); };
let later = [];      // 打開之後才要跳出來的那一句（live/shop.js 的 say 等 900 毫秒）
globalThis.setTimeout = (fn, n = 0, ...a) => {
  if (fn.name === "quiet") { out++; return nap(() => fn(...a).finally(() => { out--; }), n / 50); }
  const id = nap(fn, n / 50, ...a); if (n === 900) later.push(id); return id;
};
globalThis.setInterval = () => 0;

/* ---------- 假的手機 ---------- */
const kept = new Map();
let full = false;
globalThis.localStorage = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error("QuotaExceeded"); kept.set(k, String(v)); }, removeItem: (k) => kept.delete(k) };
const loc = (globalThis.location = { search: "", pathname: "/app/", hash: "", went: "", set href(u) { this.went = u; }, get href() { return HOST + this.pathname + this.search; } });
globalThis.history = { state: null, replaceState: (s, t, url) => { loc.search = new URL(url, HOST).search; } };
globalThis.document = { hidden: false, addEventListener() {} };
const ui = (globalThis.__ui = { said: [], nav: { route: "home", params: {}, depth: 1, refresh() {}, replace() {} }, restarts: 0 });
const PC = { os: "pc", app: "chrome", inside: false, home: false }, APP = { os: "ios", app: "safari", inside: false, home: true }, IN_LINE = { os: "ios", app: "liff", inside: true, home: false };
const fake = (source) => ({ format: "module", shortCircuit: true, source });
registerHooks({ load(url, c, next) {
  if (url.endsWith("/app/js/config.js")) return fake(`export const LIVE = { base: ${JSON.stringify(HOST)}, ways: ["line", "google", "apple"] };`);
  if (url.endsWith("/app/js/core/app.js")) return fake("export const nav = globalThis.__ui.nav; export const restart = () => { globalThis.__ui.restarts++; };");
  if (url.endsWith("/app/js/core/sheet.js")) return fake("export const toast = (t) => { globalThis.__ui.said.push(t); };");
  if (url.endsWith("/app/js/core/place.js")) return fake(readFileSync(new URL(url), "utf8").replace("export function place() {", "export function place() { if (globalThis.__place) return globalThis.__place;"));
  return next(url, c);
} });
const { mdTw } = await import("./app/js/core/format.js"), { handleAppApi } = await import("./app-live.js");      // 伺服器的下載頁也用 place.js：要等上面換成假的手機再載入
const S = await import("./app/js/data/session.js"), N = await import("./app/js/data/notes.js"), W = await import("./app/js/data/who.js");
const { favs, toggleFav } = await import("./app/js/data/favs.js");

const token = () => [...kept].find(([, v]) => /^[UGA][0-9a-f]{32}\./.test(v))?.[1] || "", me = () => token().split(".")[0];
const cart = () => S.session.get().cart.map((l) => [l.id, l.qty]), note = () => JSON.parse(kept.get("zoare-app/who") || "null");
const PICK = { name: "收件人", phone: "0900000000", store: "測試門市" };
let app, turn = 0;
/** 打開 app（重新整理也是它）。q＝網址後面帶的，moved＝從 LINE 換過來的（網址帶著 b=1，shop/boot.js 看的） */
async function open(q = "", moved = false) {
  loc.search = q; loc.went = ""; ui.said.length = 0; later.splice(0).forEach(clearTimeout);      // 重新整理：上一頁還沒跳出來的就不會跳了
  app = await import(`./app/js/live/shop.js?${++turn}`);
  return app.open({ moved });
}
/** 全部重來。here＝在哪裡打開的 */
function fresh(here = PC) {
  m.clear(); for (const [k, v] of Object.entries(START)) m.set(k, v);
  for (const u of [ANN]) { m.set("tier:" + u, "vip"); m.set("tx:" + u, String(Date.now() + 20 * 864e5)); m.set("wn:" + u, "小安"); }
  kept.clear(); full = false; net = () => ""; asked = []; globalThis.__place = here; forgetRecent(); forgetKeys(); tallyReset();
  S.session.set({ cart: [], orders: [], sending: {} }); favs.set({ ids: [] }); N.clearNotes(); ui.restarts = 0;
}
const asLine = async () => `?t=${ANN}.${await sign(env, ANN)}`;
/** 按了之後真的走一趟：去對方那裡、登入、送回來。回傳回來的網址帶著什麼。why＝在對方那裡按了取消 */
async function away(way, sub, { why = "", name = "王小明" } = {}) {
  const go = await serve(new Request(loc.went)), to = new URL(go.headers.get("location"), HOST), nonce = to.searchParams.get("nonce");
  assert.equal(to.host, way === "google" ? "accounts.google.com" : "appleid.apple.com");
  const back = await serve(new Request(`${HOST}/shop/auth/${way}/back`, { method: "POST", body: new URLSearchParams({ state: to.searchParams.get("state"), ...(why ? { error: why } : { id_token: await jwt(way, sub, nonce, way === "google" ? { name } : {}) }) }) }));
  return new URL(back.headers.get("location"), HOST).search;
}
/** 用 LINE 登入，走「票」那條路（在「登入方式」加上 LINE 用的）：LINE 打開 /shop/liff，登入完換一張票帶回來 */
async function awayLine() {
  const to = new URL((await serve(new Request(loc.went))).headers.get("location")); assert.equal(to.host, "liff.line.me");
  const r = await (await serve(new Request(`${HOST}/shop/liff-auth`, { method: "POST", body: JSON.stringify({ at: "x", w: to.searchParams.get("w") }) }))).json(); assert.equal(r.out, true);
  return new URL(r.url).search;
}
/** 用 Google（或 Apple）登入好，停在首頁 */
async function signed(way = "google", sub = "sub-1", more) { await open(); await app.signIn(way); const q = await away(way, sub, more); assert.equal(await open(q), null); return me(); }

/* ================================================================== 登入 */

test("去登入：只帶出密碼的一半，密碼留在手機；要去哪也帶著", async () => {
  fresh(); assert.deepEqual(await open(), { route: "login" });
  await app.signIn("google", "p-k3f9ab");
  const u = new URL(loc.went), n = note();
  assert.equal(u.pathname, "/shop/auth/google"); assert.deepEqual([...u.searchParams.keys()].sort(), ["c", "to"]);
  assert.equal(u.searchParams.get("c"), await halfOf(n.v)); assert.match(n.v, /^[\w-]{43}$/); assert.ok(!loc.went.includes(n.v)); assert.deepEqual([n.way, n.want], ["google", "in"]);
  const v = n.v; await app.signIn("apple"); assert.notEqual(note().v, v, "每次都換一個");
  await app.signIn("line", "z-women"); assert.equal(loc.went, `${HOST}/shop/login?g=APP&to=z-women`, "LINE 走原本那條路");
  globalThis.__place = IN_LINE; await app.signIn("apple"); assert.equal(new URL(loc.went).searchParams.get("in"), "1");
  full = true; await assert.rejects(app.signIn("google"), (e) => e.known && /不給存資料/.test(e.message));
});

test("第一次用 Google 登入：換到登入、網址清乾淨、問一次以前用 LINE 買過嗎；再來就不問了", async () => {
  fresh(); const id = await signed();
  assert.match(id, /^G[0-9a-f]{32}$/); assert.equal(loc.search, ""); assert.equal(note(), null, "用完就丟");
  assert.deepEqual([S.session.get().user.name, S.session.get().user.ways, S.session.get().user.tier, W.lastWay()], ["王小明", ["google"], "none", "google"]);
  assert.equal(S.session.key, `zoare-app/session/v3@${id}`);
  assert.deepEqual([app.todo(), app.todo()], [{ ask: "old", way: "google" }, null]);
  await open(); assert.equal(app.todo(), null, "重新打開不會再問");
  app.enter("x"); S.logout(); assert.equal(me(), ""); assert.deepEqual(await open(), { route: "login" });
  await app.signIn("google"); assert.equal(await open(await away("google", "sub-1")), null); assert.equal(me(), id); assert.equal(app.todo(), null, "同一個人再來");
});

test("沒登入成：說原因，停在封面；登入過的只跳一句", async () => {
  fresh(); await open(); await app.signIn("google");
  assert.deepEqual(await open(await away("google", "x", { why: "access_denied" })), { route: "login", params: { why: "剛剛取消了，再選一個帳號登入" } }); assert.equal(note(), null);
  assert.equal(loc.search, "");
  assert.deepEqual((await open("?e=busy")).params, { why: "現在連不上，等幾分鐘再試" });
  assert.deepEqual((await open("?e=__proto__")).params, { why: "登入沒有成功，再試一次，或換一種登入" });
  // 在別的地方開始的登入：網址被別人拿走，也是這樣
  await app.signIn("google"); const q = await away("google", "sub-9"); kept.clear();
  assert.deepEqual(await open(q), { route: "login", params: { why: "這次登入是在別的地方開始的，在這裡再登入一次" } }); assert.equal(me(), "");
  // 在這裡開始了另一次，密碼不一樣
  await app.signIn("google"); const other = await away("google", "sub-9"); await app.signIn("google");
  assert.match((await open(other)).params.why, /對不起來/); assert.equal(me(), "");
  // 已經登入的人，去加上另一種、取消了
  await open(await asLine()); await app.addWay("google"); assert.equal(await open(await away("google", "x", { why: "access_denied" })), null);
  await pause(40); assert.deepEqual(ui.said, ["沒有加上 Google"]); assert.equal(app.todo(), null); assert.equal(me(), ANN);
});

test("拿票換登入的時候斷線：再試一次接著換；票過期了就請他再登入", async (t) => {
  fresh(); await open(); await app.signIn("apple"); const q = await away("apple", "sub-2");
  net = (p) => (p === "/shop/auth/enter" ? "dead" : "");
  const gate = await open(q); assert.equal(gate.route, "login"); assert.match(gate.params.offline, /連不到伺服器/); assert.equal(me(), "");
  net = (p) => (p === "/shop/auth/enter" ? "busy" : ""); assert.deepEqual(await open(), { route: "login", params: { offline: "系統忙線中，等幾秒再試一次" } });
  net = () => ""; assert.equal(await open(), null); assert.match(me(), /^A[0-9a-f]{32}$/); assert.deepEqual(app.todo(), { ask: "old", way: "apple" });
  S.logout(); await open(); await app.signIn("apple"); const late = await away("apple", "sub-2");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 6 * 60e3 });
  assert.match((await open(late)).params.why, /太久了/); assert.equal(me(), ""); t.mock.timers.reset();
});

test("上次沒換成的票，後來改用 LINE 登入了：照後來的，不會又變回 Google", async () => {
  fresh(); await open(); await app.signIn("google"); net = (p) => (p === "/shop/auth/enter" ? "dead" : ""); await open(await away("google", "sub-1")); assert.ok(note().k); net = () => "";
  assert.equal(await open(await asLine()), null); assert.equal(me(), ANN); assert.equal(note(), null); assert.equal(W.lastWay(), "line"); assert.equal(app.todo(), null);
});

test("網址上、貼上來的連結帶著 Google、Apple 的登入代號：不收。LINE 的照舊", async () => {
  fresh(); const id = await signed(), t = token(); S.logout();
  assert.deepEqual(await open("?t=" + t), { route: "login" }); assert.equal(me(), ""); assert.equal(loc.search, "");
  assert.equal(app.enter(`${HOST}/app/?t=${t}`), false); assert.equal(app.enter("亂貼的"), false);
  assert.equal(app.enter(t), true, "原生 app 自己拿到的那一串"); assert.equal(me(), id);
  assert.equal(await open(await asLine()), null); assert.equal(me(), ANN); assert.equal(W.lastWay(), "line");
  assert.ok(app.homeLink().includes("t=" + ANN)); assert.equal(app.carries(), true);
});

test("換到手機的瀏覽器：Google、Apple 的連結不帶登入，也不走 LINE 那一頁", async () => {
  fresh(IN_LINE); await signed("apple");
  assert.equal(app.carries(), false); assert.equal(app.homeLink({ moved: true }), `${HOST}/app/?go=install&b=1&openExternalBrowser=1`);
  assert.ok(!app.homeLink({ direct: true }).includes(me()));
});

test("安卓：從 LINE 裡面換到 Chrome 的時候還沒登入，用 Google 登入好，購物車一樣搬過來；別人在這裡登入拿不到", async () => {
  const CHROME = { os: "android", app: "chrome", inside: false, home: false };
  fresh({ os: "android", app: "line", inside: true, home: false }); await signed("apple", "sub-7"); app.todo(); S.cartSet(PEN, 6); assert.equal(await app.bag.pack(), true);
  kept.clear(); S.session.set({ cart: [] }); globalThis.__place = CHROME;
  assert.deepEqual(await open("?go=install&b=1", true), { route: "login" }); await app.signIn("google", "go-install"); assert.equal(await open(await away("google", "sub-8")), null); assert.deepEqual(cart(), [], "別的帳號：伺服器上沒有他的");
  S.logout(); await open("?go=install&b=1", true); await app.signIn("apple", "go-install"); assert.equal(await open(await away("apple", "sub-7")), null); assert.deepEqual(cart(), [[PEN, 6]]);
});

/* ================================================================== 兩個帳號合在一起 */

test("以前用 LINE 買過：去 LINE 登入回來，剛開的帳號不用問就接上；之後用哪一種登入都是同一個", async () => {
  fresh(); const g = await signed(); assert.deepEqual(app.todo().ask, "old");
  toggleFav(PEN); await app.oldLine(); assert.deepEqual([new URL(loc.went).pathname, note().want], ["/shop/auth/line", "join"]); const went = await awayLine();
  assert.equal(await open(), null); assert.equal(app.todo(), null, "去了又回來、沒登入 LINE：先不動"); assert.equal(me(), g);
  assert.equal(await open(went), null); assert.equal(me(), g, "還沒接上之前是原本的帳號"); const { join } = app.todo(), look = await app.peek(join); assert.deepEqual([look.empty, look.keep, look.join], [true, { way: "line", name: "小安" }, { way: "google", name: "王小明" }]);
  const r = await app.join(join); assert.deepEqual([r.ways, ui.restarts, note()], [["line", "google"], 1, null]);
  assert.equal(await open(), null); assert.deepEqual([me(), S.session.get().user.ways, favs.get().ids], [ANN, ["line", "google"], [PEN]]); assert.equal(app.todo(), null);
  S.logout(); await open(); await app.signIn("google"); assert.equal(await open(await away("google", "sub-1")), null); assert.equal(me(), ANN); assert.equal(app.todo(), null);
});

test("主畫面的 app 去 LINE 登入會停在別的瀏覽器：先回封面，貼上登入碼之後一樣接上", async () => {
  fresh(APP); const g = await signed(); app.todo(); await app.oldLine();
  assert.equal(me(), ""); assert.equal(ui.restarts, 1); assert.equal(loc.went, `${HOST}/shop/login?g=APP&to=go-app`); assert.equal(note().self, g);
  assert.deepEqual(await open(), { route: "login" }); assert.equal(app.enter((await asLine()).slice(3)), true);
  assert.equal(await open(), null); assert.equal(me(), ANN); const { join } = app.todo(); await app.join(join); assert.equal(await open(), null); assert.deepEqual(S.session.get().user.ways, ["line", "google"]);
});

test("兩邊都有東西：先看清楚再合；購物車、收藏、訂單都在，一樣的不會變兩份", async () => {
  fresh(); const g = await signed(); app.todo(); assert.equal(await open(await asLine()), null);
  S.cartSet(PEN, 6); S.cartSet(CHARM, 4); toggleFav(CHARM); S.logout();
  await open(); await app.signIn("google"); await open(await away("google", "sub-1")); assert.equal(me(), g);
  S.cartSet(CHARM, 4); await S.sendOrder({ line: "jp", pickup: PICK }); S.cartSet(PEN, 12); toggleFav(PEN);
  const mine = S.listOrders()[0].id; assert.equal(S.listOrders().length, 1);
  await app.addWay("line"); assert.deepEqual([new URL(loc.went).pathname, note().want], ["/shop/auth/line", "join"]);      // 在「登入方式」加上 LINE
  assert.equal(await open(await awayLine()), null); assert.equal(me(), g, "還沒合之前是原本的帳號");
  const { join } = app.todo(), look = await app.peek(join); assert.equal(look.empty, false, "有東西要搬，要先問"); assert.deepEqual([look.keep.way, look.join.way], ["line", "google"]);
  assert.deepEqual(m.get("idl:" + g), undefined, "只是看看，還沒動");
  ui.said.length = 0; await app.join(join); assert.equal(me(), ANN); assert.equal(await app.open(), null); await pause(40); assert.deepEqual(ui.said, ["接好了，用 LINE 或 Google 登入都一樣"]);
  assert.deepEqual(cart().sort(), [[PEN, 12], [CHARM, 4]].sort()); assert.deepEqual([...favs.get().ids].sort(), [PEN, CHARM].sort()); assert.deepEqual(S.listOrders().map((o) => o.id), [mine]);
  assert.deepEqual([...kept.keys()].filter((x) => x.endsWith("@" + g) && /session|favs/.test(x)), [], "原本那一份收走了");
});

test("連不上、伺服器做完了但回應沒回來：票還在，再按一次就好，不會合兩次", async () => {
  fresh(); await signed(); app.todo(); await open(await asLine()); await app.addWay("google"); assert.equal(await open(await away("google", "sub-1")), null);
  const { join } = app.todo(); net = (p) => (p === "/shop/auth/link" ? "dead" : ""); await assert.rejects(app.peek(join), (e) => e.net); assert.ok(note()?.k);
  net = (p) => (p === "/shop/auth/link" ? "lost" : ""); await assert.rejects(app.join(join), (e) => e.net); net = () => "";
  const again = await app.peek(join); assert.equal(again.same, true); assert.deepEqual(again.ways, ["line", "google"]); assert.equal(note(), null);
  await open(); assert.deepEqual([me(), S.session.get().user.ways], [ANN, ["line", "google"]]);
});

test("不能合的：說原因，票就丟掉，不會每次打開都再問；先不合也是", async () => {
  fresh(); await signed("google", "sub-1"); await open(await asLine()); await app.addWay("google"); await open(await away("google", "sub-1")); await app.join(app.todo().join);      // Google 已經接在小安這裡
  const BEA = "U" + "b".repeat(32); m.set("wn:" + BEA, "小貝"); assert.equal(await open(`?t=${BEA}.${await sign(env, BEA)}`), null);
  await app.addWay("google"); await open(await away("google", "sub-1")); const { join } = app.todo();
  await assert.rejects(app.peek(join), (e) => /已經接在另一個 LINE 帳號上了/.test(e.message)); assert.equal(note(), null); await open(); assert.equal(app.todo(), null); assert.equal(me(), BEA);
  await app.addWay("apple"); await open(await away("apple", "sub-5")); app.skipJoin(); await open(); assert.equal(app.todo(), null); assert.deepEqual(S.session.get().user.ways, ["line"]);
});

test("在別支手機合好了：這支下次打開（或更新的時候）自己換過去，車裡的東西還在；正在送的單不會說換了人", async () => {
  fresh(); const g = await signed(), here = new Map(kept); app.todo(); S.cartSet(PEN, 6); for (const [k, v] of kept) here.set(k, v);
  // 另一支手機：LINE 登入、加上 Google
  kept.clear(); await open(await asLine()); await app.addWay("google"); await open(await away("google", "sub-1")); await app.join(app.todo().join); assert.ok(m.get("idl:" + g));
  // 回到這一支
  kept.clear(); for (const [k, v] of here) kept.set(k, v); assert.equal(await open(), null); assert.equal(me(), ANN); assert.deepEqual(cart(), [[PEN, 6]]); assert.equal(S.session.get().user.tier, "vip");
  // 開著的時候換的
  fresh(); await signed(); const mine = token(); app.todo(); S.cartSet(CHARM, 4); m.set("idl:" + me(), ANN); net = (p) => (p === "/shop/order" ? "slow" : "");
  const sending = S.sendOrder({ line: "jp", pickup: PICK }); await app.refresh(); assert.equal(me(), ANN); assert.notEqual(token(), mine);
  const r = await sending; assert.equal(r.orders.length, 1); assert.deepEqual(S.listOrders().map((o) => o.id), [r.orders[0].id]);
});

test("拿掉一種登入：少一種，其他照舊", async () => {
  fresh(); await signed(); app.todo(); await open(await asLine()); await app.addWay("google"); await open(await away("google", "sub-1")); await app.join(app.todo().join); await open();
  assert.deepEqual(await app.dropWay("google"), ["line"]); assert.deepEqual(S.session.get().user.ways, ["line"]); await assert.rejects(app.dropWay("line"), /主要的登入方式/);
});

test("兩個視窗：那邊已經換人登入了，這邊背後更新的時候不會把人家的登入蓋掉", async () => {
  fresh(); await signed(); const old = app, g = me(); app.todo(); m.set("idl:" + g, ANN);
  const BEA = "U" + "b".repeat(32); m.set("wn:" + BEA, "小貝"); await open(`?t=${BEA}.${await sign(env, BEA)}`); assert.equal(me(), BEA);
  await old.refresh(); assert.equal(me(), BEA); assert.equal(old.token().split(".")[0], ANN, "那個視窗自己換過去");
  fresh(); await signed(); m.set("idl:" + me(), ANN); kept.delete("zo_t"); await app.refresh(); assert.equal(me(), "", "那邊登出了，也不會又登入回來");
});

/* ================================================================== 通知、刪除帳號 */

test("通知：跟會員資料一起來，看過了伺服器記得；登出就看不到", async () => {
  fresh(); const g = await signed(), at = Date.now(); app.todo();
  assert.ok(await addNotes(env, g, [{ id: "a1", at: at - 5000, t: "訂單到台灣了", x: "整理好就寄出" }, { id: "a2", at: at - 1000, t: "你許願的商品找到了", go: "wish" }]));
  await open(); assert.deepEqual([N.listNotes().map((n) => n.t), N.unreadNotes().length], [["你許願的商品找到了", "訂單到台灣了"], 2]); assert.deepEqual(N.noteTo(N.listNotes()[0]).route, "wish");
  N.readNotes(); await pause(20); assert.ok(asked.includes("/shop/seen")); assert.equal(N.unreadNotes().length, 0); assert.equal(m.get("ibs:" + g), String(at - 1000));
  await open(); assert.equal(N.unreadNotes().length, 0, "看過的不會又跳出來"); N.clearNotes(); await open(); assert.deepEqual([N.listNotes().length, N.unreadNotes().length], [2, 0], "換一支手機看，也是看過的");
  S.logout(); assert.deepEqual(N.listNotes(), []);
});

test("刪除帳號：還沒付款的訂單寫清楚會取消；刪了之後這支手機上他的東西全部不見，封面說一聲", async () => {
  fresh(); const g = await signed(); app.todo(); S.cartSet(CHARM, 4); await S.sendOrder({ line: "jp", pickup: PICK }); const [o] = S.listOrders();
  await assert.rejects(app.erase({}), (e) => e.message.includes(o.id + " 還沒付款") && e.data.cut[0] === o.id); assert.equal(me(), g, "沒刪成還是登入著"); assert.equal(JSON.parse(m.get("o:" + o.id)).status, "待付款");
  S.cartSet(PEN, 6); toggleFav(PEN); kept.set("zo_form", '{"name":"王小明"}'); kept.set("zo_cart", "{}"); kept.set(`zoare-app/seller/v2@${g}`, "{}"); kept.set(`zoare-app/favs/v1@${ANN}`, '{"ids":["別人的"]}');
  const look = await app.erase(); assert.deepEqual([look.open, look.cut, look.member, look.mall], [[], [o.id], false, false]); assert.ok(W.goneSay(look).gone.some((t) => t.includes(o.id))); assert.ok(m.get("wn:" + g), "先看不動手");
  ui.restarts = 0; assert.equal(await app.erase(look), null); assert.equal(ui.restarts, 1); assert.equal(me(), ""); assert.equal(m.get("wn:" + g), undefined); assert.deepEqual([JSON.parse(m.get("o:" + o.id)).status, JSON.parse(m.get("o:" + o.id)).lineName], ["已取消", "已刪除帳號"]);
  assert.deepEqual([...kept].filter(([k, v]) => k.includes(g) || v.includes(g) || /^zo_/.test(k)), []); assert.ok(kept.has(`zoare-app/favs/v1@${ANN}`), "別人的不動");
  assert.deepEqual(await app.open(), { route: "login", params: { why: "帳號和資料都刪掉了" } }); assert.deepEqual(await app.open(), { route: "login" }, "只說一次"); assert.equal(W.lastWay(), "", "封面不再說上次是用 Google 登入的");
});

test("下完單馬上登出：排好幾秒後要在背景問的那一次就不問了；別的視窗剛登入的不會被一起登出", async () => {
  await still(); fresh(); await signed(); app.todo(); S.cartSet(CHARM, 4); await S.sendOrder({ line: "jp", pickup: PICK }); assert.ok(out, "下單之後排了一次");
  S.logout(); assert.equal(me(), ""); assert.equal(ui.restarts, 1); const other = `${ANN}.${await sign(env, ANN)}`; kept.set("zo_t", other); asked = []; ui.restarts = 0;
  await still(); assert.deepEqual(asked, [], "沒登入，沒有東西可以問"); assert.equal(kept.get("zo_t"), other, "別的視窗的登入還在"); assert.equal(ui.restarts, 0, "登入那一頁不會自己重新打開");
});

test("刪除帳號：付過錢還沒寄的先登記，「我的」寫著登記了，可以反悔；時間到了自動刪，下次打開說刪掉了，不是登入過期", async () => {
  fresh(); const g = await signed(), row = () => W.settingsRows({ bye: S.session.get().user.bye }).find((r) => r.id === "gone").text; app.todo(); S.cartSet(CHARM, 4); await S.sendOrder({ line: "jp", pickup: PICK }); const [o] = S.listOrders(), set = (x) => m.set("o:" + o.id, JSON.stringify({ ...JSON.parse(m.get("o:" + o.id)), ...x }));
  set({ status: "已付款", paidAt: "2026-12-01 10:00" }); const look = await app.erase(); assert.deepEqual([look.open, look.cut], [[o.id], []]); assert.equal(W.goneSay(look).later, true); assert.equal(row(), "");
  ui.restarts = 0; const r = await app.erase(look); assert.ok(r.asked); assert.equal(ui.restarts, 0); assert.equal(me(), g, "還登入著"); assert.equal(row(), "登記了，訂單寄出後刪除"); await open(); assert.equal(row(), "登記了，訂單寄出後刪除", "換一支手機打開也看得到"); assert.deepEqual(W.goneSay(await app.erase()).open, [o.id]);
  await app.stay(); assert.equal(row(), ""); await open(); assert.equal(row(), ""); assert.deepEqual([...m.keys()].filter((k) => k.startsWith("bye:")), []);
  // 又登記，寄出了：寫哪一天會刪
  await app.erase(await app.erase()); set({ status: "已出貨" }); const T = Date.now(); await runGoodbyes(env, ctx, deps, T); await open(); assert.equal(row(), `登記了，${mdTw(T + REST)} 會刪除`); const due = W.goneSay(await app.erase()); assert.match(due.text, new RegExp(`${mdTw(T + REST)} 會自動刪除`)); assert.deepEqual([due.yes, due.undo], ["現在就刪除", "不刪了"]);
  // 按了現在就刪，刪好了、回應沒送到：再按一次是刪好了，不是登入過期
  await still();      // 刪之前問的，回答不能等到倒回去之後才來（那時候會把倒回來的登入當成刪掉的）
  const spare = [new Map(m), new Map(meta), new Map(kept)]; net = (p) => (p === "/shop/auth/delete" ? "lost" : ""); const see = { asked: 1, due: 1, cut: [], open: [] }; await assert.rejects(app.erase(see)); net = () => ""; ui.restarts = 0; assert.equal(await app.erase(see), null); assert.equal(ui.restarts, 1); assert.deepEqual([...kept].filter(([k, v]) => k.includes(g) || v.includes(g)), []);
  for (const [to, from] of [[m, spare[0]], [meta, spare[1]], [kept, spare[2]]]) { to.clear(); for (const [k, v] of from) to.set(k, v); } await open(); assert.equal(me(), g, "（倒回刪之前，看另一種走法）");
  // 時間到了，手機一直沒打開：打開的時候說刪掉了，這支手機上他的東西也不見
  assert.equal(await runGoodbyes(env, ctx, deps, T + REST), 1); S.cartSet(PEN, 6); assert.deepEqual(await open(), { route: "login", params: { why: "帳號和資料都刪掉了" } }); assert.deepEqual([...kept].filter(([k, v]) => k.includes(g) || v.includes(g)), []); assert.deepEqual(await app.open(), { route: "login" });
  // 開著的時候剛好刪掉：下一次問伺服器就回到封面
  await still(); fresh(); const k = await signed(); app.todo(); m.set("bye:" + k, JSON.stringify({ at: 1, clear: 1 })); assert.equal(await runGoodbyes(env, ctx, deps), 1); ui.restarts = 0; await assert.rejects(app.refresh(), /刪掉了/); assert.equal(ui.restarts, 1); assert.deepEqual(await app.open(), { route: "login", params: { why: "帳號和資料都刪掉了" } });
});
