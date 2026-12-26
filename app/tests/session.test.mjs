// 客人的狀態：購物車、下單、回報匯款、湊單進度、會員方案
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, DAY, PICKUP, ready } from "./helpers.mjs";
import { getItem, listItems, clearance } from "../js/data/catalog.js";
import * as S from "../js/data/session.js";
import { fit } from "../js/core/store.js";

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

test("示範訂單：七張、狀態各不同、單號開頭對；打開後不會自己跑完", () => {
  assert.equal(S.seedSession(NOW), true);
  assert.equal(S.seedSession(NOW), false, "不會重複塞");
  const orders = S.listOrders();
  assert.equal(orders.length, 7);
  assert.deepEqual(orders.map((o) => o.status).sort(), ["已付款", "已付款", "已出貨", "已到貨", "已到貨", "已叫貨", "待付款"].sort());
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
  assert.ok(orders.find((o) => o.status === "已到貨" && o.line === "daigou").feeNote.includes("＝NT$438"), "代購那張：秤好了，等客人補運費");
  const arrived = orders.find((o) => o.status === "已到貨" && o.line === "jp");
  assert.ok(arrived.groups.some((g) => g.state === "arr") && arrived.groups.some((g) => g.state === "po"), "部分到貨：可以選先寄或等齊");
  S.chooseShip(arrived.id, "first");
  assert.equal(S.getOrder(arrived.id).ship, "first");
  for (const g of orders.flatMap((o) => o.groups)) assert.ok(S.groupText(g).length > 0);
});

/* ---------- 邏輯檢查後補的：會員到期、續約、方案互斥、購物金、限購、剩餘數量、結單 ---------- */

test("會員過期就回到非會員：價格、門檻、素材包、運費券都跟著變", () => {
  S.setTier("vip", NOW);                                   // 有效到 30 天後
  S.cartAdd(a.id, 3);
  assert.equal(S.liveTier(NOW + 29 * DAY), "vip");
  assert.equal(S.checkCart("jp", NOW + 29 * DAY).ok, true);
  const late = NOW + 60 * DAY;
  assert.equal(S.liveTier(late), "none");
  const c = S.checkCart("jp", late);
  assert.equal(c.tier, "none");
  assert.equal(c.ok, false);
  assert.equal(c.groups[0].lines[0].price, a.g, "過期後用一般價");
  assert.equal(S.cartLines("jp", late)[0].price, a.g);
  assert.equal(S.tierNow(late), "none");
  assert.equal(S.hasPack(late), false, "VIP 送的素材包也跟著到期");
  assert.deepEqual(S.couponsNow(late), { dom: 0, intl: 0 });
  assert.throws(() => S.placeOrder({ line: "jp", pickup: PICKUP }, late), /非會員整張訂單要滿 NT\$3,000/);
  S.resetSession();
  assert.equal(S.liveTier(late), "gen", "到期日是 0＝沒記到期日，照等級算");
});

test("VIP 還沒到期不能換成一般會員：放不進購物車，硬放也送不出去", () => {
  S.setTier("vip", NOW - 10 * DAY);                        // 還有 20 天
  const no = S.joinPlan("gen", NOW);
  assert.equal(no.ok, false);
  assert.match(no.why, /你的 VIP 還有 20 天，到期後再換成一般會員/);
  assert.equal(S.planInCart("gen"), false);
  assert.equal(S.canJoinPlan("vip", NOW).ok, true, "續約 VIP 可以");
  // 先放了一般會員，之後才變成 VIP（示範切換身分）：購物車檢查要擋下來
  S.setTier("none", NOW);
  assert.equal(S.joinPlan("gen", NOW).ok, true);
  S.setTier("vip", NOW);
  const c = S.checkCart("jp", NOW);
  assert.equal(c.ok, false);
  assert.equal(c.issues[0].code, "plan");
  assert.throws(() => S.placeOrder({ line: "jp", pickup: PICKUP }, NOW), /到期後再換成一般會員/);
  assert.equal(S.session.get().user.tier, "vip");
  // 過期之後就可以買一般會員了
  assert.equal(S.canJoinPlan("gen", NOW + 31 * DAY).ok, true);
});

