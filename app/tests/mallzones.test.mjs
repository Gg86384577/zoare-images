// 我的商城：兩區商品（叫過貨才能上架／自己的商品）、還能賣幾件、不夠的才再叫、暫停、裝潢、壞資料修復
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { NOW, HOUR, PICKUP, FORBIDDEN, SIMPLIFIED, ROOT, ready } from "./helpers.mjs";
import { getItem, listItems } from "../js/data/catalog.js";
import { STATUS, CANCELLED, priceOf } from "../js/data/rules.js";
import * as F from "../js/data/formula.js";
import * as P from "../js/data/copy.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import * as L from "../js/seller/looks.js";
import { tileOf, OWN_CATS } from "../js/seller/tile.js";

await ready();
beforeEach(() => { S.resetSession(); S.setTier("vip"); M.resetSeller(); M.setupStore({ name: "測試小舖", lineId: "@test" }); });      // 只有 VIP 可以開自己的商城（老闆 12/24）

let nth = 0;
/** 直接放一張訂單進去。rows：[[商品代號, 件數, 其他欄位], …] */
function order(rows, status = "已付款", more = {}) {
  nth += 1;
  const id = `ZT${nth}`;
  S.session.set((s) => ({ ...s, orders: [{ id, line: getItem(rows[0][0])?.line || "jp", at: NOW + nth, status, times: {}, groups: [], total: 0,
    lines: rows.map(([itemId, qty, x]) => ({ id: itemId, name: itemId, qty, price: getItem(itemId) ? priceOf(getItem(itemId), "gen") : 100, sub: 0, ...x })), ...more }, ...s.orders] }));
  return id;
}
const setStatus = (id, status) => S.session.set((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? { ...o, status } : o)) }));
const can = (id) => M.canList(M.itemOf(id), NOW);
const codeOf = (fn) => { try { fn(); return "沒擋"; } catch (e) { return e.code; } };
const say = (listing, qty, who = "小安", more = {}) => M.addPlusOnes([{ who, listingId: listing.id, qty, ...more }], NOW);
const own = (more = {}) => M.saveOwn({ name: "手縫小熊", price: 480, cost: 200, stock: 5, ...more }, NOW);
const JP = listItems({ line: "jp" }).filter((i) => !i.clr && i.unit === 1);

/* ---------- 能不能上架 ---------- */

test("上架資格：訂單的每一種狀態", () => {
  const id = "p001", expect = { 待付款: "unpaid", 已回報匯款: "unpaid", 已付款: "ok", 已叫貨: "ok", 已到貨: "ok", 已出貨: "ok", 已取消: "order", 退款中: "order" };
  assert.deepEqual(Object.keys(expect).slice(0, 7), [...STATUS, CANCELLED], "每一種狀態都要測到");
  const o = order([[id, 3]], "待付款");
  for (const [status, code] of Object.entries(expect)) {
    M.resetSeller();
    setStatus(o, status);
    const c = can(id);
    assert.equal(c.code, code, status);
    assert.equal(c.ok, code === "ok", status);
    if (code === "ok") {
      assert.deepEqual([c.qty, c.orderId], [3, o], status);
      assert.equal(M.listOne(id, {}, NOW).itemId, id);
      assert.equal(M.isListed(id), true);
    } else {
      assert.equal(codeOf(() => M.listOne(id, {}, NOW)), code, status);
      assert.equal(M.listMany([id], NOW), 0);
      assert.equal(M.seller.get().listings.length, 0, `${status}：不能偷偷上架`);
      assert.ok(c.why && !SIMPLIFIED.test(c.why));
    }
  }
});

test("上架資格：走一次真的流程（加購物車 → 下單 → 回報匯款 → 確認收款 → 上架）", () => {
  const it = getItem("p001");
  assert.deepEqual([can(it.id).code, can(it.id).why], ["order", "先叫貨才能上架"]);
  S.cartSet(it.id, 24);
  assert.equal(can(it.id).code, "order", "放在購物車不算叫貨");
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.deepEqual([can(it.id).code, can(it.id).why, can(it.id).orderId, can(it.id).qty], ["unpaid", "付款確認後就能上架", o.id, 24]);
  S.reportPayment(o.id, "12345", NOW);
  assert.equal(can(it.id).code, "unpaid", "回報了、還沒對到帳也不算");
  try { M.listOne(it.id, {}, NOW); assert.fail("不該上得去"); } catch (e) { assert.deepEqual([e.code, e.orderId, e.message], ["unpaid", o.id, "付款確認後就能上架"], "錯誤要帶原因和卡在哪張訂單"); }
  S.confirmPaid(o.id, NOW);
  assert.deepEqual([can(it.id).ok, can(it.id).qty], [true, 24]);
  assert.equal(M.listOne(it.id, {}, NOW).on, true);
  assert.equal(M.stockOf(it).left, 24);
  // 沒付款就取消：回到「先叫貨」
  S.cartSet("p003", 24);
  const o2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(can("p003").code, "unpaid");
  S.cancelOrder(o2.id, NOW);
  assert.equal(can("p003").code, "order");
});

test("上架資格：不能叫貨的說清楚為什麼；叫過、付過款的，ZOARÉ 結單或賣完都不影響他賣", () => {
  const quote = listItems({ line: "women" }).find((i) => i.quote);
  assert.equal(can(quote.id).code, "quote");
  assert.equal(can("d02").code, "self");
  assert.equal(can("d04").code, "soon");
  assert.equal(can("沒有這個").code, "missing");
  assert.equal(M.canList(undefined).code, "missing");
  const closing = listItems({ line: "jp" }).find((i) => i.deadline);
  assert.equal(can(closing.id).code, "order");
  assert.equal(M.canList(closing, closing.deadline + HOUR).code, "closed");
  order([[closing.id, 6]]);
  assert.equal(M.canList(closing, closing.deadline + HOUR).ok, true, "貨已經是他的了");
  const few = getItem("p072");
  order([[few.id, few.left]], "已付款", { note: "買光了" });
  assert.equal(S.leftNow(few), 0);
  assert.deepEqual([can(few.id).ok, can(few.id).qty], [true, few.left]);
  // 自己在官網買的代購：商品不是向 ZOARÉ 買的，不算
  order([["d02", 1, { mode: "self" }]]);
  assert.equal(can("d02").code, "self");
  // 會員方案的訂單沒有商品
  order([["plan:vip", 1, { plan: "vip" }]]);
  assert.equal(M.readyItems().some((i) => !i), false);
});

