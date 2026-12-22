// 我的商城：定價公式、平台手續費、一鍵上架、整理喊單、文案
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, FORBIDDEN, ready } from "./helpers.mjs";
import { getItem, listItems } from "../js/data/catalog.js";
import * as F from "../js/data/formula.js";
import * as C from "../js/data/copy.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";

await ready();
const jp = listItems({ line: "jp" }).filter((i) => !i.clr);
const SHOPEE = F.DEFAULT_PLATFORMS.find((p) => p.id === "shopee");
beforeEach(() => { S.resetSession(); M.resetSeller(); });

test("公式三種算法", () => {
  const times = F.applyFormula({ mode: "times", value: 1.4, round: "none" }, { cost: 320 });
  assert.equal(times.price, 448);
  assert.equal(times.profit, 128);
  const plus = F.applyFormula({ mode: "plus", value: 60, round: "none" }, { cost: 320 });
  assert.equal(plus.price, 380);
  const margin = F.applyFormula({ mode: "margin", value: 30, round: "none" }, { cost: 350 });
  assert.equal(margin.price, 500);
  assert.equal(Math.round(margin.margin * 100), 30);
});

test("尾數處理：進位到 10、尾數 9、尾數 90", () => {
  const at = (round, cost) => F.applyFormula({ mode: "times", value: 1.4, round }, { cost }).price;
  assert.equal(at("up10", 320), 450);
  assert.equal(at("end9", 320), 449);
  assert.equal(at("end90", 320), 490);
  assert.equal(at("up10", 500), 700, "剛好整數不再往上跳");
  assert.equal(at("end9", 635), 889);
  for (const cost of [57, 133, 320, 799, 2710]) for (const round of Object.keys(F.ROUNDS)) assert.ok(at(round, cost) >= Math.ceil(cost * 1.4), `${round} ${cost} 不能比公式算出來的少`);
});

test("平台手續費會補回去：扣完手續費，賺的跟沒手續費時差不多", () => {
  const f = { mode: "times", value: 1.4, round: "none" };
  const plain = F.applyFormula(f, { cost: 320 });
  const shopee = F.applyFormula(f, { cost: 320, platform: SHOPEE });
  assert.equal(shopee.price, 510);                 // 448 ÷ (1 − 12%) = 509.09 → 510
  assert.equal(shopee.fee, 61);
  assert.ok(shopee.profit >= plain.profit && shopee.profit - plain.profit <= 2);
  assert.ok(shopee.steps.some((s) => /蝦皮手續費 12%/.test(s)));
  const fixed = F.applyFormula(f, { cost: 320, platform: { name: "某平台", feePct: 0, feeFix: 15 } });
  assert.equal(fixed.price, 463);
});

test("每個至少賺多少、賠錢與薄利的提醒", () => {
  const f = F.DEFAULT_FORMULAS.find((x) => x.id === "f-std");
  const cheap = F.applyFormula(f, { cost: 57 });
  assert.ok(cheap.profit >= 40, "便宜的商品也至少賺 NT$40");
  assert.ok(cheap.steps.some((s) => /至少要賺/.test(s)));
  assert.match(F.profitAt(300, { cost: 320 }).warn, /賠錢/);
  assert.match(F.profitAt(360, { cost: 320 }).warn, /利潤只有 11%/);
  assert.equal(F.profitAt(500, { cost: 320 }).warn, undefined);
});

test("算式每一步都是白話、只有新台幣", () => {
  for (const f of F.DEFAULT_FORMULAS) {
    const r = F.applyFormula(f, { cost: 320, platform: SHOPEE });
    assert.ok(r.steps.length >= 2);
    for (const s of r.steps) { assert.match(s, /NT\$/); assert.ok(!/NaN|undefined|Infinity/.test(s)); }
    assert.ok(F.formulaText(f).length > 0);
  }
});

test("貨源：照出貨國和現貨／預購分", () => {
  assert.equal(F.sourceOf(jp.find((i) => i.origin === "jp" && i.stock === "now")), "jp-now");
  assert.equal(F.sourceOf(jp.find((i) => i.origin === "jp" && i.stock === "pre")), "jp-pre");
  assert.equal(F.sourceOf(jp.find((i) => i.origin === "kr")), "kr");
  assert.equal(F.sourceOf(jp.find((i) => i.origin === "cn")), "cn");
  assert.equal(F.sourceOf(listItems({ line: "women" })[0]), "women");
  assert.equal(F.sourceOf(getItem("d01")), "daigou");
  assert.deepEqual(F.DEFAULT_SOURCES.map((s) => s.id), ["jp-now", "jp-pre", "kr", "cn", "women", "daigou"]);
});

