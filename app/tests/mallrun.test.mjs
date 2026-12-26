// 我的商城：亂設公式、亂上下架、亂貼留言，價格和文案都不能出錯
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, ready, FORBIDDEN, SIMPLIFIED } from "./helpers.mjs";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import * as C from "../js/data/catalog.js";
import * as F from "../js/data/formula.js";
import * as P from "../js/data/copy.js";

ready();
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
beforeEach(() => { S.resetSession(); M.resetSeller(); });
let nth = 0;
/** 放一張訂單進去（上架要先叫過貨） */
function order(ids, qty, status = "已付款") {
  nth += 1;
  S.session.set((s) => ({ ...s, orders: [{ id: `ZT${nth}`, line: C.getItem(ids[0]).line, at: NOW + nth, status, times: {}, groups: [], total: 0, lines: ids.map((id) => ({ id, name: C.getItem(id).name, qty, price: M.costOf(C.getItem(id)), sub: 0 })) }, ...s.orders] }));
}

function check(label) {
  const s = M.seller.get();
  assert.ok(s.formulas.length >= 1, `${label}：至少要有一個公式`);
  for (const src of s.sources) assert.ok(s.formulas.some((f) => f.id === src.formulaId), `${label}：貨源「${src.id}」指到不存在的公式`);
  const ids = s.listings.map((l) => l.itemId);
  assert.equal(new Set(ids).size, ids.length, `${label}：同一個商品上架了兩次`);
  // 只有 VIP 可以開自己的商城：不是 VIP 的時候，店面上一件都不能有（上架的資料留著，續了就恢復）
  if (!S.canMall()) { assert.equal(M.listingsView({ onlyOn: true }).length, 0, `${label}：不是 VIP，店面上還有商品`); assert.equal(M.stats().on, 0, `${label}：不是 VIP，統計還算有在賣`); }
  for (const l of s.listings) {
    const item = M.itemOf(l.itemId);
    assert.ok(item);
    assert.ok(item.own || M.canList(item).qty > 0, `${label}：上架了沒叫過貨的商品 ${l.itemId}`);
    assert.ok(s.formulas.some((f) => f.id === l.formulaId), `${label}：上架的商品指到不存在的公式`);
    for (const pf of [undefined, ...s.platforms.map((p) => p.id)]) {
      const r = M.priceOfListing(l, pf);
      const plat = pf ? M.getPlatform(pf) : null;
      assert.ok(Number.isInteger(r.price) && r.price >= 0, `${label}：售價不是整數 ${r.price}`);
      assert.equal(r.cost, M.costOf(item), `${label}：進貨價對不上`);
      assert.equal(r.fee, Math.round((r.price * (plat?.feePct || 0)) / 100 + (plat?.feeFix || 0)), `${label}：手續費算錯`);
      if (r.noCost) { assert.ok(item.own && !item.cost && r.profit === 0 && !r.warn, `${label}：沒填進貨價的不能算利潤`); continue; }
      assert.equal(r.profit, r.price - r.fee - r.cost, `${label}：利潤 ≠ 售價 − 手續費 − 進貨價`);
      if (r.profit <= 0) assert.ok(r.warn && /賠錢/.test(r.warn), `${label}：賠錢要提醒`);
      if (!l.priceOverride && !item.own) {
        const f = M.getFormula(l.formulaId);
        if (f.round === "up10" && r.price >= 10) assert.equal(r.price % 10, 0, `${label}：進到 10 沒做到（${r.price}）`);
        if (f.round === "end9" && r.price >= 10) assert.equal(r.price % 10, 9, `${label}：尾數 9 沒做到（${r.price}）`);
        if (f.round === "end90" && r.price >= 100) assert.equal(r.price % 100, 90, `${label}：尾數 90 沒做到（${r.price}）`);
        // 公式算出來的價格不會賣得比進貨價低
        assert.ok(r.price >= r.cost, `${label}：照公式算卻比進貨價低（${r.price} < ${r.cost}，${F.formulaText(f)}）`);
        for (const st of r.steps) assert.ok(!/[¥￥]|日幣|人民幣|匯率|NaN|undefined|Infinity/.test(st), `${label}：算式怪怪的「${st}」`);
      }
    }
  }
  const r = M.rollup(NOW);
  assert.equal(r.byBuyer.reduce((n, b) => n + b.total, 0), r.total, `${label}：每個客人加起來 ≠ 營業額`);
  assert.equal(r.byItem.reduce((n, x) => n + x.qty, 0), r.pieces, `${label}：件數對不上`);
  // 只有喊超過手上貨的才要再叫；要叫的照規矩湊：批發湊成訂購單位、女裝每款至少 min 件、數量有限的最多叫到剩下的（叫不到的算在 lack）
  for (const x of r.byItem) {
    const { have, sold, promised, left, over } = x.room;
    assert.equal(promised, x.qty, `${label}：喊走的件數對不上`);
    if (have == null) assert.ok(x.item.own && left === null && over === 0);
    else assert.ok(left >= 0 && over >= 0 && (left === 0 || over === 0) && left - over === have - sold - promised, `${label}：還能賣幾件算錯`);
    if (x.item.own) { assert.ok(x.more === 0 && x.box === 0 && x.lack === 0, `${label}：自己的商品不能向 ZOARÉ 叫`); continue; }
    assert.equal(x.more, over - x.wait, `${label}：還要再叫的件數錯了`);
    const can = x.more - x.lack;
    assert.ok(x.lack >= 0 && can >= 0 && x.box >= can && x.box % x.unit === 0 && x.short === x.box - can && (can > 0) === (x.box > 0), `${label}：湊單位算錯（${x.item.id} 要 ${x.more} 訂 ${x.box} 多 ${x.short} 叫不到 ${x.lack}）`);
    if (x.box) assert.ok(x.short < x.unit || x.box === x.min, `${label}：湊太多（${x.item.id}）`);
    if (x.item.left != null) assert.ok(x.box <= S.leftNow(x.item) && (x.lack === 0 || x.box === x.left), `${label}：訂的比 ZOARÉ 剩下的多`);
    if (x.item.line === "women" && x.box) assert.ok(x.box >= (x.item.min || 2), `${label}：女裝沒照每款 2 件起`);
  }
  assert.equal(r.byItem.reduce((n, x) => n + x.more, 0), r.more, `${label}：還要再叫的總數對不上`);
  assert.equal(r.byItem.reduce((n, x) => n + x.box, 0), r.toOrder, `${label}：要訂的總數對不上`);
  assert.equal(r.byItem.reduce((n, x) => n + x.lack, 0), r.lack, `${label}：訂不到的總數對不上`);
  for (const p of s.plusOnes) assert.ok(Number.isInteger(p.qty) && p.qty > 0 && Number.isFinite(p.price) && p.price >= 0, `${label}：喊單的數量或價格壞了`);
  const st = M.stats();
  for (const k of ["listed", "on", "pieces", "sales", "profit", "buyers"]) assert.ok(Number.isFinite(st[k]), `${label}：統計 ${k} 壞了`);
  assert.equal(st.listed, M.listingsView().length, `${label}：統計的上架數和清單不一樣`);
  assert.equal(st.sales, r.total, `${label}：統計的營業額和彙總不一樣`);
}

