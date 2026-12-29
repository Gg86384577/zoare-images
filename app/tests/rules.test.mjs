// 規則：價格、訂購單位、門檻、徽章與交期、運費、代購費用、訂單進度（都照現有商城）
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, DAY, FORBIDDEN, ready } from "./helpers.mjs";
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

test("門檻：一般會員混搭滿 21 件；VIP 不用湊總件數", () => {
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

test("VIP 的說法跟 LINE 一樣：不用湊總件數，但每一款還是照它一次要買幾個；不能寫成一件也能下單", () => {
  assert.match(R.vipRule(3), /不用湊總件數.*3 個起/); assert.match(R.vipRule(1), /不用湊總件數.*1 個/);
  assert.equal(check([{ item: reg.find((i) => i.unit === 3), qty: 1 }], "vip").ok, false, "一次要買 3 個的，VIP 也不能只買 1 個");
  for (const t of [R.TIERS.vip.rule, ...R.TIERS.vip.perks, ...R.PLANS.map((p) => p.text)]) assert.ok(!/沒有門檻|1 件也能/.test(t), t);
  assert.ok(R.TIERS.vip.perks.some((t) => /購物金.*單筆滿 NT\$3,000 用一張/.test(t)), "購物金一筆只能用一張，不能讓人以為可以一次折 NT$1,000");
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

/* ---------- 邏輯檢查後補的：訂單的說法照內容、結單、限購、剩餘數量 ---------- */

const TIMES = { 待付款: NOW - 3 * HOUR, 已回報匯款: NOW - 2 * HOUR, 已付款: NOW - HOUR };
const says = (o) => R.nextAction(o) + R.orderProgress(o).map((x) => x.label + x.note).join("");

test("會員好處的文字不寫死便宜多少錢", () => {
  for (const t of Object.values(R.TIERS)) for (const p of t.perks) assert.doesNotMatch(p, /NT\$\s*30|便宜約/, p);
  assert.match(R.TIERS.vip.perks[0], /VIP 價/);
});

test("訂單是哪一種看內容：只買方案、要湊單、不用湊單、女裝、代購", () => {
  assert.equal(R.orderKind({ line: "jp", lines: [{ plan: "vip" }], groups: [] }).kind, "plan");
  assert.equal(R.orderKind({ line: "jp", lines: [{ plan: "vip" }], groups: [] }).what, "會員");
  assert.equal(R.orderKind({ line: "jp", lines: [{ plan: "pack-week" }], groups: [] }).what, "素材包");
  assert.equal(R.orderKind({ line: "jp", lines: [{ id: "p001" }], groups: [{ pool: "g01", state: "wait" }] }).kind, "pool");
  assert.equal(R.orderKind({ line: "jp", lines: [{ id: "p001" }, { id: "p063" }], groups: [{ pool: "g01", state: "po" }, { pool: "direct-kr", state: "direct" }] }).kind, "pool", "有一組要湊單就照湊單說");
  const kr = R.orderKind({ line: "jp", lines: [{ id: "p063" }], groups: [{ pool: "direct-kr", state: "direct", origin: "kr" }] });
  assert.equal(kr.kind, "direct");
  assert.equal(kr.from, "韓國");
  assert.equal(R.orderKind({ line: "jp", lines: [{ id: "p063" }], groups: [{ pool: "direct-kr", state: "direct" }] }).from, "韓國", "舊訂單沒記國家，照代號看");
  assert.equal(R.orderKind({ line: "jp", lines: [{ id: "p070" }], groups: [{ pool: "clr", state: "direct" }] }).clrOnly, true);
  assert.equal(R.orderKind({ line: "women", lines: [{ id: "w01" }], groups: [{ pool: "women", state: "direct" }] }).kind, "women");
  assert.equal(R.orderKind({ line: "daigou", lines: [{ id: "d01", mode: "self" }], groups: [] }).buy, "self");
  assert.equal(R.orderKind({ line: "jp", lines: [{ id: "p001" }] }).kind, "pool", "沒有分組資料的舊單當成要湊單");
});

test("不用湊單的批發單：不講湊單、不講向日本叫貨，講從哪一國寄和大約多久", () => {
  const o = { line: "jp", lines: [{ id: "p063", qty: 2 }], groups: [{ pool: "direct-kr", label: "韓國現貨・不用湊單", state: "direct", origin: "kr" }], times: TIMES };
  for (const status of R.STATUS) {
    const t = says({ ...o, status });
    assert.doesNotMatch(t, /(?<!不用)湊單|湊滿|向日本叫貨|2–3 週/, `${status}：${t}`);
    assert.doesNotMatch(t, FORBIDDEN);
  }
  assert.equal(R.nextAction({ ...o, status: "已付款" }), "已確認收款，正在安排從韓國出貨");
  // 這一站在訂單頁叫「備貨中」，清單上那一行也講備貨中（不能一邊說備貨、一邊說已寄出）
  assert.equal(R.nextAction({ ...o, status: "已叫貨" }), "備貨中，從韓國寄來台灣約 1–2 週");
  assert.equal(R.orderSteps(o)[3].label, "備貨中");
  assert.match(R.orderSteps(o).map((x) => x.note).join(), /從韓國出貨/);
  assert.match(R.orderSteps(o).map((x) => x.note).join(), /1–2 週/);
  assert.equal(R.orderSteps(o).length, 6);
  // 跳樓大拍賣（日本現貨）：也不講湊單
  const clr = { line: "jp", lines: [{ id: "p070", qty: 20 }], groups: [{ pool: "clr", label: "跳樓大拍賣", state: "direct", origin: "jp" }], times: TIMES };
  for (const status of R.STATUS) assert.doesNotMatch(says({ ...clr, status }), /(?<!不用)湊單|湊滿|向日本叫貨|2–3 週/, status);
  assert.equal(R.nextAction({ ...clr, status: "已付款" }), "已確認收款，正在安排從日本出貨");
  // 要湊單的維持原本的說法
  const pool = { line: "jp", lines: [{ id: "p001", qty: 3 }], groups: [{ pool: "g01", state: "wait" }], times: TIMES };
  assert.match(says({ ...pool, status: "已付款" }), /湊單/);
  assert.match(R.orderSteps(pool).map((x) => x.note).join(), /2–3 週/);
  assert.deepEqual(R.orderSteps("jp").slice(0, 4), R.orderSteps(pool).slice(0, 4), "只給哪條線＝一般要湊單的流程");
  assert.match(R.orderSteps({ ...pool, groups: [{ pool: "g01", state: "wait" }, { pool: "g02", state: "wait" }] })[4].note, /先寄.*到齊/, "兩組以上才提先寄還是等齊");
  assert.doesNotMatch(R.orderSteps(pool)[4].note, /先寄|到齊/, "只有一組不用選");
});

test("不用湊單的預購：付款後說什麼時候出貨", () => {
  const o = { line: "jp", lines: [{ id: "p019", qty: 18 }], groups: [{ pool: "direct-kr-pre", label: "韓國預購・1 月下旬從韓國出貨", state: "direct", origin: "kr", ship: "1 月下旬" }], times: TIMES };
  assert.equal(R.nextAction({ ...o, status: "已付款" }), "已確認收款，1 月下旬從韓國出貨");
  assert.match(R.orderSteps(o).map((x) => x.note).join(), /預購，1 月下旬從韓國出貨/);
  const k = R.orderKind(o);
  assert.equal(k.ship, "1 月下旬");
  assert.equal(k.allPre, true);
  assert.doesNotMatch(says({ ...o, status: "已付款" }), /(?<!不用)湊單|湊滿|現貨/);
});

test("只買會員方案的單：不講湊單、叫貨、寄送，付款確認就是完成", () => {
  const o = { line: "jp", lines: [{ plan: "vip", name: "VIP", qty: 1 }], groups: [], times: TIMES };
  const steps = R.orderSteps(o);
  assert.equal(steps.length, 3);
  assert.equal(steps[2].label, "會員開通");
  for (const status of ["待付款", "已回報匯款", "已付款"]) assert.doesNotMatch(says({ ...o, status }), /湊單|湊滿|叫貨|到台灣|出貨|7-11|賣貨便/, status);
  assert.equal(R.nextAction({ ...o, status: "已付款" }), "已確認收款，會員已開通");
  assert.match(R.nextAction({ ...o, status: "待付款" }), /確認收款後會員就生效/);
  const p = R.orderProgress({ ...o, status: "已付款" });
  assert.equal(p.length, 3);
  assert.ok(p.every((x) => x.state !== "todo"), "沒有還沒走到的站");
  const pack = { ...o, lines: [{ plan: "pack-week", name: "開團素材包（一週）", qty: 1 }] };
  assert.equal(R.orderSteps(pack)[2].label, "素材包開通");
  assert.match(R.nextAction({ ...pack, status: "已付款" }), /素材包已開通/);
});

test("已到貨：只有「一部分到了」才問要先寄還是等齊；全部到了就說在包裝；代購說秤重補運費", () => {
  const base = { status: "已到貨", times: { ...TIMES, 已到貨: NOW } };
  const part = { ...base, line: "jp", lines: [{ id: "p001" }, { id: "p002" }], groups: [{ pool: "g01", state: "arr" }, { pool: "g02", state: "pool" }] };
  assert.equal(R.needsShipChoice(part), true);
  assert.equal(R.nextAction(part), "已到台灣，請選要先寄還是等到齊一起寄");
  assert.equal(R.nextAction({ ...part, ship: "together" }), "已到的先幫你留著，等其他到齊一起寄");
  assert.equal(R.nextAction({ ...part, ship: "first" }), "已到台灣，正在包裝");
  const all = { ...part, groups: [{ pool: "g01", state: "arr" }, { pool: "g02", state: "arr" }] };
  assert.equal(R.needsShipChoice(all), false);
  assert.equal(R.nextAction(all), "已到台灣，正在包裝");
  assert.equal(R.nextAction({ ...all, ship: "together" }), "已到台灣，正在包裝", "都到齊了就不用再等");
  const women = { ...base, line: "women", lines: [{ id: "w01" }], groups: [{ pool: "women", state: "arr" }] };
  assert.equal(R.nextAction(women), "已到台灣，正在包裝");
  assert.doesNotMatch(R.nextAction(women), /先寄|到齊/);
  const dg = { ...base, line: "daigou", lines: [{ id: "d01", mode: "buy" }], groups: [] };
  assert.equal(R.nextAction(dg), "已到台灣，秤重後通知你補運費");
  assert.doesNotMatch(R.nextAction(dg), /先寄|到齊/);
});

test("代購訂單照買法說：自己買的不說「幫你買」", () => {
  const o = { line: "daigou", groups: [], times: TIMES };
  assert.equal(R.nextAction({ ...o, status: "已付款", lines: [{ id: "d02", mode: "self" }] }), "已確認收款，換你到官網下單");
  assert.equal(R.nextAction({ ...o, status: "已付款", lines: [{ id: "d01", mode: "buy" }] }), "已確認收款，準備幫你買");
  assert.match(R.nextAction({ ...o, status: "已付款", lines: [{ id: "d01", mode: "buy" }, { id: "d02", mode: "self" }] }), /幫你買的.*自己買的/);
  assert.doesNotMatch(R.nextAction({ ...o, status: "已叫貨", lines: [{ id: "d02", mode: "self" }] }), /買到了/);
  for (const status of R.STATUS) assert.doesNotMatch(says({ ...o, status, lines: [{ id: "d01", mode: "buy" }] }), FORBIDDEN);
});

test("批發商品過了結單時間：下單檢查會擋", () => {
  const it = reg.filter((i) => i.deadline).sort((x, y) => x.deadline - y.deadline)[0];
  const lines = [{ id: it.id, item: it, qty: R.unitOf(it) }];
  assert.equal(R.cartCheck(lines, "vip", { getPool, now: it.deadline - 1 }).ok, true);
  const c = R.cartCheck(lines, "vip", { getPool, now: it.deadline });
  assert.equal(c.ok, false);
  assert.equal(c.issues[0].code, "closed");
  assert.equal(c.issues[0].text, `「${it.name}」已經結單，不能下單`);
});

test("代購限購：買過的數量算進去；有款式的商品一定要選款式", () => {
  const d = getItem("d02"), v = d.dg.variants[0];
  const line = [{ id: d.id, item: d, qty: 1, variant: v.id, mode: "self" }];
  assert.equal(R.cartCheck(line, "none", { now: NOW }).ok, true);
  const c = R.cartCheck(line, "none", { now: NOW, bought: (item, vid) => (vid === v.id ? 1 : 0) });
  assert.equal(c.ok, false);
  assert.equal(c.issues[0].code, "limit");
  assert.match(c.issues[0].text, /每人限 1 個，你已經買過 1 個/);
  const none = R.cartCheck([{ id: d.id, item: d, qty: 5, mode: "self" }], "none", { now: NOW });
  assert.equal(none.ok, false);
  assert.equal(none.issues[0].code, "variant");
  assert.match(none.issues[0].text, /要先選款式/);
  const t = getItem("d04"), open = t.dg.openAt + 1;
  const two = [{ id: t.id, item: t, qty: 15, variant: "v1", mode: "buy" }, { id: t.id, item: t, qty: 10, variant: "v2", mode: "buy" }];
  assert.equal(R.cartCheck(two, "none", { now: open }).ok, true);
  const over = R.cartCheck(two, "none", { now: open, bought: (item, vid) => (vid ? 0 : 10) });
  assert.equal(over.ok, false);
  assert.match(over.issues[0].text, /每人最多 30 個，你已經買過 10 個/);
});

test("跳樓大拍賣的剩餘數量可以由外面給（扣掉已經下單的）；賣完就說賣完", () => {
  const it = clearance().find((i) => i.left >= 40);
  const lines = [{ id: it.id, item: it, qty: 20 }];
  assert.equal(R.cartCheck(lines, "none", { getPool, now: NOW }).ok, true);
  const few = R.cartCheck(lines, "none", { getPool, now: NOW, leftOf: () => 12 });
  assert.equal(few.ok, false);
  assert.equal(few.issues[0].code, "stock");
  assert.equal(few.issues[0].left, 12);
  assert.match(few.issues[0].text, /只剩 12 個/);
  const gone = R.cartCheck(lines, "none", { getPool, now: NOW, leftOf: () => 0 });
  assert.match(gone.issues[0].text, /已經賣完了/);
  assert.equal(R.snapQty(it, 50, { left: 12 }), 12);
  assert.equal(R.snapQty(it, 50), 50);
});

test("購物車分組：不用湊單的現貨寫從哪一國；預購另外一組、寫什麼時候出貨", () => {
  const kr = reg.find((i) => !i.pool && i.origin === "kr" && i.stock === "now"), pre = reg.find((i) => !i.pool && i.stock === "pre");
  const c = R.cartCheck([{ id: kr.id, item: kr, qty: R.unitOf(kr) }, { id: pre.id, item: pre, qty: R.unitOf(pre) }], "vip", { getPool, now: NOW });
  assert.equal(c.groups.length, 2);
  const now = c.groups.find((g) => !g.pre), later = c.groups.find((g) => g.pre);
  assert.equal(now.label, "韓國現貨・不用湊單");
  assert.equal(now.origin, "kr");
  assert.equal(later.label, `韓國預購・${pre.shipText}從韓國出貨`);
  assert.equal(later.shipText, pre.shipText);
  assert.doesNotMatch(later.label, /現貨/);
  assert.doesNotMatch(now.label + later.label, FORBIDDEN);
});

test("取消、退款的進度：只寫走過的幾步和結果，不留還沒走到的站", () => {
  const o = { line: "jp", at: NOW - DAY, status: "已取消", times: { 待付款: NOW - DAY }, lines: [{ id: "x", qty: 1 }], groups: [{ pool: "A", state: "wait" }] };
  assert.deepEqual(R.orderProgress(o).map((s) => [s.label, s.state]), [["下單", "done"], ["已取消", "done"]]);
  const dg = { line: "daigou", at: NOW - DAY, status: "已取消", times: { 待付款: NOW - DAY, 已付款: NOW - HOUR }, lines: [{ id: "d", qty: 1, mode: "buy" }], groups: [] };
  assert.deepEqual(R.orderProgress({ ...dg, refund: "wait" }).map((s) => [s.label, s.state]), [["下單", "done"], ["確認收款", "done"], ["沒有買到", "done"], ["退款", "now"]]);
  assert.deepEqual(R.orderProgress({ ...dg, refund: "done" }).at(-1).label, "已退款");
  assert.match(R.nextAction({ ...dg, refund: "wait" }), /全額退給你/);
  assert.match(R.nextAction({ ...dg, refund: "done" }), /已經全額退款/);
});

test("補運費的金額：從老闆寫的那段話抓得出來；抓不準就讓客人自己填", () => {
  for (const [text, n] of [["2 公斤，國際 NT$800＋賣貨便 NT$38，共 NT$838", 838], ["運費 1,238 元", 1238], ["NT$338", 338], ["共 2 公斤 = 838", 838], ["ZD261223YQTR 運費 500", 500], ["12/25 到，2 公斤", 0], ["800 加 38", 0], ["", 0], ["運費 99999", 0]]) assert.equal(R.feeAmount(text), n, text);
});

test("只能自己買、只能幫買的代購，說法跟著走；老闆有寫規則就用老闆的", () => {
  assert.deepEqual(R.dgRules({ dg: { rules: ["老闆寫的"] } }), ["老闆寫的"]);
  assert.match(R.dgRules({ dg: { mode: "self" } }).join(), /只收代購費/);
  assert.match(R.dgRules({ dg: { mode: "buy" } }).join(), /沒買到，已付的全額退/);
  assert.equal(R.dgState({ quote: true, dg: {} }, NOW), "soon", "價格還沒公布，還不能買");
  const g = (state) => ({ pool: "direct-kr", state, origin: "kr" });
  assert.equal(R.isComing({ status: "已到貨", groups: [{ state: "arr" }] }, g("direct")), true);
  assert.equal(R.isComing({ status: "已到貨", groups: [g("direct")] }, g("direct")), false);
  assert.equal(R.isComing({ status: "已出貨", groups: [] }, g("direct")), false);
  assert.equal(R.isComing({ status: "已付款", groups: [] }, g("sh")), false);
});

test("只有批發分 VIP／非 VIP；代購價格大家一樣（老闆 12/24）", () => {
  const tiers = ["none", "gen", "vip"];
  // 代購：每一個商品、每一種買法，三種身分算出來一模一樣，旁邊也不會提示 VIP 省多少
  const dgs = listItems({ line: "daigou" });
  assert.ok(dgs.length >= 3);
  for (const it of dgs) {
    assert.equal(R.priceOf(it, "vip"), R.priceOf(it, "none"), `${it.id} 代購不能有 VIP 價`);
    assert.equal(R.vipSave(it), 0, `${it.id} 代購不提示 VIP 省多少`);
    if (it.quote || R.dgState(it, NOW) !== "open") continue;
    const mode = it.dg.mode === "self" ? "self" : "buy", variant = it.dg.variants?.[0]?.id;
    const sums = tiers.map((t) => { const c = check([{ item: it, qty: 1, variant, mode }], t); return [c.total, c.goods, c.ok, c.issues.length]; });
    assert.ok(sums[0][0] > 0 && sums[0][2] === true, `${it.id} 算得出金額、非會員也能下單（代購沒有門檻）`);
    assert.deepEqual(sums[1], sums[0], `${it.id} 一般會員和非會員一樣`);
    assert.deepEqual(sums[2], sums[0], `${it.id} VIP 和非會員一樣`);
  }
  // 批發：IP 和女裝都有 VIP 價（有標價的），而且真的比較便宜
  assert.ok(reg.some((it) => R.priceOf(it, "vip") < R.priceOf(it, "none")), "IP 批發有 VIP 價");
  assert.ok(listItems({ line: "women" }).some((it) => !it.quote && R.priceOf(it, "vip") < R.priceOf(it, "none")), "女裝批發有 VIP 價");
  // 寫給客人看的字：VIP 的好處要說是批發，而且說到代購同價
  assert.match(R.TIERS.vip.perks[0], /^批發用 VIP 價/);
  assert.match(R.TIERS.vip.perks[0], /代購.*同價/);
  assert.match(R.getPlan("vip").text, /^批發用 VIP 價/);
});

test("代購限購寫的是真的：每款都一樣才寫幾個；有的不限、或每款不一樣，不能拿最小的那個套在每一款", () => {
  const item = (limits, totalLimit) => ({ dg: { variants: limits.map((limit, i) => ({ id: String(i), name: "甲乙丙丁戊"[i], ...(limit ? { limit } : {}) })), ...(totalLimit ? { totalLimit } : {}) } });
  const both = (...a) => [R.dgLimitText(item(...a)), R.dgLimitRow(item(...a))];
  assert.deepEqual(both([0, 0]), ["", ""]);
  assert.deepEqual(both([2]), ["每人限 2 個", "每人限 2 個"]);
  assert.deepEqual(both([2, 2]), ["每人每款限 2 個", "每人每款限 2 個"]);
  assert.deepEqual(both([0, 2]), ["部分款式限購", "「乙」每人限 2 個，其他款式不限"]);
  assert.deepEqual(both([1, 2]), ["每款限購不同", "「甲」每人限 1 個、「乙」每人限 2 個"]);
  assert.deepEqual(both([1, 2, 3, 0]), ["部分款式限購", "每款不一樣，寫在款式下面"]);
  assert.deepEqual(both([0, 0, 0], 30), ["每人最多 30 個", "每人最多 30 個"]);
  assert.deepEqual(both([3, 3], 5), ["每人最多 5 個", "每人最多 5 個；每款限 3 個"]);
  assert.deepEqual(both([0, 2], 5), ["每人最多 5 個", "每人最多 5 個；「乙」每人限 2 個"]);
  assert.deepEqual([R.dgLimitText({}), R.dgLimitRow({})], ["", ""]);
});