test("三條線的訂單都算：批發、女裝、代購，同一款跨好幾張單加起來", () => {
  order([["p001", 2], ["p003", 1]], "已出貨");
  order([["p001", 5]], "已付款");
  order([["p001", 9]], "已取消");
  const waiting = order([["p001", 4]], "待付款");
  order([["w13", 2, { variant: "卡其・F" }], ["w13", 3, { variant: "黑・F" }]], "已叫貨");
  order([["d01", 1, { mode: "buy", variant: "聖誕樹抱枕組" }]], "已付款");
  assert.equal(can("p001").qty, 7, "取消的、還沒付款的不算");
  assert.equal(can("w13").qty, 5);
  assert.equal(can("d01").qty, 1);
  assert.equal(M.listMany(["p001", "p003", "w13", "d01", "p005"], NOW), 4, "沒叫過的 p005 上不了");
  assert.equal(M.stockOf(getItem("p001")).left, 7);
  S.confirmPaid(waiting, NOW);
  assert.equal(M.stockOf(getItem("p001")).left, 11, "付款一確認就自己加上去");
  assert.deepEqual(M.choicesOf(getItem("w13")), [{ label: "款式", options: ["卡其・F", "黑・F"] }], "客人只能選真的叫過的款式");
  assert.deepEqual(M.readyItems().map((i) => i.id).sort(), ["d01", "p001", "p003", "w13"]);
  assert.deepEqual(M.waitingItems(), []);
  order([["p005", 1]], "待付款");
  assert.deepEqual(M.waitingItems().map((i) => i.id), ["p005"]);
});

test("開關和復原也守同一條規則：不能賣的打不開，放回去的會是暫停", () => {
  const o = order([["p001", 2]]);
  const l = M.listOne("p001", {}, NOW);
  assert.deepEqual(M.toggleListing(l.id), { ok: true, code: "ok", on: false });
  setStatus(o, "待付款");
  const no = M.toggleListing(l.id);
  assert.deepEqual([no.ok, no.on, no.code, no.orderId], [false, false, "unpaid", o]);
  assert.equal(M.getListing(l.id).on, false, "打不開就維持原樣");
  setStatus(o, "已付款");
  assert.deepEqual(M.toggleListing(l.id), { ok: true, code: "ok", on: true });
  const kept = M.getListing(l.id);
  M.unlist(l.id);
  S.resetSession(); S.setTier("vip");             // 訂單清掉了（人還是 VIP）
  assert.equal(M.restoreListing(kept).id, l.id);
  assert.equal(M.isListed("p001"), false, "放得回去，但沒有訂單就不能賣");
  assert.equal(M.listingsView({ onlyOn: true }).length, 0);
  assert.equal(M.toggleListing(l.id).on, false, "暫停中的可以關");
  assert.equal(M.toggleListing(l.id).code, "order", "關了就打不開");
  // 硬塞一筆沒叫過貨的上架：一樣賣不了
  const fake = M.restoreListing({ id: "Lfake", itemId: "p005", formulaId: "f-std", platforms: ["line"], on: true, at: NOW });
  assert.equal(M.pausedOf(fake).code, "order");
  assert.equal(M.isListed("p005"), false);
  assert.equal(M.restoreListing({ id: "Lgone", itemId: "own-沒了", on: true }), undefined, "商品刪掉了就放不回來");
  assert.deepEqual([M.toggleListing("沒有這筆").ok, M.toggleListing("沒有這筆").code], [false, "missing"]);
});

/* ---------- 暫停 ---------- */

test("暫停：訂單清掉了，上架自己暫停、從店面消失、不會壞；重新付款就自己恢復", () => {
  M.resetSeller();
  M.seedSeller(NOW);
  const before = M.listingsView({ onlyOn: true }).length, pieces = M.rollup(NOW).pieces;
  assert.ok(before >= 8);
  S.resetSession(); S.setTier("vip");             // 訂單清掉了（人還是 VIP）
  const views = M.listingsView();
  assert.equal(views.length, before, "清單裡還在，才看得到原因");
  const zoare = views.filter((v) => !v.item.own);
  assert.ok(zoare.every((v) => v.paused && v.paused.code === "order" && /暫停/.test(v.paused.why)));
  assert.deepEqual(M.listingsView({ onlyOn: true }).map((v) => v.item.own), [true, true], "店面只剩自己的商品");
  assert.deepEqual([M.stats().listed, M.stats().on, M.stats().paused], [before, 2, before - 2]);
  assert.equal(M.rollup(NOW).pieces, pieces, "客人已經喊的單不能掉");
  assert.ok(M.parsePlusOnes("小安 +1 卡比獸")[0].unknown, "暫停的商品不會再接到新的喊單");
  const back = zoare[0].item.id;
  const o = order([[back, 6]], "待付款");
  assert.deepEqual([M.pausedOf(M.listingOf(back)).code, M.pausedOf(M.listingOf(back)).orderId], ["unpaid", o]);
  S.confirmPaid(o, NOW);
  assert.equal(M.isListed(back), true, "付款確認就自己恢復");
});

/* ---------- 還能賣幾件、不夠的才再叫 ---------- */

test("還能賣幾件＝付款確認的件數 − 喊走的；喊超過也照記，寫清楚還要再叫幾件", () => {
  order([["p001", 3]]);
  const l = M.listOne("p001", {}, NOW), it = getItem("p001");
  say(l, 2);
  assert.deepEqual(M.stockOf(it), { have: 3, sold: 0, promised: 2, left: 1, over: 0 });
  say(l, 1, "阿哲");
  assert.equal(M.stockOf(it).left, 0, "剛好賣完");
  assert.equal(M.rollup(NOW).more, 0);
  assert.equal(say(l, 4, "Mia"), 1, "賣完了還是記得下來");
  assert.deepEqual([M.stockOf(it).left, M.stockOf(it).over, M.rollup(NOW).more], [0, 4, 4]);
  M.addPlusOnes([{ who: "Mia", listingId: l.id, qty: 1, cancel: true, less: 3 }], NOW);
  assert.deepEqual([M.stockOf(it).over, M.rollup(NOW).byItem[0].more], [1, 1], "取消幾件就少叫幾件");
});

test("加進購物車：只加不夠的，照訂購單位和剩下的數量；等付款的先扣掉，不會叫兩次", () => {
  const box = getItem("p038");
  assert.equal(box.unit, 6);
  order([["p038", 6], ["p001", 5]]);
  const a = M.listOne("p038", {}, NOW), b = M.listOne("p001", {}, NOW);
  say(a, 6); say(b, 2);
  assert.deepEqual(M.rollupToCart(NOW), { added: 0, skipped: 0, lack: 0 });
  assert.equal(S.cartLines().length, 0, "手上的貨夠，一件都不用叫");
  say(a, 2, "阿哲");
  const row = M.rollup(NOW).byItem.find((x) => x.item.id === "p038");
  assert.deepEqual([row.qty, row.more, row.box, row.short], [8, 2, 6, 4], "差 2 件，一組 6 個就叫 6 個");
  assert.deepEqual(M.rollupToCart(NOW), { added: 1, skipped: 0, lack: 0 });
  assert.equal(S.cartQty("p038"), 6);
  M.rollupToCart(NOW);
  assert.equal(S.cartQty("p038"), 6, "按兩次不會加倍");
  // 已經下單、還在等付款：不用再叫一次
  S.cartClear();
  const o = order([["p038", 6]], "待付款");
  assert.deepEqual([M.rollup(NOW).byItem.find((x) => x.item.id === "p038").wait, M.rollup(NOW).more], [2, 0]);
  assert.equal(M.rollupToCart(NOW).added, 0);
  S.confirmPaid(o, NOW);
  assert.deepEqual([M.stockOf(box).left, M.stockOf(box).over], [4, 0], "付款確認後多的可以繼續賣");
  // 已經結單的叫不到
  say(a, 9, "Vivi");
  const late = M.rollup(box.deadline + HOUR).byItem.find((x) => x.item.id === "p038");
  assert.deepEqual([late.more, late.box, late.lack], [5, 0, 5]);
});

