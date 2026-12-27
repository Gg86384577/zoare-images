// 我的商城：定價公式、平台手續費、一鍵上架、整理喊單、文案
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, FORBIDDEN, ready } from "./helpers.mjs";
import { getItem, listItems } from "../js/data/catalog.js";
import * as F from "../js/data/formula.js";
import * as C from "../js/data/copy.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import { priceOf } from "../js/data/rules.js";

await ready();
const jp = listItems({ line: "jp" }).filter((i) => !i.clr);
const SHOPEE = F.DEFAULT_PLATFORMS.find((p) => p.id === "shopee");
beforeEach(() => { S.resetSession(); S.setTier("vip"); M.resetSeller(); });      // 只有 VIP 可以開自己的商城（老闆 12/24），所以這裡的人都是 VIP
/** 上架要先叫過貨：直接放一張已經確認收款的訂單進去（每款 qty 件，價格照現在的會員等級；unit 有給就用那個單價） */
function paid(ids, qty = 24, unit = 0) {
  S.session.set((s) => { const at = NOW + s.orders.length; return { ...s, orders: [{ id: `ZT${s.orders.length}`, line: getItem(ids[0]).line, at, status: "已付款", times: {}, groups: [], total: 0,
    lines: ids.map((id) => { const price = unit || priceOf(getItem(id), S.liveTier()); return { id, name: getItem(id).name, qty, price, sub: price * qty }; }) }, ...s.orders] }; });
}
/** 叫好貨、直接上架 */
const put = (id) => { paid([id]); return M.listOne(id, {}, NOW); };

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

test("有手續費的平台：不管哪個公式、哪種尾數、進貨價多少，扣完手續費都不會賺得比不收手續費的地方少", () => {
  const f = { mode: "times", value: 1.4, round: "end9", minProfit: 0 }, plain = F.applyFormula(f, { cost: 300 }), shopee = F.applyFormula(f, { cost: 300, platform: SHOPEE });
  assert.deepEqual([plain.price, plain.profit, shopee.price, shopee.profit], [429, 129, 489, 130]);          // 以前補的是 420 那個數字，尾數多收的 9 元被手續費吃掉
  assert.ok(shopee.steps.some((s) => /429.*不收手續費的地方賣這個價/.test(s)), "先收好尾數再補，算式也寫得出來");
  for (const how of [{ mode: "times", value: 1.2 }, { mode: "times", value: 1.65 }, { mode: "plus", value: 45 }, { mode: "margin", value: 25 }]) for (const round of Object.keys(F.ROUNDS)) for (let cost = 31; cost < 3000; cost += 67) {
    const x = { ...how, round, minProfit: 0 }, a = F.applyFormula(x, { cost });
    for (const platform of [SHOPEE, { name: "甲", feePct: 5.5, feeFix: 0 }, { name: "乙", feePct: 0, feeFix: 30 }, { name: "丙", feePct: 18, feeFix: 10 }]) {
      const b = F.applyFormula(x, { cost, platform });
      if (how.mode !== "margin") assert.ok(b.profit >= a.profit, `${JSON.stringify(x)} 進貨 ${cost} 在${platform.name}：${b.profit} 不能比 ${a.profit} 少`);
      assert.ok(b.price >= a.price && b.profit > 0, "有手續費的平台只會賣貴一點");
    }
  }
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

test("一鍵上架：照貨源套公式，進貨價就是他叫貨時真的付的價格", () => {
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now" && i.v < i.g);
  S.setTier("gen");                                // 還是一般會員的時候就叫過貨（那時候還不能開商城）
  assert.equal(M.costOf(it), it.g, "還沒叫貨：先給看現在去叫要多少（一般會員是一般價）");
  paid([it.id]);
  assert.throws(() => M.setupStore({ name: "測試小舖" }), /VIP 才能開自己的商城/, "一般會員開不了店");
  assert.equal(M.canList(it, NOW).code, "vip", "叫過貨也一樣，要 VIP 才能上架");
  S.setTier("vip");                                // 升 VIP 才能開店；之前用一般價付的貨照樣可以上架
  M.setupStore({ name: "測試小舖" });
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
  assert.equal(M.costOf(it), it.g, "升 VIP 不會讓已經付過錢的貨變便宜");
  paid([it.id]);
  assert.equal(M.costOf(it), it.v, "用 VIP 價再叫一次，進貨價就照最近這次的");
  assert.ok(M.listingsView()[0].cost === it.v);
});

test("各平台售價不同：有手續費的平台會貴一點", () => {
  M.setupStore({ name: "測試小舖", platformIds: ["line", "shopee"] });
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now");
  paid([it.id]);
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
  paid([it.id]);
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
  assert.equal(M.canList(q, NOW).ok, false);
  assert.match(M.canList(q, NOW).why, /私訊報價/);
  assert.throws(() => M.listOne(q.id), /私訊報價/);
  assert.match(M.canList(getItem("d02"), NOW).why, /自己在官網買/);
  assert.match(M.canList(getItem("d01"), NOW).why, /先叫貨/, "代購也要先叫過貨");
  paid(["d01"], 1);
  assert.equal(M.canList(getItem("d01"), NOW).ok, true);
  assert.equal(M.listMany([q.id, jp[0].id, jp[1].id]), 0, "都沒叫過，一款都上不了");
  paid([jp[0].id, jp[1].id]);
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
  assert.ok(views.length >= 8 && views.filter((v) => v.item.own).length === 2, "示範商城：叫過貨的加上兩件自己的商品");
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
  const r = M.rollup(NOW);
  assert.ok(r.byItem.length >= 2);
  for (const x of r.byItem) {
    assert.equal(x.box % x.unit, 0);
    assert.equal(x.more, Math.max(0, x.qty - (x.room.have ?? Infinity)), "只有喊超過手上貨的才要再叫");
    assert.ok(x.box >= x.more && x.box - x.more === x.short, "要叫的數量會湊成訂購單位的倍數");
  }
  assert.ok(r.byItem.some((x) => x.more > 0) && r.byItem.some((x) => x.more === 0), "示範裡看得到夠賣的，也看得到要再叫的");
  assert.equal(r.pieces, r.byItem.reduce((n, x) => n + x.qty, 0));
  assert.equal(r.toOrder, r.byItem.reduce((n, x) => n + x.box, 0));
  assert.equal(r.total, r.byBuyer.reduce((n, x) => n + x.total, 0));
  assert.ok(!r.byBuyer.find((x) => x.who === "小安"), "小安取消了，不在名單上");
  const st = M.stats();
  assert.equal(st.pieces, r.pieces);
});

test("彙總好一鍵加進 ZOARÉ 購物車", () => {
  M.seedSeller(NOW);
  const r = M.rollup(NOW);
  const out = M.rollupToCart(NOW);
  assert.equal(out.added, r.byItem.filter((x) => x.box > 0).length);
  assert.ok(out.added < r.byItem.length, "手上的貨夠的不會再叫一次");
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
      assert.match(text, v.item.own ? /台灣/ : /日本|韓國|中國/, "要寫出貨國");
    }
  }
  const notice = C.groupNotice(M.listingsView().slice(0, 3).map((v) => ({ item: v.item, price: v.price })), store);
  assert.ok(C.copyIsClean(notice) && notice.split("\n").length >= 5);
});

/* ---------- 邏輯檢查後補的回歸測試（M1–M16） ---------- */

// 固定六款來測喊單（品名寫死在測試裡，才看得出留言對到哪一款）
const SHOP = ["p043", "p011", "p032", "p059", "p039", "p001"];
function shop() {
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  for (const id of SHOP) put(id);
  return Object.fromEntries(SHOP.map((id) => [id, M.listingOf(id).id]));
}
const idOf = (row) => M.getListing(row.listingId)?.itemId;
const buyers = () => Object.fromEntries(M.rollup(NOW).byBuyer.map((b) => [b.who, b.qty]));
const record = (text) => M.addPlusOnes(M.parsePlusOnes(text).filter((r) => !r.unknown), NOW);

test("整理喊單：全形的數字和加號（＋２、ｘ３、２個）數量和名字都算對", () => {
  shop();
  const rows = M.parsePlusOnes(["小安 +２ 拉拉熊 串珠雙吊飾", "阿哲 ＋３ 拉拉熊 串珠雙吊飾", "Mia ＋１２ 史努比 矽膠小收納包", "Vivi 拉拉熊吊飾 ｘ３", "糖糖媽 拉拉熊吊飾 ２個"].join("\n"));
  assert.deepEqual(rows.map((r) => [r.who, r.qty, idOf(r)]), [["小安", 2, "p043"], ["阿哲", 3, "p043"], ["Mia", 12, "p032"], ["Vivi", 3, "p043"], ["糖糖媽", 2, "p043"]]);
  assert.ok(rows.every((r) => !r.unknown));
});

