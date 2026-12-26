// App Store 審查用的帳號（app-review.js）：進得來、什麼都能試，可是真的訂單、客人、庫存一個字都不會變，也不會傳 LINE
import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";
import { apart, handleReview, reviewHash, reviewOn, REVIEW_LIMITS } from "./app-review.js";
import { WAIT, forgetRecent } from "./app-inbox.js";
import { tallyReset } from "./app-tally.js";
import { loginCode } from "./shop.js";
import { mallCode } from "./app-mall.js";
import { pubKey } from "./mask.js";

const say = console.log; console.log = () => {}; WAIT.ms = 1;
const HOST = "https://shop.test", ANN = "U" + "a".repeat(32), OWNER = "U" + "d".repeat(32), CODE = "ABCDE-23456-FGHJK-789MN", HASH = await reviewHash(CODE), ME = "A" + HASH.slice(0, 32);
const base = { c0: 60, st: "", dl: "2099-12-31" };
const ITEMS = [
  ...[1, 2, 3, 4].map((n) => ({ ...base, n: "測試筆袋 " + n, b: "Kamio 文具", code: "K-" + n, g: 200 + n, v: 180 + n, moq: "6", pack: "6 個起", img: `https://img.test/k${n}.jpg` })),
  ...[["R01-1", "測試牛仔褲（藍）", 1010, 890], ["R01-2", "測試牛仔褲（黑）", 1010, 890], ["R03-1", "測試羊羔毛外套（米白）", 900, 800]].map(([c, n, g, v]) => ({ ...base, n: "韓系女裝 " + n, b: "韓系女裝 韓國", s: "女裝", code: "ZW-" + c, g, v, moq: "1", pack: "每款 2 件起（可混色）", st: "現貨", hid: 1, org: "kr", img: "https://img.test/w.jpg" })),
];
const PEN = pubKey("Kamio 文具|K-1");
const pushed = [];
globalThis.fetch = async (input, init) => {
  const u = new URL(String(input?.url || input));
  if (u.pathname.endsWith("/catalog.json")) return Response.json(structuredClone(ITEMS));
  if (u.host === "api.line.me") { if (/push|multicast/.test(u.pathname)) pushed.push(JSON.parse(init.body)); return Response.json(u.pathname.includes("/profile/") ? { displayName: "小安" } : { ok: true }); }
  return new Response("", { status: 404 });
};
/** 一整個伺服器。kv 是假的資料庫：一次讀很多筆、附帶資料、照開頭列都跟真的一樣 */
function site(more = {}) {
  const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", "dg:seeded": "1", "dg:idx": "[]", "dg:rates": JSON.stringify({ manual: { JPY: 0.22 }, day: "2099-01-01" }), rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }),
    ["tier:" + ANN]: "vip", ["tx:" + ANN]: String(Date.now() + 20 * 864e5), ["wn:" + ANN]: "小安", orders: '["ZO261201AAAA"]', ["ou:" + ANN]: '["ZO261201AAAA"]',
    "o:ZO261201AAAA": JSON.stringify({ id: "ZO261201AAAA", uid: ANN, lineName: "小安", tier: "vip", status: "已付款", at: "2026-12-01 10:00", paidAt: "2026-12-01 11:00", plat: "jp", qty: 6, total: 1086, lines: [{ k: "Kamio 文具|K-1", n: "測試筆袋 1", b: "Kamio 文具", q: 6, price: 181, sub: 1086, cost: 360 }], form: { name: "王小明", phone: "0912345678", addr: "門市", pay: "轉帳" } }) })), meta = new Map(), ttl = new Map();
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "t", APPLE_APP_IDS: "tw.test.app", APP_REVIEW: HASH, APP_REVIEW_UNTIL: "2099-12-31", ...more, SESSIONS: {
    get: async (k, as) => { const one = (x) => { const v = m.get(x) ?? null; return as === "json" && v ? JSON.parse(v) : v; }; return Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k); },
    put: async (k, v, o) => { m.set(k, v instanceof ReadableStream ? await new Response(v).text() : String(v)); meta.delete(k); if (o?.metadata) meta.set(k, o.metadata); ttl.set(k, o?.expirationTtl || 0); }, delete: async (k) => { m.delete(k); meta.delete(k); },
    getWithMetadata: async (k, as) => ({ value: !m.has(k) ? null : as === "stream" ? new Response(m.get(k)).body : m.get(k), metadata: meta.get(k) || null }),
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, ...(meta.has(name) ? { metadata: meta.get(name) } : {}) })), list_complete: true }) } };
  const jobs = [], ctx = { waitUntil: (p) => jobs.push(Promise.resolve(p).catch(() => {})) };
  const go = async (path, body, { method = body ? "POST" : "GET", ...headers } = {}) => {
    const raw = body && typeof body !== "string" ? JSON.stringify(body) : body, r = await worker.fetch(new Request(HOST + path, { method, headers: { ...headers, ...(raw ? { "content-length": String(Buffer.byteLength(raw)) } : {}) }, ...(raw ? { body: raw } : {}) }), env, ctx);
    const text = await r.text(); while (jobs.length) await Promise.all(jobs.splice(0));
    try { return { status: r.status, ...JSON.parse(text) }; } catch (e) { return { status: r.status, text }; }
  };
  tallyReset(); forgetRecent(); pushed.length = 0;
  return { m, ttl, env, go, real: () => JSON.stringify([...m].filter(([k]) => !k.startsWith("rv:")).sort()), mine: () => [...m.keys()].filter((k) => k.startsWith("rv:")) };
}
const FORM = { name: "Reviewer", phone: "0900000000", addr: "Test", pay: "轉帳" };