test("女裝、代購不夠：要自己選款式，不會自動加；數字還是算得出來", () => {
  order([["w13", 2, { variant: "卡其・F" }]]); order([["d01", 1, { mode: "buy", variant: "聖誕樹抱枕組" }]]);
  const w = M.listOne("w13", {}, NOW), d = M.listOne("d01", {}, NOW);
  say(w, 3); say(d, 2);
  const r = M.rollup(NOW), of = (id) => r.byItem.find((x) => x.item.id === id);
  assert.deepEqual([of("w13").more, of("w13").box, of("w13").short], [1, 2, 1], "女裝一款 2 件起");
  assert.deepEqual([of("d01").more, of("d01").box], [1, 1]);
  assert.deepEqual(M.rollupToCart(NOW), { added: 0, skipped: 2, lack: 0 });
  assert.equal(S.cartLines().length, 0);
});

test("這團結束：賣掉的記起來，還能賣的件數不會跳回去；欠的還列得出來；可以復原", () => {
  order([["p001", 5], ["p003", 1]]);
  const a = M.listOne("p001", {}, NOW), b = M.listOne("p003", {}, NOW), c = own(), l = M.listOne(c.id, {}, NOW);
  say(a, 3); say(b, 2); say(l, 2);
  const keep = M.closeRound();
  assert.equal(M.seller.get().plusOnes.length, 0);
  assert.deepEqual([M.stockOf(getItem("p001")).left, M.stockOf(M.itemOf(c.id)).left], [2, 3]);
  const r = M.rollup(NOW);
  assert.deepEqual([r.pieces, r.more, r.byItem.map((x) => [x.item.id, x.qty, x.more])], [0, 1, [["p003", 0, 1]]], "上一團多喊的 1 件還沒叫，不能不見");
  say(a, 1); M.closeRound();
  assert.equal(M.stockOf(getItem("p001")).left, 1, "一團一團加上去");
  M.seller.set(keep);
  assert.deepEqual([M.stockOf(getItem("p001")).left, M.stockOf(M.itemOf(c.id)).left, M.rollup(NOW).pieces], [2, 3, 7]);
  // 清掉重來：不算賣掉
  M.clearPlusOnes();
  assert.equal(M.stockOf(getItem("p001")).left, 5);
  // 訂單清掉、重新開始之後，舊帳不會扣到新叫的貨
  say(a, 3); M.closeRound(); S.resetSession(); order([["p001", 4]]);
  assert.equal(M.stockOf(getItem("p001")).left, 4);
});

test("進貨價＝他真的付的單價：先叫的用當時的價，再叫就照最近一次；等付款的先給看那張單的價", () => {
  const it = JP.find((i) => i.v < i.g);
  S.setTier("gen");                               // 還是一般會員的時候叫的貨
  assert.equal(M.costOf(it), it.g);
  const o = order([[it.id, 1, { price: it.g + 7 }]], "待付款");
  assert.equal(M.costOf(it), it.g + 7);
  setStatus(o, "已付款");
  S.setTier("vip");
  assert.equal(M.costOf(it), it.g + 7, "升 VIP 不會讓已經付的錢變少");
  order([[it.id, 1, { price: it.v }]], "待付款");
  assert.equal(M.costOf(it), it.g + 7, "還沒付款的不算");
  order([[it.id, 1, { price: it.v }]], "已叫貨");
  assert.equal(M.costOf(it), it.v);
});

/* ---------- 自己的商品 ---------- */

test("自己的商品：存檔會檢查，馬上能上架，售價就是他填的", () => {
  for (const [bad, field] of [[{ name: " ", price: 100 }, "name"], [{ name: "小熊" }, "price"], [{ name: "小熊", price: 0 }, "price"], [{ name: "小熊", price: "abc" }, "price"], [{ name: "小熊", price: -5 }, "price"], [null, "name"]]) {
    assert.throws(() => M.saveOwn(bad), (e) => e.field === field && e.message.length > 3, JSON.stringify(bad));
  }
  const o = own({ colors: ["奶茶", "雪白", "奶茶", " "], sizes: ["小", "大"], shipText: "3 天內", desc: "手工縫的" });
  assert.deepEqual([o.colors, o.sizes], [["奶茶", "雪白"], ["小", "大"]]);
  assert.deepEqual([can(o.id).ok, can(o.id).code, can(o.id).qty], [true, "own", 5], "不用叫貨");
  const l = M.listOne(o.id, {}, NOW), v = M.listingsView({ onlyOn: true })[0];
  assert.deepEqual([v.price, v.cost, v.profit, v.room.left], [480, 200, 280, 5]);
  assert.equal(M.priceOfListing(l, "shopee").price, 480, "自己訂的價，每個平台都一樣");
  assert.equal(M.priceOfListing(l, "shopee").profit, 480 - Math.round(480 * 0.12) - 200);
  M.setPrice(l.id, 520);
  assert.equal(M.getOwn(o.id).price, 520, "改價改的就是它的售價");
  M.setPrice(l.id, null);
  assert.equal(M.getOwn(o.id).price, 520, "沒有公式可以回去，不會變成 0");
  M.saveOwn({ ...M.getOwn(o.id), name: "手縫小熊 2 號", id: o.id }, NOW + 9);
  assert.deepEqual([M.ownItems().length, M.itemOf(o.id).name, M.getOwn(o.id).at], [1, "手縫小熊 2 號", NOW], "改內容不會變成兩件");
  assert.equal(M.isListed(o.id), true);
});

