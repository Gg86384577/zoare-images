// 規則：價格、訂購單位、門檻、徽章與交期、運費、代購費用、訂單進度（都照現有商城）
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, FORBIDDEN, ready } from "./helpers.mjs";
import { getItem, getPool, listItems, clearance } from "../js/data/catalog.js";
import * as R from "../js/data/rules.js";

await ready();
const jp = listItems({ line: "jp" });
const reg = jp.filter((i) => !i.clr);
const check = (lines, tier) => R.cartCheck(lines, tier, { getPool, now: NOW });

test("會員等級與方案", () => {
  assert.equal(R.TIERS.none.name, "非會員");
  assert.equal(R.TIERS.gen.name, "一般會員");
  assert.equal(R.TIERS.vip.name, "VIP");
  assert.equal(R.TIERS.gen.fee, 100);
  assert.equal(R.TIERS.vip.fee, 1000);
  assert.deepEqual([R.NON_MIN, R.GEN_MIN_QTY, R.CLR_MIN, R.WOMEN_MIN], [3000, 21, 20, 2]);
  assert.equal(R.getPlan("pack-week").price, 149);
  assert.equal(R.getPlan("pack-month").price, 399);
  assert.equal(R.getPlan("vip").price, 1000);
});

test("價格：VIP 用 VIP 價，其他人用一般價；少量叫貨另外算；跳樓大拍賣大家同價", () => {
  const it = reg.find((i) => i.v < i.g);
  assert.equal(R.priceOf(it, "none"), it.g);
  assert.equal(R.priceOf(it, "gen"), it.g);
  assert.equal(R.priceOf(it, "vip"), it.v);
  assert.equal(R.vipSave(it), it.g - it.v);
  const sm = reg.find((i) => i.small);
  assert.equal(R.priceOf(sm, "gen", { small: true }), sm.small.g);
  assert.equal(R.priceOf(sm, "vip", { small: true }), sm.small.v);
  const c = clearance()[0];
  assert.equal(R.priceOf(c, "vip"), R.priceOf(c, "none"));
  assert.equal(R.vipSave(c), 0);
});

test("訂購單位：數量會往上湊成單位的倍數，不超過剩餘數量", () => {
  const it = reg.find((i) => i.unit === 3);
  assert.equal(R.unitOf(it), 3);
  assert.equal(R.snapQty(it, 1), 3);
  assert.equal(R.snapQty(it, 3), 3);
  assert.equal(R.snapQty(it, 4), 6);
  assert.equal(R.snapQty(it, 0), 3);
  const sm = reg.find((i) => i.small);
  assert.equal(R.unitOf(sm, { small: true }), sm.small.unit);
  const c = clearance().find((i) => i.left <= 10);
  assert.ok(R.snapQty(c, 999) <= c.left);
});

test("徽章只有現貨（帶出貨國）和預購；都不會寫成台灣現貨", () => {
  const seen = new Set();
  for (const it of listItems({})) {
    const b = R.badgeOf(it);
    assert.ok(["now", "pre"].includes(b.kind), it.id);
    assert.match(b.text, /^(日本|韓國|中國)(現貨|預購|代購)$/, it.id);
    assert.ok(!/台灣/.test(b.text), it.id);
    assert.ok(!/台灣(現貨|出貨|有貨|寄出)/.test(R.leadText(it)), it.id);
    if (it.stock === "now" && !it.clr && it.line !== "daigou") assert.match(R.stockNote(it), /不是台灣現貨/, it.id);
    if (it.clr) assert.match(R.leadText(it), /從(日本|韓國|中國)寄出/, it.id);
    seen.add(b.text);
  }
  assert.ok(seen.has("日本現貨") && seen.has("日本預購") && seen.has("韓國現貨") && seen.has("中國現貨"));
});

test("交期說法：日本要湊單的寫「廠商湊滿後約 2–3 週」；預購寫出貨時間", () => {
  const pooled = reg.find((i) => i.origin === "jp" && i.stock === "now" && i.pool);
  assert.match(R.leadText(pooled), /廠商湊滿後約 2–3 週/);
  const pre = reg.find((i) => i.stock === "pre");
  assert.ok(R.leadText(pre).includes(pre.shipText), R.leadText(pre));
  assert.match(R.leadText(pre), /從日本出貨/);
  for (const it of listItems({})) {
    assert.ok(R.leadText(it).length > 0, it.id);
    assert.ok(!FORBIDDEN.test(R.leadText(it) + R.stockNote(it)), it.id);
  }
});