for (const seed of [5, 61, 808]) {
  test(`亂用 300 步（種子 ${seed}）：售價、手續費、利潤、彙總都對`, () => {
    M.seedSeller(NOW);
    const rand = rng(seed);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const all = C.listItems({});
    check("一開始");
    for (let i = 0; i < 300; i++) {
      const r = rand();
      const s = M.seller.get();
      if (r < 0.10) { const it = pick(all); if (!it.quote && it.dg?.mode !== "self") order([it.id], 1 + Math.floor(rand() * 12), pick(["待付款", "已回報匯款", "已付款", "已叫貨", "已到貨", "已出貨", "已取消"])); }
      else if (r < 0.25) { const it = pick(all); const can = M.canList(it, NOW); if (can.ok) M.listOne(it.id, {}, NOW); else { assert.throws(() => M.listOne(it.id, {}, NOW), (e) => e.code === can.code); assert.ok(can.code && can.why && !SIMPLIFIED.test(can.why)); } }
      else if (r < 0.30) M.listMany(Array.from({ length: 6 }, () => pick(all).id), NOW);
      else if (r < 0.36 && s.listings.length) M.unlist(pick(s.listings).id);
      else if (r < 0.40 && s.listings.length) M.toggleListing(pick(s.listings).id);
      else if (r < 0.47 && s.listings.length) M.setPrice(pick(s.listings).id, rand() < 0.3 ? null : Math.round(rand() * 3000));
      else if (r < 0.57) {
        const mode = pick(["times", "plus", "margin"]);
        const value = mode === "times" ? 1 + Math.round(rand() * 200) / 100 : mode === "plus" ? 1 + Math.round(rand() * 500) : 1 + Math.round(rand() * 88);
        const f = { id: rand() < 0.5 && s.formulas.length ? pick(s.formulas).id : undefined, name: "測試公式", mode, value, round: pick(["up10", "end9", "end90", "none"]), minProfit: rand() < 0.3 ? Math.round(rand() * 80) : 0 };
        M.saveFormula(f);
      }
      else if (r < 0.60) { for (const bad of [{ name: "", mode: "times", value: 2 }, { name: "x", mode: "times", value: 0.5 }, { name: "x", mode: "margin", value: 95 }, { name: "x", mode: "what", value: 2 }, { name: "x", mode: "plus", value: -3 }]) assert.throws(() => M.saveFormula(bad)); }
      else if (r < 0.64) { if (s.formulas.length > 1) M.removeFormula(pick(s.formulas).id); else assert.throws(() => M.removeFormula(s.formulas[0].id)); }
      else if (r < 0.70) M.setSourceFormula(pick(s.sources).id, pick(s.formulas).id);
      else if (r < 0.78) M.setPlatform(pick(s.platforms).id, { feePct: Math.round(rand() * 80) - 5, feeFix: Math.round(rand() * 700) - 50, on: rand() < 0.8 });
      else if (r < 0.84 && s.listings.length) M.setListingFormula(pick(s.listings).id, pick(s.formulas).id);
      else if (r < 0.92) { const rows = M.parsePlusOnes(M.samplePlusOnes()); M.addPlusOnes(rows, NOW); }
      else if (r < 0.95) S.setTier(pick(["none", "gen", "vip"]), NOW);
      else if (r < 0.97) M.clearPlusOnes();
      else if (r < 0.98) M.closeRound();
      check(`第 ${i} 步`);
    }
  });
}