test("沒有設、設錯、過期：整個沒有這回事，登入頁也不會多那一行", async () => {
  for (const more of [{ APP_REVIEW: undefined }, { APP_REVIEW_UNTIL: undefined }, { APP_REVIEW: "abc" }, { APP_REVIEW_UNTIL: "2026-01-01" }, { APP_REVIEW_UNTIL: "永遠" }]) {
    const s = site(more); assert.equal(reviewOn(s.env), false, JSON.stringify(more));
    assert.equal((await s.go("/shop/auth/code", { code: CODE })).status, 404); assert.equal("code" in (await s.go("/shop/auth/ways?app=1")), false);
  }
  const s = site(); assert.equal(reviewOn(s.env, Date.parse("2099-12-31T15:59:00Z")), true, "最後一天整天都可以（台灣時間）"); assert.equal(reviewOn(s.env, Date.parse("2099-12-31T16:00:01Z")), false);
  assert.equal((await s.go("/shop/auth/ways?app=1")).code, true); assert.equal("code" in (await s.go("/shop/auth/ways")), false, "網頁的登入頁不用知道");
});

test("代碼不對進不去、試太多次要等；大小寫、空格、橫線都不管；設定裡那一串拿來當代碼沒有用", async () => {
  const s = site(), was = s.real();
  for (const code of ["", "ABCDE", HASH, ME, null, 5, {}, "x".repeat(5000)]) assert.equal((await s.go("/shop/auth/code", { code })).status, 400);
  assert.equal((await s.go("/shop/auth/code", "壞掉的")).status, 400); assert.equal(s.mine().length, 0);
  for (let i = 0; i < REVIEW_LIMITS.tries; i++) await s.go("/shop/auth/code", { code: "NOPE" }); assert.equal((await s.go("/shop/auth/code", { code: CODE })).status, 429); assert.equal(s.real(), was);
  const z = site(); assert.equal((await z.go("/shop/auth/code", { code: " abcde 23456fghjk–789mn " })).ok, true);
});

test("進來是 VIP、有兩張寄到的訂單，價格跟 VIP 一樣；看得到真的湊單進度", async () => {
  const s = site(); await s.env.SESSIONS.put("pools", JSON.stringify({ pools: { "Kamio 文具": { nt: 9000, orders: ["ZO261201AAAA"], pct: 30 } }, need: 30000, rate: 4.9 }));
  const was = s.real(), r = await s.go("/shop/auth/code", { code: CODE }); assert.deepEqual([r.ok, r.name, r.way, r.t.split(".")[0]], [true, "審查員", "apple", ME]);
  const app = await s.go("/shop/app?t=" + r.t); assert.equal(app.ok, true, app.error); assert.equal(app.user.tier, "vip"); assert.equal(app.user.name, "審查員"); assert.match(app.user.mall, /^[a-z0-9]{12}$/i);
  assert.deepEqual(app.orders.map((o) => [o.line, o.status]).sort(), [["jp", "已出貨"], ["women", "已出貨"]]); assert.deepEqual(Object.values(app.pools), [30]);
  for (const o of app.orders) assert.ok(Date.now() - o.at > 5 * 864e5, "看起來是之前買的"); assert.ok(app.orders.find((o) => o.line === "jp").lines.length === 3);
  assert.equal(app.unread > 0, true, "出貨的通知在 app 裡看得到");
  assert.equal((await s.go("/shop/auth/code", { code: CODE })).ok, true); assert.equal((await s.go("/shop/app?t=" + r.t)).orders.length, 2, "再登入一次不會多出來");
  assert.equal(s.real(), was); assert.deepEqual(pushed, []);
});