test("續約是從原本的到期日往後加 30 天，運費券加上去；升級 VIP 從今天起算", () => {
  S.setTier("vip", NOW - 10 * DAY);                        // 還有 20 天
  const until = S.session.get().user.until;
  assert.equal(until, NOW + 20 * DAY);
  S.joinPlan("vip", NOW);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  let u = S.session.get().user;
  assert.equal(u.until, NOW + 50 * DAY, "20 天＋30 天");
  assert.deepEqual(u.coupons, { dom: 20, intl: 20 }, "剩下的＋這個月的");
  assert.equal(u.credit.length, 10, "新的一組購物金照發");
  assert.equal(S.hasPack(NOW + 49 * DAY), true, "素材包跟著 VIP 一起延長");
  // 一般會員續約
  S.resetSession();
  S.setTier("gen", NOW - 25 * DAY);                        // 還有 5 天
  S.joinPlan("gen", NOW);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  u = S.session.get().user;
  assert.equal(u.until, NOW + 35 * DAY);
  assert.deepEqual(u.coupons, { dom: 10, intl: 0 });
  // 一般會員升級 VIP：從今天起算 30 天、VIP 的張數
  S.joinPlan("vip", NOW);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  u = S.session.get().user;
  assert.equal(u.tier, "vip");
  assert.equal(u.until, NOW + 30 * DAY);
  assert.deepEqual(u.coupons, { dom: 10, intl: 10 });
  // 過期後再買同一個等級：重新起算，不是接在舊的到期日後面
  S.resetSession();
  S.setTier("gen", NOW - 40 * DAY);
  S.joinPlan("gen", NOW);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.session.get().user.until, NOW + 30 * DAY);
  assert.deepEqual(S.session.get().user.coupons, { dom: 5, intl: 0 });
});

test("VIP 已經包含素材包：兩個不會一起在購物車，結果不看誰先放", () => {
  const run = (ids) => {
    S.resetSession(); S.setTier("none", NOW);
    const res = ids.map((id) => S.joinPlan(id, NOW));
    const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
    return { res, total: o.total, pack: S.session.get().user.pack, lines: o.lines.map((l) => l.plan) };
  };
  const first = run(["pack-week", "vip"]);
  assert.deepEqual(first.lines, ["vip"], "放進 VIP，車裡的素材包自動拿掉");
  assert.equal(first.total, 1000);
  const second = run(["vip", "pack-week"]);
  assert.equal(second.res[1].ok, false);
  assert.match(second.res[1].why, /VIP 已經包含素材包，不用另外買/);
  assert.equal(second.total, 1000);
  assert.equal(first.pack, second.pack);
  assert.equal(first.pack, NOW + 30 * DAY);
  // 已經是 VIP：素材包放不進去
  S.resetSession(); S.setTier("vip", NOW);
  assert.equal(S.joinPlan("pack-month", NOW).ok, false);
  assert.equal(S.planInCart("pack-month"), false);
  // 一般會員＋素材包可以一起買，先後順序不影響
  const x = run(["gen", "pack-week"]), y = run(["pack-week", "gen"]);
  assert.equal(x.total, 249);
  assert.equal(x.pack, y.pack);
  assert.equal(x.pack, NOW + 7 * DAY);
});

test("會員方案只跟批發的單一起結：女裝的商品頁、購物車、訂單是同一個價", () => {
  S.setTier("none", NOW);
  const w = listItems({ line: "women" }).find((i) => !i.quote && i.v < i.g);
  S.joinPlan("vip", NOW);
  S.cartAdd(w.id, 1, { variant: "黑・F" });
  S.cartAdd(w.id, 1, { variant: "米・F" });
  assert.equal(S.tierNow(NOW), "vip", "批發那張單先用 VIP 算");
  assert.equal(S.liveTier(NOW), "none", "女裝商品頁用自己現在的等級");
  assert.deepEqual(S.cartLines("women", NOW).map((l) => l.price), [w.g, w.g]);
  const c = S.checkCart("women", NOW);
  assert.equal(c.tier, "none");
  assert.equal(c.total, w.g * 2);
  assert.equal(S.cartLines("women", NOW).reduce((n, l) => n + l.sub, 0), c.total);
  const o = S.placeOrder({ line: "women", pickup: PICKUP }, NOW);
  assert.equal(o.total, w.g * 2);
  assert.equal(S.planInCart("vip"), true, "方案還在批發的購物車");
  // 批發那張帶方案的單送出後，女裝就跟著用 VIP 價
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.cartAdd(w.id, 2, { variant: "黑・F" });
  assert.equal(S.cartLines("women", NOW)[0].price, w.v);
  assert.equal(S.checkCart("women", NOW).total, w.v * 2);
});

