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

test("取消舊的沒付款方案單：後面那張付了款的 VIP 還在，不會被還原掉", () => {
  S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const A = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);                 // 一般會員，一直沒付
  S.joinPlan("vip", NOW);
  const B = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);          // 改買 VIP，付了
  S.confirmPaid(B.id, NOW + 2000);
  S.cancelOrder(A.id, NOW + 3000);
  const u = S.session.get().user;
  assert.equal(S.getOrder(A.id).status, "已取消");
  assert.equal(u.tier, "vip", "付了錢的 VIP 還在");
  assert.equal(u.until, NOW + 1000 + 30 * DAY);
  assert.deepEqual(u.coupons, { dom: 10, intl: 10 });
  assert.equal(S.creditsUsable(99999, NOW + 3000).length, 5);
  assert.equal(S.hasPack(NOW + 3000), true);
  assert.deepEqual(S.getOrder(B.id).before, { tier: "none", until: 0, coupons: { dom: 0, intl: 0 }, pack: 0 }, "後面那張單改成接在更早的狀態後面");
  S.cartAdd(a.id, unitOf(a));
  const c = S.checkCart("jp", NOW + 4000);
  assert.equal(c.tier, "vip");
  assert.equal(c.ok, true);
  assert.equal(c.groups[0].lines[0].price, a.v);
});

test("兩張都沒付款的方案單：先取消舊的、再取消新的，最後回到最原本的身分", () => {
  S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const A = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.joinPlan("vip", NOW);
  const B = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  S.cancelOrder(A.id, NOW + 2000);
  assert.equal(S.session.get().user.tier, "vip", "B 還在，還是 VIP");
  S.cancelOrder(B.id, NOW + 3000);
  const u = S.session.get().user;
  assert.equal(u.tier, "none", "不會退回到已經取消的一般會員");
  assert.equal(u.until, 0);
  assert.deepEqual(u.coupons, { dom: 0, intl: 0 });
  assert.equal(u.credit.length, 0);
  // 反過來：先取消新的，回到舊的那張給的一般會員
  S.resetSession(); S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const A2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.joinPlan("vip", NOW);
  const B2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  S.cancelOrder(B2.id, NOW + 2000);
  assert.equal(S.session.get().user.tier, "gen");
  assert.deepEqual(S.session.get().user.coupons, { dom: 5, intl: 0 });
  S.cancelOrder(A2.id, NOW + 3000);
  assert.equal(S.session.get().user.tier, "none");
});

test("取消方案單只收回它自己給的：之後另外買的素材包還在", () => {
  S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const A = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.joinPlan("pack-week", NOW);
  const B = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  S.confirmPaid(B.id, NOW + 2000);
  S.cancelOrder(A.id, NOW + 3000);
  const u = S.session.get().user;
  assert.equal(u.tier, "none");
  assert.deepEqual(u.coupons, { dom: 0, intl: 0 });
  assert.equal(u.pack, NOW + 1000 + 7 * DAY, "付了錢的素材包還在");
});

test("方案單還有別張沒付款的單用它的會員價：要先取消那張，才能取消方案單", () => {
  S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const plan = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);              // 沒付款
  S.cartAdd(a.id, unitOf(a));
  const goods = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);      // 用 VIP 價、沒有門檻下的單
  assert.equal(goods.tier, "vip");
  assert.equal(goods.discount, 0, "方案還沒付款，購物金不能用");
  const why = S.cancelBlock(plan.id);
  assert.equal(why, `另一張訂單 ${goods.id} 是用這個會員價算的。先取消那張，才能取消這張。`);
  assert.doesNotMatch(why, FORBIDDEN);
  assert.equal(S.cancelOrder(plan.id, NOW + 2000).status, "待付款", "取消不掉");
  assert.equal(S.session.get().user.tier, "vip");
  assert.equal(S.getOrder(goods.id).lines[0].price, a.v);
  // 先取消用會員價的那張，方案單就可以取消了
  S.cancelOrder(goods.id, NOW + 3000);
  assert.equal(S.cancelBlock(plan.id), "");
  assert.equal(S.cancelOrder(plan.id, NOW + 4000).status, "已取消");
  assert.equal(S.session.get().user.tier, "none");
  assert.equal(S.session.get().user.credit.length, 0);
});

test("用會員價買的單已經付款了：那張沒付款的方案單不能自己取消（不然等於沒付會員費卻拿到會員價）", () => {
  S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const plan = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);              // VIP 方案，沒付款
  S.cartAdd(a.id, unitOf(a));
  const goods = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);      // 用 VIP 價下的單
  S.confirmPaid(goods.id, NOW + 2000);                                         // 這張付了
  const why = S.cancelBlock(plan.id);
  assert.equal(why, `訂單 ${goods.id} 已經用這個會員價付款了，這張要取消請用 LINE 找我們。`);
  assert.doesNotMatch(why, FORBIDDEN);
  assert.equal(S.cancelOrder(plan.id, NOW + 3000).status, "待付款", "取消不掉");
  assert.equal(S.session.get().user.tier, "vip");
  // 沒付款的和付了款的都有靠它：直接請他找客服（先取消別張也沒用）
  S.cartAdd(a.id, unitOf(a));
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 4000);
  assert.match(S.cancelBlock(plan.id), /已經用這個會員價付款了/);
});

