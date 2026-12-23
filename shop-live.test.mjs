// 客人的 app 接到真的伺服器程式：用它自己的送單程式下單，網路時好時壞，看伺服器上到底成立幾張、購物車剩什麼。
// KV、LINE、畫面都是假的，不連網路；時間走快 50 倍（等 4 秒＝等 0.08 秒）。
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { handleShop, shopOwnerCommand, sign } from "./shop.js";
import { handleDaigou } from "./daigou.js";
import { handleWomen } from "./women.js";
import { handleAppApi } from "./app-live.js";
import { pubKey } from "./mask.js";

const ANN = "U" + "a".repeat(32), BEA = "U" + "b".repeat(32), OWNER = "U" + "d".repeat(32), HOST = "https://shop.test";
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "https://img.test/k.jpg" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 300, v: 270, c0: 210, moq: "4", pack: "4 個起", st: "", pb: { c: "JPY", d: 900 }, img: "https://img.test/n.jpg" },
  { n: "測試拍賣娃", b: "跳樓大拍賣 日本", code: "C-1", g: 150, v: 150, c0: 90, moq: "1", pack: "1 個起", st: "現貨", clr: 1, stk: 60, pb: { c: "JPY", d: 400 }, img: "https://img.test/c.jpg" },
  { n: "韓系女裝 冬季加絨高腰喇叭牛仔褲（藍）R01", b: "韓系女裝 韓國", code: "ZW-R01-1", g: 1010, v: 890, c0: 600, moq: "1", st: "現貨", org: "kr", hid: 1, img: "" },
];
const PEN = pubKey("Kamio 文具|K-1"), CHARM = pubKey("Nakajima 吊飾|N-1"), SALE = pubKey("跳樓大拍賣 日本|C-1");
const TOY = { id: "TEST01", name: "測試公仔", ip: "測試", cur: "JPY", price: 1000, variants: [{ name: "甲", limit: 0 }, { name: "乙", limit: 0 }], totalLimit: 0, saleAt: "", publishAt: "", closeAt: "", rules: "注意", mode: "buy", imgs: ["https://img.test/t.jpg"] };
const rate = (JPY) => JSON.stringify({ manual: { JPY }, day: "2099-01-01" });

const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), "dg:seeded": "1", "dg:idx": JSON.stringify(["TEST01"]), "dg:p:TEST01": JSON.stringify(TOY), "dg:rates": rate(0.22) }));
for (const [u, n] of [[ANN, "小安"], [BEA, "小貝"]]) { m.set("tier:" + u, "vip"); m.set("tx:" + u, String(Date.now() + 20 * 864e5)); m.set("wn:" + u, n); }
const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: {
  get: async (k, as) => { const one = (x) => { const v = m.get(x) ?? null; return as === "json" && v ? JSON.parse(v) : v; }; return Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k); },
  put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); },
  list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, displayName: async (e, u) => (u === BEA ? "小貝" : "小安"), lineApi: async () => ({ ok: true }), ver: "t", catStamp: async () => "t" };