test("方案送的購物金：那張方案訂單確認收款後才能用", () => {
  S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const plan = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.session.get().user.credit.length, 5, "先發下來");
  assert.equal(S.creditsUsable(99999, NOW).length, 0, "還沒付款不能用");
  assert.equal(S.creditsWaiting(NOW).length, 5);
  const n = Math.ceil(3000 / (a.v * 3)) * 3;
  S.cartAdd(a.id, n);
  const waiting = S.session.get().user.credit[0];
  const o = S.placeOrder({ line: "jp", pickup: PICKUP, creditId: waiting.id }, NOW + 1000);
  assert.equal(o.discount, 0, "硬指定還不能用的購物金也不會折");
  assert.equal(o.total, a.v * n);
  S.reportPayment(plan.id, "12345", NOW + 2000);
  assert.equal(S.creditsUsable(99999, NOW + 2000).length, 0, "已回報、還沒對到帳也不行");
  S.confirmPaid(plan.id, NOW + 3000);
  assert.equal(S.creditsUsable(99999, NOW + 3000).length, 5);
  assert.equal(S.creditsWaiting(NOW + 3000).length, 0);
});

test("代購每人限購：以前訂單買過的也算", () => {
  const d = getItem("d02"), v = d.dg.variants[0];          // 每款限 1 個
  assert.equal(S.cartAdd(d.id, 1, { variant: v.id }), 1);
  const o1 = S.placeOrder({ line: "daigou", pickup: PICKUP }, NOW);
  assert.equal(S.dgBought(d, v.id), 1);
  assert.equal(S.dgLeft(d, v.id), 0);
  assert.equal(S.cartAdd(d.id, 1, { variant: v.id }), 0, "買過了，加不進去");
  assert.equal(S.cartCount("daigou"), 0);
  assert.equal(S.cartAdd(d.id, 1, { variant: d.dg.variants[1].id }), 1, "別款還可以");
  // 就算購物車裡有（舊資料），下單檢查也會擋
  S.session.set((s) => ({ ...s, cart: [{ id: d.id, qty: 1, variant: v.id, mode: "self" }] }));
  const c = S.checkCart("daigou", NOW);
  assert.equal(c.ok, false);
  assert.match(c.issues[0].text, /每人限 1 個，你已經買過 1 個/);
  assert.throws(() => S.placeOrder({ line: "daigou", pickup: PICKUP }, NOW), /你已經買過 1 個/);
  // 取消那張單，名額還回來
  S.cancelOrder(o1.id, NOW);
  assert.equal(S.dgLeft(d, v.id), 1);
  assert.equal(S.checkCart("daigou", NOW).ok, true);
  // 沒選款式不能加
  S.cartClear();
  assert.equal(S.cartAdd(d.id, 5), 0);
  assert.equal(S.cartCount("daigou"), 0);
});

test("代購「每人最多幾個」：買過的＋購物車裡各款加起來不能超過", () => {
  const d = getItem("d04"), T = d.dg.openAt + 1;           // 每人最多 30 個，開放後
  assert.equal(S.cartAdd(d.id, 10, { variant: "v1" }), 10);
  S.placeOrder({ line: "daigou", pickup: PICKUP }, T);
  assert.equal(S.dgLeft(d), 20);
  assert.equal(S.dgRoom(d, "v1"), 20);
  assert.equal(S.cartSet(d.id, 30, { variant: "v1" }), 20, "數量最多調到剩下的名額");
  assert.equal(S.dgRoom(d, "v2"), 0, "名額被 v1 用完了");
  assert.equal(S.cartAdd(d.id, 5, { variant: "v2" }), 0);
  S.cartSet(d.id, 15, { variant: "v1" });
  assert.equal(S.cartAdd(d.id, 9, { variant: "v2" }), 5);
  assert.equal(S.checkCart("daigou", T).ok, true);
  S.session.set((s) => ({ ...s, cart: s.cart.map((l) => (l.variant === "v2" ? { ...l, qty: 6 } : l)) }));
  const c = S.checkCart("daigou", T);
  assert.equal(c.ok, false);
  assert.match(c.issues[0].text, /每人最多 30 個，你已經買過 10 個/);
});