test("什麼都做一遍：下單、付款、取消、許願、開店、客人下單、搬家、已讀——真的資料一個字都沒變，LINE 一則都沒傳", async () => {
  const s = site(), was = s.real(), { t } = await s.go("/shop/auth/code", { code: CODE });
  const a = await s.go("/shop/order", { t, items: [{ k: PEN, q: 12 }], form: FORM, rid: "review-0001" }); assert.equal(a.ok, true, a.error); assert.equal((await s.go("/shop/order", { t, items: [{ k: PEN, q: 12 }], form: FORM, rid: "review-0001" })).id, a.id, "重送認得出來");
  assert.equal(a.total, 181 * 12); assert.equal((await s.go("/shop/pay", { t, id: a.id, last5: "12345" })).ok, true);
  const b = await s.go("/shop/order", { t, items: [{ k: PEN, q: 6 }], form: FORM }); assert.equal((await s.go("/shop/cancel", { t, id: b.id })).ok, true);
  assert.deepEqual((await s.go("/shop/app?t=" + t)).orders.map((o) => o.status).sort(), ["已出貨", "已出貨", "已取消", "已回報匯款"].sort());
  const w = await s.go("/shop/wish", { t, zone: "jp", text: "測試許願 吊飾", qty: 30, when: "week", rid: "rwish00001" }); assert.equal(w.ok, true, w.error); assert.equal((await s.go("/shop/app?t=" + t)).wishes.length, 1);
  const item = { id: "Labc1234", name: "測試筆袋 1", price: 300, line: "jp", left: 5, pics: ["https://img.test/k1.jpg"], origin: "jp" };
  const mall = await s.go("/shop/mall", { t, doc: { store: { name: "審查的店", lineId: "@x", intro: "", open: true }, look: { style: "zine", word: "plus", notice: "", featured: [], sections: [{ id: "all", on: true }] }, pickups: [{ id: "711", name: "7-11", fee: 60 }], deadlineText: "", logo: "", cover: "", items: [item] } });
  assert.equal(mall.ok, true, mall.error); assert.equal((await s.go("/shop/mall?m=" + mall.m)).ok, true, "他自己的店面打得開（網址裡只有店的代號）"); assert.equal(await mallCode({ LINE_CHANNEL_SECRET: "test:review" }, ME), mall.m);
  const buy = await s.go("/shop/mall/order", { m: mall.m, p: "Labc1234", qty: 1, picks: [], name: "小晴", contact: "@sunny", how: "711", note: "", rid: "rbuy000001" }); assert.equal(buy.ok, true, buy.error);
  assert.equal((await s.go(`/shop/mall/orders?t=${t}&full=1`)).orders.length, 1);
  assert.equal((await s.go("/shop/bag", "一包東西", { "x-shop": t })).ok, true); assert.equal((await s.go("/shop/bag", null, { "x-shop": t })).status, 200);
  assert.equal((await s.go("/shop/seen", { t, at: Date.now() })).ok, true); assert.equal((await s.go("/shop/cart", { t, cart: { [PEN]: 6 } })).status, 200); assert.equal((await s.go("/daigou/api/products?t=" + t)).ok, true);
  assert.equal(s.real(), was, "真的資料"); assert.deepEqual(pushed, [], "LINE"); assert.ok(s.mine().length > 10); for (const k of s.mine()) assert.ok(s.ttl.get(k) > 0 && s.ttl.get(k) <= 30 * 86400, k + " 會自己清掉");
});

test("他的登入代號只在那一區有用，客人的在那一區沒有用；老闆後台進不去", async () => {
  const s = site(), { t } = await s.go("/shop/auth/code", { code: CODE }), ann = await loginCode(s.env, ANN);
  s.env.APP_REVIEW = undefined; assert.equal((await s.go("/shop/app?t=" + t)).login, true, "入口關掉之後，手上的登入代號也不能用"); s.env.APP_REVIEW = HASH; assert.equal((await s.go("/shop/app?t=" + t)).ok, true);
  assert.equal((await s.go(`/shop/app?t=${ann}`)).orders.length, 1, "客人照舊"); assert.equal((await s.go(`/shop/app?t=${ann}&x=${ME}`)).login, true, "故意寫上他的代號：走進那一區，看不到東西");
  const bad = await s.go("/shop/order", { t: ann, items: [{ k: PEN, q: 12 }], form: { ...FORM, note: ME } }); assert.equal(bad.ok, false); assert.equal(s.m.get("ou:" + ANN), '["ZO261201AAAA"]');
  assert.notEqual((await s.go("/admin/api/data?t=" + t)).ok, true); assert.deepEqual([(await s.go("/shop/auth/link", { t, k: "x", v: "y" })).error, (await s.go("/shop/auth/unlink", { t, way: "apple" })).status], ["這是審查用的帳號，不能接別種登入", 403]);
  assert.equal((await s.go("/shop/auth/link", { t: ann, k: "x", v: "y" })).error.includes("審查"), false, "客人的照原本的回");
});