test("開店：要取店名；選公式和平台", () => {
  assert.equal(M.seller.get().store.open, false);
  assert.throws(() => M.setupStore({ name: "  " }), /取個名字/);
  M.setupStore({ name: "測試小舖", lineId: "@test", presetId: "f-thin", platformIds: ["line", "shopee"] });
  const s = M.seller.get();
  assert.equal(s.store.open, true);
  assert.equal(s.store.name, "測試小舖");
  assert.deepEqual(M.platformsOn().map((p) => p.id), ["line", "shopee"]);
  assert.equal(s.listings.length, 0);
});

test("一鍵上架：照貨源套公式，進貨價就是他的會員價", () => {
  M.setupStore({ name: "測試小舖" });
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now" && i.v < i.g);
  assert.equal(M.costOf(it), it.g, "一般會員的進貨價是一般價");
  const l = M.listOne(it.id, {}, NOW);
  assert.equal(l.on, true);
  assert.equal(M.isListed(it.id), true);
  assert.equal(M.formulaFor(it).id, "f-std");
  const view = M.listingsView().find((v) => v.item.id === it.id);
  assert.equal(view.cost, it.g);
  assert.equal(view.price, F.applyFormula(M.getFormula("f-std"), { cost: it.g }).price);
  assert.equal(view.profit, view.price - it.g);
  assert.equal(M.listOne(it.id).id, l.id, "同一個商品不會上兩次");
  assert.equal(M.seller.get().listings.length, 1);
  S.setTier("vip", NOW);
  assert.equal(M.costOf(it), it.v, "升 VIP 之後進貨價變便宜，利潤跟著變");
  assert.ok(M.listingsView()[0].cost === it.v);
});

test("各平台售價不同：有手續費的平台會貴一點", () => {
  M.setupStore({ name: "測試小舖", platformIds: ["line", "shopee"] });
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now");
  const l = M.listOne(it.id);
  const line = M.priceOfListing(l, "line"), shopee = M.priceOfListing(l, "shopee");
  assert.ok(shopee.price > line.price);
  assert.ok(shopee.fee > 0 && line.fee === 0);
  M.setPlatform("shopee", { feePct: 0 });
  assert.equal(M.priceOfListing(M.getListing(l.id), "shopee").price, line.price);
});

test("自己改價、恢復照公式、下架與復原", () => {
  M.setupStore({ name: "測試小舖" });
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now");
  const l = M.listOne(it.id);
  const auto = M.priceOfListing(l).price;
  M.setPrice(l.id, auto + 50);
  assert.equal(M.priceOfListing(M.getListing(l.id)).price, auto + 50);
  assert.equal(M.priceOfListing(M.getListing(l.id)).profit, auto + 50 - M.costOf(it));
  M.setPrice(l.id, null);
  assert.equal(M.priceOfListing(M.getListing(l.id)).price, auto);
  M.toggleListing(l.id);
  assert.equal(M.isListed(it.id), false);
  const kept = M.getListing(l.id);
  M.unlist(l.id);
  assert.equal(M.getListing(l.id), undefined);
  M.restoreListing(kept);
  assert.equal(M.getListing(l.id).id, l.id);
});

test("不能上架的會說原因", () => {
  M.setupStore({ name: "測試小舖" });
  const q = listItems({ line: "women" }).find((i) => i.quote);
  assert.equal(M.canList(q).ok, false);
  assert.match(M.canList(q).why, /私訊報價/);
  assert.throws(() => M.listOne(q.id), /私訊報價/);
  assert.match(M.canList(getItem("d02")).why, /自己在官網買/);
  assert.equal(M.canList(getItem("d01")).ok, true);
  assert.equal(M.listMany([q.id, jp[0].id, jp[1].id]), 2);
});

test("公式可以新增、修改；不合理的數字會被擋", () => {
  M.setupStore({ name: "測試小舖" });
  assert.throws(() => M.saveFormula({ name: "", mode: "times", value: 1.5, round: "up10" }), /取個名字/);
  assert.throws(() => M.saveFormula({ name: "賠本", mode: "times", value: 0.8, round: "up10" }), /倍率小於 1 會賠錢/);
  assert.throws(() => M.saveFormula({ name: "太貪心", mode: "margin", value: 95, round: "up10" }), /89%/);
  const f = M.saveFormula({ name: "我的高毛利", mode: "times", value: 2, round: "end9" });
  assert.ok(M.getFormula(f.id));
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now");
  M.setSourceFormula("jp-now", f.id);
  assert.equal(M.preview(it).price, F.applyFormula(f, { cost: M.costOf(it) }).price);
  M.saveFormula({ ...f, value: 3 });
  assert.equal(M.getFormula(f.id).value, 3);
  M.removeFormula(f.id);
  assert.equal(M.formulaFor(it).id !== f.id, true, "刪掉的公式，貨源會換回還在的公式");
});

