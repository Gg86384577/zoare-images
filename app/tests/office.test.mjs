// 調度台的後台：一張單輪到誰、今天要做什麼、按鈕按下去示範的假後台有沒有照著往下走
// （按鈕送出的字正式的伺服器懂不懂，在 repo 最外層的 office-live.test.mjs 測）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOT, ready, SIMPLIFIED } from "./helpers.mjs";
import * as O from "../js/data/office.js";
import { niceTop } from "../js/console/office-sales.js";
import { feeAmount } from "../js/data/rules.js";

const { CMD } = O;
const D = () => O.office.get().data, order = (id) => O.orderOf(D(), id);
const at = (id) => (order(id) ? O.stageOf(order(id), O.lookup(D())) : "gone");
const first = (stage, f = () => true) => O.rowsOf(D()).find((r) => r.stage === stage && f(r.o))?.o;
const did = async (job) => { const r = await job; assert.equal(r.ok, true, r.text); return r; };

before(async () => { await ready(); });
/** 每個測試都從一開始的示範訂單開始 */
const fresh = () => O.resetOffice();

/* ------------------------------------------------------------------ 看得懂 */

test("後台的時間是台灣時間，不管手機設在哪一國", () => {
  assert.equal(O.ms("2026-12-23 14:05"), Date.UTC(2026, 11, 23, 6, 5));
  assert.equal(O.ms("2026-12-23"), Date.UTC(2026, 11, 22, 16));
  assert.deepEqual([O.ms(""), O.ms(undefined), O.ms("明天")], [0, 0, 0]);
});

test("伺服器回的話：有照做、沒照做、有沒有通知到客人", () => {
  assert.deepEqual(O.readReply("好👌 ZO2612231234 已改成「已付款」\n已通知客人"), { ok: true, text: "ZO2612231234 已改成「已付款」\n已通知客人", told: true });
  assert.equal(O.readReply("好👌 ZO2612231234 已改成「已付款」").told, false);
  assert.equal(O.readReply("📝 ZO2612231234 備註已更新：x").ok, true);
  for (const no of ["找不到訂單 ZO2612231234", "指令沒有執行", "目前沒有可以提醒的購物車", "🚚 批次出貨完成：0 筆，2 筆沒處理\n", "", undefined]) assert.equal(O.readReply(no).ok, false, String(no));
});

test("狀況那一句：幾成、哪一天、寄件代碼", () => {
  assert.equal(O.pctOf({ s: "湊單中 62%・還差 38%・排第 1 位（先付款先寄）" }), 62);
  assert.equal(O.pctOf({ s: "已湊滿，準備向日本叫貨" }), 100);
  assert.equal(O.pctOf({ s: "已取消" }), 0);
  assert.equal(O.pctOf(), 0);
  assert.equal(O.dateIn("已到貨（12/23）"), "12/23");
  assert.equal(O.codeIn("已出貨（12/23）・物流單號 E63000000121"), "E63000000121");
  assert.equal(O.codeIn("已出貨"), "");
});

test("貼代碼：空格、逗號、從試算表貼的都看得懂；看不懂的列出來，不會亂寄", () => {
  const { rows, bad } = O.parseCodes(`
ZO261223ABCD E63000000121 400
zo261223abce，E63000000122
ZW261223ABCF\tE63000000123\t國際運費 220
ZO261223ABCG：E63000000124 國際0
ZD261223ABCH E63000000125
ZO261223ABCI
王小明 E63000000126`);
  assert.deepEqual(rows, [
    { id: "ZO261223ABCD", code: "E63000000121", intl: 400 },
    { id: "ZO261223ABCE", code: "E63000000122", intl: null },
    { id: "ZW261223ABCF", code: "E63000000123", intl: 220 },
    { id: "ZO261223ABCG", code: "E63000000124", intl: 0 },
  ]);
  assert.equal(bad.length, 3, "代購不能批次寄、沒寫代碼、不是訂單編號");
  assert.deepEqual(O.parseCodes(""), { rows: [], bad: [] });
});