test("整理喊單：一行喊兩款會拆成兩筆；拆不開就整行標出來，不會記成一筆錯的", () => {
  shop();
  const front = M.parsePlusOnes("小安 +1 拉拉熊 串珠雙吊飾 +3 三麗鷗雙隻毛絨掛件");
  assert.deepEqual(front.map((r) => [r.who, r.qty, idOf(r)]), [["小安", 1, "p043"], ["小安", 3, "p011"]], "「+1 品名 +3 品名」");
  const back = M.parsePlusOnes("阿哲 拉拉熊 串珠雙吊飾 2個 寶可夢 扁平束口袋 5個\nVivi：拉拉熊吊飾+1 史努比收納包+2");
  assert.deepEqual(back.map((r) => [r.who, r.qty, idOf(r)]), [["阿哲", 2, "p043"], ["阿哲", 5, "p039"], ["Vivi", 1, "p043"], ["Vivi", 2, "p032"]], "「品名 2個 品名 5個」「品名+1 品名+2」");
  for (const line of ["小安 +1 拉拉熊 串珠雙吊飾 +2 恐龍造型杯", "Mia +2 動物森友會 呂游、寶可夢 束口袋", "Mia +2 拉拉熊吊飾 寶可夢束口袋", "小安 取消 拉拉熊 1個 寶可夢束口袋 2個"]) {
    const rows = M.parsePlusOnes(line);
    assert.equal(rows.length, 1, line);
    assert.equal(rows[0].unknown, true, line);
    assert.equal(rows[0].noPick, true, "這種要重寫，選商品救不了");
    assert.match(rows[0].why, /一行不只一款/, line);
    assert.equal(rows[0].listingId, undefined);
    assert.equal(M.addPlusOnes(rows, NOW), 0, "標出來的不會被記下");
  }
  assert.equal(M.parsePlusOnes("Mia +2 動物森友會 呂游、寶可夢 束口袋")[0].who, "Mia", "標出來的也看得出是誰的留言");
  assert.equal(M.rollup(NOW).pieces, 0);
});

test("整理喊單：名字有空格、黏著 +2、寫 x2、前面帶時間，都認得出是誰", () => {
  shop();
  const who = (line) => { const r = M.parsePlusOnes(line); assert.equal(r.length, 1, line); assert.equal(idOf(r[0]), "p043", line); return [r[0].who, r[0].qty]; };
  assert.deepEqual(who("Amy Chen +1 拉拉熊 串珠雙吊飾"), ["Amy Chen", 1]);
  assert.deepEqual(who("Amy Lin 拉拉熊 串珠雙吊飾 x2"), ["Amy Lin", 2]);
  assert.deepEqual(who("王 小明 拉拉熊吊飾 2個"), ["王 小明", 2]);
  assert.deepEqual(who("小安+2 拉拉熊 串珠雙吊飾"), ["小安", 2]);
  assert.deepEqual(who("阿哲 拉拉熊 串珠雙吊飾*3"), ["阿哲", 3]);
  assert.deepEqual(who("Max 拉拉熊 3個"), ["Max", 3], "英文名字裡的 x 不是數量");
  assert.deepEqual(who("14:05 小安 +1 拉拉熊 串珠雙吊飾"), ["小安", 1]);
  assert.deepEqual(who("[14:05] 小安 +1 拉拉熊 串珠雙吊飾"), ["小安", 1]);
  assert.deepEqual(who("下午 2:05 小安 +2 拉拉熊 串珠雙吊飾"), ["小安", 2]);
  assert.deepEqual(who("14:07\t阿哲\t+2 拉拉熊 串珠雙吊飾"), ["阿哲", 2]);
  assert.deepEqual(who("拉拉熊 串珠雙吊飾 +2"), ["（沒寫名字）", 2], "品名不會被當成名字");
  assert.deepEqual(who("阿哲：拉拉熊+1"), ["阿哲", 1]);
  assert.equal(M.parsePlusOnes("14:05").length, 0, "只有時間的那一行不算留言");
  // 名字只差後半的兩個人，各算各的
  record("Amy Chen +1 拉拉熊 串珠雙吊飾\nAmy Lin +3 拉拉熊 串珠雙吊飾\n小安+2 拉拉熊 串珠雙吊飾\n阿哲 拉拉熊 串珠雙吊飾 x2\nMia 史努比 矽膠小收納包*3");
  assert.deepEqual(buyers(), { "Amy Chen": 1, "Amy Lin": 3, 小安: 2, 阿哲: 2, Mia: 3 });
});

test("取消：只動同一個人的那一款；「不用取消」不是取消；「取消1個」只少算 1 個；不知道是誰喊的不動任何人", () => {
  shop();
  record("Amy Chen +1 拉拉熊 串珠雙吊飾\nAmy Lin +3 拉拉熊 串珠雙吊飾\n小安 +3 拉拉熊 串珠雙吊飾\n小安 +2 史努比收納包\n阿哲 +1 拉拉熊 串珠雙吊飾");
  record("Amy Lin 取消 拉拉熊 串珠雙吊飾");
  assert.deepEqual(buyers(), { "Amy Chen": 1, 小安: 5, 阿哲: 1 }, "Amy Lin 取消，Amy Chen 的還在");
  const polite = M.parsePlusOnes("阿哲 +1 拉拉熊 串珠雙吊飾 不用取消");
  assert.equal(polite[0].cancel, undefined);
  assert.deepEqual([polite[0].who, polite[0].qty, idOf(polite[0])], ["阿哲", 1, "p043"]);
  for (const no of ["小安 不取消 拉拉熊 +1", "小安 別取消 拉拉熊 +1"]) assert.equal(M.parsePlusOnes(no)[0].cancel, undefined, no);
  const part = M.parsePlusOnes("小安 拉拉熊 串珠雙吊飾 取消1個");
  assert.deepEqual([part[0].who, part[0].cancel, part[0].less], ["小安", true, 1]);
  M.addPlusOnes(part, NOW);
  assert.deepEqual(buyers(), { "Amy Chen": 1, 小安: 4, 阿哲: 1 }, "只少 1 個，其他款不受影響");
  const line = M.rollup(NOW).byBuyer.find((b) => b.who === "小安").lines.find((l) => /拉拉熊/.test(l.name));
  assert.equal(line.qty, 2);
  const anon = M.parsePlusOnes("取消 拉拉熊 串珠雙吊飾");
  assert.equal(anon[0].unknown, true);
  assert.match(anon[0].why, /不知道是誰/);
  assert.equal(M.addPlusOnes(anon, NOW), 0);
  // 就算有人把沒有名字的取消硬記進來，也不會劃掉任何人的單
  M.addPlusOnes([{ who: "+3 沒名字", listingId: M.listingOf("p043").id, qty: 3 }], NOW);
  M.addPlusOnes([{ who: "（沒寫名字）", listingId: M.listingOf("p043").id, qty: 1, cancel: true }, { who: "", listingId: M.listingOf("p043").id, qty: 1, cancel: true }], NOW);
  assert.deepEqual(buyers(), { "Amy Chen": 1, 小安: 4, 阿哲: 1, "+3 沒名字": 3 });
  record("小安 取消 拉拉熊 串珠雙吊飾");
  assert.deepEqual(buyers(), { "Amy Chen": 1, 小安: 2, 阿哲: 1, "+3 沒名字": 3 }, "沒寫數量就是這款整個取消，他的另一款還在");
  record("小安 取消3個 史努比收納包");
  assert.equal(buyers().小安, undefined, "取消的比喊的多，就全部取消");
});

test("整理喊單：店裡沒有的商品要說找不到，不會掛到只撞一兩個字的商品上", () => {
  shop();
  for (const line of ["小安 +2 美樂蒂吊飾", "阿哲 +1 寶可夢 卡牌", "Mia +1 動物森友會 西施惠 娃娃", "阿哲 +1 小熊餅乾", "Mia +2 八寶粥", "Ken +1 恐龍造型杯", "Ken 恐龍造型杯 x2"]) {
    const r = M.parsePlusOnes(line)[0];
    assert.equal(r.unknown, true, line);
    assert.match(r.why, /找不到這個商品/, line);
    assert.equal(r.listingId, undefined, line);
    assert.notEqual(r.who, "（沒寫名字）", line);
  }
  // 講得夠清楚的簡稱還是對得到
  for (const [line, id] of [["小安 +1 塔米", "p001"], ["小安 +1 拉拉熊吊飾", "p043"], ["小安 +1 史努比收納包", "p032"], ["小安 +2 呂游", "p059"], ["小安 寶可夢束口袋 2個", "p039"]]) {
    const r = M.parsePlusOnes(line)[0];
    assert.equal(idOf(r), id, line);
  }
  // 兩款一樣像：不猜，請小賣家選
  put("p031");                    // 牛仔布蝴蝶結掛件 · 史努比 · 紅色
  const tie = M.parsePlusOnes("小安 +1 史努比")[0];
  assert.equal(tie.unknown, true);
  assert.match(tie.why, /不確定是哪一款/);
  assert.equal(tie.noPick, undefined, "這種選一下商品就能記");
  assert.equal(idOf(M.parsePlusOnes("小安 +1 史努比 蝴蝶結")[0]), "p031");
  assert.match(M.parsePlusOnes("小安 +9999 拉拉熊")[0].why, /數量太大/);
});