test("跳樓大拍賣：自己下過單的數量會從剩餘數量扣掉，賣完就不能再加", () => {
  const few = clearance().find((i) => i.left < 20), many = clearance().find((i) => i.left >= 40);
  assert.equal(S.leftNow(few), few.left);
  assert.equal(S.leftNow(a), null, "不是限量商品");
  assert.equal(S.cartAdd(few.id, 999), few.left);
  S.cartAdd(many.id, 20 - few.left);
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.leftNow(few), 0);
  assert.equal(S.leftNow(many), many.left - (20 - few.left));
  assert.equal(S.cartAdd(few.id, 1), 0, "賣完了，加不進去");
  assert.equal(S.cartCount("jp"), 0);
  // 就算購物車裡有（舊資料），下單檢查也會擋
  S.session.set((s) => ({ ...s, cart: [{ id: few.id, qty: 1 }, { id: many.id, qty: 19 }] }));
  const c = S.checkCart("jp", NOW);
  assert.equal(c.ok, false);
  assert.equal(c.issues[0].code, "stock");
  assert.match(c.issues[0].text, /已經賣完了/);
  assert.throws(() => S.placeOrder({ line: "jp", pickup: PICKUP }, NOW), /已經賣完了/);
  // 取消訂單，數量還回來
  S.cartClear();
  S.cancelOrder(o.id, NOW);
  assert.equal(S.leftNow(few), few.left);
  // 買一部分：下一次最多只能買剩下的
  S.cartAdd(few.id, 3); S.cartAdd(many.id, 17);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.cartAdd(few.id, 999), few.left - 3);
});

test("結單時間過了的批發商品不能下單", () => {
  S.setTier("vip", NOW);
  const it = listItems({ line: "jp" }).filter((i) => i.deadline).sort((x, y) => x.deadline - y.deadline)[0];
  S.cartAdd(it.id, it.unit);
  assert.equal(S.checkCart("jp", it.deadline - 1).ok, true, "結單前可以");
  const c = S.checkCart("jp", it.deadline);
  assert.equal(c.ok, false);
  assert.equal(c.issues[0].code, "closed");
  assert.match(c.issues[0].text, /已經結單，不能下單/);
  assert.throws(() => S.placeOrder({ line: "jp", pickup: PICKUP }, it.deadline + DAY), /已經結單，不能下單/);
  assert.equal(S.listOrders().length, 0);
});

test("不用湊單的預購自己一組，訂單上記著什麼時候出貨；現貨記著從哪一國寄", () => {
  S.setTier("vip", NOW);
  const pre = listItems({ line: "jp", stock: "pre" }).find((i) => !i.pool);
  const kr = listItems({ line: "jp", origin: "kr", stock: "now" }).find((i) => !i.pool);
  S.cartAdd(pre.id, pre.unit);
  S.cartAdd(kr.id, kr.unit);
  const gs = S.checkCart("jp", NOW).groups;
  assert.equal(gs.length, 2, "預購和現貨分開");
  const g = gs.find((x) => x.pre);
  assert.ok(!/現貨/.test(g.label), g.label);
  assert.ok(g.label.includes(pre.shipText) && g.shipText === pre.shipText);
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  const og = o.groups.find((x) => x.ship);
  assert.equal(og.ship, pre.shipText);
  assert.equal(og.origin, "kr");
  assert.equal(S.groupText(og), `預購，${pre.shipText}從韓國出貨`);
  const now = o.groups.find((x) => !x.ship);
  assert.equal(S.groupText(now), "不用湊單，付款後從韓國寄出");
  assert.deepEqual(o.lines.map((l) => l.grp).sort(), o.groups.map((x) => x.pool).sort(), "每一列記著自己在哪一組");
  // 舊訂單沒記國家：照代號看；女裝那種沒有國家的維持原本的說法
  assert.equal(S.groupText({ pool: "direct-cn", state: "direct" }), "不用湊單，付款後從中國寄出");
  assert.equal(S.groupText({ pool: "women", state: "direct" }), "不用湊單，付款後安排出貨");
  // 很舊的訂單沒記是哪一天：不寫日期，不能出現「NaN/NaN」
  assert.deepEqual(["po", "arr", "sh"].map((state) => S.groupText({ pool: "J1", state })), ["已向日本叫貨，約 2–3 週到台灣", "已到台灣", "已寄出"]);
  assert.match(S.groupText({ pool: "J1", state: "sh", at: Date.UTC(2026, 11, 20) }), /^已寄出（12\/20）$/);
});