/** 假的網路。net(路徑, 第幾次) 決定這一次會怎樣：""＝正常｜"lost"＝伺服器做完了、回應沒回來｜"dead"＝根本沒送到｜"slow"＝慢慢回｜Response＝直接回這個 */
let net = () => "", asked = [];
const times = {};
globalThis.fetch = async (input, init) => {
  const rq = new Request(input, init), p = new URL(rq.url).pathname, how = net(p, (times[p] = (times[p] || 0) + 1), rq);
  asked.push(p);
  if (how instanceof Response) return how;
  if (how === "dead") throw new TypeError("network");
  if (how === "slow") await new Promise((ok) => nap(ok, 60));
  const r = p.startsWith("/women") ? handleWomen(rq) : p.startsWith("/daigou") ? await handleDaigou(rq, env, ctx, deps) : (await handleAppApi(rq.clone(), env, ctx, deps)) || (await handleShop(rq, env, ctx, deps));
  await Promise.all(jobs.splice(0));
  if (how === "lost") throw new TypeError("network");
  return r;
};
const nap = globalThis.setTimeout, pause = (n) => new Promise((ok) => nap(ok, n));
globalThis.setTimeout = (fn, n = 0, ...a) => nap(fn, n / 50, ...a);
globalThis.setInterval = () => 0;

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
globalThis.location = { search: "", pathname: "/app/", hash: "" };
globalThis.history = { state: null, replaceState: () => { globalThis.location.search = ""; } };
globalThis.document = { hidden: false, addEventListener() {} };
// 畫面用假的：記下說了什麼、換到哪一頁
const ui = (globalThis.__ui = { said: [], went: [], nav: { route: "home", params: {}, depth: 1, refresh() {}, replace(r, p) { ui.went.push([r, p]); ui.nav.route = r; ui.nav.params = p; } }, restarts: 0 });
const fake = (source) => ({ format: "module", shortCircuit: true, source });
registerHooks({ load(url, c, next) {
  if (url.endsWith("/app/js/config.js")) return fake(`export const LIVE = { base: ${JSON.stringify(HOST)} };`);
  if (url.endsWith("/app/js/core/app.js")) return fake("export const nav = globalThis.__ui.nav; export const restart = () => { globalThis.__ui.restarts++; };");
  if (url.endsWith("/app/js/core/sheet.js")) return fake("export const toast = (t) => { globalThis.__ui.said.push(t); };");
  return next(url, c);
} });
const S = await import("./app/js/data/session.js"), C = await import("./app/js/data/catalog.js");
const { favs, toggleFav } = await import("./app/js/data/favs.js"), { seller } = await import("./app/js/data/seller.js");

const PICK = { name: "收件人", phone: "0900000000", store: "測試門市" };
const cart = () => S.session.get().cart.map((l) => [l.id, l.qty]), pending = () => Object.keys(S.session.get().sending);
const orders = (uid = ANN) => JSON.parse(m.get("ou:" + uid) || "[]").concat(JSON.parse(m.get("dgu:" + uid) || "[]")).filter((x, i, a) => a.indexOf(x) === i).map((id) => JSON.parse(m.get("o:" + id))).filter(Boolean);
const send = (line = "jp", more = {}) => S.sendOrder({ line, pickup: PICK, ...more });
let app, turn = 0;
/** 打開 app（重新整理也是它）：uid 給了就是從 LINE 的連結進來；沒給就用這支手機記著的登入 */
async function open(uid) {
  globalThis.location.search = uid ? `?t=${uid}.${await sign(env, uid)}` : "";
  ui.said.length = 0; ui.went.length = 0; ui.nav.route = "home"; ui.nav.params = {}; ui.nav.depth = 1;
  app = await import(`./app/js/live/shop.js?${++turn}`);      // 新的一份：跟重新打開網頁一樣，記憶體裡的都忘了
  return app.open();
}
/** 重來：伺服器上的訂單、這支手機存的東西都清掉 */
async function fresh(uid = ANN) {
  await pause(200);
  for (const k of [...m.keys()]) if (/^(?:o:|ou:|dgu:|orders$|dg:orders$|cart|cp:|pools?)/.test(k)) m.delete(k);
  kept.clear(); net = () => ""; m.set("dg:rates", rate(0.22));
  S.session.set({ cart: [], orders: [], sending: {} });
  assert.equal(await open(uid), null);
  assert.deepEqual([cart(), S.listOrders().length], [[], 0]);
}

test("打開：這個人的資料存在他自己的名下；不會看到示範的會員", async () => {
  await fresh();
  assert.equal(S.session.key, `zoare-app/session/v3@${ANN}`); assert.equal(S.session.get().user.name, "小安"); assert.equal(S.liveTier(), "vip");
  assert.equal(C.getItem(PEN).name, "測試筆袋"); assert.ok(C.getItem("R01")); assert.ok(C.getItem("TEST01"));
});

test("正常送單：一張單、購物車清掉、編號記在伺服器的訂單上", async () => {
  await fresh(); S.cartSet(PEN, 6);
  const r = await send(), o = orders();
  assert.equal(o.length, 1); assert.equal(o[0].id, r.orders[0].id); assert.match(o[0].rid, /^[a-z0-9]{16}$/); assert.deepEqual([cart(), pending(), r.notice], [[], [], ""]);
});

test("回應不見了，其實成立了：當作成立，不會叫他再送一次", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p, n) => (p === "/shop/order" ? "lost" : "");
  const r = await send(); assert.equal(orders().length, 1); assert.equal(r.orders[0].id, orders()[0].id); assert.deepEqual([cart(), pending()], [[], []]);
});