test("整理喊單：暱稱裡有商品的字（拉拉熊媽媽、史努比迷、Kitty媽）還是認得出名字，各算各的，也取消得到", () => {
  shop();
  const who = (line, id) => { const r = M.parsePlusOnes(line); assert.equal(r.length, 1, line); assert.equal(r[0].unknown, undefined, line); if (id) assert.equal(idOf(r[0]), id, line); return [r[0].who, r[0].qty]; };
  assert.deepEqual(who("拉拉熊媽媽 +2 拉拉熊 串珠雙吊飾", "p043"), ["拉拉熊媽媽", 2]);
  assert.deepEqual(who("史努比迷 +1 史努比 矽膠小收納包", "p032"), ["史努比迷", 1]);
  assert.deepEqual(who("寶可夢訓練家 +1 寶可夢 束口袋", "p039"), ["寶可夢訓練家", 1]);
  assert.deepEqual(who("拉拉熊媽媽 拉拉熊 串珠雙吊飾 2個", "p043"), ["拉拉熊媽媽", 2], "數量寫在最後也一樣");
  assert.deepEqual(who("拉拉熊媽媽 +1 史努比 矽膠小收納包", "p032"), ["拉拉熊媽媽", 1], "暱稱是這一款的字，買的是另一款");
  assert.deepEqual(who("Kitty媽 +5 塔米 掌心玩偶", "p001"), ["Kitty媽", 5], "品名本身有 Kitty，他沒寫出來");
  assert.deepEqual(who("拉拉熊 串珠雙吊飾 +2", "p043"), ["（沒寫名字）", 2], "整段都是品名：沒有名字");
  assert.deepEqual(who("拉拉熊吊飾組 藍色 +1", "p043"), ["（沒寫名字）", 1], "品名多打一個字，也不會被當成名字");
  record("拉拉熊媽媽 +2 拉拉熊 串珠雙吊飾\n史努比迷 +1 史努比 矽膠小收納包\n寶可夢訓練家 +1 寶可夢 束口袋");
  assert.deepEqual(buyers(), { 拉拉熊媽媽: 2, 史努比迷: 1, 寶可夢訓練家: 1 }, "三個人，不會併成一個「沒寫名字」");
  record("拉拉熊媽媽 取消 拉拉熊 串珠雙吊飾");
  assert.deepEqual(buyers(), { 史努比迷: 1, 寶可夢訓練家: 1 });
  // 系列和款式重複講（酷洛米 酷洛米裝）：兩個詞都是品名，名字只有前面那個
  put("p023");                    // 吉伊卡哇×三麗鷗 絨毛珠鏈吊飾 酷洛米裝
  assert.deepEqual(who("Vivi 酷洛米 酷洛米裝 2個", "p023"), ["Vivi", 2]);
});

test("整理喊單：一個數量前面寫了兩款，整行標出來；名字像商品名也標出來，不會把商品吃進名字裡", () => {
  shop();
  for (const [line, name] of [["小安 拉拉熊 串珠雙吊飾 史努比 矽膠小收納包 2個", "小安"], ["小安 拉拉熊 串珠雙吊飾 寶可夢 束口袋 +1", "小安"], ["Amy 寶可夢 束口袋 動物森友會 呂游 x3", "Amy"], ["阿哲 呂游、塔米 各+1", "阿哲"]]) {
    const rows = M.parsePlusOnes(line);
    assert.equal(rows.length, 1, line);
    assert.deepEqual([rows[0].who, rows[0].unknown, rows[0].noPick, rows[0].listingId], [name, true, true, undefined], line);
    assert.match(rows[0].why, /一行不只一款/, line);
    assert.equal(M.addPlusOnes(rows, NOW), 0, line);
  }
  // 第一個詞是店裡另一款的名字，後面講的是別款：可能是暱稱（小八、塔米），也可能是兩款。不猜
  for (const line of ["塔米 +1 拉拉熊 串珠雙吊飾", "呂游 史努比 矽膠小收納包 2個", "拉拉熊 史努比收納包 +1"]) {
    const rows = M.parsePlusOnes(line);
    assert.equal(rows.length, 1, line);
    assert.deepEqual([rows[0].unknown, rows[0].noPick, rows[0].listingId], [true, true, undefined], line);
    assert.match(rows[0].why, /名字像商品名|一行不只一款/, line);
  }
  assert.match(M.parsePlusOnes("塔米 +1 拉拉熊 串珠雙吊飾")[0].why, /名字後請加冒號/);
  assert.equal(M.parsePlusOnes("塔米 +1 拉拉熊 串珠雙吊飾")[0].who, "塔米", "畫面上看得出是哪一則留言");
  // 照提示加了冒號就記得下來
  assert.deepEqual(M.parsePlusOnes("塔米：+1 拉拉熊 串珠雙吊飾").map((r) => [r.who, r.qty, idOf(r)]), [["塔米", 1, "p043"]]);
  // 同一款的字重複講不算兩款
  assert.deepEqual(M.parsePlusOnes("拉拉熊 +2 拉拉熊 串珠雙吊飾").map((r) => [r.who, r.qty, idOf(r)]), [["（沒寫名字）", 2, "p043"]]);
  assert.equal(M.rollup(NOW).pieces, 0);
});

test("整理喊單：同一個系列、但店裡沒賣的那一款，要說找不到，不會掛到有賣的那一款上", () => {
  M.setupStore({ name: "測試小舖" });
  put("p021");                    // 吉伊卡哇 絨毛公仔 小八
  put("p043");                    // 拉拉熊 串珠雙吊飾 藍色
  assert.match(getItem("p021").name, /吉伊卡哇.*小八/);
  for (const line of ["阿哲 +2 吉伊卡哇 卡牌", "阿哲 +1 吉伊卡哇 絨毛吊飾", "阿哲 +1 吉伊卡哇 絨毛公仔 烏薩奇", "阿哲 +1 吉伊卡哇 吊飾", "阿哲 +1 吉伊卡哇卡牌", "阿哲 +1 吉伊卡哇 馬克杯", "阿哲 +1 拉拉熊 吊飾 紅色"]) {
    const r = M.parsePlusOnes(line)[0];
    assert.deepEqual([r.who, r.unknown, r.listingId], ["阿哲", true, undefined], line);
    assert.match(r.why, /找不到這個商品/, line);
    assert.equal(r.noPick, undefined, "這種選一下商品就能記");
  }
  for (const [line, id] of [["阿哲 +1 吉伊卡哇 小八", "p021"], ["阿哲 +1 吉伊卡哇 公仔", "p021"], ["阿哲 +1 小八公仔", "p021"], ["阿哲 +1 吉伊卡哇的小八", "p021"], ["阿哲 +1 拉拉熊 吊飾 藍色", "p043"], ["阿哲 +1 拉拉熊吊飾組", "p043"]]) {
    const r = M.parsePlusOnes(line)[0];
    assert.equal(idOf(r), id, line);
  }
  // 女裝：客人會在品名後面寫顏色、尺寸，這些不算「這款沒有的詞」
  put("w01");
  const w = getItem("w01");
  for (const tail of [`${w.colors[0]}色 ${w.sizes[1]}`, `${w.colors[0]} ${w.sizes[0]}號`]) assert.equal(idOf(M.parsePlusOnes(`小安 +2 ${w.name} ${tail}`)[0]), "w01", tail);
});

test("整理喊單：國字數量、少算幾個、看不出幾個的、太長的一行", () => {
  shop();
  const one = (line) => { const r = M.parsePlusOnes(line); assert.equal(r.length, 1, line); return r[0]; };
  for (const [line, qty] of [["小安 拉拉熊 串珠雙吊飾 +二", 2], ["小安 +三 拉拉熊 串珠雙吊飾", 3], ["小安 拉拉熊 串珠雙吊飾 +兩個", 2], ["小安 ＋十 拉拉熊 串珠雙吊飾", 10]]) {
    const r = one(line);
    assert.deepEqual([r.who, r.qty, idOf(r)], ["小安", qty, "p043"], line);
  }
  assert.deepEqual([one("小安 +三麗鷗雙隻毛絨掛件").qty, idOf(one("小安 +三麗鷗雙隻毛絨掛件"))], [1, "p011"], "品名開頭的「三」不是 3 個");
  // 「少1個」是少算，不是再加一個；「最少」不是
  record("Ken +3 拉拉熊 串珠雙吊飾");
  const less = one("Ken 拉拉熊 串珠雙吊飾 少1個");
  assert.deepEqual([less.who, less.cancel, less.less, idOf(less)], ["Ken", true, 1, "p043"]);
  M.addPlusOnes([less], NOW);
  assert.deepEqual(buyers(), { Ken: 2 });
  assert.equal(one("Ken 拉拉熊 串珠雙吊飾 最少2個").cancel, undefined);
  // 看不出幾個：選商品也救不了，要改寫
  for (const line of ["小安 拉拉熊 串珠雙吊飾 兩個", "小安 拉拉熊 串珠雙吊飾 2~3個", "小安 拉拉熊 串珠雙吊飾 2到3個", "小安 拉拉熊 串珠雙吊飾"]) {
    const r = one(line);
    assert.deepEqual([r.unknown, r.noPick, r.qty], [true, true, 0], line);
    assert.match(r.why, /看不出要幾個/, line);
  }
  // 很長的一行：不比對（不會卡住），標出來
  const long = one(`小安 ${"拉拉熊 串珠雙吊飾 ".repeat(60)}+1`);
  assert.deepEqual([long.unknown, long.noPick], [true, true]);
  assert.match(long.why, /太長/);
  assert.ok(long.key.length < 60, "畫面上只顯示開頭");
  const t0 = Date.now();
  M.parsePlusOnes(Array.from({ length: 40 }, (_, i) => `客人${i} ${"字 ".repeat(70)}+1`).join("\n"));
  assert.ok(Date.now() - t0 < 2000, "四十行很長的留言也是一下子就整理完");
});