test("整理喊單：亂七八糟的留言也不會壞掉", () => {
  M.seedSeller(NOW);
  const junk = ["", "+", "+++", "＋９９９９", "取消", "：：：", "小安", "🙂🙂 +2", "a".repeat(500) + " +1", "小安 +0 美樂蒂", "x99999", "+1\n\n\n+2\r\n取消", "<script>alert(1)</script> +1", "小安：+1：+2：取消", "１２３個", "null", "undefined +1",
    "＋", "＋２", "ｘ３", "×", "14:05", "[14:05]", "下午 2:05 +1", "取消取消取消", "不用取消", "小安 取消 0個", "+1 +2 +3 +4", "1個2個3個", "、、、 +1", "小安 +1 、", "： +1", "+1：", "小安\t\t+1", "　　＋１　　", "+00000", "x0", "*", "小安 +1 x2 3個 取消"];
  for (const j of junk) {
    const rows = M.parsePlusOnes(j);
    assert.ok(Array.isArray(rows));
    for (const r of rows) { assert.ok(r.qty >= 0 && r.qty <= 999 && typeof r.who === "string"); if (!r.listingId) assert.ok(r.unknown || r.cancel, "找不到商品的要標出來"); }
    M.addPlusOnes(rows, NOW);
  }
  check("亂貼之後");
});