test("回報後五碼：全形數字也認得", () => {
  S.setTier("vip", NOW);
  S.cartAdd(a.id, 3);
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.throws(() => S.reportPayment(o.id, "１２３４"), /5 個數字/);
  assert.equal(S.reportPayment(o.id, "１２３４５", NOW).paid5, "12345");
});

test("存下來的狀態跟現在的格式對不上：缺的補上、種類不對的換回一開始的值", () => {
  const init = { user: { name: "小美", credit: [], coupons: { dom: 5 } }, cart: [], pools: {}, line: "jp", seeded: false, draft: null };
  assert.deepEqual(fit(undefined, init), init);
  assert.deepEqual(fit("壞掉的", init), init);
  assert.deepEqual(fit([1, 2], init), init);
  assert.deepEqual(fit({}, init), init);
  const got = fit({ user: { name: "阿明" }, cart: { a: 1 }, pools: [], line: "women", extra: 1, draft: { x: 1 } }, init);
  assert.equal(got.user.name, "阿明", "有的照用");
  assert.deepEqual(got.user.credit, []);
  assert.deepEqual(got.user.coupons, { dom: 5 });
  assert.deepEqual(got.cart, [], "該是陣列卻不是：換回一開始的");
  assert.deepEqual(got.pools, {}, "該是物件卻不是：換回一開始的");
  assert.equal(got.line, "women");
  assert.equal(got.seeded, false);
  assert.equal(got.extra, 1, "多出來的欄位不動");
  assert.deepEqual(got.draft, { x: 1 }, "一開始是空的欄位，後來放什麼都可以");
  assert.notEqual(fit({}, init).cart, init.cart, "補上的是複本，不會改到一開始的樣子");
  const ok = { user: { name: "小美", credit: [{ id: "c1" }], coupons: { dom: 1 } }, cart: [{ id: "p001", qty: 3 }], pools: { g01: { pct: 80 } }, line: "jp", seeded: true, draft: null };
  assert.deepEqual(fit(ok, init), ok, "格式對的原樣留著");
});

test("存下來的清單裡有壞掉的列（沒代號的購物車列、缺明細的訂單）：拿掉壞的，店照樣開得起來", () => {
  S.session.load({ cart: [null, { qty: 1 }, { id: "p001", qty: 0 }, { id: a.id, qty: a.unit }],
    orders: [null, { id: "x" }, { id: "ZO1", status: "已付款", lines: [null, { id: a.id, qty: 3, price: a.g, sub: a.g * 3 }] }],
    user: { name: "小美", tier: "gen", credit: [null, { id: "c0" }, { id: "c1", amt: 200, min: 3000, exp: NOW + DAY, used: false }] } });
  const st = S.session.get();
  assert.deepEqual(st.cart, [{ id: a.id, qty: a.unit }], "只留有代號、有數量的列");
  assert.deepEqual(st.orders.map((o) => o.id), ["ZO1"]);
  assert.equal(st.orders[0].lines.length, 1);
  assert.deepEqual(st.orders[0].groups, [], "缺的補成空的");
  assert.equal(st.user.credit.length, 1);
  assert.deepEqual(st.user.coupons, { dom: 5, intl: 0 }, "少的欄位補上");
  // 每個會讀這些清單的地方都不會掛掉
  assert.equal(S.cartCount("jp"), 1);
  assert.equal(S.checkCart("jp", NOW).issues.length >= 0, true);
  assert.equal(S.listOrders().length, 1);
  assert.equal(S.creditsUsable(5000, NOW).length, 1);
  assert.equal(typeof S.demoTick(NOW), "boolean");
  // 整份不是物件：回到一開始
  S.session.load("壞掉的");
  assert.deepEqual(S.session.get().cart, []);
  assert.equal(S.session.get().user.tier, "gen");
});

