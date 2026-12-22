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

function check(label) {
  const s = M.seller.get();
  assert.ok(s.formulas.length >= 1, `${label}：至少要有一個公式`);
  for (const src of s.sources) assert.ok(s.formulas.some((f) => f.id === src.formulaId), `${label}：貨源「${src.id}」指到不存在的公式`);
  const ids = s.listings.map((l) => l.itemId);
  assert.equal(new Set(ids).size, ids.length, `${label}：同一個商品上架了兩次`);
  for (const l of s.listings) {
    const item = C.getItem(l.itemId);
    assert.ok(item && M.canList(item).ok !== undefined);
    assert.ok(!item.quote, `${label}：私訊報價的不能上架`);
    assert.ok(s.formulas.some((f) => f.id === l.formulaId), `${label}：上架的商品指到不存在的公式`);
    for (const pf of [undefined, ...s.platforms.map((p) => p.id)]) {
      const r = M.priceOfListing(l, pf);
      const plat = pf ? M.getPlatform(pf) : null;
      assert.ok(Number.isInteger(r.price) && r.price >= 0, `${label}：售價不是整數 ${r.price}`);
      assert.equal(r.cost, M.costOf(item), `${label}：進貨價對不上`);
      assert.equal(r.fee, Math.round((r.price * (plat?.feePct || 0)) / 100 + (plat?.feeFix || 0)), `${label}：手續費算錯`);
      assert.equal(r.profit, r.price - r.fee - r.cost, `${label}：利潤 ≠ 售價 − 手續費 − 進貨價`);
      if (r.profit <= 0) assert.ok(r.warn && /賠錢/.test(r.warn), `${label}：賠錢要提醒`);
      if (!l.priceOverride) {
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
  const r = M.rollup();
  assert.equal(r.byBuyer.reduce((n, b) => n + b.total, 0), r.total, `${label}：每個客人加起來 ≠ 營業額`);
  assert.equal(r.byItem.reduce((n, x) => n + x.qty, 0), r.pieces, `${label}：件數對不上`);
  for (const x of r.byItem) { assert.ok(x.box >= x.qty && x.box % x.unit === 0 && x.short === x.box - x.qty && x.short < x.unit, `${label}：湊單位算錯`); }
  const st = M.stats();
  for (const k of ["listed", "on", "pieces", "sales", "profit", "buyers"]) assert.ok(Number.isFinite(st[k]), `${label}：統計 ${k} 壞了`);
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
      if (r < 0.25) { const it = pick(all); const can = M.canList(it); if (can.ok) M.listOne(it.id, {}, NOW); else { assert.throws(() => M.listOne(it.id, {}, NOW)); assert.ok(can.why && !SIMPLIFIED.test(can.why)); } }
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
      check(`第 ${i} 步`);
    }
  });
}

test("整理喊單：亂七八糟的留言也不會壞掉", () => {
  M.seedSeller(NOW);
  const junk = ["", "+", "+++", "＋９９９９", "取消", "：：：", "小安", "🙂🙂 +2", "a".repeat(500) + " +1", "小安 +0 美樂蒂", "x99999", "+1\n\n\n+2\r\n取消", "<script>alert(1)</script> +1", "小安：+1：+2：取消", "１２３個", "null", "undefined +1"];
  for (const j of junk) {
    const rows = M.parsePlusOnes(j);
    assert.ok(Array.isArray(rows));
    for (const r of rows) { assert.ok(r.qty >= 0 && r.qty <= 999 && typeof r.who === "string"); if (!r.listingId) assert.ok(r.unknown || r.cancel, "找不到商品的要標出來"); }
    M.addPlusOnes(rows, NOW);
  }
  check("亂貼之後");
});

test("文案：每一款、每個平台都乾淨；只有批發的角色商品寫正版；批發從叫貨算交期", () => {
  M.seedSeller(NOW);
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
      assert.ok(!/台灣現貨/.test(text.replace(/不是台灣現貨/g, "")), "不能讓人以為台灣有貨");
      n += 1;
    }
    const a = P.arriveText(v.item);
    if (v.item.line === "jp" && v.item.pool && !v.item.clr && v.item.stock !== "pre") assert.match(a, /叫貨後約 3–4 週/, "批發商品是湊滿才叫貨，交期從叫貨算");
  }
  assert.ok(n > 200, `檢查了 ${n} 則文案`);
});