test("根本沒送到：說清楚還沒成立；再按一次用同一個編號，只有一張", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "dead" : "");
  await assert.rejects(send(), /還沒有成立，請再按一次/); assert.deepEqual([cart(), pending(), orders().length], [[[PEN, 6]], ["jp"], 0]);
  const rid = S.session.get().sending.jp; net = () => ""; const r = await send(); assert.equal(orders().length, 1); assert.equal(orders()[0].rid, rid); assert.equal(r.orders[0].id, orders()[0].id); assert.deepEqual([cart(), pending()], [[], []]);
});

test("那時候剛好有另一張單成立（例如老闆幫他加的）：不能認錯，購物車留著", async () => {
  await fresh(); S.cartSet(PEN, 6);
  const t = `${ANN}.${await sign(env, ANN)}`, other = async () => handleShop(new Request(`${HOST}/shop/order`, { method: "POST", body: JSON.stringify({ t, items: [{ k: CHARM, q: 4 }], plat: "jp", form: { name: "x", phone: "0900000000", addr: "y", pay: "轉帳" } }) }), env, ctx, deps);
  let made = null; net = (p) => { if (p !== "/shop/order") return ""; made ||= other(); return "dead"; };
  await assert.rejects(send(), /還沒有成立/); await made; assert.equal(orders().length, 1); assert.deepEqual(cart(), [[PEN, 6]]);
});

test("很慢的時候連按、離開再回來按：等的是同一次，只有一張", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "slow" : "");
  const a = send(); await pause(10); S.cartSet(CHARM, 4); const b = send(), [x, y] = await Promise.all([a, b]);
  assert.equal(orders().length, 1); assert.equal(x.orders[0].id, y.orders[0].id); assert.deepEqual(cart(), [[CHARM, 4]], "送出之後才加的還在"); assert.equal(x.notice, ""); assert.match(y.notice, /後來改的還在購物車/);
});

test("送出去就斷線、關掉 app：下次打開自己對上，買走的從車裡扣掉，後來加的留著", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "lost" : p === "/shop/app" ? "dead" : "");
  await assert.rejects(send(), /不確定有沒有送出去.*不會成立兩次/); assert.deepEqual(pending(), ["jp"]); assert.equal(orders().length, 1);
  S.cartSet(PEN, 18); S.cartSet(CHARM, 4); net = () => ""; await open();
  assert.deepEqual([cart(), pending()], [[[PEN, 12], [CHARM, 4]], []]); await pause(40); assert.match(ui.said.join(), /剛剛的訂單已經送出了/);
});

test("不確定的時候又改了購物車再按：以第一次那張為準，後來改的留在車裡，而且講清楚", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "lost" : p === "/shop/app" ? "dead" : "");
  await assert.rejects(send()); S.cartSet(PEN, 12); net = () => "";
  const r = await send(); assert.equal(orders().length, 1); assert.equal(r.orders[0].total, orders()[0].total); assert.deepEqual([cart(), pending()], [[[PEN, 6]], []]); assert.match(r.notice, /第一次送出時的樣子.*後來改的還在購物車/);
  const two = await send(); assert.equal(orders().length, 2); assert.notEqual(two.orders[0].id, r.orders[0].id); assert.deepEqual(cart(), []);
});

test("正停在結帳頁、背景更新時對上了：直接帶去付款；別條線的結帳頁不會被換掉", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "lost" : p === "/shop/app" ? "dead" : ""); await assert.rejects(send()); net = () => "";
  ui.nav.route = "checkout"; ui.nav.params = { line: "women" }; await app.refresh(); assert.deepEqual(ui.went, []); assert.deepEqual(cart(), []);
  S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "lost" : p === "/shop/app" ? "dead" : ""); await assert.rejects(send()); net = () => "";
  ui.nav.route = "checkout"; ui.nav.params = { line: "jp" }; await app.refresh(); assert.equal(ui.went[0][0], "paid"); assert.match(ui.went[0][1].notice, /不用再送一次/);
});