test("湊單進度：只講百分比和大約目標", () => {
  const p = getPool(reg.find((i) => i.pool).pool);
  const v = R.poolView({ ...p, pct: 72 });
  assert.equal(v.pct, 72);
  assert.equal(v.target, "約 NT$30,000");
  assert.match(v.leftText, /還差.*NT\$8,400/);     // 30,000 × 28% ＝ 8,400，取到百位
  assert.match(v.leftText, /不是價格/);
  const full = R.poolView({ ...p, pct: 100 });
  assert.equal(full.leftText, "已湊滿");
  assert.match(full.text, /已湊滿/);
  assert.match(R.poolView({ ...p, pct: 100, state: "ordered" }).text, /已向日本叫貨/);
  assert.ok(!FORBIDDEN.test(JSON.stringify(v) + JSON.stringify(full)));
});

test("門檻：非會員滿 NT$3,000", () => {
  const it = reg.find((i) => i.unit === 1 && i.g < 1000) || reg.find((i) => i.g * i.unit < 3000);
  const u = R.unitOf(it);
  const r = check([{ item: it, qty: u }], "none");
  assert.equal(r.ok, false);
  const gap = r.issues.find((i) => i.code === "amount");
  assert.equal(gap.need, 3000 - it.g * u);
  assert.match(gap.text, /非會員.*滿 NT\$3,000.*還差 NT\$/);
  const n = Math.ceil(3000 / (it.g * u)) * u;
  assert.equal(check([{ item: it, qty: n }], "none").ok, true);
});

test("門檻：一般會員混搭滿 21 件；VIP 沒有門檻", () => {
  const a = reg.find((i) => i.unit === 3);
  const b = reg.find((i) => i.unit === 3 && i.id !== a.id);
  const short = check([{ item: a, qty: 9 }, { item: b, qty: 9 }], "gen");
  assert.equal(short.ok, false);
  assert.equal(short.issues.find((i) => i.code === "qty").need, 3);
  assert.match(short.issues[0].text, /一般會員混搭要滿 21 件，還差 3 件/);
  assert.equal(check([{ item: a, qty: 12 }, { item: b, qty: 9 }], "gen").ok, true);
  const vip = check([{ item: a, qty: 3 }], "vip");
  assert.equal(vip.ok, true);
  assert.equal(vip.total, a.v * 3);
  assert.equal(vip.vipSaves, 0);
  assert.equal(short.vipSaves, (a.g - a.v) * 9 + (b.g - b.v) * 9);
});

test("數量不是訂購單位的倍數會被擋下來", () => {
  const a = reg.find((i) => i.unit === 3);
  const r = check([{ item: a, qty: 4 }], "vip");
  assert.equal(r.ok, false);
  assert.equal(r.issues[0].code, "unit");
});

test("跳樓大拍賣：專區要滿 20 件，而且不算進會員門檻", () => {
  const c = clearance().find((i) => i.left >= 40);
  const few = check([{ item: c, qty: R.snapQty(c, 10) }], "vip");
  assert.equal(few.ok, false);
  assert.equal(few.issues[0].code, "clr");
  const enough = check([{ item: c, qty: R.snapQty(c, 20) }], "gen");
  assert.equal(enough.ok, true, "只買跳樓大拍賣滿 20 件就能下單，不用再湊 21 件");
  const a = reg.find((i) => i.unit === 3);
  const mixed = check([{ item: c, qty: R.snapQty(c, 20) }, { item: a, qty: 3 }], "gen");
  assert.equal(mixed.issues.find((i) => i.code === "qty").need, 18, "跳樓大拍賣的件數不能拿來湊 21 件");
});

test("購物車裡放了 VIP 方案，這張單就用 VIP 算；方案的錢不算進門檻", () => {
  const a = reg.find((i) => i.unit === 3 && i.v < i.g);
  const r = check([{ item: a, qty: 3 }, { plan: R.getPlan("vip"), qty: 1 }], "none");
  assert.equal(r.tier, "vip");
  assert.equal(r.ok, true);
  assert.equal(r.goods, a.v * 3);
  assert.equal(r.total, a.v * 3 + 1000);
  const onlyPlan = check([{ plan: R.getPlan("gen"), qty: 1 }], "none");
  assert.equal(onlyPlan.ok, true);
  assert.equal(onlyPlan.total, 100);
});

test("購物車照湊單組分組", () => {
  const a = reg.find((i) => i.pool);
  const b = reg.find((i) => i.pool && i.pool !== a.pool);
  const d = reg.find((i) => !i.pool);
  const r = check([{ item: a, qty: R.unitOf(a) }, { item: b, qty: R.unitOf(b) }, { item: d, qty: R.unitOf(d) }], "vip");
  const kinds = r.groups.map((g) => g.kind).sort();
  assert.deepEqual(kinds, ["direct", "pool", "pool"]);
  assert.ok(r.groups.filter((g) => g.kind === "pool").every((g) => /^湊單組 [A-Z]\d$/.test(g.label)));
  assert.equal(r.groups.reduce((n, g) => n + g.sub, 0), r.total);
});