test("文案：每一款、每個平台都乾淨；只有批發的角色商品寫正版；批發的交期從向日本訂貨算起，不寫「叫貨」", () => {
  M.seedSeller(NOW);
  order(C.listItems({}).filter((i) => !i.quote).map((i) => i.id), 3);
  M.listMany(C.listItems({}).map((i) => i.id), NOW);
  const store = M.seller.get().store;
  let n = 0;
  for (const v of M.listingsView()) {
    for (const p of F.DEFAULT_PLATFORMS) {
      const text = P.postCopy({ item: v.item, price: v.price, deadlineText: "週日 23:59" }, p, store);
      assert.ok(P.copyIsClean(text) && !FORBIDDEN.test(text) && !SIMPLIFIED.test(text), `${v.item.name}／${p.id}：\n${text}`);
      assert.ok(!/undefined|null|NaN/.test(text), `${v.item.name}／${p.id} 有空值：\n${text}`);
      assert.match(text, /NT\$[\d,]+/);
      assert.ok(!text.includes(String(v.cost)) || String(v.cost) === String(v.price) || text.split(String(v.cost)).length <= text.split("NT$").length, "文案不帶進貨價");
      if (v.item.line !== "jp") assert.ok(!/正版/.test(text), `女裝、代購不能寫正版：${v.item.name}／${p.id}`);
      assert.ok(v.item.own || !/台灣現貨/.test(text.replace(/不是台灣現貨/g, "")), "不能讓人以為台灣有貨");
      assert.ok(!/叫貨/.test(text), `「叫貨」是批發的話，客人不該看到：${text}`);
      n += 1;
    }
    const a = P.arriveText(v.item);
    if (v.item.line === "jp" && v.item.pool && !v.item.clr && v.item.stock !== "pre") assert.match(a, /訂貨後約 3–4 週/, "批發商品是湊滿才向日本訂，交期從訂貨算");
  }
  assert.ok(n > 200, `檢查了 ${n} 則文案`);
});

test("貼上示範留言：不管上架哪幾款，每一句都對到它本來要講的那一款", () => {
  const all = C.listItems({}).filter((i) => !i.quote && i.dg?.mode !== "self");
  const rand = rng(7);
  let lines = 0, wrong = 0, unknown = 0;
  for (let t = 0; t < 150; t++) {
    S.resetSession(); S.setTier("vip"); M.resetSeller(); M.setupStore({ name: "測試小舖" });      // 只有 VIP 可以開店
    const picks = new Set();
    const k = 1 + Math.floor(rand() * 6);
    while (picks.size < k) picks.add(all[Math.floor(rand() * all.length)].id);
    order([...picks], 6);
    for (const id of picks) M.listOne(id, {}, NOW);
    const v = M.listingsView({ onlyOn: true });
    const a = v[0], b = v[1] || v[0], c = v[2] || v[0];
    const meant = [a, b, a, c, a, b, a];
    const text = M.samplePlusOnes().split("\n");
    const rows = M.parsePlusOnes(text.join("\n"));
    assert.equal(rows.length, 9, `一句留言一列：\n${text.join("\n")}`);
    assert.deepEqual(rows.slice(0, 7).map((r) => r.who), ["小安", "阿哲", "Mia", "糖糖媽", "阿哲", "Vivi", "小安"]);
    meant.forEach((m, i) => { lines += 1; if (rows[i].unknown) unknown += 1; else if (rows[i].listingId !== m.listing.id) { wrong += 1; assert.fail(`「${text[i]}」對到 ${rows[i].itemName}，應該是 ${m.item.name}`); } });
    assert.equal(rows[8].unknown, true, "恐龍造型杯店裡沒有");
  }
  assert.equal(wrong, 0);
  assert.ok(unknown <= lines * 0.02, `示範留言有 ${unknown}／${lines} 句對不到商品`);
});

