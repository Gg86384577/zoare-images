// 只有 VIP 可以開自己的商城（老闆 12/24）：開店、上架、重新打開、店面、每個入口都守同一條規則；VIP 到期就休息，續了自己恢復
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, SIMPLIFIED, ROOT, ready } from "./helpers.mjs";
import { getItem } from "../js/data/catalog.js";
import { TIERS, PLANS, priceOf } from "../js/data/rules.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import { compareRows } from "../js/shop/member.js";

await ready();
const DAY = 864e5;
beforeEach(() => { S.resetSession(); M.resetSeller(); });
/** 放一張已經確認收款的訂單（叫過貨才上得了架） */
function paid(id, qty = 6) {
  S.session.set((s) => ({ ...s, orders: [{ id: `ZV${s.orders.length}`, line: getItem(id).line, at: NOW + s.orders.length, status: "已付款", times: {}, groups: [], total: 0,
    lines: [{ id, name: getItem(id).name, qty, price: priceOf(getItem(id), "gen"), sub: 0 }] }, ...s.orders] }));
}
const codeOf = (fn) => { try { fn(); return "沒擋"; } catch (e) { return e.code || e.message; } };

test("canMall：只有還沒到期的 VIP 是 true", () => {
  for (const [tier, want] of [["none", false], ["gen", false], ["vip", true]]) { S.setTier(tier, NOW); assert.equal(S.canMall(NOW), want, tier); }
  S.setTier("vip", NOW);
  assert.equal(S.canMall(NOW + 29 * DAY), true, "到期前一天還可以");
  assert.equal(S.canMall(NOW + 31 * DAY), false, "到期就不行了");
  assert.equal(S.hasPack(NOW), true, "素材包的規則沒有跟著變（VIP 或買了素材包）");
});

test("不是 VIP：開不了店、上不了架，說的話是繁體、講得出原因", () => {
  for (const tier of ["none", "gen"]) {
    S.resetSession(); M.resetSeller(); S.setTier(tier, NOW);
    paid("p001");
    assert.equal(codeOf(() => M.setupStore({ name: "測試小舖" })), "vip", `${tier} 開店`);
    assert.equal(M.seller.get().store.name, "", "店沒有開起來");
    const can = M.canList(getItem("p001"), NOW);
    assert.deepEqual([can.ok, can.code, can.under, can.qty], [false, "vip", "ok", 6], "叫過貨也不行，但知道他叫了幾件（畫面才說得出「升 VIP 就能上架」）");
    assert.ok(/VIP/.test(can.why) && !SIMPLIFIED.test(can.why));
    assert.equal(codeOf(() => M.listOne("p001", {}, NOW)), "vip");
    assert.equal(M.listMany(["p001", "p002"], NOW), 0);
    assert.equal(M.seller.get().listings.length, 0);
    const own = M.saveOwn({ name: "手縫小熊", price: 480, stock: 3 }, NOW);
    assert.equal(M.canList(M.itemOf(own.id), NOW).code, "vip", "自己的商品也一樣要 VIP 才能上架");
    assert.equal(M.canList(null, NOW).code, "missing", "找不到的商品還是說找不到");
  }
});

