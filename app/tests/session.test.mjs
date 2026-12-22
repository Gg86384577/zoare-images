// 客人的狀態：購物車、下單、回報匯款、湊單進度、會員方案
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, DAY, PICKUP, ready } from "./helpers.mjs";
import { getItem, listItems, clearance } from "../js/data/catalog.js";
import * as S from "../js/data/session.js";

await ready();
const reg = listItems({ line: "jp" }).filter((i) => !i.clr);
const a = reg.find((i) => i.unit === 3 && i.pool && i.v < i.g);
const b = reg.find((i) => i.unit === 3 && i.pool && i.pool !== a.pool);
beforeEach(() => S.resetSession());

test("一開始：一般會員、購物車是空的、在批發", () => {
  const s = S.session.get();
  assert.equal(s.user.tier, "gen");
  assert.equal(s.line, "jp");
  assert.deepEqual(s.cart, []);
  assert.equal(S.cartCount(), 0);
});

test("加入購物車會自動湊成訂購單位；同一個商品再加會累加", () => {
  assert.equal(S.cartAdd(a.id, 1), 3);
  assert.equal(S.cartAdd(a.id, 3), 6);
  assert.equal(S.cartQty(a.id), 6);
  assert.equal(S.cartSet(a.id, 4), 6);
  assert.equal(S.cartSet(a.id, 0), 0);
  assert.equal(S.cartCount(), 0);
  assert.equal(S.cartAdd("沒有這個商品", 1), 0);
});

test("少量叫貨和一般叫貨是購物車裡不同的兩列", () => {
  const sm = reg.find((i) => i.small);
  S.cartAdd(sm.id, sm.unit);
  S.cartAdd(sm.id, sm.small.unit, { small: true });
  const lines = S.cartLines("jp");
  assert.equal(lines.length, 2);
  assert.equal(lines.find((l) => l.small).price, sm.small.g);
  assert.equal(lines.find((l) => !l.small).price, sm.g);
  S.cartRemove(sm.id, { small: true });
  assert.equal(S.cartLines("jp").length, 1);
});

test("三條線的購物車分開算、分開結", () => {
  const w = listItems({ line: "women" }).find((i) => !i.quote);
  const d = getItem("d01");
  S.cartAdd(a.id, 3);
  S.cartAdd(w.id, 1, { variant: "黑・F" });
  S.cartAdd(w.id, 1, { variant: "米・F" });
  S.cartAdd(d.id, 1, { variant: d.dg.variants[0].id });
  assert.equal(S.cartCount("jp"), 1);
  assert.equal(S.cartCount("women"), 2);
  assert.equal(S.cartCount("daigou"), 1);
  assert.equal(S.cartStyleQty(w.id), 2);
  assert.equal(S.checkCart("women", NOW).ok, true);
  assert.equal(S.checkCart("daigou", NOW).total, 2437);
  S.cartClear("women");
  assert.equal(S.cartCount("women"), 0);
  assert.equal(S.cartCount(), 2);
});

test("私訊報價的女裝、自己買的代購限購：加不進去或被限制", () => {
  const q = listItems({ line: "women" }).find((i) => i.quote);
  assert.equal(S.cartAdd(q.id, 2), 0);
  const self = getItem("d02");
  assert.equal(S.cartAdd(self.id, 5, { variant: self.dg.variants[0].id }), 1, "每款限購 1 個");
  assert.equal(S.cartLines("daigou")[0].mode, "self");
  assert.equal(S.cartLines("daigou")[0].price, 71);
});

test("沒達門檻不能下單，錯誤訊息就是要給客人看的話", () => {
  S.cartAdd(a.id, 3);
  assert.throws(() => S.placeOrder({ line: "jp", pickup: PICKUP }, NOW), /一般會員混搭要滿 21 件，還差 18 件/);
  assert.throws(() => S.placeOrder({ line: "women", pickup: PICKUP }, NOW), /購物車是空的/);
  S.setTier("vip", NOW);
  assert.throws(() => S.placeOrder({ line: "jp", pickup: { name: "", phone: "", store: "" } }, NOW), /請填寫收件人、電話與 7-11 取貨門市/);
  assert.equal(S.listOrders().length, 0);
});

test("下單 → 回報後五碼 → 對帳成功 → 開始湊單 → 湊滿叫貨", () => {
  S.setTier("vip", NOW);
  S.cartAdd(a.id, 3);
  S.cartAdd(b.id, 3);
  const o = S.placeOrder({ line: "jp", pay: "bank", pickup: PICKUP }, NOW);
  assert.match(o.id, /^ZO261222[0-9a-z]{4}$/i);
  assert.equal(o.status, "待付款");
  assert.equal(o.total, a.v * 3 + b.v * 3);
  assert.equal(o.groups.length, 2);
  assert.ok(o.groups.every((g) => g.state === "wait"));
  assert.equal(S.cartCount("jp"), 0, "下單後購物車清掉這張單的商品");
  assert.deepEqual(S.session.get().pickup, PICKUP, "記住取貨門市，下次不用再填");

  assert.throws(() => S.reportPayment(o.id, "12"), /5 個數字/);
  assert.equal(S.reportPayment(o.id, "1 2 3 4 5", NOW + 1000).status, "已回報匯款");
  assert.equal(S.getOrder(o.id).paid5, "12345");
  S.demoTick(NOW + 2000);
  assert.equal(S.getOrder(o.id).status, "已回報匯款", "還沒到對帳時間");
  S.demoTick(NOW + 7000);
  assert.equal(S.getOrder(o.id).status, "已付款");
  assert.ok(S.getOrder(o.id).groups.every((g) => g.state === "pool"));

  const before = S.poolNow(a.pool).pct;
  S.demoTick(NOW + 11000);
  assert.ok(S.poolNow(a.pool).pct > before, "付款後這組的進度往前");
  for (let i = 0; i < 80; i++) S.demoTick(NOW + 15000 + i * 3500);
  const done = S.getOrder(o.id);
  assert.equal(done.status, "已叫貨");
  assert.ok(done.groups.every((g) => g.state === "po" && g.pct === 100));
  assert.equal(S.poolNow(a.pool).state, "ordered");
});