test("送出後從購物車扣掉：照數量扣，後來加的留著；不同款式、少量叫貨、尺寸分開算；補運費、會員方案不會扣錯", () => {
  const cart = [{ id: "a", qty: 12 }, { id: "a", qty: 4, small: true }, { id: "R01", qty: 3, variant: "藍・M（合身）" }, { id: "R01", qty: 2, variant: "藍・L" }, { id: "D1", qty: 5, variant: "0", mode: "buy" }, { id: "D1", qty: 1, variant: "1", mode: "buy" }, { id: "plan:vip", qty: 1 }];
  const left = (lines) => { S.session.set({ cart }); S.cartTake(lines); return S.session.get().cart.map((l) => [l.id + (l.small ? "|S" : "") + (l.variant ? "|" + l.variant : ""), l.qty]); };
  assert.deepEqual(left([{ id: "a", qty: 6 }, { id: "R01", qty: 3, variant: "藍・M合身" }, { id: "D1", vid: "0", variant: "甲款", qty: 5 }, { id: "plan:vip", plan: "vip", qty: 1 }]), [["a", 6], ["a|S", 4], ["R01|藍・L", 2], ["D1|1", 1]], "尺寸裡的括號伺服器會拿掉，還是同一樣");
  assert.deepEqual(left([{ id: "a", qty: 6 }, { id: "a", qty: 6 }, { id: "a", small: true, qty: 2 }]).slice(0, 2), [["a|S", 2], ["R01|藍・M（合身）", 3]], "同一樣分兩行的加起來扣");
  assert.equal(left([{ id: "SHIPPING", fee: true, qty: 1 }]).length, 7); assert.equal(left([{ id: "a", qty: 99 }])[0][0], "a|S", "訂單比車裡多：扣到沒有為止");
  S.session.set({ cart: [] });
});

test("購物車裡每一樣記得是什麼時候放的：在別的地方下過的單，只扣下單之前就放著的；之後又放的、不知道什麼時候放的不扣", () => {
  const MIN = 60000, at = () => S.session.get().cartAt, near = (t, want) => assert.ok(Math.abs(t - want) < 5000, `${t - want}`);
  S.cartClear(); S.clockIs(NOW); S.cartSet(a.id, 6); S.clockIs(NOW + 10 * MIN); S.cartSet(b.id, 3); near(at()[a.id], NOW); near(at()[b.id], NOW + 10 * MIN);
  S.cartSet(a.id, 6); near(at()[a.id], NOW); assert.equal(S.cartQty(a.id), 6, "數量沒變：不算又動過");
  S.cartTake([{ id: a.id, qty: 3 }, { id: b.id, qty: 3 }], NOW + 5 * MIN); assert.deepEqual([S.cartQty(a.id), S.cartQty(b.id)], [3, 3], "那張單之後才放的不扣"); near(at()[a.id], NOW);
  S.cartTake([{ id: a.id, qty: 3 }], NOW + 6 * MIN); assert.deepEqual([S.cartQty(a.id), S.cartQty(b.id)], [0, 3], "第二張單接著扣"); S.cartTake([{ id: b.id, qty: 3 }], NOW + 5 * MIN); assert.equal(S.cartQty(b.id), 3); S.cartTake([{ id: b.id, qty: 3 }]); assert.equal(S.cartQty(b.id), 0, "沒說時間：照扣");
  // 自己在這裡下單、又改數量：記的是最後一次；登出之後購物車留著，時間也留著
  S.cartSet(a.id, 9); S.clockIs(NOW + 20 * MIN); S.cartSet(a.id, 12); near(at()[a.id], NOW + 20 * MIN); assert.deepEqual(Object.keys(at()), [a.id], "拿掉的不留"); S.signOut(); near(at()[a.id], NOW + 20 * MIN);
  // 存的東西壞掉：不知道什麼時候放的就不扣
  S.session.load({ cart: [{ id: a.id, qty: 3 }, { id: b.id, qty: 3 }], cartAt: { [a.id]: "x", [b.id]: 5 } }); assert.deepEqual(at(), { [b.id]: 5 }); S.cartTake([{ id: a.id, qty: 3 }, { id: b.id, qty: 3 }], NOW); assert.deepEqual([S.cartQty(a.id), S.cartQty(b.id)], [3, 0]);
  S.session.load({ cart: [{ id: a.id, qty: 3 }], cartAt: [1] }); assert.deepEqual(at(), {}); S.clockIs(Date.now()); S.clockIs(undefined); S.cartSet(a.id, 6); near(at()[a.id], Date.now()); S.cartClear();
});