test("自己的商品的尺寸規格：寬深高和尺寸表只存一種；現在選的那一種沒填，另一種填過的要留著，不能切過去看一眼就不見", async () => {
  const { specToSave } = await import("../js/seller/sizeform.js");
  const box = { w: 8, d: 6, h: 12 }, chart = { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }, { size: "M", v: [62, 100] }] }, sizes = ["S", "M"];
  // 現在選的那一種有數字：存它；另一種有填過的會換掉（畫面先講），沒填過的就沒事
  assert.deepEqual(specToSave({ wear: false, size: box, chart, sizes }), { size: box, chart: null, other: "drop" });
  assert.deepEqual(specToSave({ wear: true, size: box, chart, sizes }), { size: null, chart, other: "drop" });
  assert.deepEqual(specToSave({ wear: false, size: box, chart: null, sizes }), { size: box, chart: null, other: "" });
  assert.deepEqual(specToSave({ wear: true, size: null, chart, sizes }), { size: null, chart, other: "" });
  // 現在選的那一種是空的：另一種照舊留著
  assert.deepEqual(specToSave({ wear: true, size: box, chart: null, sizes }), { size: box, chart: null, other: "keep" });
  assert.deepEqual(specToSave({ wear: true, size: box, chart: { cols: ["衣長"], rows: [] }, sizes }), { size: box, chart: null, other: "keep" }, "只點了要量哪裡、一個數字都沒填，不算有填");
  assert.deepEqual(specToSave({ wear: true, size: box, chart: { cols: ["胸圍"], rows: [{ size: "S", v: [350] }] }, sizes }), { size: box, chart: null, other: "keep" }, "打太大、不會存的數字也不算有填");
  assert.deepEqual(specToSave({ wear: false, size: null, chart, sizes }), { size: null, chart, other: "keep" });
  assert.deepEqual(specToSave({ wear: false, size: { w: "" , d: "0", h: "999" }, chart, sizes }), { size: null, chart, other: "keep" });
  // 兩種都沒有：什麼都不存（自己把數字清掉，就是要拿掉）
  for (const wear of [true, false]) assert.deepEqual(specToSave({ wear, size: null, chart: null, sizes }), { size: null, chart: null, other: "" });
  assert.deepEqual(specToSave(), { size: null, chart: null, other: "" });
  // 尺寸表只算現在還有的尺寸；沒分尺寸的是「F」那一列
  assert.deepEqual(specToSave({ wear: false, size: null, chart, sizes: ["M"] }).chart, { cols: ["衣長", "胸圍"], rows: [{ size: "M", v: [62, 100] }] });
  assert.deepEqual(specToSave({ wear: false, size: box, chart, sizes: ["XL"] }), { size: box, chart: null, other: "" }, "那幾個尺寸都拿掉了，表也就沒有了");
  assert.deepEqual(specToSave({ wear: true, size: null, chart: { cols: ["衣長"], rows: [{ size: "F", v: [55] }] }, sizes: [] }).chart, { cols: ["衣長"], rows: [{ size: "F", v: [55] }] });

  // 跟表單一樣存一次（saveOwn({ ...畫面上的資料, size, chart })）：存進去的就是上面說的
  const form = (had, wear, d = {}) => { const now = { ...had, ...d }, spec = specToSave({ wear, size: now.size, chart: now.chart, sizes: now.sizes }); return M.saveOwn({ ...now, size: spec.size, chart: spec.chart }, NOW); };
  const cup = own({ name: "陶杯", size: box });
  assert.deepEqual(form(cup, true).size, box, "原本有寬深高，切到衣服什麼都沒填就存：還在");
  assert.equal(form(cup, true).chart, undefined);
  const knit = own({ name: "針織衫", cat: "衣服", sizes, chart });
  assert.deepEqual(form(knit, false).chart, chart, "原本有尺寸表，切到一般商品什麼都沒填就存：還在");
  assert.equal(form(knit, false).size, undefined);
  const swapped = form(cup, true, { chart: { cols: ["衣長"], rows: [{ size: "F", v: [55] }] } });
  assert.deepEqual([swapped.size, swapped.chart], [undefined, { cols: ["衣長"], rows: [{ size: "F", v: [55] }] }], "真的填了尺寸表才換掉寬深高");
  const pot = own({ name: "花盆", size: box }), cleared = form(pot, false, { size: null });
  assert.deepEqual([M.getOwn(pot.id).size, cleared.size, cleared.chart], [undefined, undefined, undefined], "自己把三格清空再存，就是拿掉");
});

test("尺寸打太大：格子旁邊那句話寫得出是哪一格、最多多少；講的上限跟存的時候真的收的一樣", async () => {
  const { SIZE_MAX, overText } = await import("../js/seller/sizeform.js");
  const Z = await import("../js/data/size.js");
  assert.equal(overText([], 400), "");
  assert.equal(overText(["寬"], SIZE_MAX.side), "寬最多 400 公分，這格先不算。");
  assert.equal(overText(["寬", "高"], SIZE_MAX.side), "寬、高最多 400 公分，這 2 格先不算。");
  assert.equal(overText(["寬", "深", "高"], SIZE_MAX.side), "寬、深、高最多 400 公分，這 3 格先不算。");
  assert.equal(overText(["胸圍"], SIZE_MAX.wear), "胸圍最多 300 公分，這格先不算。");
  assert.equal(overText(["S 的胸圍", "M 的胸圍"], SIZE_MAX.wear), "S 的胸圍、M 的胸圍最多 300 公分，這 2 格先不算。");
  assert.equal(overText(["S 的衣長", "S 的胸圍", "M 的衣長", "M 的胸圍", "L 的衣長"], SIZE_MAX.wear), "S 的衣長、S 的胸圍、M 的衣長等 5 格最多 300 公分，都先不算。");
  for (const text of [overText(["寬"], 400), overText(["寬", "深"], 400), overText(["a", "b", "c", "d"], 300)]) assert.ok(!FORBIDDEN.test(text) && !SIMPLIFIED.test(text), text);
  // 格子裡打得出來的數字（最多五個字、小數一位）一個一個試：會講「太大」的，就是存的時候不收的；沒講的，存的時候都有收
  const typed = [];
  for (let i = 1; i <= 9999; i++) typed.push(String(i / 10));
  for (const n of [1000, 1234, 4000, 9999, 10000, 99999]) typed.push(String(n));
  for (const v of typed) {
    assert.equal(Z.fixSize({ w: v }) === null, Number(v) > SIZE_MAX.side, `寬 ${v}`);
    assert.equal(Z.fixSize({ h: v, w: 5 }).h === undefined, Number(v) > SIZE_MAX.side, `高 ${v}`);
    assert.equal(Z.fixChart({ cols: ["胸圍"], rows: [{ size: "F", v: [v] }] }, ["F"]) === null, Number(v) > SIZE_MAX.wear, `胸圍 ${v}`);
  }
  assert.deepEqual([Z.fixSize({ w: "400" }), Z.fixSize({ w: "400.1" })], [{ w: 400 }, null]);
  assert.deepEqual([Z.fixChart({ cols: ["胸圍"], rows: [{ size: "F", v: ["300"] }] }, ["F"]).rows[0].v, Z.fixChart({ cols: ["胸圍"], rows: [{ size: "F", v: ["300.1"] }] }, ["F"])], [[300], null]);
});