test("還沒付款可以自己取消；付了就不行", () => {
  S.setTier("vip", NOW);
  S.cartAdd(a.id, 3);
  const o1 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.cancelOrder(o1.id, NOW).status, "已取消");
  S.cartAdd(a.id, 3);
  const o2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.confirmPaid(o2.id, NOW);
  assert.equal(S.cancelOrder(o2.id, NOW).status, "已付款");
});

test("非會員把 VIP 方案放進購物車：這張單用 VIP 價，送出後升級並拿到購物金", () => {
  S.setTier("none", NOW);
  S.cartAdd(a.id, 3);
  assert.equal(S.checkCart("jp", NOW).ok, false);
  S.joinPlan("vip");
  assert.equal(S.planInCart("vip"), true);
  assert.equal(S.tierNow(), "vip");
  const c = S.checkCart("jp", NOW);
  assert.equal(c.ok, true);
  assert.equal(c.total, a.v * 3 + 1000);
  S.joinPlan("gen");
  assert.equal(S.planInCart("vip"), false, "會員等級的方案一次只留一個");
  S.joinPlan("vip");
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(o.tier, "vip");
  const u = S.session.get().user;
  assert.equal(u.tier, "vip");
  assert.equal(u.credit.length, 5);
  assert.ok(u.credit.every((x) => x.amt === 200 && x.min === 3000 && x.exp === NOW + 30 * DAY));
  assert.deepEqual(u.coupons, { dom: 10, intl: 10 });
  assert.equal(S.hasPack(NOW), true, "VIP 免費拿開團素材包");
});

test("購物金：滿 NT$3,000 才能用，一張單用一張", () => {
  S.setTier("vip", NOW);
  assert.equal(S.creditsUsable(2999, NOW).length, 0);
  assert.equal(S.creditsUsable(3000, NOW).length, 5);
  const n = Math.ceil(3000 / (a.v * 3)) * 3;
  S.cartAdd(a.id, n);
  const credit = S.creditsUsable(a.v * n, NOW)[0];
  const o = S.placeOrder({ line: "jp", pickup: PICKUP, creditId: credit.id }, NOW);
  assert.equal(o.discount, 200);
  assert.equal(o.total, a.v * n - 200);
  assert.equal(S.creditsUsable(99999, NOW).length, 4);
  assert.equal(S.creditsUsable(99999, NOW + 31 * DAY).length, 0, "過期就不能用");
});

test("開團素材包：買了才有", () => {
  assert.equal(S.hasPack(NOW), false);
  S.joinPlan("pack-week");
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(o.total, 149);
  assert.equal(S.hasPack(NOW + 6 * DAY), true);
  assert.equal(S.hasPack(NOW + 8 * DAY), false);
});

test("跳樓大拍賣不能買超過剩下的數量", () => {
  const c = clearance().find((i) => i.left < 20);
  assert.ok(S.cartAdd(c.id, 999) <= c.left);
});

test("示範訂單：六張、狀態各不同、單號開頭對；打開後不會自己跑完", () => {
  assert.equal(S.seedSession(NOW), true);
  assert.equal(S.seedSession(NOW), false, "不會重複塞");
  const orders = S.listOrders();
  assert.equal(orders.length, 6);
  assert.deepEqual(orders.map((o) => o.status).sort(), ["已付款", "已付款", "已出貨", "已到貨", "已叫貨", "待付款"].sort());
  for (const o of orders) {
    assert.match(o.id, { jp: /^ZO\d{6}/, women: /^ZW\d{6}/, daigou: /^ZD\d{6}/ }[o.line]);
    assert.equal(o.total, o.lines.reduce((n, l) => n + l.sub, 0));
    assert.ok(!/\d{4}-?\d{3}-?\d{3}/.test(o.pickup.phone.replace(/0/g, "")), "電話是示範用的假號碼");
  }
  const pooling = orders.find((o) => o.status === "已付款" && o.line === "jp");
  const before = JSON.stringify(pooling.groups);
  for (let i = 0; i < 30; i++) S.demoTick(NOW + i * 3500);
  assert.equal(JSON.stringify(S.getOrder(pooling.id).groups), before);
  assert.equal(S.listOrders({ status: "待付款" }).length, 1);
  const arrived = orders.find((o) => o.status === "已到貨");
  assert.ok(arrived.groups.some((g) => g.state === "arr") && arrived.groups.some((g) => g.state === "po"), "部分到貨：可以選先寄或等齊");
  S.chooseShip(arrived.id, "first");
  assert.equal(S.getOrder(arrived.id).ship, "first");
  for (const g of orders.flatMap((o) => o.groups)) assert.ok(S.groupText(g).length > 0);
});