test("整理喊單：時間、日期、編號、@ 都不會跑進名字裡；Amy 不會被當成 AM", () => {
  shop();
  const who = (line) => { const r = M.parsePlusOnes(line); assert.equal(r.length, 1, line); assert.equal(idOf(r[0]), "p043", line); return r[0].who; };
  assert.equal(who("14:05 Amy Chen ＋２ 拉拉熊 串珠雙吊飾"), "Amy Chen");
  assert.equal(who("2:05 PM Pam +1 拉拉熊 串珠雙吊飾"), "Pam");
  assert.equal(who("2:05pm 小安 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("小安 14:05 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("小安 (14:05) +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("12/22 小安 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("2026/12/22 14:05 小安 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("1. 小安 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("3) 小安：拉拉熊 串珠雙吊飾 +1"), "小安");
  assert.equal(who("@小安 +1 拉拉熊 串珠雙吊飾"), "小安");
  assert.equal(who("小安 · 拉拉熊 串珠雙吊飾 x2"), "小安");
  assert.equal(who("Amy2: +1 拉拉熊 串珠雙吊飾"), "Amy2", "名字最後是數字、後面接冒號，還是名字");
});

test("文案：規格那一行不會印出 ZOARÉ 的批發條件；混進去的話畫面會提醒", () => {
  const store = { name: "測試小舖", lineId: "@test" };
  const TERMS = /批發|叫貨|整箱|專區|拍賣|售完為止|滿\s*\d+\s*件|件起|起訂|混搭|湊/;
  const fb = F.DEFAULT_PLATFORMS.find((p) => p.id === "fb");
  // 商品庫裡每一款、每個平台
  for (const item of listItems({}).filter((i) => !i.quote)) {
    for (const p of F.DEFAULT_PLATFORMS) {
      const text = C.postCopy({ item, price: 299, deadlineText: "週日 23:59" }, p, store);
      assert.ok(!TERMS.test(text), `${item.id}／${p.id}：\n${text}`);
      assert.ok(C.copyIsClean(text), `${item.id}／${p.id}`);
    }
  }
  // 規格裡混著批發條件：尺寸留著（換成看得懂的寫法），講批發的那幾段拿掉
  const clr = { ...getItem("p070"), spec: "6.0x 4.0x 12.0cm・跳樓大拍賣限量款・專區隨意搭配滿 20 件即可批發・售完為止" };
  assert.match(C.postCopy({ item: clr, price: 249 }, fb, store), /📌 尺寸：約寬 6 × 深 4 × 高 12 公分\n📌 結單/);
  const kr = { ...getItem("p019"), spec: "韓國正版・透明塞頭連角色吊墜・湊整箱叫貨，約 2～3 週到" };
  for (const p of F.DEFAULT_PLATFORMS.filter((x) => ["fb", "shopee", "myship"].includes(x.id))) assert.match(C.postCopy({ item: kr, price: 299 }, p, store), /📌 說明：韓國正版、透明塞頭連角色吊墜\n/, p.id);
  const only = C.postCopy({ item: { ...clr, spec: "專區隨意搭配滿 20 件即可批發・售完為止" }, price: 249 }, fb, store);
  assert.ok(!/尺寸：|說明：|材質：|規格/.test(only), "整段都是批發條件就什麼規格都不寫");
  assert.match(C.postCopy({ item: { ...getItem("w01"), spec: "內刷毛加絨・每款 2 件起" }, price: 1490 }, fb, store), /📌 說明：內刷毛加絨\n📌 顏色：藍、黑\n/, "女裝的顏色照舊寫出來");
  // 萬一還是混進去了，畫面上的提醒會亮
  for (const bad of ["滿 20 件即可批發", "湊整箱叫貨", "跳樓大拍賣限量款", "專區隨意搭配", "售完為止", "3 件起", "可以混搭"]) assert.equal(C.copyIsClean(`📣 好物\n\n📌 規格：${bad}`), false, bad);
  assert.equal(C.copyIsClean("📦 日本現貨・日本正版，向日本訂貨後約 3–4 週到貨"), true, "我們自己寫的交期");
  assert.equal(C.copyIsClean("📦 日本現貨・日本正版，叫貨後約 3–4 週到貨"), false, "「叫貨」是批發的話，客人不該看到");
  // 店名是小賣家自己取的，裡面有「批發」「專區」不該讓每一則文案都跳提醒；但規格裡混進批發條件還是要提醒
  const mine = { name: "小美批發專區", lineId: "@pai-mai" };
  const post = C.postCopy({ item: getItem("p001"), price: 939, deadlineText: "週日 23:59" }, fb, mine);
  assert.match(post, /【小美批發專區開團】/);
  assert.equal(C.copyIsClean(post, { skip: [mine.name, mine.lineId] }), true);
  assert.equal(C.copyIsClean(`${post}\n📌 滿 20 件即可批發`, { skip: [mine.name, mine.lineId] }), false);
  assert.equal(C.copyIsClean(`${post}\n進貨價 NT$669`, { skip: [mine.name, "進貨價"] }), false, "成本、外幣那一類的字怎樣都不能出現");
  // 結單日是小賣家自己填的（售完為止、湊滿就結單）：畫面檢查時跳過它，不會每一則都跳提醒
  for (const dl of ["售完為止", "湊滿就結單", "專區商品 12/28 截止", "12/28 或額滿為止"]) {
    const t = C.postCopy({ item: getItem("p001"), price: 939, deadlineText: dl }, fb, store);
    assert.match(t, new RegExp(`結單：${dl.replace(/[/]/g, "\\/")}`));
    assert.equal(C.copyIsClean(t, { skip: [store.name, store.lineId, getItem("p001").name, dl] }), true, dl);
    assert.equal(C.copyIsClean(`${t}\n📌 規格：滿 20 件即可批發`, { skip: [store.name, store.lineId, dl] }), false, "規格混進批發條件還是會提醒");
  }
  // 別種批發說法也不會印出去；真的混進去了會提醒
  for (const seg of ["24 個起批", "一箱 24 入", "最低訂購 6 個", "會員價另計", "VIP 再折 30 元", "6 個一組，不拆賣", "廠商湊滿後約 2–3 週", "6 個起"]) {
    const t = C.postCopy({ item: { ...getItem("p001"), spec: `8cm・${seg}` }, price: 939 }, fb, store);
    assert.match(t, /📌 尺寸：約 8 公分\n📌 結單/, seg);
    assert.equal(C.copyIsClean(`${t}\n📌 ${seg}`, { skip: [store.name, store.lineId] }), false, seg);
  }
});

test("文案：Threads 也有交期，結單日和「留言 +1」各一行；徽章後面不重複「預購」「代購商品」；蝦皮和賣貨便不寫「結單後」", () => {
  const store = { name: "測試小舖", lineId: "@test" };
  const plat = (id) => F.DEFAULT_PLATFORMS.find((p) => p.id === id);
  const pre = jp.find((i) => i.stock === "pre"), now = jp.find((i) => i.stock === "now" && !i.pool) || getItem("w01"), dg = getItem("d01");
  for (const item of [pre, now, dg, getItem("w01"), jp.find((i) => i.pool && i.stock === "now")]) {
    const th = C.postCopy({ item, price: 500, deadlineText: "週日 23:59" }, plat("threads"), store).split("\n");
    assert.ok(th.some((l) => /出貨|到貨/.test(l)), `Threads 要寫交期：${th.join("／")}`);
    assert.ok(th.includes("結單：週日 23:59") && th.includes("留言 +1"), th.join("／"));
    assert.ok(th.includes("NT$500"), "售價自己一行");
    for (const p of F.DEFAULT_PLATFORMS) {
      const text = C.postCopy({ item, price: 500, deadlineText: "週日 23:59" }, p, store);
      assert.ok(!/預購[・，]預購|代購[・，]代購商品/.test(text), `${p.id}：${text}`);
      if (p.style === "shopee" || p.style === "myship") assert.ok(!/結單/.test(text), `${p.id} 沒有結單日，不能寫「結單後」：${text}`);
    }
  }
  assert.match(C.postCopy({ item: pre, price: 500 }, plat("line"), store), new RegExp(`📌 ${pre.origin === "kr" ? "韓國" : "日本"}預購・${pre.shipText}出貨，到貨再通知`));
  // 貼文排版：重點前面只用 📌 或 •，不要一行一個不一樣的圖案；標題自己一行，後面空一行
  for (const p of F.DEFAULT_PLATFORMS) {
    const post = C.postCopy({ item: pre, price: 500, deadlineText: "週日 23:59" }, p, store);
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u23F0]/u.test(post.replace(/📌/g, "")), p.id); assert.equal(post.split("\n")[1], "", p.id);
  }
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u23F0]/u.test(C.groupNotice([{ item: pre, price: 500 }], store).replace(/📌/g, "")));
  assert.match(C.postCopy({ item: dg, price: 500 }, plat("shopee"), store), /代購，買到後約 2–4 週到貨/);
  assert.match(C.postCopy({ item: getItem("w01"), price: 500 }, plat("shopee"), store), /現貨，下單後約 2–3 週到貨/);
  assert.match(C.arriveText(pre), /^預購，/, "單獨用的交期（店面預覽）照舊");
});