test("自己的商品沒選分類就是「其他」：不會幫他挑一個他沒選的分類，貼文也不會多一個標籤", () => {
  assert.equal(OWN_CATS[OWN_CATS.length - 1], "其他");
  assert.equal(own({}).cat, "其他");
  assert.equal(own({ name: "亂填分類", cat: "不存在的分類" }).cat, "其他");
  // 新商品那張空白表單，分類先放「其他」（以前放第一個「吊飾・鑰匙圈」，沒去改的毛衣貼文就帶了 #吊飾鑰匙圈）
  const src = readFileSync(ROOT + "js/seller/ownitem.js", "utf8"), blank = src.split("\n").find((l) => /^(export )?const BLANK/.test(l));
  assert.match(blank, /cat: OWN_CATS\[OWN_CATS\.length - 1\]/);
  const o = own({ name: "沒選分類的毛衣" }), store = M.seller.get().store;
  for (const p of F.DEFAULT_PLATFORMS) {
    const text = P.postCopy({ item: M.itemOf(o.id), price: o.price, choices: M.choicesOf(M.itemOf(o.id)) }, p, store);
    assert.ok(!/#其他|#吊飾/.test(text), `${p.id}：\n${text}`);
  }
  const picked = own({ name: "有選分類的毛衣", cat: "衣服" });
  assert.match(P.postCopy({ item: M.itemOf(picked.id), price: 480 }, F.DEFAULT_PLATFORMS.find((p) => p.id === "ig"), store), /#衣服 #團購 #台灣現貨$/);
});

test("自己的商品：沒填進貨價不能寫成全賺；沒填庫存就是不限量", () => {
  const o = own({ cost: "", stock: "" });
  const l = M.listOne(o.id, {}, NOW);
  assert.deepEqual([M.getOwn(o.id).cost, M.getOwn(o.id).stock], [0, null]);
  const p = M.priceOfListing(l);
  assert.deepEqual([p.noCost, p.profit, p.warn], [true, 0, undefined]);
  say(l, 50);
  assert.deepEqual([M.stockOf(M.itemOf(o.id)).left, M.stockOf(M.itemOf(o.id)).over], [null, 0]);
  const r = M.rollup(NOW);
  assert.deepEqual([r.total, r.profit, r.noCost], [24000, 0, 50], "營業額要算、利潤不知道就不加");
  M.closeRound();
  assert.equal(M.getOwn(o.id).stock, null);
});

test("自己的商品永遠不會進 ZOARÉ 的訂單：喊超過也只說庫存不夠", () => {
  order([["p001", 1]]);
  const o = own({ stock: 2 }), l = M.listOne(o.id, {}, NOW), z = M.listOne("p001", {}, NOW);
  say(l, 9); say(z, 2);
  const r = M.rollup(NOW), mine = r.byItem.find((x) => x.item.own);
  assert.deepEqual([mine.room.over, mine.more, mine.box, mine.lack], [7, 0, 0, 0]);
  assert.deepEqual([r.more, r.toOrder], [1, 1], "要叫的只有 ZOARÉ 的那一件");
  assert.deepEqual(M.rollupToCart(NOW), { added: 1, skipped: 0, lack: 0 });
  assert.deepEqual(S.cartLines().map((x) => x.id), ["p001"]);
  assert.equal(r.byBuyer[0].total, 9 * 480 + 2 * M.priceOfListing(z).price, "客人的帳單兩種都有");
});

test("自己的商品：刪掉連上架、喊單、主打一起拿掉，復原全部回來", () => {
  const o = own(), l = M.listOne(o.id, {}, NOW);
  say(l, 2); M.setLook({ featured: [o.id] });
  assert.equal(M.savePic(o.id, PIC(400)).ok, true);
  assert.equal(M.itemOf(o.id).hasPic, true);
  const pack = M.removeOwn(o.id);
  assert.deepEqual([M.itemOf(o.id), M.listingOf(o.id), M.seller.get().plusOnes.length, M.picOf(o.id), M.seller.get().look.featured], [undefined, undefined, 0, "", []]);
  M.restoreOwn(pack); M.restoreOwn(pack);
  assert.deepEqual([M.ownItems().length, M.isListed(o.id), M.stockOf(M.itemOf(o.id)).promised, M.itemOf(o.id).hasPic], [1, true, 2, true]);
  assert.deepEqual(M.seller.get().look.featured, [o.id], "主打也要回來");
  assert.equal(M.removeOwn("own-沒有"), null);
});

test("復原會放回原本的位置：自己的商品、上架、主打的順序都跟刪掉之前一樣", () => {
  order([["p001", 2], ["p005", 2]]);
  const [a, b, c] = ["甲", "乙", "丙"].map((name) => own({ name }));
  for (const id of ["p001", b.id, "p005", a.id, c.id]) M.listOne(id, {}, NOW);
  M.setLook({ featured: ["p001", b.id, a.id] });
  const all = () => { const s = M.seller.get(); return [s.own.map((o) => o.name), s.listings.map((l) => l.itemId), s.look.featured]; };
  const before = all();
  for (const o of [a, b, c]) { M.restoreOwn(M.removeOwn(o.id)); assert.deepEqual(all(), before, o.name); }
  // 下架再復原也一樣；沒說原本在哪就放最前面
  for (const l of M.seller.get().listings) {
    const at = M.seller.get().listings.indexOf(l);
    M.unlist(l.id); M.restoreListing(l, at);
    assert.deepEqual(all(), before, l.itemId);
  }
  const last = M.seller.get().listings.at(-1);
  M.unlist(last.id); M.restoreListing(last);
  assert.equal(M.seller.get().listings[0].id, last.id);
  // 刪掉之後主打又挑滿了：不擠掉他後來挑的
  const pack = M.removeOwn(b.id), full = ["p001", "p005", a.id, c.id];
  M.setLook({ featured: full }); M.restoreOwn(pack);
  assert.deepEqual([M.seller.get().look.featured, M.isListed(b.id)], [full, true]);
});

test("自己的商品：代號先給好，存檔前後是同一個（沒照片的小卡顏色才不會變）；不是自己商品的代號不能用", () => {
  const id = M.newOwnId();
  assert.match(id, /^own-/);
  assert.notEqual(M.newOwnId(), id, "每次都不一樣");
  const o = M.saveOwn({ id, name: "手縫小熊", price: 480 }, NOW);
  assert.equal(o.id, id);
  assert.equal(tileOf({ id, name: "手縫小熊", cat: o.cat }), M.itemOf(id).img, "填的時候看到的小卡＝存好之後的小卡");
  assert.equal(M.saveOwn({ ...o, price: 520 }, NOW).id, id);
  assert.deepEqual([M.ownItems().length, M.getOwn(id).price], [1, 520], "改同一件，不會多一件");
  const other = M.saveOwn({ id: "p001", name: "假的批發商品", price: 1 }, NOW);
  assert.match(other.id, /^own-/, "借不到 ZOARÉ 商品的代號");
  assert.equal(getItem("p001").name === "假的批發商品", false);
});

test("自己的商品也看得懂留言，顏色尺寸會記下來", () => {
  const o = own({ name: "手縫毛線小熊", colors: ["奶茶", "雪白"], sizes: ["S", "M"] });
  M.listOne(o.id, {}, NOW);
  const rows = M.parsePlusOnes("小安 +2 手縫毛線小熊 奶茶 M\n阿哲 手縫小熊 x1\nMia +1 手縫毛線小熊 雪白色");
  assert.deepEqual(rows.map((r) => [r.who, r.qty, r.unknown, r.pick]), [["小安", 2, undefined, "奶茶・M"], ["阿哲", 1, undefined, undefined], ["Mia", 1, undefined, "雪白"]]);
  M.addPlusOnes(rows, NOW);
  assert.deepEqual(M.rollup(NOW).byItem[0].picks, [{ name: "奶茶・M", qty: 2 }, { name: "雪白", qty: 1 }]);
  order([["w13", 2, { variant: "卡其・F" }], ["w13", 2, { variant: "黑・F" }]]);
  M.listOne("w13", {}, NOW);
  assert.equal(M.parsePlusOnes("小安 +1 毛領雙排扣短版羽絨外套 卡其")[0].pick, "卡其・F");
});

test("留言裡要看前一個字才知道的：英文字尾巴的 x 不是數量，「最少、不少」不是取消", () => {
  own({ name: "手縫小熊", stock: null }); M.listOne(M.ownItems()[0].id, {}, NOW);
  const read = (line) => { const r = M.parsePlusOnes(line); assert.equal(r.length, 1, line); return [r[0].qty, !!r[0].cancel, r[0].less || 0]; };
  assert.deepEqual(read("小安 手縫小熊 x2"), [2, false, 0]);
  assert.deepEqual(read("小安 手縫小熊 X 3個"), [3, false, 0]);
  assert.deepEqual(read("小安 手縫小熊 2x3"), [3, false, 0], "數字後面的 x 算");
  assert.deepEqual(read("小安 手縫小熊 Max 3個"), [3, false, 0], "x 不算，後面的 3個 還是要讀到");
  assert.equal(M.parsePlusOnes("小安 手縫小熊 Max3")[0].why, "看不出要幾個", "英文字尾巴的 x 接數字也不算");
  assert.deepEqual(read("小安 手縫小熊 少2個"), [2, true, 2]);
  for (const word of ["最少", "至少", "不少", "很少", "太少", "多少"]) assert.deepEqual(read(`小安 手縫小熊 ${word}2個`), [2, false, 0], word);
});

test("自己的商品有上限，不會把裝置塞爆", () => {
  for (let i = 0; i < M.LIMIT.ownItems; i++) M.saveOwn({ name: `商品 ${i}`, price: 10 }, NOW + i);
  assert.throws(() => M.saveOwn({ name: "再一件", price: 10 }), /最多/);
  assert.doesNotThrow(() => M.saveOwn({ ...M.seller.get().own[0], price: 20 }), "改舊的不受影響");
});

/* ---------- 照片 ---------- */

const PIC = (n) => "data:image/jpeg;base64," + "A".repeat(Math.max(4, n - 23));

test("照片：讀不出來的、太大的、放滿的都會說原因，原本的照片不會不見", () => {
  assert.equal(M.savePic("logo", "https://example.com/a.jpg").code, "bad", "只收這台裝置壓好的圖");
  assert.equal(M.savePic("logo", "data:text/html;base64,AAAA").code, "bad");
  assert.equal(M.savePic("logo", 'data:image/jpeg;base64,AAAA" onerror="x').code, "bad");
  assert.equal(M.savePic("logo", PIC(M.LIMIT.picOne + 1)).code, "big");
  assert.equal(M.savePic("logo", PIC(300)).ok, true);
  let n = 0;
  while (M.savePic(`own-${n}`, PIC(M.LIMIT.picOne)).ok) n += 1;
  const full = M.savePic("own-x", PIC(M.LIMIT.picOne));
  assert.deepEqual([full.ok, full.code], [false, "full"]);
  assert.ok(n >= 8, `至少放得下 ${n} 張最大的`);
  assert.equal(M.savePic("own-0", PIC(M.LIMIT.picOne)).ok, true, "換掉舊的那張不算多一張");
  assert.equal(M.picOf("logo"), PIC(300));
  M.dropPic("own-0");
  assert.equal(M.picOf("own-0"), "");
});

test("照片：這台裝置真的沒空間時要說，不能假裝存好了", () => {
  const box = new Map(); let room = 3000;
  globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, removeItem: (k) => box.delete(k), setItem(k, v) { if (String(v).length > room) throw new Error("QuotaExceededError"); box.set(k, String(v)); } };
  try {
    assert.equal(M.savePic("logo", PIC(500)).ok, true);
    const no = M.savePic("cover", PIC(5000));
    assert.deepEqual([no.ok, no.code], [false, "device"]);
    assert.match(no.why, /沒有存進去/);
    assert.deepEqual([M.picOf("cover"), M.picOf("logo")], ["", PIC(500)]);
    room = 0;                                    // 整台都不能存（無痕模式）：這次打開還看得到，不擋他
    assert.equal(M.savePic("cover", PIC(5000)).ok, true);
  } finally { delete globalThis.localStorage; }
});

test("沒有照片的商品：每個分類都畫得出小卡，同一件每次都一樣，名字不會混進圖裡", () => {
  for (const cat of OWN_CATS) {
    const url = tileOf({ id: "own-1", name: '<script>"小熊"', cat });
    assert.match(url, /^data:image\/svg\+xml,/);
    assert.equal(url, tileOf({ id: "own-1", name: '<script>"小熊"', cat }));
    assert.ok(!decodeURIComponent(url).includes("script") && !/undefined|NaN/.test(url), cat);
  }
  assert.ok(tileOf({}).length < 5000);
});

/* ---------- 裝潢 ---------- */

test("裝潢：不認得的選項換回預設、七段各一個、字數和主打有上限", () => {
  const D = L.DEFAULT_LOOK;
  for (const junk of [undefined, null, 5, "壞掉", [], { style: 9, color: "url(x)", layout: {}, word: null, logo: 3, cover: [], sections: "x", notice: 5, about: {}, featured: "x" }]) {
    assert.deepEqual(L.fixLook(junk), L.fixLook(D), JSON.stringify(junk));
  }
  const x = L.fixLook({ sections: [{ id: "line", on: false }, { id: "line", on: true }, { id: "all", on: false }, { id: "駭客", on: true }, null], notice: "字".repeat(500), about: "🙂".repeat(500), featured: ["a", "a", "b", "c", "d", "e", 5, ""], logo: { text: "小美選物" } });
  assert.equal(x.sections.length, L.SECTIONS.length);
  assert.equal(new Set(x.sections.map((s) => s.id)).size, L.SECTIONS.length);
  assert.deepEqual(x.sections.slice(0, 2), [{ id: "line", on: false }, { id: "all", on: true }], "全部商品關不掉");
  assert.deepEqual([[...x.notice].length, [...x.about].length], [L.LOOK_LIMIT.notice, L.LOOK_LIMIT.about]);
  assert.ok(!/\uFFFD|[\uD800-\uDBFF]$/.test(x.about), "表情符號不會被切一半");
  assert.deepEqual(x.featured, ["a", "b", "c", "d"]);
  assert.equal(x.logo.text, "小美");
  assert.deepEqual(L.fixLook(x), x, "修過的再修一次不會變");
});

test("裝潢：換風格、排順序、開關、回到一開始，都可以復原，寫好的字不會不見", () => {
  assert.ok(L.STYLES.length >= 4 && L.PRESETS.length >= 6);
  for (const p of L.PRESETS) {
    M.resetSeller(); M.setLook({ notice: "週日結單", featured: ["p001"] });
    const before = M.applyPreset(p.id), now = M.seller.get().look;
    assert.deepEqual([now.style, now.color, now.layout, now.logo.shape, now.cover.pattern], [p.style, p.color, p.layout, p.shape, p.pattern], `「${p.name}」每個選項都要認得`);
    assert.equal(L.presetOf(now), p.id);
    assert.deepEqual([now.notice, now.featured], ["週日結單", ["p001"]]);
    M.setLook(before);
    assert.deepEqual(M.seller.get().look, before);
  }
  const ids = () => M.seller.get().look.sections.map((s) => s.id);
  const first = ids();
  M.setLook((k) => ({ sections: L.moveSection(k.sections, first[1], -1) }));
  assert.deepEqual(ids().slice(0, 2), [first[1], first[0]]);
  M.setLook((k) => ({ sections: L.moveSection(k.sections, first[1], -1) }));
  assert.deepEqual(ids().slice(0, 2), [first[1], first[0]], "最上面的不能再往上");
  M.setLook((k) => ({ sections: L.showSection(L.showSection(k.sections, "all", false), "how", false) }));
  assert.deepEqual(M.seller.get().look.sections.filter((s) => !s.on).map((s) => s.id).sort(), ["about", "how"]);
  M.setLook({ about: "關於我" });
  const kept = M.resetLook();
  assert.deepEqual([ids(), M.seller.get().look.about], [first, "關於我"]);
  M.setLook(kept);
  assert.equal(ids()[0], first[1]);
  assert.equal(L.monoText(M.seller.get().look, "  小美選物"), "小");
  assert.equal(L.monoText(M.seller.get().look, ""), "店");
});

/* ---------- 存下來的資料壞掉 ---------- */

test("存下來的資料亂七八糟：修好就能用，好的不會被丟掉", () => {
  const good = own({ name: "小熊" });
  order([["p001", 2]]);
  M.listOne("p001", {}, NOW);
  const s = JSON.parse(JSON.stringify(M.seller.get()));
  M.seller.load({ ...s,
    store: { name: "店".repeat(99), lineId: 5, intro: null, open: "yes" },
    formulas: [null, { id: "f-std", mode: "times", value: 1.5, round: "怪" }, { id: "f-std", mode: "plus", value: 5 }, { id: "x", mode: "炸", value: 1 }, { id: "y", mode: "plus", value: -9 }],
    sources: [{ id: "jp-now", formulaId: "沒有" }, "x"], platforms: [{ id: "line", on: "x", feePct: 900, feeFix: -3 }, { id: "駭客", on: true }], pickups: [{ id: "711", fee: "abc" }, 7],
    own: [good, good, { ...good, id: "own-b", price: "150", stock: -4, colors: "紅", from: "火星", kind: 3, cat: "?" }, { id: "own-c", name: "沒有價格" }, { id: "p001", name: "冒充", price: 5 }, null, 3],
    listings: [...s.listings, { ...s.listings[0], id: "L2" }, { id: "L3", itemId: "own-沒了", on: true }, { id: "L4", itemId: "own-b", on: true, platforms: "line", formulaId: 7, priceOverride: "x" }, null, { id: "L5" }],
    plusOnes: [{ id: "a", listingId: s.listings[0].id, who: 5, qty: 2.4 }, { id: "a", listingId: s.listings[0].id, who: "重複", qty: 1 }, { id: "b", listingId: "沒有", who: "x", qty: 1 }, { id: "c", listingId: s.listings[0].id, who: "y", qty: 0 }, "z"],
    sold: { p001: { qty: "x" }, p003: 5, p005: { qty: 3, order: 9 } }, deadlineText: 5, look: { style: "沒有", featured: 3 } });
  const t = M.seller.get();
  assert.deepEqual([[...t.store.name].length, t.store.lineId, t.store.intro, t.store.open], [20, "", "", false]);
  assert.deepEqual(t.formulas.map((f) => [f.id, f.round]), [["f-std", "none"]]);
  assert.ok(t.sources.length === 6 && t.sources.every((x) => x.formulaId === "f-std"));
  assert.equal(t.platforms.length, 6);
  assert.deepEqual([t.platforms[0].on, t.platforms[0].feePct, t.platforms[0].feeFix, t.pickups.length, t.pickups[0].fee], [true, 60, 0, 3, 60]);
  assert.deepEqual(t.own.map((o) => [o.id, o.price, o.stock, o.from, o.kind]), [[good.id, 480, 5, "tw", "now"], ["own-b", 150, 0, "tw", "now"]]);
  assert.deepEqual(t.listings.map((l) => [l.itemId, l.formulaId, l.priceOverride]), [["p001", "f-std", undefined], ["own-b", "f-std", undefined]]);
  assert.deepEqual(t.plusOnes.map((p) => [p.who, p.qty, p.state]), [["（沒寫名字）", 2, "ok"]]);
  assert.deepEqual(t.sold, { p005: { qty: 3, order: "" } });
  assert.deepEqual([t.deadlineText, t.look.style], ["", L.DEFAULT_LOOK.style]);
  assert.doesNotThrow(() => { M.listingsView(); M.rollup(NOW); M.stats(); M.samplePlusOnes(); M.parsePlusOnes("小安 +1 小熊"); });
  // 整個不是物件、舊版存的資料（沒有這次新加的欄位）也開得起來
  M.seller.load("壞掉"); assert.equal(M.seller.get().store.open, false);
  const { own: a, sold: b, look: c, ...older } = s;
  M.seller.load(older);
  assert.deepEqual([M.seller.get().own, M.seller.get().look.style, M.seller.get().listings.length], [[], L.DEFAULT_LOOK.style, 1]);
});

test("照片的資料壞掉：只留得出圖的", () => {
  M.pics.load({ map: { logo: PIC(100), cover: "javascript:alert(1)", "own-1": 5, "own-2": "data:image/svg+xml,x" } });
  assert.deepEqual(Object.keys(M.pics.get().map), ["logo"]);
  M.resetSeller();
  assert.deepEqual(M.pics.get().map, {});
});

/* ---------- 客人看得到的字 ---------- */

test("客人看到的文案：各平台、公告、分享，兩種商品都沒有進貨價、批發條件、代號；台灣現貨只有自己的商品才寫", () => {
  M.resetSeller(); M.seedSeller(NOW);
  const abroad = own({ name: "東京帶回的杯子", from: "jp", kind: "pre", shipText: "1 月中旬", cost: 333, desc: "陶瓷杯\n\n可以微波\n附盒子\n第四行" });
  M.listOne(abroad.id, {}, NOW);
  const { store, deadlineText } = M.seller.get(), views = M.listingsView({ onlyOn: true });
  const TERMS = /批發|叫貨|湊|起批|整箱|廠商|ZOAR|p0\d\d|own-|w\d\d/;
  const clean = (text, label) => {
    assert.ok(P.copyIsClean(text), `${label}：\n${text}`);
    assert.ok(!FORBIDDEN.test(text) && !TERMS.test(text) && !SIMPLIFIED.test(text) && !/undefined|null|NaN/.test(text), `${label}：\n${text}`);
    assert.ok(!/\n\n\n/.test(text) && text === text.trim(), `${label} 空行不整齊：\n${text}`);
  };
  for (const v of views) for (const p of F.DEFAULT_PLATFORMS) {
    const text = P.postCopy({ item: v.item, price: v.price, deadlineText, choices: M.choicesOf(v.item) }, p, store), where = `${v.item.name}／${p.id}`;
    clean(text, where);
    if (v.cost) assert.ok(!text.includes(`NT$${v.cost.toLocaleString("en-US")}`), `${where} 印出進貨價`);
    assert.equal(/台灣現貨/.test(text.replace(/不是台灣現貨/g, "")), !!v.item.own && v.item.origin === "tw", where);
    if (v.item.own) assert.ok(!/正版/.test(text), `${where} 自己的商品不能寫正版`);
  }
  const cup = P.postCopy({ item: M.itemOf(abroad.id), price: 480, choices: [] }, F.DEFAULT_PLATFORMS[1], store);
  assert.match(cup, /📌 日本預購（不是台灣現貨）\n📌 預購，1 月中旬出貨\n📌 陶瓷杯\n📌 可以微波\n📌 附盒子\n/);
  assert.ok(!cup.includes("第四行"), "介紹最多三行");
  const rows = views.map((v) => ({ item: v.item, price: v.price, deadlineText }));
  clean(P.groupNotice(rows, store), "公告");
  assert.match(P.groupNotice(rows.filter((r) => !r.item.own), store), /都不是台灣現貨/);
  assert.match(P.groupNotice(rows, store), /有些從國外來，不是台灣現貨/);
  assert.ok(!/台灣現貨/.test(P.groupNotice(rows.filter((r) => r.item.own && r.item.origin === "tw"), store)));
  for (const word of L.WORDS) {
    const link = "https://shop.test/app/?m=abcdefghjkmn";
    const text = P.shareText({ store, count: 3, deadlineText, word: word.id, url: link });
    clean(text, word.id);
    const lines = text.split("\n");
    assert.equal(lines[0], store.name, "店名自己一行");
    assert.equal(lines[lines.indexOf("LINE ID") + 1], store.lineId, "LINE ID 自己一行");
    assert.equal(lines.at(-1), link, "商城連結自己一行、放最後");
    assert.equal(lines.at(-2), "直接逛、直接下單");
    assert.ok(!/https?:/.test(P.shareText({ store, count: 3, deadlineText, word: word.id })), "沒有真的連結就不放網址（示範網址不寫進要貼出去的文字）");
  }
  // 開團公告、各平台的貼文：有這個商品的連結就放最後一段；蝦皮、賣貨便、IG 不放（那些平台不給放外面的連結，或點不了）
  const link = "https://shop.test/app/?m=abcdefghjkmn&p=Labc1234";
  assert.deepEqual(P.groupNotice(rows, store, { url: link }).split("\n").slice(-2), ["直接下單", link]);
  assert.ok(!/https?:/.test(P.groupNotice(rows, store)));
  for (const p of M.seller.get().platforms) {
    const text = P.postCopy({ ...rows[0], link }, p, store), has = text.includes(link), want = !["shopee", "myship", "ig"].includes(p.style || p.id);
    assert.equal(has, want, `${p.name} 的貼文${want ? "要有" : "不放"}連結`);
    if (has) assert.deepEqual(text.split("\n").slice(-2), ["直接下單", link]);
    assert.ok(!/https?:/.test(P.postCopy(rows[0], p, store)), "沒有連結就不放");
  }
});

test("示範商城：上架的都真的叫過貨、付過款，再加兩件自己的；看得到夠賣、賣完、要再叫三種樣子", () => {
  M.resetSeller();
  assert.equal(S.listOrders().length, 0);
  assert.equal(M.seedSeller(NOW), true);
  assert.equal(M.seedSeller(NOW), false, "不會重複開店");
  const views = M.listingsView();
  assert.equal(views.filter((v) => v.item.own).length, 2);
  for (const v of views) {
    assert.equal(v.paused, null);
    if (v.item.own) continue;
    const { orderId, qty } = M.canList(v.item);
    assert.ok(STATUS.indexOf(S.getOrder(orderId).status) >= STATUS.indexOf("已付款") && qty > 0, v.item.name);
  }
  const rooms = views.filter((v) => !v.item.own).map((v) => v.room);
  assert.ok(rooms.some((r) => r.left > 0) && rooms.some((r) => r.left === 0 && !r.over) && rooms.some((r) => r.over > 0));
  assert.ok(M.stats().more > 0 && M.stats().pieces > 5);
  assert.notDeepEqual(M.seller.get().look, L.DEFAULT_LOOK, "示範的店是裝潢過的");
});

/* ---------- 舊手機也要打得開 ---------- */

test("我的商城的程式沒有舊 iPhone 看不懂的正規式（iOS 16.4 以前讀到「往前看」，整個 app 會是空白的）", () => {
  const files = [...["seller", "copy", "formula", "session", "catalog"].map((f) => `js/data/${f}.js`), ...readdirSync(ROOT + "js/seller").map((f) => `js/seller/${f}`), "js/shop/product.js"];
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotMatch(readFileSync(ROOT + f, "utf8"), /\(\?<[=!]/, f);
});
