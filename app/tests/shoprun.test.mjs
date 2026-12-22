// 客人版：亂加、亂改、亂下單、亂取消，錢和規矩都不能錯
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, DAY, PICKUP, ready, FORBIDDEN } from "./helpers.mjs";
import * as S from "../js/data/session.js";
import * as C from "../js/data/catalog.js";
import { STATUS, CANCELLED, unitOf, priceOf, NON_MIN, GEN_MIN_QTY, CLR_MIN, WOMEN_MIN } from "../js/data/rules.js";

ready();
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
beforeEach(() => { S.resetSession(); });

const a = C.listItems({ line: "jp" }).find((it) => it.pool && !it.clr && !it.small);

test("取消沒付款的單：用掉的購物金會還回來", () => {
  S.setTier("vip", NOW);
  const n = Math.ceil(3000 / (a.v * unitOf(a))) * unitOf(a);
  S.cartAdd(a.id, n);
  const credit = S.creditsUsable(a.v * n, NOW)[0];
  const o = S.placeOrder({ line: "jp", pickup: PICKUP, creditId: credit.id }, NOW);
  assert.equal(S.creditsUsable(99999, NOW).length, 4);
  S.cancelOrder(o.id, NOW);
  assert.equal(S.creditsUsable(99999, NOW).length, 5, "購物金還回來了");
});

test("取消沒付款的單：這張單買的 VIP 一起取消，等級回到原本的，送的購物金收回", () => {
  S.setTier("none", NOW);
  S.cartAdd(a.id, unitOf(a));
  S.joinPlan("vip");
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.equal(S.session.get().user.tier, "vip");
  assert.equal(S.session.get().user.credit.length, 5);
  S.cancelOrder(o.id, NOW);
  const u = S.session.get().user;
  assert.equal(u.tier, "none", "沒付款就取消，不會白拿 VIP");
  assert.equal(u.credit.length, 0);
  assert.equal(S.hasPack(NOW), false);
  // 付了款的就不會被取消影響
  S.cartAdd(a.id, unitOf(a));
  S.joinPlan("vip");
  const o2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.confirmPaid(o2.id, NOW);
  S.cancelOrder(o2.id, NOW);
  assert.equal(S.session.get().user.tier, "vip");
});

/** 每一步都要成立 */
function check(label, seenStatus) {
  const s = S.session.get();
  for (const l of s.cart) {
    if (l.id.startsWith("plan:")) continue;
    const it = C.getItem(l.id);
    assert.ok(it, `${label}：購物車裡有不存在的商品`);
    assert.ok(Number.isInteger(l.qty) && l.qty > 0, `${label}：數量不對 ${l.qty}`);
    if (it.line === "jp") assert.equal(l.qty % unitOf(it, { small: l.small }), 0, `${label}：「${it.name}」不是訂購單位的倍數`);
    if (it.left != null) assert.ok(l.qty <= it.left, `${label}：「${it.name}」超過剩下的數量（${l.qty} > ${it.left}）`);
    assert.ok(!it.quote, `${label}：私訊報價的商品不該在購物車`);
  }
  for (const line of ["jp", "daigou", "women"]) {
    const c = S.checkCart(line, NOW);
    assert.ok(Number.isFinite(c.total) && c.total >= 0 && Number.isInteger(c.total), `${label}：${line} 合計不對 ${c.total}`);
    const sum = S.cartLines(line).reduce((n, l) => n + l.sub, 0);
    assert.ok(c.total >= sum, `${label}：合計比商品小計還少`);
    for (const i of c.issues || []) assert.ok(!FORBIDDEN.test(i.text), `${label}：提示裡有不能給客人看的字「${i.text}」`);
  }
  for (const o of s.orders) {
    assert.match(o.id, /^Z[OWD]\d{6}/, `${label}：單號格式`);
    assert.ok([...STATUS, CANCELLED].includes(o.status), `${label}：狀態「${o.status}」不存在`);
    const was = seenStatus.get(o.id);
    if (was && was !== o.status) {
      if (o.status === CANCELLED) assert.equal(was, "待付款", `${label}：只有待付款能取消`);
      else assert.ok(STATUS.indexOf(o.status) > STATUS.indexOf(was), `${label}：訂單狀態往回走（${was} → ${o.status}）`);
    }
    seenStatus.set(o.id, o.status);
    const goods = o.lines.reduce((n, l) => n + l.sub, 0);
    assert.ok(o.total >= 0 && Number.isInteger(o.total), `${label}：訂單金額不對`);
    assert.ok(o.total <= goods + 2000 && o.total >= goods - 200, `${label}：訂單金額和商品小計差太多（${o.total} vs ${goods}）`);
    assert.ok([0, 200].includes(o.discount), `${label}：一張單最多折一張購物金`);
    for (const g of o.groups) assert.ok(g.pct >= 0 && g.pct <= 100, `${label}：進度超過 100%`);
    for (const l of o.lines) assert.ok(l.qty > 0 && l.price >= 0 && l.sub === l.price * l.qty, `${label}：訂單明細小計不對`);
  }
  const u = s.user;
  assert.ok(["none", "gen", "vip"].includes(u.tier));
  const ids = u.credit.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, `${label}：購物金重複`);
  for (const p of S.poolsNow()) assert.ok(p.pct >= 0 && p.pct <= 100, `${label}：湊單進度超過 100%`);
}