test("喊單記下當時的售價：之後進貨價變了、換公式，已經喊單的客人要付的錢不變；上架的售價還是跟著公式走", () => {
  const L = shop();
  const it = getItem("p001");
  const p0 = M.priceOfListing(M.getListing(L.p001)).price;
  M.addPlusOnes([{ who: "小安", listingId: L.p001, qty: 2 }], NOW);
  assert.equal(M.seller.get().plusOnes[0].price, p0, "喊單上記著當時的售價");
  paid(["p001"], 24, M.costOf(it) - 30);          // 後來又叫了一次，這次比較便宜（進貨價照最近一次算）
  const p1 = M.priceOfListing(M.getListing(L.p001)).price;
  assert.ok(p1 < p0, "進貨價變便宜，上架的售價照公式跟著變（這是設計）");
  let r = M.rollup(NOW);
  assert.equal(r.byBuyer[0].total, 2 * p0, "小安要付的還是當時的價格");
  assert.equal(r.total, 2 * p0);
  assert.equal(r.profit, 2 * (p0 - M.costOf(it)), "利潤＝當時的售價 − 現在的進貨價");
  M.addPlusOnes([{ who: "阿哲", listingId: L.p001, qty: 1 }], NOW);
  r = M.rollup(NOW);
  assert.equal(r.byBuyer.find((b) => b.who === "阿哲").total, p1, "之後才喊的用新的價格");
  assert.equal(r.total, 2 * p0 + p1);
  assert.equal(M.stats().sales, r.total);
  M.setPrice(L.p001, p0 + 300);
  assert.equal(M.rollup(NOW).total, 2 * p0 + p1, "自己改價也不會動到已經喊的");
  // 復原時把當初的價格帶回來
  const row = M.seller.get().plusOnes[0];
  M.removePlusOne(row.id);
  M.addPlusOnes([{ who: row.who, listingId: row.listingId, qty: row.qty, price: row.price }], NOW);
  assert.equal(M.rollup(NOW).byBuyer.find((b) => b.who === "小安").total, 2 * p0);
  // 舊資料沒記價格：用現在的售價
  M.seller.set((s) => ({ ...s, plusOnes: s.plusOnes.map(({ price, ...p }) => p) }));
  assert.equal(M.rollup(NOW).total, 3 * (p0 + 300));
  // 示範商城的喊單也都有價格
  M.resetSeller(); M.seedSeller(NOW);
  assert.ok(M.seller.get().plusOnes.length > 0 && M.seller.get().plusOnes.every((p) => Number.isInteger(p.price) && p.price > 0));
});

test("目標利潤遇到有手續費的平台：扣掉手續費後，利潤真的是售價的那個百分比", () => {
  const f = { mode: "margin", value: 30, round: "none" };
  const r = F.applyFormula(f, { cost: 700, platform: SHOPEE });
  assert.deepEqual([r.price, r.fee, r.profit], [1207, 145, 362]);      // 700 ÷ (1 − 30% − 12%) = 1206.9
  assert.ok(r.steps[0].includes("進貨價 NT$700 ÷ (1 − 30% − 蝦皮手續費 12%) = NT$1,207"), r.steps[0]);
  for (const cost of [57, 350, 700, 1010, 2710]) for (const [feePct, feeFix] of [[12, 0], [5, 10], [20, 30], [0, 15]]) for (const value of [10, 30, 45]) {
    const x = F.applyFormula({ mode: "margin", value, round: "none" }, { cost, platform: { name: "某平台", feePct, feeFix } });
    assert.ok(x.profit >= (x.price * value) / 100 - 1, `進貨價 ${cost}、利潤 ${value}%、手續費 ${feePct}%＋${feeFix}：售價 ${x.price} 只賺 ${x.profit}`);
    assert.ok(x.profit <= ((x.price + 1) * value) / 100 + 1, "也不會多加");
  }
  const fixed = F.applyFormula(f, { cost: 700, platform: { name: "某平台", feePct: 20, feeFix: 30 } });
  assert.ok(fixed.steps[0].includes("（進貨價 NT$700 ＋ 固定費用 NT$30）÷ (1 − 30% − 某平台手續費 20%) = NT$1,460"), fixed.steps[0]);
  // 沒有手續費：照舊
  const plain = F.applyFormula(f, { cost: 350, platform: F.DEFAULT_PLATFORMS.find((p) => p.id === "line") });
  assert.equal(plain.price, 500);
  assert.equal(plain.steps[0], "進貨價 NT$350 ÷ (1 − 30%) = NT$500（售價的 30% 是利潤）");
  // 手續費加利潤超過售價：不會變成負的或天價，算式也老實說
  const over = F.applyFormula({ mode: "margin", value: 80, round: "none" }, { cost: 100, platform: { name: "某平台", feePct: 60, feeFix: 0 } });
  assert.equal(over.price, 2000);
  assert.ok(over.profit > 0 && /超過售價/.test(over.steps[0]), over.steps[0]);
  // 每個至少賺多少：扣完手續費還是賺得到
  const floor = F.applyFormula({ mode: "margin", value: 5, round: "none", minProfit: 100 }, { cost: 100, platform: SHOPEE });
  assert.ok(floor.profit >= 100 && floor.profit <= 102, `賺 ${floor.profit}`);
  assert.ok(floor.steps.some((s) => /至少要賺 NT\$100/.test(s)));
  // 乘倍率、固定加價：手續費照舊補回去
  assert.equal(F.applyFormula({ mode: "plus", value: 60, round: "none" }, { cost: 320, platform: SHOPEE }).price, 432);   // 380 ÷ 0.88 = 431.8
  assert.equal(F.applyFormula({ mode: "times", value: 1.4, round: "none" }, { cost: 320, platform: SHOPEE }).price, 510);
});

test("公式的數字壞掉（負的、空的、文字）也不會算出負的售價或 NaN；「不調整」那一步寫「取整數」", () => {
  const price = (f, opt = { cost: 320 }) => F.applyFormula(f, opt);
  assert.equal(price({ mode: "times", value: -2, round: "none" }).price, 320, "倍率至少 1");
  assert.equal(price({ mode: "times", value: undefined, round: "none" }).price, 320);
  assert.equal(price({ mode: "times", value: "abc", round: "up10" }).price, 320);
  assert.equal(price({ mode: "plus", value: -500, round: "none" }).price, 320, "加價至少 0");
  assert.equal(price({ mode: "plus", value: "60", round: "none" }).price, 380, "文字的 60 當數字 60，不是接成 32060");
  assert.equal(price({ mode: "margin", value: NaN, round: "none" }).price, 320);
  assert.equal(price({ mode: "times", value: 1.4, round: "none", minProfit: "abc" }).price, 448);
  for (const f of [{ mode: "times", value: -2 }, { mode: "plus", value: -500 }, { mode: "margin", value: NaN }, { mode: "times" }, { mode: "plus", value: "x" }, { mode: "margin", value: 400 }, {}]) {
    for (const platform of [undefined, SHOPEE, { name: "怪平台", feePct: 95, feeFix: -3 }]) for (const round of ["none", "up10", "end9", "end90", "怪"]) {
      const r = price({ ...f, round }, { cost: 320, platform });
      assert.ok(Number.isInteger(r.price) && r.price >= 320, `${JSON.stringify(f)} ${round} → ${r.price}`);
      for (const s of r.steps) assert.ok(!/NaN|undefined|Infinity|NT\$-/.test(s), s);
    }
  }
  const none = price({ mode: "times", value: 1.4, round: "none" }, { cost: 320, platform: SHOPEE });
  assert.equal(none.steps.at(-1), "取整數 → NT$510");
  assert.ok(!none.steps.some((s) => /不調整/.test(s)));
  assert.equal(price({ mode: "times", value: 1.4, round: "none" }).steps.length, 1, "本來就是整數，不多一步");
  assert.equal(price({ mode: "times", value: 1.4, round: "end9" }).steps.at(-1), "尾數 9 → NT$449");
  assert.ok(!/NaN/.test(F.profitAt("abc", { cost: 320 }).steps[0]));
});

test("喊單彙總：女裝照 ZOARÉ 每款 2 件起，只喊 1 件會說還差 1 件", () => {
  M.setupStore({ name: "測試小舖" });
  const w = getItem("w01");
  paid([w.id], 2);                                // 手上有 2 件
  const l = M.listOne(w.id, {}, NOW);
  const row = () => M.rollup(NOW).byItem[0];
  M.addPlusOnes([{ who: "小安", listingId: l.id, qty: 2 }], NOW);
  assert.deepEqual([row().qty, row().more, row().box, row().short], [2, 0, 0, 0], "貨夠，不用再叫");
  assert.deepEqual(M.rollupToCart(NOW), { added: 0, skipped: 0, lack: 0 });
  M.addPlusOnes([{ who: "小安", listingId: l.id, qty: 1 }], NOW);
  assert.deepEqual([row().qty, row().more, row().min, row().box, row().short], [3, 1, 2, 2, 1]);
  assert.equal(M.rollup(NOW).toOrder, 2);
  M.addPlusOnes([{ who: "阿哲", listingId: l.id, qty: 1 }], NOW);
  assert.deepEqual([row().more, row().box, row().short], [2, 2, 0]);
  M.addPlusOnes([{ who: "Mia", listingId: l.id, qty: 1 }], NOW);
  assert.deepEqual([row().more, row().box, row().short], [3, 3, 0]);
  assert.deepEqual(M.rollupToCart(NOW), { added: 0, skipped: 1, lack: 0 }, "女裝要自己選顏色，不會自動加");
});

test("喊單彙總：數量有限的商品最多訂到 ZOARÉ 剩下的，訂不到的會講出來", () => {
  M.setupStore({ name: "測試小舖" });
  const it = getItem("p072");
  assert.ok(it.clr && it.left > 2);
  paid([it.id], 1);                               // 他叫了 1 個，ZOARÉ 還剩 left 個
  const left = S.leftNow(it);
  assert.equal(left, it.left - 1);
  const l = M.listOne(it.id, {}, NOW);
  M.addPlusOnes([{ who: "小安", listingId: l.id, qty: left }], NOW);
  assert.deepEqual([M.rollup(NOW).byItem[0].more, M.rollup(NOW).byItem[0].box, M.rollup(NOW).lack], [left - 1, left - 1, 0]);
  M.addPlusOnes([{ who: "阿哲", listingId: l.id, qty: 3 }], NOW);
  const r = M.rollup(NOW), x = r.byItem[0];
  assert.deepEqual([x.qty, x.more, x.box, x.lack, x.left, x.short], [left + 3, left + 2, left, 2, left, 0]);
  assert.equal(r.toOrder, left);
  assert.equal(r.lack, 2);
  assert.equal(r.pieces, left + 3, "客人喊的數量照實算");
  assert.deepEqual(M.rollupToCart(NOW), { added: 1, skipped: 0, lack: 2 });
  assert.equal(S.cartQty(it.id), left);
  assert.ok(S.cartQty(it.id) >= M.rollup(NOW).byItem[0].box, "畫面用這個判斷「已經在購物車了」");
  assert.deepEqual(M.rollupToCart(NOW), { added: 1, skipped: 0, lack: 2 });
  assert.equal(S.cartQty(it.id), left);
});