test("亂喊單、亂取消、下架又上架又復原（種子 404）：同一款只會有一筆上架，女裝和數量有限的照 ZOARÉ 的規矩訂", () => {
  M.seedSeller(NOW);
  const rand = rng(404);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const some = [...C.listItems({ line: "women" }).filter((i) => !i.quote).slice(0, 3), ...C.listItems({ clr: true }), ...C.listItems({ line: "jp" }).filter((i) => !i.clr).slice(0, 6)];
  order(some.map((i) => i.id), 2);
  const names = ["小安", "阿哲", "Amy Chen", "Amy Lin", "（沒寫名字）"];
  const undo = [];                                // 下架時留下來、之後可能會按復原的
  for (let i = 0; i < 400; i++) {
    const r = rand();
    const s = M.seller.get();
    if (r < 0.2) {
      const id = pick(some).id, n = s.listings.length;
      if (S.canMall(NOW)) M.listOne(id, {}, NOW);
      else { assert.throws(() => M.listOne(id, {}, NOW), (e) => e.code === "vip", `第 ${i} 步：不是 VIP 不能上架`); assert.equal(M.seller.get().listings.length, n, `第 ${i} 步：被擋下來就不能多一筆上架`); }
    }
    else if (r < 0.5 && s.listings.length) M.addPlusOnes([{ who: pick(names), listingId: pick(s.listings).id, qty: 1 + Math.floor(rand() * 12) }], NOW);
    else if (r < 0.62 && s.listings.length) M.addPlusOnes([{ who: pick(names), listingId: pick(s.listings).id, qty: 1, cancel: true, ...(rand() < 0.5 ? { less: 1 + Math.floor(rand() * 5) } : {}) }], NOW);
    else if (r < 0.72 && s.listings.length) {
      const l = pick(s.listings);
      undo.push({ keep: l, rows: s.plusOnes.filter((p) => p.listingId === l.id && p.state !== "cancelled").map((p) => ({ who: p.who, qty: p.qty, price: p.price })) });
      M.unlist(l.id);
    }
    else if (r < 0.82 && undo.length) {
      const u = undo.splice(Math.floor(rand() * undo.length), 1)[0];
      const back = M.restoreListing(u.keep);
      assert.equal(back.itemId, u.keep.itemId);
      M.addPlusOnes(u.rows.map((x) => ({ ...x, listingId: back.id })), NOW);
    }
    else if (r < 0.9) {
      const out = M.rollupToCart(NOW), roll = M.rollup(NOW);
      assert.equal(out.lack, roll.byItem.filter((x) => x.item.line === "jp").reduce((n, x) => n + x.lack, 0));
      for (const x of roll.byItem.filter((y) => y.item.line === "jp")) {
        assert.ok(S.cartQty(x.item.id) >= x.box, `第 ${i} 步：購物車的數量比要訂的少`);
        if (x.item.left != null) assert.ok(S.cartQty(x.item.id) <= Math.max(1, S.leftNow(x.item)), `第 ${i} 步：購物車放得比 ZOARÉ 剩下的多`);
      }
    }
    else if (r < 0.94) S.setTier(pick(["none", "gen", "vip"]), NOW);
    else if (r < 0.97 && s.listings.length) M.toggleListing(pick(s.listings).id);
    else S.cartClear();
    check(`第 ${i} 步`);
    const anon = M.seller.get().plusOnes.filter((p) => p.who === "（沒寫名字）");
    assert.ok(anon.every((p) => p.state !== "cancelled"), `第 ${i} 步：沒寫名字的取消不能劃掉任何單`);
  }
});