test("老闆已經取消的那張：不算數，購物車留著，再送是新的一張", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? "lost" : p === "/shop/app" ? "dead" : ""); await assert.rejects(send()); net = () => "";
  await shopOwnerCommand(env, `${orders()[0].id} 取消`, deps); await app.refresh(); assert.deepEqual([cart(), pending()], [[[PEN, 6]], []]); await send(); assert.equal(orders().filter((o) => o.status !== "已取消").length, 1);
});

test("伺服器清楚說不行（503、門檻沒過）：馬上講原因，不去查、不留編號", async () => {
  await fresh(); S.cartSet("TEST01", 2, { variant: "0" }); net = (p) => (p === "/daigou/api/order" ? Response.json({ ok: false, error: "價格更新中，請稍後再試" }, { status: 503 }) : "");
  asked = []; await assert.rejects(send("daigou"), /價格更新中/); assert.deepEqual([asked.filter((p) => p === "/shop/app").length, pending()], [0, []]);
});

test("跳樓大拍賣剛被別人買走：退回來之後，購物車就知道剩幾個；改少了再送就成立", async () => {
  await fresh(); S.cartSet(SALE, 40);
  const other = await (await fetch(HOST + "/shop/order", { method: "POST", body: JSON.stringify({ t: BEA + "." + (await sign(env, BEA)), items: [{ k: SALE, q: 30 }], plat: "jp", form: { name: "小貝", phone: "0900000001", addr: "測試門市", note: "", pay: "轉帳" } }) })).json();
  assert.equal(other.ok, true, other.error);
  await assert.rejects(send(), /只剩 30 件/);
  assert.deepEqual([C.getItem(SALE).left, cart(), orders().length], [30, [[SALE, 40]], 0]);
  S.cartSet(SALE, 30);
  assert.equal((await send()).orders.length, 1); assert.deepEqual(cart(), []);
});

test("伺服器做到一半出錯（500）：去查；真的沒成立就請他再按", async () => {
  await fresh(); S.cartSet(PEN, 6); net = (p) => (p === "/shop/order" ? Response.json({ ok: false, error: "系統暫時出錯" }, { status: 500 }) : "");
  await assert.rejects(send(), /查過了，這張單還沒有成立/); assert.deepEqual([cart(), pending()], [[[PEN, 6]], ["jp"]]);
});

test("只買會員方案：上次的門市留著，下一張要寄的單才寄得到", async () => {
  await fresh(); S.session.set({ pickup: PICK }); S.session.set((s) => ({ ...s, cart: [{ id: "plan:vip", qty: 1 }] }));
  await send("jp", { pickup: { ...PICK, store: "不用寄送（會員方案）" } }); assert.deepEqual(S.lastPickup(), PICK); assert.deepEqual(S.session.get().pickup, PICK);
  S.session.set({ pickup: { name: "", phone: "", store: "" } }); assert.equal(S.lastPickup().store, "", "只有方案的單，不拿它的「不用寄送」當門市");
  S.cartSet(PEN, 6); await send(); S.session.set({ pickup: { name: "", phone: "", store: "" } }); assert.deepEqual(S.lastPickup(), PICK, "從有寄東西的那張補");
});

test("代購：每天的價錢變了，送出後講清楚；一次最多 99 個；兩樣是兩張單", async () => {
  await fresh(); const it = C.getItem("TEST01"); assert.equal(S.cartSet("TEST01", 500, { variant: "0" }), 99); assert.equal(S.dgRoom(it, "1"), 99); S.cartSet("TEST01", 2, { variant: "0" }); S.cartSet("TEST01", 1, { variant: "1" });
  m.set("dg:rates", rate(0.25)); const r = await send("daigou"); assert.equal(orders().length, 1); assert.equal(r.orders[0].total, orders()[0].total); assert.match(r.notice, /代購的價錢每天會更新.*以訂單為準：NT\$/); assert.doesNotMatch(r.notice, /匯率|日幣/); assert.deepEqual(cart(), []);
});

