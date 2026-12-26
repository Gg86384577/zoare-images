// 調度台的後台：一張單輪到誰、今天要做什麼、按鈕按下去示範的假後台有沒有照著往下走
// （按鈕送出的字正式的伺服器懂不懂，在 repo 最外層的 office-live.test.mjs 測）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOT, ready, SIMPLIFIED } from "./helpers.mjs";
import * as O from "../js/data/office.js";
import { niceTop, restOf, wishRow } from "../js/console/officesay.js";
import { planText } from "../js/data/wishrules.js";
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

test("一張單的路：每一種單各走哪幾站、現在在第幾站", async () => {
  await fresh();
  const road = (stage, f) => { const o = first(stage, f); assert.ok(o, `示範裡沒有「${stage}」的單`); return O.roadOf(o, stage); };
  const pool = ["付款", "湊單", "到貨", "寄出"], dg = ["付款", "買到", "到貨", "運費", "寄出"], notDg = (o) => o.plat !== "daigou" && !O.isFee(o);
  assert.deepEqual(road("check", notDg), { steps: pool, at: 0 }, "錢還沒對到，停在第一站");
  assert.deepEqual(road("pool"), { steps: pool, at: 1 });
  assert.deepEqual(road("coming", notDg), { steps: pool, at: 2 });
  assert.deepEqual(road("hold"), { steps: pool, at: 2 }, "只到一部分，還在到貨這一站");
  assert.deepEqual(road("ship", notDg), { steps: pool, at: 3 });
  assert.deepEqual(road("done", (o) => notDg(o) && !o.memOnly && !(o.mst || []).every(O.isDirect)), { steps: pool, at: 4 }, "走完了，每一站都畫滿");
  assert.deepEqual(road("direct"), { steps: ["付款", "調貨", "寄出"], at: 1 }, "女裝、大拍賣不用湊單");
  assert.deepEqual(road("buy"), { steps: dg, at: 1 });
  assert.deepEqual(road("fee"), { steps: dg, at: 3 });
  assert.deepEqual(road("pack"), { steps: ["付款", "資源包", "包裹到", "運費", "寄出"], at: 1 }, "客人自己買的代購");
  // 每一種狀態都要在路上的某一站，不會超出去；沒有東西要寄的、不會再往下走的就不畫
  for (const { o, stage } of O.rowsOf(D())) {
    const r = O.roadOf(o, stage), none = o.memOnly || O.isFee(o) || ["refund", "off", "match", "mem"].includes(stage);
    assert.equal(!r, !!none, `${stage} ${o.plat}`);
    if (r) assert.ok(r.at >= 0 && r.at <= r.steps.length && (r.at === r.steps.length) === (stage === "done"), `${stage} 第 ${r.at} 站，一共 ${r.steps.length} 站`);
  }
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

test("中文鍵盤打出來的全形字：訂單編號、代碼、金額都看得懂", () => {
  assert.deepEqual(O.parseCodes("ＺＯ２６１２２３ＡＢＣＤ　Ｅ６３００００００１２１　４００"), { rows: [{ id: "ZO261223ABCD", code: "E63000000121", intl: 400 }], bad: [] });
  assert.equal(O.cleanCode("ｅ６３０－１２"), "E630-12");
  assert.deepEqual(["１，２００", "1,200 ", "０．２１", "", null, "abc"].map(O.numIn), [1200, 1200, 0.21, 0, 0, 0]);
});

test("送出的字：使用者打的內容不會變成別的指令", () => {
  assert.equal(O.cleanCode(" e630 0000/0121\n取消 "), "E63000000121");
  assert.equal(CMD.memo("ZO1", "先寄\n\nZO2 取消"), "ZO1 備註 先寄，ZO2 取消");
  assert.equal(CMD.news("今天不收訂單"), "公告 今天不收訂單。");
  assert.equal(CMD.ship("ZO1", "全部", { code: "e1 2", intl: 400.4 }), "ZO1 分批出貨 全部 E12 國際400");
  assert.equal(CMD.ship("ZO1", "全部", { intl: null }), "ZO1 分批出貨 全部");
  assert.equal(CMD.ship("ZO1", "全部", { intl: 0 }), "ZO1 分批出貨 全部 國際0");
  assert.equal(CMD.qty("ZO1", 0, -3), "ZO1 #1 改 0");
  assert.equal(CMD.track("ZO1", "e630 1"), "ZO1 已出貨 E6301");
  assert.equal(CMD.add("ZW1", "高腰牛仔褲", 2, " ｍ "), "ZW1 加 高腰牛仔褲 尺寸 m 2");
  assert.equal(CMD.add("ZO1", "吊飾", 6), "ZO1 加 吊飾 6");
  assert.equal(CMD.cost("B1", { jpy: "9000", rate: "", ship: 0 }), "進價 B1 ¥9000");
});

/* ------------------------------------------------------------------ 判斷 */

const g = (m, k) => ({ m, k, s: "" }), jp = (mst, more = {}) => ({ id: "ZO1", plat: "jp", status: "已付款", lines: mst.map((x) => ({ n: x.m, q: 1, m: x.m, sh: x.k === "sh" })), mst, ...more });
test("要調貨的跟要湊單的在同一張：這次只寄要調貨的那一家", () => {
  const mix = jp([g("跳樓大拍賣", "pool"), g("湊單組 J1", "pool"), g("湊單組 K2", "po")]);
  assert.equal(O.stageOf(mix), "direct");
  assert.equal(O.directOf(mix), "跳樓大拍賣");
  assert.deepEqual(O.partOf(mix, "跳樓大拍賣").map((l) => l.n), ["跳樓大拍賣"]);
  const all = jp([g("韓系女裝 韓國", "pool")]);
  assert.equal(O.directOf(all), "全部");
  assert.equal(O.partOf(all, "全部").length, 1);
  const part = jp([g("湊單組 J1", "arr"), g("湊單組 K2", "po"), g("湊單組 H8", "sh")]);
  assert.deepEqual(O.partOf(part, "已到貨").map((l) => l.n), ["湊單組 J1"]);
  assert.deepEqual(O.partOf({ mst: [], lines: [{ n: "舊資料沒寫哪一家", q: 1 }] }, "跳樓大拍賣").length, 1, "不知道是哪一家的，全部都列");
});

test("有資料沒讀到：同一個原因的寫在一起，會自己好的不叫他一直按", () => {
  const day = "今天的資料庫用量用完了，早上 8 點會自動恢復";
  assert.equal(O.warnText([`代購訂單（${day}）`, `設定（${day}）`]), `代購訂單、設定這次沒讀到：${day}。數字會少算。`);
  assert.equal(O.warnText(["購物車（系統暫時出錯）", "訂單 ZO1（資料不完整）"]), "購物車這次沒讀到：系統暫時出錯；訂單 ZO1這次沒讀到：資料不完整。數字會少算。按右上角的更新再試一次。");
  assert.match(O.warnText(Array.from({ length: 6 }, (_, i) => `訂單 ZO${i}（資料不完整）`)), /ZO0、訂單 ZO1、訂單 ZO2、訂單 ZO3這次沒讀到：資料不完整，還有 2 項。/);
});

test("女裝的尺寸跟品名分開：品名太長被切掉的時候，尺寸還看得到", async () => {
  assert.deepEqual(O.lineOf({ n: "韓系女裝 冬季加絨高腰喇叭牛仔褲（藍）R01・尺寸 M" }), { name: "冬季加絨高腰喇叭牛仔褲（藍）R01", size: "M" });
  assert.deepEqual(O.lineOf({ n: "庫洛米 化妝包・M 號（少量）" }), { name: "庫洛米 化妝包・M 號（少量）", size: "" });
  assert.deepEqual([O.lineOf({}), O.lineOf()], [{ name: "", size: "" }, { name: "", size: "" }]);
  await fresh();
  for (const o of D().orders.filter((x) => x.plat === "women")) for (const l of o.lines) assert.ok(O.lineOf(l).size, l.n);
});

test("每一家都寄了，狀態還停在「已付款」的舊單：算完成，不會說還在湊", () => {
  assert.equal(O.stageOf(jp([g("湊單組 J1", "sh"), g("湊單組 K2", "sh")])), "done");
  assert.equal(O.stageOf(jp([g("湊單組 J1", "sh"), g("湊單組 K2", "pool")])), "pool");
});

const goods = (id, more = {}, dg = {}) => ({ id, uid: "u1", plat: "daigou", at: "2026-12-10 10:00", status: "已到貨-待收運費", total: 900, lines: [], dg: { mode: "buy", pname: id, fee: "＝438", arrAt: "2026-12-20 10:00", ...dg }, ...more });
const money = (ref, more = {}) => ({ id: "ZDFEE", uid: "u1", plat: "daigou", at: "2026-12-21 10:00", status: "已付款", total: 438, lines: [], dg: { mode: "ship", ref }, ...more });
test("補運費單對哪一張：小寫、全形、前後空白都對得上；沒寫、寫錯的請他選，不自己猜", () => {
  const see = (...orders) => { const x = O.lookup({ orders }); return orders.map((o) => O.stageOf(o, x)); };
  assert.deepEqual(see(goods("ZD261210AB"), money(" zd261210ab ")), ["ship", "done"]);
  assert.deepEqual(see(goods("ZD261210AB"), money("ＺＤ２６１２１０ＡＢ")), ["ship", "done"]);
  assert.deepEqual(see(goods("ZD261210AB"), money("")), ["fee", "match"]);
  assert.deepEqual(see(goods("ZD261210AB"), money("ZD999999ZZ")), ["fee", "match"]);
  assert.deepEqual(see(goods("ZD261210AB"), money("", { status: "已回報匯款" })), ["fee", "check"], "錢還沒收到，先對帳");
  assert.deepEqual(see(goods("ZD261210AB"), money("", { uid: "u2" })), ["fee", "done"], "別人的，沒有單在等運費");
  assert.deepEqual(see(goods("ZD261210AB"), money("", { at: "2026-12-01 10:00" })), ["fee", "done"], "通知他付運費之前就付的，不是這張的");
  assert.deepEqual(see(goods("ZD261210AB", { status: "已出貨" }), money("")), ["done", "done"], "都寄了就不用再對");
  const d = { orders: [goods("ZD261209AA", { status: "已出貨" }), goods("ZD261210AB", {}, { fee: "＝900" }), goods("ZD261211AC"), goods("ZD261212AD", { status: "已採購" }), money("")] };
  assert.deepEqual(O.feeChoices(d, d.orders[4]).map((x) => x.id), ["ZD261211AC", "ZD261210AB", "ZD261209AA"], "金額一樣的排前面，寄了的排最後，還沒到貨的不列");
  assert.deepEqual([O.dueOf(goods("x")), O.dueOf({})], [438, 0]);
});

test("送指令時一起送「我看到的是哪一版」；沒有版本的（示範）就不送", () => {
  assert.deepEqual(O.expectOf({ on: { id: "ZO1", v: "a1" } }), { orders: [{ id: "ZO1", v: "a1" }] });
  assert.deepEqual(O.expectOf({ on: [{ id: "ZO1", v: "a1" }, undefined, { id: "ZO2", v: "b2" }] }).orders.length, 2);
  assert.deepEqual(O.expectOf({ pool: [] }), { pool: [] }, "一張都沒有也要說");
  assert.deepEqual(O.expectOf({ news: "公告", cart: "U1" }), { news: "公告", cart: "U1" });
  assert.equal(O.expectOf({ on: { id: "ZO1" } }), undefined);
  assert.equal(O.expectOf(), undefined);
});

/* ------------------------------------------------------------------ 示範資料 */

test("示範資料：每一步都有單；每一件要做的事都點得到地方；沒有廠商名、簡體字", async () => {
  await fresh();
  const n = O.countStages(D());
  assert.deepEqual(Object.keys(O.STAGES).filter((s) => !n[s] && !["away", "match"].includes(s)), [], "等包裹、要對單很少遇到，示範裡沒有放");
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
  assert.deepEqual(["少量・迷你 迷你 化妝包 小包 熊 蛋糕(Hello ", "少量・筆袋", "湊單組 J1", ""].map(O.poolName), ["迷你 迷你 化妝包 小包 熊 蛋糕(Hello…", "筆袋", "湊單組 J1", ""], "品名被切短的要看得出來後面還有字");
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

test("示範：沒寫補哪一張的運費 → 選好 → 那張可以寄；寄的時候沒填代碼的，之後補得上", async () => {
  await fresh();
  const o = first("coming", (x) => x.plat === "daigou"), f = first("check", O.isFee), main = O.refOf(f);
  await did(O.actDg(f, { ref: "" }, false));
  assert.equal(at(main), "fee");
  await did(O.actDg(order(f.id), { status: "已付款" }));
  assert.deepEqual([at(f.id), at(main)], ["match", "fee"]);
  assert.deepEqual(O.todoOf(D()).find((x) => x.id === "match").go, ["order", { id: f.id }]);
  assert.deepEqual(O.feeChoices(D(), order(f.id)).map((x) => x.id), [main]);
  await did(O.actDg(order(f.id), { ref: main }, false));
  assert.deepEqual([at(f.id), at(main)], ["done", "ship"]);
  await did(O.actDg(order(o.id), { status: "已到貨-待收運費", fee: "＝438" }));
  assert.ok(order(o.id).dg.arrAt);

  const a = first("ship", (x) => x.plat === "jp");
  await did(O.act(CMD.ship(a.id, "全部", { intl: 0 }), { on: a, now: "已出貨" }));
  assert.deepEqual([at(a.id), order(a.id).track], ["done", ""]);
  assert.equal((await did(O.act(CMD.track(a.id, "e63000000777"), { on: order(a.id) }))).told, true);
  assert.equal(order(a.id).track, "E63000000777");
});

test("示範：女裝加一樣可以寫尺寸；沒寫的會提醒", async () => {
  await fresh();
  const w = first("unpaid", (x) => x.plat === "women"), name = "米白";
  const hit = await O.act(CMD.add(w.id, name, 2, "M"), { on: w });
  if (hit.ok) assert.ok(order(w.id).lines.some((l) => /・尺寸 M$/.test(l.n)));
  else assert.match(hit.text, /找不到|對到/);
  const one = O.lineOf(order(w.id).lines[0]).name.replace(/（[^（）]*）$/, "");
  const r = await did(O.act(CMD.add(w.id, one, 2), { on: order(w.id) }));
  assert.match(r.text, /沒有寫尺寸/);
  const s = await did(O.act(CMD.add(w.id, one, 2, "M"), { on: order(w.id) }));
  assert.doesNotMatch(s.text, /沒有寫尺寸/);
  assert.ok(order(w.id).lines.some((l) => l.n === `${one}・尺寸 M` && l.q === 2), "尺寸不一樣就分開一列");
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

test("客人的許願：新的算在等你做的事裡；回覆之後清單、首頁的數字照著變；別的地方剛改過就不做", async () => {
  await fresh();
  const W = () => O.wishesOf(D()), todo = () => O.todoOf(D()).find((x) => x.id === "wish");
  assert.deepEqual([W().all.length, W().fresh.length, W().open.length, W().done.length], [4, 2, 3, 1]);
  assert.deepEqual(W().all.map((w) => w.st), ["new", "new", "look", "found"], "還沒有結果的在前面（新的先），回過的在後面");
  assert.equal(todo().n, 2); assert.deepEqual(todo().go, ["wishes"]); assert.equal(todo().text, "客人想要：史努比 皇冠系列 毛絨掛件、短版針織外套", "只寫想要什麼，不把一整段切一半");
  for (const w of W().all) {
    assert.match(w.id, /^W[A-Z2-9]{7}$/); assert.equal(typeof w.name, "string"); assert.ok(w.qty >= 1 && w.when, "每一筆都有大概幾個、什麼時候訂");
    assert.deepEqual(Object.keys(w).filter((k) => !["id", "uid", "name", "at", "zone", "from", "text", "link", "qty", "when", "pic", "img", "st", "reply", "rat", "pid"].includes(k)), []);
    assert.doesNotMatch(JSON.stringify(w), SIMPLIFIED);
  }
  assert.equal(O.wishPic(W().all[0]), W().all[0].img); assert.equal(O.wishPic(W().all[1]), ""); assert.equal(O.wishPic(null), "");

  // 上架了：會通知客人；從「還沒有結果」搬到「回過的」最前面
  const a = W().fresh[0], seen = { ...a };
  const r = await did(O.replyWish(a, { st: "listed", reply: "上架了", pid: "p029" }));
  assert.equal(r.told, true); assert.equal(r.wish.st, "listed");
  assert.equal(W().done[0].id, a.id); assert.equal(W().done[0].pid, "p029"); assert.equal(todo().n, 1);
  // 拿舊的畫面再回一次：不做，說剛剛有變動，清單換成最新的
  await assert.rejects(O.replyWish(seen, { st: "none", reply: "", pid: "" }), (e) => e.known && e.stale && /剛剛有變動/.test(e.message));
  assert.equal(W().done[0].st, "listed");
  // 在找了：不通知；還留在「還沒有結果」，但不再算新的
  const b = W().fresh[0], r2 = await did(O.replyWish(b, { st: "look", reply: "", pid: "" }));
  assert.equal(r2.told, false); assert.equal(todo(), undefined); assert.equal(W().open.length, 2); assert.equal(W().fresh.length, 0);
  // 找不到：商品代號會清掉
  const c = W().done[0], r3 = await did(O.replyWish(c, { st: "none", reply: "這次沒有", pid: "p029" }));
  assert.equal(r3.wish.pid, ""); assert.equal(W().done[0].reply, "這次沒有");
  // 客人已經拿掉的
  await assert.rejects(O.replyWish({ ...c, id: "WZZZZZZZ" }, { st: "none", reply: "", pid: "" }), (e) => e.known && e.stale);
  await fresh();
  assert.equal(todo().n, 2, "重設之後回到一開始");
});

test("剛回完許願馬上重新整理，伺服器給的還是舊的：畫面上還是剛剛回的那樣（一分半內），不會又變成「還沒回」再回一次", async () => {
  await fresh();
  const old = JSON.parse(JSON.stringify(D())), a = O.wishesOf(D()).fresh[0], at = (d) => d.wishes.find((w) => w.id === a.id && w.uid === a.uid);
  assert.equal(at(O.settle(old)).st, "new", "還沒回：照伺服器給的");
  const { wish } = await did(O.replyWish(a, { st: "listed", reply: "上架了", pid: "p029" }));
  assert.deepEqual([at(O.settle(old)).st, at(O.settle(old)).reply, at(O.settle(old)).pid, at(O.settle(old)).rat], ["listed", "上架了", "p029", wish.rat]);
  assert.deepEqual(O.settle(old).wishes.filter((w) => w.id !== a.id), old.wishes.filter((w) => w.id !== a.id), "別的不動");
  // 伺服器給的比較新（別的地方後來又回了一次）：照伺服器的
  const newer = JSON.parse(JSON.stringify(old)); Object.assign(at(newer), { st: "none", reply: "沒貨了", rat: wish.rat + 1000 }); assert.equal(at(O.settle(newer)).reply, "沒貨了");
  // 沒有許願那一格的資料（舊版伺服器）不會出錯；過了一分半就照伺服器的
  const { wishes, ...bare } = old; assert.ok(!("wishes" in O.settle(bare))); assert.ok(wishes.length);
  assert.equal(at(O.settle(old, Date.now() + 91e3)).st, "new");
  await fresh();
});

test("後台的許願頁真的有接上：路線、首頁的按鈕、正式的網址", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  assert.match(read("js/main-desk.js"), /wishes: \(\) => import\("\.\/console\/office-wish\.js"\)/);
  assert.match(read("js/console/officesay.js"), /wish: "去看許願"/);
  assert.equal(restOf(D())[0][0], "wishes", "首頁最下面有一列去許願");
  assert.match(read("js/console/office.js"), /restOf\(d\)\.map\(\(\[route, \.\.\.x\]\) => html`<button class="list-row" type="button" @click=\$\{\(\) => nav\.push\(route\)\}>/);
  const live = read("js/live/office.js");
  assert.match(live, /push\("\/admin\/api\/wish", body\)/); assert.match(live, /\/admin\/api\/wishpic\?t=/);
  const page = read("js/console/office-wish.js");
  const w = O.wishesOf(D()).all[0];
  assert.equal(wishRow(w).plan, planText(w), "每一筆都寫大概幾個、什麼時候訂"); assert.match(page, /<b class="t-name">\$\{x\.plan\}<\/b>/);
  assert.match(page, /fixLink\(w\.link\)/, "客人給的連結再檢查一次才放上去");
  assert.match(page, /rel="noopener noreferrer"/);
  assert.doesNotMatch(read("js/main-shop.js"), /office-wish/, "客人的 app 不會帶到後台的頁");
});

test("回完客人的許願，就算接下來拿不到新資料：畫面上那一個也馬上變成回好的樣子（不用等重新整理）", async () => {
  await fresh();
  const a = O.wishesOf(D()).fresh[0], log = [], off = O.office.subscribe((s) => { log.push([s.busy, s.data?.wishes.find((w) => w.id === a.id)?.st]); });
  try { await did(O.replyWish(a, { st: "found", reply: "有貨", pid: "" })); } finally { off(); }
  assert.deepEqual(log[0], [false, "found"], "還沒開始重新拿資料，就已經是回好的樣子");
  await fresh();
});