test("先不賣的商品：商品庫先給人看的價格，就是再點上架之後的價格", () => {
  M.setupStore({ name: "測試小舖" });
  const it = jp.find((i) => i.origin === "jp" && i.stock === "now");
  assert.equal(M.quote(it).price, M.preview(it).price, "沒上過架：照貨源的公式試算");
  paid([it.id]);
  const l = M.listOne(it.id, {}, NOW);
  M.toggleListing(l.id);                          // 先不賣
  M.setSourceFormula("jp-now", "f-thin");          // 之後把這種貨源換成別的公式
  assert.notEqual(M.preview(it).price, M.priceOfListing(l).price);
  const shown = M.quote(it);
  assert.equal(shown.formula.id, "f-std", "那一筆上架還是套原本的公式");
  assert.equal(M.priceOfListing(M.listOne(it.id, {}, NOW)).price, shown.price);
  assert.equal(M.quote(it, { platformId: "shopee" }).price, M.priceOfListing(M.getListing(l.id), "shopee").price);
  // 之前自己改過價的也一樣
  M.setPrice(l.id, 700);
  M.toggleListing(l.id);
  assert.equal(M.quote(it).price, 700);
  assert.equal(M.quote(it).formula, null);
  assert.equal(M.priceOfListing(M.listOne(it.id, {}, NOW)).price, 700);
});

test("平台關掉之後，已經上架的商品也不再算它的售價和文案；再打開就回來", () => {
  M.setupStore({ name: "測試小舖" });
  const l = put(jp[0].id);
  const ids = () => M.platformsOf(M.getListing(l.id)).map((p) => p.id);
  assert.deepEqual(ids(), ["line", "fb", "ig", "shopee"]);
  M.setPlatform("shopee", { on: false });
  M.setPlatform("threads", { on: true });
  assert.deepEqual(ids(), ["line", "fb", "ig"], "蝦皮關掉了；Threads 這款本來沒勾，不會自己多出來");
  assert.deepEqual(M.getListing(l.id).platforms, ["line", "fb", "ig", "shopee"], "這款勾過的平台還記著");
  M.setPlatform("shopee", { on: true });
  assert.deepEqual(ids(), ["line", "fb", "ig", "shopee"]);
  assert.deepEqual(M.platformsOf(undefined), []);
});

test("復原下架：這段時間又上架了同一款，不會變成兩筆，喊單接到現在那一筆", () => {
  M.setupStore({ name: "測試小舖" });
  const it = jp.find((i) => i.unit === 1 && !i.clr);
  paid([it.id], 1);                               // 手上只有 1 個，喊的都超過
  const old = M.listOne(it.id, {}, NOW);
  M.addPlusOnes([{ who: "小安", listingId: old.id, qty: 2 }], NOW);
  const kept = M.getListing(old.id);
  const rows = M.seller.get().plusOnes.map((p) => ({ who: p.who, qty: p.qty, price: p.price }));
  M.unlist(old.id);
  const again = M.listOne(it.id, {}, NOW);         // 復原之前，又從商品庫上架了一次
  assert.notEqual(again.id, old.id);
  M.addPlusOnes([{ who: "阿哲", listingId: again.id, qty: 1 }], NOW);
  const back = M.restoreListing(kept);
  assert.equal(back.id, again.id, "用現在那一筆");
  M.addPlusOnes(rows.map((r) => ({ ...r, listingId: back.id })), NOW);
  assert.equal(M.seller.get().listings.filter((l) => l.itemId === it.id).length, 1);
  assert.equal(M.stats().listed, 1);
  const r = M.rollup(NOW);
  assert.deepEqual(r.byItem.map((x) => [x.qty, x.more]), [[3, 2]]);
  M.rollupToCart(NOW);
  assert.equal(S.cartQty(it.id), 2, "購物車的數量＝還要再叫的數量");
  assert.equal(M.restoreListing(kept).id, again.id, "再按一次復原也一樣");
  assert.equal(M.seller.get().listings.length, 1);
  // 沒有重新上架：整筆放回去
  M.unlist(again.id);
  assert.equal(M.restoreListing(kept).id, old.id);
  assert.equal(M.getListing(old.id).itemId, it.id);
  assert.equal(M.restoreListing(null), undefined);
});

test("商品庫少了一款之後：統計只算還看得到的上架", async () => {
  M.setupStore({ name: "測試小舖" });
  const gone = jp[0].id;
  paid([gone, jp[1].id, jp[2].id]);
  M.listMany([gone, jp[1].id, jp[2].id], NOW);
  assert.deepEqual([M.stats().listed, M.stats().on], [3, 3]);
  try {
    const { RAW } = await import("./helpers.mjs");
    const { loadCatalog } = await import("../js/data/catalog.js");
    await loadCatalog({ ...RAW, items: RAW.items.filter((i) => i.id !== gone) }, NOW);
    assert.equal(M.listingsView().length, 2);
    assert.deepEqual([M.stats().listed, M.stats().on], [2, 2], "統計和畫面上看到的一樣多");
    M.toggleListing(M.listingOf(jp[1].id).id);
    assert.deepEqual([M.stats().listed, M.stats().on], [2, 1]);
  } finally { await ready(); }
  assert.equal(M.stats().listed, 3);
});

/* ---------- 尺寸規格 ---------- */

test("尺寸規格：自己的商品可以填寬深高、材質或衣服的尺寸表；亂填的不收，尺寸拿掉了表也跟著少一列", async () => {
  const Z = await import("../js/data/size.js");
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store, fb = F.DEFAULT_PLATFORMS.find((p) => p.id === "fb"), line = F.DEFAULT_PLATFORMS.find((p) => p.id === "line");
  const bag = M.saveOwn({ name: "手作帆布托特包", price: 680, size: { w: "32", d: "", h: 28.56, x: 9 }, material: "  帆布  " }, NOW);
  assert.deepEqual(bag.size, { w: 32, h: 28.6 }, "沒填的那一邊不存，小數留一位");
  assert.equal(bag.material, "帆布");
  const it = M.itemOf(bag.id);
  assert.equal(Z.sizeText(Z.sizeOf(it)), "約寬 32 × 高 28.6 公分");
  assert.deepEqual(Z.specRows(it), [["尺寸", "約寬 32 × 高 28.6 公分"], ["材質", "帆布"]]);
  assert.equal(Z.bandOf(it), "l");
  assert.match(C.postCopy({ item: it, price: 680 }, fb, store), /📌 尺寸：約寬 32 × 高 28\.6 公分\n📌 材質：帆布\n/);
  const short = C.postCopy({ item: it, price: 680 }, line, store);
  assert.match(short, /• 尺寸：約寬 32 × 高 28\.6 公分\n/);
  assert.ok(!/材質/.test(short), "短貼文只帶尺寸");
  // 亂填、負的、太大的都不收；都不對就當沒填
  const odd = M.saveOwn({ id: bag.id, name: "手作帆布托特包", price: 680, size: { w: "abc", d: -3, h: 9999 }, material: "x".repeat(99) }, NOW);
  assert.equal(odd.size, undefined);
  assert.equal(odd.material.length, M.LIMIT.ownMaterial);
  assert.equal(Z.sizeOf(M.itemOf(bag.id)), null);

  // 衣服：一個尺寸一列；不在「尺寸」裡的那一列不存
  const tee = M.saveOwn({ name: "落肩短 T", price: 390, sizes: ["S", "M"], chart: { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }, { size: "M", v: [62, "abc"] }, { size: "XL", v: [70, 110] }] } }, NOW);
  assert.deepEqual(tee.chart, { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }, { size: "M", v: [62, null] }] });
  assert.deepEqual(Z.sizeLines(M.itemOf(tee.id)), ["S：衣長 60、胸圍 96 公分", "M：衣長 62 公分"]);
  const post = C.postCopy({ item: M.itemOf(tee.id), price: 390, choices: M.choicesOf(M.itemOf(tee.id)) }, line, store);
  assert.match(post, /• S：衣長 60、胸圍 96 公分\n• M：衣長 62 公分\n• 尺寸：S、M\n/);
  // 尺寸剩一個：表只留那一列；沒分尺寸的衣服就是「單一尺寸」一列
  assert.deepEqual(M.saveOwn({ ...tee, sizes: ["S"] }, NOW).chart.rows.map((r) => r.size), ["S"]);
  const one = M.saveOwn({ name: "針織背心", price: 520, chart: { cols: ["衣長"], rows: [{ size: "F", v: [52] }] } }, NOW);
  assert.deepEqual(Z.sizeLines(M.itemOf(one.id)), ["單一尺寸：衣長 52 公分"]);
  // 客人只買得到 M 的時候，文案只寫 M 那一列
  assert.deepEqual(C.specLines({ ...M.itemOf(tee.id), sizes: ["S", "M"], chart: tee.chart }, { have: ["黑・M"] }), ["M：衣長 62 公分"]);
});