test("送出的字：使用者打的內容不會變成別的指令", () => {
  assert.equal(O.cleanCode(" e630 0000/0121\n取消 "), "E63000000121");
  assert.equal(CMD.memo("ZO1", "先寄\n\nZO2 取消"), "ZO1 備註 先寄，ZO2 取消");
  assert.equal(CMD.news("今天不收訂單"), "公告 今天不收訂單。");
  assert.equal(CMD.ship("ZO1", "全部", { code: "e1 2", intl: 400.4 }), "ZO1 分批出貨 全部 E12 國際400");
  assert.equal(CMD.ship("ZO1", "全部", { intl: null }), "ZO1 分批出貨 全部");
  assert.equal(CMD.ship("ZO1", "全部", { intl: 0 }), "ZO1 分批出貨 全部 國際0");
  assert.equal(CMD.qty("ZO1", 0, -3), "ZO1 #1 改 0");
  assert.equal(CMD.cost("B1", { jpy: "9000", rate: "", ship: 0 }), "進價 B1 ¥9000");
});

/* ------------------------------------------------------------------ 示範資料 */

test("示範資料：每一步都有單；每一件要做的事都點得到地方；沒有廠商名、簡體字", async () => {
  await fresh();
  const n = O.countStages(D());
  assert.deepEqual(Object.keys(O.STAGES).filter((s) => !n[s] && s !== "away"), []);
  assert.equal(new Set(D().orders.map((o) => o.id)).size, D().orders.length, "訂單編號不能重複");
  assert.ok(D().orders.every((o) => /^Z[OWD]\w{10}$/.test(o.id)));
  const text = JSON.stringify(D());
  assert.doesNotMatch(text, /Kamio|Nakajima|K-company|中島|株式会社/);
  assert.doesNotMatch(text, SIMPLIFIED);
  const small = D().pools.list.filter((p) => p.sg), clr = D().pools.list.filter(O.isDirect);
  assert.ok(D().pools.list.every((p) => /^湊單組 \w\d$/.test(p.m) || small.includes(p) || clr.includes(p)));
  assert.ok(D().orders.every((o) => /^0912-000-\d{3}$/.test(o.form.phone)), "電話是編的");

  const routes = new Set([...readFileSync(ROOT + "js/main-desk.js", "utf8").matchAll(/^ {4}(\w+): \(\) => import/gm)].map((m) => m[1]));
  for (const x of [...O.todoOf(D()), ...O.waitOf(D())]) {
    assert.ok(routes.has(x.go[0]), x.go[0]);
    assert.ok(x.n > 0 && x.word && x.text, x.id);
    if (x.go[0] === "orders") assert.equal(O.findOrders(D(), x.go[1]).length, x.n, `點「${x.word}」看到的張數要一樣`);
  }
  assert.equal(O.todoCount(D()), O.todoOf(D()).reduce((a, x) => a + x.n, 0));
  assert.deepEqual(O.todoOf(null), []);
  assert.deepEqual(O.waitOf(null), []);
});

test("叫貨：少量的自己一組、另一個貨源；跳樓大拍賣算在「要調貨」，不會在「湊滿了」又講一次", async () => {
  await fresh();
  const P = D().pools.list, small = P.find((p) => p.sg), clr = P.find(O.isDirect), box = P.find((p) => !p.sg && !O.isDirect(p));
  assert.match(small.m, /^少量・/);
  assert.doesNotMatch(O.poolName(small.m), /少量/);
  assert.ok(small.need < box.need && small.from !== box.from && small.tip);
  assert.doesNotMatch(O.poolSheet(small), /少量/, "傳給廠商的清單不用寫");
  assert.equal(clr.ready, true);
  assert.equal(O.todoOf(D()).find((x) => x.id === "po").n, P.filter((p) => p.ready).length - 1);
  assert.equal(O.waitOf(D()).find((x) => x.id === "pool").unit, "組");
  assert.equal((await O.act(CMD.invite(small.m))).ok, false, "單一款的組不發全體邀請");

  const o = order(clr.orders[0].id);
  assert.equal(at(o.id), "direct");
  await did(O.act(CMD.ordered(clr.m)));
  assert.equal(at(o.id), "coming", "已經跟廠商調了，就不再說要調貨");
  await did(O.act(CMD.arrived(D().pools.batches[0].id)));
  assert.equal(at(o.id), "ship");
});