test("整理喊單：看得懂常見寫法，取消和看不懂的會標出來", () => {
  M.seedSeller(NOW);
  M.clearPlusOnes();
  const views = M.listingsView({ onlyOn: true });
  assert.equal(views.length, 6);
  const rows = M.parsePlusOnes(M.samplePlusOnes());
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.slice(0, 3).map((r) => [r.who, r.qty]), [["小安", 2], ["阿哲", 1], ["Mia", 1]]);
  assert.equal(rows[5].qty, 2, "「2個」也看得懂");
  assert.equal(rows[6].cancel, true);
  assert.equal(rows[7].unknown, true);
  assert.match(rows[7].why, /沒寫要哪一個/);
  assert.equal(rows[8].unknown, true);
  assert.match(rows[8].why, /找不到這個商品/);
  assert.ok(rows.slice(0, 7).every((r) => r.listingId && r.itemName));
  assert.equal(M.parsePlusOnes("").length, 0);
  assert.equal(M.parsePlusOnes("\n\n   \n").length, 0);
});

test("喊單彙總：每個商品幾個、還差幾個湊滿一個單位、每個客人多少錢", () => {
  M.seedSeller(NOW);
  M.clearPlusOnes();
  assert.equal(M.addPlusOnes(M.parsePlusOnes(M.samplePlusOnes()), NOW), 7);
  const r = M.rollup();
  assert.ok(r.byItem.length >= 2);
  for (const x of r.byItem) {
    assert.equal(x.box % x.unit, 0);
    assert.ok(x.box >= x.qty && x.box - x.qty === x.short, "要訂的數量會湊成訂購單位的倍數");
  }
  assert.equal(r.pieces, r.byItem.reduce((n, x) => n + x.qty, 0));
  assert.equal(r.toOrder, r.byItem.reduce((n, x) => n + x.box, 0));
  assert.equal(r.total, r.byBuyer.reduce((n, x) => n + x.total, 0));
  assert.ok(!r.byBuyer.find((x) => x.who === "小安"), "小安取消了，不在名單上");
  const st = M.stats();
  assert.equal(st.pieces, r.pieces);
});

test("彙總好一鍵加進 ZOARÉ 購物車", () => {
  M.seedSeller(NOW);
  const r = M.rollup();
  const out = M.rollupToCart();
  assert.equal(out.added, r.byItem.filter((x) => x.box > 0).length);
  const lines = S.cartLines();
  assert.equal(lines.reduce((n, l) => n + l.qty, 0), r.toOrder);
});

test("文案：有排版、只有新台幣、沒有不能給客人看的字", () => {
  M.seedSeller(NOW);
  const store = M.seller.get().store;
  for (const v of M.listingsView()) {
    for (const p of F.DEFAULT_PLATFORMS) {
      const text = C.postCopy({ item: v.item, price: v.price, deadlineText: "週日 23:59" }, p, store);
      assert.ok(C.copyIsClean(text), `${p.id}：${text}`);
      assert.ok(!FORBIDDEN.test(text), `${p.id} 出現不能給客人看的字`);
      assert.match(text, /NT\$[\d,]+/);
      const lines = text.split("\n");
      assert.ok(lines[0].trim().length > 0 && lines.length >= 4, "標題自己一行");
      if (p.style !== "shopee" && p.style !== "myship") {
        assert.ok(text.includes("\n\n"), `${p.id} 段落之間要空一行`);
        assert.ok(lines.some((l) => l.trim() === `LINE：${store.lineId}` || l.trim() === store.lineId || /^LINE(｜|：| )/.test(l.trim())), `${p.id} LINE ID 自己一行：\n${text}`);
      }
      assert.match(text, /日本|韓國|中國/, "要寫出貨國");
    }
  }
  const notice = C.groupNotice(M.listingsView().slice(0, 3).map((v) => ({ item: v.item, price: v.price })), store);
  assert.ok(C.copyIsClean(notice) && notice.split("\n").length >= 5);
});
