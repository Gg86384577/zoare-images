// 我的商城：店家手機上的程式（app/js/live/mall.js）＋伺服器（app-mall.js）整條接起來跑。
// 手機是真的那一套程式，網路是假的：可以斷線、可以「伺服器收到了、回應卻不見了」；時間用快轉的，不用真的等一分半。
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { handleMallApi, mallIdOf, forgetMallBooks } from "./app-mall.js";
import { sign } from "./shop.js";

/* ---------- 假的手機環境（要在載入 app 之前準備好） ---------- */
const VIP = "U" + "a".repeat(32), env = { LINE_CHANNEL_SECRET: "test" }, TOKEN = `${VIP}.${await sign(env, VIP)}`;
const kept = new Map(), onVisible = [];
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); } };
globalThis.document = { hidden: false, documentElement: { dataset: { live: "" }, style: { setProperty() {} } }, addEventListener: (n, f) => { if (n === "visibilitychange") onVisible.push(f); }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.location = { search: "?t=" + TOKEN, pathname: "/app/", hash: "", origin: "https://shop.test" };
globalThis.history = { state: null, replaceState() {} };

/* 快轉的時鐘：0.4 秒以上的計時器排在這裡，pass(毫秒) 才會走（更短的是等資料庫的那種，照真的時間走） */
const realTimeout = globalThis.setTimeout, realClear = globalThis.clearTimeout, realNow = Date.now;
let ahead = 0, timers = [], inflight = 0;
Date.now = () => realNow() + ahead;
globalThis.setTimeout = (f, ms = 0, ...a) => { if (ms < 400) return realTimeout(f, ms, ...a); const t = { due: Date.now() + ms, f: () => f(...a) }; timers.push(t); return t; };
globalThis.clearTimeout = (t) => { if (t && t.f) timers = timers.filter((x) => x !== t); else realClear(t); };
/** 等到手上的事都做完（沒有正在跑的請求） */
async function rest() { for (let quiet = 0; quiet < 3;) { await new Promise((r) => realTimeout(r, 4)); quiet = inflight ? 0 : quiet + 1; } }
async function pass(ms) {
  const end = Date.now() + ms;
  await rest();
  for (;;) {
    const next = timers.filter((t) => t.due <= end).sort((a, b) => a.due - b.due)[0];
    if (!next) break;
    timers = timers.filter((t) => t !== next);
    if (next.due > Date.now()) ahead += next.due - Date.now();
    next.f(); await rest();
  }
  if (end > Date.now()) ahead += end - Date.now();
}

/* 假的資料庫和網路 */
const db = new Map(), meta = new Map();
env.SESSIONS = {
  get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, db.get(x) ?? null])) : db.get(k) ?? null),
  put: async (k, v, o = {}) => { db.set(k, String(v)); if (o.metadata) meta.set(k, o.metadata); else meta.delete(k); },
  delete: async (k) => { db.delete(k); meta.delete(k); },
  list: async ({ prefix }) => ({ keys: [...db.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: meta.get(name) })), list_complete: true }),
};
const net = { mode: () => "ok", log: [], hold: null }, sent = [];
const deps = { lineApi: async (_e, _p, body) => { sent.push(body); return { ok: true }; }, gap: 0 };
async function server(url, init) {
  const jobs = [], r = await handleMallApi(new Request("https://shop.test" + url, init), env, { waitUntil: (p) => jobs.push(p) }, deps);
  await Promise.all(jobs);
  return r;
}
globalThis.fetch = async (url, init = {}) => {
  inflight++;
  try {
    const path = String(url), kind = path.startsWith("/shop/mall/orders") ? "orders" : path === "/shop/mall" && init.method === "POST" ? "publish" : "other", mode = net.mode(kind, path);
    net.log.push({ kind, path, body: init.body ? JSON.parse(init.body) : null });
    if (kind === "other" || mode === "down") throw new TypeError("網路斷了");
    if (net.hold && kind === "orders") await net.hold;
    const r = await server(path, { method: init.method, body: init.body });
    if (mode === "lost") throw new TypeError("伺服器收到了，回應不見了");
    return r;
  } finally { inflight--; }
};
const posts = () => net.log.filter((x) => x.kind === "publish").length;