test("金額兜得起來：今天、本月、14 天的長條", async () => {
  await fresh();
  const d = D(), days = O.daysOf(d);
  assert.equal(days.length, 14);
  assert.equal(days.at(-1).v, O.salesOf(d, "today").rev);
  for (const [id] of O.PERIODS) { const s = O.salesOf(d, id); assert.ok(s.rate >= 0 && s.rate <= 60, `${id} ${s.rate}`); }
  assert.ok(O.salesOf(d, "all").rev >= O.salesOf(d, "month").rev);
  for (const o of d.orders) assert.equal(o.total, o.lines.reduce((n, l) => n + l.price * l.q, 0), o.id);
  assert.deepEqual([0, 1, 950, 1000, 57080, 99999, 100001].map(niceTop), [1000, 1, 1000, 1000, 60000, 100000, 120000]);
});

test("找訂單：客人、電話、商品、編號都找得到；平台和哪一步可以一起選", async () => {
  await fresh();
  const o = first("check"), d = D();
  for (const q of [o.name, o.form.phone, o.id.toLowerCase(), o.lines[0].n.slice(0, 5), ` ${o.id} `]) assert.ok(O.findOrders(d, { q }).some((r) => r.o.id === o.id), q);
  assert.equal(O.findOrders(d, { q: "沒有這個人" }).length, 0);
  assert.ok(O.findOrders(d, { plat: "daigou" }).every((r) => r.o.plat === "daigou"));
  assert.ok(O.findOrders(d, { plat: "daigou", stage: "check" }).length < O.findOrders(d, { stage: "check" }).length);
});

/* ------------------------------------------------------------------ 按下去 */

test("示範：收款 → 叫貨 → 到貨 → 寄出，首頁的數字跟著變", async () => {
  await fresh();
  const n = (id) => O.todoOf(D()).find((x) => x.id === id)?.n || 0;
  const a = first("check", (o) => o.plat === "jp"), was = n("check");
  const r = await did(O.act(CMD.paid(a.id), { id: a.id, now: "已付款" }));
  assert.equal(r.told, true);
  assert.deepEqual([at(a.id), n("check")], ["pool", was - 1]);

  const full = D().pools.list.find((p) => p.ready), batches = D().pools.batches.length;
  assert.equal(n("po"), 1);
  await did(O.act(CMD.ordered(full.m)));
  assert.deepEqual([n("po"), D().pools.batches.length], [0, batches + 1]);
  const ship = n("ship");
  await did(O.act(CMD.arrived(D().pools.batches[0].id)));
  assert.ok(n("ship") + O.rowsOf(D()).filter((x) => x.stage === "hold").length > ship);
  const s = first("ship", (o) => o.plat === "jp" && !/VIP|一般會員/.test(o.tier));
  await did(O.act(CMD.ship(s.id, "已到貨", { code: "E63000000999" })));
  assert.equal(order(s.id).intlPend, true);
  await did(O.act(CMD.intl(s.id, 400)));
  assert.deepEqual([order(s.id).intlPend, order(s.id).shipDue], [false, 438]);
});

test("示範：VIP 的運費用券抵掉，一般會員只抵國內", async () => {
  await fresh();
  const v = first("ship", (o) => /VIP/.test(o.tier)), g = first("direct", (o) => /一般會員/.test(o.tier));
  assert.match((await did(O.act(CMD.ship(v.id, "全部", { intl: 400 })))).text, /國內 用券・國際 用券/);
  assert.deepEqual([order(v.id).shipDue, order(v.id).intlPend], [0, false]);
  assert.match((await did(O.act(CMD.ship(g.id, "全部", { intl: 400 })))).text, /國內 用券・國際 NT\$400/);
  assert.equal(order(g.id).shipDue, 400);
});

test("示範：整批寄出；有一張不能寄的說得出原因", async () => {
  await fresh();
  const ids = O.rowsOf(D()).filter((r) => r.stage === "ship" && r.o.plat === "jp").map((r) => r.o.id), no = first("unpaid", (o) => o.plat === "jp").id;
  assert.equal(O.shipSheet(D()).split("\n").length, ids.length);
  const r = await did(O.shipAll([...ids, no].map((id, i) => ({ id, code: `E6300000010${i}`, intl: 0 }))));
  assert.match(r.text, new RegExp(`^${ids.length} 張寄出了`));
  assert.match(r.text, new RegExp(`沒寄成的 1 張：\n${no}`));
  assert.ok(ids.every((id) => at(id) === "done"));
  assert.equal((await O.shipAll([{ id: no, code: "E63000000200", intl: null }])).ok, false);
});