test("跟會員方案無關的訂單不會擋住取消：女裝（一般會員同價、沒有會員門檻）、跳樓大拍賣（大家同價）、本來就過得了門檻的", () => {
  const w = C.listItems({ line: "women" }).find((i) => !i.quote);
  const pick = { variant: `${w.colors?.[0] || ""}/${w.sizes?.[0] || ""}` };
  // 一般會員方案沒付款＋女裝的單：女裝的一般會員價跟非會員一樣，也沒有會員門檻
  S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const p1 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.setLine("women");
  S.cartAdd(w.id, 2, pick);
  const w1 = S.placeOrder({ line: "women", pickup: PICKUP }, NOW + 1000);
  assert.equal(w1.status, "待付款");
  assert.equal(S.cancelBlock(p1.id), "", "女裝的單跟一般會員無關");
  assert.equal(S.cancelOrder(p1.id, NOW + 2000).status, "已取消");
  assert.equal(S.session.get().user.tier, "none");
  // VIP 方案沒付款＋女裝的單：女裝有 VIP 價，這張就真的有靠它
  S.resetSession(); S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const p2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.setLine("women");
  S.cartAdd(w.id, 2, pick);
  const w2 = S.placeOrder({ line: "women", pickup: PICKUP }, NOW + 1000);
  if (w.v < w.g) assert.match(S.cancelBlock(p2.id), new RegExp(w2.id), "女裝用了 VIP 價");
  // VIP 方案沒付款＋只買跳樓大拍賣的單：大家同價、只看專區 20 件
  S.resetSession(); S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const p3 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  const clr = C.clearance().find((i) => (i.left ?? 99) >= 20);
  S.setLine("jp");
  S.cartAdd(clr.id, 20);
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  assert.equal(S.cancelBlock(p3.id), "", "跳樓大拍賣跟會員無關");
  // 一般會員方案沒付款＋一張「滿 21 件、也滿 NT$3,000」的批發單：非會員一樣下得了、價格也一樣，跟方案無關
  S.resetSession(); S.setTier("none", NOW);
  S.joinPlan("gen", NOW);
  const p4 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  const u = unitOf(a), n = Math.max(Math.ceil(GEN_MIN_QTY / u), Math.ceil(NON_MIN / (a.g * u))) * u;
  S.cartAdd(a.id, n);
  const big = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  assert.ok(big.goods >= NON_MIN && n >= GEN_MIN_QTY);
  assert.equal(S.cancelBlock(p4.id), "", "非會員也下得了這張單");
  // 反過來：滿 21 件但不到 NT$3,000 的單，是靠一般會員的門檻才下得了的，就要擋
  const cheap = C.listItems({ line: "jp" }).filter((i) => i.pool && !i.clr && !i.small).sort((x, y) => x.g - y.g)[0];
  const cn = Math.ceil(GEN_MIN_QTY / unitOf(cheap)) * unitOf(cheap);
  if (cheap.g * cn < NON_MIN) {
    S.resetSession(); S.setTier("none", NOW);
    S.joinPlan("gen", NOW);
    const p5 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
    S.cartAdd(cheap.id, cn);
    const small = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
    assert.equal(S.cancelBlock(p5.id), `另一張訂單 ${small.id} 是用這個會員身分算的。先取消那張，才能取消這張。`);
  }
});

test("方案單取消的限制：代購單、原本就有的等級都不會擋", () => {
  // 代購不看會員等級：不擋
  S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const p2 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.cartAdd("d01", 1, { variant: C.getItem("d01").dg.variants[0].id });
  S.placeOrder({ line: "daigou", pickup: PICKUP }, NOW + 1000);
  assert.equal(S.cancelBlock(p2.id), "");
  // 本來就是 VIP、續約的那張沒付款：後面的單本來就能用 VIP 價，不擋
  S.resetSession(); S.setTier("vip", NOW - 10 * DAY);
  S.joinPlan("vip", NOW);
  const p3 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  S.cartAdd(a.id, unitOf(a));
  S.placeOrder({ line: "jp", pickup: PICKUP }, NOW + 1000);
  assert.equal(S.cancelBlock(p3.id), "");
  S.cancelOrder(p3.id, NOW + 2000);
  const u = S.session.get().user;
  assert.equal(u.tier, "vip");
  assert.equal(u.until, NOW + 20 * DAY, "續約取消：回到原本的到期日");
  assert.deepEqual(u.coupons, { dom: 10, intl: 10 });
  assert.equal(u.credit.length, 5, "續約送的那組購物金收回，原本的還在");
  // 女裝的單用了這個會員價：要擋
  S.resetSession(); S.setTier("none", NOW);
  S.joinPlan("vip", NOW);
  const p4 = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  const w = C.listItems({ line: "women" }).find((i) => !i.quote && i.v < i.g);
  S.cartAdd(w.id, 2, { variant: "黑・F" });
  const w4 = S.placeOrder({ line: "women", pickup: PICKUP }, NOW + 1000);
  assert.ok(S.cancelBlock(p4.id).includes(w4.id));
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