/* ---------- 載入 app ---------- */
const hush = console.error; console.error = () => {};
const Shop = await import("./app/js/live/shop.js"), { ready } = await import("./app/tests/helpers.mjs");
await Shop.open(); await ready(); await rest();
console.error = hush;
const M = await import("./app/js/data/seller.js"), S = await import("./app/js/data/session.js"), Y = await import("./app/js/data/mallsync.js"), L = await import("./app/js/live/mall.js");
const m = await mallIdOf(env, VIP), PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const doc = () => JSON.parse(db.get("ml:" + m) || "null"), shop = async (more = "") => (await (await server(`/shop/mall?m=${m}${more}`)).json());
const buy = async (p, more = {}) => (await server("/shop/mall/order", { method: "POST", body: JSON.stringify({ m, p, qty: 1, picks: [], name: "小晴", contact: "@sunny", how: "", note: "", rid: "r" + Math.random().toString(36).slice(2, 12), ...more }) })).json();
/** 別支手機上的那一份：直接跟伺服器講話 */
const otherPhone = async (more = {}) => (await server("/shop/mall", { method: "POST", body: JSON.stringify({ t: TOKEN, by: "otherphone1", doc: { store: { name: "新手機的店", open: true }, look: {}, pickups: [], items: [] }, ...more }) })).json();
const back = async () => { document.hidden = true; onVisible.forEach((f) => f()); await rest(); document.hidden = false; onVisible.forEach((f) => f()); await rest(); };

let own;
beforeEach(async () => {
  await pass(0); timers = []; net.mode = () => "ok"; net.hold = null; document.hidden = false;
  db.clear(); meta.clear(); forgetMallBooks(); sent.length = 0;
  db.set("tier:" + VIP, "vip"); db.set("tx:" + VIP, String(Date.now() + 25 * 864e5));
  Y.mallsync.reset(); M.resetSeller();
  S.syncAccount({ user: { name: "店家", tier: "vip", until: Date.now() + 25 * 864e5, mall: m, credit: [], coupons: { dom: 0, intl: 0 } }, orders: [] });
  M.setupStore({ name: "測試店" });
  own = M.saveOwn({ name: "手縫小熊", price: 100, stock: 5 });
  M.listOne(own.id);
  M.seller.set((s) => ({ ...s, pickups: s.pickups.map((p) => ({ ...p, on: false })) }));       // 沒開任何取貨方式：下單不用選
  L.start();
  await L.publish(); await rest(); timers = [];
  net.log.length = 0;
});
const listing = () => M.listingOf(own.id);