test("尺寸規格：廠商沒給的，小賣家自己量了可以補；廠商有給的不會被蓋掉；存壞的資料會修好", async () => {
  const Z = await import("../js/data/size.js");
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store, line = F.DEFAULT_PLATFORMS.find((p) => p.id === "line");
  const none = getItem("p035"), has = getItem("p070");
  assert.equal(Z.sizeOf(none), null);
  assert.equal(M.sized(none), none, "沒補過：原本的商品");
  assert.deepEqual(M.setMeasure("p035", { size: { w: 9, h: "14.25" } }), { size: { w: 9, h: 14.3 } });
  const it = M.sized(none);
  assert.equal(it.sizeBy, "shop");
  assert.equal(Z.sizeText(Z.sizeOf(it)), "約寬 9 × 高 14.3 公分");
  assert.equal(Z.sizeOf(none), null, "商品庫裡的那一份沒有被改到");
  assert.match(C.postCopy({ item: it, price: 599 }, line, store), /• 尺寸：約寬 9 × 高 14\.3 公分\n/);
  assert.ok(C.copyIsClean(C.postCopy({ item: it, price: 599 }, line, store)));
  // 廠商有給的：以廠商為準
  M.setMeasure("p070", { size: { w: 99 } });
  assert.equal(M.sized(has), has);
  // 亂填的不存；拿掉
  assert.equal(M.setMeasure("p036", { size: { w: "abc" } }), null);
  assert.equal(M.measureOf("p036"), null);
  M.setMeasure("p035", null);
  assert.equal(M.measureOf("p035"), null);
  assert.equal(M.sized(none), none);
  // 自己的商品不走這裡（在商品資料填）
  assert.equal(M.setMeasure("own-abc", { size: { w: 5 } }), null);
  // 女裝：補尺寸表（只留這款真的有的尺寸由畫面控制，這裡照填的存）
  const w = getItem("w01");
  assert.equal(Z.chartOf(w), null);
  M.setMeasure("w01", { chart: { cols: ["腰圍", "褲長"], rows: [{ size: "S", v: [64, 98] }, { size: "M", v: [68, 99] }] } });
  assert.deepEqual(Z.sizeLines(M.sized(w)), ["S：腰圍 64、褲長 98 公分", "M：腰圍 68、褲長 99 公分"]);
  assert.equal(Z.chartOf(w), null);
  // 存下來的資料壞掉：不對的拿掉，對的留著
  M.seller.load({ ...M.seller.get(), measures: { p035: { size: { w: -1 } }, "own-x": { size: { w: 5 } }, p036: { size: { h: 12 }, chart: "x" }, w01: { chart: { cols: ["腰圍"], rows: [{ size: "S", v: [64] }] } }, p037: null } });
  assert.deepEqual(M.seller.get().measures, { p036: { size: { h: 12 } }, w01: { chart: { cols: ["腰圍"], rows: [{ size: "S", v: [64] }] } } });
  M.seller.load({ ...M.seller.get(), measures: "壞掉" });
  assert.deepEqual(M.seller.get().measures, {});
});

test("尺寸規格：示範商城打開就有帶尺寸的商品，文案和店面都看得到", async () => {
  const Z = await import("../js/data/size.js");
  M.seedSeller(NOW);
  const views = M.listingsView(), store = M.seller.get().store;
  const sizedOnes = views.filter((v) => Z.sizeOf(v.item)), charts = views.filter((v) => Z.chartOf(v.item));
  assert.ok(sizedOnes.some((v) => !v.item.own), "至少一款 ZOARÉ 的商品廠商有給尺寸");
  assert.ok(sizedOnes.some((v) => v.item.own), "自己的商品也有填尺寸的");
  assert.ok(charts.length >= 1, "至少一款衣服有尺寸表");
  for (const v of [...sizedOnes, ...charts]) for (const p of F.DEFAULT_PLATFORMS) {
    const text = C.postCopy({ item: v.item, price: v.price, deadlineText: "週日 23:59", choices: M.choicesOf(v.item) }, p, store);
    assert.match(text, /公分/, `${v.item.id}／${p.id} 的文案要有尺寸`);
    assert.ok(C.copyIsClean(text, { skip: [store.name, store.lineId, v.item.name] }) && !FORBIDDEN.test(text), `${v.item.id}／${p.id}`);
  }
});

test("文案的尺寸表：尺寸不管叫什麼名字，有在賣、表裡有填的每一列都要印出來；沒在賣的不印", async () => {
  const Z = await import("../js/data/size.js");
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store;
  const rowsIn = (text) => text.split("\n").filter((l) => /公分$/.test(l)).map((l) => l.replace(/^(📌|•) /, ""));
  const make = (sizes, more = {}) => M.itemOf(M.saveOwn({ name: `針織衫 ${sizes.join("＋") || "不分尺寸"}`, price: 390, cat: "衣服", sizes,
    chart: { cols: ["衣長", "胸圍"], rows: (sizes.length ? sizes : ["F"]).map((s, i) => ({ size: s, v: [60 + i, 96 + i] })) }, ...more }, NOW).id);
  // 尺寸的名字裡有橫線、小寫、數字開頭、星號、中文、「・」、空白：每個平台的貼文都是一個尺寸一行，一列都不能少
  for (const sizes of [["M", "L-XL"], ["xl"], ["m", "xl"], ["2xl", "3xl"], ["S*", "M"], ["F", "加大"], ["均碼"], ["x"], ["S・M", "L"], ["36 號", "38 號"], ["M（偏大）", "L,XL"], ["S", "M", "L", "XL"], []]) {
    const it = make(sizes, { colors: ["黑", "米白"] }), all = Z.sizeLines(it);
    assert.equal(all.length, sizes.length || 1, `尺寸表每個尺寸都有一列：${sizes}`);
    assert.deepEqual(C.specLines(it, { short: true, have: M.choicesOf(it).flatMap((c) => c.options) }), all, sizes.join("、"));
    for (const p of F.DEFAULT_PLATFORMS) assert.deepEqual(rowsIn(C.postCopy({ item: it, price: 390, choices: M.choicesOf(it) }, p, store)), all, `${p.id}：${sizes.join("、")}`);
  }
  // 量到的那兩個例子，字要一模一樣；「F」那一列印出來是「單一尺寸」
  assert.deepEqual(rowsIn(C.postCopy({ item: make(["M", "L-XL"]), price: 390, choices: [{ label: "尺寸", options: ["M", "L-XL"] }] }, F.DEFAULT_PLATFORMS[0], store)), ["M：衣長 60、胸圍 96 公分", "L-XL：衣長 61、胸圍 97 公分"]);
  assert.deepEqual(rowsIn(C.postCopy({ item: make(["F", "加大"]), price: 390, choices: [{ label: "尺寸", options: ["F", "加大"] }] }, F.DEFAULT_PLATFORMS[0], store)), ["單一尺寸：衣長 60、胸圍 96 公分", "加大：衣長 61、胸圍 97 公分"]);

  // 只賣其中幾個尺寸：只印那幾列。名字整個比，「XL」不會對到「L-XL」、大小寫不一樣就是不同的尺寸
  const many = make(["S", "L-XL", "XL", "xl", "F"]), row = (...names) => Z.sizeLines({ ...many, chart: { ...many.chart, rows: many.chart.rows.filter((r) => names.includes(r.size)) } });
  assert.equal(row("L-XL").length, 1);
  assert.deepEqual(C.specLines(many, { have: ["L-XL"] }), row("L-XL"));
  assert.deepEqual(C.specLines(many, { have: ["XL"] }), row("XL"));
  assert.deepEqual(C.specLines(many, { have: ["xl", "S"] }), row("S", "xl"), "照表的順序");
  assert.deepEqual(C.specLines(many, { have: [" L-XL "] }), row("L-XL"), "前後的空白不算");
  assert.deepEqual(C.specLines(many, { have: ["F"] }), row("F"));
  assert.match(C.specLines(many, { have: ["F"] })[0], /^單一尺寸：/);
  // 女裝叫貨的款式是「顏色・尺寸」：尺寸是最後那一段
  assert.deepEqual(C.specLines(many, { have: ["黑・L-XL", "米白・S"] }), row("S", "L-XL"));
  assert.deepEqual(C.specLines(many, { have: ["黑・F"] }), row("F"));
  // 顏色、尺寸自己就有「・」也對得到
  const dots = { id: "w-dots", line: "women", name: "測試上衣", sizes: ["S・M", "L"], colors: ["黑・白條紋"], chart: { cols: ["衣長"], rows: [{ size: "S・M", v: [58] }, { size: "L", v: [62] }] } };
  assert.deepEqual(C.specLines(dots, { have: ["黑・白條紋・S・M"] }), ["S・M：衣長 58 公分"]);
  assert.deepEqual(C.specLines(dots, { have: ["黑・白條紋・L"] }), ["L：衣長 62 公分"]);
  assert.deepEqual(C.specLines(dots, { have: ["黑・白條紋・S・M", "黑・白條紋・L"] }), ["S・M：衣長 58 公分", "L：衣長 62 公分"]);
  // 認不出尺寸（沒給、只有顏色、不是這款的尺寸）：不知道哪幾個買得到，整張表照寫
  for (const have of [[], ["黑", "米白"], ["3XL"], ["L"]]) assert.deepEqual(C.specLines(many, { have }), Z.sizeLines(many), JSON.stringify(have));
  // 沒分尺寸的衣服只有顏色可以選：那一列「單一尺寸」照寫
  assert.deepEqual(C.specLines(make([], { colors: ["紅"] }), { have: ["紅"] }).length, 1);
  // 買得到的那個尺寸表裡沒填（只量了 S、M，客人只買得到 L）：不能拿別的尺寸的數字來充數
  const part = { id: "w-test", line: "women", name: "測試褲", sizes: ["S", "M", "L"], colors: ["藍"], chart: { cols: ["褲長"], rows: [{ size: "S", v: [98] }, { size: "M", v: [99] }] } };
  assert.deepEqual(C.specLines(part, { have: ["藍・L"] }), []);
  assert.deepEqual(C.specLines(part, { have: ["藍・L", "藍・M"] }), ["M：褲長 99 公分"]);
  // 店面那張表用的是同一份：貼文寫哪幾個尺寸，店面就列哪幾個
  assert.equal(C.soldChart(part, ["藍・L"]), null, "一列都不剩就不放表");
  assert.equal(C.soldChart({ name: "帆布袋" }, ["M"]), null, "沒有尺寸表的商品");
  for (const have of [[], ["黑"], ["XL"], ["xl", "S"], ["黑・L-XL", "米白・S"], ["F"]]) {
    const table = C.soldChart(many, have);
    assert.deepEqual(Z.sizeLines({ ...many, chart: table }), C.specLines(many, { have }), JSON.stringify(have));
    assert.deepEqual(table.cols, Z.chartOf(many).cols, "欄位不變");
  }
  assert.equal(C.soldChart(many).rows.length, Z.chartOf(many).rows.length, "沒說賣哪幾個：整張表");
});