for (const seed of [3, 99, 1224]) {
  test(`亂買 400 步（種子 ${seed}）：金額、門檻、狀態都對`, () => {
    S.seedSession(NOW);
    const rand = rng(seed);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const all = C.listItems({});
    const seen = new Map();
    let now = NOW, placed = 0, refused = 0;
    check("一開始", seen);
    for (let i = 0; i < 400; i++) {
      now += 40e3;
      const r = rand();
      const s = S.session.get();
      if (r < 0.34) {
        const it = pick(all);
        const opts = {};
        if (it.small && rand() < 0.4) opts.small = true;
        if (it.line === "daigou") { const v = pick(it.dg?.variants || [{}]); if (v.id) opts.variant = v.id; }
        if (it.line === "women" && it.colors?.length) opts.variant = pick(it.colors);
        S.cartAdd(it.id, 1 + Math.floor(rand() * 30), opts);
      } else if (r < 0.42 && s.cart.length) {
        const l = pick(s.cart);
        if (!l.id.startsWith("plan:")) S.cartSet(l.id, Math.floor(rand() * 40), { small: l.small, variant: l.variant, mode: l.mode });
      } else if (r < 0.47 && s.cart.length) {
        const l = pick(s.cart);
        if (l.id.startsWith("plan:")) S.leavePlan(l.id.slice(5)); else S.cartRemove(l.id, { small: l.small, variant: l.variant, mode: l.mode });
      } else if (r < 0.52) S.joinPlan(pick(["gen", "vip", "pack-week", "pack-month"]));
      else if (r < 0.57) S.setTier(pick(["none", "gen", "vip"]), now);
      else if (r < 0.60) S.setLine(pick(["jp", "daigou", "women"]));
      else if (r < 0.78) {
        const line = pick(["jp", "daigou", "women"]);
        const c = S.checkCart(line, now);
        const before = S.session.get().orders.length;
        const usable = S.creditsUsable(c.goods || 0, now);
        try {
          const o = S.placeOrder({ line, pickup: PICKUP, pay: pick(["bank", "linepay"]), creditId: usable.length && rand() < 0.6 ? usable[0].id : undefined }, now);
          assert.ok(c.ok, "沒達門檻的單不該送得出去");
          assert.equal(o.status, "待付款");
          assert.equal(S.cartLines(line).length, 0, "送出後這條線的購物車要清空");
          placed += 1;
        } catch (e) {
          if (e.code === "ERR_ASSERTION") throw e;
          assert.ok(!c.ok, `門檻有到卻送不出去：${e.message}`);
          assert.ok(e.message && !FORBIDDEN.test(e.message), "錯誤訊息是要給客人看的話");
          assert.equal(S.session.get().orders.length, before);
          refused += 1;
        }
      } else if (r < 0.86) {
        const o = pick(s.orders.filter((x) => x.status === "待付款"));
        if (o) { if (rand() < 0.3) assert.throws(() => S.reportPayment(o.id, "12", now)); else S.reportPayment(o.id, String(10000 + Math.floor(rand() * 89999)), now); }
      } else if (r < 0.90) { const o = pick(s.orders.filter((x) => x.status === "待付款")); if (o) S.cancelOrder(o.id, now); }
      else if (r < 0.93) { const o = pick(s.orders); if (o) S.cancelOrder(o.id, now); }
      S.demoTick(now);
      check(`第 ${i} 步`, seen);
    }
    assert.ok(placed >= 3, `有成功下單（${placed} 張）`);
    assert.ok(refused >= 3, `也有被門檻擋下來的（${refused} 次）`);
  });
}

test("門檻數字跟規則一致（給畫面用的常數）", () => {
  assert.deepEqual([NON_MIN, GEN_MIN_QTY, CLR_MIN, WOMEN_MIN], [3000, 21, 20, 2]);
  assert.ok(priceOf(a, "vip") <= priceOf(a, "gen"));
});