test("女裝、代購的清單這次沒載到：車裡的留著、說一聲，過一下自己再試；真的下架的才拿掉", async () => {
  await fresh(); S.cartSet("R01", 2, { variant: "藍・M" }); S.cartSet("TEST01", 1, { variant: "0" }); S.cartSet(PEN, 6); S.session.set((s) => ({ ...s, cart: [...s.cart, { id: "pzzzzzzzzzzzz", qty: 6 }] }));
  const bad = (p) => (p === "/women/app.json" || p === "/daigou/api/products" ? "dead" : ""); net = bad; const at = Date.now(); await open(); await C.reloadCatalog(); await open();      // 商品存在共用的那一份，要自己重拿才像重新打開
  assert.deepEqual([C.lineMissing("women"), C.lineMissing("daigou"), S.cartUnseen()], [true, true, 2]); assert.deepEqual(cart().map((x) => x[0]), ["R01", "TEST01", PEN], "只拿掉真的下架的批發"); await pause(40); assert.match(ui.said.join(), /女裝、代購的商品剛剛沒有載入成功/); assert.ok(Date.now() - at < 4000);
  net = () => ""; await pause(500); assert.deepEqual([C.lineMissing("women"), S.cartUnseen()], [false, 0]); assert.deepEqual(cart().map((x) => x[0]), ["R01", "TEST01", PEN]);
  net = bad; await C.reloadCatalog(); assert.ok(C.getItem("R01"), "載到過的，之後拿不到就先用舊的");
});

test("同一支手機換人登入：購物車、收件資料、收藏、我的商城各用各的；換回來還在", async () => {
  await fresh(ANN); S.cartSet(PEN, 6); S.session.set({ pickup: PICK }); toggleFav(PEN); seller.set((s) => ({ ...s, store: { ...s.store, name: "小安的店", open: true } }));
  assert.equal(await open(BEA), null); assert.deepEqual([S.session.get().user.name, cart(), S.lastPickup().name, favs.get().ids, seller.get().store.name], ["小貝", [], "", [], ""]);
  S.cartSet(CHARM, 4); assert.equal(await open(ANN), null); assert.deepEqual([S.session.get().user.name, cart(), S.lastPickup(), favs.get().ids, seller.get().store.name], ["小安", [[PEN, 6]], PICK, [PEN], "小安的店"]);
});

test("登出：購物車和我的商城留在他名下，會員、訂單、收件資料清掉；別人看不到", async () => {
  await fresh(ANN); S.cartSet(PEN, 6); await send(); S.cartSet(CHARM, 4); seller.set((s) => ({ ...s, store: { ...s.store, name: "小安的店", open: true } }));
  S.logout(); assert.equal(ui.restarts, 1); assert.deepEqual([S.session.get().user.name, cart(), S.listOrders().length, seller.get().store.name], ["", [], 0, ""]); assert.equal(kept.get("zo_t"), undefined);
  const left = JSON.parse(kept.get(`zoare-app/session/v3@${ANN}`)); assert.deepEqual([left.cart.length, left.orders.length, left.user.name, left.pickup.name], [1, 0, "", ""]);
  assert.deepEqual(await open(), { route: "login" }); assert.equal(await open(ANN), null); assert.deepEqual([cart(), S.listOrders().length, seller.get().store.name], [[[CHARM, 4]], 1, "小安的店"]);
});

test("原本商城的購物車、收件資料：同一個人才帶過來，只帶一次；換了人不帶", async () => {
  const old = () => { kept.set("zo_cart", JSON.stringify({ [PEN]: 6 })); kept.set("zo_form", JSON.stringify({ name: "收件人", phone: "0900000000", addr: "測試門市" })); };
  await fresh(ANN); kept.clear(); S.session.set({ cart: [], pickup: { name: "", phone: "", store: "" } }); old(); kept.set("zo_t", `${ANN}.${await sign(env, ANN)}`); await open(); assert.deepEqual([cart(), S.lastPickup()], [[[PEN, 6]], PICK]);
  await open(BEA); assert.deepEqual([cart(), S.lastPickup().name], [[], ""], "第二個人不會拿到");
  await fresh(ANN); kept.clear(); old(); kept.set("zo_t", `${ANN}.${await sign(env, ANN)}`); await open(BEA); assert.deepEqual([cart(), S.lastPickup().name], [[], ""], "這支手機原本登入的是別人"); await open(BEA); assert.deepEqual(cart(), []);
});

test("換人的時候，前一個人還沒回來的資料不會寫進新的人", async () => {
  await fresh(ANN); S.cartSet(PEN, 6); await send(); net = (p) => (p === "/shop/app" ? "slow" : ""); const late = app.refresh(); S.logout(); await late; assert.deepEqual([S.session.get().user.name, S.listOrders().length], ["", 0]);
});