test("刪除帳號：真的刪得掉，刪完舊的登入代號不能用；再用代碼登入是全新的一個", async () => {
  const s = site(), was = s.real(), { t } = await s.go("/shop/auth/code", { code: CODE });
  const look = await s.go("/shop/auth/delete", { t }); assert.deepEqual([look.ok, look.open], [true, []], "示範訂單都寄到了，不會卡住"); const del = await s.go("/shop/auth/delete", { t, sure: true }); assert.equal(del.ok, true, del.error);
  assert.equal((await s.go("/shop/app?t=" + t)).login, true); await new Promise((ok) => setTimeout(ok, 5));
  const again = await s.go("/shop/auth/code", { code: CODE }); assert.equal(again.ok, true); const app = await s.go("/shop/app?t=" + again.t); assert.equal(app.ok, true, app.error); assert.equal(app.user.tier, "vip"); assert.equal(app.orders.length, 2); assert.equal(s.real(), was);
});

test("另外放的那一區：先看自己的、沒有才看真的；刪掉真的那一筆只有自己看不到；店裡共用的寫了不算；只列自己的", async () => {
  const s = site(), kv = apart(s.env.SESSIONS); s.m.set("x:1", "真的"); s.m.set("x:2", '{"a":1}');
  assert.equal(await kv.get("x:1"), "真的"); await kv.put("x:1", "自己的", { expirationTtl: 999 * 86400 }); assert.equal(await kv.get("x:1"), "自己的"); assert.equal(s.m.get("x:1"), "真的"); assert.equal(s.ttl.get("rv:x:1"), 30 * 86400);
  await kv.delete("x:2"); assert.equal(await kv.get("x:2", "json"), null); assert.equal(s.m.get("x:2"), '{"a":1}'); assert.deepEqual([...(await kv.get(["x:1", "x:2", "x:3"]))], [["x:1", "自己的"], ["x:2", null], ["x:3", null]]);
  assert.deepEqual((await kv.list({ prefix: "x:" })).keys.map((k) => k.name), ["x:1"]); await kv.put("x:2", "又有了"); assert.equal(await kv.get("x:2"), "又有了");
  for (const k of ["orders", "pools", "clrsold", "carts", "dg:orders", "dg:idx"]) { const old = s.m.get(k); await kv.put(k, "亂寫"); await kv.delete(k); assert.equal(s.m.get(k), old, k); assert.equal(s.m.has("rv:" + k), false, k); assert.equal(await kv.get(k), old ?? null, k); }
  // 資料庫慢半拍：剛寫的還讀不到，同一次請求裡也要看得到
  const lag = apart({ ...s.env.SESSIONS, get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, null])) : null) }); await lag.put("ou:1", '["A"]'); assert.deepEqual(await lag.get("ou:1", "json"), ["A"]); await lag.delete("ou:1"); assert.equal(await lag.get("ou:1"), null);
  assert.deepEqual([(await kv.getWithMetadata("x:9", "stream")).value, await new Response((await kv.getWithMetadata("x:1", "stream")).value).text()], [null, "自己的"]); await kv.delete("x:1"); assert.equal((await kv.getWithMetadata("x:1", "stream")).value, null);
});

test("照片很大的那種內容：看開頭就知道是誰，代號斷成兩段送也認得出來；故意藏在後面的當作沒登入，不會寫到真的那邊", async () => {
  const s = site(), { t } = await s.go("/shop/auth/code", { code: CODE }), was = s.real();
  const send = async (parts) => { let n = 0; const body = new ReadableStream({ pull(c) { n < parts.length ? c.enqueue(new TextEncoder().encode(parts[n++])) : c.close(); } }); return (await worker.fetch(new Request(HOST + "/shop/seen", { method: "POST", body, duplex: "half" }), s.env, { waitUntil() {} })).json(); };
  assert.equal((await send(['{"t":"' + t.slice(0, 9), t.slice(9) + '","at":1,"pad":"' + "x".repeat(70000), "照".repeat(9000) + '"}'])).ok, true); assert.ok(s.mine().length > 5);
  assert.equal((await send(['{"pad":"' + "x".repeat(70000) + '","t":"', t + '","at":1}'])).login, true); assert.equal(s.real(), was);
  assert.equal(await handleReview(new Request(HOST + "/shop/auth/code"), s.env, {}, {}, new URL(HOST + "/shop/auth/code")), null, "只收 POST");
});