test("示範：代購到貨、收運費、寄出；運費單收到了，原本那張就可以寄", async () => {
  await fresh();
  const o = first("coming", (x) => x.plat === "daigou");
  await did(O.actDg(o.id, { status: "已到貨-待收運費", fee: "國際運費 NT$1,200＋賣貨便 38＝1,238" }));
  assert.equal(at(o.id), "fee");
  assert.equal(feeAmount(order(o.id).dg.fee), 1238, "客人的 app 看得懂總數");
  const f = first("check", O.isFee), main = O.refOf(f);
  assert.equal(at(main), "fee");
  await did(O.actDg(f.id, { status: "已付款" }));
  assert.deepEqual([at(f.id), at(main)], ["done", "ship"]);
  await did(O.actDg(main, { status: "已出貨", track: "E63000000300" }));
  assert.equal(at(main), "done");
  const p = first("pack");
  assert.equal((await did(O.actDg(p.id, { status: "已付款" }))).told, true);
  assert.equal(at(p.id), "away");
});

test("示範：改數量有差額、處理好就不見；改成 0 是拿掉；合併、取消、刪除", async () => {
  await fresh();
  const o = first("pool");
  await did(O.act(CMD.qty(o.id, 0, o.lines[0].q + 6)));
  assert.match(order(o.id).diff, /還需補/);
  await did(O.act(CMD.diff(o.id)));
  assert.equal(order(o.id).diff, "");
  await did(O.act(CMD.qty(o.id, 0, 0)));
  assert.equal(order(o.id).lines.length, o.lines.length - 1);
  const add = await O.act(CMD.add(o.id, "史努比", 6));
  assert.equal(add.ok, false, "對到好幾款，要他打清楚");
  assert.match(add.text, /・/);

  const id = await O.demoOrder();
  assert.equal(at(id), "unpaid");
  await did(O.act(CMD.cancel(id), { id, now: "已取消" }));
  assert.equal(at(id), "off");
  await did(O.act(CMD.remove(id)));
  assert.equal(at(id), "gone");
  assert.equal((await O.act(CMD.paid(id))).ok, false);

  for (let i = 0; i < 3; i++) await O.demoOrder();         // 其中一位本來就有一張還沒叫貨的
  const many = D().orders.find((x) => x.mergeWith.length > 1);
  await did(O.act(CMD.merge(many.mergeWith)));
  assert.equal(many.mergeWith.filter((x) => order(x)).length, 1);
});

test("示範：會員、購物車提醒、進價、收款資料、公告、重設", async () => {
  await fresh();
  const c = D().customers.find((x) => x.tier === "none");
  await O.setTier(c.uid, "vip");
  assert.equal(D().customers.find((x) => x.uid === c.uid).tier, "vip");
  const cart = D().carts[0];
  await did(O.act(CMD.cart(cart.uid)));
  assert.equal(D().carts.find((x) => x.uid === cart.uid).reminded, true);
  const b = D().pools.batches.find((x) => x.status === "已到貨");
  await did(O.act(CMD.cost(b.id, { jpy: 90000, rate: 0.21, ship: 1500 })));
  assert.equal(D().pools.batches.find((x) => x.id === b.id).cost.nt, 20400);
  await did(O.act(CMD.bank("銀行：甲\n帳號：1")));
  assert.equal(D().settings.bank, "銀行：甲\n帳號：1");
  await did(O.act(CMD.news("測試公告")));
  assert.equal(D().settings.news[0].t, "測試公告");
  await did(O.act(CMD.newsOff(0)));
  assert.notEqual(D().settings.news[0].t, "測試公告");
  await fresh();
  assert.equal(D().customers.find((x) => x.uid === c.uid).tier, "none");
  assert.notEqual(D().settings.bank, "銀行：甲\n帳號：1");
});