test("女裝：每款 2 件起（可以混色）；私訊報價的不能下單", () => {
  const w = listItems({ line: "women" }).find((i) => !i.quote);
  const one = check([{ item: w, qty: 1, variant: "黑・F" }], "gen");
  assert.equal(one.issues[0].code, "wmin");
  const two = check([{ item: w, qty: 1, variant: "黑・F" }, { item: w, qty: 1, variant: "米・F" }], "gen");
  assert.equal(two.ok, true, "同一款不同顏色加起來滿 2 件就可以");
  const q = listItems({ line: "women" }).find((i) => i.quote);
  assert.equal(check([{ item: q, qty: 2 }], "vip").issues[0].code, "quote");
});

test("運費：國內 NT$38；國際每公斤 NT$300、最少 1 公斤、未滿 5 公斤每公斤多 NT$100", () => {
  assert.equal(R.shipFee({ kind: "dom" }), 38);
  assert.equal(R.shipFee({ kind: "intl", kg: 0.3 }), 400);
  assert.equal(R.shipFee({ kind: "intl", kg: 1 }), 400);
  assert.equal(R.shipFee({ kind: "intl", kg: 4 }), 1600);
  assert.equal(R.shipFee({ kind: "intl", kg: 5 }), 1500);
  assert.equal(R.shipFee({ kind: "intl", kg: 5.2 }), 1800);
});

test("代購：幫我買付商品款；自己買只付代購費；限購、開放時間", () => {
  const buy = getItem("d01");
  assert.equal(R.dgCost(buy, buy.dg.variants[0].id, "buy", 1).total, 2437);       // ₩75,900 照現有公式換算
  assert.equal(R.dgCost(buy, buy.dg.variants[0].id, "buy", 2).goods, 4874);
  const self = getItem("d02");
  assert.equal(self.dg.mode, "self");
  const c = R.dgCost(self, self.dg.variants[0].id, "self", 1);
  assert.equal(c.total, 71);                                                       // ¥2,200 的代購費
  assert.equal(c.goods, 0);
  assert.ok(c.official > 0 && /秤重/.test(c.later));
  assert.equal(R.dgCost(getItem("d03"), "v1", "buy", 1).total, 460);               // ¥1,848
  assert.equal(R.dgState(self, NOW), "open");
  assert.equal(R.dgState(self, self.dg.closeAt + 1), "closed");
  const soon = getItem("d04");
  assert.equal(R.dgState(soon, NOW), "soon");
  assert.equal(R.dgState(soon, soon.dg.openAt + 1), "open");
  const over = check([{ item: self, qty: 2, variant: self.dg.variants[0].id, mode: "self" }], "gen");
  assert.equal(over.issues[0].code, "limit");
  assert.equal(check([{ item: soon, qty: 1, variant: soon.dg.variants[0].id }], "gen").issues[0].code, "closed");
});

test("訂單進度：每一步都有白話說明，走到哪一步很清楚", () => {
  assert.deepEqual(R.STATUS, ["待付款", "已回報匯款", "已付款", "已叫貨", "已到貨", "已出貨"]);
  for (const line of ["jp", "women", "daigou"]) {
    const steps = R.orderSteps(line);
    assert.ok(steps.length >= 4);
    assert.ok(steps.every((s) => s.label && s.note && !FORBIDDEN.test(s.label + s.note)), line);
  }
  const order = { line: "jp", status: "已付款", times: { 待付款: NOW - 3 * HOUR, 已回報匯款: NOW - 2 * HOUR, 已付款: NOW - HOUR } };
  const p = R.orderProgress(order);
  assert.equal(p.filter((s) => s.state === "now").length, 1);
  assert.ok(p.findIndex((s) => s.state === "todo") > p.findIndex((s) => s.state === "now"));
  assert.ok(R.nextAction({ ...order, status: "待付款" }));
});

test("代購照買法說清楚：幫我買、我自己買、兩種都有", () => {
  assert.equal(R.daigouText([{ mode: "buy" }, {}]).all, "buy");
  assert.match(R.daigouText([{ mode: "buy" }]).title, /我們幫你買/);
  const self = R.daigouText([{ mode: "self" }]);
  assert.equal(self.all, "self");
  assert.match(self.title, /你自己在官網買/);
  assert.doesNotMatch(self.title + self.text, /我們幫你買|買到後寄回/);
  const mixed = R.daigouText([{ mode: "self" }, { mode: "buy" }]);
  assert.equal(mixed.all, "mixed");
  assert.match(mixed.text, /幫你買的.*你自己買的/);
  for (const t of [self, mixed, R.daigouText([])]) { assert.match(t.text, /秤重後再補運費/); assert.doesNotMatch(t.title + t.text, FORBIDDEN); }
});