test("VIP 到期：整家店自己休息，資料都留著；續了自己恢復，不用重新上架", () => {
  S.setTier("vip", NOW);
  M.setupStore({ name: "測試小舖", lineId: "@test" });
  paid("p001"); paid("p002");
  const a = M.listOne("p001", {}, NOW), b = M.listOne("p002", {}, NOW);
  M.setPrice(a.id, 999);
  M.addPlusOnes([{ who: "小安", listingId: a.id, qty: 2 }], NOW);
  assert.equal(M.listingsView({ onlyOn: true }).length, 2);
  const kept = JSON.stringify(M.seller.get());

  S.setTier("gen");                                // VIP 沒續，變回一般會員
  assert.equal(S.canMall(), false);
  assert.equal(JSON.stringify(M.seller.get()), kept, "店的資料一個字都沒動");
  assert.equal(M.listingsView({ onlyOn: true }).length, 0, "店面上沒有商品");
  assert.deepEqual([M.isListed("p001"), M.isListed("p002")], [false, false]);
  const views = M.listingsView();
  assert.equal(views.length, 2, "清單裡還在");
  assert.ok(views.every((v) => v.paused?.code === "vip" && /續 VIP/.test(v.paused.why)), "原因寫的是 VIP 到期");
  assert.deepEqual([M.stats().listed, M.stats().on, M.stats().paused], [2, 0, 2]);
  assert.equal(M.rollup().pieces, 2, "客人已經下的單不能掉");
  assert.ok(M.parsePlusOnes("小安 +1 " + getItem("p001").name)[0].unknown, "休息的時候不再接新的喊單");
  const off = M.toggleListing(b.id);
  assert.deepEqual([off.ok, off.on], [true, false], "要關可以關");
  const on = M.toggleListing(b.id);
  assert.deepEqual([on.ok, on.on, on.code], [false, false, "vip"], "要打開不行");
  assert.equal(codeOf(() => M.listOne("p002", {}, Date.now())), "vip");

  S.setTier("vip");                                // 續了
  assert.equal(M.listingsView({ onlyOn: true }).length, 1, "沒被自己關掉的那一款自己恢復");
  assert.equal(M.isListed("p001"), true);
  assert.equal(M.priceOfListing(M.getListing(a.id)).price, 999, "自己改的售價還在");
  assert.deepEqual([M.toggleListing(b.id).on, M.isListed("p002")], [true, true], "關掉的那一款現在打得開");
});

test("示範商城：按「先看示範」的人會先變成 VIP（不然看不到店）", () => {
  assert.equal(S.liveTier(NOW), "gen", "示範的人一開始是一般會員");
  assert.equal(M.seedSeller(NOW), true);
  assert.equal(S.liveTier(NOW), "vip");
  assert.ok(M.listingsView({ onlyOn: true }).length >= 8);
});

test("每一個商城的畫面都包了 VIP 的檢查；客人點連結看的那一頁（visit）不包", () => {
  const main = readFileSync(ROOT + "js/main-shop.js", "utf8");
  const routes = [...main.matchAll(/^\s+(\w+): (vip\()?\(\) => import\("\.\/seller\/([\w-]+)\.js"\)/gm)].map((m) => ({ route: m[1], gated: !!m[2], file: m[3] }));
  assert.ok(routes.length >= 10, `找到 ${routes.length} 個商城的畫面`);
  for (const r of routes) assert.equal(r.gated, r.file !== "visit", `${r.route}（seller/${r.file}.js）`);
  for (const must of ["mall", "library", "formulas", "formula", "listing", "storefront", "plusone", "mallset", "ownitem", "decorate"]) assert.ok(routes.some((r) => r.route === must && r.gated), must);
  const gate = readFileSync(ROOT + "js/seller/gate.js", "utf8");
  assert.match(gate, /canMall\(\) \? mod\.default\(ctx\) : Locked\(ctx\)/);
  assert.ok(!SIMPLIFIED.test(gate));
});

test("會員方案寫得出這一條：VIP 的好處裡有「可以開自己的商城」，其他等級沒有", () => {
  assert.ok(TIERS.vip.perks.some((p) => /自己的商城/.test(p)));
  assert.ok(!TIERS.gen.perks.some((p) => /商城/.test(p)) && !TIERS.none.perks.some((p) => /商城/.test(p)));
  assert.match(PLANS.find((p) => p.id === "vip").text, /自己的商城/);
  const row = compareRows().find((r) => r[0] === "開商城");
  assert.ok(row, "會員方案的比較表有這一列");
  assert.deepEqual(row.slice(1).map((c) => !c.no), [false, false, true], "只有 VIP 那一欄有");
  assert.match(row[3].text, /可以開/);
  // IP 批發和女裝省的差很多，分兩列寫：不能把 IP 的數字講成全部
  const cost = (name) => compareRows().find((r) => r[0] === name)[3], [ip, wear] = [cost("IP 批發"), cost("女裝")];
  assert.ok(ip.range && wear.range && ip.range !== wear.range, `${ip.range}／${wear.range}`);
  assert.ok(!compareRows(undefined, null).some((r) => r[0] === "女裝"), "女裝都還沒標價的時候不寫那一列");
});