test("文案的標籤：分類是「其他」、或沒有分類，就不放分類的標籤；有分類的照舊", () => {
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store, plat = (id) => F.DEFAULT_PLATFORMS.find((p) => p.id === id);
  const tail = (item, id) => C.postCopy({ item, price: 200 }, plat(id), store).split("\n").pop();
  const mine = (data) => M.itemOf(M.saveOwn({ name: "手作小物", price: 200, ...data }, NOW).id);
  // 自己的商品：其他、沒選（存起來也是其他）
  for (const it of [mine({ cat: "其他" }), mine({}), mine({ cat: "亂填的分類" })]) {
    assert.equal(it.type, "其他");
    assert.equal(tail(it, "ig"), "#團購 #台灣現貨");
    assert.equal(tail(it, "shopee"), "#台灣現貨");
    assert.equal(tail(it, "myship"), "#台灣現貨");
  }
  for (const type of ["", undefined, null]) assert.equal(tail({ ...mine({}), type }, "ig"), "#團購 #台灣現貨", String(type));
  // 自己的商品有選分類：照他選的
  assert.equal(tail(mine({ cat: "衣服" }), "ig"), "#衣服 #團購 #台灣現貨");
  assert.equal(tail(mine({ cat: "吊飾・鑰匙圈" }), "shopee"), "#吊飾鑰匙圈 #台灣現貨");
  // ZOARÉ 的商品：分類的標籤都還在
  let seen = 0;
  for (const it of listItems({}).filter((i) => !i.quote && i.type && i.type !== "其他")) {
    const want = "#" + it.type.replace(/[\s・×（）()／/]+/g, "");
    for (const id of ["ig", "shopee", "myship"]) assert.ok(tail(it, id).split(" ").includes(want), `${it.id}／${id}：${tail(it, id)}`);
    seen++;
  }
  assert.ok(seen > 20);
  for (const p of F.DEFAULT_PLATFORMS) assert.ok(!/#其他/.test(C.postCopy({ item: { ...getItem("p001"), type: "其他" }, price: 200 }, p, store)), p.id);
});

test("文案的尺寸：一組三種大小以上只寫前兩種，後面接「…等 N 種大小」；兩種以內照舊，店面的商品介紹和商品頁全部列出來", async () => {
  const Z = await import("../js/data/size.js");
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store, base = getItem("p070");
  const set = (n) => ({ ...base, spec: `${["H16xW21xD2cm(パッケージ)", "H13xW18xD2cm(パッケージ)", "H10xW15xD2cm(パッケージ)", "H8xW12xD2cm(パッケージ)"].slice(0, n).join(" ")}・PVC` });
  const sizeLine = (item, p) => (C.postCopy({ item, price: 300 }, p, store).split("\n").find((l) => /尺寸：/.test(l)) || "").replace(/^(📌|•) /, "");
  for (const n of [3, 4]) {
    const it = set(n), s = Z.sizeOf(it), full = Z.sizeText(s);
    assert.equal(1 + s.also.length, n, "讀得出這一組有幾種大小");
    const two = Z.sizeText({ ...s, also: s.also.slice(0, 1) }), third = Z.sizeText(s.also[1]);
    for (const p of F.DEFAULT_PLATFORMS) {
      const line = sizeLine(it, p);
      assert.equal(line, `尺寸：${two}…等 ${n} 種大小`, p.id);
      assert.ok(!line.includes(third) && [...line].length < [...full].length, `${p.id} 第三種以後不寫：${line}`);
    }
    // 不是貼文的地方（店面的商品介紹、商品頁的規格表）照舊全部列出來
    assert.equal(C.specLines(it)[0], `尺寸：${full}`);
    assert.equal(C.specLines(it, { short: true, have: [] })[0], `尺寸：${full}`);
    assert.equal(Z.specRows(it).find((r) => r[0] === "尺寸")[1], full);
    assert.ok(full.includes(third));
    assert.ok(C.copyIsClean(C.postCopy({ item: it, price: 300 }, F.DEFAULT_PLATFORMS[1], store), { skip: [store.name, store.lineId, it.name] }));
  }
  // 量到的那一行：三種大小全部列出來是 83 個字、四種 109 個字；現在不管幾種都是 64 個字
  assert.equal(sizeLine(set(3), F.DEFAULT_PLATFORMS[1]), "尺寸：約寬 21 × 深 2 × 高 16 公分（含包裝）；約寬 18 × 深 2 × 高 13 公分（含包裝）…等 3 種大小");
  assert.deepEqual([3, 4].map((n) => [...`尺寸：${Z.sizeText(Z.sizeOf(set(n)))}`].length), [83, 109]);
  assert.deepEqual([3, 4].map((n) => [...sizeLine(set(n), F.DEFAULT_PLATFORMS[1])].length), [64, 64]);
  // 一樣大的不重複算：三件裡兩件一樣大，其實只有兩種，照原本的寫；四件裡三種，才寫「等 3 種大小」
  const same = (spec) => sizeLine({ ...base, spec }, F.DEFAULT_PLATFORMS[1]);
  assert.equal(same("H16xW21xD2cm H16xW21xD2cm H10xW15xD2cm"), `尺寸：${Z.sizeText(Z.sizeOf({ ...base, spec: "H16xW21xD2cm H16xW21xD2cm H10xW15xD2cm" }))}`);
  assert.equal(same("H16xW21xD2cm H16xW21xD2cm H13xW18xD2cm H10xW15xD2cm"), "尺寸：約寬 21 × 深 2 × 高 16 公分；約寬 18 × 深 2 × 高 13 公分…等 3 種大小");
  // 一種、兩種：一個字都不改
  for (const n of [1, 2]) for (const p of F.DEFAULT_PLATFORMS) assert.equal(sizeLine(set(n), p), `尺寸：${Z.sizeText(Z.sizeOf(set(n)))}`, `${n} 種／${p.id}`);
  assert.ok(!/種大小/.test(sizeLine(set(2), F.DEFAULT_PLATFORMS[0])));
  // 自己的商品填的寬深高只有一種，不受影響
  const own = M.itemOf(M.saveOwn({ name: "手作托特包", price: 680, size: { w: 32, h: 28 } }, NOW).id);
  assert.equal(sizeLine(own, F.DEFAULT_PLATFORMS[0]), "尺寸：約寬 32 × 高 28 公分");
});

test("文案的尺寸：有「尺寸：S、M」可以選的商品，量出來的那一行叫「大小」，一則文案不會有兩行都叫「尺寸」", () => {
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  const store = M.seller.get().store;
  const bag = { id: "o-bag", own: true, name: "帆布托特包", cat: "包袋・收納", price: 390, stock: "now", origin: "tw", colors: ["米白"], sizes: ["S", "M"], size: { w: 30, h: 40 }, material: "棉" };
  const choices = [{ label: "顏色", options: bag.colors }, { label: "尺寸", options: bag.sizes }];
  for (const p of F.DEFAULT_PLATFORMS) {
    const lines = C.postCopy({ item: bag, price: 390, choices }, p, store).split("\n").map((l) => l.replace(/^(📌|•) /, ""));
    assert.deepEqual(lines.filter((l) => l.startsWith("尺寸：")), ["尺寸：S、M"], p.id);
    assert.deepEqual(lines.filter((l) => l.startsWith("大小：")), ["大小：約寬 30 × 高 40 公分"], p.id);
  }
  // 店面的商品介紹也是同一個叫法；沒有尺寸可以選的照舊叫「尺寸」
  assert.deepEqual(C.specLines(bag), ["大小：約寬 30 × 高 40 公分", "材質：棉"]);
  assert.deepEqual(C.specLines({ ...bag, sizes: [] }), ["尺寸：約寬 30 × 高 40 公分", "材質：棉"]);
  assert.deepEqual(C.specLines({ ...bag, sizes: [] }, { short: true }), ["尺寸：約寬 30 × 高 40 公分"]);
  assert.deepEqual(C.specLines(bag, { short: true }), ["大小：約寬 30 × 高 40 公分"]);
});
