// 收款只用 LINE Pay（老闆 12/28）：新訂單一律 LINE Pay；以前選轉帳、還沒付完的單照當時給他的帳號付
import test from "node:test";
import assert from "node:assert/strict";
import { handleShop, handlePayment, sign, PAY_LINK, PAY_NOW } from "./shop.js";
import { handleAppApi } from "./app-live.js";
import { handleDaigou } from "./daigou.js";
import { handleWomen } from "./women.js";
import { buildData } from "./admin.js";
import { pubKey } from "./mask.js";

const UID = "U" + "c".repeat(32), OWNER = "U" + "d".repeat(32), HOST = "https://x", MINE = "收款人：測試\n付款連結：https://pay.test/abc", BANK = "測試銀行 000-0000-0000";
const ITEMS = [{ n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "" }];
const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const BUY = JSON.stringify({ id: "D967C7", name: "測試戒指", ip: "韓國", cur: "KRW", price: 38000, imgs: ["https://example.com/main.jpg"], variants: [{ name: "銀色", limit: 0 }], totalLimit: 0, mode: "buy", country: "韓國", cats: ["飾品"], rules: "測試", off: false, created: "2026-12-13 10:00" });

async function setup(extra = {}) {
  const m = new Map(Object.entries({ owner: OWNER, bank: BANK, linepay: MINE, ["tier:" + UID]: "vip", ["tx:" + UID]: String(Date.now() + 20 * 864e5), ["wn:" + UID]: "小明",
    "dg:seeded": "1", "dg:idx": JSON.stringify(["D967C7"]), "dg:p:D967C7": BUY, "dg:rates": JSON.stringify({ manual: { KRW: 0.0271, JPY: 0 }, auto: { JPY: 0.21 }, day, at: day + " 00:00", err: "" }), rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), ...extra }));
  const get = async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null);
  const env = { LINE_CHANNEL_SECRET: "test", CHANNEL_SECRET: "test", SESSIONS: { get, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) }, t = UID + "." + (await sign(env, UID));
  const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, displayName: async () => "小明", lineApi: async (e, path, body) => { sent.push({ to: body.to, text: body.messages.map((x) => x.text || "").join("\n") }); return { ok: true }; }, ver: "t", catStamp: async () => "t" };
  const call = async (path, body, by = handleShop) => {
    const rq = () => new Request(HOST + path + (body ? "" : "?t=" + t), body ? { method: "POST", body: JSON.stringify({ t, ...body }) } : {});
    const r = (by === handleShop && (await handleAppApi(rq(), env, ctx, deps))) || (await by(rq(), env, ctx, deps)); await Promise.all(jobs.splice(0)); return { status: r.status, ...(await r.json()) };
  };
  const raw = (id) => JSON.parse(m.get("o:" + id) || "null");
  /** 舊的頁面、舊版 app 送來的：還寫著轉帳 */
  const order = () => call("/shop/order", { items: [{ k: pubKey("Kamio 文具|K-1"), q: 6 }], plat: "jp", form: { name: "小明", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳" } });
  /** 改版以前選轉帳的單 */
  const old = async () => { const { id } = await order(), o = raw(id); o.form.pay = "轉帳"; m.set("o:" + id, JSON.stringify(o)); return id; };
  return { m, env, deps, ctx, sent, call, raw, order, old };
}

test("新訂單一律 LINE Pay：舊頁面送「轉帳」來也一樣；客人、老闆收到的都是 LINE Pay", async () => {
  const s = await setup(), r = await s.order();
  assert.equal(r.ok, true, r.error); assert.equal(s.raw(r.id).form.pay, PAY_NOW); assert.equal(r.bank, MINE);
  const him = s.sent.find((x) => x.to === UID).text, boss = s.sent.find((x) => x.to === OWNER).text;
  assert.match(him, /LINE Pay 付款資料：\n收款人：測試\n付款連結：https:\/\/pay\.test\/abc/); assert.match(him, /傳「付款截圖」/); assert.match(boss, /付款方式：LINE Pay/);
  for (const x of [him, boss]) assert.doesNotMatch(x, /轉帳|000-0000-0000/);
  const app = await s.call("/shop/app"); assert.equal(app.orders.find((o) => o.id === r.id).pay, "linepay"); assert.equal(app.pay.linepay, MINE);
});

test("後台只寫了收款人、沒有寫連結：客人還是找得到付款的地方（app、LINE、訂單查詢都一樣）", async () => {
  const s = await setup({ linepay: "收款人：測試" }), r = await s.order(), want = "收款人：測試\n" + PAY_LINK;
  assert.equal(r.bank, want); assert.ok(s.sent.find((x) => x.to === UID).text.includes(want));
  assert.equal((await s.call("/shop/app")).pay.linepay, want); assert.equal((await s.call("/shop/orders")).linepay, want);
  assert.equal((await buildData(s.env, s.deps)).settings.linepay, "收款人：測試", "後台那一格照老闆寫的，不會自己多東西");
});
test("後台還沒填 LINE Pay：用收款碼那一個連結，客人不會看不到怎麼付", async () => {
  assert.match(PAY_LINK, /^付款連結：https:\/\/qrcodepay\.line\.me\/qr\/payment\/\S+$/);
  const s = await setup({ linepay: "" }), r = await s.order();
  assert.equal(r.bank, PAY_LINK); assert.ok(s.sent.find((x) => x.to === UID).text.includes(PAY_LINK));
  assert.equal((await s.call("/shop/app")).pay.linepay, PAY_LINK); assert.equal((await s.call("/shop/orders")).linepay, PAY_LINK);
  assert.equal((await buildData(s.env, s.deps)).settings.linepay, PAY_LINK, "後台看到的就是客人現在看到的");
});

test("以前選轉帳、還沒付的單：帳號還在，照原本的付；新的單不受影響", async () => {
  const s = await setup(), id = await s.old();
  const app = await s.call("/shop/app"); assert.equal(app.orders.find((o) => o.id === id).pay, "bank"); assert.equal(app.pay.bank, BANK);
  const list = await s.call("/shop/orders"); assert.equal(list.orders[0].pay, "轉帳"); assert.equal(list.bank, BANK);
  assert.match((await s.call("/shop/pay", { id, last5: "12" })).error, /你匯款帳號的後五碼/);
  assert.match(await handlePayment(s.env, s.deps, UID, "12345"), /請再傳「轉帳截圖」/);
});

test("LINE Pay 回報：交易號碼找不到可以不填；填錯了說的是交易號碼；在 LINE 傳五碼也收", async () => {
  const s = await setup(), { id } = await s.order();
  assert.match((await s.call("/shop/pay", { id, last5: "12" })).error, /LINE Pay 交易號碼的後五碼/);
  const r = await s.call("/shop/pay", { id, last5: "" }); assert.equal(r.ok, true, r.error); assert.equal(s.raw(id).status, "已回報匯款");
  assert.match(await handlePayment(s.env, s.deps, UID, "12345"), /請再傳「付款截圖」/); assert.equal(s.raw(id).paid5, "12345");
});

test("代購也只收 LINE Pay", async () => {
  const s = await setup(), p = (await s.call("/daigou/api/products", null, handleDaigou)).products.find((x) => x.id === "D967C7");
  const r = await s.call("/daigou/api/order", { pid: p.id, items: [{ v: 0, q: 1 }], agree: true, rv: p.rv, form: { name: "小明", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳" } }, handleDaigou);
  assert.equal(r.ok, true, r.error); assert.deepEqual([r.pay, r.bank, s.raw(r.id).form.pay], [PAY_NOW, MINE, PAY_NOW]); assert.match(r.how, /傳「付款截圖」/); assert.doesNotMatch(s.sent.map((x) => x.text).join("\n"), /轉帳/);
});

test("三個舊頁面的結帳：看不到銀行轉帳可以選", async () => {
  const s = await setup();
  for (const [path, by] of [["/shop", handleShop], ["/women", handleWomen], ["/daigou", handleDaigou]]) {
    const r = await by(new Request(HOST + path), s.env, s.ctx, s.deps), page = await r.text();
    assert.equal(r.status, 200, path); assert.match(page, /name="pay" value="LINE Pay" checked/, path); assert.doesNotMatch(page, /銀行轉帳|value="轉帳"/, path);
  }
});
