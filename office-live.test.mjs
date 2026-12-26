// 新的後台（調度台 app 裡的「後台」）接到真的伺服器程式：用它自己的程式按按鈕，走真的 /admin、/daigou/admin 網址，
// 看伺服器有沒有照做、畫面判斷「輪到誰」對不對。KV、LINE 都是假的，不連網路。
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { handleShop, sign } from "./shop.js";
import { handleAdmin } from "./admin.js";
import { handleDaigou } from "./daigou.js";
import { handleAppApi } from "./app-live.js";
import { pubKey } from "./mask.js";

const UID = "U" + "c".repeat(32), TWO = "U" + "e".repeat(32), OWNER = "U" + "d".repeat(32), HOST = "https://shop.test";
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "https://img.test/k.jpg" },
  { n: "Kamio 測試便條", b: "Kamio 文具", code: "K-2", g: 100, v: 90, c0: 60, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 300 }, img: "https://img.test/k2.jpg" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 300, v: 270, c0: 210, moq: "4", pack: "4 個起", st: "", pb: { c: "JPY", d: 900 }, img: "https://img.test/n.jpg" },
  { n: "測試拍賣娃", b: "跳樓大拍賣 日本", code: "C-1", g: 150, v: 150, c0: 90, moq: "1", pack: "1 個起", st: "現貨", clr: 1, stk: 60, pb: { c: "JPY", d: 400 }, img: "https://img.test/c.jpg" },
  { n: "韓系女裝 冬季加絨高腰喇叭牛仔褲（藍）R01", b: "韓系女裝 韓國", code: "ZW-R01-1", g: 1010, v: 890, c0: 600, moq: "1", st: "現貨", org: "kr", hid: 1, img: "" },
];
const K = { pen: pubKey("Kamio 文具|K-1"), memo: pubKey("Kamio 文具|K-2"), charm: pubKey("Nakajima 吊飾|N-1"), jean: pubKey("韓系女裝 韓國|ZW-R01-1"), sale: pubKey("跳樓大拍賣 日本|C-1") };
const PRODUCTS = {
  TT0001: { id: "TT0001", name: "測試公仔", mode: "buy", cur: "JPY", price: 2000, variants: [{ name: "A 款", price: 2000 }], limit: 5 },
  TT0002: { id: "TT0002", name: "測試限購娃", mode: "self", cur: "JPY", price: 1000, variants: [{ name: "小八", price: 1000 }], limit: 5, pack: "官網：https://shop.example\n開賣 12/30 11:00" },
  TT0003: { id: "TT0003", name: "還沒填資源包的", mode: "self", cur: "JPY", price: 1000, variants: [{ name: "兔兔", price: 1000 }], limit: 5 },
};

const USED = `sc:${UID}:${new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7)}`;
const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9, KRW: 0.023 }), ["tier:" + UID]: "vip", ["tx:" + UID]: String(Date.now() + 20 * 864e5), ["wn:" + UID]: "小明", ["wn:" + TWO]: "小美",
  [USED]: JSON.stringify({ dom: 10, intl: 10 }),              // 這個月的運費券先用完，才看得到要收運費的樣子
}));
const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: {
  get: async (k, as) => { const one = (x) => { const v = m.get(x) ?? null; return as === "json" && v ? JSON.parse(v) : v; }; return Array.isArray(k) ? new Map(k.map((x) => [x, one(x)])) : one(k); },
  put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); },
  list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
let lineOk = true;
const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, displayName: async (e, u) => (u === TWO ? "小美" : "小明"), lineApi: async (e, path, body) => { if (lineOk) sent.push({ to: body.to, text: (body.messages || []).map((x) => x.text || "").join("\n") }); return { ok: lineOk }; }, ver: "t", catStamp: async () => "t" };
const heard = (uid) => { const x = sent.filter((s) => s.to === uid).map((s) => s.text); sent.length = 0; return x; };