/* ---------- 測試 ---------- */
test("開店發布出去：伺服器上有店名、商品；同一份不會重送", async () => {
  const r = await shop();
  assert.equal(r.shop.store.name, "測試店"); assert.deepEqual(r.shop.items.map((x) => [x.name, x.left]), [["手縫小熊", 5]]);
  assert.match(doc().by, /^[a-z0-9]{8,24}$/); assert.ok(!JSON.stringify(r).includes(doc().by), "代號不給客人看");
  assert.deepEqual(await L.publish(), { ok: true, same: true }); assert.equal(posts(), 0);
  assert.equal(Y.mallsync.get().sent, false);
});
test("改了東西、送出去，回應不見了：改回原樣也會再送一次，兩邊最後一樣", async () => {
  net.mode = (k) => (k === "publish" ? "lost" : "ok");
  M.updateStore({ intro: "改過的介紹" }); await pass(2 * 60e3);
  assert.equal(doc().pub.store.intro, "改過的介紹", "其實伺服器收到了"); assert.equal(Y.mallsync.get().sent, true);
  M.updateStore({ intro: "" });                                    // 店家改回原本的
  net.mode = () => "ok"; await pass(2 * 60e3);
  assert.equal(doc().pub.store.intro, "", "網路上也改回來了（以前會以為跟上次一樣，就不送了）");
  assert.equal(Y.mallsync.get().sent, false);
  assert.ok(net.log.filter((x) => x.kind === "publish").pop().body.unsure, "有跟伺服器說上一次不確定");
  const n = posts(); assert.equal((await L.publish()).same, true); assert.equal(posts(), n);
});
test("關店的回應不見了：手機上說還開著，網路上過一下也會變回開著；真的關成功了兩邊都是休息中", async () => {
  net.mode = (k) => (k === "publish" ? "lost" : "ok");
  await assert.rejects(L.closeNow()); assert.equal(M.seller.get().store.open, true);
  net.mode = () => "ok"; await pass(2 * 60e3);
  assert.equal(doc().pub.store.open, true, "兩邊一樣");
  await L.closeNow();
  assert.deepEqual([M.seller.get().store.open, doc().pub.store.open], [false, false]);
});
test("第一次發布的回應就不見了：要關店的時候還是會去關（不會以為沒發布過）", async () => {
  Y.mallsync.reset(); db.delete("ml:" + m);
  net.mode = (k) => (k === "publish" ? "lost" : "ok"); await assert.rejects(L.publish());
  assert.equal(doc().pub.store.open, true); assert.equal(Y.mallsync.get().pubAt, 0);
  net.mode = () => "ok"; await L.closeNow();
  assert.equal(doc().pub.store.open, false);
});
test("收走的單又拿掉，跟伺服器說的那一次沒送成：下次打開 app 會補說，客人看到的「還剩幾件」才對", async () => {
  assert.ok((await buy(listing().id)).ok); assert.equal((await shop()).shop.items[0].left, 4);
  await L.sync({ full: true }); assert.equal(M.linkedRows().length, 1);
  net.mode = (k) => (k === "publish" ? "down" : "ok");
  M.removePlusOne(M.linkedRows()[0].id);                           // 客人說不要了
  await pass(30 * 60e3);
  assert.equal((await shop()).shop.items[0].left, 4, "還沒說到");
  net.mode = () => "ok"; timers = []; await back(); await pass(60e3);
  assert.equal((await shop()).shop.items[0].left, 5);
});
test("別支手機發布了新的：這支打開來、改東西都不會把它蓋掉；按「換成這支手機上的」才換", async () => {
  await pass(5000);
  assert.ok((await otherPhone({ over: true })).ok);
  await pass(16 * 864e5); await back(); await pass(5 * 60e3);        // 放了半個月才打開
  assert.equal(doc().pub.store.name, "新手機的店", "打開來沒有蓋掉");
  assert.ok(Y.mallsync.get().other > 0, "這支手機知道了");
  M.updateStore({ intro: "舊手機改的" }); await pass(5 * 60e3);
  assert.equal(doc().pub.store.name, "新手機的店", "改東西也沒有蓋掉");
  await assert.rejects(L.publish(), (e) => e.data.other === true && /另一支手機/.test(e.message));
  assert.equal((await L.takeOver()).ok, true);
  assert.deepEqual([doc().pub.store.name, doc().pub.store.intro, Y.mallsync.get().other], ["測試店", "舊手機改的", 0]);
  M.updateStore({ intro: "再改" }); await pass(2 * 60e3); assert.equal(doc().pub.store.intro, "再改", "換過來之後照常自己發布");
  assert.equal((await otherPhone({ seen: 1 })).other, true, "換另一支手機那邊不能蓋過來");
});
test("只是來收單就知道網路上放的是別支手機的那一份；換回來之後記號就不見", async () => {
  await pass(5000); await otherPhone({ over: true });
  await pass(2 * 60e3); await L.sync(); assert.ok(Y.mallsync.get().other > 0, "平常看摘要的那一種也知道");
  Y.mallsync.set({ other: 0 }); await L.sync({ full: true }); assert.ok(Y.mallsync.get().other > 0, "全部對一次的那一種也知道");
  await L.takeOver(); await pass(2 * 60e3); await L.sync(); assert.equal(Y.mallsync.get().other, 0);
  assert.equal(posts(), 1, "只有店家自己按的那一次");
});
test("要清掉重來的時候網路上放的是別支手機的那一份：不去關它（那是另一支手機的店），這支手機上的也不會變成休息中", async () => {
  await pass(5000); await otherPhone({ over: true });
  assert.equal(await L.closeNow(), false);
  assert.equal(doc().pub.store.open, true); assert.equal(M.seller.get().store.open, true);
  await L.takeOver(); assert.equal(await L.closeNow(), true); assert.equal(doc().pub.store.open, false);
});
test("按了休息：三秒就送，後面馬上又改別的也不會往後延（客人不會多下好幾分鐘的單）；一直改東西也最多五分鐘就送一次", async () => {
  M.updateStore({ open: false }); L.publishSoon(3000);
  await pass(2000); M.updateStore({ intro: "順便改介紹" }); await pass(1500);
  assert.deepEqual([doc().pub.store.open, doc().pub.store.intro, posts()], [false, "順便改介紹", 1], "三秒到就送，後面改的一起帶到");
  assert.equal((await buy(listing().id)).ok, false);
  await pass(5 * 60e3); net.log.length = 0;
  for (let i = 1; i <= 6; i++) { M.updateStore({ intro: "第 " + i + " 次改" }); await pass(60e3); }          // 每分鐘改一次，連續改六分鐘
  assert.ok(posts() >= 1, "不會因為一直改就一直不送"); assert.match(doc().pub.store.intro, /第 [56] 次改/);
  await pass(5 * 60e3); assert.equal(doc().pub.store.intro, "第 6 次改"); assert.ok(posts() <= 3, "也不會每改一次就送一次：" + posts());
});
test("按了休息可是沒送成：有跟店家說一次（畫面不能只寫休息中）；連上之後自己送，不用再按", async () => {
  const said = [];
  net.mode = (k) => (k === "publish" ? "down" : "ok");
  M.updateStore({ open: false }); L.publishSoon(3000, { onFail: (e) => said.push(e.message) });
  await pass(5000); assert.equal(said.length, 1); assert.equal(doc().pub.store.open, true);
  await pass(25e3); assert.equal(said.length, 1, "背景再試的時候不重複說");
  net.mode = () => "ok"; await pass(2 * 60e3); assert.equal(doc().pub.store.open, false); assert.equal(said.length, 1);
});
test("正在看摘要的時候要全部對一次：會等它看完再對，不會拿它的結果當作都收齊了", async () => {
  assert.ok((await buy(listing().id)).ok); db.delete("mlq:" + m); forgetMallBooks();          // 摘要漏了這一張
  let go; net.hold = new Promise((r) => { go = r; });
  Y.mallsync.set({ lightAt: 0, fullAt: Date.now() });
  const light = L.sync(), full = L.sync({ full: true });
  go(); net.hold = null;
  assert.equal((await light).added, 0); assert.equal((await full).added, 1);
  assert.deepEqual(net.log.filter((x) => x.kind === "orders").map((x) => /full=(\d)/.exec(x.path)[1]), ["0", "1"]);
  assert.equal((await L.sync()).added, 0); assert.equal(net.log.length, 2, "一分鐘內不再問");
});
test("商城清掉重來之後，關店前後剛好進來的單還是收得到，聯絡方式留著", async () => {
  await L.sync({ full: true }); const p = listing().id;
  await L.closeNow(); Y.keepLinked(); M.resetSeller();
  assert.equal(M.seller.get().store.name, "");
  db.set("ml:" + m, JSON.stringify({ ...doc(), pub: { ...doc().pub, store: { ...doc().pub.store, open: true } } }));       // 有的機房還沒看到關店
  assert.ok((await buy(p, { name: "阿明", contact: "0912345678" })).ok);
  await pass(2 * 60e3); await L.sync({ full: true });
  assert.deepEqual(Y.lostOrders().map((o) => [o.who, o.contact, o.qty]), [["阿明", "0912345678", 1]]);
});
test("手機的時鐘調錯過（記到未來）：改回來之後照常收單、照常發布", async () => {
  Y.mallsync.set({ fullAt: Date.now() + 9e8, lightAt: Date.now() + 9e8, pubAt: Date.now() + 9e9 });
  await buy(listing().id);
  assert.equal((await L.sync()).added, 1, "沒有以為剛剛才看過");
  await L.publish(); assert.ok(Y.mallsync.get().pubAt <= Date.now());
});
test("拿掉照片：app 過幾分鐘自己再送一次，伺服器上的照片才會刪掉；之後不會一直送", async () => {
  assert.equal(M.savePic(own.id, PIC).ok, true); await pass(2 * 60e3);
  const pics = () => [...db.keys()].filter((k) => k.startsWith("mlp:"));
  assert.equal(pics().length, 1);
  M.dropPic(own.id); await pass(2 * 60e3);
  assert.ok(!doc().pub.items[0].img); 
  await pass(5 * 60e3); assert.equal(pics().length, 0, "刪掉了");
  const n = posts(); await pass(60 * 60e3); await back(); await pass(60e3); assert.equal(posts(), n);
});