/** 假的網路：照 worker.js 的順序把網址交給真的程式 */
let down = false, asked = [];
globalThis.fetch = async (input, init) => {
  const rq = new Request(input, init), p = new URL(rq.url).pathname;
  asked.push(p);
  if (down) throw new TypeError("network");
  const r = p.startsWith("/admin") ? await handleAdmin(rq, env, ctx, deps) : p.startsWith("/daigou") ? await handleDaigou(rq, env, ctx, deps) : (await handleAppApi(rq.clone(), env, ctx, deps)) || (await handleShop(rq, env, ctx, deps));
  await Promise.all(jobs.splice(0));
  return r;
};
const customer = async (path, body, uid = UID) => { const t = uid + "." + (await sign(env, uid)); return (await fetch(HOST + path + (body ? "" : "?t=" + t), body ? { method: "POST", body: JSON.stringify({ t, ...body }) } : undefined)).json(); };
const buy = async (items, more = {}, uid = UID) => { const r = await customer("/shop/order", { items, plat: "jp", form: { name: "收件人", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳" }, ...more }, uid); assert.equal(r.ok, true, r.error); return r.id; };
const proxy = async (pid, more = {}) => { const p = (await customer("/daigou/api/products")).products.find((x) => x.id === pid), r = await customer("/daigou/api/order", { pid, items: [{ v: 0, q: 1 }], agree: true, rv: p?.rv, form: { name: "收件人", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳", ...more.form }, ...more.top }); assert.equal(r.ok, true, r.error || JSON.stringify(r)); return r.id; };
const raw = (id) => JSON.parse(m.get("o:" + id) || "null");
/** 舊的後台按的（或在 LINE 傳指令）：新的後台不知道這件事 */
const elsewhere = async (text) => { const r = await (await fetch(HOST + "/admin/api/cmd", { method: "POST", headers: { "x-admin": key }, body: JSON.stringify({ text }) })).json(); assert.equal(r.ok, true); return r.result; };

// 跟正式版一樣：config.js 換成接上伺服器的，鑰匙從「後台」連結的網址拿
registerHooks({ load(url, c, next) { return url.endsWith("/app/js/config.js") ? { format: "module", shortCircuit: true, source: `export const LIVE = { base: ${JSON.stringify(HOST)} };` } : next(url, c); } });
const kept = new Map(), key = OWNER + "." + (await sign(env, "admin:" + OWNER));
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
globalThis.location = { search: "", pathname: "/desk/", hash: "" };
globalThis.history = { state: null, replaceState: () => {} };
const O = await import("./app/js/data/office.js"), { CMD } = O;
const { feeAmount } = await import("./app/js/data/rules.js");
const D = () => O.office.get().data, order = (id) => O.orderOf(D(), id), at = (id) => { const o = order(id); return o ? O.stageOf(o, O.lookup(D())) : "gone"; };
const did = async (job) => { const r = await job; assert.equal(r.ok, true, r.text); return r; };

test("沒有鑰匙：不去拿資料，請他連上；貼錯的不收；貼對了就拿得到", async () => {
  asked = [];
  await O.refresh();
  assert.deepEqual([O.office.get().key, D(), asked.length], [false, null, 0]);
  assert.match(O.lineUrl(), /^https:\/\/line\.me\/R\/oaMessage\/%40\w+\/\?%E5%BE%8C%E5%8F%B0$/);
  assert.equal(O.connect("https://shop.test/desk/?t=abc"), false);
  assert.equal(O.connect("你好"), false);
  assert.equal(O.connect(`${HOST}/desk/?t=${key}`), true);
  await O.refresh();
  assert.equal(O.office.get().key, true);
  assert.deepEqual(D().orders, []);
  assert.equal(O.oldLinks().admin, `${HOST}/admin?t=${key}`);
});

let a, b;
test("批發：從客人下單到寄完，每一步都是新後台按的", async () => {
  a = await buy([{ k: K.pen, q: 6 }, { k: K.charm, q: 4 }]);
  await O.refresh();
  assert.equal(at(a), "unpaid");
  await customer("/shop/pay", { id: a, last5: "12345" });
  await O.refresh();
  assert.equal(at(a), "check");
  assert.deepEqual(O.todoOf(D()).map((x) => [x.id, x.n]), [["check", 1]]);
  assert.equal(O.todoOf(D())[0].sum, 180 * 6 + 270 * 4);

  sent.length = 0;
  let r = await did(O.act(CMD.paid(a), { id: a, now: "已付款" }));
  assert.equal(r.told, true);
  assert.equal(heard(UID).length, 1);
  assert.equal(at(a), "pool");
  const makers = D().pools.list.map((p) => p.m).sort();
  assert.deepEqual(makers, ["Kamio", "Nakajima"]);
  assert.ok(order(a).mst.every((g) => g.k === "pool" && O.pctOf(g) < 100));

  // 改數量、加一樣、備註、差額
  r = await did(O.act(CMD.qty(a, 0, 12)));
  assert.equal(order(a).lines[0].q, 12);
  assert.match(order(a).diff, /還需補/);
  assert.equal(O.findOrders(D(), { only: "diff" }).length, 1);
  await did(O.act(CMD.add(a, "Kamio 測試便條", 6)));
  assert.equal(order(a).lines.length, 3);
  assert.equal((await O.act(CMD.add(a, "Kamio 測試", 6))).ok, false, "對到兩款：要他打清楚");
  assert.equal((await O.act(CMD.add(a, "沒有這個", 6))).ok, false);
  await did(O.act(CMD.memo(a, "先寄\n合併下一張訂單")));
  assert.equal(order(a).memo, "先寄，合併下一張訂單");
  await did(O.act(CMD.memo(a, "")));
  assert.equal(order(a).memo, "");
  await did(O.act(CMD.diff(a)));
  assert.equal(order(a).diff, "");

  // 請買家一起湊 → 叫貨
  heard(UID);
  r = await did(O.act(CMD.invite("Kamio")));
  assert.match(r.text, /全部買家/);
  assert.equal(heard(UID).length, 1);
  await did(O.act(CMD.ordered("Kamio")));
  assert.deepEqual(D().pools.list.map((p) => p.m), ["Nakajima"]);
  assert.equal(at(a), "pool", "另一家還在湊");
  const bid = D().pools.batches[0].id;
  assert.equal(O.waitOf(D()).find((x) => x.id === "batch").n, 1);

  // 到貨一家：問客人要不要先寄
  sent.length = 0;
  r = await did(O.act(CMD.arrived(bid)));
  assert.match(r.text, /可以直接出貨：0 筆/);
  assert.match(r.text, /要不要先寄：1 筆/);
  assert.match(heard(UID)[0], /到貨/);
  assert.equal(at(a), "hold");
  assert.equal(D().pools.hold[0].choice, "");
  assert.equal(O.todoOf(D()).find((x) => x.id === "cost").n, 1);
  await did(O.act(CMD.cost(bid, { jpy: 9000, rate: 0.21, ship: 300 })));
  assert.equal(D().pools.batches[0].cost.nt, 9000 * 0.21 + 300);
  assert.equal(O.todoOf(D()).find((x) => x.id === "cost"), undefined);
  await customer("/shop/ship", { id: a, how: "first" });
  await O.refresh();
  assert.equal(at(a), "ship");
  assert.equal(O.shipSheet(D()).split("\t")[0], a);

  // 先寄到的那家，國際運費之後再填
  sent.length = 0;
  r = await did(O.act(CMD.ship(a, "已到貨", { code: "e630 0000 0121" })));
  assert.equal(r.told, true);
  assert.match(heard(UID)[0], /E63000000121/);
  assert.equal(at(a), "pool");
  assert.equal(order(a).intlPend, true);
  assert.equal(O.codeIn(order(a).mst.find((g) => g.m === "Kamio").s), "E63000000121");
  assert.equal(O.todoOf(D()).find((x) => x.id === "intl").n, 1);
  await did(O.act(CMD.intl(a, 220)));
  assert.equal(order(a).intlPend, false);
  assert.equal(order(a).shipDue, 38 + 220);
  assert.match(heard(UID)[0], /258|220/);

  // 剩下那家直接寄完
  await did(O.act(CMD.ship(a, "Nakajima", { code: "E63000000122", intl: 400 }), { id: a, now: "已出貨" }));
  assert.equal(at(a), "done");
  assert.equal(raw(a).status, "已出貨");
  assert.equal(order(a).shipDue, 38 + 220 + 38 + 400);
});

test("合併、取消、刪除、購物車提醒、會員", async () => {
  b = await buy([{ k: K.pen, q: 6 }]);
  const c = await buy([{ k: K.charm, q: 4 }]);
  await O.refresh();
  assert.deepEqual([...order(b).mergeWith].sort(), [b, c].sort());
  await did(O.act(CMD.merge(order(b).mergeWith)));
  const left = [b, c].filter((id) => order(id));
  assert.equal(left.length, 1);
  assert.equal(order(left[0]).lines.length, 2);
  sent.length = 0;
  const r = await did(O.act(CMD.cancel(left[0]), { id: left[0], now: "已取消" }));
  assert.equal(r.told, true);
  assert.equal(at(left[0]), "off");
  await did(O.act(CMD.remove(left[0])));
  assert.equal(at(left[0]), "gone");
  assert.equal(raw(left[0]), null);

  // 會員費：收到錢就開通，標記完成
  const v = await buy([{ k: "MEMBER|GEN", q: 1 }], {}, TWO);
  await O.refresh();
  assert.equal(order(v).memOnly, true);
  await did(O.act(CMD.paid(v), { id: v, now: "已付款" }));
  assert.equal(at(v), "mem");
  await did(O.act(CMD.ship(v, "全部"), { id: v, now: "已出貨" }));
  assert.equal(at(v), "done");
  assert.match((await O.setTier(TWO, "vip")).text, /VIP/);
  assert.equal(D().customers.find((x) => x.uid === TWO).tier, "vip");
  await O.setTier(TWO, "none");
  assert.equal(D().customers.find((x) => x.uid === TWO).tier, "none");

  await customer("/shop/cart", { cart: { [K.pen]: 6 } }, TWO);
  await O.refresh();
  assert.deepEqual(D().carts.map((x) => [x.uid, x.qty]), [[TWO, 6]]);
  sent.length = 0;
  await did(O.act(CMD.cart(TWO)));
  assert.equal(heard(TWO).length, 1);
  // 一次提醒好幾位：提醒過的、剛放的不算；真的傳出去的只有這幾位
  assert.deepEqual(O.dueCarts(D()), []);
  const who = [1, 2, 3].map((i) => "U" + String(i).repeat(32));
  for (const uid of who) await customer("/shop/cart", { cart: { [K.pen]: 6 } }, uid);
  for (const uid of who.slice(0, 2)) m.set("ct:" + uid, JSON.stringify({ ...JSON.parse(m.get("ct:" + uid)), at: Date.now() - 5 * 3600e3 }));
  await O.refresh({ force: true });
  const due = O.dueCarts(D());
  assert.deepEqual(due.map((c) => c.uid).sort(), who.slice(0, 2));
  sent.length = 0;
  assert.match((await did(O.remindCarts(due))).text, /提醒了 2 位/);
  assert.deepEqual(sent.map((s) => s.to).sort(), who.slice(0, 2));
  assert.deepEqual(O.dueCarts(D()), []);
  assert.equal((await O.act(CMD.cart(OWNER))).ok, false, "沒有購物車的：伺服器說沒有，不能當成功");
});

test("客人問「那一組什麼時候滿」：後台寫的代號跟客人 app 上看到的一樣", async () => {
  const id = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh();
  await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  const p = D().pools.list.find((x) => x.orders.some((o) => o.id === id)), code = O.codesOf(D().pools.list).get(p.m);
  const seen = (await customer("/shop/app")).orders.find((o) => o.id === id).groups[0].pool;
  assert.equal(p.code, seen);
  assert.match(code, /^[0-9A-Z]{3,}$/);
  assert.ok(seen.endsWith(code));
  assert.ok(!JSON.stringify(await customer("/shop/app")).includes(p.m), "客人那邊沒有廠商名");
  await did(O.act(CMD.cancel(id), { id, now: "已取消" }));
  sent.length = 0;
});

test("少量叫貨、跳樓大拍賣：跟誰叫分得清楚；調了貨就變成等到貨", async () => {
  const s = await buy([{ k: K.pen + "|S", q: 6 }]), c = await buy([{ k: K.sale, q: 20 }]);
  await O.refresh();
  for (const id of [s, c]) await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  assert.deepEqual([s, c].map(at), ["pool", "direct"]);
  const P = D().pools.list, small = P.find((p) => p.sg), clr = P.find(O.isDirect);
  assert.deepEqual([O.poolName(small.m), small.orders.length, clr.ready], ["Kamio 測試筆袋", 1, true]);
  assert.ok(small.from && small.tip && clr.from && small.from !== clr.from);
  assert.ok(!O.todoOf(D()).some((x) => x.id === "po"), "拍賣的算在要調貨，不用再說湊滿了");
  assert.equal(O.todoOf(D()).find((x) => x.id === "direct").n, 1);
  assert.equal((await O.act(CMD.invite(small.m))).ok, false);
  for (const p of [small, clr]) await did(O.act(CMD.ordered(p.m)));
  assert.deepEqual([s, c].map(at), ["coming", "coming"]);
  for (const x of D().pools.batches.filter((x) => x.status !== "已到貨")) await did(O.act(CMD.arrived(x.id)));
  assert.deepEqual([s, c].map(at), ["ship", "ship"]);
  for (const id of [s, c]) await did(O.act(CMD.ship(id, "全部", { intl: 0 }), { id, now: "已出貨" }));
  sent.length = 0;
});

test("一次貼很多張代碼：每一張都寄、都通知；有問題的那張說得出原因", async () => {
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await buy([{ k: K.pen, q: 6 }]));
  await O.refresh();
  for (const id of ids.slice(0, 2)) await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  await did(O.act(CMD.ordered("Kamio")));
  await did(O.act(CMD.arrived(D().pools.batches[0].id)));
  assert.deepEqual(ids.slice(0, 2).map(at), ["ship", "ship"]);
  assert.equal(O.todoOf(D()).find((x) => x.id === "ship").n, 2);
  const { rows, bad } = O.parseCodes(`${ids[0]} E63000000201 400\n${ids[1]}\tE63000000202\n${ids[2]} E63000000203 國際500\n亂打的`);
  assert.deepEqual([rows.length, bad.length], [3, 1]);
  sent.length = 0;
  const r = await did(O.shipAll(rows));
  assert.match(r.text, /^2 張寄出了，也通知客人了/);
  assert.match(r.text, new RegExp(`沒寄成的 1 張：\n${ids[2]}：.*待付款`));
  assert.equal(heard(UID).length, 2);
  assert.deepEqual(ids.map(at), ["done", "done", "unpaid"]);
  assert.deepEqual([order(ids[0]).intlPend, order(ids[1]).intlPend], [false, true]);
  // LINE 傳不出去的時候要講
  await did(O.act(CMD.paid(ids[2]), { id: ids[2], now: "已付款" }));
  lineOk = false;
  const q = await did(O.shipAll([{ id: ids[2], code: "E63000000204", intl: 0 }]));
  lineOk = true;
  assert.equal(q.told, false);
  assert.match(q.text, new RegExp(`LINE 沒有傳到客人，要自己跟他說：\n${ids[2]}`));
});

test("一次貼很多張、分幾次送，送到一半斷線：說得出前面寄成幾張；整串再按一次，寄過的不會再寄、客人不會再收到通知", async () => {
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push(await buy([{ k: K.pen, q: 6 }]));
  await O.refresh();
  for (const id of ids) await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  const none = Array.from({ length: 38 }, (_, i) => `ZO2611010${String(100 + i)}`), rows = [ids[0], ids[1], ...none, ids[2], ids[3]].map((id, i) => ({ id, code: `E6300001${String(1000 + i)}`, intl: 0 }));
  assert.equal(O.shipParts(rows).length, 2);
  // 第一次就斷線：伺服器其實做了，只是回應沒有收到
  const real = globalThis.fetch; let nth = 0, cut = 1;
  globalThis.fetch = async (...a) => { const r = await real(...a); if (String(a[0]).includes("/admin/api/cmd") && ++nth === cut) throw new TypeError("network"); return r; };
  sent.length = 0;
  const first = await O.shipAll(rows.slice(0, 1)).then(() => null, (e) => e);
  assert.deepEqual([first.known, !!first.lost, !!first.stale], [true, false, false], "可以照原來的再按一次，不用先離開");
  assert.match(first.message, /1 張沒有收到結果/); assert.match(first.message, /再按一次/); assert.match(first.message, /寄過的不會再寄一次/);
  assert.deepEqual([at(ids[0]), heard(UID).length], ["done", 1], "畫面已經換成最新的");
  // 整串一起：第二次送的時候斷線
  nth = 0; cut = 2;
  const half = await O.shipAll(rows).then(() => null, (e) => e);
  assert.match(half.message, /^1 張寄出了，也通知客人了/); assert.match(half.message, /還有 2 張沒有收到結果/); assert.ok(half.message.split("\n").length < 5, half.message);
  assert.deepEqual(ids.map(at), ["done", "done", "done", "done"]); assert.equal(heard(UID).length, 3);
  globalThis.fetch = real;
  // 再按一次：什麼都不會重複
  const due = ids.map((id) => order(id).shipDue), again = await did(O.shipAll(rows));
  assert.match(again.text, /^4 張之前就寄過了，沒有再寄一次/); assert.match(again.text, /沒寄成的 38 張/); assert.doesNotMatch(again.text, /張寄出了/);
  assert.deepEqual([heard(UID).length, ids.map((id) => order(id).shipDue)], [0, due]);
  // 前面寄成的裡面有 LINE 沒傳到的：當下就要講，下一次問不到了
  const quiet = await buy([{ k: K.pen, q: 6 }]); await O.refresh(); await did(O.act(CMD.paid(quiet), { id: quiet, now: "已付款" }));
  nth = 0; cut = 2; lineOk = false;
  globalThis.fetch = async (...a) => { const r = await real(...a); if (String(a[0]).includes("/admin/api/cmd") && ++nth === cut) throw new TypeError("network"); return r; };
  const told = await O.shipAll([{ id: quiet, code: "E63000019999", intl: 0 }, ...rows.slice(1)]).then(() => null, (e) => e);
  lineOk = true; globalThis.fetch = real;
  assert.match(told.message, new RegExp(`LINE 沒有傳到客人，要自己跟他說：\\n${quiet}`));
  sent.length = 0;
});

test("有運費券的會員：寄出時自動用掉，沒有運費要填", async () => {
  const id = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh();
  await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  const was = m.get(USED);
  m.set(USED, JSON.stringify({ dom: 0, intl: 0 }));
  const r = await did(O.act(CMD.ship(id, "全部", { code: "E63000000205", intl: 400 }), { id, now: "已出貨" }));
  m.set(USED, was);
  assert.match(r.text, /國內 用券・國際 用券/);
  assert.deepEqual([order(id).shipDue, order(id).intlPend], [0, false]);
});

test("很多張的批次出貨會分幾次送：伺服器一次只收 2000 個字，不能把代碼切斷", () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({ id: `ZO2612${String(1000 + i)}AB`, code: `E6300000${String(1000 + i)}`, intl: 400 })), parts = O.shipParts(rows);
  assert.ok(parts.length > 1);
  assert.deepEqual(parts.flat(), rows);
  assert.ok(parts.every((p) => CMD.shipMany(p).length <= 1800));
  assert.ok(O.shipParts(rows.map((r) => ({ ...r, intl: null, code: "E1234" }))).every((p) => p.length <= 40), "字很少的也一次最多 40 張：一次處理太多會超過伺服器的上限");
});

test("女裝：付款後是「要調貨」，寄了就完成", async () => {
  const id = await buy([{ k: K.jean, q: 2, v: "M" }], { plat: "women" });
  await O.refresh();
  assert.equal(order(id).plat, "women");
  await did(O.act(CMD.paid(id), { id, now: "已付款" }));
  assert.equal(at(id), "direct");
  assert.equal(O.todoOf(D()).find((x) => x.id === "direct").n, 1);
  await did(O.act(CMD.ship(id, "全部", { code: "E63000000301", intl: 300 }), { id, now: "已出貨" }));
  assert.equal(at(id), "done");
});

test("代購：收款、買到、到貨收運費、客人補運費、寄出；沒買到就退款", async () => {
  await customer("/daigou/api/products");                  // 第一次打開會先放進內建的商品，再加上測試用的
  m.set("dg:idx", JSON.stringify([...JSON.parse(m.get("dg:idx")), ...Object.keys(PRODUCTS)]));
  for (const p of Object.values(PRODUCTS)) m.set("dg:p:" + p.id, JSON.stringify(p));
  const id = await proxy("TT0001");
  await customer("/shop/pay", { id, last5: "54321" });
  await O.refresh();
  assert.equal(at(id), "check");
  sent.length = 0;
  let r = await did(O.actDg(id, { status: "已付款" }));
  assert.equal(r.told, true);
  assert.equal(heard(UID).length, 1);
  assert.equal(at(id), "buy");
  await did(O.actDg(id, { status: "已採購" }));
  assert.equal(at(id), "coming");
  heard(UID);
  await did(O.actDg(id, { status: "已到貨-待收運費", fee: "國際運費 0.8 公斤 NT$400＋賣貨便 38＝438" }));
  assert.match(heard(UID)[0], /＝438/);
  assert.equal(at(id), "fee");
  assert.equal(feeAmount(order(id).dg.fee), 438);

  // 客人在 app 付運費：變成另外一張單，收到之後原本那張就「可以寄了」
  const f = await proxy("SHIPPING", { top: { amount: 438 }, form: { ref: id } });
  await customer("/shop/pay", { id: f, last5: "11223" });
  await O.refresh();
  assert.equal(O.isFee(order(f)), true);
  assert.equal(O.refOf(order(f)), id);
  assert.equal(order(f).dg.ref, id);
  assert.equal(at(f), "check");
  await did(O.actDg(f, { status: "已付款" }));
  assert.deepEqual([at(f), at(id)], ["done", "ship"]);
  heard(UID);
  await did(O.actDg(id, { status: "已出貨", track: O.cleanCode("e6300-0000 401") }));
  assert.match(heard(UID)[0], /E6300-0000401/);
  assert.equal(at(id), "done");

  const lost = await proxy("TT0001");
  await O.refresh();
  await did(O.actDg(lost, { status: "已付款" }));
  await did(O.actDg(lost, { status: "沒搶到-待退款" }));
  assert.equal(at(lost), "refund");
  await did(O.actDg(lost, { status: "已退款" }));
  assert.equal(at(lost), "off");
  // 備註不通知；取消伺服器不會傳 LINE（畫面上有寫要自己說）
  sent.length = 0;
  const other = await proxy("TT0001");
  heard(UID);
  await did(O.actDg(other, { memo: "客人要禮盒" }, false));
  assert.equal(order(other).memo, "客人要禮盒");
  r = await did(O.actDg(other, { status: "已取消" }));
  assert.deepEqual([r.told, heard(UID).length, at(other)], [false, 0, "off"]);
});

test("限購的代購：確認收款就傳資源包；沒填資源包的說得出沒傳到", async () => {
  const id = await proxy("TT0002");
  await O.refresh();
  sent.length = 0;
  const r = await did(O.actDg(id, { status: "已付款" }));
  assert.equal(r.told, true);
  assert.match(heard(UID).join("\n"), /shop\.example/);
  assert.equal(at(id), "away");
  const none = await proxy("TT0003");
  await O.refresh();
  await did(O.actDg(none, { status: "已付款" }));
  assert.equal(at(none), "pack", "還沒傳出去的留在「要傳資源包」");
  assert.equal((await O.actDg(none, { status: "已付款" })).told, false);
});

test("收款資料、公告", async () => {
  await did(O.act(CMD.bank("銀行：測試銀行（代碼 000）\n帳號：111-222\n戶名：測試")));
  assert.equal(D().settings.bank, "銀行：測試銀行（代碼 000）\n帳號：111-222\n戶名：測試");
  await did(O.act(CMD.linepay("收款人：測試二")));
  assert.equal(D().settings.linepay, "收款人：測試二");
  await did(O.act(CMD.news("年底最後收單日 12/30，之後不收訂單")));
  assert.match(D().settings.news[0].t, /年底最後收單日/);
  await did(O.act(CMD.newsOff(0)));
  assert.equal(D().settings.news.length, 0);
});

test("首頁的數字：都是照伺服器給的資料算的", () => {
  const d = D(), n = O.countStages(d);
  assert.equal(Object.values(n).reduce((x, y) => x + y, 0), d.orders.length);
  assert.equal(O.daysOf(d).length, 14);
  assert.ok(O.salesOf(d, "today").rev > 0);
  assert.equal(O.daysOf(d).at(-1).v, O.salesOf(d, "today").rev);
  assert.ok(O.todoOf(d).every((x) => x.n > 0 && x.word && x.go[0]));
  assert.equal(O.findOrders(d, { q: "0900000000" }).length, d.orders.length);
  assert.equal(O.findOrders(d, { plat: "women" }).length, 1);
});

/* ------------------------------------------------------------------ 畫面上的跟現在的不一樣 */

const stale = (re) => (e) => { assert.equal(e.known, true, e.stack); assert.equal(e.stale, true); assert.match(e.message, re); return true; };
const later = async (job) => { const real = Date.now; Date.now = () => real() + 100e3; try { return await job(); } finally { Date.now = real; } };      // 過了一分半
test("客人剛取消、別的地方剛改過的單：按了先不做、不傳 LINE，畫面換成新的；看過再按就會做", async () => {
  const id = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh({ force: true });
  let was = order(id);
  assert.ok(was.v);
  assert.equal((await customer("/shop/cancel", { id })).ok, true);
  sent.length = 0;
  await assert.rejects(O.act(CMD.paid(id), { on: was, now: "已付款" }), stale(/剛剛變了，現在是「已取消」/));
  assert.deepEqual([raw(id).status, heard(UID).length, at(id)], ["已取消", 0, "off"]);

  const two = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh({ force: true });
  was = order(two);
  await elsewhere(`${two} #1 改 12`);
  await assert.rejects(O.act(CMD.paid(two), { on: was, now: "已付款" }), stale(/合計 NT\$2,160/));
  assert.equal(order(two).lines[0].q, 12, "畫面已經是新的");
  await did(O.act(CMD.paid(two), { on: order(two), now: "已付款" }));
  assert.equal(at(two), "pool");
  // 我自己剛改過的先不比：伺服器有時候給的還是改之前的，不能把自己擋住；過了一分半又會比
  assert.equal(O.expectOf({ on: was }), undefined);
  await did(O.act(CMD.qty(two, 0, 6), { on: was }));
  await later(async () => {
    await O.refresh({ force: true });
    assert.deepEqual(O.expectOf({ on: order(two) }), { orders: [{ id: two, v: order(two).v }] });
    await assert.rejects(O.act(CMD.cancel(two), { on: was, now: "已取消" }), stale(/現在是「已付款」/));
    assert.equal(at(two), "pool", "剛剛記著的「取消」要拿掉，不能看起來像取消了");
    await did(O.act(CMD.memo(two, "備註不用比"), { }));
    await did(O.act(CMD.cancel(two), { on: order(two), now: "已取消" }));
  });
  // 刪掉的
  await O.refresh({ force: true });
  await later(async () => {
    was = order(id);
    await elsewhere(`刪除 ${id}`);
    await assert.rejects(O.act(CMD.remove(id), { on: was }), stale(/剛剛被刪掉了/));
  });
  assert.equal(at(id), "gone");

  // 代購的單也一樣；只改備註的不比
  const dg = await proxy("TT0001");
  await O.refresh({ force: true });
  was = order(dg);
  await customer("/shop/pay", { id: dg, last5: "99887" });
  await assert.rejects(O.actDg(was, { status: "已取消" }), stale(/已回報匯款/));
  assert.equal(at(dg), "check");
  await did(O.actDg(was, { memo: "先記著" }, false));
  await did(O.actDg(order(dg), { status: "已取消" }));
  sent.length = 0;
});

test("合併：其中一張剛剛變了就先不合併", async () => {
  const x = await buy([{ k: K.pen, q: 6 }]), y = await buy([{ k: K.charm, q: 4 }]);
  await O.refresh({ force: true });
  const list = order(x).mergeWith.map(order);
  assert.ok(list.length >= 2);
  await elsewhere(`${y} #1 改 8`);
  await assert.rejects(O.act(CMD.merge(list.map((o) => o.id)), { on: list }), stale(new RegExp(`訂單 ${y}剛剛變了`)));
  assert.ok(raw(x) && raw(y));
  lineOk = false;
  const r = await did(O.act(CMD.merge(order(x).mergeWith), { on: order(x).mergeWith.map(order) }));
  lineOk = true;
  assert.equal(r.told, false, "LINE 沒傳到，不能說通知了");
  for (const id of [x, y]) if (raw(id)) await did(O.act(CMD.cancel(id), { on: order(id), now: "已取消" }));
  sent.length = 0;
});

test("叫貨、公告、購物車提醒：清單剛剛變了，不會叫錯、拿錯、多傳", async () => {
  const x = await buy([{ k: K.pen, q: 6 }]), pool = () => D().pools.list.find((p) => p.m === "Kamio");
  await O.refresh({ force: true });
  await did(O.act(CMD.paid(x), { on: order(x), now: "已付款" }));
  const seen = pool().orders.map((o) => o.id), y = await buy([{ k: K.pen, q: 18 }], {}, TWO);
  await elsewhere(`${y} 已付款`);
  await assert.rejects(O.act(CMD.ordered("Kamio"), { pool: seen }), stale(/訂單剛剛變了/));
  assert.equal(raw(x).po?.Kamio, undefined, "一張都沒動到");
  assert.deepEqual(pool().orders.map((o) => o.id).sort(), [...seen, y].sort(), "清單換成新的");
  const r = await did(O.act(CMD.ordered("Kamio"), { pool: pool().orders.map((o) => o.id) }));
  assert.match(r.text, new RegExp(`共 ${seen.length + 1} 筆`));
  assert.ok(raw(x).po.Kamio && raw(y).po.Kamio);

  await did(O.act(CMD.news("第一則")));
  await did(O.act(CMD.news("第二則")));
  const top = D().settings.news[0].t;
  await elsewhere("公告 第三則");
  await assert.rejects(O.act(CMD.newsOff(0), { news: top }), stale(/公告剛剛變了/));
  assert.deepEqual(D().settings.news.map((n) => n.t).slice(0, 3), ["第三則", "第二則", "第一則"]);
  await did(O.act(CMD.newsOff(1), { news: top }));
  assert.deepEqual(D().settings.news.map((n) => n.t).slice(0, 2), ["第三則", "第一則"]);

  const who = [5, 6, 7].map((i) => "U" + String(i).repeat(32)), old = (uid) => m.set("ct:" + uid, JSON.stringify({ ...JSON.parse(m.get("ct:" + uid)), name: `客人${uid[1]}`, at: Date.now() - 5 * 3600e3 }));
  for (const uid of who) { await customer("/shop/cart", { cart: { [K.pen]: 6 } }, uid); old(uid); }
  await O.refresh({ force: true });
  const due = O.dueCarts(D()).filter((c) => who.includes(c.uid));
  assert.equal(due.length, 3);
  await customer("/shop/cart", { cart: {} }, who[0]);      // 一位剛剛清空了，一位在別的地方提醒過了
  await elsewhere(CMD.cart(who[1]));
  sent.length = 0;
  const t = await did(O.remindCarts(due));
  assert.match(t.text, /提醒了 1 位客人/);
  assert.match(t.text, /客人5、客人6剛剛結帳了、或已經提醒過|客人6、客人5剛剛結帳了、或已經提醒過/);
  assert.deepEqual(sent.map((s) => s.to), [who[2]]);
  await assert.rejects(O.act(CMD.cart(who[2]), { cart: who[2] }), stale(/已經提醒過/));
  sent.length = 0;
});

/* ------------------------------------------------------------------ 複查找到的 */

test("拍賣的跟要湊單的在同一張：按「調到了，寄出」只寄拍賣的，還在湊的不會跟著標成寄出", async () => {
  const id = await buy([{ k: K.sale, q: 20 }, { k: K.charm, q: 4 }]);
  await O.refresh({ force: true });
  await did(O.act(CMD.paid(id), { on: order(id), now: "已付款" }));
  assert.equal(at(id), "direct");
  const o = order(id), who = O.directOf(o);
  assert.equal(who, "跳樓大拍賣");
  assert.deepEqual(O.partOf(o, who).map((l) => l.q), [20]);
  sent.length = 0;
  await did(O.act(CMD.ship(id, who, { code: "E63000000401", intl: 0 }), { on: o }));
  assert.deepEqual([Object.keys(raw(id).sh), raw(id).status, at(id)], [["跳樓大拍賣"], "已付款", "pool"]);
  assert.match(heard(UID).join(), /E63000000401/);
  assert.equal(order(id).lines.find((l) => l.m === "Nakajima").sh, false);
});

test("補運費沒寫原本的訂單編號：請老闆選是哪一張，選了那張才能寄；編號小寫的自己對得上", async () => {
  const id = await proxy("TT0001");
  await O.refresh({ force: true });
  await did(O.actDg(order(id), { status: "已付款" }));
  await did(O.actDg(order(id), { status: "已採購" }));
  await did(O.actDg(order(id), { status: "已到貨-待收運費", fee: "國際運費 NT$400＋賣貨便 38＝438" }));
  assert.ok(order(id).dg.arrAt, "什麼時候通知他付的");
  const f = await proxy("SHIPPING", { top: { amount: 438 }, form: { ref: "" } });
  await O.refresh({ force: true });
  await did(O.actDg(order(f), { status: "已付款" }));
  assert.deepEqual([at(f), at(id)], ["match", "fee"]);
  assert.deepEqual(O.todoOf(D()).find((x) => x.id === "match"), { ...O.todoOf(D()).find((x) => x.id === "match"), n: 1, go: ["order", { id: f }] });
  assert.equal(O.feeChoices(D(), order(f))[0].id, id);
  heard(UID);
  await did(O.actDg(order(f), { ref: id }, false));
  assert.deepEqual([at(f), at(id), raw(f).ref, heard(UID).length], ["done", "ship", id, 0]);
  // 舊的代購頁收進來的：客人自己打，沒有整理過
  m.set("o:" + f, JSON.stringify({ ...raw(f), ref: ` ${id.toLowerCase()} ` }));
  await O.refresh({ force: true });
  assert.deepEqual([at(f), at(id)], ["done", "ship"]);
});

test("LINE 傳不出去：改數量、加一樣、到貨都說得出沒傳到誰，不會說通知了", async () => {
  const id = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh({ force: true });
  lineOk = false;
  assert.equal((await did(O.act(CMD.qty(id, 0, 12), { on: order(id) }))).told, false);
  assert.equal((await did(O.act(CMD.add(id, "測試吊飾", 4), { on: order(id) }))).told, false);
  await did(O.act(CMD.paid(id), { on: order(id), now: "已付款" }));
  await did(O.act(CMD.ordered("Kamio"), { pool: D().pools.list.find((p) => p.m === "Kamio").orders.map((o) => o.id) }));
  const b = D().pools.batches[0], r = await did(O.act(CMD.arrived(b.id), { touch: b.orders }));
  assert.match(r.text, new RegExp(`LINE 沒有傳到，要自己問：.*${id}`));
  lineOk = true;
  assert.equal((await did(O.act(CMD.qty(id, 0, 18), { on: order(id) }))).told, true);
  sent.length = 0;
});

test("寄的時候沒填代碼：之後補上，客人會收到；女裝加一樣可以寫尺寸", async () => {
  const id = await buy([{ k: K.jean, q: 2, v: "M" }], { plat: "women" });
  await O.refresh({ force: true });
  const r = await did(O.act(CMD.add(id, "冬季加絨高腰喇叭牛仔褲（藍）R01", 1, "ｌ"), { on: order(id) }));
  assert.doesNotMatch(r.text, /沒有寫尺寸/);
  assert.deepEqual(order(id).lines.map((l) => [/尺寸 (\S+)$/.exec(l.n)?.[1], l.q]), [["M", 2], ["L", 1]]);
  await did(O.act(CMD.paid(id), { on: order(id), now: "已付款" }));
  await did(O.act(CMD.ship(id, "全部", { intl: 0 }), { on: order(id), now: "已出貨" }));
  assert.deepEqual([at(id), order(id).track], ["done", ""]);
  sent.length = 0;
  assert.equal((await did(O.act(CMD.track(id, "e630 0000 0555"), { on: order(id) }))).told, true);
  assert.match(heard(UID)[0], /E63000000555/);
  assert.deepEqual([order(id).track, at(id)], ["E63000000555", "done"]);
});

test("訂單超過 200 張：更舊、還沒寄的後台看得到，叫貨也不會被誤會成剛剛變了", async () => {
  const id = await buy([{ k: K.charm, q: 4 }]), index = m.get("orders"), done = raw(D().orders.find((o) => o.plat === "jp" && o.status === "已出貨").id);
  await elsewhere(`${id} 已付款`);
  const many = Array.from({ length: 230 }, (_, i) => `ZO2701${String(i).padStart(6, "0")}`);
  for (const x of many) m.set("o:" + x, JSON.stringify({ ...done, id: x }));
  m.set("orders", JSON.stringify([...many, ...JSON.parse(index)]));
  await O.refresh({ force: true });
  assert.equal(at(id), "pool");
  const p = D().pools.list.find((x) => x.m === "Nakajima");
  assert.ok(p.orders.some((o) => o.id === id));
  await did(O.act(CMD.ordered("Nakajima"), { pool: p.orders.map((o) => o.id) }));
  assert.ok(raw(id).po.Nakajima);
  for (const x of many) m.delete("o:" + x);
  m.set("orders", index);
  await O.refresh({ force: true });
});

test("沒收到回應：說不確定有沒有改到，不叫他直接再按；鑰匙過期就回到「連上」", async () => {
  const id = await buy([{ k: K.pen, q: 6 }]);
  await O.refresh();
  const real = globalThis.fetch;
  globalThis.fetch = async (u, i) => { if (String(u).includes("/admin/api/cmd")) { await real(u, i); throw new TypeError("cut"); } return real(u, i); };     // 伺服器做了，回應在路上斷掉
  await assert.rejects(O.act(CMD.paid(id), { id, now: "已付款" }), (e) => e.known && e.lost && /不確定/.test(e.message));
  globalThis.fetch = real;
  assert.equal(at(id), "pool", "畫面已經換成伺服器真正的樣子");

  down = true;
  await O.refresh({ force: true });
  assert.ok(O.office.get().err);
  assert.ok(D(), "舊的資料還在，不會整頁不見");
  down = false;
  m.set("owner", "U" + "f".repeat(32));                    // 換了老闆：這把鑰匙不能用了
  await O.refresh({ force: true });
  assert.deepEqual([O.office.get().key, D()], [false, null]);
  assert.equal(kept.get("zo_admin"), undefined);
});
